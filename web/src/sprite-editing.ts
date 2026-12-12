import type { Actor, ActorFootprint, Point, Scene } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";
import type { TileArea } from "./grid-geometry.js";

export type SpriteTool = "select" | "marquee" | "move" | "erase" | "place" | "paste";

export function spriteContains(sprite: TileArea, { x, y }: Point) {
  return (
    x >= sprite.x && x < sprite.x + sprite.width && y >= sprite.y && y < sprite.y + sprite.height
  );
}

export function spriteAt(actors: readonly Actor[], position: Point) {
  for (let index = actors.length - 1; index >= 0; index--) {
    const actor = actors[index];
    if (spriteContains(actor, position)) return actor;
  }
}

export function spritesIn(actors: readonly Actor[], box: TileArea) {
  return actors
    .filter(
      (actor) =>
        actor.x < box.x + box.width &&
        box.x < actor.x + actor.width &&
        actor.y < box.y + box.height &&
        box.y < actor.y + actor.height,
    )
    .map(({ id }) => id);
}

export function enclosedSprites(actors: readonly Actor[], box: TileArea) {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  return actors
    .filter(
      ({ x, y, width, height }) =>
        x >= box.x && y >= box.y && x + width <= right && y + height <= bottom,
    )
    .map(({ id }) => id);
}

export function offsetSprites(actors: readonly Actor[], delta: Point) {
  return actors.map((actor) => ({ ...actor, x: actor.x + delta.x, y: actor.y + delta.y }));
}

export function spritePositionRange(actors: readonly Actor[], scene: Scene, axis: keyof Point) {
  const size = axis === "x" ? "width" : "height";
  const extent = scene[size] * pixelsPerTile;
  let min = -extent;
  let max = extent;
  for (const actor of actors) {
    min = Math.max(min, -actor[axis]);
    max = Math.min(max, extent - actor[axis] - actor[size]);
  }
  const value = actors.length === 1 ? actors[0][axis] : 0;
  return { value, min: min + value, max: max + value };
}

export function spritesFit(actors: readonly Actor[], scene: Scene) {
  return actors.every(
    ({ x, y, width, height }) =>
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      x >= 0 &&
      y >= 0 &&
      x + width <= scene.width * pixelsPerTile &&
      y + height <= scene.height * pixelsPerTile,
  );
}

export function pasteSprites(actors: readonly Actor[], point: Point) {
  if (!actors.length) return [];
  const x = Math.min(...actors.map((actor) => actor.x));
  const y = Math.min(...actors.map((actor) => actor.y));
  return offsetSprites(actors, { x: point.x * pixelsPerTile - x, y: point.y * pixelsPerTile - y });
}

function sameFootprint(a: ActorFootprint | undefined, b: ActorFootprint | undefined) {
  return (
    a === b ||
    (!!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height)
  );
}

export function sameActor(a: Actor | undefined, b: Actor | undefined) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.id === b.id &&
      a.name === b.name &&
      a.sprite === b.sprite &&
      a.x === b.x &&
      a.y === b.y &&
      a.width === b.width &&
      a.height === b.height &&
      sameFootprint(a.footprint, b.footprint))
  );
}

export function sameActors(a: readonly Actor[], b: readonly Actor[]) {
  return (
    a === b || (a.length === b.length && a.every((actor, index) => sameActor(actor, b[index])))
  );
}

// Apply independent changes from disk to a working copy or history entry. Scene
// drafts never reorder surviving actors. If an external write does, resolve it
// before using a draft that depends on the previous ordering.
export function refreshActorDraft(before: Actor[], saved: Actor[], draft: Actor[]) {
  if (sameActors(before, saved)) return draft;
  if (sameActors(before, draft) || sameActors(saved, draft)) return saved;
  const old = new Map(before.map((actor) => [actor.id, actor]));
  const next = new Map(saved.map((actor) => [actor.id, actor]));
  const working = new Map(draft.map((actor) => [actor.id, actor]));
  const beforeOrder = before.filter(({ id }) => next.has(id)).map(({ id }) => id);
  const savedOrder = saved.filter(({ id }) => old.has(id)).map(({ id }) => id);
  if (beforeOrder.some((id, index) => savedOrder[index] !== id)) return;
  for (const id of new Set([...old.keys(), ...next.keys()])) {
    const previous = old.get(id);
    const incoming = next.get(id);
    if (sameActor(previous, incoming)) continue;
    const local = working.get(id);
    if (!sameActor(local, previous) && !sameActor(local, incoming)) return;
  }
  const merged = draft.flatMap((actor) => {
    if (!old.has(actor.id)) return [next.get(actor.id) ?? actor];
    const latest = next.get(actor.id);
    if (!latest) return [];
    return [sameActor(old.get(actor.id), actor) ? latest : actor];
  });
  const included = new Set(merged.map(({ id }) => id));
  for (const [index, actor] of saved.entries()) {
    if (included.has(actor.id) || old.has(actor.id)) continue;
    const following = saved.slice(index + 1).find(({ id }) => included.has(id));
    const at = following ? merged.findIndex(({ id }) => id === following.id) : merged.length;
    merged.splice(at, 0, actor);
    included.add(actor.id);
  }
  return merged;
}
