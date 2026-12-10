import { decode, type Point } from "./model.js";
import { runSavedPlaytestRoute } from "./playtest-route.js";

import { startingScene } from "./world-settings.js";
import { platformerReachability } from "./platformer-reachability.js";
import { worldChecks } from "./world-checks.js";
import { gbcCameraBounds, estimateGbcSprites } from "./gbc-diagnostics.js";
import { capturePlaytest, startPlaytest, type PlaytestInput } from "./playtest.js";
import { resolvePlatformerCollision } from "./platformer-collision.js";
import { isLandingOnly } from "./terrain-collision.js";
import { resolveTopDownCollision } from "./top-down-collision.js";

type Options = {
  operation: "diagnostics" | "playtest" | "collision" | "playtest-route";
  sceneId?: string;
  routeId?: string;
  entranceId?: string;
  camera?: Point;
  inputs?: (PlaytestInput & { ticks: number })[];
  replay?: boolean;
};
export function run(raw: unknown, options: Options) {
  const { project, revision } = decode(raw);
  if (options.operation === "playtest-route")
    return runSavedPlaytestRoute({ project, revision }, options.routeId ?? "");
  const scene = options.sceneId
    ? project.scenes.find((s) => s.id === options.sceneId)
    : startingScene(project);
  if (options.sceneId && !scene) throw Error("Unknown scene ID.");
  if (options.operation === "collision") {
    if (!scene || scene.blockout.profile === "logo")
      throw Error("Logo scenes have no Play collision grid.");
    const { width, height, actors, blockout } = scene;
    const { profile, terrain, collisionOverrides } = blockout;
    const cellAt =
      profile === "platformer"
        ? resolvePlatformerCollision(width, height, terrain, collisionOverrides).cellAt
        : resolveTopDownCollision(width, height, terrain, actors, collisionOverrides);
    const rows = [];
    for (let y = 0; y < height; y++) {
      let row = "";
      for (let x = 0; x < width; x++) {
        const cell = cellAt(x, y);
        row += cell?.blocked ? "#" : isLandingOnly(cell) ? "=" : ".";
      }
      rows.push(row);
    }
    return { rows };
  }
  if (options.operation === "diagnostics") {
    const origin = options.camera ?? { x: 0, y: 0 };
    if (scene) {
      const bounds = gbcCameraBounds(scene);
      if (origin.x < 0 || origin.y < 0 || origin.x > bounds.x || origin.y > bounds.y)
        throw Error("GBC camera is outside the scene.");
    }
    return {
      revision,
      findings: worldChecks(project),
      sceneId: scene?.id,
      reachability: scene && platformerReachability(scene, project.settings, options.entranceId),
      sprites: scene && estimateGbcSprites(scene.actors, origin),
    };
  }
  if (!scene) throw Error("Create a scene to play the World.");
  const entrance =
    options.entranceId ?? (options.sceneId ? undefined : project.settings?.start?.entranceId);
  const snapshot = capturePlaytest(
    scene,
    (id) => {
      const target = project.scenes.find((s) => s.id === id);
      if (!target) throw Error("Unknown destination.");
      return target;
    },
    entrance,
    project.settings,
  );
  const game = startPlaytest(snapshot);
  game.startRecording();
  const events = [];
  let total = 0;
  for (const span of options.inputs ?? []) {
    for (const direction of [span.direction, span.secondary])
      if (direction !== undefined && !["left", "right", "up", "down"].includes(direction))
        throw Error("Unknown movement direction.");
    total += span.ticks;
    if (!Number.isSafeInteger(span.ticks) || span.ticks < 1 || total > 36000)
      throw Error("Use positive spans totaling at most 36000 ticks.");
    for (let i = 0; i < span.ticks; i++) {
      const event = game.step(span);
      if (event?.kind === "arrival") {
        const { kind, message, sourceName, exitName, entranceName } = event;
        events.push({ tick: game.ticks, kind, message, sourceName, exitName, entranceName });
      } else if (event) events.push({ tick: game.ticks, ...event });
    }
  }
  const recording = game.stopRecording();
  if (options.replay && recording) {
    game.startReplay(recording);
    for (let i = 0; i < (game.replayTicks ?? 0); i++) game.step();
  }
  return {
    revision,
    sceneId: game.scene.id,
    player: game.player,
    camera: game.camera,
    profile: game.profile,
    ticks: game.ticks,
    events,
    recording,
  };
}
