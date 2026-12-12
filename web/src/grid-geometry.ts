import type { Point } from "./model.js";

export type TileArea = Point & { width: number; height: number };

// Sparse selections store non-overlapping pieces relative to their bounding box.
export type TileSelection = TileArea & { parts?: TileArea[] };

export function selectionParts(selection: TileSelection): TileArea[] {
  return (
    selection.parts?.map((part) => ({
      ...part,
      x: selection.x + part.x,
      y: selection.y + part.y,
    })) ?? [selection]
  );
}

export function selectionContains(selection: TileSelection, x: number, y: number) {
  if (!containsTile(selection, x, y)) return false;
  return (
    selection.parts?.some((part) => containsTile(part, x - selection.x, y - selection.y)) ?? true
  );
}

export function paintedSelection(
  bounds: TileSelection | undefined,
  terrain: readonly TileArea[],
): TileSelection | undefined {
  if (!bounds) return;
  const parts = selectionParts(bounds);
  const pieces = terrain
    .filter((region) => areasOverlap(region, bounds))
    .flatMap((region) => parts.flatMap((part) => intersection(region, part) ?? []));
  if (!pieces.length) return;
  const x = Math.min(...pieces.map((p) => p.x));
  const y = Math.min(...pieces.map((p) => p.y));
  return {
    x,
    y,
    width: Math.max(...pieces.map((p) => p.x + p.width)) - x,
    height: Math.max(...pieces.map((p) => p.y + p.height)) - y,
    parts: pieces.map((p) => ({ ...p, x: p.x - x, y: p.y - y })),
  };
}

export function tileArea(start: Point, end = start): TileArea {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x) + 1,
    height: Math.abs(end.y - start.y) + 1,
  };
}

// Fractional tile coordinates describe the two corners of a pointer marquee.
export function enclosedTiles(
  start: Point,
  end: Point,
  columns: number,
  rows: number,
): TileArea | undefined {
  const x = Math.max(0, Math.ceil(Math.min(start.x, end.x)));
  const y = Math.max(0, Math.ceil(Math.min(start.y, end.y)));
  const right = Math.min(columns, Math.floor(Math.max(start.x, end.x)));
  const bottom = Math.min(rows, Math.floor(Math.max(start.y, end.y)));
  if (right > x && bottom > y) return { x, y, width: right - x, height: bottom - y };
}

export function footprintSize(area: Pick<TileArea, "width" | "height">, unitsPerTile: number) {
  return {
    width: Math.ceil(area.width / unitsPerTile),
    height: Math.ceil(area.height / unitsPerTile),
  };
}

export function areasOverlap(a: TileArea, b: TileArea) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function intersection(a: TileArea, b: TileArea): TileArea | undefined {
  if (!areasOverlap(a, b)) return;
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return {
    x,
    y,
    width: Math.min(a.x + a.width, b.x + b.width) - x,
    height: Math.min(a.y + a.height, b.y + b.height) - y,
  };
}

// Keep the pieces of a painted rectangle outside a changed area.
export function subtractArea<T extends TileArea>(region: T, area: TileArea): T[] {
  const cut = intersection(region, area);
  if (!cut) return [region];
  const right = cut.x + cut.width,
    bottom = cut.y + cut.height;
  return [
    { ...region, height: cut.y - region.y },
    { ...region, y: bottom, height: region.y + region.height - bottom },
    { ...region, y: cut.y, height: cut.height, width: cut.x - region.x },
    { ...region, x: right, y: cut.y, height: cut.height, width: region.x + region.width - right },
  ].filter((piece) => piece.width && piece.height);
}

export function overlappingTiles(a: TileArea, b: TileArea) {
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return width * height;
}

export function containsTile(area: TileArea, x: number, y: number) {
  return x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height;
}

export function traceTiles(
  width: number,
  from: number,
  to: number,
  visit: (index: number) => void,
) {
  const x = from % width;
  const y = Math.floor(from / width);
  const dx = (to % width) - x;
  const dy = Math.floor(to / width) - y;
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  for (let step = 0; step <= steps; step++) {
    visit(Math.round(y + (dy * step) / steps) * width + Math.round(x + (dx * step) / steps));
  }
}
