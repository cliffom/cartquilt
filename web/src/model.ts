import type { SceneMode } from "./editor-route.js";
import type { RandomArtworkPattern } from "./artwork-random.js";
import {
  checkFacing,
  checkVelocity,
  validateWorld,
  defaultView,
  type Facing,
  type Velocity,
  type WorldSettings,
  type SceneOptions,
} from "./world-settings.js";
import {
  areaCells,
  copyArea,
  targetTiles,
  terrainTarget,
  type ScenePattern,
} from "./scene-area.js";
import { refreshActorDraft, sameActor, sameActors, spritesFit } from "./sprite-editing.js";
import { ActorHandoff } from "./actor-handoff.js";
import { blockoutHistoryPatch, tileHistoryPatch } from "./history-refresh.js";
import { paintRegions } from "./tile-paint.js";
import {
  paintBlockout,
  paintCollisionOverrides,
  type CollisionOverrideBrush,
  type TerrainBrush,
} from "./blockout-paint.js";
import { containsTile, areasOverlap, type TileSelection, type TileArea } from "./grid-geometry.js";
import { clearArtworkStampStroke } from "./artwork-regions.js";
import { moveTerrainPlacements, moveTileRegions } from "./tile-move.js";
import {
  type ArtworkAsset,
  type ArtworkEdit,
  type ArtworkHistoryEdit,
  type ArtworkMove,
  type ActorHistoryEdit,
  type ActorChange,
  type ActorGeometryEdit,
  type ActorRestoreHistory,
  type SpritePlacement,
  isArtworkReference,
  matchingTerrainPlacements,
  withMatchingTerrainPlacements,
  terrainPlacementArea,
  type ArtworkTerrainSet,
  isArtworkImportID,
  validTiledProbability,
  type TileLayer,
} from "./artwork-model.js";
import {
  collisionOverrideKinds,
  defaultMovementProfile,
  elementKinds,
  isKeyOf,
  maxBlockoutEntries,
  sceneTypes,
  terrainKinds,
  type Blockout,
  type BlockoutElementEdit,
} from "./blockout-model.js";
import {
  maxSceneTilesPerAxis,
  minSceneTilesPerAxis,
  pixelsPerTile,
  projectVersion,
} from "./project-constants.js";

export type Point = { x: number; y: number };
type Camera = Point & { zoom: number };
export type SceneCamera = Camera & { freePan?: boolean };
const fittedSceneCamera = { x: 0, y: 0, zoom: 1 } as const;
const maxBlockoutUndoSteps = 50;
export type ActorFootprint = Point & { width: number; height: number };
export const maxFootprintPixels = maxSceneTilesPerAxis * pixelsPerTile;
export type Actor = Point & {
  id: string;
  name: string;
  sprite: string;
  width: number;
  height: number;
  footprint?: ActorFootprint;
};
export function matchesSpritePlacement(actor: Actor | undefined, edit: SpritePlacement) {
  return (
    !!actor &&
    actor.id === edit.actorId &&
    (edit.expectedActor
      ? JSON.stringify(actor) === JSON.stringify(edit.expectedActor)
      : !actor.footprint &&
        actor.sprite === edit.sprite &&
        actor.x === edit.area.x * pixelsPerTile &&
        actor.y === edit.area.y * pixelsPerTile)
  );
}
export type Entrance = Point & { id: string; name: string; facing?: Facing };
export type Exit = Entrance & {
  velocity?: Velocity;
  width: number;
  height: number;
  destination: { sceneId: string; entranceId: string };
};
export type Scene = {
  options?: SceneOptions;
  id: string;
  name: string;
  world: Point;
  art: string;
  color?: string;
  width: number;
  height: number;
  actors: Actor[];
  entrances: Entrance[];
  exits: Exit[];
  blockout: Blockout;
  tileLayers: TileLayer[];
};
export type PlaytestTransition = {
  sceneId: string;
  exitId: string;
  destination: { sceneId: string; entranceId: string };
};
export type PlaytestRoute = {
  id: string;
  name: string;
  sceneId: string;
  entranceId?: string;
  inputs: readonly (import("./playtest.js").PlaytestInput & { ticks: number })[];
  expect: { destinationSceneId: string } | { transitions: PlaytestTransition[] };
};
export type Project = {
  settings?: WorldSettings;
  playtestRoutes?: PlaytestRoute[];
  version: typeof projectVersion;
  id: string;
  name: string;
  scenes: Scene[];
};
export type ActorReceipt = {
  id: string;
  sceneId: string;
  baseRevision: string;
  revision: string;
  origin: string;
  operation: string;
  effects: { id: string; before?: Actor; after?: Actor }[];
  blocked?: string;
  reverts?: string;
};
export type Snapshot = {
  actorReceipts?: ActorReceipt[];
  project: Project;
  revision: string;
  artworkCatalogKey?: string;
  artworkImportIDs?: ReadonlySet<string>;
  terrainSets?: ArtworkTerrainSet[];
  tileImageVersions?: ReadonlyMap<string, string>;
};

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Expected an object");
  return value as Record<string, unknown>;
}
function str(value: unknown, pattern?: RegExp): string {
  if (typeof value !== "string" || !value || (pattern && !pattern.test(value)))
    throw Error("Invalid text field");
  return value;
}
function integer(
  value: unknown,
  min = Number.MIN_SAFE_INTEGER,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max)
    throw Error("Invalid coordinate or dimension");
  return value;
}
function worldPosition(value: unknown, sceneID: string): Point {
  try {
    const point = record(value);
    return { x: integer(point.x), y: integer(point.y) };
  } catch {
    throw Error(`Invalid World position for scene "${sceneID}"`);
  }
}
function items<T extends { id: string }>(
  value: unknown,
  decode: (entry: Record<string, unknown>) => T,
): T[] {
  if (!Array.isArray(value)) throw Error("Expected a list");
  const result = value.map((item) => decode(record(item)));
  if (new Set(result.map((item) => item.id)).size !== result.length) throw Error("Duplicate ID");
  return result;
}
const id = /^[a-z][a-z0-9-]*$/;
const asset = /^[a-zA-Z0-9_-]+\.png$/;
const sceneColor = /^#[0-9a-f]{6}$/i;
export function decodeTileLayers(value: unknown, width: number, height: number): TileLayer[] {
  return items(value === undefined ? [] : value, (layer) => {
    if (
      !Array.isArray(layer.tiles) ||
      (layer.locked !== undefined && typeof layer.locked !== "boolean") ||
      (layer.hidden !== undefined && typeof layer.hidden !== "boolean")
    )
      throw Error("Invalid tile layer");
    const occupied = new Uint8Array(layer.tiles.length ? width * height : 0);
    const tiles = layer.tiles.map((value) => {
      const region = record(value);
      const tile = region.tile;
      if (!isArtworkReference("tile", tile)) throw Error("Invalid artwork tile");
      const x = integer(region.x, 0, width - 1);
      const y = integer(region.y, 0, height - 1);
      const w = integer(region.width, 1, width - x);
      const h = integer(region.height, 1, height - y);
      for (let row = y; row < y + h; row++) {
        for (let column = x; column < x + w; column++) {
          const index = row * width + column;
          if (occupied[index]) throw Error("Overlapping tiles on one layer");
          occupied[index] = 1;
        }
      }
      return { tile, x, y, width: w, height: h };
    });
    const placements = layer.terrainPlacements;
    if (placements !== undefined && !Array.isArray(placements))
      throw Error("Invalid terrain placements");
    const terrainPlacements = placements?.map((value) => {
      const placement = record(value);
      const { cells } = placement;
      if (
        !Array.isArray(cells) ||
        (cells.length !== 1 && cells.length !== 4) ||
        !cells.every((tile) => typeof tile === "string" && /^tile:asset-[a-f0-9]{32}$/.test(tile))
      )
        throw Error("Invalid terrain placement cells");
      const size = cells.length === 4 ? 2 : 1;
      return {
        x: integer(placement.x, 0, width - size),
        y: integer(placement.y, 0, height - size),
        ...(placement.setId !== undefined && { setId: str(placement.setId, id) }),
        cells,
      };
    });
    const decoded = {
      id: str(layer.id, id),
      name: str(layer.name),
      hidden: layer.hidden === true,
      tiles,
      ...(layer.locked ? { locked: true } : {}),
      ...(terrainPlacements?.length && { terrainPlacements }),
    };
    if (
      terrainPlacements?.length &&
      matchingTerrainPlacements(decoded, width, height).length !== terrainPlacements.length
    )
      throw Error("Terrain placements must match the painted tiles.");
    return decoded;
  });
}
export function decodeBlockout(value: unknown, width: number, height: number): Blockout {
  if (value === undefined) return { profile: defaultMovementProfile, terrain: [], elements: [] };
  const layer = record(value);
  const profile = layer.profile;
  if (!isKeyOf(sceneTypes, profile)) throw Error("Invalid scene type");
  const area = (entry: Record<string, unknown>) => {
    const x = integer(entry.x, 0, width - 1);
    const y = integer(entry.y, 0, height - 1);
    return {
      x,
      y,
      width: integer(entry.width, 1, width - x),
      height: integer(entry.height, 1, height - y),
    };
  };
  const decodeRegions = <T extends Record<string, string>>(
    regions: unknown,
    kinds: T,
    name: string,
  ) => {
    if (!Array.isArray(regions) || regions.length > maxBlockoutEntries)
      throw Error(`Invalid blockout ${name} list`);
    const occupied = new Uint8Array(regions.length ? width * height : 0);
    return regions.map((value) => {
      const entry = record(value);
      const kind = entry.kind;
      if (!isKeyOf(kinds, kind)) throw Error(`Invalid blockout ${name} kind`);
      const bounds = area(entry);
      for (let y = bounds.y; y < bounds.y + bounds.height; y++) {
        for (let x = bounds.x; x < bounds.x + bounds.width; x++) {
          const index = y * width + x;
          if (occupied[index]) throw Error(`Overlapping blockout ${name}`);
          occupied[index] = 1;
        }
      }
      return { kind, ...bounds };
    });
  };
  const terrain = decodeRegions(layer.terrain ?? [], terrainKinds, "terrain");
  const collisionOverrides = decodeRegions(
    layer.collisionOverrides ?? [],
    collisionOverrideKinds,
    "collision override",
  );
  let hasSpawn = false;
  const elements = items(layer.elements ?? [], (entry) => {
    const kind = entry.kind;
    if (!isKeyOf(elementKinds, kind)) throw Error("Invalid blockout element kind");
    const bounds = area(entry);
    if (elementKinds[kind].point && (bounds.width !== 1 || bounds.height !== 1))
      throw Error("Blockout markers use one tile");
    if (kind === "player-spawn") {
      if (hasSpawn) throw Error("A scene can have one player spawn");
      hasSpawn = true;
    }
    return {
      id: str(entry.id, id),
      kind,
      ...bounds,
      label: entry.label === undefined ? undefined : str(entry.label),
    };
  });
  if (elements.length > maxBlockoutEntries) throw Error("Too many blockout elements");
  return { profile, terrain, elements, ...(collisionOverrides.length && { collisionOverrides }) };
}
function decodePlaytestRoutes(value: unknown): PlaytestRoute[] | undefined {
  if (value === undefined) return;
  return items(value, (route) => {
    const routeId = str(route.id, id);
    let total = 0;
    function direction(value: unknown): import("./playtest.js").PlaytestInput["direction"] {
      if (value === undefined) return;
      if (value === "left" || value === "right" || value === "up" || value === "down") return value;
      throw Error("Invalid playtest direction");
    }
    if (!Array.isArray(route.inputs)) throw Error("Invalid playtest route inputs");
    const inputs = route.inputs.map((value: unknown) => {
      const span = record(value);
      const ticks = integer(span.ticks, 1, 36000 - total);
      total += ticks;
      if (span.jump !== undefined && typeof span.jump !== "boolean")
        throw Error("Invalid playtest jump input");
      return {
        ticks,
        direction: direction(span.direction),
        secondary: direction(span.secondary),
        jump: span.jump,
      };
    });
    if (!inputs.length) throw Error("Empty playtest route inputs");
    const expect = record(route.expect);
    const records = expect.transitions ?? [];
    if (!Array.isArray(records)) throw Error("Invalid playtest route transitions");
    const transitions = records.map((value: unknown) => {
      const transition = record(value);
      const destination = record(transition.destination);
      return {
        sceneId: str(transition.sceneId, id),
        exitId: str(transition.exitId, id),
        destination: {
          sceneId: str(destination.sceneId, id),
          entranceId: str(destination.entranceId, id),
        },
      };
    });
    const destination =
      expect.destinationSceneId === undefined ? undefined : str(expect.destinationSceneId, id);
    if (Boolean(destination) === Boolean(transitions.length) || transitions.length > total)
      throw Error("Invalid playtest expectation");
    return {
      id: routeId,
      name: str(route.name),
      sceneId: str(route.sceneId, id),
      entranceId: route.entranceId === undefined ? undefined : str(route.entranceId, id),
      inputs,
      expect: destination ? { destinationSceneId: destination } : { transitions },
    };
  });
}
function decodeActor(a: Record<string, unknown>, width: number, height: number): Actor {
  const w = integer(a.width, 1, width * pixelsPerTile),
    h = integer(a.height, 1, height * pixelsPerTile);
  const raw = a.footprint == null ? undefined : record(a.footprint);
  return {
    id: str(a.id, id),
    name: str(a.name),
    width: w,
    height: h,
    sprite: isArtworkReference("sprite", a.sprite) ? a.sprite : str(a.sprite, asset),
    x: integer(a.x, 0, width * pixelsPerTile - w),
    y: integer(a.y, 0, height * pixelsPerTile - h),
    ...(raw && {
      footprint: {
        x: integer(raw.x ?? 0, -maxFootprintPixels, maxFootprintPixels),
        y: integer(raw.y ?? 0, -maxFootprintPixels, maxFootprintPixels),
        width: integer(raw.width, 1, maxFootprintPixels),
        height: integer(raw.height, 1, maxFootprintPixels),
      },
    }),
  };
}

