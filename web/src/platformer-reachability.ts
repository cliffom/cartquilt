import { firstCrossedExit, playerCenterTile } from "./exit-trigger.js";
import type { Point, Scene } from "./model.js";
import { startPlatformer, type PlatformerInput } from "./platformer.js";
import { resolvePlatformerCollision, sweepPlatformerAxis } from "./platformer-collision.js";
import { playerBounds } from "./playtest-spawn.js";
import { pixelsPerTile } from "./project-constants.js";
import { jumpLayout, levelJumpTicks, ticksPerSecond } from "./play-physics.js";
import { isLandingOnly } from "./terrain-collision.js";
import { resolveProfiles, type WorldSettings } from "./world-settings.js";

type Area = Point & { width: number; height: number };
type Target = Area & { id: string; kind: string; name: string };
const maxTicks = 24000;

function overlaps(a: Area, b: Area) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

type MarkerIndex = {
  bounds: Area;
} & ({ markers: Target[] } | { left: MarkerIndex; right: MarkerIndex });

function markerBranch(left: MarkerIndex, right: MarkerIndex): MarkerIndex {
  const a = left.bounds;
  const b = right.bounds;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    bounds: {
      x,
      y,
      width: Math.max(a.x + a.width, b.x + b.width) - x,
      height: Math.max(a.y + a.height, b.y + b.height) - y,
    },
    left,
    right,
  };
}

// Split occupied space along its longest axis. A leaf represents one
// occupied tile and can hold several markers.
function indexMarkers(markers: Target[]): MarkerIndex {
  const first = markers[0];
  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;
  for (const { x, y } of markers) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  if (minX === maxX && minY === maxY) {
    return {
      bounds: {
        x: minX * pixelsPerTile,
        y: minY * pixelsPerTile,
        width: pixelsPerTile,
        height: pixelsPerTile,
      },
      markers,
    };
  }
  const axis = maxX - minX >= maxY - minY ? "x" : "y";
  const middle = axis === "x" ? (minX + maxX) / 2 : (minY + maxY) / 2;
  const left: Target[] = [];
  const right: Target[] = [];
  for (const marker of markers) (marker[axis] <= middle ? left : right).push(marker);
  return markerBranch(indexMarkers(left), indexMarkers(right));
}

