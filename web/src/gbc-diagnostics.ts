import type { Actor, Point, Scene } from "./model.js";
import { gbcViewportTiles, pixelsPerTile } from "./project-constants.js";

export const gbcSpriteLimits = { onscreen: 40, perScanline: 10 };

export function gbcCameraBounds(scene: Pick<Scene, "width" | "height">): Point {
  return {
    x: Math.max(0, scene.width - gbcViewportTiles.width) * pixelsPerTile,
    y: Math.max(0, scene.height - gbcViewportTiles.height) * pixelsPerTile,
  };
}

export function estimateGbcSprites(actors: Scene["actors"], origin: Point) {
  const width = gbcViewportTiles.width * pixelsPerTile;
  const height = gbcViewportTiles.height * pixelsPerTile;
  const rows = new Int32Array(height + 1);
  let onscreen = 0;
  const visible: { actor: Actor; start: number; end: number }[] = [];

  for (const actor of actors) {
    // Model each actor as a rectangle of 8×8 objects, culled individually.
    const left = Math.max(0, Math.floor((origin.x - actor.x) / pixelsPerTile));
    const right = Math.min(
      Math.ceil(actor.width / pixelsPerTile),
      Math.ceil((origin.x + width - actor.x) / pixelsPerTile),
    );
    const top = Math.max(0, Math.floor((origin.y - actor.y) / pixelsPerTile));
    const bottom = Math.min(
      Math.ceil(actor.height / pixelsPerTile),
      Math.ceil((origin.y + height - actor.y) / pixelsPerTile),
    );
    if (left >= right || top >= bottom) continue;

    const columns = right - left;
    onscreen += columns * (bottom - top);
    const start = Math.max(0, actor.y + top * pixelsPerTile - origin.y);
    const end = Math.min(height, actor.y + bottom * pixelsPerTile - origin.y);
    rows[start] += columns;
    rows[end] -= columns;
    visible.push({ actor, start, end });
  }

  let current = 0;
  let peak = 0;
  let scanline = 0;
  for (const [row, change] of rows.entries()) {
    current += change;
    if (current > peak) {
      peak = current;
      scanline = row;
    }
  }
  const contributors = visible
    .filter(({ start, end }) => start <= scanline && scanline < end)
    .map(({ actor }) => actor);
  return { onscreen, peak, scanline, contributors };
}

export type GbcSpriteEstimate = ReturnType<typeof estimateGbcSprites>;
