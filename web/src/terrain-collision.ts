import type { Blockout, TerrainKind } from "./blockout-model.js";

export type TerrainCollision = (x: number, y: number) => TerrainKind | undefined;

export function topDownTerrainBlocker(terrain: TerrainKind | undefined) {
  return terrain === "blocked" ? terrain : undefined;
}

export function resolveTopDownTerrainCollision(
  width: number,
  height: number,
  terrain: Blockout["terrain"],
): TerrainCollision {
  const blocked = new Uint8Array(width * height);
  for (const region of terrain) {
    if (!topDownTerrainBlocker(region.kind)) continue;
    for (let y = region.y; y < region.y + region.height; y++) {
      const start = y * width + region.x;
      blocked.fill(1, start, start + region.width);
    }
  }
  return (x, y) =>
    x >= 0 && y >= 0 && x < width && y < height && blocked[y * width + x] ? "blocked" : undefined;
}
