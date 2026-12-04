import type { Entrance, Scene } from "./model.js";
import { resolvePlatformerCollision, sweepPlatformerAxis } from "./platformer-collision.js";
import { playtestSpawn } from "./playtest-spawn.js";
import { pixelsPerTile } from "./project-constants.js";

const gravity = 0.25;
const jumpSpeed = 3.5;
const maxFallSpeed = 4;

export type PlatformerInput = { horizontal?: "left" | "right"; jump?: boolean };

export function startPlatformer(scene: Scene, entrance?: Entrance) {
  const collision = resolvePlatformerCollision(
    scene.width,
    scene.height,
    scene.blockout.terrain,
    scene.blockout.collisionOverrides,
  );
  const start = playtestSpawn(scene.blockout, collision.cellAt, entrance);
  const player = { ...start, width: pixelsPerTile, height: pixelsPerTile };
  let verticalSpeed = 0;

  return {
    profile: "platformer" as const,
    scene,
    player,
    step({ horizontal, jump }: PlatformerInput) {
      const canJump =
        jump && verticalSpeed >= 0 && sweepPlatformerAxis(collision, player, "y", 1) === 0;
      const dx = horizontal === "left" ? -1 : horizontal === "right" ? 1 : 0;
      player.x += sweepPlatformerAxis(collision, player, "x", dx);

      if (canJump) verticalSpeed = -jumpSpeed;
      else verticalSpeed = Math.min(maxFallSpeed, verticalSpeed + gravity);

      const dy = sweepPlatformerAxis(collision, player, "y", verticalSpeed);
      player.y += dy;
      if (dy !== verticalSpeed) verticalSpeed = 0;
    },
    restart() {
      Object.assign(player, start);
      verticalSpeed = 0;
    },
  };
}
