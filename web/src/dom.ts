import type { TileArea } from "./grid-geometry.js";

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
export function positionTileArea(
  node: HTMLElement,
  area: TileArea,
  scene: Pick<TileArea, "width" | "height">,
) {
  node.style.left = `${(area.x / scene.width) * 100}%`;
  node.style.top = `${(area.y / scene.height) * 100}%`;
  node.style.width = `${(area.width / scene.width) * 100}%`;
  node.style.height = `${(area.height / scene.height) * 100}%`;
}
