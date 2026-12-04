import {
  isKeyOf,
  maxBlockoutEntries,
  terrainKinds,
  collisionOverrideKinds,
  type Blockout,
  type CollisionOverrideKind,
  type TerrainKind,
} from "./blockout-model.js";

import { paintRegions } from "./tile-paint.js";

export type TerrainBrush = TerrainKind | "erase";
export type CollisionOverrideBrush = CollisionOverrideKind | "clear";

export function paintBlockout(
  blockout: Blockout,
  width: number,
  height: number,
  stroke: ReadonlySet<number>,
  brush: TerrainBrush,
): Blockout {
  if (brush !== "erase" && !isKeyOf(terrainKinds, brush)) throw Error("Choose a terrain brush.");
  const terrain = paintRegions(
    blockout.terrain,
    "kind",
    width,
    height,
    stroke,
    brush === "erase" ? undefined : brush,
    { count: maxBlockoutEntries, region: "terrain" },
  );
  return terrain === blockout.terrain ? blockout : { ...blockout, terrain };
}

export function paintCollisionOverrides(
  blockout: Blockout,
  width: number,
  height: number,
  stroke: ReadonlySet<number>,
  brush: CollisionOverrideBrush,
): Blockout {
  if (blockout.profile === "logo")
    throw Error("Choose Top Down 2D or Platformer to edit collision overrides.");
  if (brush !== "clear" && !isKeyOf(collisionOverrideKinds, brush))
    throw Error("Choose a collision override.");
  const previous = blockout.collisionOverrides ?? [];
  const collisionOverrides = paintRegions(
    previous,
    "kind",
    width,
    height,
    stroke,
    brush === "clear" ? undefined : brush,
    { count: maxBlockoutEntries, region: "collision override" },
  );
  return collisionOverrides === previous
    ? blockout
    : {
        ...blockout,
        collisionOverrides: collisionOverrides.length ? collisionOverrides : undefined,
      };
}
