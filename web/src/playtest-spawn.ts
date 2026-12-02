import type { Blockout } from "./blockout-model.js";
import type { Entrance } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";
import type { SceneCollision } from "./terrain-collision.js";

export function playtestSpawn(blockout: Blockout, blockerAt: SceneCollision, entrance?: Entrance) {
  const spawn = entrance ?? blockout.elements.find((element) => element.kind === "player-spawn");
  if (!spawn)
    throw Error("In Blockout, open Markers and guides and add a Player spawn on an open tile.");

  if (blockerAt(spawn.x, spawn.y)?.blocked)
    throw Error(
      entrance
        ? `${entrance.name} is on a blocked tile.`
        : "The player spawn is on a blocked tile. Move the spawn or remove the blocker before playing.",
    );

  return { x: spawn.x * pixelsPerTile, y: spawn.y * pixelsPerTile };
}