export function platformerReachability(
  scene: Scene,
  settings?: WorldSettings,
  entranceId?: string,
) {
  if (scene.blockout.profile !== "platformer") return;
  const entrance = scene.entrances.find(({ id }) => id === entranceId);
  if (entranceId && !entrance) throw Error("Unknown platformer entrance ID.");
  const collision = resolvePlatformerCollision(
    scene.width,
    scene.height,
    scene.blockout.terrain,
    scene.blockout.collisionOverrides,
  );
  const { movement, footprint } = resolveProfiles(settings, scene.options);
  const markers: Target[] = scene.blockout.elements
    .filter(({ kind }) => kind === "reward" || kind === "stage-exit" || kind === "boss-entrance")
    .map((element) => ({ ...element, name: element.label || element.kind }));
  // These marker kinds always occupy a single tile. Exits instead use the
  // sprite center and may be triggered while the footprint is elsewhere.
  const solid = new Set(markers.filter(({ x, y }) => collision.cellAt(x, y)?.blocked));
  const openMarkers = markers.filter((marker) => !solid.has(marker));
  let remainingMarkers = openMarkers.length ? indexMarkers(openMarkers) : undefined;
  const visitedMarkers = new Set<Target>();
  const visitedExits = new Set<Scene["exits"][number]>();
  const flightTicks = levelJumpTicks(movement);
  const platforms: { x: number; y: number; end: number; reached: boolean }[] = [];
  const platformRows = new Map<number, { x: number; y: number; end: number; reached: boolean }[]>();
  for (let y = 0; y < scene.height; y++) {
    const row: typeof platforms = [];
    for (let x = 0; x < scene.width; x++) {
      const cell = collision.cellAt(x, y);
      if (
        (!cell?.blocked && !isLandingOnly(cell)) ||
        (y > 0 && collision.cellAt(x, y - 1)?.blocked)
      )
        continue;
      const previous = row.at(-1);
      if (previous?.end === x) previous.end++;
      else row.push({ x, y, end: x + 1, reached: false });
    }
    if (row.length) platformRows.set(y, row);
    platforms.push(...row);
  }

  let startError: string | undefined;
  let ticks = 0;
  let markerChecks = 0;
  const seeds: { position: Point; velocity: Point }[] = [];
  const sampled = new Set<string>();

  function collectMarkers(node: MarkerIndex, bounds: Area): MarkerIndex | undefined {
    markerChecks++;
    if (!overlaps(bounds, node.bounds)) return node;
    if ("markers" in node) {
      for (const marker of node.markers) visitedMarkers.add(marker);
      return;
    }
    const left = collectMarkers(node.left, bounds);
    const right = collectMarkers(node.right, bounds);
    if (!left || !right) return left ?? right;
    return left === node.left && right === node.right ? node : markerBranch(left, right);
  }

  try {
    const game = startPlatformer(scene, entrance, settings);
    function record() {
      const bounds = playerBounds(game.player, footprint);
      if (remainingMarkers) remainingMarkers = collectMarkers(remainingMarkers, bounds);
      if (game.velocity.y < 0 || sweepPlatformerAxis(collision, bounds, "y", 1) !== 0) return;
      const floor = bounds.y + bounds.height;
      for (const platform of platformRows.get(Math.round(floor / pixelsPerTile)) ?? []) {
        if (
          Math.abs(platform.y * pixelsPerTile - floor) < 0.01 &&
          bounds.x + bounds.width > platform.x * pixelsPerTile &&
          bounds.x < platform.end * pixelsPerTile
        )
          platform.reached = true;
      }
      const key = `${Math.round(game.player.x / 4)}:${Math.round(game.player.y)}:${Math.round(game.velocity.x * 2)}`;
      if (!sampled.has(key)) {
        sampled.add(key);
        seeds.push({ position: { ...game.player }, velocity: { ...game.velocity } });
      }
    }
    seeds.push({ position: { ...game.player }, velocity: { ...game.velocity } });
    record();
    const patterns: { input: PlatformerInput; switchAfter?: number }[] = [
      { input: {} },
      { input: { horizontal: "left" } },
      { input: { horizontal: "right" } },
      { input: { jump: true } },
      { input: { jump: true, horizontal: "left" } },
      { input: { jump: true, horizontal: "right" } },
      { input: { jump: true, horizontal: "left" }, switchAfter: 12 },
      { input: { jump: true, horizontal: "right" }, switchAfter: 12 },
    ];
    const duration = Math.min(360, Math.max(24, flightTicks + 12));
    for (let index = 0; index < seeds.length && ticks < maxTicks; index++) {
      const seed = seeds[index];
      for (const { input, switchAfter } of patterns) {
        Object.assign(game.player, seed.position);
        Object.assign(game.velocity, seed.velocity);
        for (
          let tick = 0;
          tick < (input.jump ? duration : 24) && ticks < maxTicks;
          tick++, ticks++
        ) {
          const x = game.player.x;
          const y = game.player.y;
          const before = playerCenterTile(game.player);
          game.step({
            horizontal:
              switchAfter === undefined || tick < switchAfter ? input.horizontal : undefined,
            jump: tick === 0 && input.jump,
          });
          const exit = firstCrossedExit(
            before,
            playerCenterTile(game.player),
            scene.exits,
            (candidate) => candidate,
          );
          if (exit) {
            visitedExits.add(exit);
            ticks++;
            break;
          }
          record();
          if (x === game.player.x && y === game.player.y && !game.velocity.x && !game.velocity.y) {
            ticks++;
            break;
          }
        }
      }
    }
  } catch (error) {
    startError = (error as Error).message;
  }

  const rise = jumpLayout(movement).tiles;
  const equalHeightRange = (movement.speed * flightTicks) / (ticksPerSecond * pixelsPerTile);
  const findings = markers
    .filter((target) => !visitedMarkers.has(target))
    .map((target) => ({
      ...target,
      certainty: solid.has(target) ? "definite" : "uncertain",
      message: solid.has(target)
        ? "The target is entirely inside solid tiles."
        : "No sampled trajectory reached this target.",
    }));
  for (const exit of scene.exits)
    if (!visitedExits.has(exit))
      findings.push({
        ...exit,
        kind: "exit",
        certainty: "uncertain",
        message: "No sampled trajectory triggered this exit.",
      });
  for (const platform of platforms) {
    if (!platform.reached)
      findings.push({
        id: `platform-${platform.x}-${platform.y}`,
        kind: "platform",
        name: "Landing surface",
        x: platform.x,
        y: platform.y,
        width: platform.end - platform.x,
        height: 1,
        certainty: "uncertain",
        message: "No sampled trajectory landed on this surface.",
      });
  }
  // Assess direct transfers between consecutive surfaces on each row and
  // between vertically adjacent surfaces that overlap horizontally.
  const transfers: { from: Point; to: Point; kind: "gap" | "rise"; tiles: number }[] = [];
  for (const row of platformRows.values()) {
    for (let i = 1; i < row.length; i++) {
      const a = row[i - 1],
        b = row[i];
      const gap = b.x - a.end;
      if (gap > equalHeightRange + footprint.width / pixelsPerTile)
        transfers.push({
          from: { x: a.end - 1, y: a.y },
          to: { x: b.x, y: b.y },
          kind: "gap",
          tiles: gap,
        });
    }
  }
  const nextSurface = Array<number | undefined>(scene.width).fill(undefined);
  for (const row of [...platformRows.values()].reverse()) {
    for (const platform of row) {
      let closest = Infinity;
      let column = platform.x;
      for (let x = platform.x; x < platform.end; x++) {
        const below = nextSurface[x];
        if (below !== undefined && below < closest) {
          closest = below;
          column = x;
        }
        nextSurface[x] = platform.y;
      }
      const height = closest - platform.y;
      if (Number.isFinite(height) && height > rise)
        transfers.push({
          from: { x: column, y: closest },
          to: { x: column, y: platform.y },
          kind: "rise",
          tiles: height,
        });
    }
  }
  return {
    startError,
    start: entrance ?? scene.blockout.elements.find(({ kind }) => kind === "player-spawn"),
    assumptions: {
      movement,
      footprint,
      ticksPerSecond,
      simulatedTicks: ticks,
      tickLimit: maxTicks,
      markerChecks,
      jumpRiseTiles: rise,
      nominalLevelJumpTiles: equalHeightRange,
      method:
        "Sampled walking, jumps and released direction using the platformer simulation. Exit crossings end a room sample. Tile coordinates are zero-based. Direct-transfer estimates allow alternate routes and do not prove scene-wide unreachability.",
    },
    reachedPlatforms: platforms.length - findings.filter(({ kind }) => kind === "platform").length,
    reachedTargets: [
      ...markers
        .filter((marker) => visitedMarkers.has(marker))
        .map(({ id, kind, x, y }) => ({ id, kind, x, y })),
      ...scene.exits
        .filter((exit) => visitedExits.has(exit))
        .map(({ id, x, y }) => ({ id, kind: "exit", x, y })),
    ],
    findings,
    transfers,
  };
}
