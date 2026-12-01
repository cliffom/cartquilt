import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, RotateCcw } from "lucide-react";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  playtestTime,
  startPlaytest,
  type PlaytestInput,
  type PlaytestMode,
  type PlaytestRecording,
  type PlaytestSnapshot,
} from "../playtest.js";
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
import { SceneImage } from "./world-map.js";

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
const controllerDirection = Symbol();

function camera(position: number, length: number, view: number) {
  if (length <= view) return (length - view) / 2;
  return Math.max(0, Math.min(length - view, position + pixelsPerTile / 2 - view / 2));
}

export function ScenePlaytest({
  snapshot,
  editingAvailable,
  canOpenBlockout,
  recording,
  saveRecording,
  close,
}: {
  snapshot: PlaytestSnapshot;
  editingAvailable: boolean;
  canOpenBlockout: boolean;
  recording?: PlaytestRecording;
  saveRecording: (recording: PlaytestRecording) => void;
  close: (openBlockout?: boolean) => void;
}) {
  const [{ run, error }] = useState(() => {
    try {
      return { run: startPlaytest(snapshot) };
    } catch (error) {
      return { error: (error as Error).message };
    }
  });
  const [traversal, setTraversal] = useState<Traversal & { tick: number }>();
  const [mode, setMode] = useState<PlaytestMode>("live");
  const recordingAction = useTouchButtonAction(mode === "recording");
  const [paused, setPaused] = useState(false);
  const [controllerInput, setControllerInput] = useState<PlaytestGamepadInput>();
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLSpanElement>(null);
  const timer = useRef<HTMLSpanElement>(null);
  const returnButton = useRef<HTMLButtonElement>(null);
  const held = useRef(new Map<string | number | symbol, GbcInput>());
  const pending = useRef<PlaytestInput>({});
  const controllerJumpPending = useRef(false);
  const lastControllerInput = useRef<PlaytestGamepadInput>(undefined);
  const resetClock = useRef(false);
  const platformer = snapshot.scene.blockout.profile === "platformer";
  const bindings = platformer ? platformerButtons : topDownButtons;
  const acceptsInput = mode === "live" || mode === "recording";
  const scene = run?.scene ?? snapshot.scene;
  const width = scene.width * pixelsPerTile;
  const height = scene.height * pixelsPerTile;

  const draw = useCallback(() => {
    if (!run || !room.current || !player.current) return;
    const ticks = String(run.ticks);
    if (timer.current && timer.current.dataset.ticks !== ticks) {
      timer.current.dataset.ticks = ticks;
      timer.current.textContent = playtestTime(run.ticks);
    }
    const { x, y } = run.player;
    player.current.style.setProperty("--player-x", String(Math.round(x)));
    player.current.style.setProperty("--player-y", String(Math.round(y)));
    const { width, height } = run.scene;
    room.current.style.setProperty(
      "--camera-x",
      String(-camera(Math.round(x), width * pixelsPerTile, viewWidth)),
    );
    room.current.style.setProperty(
      "--camera-y",
      String(-camera(Math.round(y), height * pixelsPerTile, viewHeight)),
    );
  }, [run]);

  useLayoutEffect(() => {
    dialog.current?.showModal();
    (viewport.current ?? returnButton.current)?.focus();
  }, []);

  // The room dimensions and artwork must commit before positioning the player on arrival.
  useLayoutEffect(() => draw());

  const clearInputs = useCallback(() => {
    held.current.clear();
    pending.current = {};
    controllerJumpPending.current = false;
  }, []);

  const pressButton = useCallback(
    (button: GbcButton, fromController = false) => {
      const action = bindings[button];
      if (action === "pause") {
        setPaused((value) => !value);
        return true;
      }
      if (action === "jump" && !paused && acceptsInput) {
        if (fromController) controllerJumpPending.current = true;
        else pending.current.jump = true;
      }
      return false;
    },
    [acceptsInput, bindings, paused],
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
      const next = readPlaytestGamepad(platformer);
      const last = lastControllerInput.current;
      const changedController = next?.index !== last?.index || next?.id !== last?.id;
      const changedDirection = changedController || next?.direction !== last?.direction;
      if (firstPoll || changedDirection) {
        input.delete(controllerDirection);
        if (next?.direction) input.set(controllerDirection, next.direction);
      }
      if (changedController) controllerJumpPending.current = false;
      const buttons = next?.buttons ?? [];
      const lastButtons = last?.buttons ?? [];
      const buttonsChanged =
        buttons.length !== lastButtons.length ||
        buttons.some((button) => !lastButtons.includes(button));
      let toggledPause = false;
      for (const button of buttons) {
        if (changedController || !lastButtons.includes(button)) {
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
      if (!paused && delta > maxFrameGapMs) {
        pause();
        return;
      }
      const toggledPause = !document.hidden && document.hasFocus() && pollController();
      if (paused || toggledPause) {
        frame = requestAnimationFrame(advance);
        return;
      }
      const direction = [...input.values()]
        .reverse()
        .find((key): key is Direction => !isGbcButton(key));
      remainder += Math.max(0, delta) * ticksPerSecond;
      let arrived = false;
      while (run && remainder >= 1000) {
        remainder -= 1000;
        const traversal = run.step({
          direction: pending.current.direction ?? direction,
          jump: pending.current.jump || controllerJumpPending.current,
        });
        pending.current = {};
        controllerJumpPending.current = false;
        if (traversal) setTraversal({ ...traversal, tick: run.ticks });
        if (traversal?.kind === "arrival") {
          held.current.clear();
          remainder = 0;
          arrived = true;
          break;
        }
        if (run.mode === "complete") break;
      }
      if (!arrived) draw();
      if (run?.mode === "complete") setMode("complete");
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
  }, [clearInputs, draw, editingAvailable, mode, paused, platformer, pressButton, run]);

  function press(input: GbcInput) {
    if (paused || !acceptsInput) return;
    if (isGbcButton(input)) pressButton(input);
    else pending.current.direction = input;
  }

  function beginInput(key: string | number, input: GbcInput) {
    if (!run || paused || !acceptsInput || held.current.has(key)) return;
    held.current.set(key, input);
    press(input);
  }

  function controlButton(input: GbcInput, label: string, content: ReactNode) {
    const isButton = isGbcButton(input);
    const enabled = isButton
      ? Boolean(bindings[input])
      : !platformer || input === "left" || input === "right";
    const pressed = isButton
      ? controllerInput?.buttons.includes(input)
      : controllerInput?.direction === input;
    return (
      <button
        key={input}
        type="button"
        aria-label={label}
        data-gameplay-input={input}
        data-controller-pressed={(!paused && acceptsInput && pressed) || undefined}
        disabled={paused || !acceptsInput || !enabled}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          beginInput(event.pointerId, input);
        }}
        onPointerUp={(event) => held.current.delete(event.pointerId)}
        onPointerCancel={(event) => held.current.delete(event.pointerId)}
        onLostPointerCapture={(event) => held.current.delete(event.pointerId)}
        onClick={(event) => {
          if (!event.detail) press(input);
        }}
      >
        {content}
      </button>
    );
  }

  function finish(openBlockout = false) {
    retainRecording();
    dialog.current?.close();
    close(openBlockout);
  }

  function retainRecording() {
    const captured = run?.stopRecording();
    if (captured) saveRecording(captured);
  }

  function beginRun(nextMode: PlaytestMode) {
    clearInputs();
    resetClock.current = true;
    setMode(nextMode);
    setTraversal(undefined);
    setPaused(false);
    draw();
    viewport.current?.focus();
  }

  function togglePauseFromControl(event: MouseEvent<HTMLButtonElement>) {
    pressButton("start");
    if (paused && event.detail > 0) viewport.current?.focus();
  }

  return (
    <dialog
      className="modal world-styled-dialog scene-playtest"
      aria-label={`Playtest ${scene.name}`}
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
        finish();
      }}
      onKeyDown={(event) => {
        const key = event.key.toLowerCase();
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
          if (input === "up") input = "a";
          if (input === "down") return;
        }
        if (!input) return;
        event.preventDefault();
        if (!event.repeat) beginInput(key, input);
      }}
      onKeyUp={(event) => held.current.delete(event.key.toLowerCase())}
    >
      <header>
        <div className="scene-playtest-heading">
          <h2>{scene.name}</h2>
          {run && (
            <div className="scene-playtest-clock">
              <span role="timer" aria-label="Elapsed playtest time" ref={timer}>
                0.00 s
              </span>
              <span aria-live="polite">
                {mode === "recording" && "Recording"}
                {mode === "replaying" && "Replaying"}
                {mode === "complete" && "Replay complete"}
              </span>
            </div>
          )}
        </div>
        <div className="scene-playtest-actions">
          {run && (
            <fieldset className="scene-playtest-playback" aria-label="Playback">
              <TooltipButton
                label={paused ? "Resume" : "Pause"}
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
                label="Restart"
                onClick={() => {
                  run.restart();
                  beginRun("live");
                }}
              >
                <RotateCcw size={18} aria-hidden="true" />
              </TooltipButton>
            </fieldset>
          )}
          <button ref={returnButton} type="button" onClick={() => finish()}>
            <ArrowLeft size={16} aria-hidden="true" />
            Return to editor
          </button>
        </div>
      </header>
      {run ? (
        <>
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
              <SceneImage scene={scene} showBlockoutMarkers={false} showConnections={!platformer} />
              <span className="scene-playtest-player" ref={player} role="img" aria-label="Player" />
            </div>
          </section>
          <div className="scene-playtest-controls">
            <fieldset className="scene-playtest-directions" aria-label="D-pad">
              {directions.map(([direction, Icon]) =>
                controlButton(
                  direction,
                  `Move ${direction}`,
                  <Icon size={19} aria-hidden="true" />,
                ),
              )}
            </fieldset>
            <div className="scene-playtest-center">
              <div className="scene-playtest-system">
                {controlButton("select", "Select", "Select")}
                <button
                  type="button"
                  aria-label={paused ? "Start (Resume)" : "Start (Pause)"}
                  disabled={mode === "complete"}
                  data-paused={paused || undefined}
                  data-controller-pressed={controllerInput?.buttons.includes("start") || undefined}
                  onClick={togglePauseFromControl}
                >
                  Start
                </button>
              </div>
              <div className="scene-playtest-replay">
                <button
                  type="button"
                  {...recordingAction(() => {
                    if (mode === "recording") {
                      retainRecording();
                      setMode("live");
                      setPaused(true);
                      viewport.current?.focus();
                    } else {
                      run.startRecording();
                      beginRun("recording");
                    }
                  })}
                >
                  {mode === "recording" ? "Stop recording" : "Record"}
                </button>
                <button
                  type="button"
                  disabled={mode === "recording" || !run.canReplay(recording)}
                  onClick={() => {
                    if (!run.canReplay(recording)) return;
                    run.startReplay(recording);
                    beginRun("replaying");
                  }}
                >
                  Replay
                </button>
              </div>
              <p>
                {platformer ? "←/→ or A/D to move · Space to jump" : "Arrow keys or WASD to move"}
              </p>
            </div>
            <fieldset className="scene-playtest-face" aria-label="Face buttons">
              {controlButton("b", "B", "B")}
              {controlButton("a", "A", "A")}
            </fieldset>
          </div>
          <div className="scene-playtest-route" data-result={traversal?.kind}>
            <span role="status">{traversal?.message}</span>
            {traversal?.kind === "arrival" && (
              <span
                className="scene-playtest-arrival"
                role="timer"
                aria-label="Arrival time"
                data-ticks={traversal.tick}
              >
                {playtestTime(traversal.tick)}
              </span>
            )}
          </div>
        </>
      ) : (
        <>
          <p role="alert">{error}</p>
          {canOpenBlockout && (
            <button type="button" onClick={() => finish(true)}>
              Open Blockout
            </button>
          )}
        </>
      )}
    </dialog>
  );
}
