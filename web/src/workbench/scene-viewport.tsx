import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { artworkImage, type ArtworkAsset } from "../artwork-model.js";
import { terrainKinds, collisionOverrideKinds } from "../blockout-model.js";
import type { sceneConnections } from "../connections.js";
import { containsTile, tileArea, traceTiles, type TileArea } from "../grid-geometry.js";
import type { Point, Scene, SceneLayer } from "../model.js";
import { resolvePlatformerCollision } from "../platformer-collision.js";
import { pixelsPerTile } from "../project-constants.js";
import { resolveTopDownCollision } from "../top-down-collision.js";
import {
  drawCollisionOverlay,
  drawSceneViewport,
  type SceneBrush,
  type Stroke,
} from "./blockout-renderer.js";
import { ViewportZoom } from "./viewport-zoom.js";
import { SceneImage } from "./world-map.js";

const offsets: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};
type Gesture = { pointer: number; last: number } & (
  | ({ kind: "stroke" } & Stroke)
  | { kind: "select"; start: number }
  | { kind: "move"; start: number; area: TileArea }
);
export type StrokeState = "active" | "committed" | "canceled";

export function SceneViewport({
  scene,
  artwork,
  exits,
  camera,
  brush,
  target,
  disabled,
  commit,
  onStrokeStateChange,
  placeSprite,
  sampleTile,
  tileMove,
  spritePreview,
  showCollision,
  toggleCollision,
  markers,
}: {
  scene: Scene;
  artwork: Scene;
  exits: ReturnType<typeof sceneConnections>;
  camera: Point & { zoom: number };
  brush?: SceneBrush;
  target: SceneLayer;
  disabled: boolean;
  commit: (stroke: Stroke) => boolean;
  onStrokeStateChange: (state: StrokeState) => void;
  placeSprite?: (point: Point) => void;
  sampleTile?: (point: Point) => void;
  tileMove?: {
    layerId: string;
    selection?: TileArea;
    select: (area?: TileArea) => void;
    preview: (area: TileArea, destination: Point) => Scene["tileLayers"];
    commit: (area: TileArea, destination: Point) => boolean;
  };
  spritePreview?: { asset: ArtworkAsset; point: Point };
  showCollision: boolean;
  toggleCollision: () => void;
  markers?: ReactNode;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const plane = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const collisionCanvas = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hover, setHover] = useState<number | null>();
  const [selected, setSelected] = useState(0);
  const [selectionAnchor, setSelectionAnchor] = useState<{ layerId: string; cell: number }>();
  const selectedArea = tileMove?.selection;
  const anchor = selectionAnchor?.layerId === tileMove?.layerId ? selectionAnchor?.cell : undefined;
  const [, redraw] = useState(0);
  const images = useRef(new Map<string, HTMLImageElement>());
  const elements = scene.blockout.elements;
  const { terrain, profile, collisionOverrides } = scene.blockout;
  const { width: columns, height: rows, actors } = scene;
  const collisionEnabled = showCollision;
  const draftCollision = useMemo(() => {
    if (!collisionEnabled) return;
    return profile === "platformer"
      ? resolvePlatformerCollision(columns, rows, terrain).cellAt
      : resolveTopDownCollision(columns, rows, terrain, actors, collisionOverrides);
  }, [collisionEnabled, profile, columns, rows, terrain, actors, collisionOverrides]);
  const collisionAt =
    draftCollision &&
    ((x: number, y: number) => {
      const active = gesture.current;
      if (
        active?.kind === "stroke" &&
        active.brush.target === "blockout" &&
        active.cells.has(y * columns + x)
      ) {
        const { terrain, override } = active.brush;
        return draftCollision(x, y, {
          terrain: terrain === "erase" ? null : terrain,
          override: override === "clear" ? null : override,
        });
      }
      return draftCollision(x, y);
    });
  const overlay = useMemo(
    () => ({ ...artwork, blockout: { ...artwork.blockout, elements } }),
    [artwork, elements],
  );
  const selectedTile = brush?.target === "tileLayers" ? brush.tile : undefined;
  useEffect(() => {
    const needed = new Set<string>();
    if (selectedTile) needed.add(selectedTile);
    for (const layer of scene.tileLayers) {
      if (!layer.hidden) for (const region of layer.tiles) needed.add(region.tile);
    }
    for (const id of needed) {
      if (images.current.has(id)) continue;
      const image = new Image();
      image.onload = () => redraw((n) => n + 1);
      image.src = artworkImage("tile", id);
      images.current.set(id, image);
    }
  }, [scene.tileLayers, selectedTile]);
  const fit = Math.max(
    1,
    Math.min(
      8,
      Math.floor(size.width / (scene.width * pixelsPerTile)),
      Math.floor(size.height / (scene.height * pixelsPerTile)),
    ),
  );
  const zoom = camera.zoom || fit;
  const tile = pixelsPerTile * zoom;
  const width = scene.width * tile;
  const height = scene.height * tile;

  useLayoutEffect(() => {
    const view = scroll.current;
    if (!view) return;
    function resize() {
      if (view) setSize({ width: view.clientWidth, height: view.clientHeight });
    }
    const observer = new ResizeObserver(resize);
    observer.observe(view);
    resize();
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const view = scroll.current;
    if (view && size.width && size.height) view.scrollTo(camera.x, camera.y);
  }, [camera, size.width, size.height]);

  useLayoutEffect(() => {
    const node = canvas.current,
      view = scroll.current;
    if (node && view) {
      const active = gesture.current;
      let preview = scene;
      let area = anchor === undefined ? selectedArea : tileArea(point(anchor), point(selected));
      let blocked = false;
      if (active?.kind === "select") area = tileArea(point(active.start), point(active.last));
      if (active?.kind === "move" && tileMove) {
        area = { ...active.area, ...moveDestination(active, active.last) };
        if (active.last !== active.start) {
          try {
            preview = { ...scene, tileLayers: tileMove.preview(active.area, area) };
          } catch {
            blocked = true;
          }
        }
      }
      const offset = { x: view.scrollLeft, y: view.scrollTop };
      drawSceneViewport(
        node,
        preview,
        offset,
        zoom,
        selected,
        target,
        images.current,
        hover ?? undefined,
        active?.kind === "stroke" ? active : undefined,
        area ? { area, blocked } : undefined,
      );
      if (collisionAt && collisionCanvas.current) {
        drawCollisionOverlay(collisionCanvas.current, scene, offset, zoom, collisionAt);
      }
    }
  });

  function index(e: MouseEvent<HTMLCanvasElement>) {
    const view = scroll.current,
      surface = plane.current;
    if (!view || !surface) return;
    const bounds = view.getBoundingClientRect();
    const localX = e.clientX - bounds.left;
    const localY = e.clientY - bounds.top;
    if (localX < 0 || localY < 0 || localX >= view.clientWidth || localY >= view.clientHeight)
      return;
    const origin = surface.getBoundingClientRect();
    const x = Math.floor((e.clientX - origin.left) / tile);
    const y = Math.floor((e.clientY - origin.top) / tile);
    if (x >= 0 && x < scene.width && y >= 0 && y < scene.height) return y * scene.width + x;
  }
  function point(cell: number): Point {
    return { x: cell % scene.width, y: Math.floor(cell / scene.width) };
  }
  function moveDestination(active: Extract<Gesture, { kind: "move" }>, cell: number): Point {
    const start = point(active.start);
    const end = point(cell);
    return { x: active.area.x + end.x - start.x, y: active.area.y + end.y - start.y };
  }
  function selectArea(area: TileArea) {
    setSelectionAnchor(undefined);
    tileMove?.select(area);
  }
  function moveArea(area: TileArea, destination: Point) {
    if (!tileMove?.commit(area, destination)) return false;
    selectArea({ ...area, ...destination });
    return true;
  }
  function extend(active: Gesture, target: number) {
    if (active.kind === "stroke")
      traceTiles(scene.width, active.last, target, (cell) => active.cells.add(cell));
    active.last = target;
  }
  const activateTile = placeSprite ?? sampleTile;
  function activate(cell: number) {
    activateTile?.(point(cell));
  }
  function finishStroke(state: "committed" | "canceled") {
    if (!gesture.current) return;
    gesture.current = null;
    onStrokeStateChange(state);
    redraw((n) => n + 1);
  }
  const cancel = () => finishStroke("canceled");
  function changeZoom(value: number) {
    if (gesture.current) return;
    camera.zoom = value;
    if (!value) scroll.current?.scrollTo(0, 0);
    setHover(undefined);
    redraw((n) => n + 1);
  }
  function moveSelection(delta: Point) {
    const x = Math.max(0, Math.min(scene.width - 1, (selected % scene.width) + delta.x));
    const y = Math.max(0, Math.min(scene.height - 1, Math.floor(selected / scene.width) + delta.y));
    setSelected(y * scene.width + x);
    setHover(undefined);
    const view = scroll.current;
    if (!view) return;
    const left = x * tile,
      top = y * tile;
    view.scrollTo(
      Math.min(left, Math.max(view.scrollLeft, left + tile - view.clientWidth)),
      Math.min(top, Math.max(view.scrollTop, top + tile - view.clientHeight)),
    );
  }
  const inspected = point(hover ?? selected);
  const exit =
    hover === null
      ? undefined
      : exits.find((link) => containsTile(link.exit, inspected.x, inspected.y));
  const exitDetail = exit ? `${exit.exit.name} → ${exit.target.name} · ${exit.entrance.name}` : "";
  const coordinates = `Tile ${inspected.x}, ${inspected.y}`;
  const blocker = collisionAt?.(inspected.x, inspected.y);
  const sources = [
    blocker?.terrain && `Terrain · ${terrainKinds[blocker.terrain]}`,
    blocker?.actor && `Actor · ${blocker.actor.name}`,
  ].filter(Boolean);
  const underlying = `Underlying · ${sources.join(" · ") || "Open"}`;
  const effective = blocker?.override
    ? `${blocker.blocked ? "Blocked" : "Open"} · Override · ${collisionOverrideKinds[blocker.override]}`
    : blocker?.terrain === "one-way"
      ? "Landing only · Terrain · One-way platform"
      : blocker?.terrain
        ? `Blocked · Terrain · ${terrainKinds[blocker.terrain]}`
        : blocker?.actor
          ? "Blocked"
          : "Open · No terrain blocker";
  const explanation = blocker?.override
    ? underlying
    : blocker?.actor
      ? `Actor · ${blocker.actor.name}`
      : "";
  return (
    <>
      <div
        className="blockout-viewport"
        ref={scroll}
        onScroll={(e) => {
          camera.x = e.currentTarget.scrollLeft;
          camera.y = e.currentTarget.scrollTop;
          setHover(undefined);
          redraw((n) => n + 1);
        }}
      >
        <div className="blockout-plane" ref={plane} style={{ width, height }}>
          <SceneImage scene={artwork} content="backdrop" />
          <canvas
            ref={canvas}
            width={Math.min(width, size.width)}
            height={Math.min(height, size.height)}
            aria-label={
              placeSprite
                ? "Sprite canvas"
                : target === "blockout"
                  ? "Blockout canvas"
                  : "Artwork canvas"
            }
            aria-describedby={
              collisionEnabled ? "blockout-keys collision-inspect-help" : "blockout-keys"
            }
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (gesture.current) cancel();
                else if (tileMove) {
                  setSelectionAnchor(undefined);
                  tileMove.select(undefined);
                }
                return;
              }
              if (gesture.current) return;
              const delta = offsets[e.key];
              if (delta) {
                if (tileMove && (e.altKey || e.ctrlKey || e.metaKey)) return;
                e.preventDefault();
                if (selectedArea && e.shiftKey && !disabled) {
                  if (
                    moveArea(selectedArea, {
                      x: selectedArea.x + delta.x,
                      y: selectedArea.y + delta.y,
                    })
                  )
                    moveSelection(delta);
                } else moveSelection(delta);
              } else if (e.key === "Enter" && tileMove && !disabled) {
                e.preventDefault();
                if (anchor === undefined) {
                  setSelectionAnchor({ layerId: tileMove.layerId, cell: selected });
                  tileMove.select(undefined);
                } else selectArea(tileArea(point(anchor), point(selected)));
              } else if (e.key === "Enter" && !disabled && (brush || activateTile)) {
                e.preventDefault();
                if (brush) commit({ cells: new Set([selected]), brush });
                else activate(selected);
              }
            }}
            onPointerDown={(e) => {
              if (e.button !== 0 || disabled || gesture.current) return;
              const target = index(e);
              if (target === undefined) return;
              setSelected(target);
              setHover(target);
              const pointer = { pointer: e.pointerId, last: target };
              if (tileMove) {
                setSelectionAnchor(undefined);
                const { x, y } = point(target);
                gesture.current =
                  selectedArea && containsTile(selectedArea, x, y)
                    ? { ...pointer, kind: "move", start: target, area: selectedArea }
                    : { ...pointer, kind: "select", start: target };
              } else if (brush) {
                gesture.current = { ...pointer, kind: "stroke", brush, cells: new Set([target]) };
              } else return;
              e.currentTarget.setPointerCapture(e.pointerId);
              onStrokeStateChange("active");
              redraw((n) => n + 1);
            }}
            onPointerMove={(e) => {
              const target = index(e);
              setHover(target);
              const active = gesture.current;
              if (active?.pointer !== e.pointerId || target === undefined || target === active.last)
                return;
              extend(active, target);
              redraw((n) => n + 1);
            }}
            onPointerLeave={() => setHover(null)}
            onPointerUp={(e) => {
              const active = gesture.current;
              if (active?.pointer !== e.pointerId) return;
              const target = index(e);
              if (target !== undefined) extend(active, target);
              if (active.kind === "select") {
                if (target !== undefined) selectArea(tileArea(point(active.start), point(target)));
                finishStroke("canceled");
              } else if (active.kind === "move") {
                const moved =
                  target !== undefined &&
                  target !== active.start &&
                  moveArea(active.area, moveDestination(active, target));
                finishStroke(moved ? "committed" : "canceled");
              } else finishStroke(commit(active) ? "committed" : "canceled");
            }}
            onPointerCancel={cancel}
            onLostPointerCapture={cancel}
            onClick={(e) => {
              if (disabled || !activateTile) return;
              const cell = index(e);
              if (cell !== undefined) activate(cell);
            }}
          />
          {(overlay.actors.length > 0 ||
            overlay.blockout.elements.length > 0 ||
            overlay.entrances.length > 0 ||
            overlay.exits.length > 0) && (
            <div className="blockout-overlays" aria-hidden="true">
              <SceneImage scene={overlay} content="overlay" showTerrain={false} />
            </div>
          )}
          {spritePreview && (
            <img
              className="scene-sprite-preview"
              src={artworkImage("sprite", spritePreview.asset.id)}
              alt=""
              style={{
                left: spritePreview.point.x * tile,
                top: spritePreview.point.y * tile,
                width: spritePreview.asset.width * zoom,
                height: spritePreview.asset.height * zoom,
              }}
            />
          )}
          {collisionEnabled && (
            <div className="scene-collision-layer" aria-hidden="true">
              <canvas
                ref={collisionCanvas}
                width={Math.min(width, size.width)}
                height={Math.min(height, size.height)}
              />
            </div>
          )}
        </div>
      </div>
      <div className="scene-viewbar">
        <div className="scene-view-controls">
          <ViewportZoom
            label="Scene view controls"
            fitLabel="Fit scene"
            percent={zoom * 100}
            zoomOut={zoom > 1 ? () => changeZoom(zoom - 1) : undefined}
            zoomIn={zoom < 8 ? () => changeZoom(zoom + 1) : undefined}
            fit={() => changeZoom(0)}
          />
          <button
            type="button"
            aria-pressed={collisionEnabled}
            className="scene-collision-toggle"
            title="Inspect scene collision"
            onClick={toggleCollision}
          >
            Collision overlay <span aria-hidden="true">{collisionEnabled ? "On" : "Off"}</span>
          </button>
          {markers}
        </div>
        <div className="scene-inspection">
          {collisionEnabled ? (
            <>
              <output
                aria-label="Cell collision"
                title={[`${coordinates} · ${effective}`, explanation].filter(Boolean).join("\n")}
              >
                {coordinates} · {effective}
                {blocker?.override ? (
                  <span className="collision-source" title={underlying}>
                    {" "}
                    {underlying}
                  </span>
                ) : (
                  blocker?.actor && (
                    <span
                      className="collision-source"
                      title={`${blocker.actor.name} (${blocker.actor.id})`}
                    >
                      {" "}
                      Actor · {blocker.actor.name}
                    </span>
                  )
                )}
              </output>
              <small id="collision-inspect-help">Hover or use arrow keys to inspect.</small>
            </>
          ) : (
            <span className="scene-coordinates">{coordinates}</span>
          )}
          <output
            aria-label="Exit area"
            className="scene-exit-inspection"
            title={exitDetail || undefined}
          >
            {exitDetail}
          </output>
        </div>
      </div>
    </>
  );
}
