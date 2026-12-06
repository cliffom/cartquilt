import { elementKinds, type TerrainKind } from "./blockout-model.js";
import { el, positionTileArea } from "./dom.js";
import type { Scene } from "./model.js";
import { maxSceneTilesPerAxis } from "./project-constants.js";
import { prepareTerrainPreview, terrainColors } from "./terrain-rendering.js";

function observeTerrainPreview(canvas: HTMLCanvasElement, scene: Scene) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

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
  const draw = prepareTerrainPreview(scene, hatching);
  canvas.width = 0;
  const observer = new ResizeObserver(([{ contentRect }]) => {
    // Match display pixels for thin outlines, with at least one raster pixel per terrain cell.
    const width = Math.max(
      scene.width,
      Math.min(Math.round(contentRect.width), maxSceneTilesPerAxis),
    );
    const height = Math.max(
      scene.height,
      Math.min(Math.round(contentRect.height), maxSceneTilesPerAxis),
    );
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    draw(ctx);
  });
  observer.observe(canvas);
  return () => observer.disconnect();
}

export function drawBlockout(art: HTMLElement, scene: Scene, showOverrides = false) {
  art.querySelector(":scope > .blockout-layer")?.remove();
  const overrides = showOverrides ? (scene.blockout.collisionOverrides ?? []) : [];
  if (!scene.blockout.terrain.length && !scene.blockout.elements.length && !overrides.length)
    return;
  const layer = el("span", "blockout-layer");
  layer.setAttribute("aria-hidden", "true");
  const terrain = scene.blockout.terrain.length ? el("canvas", "blockout-terrain") : undefined;
  if (terrain) layer.append(terrain);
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
  if (terrain) return observeTerrainPreview(terrain, scene);
}
