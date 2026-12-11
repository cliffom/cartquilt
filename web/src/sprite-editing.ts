import type { Actor, Point, Scene } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";
import type { TileArea } from "./grid-geometry.js";

export type SpriteTool = "select" | "marquee" | "move" | "erase" | "place" | "paste";

export function spriteAt(actors: readonly Actor[], { x, y }: Point) {
  for (let index = actors.length - 1; index >= 0; index--) {
    const actor = actors[index];
    if (x >= actor.x && x < actor.x + actor.width && y >= actor.y && y < actor.y + actor.height)
      return actor;
  }
}

export function spritesIn(actors: readonly Actor[], box: TileArea) {
  return actors
    .filter(
      (actor) =>
        actor.x < box.x + box.width &&
        box.x < actor.x + actor.width &&
        actor.y < box.y + box.height &&
        box.y < actor.y + actor.height,
    )
    .map(({ id }) => id);
}

export function offsetSprites(actors: readonly Actor[], delta: Point) {
  return actors.map((actor) => ({ ...actor, x: actor.x + delta.x, y: actor.y + delta.y }));
}

export function spritesFit(actors: readonly Actor[], scene: Scene) {
  return actors.every(
    ({ x, y, width, height }) =>
      x >= 0 &&
      y >= 0 &&
      x + width <= scene.width * pixelsPerTile &&
      y + height <= scene.height * pixelsPerTile,
  );
}

export function pasteSprites(actors: readonly Actor[], point: Point) {
  if (!actors.length) return [];
  const x = Math.min(...actors.map((actor) => actor.x));
  const y = Math.min(...actors.map((actor) => actor.y));
  return offsetSprites(actors, { x: point.x * pixelsPerTile - x, y: point.y * pixelsPerTile - y });
}
