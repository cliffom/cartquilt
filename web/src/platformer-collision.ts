import type { Blockout } from "./blockout-model.js";
import type { TileArea } from "./grid-geometry.js";
import { pixelsPerTile } from "./project-constants.js";
import {
  indexCollisionTerrain,
  isLandingOnly,
  withCollisionOverrides,
  type SceneCollision,
} from "./terrain-collision.js";

type PlatformerCollision = { width: number; height: number; cellAt: SceneCollision };

export function resolvePlatformerCollision(
  width: number,
  height: number,
  terrain: Blockout["terrain"],
  overrides?: Blockout["collisionOverrides"],
): PlatformerCollision {
  const terrainAt = indexCollisionTerrain(width, height, terrain, "platformer");
  return {
    width,
    height,
    cellAt: withCollisionOverrides(width, height, overrides, (x, y, preview) => {
      const terrain = terrainAt(x, y, preview?.terrain);
      if (terrain) return { terrain, blocked: terrain === "blocked" };
    }),
  };
}

// Sweep a pixel rectangle along one axis. Touching a face is allowed; crossing
// a solid face or descending through a one-way top edge stops at that face.
export function sweepPlatformerAxis(
  collision: PlatformerCollision,
  bounds: TileArea,
  axis: "x" | "y",
  delta: number,
): number {
  if (delta === 0) return 0;
  const vertical = axis === "y";
  const forward = delta > 0;
  const extent = vertical ? bounds.height : bounds.width;
  const crossStart = vertical ? bounds.x : bounds.y;
  const crossExtent = vertical ? bounds.width : bounds.height;
  const leading = bounds[axis] + (forward ? extent : 0);
  const limit = (vertical ? collision.height : collision.width) * pixelsPerTile;
  const end = forward ? Math.min(limit, leading + delta) : Math.max(0, leading + delta);
  const startCrossCell = Math.floor(crossStart / pixelsPerTile);
  const endCrossCell = Math.ceil((crossStart + crossExtent) / pixelsPerTile);
  const startFace = forward
    ? Math.ceil(leading / pixelsPerTile) * pixelsPerTile
    : Math.floor(leading / pixelsPerTile) * pixelsPerTile;
  const step = forward ? pixelsPerTile : -pixelsPerTile;
  for (let face = startFace; forward ? face < end : face > end; face += step) {
    const cell = face / pixelsPerTile - (forward ? 0 : 1);
    for (let cross = startCrossCell; cross < endCrossCell; cross++) {
      const hit = vertical ? collision.cellAt(cross, cell) : collision.cellAt(cell, cross);
      if (hit?.blocked || (vertical && forward && isLandingOnly(hit))) return face - leading;
    }
  }
  // Keep an unobstructed fractional velocity exact. Subtracting the leading
  // edge again can round it and incorrectly signal a collision to the caller.
  return end === leading + delta ? delta : end - leading;
}
