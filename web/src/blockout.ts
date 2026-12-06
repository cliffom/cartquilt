import { elementKinds, type TerrainKind } from "./blockout-model.js";
import { el, positionTileArea } from "./dom.js";
import type { Scene } from "./model.js";
import { maxSceneTilesPerAxis } from "./project-constants.js";
import { prepareTerrainPreview, terrainColors } from "./terrain-rendering.js";

function displayTerrainEdges(
  scene: Scene,
  geometry: ReturnType<typeof prepareTerrainPreview>["geometry"],
) {
  const layer = el("span", "blockout-terrain-edges");
  for (const { kind, horizontal, vertical } of geometry) {
    const group = el("span", "blockout-terrain-edge-group");
    group.style.color = terrainColors[kind];
    for (const { coordinate, start, end, inward } of horizontal) {
      const edge = el("span", "blockout-terrain-edge");
      Object.assign(edge.style, {
        left: `${(start / scene.width) * 100}%`,
        top: `${(coordinate / scene.height) * 100}%`,
        width: `${((end - start) / scene.width) * 100}%`,
        height: kind === "one-way" && inward === 1 ? "3px" : "1px",
        transform: inward === -1 ? "translateY(-100%)" : "",
      });
      group.append(edge);
    }
    for (const { coordinate, start, end, inward } of vertical) {
      const edge = el("span", "blockout-terrain-edge");
      Object.assign(edge.style, {
        left: `${(coordinate / scene.width) * 100}%`,
        top: `${(start / scene.height) * 100}%`,
        width: "1px",
        height: `${((end - start) / scene.height) * 100}%`,
        transform: inward === -1 ? "translateX(-100%)" : "",
      });
      group.append(edge);
    }
    layer.append(group);
  }
  return layer;
}

function previewPixels(displayPixels: number, cells: number) {
  if (displayPixels <= maxSceneTilesPerAxis) return Math.max(displayPixels, cells);
  // Keep every tile on an exact raster boundary when the bitmap is enlarged.
  return Math.floor(maxSceneTilesPerAxis / cells) * cells;
}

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
  const { draw, geometry } = prepareTerrainPreview(scene, hatching);
  let edges: HTMLElement | undefined;
  let outlinedInCanvas: boolean | undefined;
  const observer = new ResizeObserver(([{ contentRect }]) => {
    const displayWidth = Math.round(contentRect.width);
    const displayHeight = Math.round(contentRect.height);
    const width = previewPixels(displayWidth, scene.width);
    const height = previewPixels(displayHeight, scene.height);
    const outlineInCanvas = width >= displayWidth && height >= displayHeight;
    if (canvas.width === width && canvas.height === height && outlinedInCanvas === outlineInCanvas)
      return;
    canvas.width = width;
    canvas.height = height;
    draw(ctx, outlineInCanvas);
    outlinedInCanvas = outlineInCanvas;
    if (outlineInCanvas) edges?.remove();
    else {
      // A large playtest room stretches the fill bitmap. Keep each outline in CSS pixels.
      edges ??= displayTerrainEdges(scene, geometry);
      canvas.after(edges);
    }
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
