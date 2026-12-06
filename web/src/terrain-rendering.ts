import { terrainKinds, type Blockout, type TerrainKind } from "./blockout-model.js";
import type { Point } from "./model.js";

export const terrainColors: Record<TerrainKind, string> = {
  walkable: "#8cbf82",
  blocked: "#df8077",
  "one-way": "#d3bf75",
  water: "#6da9c7",
  pit: "#8b76ad",
  hazard: "#e0915c",
  climb: "#c68cc6",
};

const kinds = Object.keys(terrainKinds) as TerrainKind[];
type TerrainAt = (column: number, row: number) => TerrainKind | undefined;
type TerrainScene = { width: number; height: number; blockout: Blockout };
const coverage = new WeakMap<
  Blockout["terrain"],
  { width: number; height: number; at: TerrainAt }
>();

export function terrainForRendering({
  width,
  height,
  blockout: { terrain },
}: TerrainScene): TerrainAt {
  if (!terrain.length) return () => undefined;
  const cached = coverage.get(terrain);
  if (cached?.width === width && cached.height === height) return cached.at;
  const cells = new Uint8Array(width * height);
  for (const region of terrain) {
    const value = kinds.indexOf(region.kind) + 1;
    for (let row = region.y; row < region.y + region.height; row++) {
      const start = row * width + region.x;
      cells.fill(value, start, start + region.width);
    }
  }
  const at: TerrainAt = (column, row) =>
    column >= 0 && column < width && row >= 0 && row < height
      ? kinds[cells[row * width + column] - 1]
      : undefined;
  coverage.set(terrain, { width, height, at });
  return at;
}

export function drawTerrain(
  ctx: CanvasRenderingContext2D,
  scene: { width: number; height: number },
  at: TerrainAt,
  tile: Point,
  offset: Point,
  fillAlpha: string,
  opacity = (_column: number, _row: number) => 1,
) {
  const firstColumn = Math.max(0, Math.floor(offset.x / tile.x));
  const firstRow = Math.max(0, Math.floor(offset.y / tile.y));
  const endColumn = Math.min(scene.width, Math.ceil((offset.x + ctx.canvas.width) / tile.x));
  const endRow = Math.min(scene.height, Math.ceil((offset.y + ctx.canvas.height) / tile.y));
  // Snap shared tile edges to the same pixel at fractional offsets and thumbnail scales.
  const xAt = (column: number) => Math.round(column * tile.x - offset.x);
  const yAt = (row: number) => Math.round(row * tile.y - offset.y);

  for (let row = firstRow; row < endRow; row++) {
    const y = yAt(row);
    const height = yAt(row + 1) - y;
    if (!height) continue;
    let column = firstColumn;
    while (column < endColumn) {
      const start = column;
      const kind = at(start, row);
      const alpha = kind ? opacity(start, row) : 1;
      do {
        column++;
      } while (
        column < endColumn &&
        at(column, row) === kind &&
        (!kind || opacity(column, row) === alpha)
      );
      if (!kind || !alpha) continue;

      const x = xAt(start);
      const width = xAt(column) - x;
      if (!width) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = terrainColors[kind] + fillAlpha;
      ctx.fillRect(x, y, width, height);

      // Compare against the scene, including cells outside the visible viewport.
      ctx.fillStyle = terrainColors[kind] + "b3";
      for (let cell = start; cell < column; cell++) {
        const left = xAt(cell);
        const cellWidth = xAt(cell + 1) - left;
        if (!cellWidth) continue;
        const top = at(cell, row - 1) === kind ? 0 : Math.min(height, kind === "one-way" ? 3 : 1);
        const bottom = height > top && at(cell, row + 1) !== kind ? 1 : 0;
        if (top) ctx.fillRect(left, y, cellWidth, top);
        if (bottom) ctx.fillRect(left, y + height - bottom, cellWidth, bottom);
        const side = height - top - bottom;
        if (side <= 0) continue;
        const hasLeft = at(cell - 1, row) !== kind;
        if (hasLeft) ctx.fillRect(left, y + top, 1, side);
        if ((!hasLeft || cellWidth > 1) && at(cell + 1, row) !== kind)
          ctx.fillRect(left + cellWidth - 1, y + top, 1, side);
      }
    }
  }
  ctx.globalAlpha = 1;
}

