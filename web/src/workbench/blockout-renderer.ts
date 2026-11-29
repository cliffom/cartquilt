import type { TerrainKind } from "../blockout-model.js";
import type { TerrainBrush } from "../blockout-paint.js";
import type { Point, Scene } from "../model.js";
import { pixelsPerTile } from "../project-constants.js";

const terrainColors: Record<TerrainKind, string> = {
  walkable: "#8cbf82",
  blocked: "#df8077",
  "one-way": "#d3bf75",
  water: "#6da9c7",
  pit: "#8b76ad",
  hazard: "#e0915c",
  climb: "#c68cc6",
};

export type Stroke = { cells: Set<number>; brush: TerrainBrush };

export function drawBlockoutViewport(
  canvas: HTMLCanvasElement,
  scene: Scene,
  offset: Point,
  zoom: number,
  selected: number,
  hover?: number,
  stroke?: Stroke,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const tile = zoom * pixelsPerTile;
  const { width, height } = canvas;
  const xAt = (index: number) => (index % scene.width) * tile - offset.x;
  const yAt = (index: number) => Math.floor(index / scene.width) * tile - offset.y;

  ctx.clearRect(0, 0, width, height);
  for (const region of scene.blockout.terrain) {
    const x = region.x * tile - offset.x;
    const y = region.y * tile - offset.y;
    const w = region.width * tile;
    const h = region.height * tile;
    if (x >= width || y >= height || x + w <= 0 || y + h <= 0) continue;
    ctx.fillStyle = `${terrainColors[region.kind]}a6`;
    ctx.fillRect(x, y, w, h);
  }
  if (stroke) {
    for (const index of stroke.cells) {
      const x = xAt(index),
        y = yAt(index);
      if (x >= width || y >= height || x + tile <= 0 || y + tile <= 0) continue;
      ctx.clearRect(x, y, tile, tile);
      if (stroke.brush !== "erase") {
        ctx.fillStyle = `${terrainColors[stroke.brush]}a6`;
        ctx.fillRect(x, y, tile, tile);
      }
    }
  }
  ctx.fillStyle = "#151c26a6";
  for (let x = (tile - (offset.x % tile)) % tile; x < width; x += tile)
    ctx.fillRect(x, 0, 1, height);
  for (let y = (tile - (offset.y % tile)) % tile; y < height; y += tile)
    ctx.fillRect(0, y, width, 1);

  ctx.strokeStyle = "#f6e6a0";
  ctx.strokeRect(xAt(selected) + 0.5, yAt(selected) + 0.5, tile - 1, tile - 1);
  if (hover !== undefined && !stroke) {
    ctx.strokeStyle = "#e7fbff";
    ctx.strokeRect(xAt(hover) + 0.5, yAt(hover) + 0.5, tile - 1, tile - 1);
  }
}
