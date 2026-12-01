import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { artworkImage, isArtworkReference } from "../artwork-model.js";
import { drawTileLayers } from "../artwork.js";
import { drawBlockout } from "../blockout.js";
import { connectionLabel, drawConnectionMarkers, sceneConnections } from "../connections.js";
import type { Point, Scene, Workspace } from "../model.js";
import { pixelsPerTile } from "../project-constants.js";

import { cardHeight, cardWidth } from "./world-placement.js";

export function SceneImage({
  scene,
  showTerrain = true,
  showOverrides = false,
  content = "all",
  showEmptyGrid = false,
}: {
  scene: Scene;
  showTerrain?: boolean;
  showOverrides?: boolean;
  showEmptyGrid?: boolean;
  content?: "all" | "backdrop" | "overlay";
}) {
  const image = useRef<HTMLSpanElement>(null);
  const empty =
    showEmptyGrid &&
    !scene.art &&
    !scene.blockout.terrain.length &&
    !scene.blockout.elements.length &&
    !scene.blockout.collisionOverrides?.length &&
    !scene.tileLayers.some((layer) => layer.tiles.length) &&
    !scene.actors.length &&
    !scene.entrances.length &&
    !scene.exits.length;
  useLayoutEffect(() => {
    const art = image.current;
    if (!art) return;
    // The shared preview painters own only the children of this node.
    art.replaceChildren();
    if (scene.art && content !== "overlay") {
      const bg = new Image();
      bg.alt = "";
      bg.className = "background";
      bg.src = `./assets/${scene.art}`;
      art.append(bg);
    }
    if (content === "backdrop") return;
    drawBlockout(
      art,
      showTerrain ? scene : { ...scene, blockout: { ...scene.blockout, terrain: [] } },
      showOverrides,
    );
    if (content === "all") drawTileLayers(art, scene, true);
    for (const actor of scene.actors) {
      const img = new Image();
      img.alt = "";
      img.className = "world-sprite";
      img.dataset.actor = actor.id;
      img.src = isArtworkReference("sprite", actor.sprite)
        ? artworkImage("sprite", actor.sprite)
        : `./assets/${actor.sprite}`;
      const w = scene.width * pixelsPerTile,
        h = scene.height * pixelsPerTile;
      Object.assign(img.style, {
        left: `${(100 * actor.x) / w}%`,
        top: `${(100 * actor.y) / h}%`,
        width: `${(100 * actor.width) / w}%`,
        height: `${(100 * actor.height) / h}%`,
      });
      art.append(img);
    }
    drawConnectionMarkers(art, scene);
  }, [scene, showTerrain, showOverrides, content]);
  return (
    <span className="world-image-frame">
      <span
        className="world-image"
        data-empty-grid={empty || undefined}
        ref={image}
        style={
          {
            "--tile-width": `${100 / scene.width}%`,
            "--tile-height": `${100 / scene.height}%`,
            aspectRatio: scene.width / scene.height,
            "--artwork-width": `min(100cqw, ${(100 * scene.width) / scene.height}cqh)`,
          } as CSSProperties
        }
      />
    </span>
  );
}

