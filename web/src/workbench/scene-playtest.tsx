import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, type LucideIcon } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { PlatformerInput } from "../platformer.js";
import { startPlaytest, type PlaytestSnapshot } from "../playtest.js";
import { gbcViewportTiles, pixelsPerTile } from "../project-constants.js";
import type { Traversal } from "../top-down-playtest.js";
import { ticksPerSecond, type Direction } from "../top-down.js";
import { readPlaytestGamepad, type PlaytestGamepadInput } from "./playtest-gamepad.js";
import { SceneImage } from "./world-map.js";

type Control = Direction | "jump";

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
const platformerDirections = [
  ["left", ArrowLeft],
  ["right", ArrowRight],
] as const;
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
  const held = useRef(new Map<string | number | symbol, Control>());
  const pending = useRef<PlatformerInput>({});
  const controllerJumpPending = useRef(false);
  const lastControllerInput = useRef<PlaytestGamepadInput>(undefined);
  const platformer = snapshot.scene.blockout.profile === "platformer";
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

  useLayoutEffect(() => {
    if (!run || paused) {
      setControllerInput(undefined);
      return;
    }
    const input = held.current;
    function pause() {
      input.clear();
      pending.current = {};
      setPaused(true);
    }
    if (!editingAvailable) {
      pause();
      return;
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
      if (next?.jump && (changedController || !last?.jump)) controllerJumpPending.current = true;
      if (firstPoll || changedDirection || next?.jump !== last?.jump) {
        lastControllerInput.current = next;
        setControllerInput(next);
      }
      firstPoll = false;
    }
    function advance(now: number) {
      const delta = now - previous;
      previous = now;
      if (delta > maxFrameGapMs) {
        pause();
        return;
      }
      pollController();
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
      } else if (direction && direction !== "jump") {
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
  }, [draw, editingAvailable, paused, platformer, run, step]);

  function move(direction: Control) {
    if (platformer) {
      if (direction === "jump") pending.current.jump = true;
      if (direction === "left" || direction === "right") pending.current.horizontal = direction;
    } else if (direction !== "jump" && !step(direction)) draw();
  }

  function beginMove(key: string | number, direction: Control) {
    if (!run || paused || held.current.has(key)) return;
    held.current.set(key, direction);
    move(direction);
  }

  function controlButton(direction: Control, Icon?: LucideIcon) {
    return (
      <button
        key={direction}
        type="button"
        aria-label={direction === "jump" ? "Jump" : `Move ${direction}`}
        data-direction={direction}
        data-controller-pressed={
          (direction === "jump"
            ? controllerInput?.jump
            : controllerInput?.direction === direction) || undefined
        }
        disabled={paused}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          beginMove(event.pointerId, direction);
        }}
        onPointerUp={(event) => held.current.delete(event.pointerId)}
        onPointerCancel={(event) => held.current.delete(event.pointerId)}
        onLostPointerCapture={(event) => held.current.delete(event.pointerId)}
        onClick={(event) => {
          if (!event.detail) move(direction);
        }}
      >
        {Icon ? <Icon size={platformer ? 22 : 18} aria-hidden="true" /> : "Jump"}
      </button>
    );
  }

  function finish(openBlockout = false) {
    dialog.current?.close();
    close(openBlockout);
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
        let direction: Control | undefined = movementKeys.get(key);
        if (platformer) {
          const target = event.target;
          if (
            key === " " &&
            (!(target instanceof HTMLButtonElement) || target.hasAttribute("data-direction"))
          ) {
            direction = "jump";
          }
          if (direction === "up") direction = "jump";
          if (direction === "down") return;
        }
        if (!direction) return;
        event.preventDefault();
        if (!event.repeat) beginMove(key, direction);
      }}
      onKeyUp={(event) => held.current.delete(event.key.toLowerCase())}
    >
      <header>
        <h2>{scene.name}</h2>
        <div className="scene-playtest-actions">
          {run && (
            <>
              <button type="button" onClick={() => setPaused(!paused)}>
                {paused ? "Resume" : "Pause"}
              </button>
              <button
                type="button"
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
                Restart
              </button>
            </>
          )}
          <button ref={returnButton} type="button" onClick={() => finish()}>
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
          <div className="scene-playtest-controls" data-platformer={platformer || undefined}>
            <fieldset className="scene-playtest-directions" aria-label="Movement">
              {(platformer ? platformerDirections : directions).map(([direction, Icon]) =>
                controlButton(direction, Icon),
              )}
            </fieldset>
            <p>
              {platformer ? "←/→ or A/D to move · Space to jump" : "Arrow keys or WASD to move"}
            </p>
            {platformer && controlButton("jump")}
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
