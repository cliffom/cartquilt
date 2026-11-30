import type { ArtworkAsset } from "./artwork-model.js";
import { footprintSize, type TileArea } from "./grid-geometry.js";
import type { Point } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";

export function fitsScene(
  asset: ArtworkAsset,
  point: Point,
  scene: Pick<TileArea, "width" | "height">,
) {
  const area = { ...point, ...footprintSize(asset, pixelsPerTile) };
  return (
    area.x >= 0 &&
    area.y >= 0 &&
    area.x + area.width <= scene.width &&
    area.y + area.height <= scene.height
  );
}
