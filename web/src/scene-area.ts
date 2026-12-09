import {
  containsTile,
  selectionContains,
  selectionParts,
  intersection,
  traceTiles,
  type TileSelection,
  type TileArea,
} from "./grid-geometry.js";
import type { Scene, Point } from "./model.js";
import type { PaintedTile, TiledStamp } from "./artwork-model.js";

// A terrain target cannot collide with a valid layer ID.
export const terrainTarget = ":terrain";
export type ScenePattern = Pick<TileArea, "width" | "height"> & {
  target: "terrain" | "artwork";
  paintedCellsOnly?: boolean;
  tiled?: TiledStamp;
  tiles: PaintedTile[];
};

export function tiledStampPattern(stamp: TiledStamp): ScenePattern {
  return {
    target: "artwork",
    tiled: stamp,
    width: stamp.width,
    height: stamp.height,
    tiles: stamp.cells.map((tile, index) => ({
      tile,
      x: index % stamp.width,
      y: Math.floor(index / stamp.width),
      width: 1,
      height: 1,
    })),
  };
}

export function traceStampOrigins(
  scene: Pick<Scene, "width" | "height">,
  stamp: Pick<ScenePattern, "width" | "height">,
  anchor: Point,
  from: Point,
  to: Point,
  visit: (position: Point) => void,
) {
  const offsetX = anchor.x % stamp.width;
  const offsetY = anchor.y % stamp.height;
  // Reserve a leading row and column for the partial footprints at the scene edge.
  const stride = Math.ceil(scene.width / stamp.width) + 1;
  const slot = ({ x, y }: Point) =>
    (Math.floor((y - offsetY) / stamp.height) + 1) * stride +
    Math.floor((x - offsetX) / stamp.width) +
    1;
  traceTiles(stride, slot(from), slot(to), (index) => {
    const x = ((index % stride) - 1) * stamp.width + offsetX;
    const y = (Math.floor(index / stride) - 1) * stamp.height + offsetY;
    if (x >= 0 && y >= 0 && x + stamp.width <= scene.width && y + stamp.height <= scene.height)
      visit({ x, y });
  });
}

export function areaCells(area: TileSelection, stride: number) {
  const cells = new Set<number>();
  for (const part of selectionParts(area))
    for (let y = part.y; y < part.y + part.height; y++)
      for (let x = part.x; x < part.x + part.width; x++) cells.add(y * stride + x);
  return cells;
}

export function targetTiles(scene: Scene, layerId: string): PaintedTile[] {
  if (layerId === terrainTarget)
    return scene.blockout.terrain.map(({ kind, ...area }) => ({ tile: kind, ...area }));
  const layer = scene.tileLayers.find((entry) => entry.id === layerId);
  if (!layer || layer.hidden) throw Error("Select a visible tile layer.");
  return layer.tiles;
}

export function copyArea(scene: Scene, layerId: string, area: TileSelection): ScenePattern {
  const parts = selectionParts(area);
  const tiles = targetTiles(scene, layerId).flatMap((region) =>
    parts.flatMap((part) => {
      const piece = intersection(region, part);
      return piece
        ? [{ ...piece, tile: region.tile, x: piece.x - area.x, y: piece.y - area.y }]
        : [];
    }),
  );
  return {
    width: area.width,
    height: area.height,
    target: layerId === terrainTarget ? "terrain" : "artwork",
    ...(area.parts && { paintedCellsOnly: true }),
    tiles,
  };
}

export function contiguousCells(
  scene: Scene,
  layerId: string,
  point: Point,
  bounds?: TileSelection,
) {
  const { width, height } = scene;
  const area = bounds ?? { x: 0, y: 0, width, height };
  const cells = new Set<number>();
  if (!selectionContains(area, point.x, point.y)) return cells;
  const regions = targetTiles(scene, layerId);
  const source = regions.find((region) => containsTile(region, point.x, point.y))?.tile;
  const visited = new Uint8Array(width * height);
  if (source) visited.fill(1);
  for (const region of regions) {
    const blocked = region.tile === source ? 0 : 1;
    for (let y = region.y; y < region.y + region.height; y++)
      visited.fill(blocked, y * width + region.x, y * width + region.x + region.width);
  }
  const pending = [point.y * width + point.x];
  visited[pending[0]] = 1;
  function visit(cell: number) {
    if (
      !visited[cell] &&
      (!bounds?.parts || selectionContains(bounds, cell % width, Math.floor(cell / width)))
    ) {
      visited[cell] = 1;
      pending.push(cell);
    }
  }
  while (pending.length) {
    const cell = pending.pop();
    if (cell === undefined) break;
    cells.add(cell);
    const x = cell % width,
      y = Math.floor(cell / width);
    if (x > area.x) visit(cell - 1);
    if (x + 1 < area.x + area.width) visit(cell + 1);
    if (y > area.y) visit(cell - width);
    if (y + 1 < area.y + area.height) visit(cell + width);
  }
  return cells;
}
