import type { TileArea } from "./grid-geometry.js";

type Region<Key extends string, Value extends string> = TileArea & Record<Key, Value>;
type Run<Key extends string, Value extends string> = {
  region: Region<Key, Value>;
  changed: boolean;
};

function compactArea<Key extends string, Value extends string>(
  { x, y, width, height }: TileArea,
  key: Key,
  value: Value,
  includes: (x: number, y: number) => boolean,
): Run<Key, Value>[] {
  const runs: Run<Key, Value>[] = [];
  let previous = new Map<number, Region<Key, Value>>();
  for (let row = y; row < y + height; row++) {
    const next = new Map<number, Region<Key, Value>>();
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
        const region = { [key]: value, x: start, y: row, width: span, height: 1 } as Region<
          Key,
          Value
        >;
        runs.push({ region, changed: true });
        next.set(start, region);
      }
      start = end;
    }
    previous = next;
  }
  return runs;
}

function mergeRegions<Key extends string, Value extends string>(
  runs: Run<Key, Value>[],
  key: Key,
  vertical: boolean,
  all = false,
) {
  const start = vertical ? "y" : "x";
  const length = vertical ? "height" : "width";
  const edges = new Map<string, Run<Key, Value>[]>();
  for (const run of runs) {
    const { x, y, width, height } = run.region;
    const value = run.region[key];
    const edge = vertical ? `${value}/${x}/${width}` : `${value}/${y}/${height}`;
    const group = edges.get(edge);
    if (group) group.push(run);
    else edges.set(edge, [run]);
  }

  const removed = new Set<Run<Key, Value>>();
  for (const group of edges.values()) {
    group.sort((a, b) => a.region[start] - b.region[start]);
    let previous: Run<Key, Value> | undefined;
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

export function paintRegions<Key extends string, Value extends string>(
  regions: Region<Key, Value>[],
  key: Key,
  width: number,
  height: number,
  stroke: ReadonlySet<number>,
  brush?: Value,
  limit?: { count: number; region: string },
): Region<Key, Value>[] {
  const regionAt = new Uint32Array(width * height);
  regions.forEach((region, index) => {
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
    if (brush === regions[existing]?.[key]) continue;
    changed.add(index);
    touched.add(existing);
    const x = index % width;
    const y = Math.floor(index / width);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (!changed.size) return regions;

  const painted = (x: number, y: number) => changed.has(y * width + x);
  const runs: Run<Key, Value>[] = [];
  regions.forEach((region, index) => {
    if (touched.has(index)) {
      for (const run of compactArea(region, key, region[key], (x, y) => !painted(x, y)))
        runs.push(run);
    } else runs.push({ region, changed: false });
  });
  if (brush !== undefined) {
    const bounds = { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
    for (const run of compactArea(bounds, key, brush, painted)) runs.push(run);
  }

  // Leave untouched rectangles alone unless the region cap requires more compaction.
  let compacted = mergeRegions(mergeRegions(runs, key, false), key, true);
  while (limit && compacted.length > limit.count) {
    const merged = mergeRegions(mergeRegions(compacted, key, false, true), key, true, true);
    if (merged.length === compacted.length) {
      throw Error(`A blockout supports up to ${limit.count} ${limit.region} regions.`);
    }
    compacted = merged;
  }
  return compacted.map(({ region }) => region);
}
