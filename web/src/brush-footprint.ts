import type { TileArea } from "./grid-geometry.js";
import type { Point } from "./model.js";

export const brushSizes = ["1", "3", "5"] as const;
export type BrushSize = (typeof brushSizes)[number];

export function brushFootprint(
  scene: { width: number; height: number },
  origin: Point,
  size: number,
  unitWidth = 1,
  unitHeight = unitWidth,
): TileArea {
  const radius = Math.floor(size / 2);
  const left = Math.max(origin.x % unitWidth, origin.x - radius * unitWidth);
  const top = Math.max(origin.y % unitHeight, origin.y - radius * unitHeight);
  const right = Math.min(scene.width, origin.x + (radius + 1) * unitWidth);
  const bottom = Math.min(scene.height, origin.y + (radius + 1) * unitHeight);
  return {
    x: left,
    y: top,
    width: Math.floor((right - left) / unitWidth) * unitWidth,
    height: Math.floor((bottom - top) / unitHeight) * unitHeight,
  };
}
