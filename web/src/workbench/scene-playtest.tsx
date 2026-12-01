import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Project, Scene } from "../model.js";
import { gbcViewportTiles, pixelsPerTile } from "../project-constants.js";
import { startTopDownPlaytest, type Traversal } from "../top-down-playtest.js";
import { ticksPerSecond, type Direction } from "../top-down.js";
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
const viewWidth = gbcViewportTiles.width * pixelsPerTile;
const viewHeight = gbcViewportTiles.height * pixelsPerTile;
const tickMs = 1000 / ticksPerSecond;
const maxFrameGapMs = 250;

function camera(position: number, length: number, view: number) {
  if (length <= view) return (length - view) / 2;
  return Math.max(0, Math.min(length - view, position + pixelsPerTile / 2 - view / 2));
}

export function ScenePlaytest({
  scene: initialScene,
  project,
  editingAvailable,
  canOpenBlockout,
  close,
}: {
  scene: Scene;
  project: Project;
  editingAvailable: boolean;
  canOpenBlockout: boolean;
  close: (openBlockout?: boolean) => void;
}) {
  const [{ run, error }] = useState(() => {
    try {
      return { run: startTopDownPlaytest(initialScene, project) };
    } catch (error) {
      return { error: (error as Error).message };
    }
  });
  const [traversal, setTraversal] = useState<Traversal>();
  const [paused, setPaused] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLSpanElement>(null);
  const returnButton = useRef<HTMLButtonElement>(null);
  const held = useRef(new Map<string | number, Direction>());
  const scene = run?.scene ?? initialScene;
  const width = scene.width * pixelsPerTile;
  const height = scene.height * pixelsPerTile;

  const draw = useCallback(() => {
    if (!run || !room.current || !player.current) return;
    const { x, y } = run.player;
    player.current.style.setProperty("--player-x", String(x));
    player.current.style.setProperty("--player-y", String(y));
    const { width, height } = run.scene;
    room.current.style.setProperty(
      "--camera-x",
      String(-camera(x, width * pixelsPerTile, viewWidth)),
    );
    room.current.style.setProperty(
      "--camera-y",
      String(-camera(y, height * pixelsPerTile, viewHeight)),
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
      const result = run?.step(direction);
      if (!result) return false;
      setTraversal(result);
      if (result.kind !== "arrival") return false;
      held.current.clear();
      return true;
    },
    [run],
  );

  useLayoutEffect(() => {
    if (!run || paused) return;
    const input = held.current;
    function pause() {
      input.clear();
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
    function advance(now: number) {
      const delta = now - previous;
      previous = now;
      if (delta > maxFrameGapMs) {
        pause();
        return;
      }
      const direction = [...input.values()].at(-1);
      remainder = direction ? remainder + Math.max(0, delta) : 0;
      if (direction) {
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
      }
      frame = requestAnimationFrame(advance);
    }
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelAnimationFrame(frame);
      input.clear();
      window.removeEventListener("blur", pause);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [draw, editingAvailable, paused, run, step]);

  function move(direction: Direction) {
    if (!step(direction)) draw();
  }

  function beginMove(key: string | number, direction: Direction) {
    if (!run || paused || held.current.has(key)) return;
    held.current.set(key, direction);
    move(direction);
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
        const direction = movementKeys.get(key);
        if (!run || !direction || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        if (!event.repeat) beginMove(key, direction);
      }}
      onKeyUp={(event) => held.current.delete(event.key.toLowerCase())}
    >
      <header>
        <h2>{scene.name}</h2>
        <button ref={returnButton} type="button" onClick={() => finish()}>
          Return to editor
        </button>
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
              <SceneImage scene={scene} showBlockoutMarkers={false} />
              <span className="scene-playtest-player" ref={player} role="img" aria-label="Player" />
            </div>
          </section>
          <div className="scene-playtest-controls">
            <fieldset className="scene-playtest-directions" aria-label="Movement">
              {directions.map(([direction, Icon]) => (
                <button
                  key={direction}
                  type="button"
                  aria-label={`Move ${direction}`}
                  data-direction={direction}
                  disabled={paused}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    beginMove(event.pointerId, direction);
                  }}
                  onLostPointerCapture={(event) => held.current.delete(event.pointerId)}
                  onClick={(event) => {
                    if (!event.detail) move(direction);
                  }}
                >
                  <Icon size={18} aria-hidden="true" />
                </button>
              ))}
            </fieldset>
            <p>Arrow keys or WASD to move</p>
            <div className="world-actions">
              <button type="button" onClick={() => setPaused(!paused)}>
                {paused ? "Resume" : "Pause"}
              </button>
              <button
                type="button"
                onClick={() => {
                  held.current.clear();
                  run.restart();
                  setTraversal(undefined);
                  draw();
                  setPaused(false);
                  viewport.current?.focus();
                }}
              >
                Restart
              </button>
            </div>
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
