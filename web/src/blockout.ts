import { elementKinds, type TerrainKind } from "./blockout-model.js";
import { el, positionTileArea } from "./dom.js";
import type { Scene } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";
import { drawTerrain, terrainColors, terrainForRendering } from "./terrain-rendering.js";

function terrainThumbnail(scene: Scene) {
  const canvas = el("canvas", "blockout-terrain");
  // Bound thumbnail buffers independently of the maximum authorable scene size.
  const scale = Math.min(pixelsPerTile, 512 / Math.max(scene.width, scene.height));
  canvas.width = Math.ceil(scene.width * scale);
  canvas.height = Math.ceil(scene.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // Anchor both hatch directions to the scene so patterns continue across terrain cells.
  const hatching: Partial<Record<TerrainKind, CanvasPattern>> = {};
  for (const kind of ["blocked", "hazard"] as const) {
    if (!scene.blockout.terrain.some((region) => region.kind === kind)) continue;
    const swatch = el("canvas");
    swatch.width = swatch.height = 8;
    const ink = swatch.getContext("2d");
    if (!ink) continue;
    ink.fillStyle = terrainColors[kind] + (kind === "blocked" ? "80" : "90");
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++)
        if ((x + (kind === "blocked" ? y : 8 - y)) % 8 < 2) ink.fillRect(x, y, 1, 1);
    const pattern = ctx.createPattern(swatch, "repeat");
    if (pattern) hatching[kind] = pattern;
  }
  drawTerrain(
    ctx,
    scene,
    terrainForRendering(scene),
    { x: canvas.width / scene.width, y: canvas.height / scene.height },
    { x: 0, y: 0 },
    "59",
    undefined,
    hatching,
  );
  return canvas;
}

export function drawBlockout(art: HTMLElement, scene: Scene, showOverrides = false) {
  art.querySelector(":scope > .blockout-layer")?.remove();
  const overrides = showOverrides ? (scene.blockout.collisionOverrides ?? []) : [];
  if (!scene.blockout.terrain.length && !scene.blockout.elements.length && !overrides.length)
    return;
  const layer = el("span", "blockout-layer");
  layer.setAttribute("aria-hidden", "true");
  if (scene.blockout.terrain.length) layer.append(terrainThumbnail(scene));
  for (const region of overrides) {
    const tile = el("span", "blockout-override");
    tile.dataset.override = region.kind;
    positionTileArea(tile, region, scene);
    layer.append(tile);
  }
  for (const marker of scene.blockout.elements) {
    const style = elementKinds[marker.kind];
    const node = el("span", style.point ? "blockout-marker" : "blockout-guide");
    node.dataset.element = marker.kind;
    const caption = el("span", "blockout-symbol", style.symbol);
    node.append(caption);
    positionTileArea(node, marker, scene);
    layer.append(node);
  }
  art.prepend(layer);
}
