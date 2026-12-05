import type { Blockout } from "./blockout-model.js";
import type { ActorFootprint, Entrance, Point } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";
import type { SceneCollision } from "./terrain-collision.js";
import { standardFootprint } from "./world-settings.js";

export function playerBounds(position: Point, footprint: ActorFootprint) {
  return { ...footprint, x: position.x + footprint.x, y: position.y + footprint.y };
}
export function playtestSpawn(
  blockout: Blockout,
  blockerAt: SceneCollision,
  entrance: Entrance | undefined,
  width: number,
  height: number,
  footprint = standardFootprint,
) {
  const spawn = entrance ?? blockout.elements.find((element) => element.kind === "player-spawn");
  if (!spawn)
    throw Error("In Blockout, use Markers and guides to add a Player spawn on an open tile.");
  const position = { x: spawn.x * pixelsPerTile, y: spawn.y * pixelsPerTile };
  const b = playerBounds(position, footprint);
  const message = entrance
    ? `${entrance.name} is on a blocked tile.`
    : "The player spawn is on a blocked tile. Move the spawn or remove the blocker before playing.";
  if (
    b.x < 0 ||
    b.y < 0 ||
    b.x + b.width > width * pixelsPerTile ||
    b.y + b.height > height * pixelsPerTile
  )
    throw Error(message + " Keep the whole player footprint inside the room.");
  for (
    let y = Math.floor(b.y / pixelsPerTile);
    y < Math.ceil((b.y + b.height) / pixelsPerTile);
    y++
  )
    for (
      let x = Math.floor(b.x / pixelsPerTile);
      x < Math.ceil((b.x + b.width) / pixelsPerTile);
      x++
    )
      if (blockerAt(x, y)?.blocked) throw Error(message);
  return position;
}
