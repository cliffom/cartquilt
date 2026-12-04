import type { TerrainKind } from "../blockout-model.js";
import type { TerrainBrush, CollisionOverrideBrush } from "../blockout-paint.js";
import { selectionParts, type TileSelection } from "../grid-geometry.js";
import type { SceneMode } from "../editor-route.js";
import type { Point, Scene } from "../model.js";
import { pixelsPerTile } from "../project-constants.js";
import { isLandingOnly, type SceneCollision } from "../terrain-collision.js";

export const terrainColors: Record<TerrainKind, string> = {
  walkable: "#8cbf82",
  blocked: "#df8077",
  "one-way": "#d3bf75",
  water: "#6da9c7",
  pit: "#8b76ad",
  hazard: "#e0915c",
  climb: "#c68cc6",
};

export type SceneBrush =
  | { target: "blockout"; terrain: TerrainBrush; override?: never }
  | { target: "blockout"; override: CollisionOverrideBrush; terrain?: never }
  | { target: "tileLayers"; layerId: string; tile: string | undefined };
export type Stroke = { cells: Set<number>; brush: SceneBrush };

export function isEraser(brush: SceneBrush) {
  return brush.target === "tileLayers" ? brush.tile === undefined : brush.terrain === "erase";
}

const linePreviewOpacity = 0.4;

export function drawSceneViewport(
  canvas: HTMLCanvasElement,
  scene: Scene,
  offset: Point,
  zoom: number,
  cursor: { cell: number; blocked: boolean } | undefined,
  target: SceneMode,
  visibility: { artwork: boolean; blockout: boolean; grid?: boolean },
  images: ReadonlyMap<string, HTMLImageElement>,
  stroke?: Stroke,
  selection?: { area: TileSelection; blocked: boolean },
  previewLine = false,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const tile = zoom * pixelsPerTile;
  const { width, height } = canvas;
  const xAt = (index: number) => (index % scene.width) * tile - offset.x;
  const yAt = (index: number) => Math.floor(index / scene.width) * tile - offset.y;

  const blockoutStroke =
    stroke?.brush.target === "blockout" && stroke.brush.terrain !== undefined ? stroke : undefined;
  const artworkBrush = stroke?.brush.target === "tileLayers" ? stroke.brush : undefined;
  const erasedPreviewCells =
    previewLine && stroke && isEraser(stroke.brush) ? new Set<number>() : undefined;

  // Fade only authored cells on the layer being erased, leaving the layers beneath visible.
  function existingCellOpacity(cell: number, affected: Set<number>) {
    if (!affected.has(cell)) return 1;
    if (!previewLine) return 0;
    if (!erasedPreviewCells) return 1;
    erasedPreviewCells.add(cell);
    return linePreviewOpacity;
  }

  const drawTiles = () => {
    ctx.imageSmoothingEnabled = false;
    const firstX = Math.floor(offset.x / tile),
      firstY = Math.floor(offset.y / tile);
    const endX = Math.ceil((offset.x + width) / tile),
      endY = Math.ceil((offset.y + height) / tile);
    for (const layer of scene.tileLayers) {
      if (layer.hidden) continue;
      const preview = artworkBrush?.layerId === layer.id ? stroke?.cells : undefined;
      for (const region of layer.tiles) {
        const image = images.get(region.tile);
        if (!image?.naturalWidth) continue;
        for (
          let row = Math.max(firstY, region.y);
          row < Math.min(endY, region.y + region.height);
          row++
        ) {
          for (
            let column = Math.max(firstX, region.x);
            column < Math.min(endX, region.x + region.width);
            column++
          ) {
            if (preview) {
              const opacity = existingCellOpacity(row * scene.width + column, preview);
              if (!opacity) continue;
              ctx.globalAlpha = opacity;
            }
            ctx.drawImage(image, column * tile - offset.x, row * tile - offset.y, tile, tile);
          }
        }
      }
      if (preview) ctx.globalAlpha = 1;
      if (preview && artworkBrush?.tile !== undefined) {
        const image = images.get(artworkBrush.tile);
        ctx.globalAlpha = previewLine ? linePreviewOpacity : 1;
        for (const index of preview) {
          const x = xAt(index),
            y = yAt(index);
          if (x >= width || y >= height || x + tile <= 0 || y + tile <= 0) continue;
          if (image?.naturalWidth) ctx.drawImage(image, x, y, tile, tile);
          else {
            ctx.fillStyle = "#f6e6a080";
            ctx.fillRect(x, y, tile, tile);
          }
        }
        ctx.globalAlpha = 1;
      }
    }
  };
  ctx.clearRect(0, 0, width, height);
  if (visibility.artwork) {
    drawTiles();
    if (target === "blockout") {
      // Fade the composed artwork so opaque upper tiles still cover lower layers.
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = "source-over";
    }
  }
  const terrainAlpha = target === "blockout" ? "a6" : "59";
  for (const region of visibility.blockout ? scene.blockout.terrain : []) {
    const x = region.x * tile - offset.x;
    const y = region.y * tile - offset.y;
    const w = region.width * tile;
    const h = region.height * tile;
    if (x >= width || y >= height || x + w <= 0 || y + h <= 0) continue;
    ctx.fillStyle = `${terrainColors[region.kind]}${terrainAlpha}`;
    if (!blockoutStroke || (previewLine && !erasedPreviewCells)) ctx.fillRect(x, y, w, h);
    else {
      // Keep the underlying tile artwork visible where the blockout stroke erases terrain.
      const firstX = Math.max(region.x, Math.floor(offset.x / tile));
      const firstY = Math.max(region.y, Math.floor(offset.y / tile));
      const endX = Math.min(region.x + region.width, Math.ceil((offset.x + width) / tile));
      const endY = Math.min(region.y + region.height, Math.ceil((offset.y + height) / tile));
      for (let row = firstY; row < endY; row++) {
        for (let column = firstX; column < endX; column++) {
          const opacity = existingCellOpacity(row * scene.width + column, blockoutStroke.cells);
          if (!opacity) continue;
          ctx.globalAlpha = opacity;
          ctx.fillRect(column * tile - offset.x, row * tile - offset.y, tile, tile);
        }
      }
      ctx.globalAlpha = 1;
    }
  }
  if (blockoutStroke?.brush.target === "blockout") {
    ctx.globalAlpha = previewLine ? linePreviewOpacity : 1;
    for (const index of blockoutStroke.cells) {
      const x = xAt(index),
        y = yAt(index);
      if (x >= width || y >= height || x + tile <= 0 || y + tile <= 0) continue;
      if (blockoutStroke.brush.terrain && blockoutStroke.brush.terrain !== "erase") {
        ctx.fillStyle = `${terrainColors[blockoutStroke.brush.terrain]}a6`;
        ctx.fillRect(x, y, tile, tile);
      }
    }
    ctx.globalAlpha = 1;
  }
  if (visibility.grid !== false) {
    ctx.fillStyle = "#151c26a6";
    for (let x = (tile - (offset.x % tile)) % tile; x < width; x += tile)
      ctx.fillRect(x, 0, 1, height);
    for (let y = (tile - (offset.y % tile)) % tile; y < height; y += tile)
      ctx.fillRect(0, y, width, 1);
  }
  if (previewLine && stroke) {
    ctx.strokeStyle = "#f6e6a052";
    for (const cell of erasedPreviewCells ?? stroke.cells)
      ctx.strokeRect(xAt(cell) + 0.5, yAt(cell) + 0.5, tile - 1, tile - 1);
  }
  if (cursor) {
    ctx.strokeStyle = cursor.blocked ? terrainColors.blocked : "#e7fbff";
    ctx.strokeRect(xAt(cursor.cell) + 0.5, yAt(cursor.cell) + 0.5, tile - 1, tile - 1);
  }
  if (selection) {
    ctx.strokeStyle = selection.blocked ? terrainColors.blocked : "#f6e6a0";
    ctx.lineWidth = 2;
    for (const { x, y, width, height } of selectionParts(selection.area))
      ctx.strokeRect(
        x * tile - offset.x + 1,
        y * tile - offset.y + 1,
        width * tile - 2,
        height * tile - 2,
      );
    ctx.lineWidth = 1;
  }
}