function decodeActorReceipts(value: unknown): ActorReceipt[] {
  const hash = /^[0-9a-f]{64}$/;
  return items(value, (receipt) => {
    const effects = items(receipt.effects, (effect) => {
      const actorId = str(effect.actorId, id);
      const actor = (raw: unknown) => {
        if (raw === undefined) return;
        const result = decodeActor(record(raw), maxSceneTilesPerAxis, maxSceneTilesPerAxis);
        if (result.id !== actorId) throw Error("Mismatched actor receipt");
        return result;
      };
      const before = actor(effect.before),
        after = actor(effect.after);
      if (sameActor(before, after)) throw Error("Missing actor difference");
      return { id: actorId, before, after };
    });
    const operation = str(
      receipt.operation,
      /^(edit-actors|move-actor|edit-actor|place-sprite|remove-actor|restore-actor|revert)$/,
    );
    const reverts = receipt.reverts === undefined ? undefined : str(receipt.reverts, id);
    if (!effects.length || (operation === "revert") !== !!reverts)
      throw Error("Invalid actor receipt");
    return {
      id: str(receipt.id, id),
      sceneId: str(receipt.sceneId, id),
      baseRevision: str(receipt.baseRevision, hash),
      revision: str(receipt.revision, hash),
      origin: str(receipt.origin, /^(MCP|Live MCP|Editor)$/),
      operation,
      effects,
      reverts,
      blocked: receipt.blocked === undefined ? undefined : str(receipt.blocked),
    };
  });
}

export function decode(value: unknown): Snapshot {
  const snapshot = record(value),
    p = record(snapshot.project);
  if (p.version !== projectVersion) throw Error("Unsupported project version");
  const scenes = items(p.scenes, (s) => {
    const sceneID = str(s.id, id);
    const width = integer(s.width, minSceneTilesPerAxis, maxSceneTilesPerAxis),
      height = integer(s.height, minSceneTilesPerAxis, maxSceneTilesPerAxis);
    const actors = items(s.actors, (a) => decodeActor(a, width, height));
    return {
      id: sceneID,
      ...(s.options != null && { options: s.options as SceneOptions }),
      name: str(s.name),
      art: s.art === "" ? "" : str(s.art, asset),
      color: s.color === undefined || s.color === "" ? undefined : str(s.color, sceneColor),
      width,
      height,
      world: worldPosition(s.world, sceneID),
      actors,
      blockout: decodeBlockout(s.blockout, width, height),
      tileLayers: decodeTileLayers(s.tileLayers, width, height),
      entrances: items(s.entrances === undefined ? [] : s.entrances, (entry) => ({
        id: str(entry.id, id),
        ...(entry.facing !== undefined && { facing: entry.facing as Facing }),
        name: str(entry.name),
        x: integer(entry.x, 0, width - 1),
        y: integer(entry.y, 0, height - 1),
      })),
      exits: items(s.exits === undefined ? [] : s.exits, (entry) => {
        const x = integer(entry.x, 0, width - 1);
        const y = integer(entry.y, 0, height - 1);
        checkVelocity(entry.velocity);
        checkFacing(entry.facing);
        const destination = record(entry.destination);
        return {
          id: str(entry.id, id),
          name: str(entry.name),
          x,
          y,
          width: integer(entry.width, 1, width - x),
          height: integer(entry.height, 1, height - y),
          ...(entry.facing !== undefined && { facing: entry.facing as Facing }),
          ...(entry.velocity !== undefined && { velocity: entry.velocity as Velocity }),
          destination: {
            sceneId: str(destination.sceneId, id),
            entranceId: str(destination.entranceId, id),
          },
        };
      }),
    };
  });
  const settings = p.settings as WorldSettings | undefined;
  validateWorld(settings, scenes);
  for (const scene of scenes) for (const entrance of scene.entrances) checkFacing(entrance.facing);
  const entrancesByScene = new Map(
    scenes.map((scene) => [scene.id, new Set(scene.entrances.map((entry) => entry.id))]),
  );
  for (const scene of scenes) {
    for (const exit of scene.exits) {
      const { sceneId, entranceId } = exit.destination;
      if (sceneId === scene.id || !entrancesByScene.get(sceneId)?.has(entranceId))
        throw Error(`Invalid destination for exit ${exit.name}`);
    }
  }
  const artworkImportIDs = new Set<string>();
  const terrainSets: ArtworkTerrainSet[] = [];
  const tileImageVersions = new Map<string, string>();
  if (Array.isArray(p.artworkImports)) {
    for (const pack of p.artworkImports) {
      if (isArtworkImportID(pack?.id)) artworkImportIDs.add(pack.id);
      if (!Array.isArray(pack?.assets)) continue;
      if (pack.terrainSets !== undefined) {
        const assets: unknown[] = pack.assets;
        const stamps = new Map<string, unknown>(
          assets
            .map(record)
            .filter((entry) => typeof entry.id === "string")
            .map((entry) => [str(entry.id), entry.tiled]),
        );
        const decoded = items(pack.terrainSets, (set) => {
          const setId = str(set.id, id);
          const size = integer(set.size, 1, 2) as 1 | 2;
          if (
            !isArtworkImportID(pack.id) ||
            !setId.startsWith(pack.id + "-") ||
            !Array.isArray(set.colors) ||
            set.colors.length < 1 ||
            set.colors.length > 255 ||
            (set.type !== "edge" && set.type !== "corner" && set.type !== "mixed") ||
            !Array.isArray(set.variants) ||
            !set.variants.length
          )
            throw Error("Invalid Tiled terrain set");
          const colors = set.colors.map((name) => str(name));
          const probabilities = set.colorProbabilities;
          if (
            probabilities !== undefined &&
            probabilities !== null &&
            (!Array.isArray(probabilities) ||
              (probabilities.length !== 0 && probabilities.length !== colors.length) ||
              !probabilities.every((value) => value !== undefined && validTiledProbability(value)))
          )
            throw Error("Invalid Tiled terrain probabilities");
          const seen = new Set<string>();
          for (const value of set.variants) {
            const variant = record(value);
            const tile = str(variant.tile);
            const stamp = record(stamps.get(tile));
            if (
              stamp.width !== size ||
              stamp.height !== size ||
              !Array.isArray(stamp.cells) ||
              stamp.cells.length !== size * size ||
              stamp.cells[0] !== tile ||
              seen.has(tile) ||
              !Array.isArray(variant.wang) ||
              variant.wang.length !== 8 ||
              (variant.excluded !== undefined && typeof variant.excluded !== "boolean")
            )
              throw Error("Invalid Tiled terrain variant");
            for (const [slot, value] of variant.wang.entries()) {
              const color = integer(value, 0, colors.length);
              if (
                color &&
                ((set.type === "edge" && slot % 2 === 1) ||
                  (set.type === "corner" && slot % 2 === 0))
              )
                throw Error("Invalid Tiled terrain slot");
            }
            seen.add(tile);
          }
          return {
            id: setId,
            name: str(set.name),
            packName: str(pack.name),
            size,
            colors,
            ...(probabilities?.length && { colorProbabilities: probabilities }),
          };
        });
        terrainSets.push(...decoded);
      }
      for (const entry of pack.assets) {
        if (!validTiledProbability(entry?.tiled?.probability))
          throw Error("Invalid Tiled tile probability");
        if (
          typeof entry?.id === "string" &&
          typeof entry.image === "string" &&
          entry.id.startsWith("tile:") &&
          /^[0-9a-f]{64}$/.test(entry.image)
        )
          tileImageVersions.set(entry.id, entry.image);
      }
    }
  }
  if (new Set(terrainSets.map(({ id }) => id)).size !== terrainSets.length)
    throw Error("Duplicate Tiled terrain set");
  return {
    ...(snapshot.actorReceipts !== undefined && {
      actorReceipts: decodeActorReceipts(snapshot.actorReceipts),
    }),
    ...(terrainSets.length > 0 && { terrainSets }),
    ...(p.artworkImports !== undefined && { artworkCatalogKey: JSON.stringify(p.artworkImports) }),
    ...(artworkImportIDs.size > 0 && { artworkImportIDs }),
    ...(tileImageVersions.size > 0 && { tileImageVersions }),
    revision: str(snapshot.revision, /^[0-9a-f]{64}$/),
    project: {
      playtestRoutes: decodePlaytestRoutes(p.playtestRoutes),
      ...(settings && { settings }),
      version: projectVersion,
      id: str(p.id, id),
      name: str(p.name),
      scenes,
    },
  };
}

export function decodeBlockoutComparison(value: unknown, revision: string, scene: Scene) {
  const result = record(value);
  const count = scene.width * scene.height;
  const cells = result.conflicts;
  if (
    result.revision !== revision ||
    result.sceneId !== scene.id ||
    !Array.isArray(cells) ||
    cells.length > 128
  )
    throw Error("Invalid Blockout comparison.");
  const savedOnly = integer(result.savedOnly, 0, count);
  const draftOnly = integer(result.draftOnly, 0, count);
  const identical = integer(result.identical, 0, count);
  if (savedOnly + draftOnly + identical + cells.length > count)
    throw Error("Invalid Blockout counts.");
  const seen = new Set<number>();
  const conflicts = cells.map((value: unknown) => {
    const cell = record(value);
    const x = integer(cell.x, 0, scene.width - 1);
    const y = integer(cell.y, 0, scene.height - 1);
    const key = y * scene.width + x;
    const { baseline, saved, draft } = cell;
    if (
      seen.has(key) ||
      !(baseline === "" || isKeyOf(terrainKinds, baseline)) ||
      !isKeyOf(terrainKinds, saved) ||
      !isKeyOf(terrainKinds, draft) ||
      saved === draft ||
      saved === baseline ||
      draft === baseline
    )
      throw Error("Invalid disputed Blockout cell.");
    seen.add(key);
    return { x, y, baseline: baseline || undefined, saved, draft };
  });
  return { savedOnly, draftOnly, identical, conflicts };
}

