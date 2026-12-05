import type { Entrance, Scene } from "./model.js";
import { playtestSpawn, playerBounds } from "./playtest-spawn.js";
import { resolveTopDownCollision } from "./top-down-collision.js";
import { sweepPlatformerAxis } from "./platformer-collision.js";
import { approach, ticksPerSecond } from "./play-physics.js";
import { resolveProfiles, type WorldSettings, type Facing } from "./world-settings.js";
export { ticksPerSecond };
const directionSteps = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
export type Direction = Facing;
export function startTopDown(
  scene: Pick<Scene, "width" | "height" | "blockout"> & Partial<Pick<Scene, "actors" | "options">>,
  entrance?: Entrance,
  settings?: WorldSettings,
) {
  if (scene.blockout.profile !== "top-down")
    throw Error(
      "This preview supports top-down movement. Choose Top-down in Blockout → Setup to play this scene.",
    );
  const { movement, footprint } = resolveProfiles(settings, scene.options);
  const { width, height } = scene;
  const cellAt = resolveTopDownCollision(
    width,
    height,
    scene.blockout.terrain,
    scene.actors ?? [],
    scene.blockout.collisionOverrides,
  );
  const collision = { width, height, cellAt };
  const start = playtestSpawn(scene.blockout, cellAt, entrance, width, height, footprint);
  const player = { ...start },
    velocity = { x: 0, y: 0 };
  const initialFacing = entrance?.facing || scene.options?.facing || "down";
  let ticks = 0;
  return {
    profile: "top-down" as const,
    player,
    velocity,
    facing: initialFacing,
    step(direction?: Direction, second?: Direction) {
      ticks++;
      if (direction) this.facing = direction;
      const a = direction && directionSteps[direction],
        b = movement.directions === 8 && second && directionSteps[second];
      if (a && movement.directions === 4) velocity[a.x ? "y" : "x"] = 0;
      const diagonal = a && b && a.x !== b.x && a.y !== b.y;
      const scale =
        movement.speed / ticksPerSecond / (diagonal && movement.normalize ? Math.SQRT2 : 1);
      for (const axis of ["x", "y"] as const) {
        const target = ((a?.[axis] ?? 0) + (diagonal ? b[axis] : 0)) * scale;
        velocity[axis] = approach(
          velocity[axis],
          target,
          target ? movement.acceleration : movement.braking,
        );
        const d = sweepPlatformerAxis(
          collision,
          playerBounds(player, footprint),
          axis,
          velocity[axis],
        );
        player[axis] += d;
        if (d !== velocity[axis]) velocity[axis] = 0;
      }
    },
    get seconds() {
      return ticks / ticksPerSecond;
    },
    restart() {
      Object.assign(player, start);
      velocity.x = velocity.y = ticks = 0;
      this.facing = initialFacing;
    },
  };
}
