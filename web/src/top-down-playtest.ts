import { sceneConnections } from "./connections.js";
import { containsTile } from "./grid-geometry.js";
import type { Point, Scene } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";
import { startTopDown, type Direction } from "./top-down.js";

export type Traversal = { kind: "arrival" | "blocked"; message: string };
export type TopDownPlaytestSnapshot = { scene: Scene; scenes: readonly Scene[] };

export function captureTopDownPlaytest(
  scene: Scene,
  sceneFor: (id: string) => Scene,
): TopDownPlaytestSnapshot {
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

function centerTile(player: Point) {
  return {
    x: Math.floor((player.x + pixelsPerTile / 2) / pixelsPerTile),
    y: Math.floor((player.y + pixelsPerTile / 2) / pixelsPerTile),
  };
}

export function startTopDownPlaytest(snapshot: TopDownPlaytestSnapshot) {
  const initialScene = snapshot.scene;
  const links = sceneConnections(snapshot);
  const initialRun = startTopDown(initialScene);
  let scene = initialScene;
  let run = initialRun;

  return {
    get scene() {
      return scene;
    },
    get player() {
      return run.player;
    },
    step(direction: Direction): Traversal | undefined {
      const before = centerTile(run.player);
      run.step(direction);
      const after = centerTile(run.player);
      if (before.x === after.x && before.y === after.y) return;
      const link = links.find(
        ({ source, exit }) =>
          source.id === scene.id &&
          containsTile(exit, after.x, after.y) &&
          !containsTile(exit, before.x, before.y),
      );
      if (!link) return;

      const { exit, target, entrance } = link;
      if (target.blockout.profile !== "top-down")
        return {
          kind: "blocked",
          message: `${exit.name} leads to ${target.name}, which needs Top-down movement for this playtest.`,
        };

      try {
        const destination = startTopDown(target, entrance);
        scene = target;
        run = destination;
        return { kind: "arrival", message: `${exit.name} → ${target.name} · ${entrance.name}` };
      } catch (error) {
        return {
          kind: "blocked",
          message: `Cannot enter ${target.name}. ${(error as Error).message}`,
        };
      }
    },
    restart() {
      initialRun.restart();
      scene = initialScene;
      run = initialRun;
    },
  };
}
