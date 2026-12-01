import type { Entrance, Point, Scene } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";
import { resolveTopDownCollision } from "./top-down-collision.js";

export const ticksPerSecond = 60;
const directionSteps = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
} as const;
export type Direction = keyof typeof directionSteps;

export function startTopDown(
  scene: Pick<Scene, "width" | "height" | "blockout"> & Partial<Pick<Scene, "actors">>,
  entrance?: Entrance,
) {
  if (scene.blockout.profile !== "top-down")
    throw Error(
      "This preview supports top-down movement. Choose Top-down in Blockout → Setup to play this scene.",
    );
  const spawn =
    entrance ?? scene.blockout.elements.find((element) => element.kind === "player-spawn");
  if (!spawn)
    throw Error("In Blockout, open Markers and guides and add a Player spawn on an open tile.");

  const blockerAt = resolveTopDownCollision(
    scene.width,
    scene.height,
    scene.blockout.terrain,
    scene.actors ?? [],
    scene.blockout.collisionOverrides,
  );
  if (blockerAt(spawn.x, spawn.y)?.blocked)
    throw Error(
      entrance
        ? `${entrance.name} is on a blocked tile.`
        : "The player spawn is on a blocked tile. Move the spawn or remove the blocker before playing.",
    );

  const start: Point = { x: spawn.x * pixelsPerTile, y: spawn.y * pixelsPerTile };
  const player = { ...start };
  let ticks = 0;

  function step(direction?: Direction) {
    ticks++;
    if (!direction) return;
    const delta = directionSteps[direction];
    const x = player.x + delta.x;
    const y = player.y + delta.y;
    const left = Math.floor(x / pixelsPerTile);
    const top = Math.floor(y / pixelsPerTile);
    const right = Math.floor((x + pixelsPerTile - 1) / pixelsPerTile);
    const bottom = Math.floor((y + pixelsPerTile - 1) / pixelsPerTile);
    if (left < 0 || top < 0 || right >= scene.width || bottom >= scene.height) return;
    // A one-tile player can straddle as many as four terrain cells between grid lines.
    for (let row = top; row <= bottom; row++)
      for (let col = left; col <= right; col++) if (blockerAt(col, row)?.blocked) return;
    player.x = x;
    player.y = y;
  }
  return {
    player,
    step,
    get seconds() {
      return ticks / ticksPerSecond;
    },
    restart() {
      Object.assign(player, start);
      ticks = 0;
    },
  };
}
