import { artworkImage } from "./artwork-model.js";
import { el, positionTileArea } from "./dom.js";
import type { Scene } from "./model.js";

export function drawTileLayers(
  art: HTMLElement,
  scene: Scene,
  visible: boolean,
  versions?: ReadonlyMap<string, string>,
) {
  art.querySelector(":scope > .artwork-tiles")?.remove();
  if (!visible || !scene.tileLayers.some((layer) => !layer.hidden && layer.tiles.length)) return;
  const group = el("span", "artwork-tiles");
  group.setAttribute("aria-hidden", "true");
  for (const layer of scene.tileLayers) {
    if (layer.hidden) continue;
    const surface = el("span", "artwork-layer");
    surface.dataset.layer = layer.id;
    for (const region of layer.tiles) {
      const tile = el("span", "artwork-tile");
      tile.dataset.tile = region.tile;
      tile.style.backgroundImage = `url("${artworkImage("tile", region.tile, versions?.get(region.tile))}")`;
      tile.style.backgroundSize = `${100 / region.width}% ${100 / region.height}%`;
      positionTileArea(tile, region, scene);
      surface.append(tile);
    }
    group.append(surface);
  }
  const after =
    art.querySelector(":scope > .background") ?? art.querySelector(":scope > .blockout-layer");
  if (after) after.after(group);
  else art.prepend(group);
}
