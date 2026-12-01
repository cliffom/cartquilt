import type { Point, Scene } from "../model.js";

export const cardWidth = 208;

type Size = Pick<Scene, "width" | "height">;
type Card = { id: string; position: Point; size: Size };

export function cardHeight(scene: Size) {
  const imageHeight = Math.round(((cardWidth - 14) * scene.height) / scene.width);
  return 40 + Math.min(144, Math.max(64, imageHeight));
}

export function placeSceneCard(
  size: Size,
  cards: Card[],
  camera: Point & { zoom: number },
  viewport: Size,
  selectedId?: string,
): Point | undefined {
  if (viewport.width <= 0 || viewport.height <= 0 || camera.zoom <= 0) return;

  const left = -camera.x / camera.zoom;
  const top = -camera.y / camera.zoom;
  const right = left + viewport.width / camera.zoom;
  const bottom = top + viewport.height / camera.zoom;
  const height = cardHeight(size);
  const gap = 24;
  const occupied = cards.map(({ id, position, size }) => ({
    id,
    x: position.x,
    y: position.y,
    right: position.x + cardWidth,
    bottom: position.y + cardHeight(size),
  }));
  const anchor = occupied.find(
    (card) =>
      card.id === selectedId &&
      card.x < right &&
      card.right > left &&
      card.y < bottom &&
      card.bottom > top,
  );
  const preferred = {
    x: anchor ? anchor.right + gap : (left + right - cardWidth) / 2,
    y: anchor?.y ?? (top + bottom - height) / 2,
  };
  const clamp = (value: number, min: number, max: number) =>
    min <= max ? Math.min(max, Math.max(min, value)) : (min + max) / 2;
  const visibleX = clamp(preferred.x, Math.ceil(left), Math.floor(right - cardWidth));
  const visibleY = clamp(preferred.y, Math.ceil(top), Math.floor(bottom - height));

  let best: { point: Point; clipped: number; distance: number } | undefined;
  function consider(x: number, y: number) {
    x = Math.round(x);
    y = Math.round(y);
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return;
    if (
      occupied.some(
        (card) =>
          x < card.right + gap &&
          x + cardWidth + gap > card.x &&
          y < card.bottom + gap &&
          y + height + gap > card.y,
      )
    )
      return;
    const clipped =
      Math.max(0, left - x) +
      Math.max(0, x + cardWidth - right) +
      Math.max(0, top - y) +
      Math.max(0, y + height - bottom);
    const distance = Math.hypot(x - preferred.x, y - preferred.y);
    if (!best || clipped < best.clipped || (clipped === best.clipped && distance < best.distance))
      best = { point: { x, y }, clipped, distance };
  }

  consider(preferred.x, preferred.y);
  consider(visibleX, visibleY);
  // Try beside existing cards, keeping each candidate aligned to either the view or the card.
  for (const card of anchor ? [anchor, ...occupied.filter((card) => card !== anchor)] : occupied) {
    for (const x of [card.right + gap, card.x - cardWidth - gap]) {
      consider(x, visibleY);
      consider(x, card.y);
    }
    for (const y of [card.bottom + gap, card.y - height - gap]) {
      consider(visibleX, y);
      consider(card.x, y);
    }
  }
  return best?.point;
}
