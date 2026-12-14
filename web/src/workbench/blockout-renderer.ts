import { artworkInArea } from "../artwork-regions.js";
import type { TerrainBrush, CollisionOverrideBrush } from "../blockout-paint.js";
import { selectionParts, type TileArea, type TileSelection } from "../grid-geometry.js";
import type { SceneMode } from "../editor-route.js";
import type { Point, Scene } from "../model.js";
import { pixelsPerTile } from "../project-constants.js";
import { isLandingOnly, type SceneCollision } from "../terrain-collision.js";
import { drawTerrain, terrainColors, terrainForRendering } from "../terrain-rendering.js";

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
  target: SceneMode,
  visibility: { artwork: boolean; blockout: boolean; grid?: boolean },
  images: ReadonlyMap<string, HTMLImageElement>,
  stroke?: Stroke,
  previewLine = false,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const tile = zoom * pixelsPerTile;
  const { width, height } = canvas;
  const xAt = (index: number) => (index % scene.width) * tile - offset.x;
  const yAt = (index: number) => Math.floor(index / scene.width) * tile - offset.y;

  const paint = stroke?.brush.target === "blockout" ? stroke.brush.terrain : undefined;
  const blockoutStroke = paint ? stroke : undefined;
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
      const regions =
        firstX <= 0 && firstY <= 0 && endX >= scene.width && endY >= scene.height
          ? layer.tiles
          : artworkInArea(layer.tiles, {
              x: firstX,
              y: firstY,
              width: endX - firstX,
              height: endY - firstY,
            });
      for (const region of regions) {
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
  if (paint || (visibility.blockout && scene.blockout.terrain.length)) {
    const underlying = terrainForRendering(scene);
    const at = (column: number, row: number) => {
      if (column < 0 || column >= scene.width || row < 0 || row >= scene.height) return;
      if (!previewLine && blockoutStroke?.cells.has(row * scene.width + column))
        return paint === "erase" ? undefined : paint;
      return visibility.blockout ? underlying(column, row) : undefined;
    };
    drawTerrain(
      ctx,
      scene,
      at,
      { x: tile, y: tile },
      offset,
      target === "blockout" ? "a6" : "59",
      erasedPreviewCells && blockoutStroke
        ? (column, row) => existingCellOpacity(row * scene.width + column, blockoutStroke.cells)
        : undefined,
    );
  }
  if (previewLine && blockoutStroke && paint && paint !== "erase") {
    ctx.globalAlpha = linePreviewOpacity;
    ctx.fillStyle = `${terrainColors[paint]}a6`;
    for (const index of blockoutStroke.cells) ctx.fillRect(xAt(index), yAt(index), tile, tile);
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
}

export function drawSceneSelection(
  canvas: HTMLCanvasElement,
  sceneWidth: number,
  offset: Point,
  zoom: number,
  cursor?: { cell: number; blocked: boolean },
  selection?: {
    area: TileSelection;
    blocked: boolean;
    visibleParts?: (view: TileArea) => TileArea[];
  },
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const tile = zoom * pixelsPerTile;
  if (cursor) {
    ctx.strokeStyle = cursor.blocked ? terrainColors.blocked : "#e7fbff";
    const x = (cursor.cell % sceneWidth) * tile - offset.x;
    const y = Math.floor(cursor.cell / sceneWidth) * tile - offset.y;
    ctx.strokeRect(x + 0.5, y + 0.5, tile - 1, tile - 1);
  }
  if (selection) {
    // Keep both strokes inside the selection. Either ink alone can match the artwork.
    const parts = selection.visibleParts
      ? selection.visibleParts({
          x: offset.x / tile,
          y: offset.y / tile,
          width: canvas.width / tile,
          height: canvas.height / tile,
        })
      : selectionParts(selection.area);
    const accent = selection.blocked ? terrainColors.blocked : "#f6e6a0";
    for (const inset of [0.5, 1.5]) {
      ctx.strokeStyle = inset === 0.5 ? "#151c26" : accent;
      for (const { x, y, width, height } of parts)
        ctx.strokeRect(
          x * tile - offset.x + inset,
          y * tile - offset.y + inset,
          width * tile - 2 * inset,
          height * tile - 2 * inset,
        );
    }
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
      if (!cell) continue;
      const x = column * tile - offset.x + inset;
      const y = row * tile - offset.y + inset;
      // Keyline both light and dark artwork. The top edge is contact on descent.
      const ink = "#141a1b";
      if (isLandingOnly(cell)) {
        ctx.fillStyle = ink;
        ctx.fillRect(x - 1, y - 1, interior + 2, inset + 2);
        ctx.fillStyle = "#8bd4fa";
        ctx.fillRect(x, y, interior, inset);
        continue;
      }
      if (!cell.blocked && !cell.override) continue;
      const color =
        cell.override === "open" ? "#63dac5" : cell.override === "blocked" ? "#ff9169" : "#ffc857";
      ctx.fillStyle = `${color}60`;
      ctx.fillRect(x, y, interior, interior);
      ctx.beginPath();
      if (cell.override === "open") {
        ctx.arc(x + interior / 2, y + interior / 2, 2 * inset, 0, Math.PI * 2);
      } else if (cell.override === "blocked") {
        ctx.moveTo(x + inset, y + inset);
        ctx.lineTo(x + interior - inset, y + interior - inset);
        ctx.moveTo(x + interior - inset, y + inset);
        ctx.lineTo(x + inset, y + interior - inset);
      } else {
        ctx.rect(x + 0.5, y + 0.5, interior - 1, interior - 1);
      }
      const line = cell.override ? Math.max(1, inset * 0.75) : 1;
      ctx.strokeStyle = ink;
      ctx.lineWidth = line + Math.min(inset, 2);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = line;
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
