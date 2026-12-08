import type { Entrance, Scene } from "./model.js";
import { resolvePlatformerCollision, sweepPlatformerAxis } from "./platformer-collision.js";
import { playtestSpawn, playerBounds } from "./playtest-spawn.js";
import { pixelsPerTile } from "./project-constants.js";

import { approach, platformerVerticalStep, ticksPerSecond } from "./play-physics.js";
import { resolveProfiles, type WorldSettings } from "./world-settings.js";
export type PlatformerInput = {
  horizontal?: "left" | "right";
  vertical?: "up" | "down";
  jump?: boolean;
};

export function startPlatformer(scene: Scene, entrance?: Entrance, settings?: WorldSettings) {
  const collision = resolvePlatformerCollision(
    scene.width,
    scene.height,
    scene.blockout.terrain,
    scene.blockout.collisionOverrides,
  );
  const { movement, footprint } = resolveProfiles(settings, scene.options);
  const { gravity, jumpSpeed, maxFallSpeed } = platformerVerticalStep(movement);
  const start = playtestSpawn(
    scene.blockout,
    collision.cellAt,
    entrance,
    scene.width,
    scene.height,
    footprint,
  );
  const player = { ...start, width: pixelsPerTile, height: pixelsPerTile };
  const velocity = { x: 0, y: 0 };
  const initialFacing = entrance?.facing || scene.options?.facing || "down";

  return {
    profile: "platformer" as const,
    facing: initialFacing,
    scene,
    player,
    velocity,
    step({ horizontal, vertical, jump }: PlatformerInput) {
      const grounded =
        velocity.y >= 0 &&
        sweepPlatformerAxis(collision, playerBounds(player, footprint), "y", 1) === 0;
      const canJump = jump && grounded;
      if (horizontal) this.facing = horizontal;
      const target =
        ((horizontal === "left" ? -1 : horizontal === "right" ? 1 : 0) * movement.speed) /
        ticksPerSecond;
      velocity.x = approach(
        velocity.x,
        target,
        target ? movement.acceleration : movement.braking,
        grounded ? 1 : movement.airControl,
      );
      const dx = sweepPlatformerAxis(collision, playerBounds(player, footprint), "x", velocity.x);
      player.x += dx;
      if (dx !== velocity.x) velocity.x = 0;
      const bounds = playerBounds(player, footprint);
      const column = Math.floor((bounds.x + bounds.width / 2) / pixelsPerTile);
      const top = Math.floor(bounds.y / pixelsPerTile);
      const bottom = Math.ceil((bounds.y + bounds.height) / pixelsPerTile);
      let climbing = false;
      if (vertical && !canJump) {
        for (let row = top; row < bottom; row++) {
          const cell = collision.cellAt(column, row);
          if (cell?.terrain === "climb" && !cell.blocked) {
            climbing = true;
            break;
          }
        }
      }
      if (canJump) velocity.y = -jumpSpeed;
      else if (climbing) {
        velocity.y = ((vertical === "up" ? -1 : 1) * movement.speed) / ticksPerSecond;
        this.facing = vertical ?? this.facing;
      } else velocity.y = Math.min(maxFallSpeed, velocity.y + gravity);

      const dy = sweepPlatformerAxis(collision, bounds, "y", velocity.y);
      player.y += dy;
      if (climbing || dy !== velocity.y) velocity.y = 0;
    },
    restart() {
      Object.assign(player, start);
      velocity.x = 0;
      this.facing = initialFacing;
      velocity.y = 0;
    },
  };
}
