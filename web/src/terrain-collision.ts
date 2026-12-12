import type {
  Blockout,
  CollisionOverrideKind,
  MovementProfile,
  TerrainKind,
} from "./blockout-model.js";
import type { Actor } from "./model.js";

export type SceneCollision = (
  x: number,
  y: number,
  preview?: {
    terrain?: TerrainKind | null;
    override?: CollisionOverrideKind | null;
    actorAt?: (x: number, y: number) => Pick<Actor, "id" | "name"> | undefined;
  },
) =>
  | {
      blocked: boolean;
      terrain?: "blocked" | "one-way" | "climb";
      actor?: Pick<Actor, "id" | "name">;
      override?: CollisionOverrideKind;
    }
  | undefined;

export function indexCollisionTerrain(
  width: number,
  height: number,
  terrain: Blockout["terrain"],
  profile: MovementProfile,
) {
  const indices = new Uint8Array(width * height);
  const code = (kind?: TerrainKind | null) =>
    kind === "blocked"
      ? 1
      : kind === "one-way" && profile === "platformer"
        ? 2
        : kind === "climb" && profile === "platformer"
          ? 3
          : 0;
  for (const region of terrain) {
    const value = code(region.kind);
    if (!value) continue;
    for (let y = region.y; y < region.y + region.height; y++) {
      const start = y * width + region.x;
      indices.fill(value, start, start + region.width);
    }
  }
  return (x: number, y: number, preview?: TerrainKind | null) => {
    const value = preview === undefined ? indices[y * width + x] : code(preview);
    return value === 1 ? "blocked" : value === 2 ? "one-way" : value === 3 ? "climb" : undefined;
  };
}

export function withCollisionOverrides(
  width: number,
  height: number,
  overrides: Blockout["collisionOverrides"],
  underlying: SceneCollision,
): SceneCollision {
  const overrideAt = overrides?.length ? new Uint8Array(width * height) : undefined;
  if (overrideAt && overrides) {
    for (const region of overrides) {
      for (let y = region.y; y < region.y + region.height; y++) {
        const start = y * width + region.x;
        overrideAt.fill(region.kind === "open" ? 1 : 2, start, start + region.width);
      }
    }
  }

  return (x, y, preview) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const cell = underlying(x, y, preview);
    const saved = overrideAt?.[y * width + x];
    const override =
      preview?.override !== undefined
        ? preview.override
        : saved === 1
          ? "open"
          : saved === 2
            ? "blocked"
            : undefined;
    return override ? { ...cell, override, blocked: override === "blocked" } : cell;
  };
}

export function isLandingOnly(cell: ReturnType<SceneCollision>) {
  return cell?.terrain === "one-way" && !cell.override;
}
