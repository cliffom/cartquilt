import { Fieldset } from "./ui/fields.js";
import {
  ControlLabel,
  Button,
  DialogActions,
  WorkbenchDialog,
  ActionButton,
} from "./ui/controls.js";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookmarkPlus,
  Circle,
  CircleQuestionMark,
  Info,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Square,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  canReplay,
  playtestTime,
  startPlaytest,
  type PlaytestInput,
  type PlaytestMode,
  type PlaytestRecording,
  type PlaytestSnapshot,
} from "../playtest.js";
import { PlayerSpawnError } from "../playtest-spawn.js";
import { gbcViewportTiles, pixelsPerTile } from "../project-constants.js";
import type { Traversal } from "../top-down-playtest.js";
import { ticksPerSecond, type Direction } from "../top-down.js";
import {
  isGbcButton,
  readPlaytestGamepad,
  type GbcBindings,
  type GbcButton,
  type GbcInput,
  type PlaytestGamepadInput,
} from "./playtest-gamepad.js";
import { TooltipButton } from "./tooltip-button.js";
import { useTouchButtonAction } from "./touch-button-action.js";
import { PlaytestViewMenu } from "./playtest-view-menu.js";
import { SceneImage } from "./world-map.js";
import {
  needsArtworkSurface,
  preloadPlayArtwork,
  type PlayArtwork,
} from "./artwork-preview-surface.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";

type TimedArrival = Extract<Traversal, { kind: "arrival" }> & { tick: number };

function PlaytestInfo({
  scene,
  elapsed,
  fps,
  arrival,
  issue,
  close,
}: {
  scene: string;
  elapsed: number;
  fps: string;
  arrival?: TimedArrival;
  issue?: string;
  close: () => void;
}) {
  const heading = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  const dialog = useNativeDialog(close, { initialFocus: closeButton });
  return (
    <WorkbenchDialog
      {...dialog.dialogProps}
      className="scene-playtest-info"
      aria-labelledby={heading}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape" && event.repeat) event.preventDefault();
      }}
    >
      <header>
        <h2 id={heading}>Playtest info</h2>
        <TooltipButton label="Close playtest info" ref={closeButton} onClick={dialog.close}>
          <Info size={19} aria-hidden="true" />
        </TooltipButton>
      </header>
      <dl>
        <dt>Scene</dt>
        <dd>{scene}</dd>
        <dt>Elapsed</dt>
        <dd>{playtestTime(elapsed)}</dd>
        <dt>Frame rate</dt>
        <dd>{fps}</dd>
      </dl>
      {issue && <p>{issue}</p>}
      <h3>Last arrival</h3>
      {arrival ? (
        <dl>
          <dt>From</dt>
          <dd>{arrival.sourceName}</dd>
          <dt>Exit</dt>
          <dd>{arrival.exitName}</dd>
          <dt>Entrance</dt>
          <dd>{arrival.entranceName}</dd>
          <dt>Time</dt>
          <dd role="timer" aria-label="Arrival time" data-ticks={arrival.tick}>
            {playtestTime(arrival.tick)}
          </dd>
        </dl>
      ) : (
        <p>No arrivals yet.</p>
      )}
    </WorkbenchDialog>
  );
}

const movementKeys = new Map<string, Direction>([
  ["arrowup", "up"],
  ["w", "up"],
  ["arrowdown", "down"],
  ["s", "down"],
  ["arrowleft", "left"],
  ["a", "left"],
  ["arrowright", "right"],
  ["d", "right"],
]);
const directions = [
  ["up", ArrowUp],
  ["left", ArrowLeft],
  ["down", ArrowDown],
  ["right", ArrowRight],
] as const;
const platformerButtons: GbcBindings = { a: "jump", start: "pause" };
const topDownButtons: GbcBindings = { start: "pause" };
const viewWidth = gbcViewportTiles.width * pixelsPerTile;
const viewHeight = gbcViewportTiles.height * pixelsPerTile;
const maxFrameGapMs = 250;
const fpsSampleMs = 500;
const controllerDirection = Symbol();
const controllerSecondary = Symbol();

const runStatuses: Record<PlaytestMode, string> = {
  live: "Live",
  recording: "Recording",
  replaying: "Replaying",
  complete: "Replay complete",
};

