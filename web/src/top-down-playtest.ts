import { sceneConnections } from "./connections.js";
import { firstCrossedExit, playerCenterTile } from "./exit-trigger.js";
import { startPlatformer } from "./platformer.js";
import type { Entrance, PlaytestTransition, Scene } from "./model.js";
import type { PlaytestSnapshot } from "./playtest.js";
import { startTopDown, type Direction } from "./top-down.js";
import { supportsTraversal } from "./world-settings.js";

export type Traversal =
  | ({
      kind: "arrival";
      message: string;
      sourceName: string;
      exitName: string;
      entranceName: string;
    } & PlaytestTransition)
  | { kind: "blocked"; message: string };
export function startConnectedPlaytest(snapshot: PlaytestSnapshot, entrance?: Entrance) {
  const initialScene = snapshot.scene;
  const links = sceneConnections(snapshot);
  const byScene = new Map<string, typeof links>();
  for (const link of links) {
    const exits = byScene.get(link.source.id);
    if (exits) exits.push(link);
    else byScene.set(link.source.id, [link]);
  }
  function start(scene: Scene, entrance?: Entrance) {
    return scene.blockout.profile === "platformer"
      ? startPlatformer(scene, entrance, snapshot.settings)
      : startTopDown(scene, entrance, snapshot.settings);
  }
  const initialRun = start(initialScene, entrance);
  let scene = initialScene;
  let run = initialRun;

  return {
    get profile() {
      return run.profile;
    },
    get scene() {
      return scene;
    },
    get facing() {
      return run.facing;
    },
    get player() {
      return run.player;
    },
    step(direction?: Direction, secondary?: Direction, jump = false): Traversal | undefined {
      const before = playerCenterTile(run.player);
      if (run.profile === "platformer") {
        run.step({
          horizontal: [direction, secondary].find((value) => value === "right" || value === "left"),
          vertical: [direction, secondary].find((value) => value === "up" || value === "down"),
          jump,
        });
      } else run.step(direction, secondary);
      const link = firstCrossedExit(
        before,
        playerCenterTile(run.player),
        byScene.get(scene.id) ?? [],
        ({ exit }) => exit,
      );
      if (!link) return;

      const { source, exit, target, entrance } = link;
      if (!supportsTraversal(target))
        return {
          kind: "blocked",
          message: `${target.name} is a Logo scene and has no player movement.`,
        };

      try {
        const destination = start(target, entrance);
        destination.facing = exit.facing || snapshot.settings?.facing || destination.facing;
        if ((exit.velocity || snapshot.settings?.velocity) === "carry")
          Object.assign(destination.velocity, run.velocity);
        scene = target;
        run = destination;
        return {
          kind: "arrival",
          message: `${exit.name} → ${target.name} · ${entrance.name}`,
          sceneId: source.id,
          exitId: exit.id,
          destination: exit.destination,
          sourceName: source.name,
          exitName: exit.name,
          entranceName: entrance.name,
        };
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

export { startConnectedPlaytest as startTopDownPlaytest };
