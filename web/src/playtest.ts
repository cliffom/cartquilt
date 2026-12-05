import { gameplayCamera } from "./play-physics.js";
import type { WorldSettings } from "./world-settings.js";
import type { MovementProfile } from "./blockout-model.js";
import type { Scene } from "./model.js";
import { startConnectedPlaytest } from "./top-down-playtest.js";
import { ticksPerSecond, type Direction } from "./top-down.js";

export type PlaytestSnapshot = {
  settings?: WorldSettings;
  scene: Scene;
  scenes: readonly Scene[];
  entranceId?: string;
};
export type PlaytestInput = { direction?: Direction; secondary?: Direction; jump?: boolean };
export type PlaytestMode = "live" | "recording" | "replaying" | "complete";
type InputSpan = PlaytestInput & { ticks: number };
export type PlaytestRecording = {
  sceneId: string;
  profile: MovementProfile;
  entranceId?: string;
  inputs: readonly Readonly<InputSpan>[];
};

export function playtestTime(ticks: number) {
  return `${(ticks / ticksPerSecond).toFixed(2)} s`;
}

export function capturePlaytest(
  scene: Scene,
  sceneFor: (id: string) => Scene,
  entranceId?: string,
  settings?: WorldSettings,
): PlaytestSnapshot {
  const scenes = [scene];
  const visited = new Set([scene.id]);
  for (let index = 0; index < scenes.length; index++) {
    const room = scenes[index];
    // Keep unsupported destinations for the blocked-entry message.
    if (room.blockout.profile === "logo" || (!settings && room.blockout.profile !== "top-down"))
      continue;
    for (const { destination } of room.exits ?? []) {
      if (visited.has(destination.sceneId)) continue;
      visited.add(destination.sceneId);
      scenes.push(sceneFor(destination.sceneId));
    }
  }
  return structuredClone({ scene, scenes, entranceId, settings });
}

export function canReplay(
  scene: Scene,
  recording: PlaytestRecording | undefined,
): recording is PlaytestRecording {
  return Boolean(
    recording?.sceneId === scene.id &&
      recording.profile === scene.blockout.profile &&
      recording.inputs.length,
  );
}

export function startPlaytest(snapshot: PlaytestSnapshot) {
  const { scene } = snapshot;
  function createRun(entranceId?: string) {
    const entrance =
      entranceId === undefined
        ? undefined
        : scene.entrances.find((entry) => entry.id === entranceId);
    if (entranceId !== undefined && !entrance)
      throw Error("The recorded entrance is no longer in this scene.");
    return startConnectedPlaytest(snapshot, entrance);
  }
  const liveRun = createRun(snapshot.entranceId);
  const liveRunInitialProfile = liveRun.profile;
  let run = liveRun;
  let follow = gameplayCamera(run.scene, snapshot.settings);
  let camera = follow(run.player);
  function resetCamera() {
    follow = gameplayCamera(run.scene, snapshot.settings);
    camera = follow(run.player);
  }
  let ticks = 0;
  let liveTicks = 0;
  let captured: InputSpan[] | undefined;
  let replay:
    | { inputs: PlaytestRecording["inputs"]; index: number; offset: number; ticks: number }
    | undefined;

  function restart() {
    run = liveRun;
    run.restart();
    resetCamera();
    ticks = 0;
    liveTicks = 0;
    captured = undefined;
    replay = undefined;
  }

  return {
    get profile() {
      return run.profile;
    },
    get camera() {
      return camera;
    },
    get scene() {
      return run.scene;
    },
    get facing() {
      return run.facing;
    },
    get player() {
      return run.player;
    },
    get ticks() {
      return ticks;
    },
    get elapsedTicks() {
      return captured || replay ? ticks : liveTicks;
    },
    get replayTicks() {
      return replay?.ticks;
    },
    get mode(): PlaytestMode {
      if (replay) return replay.index < replay.inputs.length ? "replaying" : "complete";
      return captured ? "recording" : "live";
    },
    restart,
    startRecording() {
      restart();
      captured = [];
    },
    stopRecording(): PlaytestRecording | undefined {
      const inputs = captured;
      captured = undefined;
      if (inputs?.length) {
        liveTicks = ticks;
        return {
          sceneId: scene.id,
          profile: liveRunInitialProfile,
          entranceId: snapshot.entranceId,
          inputs,
        };
      }
    },
    startReplay(recording: PlaytestRecording) {
      if (!canReplay(scene, recording))
        throw Error("This recording uses a different scene or movement profile.");
      // Validate a different recorded entrance before replacing the current run.
      const playbackRun =
        recording.entranceId === snapshot.entranceId ? liveRun : createRun(recording.entranceId);
      restart();
      run = playbackRun;
      resetCamera();
      replay = {
        inputs: recording.inputs,
        index: 0,
        offset: 0,
        ticks: recording.inputs.reduce((total, span) => total + span.ticks, 0),
      };
    },
    step(input: PlaytestInput = {}) {
      if (replay) {
        const span = replay.inputs[replay.index];
        if (!span) return;
        input = span;
        if (++replay.offset === span.ticks) {
          replay.index++;
          replay.offset = 0;
        }
      }
      const { direction, secondary } = input;
      const horizontal = direction === "left" || direction === "right" ? direction : undefined;
      const jump = run.profile === "platformer" && Boolean(input.jump);
      // Preserve the recorded timeline. Platformer gravity runs from spawn.
      if (run.profile === "top-down" && ticks === 0 && !direction) return;
      ticks++;
      const gameplayInput = run.profile === "platformer" ? horizontal || jump : direction;
      if (!captured && !replay && (liveTicks > 0 || gameplayInput)) liveTicks++;
      if (captured) {
        const last = captured.at(-1);
        if (
          last &&
          last.direction === direction &&
          last.secondary === secondary &&
          last.jump === jump
        )
          last.ticks++;
        else captured.push({ direction, secondary, jump, ticks: 1 });
      }
      const event = run.step(direction, secondary, jump);
      if (event?.kind === "arrival") resetCamera();
      else camera = follow(run.player);
      return event;
    },
  };
}
