import type { Blockout, CollisionOverrideKind, TerrainKind } from "./blockout-model.js";
import type { Actor } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";

type CollisionActor = Pick<Actor, "id" | "name" | "x" | "y" | "footprint">;
type CollisionCell = {
  blocked: boolean;
  terrain?: TerrainKind;
  actor?: CollisionActor;
  override?: CollisionOverrideKind;
};
export type TopDownCollision = (
  x: number,
  y: number,
  preview?: { terrain?: TerrainKind | null; override?: CollisionOverrideKind | null },
) => CollisionCell | undefined;

function topDownTerrainBlocker(terrain: TerrainKind | undefined) {
  return terrain === "blocked" ? terrain : undefined;
}

export function resolveTopDownCollision(
  width: number,
  height: number,
  terrain: Blockout["terrain"],
  actors: readonly CollisionActor[],
  overrides?: Blockout["collisionOverrides"],
): TopDownCollision {
  const blocked = new Uint8Array(width * height);
  for (const region of terrain) {
    if (!topDownTerrainBlocker(region.kind)) continue;
    for (let y = region.y; y < region.y + region.height; y++) {
      const start = y * width + region.x;
      blocked.fill(1, start, start + region.width);
    }
  }
  const overrideAt = overrides?.length ? new Uint8Array(width * height) : undefined;
  if (overrideAt && overrides) {
    for (const region of overrides) {
      for (let y = region.y; y < region.y + region.height; y++) {
        const start = y * width + region.x;
        overrideAt.fill(region.kind === "open" ? 1 : 2, start, start + region.width);
      }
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

  return (x, y, preview) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const index = y * width + x;
    const terrain =
      preview?.terrain === undefined
        ? blocked[index]
          ? "blocked"
          : undefined
        : topDownTerrainBlocker(preview.terrain ?? undefined);
    const actor = actorAt && physicalActors[actorAt[index] - 1];
    const savedOverride = overrideAt?.[index];
    const override =
      preview?.override === undefined
        ? savedOverride === 1
          ? "open"
          : savedOverride === 2
            ? "blocked"
            : undefined
        : (preview.override ?? undefined);
    if (override || terrain || actor)
      return {
        blocked: override ? override === "blocked" : !!(terrain || actor),
        terrain,
        actor,
        override,
      };
  };
}