function KeyboardShortcuts({ platformer, climb }: { platformer: boolean; climb: boolean }) {
  return (
    <>
      <dl aria-label="Gameplay">
        <dt>Move</dt>
        <dd>
          {!platformer && (
            <>
              <kbd>↑</kbd> <kbd>↓</kbd>{" "}
            </>
          )}
          <kbd>←</kbd> <kbd>→</kbd> or{" "}
          {!platformer && (
            <>
              <kbd>W</kbd> <kbd>S</kbd>{" "}
            </>
          )}
          <kbd>A</kbd> <kbd>D</kbd>
        </dd>
        {climb && (
          <>
            <dt>Climb</dt>
            <dd>
              <kbd>↑</kbd> <kbd>↓</kbd> or <kbd>W</kbd> <kbd>S</kbd>
            </dd>
          </>
        )}
        {platformer && (
          <>
            <dt>Jump</dt>
            <dd>
              <kbd>Space</kbd>
            </dd>
          </>
        )}
      </dl>
      <dl aria-label="Modal navigation">
        <dt>Move focus</dt>
        <dd>
          <kbd>Tab</kbd> or <kbd>Shift</kbd> + <kbd>Tab</kbd>
        </dd>
        <dt>Activate button</dt>
        <dd>
          <kbd>Enter</kbd> or <kbd>Space</kbd>
        </dd>
        <dt>Close shortcuts</dt>
        <dd>
          <kbd>Esc</kbd>
        </dd>
      </dl>
    </>
  );
}

export type PlaytestSession = {
  snapshot: PlaytestSnapshot;
  placeSpawn?: (trigger: HTMLButtonElement | null) => void;
  retainRouteRecording?: (recording: PlaytestRecording, destinationSceneId: string) => void;
  routeRecording?: PlaytestRecording;
  saveRouteOpen?: boolean;
  openSaveRoute?: (trigger: HTMLButtonElement) => void;
  tileImageVersions?: ReadonlyMap<string, string>;
  blockoutOnly: boolean;
  setBlockoutOnly: (blockoutOnly: boolean) => void;
};

