import type { Blockout } from "./blockout-model.js";
import type { Actor } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";
import {
  indexCollisionTerrain,
  withCollisionOverrides,
  type SceneCollision,
} from "./terrain-collision.js";

type CollisionActor = Pick<Actor, "id" | "name" | "x" | "y" | "footprint">;

function hasFootprint(actor: CollisionActor) {
  return actor.footprint !== undefined;
}

function visitFootprintRows(
  width: number,
  height: number,
  physicalActors: readonly CollisionActor[],
  visit: (row: number, left: number, right: number, index: number) => void,
) {
  for (const [index, actor] of physicalActors.entries()) {
    const { footprint } = actor;
    if (!footprint) continue;
    const x = actor.x + footprint.x;
    const y = actor.y + footprint.y;
    // A cell blocks when any of its pixels overlap the footprint. Clip to scene bounds.
    const left = Math.max(0, Math.floor(x / pixelsPerTile));
    const top = Math.max(0, Math.floor(y / pixelsPerTile));
    const right = Math.min(width, Math.ceil((x + footprint.width) / pixelsPerTile));
    const bottom = Math.min(height, Math.ceil((y + footprint.height) / pixelsPerTile));
    if (left >= right) continue;
    for (let row = top; row < bottom; row++) visit(row, left, right, index);
  }
}

// Move, erase and paste previews retain unchanged actors by reference. A decorative
// sprite can move without changing either collision or the painted mask.
export function previewActorFootprints(
  width: number,
  height: number,
  actors: readonly CollisionActor[],
  preview: readonly CollisionActor[],
) {
  if (actors === preview) return;
  const before = actors.filter(hasFootprint);
  const after = preview.filter(hasFootprint);
  if (before.length === after.length && before.every((actor, i) => actor === after[i])) return;

  // Only occupied rows need storage. Preserve overlaps so removing the top
  // actor reveals the one beneath without allocating another full scene grid.
  const rows = new Map<number, { left: number; right: number; actor: CollisionActor }[]>();
  visitFootprintRows(width, height, after, (row, left, right, index) => {
    const spans = rows.get(row) ?? [];
    spans.push({ left, right, actor: after[index] });
    rows.set(row, spans);
  });
  return {
    actorAt(x: number, y: number) {
      const spans = rows.get(y);
      if (!spans) return;
      for (let i = spans.length - 1; i >= 0; i--) {
        const { left, right, actor } = spans[i];
        if (left <= x && x < right) return actor;
      }
    },
  };
}

export function resolveTopDownCollision(
  width: number,
  height: number,
  terrain: Blockout["terrain"],
  actors: readonly CollisionActor[],
  overrides?: Blockout["collisionOverrides"],
): SceneCollision {
  const terrainAt = indexCollisionTerrain(width, height, terrain, "top-down");
  const physicalActors = actors.filter(hasFootprint);
  const actorAt = physicalActors.length ? new Uint32Array(width * height) : undefined;
  if (actorAt) {
    visitFootprintRows(width, height, physicalActors, (row, left, right, index) => {
      // When footprints overlap, report the foremost actor in draw order.
      actorAt.fill(index + 1, row * width + left, row * width + right);
    });
  }

  return withCollisionOverrides(width, height, overrides, (x, y, preview) => {
    const terrain = terrainAt(x, y, preview?.terrain);
    const actor = preview?.actorAt
      ? preview.actorAt(x, y)
      : actorAt && physicalActors[actorAt[y * width + x] - 1];
    if (terrain || actor) return { blocked: true, terrain, actor };
  });
}