type TerrainRegion = Blockout["terrain"][number];
type Edge = { coordinate: number; start: number; end: number; inward: 1 | -1 };

function exposedEdges(regions: TerrainRegion[], axis: "x" | "y") {
  type Endpoint = { position: number; side: 1 | 2 };
  const lines = new Map<number, Endpoint[]>();
  function add(coordinate: number, start: number, end: number, side: Endpoint["side"]) {
    let points = lines.get(coordinate);
    if (!points) {
      points = [];
      lines.set(coordinate, points);
    }
    points.push({ position: start, side }, { position: end, side });
  }
  for (const { x, y, width, height } of regions) {
    if (axis === "x") {
      add(x, y, y + height, 1);
      add(x + width, y, y + height, 2);
    } else {
      add(y, x, x + width, 1);
      add(y + height, x, x + width, 2);
    }
  }
  const edges: Edge[] = [];
  for (const [coordinate, points] of lines) {
    points.sort((a, b) => a.position - b.position);
    let sides = 0;
    let start = points[0].position;
    for (const { position, side } of points) {
      // A boundary is visible only where exactly one side has terrain of this kind.
      if (position > start && (sides === 1 || sides === 2))
        edges.push({ coordinate, start, end: position, inward: sides === 1 ? 1 : -1 });
      sides ^= side;
      start = position;
    }
  }
  return edges;
}

export function prepareTerrainPreview(
  scene: TerrainScene,
  hatching: Partial<Record<TerrainKind, CanvasPattern>>,
) {
  const groups = new Map<TerrainKind, TerrainRegion[]>();
  for (const region of scene.blockout.terrain) {
    let group = groups.get(region.kind);
    if (!group) {
      group = [];
      groups.set(region.kind, group);
    }
    group.push(region);
  }
  // Compute the visible perimeter once from the saved rectangles, independent of scene area.
  const geometry = Array.from(groups, ([kind, regions]) => ({
    kind,
    regions,
    vertical: exposedEdges(regions, "x"),
    horizontal: exposedEdges(regions, "y"),
  }));

  function draw(ctx: CanvasRenderingContext2D, drawOutlines: boolean) {
    const scaleX = ctx.canvas.width / scene.width;
    const scaleY = ctx.canvas.height / scene.height;
    const xAt = (x: number) => Math.round(x * scaleX);
    const yAt = (y: number) => Math.round(y * scaleY);
    for (const { kind, regions, vertical, horizontal } of geometry) {
      const fill = new Path2D();
      for (const { x, y, width, height } of regions)
        fill.rect(xAt(x), yAt(y), xAt(x + width) - xAt(x), yAt(y + height) - yAt(y));
      ctx.fillStyle = terrainColors[kind] + "59";
      ctx.fill(fill);
      const pattern = hatching[kind];
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fill(fill);
      }
      if (!drawOutlines) continue;
      const outline = new Path2D();
      for (const { coordinate, start, end, inward } of vertical)
        outline.rect(
          xAt(coordinate) + (inward === -1 ? -1 : 0),
          yAt(start),
          1,
          yAt(end) - yAt(start),
        );
      for (const { coordinate, start, end, inward } of horizontal) {
        const y = yAt(coordinate);
        const top = kind === "one-way" && inward === 1;
        const thickness = top ? Math.min(3, yAt(coordinate + 1) - y) : 1;
        outline.rect(xAt(start), y + (inward === -1 ? -1 : 0), xAt(end) - xAt(start), thickness);
      }
      ctx.fillStyle = terrainColors[kind] + "b3";
      ctx.fill(outline);
    }
  }
  return { geometry, draw };
}
