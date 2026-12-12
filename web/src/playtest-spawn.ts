import type { Blockout } from "./blockout-model.js";
import type { ActorFootprint, Entrance, Point } from "./model.js";
import { pixelsPerTile } from "./project-constants.js";
import type { SceneCollision } from "./terrain-collision.js";
import { standardFootprint } from "./world-settings.js";

export function playerBounds(position: Point, footprint: ActorFootprint) {
  return { ...footprint, x: position.x + footprint.x, y: position.y + footprint.y };
}

export class PlayerSpawnError extends Error {
  declare readonly reason: "missing" | "blocked";

  constructor(reason: PlayerSpawnError["reason"], message: string) {
    super(message);
    this.reason = reason;
  }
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
    throw new PlayerSpawnError(
      "missing",
      "In Blockout, use Markers and guides to add a Player spawn on an open tile.",
    );
  const result = checkSpawnTile(spawn, blockerAt, width, height, footprint);
  if (result.position) return result.position;
  const message = entrance
    ? `${entrance.name} is on a blocked tile.`
    : "The player spawn is on a blocked tile. Move the spawn or remove the blocker before playing.";
  const detail =
    message + (result.outside ? " Keep the whole player footprint inside the room." : "");
  if (entrance) throw Error(detail);
  throw new PlayerSpawnError("blocked", detail);
}

// Placement and simulation check the same cells, including footprints spanning multiple tiles.
export function checkSpawnTile(
  spawn: Point,
  blockerAt: SceneCollision,
  width: number,
  height: number,
  footprint = standardFootprint,
) {
  const position = { x: spawn.x * pixelsPerTile, y: spawn.y * pixelsPerTile };
  const b = playerBounds(position, footprint);
  if (
    b.x < 0 ||
    b.y < 0 ||
    b.x + b.width > width * pixelsPerTile ||
    b.y + b.height > height * pixelsPerTile
  )
    return { outside: true };
  for (
    let y = Math.floor(b.y / pixelsPerTile);
    y < Math.ceil((b.y + b.height) / pixelsPerTile);
    y++
  )
    for (
      let x = Math.floor(b.x / pixelsPerTile);
      x < Math.ceil((b.x + b.width) / pixelsPerTile);
      x++
    ) {
      const cell = blockerAt(x, y);
      if (cell?.blocked) return { blocker: { x, y, cell } };
    }
  return { position };
}