function revealOffset(start: number, end: number, viewStart: number, viewEnd: number) {
  // Center an oversized card. Otherwise move only the edge that is clipped.
  if (end - start > viewEnd - viewStart) return (viewStart + viewEnd - start - end) / 2;
  if (start < viewStart) return viewStart - start;
  return Math.min(0, viewEnd - end);
}
type Drag = { pointer: number; start: Point; origin: Point; scene?: string };
export function WorldMap({
  w,
  select,
  revealScene,
  onRevealed,
  open,
  savingPosition,
  positionFor,
  previewMove,
  move,
  keyboardMove,
  previewKeyboardMove,
  finishKeyboardMove,
  createScene,
}: {
  w: Workspace;
  select: (id: string) => void;
  revealScene?: string;
  onRevealed: () => void;
  open: (id: string) => void;
  savingPosition: boolean;
  positionFor: (id: string) => Point;
  previewMove: (preview?: { id: string; point: Point }) => void;
  move: (scene: string, point: Point) => void;
  keyboardMove?: { id: string; point: Point };
  previewKeyboardMove: (point: Point) => void;
  finishKeyboardMove: (apply: boolean, reveal?: boolean) => void;
  createScene: (trigger: HTMLElement) => void;
}) {
  const map = useRef<HTMLFieldSetElement>(null);
  const drag = useRef<Drag | undefined>(undefined);
  const [panning, setPanning] = useState(false);
  const [, redraw] = useState(0);
  const { scenes } = w.snapshot.project;
  const camera = w.camera;
  const fitLabel = "Fit all scenes in view";
  function fit() {
    if (!map.current || !scenes.length) return;
    const left = Math.min(...scenes.map((s) => s.world.x)),
      top = Math.min(...scenes.map((s) => s.world.y));
    const width = Math.max(...scenes.map((s) => s.world.x)) - left + cardWidth;
    const height = Math.max(...scenes.map((s) => s.world.y + cardHeight(s))) - top;
    const { clientWidth, clientHeight } = map.current;
    camera.zoom = Math.max(
      0.000001,
      Math.min(1.25, (clientWidth - 32) / width, (clientHeight - 32) / height),
    );
    camera.x = (clientWidth - width * camera.zoom) / 2 - left * camera.zoom;
    camera.y = (clientHeight - height * camera.zoom) / 2 - top * camera.zoom;
    redraw((n) => n + 1);
  }
  // The map stays mounted while viewing a scene, preserving camera and keyboard focus target.
  const fitOnMount = useRef(fit);
  useLayoutEffect(() => {
    fitOnMount.current();
  }, []);
  useLayoutEffect(() => {
    if (!revealScene || !map.current) return;
    const card = map.current.querySelector<HTMLButtonElement>(
      `[data-scene="${CSS.escape(revealScene)}"]`,
    );
    if (card) {
      const viewport = map.current.getBoundingClientRect();
      const bounds = card.getBoundingClientRect();
      camera.x += revealOffset(bounds.left, bounds.right, viewport.left, viewport.right);
      camera.y += revealOffset(bounds.top, bounds.bottom, viewport.top, viewport.bottom);
      map.current.scrollIntoView({ block: "nearest" });
      card.focus({ preventScroll: true });
      redraw((n) => n + 1);
    }
    onRevealed();
  }, [revealScene, onRevealed, camera]);
  function zoom(factor: number) {
    if (!map.current) return;
    const x = map.current.clientWidth / 2,
      y = map.current.clientHeight / 2;
    const scale = Math.max(0.025, Math.min(4, camera.zoom * factor));
    camera.x = x - ((x - camera.x) * scale) / camera.zoom;
    camera.y = y - ((y - camera.y) * scale) / camera.zoom;
    camera.zoom = scale;
    redraw((n) => n + 1);
  }
  function moved(e: PointerEvent<HTMLFieldSetElement>, g: Drag) {
    const dx = e.clientX - g.start.x,
      dy = e.clientY - g.start.y;
    if (g.scene)
      return {
        x: Math.round(g.origin.x + dx / camera.zoom),
        y: Math.round(g.origin.y + dy / camera.zoom),
      };
    return { x: g.origin.x + dx, y: g.origin.y + dy };
  }
  function end() {
    drag.current = undefined;
    setPanning(false);
    previewMove();
  }
  return (
    <div className="world-map-pane">
      <div className="world-toolbar world-map-toolbar">
        <h2 tabIndex={-1}>World map</h2>
        {scenes.length > 0 && (
          <fieldset className="world-view-controls" aria-label="Map view controls">
            <button type="button" onClick={() => zoom(0.8)} aria-label="Zoom out" title="Zoom out">
              <Minus size={15} aria-hidden="true" />
            </button>
            <span>{Math.round(camera.zoom * 100)}%</span>
            <button type="button" onClick={() => zoom(1.25)} aria-label="Zoom in" title="Zoom in">
              <Plus size={15} aria-hidden="true" />
            </button>
            <div className="world-fit-control">
              <button type="button" onClick={fit} aria-label={fitLabel}>
                <Maximize size={15} aria-hidden="true" />
              </button>
              <div className="world-fit-tooltip" role="tooltip">
                {fitLabel}
              </div>
            </div>
          </fieldset>
        )}
      </div>
      <fieldset
        ref={map}
        className="real-world-map"
        data-panning={panning || undefined}
        aria-label="World map canvas"
        onKeyDown={(e) => {
          const focused = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-scene]");
          const steps: Record<string, Point> = {
            ArrowUp: { x: 0, y: -1 },
            ArrowDown: { x: 0, y: 1 },
            ArrowLeft: { x: -1, y: 0 },
            ArrowRight: { x: 1, y: 0 },
          };
          const step = steps[e.key];
          if (keyboardMove && focused?.dataset.scene === keyboardMove.id) {
            if (step) {
              e.preventDefault();
              previewKeyboardMove({
                x: keyboardMove.point.x + step.x * 16,
                y: keyboardMove.point.y + step.y * 16,
              });
            } else if (e.key === "Enter" || e.key === "Escape") {
              e.preventDefault();
              if (!e.repeat) finishKeyboardMove(e.key === "Enter");
            }
            return;
          }
          if (e.key === "Escape") {
            end();
            return;
          }
          if (e.key === "Enter" && focused?.dataset.scene) {
            e.preventDefault();
            if (!e.repeat) open(focused.dataset.scene);
            return;
          }
          if (step && scenes.length) {
            e.preventDefault();
            camera.x -= step.x * 32;
            camera.y -= step.y * 32;
            redraw((n) => n + 1);
          }
        }}
        onPointerDown={(e) => {
          if (!scenes.length || (e.button !== 0 && e.button !== 1) || drag.current) return;
          if (e.button === 1) e.preventDefault();
          if (keyboardMove) finishKeyboardMove(false, false);
          const card =
            e.button === 0
              ? (e.target as Element).closest<HTMLButtonElement>("[data-scene]")
              : null;
          const id = card?.dataset.scene;
          if (e.button === 0 && (!id || savingPosition)) return;
          if (id) select(id);
          else setPanning(true);
          drag.current = {
            pointer: e.pointerId,
            scene: id,
            start: { x: e.clientX, y: e.clientY },
            origin: { ...(id ? w.positionFor(id) : camera) },
          };
          // Capture on the card to preserve native click and double-click delivery.
          (card ?? e.currentTarget).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const g = drag.current;
          if (!g || g.pointer !== e.pointerId) return;
          if (!(e.buttons & (g.scene ? 1 : 4))) {
            end();
            return;
          }
          const p = moved(e, g);
          if (g.scene) previewMove({ id: g.scene, point: p });
          else {
            Object.assign(camera, p);
            redraw((n) => n + 1);
          }
        }}
        onPointerUp={(e) => {
          const g = drag.current;
          if (!g || g.pointer !== e.pointerId) return;
          end();
          if (
            g.scene &&
            e.button === 0 &&
            Math.hypot(e.clientX - g.start.x, e.clientY - g.start.y) > 4
          )
            move(g.scene, moved(e, g));
        }}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        {keyboardMove && (
          <p className="world-move-hint" id="world-move-hint" role="status">
            Arrow keys to move · Enter to apply · Esc to cancel
          </p>
        )}
        <div
          className="world-plane"
          style={{ transform: `translate(${camera.x}px,${camera.y}px) scale(${camera.zoom})` }}
        >
          {sceneConnections(w.snapshot.project).map((link) => {
            const from = positionFor(link.source.id),
              to = positionFor(link.target.id),
              dx = to.x - from.x,
              dy = to.y + cardHeight(link.target) / 2 - from.y - cardHeight(link.source) / 2;
            return (
              <span
                className="map-line"
                aria-hidden="true"
                key={`${link.source.id}/${link.exit.id}`}
                title={connectionLabel(link)}
                style={{
                  left: from.x + cardWidth / 2,
                  top: from.y + cardHeight(link.source) / 2,
                  width: Math.hypot(dx, dy),
                  transform: `rotate(${Math.atan2(dy, dx)}rad)`,
                }}
              />
            );
          })}
          {scenes.map((scene) => {
            const p = positionFor(scene.id);
            return (
              <button
                type="button"
                className="map-card"
                data-scene={scene.id}
                key={scene.id}
                aria-label={scene.name}
                aria-keyshortcuts="Enter"
                aria-describedby={keyboardMove?.id === scene.id ? "world-move-hint" : undefined}
                onBlur={() => {
                  if (keyboardMove?.id === scene.id) finishKeyboardMove(false, false);
                }}
                aria-pressed={w.selected === scene.id}
                onClick={() => select(scene.id)}
                onDoubleClick={() => open(scene.id)}
                style={{
                  left: p.x,
                  top: p.y,
                  width: cardWidth,
                  height: cardHeight(scene),
                  borderTopColor: scene.color,
                }}
              >
                <SceneImage scene={scene} showEmptyGrid />
                <strong>{scene.name}</strong>
                <small>
                  {scene.width} × {scene.height} tiles
                </small>
              </button>
            );
          })}
        </div>
        {scenes.length === 0 && (
          <button
            type="button"
            className="world-first-scene"
            onClick={(event) => createScene(event.currentTarget)}
          >
            <Plus size={15} aria-hidden="true" /> Create first scene
          </button>
        )}
      </fieldset>
    </div>
  );
}
