import type { Blockout } from "./blockout-model.js";
import type { Actor } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";
import {
  indexCollisionTerrain,
  withCollisionOverrides,
  type SceneCollision,
} from "./terrain-collision.js";

type CollisionActor = Pick<Actor, "id" | "name" | "x" | "y" | "footprint">;

export function resolveTopDownCollision(
  width: number,
  height: number,
  terrain: Blockout["terrain"],
  actors: readonly CollisionActor[],
  overrides?: Blockout["collisionOverrides"],
): SceneCollision {
  const terrainAt = indexCollisionTerrain(width, height, terrain, "top-down");
  const physicalActors = actors.filter(({ footprint }) => footprint !== undefined);
  const actorAt = physicalActors.length ? new Uint32Array(width * height) : undefined;
  for (const [index, actor] of physicalActors.entries()) {
    const { footprint } = actor;
    if (!actorAt || !footprint) continue;
    const x = actor.x + footprint.x;
    const y = actor.y + footprint.y;
    // A cell blocks when any of its pixels overlap the footprint. Clip to scene bounds.
    const left = Math.max(0, Math.floor(x / pixelsPerTile));
    const top = Math.max(0, Math.floor(y / pixelsPerTile));
    const right = Math.min(width, Math.ceil((x + footprint.width) / pixelsPerTile));
    const bottom = Math.min(height, Math.ceil((y + footprint.height) / pixelsPerTile));
    if (left >= right) continue;
    for (let row = top; row < bottom; row++) {
      // When footprints overlap, report the foremost actor in draw order.
      actorAt.fill(index + 1, row * width + left, row * width + right);
    }
  }

  return withCollisionOverrides(width, height, overrides, (x, y, preview) => {
    const terrain = terrainAt(x, y, preview?.terrain);
    const actor = actorAt && physicalActors[actorAt[y * width + x] - 1];
    if (terrain || actor) return { blocked: true, terrain, actor };
  });
}
