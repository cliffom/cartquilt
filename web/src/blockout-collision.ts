import type { Blockout } from "./blockout-model.js";
import type { Actor } from "./model.js";
import { resolvePlatformerCollision } from "./platformer-collision.js";
import { withCollisionOverrides, type SceneCollision } from "./terrain-collision.js";
import { resolveTopDownCollision } from "./top-down-collision.js";

export function blockoutCollision(
  width: number,
  height: number,
  blockout: Blockout,
  actors: readonly Actor[],
): SceneCollision {
  const { profile, terrain, collisionOverrides } = blockout;
  if (profile === "logo")
    return withCollisionOverrides(width, height, collisionOverrides, () => undefined);
  if (profile === "platformer")
    return resolvePlatformerCollision(width, height, terrain, collisionOverrides).cellAt;
  return resolveTopDownCollision(width, height, terrain, actors, collisionOverrides);
}
