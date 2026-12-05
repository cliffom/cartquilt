import { sceneConnections } from "./connections.js";
import { containsTile } from "./grid-geometry.js";
import { startPlatformer } from "./platformer.js";
import type { Entrance, Point, Scene } from "./model.js";
import type { PlaytestSnapshot } from "./playtest.js";
import { pixelsPerTile } from "./project-constants.js";
import { startTopDown, type Direction } from "./top-down.js";
import { supportsTraversal } from "./world-settings.js";

export type Traversal = { kind: "arrival" | "blocked"; message: string };
function centerTile(player: Point) {
  return {
    x: Math.floor((player.x + pixelsPerTile / 2) / pixelsPerTile),
    y: Math.floor((player.y + pixelsPerTile / 2) / pixelsPerTile),
  };
}

export function startConnectedPlaytest(snapshot: PlaytestSnapshot, entrance?: Entrance) {
  const initialScene = snapshot.scene;
  const links = sceneConnections(snapshot);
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
      const before = centerTile(run.player);
      if (run.profile === "platformer") {
        run.step({
          horizontal: direction === "right" || direction === "left" ? direction : undefined,
          jump,
        });
      } else run.step(direction, secondary);
      const after = centerTile(run.player);
      if (before.x === after.x && before.y === after.y) return;
      // Movement sweeps X then Y. Visit each crossed tile even at speeds above one tile per tick.
      let link: (typeof links)[number] | undefined;
      const tile = { ...before };
      for (const axis of ["x", "y"] as const) {
        while (!link && tile[axis] !== after[axis]) {
          const previous = { ...tile };
          tile[axis] += Math.sign(after[axis] - tile[axis]);
          link = links.find(
            ({ source, exit }) =>
              source.id === scene.id &&
              supportsTraversal(source, exit, snapshot.settings) &&
              containsTile(exit, tile.x, tile.y) &&
              !containsTile(exit, previous.x, previous.y),
          );
        }
      }
      if (!link) return;

      const { exit, target, entrance } = link;
      if (!supportsTraversal(target, exit, snapshot.settings))
        return {
          kind: "blocked",
          message:
            target.blockout.profile === "logo"
              ? `${target.name} is a Logo scene and has no player movement.`
              : `${exit.name} leads to ${target.name}, which needs Top-down movement for this playtest.`,
        };

      try {
        const destination = start(target, entrance);
        destination.facing = exit.facing || snapshot.settings?.facing || destination.facing;
        if ((exit.velocity || snapshot.settings?.velocity) === "carry")
          Object.assign(destination.velocity, run.velocity);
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

export { startConnectedPlaytest as startTopDownPlaytest };
