import { pixelsPerTile, gbcViewportTiles } from "./project-constants.js";
import type { Scene, Point } from "./model.js";
import {
  resolveProfiles,
  type WorldSettings,
  type GameplayCamera,
  type Movement,
} from "./world-settings.js";
export const ticksPerSecond = 60;
export function approach(current: number, target: number, rate: number, control = 1) {
  if (control === 0) return current;
  if (!rate) return control === 1 ? target : current + (target - current) * control;
  const change = (rate * control) / ticksPerSecond ** 2;
  return current + Math.sign(target - current) * Math.min(Math.abs(target - current), change);
}
// The jump tick applies launch speed, then subsequent ticks apply gravity.
// The vertex of the sampled parabola falls half a tick after v / g.
export function jumpLayout(m: Pick<Movement, "launchSpeed" | "gravity">) {
  const seconds = m.launchSpeed / m.gravity + 0.5 / ticksPerSecond;
  return { seconds, tiles: (m.gravity * seconds ** 2) / (2 * pixelsPerTile) };
}
export function platformerVerticalStep(movement: Movement) {
  return {
    gravity: movement.gravity / ticksPerSecond ** 2,
    jumpSpeed: movement.launchSpeed / ticksPerSecond,
    maxFallSpeed: movement.maxFallSpeed / ticksPerSecond,
  };
}

// Sum the discrete velocities. The terminal-speed phase may last millions of
// ticks for valid low fall-speed settings, so compute its duration directly.
export function levelJumpTicks(movement: Movement) {
  const { gravity, jumpSpeed, maxFallSpeed } = platformerVerticalStep(movement);
  const ascent = Math.ceil(jumpSpeed / gravity);
  const height = ascent * (jumpSpeed - (gravity * (ascent - 1)) / 2);
  const apexVelocity = -jumpSpeed + gravity * (ascent - 1);
  const ramp = Math.max(0, Math.ceil((maxFallSpeed - apexVelocity) / gravity) - 1);
  const rampDistance = ramp * (apexVelocity + (gravity * (ramp + 1)) / 2);
  if (rampDistance >= height) return Math.ceil(1 + (2 * jumpSpeed) / gravity);
  return ascent + ramp + Math.ceil((height - rampDistance) / maxFallSpeed);
}

export function jumpPhysics(tiles: number, seconds: number) {
  const gravity = (2 * tiles * pixelsPerTile) / seconds ** 2;
  return { gravity, launchSpeed: gravity * (seconds - 0.5 / ticksPerSecond) };
}
export function cameraAxis(
  profile: GameplayCamera,
  position: number,
  start: number,
  length: number,
  view: number,
  dead: number,
  previous?: number,
) {
  const center = Math.round(position) + pixelsPerTile / 2 - view / 2;
  const fixed = start + Math.min(0, (length - view) / 2);
  if (profile.mode === "fixed" || (profile.clamp && length <= view)) return fixed;
  const origin = Math.max(center - dead / 2, Math.min(center + dead / 2, previous ?? center));
  return Math.round(
    profile.clamp ? Math.max(start, Math.min(start + length - view, origin)) : origin,
  );
}

export function gameplayCamera(scene: Scene, settings?: WorldSettings) {
  const { camera } = resolveProfiles(settings, scene.options);
  const bounds = scene.options?.bounds ?? { x: 0, y: 0, width: scene.width, height: scene.height };
  let position: Point | undefined;
  return (player: Point) => {
    position = {
      x: cameraAxis(
        camera,
        player.x,
        bounds.x * pixelsPerTile,
        bounds.width * pixelsPerTile,
        gbcViewportTiles.width * pixelsPerTile,
        camera.deadX,
        position?.x,
      ),
      y: cameraAxis(
        camera,
        player.y,
        bounds.y * pixelsPerTile,
        bounds.height * pixelsPerTile,
        gbcViewportTiles.height * pixelsPerTile,
        camera.deadY,
        position?.y,
      ),
    };
    return position;
  };
}
