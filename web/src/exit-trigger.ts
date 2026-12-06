import { containsTile, type TileArea } from "./grid-geometry.js";
import type { Point } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";

export function playerCenterTile(player: Point): Point {
  return {
    x: Math.floor((player.x + pixelsPerTile / 2) / pixelsPerTile),
    y: Math.floor((player.y + pixelsPerTile / 2) / pixelsPerTile),
  };
}

export function firstCrossedExit<T>(
  before: Point,
  after: Point,
  candidates: readonly T[],
  areaFor: (candidate: T) => TileArea,
) {
  if (!candidates.length) return;
  // Movement sweeps X then Y, including tiles crossed in a fast tick.
  const tile = { ...before };
  for (const axis of ["x", "y"] as const) {
    while (tile[axis] !== after[axis]) {
      const previous = { ...tile };
      tile[axis] += Math.sign(after[axis] - tile[axis]);
      for (const candidate of candidates) {
        const exit = areaFor(candidate);
        if (containsTile(exit, tile.x, tile.y) && !containsTile(exit, previous.x, previous.y))
          return candidate;
      }
    }
  }
}
