import {
  maxBlockoutEntries,
  terrainKinds,
  type Blockout,
  type TerrainKind,
} from "./blockout-model.js";

const materials = Object.keys(terrainKinds) as TerrainKind[];
export type TerrainBrush = TerrainKind | "erase";

export function paintBlockout(
  blockout: Blockout,
  width: number,
  height: number,
  stroke: ReadonlySet<number>,
  brush: TerrainBrush,
): Blockout {
  const cells = new Uint8Array(width * height);
  for (const region of blockout.terrain) {
    const material = materials.indexOf(region.kind) + 1;
    for (let y = region.y; y < region.y + region.height; y++) {
      cells.fill(material, y * width + region.x, y * width + region.x + region.width);
    }
  }
  const material = brush === "erase" ? 0 : materials.indexOf(brush) + 1;
  if (material === 0 && brush !== "erase") throw Error("Choose a terrain brush.");
  let changed = false;
  for (const index of stroke) {
    if (!Number.isInteger(index) || index < 0 || index >= cells.length) {
      throw Error("Keep the stroke inside the scene.");
    }
    if (cells[index] !== material) {
      cells[index] = material;
      changed = true;
    }
  }
  if (!changed) return blockout;

  // Join matching horizontal runs on consecutive rows into saved terrain rectangles.
  const terrain: Blockout["terrain"] = [];
  let previous = new Map<number, Blockout["terrain"][number]>();
  for (let y = 0; y < height; y++) {
    const row = new Map<number, Blockout["terrain"][number]>();
    for (let x = 0; x < width; ) {
      const value = cells[y * width + x];
      let end = x + 1;
      while (end < width && cells[y * width + end] === value) end++;
      if (value) {
        const kind = materials[value - 1];
        const last = previous.get(x);
        const span = end - x;
        if (last?.kind === kind && last.width === span) {
          last.height++;
          row.set(x, last);
        } else {
          const region = { kind, x, y, width: span, height: 1 };
          terrain.push(region);
          if (terrain.length > maxBlockoutEntries) {
            throw Error(`A blockout supports up to ${maxBlockoutEntries} terrain regions.`);
          }
          row.set(x, region);
        }
      }
      x = end;
    }
    previous = row;
  }
  return { ...blockout, terrain };
}
