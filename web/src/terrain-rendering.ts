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
  hatching?: Partial<Record<TerrainKind, CanvasPattern>>,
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
      const pattern = hatching?.[kind];
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(x, y, width, height);
      }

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
