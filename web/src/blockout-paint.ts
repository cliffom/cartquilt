import {
  isKeyOf,
  maxBlockoutEntries,
  terrainKinds,
  type Blockout,
  type TerrainKind,
} from "./blockout-model.js";
import type { TileArea } from "./grid-geometry.js";

type Terrain = Blockout["terrain"][number];
type TerrainRun = { region: Terrain; changed: boolean };

export type TerrainBrush = TerrainKind | "erase";

function compactArea(
  { x, y, width, height }: TileArea,
  kind: TerrainKind,
  includes: (x: number, y: number) => boolean,
): TerrainRun[] {
  const runs: TerrainRun[] = [];
  let previous = new Map<number, Terrain>();
  for (let row = y; row < y + height; row++) {
    const next = new Map<number, Terrain>();
    for (let start = x; start < x + width; ) {
      if (!includes(start, row)) {
        start++;
        continue;
      }
      let end = start + 1;
      while (end < x + width && includes(end, row)) end++;
      const span = end - start;
      const last = previous.get(start);
      if (last?.width === span) {
        last.height++;
        next.set(start, last);
      } else {
        const region = { kind, x: start, y: row, width: span, height: 1 };
        runs.push({ region, changed: true });
        next.set(start, region);
      }
      start = end;
    }
    previous = next;
  }
  return runs;
}

function mergeTerrain(runs: TerrainRun[], vertical: boolean, all = false) {
  const start = vertical ? "y" : "x";
  const length = vertical ? "height" : "width";
  const edges = new Map<string, TerrainRun[]>();
  for (const run of runs) {
    const { kind, x, y, width, height } = run.region;
    const edge = vertical ? `${kind}/${x}/${width}` : `${kind}/${y}/${height}`;
    const group = edges.get(edge);
    if (group) group.push(run);
    else edges.set(edge, [run]);
  }

  const removed = new Set<TerrainRun>();
  for (const group of edges.values()) {
    group.sort((a, b) => a.region[start] - b.region[start]);
    let previous: TerrainRun | undefined;
    for (const run of group) {
      if (
        previous &&
        (all || previous.changed || run.changed) &&
        previous.region[start] + previous.region[length] === run.region[start]
      ) {
        previous.region = {
          ...previous.region,
          [length]: previous.region[length] + run.region[length],
        };
        previous.changed = true;
        removed.add(run);
      } else previous = run;
    }
  }
  return runs.filter((run) => !removed.has(run));
}

export function paintBlockout(
  blockout: Blockout,
  width: number,
  height: number,
  stroke: ReadonlySet<number>,
  brush: TerrainBrush,
): Blockout {
  if (brush !== "erase" && !isKeyOf(terrainKinds, brush)) throw Error("Choose a terrain brush.");

  const regionAt = new Uint16Array(width * height);
  blockout.terrain.forEach((region, index) => {
    for (let y = region.y; y < region.y + region.height; y++) {
      regionAt.fill(index + 1, y * width + region.x, y * width + region.x + region.width);
    }
  });

  const changed = new Set<number>();
  const touched = new Set<number>();
  let left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (const index of stroke) {
    if (!Number.isInteger(index) || index < 0 || index >= regionAt.length) {
      throw Error("Keep the stroke inside the scene.");
    }
    const existing = regionAt[index] - 1;
    if (brush === (blockout.terrain[existing]?.kind ?? "erase")) continue;
    changed.add(index);
    touched.add(existing);
    const x = index % width;
    const y = Math.floor(index / width);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (!changed.size) return blockout;

  const painted = (x: number, y: number) => changed.has(y * width + x);
  const runs: TerrainRun[] = [];
  blockout.terrain.forEach((region, index) => {
    if (touched.has(index)) {
      for (const run of compactArea(region, region.kind, (x, y) => !painted(x, y))) runs.push(run);
    } else runs.push({ region, changed: false });
  });
  if (brush !== "erase") {
    const bounds = { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
    for (const run of compactArea(bounds, brush, painted)) runs.push(run);
  }

  // Leave untouched rectangles alone unless the region cap requires more compaction.
  let compacted = mergeTerrain(mergeTerrain(runs, false), true);
  while (compacted.length > maxBlockoutEntries) {
    const merged = mergeTerrain(mergeTerrain(compacted, false, true), true, true);
    if (merged.length === compacted.length) {
      throw Error(`A blockout supports up to ${maxBlockoutEntries} terrain regions.`);
    }
    compacted = merged;
  }
  return { ...blockout, terrain: compacted.map(({ region }) => region) };
}
