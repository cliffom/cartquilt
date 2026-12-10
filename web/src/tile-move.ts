import { type PaintedTile, type TileLayer, terrainPlacementArea } from "./artwork-model.js";
import {
  intersection,
  overlappingTiles,
  selectionContains,
  type TileArea,
  type TileSelection,
} from "./grid-geometry.js";
import type { Point, Scene } from "./model.js";

export function tileMoveBlocked(
  tiles: readonly PaintedTile[],
  source: TileArea,
  destination: TileArea,
) {
  const shared = intersection(source, destination);
  return tiles.some(
    (tile) => overlappingTiles(tile, destination) > (shared ? overlappingTiles(tile, shared) : 0),
  );
}

function inBounds(area: TileArea, scene: Pick<Scene, "width" | "height">) {
  return (
    [area.x, area.y, area.width, area.height].every(Number.isInteger) &&
    area.x >= 0 &&
    area.y >= 0 &&
    area.width > 0 &&
    area.height > 0 &&
    area.x + area.width <= scene.width &&
    area.y + area.height <= scene.height
  );
}

export function moveTileRegions(
  tiles: PaintedTile[],
  scene: Pick<Scene, "width" | "height">,
  source: TileArea,
  position: Point,
) {
  const destination = { ...source, x: position.x, y: position.y };
  if (!inBounds(source, scene)) throw Error("Select cells inside the scene.");
  if (!inBounds(destination, scene)) throw Error("Keep the full selection inside the scene.");
  if (tileMoveBlocked(tiles, source, destination)) {
    throw Error("The destination overlaps another tile region on this layer.");
  }
  const shifted = position.x !== source.x || position.y !== source.y;
  const result: PaintedTile[] = [];
  let found = false;
  for (const tile of tiles) {
    const piece = intersection(tile, source);
    if (!piece) {
      result.push(tile);
      continue;
    }
    if (!shifted) return tiles;
    found = true;
    const right = piece.x + piece.width;
    const bottom = piece.y + piece.height;
    const remainder = [
      { x: tile.x, y: tile.y, width: tile.width, height: piece.y - tile.y },
      { x: tile.x, y: bottom, width: tile.width, height: tile.y + tile.height - bottom },
      { x: tile.x, y: piece.y, width: piece.x - tile.x, height: piece.height },
      { x: right, y: piece.y, width: tile.x + tile.width - right, height: piece.height },
    ];
    for (const area of remainder) {
      if (area.width && area.height) result.push({ tile: tile.tile, ...area });
    }
    result.push({
      tile: tile.tile,
      ...piece,
      x: position.x + piece.x - source.x,
      y: position.y + piece.y - source.y,
    });
  }
  if (!found) throw Error("Select at least one painted cell.");
  return result;
}

export function moveTerrainPlacements(
  layer: TileLayer,
  source: TileSelection,
  destination: Point,
): TileLayer {
  if (!layer.terrainPlacements || (source.x === destination.x && source.y === destination.y))
    return layer;
  const { terrainPlacements, ...rest } = layer;
  const placements = terrainPlacements.flatMap((placement) => {
    const { width: size } = terrainPlacementArea(placement);
    const selected = placement.cells.filter((_, i) =>
      selectionContains(source, placement.x + (i % size), placement.y + Math.floor(i / size)),
    ).length;
    if (!selected) return [placement];
    const x = placement.x + destination.x - source.x;
    const y = placement.y + destination.y - source.y;
    return selected === placement.cells.length && x % size === 0 && y % size === 0
      ? [{ ...placement, x, y }]
      : [];
  });
  return placements.length ? { ...rest, terrainPlacements: placements } : rest;
}