export function ScenePlaytest({
  session: {
    snapshot,
    placeSpawn,
    blockoutOnly,
    setBlockoutOnly,
    tileImageVersions,
    retainRouteRecording,
    routeRecording,
    saveRouteOpen,
    openSaveRoute,
  },
  editingAvailable,
  canOpenBlockout,
  playTrigger,
  recording,
  saveRecording,
  close,
}: {
  session: PlaytestSession;
  editingAvailable: boolean;
  canOpenBlockout: boolean;
  playTrigger: RefObject<HTMLButtonElement | null>;
  recording?: PlaytestRecording;
  saveRecording: (recording: PlaytestRecording) => void;
  close: (openBlockout?: boolean) => void;
}) {
  const [{ run: liveRun, error }] = useState(() => {
    if (snapshot.scene.blockout.profile === "logo") return {};
    try {
      return { run: startPlaytest(snapshot) };
    } catch (error) {
      return { error: error as Error };
    }
  });
  const [recoveredReplay, setRecoveredReplay] = useState<ReturnType<typeof startPlaytest>>();
  const run = liveRun ?? recoveredReplay;
  const [traversal, setTraversal] = useState<Traversal>();
  const [arrival, setArrival] = useState<TimedArrival>();
  const [mode, setMode] = useState<PlaytestMode>("live");
  const [clockStarted, setClockStarted] = useState(false);
  const recordingAction = useTouchButtonAction(mode === "recording");
  const [paused, setPaused] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [infoFps, setInfoFps] = useState<string>();
  const infoOpen = infoFps !== undefined;
  const [localInputs, setLocalInputs] = useState<ReadonlyMap<string | number, GbcInput>>(new Map());
  const [controllerInput, setControllerInput] = useState<PlaytestGamepadInput>();
  const helpId = useId();
  const helpPanel = useRef<HTMLElement>(null);
  const helpTrigger = useRef<HTMLButtonElement>(null);
  const restoreHelpFocus = useRef(false);
  const pauseButton = useRef<HTMLButtonElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const completionButton = useRef<HTMLButtonElement>(null);
  const focusCompletion = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLElement>(null);
  const infoTrigger = useRef<HTMLButtonElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLSpanElement>(null);
  const artwork = useRef<PlayArtwork>({ images: new Map() });
  const timer = useRef<HTMLSpanElement>(null);
  const fpsOutput = useRef<HTMLSpanElement>(null);
  const fpsSample = useRef<{ start: number; frames: number }>(undefined);
  const progress = useRef<HTMLProgressElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const spawnButton = useRef<HTMLButtonElement>(null);
  const held = useRef(new Map<string | number | symbol, GbcInput>());
  const pending = useRef<PlaytestInput>({});
  const controllerJumpPending = useRef(false);
  const lastControllerInput = useRef<PlaytestGamepadInput>(undefined);
  const waitForDirectionChange = useRef(false);
  const resetClock = useRef(false);
  const platformer = (run?.profile ?? snapshot.scene.blockout.profile) === "platformer";
  const bindings = platformer ? platformerButtons : topDownButtons;
  const acceptsInput = mode === "live" || mode === "recording";
  const scene = run?.scene ?? snapshot.scene;
  const climb = platformer && scene.blockout.terrain.some(({ kind }) => kind === "climb");
  const width = scene.width * pixelsPerTile;
  const height = scene.height * pixelsPerTile;

  useEffect(() => {
    if (!run || blockoutOnly) return;
    const possibleRooms = snapshot.scenes;
    if (!possibleRooms.some(needsArtworkSurface)) return;
    return preloadPlayArtwork(
      scene,
      run.camera,
      possibleRooms,
      artwork.current.images,
      tileImageVersions,
    );
  }, [scene, snapshot.scenes, run, blockoutOnly, tileImageVersions]);

  const draw = useCallback(() => {
    if (!run || !room.current || !player.current) return;
    const ticks = String(run.elapsedTicks);
    if (timer.current && timer.current.dataset.ticks !== ticks) {
      const wasStarted = Number(timer.current.dataset.ticks ?? 0) > 0;
      timer.current.dataset.ticks = ticks;
      timer.current.textContent = playtestTime(run.elapsedTicks);
      if (wasStarted !== run.elapsedTicks > 0) setClockStarted(run.elapsedTicks > 0);
    }
    if (progress.current) progress.current.value = run.ticks;
    const { x, y } = run.player;
    player.current.style.setProperty("--player-x", String(Math.round(x)));
    player.current.style.setProperty("--player-y", String(Math.round(y)));
    artwork.current.draw?.(run.camera);
    room.current.style.setProperty("--camera-x", String(-run.camera.x));
    room.current.style.setProperty("--camera-y", String(-run.camera.y));
    player.current.dataset.facing = run.facing;
    player.current.title = `Facing ${run.facing}`;
  }, [run]);

  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  useLayoutEffect(() => {
    (run ? viewport.current : (spawnButton.current ?? closeButton.current))?.focus();
  }, [run]);

  // The room dimensions and artwork must commit before positioning the player on arrival.
  useLayoutEffect(() => draw());

  useLayoutEffect(() => {
    if (helpOpen) helpPanel.current?.focus({ preventScroll: true });
    else if (restoreHelpFocus.current) {
      restoreHelpFocus.current = false;
      helpTrigger.current?.focus({ preventScroll: true });
      helpTrigger.current?.scrollIntoView({
        block: "center",
        inline: "nearest",
        behavior: "instant",
      });
    } else if (mode === "complete" && focusCompletion.current) {
      focusCompletion.current = false;
      completionButton.current?.focus();
    }
  }, [helpOpen, mode]);

  const suspended = paused || helpOpen || infoOpen || saveRouteOpen;
  const measuringFrames = !!run && editingAvailable && !suspended && mode !== "complete";
  useLayoutEffect(() => {
    if (!measuringFrames) {
      fpsSample.current = undefined;
      if (fpsOutput.current) fpsOutput.current.textContent = "— FPS";
    }
  }, [measuringFrames]);

  const clearInputs = useCallback(() => {
    held.current.clear();
    pending.current = {};
    controllerJumpPending.current = false;
  }, []);

  // A transition consumes movement until the next press. The controls still show
  // the physical keys and pointers held until release, just like the gamepad.
  useLayoutEffect(() => {
    if (suspended || !acceptsInput || !editingAvailable) setLocalInputs(new Map());
  }, [acceptsInput, suspended, editingAvailable]);

  const pressButton = useCallback(
    (button: GbcButton, fromController = false) => {
      const action = bindings[button];
      if (action === "pause") {
        setPaused((value) => !value);
        return true;
      }
      if (action === "jump" && !suspended && acceptsInput) {
        if (fromController) controllerJumpPending.current = true;
        else pending.current.jump = true;
      }
      return false;
    },
    [acceptsInput, bindings, suspended],
  );

  useLayoutEffect(() => {
    if (!run || !editingAvailable || mode === "complete") {
      setControllerInput(undefined);
      if (run && !editingAvailable) setPaused(true);
      return;
    }
    const input = held.current;
    function pause() {
      clearInputs();
      setPaused(true);
    }
    function onVisibilityChange() {
      if (document.hidden) pause();
    }
    let previous = performance.now();
    let remainder = 0;
    let frame = requestAnimationFrame(advance);
    let firstPoll = true;
    function pollController() {
      const next = readPlaytestGamepad(platformer && !climb);
      const last = lastControllerInput.current;
      const changedController = next?.index !== last?.index || next?.id !== last?.id;
      const changedDirection =
        changedController ||
        next?.direction !== last?.direction ||
        next?.secondary !== last?.secondary;
      if (changedDirection || (firstPoll && !waitForDirectionChange.current)) {
        waitForDirectionChange.current = false;
        input.delete(controllerDirection);
        input.delete(controllerSecondary);
        if (next?.secondary && !helpPanel.current) input.set(controllerSecondary, next.secondary);
        if (next?.direction && !helpPanel.current) input.set(controllerDirection, next.direction);
      }
      if (changedController) controllerJumpPending.current = false;
      const buttons = next?.buttons ?? [];
      const lastButtons = last?.buttons ?? [];
      const buttonsChanged =
        buttons.length !== lastButtons.length ||
        buttons.some((button) => !lastButtons.includes(button));
      let toggledPause = false;
      for (const button of buttons) {
        if (
          !helpPanel.current &&
          !infoOpen &&
          !saveRouteOpen &&
          (changedController || !lastButtons.includes(button))
        ) {
          toggledPause = pressButton(button, true) || toggledPause;
        }
      }
      if (firstPoll || changedDirection || buttonsChanged) {
        lastControllerInput.current = next;
        setControllerInput(next);
      }
      firstPoll = false;
      return toggledPause;
    }
    function advance(now: number) {
      const delta = resetClock.current ? 0 : now - previous;
      if (resetClock.current) remainder = 0;
      resetClock.current = false;
      previous = now;
      if (!suspended && delta > maxFrameGapMs) {
        pause();
        return;
      }
      const toggledPause = !document.hidden && document.hasFocus() && pollController();
      if (suspended || toggledPause) {
        frame = requestAnimationFrame(advance);
        return;
      }
      const sample = fpsSample.current;
      if (sample) {
        sample.frames++;
        const elapsed = now - sample.start;
        if (elapsed >= fpsSampleMs) {
          const label = `${Math.round((sample.frames * 1000) / elapsed)} FPS`;
          if (fpsOutput.current && fpsOutput.current.textContent !== label)
            fpsOutput.current.textContent = label;
          fpsSample.current = { start: now, frames: 0 };
        }
      } else fpsSample.current = { start: now, frames: 0 };

      const direction = [...input.values()]
        .reverse()
        .find((key): key is Direction => !isGbcButton(key));
      remainder += Math.max(0, delta) * ticksPerSecond;
      let arrived = false;
      while (run && remainder >= 1000) {
        remainder -= 1000;
        const traversal = run.step({
          direction: pending.current.direction ?? direction,
          secondary: [...input.values()]
            .reverse()
            .find(
              (key): key is Direction =>
                !isGbcButton(key) &&
                !!direction &&
                ["up", "down"].includes(key) !== ["up", "down"].includes(direction),
            ),
          jump: pending.current.jump || controllerJumpPending.current,
        });
        pending.current = {};
        controllerJumpPending.current = false;
        if (traversal) setTraversal(traversal);
        if (traversal?.kind === "arrival") {
          setArrival({ ...traversal, tick: run.ticks });
          // Rebinding for the new movement profile must not turn a held stick into a fresh press.
          lastControllerInput.current = readPlaytestGamepad(
            run.profile === "platformer" &&
              !run.scene.blockout.terrain.some(({ kind }) => kind === "climb"),
          );
          setControllerInput(lastControllerInput.current);
          waitForDirectionChange.current = !!lastControllerInput.current?.direction;
          clearInputs();
          // Skip queued ticks on arrival while keeping the fractional time until the next tick.
          remainder %= 1000;
          arrived = true;
          break;
        }
        if (run.mode === "complete") break;
      }
      if (!arrived) draw();
      if (run?.mode === "complete") {
        // Disabling the playback controls can blur them before the completion layout effect.
        const focused = document.activeElement;
        focusCompletion.current =
          focused === viewport.current ||
          focused === pauseButton.current ||
          focused === startButton.current;
        setMode("complete");
        return;
      }
      frame = requestAnimationFrame(advance);
    }
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelAnimationFrame(frame);
      clearInputs();
      window.removeEventListener("blur", pause);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [
    clearInputs,
    climb,
    draw,
    editingAvailable,
    infoOpen,
    mode,
    platformer,
    pressButton,
    run,
    saveRouteOpen,
    suspended,
  ]);

  function press(input: GbcInput) {
    if (suspended || !acceptsInput) return;
    if (isGbcButton(input)) pressButton(input);
    else pending.current.direction = input;
  }

  function beginInput(key: string | number, input: GbcInput) {
    if (!run || suspended || !acceptsInput || held.current.has(key)) return;
    held.current.set(key, input);
    setLocalInputs((current) => new Map(current).set(key, input));
    press(input);
  }

  function endInput(key: string | number) {
    held.current.delete(key);
    setLocalInputs((current) => {
      if (!current.has(key)) return current;
      const next = new Map(current);
      next.delete(key);
      return next;
    });
  }

  function controlButton(input: GbcInput, label: string, content: ReactNode) {
    const isButton = isGbcButton(input);
    const enabled = isButton
      ? Boolean(bindings[input])
      : !platformer || climb || input === "left" || input === "right";
    const pressed =
      Array.from(localInputs.values()).includes(input) ||
      (isButton
        ? controllerInput?.buttons.includes(input)
        : controllerInput?.direction === input || controllerInput?.secondary === input);
    return (
      <Button
        tabIndex={0}
        key={input}
        type="button"
        aria-label={label}
        data-gameplay-input={input}
        data-input-pressed={(!suspended && acceptsInput && pressed) || undefined}
        disabled={suspended || !acceptsInput || !enabled}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          beginInput(event.pointerId, input);
        }}
        onPointerUp={(event) => endInput(event.pointerId)}
        onPointerCancel={(event) => endInput(event.pointerId)}
        onLostPointerCapture={(event) => endInput(event.pointerId)}
        onClick={(event) => {
          if (!event.detail) press(input);
        }}
      >
        {typeof content === "string" ? <ControlLabel>{content}</ControlLabel> : content}
      </Button>
    );
  }

  function finish(openBlockout = false) {
    retainRecording();
    dialog.current?.close();
    close(openBlockout);
  }

  function retainRecording() {
    const captured = run?.stopRecording();
    if (captured && run) {
      saveRecording(captured);
      retainRouteRecording?.(captured, run.scene.id);
    }
  }

  function beginRun(nextMode: PlaytestMode) {
    clearInputs();
    setLocalInputs(new Map());
    resetClock.current = true;
    setMode(nextMode);
    setTraversal(undefined);
    setArrival(undefined);
    setPaused(false);
    setHelpOpen(false);
    draw();
    viewport.current?.focus();
  }

  function toggleRecording() {
    if (!run) return;
    if (mode === "recording") {
      retainRecording();
      setMode("live");
      setPaused(true);
      setHelpOpen(false);
      viewport.current?.focus();
    } else {
      run.startRecording();
      beginRun("recording");
    }
  }

  function replayRecording() {
    if (!canReplay(snapshot.scene, recording)) return;
    try {
      const playback = run ?? startPlaytest({ ...snapshot, entranceId: recording.entranceId });
      playback.startReplay(recording);
      if (!run) setRecoveredReplay(playback);
    } catch (error) {
      setTraversal({ kind: "blocked", message: (error as Error).message });
      setPaused(true);
      return;
    }
    beginRun("replaying");
  }

  function togglePauseFromControl(event: MouseEvent<HTMLButtonElement>) {
    pressButton("start");
    if (paused && event.detail > 0) viewport.current?.focus();
  }

  function closeHelp() {
    restoreHelpFocus.current = true;
    setHelpOpen(false);
  }

  const spawnRecovery = error instanceof PlayerSpawnError && placeSpawn;
  const missingSpawn = error instanceof PlayerSpawnError && error.reason === "missing";
  const replayTicks = run?.replayTicks;
  const ready = mode === "live" && !clockStarted;

  const header = (
    <header>
      {run ? (
        <div className="scene-playtest-title">
          <h2 title={scene.name}>{scene.name}</h2>
          <PlaytestViewMenu
            blockoutOnly={blockoutOnly}
            choose={setBlockoutOnly}
            focusViewport={() => viewport.current?.focus({ preventScroll: true })}
          />
        </div>
      ) : (
        <h2>{scene.name}</h2>
      )}
      {run && (
        <span className="scene-playtest-traversal-status" role="status">
          {traversal?.message}
        </span>
      )}
      {run && traversal?.kind === "blocked" && (
        <span className="scene-playtest-issue">Check Playtest info</span>
      )}
      <TooltipButton
        label="Close playtest"
        tabIndex={0}
        className={run ? "scene-playtest-close" : "scene-playtest-close ui-dismiss"}
        ref={closeButton}
        onClick={() => finish()}
      >
        <X size={18} aria-hidden="true" />
      </TooltipButton>
    </header>
  );

  return (
    <WorkbenchDialog
      className="scene-playtest"
      aria-label={`Playtest ${scene.name}`}
      data-device={Boolean(run) || undefined}
      data-gameplay-keys=""
      data-shortcuts-open={helpOpen || undefined}
      onPointerDownCapture={(event) => {
        if (helpOpen && !infoOpen && event.button === 0) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onClickCapture={(event) => {
        if (helpOpen && !infoOpen && event.detail > 0) {
          event.preventDefault();
          event.stopPropagation();
          closeHelp();
        }
      }}
      style={
        {
          "--view-width": viewWidth,
          "--view-height": viewHeight,
          "--tile-pixels": pixelsPerTile,
        } as CSSProperties
      }
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (helpOpen) closeHelp();
        else finish();
      }}
      onKeyDown={(event) => {
        const key = event.key.toLowerCase();
        if (event.repeat && key === "enter" && event.target === spawnButton.current) {
          event.preventDefault();
          return;
        }
        if (key === "escape" && (helpOpen || event.repeat)) {
          event.preventDefault();
          if (!event.repeat) closeHelp();
          return;
        }
        if (!run || event.ctrlKey || event.metaKey || event.altKey) return;
        let input: GbcInput | undefined = movementKeys.get(key);
        if (platformer) {
          const target = event.target;
          if (
            key === " " &&
            (!(target instanceof HTMLButtonElement) || target.hasAttribute("data-gameplay-input"))
          ) {
            input = "a";
          }
          if (!climb && input === "up") input = "a";
          if (!climb && input === "down") return;
        }
        if (!input) return;
        event.preventDefault();
        if (!event.repeat) beginInput(key, input);
      }}
      onKeyUp={(event) => endInput(event.key.toLowerCase())}
    >
      {!run && header}
      {scene.blockout.profile === "logo" ? (
        <section className="scene-logo-preview" aria-label="Logo preview">
          <SceneImage scene={scene} content="artwork" tileImageVersions={tileImageVersions} />
        </section>
      ) : run ? (
        <>
          <div className="scene-playtest-device-scroll">
            <div className="scene-playtest-shell">
              {header}
              <div className="scene-playtest-device-face">
                <div className="scene-playtest-bezel">
                  <section
                    className="scene-playtest-viewport"
                    ref={viewport}
                    aria-label="Playtest view"
                    tabIndex={-1}
                  >
                    <div
                      className="scene-playtest-room"
                      ref={room}
                      style={{ "--room-width": width, "--room-height": height } as CSSProperties}
                    >
                      <SceneImage
                        scene={scene}
                        content={blockoutOnly ? "blockout" : "all"}
                        playArtwork={artwork}
                        showBlockoutMarkers={false}
                        tileImageVersions={tileImageVersions}
                      />
                      <span
                        className="scene-playtest-player"
                        ref={player}
                        role="img"
                        aria-label="Player"
                      />
                    </div>
                  </section>
                  <section
                    className="scene-playtest-readout"
                    aria-label="Run readout"
                    data-mode={mode}
                  >
                    <span className="scene-playtest-run-status" aria-live="polite">
                      {ready ? "Ready" : runStatuses[mode]}
                      {!ready && mode !== "complete" && suspended && " · Paused"}
                    </span>
                    <span className="scene-playtest-clock">
                      <span role="timer" aria-label="Elapsed playtest time" ref={timer}>
                        0.00 s
                      </span>
                      {replayTicks !== undefined && <span> / {playtestTime(replayTicks)}</span>}
                      <span
                        className="scene-playtest-fps"
                        ref={fpsOutput}
                        title="Frames per second"
                      >
                        — FPS
                      </span>
                    </span>
                  </section>
                </div>
                <div className="scene-playtest-controls">
                  <Fieldset className="scene-playtest-directions ui-gamepad" aria-label="D-pad">
                    {directions.map(([direction, Icon]) =>
                      controlButton(
                        direction,
                        `Move ${direction}`,
                        <Icon size={19} aria-hidden="true" />,
                      ),
                    )}
                  </Fieldset>
                  <div className="scene-playtest-system ui-system-keys">
                    {controlButton("select", "Select", "Select")}
                    <TooltipButton
                      tabIndex={0}
                      label="Keyboard shortcuts"
                      className="scene-playtest-help-trigger"
                      ref={helpTrigger}
                      aria-expanded={helpOpen}
                      aria-controls={helpId}
                      onClick={() => {
                        if (helpOpen) closeHelp();
                        else {
                          clearInputs();
                          setHelpOpen(true);
                        }
                      }}
                    >
                      <CircleQuestionMark size={19} aria-hidden="true" />
                    </TooltipButton>
                    <ActionButton
                      variant="plain"
                      tabIndex={0}
                      type="button"
                      aria-label={paused ? "Start (Resume)" : "Start (Pause)"}
                      ref={startButton}
                      disabled={mode === "complete"}
                      data-paused={paused || undefined}
                      data-input-pressed={controllerInput?.buttons.includes("start") || undefined}
                      onClick={togglePauseFromControl}
                    >
                      Start
                    </ActionButton>
                    <TooltipButton
                      label="Open playtest info"
                      className="scene-playtest-info-trigger"
                      ref={infoTrigger}
                      aria-haspopup="dialog"
                      onClick={() => {
                        clearInputs();
                        setInfoFps(fpsOutput.current?.textContent ?? "— FPS");
                      }}
                    >
                      <Info size={19} aria-hidden="true" />
                    </TooltipButton>
                    <section
                      id={helpId}
                      className="scene-playtest-help"
                      aria-label="Keyboard shortcuts"
                      tabIndex={-1}
                      hidden={!helpOpen}
                      ref={helpOpen ? helpPanel : undefined}
                    >
                      <KeyboardShortcuts platformer={platformer} climb={climb} />
                    </section>
                  </div>
                  <Fieldset className="scene-playtest-face ui-gamepad" aria-label="Face buttons">
                    {controlButton("b", "B", "B")}
                    {controlButton("a", "A", "A")}
                  </Fieldset>
                </div>
              </div>
            </div>
          </div>
          <div className="scene-playtest-tools">
            <section className="scene-playtest-run" data-mode={mode} aria-label="Run">
              <div className="scene-playtest-toolbar ui-command-strip">
                <Fieldset className="scene-playtest-playback" aria-label="Playback">
                  <TooltipButton
                    tabIndex={0}
                    label={paused ? "Resume" : "Pause"}
                    ref={pauseButton}
                    disabled={mode === "complete"}
                    onClick={togglePauseFromControl}
                  >
                    {paused ? (
                      <Play size={18} aria-hidden="true" />
                    ) : (
                      <Pause size={18} aria-hidden="true" />
                    )}
                  </TooltipButton>
                  <TooltipButton
                    tabIndex={0}
                    label="Restart"
                    disabled={!liveRun}
                    onClick={() => {
                      run.restart();
                      beginRun("live");
                    }}
                  >
                    <RotateCcw size={18} aria-hidden="true" />
                  </TooltipButton>
                </Fieldset>
                <div className="scene-playtest-run-actions">
                  {mode === "complete" ? (
                    <>
                      <TooltipButton
                        label="Play live"
                        tabIndex={0}
                        disabled={!liveRun}
                        ref={liveRun ? completionButton : undefined}
                        onClick={() => {
                          run.restart();
                          beginRun("live");
                        }}
                      >
                        <Play size={18} aria-hidden="true" />
                      </TooltipButton>
                      <TooltipButton
                        label="Replay again"
                        tabIndex={0}
                        ref={liveRun ? undefined : completionButton}
                        className="scene-playtest-replay-again"
                        onClick={replayRecording}
                      >
                        <RotateCw size={18} aria-hidden="true" />
                      </TooltipButton>
                    </>
                  ) : (
                    <>
                      <TooltipButton
                        tabIndex={0}
                        label={mode === "recording" ? "Stop recording" : "Record"}
                        disabled={mode === "replaying"}
                        {...recordingAction(toggleRecording)}
                      >
                        {mode === "recording" ? (
                          <Square
                            size={16}
                            fill="currentColor"
                            strokeWidth={0}
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle
                            size={16}
                            fill="currentColor"
                            strokeWidth={0}
                            aria-hidden="true"
                          />
                        )}
                      </TooltipButton>
                      <TooltipButton
                        tabIndex={0}
                        label="Replay"
                        disabled={
                          mode === "recording" ||
                          mode === "replaying" ||
                          !canReplay(snapshot.scene, recording)
                        }
                        onClick={replayRecording}
                      >
                        <RotateCw size={18} aria-hidden="true">
                          <polygon points="10,8 16,12 10,16" fill="currentColor" stroke="none" />
                        </RotateCw>
                      </TooltipButton>
                    </>
                  )}
                </div>
              </div>
              {replayTicks !== undefined && (
                <progress
                  ref={progress}
                  aria-label="Replay progress"
                  max={replayTicks}
                  value={run.ticks}
                />
              )}
            </section>
            {openSaveRoute &&
              canReplay(snapshot.scene, recording) &&
              recording === routeRecording &&
              mode !== "recording" && (
                <div className="scene-playtest-toolbar scene-playtest-save-route ui-command-strip">
                  <TooltipButton
                    label="Save as route"
                    aria-haspopup="dialog"
                    onClick={(event) => openSaveRoute(event.currentTarget)}
                  >
                    <BookmarkPlus size={18} aria-hidden="true" />
                  </TooltipButton>
                </div>
              )}
          </div>
        </>
      ) : (
        <>
          <p role="alert">
            {spawnRecovery && missingSpawn
              ? "To play, add a Player spawn on an open tile."
              : error?.message}
          </p>
          {traversal && <p role="status">{traversal.message}</p>}
          <DialogActions>
            {canReplay(snapshot.scene, recording) &&
              recording.entranceId !== snapshot.entranceId && (
                <ActionButton onClick={replayRecording}>Replay</ActionButton>
              )}
            {canOpenBlockout && (
              <ActionButton onClick={() => finish(true)}>Open Blockout</ActionButton>
            )}
            {spawnRecovery && (
              <ActionButton
                ref={spawnButton}
                variant="primary"
                onClick={() => {
                  finish();
                  spawnRecovery(playTrigger.current);
                }}
              >
                {missingSpawn ? "Place player spawn" : "Move player spawn"}
              </ActionButton>
            )}
          </DialogActions>
        </>
      )}
      {run && infoFps !== undefined && (
        <PlaytestInfo
          scene={scene.name}
          elapsed={run.elapsedTicks}
          fps={infoFps}
          arrival={arrival}
          issue={traversal?.kind === "blocked" ? traversal.message : undefined}
          close={() => {
            setInfoFps(undefined);
            infoTrigger.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </WorkbenchDialog>
  );
}