export type MoveActor = { type: "moveActor"; actor: string; axis: keyof Point; value: number };
export type SceneLayer = "blockout" | "tileLayers";
export type SceneLayers = Pick<Scene, SceneLayer>;
export type LayerSubmission = {
  baseRevision: string;
  value: Scene[SceneLayer];
  earlierValues?: Scene[SceneLayer][];
  resolution?: {
    previous: Blockout;
    draftOnly: number;
    choices: (Point & { side: "saved" | "draft" })[];
  };
};

export function sameSceneLayer(a: Scene[SceneLayer], b: Scene[SceneLayer]) {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

export type RoomSize = {
  width: number;
  height: number;
  anchor: "top-left" | "top-right" | "bottom-left" | "bottom-right";
};
export type HistoryDirection = "undo" | "redo";
type TileMoveHistory = { layerId: string; from: TileSelection; to: TileSelection };
type ActorSubmission = {
  intent: HistoryDirection | "save";
  baseRevision: string;
  cancelPendingGeometry?: boolean;
  cancelPendingPlacement?: boolean;
  cancelPendingRemoval?: boolean;
  cancelPendingRedo?: boolean;
};
type ActorHistoryWrite = {
  submissions: ActorSubmission[];
  baseRevision: string;
  id: string;
  order: number;
  actorIndex?: number;
  acknowledgedGeometryWrites?: string[];
  captureInverse: (removedActor?: string) => ArtworkHistoryEdit | undefined;
};
type HistoryChange =
  | { resize: RoomSize }
  | { actors: Actor[] }
  | { actorDraft: Actor[]; operation: string }
  | { blockout: Blockout | undefined }
  | {
      blockoutDraft: Blockout;
      operation: string;
      profileChange?: "draft" | "saved";
      tileMove?: TileMoveHistory;
    }
  | { tileLayerDraft: TileLayer[]; operation: string; layerId: string; tileMove?: TileMoveHistory }
  | { selectionMove: Pick<Scene, "blockout" | "tileLayers">; tileMove: TileMoveHistory }
  | {
      artwork: ArtworkHistoryEdit | undefined;
      reverseActorMove?: ActorMoveEdit;
      branchedRedo?: boolean;
    };
type SceneHistory = HistoryChange & { order: number };

function historyBlockout(entry: SceneHistory) {
  if ("selectionMove" in entry) return entry.selectionMove.blockout;
  if ("blockoutDraft" in entry) return entry.blockoutDraft;
}

type ActorMoveEdit = Extract<ArtworkMove, { op: "move-actor" }>;

export class SceneDocument {
  private saved: Scene;
  scene: Scene;
  private past: SceneHistory[] = [];
  private future: SceneHistory[] = [];
  private nextHistoryOrder = 0;
  private savedBlockoutOrder = 0;
  blockoutReviewRequired = false;
  interruptedResolution?: LayerSubmission;
  private blockoutAncestor?: Pick<Scene, "entrances" | "exits"> & { layerIds: string[] };
  get blockoutStructure() {
    const { entrances, exits, tileLayers } = this.saved;
    return this.blockoutAncestor ?? { entrances, exits, layerIds: tileLayers.map((l) => l.id) };
  }
  private group?: symbol;
  private restoringBlockout = false;
  private layerDirtyCache: Partial<
    Record<SceneLayer, { working: Scene[SceneLayer]; saved: Scene[SceneLayer]; dirty: boolean }>
  > = {};
  // Only the field owns unfinished text. Guard it without changing authored coordinates.
  actorPositionInput?: "editing" | "ready";
  actorFormDraft?: { actorId: string; fields: Record<string, string> };
  stagedSprite?: { spriteId: string; point: Point; actorId: string };
  resizeWriteId?: string;
  combinedMovePending = false;
  pendingCombinedMove?: { baseRevision: string; value: SceneLayers };
  pendingLayers: Partial<Record<SceneLayer, LayerSubmission>> = {};
  pendingActorHistory = new Map<ActorHistoryEdit | ActorGeometryEdit, ActorHistoryWrite>();
  pendingActorRemovals = new Map<string, Extract<ActorHistoryEdit, { op: "remove-actor" }>>();
  pendingActorGeometry = new Map<string, ActorGeometryEdit>();
  confirmedActorGeometryWrites = new Set<string>();
  // Only IDs present in this working stack have origins. An unknown or
  // mixed origin stays unverifiable until the ID leaves the stack.
  private readonly tileOrigins = new WeakMap<TileLayer[], Map<string, string | undefined>>();
  constructor(
    scene: Scene,
    private tileVersions?: Snapshot["tileImageVersions"],
  ) {
    this.saved = structuredClone(scene);
    this.scene = structuredClone(scene);
  }
  resizeHistory(direction: HistoryDirection) {
    const entry = this.stack(direction).at(-1);
    return entry && "resize" in entry ? entry.resize : undefined;
  }
  acceptResize(previous: SceneDocument, anchor: RoomSize["anchor"], direction?: HistoryDirection) {
    this.past = previous.past.slice();
    this.future = previous.future.slice();
    this.copiedActorIds = new Set(previous.copiedActorIds);
    this.removedActorRecords = new Map(previous.removedActorRecords);
    this.nextHistoryOrder = previous.nextHistoryOrder;
    this.savedBlockoutOrder = previous.savedBlockoutOrder;
    const inverse = {
      resize: { width: previous.scene.width, height: previous.scene.height, anchor },
    };
    if (direction) this.advanceHistory(direction, inverse);
    else {
      this.branchHistory();
      this.recordHistory(inverse);
    }
  }
  updateTileCatalog(versions: Snapshot["tileImageVersions"]) {
    this.tileVersions = versions;
  }
  get tileCatalog() {
    return this.tileVersions;
  }
  hasCurrentTileImage(id: string) {
    const version = this.tileVersions?.get(id);
    return !!version && this.tileOrigins.get(this.scene.tileLayers)?.get(id) === version;
  }
  get baseline() {
    return this.saved;
  }
  acceptSceneMetadata(saved: Scene, acceptBlockout = true, acceptTileLayers = true) {
    const keepDraft = !acceptBlockout && this.hasLayerChanges("blockout");
    const keepTiles = !acceptTileLayers && this.hasLayerChanges("tileLayers");
    const update = (scene: Scene, blockout: Blockout) => ({
      ...scene,
      name: saved.name,
      options: saved.options,
      color: saved.color,
      world: saved.world,
      entrances: saved.entrances,
      exits: saved.exits,
      blockout,
      tileLayers: keepTiles ? scene.tileLayers : saved.tileLayers,
    });
    this.blockoutAncestor = keepDraft ? this.blockoutStructure : undefined;
    this.saved = update(this.saved, keepDraft ? this.saved.blockout : saved.blockout);
    this.scene = update(this.scene, keepDraft ? this.scene.blockout : saved.blockout);
  }
  acceptPlacedActor(actor: Actor, index: number, position?: Point) {
    const insert = (actors: Actor[], value: Actor) => [
      ...actors.slice(0, index),
      value,
      ...actors.slice(index),
    ];
    this.saved = { ...this.saved, actors: insert(this.saved.actors, actor) };
    this.scene = { ...this.scene, actors: insert(this.scene.actors, { ...actor, ...position }) };
  }
  acceptActorUpdate(actor: Actor, updateWorking: boolean) {
    const update = (scene: Scene) => ({
      ...scene,
      actors: scene.actors.map((entry) => (entry.id === actor.id ? actor : entry)),
    });
    this.saved = update(this.saved);
    if (updateWorking) this.scene = update(this.scene);
  }
  forgetActor(id: string) {
    const without = (actors: Actor[]) => actors.filter((actor) => actor.id !== id);
    this.saved = { ...this.saved, actors: without(this.saved.actors) };
    this.scene = { ...this.scene, actors: without(this.scene.actors) };
  }
  artworkHistory(direction: HistoryDirection) {
    const entry = this.stack(direction).at(-1);
    return entry && "artwork" in entry ? entry.artwork : undefined;
  }
  actorHistoryNeedsDraftSave(edit: ActorHistoryEdit | ActorGeometryEdit) {
    if (!edit.expectedActor || edit.op === "place-sprite" || this.pendingActorHistory.has(edit))
      return false;
    const { id } = edit.expectedActor;
    const expected = edit.op === "restore-actor" ? undefined : edit.expectedActor;
    const current = this.scene.actors.find((actor) => actor.id === id);
    const saved = this.saved.actors.find((actor) => actor.id === id);
    // An earlier persisted edit can depend on a position restored by canvas Undo.
    return sameActor(current, expected) && !sameActor(saved, expected);
  }
  skipActorHistory(direction: HistoryDirection, edit: ActorHistoryEdit | ActorGeometryEdit) {
    if (this.artworkHistory(direction) !== edit) return false;
    this.stack(direction).pop();
    this.clearPendingActorWrite(edit);
    this.group = undefined;
    return true;
  }
  isBranchedActorRedo(edit: ActorHistoryEdit | ActorGeometryEdit) {
    const entry = this.past.at(-1);
    return !!entry && "artwork" in entry && entry.branchedRedo === true && entry.artwork === edit;
  }
  replaceBranchedActorRedo(
    edit: ActorHistoryEdit | ActorGeometryEdit,
    inverse: ActorHistoryEdit | ActorGeometryEdit,
  ) {
    const entry = this.past.at(-1);
    if (!entry || !("artwork" in entry) || !this.isBranchedActorRedo(edit)) return false;
    entry.artwork = inverse;
    entry.branchedRedo = false;
    this.pendingActorHistory.delete(edit);
    return true;
  }
  beginActorHistoryWrite(
    edit: ActorHistoryEdit | ActorGeometryEdit,
    write: Omit<ActorHistoryWrite, "order" | "submissions">,
    reserveUndo: boolean,
  ) {
    const pending: ActorHistoryWrite = {
      ...write,
      order: this.nextHistoryOrder++,
      submissions: [],
    };
    this.pendingActorHistory.set(edit, pending);
    if (reserveUndo) this.recordHistory({ artwork: edit }, pending.order);
    return pending;
  }
  recordActorSubmission(write: ActorHistoryWrite, submission: ActorSubmission) {
    if (JSON.stringify(write.submissions.at(-1)) !== JSON.stringify(submission))
      write.submissions.push(submission);
    // A definitive rejection of a retry cannot resolve an earlier lost response.
    return () => {
      if (write.submissions.at(-1) === submission) write.submissions.pop();
    };
  }
  pendingSpritePlacement(match: (edit: SpritePlacement) => boolean) {
    for (const entry of this.past) {
      if ("artwork" in entry && entry.artwork?.op === "place-sprite" && match(entry.artwork))
        return entry.artwork;
    }
  }
  private clearPendingActorWrite(edit: ActorHistoryEdit | ActorGeometryEdit) {
    this.pendingActorHistory.delete(edit);
    if (edit.op === "remove-actor" && this.pendingActorRemovals.get(edit.actorId) === edit)
      this.pendingActorRemovals.delete(edit.actorId);
    if (edit.op === "edit-actor" && this.pendingActorGeometry.get(edit.actorId) === edit)
      this.pendingActorGeometry.delete(edit.actorId);
  }
  finishPendingActorEdit(
    edit: ActorHistoryEdit | ActorGeometryEdit,
    inverse?: ActorHistoryEdit | ActorGeometryEdit,
  ) {
    this.clearPendingActorWrite(edit);
    const index = this.past.findIndex((entry) => "artwork" in entry && entry.artwork === edit);
    const entry = this.past[index];
    if (!entry || !("artwork" in entry)) return;
    if (inverse) {
      entry.artwork = inverse;
      // Branch from the original position once the write is known to have committed.
      this.branchHistory(entry.order);
    } else {
      this.past.splice(index, 1);
    }
  }
  acceptInspectorActorEdit(before: Actor, after: Actor) {
    for (const entry of [...this.past, ...this.future]) {
      if (!("artwork" in entry)) continue;
      const edit = entry.artwork;
      if (edit?.op === "place-sprite") {
        if (matchesSpritePlacement(before, edit)) edit.expectedActor = after;
        continue;
      }
      if (
        edit?.op !== "remove-actor" &&
        !(edit?.op === "restore-actor" && this.pendingActorHistory.has(edit))
      )
        continue;
      if (JSON.stringify(edit.expectedActor) === JSON.stringify(before)) edit.expectedActor = after;
    }
  }
  pendingActorBatch?: {
    changes: ActorChange[];
    actors: Actor[];
    baseRevision: string;
    id: string;
  };
  private removedActorRecords = new Map<string, string>();
  private copiedActorIds = new Set<string>();

  get hasActorCanvasChanges() {
    return !!this.pendingActorBatch || !sameActors(this.scene.actors, this.saved.actors);
  }
  changeActorCanvas(actors: Actor[], copies: readonly Actor[] = []) {
    if (this.pendingActorBatch || sameActors(this.scene.actors, actors)) return false;
    if (!spritesFit(actors, this.scene)) throw Error("Keep the full selection inside the scene.");
    this.branchHistory();
    const operation = copies.length
      ? "paste"
      : actors.length > this.scene.actors.length
        ? "place"
        : actors.length < this.scene.actors.length
          ? "remove"
          : "move";
    this.recordHistory({ actorDraft: this.scene.actors, operation });
    this.group = undefined;
    this.scene = { ...this.scene, actors };
    for (const { id } of copies) this.copiedActorIds.add(id);
    return true;
  }
  actorCanvasChanges(): ActorChange[] {
    const previous = new Map(this.saved.actors.map((actor) => [actor.id, actor]));
    const next = new Set(this.scene.actors.map(({ id }) => id));
    const changes: ActorChange[] = this.saved.actors
      .filter(({ id }) => !next.has(id))
      .map(({ id }) => ({ op: "remove", actorId: id }));
    for (const [index, actor] of this.scene.actors.entries()) {
      const { id: actorId, x, y } = actor;
      const saved = previous.get(actorId);
      if (saved) {
        if (x !== saved.x || y !== saved.y)
          changes.push({ op: "move", actorId, position: { x, y } });
      } else {
        const record = this.removedActorRecords.get(actorId);
        changes.push(
          record
            ? { op: "restore", actorId, record, index, position: { x, y } }
            : {
                op: "insert",
                actorId,
                actor,
                index,
                preserveSize: this.copiedActorIds.has(actorId) || undefined,
              },
        );
      }
    }
    return changes;
  }
  acceptActorCanvasSave(actors: Actor[], inverse: ActorChange[]) {
    for (const change of inverse) {
      if (change.op === "restore") this.removedActorRecords.set(change.actorId, change.record);
      if (change.op === "remove") this.copiedActorIds.delete(change.actorId);
    }
    this.saved = { ...this.saved, actors };
    this.scene = { ...this.scene, actors };
    this.pendingActorBatch = undefined;
  }
  refreshActors(actors: Actor[]) {
    const before = this.saved.actors;
    if (this.pendingActorBatch || sameActors(before, actors)) return;
    const merged = refreshActorDraft(before, actors, this.scene.actors);
    if (!merged) return;
    const refresh = (entry: SceneHistory) => {
      if (!("actorDraft" in entry)) return true;
      const draft = refreshActorDraft(before, actors, entry.actorDraft);
      if (!draft) return false;
      entry.actorDraft = draft;
      return true;
    };
    this.past = this.past.filter(refresh);
    this.future = this.future.filter(refresh);
    this.saved = { ...this.saved, actors };
    this.scene = { ...this.scene, actors: merged };
  }
  beginArtworkEdit() {
    const entry: Extract<SceneHistory, { artwork: unknown }> = this.recordHistory({
      artwork: undefined,
    });
    this.group = undefined;
    return (inverse?: ArtworkHistoryEdit, forwardActorMove?: ActorMoveEdit) => {
      if (inverse) {
        entry.artwork = inverse;
        entry.reverseActorMove = forwardActorMove;
        this.branchHistory();
      } else {
        this.past.splice(this.past.indexOf(entry), 1);
      }
    };
  }
  acceptArtworkHistory(
    direction: HistoryDirection,
    inverse?: ArtworkHistoryEdit,
    order?: number,
    submitted?: ActorHistoryEdit | ActorGeometryEdit,
  ) {
    const stack = this.stack(direction);
    const index = submitted
      ? stack.findIndex((entry) => "artwork" in entry && entry.artwork === submitted)
      : stack.length - 1;
    const entry = stack[index];
    if (!entry || !("artwork" in entry) || !entry.artwork) return false;
    const reverse = entry.reverseActorMove ?? inverse;
    if (!reverse) return false;
    this.advanceHistory(
      direction,
      {
        artwork: reverse,
        reverseActorMove:
          entry.reverseActorMove && entry.artwork.op === "move-actor" ? entry.artwork : undefined,
      },
      order,
      index,
    );
    return true;
  }
  actorRestoreIndex(edit: ActorRestoreHistory) {
    const actors = this.saved.actors;
    if (!edit.neighbors) return edit.actorIndex <= actors.length ? edit.actorIndex : undefined;
    const { previous, next } = edit.neighbors;
    if (actors.length === 0 || (!previous && !next)) return 0;
    const previousIndex = actors.findIndex(({ id }) => id === previous);
    const nextIndex = actors.findIndex(({ id }) => id === next);
    if (nextIndex >= 0) return previousIndex < nextIndex ? nextIndex : undefined;
    return previousIndex >= 0 ? previousIndex + 1 : undefined;
  }
  captureArtworkInverse(edit: ArtworkEdit | ArtworkHistoryEdit, anchorActorOrder = false) {
    const before = this.saved;
    const working = this.scene;
    return (removedActor?: string): ArtworkHistoryEdit | undefined => {
      switch (edit.op) {
        case "move-actor": {
          const previous = working.actors.find(({ id }) => id === edit.actorId);
          if (previous && (previous.x !== edit.position.x || previous.y !== edit.position.y))
            return { ...edit, position: { x: previous.x, y: previous.y } };
          return;
        }
        case "edit-actor": {
          const previous = before.actors.find(({ id }) => id === edit.actorId);
          const current = this.saved.actors.find(({ id }) => id === edit.actorId);
          if (previous && current && JSON.stringify(previous) !== JSON.stringify(current)) {
            const { x, y, footprint } = previous;
            const inverse: ActorGeometryEdit = {
              op: "edit-actor",
              actorId: edit.actorId,
              position: { x, y },
              footprint: footprint ?? null,
              expectedActor: current,
            };
            return inverse;
          }
          return;
        }
        case "move-tiles": {
          const { x, y } = edit.area;
          if (x !== edit.position.x || y !== edit.position.y)
            return { ...edit, area: { ...edit.area, ...edit.position }, position: { x, y } };
          return;
        }
        case "place-sprite": {
          const actor = this.saved.actors.at(-1);
          if (actor && this.saved.actors.length > before.actors.length)
            return { op: "remove-actor", actorId: actor.id };
          return;
        }
        case "restore-actor": {
          const actor = this.saved.actors[edit.actorIndex];
          if (actor) return { op: "remove-actor", actorId: actor.id };
          return;
        }
        case "remove-actor": {
          const actorIndex = before.actors.findIndex(({ id }) => id === edit.actorId);
          const actor = working.actors.find(({ id }) => id === edit.actorId);
          if (actor && actorIndex >= 0 && removedActor)
            return {
              op: "restore-actor",
              actorRecord: removedActor,
              actorIndex,
              position: { x: actor.x, y: actor.y },
              ...(anchorActorOrder
                ? {
                    neighbors: {
                      previous: before.actors[actorIndex - 1]?.id,
                      next: before.actors[actorIndex + 1]?.id,
                    },
                  }
                : {}),
            };
          return;
        }
        default:
          if (JSON.stringify(before.tileLayers) !== JSON.stringify(this.saved.tileLayers))
            return { op: "restore-layers", layers: before.tileLayers };
      }
    };
  }
  layerDirty(layer: SceneLayer) {
    const working = this.scene[layer];
    const saved = this.saved[layer];
    // Layer edits replace their data, so unchanged documents can reuse the comparison.
    const cached = this.layerDirtyCache[layer];
    if (cached?.working === working && cached.saved === saved) return cached.dirty;
    const dirty = !sameSceneLayer(working, saved);
    this.layerDirtyCache[layer] = { working, saved, dirty };
    return dirty;
  }
  hasLayerChanges(layer: SceneLayer) {
    if (this.pendingCombinedMove) return true;
    return (
      (layer === "blockout" && this.blockoutReviewRequired) ||
      this.layerDirty(layer) ||
      !!this.pendingLayers[layer]
    );
  }
  get unconfirmedActorWrites() {
    return Array.from(this.pendingActorHistory, ([edit, write]) => ({
      edit,
      historyWriteId: write.id,
      submissions: write.submissions,
      baseRevision: write.baseRevision,
      actorIndex: write.actorIndex,
      acknowledgedGeometryWrites: write.acknowledgedGeometryWrites,
    }));
  }
  get draftTargets() {
    const targets: (SceneLayer | "sprites")[] = [];
    if (this.hasLayerChanges("blockout")) targets.push("blockout");
    if (this.hasLayerChanges("tileLayers")) targets.push("tileLayers");
    if (this.hasActorChanges || this.actorPositionInput) targets.push("sprites");
    return targets;
  }
  get hasUnresolvedEdits() {
    return this.draftTargets.length > 0;
  }
  get hasActorChanges() {
    return (
      !!this.actorFormDraft ||
      !!this.stagedSprite ||
      this.hasActorCanvasChanges ||
      this.pendingActorHistory.size > 0
    );
  }
  get hasPendingSpritePlacement() {
    return [...this.pendingActorHistory.keys()].some((edit) => edit.op === "place-sprite");
  }
  supersedeBlockoutSave() {
    // A newer revision prevents delayed delivery. Keep the attempted
    // choices for review without changing the working copy or its history.
    const pending = this.pendingLayers.blockout;
    if (pending?.resolution) this.interruptedResolution = pending;
    this.pendingLayers.blockout = undefined;
    this.blockoutReviewRequired = true;
  }
  get blockoutReviewDraft() {
    const { blockout, width, height } = this.scene;
    const pending = this.interruptedResolution;
    if (!pending?.resolution || sameSceneLayer(blockout, pending.value)) return blockout;
    const { previous, choices, draftOnly } = pending.resolution;
    if (draftOnly)
      throw Error("Undo of independent paint after an interrupted resolution needs manual review.");

    // A partial Undo can leave other strokes active. Restore the old value
    // only where Draft won and the stroke has returned to the ancestor.
    // Copying the entire saved side would resurrect unrelated erasures.
    const strokes = new Map<TerrainBrush, Set<number>>();
    for (const { x, y, side } of choices) {
      if (side !== "draft") continue;
      const at = (layer: Blockout) => layer.terrain.find((r) => containsTile(r, x, y))?.kind;
      if (at(blockout) !== at(this.saved.blockout)) continue;
      const brush = at(previous);
      if (!brush) throw Error("The earlier cell value is unavailable.");
      const stroke = strokes.get(brush) ?? new Set<number>();
      stroke.add(y * width + x);
      strokes.set(brush, stroke);
    }
    let draft = blockout;
    for (const [brush, stroke] of strokes)
      draft = paintBlockout(draft, width, height, stroke, brush);
    return draft;
  }
  get canResolveBlockout() {
    return (
      !this.combinedMovePending &&
      !this.pendingCombinedMove &&
      !this.pendingLayers.blockout &&
      !this.past.some(
        (entry) =>
          entry.order >= this.savedBlockoutOrder &&
          ("selectionMove" in entry || ("blockoutDraft" in entry && entry.tileMove)),
      )
    );
  }
  acceptBlockoutResolution(previous: Scene, merged: Scene) {
    this.blockoutReviewRequired = false;
    this.interruptedResolution = undefined;
    // Replace only the gestures that built this draft. Rebase older history
    // against the newest saved side before recording a single local step.
    this.past = this.past.filter((entry) => {
      if (entry.order < this.savedBlockoutOrder || !("blockoutDraft" in entry)) return true;
      if (entry.profileChange !== "saved") return false;
      // Details saved just the scene type. Its inverse must not restore
      // unsaved paint from the moment the type changed.
      entry.blockoutDraft = { ...this.saved.blockout, profile: entry.blockoutDraft.profile };
      return true;
    });
    this.branchHistory();
    this.scene = { ...this.scene, blockout: this.saved.blockout };
    this.refreshSceneLayers(previous);
    if (!sameSceneLayer(previous.blockout, merged.blockout))
      this.changeBlockout("resolve cells", merged.blockout);
  }
  prepareBlockoutHistory(incoming: Blockout) {
    // The proposal isn't acknowledged yet. Dry-run the same patch used
    // by refresh, then only compare immutable inputs during authorization.
    const baseline = this.saved.blockout;
    const past = this.past.map(historyBlockout);
    const future = this.future.map(historyBlockout);
    const unchanged = (stack: SceneHistory[], inputs: (Blockout | undefined)[]) =>
      stack.length === inputs.length &&
      stack.every((entry, index) => historyBlockout(entry) === inputs[index]);
    return {
      preserved: this.rebaseBlockoutHistory(incoming, false),
      current: () =>
        this.saved.blockout === baseline &&
        unchanged(this.past, past) &&
        unchanged(this.future, future),
    };
  }
  private rebaseBlockoutHistory(incoming: Blockout, apply: boolean) {
    let patch: ReturnType<typeof blockoutHistoryPatch> | undefined;
    const update = (entry: SceneHistory) => {
      const blockout = historyBlockout(entry);
      if (!blockout) return true;
      patch ??= blockoutHistoryPatch(this.saved.blockout, incoming);
      const value = patch(blockout);
      if (!value) return false;
      if (!apply) return true;
      if ("selectionMove" in entry) entry.selectionMove.blockout = value;
      else if ("blockoutDraft" in entry) entry.blockoutDraft = value;
      return true;
    };
    if (!apply) return this.past.every(update) && this.future.every(update);
    this.past = this.past.filter(update);
    this.future = this.future.filter(update);
    return true;
  }
  refreshSceneLayers(saved: Scene, accepted?: SceneLayer | "both") {
    const accepts = (layer: SceneLayer) => accepted === "both" || accepted === layer;
    const retain = (layer: SceneLayer) =>
      !accepts(layer) &&
      (this.hasLayerChanges(layer) ||
        (this.combinedMovePending &&
          (this.hasLayerChanges("blockout") || this.hasLayerChanges("tileLayers"))));
    const keepBlockout = retain("blockout");
    const partial = accepts("blockout") && !sameSceneLayer(this.scene.blockout, saved.blockout);
    // Other rooms and layers can refresh while this draft still belongs
    // to the original layer order and connection geometry.
    this.blockoutAncestor = keepBlockout || partial ? this.blockoutStructure : undefined;
    if (accepts("blockout") && !partial) {
      this.savedBlockoutOrder = this.nextHistoryOrder;
      this.blockoutReviewRequired = false;
      this.interruptedResolution = undefined;
    }
    if (
      partial &&
      this.saved.blockout.profile !== saved.blockout.profile &&
      this.scene.blockout.profile === saved.blockout.profile
    ) {
      // More gestures can arrive between a failed Details save and Retry.
      for (let i = this.past.length - 1; i >= 0; i--) {
        const entry = this.past[i];
        if ("blockoutDraft" in entry && entry.profileChange) {
          entry.profileChange = "saved";
          break;
        }
      }
    }
    const keepTiles = retain("tileLayers");
    if (
      !keepBlockout &&
      !accepts("blockout") &&
      !sameSceneLayer(this.saved.blockout, saved.blockout)
    ) {
      this.rebaseBlockoutHistory(saved.blockout, true);
    }
    if (
      !keepTiles &&
      !accepts("tileLayers") &&
      !sameSceneLayer(this.saved.tileLayers, saved.tileLayers)
    ) {
      let patch: ReturnType<typeof tileHistoryPatch> | undefined;
      const update = (entry: SceneHistory) => {
        if (!("tileLayerDraft" in entry || "selectionMove" in entry)) return true;
        patch ??= tileHistoryPatch(
          this.saved.tileLayers,
          saved.tileLayers,
          saved.width,
          saved.height,
        );
        const value = patch(
          "selectionMove" in entry ? entry.selectionMove.tileLayers : entry.tileLayerDraft,
        );
        if (!value) return false;
        if ("selectionMove" in entry) entry.selectionMove.tileLayers = value;
        else entry.tileLayerDraft = value;
        return true;
      };
      this.past = this.past.filter(update);
      this.future = this.future.filter(update);
    }
    this.refreshActors(saved.actors);
    const previous = this.scene;
    this.saved = {
      ...saved,
      actors: this.saved.actors,
      blockout: keepBlockout ? this.saved.blockout : saved.blockout,
      tileLayers: keepTiles ? this.saved.tileLayers : saved.tileLayers,
    };
    this.scene = {
      ...saved,
      actors: previous.actors,
      blockout: keepBlockout || accepts("blockout") ? previous.blockout : saved.blockout,
      tileLayers: keepTiles || accepts("tileLayers") ? previous.tileLayers : saved.tileLayers,
    };
  }
  addTileLayer(layerId: string, name: string) {
    if (!id.test(layerId) || !name.trim()) throw Error("Enter a valid tile layer name and ID.");
    if (this.scene.tileLayers.some((layer) => layer.id === layerId))
      throw Error("Tile layer already exists.");
    this.changeTileLayers("add layer", layerId, [
      ...this.scene.tileLayers,
      { id: layerId, name: name.trim(), hidden: false, tiles: [] },
    ]);
  }
  renameTileLayer(layerId: string, name: string) {
    const layers = this.scene.tileLayers;
    const layer = layers.find(({ id }) => id === layerId);
    if (!layer) throw Error("The tile layer no longer exists.");
    const trimmed = name.trim();
    if (!trimmed) throw Error("Enter a layer name.");
    if (trimmed !== layer.name)
      this.changeTileLayers(
        "rename layer",
        layerId,
        layers.map((entry) => (entry === layer ? { ...layer, name: trimmed } : entry)),
      );
  }
  editTileLayer({ op, layerId }: Extract<ArtworkEdit, { op: "toggle-layer" | "remove-layer" }>) {
    const layers = this.scene.tileLayers;
    const layer = layers.find(({ id }) => id === layerId);
    if (!layer) throw Error("The tile layer no longer exists.");
    if (op === "remove-layer" && layer.locked) throw Error("Unlock the layer before removing it.");
    this.changeTileLayers(
      op === "remove-layer" ? "remove layer" : layer.hidden ? "show layer" : "hide layer",
      layerId,
      op === "toggle-layer"
        ? layers.map((entry) => (entry === layer ? { ...layer, hidden: !layer.hidden } : entry))
        : layers.filter((entry) => entry !== layer),
    );
  }
  reorderTileLayer({
    layerId,
    adjacentLayerId,
    above,
  }: Extract<ArtworkEdit, { op: "reorder-layer" }>) {
    const layers = this.scene.tileLayers;
    const index = layers.findIndex((layer) => layer.id === layerId);
    const neighbor = layers.findIndex((layer) => layer.id === adjacentLayerId);
    if (index < 0) throw Error("The tile layer no longer exists.");
    if (neighbor < 0 || neighbor === index) throw Error("Choose another layer in this scene.");
    const destination = neighbor - (index < neighbor ? 1 : 0) + (above ? 1 : 0);
    if (destination === index) return false;
    const reordered = layers.slice();
    const [moving] = reordered.splice(index, 1);
    reordered.splice(destination, 0, moving);
    this.changeTileLayers("reorder layer", layerId, reordered);
    return true;
  }
  toggleLayerLock(id: string) {
    this.changeTileLayers(
      this.scene.tileLayers.find((layer) => layer.id === id)?.locked
        ? "unlock layer"
        : "lock layer",
      id,
      this.scene.tileLayers.map((layer) =>
        layer.id === id ? { ...layer, locked: layer.locked ? undefined : true } : layer,
      ),
    );
  }
  sampleTile(layerId: string, { x, y }: Point) {
    const layer = this.scene.tileLayers.find((layer) => layer.id === layerId);
    if (layer && !layer.hidden) {
      return layer.tiles.find((tile) => containsTile(tile, x, y))?.tile;
    }
  }
  paintTiles(layerId: string, tile: string | undefined, stroke: ReadonlySet<number>) {
    const { tileLayers, width, height } = this.scene;
    const layer = tileLayers.find((layer) => layer.id === layerId);
    if (!layer || layer.hidden) throw Error("Select a visible tile layer.");
    if (layer.locked) throw Error("Unlock the layer before editing.");
    if (tile !== undefined && !isArtworkReference("tile", tile))
      throw Error("Choose a project tile.");
    const tiles = paintRegions(layer.tiles, "tile", width, height, stroke, tile);
    if (tiles !== layer.tiles) {
      this.changeTileLayers(
        tile === undefined ? "erase" : "paint",
        layerId,
        tileLayers.map((entry) =>
          entry === layer
            ? withMatchingTerrainPlacements({ ...layer, tiles }, width, height)
            : entry,
        ),
      );
    }
  }
  previewTileMove(layerId: string, area: TileArea, destination: Point) {
    const layer = this.scene.tileLayers.find((entry) => entry.id === layerId);
    if (!layer || layer.hidden) throw Error("Select a visible tile layer.");
    if (layer.locked) throw Error("Unlock the layer before editing.");
    const tiles = moveTileRegions(layer.tiles, this.scene, area, destination);
    return tiles === layer.tiles
      ? this.scene.tileLayers
      : this.scene.tileLayers.map((entry) =>
          entry === layer ? moveTerrainPlacements({ ...layer, tiles }, area, destination) : entry,
        );
  }
  moveTiles(layerId: string, area: TileSelection, destination: Point) {
    const layers = area.parts
      ? this.previewAreaMove(layerId, area, destination).tileLayers
      : this.previewTileMove(layerId, area, destination);
    if (layers === this.scene.tileLayers) return false;
    this.changeTileLayers("move", layerId, layers, {
      layerId,
      from: { ...area, x: destination.x, y: destination.y },
      to: area,
    });
    return true;
  }
  previewAreaMove(
    layerId: string,
    area: TileSelection,
    destination: Point,
    includeTerrain = false,
  ): Scene {
    if (includeTerrain) {
      if (layerId === terrainTarget) throw Error("Choose an artwork layer to move with terrain.");
      const { tileLayers } = this.previewAreaMove(layerId, area, destination);
      const { blockout } = this.previewAreaMove(terrainTarget, area, destination);
      return { ...this.scene, tileLayers, blockout };
    }
    if (area.parts) {
      const { width, height } = this.scene;
      if (
        destination.x < 0 ||
        destination.y < 0 ||
        destination.x + area.width > width ||
        destination.y + area.height > height
      )
        throw Error("Keep the full selection inside the scene.");
      const pattern = copyArea(this.scene, layerId, area);
      if (!pattern.tiles.length) throw Error("Select at least one painted cell.");
      if (area.x === destination.x && area.y === destination.y) return this.scene;
      const remaining = paintRegions(
        targetTiles(this.scene, layerId),
        "tile",
        width,
        height,
        areaCells(area, width),
      );
      const moved = pattern.tiles.map((tile) => ({
        ...tile,
        x: tile.x + destination.x,
        y: tile.y + destination.y,
      }));
      if (moved.some((piece) => remaining.some((region) => areasOverlap(piece, region))))
        throw Error("The destination overlaps another tile region on this layer.");
      return this.withAreaTiles(layerId, [...remaining, ...moved], { area, destination });
    }
    if (layerId !== terrainTarget)
      return { ...this.scene, tileLayers: this.previewTileMove(layerId, area, destination) };
    const tiles = moveTileRegions(targetTiles(this.scene, layerId), this.scene, area, destination);
    return this.withAreaTiles(layerId, tiles);
  }
  moveArea(layerId: string, area: TileSelection, destination: Point, includeTerrain = false) {
    if (includeTerrain) {
      if (
        this.blockoutReviewRequired ||
        this.pendingLayers.blockout ||
        this.pendingLayers.tileLayers
      )
        throw Error("Confirm the pending layer save before moving artwork and terrain.");
      const next = this.previewAreaMove(layerId, area, destination, true);
      if (area.x === destination.x && area.y === destination.y) return false;
      this.branchHistory();
      this.recordHistory({
        selectionMove: { blockout: this.scene.blockout, tileLayers: this.scene.tileLayers },
        tileMove: { layerId, from: { ...area, ...destination }, to: area },
      });
      this.group = undefined;
      this.scene = next;
      this.combinedMovePending = true;
      this.trimBlockoutHistory();
      return true;
    }
    if (layerId !== terrainTarget) return this.moveTiles(layerId, area, destination);
    const next = this.previewAreaMove(layerId, area, destination);
    if (sameSceneLayer(next.blockout, this.scene.blockout)) return false;
    this.changeBlockout("move", next.blockout, {
      layerId,
      from: { ...area, ...destination },
      to: area,
    });
    return true;
  }
  private withAreaTiles(
    layerId: string,
    tiles: TileLayer["tiles"],
    move?: { area: TileSelection; destination: Point },
  ): Scene {
    if (layerId === terrainTarget) {
      const terrain = tiles.map(({ tile, ...area }) => ({ ...area, kind: tile }));
      const blockout = decodeBlockout(
        { ...this.scene.blockout, terrain },
        this.scene.width,
        this.scene.height,
      );
      return { ...this.scene, blockout };
    }
    const layer = this.scene.tileLayers.find((entry) => entry.id === layerId);
    if (!layer || layer.hidden || layer.locked) throw Error("Choose a visible, unlocked layer.");
    const updated = { ...layer, tiles };
    const edited = move
      ? moveTerrainPlacements(updated, move.area, move.destination)
      : withMatchingTerrainPlacements(updated, this.scene.width, this.scene.height);
    const layers = this.scene.tileLayers.map((entry) => (entry === layer ? edited : entry));
    return {
      ...this.scene,
      tileLayers: decodeTileLayers(layers, this.scene.width, this.scene.height),
    };
  }
  previewPattern(
    layerId: string,
    pattern: ScenePattern,
    position: Point | readonly Point[],
    overwrite: boolean,
  ) {
    if ((layerId === terrainTarget) !== (pattern.target === "terrain"))
      throw Error("Choose the matching editing target.");
    return this.previewPatterns(
      layerId,
      () => pattern,
      position,
      overwrite ? "overwrite" : "paste",
    );
  }
  previewRandomArtwork(
    layerId: string,
    brush: RandomArtworkPattern,
    position: Point | readonly Point[],
  ) {
    if (layerId === terrainTarget) throw Error("Choose an artwork layer.");
    return this.previewPatterns(layerId, brush.at, position, "random");
  }
  private previewPatterns(
    layerId: string,
    patternAt: (point: Point) => ScenePattern,
    position: Point | readonly Point[],
    mode: "paste" | "overwrite" | "random",
  ) {
    const positions = "x" in position ? [position] : position;
    const entries = positions.map((point) => ({ point, pattern: patternAt(point) }));
    const footprints = entries.map(({ point, pattern }) => ({
      ...point,
      width: pattern.width,
      height: pattern.height,
    }));
    if (
      footprints.some(
        (bounds) =>
          bounds.x < 0 ||
          bounds.y < 0 ||
          bounds.x + bounds.width > this.scene.width ||
          bounds.y + bounds.height > this.scene.height,
      )
    )
      throw Error("Keep the full pattern inside the scene.");
    let tiles = targetTiles(this.scene, layerId);
    const placed = entries.flatMap(({ point, pattern }) =>
      pattern.tiles.map((region) => ({
        ...region,
        x: region.x + point.x,
        y: region.y + point.y,
      })),
    );
    if (mode === "paste") {
      const footprint = entries[0]?.pattern.paintedCellsOnly ? placed : footprints;
      if (footprint.some((piece) => tiles.some((region) => areasOverlap(region, piece))))
        throw Error("The destination contains painted cells.");
    }
    const covered = new Set<number>();
    if (mode !== "paste") {
      for (const region of placed)
        for (const cell of areaCells(region, this.scene.width)) covered.add(cell);
      tiles =
        mode === "random"
          ? clearArtworkStampStroke(tiles, footprints, covered, this.scene.width)
          : paintRegions(tiles, "tile", this.scene.width, this.scene.height, covered);
    }
    const next = this.withAreaTiles(layerId, [...tiles, ...placed]);
    const stamps = entries.flatMap(({ point, pattern }) =>
      pattern.tiled?.width === 2 && pattern.tiled.height === 2
        ? [{ ...point, cells: pattern.tiled.cells }]
        : [],
    );
    if (stamps.length === 0) return next;
    if (mode === "paste")
      for (const region of placed)
        for (const cell of areaCells(region, this.scene.width)) covered.add(cell);
    return {
      ...next,
      tileLayers: next.tileLayers.map((layer) =>
        layer.id === layerId
          ? {
              ...layer,
              terrainPlacements: [
                ...(layer.terrainPlacements ?? []).filter(
                  (placement) =>
                    ![...areaCells(terrainPlacementArea(placement), this.scene.width)].some(
                      (cell) => covered.has(cell),
                    ),
                ),
                ...stamps,
              ],
            }
          : layer,
      ),
    };
  }
  placePattern(
    layerId: string,
    pattern: ScenePattern,
    position: Point | readonly Point[],
    overwrite: boolean,
  ) {
    const next = this.previewPattern(layerId, pattern, position, overwrite);
    const operation = overwrite ? "stamp" : "paste";
    if (layerId === terrainTarget) this.changeBlockout(operation, next.blockout);
    else this.changeTileLayers(operation, layerId, next.tileLayers);
  }
  placeRandomArtwork(
    layerId: string,
    brush: RandomArtworkPattern,
    position: Point | readonly Point[],
  ) {
    this.changeTileLayers(
      "random paint",
      layerId,
      this.previewRandomArtwork(layerId, brush, position).tileLayers,
    );
  }
  applyTerrainLayer(previous: TileLayer, layer: TileLayer, erase: boolean) {
    if (layer.id !== previous.id || !this.scene.tileLayers.includes(previous))
      throw Error("The artwork layer changed. Try the terrain stroke again.");
    this.changeTileLayers(
      erase ? "erase terrain" : "paint terrain",
      layer.id,
      this.scene.tileLayers.map((entry) => (entry === previous ? layer : entry)),
    );
  }
  private changeTileLayers(
    operation: string,
    layerId: string,
    tileLayers: TileLayer[],
    tileMove?: TileMoveHistory,
  ) {
    this.branchHistory();
    this.recordHistory({ tileLayerDraft: this.scene.tileLayers, operation, layerId, tileMove });
    this.group = undefined;
    const previous = this.scene.tileLayers;
    const prior = this.tileOrigins.get(previous);
    const origins = new Map<string, string | undefined>();
    // A retained draft can span several catalog revisions. Never attach
    // the first stroke's entire catalog to subsequent paint. If the same
    // ID spans versions, conservatively refuse even after a catalog revert.
    // Undo can restore a pre-save stack with no recorded origin.
    const unknown = new Set<string>();
    if (!prior && this.layerDirty("tileLayers")) {
      for (const layer of previous)
        for (const { tile } of layer.tiles) if (tile.startsWith("tile:")) unknown.add(tile);
    }
    for (const layer of tileLayers) {
      for (const { tile } of layer.tiles) {
        if (!tile.startsWith("tile:") || origins.has(tile)) continue;
        const current = this.tileVersions?.get(tile);
        const uncertain = unknown.has(tile) || (prior?.has(tile) && prior.get(tile) !== current);
        origins.set(tile, uncertain ? undefined : current);
      }
    }
    this.tileOrigins.set(tileLayers, origins);
    this.scene = { ...this.scene, tileLayers };
  }
  paintBlockout(stroke: ReadonlySet<number>, brush: TerrainBrush) {
    const { blockout, width, height } = this.scene;
    const next = paintBlockout(blockout, width, height, stroke, brush);
    if (next === blockout) return;
    this.changeBlockout(brush === "erase" ? "erase terrain" : "paint terrain", next);
  }
  paintCollisionOverrides(stroke: ReadonlySet<number>, brush: CollisionOverrideBrush) {
    const { blockout, width, height } = this.scene;
    const next = paintCollisionOverrides(blockout, width, height, stroke, brush);
    if (next !== blockout)
      this.changeBlockout(
        brush === "clear" ? "clear collision override" : "paint collision override",
        next,
      );
  }
  editBlockoutElement(edit: BlockoutElementEdit) {
    const { blockout, width, height } = this.scene;
    const { elements } = blockout;
    let next: Blockout;
    let operation: string;
    if (edit.op === "profile") {
      operation = "change scene type";
      next = { ...blockout, profile: edit.profile };
    } else {
      const existing = edit.id
        ? elements.find(({ id }) => id === edit.id)
        : edit.op === "place" && edit.kind === "player-spawn"
          ? elements.find(({ kind }) => kind === "player-spawn")
          : undefined;
      if (edit.id && !existing) throw Error("This marker or guide no longer exists.");
      if (edit.op === "remove") {
        operation = existing
          ? "remove " + elementKinds[existing.kind].label.toLowerCase()
          : "remove marker";
        next = { ...blockout, elements: elements.filter((element) => element !== existing) };
      } else {
        operation = (existing ? "edit " : "place ") + elementKinds[edit.kind].label.toLowerCase();
        const element = {
          id: existing?.id ?? `element-${crypto.randomUUID()}`,
          kind: edit.kind,
          ...edit.area,
          label: edit.label === undefined ? existing?.label : edit.label.trim() || undefined,
        };
        next = {
          ...blockout,
          elements: existing
            ? elements.map((entry) => (entry === existing ? element : entry))
            : [...elements, element],
        };
      }
    }
    const validated = decodeBlockout(next, width, height);
    if (!sameSceneLayer(blockout, validated)) this.changeBlockout(operation, validated);
  }
  private changeBlockout(operation: string, next: Blockout, tileMove?: TileMoveHistory) {
    this.branchHistory();
    if (!this.hasLayerChanges("blockout")) this.blockoutAncestor = undefined;
    this.recordHistory({
      blockoutDraft: this.scene.blockout,
      operation,
      tileMove,
      profileChange: this.scene.blockout.profile === next.profile ? undefined : "draft",
    });
    this.group = undefined;
    this.scene = { ...this.scene, blockout: next };
    this.trimBlockoutHistory();
  }
  // Draft snapshots retain the gesture when advancing in either direction. Look up the
  // current layer name by ID, falling back to the snapshot for removed layers.
  describeHistory(direction: HistoryDirection) {
    const entry = this.stack(direction).at(-1);
    if (!entry) return;
    if ("resize" in entry) return "resize · Scene";
    if ("selectionMove" in entry) return "move · Artwork + Blockout";
    if ("blockoutDraft" in entry) return entry.operation + " · Blockout";
    if ("actorDraft" in entry) return entry.operation + " · Sprites";
    if ("tileLayerDraft" in entry) {
      const layer =
        this.scene.tileLayers.find((layer) => layer.id === entry.layerId) ??
        entry.tileLayerDraft.find((layer) => layer.id === entry.layerId);
      return entry.operation + " · Artwork · " + (layer?.name ?? entry.layerId);
    }
    if (!("artwork" in entry) || !entry.artwork) return;
    // Confirmed edits store the inverse on Undo. An unresolved submission still
    // contains its original command until its receipt arrives.
    const edit = entry.artwork;
    switch (edit.op) {
      case "edit-actor":
        return "edit actor · Sprites";
      case "move-actor":
        return "move · Sprites";
      case "move-tiles":
        return "move · Artwork";
      case "restore-layers":
        return "layer edit · Artwork";
      case "place-sprite":
        return "placement · Sprites";
      case "remove-actor":
        return direction === "redo" ||
          entry.branchedRedo ||
          this.pendingActorRemovals.get(edit.actorId) === edit
          ? "removal · Sprites"
          : "placement · Sprites";
      case "restore-actor":
        return direction === "redo" || entry.branchedRedo
          ? "placement · Sprites"
          : "removal · Sprites";
    }
  }
  canRestoreLayer(id: string) {
    const containsLayer = (entry: SceneHistory) =>
      "tileLayerDraft" in entry && entry.tileLayerDraft.some((layer) => layer.id === id);
    return this.past.some(containsLayer) || this.future.some(containsLayer);
  }
  // An erased group can contain many IDs. Walk the history snapshots once,
  // only when the working actors no longer cover the selection.
  addRestorableActorIds(ids: Set<string>) {
    for (const stack of [this.past, this.future]) {
      for (const entry of stack) {
        if ("actorDraft" in entry) {
          for (const actor of entry.actorDraft) ids.add(actor.id);
        } else if ("artwork" in entry) {
          const edit = entry.artwork;
          if (edit?.op === "restore-actor" && edit.expectedActor) ids.add(edit.expectedActor.id);
          // The inverse is recorded after the service snapshot has been accepted.
          if (edit?.op === "remove-actor" && this.pendingActorHistory.has(edit))
            ids.add(edit.actorId);
        }
      }
    }
  }
  hasDraftHistory(direction: HistoryDirection) {
    const entry = this.stack(direction).at(-1);
    return (
      !!entry &&
      ("blockoutDraft" in entry ||
        "tileLayerDraft" in entry ||
        "selectionMove" in entry ||
        "actorDraft" in entry)
    );
  }
  restoreDraft(direction: HistoryDirection) {
    const entry = this.stack(direction).at(-1);
    if (!entry) return;
    if ("actorDraft" in entry) {
      this.advanceHistory(direction, { actorDraft: this.scene.actors, operation: entry.operation });
      this.scene = { ...this.scene, actors: entry.actorDraft };
      return;
    }
    if ("selectionMove" in entry) {
      const { tileMove, selectionMove } = entry;
      this.advanceHistory(direction, {
        selectionMove: { blockout: this.scene.blockout, tileLayers: this.scene.tileLayers },
        tileMove: { layerId: tileMove.layerId, from: tileMove.to, to: tileMove.from },
      });
      this.scene = { ...this.scene, ...selectionMove };
      this.combinedMovePending = true;
      return tileMove;
    }
    if ("blockoutDraft" in entry) {
      const move = entry.tileMove;
      this.advanceHistory(direction, {
        blockoutDraft: this.scene.blockout,
        operation: entry.operation,
        profileChange: entry.profileChange,
        tileMove: move && { layerId: move.layerId, from: move.to, to: move.from },
      });
      this.scene = { ...this.scene, blockout: entry.blockoutDraft };
      return move;
    } else if ("tileLayerDraft" in entry) {
      const { tileMove } = entry;
      this.advanceHistory(direction, {
        tileLayerDraft: this.scene.tileLayers,
        operation: entry.operation,
        layerId: entry.layerId,
        tileMove: tileMove && { layerId: tileMove.layerId, from: tileMove.to, to: tileMove.from },
      });
      this.scene = { ...this.scene, tileLayers: entry.tileLayerDraft };
      return tileMove;
    }
  }
  get dirty() {
    return JSON.stringify(this.scene) !== JSON.stringify(this.baseline);
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  apply(op: MoveActor, group?: symbol) {
    if (this.restoringBlockout) throw Error("Wait for the blockout history change to finish.");
    const actor = this.scene.actors.find((a) => a.id === op.actor);
    if (!actor) throw Error("Unknown actor");
    const extent = op.axis === "x" ? "width" : "height";
    const max = this.scene[extent] * pixelsPerTile - actor[extent];
    if (!Number.isInteger(op.value) || op.value < 0 || op.value > max)
      throw Error(`Enter a whole number from 0 to ${max}.`);
    if (actor[op.axis] === op.value) return;
    this.branchHistory();
    if (!group || this.group !== group) this.recordHistory({ actors: this.scene.actors });
    this.group = group;
    this.scene = {
      ...this.scene,
      actors: this.scene.actors.map((a) => (a.id === op.actor ? { ...a, [op.axis]: op.value } : a)),
    };
  }
  undo() {
    this.restoreActors("undo");
  }
  redo() {
    this.restoreActors("redo");
  }
  private stack(direction: HistoryDirection) {
    return direction === "undo" ? this.past : this.future;
  }
  private recordHistory<T extends HistoryChange>(change: T, order = this.nextHistoryOrder++) {
    const entry = { ...change, order };
    let index = this.past.length;
    while (index > 0 && this.past[index - 1].order > order) index--;
    this.past.splice(index, 0, entry);
    return entry;
  }
  private branchHistory(before = this.nextHistoryOrder) {
    // Revision-checked redos keep their submission order even when their responses are lost.
    this.future = this.future.filter((entry) => {
      if (entry.order >= before) return true;
      const redo =
        "artwork" in entry &&
        (entry.artwork?.op === "restore-actor" ||
          entry.artwork?.op === "remove-actor" ||
          entry.artwork?.op === "edit-actor")
          ? entry.artwork
          : undefined;
      const pending = redo && this.pendingActorHistory.get(redo);
      if (redo && pending) this.recordHistory({ artwork: redo, branchedRedo: true }, pending.order);
      return false;
    });
  }
  private advanceHistory(
    direction: HistoryDirection,
    current: HistoryChange,
    order?: number,
    index = this.stack(direction).length - 1,
  ) {
    this.stack(direction).splice(index, 1);
    if (direction === "redo") this.recordHistory(current, order);
    else this.future.push({ ...current, order: this.nextHistoryOrder++ });
    this.group = undefined;
  }
  private restoreActors(direction: HistoryDirection) {
    const entry = this.stack(direction).at(-1);
    if (!entry || !("actors" in entry) || this.restoringBlockout) return;
    this.advanceHistory(direction, { actors: this.scene.actors });
    this.scene = {
      ...this.scene,
      actors: this.scene.actors.map(
        (actor) => entry.actors.find(({ id }) => id === actor.id) ?? actor,
      ),
    };
  }
  private trimBlockoutHistory() {
    let blockoutSteps = 0;
    for (let i = this.past.length - 1; i >= 0; i--) {
      const entry = this.past[i];
      if (
        ("blockoutDraft" in entry ||
          "selectionMove" in entry ||
          ("blockout" in entry && entry.blockout)) &&
        ++blockoutSteps > maxBlockoutUndoSteps
      ) {
        this.past.splice(i, 1);
        return;
      }
    }
  }
  beginBlockoutEdit() {
    const entry: Extract<SceneHistory, { blockout: unknown }> = this.recordHistory({
      blockout: undefined,
    });
    this.group = undefined;
    return (previous?: Blockout) => {
      if (previous && JSON.stringify(previous) !== JSON.stringify(this.baseline.blockout)) {
        entry.blockout = previous;
        this.branchHistory();
        this.trimBlockoutHistory();
      } else {
        this.past.splice(this.past.indexOf(entry), 1);
      }
    };
  }
  hasBlockoutHistory(direction: HistoryDirection) {
    const entry = this.stack(direction).at(-1);
    return !!entry && "blockout" in entry && entry.blockout !== undefined;
  }
  async restoreBlockoutHistory(
    direction: HistoryDirection,
    save: (layer: Blockout) => Promise<void>,
  ) {
    const entry = this.stack(direction).at(-1);
    if (!entry || !("blockout" in entry) || !entry.blockout || this.restoringBlockout) return;
    this.restoringBlockout = true;
    const current = this.baseline.blockout;
    try {
      await save(entry.blockout);
      this.advanceHistory(direction, { blockout: current });
    } finally {
      this.restoringBlockout = false;
    }
  }
}
export class Workspace {
  worldView = { ...defaultView };
  desk: "world" | "scene" = "world";
  selected: string | undefined;
  objects = new Map<string, string>();
  positions = new Map<string, Point>();
  documents = new Map<string, SceneDocument>();
  gbcCameras = new Map<string, Point>();
  sceneModes = new Map<string, SceneMode>();
  layerScrollTops = new Map<string, number>();
  actorScrollTops = new Map<string, number>();
  tileLayerSelections = new Map<string, string>();
  private artworkPacks = new Map<string, Partial<Record<ArtworkAsset["kind"], string>>>();
  clipboard?: ScenePattern;
  actorClipboard: readonly Actor[] = [];
  readonly actorHandoff = new ActorHandoff();
  actorSelections = new Map<string, string[]>();
  selectActors(sceneId: string, ids: string[]) {
    this.actorHandoff.clear();
    this.actorSelections.set(sceneId, ids);
  }
  spritePalette = new Map<string, string>();
  tileAreaSelections = new Map<string, { layerId: string; area: TileSelection }>();
  detachedBlockouts = new Map<number, SceneDocument>();
  private readonly deletedSceneDrafts = new WeakSet<SceneDocument>();
  private nextDetachedBlockout = 0;
  camera: Camera = { x: 0, y: 0, zoom: 1 };
  private retainedSceneCameras = new Map<string, SceneCamera>();
  private sceneCamera: SceneCamera = { ...fittedSceneCamera };
  constructor(private saved: Snapshot) {
    const snapshot = this.saved;
    this.selected = snapshot.project.scenes[0]?.id;
    for (const scene of snapshot.project.scenes) {
      this.documents.set(scene.id, new SceneDocument(scene, snapshot.tileImageVersions));
      this.positions.set(scene.id, { ...scene.world });
    }
  }
  artworkPack(sceneId: string, kind: ArtworkAsset["kind"]) {
    return this.artworkPacks.get(sceneId)?.[kind] ?? "";
  }
  selectArtworkPack(sceneId: string, kind: ArtworkAsset["kind"], packId: string) {
    const selection = this.artworkPacks.get(sceneId) ?? {};
    if (packId && this.saved.artworkImportIDs?.has(packId)) selection[kind] = packId;
    else delete selection[kind];
    if (selection.tile || selection.sprite) this.artworkPacks.set(sceneId, selection);
    else this.artworkPacks.delete(sceneId);
  }
  private setSnapshot(next: Snapshot) {
    if (next.revision !== this.saved.revision) this.actorHandoff.clear();
    const catalogChanged = next.artworkCatalogKey !== this.saved.artworkCatalogKey;
    if (next.tileImageVersions !== this.saved.tileImageVersions)
      for (const doc of this.documents.values()) doc.updateTileCatalog(next.tileImageVersions);
    this.saved = next;
    if (!catalogChanged) return;
    for (const [sceneId, selection] of this.artworkPacks) {
      for (const kind of ["tile", "sprite"] as const) {
        const id = selection[kind];
        if (id && !next.artworkImportIDs?.has(id)) this.selectArtworkPack(sceneId, kind, "");
      }
    }
  }
  get snapshot() {
    return this.saved;
  }
  get dirtySceneIds() {
    const detached = new Set<string>();
    for (const doc of this.detachedBlockouts.values()) {
      if (!this.deletedSceneDrafts.has(doc)) detached.add(doc.scene.id);
    }
    const ids = new Set<string>();
    for (const [id, doc] of this.documents) {
      const position = this.positionFor(id);
      const { world } = doc.baseline;
      if (
        detached.has(id) ||
        doc.hasUnresolvedEdits ||
        position.x !== world.x ||
        position.y !== world.y
      )
        ids.add(id);
    }
    return ids;
  }
  get viewportCamera() {
    return this.desk === "scene" ? this.sceneCamera : this.camera;
  }
  sceneMode(id: string): SceneMode {
    return this.sceneModes.get(id) ?? "blockout";
  }
  // Reconcile against the working copy. Unsaved layers and actors can be valid targets.
  private reconcileSelection(document: SceneDocument) {
    const { id, actors, tileLayers } = document.scene;
    // Keep selections dormant while Undo or Redo can restore their targets.
    // The inspector and canvas only expose IDs present in the working scene.
    const missingLayer = (layerId: string) =>
      !tileLayers.some((layer) => layer.id === layerId) && !document.canRestoreLayer(layerId);
    const area = this.tileAreaSelections.get(id);
    if (area && area.layerId !== terrainTarget && missingLayer(area.layerId))
      this.tileAreaSelections.delete(id);
    const layer = this.tileLayerSelections.get(id);
    if (layer && missingLayer(layer)) {
      this.tileLayerSelections.delete(id);
      this.layerScrollTops.delete(id);
    }
    const selected = this.actorSelections.get(id);
    const object = this.objects.get(id);
    if (!selected?.length && !object) return;
    const actorIds = new Set(actors.map((actor) => actor.id));
    if (object && !actorIds.has(object)) this.objects.delete(id);
    if (selected?.some((actorId) => !actorIds.has(actorId))) {
      document.addRestorableActorIds(actorIds);
      const retained = selected.filter((actorId) => actorIds.has(actorId));
      if (retained.length !== selected.length) this.actorSelections.set(id, retained);
    }
  }
  openScene(id: string, retainCamera = false) {
    this.reconcileSelection(this.documentFor(id));
    this.selected = id;
    if (retainCamera) {
      let camera = this.retainedSceneCameras.get(id);
      if (!camera) {
        camera = { x: 0, y: 0, zoom: 0 };
        this.retainedSceneCameras.set(id, camera);
      }
      this.sceneCamera = camera;
    } else this.resetSceneCamera();
    this.desk = "scene";
  }
  resetSceneCamera() {
    this.sceneCamera = { ...fittedSceneCamera };
  }
  acceptSettings(next: Snapshot, sceneId?: string) {
    if (next.project.id !== this.saved.project.id) throw Error("The open project changed.");
    if (sceneId) {
      const scene = next.project.scenes.find((s) => s.id === sceneId);
      if (!scene) throw Error("The selected scene was removed.");
      this.documentFor(sceneId).acceptSceneMetadata(scene, false, false);
    }
    this.setSnapshot(next);
  }
  acceptArtworkImport(next: Snapshot) {
    if (JSON.stringify(next.project) !== JSON.stringify(this.saved.project)) {
      throw Error("Saved scene data changed. Review those changes before importing again.");
    }
    this.setSnapshot(next);
  }
  acceptSceneAdditions(next: Snapshot) {
    const current = this.saved.project;
    const scenes = next.project.scenes;
    if (
      next.project.id !== current.id ||
      next.project.name !== current.name ||
      scenes.length < current.scenes.length ||
      current.scenes.some((scene, index) => JSON.stringify(scene) !== JSON.stringify(scenes[index]))
    ) {
      throw Error(
        "Existing project data changed on disk. Reopen the project to load those changes.",
      );
    }
    for (const scene of scenes.slice(current.scenes.length)) {
      this.documents.set(scene.id, new SceneDocument(scene, next.tileImageVersions));
      this.positions.set(scene.id, { ...scene.world });
    }
    this.setSnapshot(next);
  }
  acceptSceneAction(
    next: Snapshot,
    target: string,
    action: "rename" | "color" | "delete" | "position" | "connection" | "blockout" | "artwork",
    edit?: ArtworkEdit,
    updateWorkingActor = false,
  ) {
    const current = this.saved.project;
    const expected =
      action === "delete" ? current.scenes.filter((s) => s.id !== target) : current.scenes;
    const previous = current.scenes.find((s) => s.id === target);
    const updated = next.project.scenes.find((s) => s.id === target);
    const addedActor =
      edit?.op === "place-sprite" &&
      previous &&
      updated?.actors.length === previous.actors.length + 1 &&
      (!edit.actorId || updated.actors.at(-1)?.id === edit.actorId)
        ? updated.actors.at(-1)
        : undefined;
    const restoredActor =
      edit?.op === "restore-actor" ? updated?.actors[edit.actorIndex] : undefined;
    const actorUpdate = edit?.op === "move-actor" || edit?.op === "edit-actor";
    const affected = actorUpdate || edit?.op === "remove-actor" ? edit.actorId : undefined;
    const previousIndex = previous?.actors.findIndex((actor) => actor.id === affected) ?? -1;
    const previousActor = previous?.actors[previousIndex];
    const editedActor = actorUpdate ? updated?.actors[previousIndex] : undefined;
    if (
      actorUpdate &&
      (!editedActor ||
        editedActor.x !== edit.position.x ||
        editedActor.y !== edit.position.y ||
        (edit.op === "edit-actor" &&
          JSON.stringify(editedActor.footprint ?? null) !== JSON.stringify(edit.footprint)))
    )
      throw Error("The service could not confirm the saved actor geometry.");
    const comparableActors = (actors: Actor[]) => {
      if (addedActor) return actors.slice(0, -1);
      if (edit?.op === "restore-actor" && restoredActor) {
        return [...actors.slice(0, edit.actorIndex), ...actors.slice(edit.actorIndex + 1)];
      }
      if (edit?.op === "remove-actor" && previousActor) {
        return [...actors.slice(0, previousIndex), previousActor, ...actors.slice(previousIndex)];
      }
      if (editedActor && previousActor) {
        const { x, y, footprint } = previousActor;
        return actors.map((actor) =>
          actor.id === affected
            ? { ...actor, x, y, ...(edit?.op === "edit-actor" && { footprint }) }
            : actor,
        );
      }
      return actors;
    };
    const comparable = (scene: Scene) =>
      scene.id === target && action !== "delete"
        ? {
            ...scene,
            name: action === "rename" ? previous?.name : scene.name,
            color: action === "color" ? previous?.color : scene.color,
            world: action === "position" ? previous?.world : scene.world,
            entrances: action === "connection" ? previous?.entrances : scene.entrances,
            exits: action === "connection" ? previous?.exits : scene.exits,
            blockout: action === "blockout" ? previous?.blockout : scene.blockout,
            tileLayers: action === "artwork" ? previous?.tileLayers : scene.tileLayers,
            actors: comparableActors(scene.actors),
          }
        : scene;
    if (
      !previous ||
      next.project.id !== current.id ||
      next.project.name !== current.name ||
      next.project.scenes.length !== expected.length ||
      next.project.scenes.some(
        (scene, index) => JSON.stringify(comparable(scene)) !== JSON.stringify(expected[index]),
      )
    )
      throw Error(
        "Existing project data changed on disk. Reopen the project to load those changes.",
      );

    if (action === "delete") {
      this.markDeletedSceneDrafts(target);
      this.documents.delete(target);
      this.retainedSceneCameras.delete(target);
      this.sceneModes.delete(target);
      this.layerScrollTops.delete(target);
      this.actorScrollTops.delete(target);
      this.actorSelections.delete(target);
      this.gbcCameras.delete(target);
      this.positions.delete(target);
      this.objects.delete(target);
      this.artworkPacks.delete(target);
      this.spritePalette.delete(target);
      this.tileLayerSelections.delete(target);
      this.tileAreaSelections.delete(target);
      if (this.selected === target) {
        this.selected = next.project.scenes[0]?.id;
        this.desk = "world";
      }
    } else if (updated) {
      const document = this.documentFor(target);
      document.acceptSceneMetadata(
        updated,
        action === "blockout",
        action === "artwork" && !addedActor && !restoredActor && !previousActor,
      );
      if (addedActor) document.acceptPlacedActor(addedActor, updated.actors.length - 1);
      if (restoredActor && edit?.op === "restore-actor")
        document.acceptPlacedActor(restoredActor, edit.actorIndex, edit.position);
      if (editedActor) document.acceptActorUpdate(editedActor, updateWorkingActor);
      if (edit?.op === "remove-actor" && previousActor) {
        document.forgetActor(edit.actorId);
      }
      this.reconcileSelection(document);
    }
    this.setSnapshot(next);
  }
  compatibleSceneIn(next: Snapshot, id: string) {
    if (next.project.id !== this.saved.project.id) throw Error("The open project changed.");
    const scene = next.project.scenes.find((scene) => scene.id === id);
    const before = this.documentFor(id).baseline;
    if (scene?.width === before.width && scene.height === before.height) return scene;
  }
  private markDeletedSceneDrafts(sceneId: string) {
    for (const doc of this.detachedBlockouts.values()) {
      if (doc.scene.id === sceneId) this.deletedSceneDrafts.add(doc);
    }
  }
  refreshSceneSnapshot(next: Snapshot, target?: string, accepted?: SceneLayer | "both") {
    if (next.project.id !== this.saved.project.id) throw Error("The open project changed.");

    const documents = new Map<string, SceneDocument>();
    const positions = new Map<string, Point>();
    for (const scene of next.project.scenes) {
      const document = this.documents.get(scene.id);
      const position = this.positions.get(scene.id);
      const originalPosition = document?.baseline.world;
      const hasPositionDraft =
        position &&
        originalPosition &&
        (position.x !== originalPosition.x || position.y !== originalPosition.y);
      const sameSize =
        scene.width === document?.baseline.width && scene.height === document?.baseline.height;
      if (document && sameSize) {
        document.refreshSceneLayers(scene, scene.id === target ? accepted : undefined);
        this.reconcileSelection(document);
        documents.set(scene.id, document);
      } else documents.set(scene.id, new SceneDocument(scene, next.tileImageVersions));
      positions.set(scene.id, { ...(hasPositionDraft ? position : scene.world) });
    }
    for (const [id, document] of this.documents) {
      const replacement = documents.get(id);
      if (replacement === document) continue;
      if (document.hasUnresolvedEdits) {
        this.detachedBlockouts.set(this.nextDetachedBlockout++, document);
      }
      if (!replacement) {
        this.sceneModes.delete(id);
        this.actorSelections.delete(id);
        this.spritePalette.delete(id);
        this.markDeletedSceneDrafts(id);
        this.artworkPacks.delete(id);
      }
      this.objects.delete(id);
      this.layerScrollTops.delete(id);
      this.actorScrollTops.delete(id);
      this.gbcCameras.delete(id);
      this.tileLayerSelections.delete(id);
      this.tileAreaSelections.delete(id);
      if (
        replacement?.scene.width !== document.scene.width ||
        replacement.scene.height !== document.scene.height
      ) {
        this.retainedSceneCameras.delete(id);
      }
    }
    this.documents = documents;
    this.positions = positions;
    this.setSnapshot(next);
    if (!this.selected) return;
    if (!documents.has(this.selected)) {
      this.selected = next.project.scenes[0]?.id;
      this.desk = "world";
    } else if (this.desk === "scene" && !this.retainedSceneCameras.has(this.selected)) {
      this.openScene(this.selected, true);
    }
  }
  documentFor(id: string | undefined) {
    const document = id && this.documents.get(id);
    if (!document) throw Error(`Unknown scene: ${id}`);
    return document;
  }
  moveSceneArea(
    id: string,
    layerId: string,
    area: TileSelection,
    destination: Point,
    includeTerrain = false,
  ) {
    if (!this.documentFor(id).moveArea(layerId, area, destination, includeTerrain)) return false;
    this.tileAreaSelections.set(id, { layerId, area: { ...area, ...destination } });
    return true;
  }
  restoreSceneDraft(id: string, direction: HistoryDirection) {
    const move = this.documentFor(id).restoreDraft(direction);
    const selection = this.tileAreaSelections.get(id);
    if (!move || selection?.layerId !== move.layerId) return;
    const { area } = selection;
    const { from, to, layerId } = move;
    if (
      area.x === from.x &&
      area.y === from.y &&
      area.width === from.width &&
      area.height === from.height
    ) {
      this.tileAreaSelections.set(id, { layerId, area: { ...area, x: to.x, y: to.y } });
    }
  }
  positionFor(id: string | undefined) {
    const position = id && this.positions.get(id);
    if (!position) throw Error(`Missing world position for scene: ${id}`);
    return position;
  }
  get active() {
    return this.documentFor(this.selected);
  }
  get layoutDirty() {
    return this.snapshot.project.scenes.some((s) => {
      const p = this.positionFor(s.id);
      return p.x !== s.world.x || p.y !== s.world.y;
    });
  }
}
