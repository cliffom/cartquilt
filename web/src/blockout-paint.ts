import {
  isKeyOf,
  maxBlockoutEntries,
  terrainKinds,
  type Blockout,
  type TerrainKind,
} from "./blockout-model.js";

import { paintRegions } from "./tile-paint.js";

export type TerrainBrush = TerrainKind | "erase";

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
    maxBlockoutEntries,
  );
  return terrain === blockout.terrain ? blockout : { ...blockout, terrain };
}
