import type { PaintedTile } from "./artwork-model.js";
import type { TileArea } from "./grid-geometry.js";

const bucketSize = 16;
const indexThreshold = 512;
type Entry = { region: PaintedTile; order: number };
type RegionIndex = { buckets: Map<number, Entry[]>; wide: Entry[] };
const indexes = new WeakMap<readonly PaintedTile[], RegionIndex>();

function bucketKey(column: number, row: number) {
  return row * 1024 + column;
}

function buildIndex(tiles: readonly PaintedTile[]): RegionIndex {
  const buckets = new Map<number, Entry[]>();
  const wide: Entry[] = [];
  for (const [order, region] of tiles.entries()) {
    const firstColumn = Math.floor(region.x / bucketSize);
    const firstRow = Math.floor(region.y / bucketSize);
    const lastColumn = Math.floor((region.x + region.width - 1) / bucketSize);
    const lastRow = Math.floor((region.y + region.height - 1) / bucketSize);
    const entry = { region, order };
    // Keep broad fills from multiplying the size of the index.
    if ((lastColumn - firstColumn + 1) * (lastRow - firstRow + 1) > 4) {
      wide.push(entry);
      continue;
    }
    for (let row = firstRow; row <= lastRow; row++) {
      for (let column = firstColumn; column <= lastColumn; column++) {
        const key = bucketKey(column, row);
        const bucket = buckets.get(key);
        if (bucket) bucket.push(entry);
        else buckets.set(key, [entry]);
      }
    }
  }
  return { buckets, wide };
}

export function artworkInArea(tiles: readonly PaintedTile[], area: TileArea) {
  if (tiles.length < indexThreshold || area.width <= 0 || area.height <= 0) return tiles;
  let index = indexes.get(tiles);
  if (!index) {
    index = buildIndex(tiles);
    indexes.set(tiles, index);
  }
  const entries = new Set(index.wide);
  const firstColumn = Math.max(0, Math.floor(area.x / bucketSize));
  const firstRow = Math.max(0, Math.floor(area.y / bucketSize));
  const lastColumn = Math.floor((area.x + area.width - 1) / bucketSize);
  const lastRow = Math.floor((area.y + area.height - 1) / bucketSize);
  for (let row = firstRow; row <= lastRow; row++) {
    for (let column = firstColumn; column <= lastColumn; column++) {
      for (const entry of index.buckets.get(bucketKey(column, row)) ?? []) entries.add(entry);
    }
  }
  return Array.from(entries)
    .sort((a, b) => a.order - b.order)
    .map(({ region }) => region);
}
