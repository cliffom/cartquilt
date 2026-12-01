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
import type { PlatformerInput } from "../platformer.js";
import { startPlaytest, type PlaytestSnapshot } from "../playtest.js";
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
const tickMs = 1000 / ticksPerSecond;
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
  close,
}: {
  snapshot: PlaytestSnapshot;
  editingAvailable: boolean;
  canOpenBlockout: boolean;
  close: (openBlockout?: boolean) => void;
}) {
  const [{ run, error }] = useState(() => {
    try {
      return { run: startPlaytest(snapshot) };
    } catch (error) {
      return { error: (error as Error).message };
    }
  });
  const [traversal, setTraversal] = useState<Traversal>();
  const [paused, setPaused] = useState(false);
  const [controllerInput, setControllerInput] = useState<PlaytestGamepadInput>();
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLSpanElement>(null);
  const returnButton = useRef<HTMLButtonElement>(null);
  const held = useRef(new Map<string | number | symbol, GbcInput>());
  const pending = useRef<PlatformerInput>({});
  const controllerJumpPending = useRef(false);
  const lastControllerInput = useRef<PlaytestGamepadInput>(undefined);
  const platformer = snapshot.scene.blockout.profile === "platformer";
  const bindings = platformer ? platformerButtons : topDownButtons;
  const scene = run?.scene ?? snapshot.scene;
  const width = scene.width * pixelsPerTile;
  const height = scene.height * pixelsPerTile;

  const draw = useCallback(() => {
    if (!run || !room.current || !player.current) return;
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

  const step = useCallback(
    (direction: Direction) => {
      if (run?.profile !== "top-down") return false;
      const result = run.step(direction);
      if (!result) return false;
      setTraversal(result);
      if (result.kind !== "arrival") return false;
      held.current.clear();
      return true;
    },
    [run],
  );

  const pressButton = useCallback(
    (button: GbcButton, fromController = false) => {
      const action = bindings[button];
      if (action === "pause") {
        setPaused((value) => !value);
        return true;
      }
      if (action === "jump" && !paused) {
        if (fromController) controllerJumpPending.current = true;
        else pending.current.jump = true;
      }
      return false;
    },
    [bindings, paused],
  );

  useLayoutEffect(() => {
    if (!run || !editingAvailable) {
      setControllerInput(undefined);
      if (run) setPaused(true);
      return;
    }
    const input = held.current;
    function pause() {
      input.clear();
      pending.current = {};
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
      const delta = now - previous;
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
      const directions = [...input.values()];
      const direction = directions.at(-1);
      if (run?.profile === "platformer") {
        const horizontal = directions.reverse().find((key) => key === "left" || key === "right");
        remainder += Math.max(0, delta);
        while (remainder >= tickMs) {
          run.step({
            horizontal: pending.current.horizontal ?? horizontal,
            jump: pending.current.jump || controllerJumpPending.current,
          });
          pending.current = {};
          controllerJumpPending.current = false;
          remainder -= tickMs;
        }
        draw();
      } else if (direction && !isGbcButton(direction)) {
        remainder += Math.max(0, delta);
        let arrived = false;
        while (remainder >= tickMs) {
          remainder -= tickMs;
          if (step(direction)) {
            remainder = 0;
            arrived = true;
            break;
          }
        }
        if (!arrived) draw();
      } else remainder = 0;
      frame = requestAnimationFrame(advance);
    }
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelAnimationFrame(frame);
      input.clear();
      pending.current = {};
      controllerJumpPending.current = false;
      window.removeEventListener("blur", pause);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [draw, editingAvailable, paused, platformer, pressButton, run, step]);

  function press(input: GbcInput) {
    if (isGbcButton(input)) pressButton(input);
    else if (platformer) {
      if (input === "left" || input === "right") pending.current.horizontal = input;
    } else if (!step(input)) draw();
  }

  function beginInput(key: string | number, input: GbcInput) {
    if (!run || paused || held.current.has(key)) return;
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
        data-controller-pressed={(!paused && pressed) || undefined}
        disabled={paused || !enabled}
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
    dialog.current?.close();
    close(openBlockout);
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
        <h2>{scene.name}</h2>
        <div className="scene-playtest-actions">
          {run && (
            <fieldset className="scene-playtest-playback" aria-label="Playback">
              <TooltipButton label={paused ? "Resume" : "Pause"} onClick={togglePauseFromControl}>
                {paused ? (
                  <Play size={18} aria-hidden="true" />
                ) : (
                  <Pause size={18} aria-hidden="true" />
                )}
              </TooltipButton>
              <TooltipButton
                label="Restart"
                onClick={() => {
                  held.current.clear();
                  pending.current = {};
                  controllerJumpPending.current = false;
                  run.restart();
                  setTraversal(undefined);
                  draw();
                  setPaused(false);
                  viewport.current?.focus();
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
                  data-paused={paused || undefined}
                  data-controller-pressed={controllerInput?.buttons.includes("start") || undefined}
                  onClick={togglePauseFromControl}
                >
                  Start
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
          <div className="scene-playtest-route" role="status">
            {traversal?.message}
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
