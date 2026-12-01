import type { Blockout, TerrainKind } from "./blockout-model.js";
import type { Actor } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";

type CollisionActor = Pick<Actor, "id" | "name" | "x" | "y" | "footprint">;
type Blockers = { terrain?: TerrainKind; actor?: CollisionActor };
export type TopDownCollision = (
  x: number,
  y: number,
  terrainPreview?: TerrainKind | null,
) => Blockers | undefined;

function topDownTerrainBlocker(terrain: TerrainKind | undefined) {
  return terrain === "blocked" ? terrain : undefined;
}

export function resolveTopDownCollision(
  width: number,
  height: number,
  terrain: Blockout["terrain"],
  actors: readonly CollisionActor[],
): TopDownCollision {
  const blocked = new Uint8Array(width * height);
  for (const region of terrain) {
    if (!topDownTerrainBlocker(region.kind)) continue;
    for (let y = region.y; y < region.y + region.height; y++) {
      const start = y * width + region.x;
      blocked.fill(1, start, start + region.width);
    }
  }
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

  return (x, y, terrainPreview) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const index = y * width + x;
    const terrain =
      terrainPreview === undefined
        ? blocked[index]
          ? "blocked"
          : undefined
        : topDownTerrainBlocker(terrainPreview ?? undefined);
    const actor = actorAt && physicalActors[actorAt[index] - 1];
    if (terrain || actor) return { terrain, actor };
  };
}
