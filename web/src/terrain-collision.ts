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
  preview?: { terrain?: TerrainKind | null; override?: CollisionOverrideKind | null },
) =>
  | {
      blocked: boolean;
      terrain?: "blocked" | "one-way";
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
    kind === "blocked" ? 1 : kind === "one-way" && profile === "platformer" ? 2 : 0;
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
    return value === 1 ? "blocked" : value === 2 ? "one-way" : undefined;
  };
}
