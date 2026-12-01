import { elementKinds } from "./blockout-model.js";
import { el, positionTileArea } from "./dom.js";
import type { Scene } from "./model.js";

export function drawBlockout(art: HTMLElement, scene: Scene, showOverrides = false) {
  art.querySelector(":scope > .blockout-layer")?.remove();
  const overrides = showOverrides ? (scene.blockout.collisionOverrides ?? []) : [];
  if (!scene.blockout.terrain.length && !scene.blockout.elements.length && !overrides.length)
    return;
  const layer = el("span", "blockout-layer");
  layer.setAttribute("aria-hidden", "true");
  for (const region of scene.blockout.terrain) {
    const tile = el("span", "blockout-terrain");
    tile.dataset.terrain = region.kind;
    positionTileArea(tile, region, scene);
    layer.append(tile);
  }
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
