import { estimateGbcSprites, gbcSpriteLimits } from "./gbc-diagnostics.js";
import type { Scene } from "./model.js";
import { gbcViewportTiles, pixelsPerTile } from "./project-constants.js";

export { gbcSpriteLimits };

export function sceneMetrics(scene: Scene) {
  const tilesBySprite = new Map<string, number>();
  const singleScreen =
    scene.width <= gbcViewportTiles.width && scene.height <= gbcViewportTiles.height;
  for (const actor of scene.actors) {
    const columns = Math.ceil(actor.width / pixelsPerTile);
    const height = Math.ceil(actor.height / pixelsPerTile);
    const tiles = columns * height;
    tilesBySprite.set(actor.sprite, Math.max(tilesBySprite.get(actor.sprite) ?? 0, tiles));
  }
  const gbc = singleScreen ? estimateGbcSprites(scene.actors, { x: 0, y: 0 }) : undefined;
  return {
    actors: scene.actors.length,
    spriteTiles: [...tilesBySprite.values()].reduce((sum, tiles) => sum + tiles, 0),
    triggers: scene.exits.length,
    gbc: gbc
      ? {
          hardwareSprites: gbc.onscreen,
          peakScanline: gbc.peak,
          overBudget:
            gbc.onscreen > gbcSpriteLimits.onscreen || gbc.peak > gbcSpriteLimits.perScanline,
        }
      : undefined,
  };
}
