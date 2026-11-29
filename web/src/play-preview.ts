import { drawBlockout } from "./blockout.js";
import { get } from "./dom.js";
import type { Scene } from "./model.js";
import { gbcViewportTiles, pixelsPerTile } from "./project-constants.js";
import { startTopDown, ticksPerSecond, type Direction } from "./top-down.js";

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
const tickMs = 1000 / ticksPerSecond;
const maxFrameGapMs = 250;

export function setupPlayPreview() {
  const dialog = get<HTMLDialogElement>("play-preview");
  const surface = get("play-viewport");
  const world = get("play-world");
  const player = get("play-player");
  const pausedLabel = get("play-paused");
  const readout = get("play-time");
  const message = get("play-message");
  const controls = get("play-controls");
  const pause = get<HTMLButtonElement>("play-pause");
  const restart = get<HTMLButtonElement>("play-restart");
  const close = get<HTMLButtonElement>("play-close");
  const held = new Map<string, Direction>();
  let scene: Scene;
  let run: ReturnType<typeof startTopDown> | undefined;
  let frame = 0;
  let previous = 0;
  let remainder = 0;
  let paused = false;
  let started = false;

  function camera(position: number, length: number, viewport: number) {
    if (length <= viewport) return (length - viewport) / 2;
    return Math.max(0, Math.min(length - viewport, position + 0.5 - viewport / 2));
  }
  function draw() {
    if (!run) return;
    const x = run.player.x / pixelsPerTile;
    const y = run.player.y / pixelsPerTile;
    player.style.left = `${(100 * x) / scene.width}%`;
    player.style.top = `${(100 * y) / scene.height}%`;
    world.style.transform = `translate(${(-100 * camera(x, scene.width, gbcViewportTiles.width)) / scene.width}%, ${(-100 * camera(y, scene.height, gbcViewportTiles.height)) / scene.height}%)`;
    const time = `${run.seconds.toFixed(2)} s`;
    if (readout.textContent !== time) readout.textContent = time;
  }
  function stopClock() {
    cancelAnimationFrame(frame);
    frame = 0;
    held.clear();
  }
  function setPaused(value: boolean) {
    stopClock();
    paused = value;
    pause.textContent = value ? "Resume" : "Pause";
    pausedLabel.hidden = !value;
  }
  function advance(now: number) {
    if (!run || !dialog.open || paused) return;
    const delta = now - previous;
    previous = now;
    if (delta > maxFrameGapMs) {
      setPaused(true);
      return;
    }
    remainder += Math.max(0, delta);
    const direction = Array.from(held.values()).at(-1);
    while (remainder >= tickMs) {
      run.step(direction);
      remainder -= tickMs;
    }
    draw();
    frame = requestAnimationFrame(advance);
  }
  function startClock() {
    if (frame) return;
    previous = performance.now();
    frame = requestAnimationFrame(advance);
  }
  function reset() {
    setPaused(false);
    started = false;
    remainder = 0;
    run?.restart();
    draw();
    surface.focus();
  }
  restart.onclick = reset;
  pause.onclick = () => {
    setPaused(!paused);
    if (!paused) {
      if (started) startClock();
      surface.focus();
    }
  };
  close.onclick = () => dialog.close();
  dialog.onclose = () => {
    stopClock();
    run = undefined;
  };
  dialog.onkeydown = (event) => {
    const key = event.key.toLowerCase();
    const direction = movementKeys.get(key);
    if (!run || !direction || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    if (paused || event.repeat) return;
    held.set(key, direction);
    started = true;
    startClock();
  };
  dialog.onkeyup = (event) => {
    held.delete(event.key.toLowerCase());
  };
  const suspend = () => {
    if (dialog.open && run) setPaused(true);
  };
  window.addEventListener("blur", suspend);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) suspend();
  });

  return (saved: Scene) => {
    scene = saved;
    get("play-title").textContent = `${scene.name} · Blockout preview`;
    try {
      run = startTopDown(scene);
      world.style.width = `${(100 * scene.width) / gbcViewportTiles.width}%`;
      world.style.height = `${(100 * scene.height) / gbcViewportTiles.height}%`;
      world.style.backgroundSize = `${100 / scene.width}% ${100 / scene.height}%`;
      player.style.width = `${100 / scene.width}%`;
      player.style.height = `${100 / scene.height}%`;
      drawBlockout(world, scene);
      message.textContent = "Arrow keys or WASD to move. Timing starts on your first move.";
    } catch (error) {
      run = undefined;
      message.textContent = (error as Error).message;
    }
    surface.hidden = controls.hidden = !run;
    dialog.showModal();
    if (run) reset();
    else close.focus();
  };
}
