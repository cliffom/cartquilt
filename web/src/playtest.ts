import type { Scene } from "./model.js";
import { startPlatformer } from "./platformer.js";
import { startTopDownPlaytest } from "./top-down-playtest.js";

export type PlaytestSnapshot = { scene: Scene; scenes: readonly Scene[] };

export function capturePlaytest(scene: Scene, sceneFor: (id: string) => Scene): PlaytestSnapshot {
  const scenes = [scene];
  const visited = new Set([scene.id]);
  for (let index = 0; index < scenes.length; index++) {
    const room = scenes[index];
    // Keep unsupported destinations for the blocked-entry message.
    if (room.blockout.profile !== "top-down") continue;
    for (const { destination } of room.exits) {
      if (visited.has(destination.sceneId)) continue;
      visited.add(destination.sceneId);
      scenes.push(sceneFor(destination.sceneId));
    }
  }
  return structuredClone({ scene, scenes });
}

export function startPlaytest(snapshot: PlaytestSnapshot) {
  return snapshot.scene.blockout.profile === "platformer"
    ? startPlatformer(snapshot.scene)
    : startTopDownPlaytest(snapshot);
}