export function drawCollisionOverlay(
  canvas: HTMLCanvasElement,
  scene: Scene,
  offset: Point,
  zoom: number,
  collisionAt: SceneCollision,
  previewCells?: ReadonlySet<number>,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const tile = zoom * pixelsPerTile;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  const firstColumn = Math.floor(offset.x / tile);
  const firstRow = Math.floor(offset.y / tile);
  const endColumn = Math.min(scene.width, Math.ceil((offset.x + width) / tile));
  const endRow = Math.min(scene.height, Math.ceil((offset.y + height) / tile));
  const inset = Math.max(1, Math.floor(tile / 8));
  const interior = tile - 2 * inset;
  for (let row = firstRow; row < endRow; row++) {
    for (let column = firstColumn; column < endColumn; column++) {
      const cell = collisionAt(column, row);
      if (previewCells)
        ctx.globalAlpha = previewCells.has(row * scene.width + column) ? linePreviewOpacity : 1;
      if (isLandingOnly(cell)) {
        ctx.fillStyle = "#8bd4fa";
        ctx.fillRect(
          column * tile - offset.x + inset,
          row * tile - offset.y + inset,
          interior,
          inset,
        );
        continue;
      }
      if (!cell?.blocked && !cell?.override) continue;
      const color =
        cell.override === "open" ? "#63dac5" : cell.override === "blocked" ? "#ff9169" : "#ffc857";
      ctx.fillStyle = `${color}60`;
      ctx.strokeStyle = color;
      const x = column * tile - offset.x + inset;
      const y = row * tile - offset.y + inset;
      ctx.fillRect(x, y, interior, interior);
      ctx.strokeRect(x + 0.5, y + 0.5, interior - 1, interior - 1);
    }
  }
  ctx.globalAlpha = 1;
}
