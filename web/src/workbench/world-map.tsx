import { searchRooms, shortRoomList } from "./room-search.js";
import type { PlaytestSnapshot } from "../playtest.js";
import type { PlaytestSession } from "./scene-playtest.js";
import type { Proposal } from "./live-project.js";
import { tabNavigationActive } from "./focus-input.js";
import { Fieldset } from "./ui/fields.js";
import { AddActionButton, Button } from "./ui/controls.js";
import { matchesView, type WorldView } from "../world-settings.js";
import { projectPath } from "../editor-route.js";
import {
  Fragment,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type RefObject,
} from "react";
import { Maximize, Plus } from "lucide-react";
import { artworkImage } from "../artwork-model.js";
import { drawTileLayers } from "../artwork.js";
import { drawBlockout } from "../blockout.js";
import { connectionLabel, drawConnectionMarkers, sceneConnections } from "../connections.js";
import type { Point, Scene, Workspace } from "../model.js";
import { pixelsPerTile } from "../project-constants.js";

import { sceneMenuTrigger, type ShowSceneMenu } from "./world-scene-menu.js";
import {
  ContextMenu,
  ContextMenuItem,
  isContextMenuKey,
  isMacControlClick,
  type ContextMenuTarget,
} from "./ui/context-menu.js";
import { WorldMapToolbar } from "./world-controls.js";
import { ViewportZoom } from "./viewport-zoom.js";
import { cardHeight, cardWidth } from "./world-placement.js";
import {
  deferWorldArtwork,
  makeArtworkSurface,
  type PlayArtwork,
  needsArtworkSurface,
} from "./artwork-preview-surface.js";

export function SceneImage({
  scene,
  showTerrain = true,
  showOverrides = false,
  showBlockoutMarkers = true,
  content = "all",
  showEmptyGrid = false,
  tileImageVersions,
  playArtwork,
  deferArtwork = false,
}: {
  scene: Scene;
  showTerrain?: boolean;
  showOverrides?: boolean;
  showBlockoutMarkers?: boolean;
  showEmptyGrid?: boolean;
  tileImageVersions?: ReadonlyMap<string, string>;
  playArtwork?: RefObject<PlayArtwork>;
  deferArtwork?: boolean;
  content?: "all" | "backdrop" | "overlay" | "artwork" | "blockout";
}) {
  const image = useRef<HTMLSpanElement>(null);
  const empty =
    showEmptyGrid &&
    !scene.art &&
    !scene.blockout.terrain.length &&
    !scene.blockout.elements.length &&
    !scene.blockout.collisionOverrides?.length &&
    !scene.tileLayers.some((layer) => layer.tiles.length) &&
    !scene.actors.length;
  useLayoutEffect(() => {
    const art = image.current;
    if (!art) return;
    // The shared preview painters own only the children of this node.
    art.replaceChildren();
    if (scene.art && content !== "overlay" && content !== "blockout") {
      const bg = new Image();
      bg.alt = "";
      bg.className = "background";
      bg.src = projectPath(`assets/${scene.art}`);
      art.append(bg);
    }
    if (content === "backdrop") return;
    if (content === "artwork") {
      drawTileLayers(art, scene, true, tileImageVersions);
      return;
    }
    const stopObservingTerrain = drawBlockout(
      art,
      {
        ...scene,
        blockout: {
          ...scene.blockout,
          terrain: showTerrain ? scene.blockout.terrain : [],
          elements: showBlockoutMarkers ? scene.blockout.elements : [],
        },
      },
      showOverrides,
    );
    let releaseArtwork: (() => void) | undefined;
    if (content === "all") {
      if (deferArtwork && needsArtworkSurface(scene)) {
        releaseArtwork = deferWorldArtwork(art, scene, tileImageVersions);
      } else {
        const surface =
          playArtwork && makeArtworkSurface(art, scene, tileImageVersions, playArtwork.current);
        if (surface) {
          playArtwork.current.draw = surface.draw;
          releaseArtwork = () => {
            playArtwork.current.draw = undefined;
            surface.dispose();
          };
        } else {
          drawTileLayers(art, scene, true, tileImageVersions);
        }
      }
    }
    for (const actor of content === "blockout" ? [] : scene.actors) {
      const img = new Image();
      img.alt = "";
      img.className = "world-sprite";
      img.dataset.actor = actor.id;
      img.src = artworkImage("sprite", actor.sprite);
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
    return () => {
      stopObservingTerrain?.();
      releaseArtwork?.();
    };
  }, [
    scene,
    showTerrain,
    showOverrides,
    showBlockoutMarkers,
    content,
    tileImageVersions,
    playArtwork,
    deferArtwork,
  ]);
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

function revealCard(view: HTMLElement, card: HTMLElement, camera: Point, inset: number) {
  const viewport = view.getBoundingClientRect();
  const bounds = card.getBoundingClientRect();
  camera.x += revealOffset(
    bounds.left,
    bounds.right,
    viewport.left + inset,
    viewport.right - inset,
  );
  camera.y += revealOffset(
    bounds.top,
    bounds.bottom,
    viewport.top + inset,
    viewport.bottom - inset,
  );
}
function revealOffset(start: number, end: number, viewStart: number, viewEnd: number) {
  // Center an oversized card. Otherwise move only the edge that is clipped.
  if (end - start > viewEnd - viewStart) return (viewStart + viewEnd - start - end) / 2;
  if (start < viewStart) return viewStart - start;
  return Math.min(0, viewEnd - end);
}
type Drag = { pointer: number; start: Point } & (
  | { kind: "background" }
  | { kind: "pan"; origin: Point }
  | { kind: "card"; origin: Point; scene: string }
);
export function WorldMap({
  proposal,
  w,
  dirtySceneIds,
  changed,
  busy,
  select,
  view,
  showSceneMenu,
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
  play,
  setPlay,
  openHandoff,
}: {
  play?: PlaytestSession;
  setPlay: (snapshot?: PlaytestSnapshot) => void;
  openHandoff: (mode: "export" | "routes", trigger: HTMLButtonElement) => void;
  proposal?: Extract<Proposal, { kind: "Connection" }>;
  w: Workspace;
  dirtySceneIds: ReadonlySet<string>;
  changed: () => void;
  busy: boolean;
  view: WorldView;
  select: (id?: string) => void;
  showSceneMenu: ShowSceneMenu;
  revealScene?: string;
  onRevealed: (card: HTMLButtonElement | null) => void;
  open: (id: string) => void;
  savingPosition: boolean;
  positionFor: (id: string) => Point;
  previewMove: (preview?: { id: string; point: Point }) => void;
  move: (scene: string, point: Point) => void;
  keyboardMove?: { id: string; point: Point };
  previewKeyboardMove: (point: Point) => void;
  finishKeyboardMove: (apply: boolean, reveal?: boolean, leavingCard?: boolean) => void;
  createScene: (trigger: HTMLElement, world?: Point) => void;
}) {
  const map = useRef<HTMLFieldSetElement>(null);
  const statusPrefix = useId();
  const [backgroundMenu, setBackgroundMenu] = useState<ContextMenuTarget & { world: Point }>();
  function openBackgroundMenu(trigger: HTMLElement, point: Point) {
    if (busy || drag.current || keyboardMove) return;
    const bounds = trigger.getBoundingClientRect();
    const { x, y, zoom } = w.camera;
    setBackgroundMenu({
      trigger,
      point,
      world: {
        x: Math.round((point.x - bounds.left - x) / zoom),
        y: Math.round((point.y - bounds.top - y) / zoom),
      },
    });
  }
  const drag = useRef<Drag | undefined>(undefined);
  const [panning, setPanning] = useState(false);
  const [, redraw] = useState(0);
  const routes = useMemo(
    () =>
      proposal
        ? [
            proposal.candidate,
            ...(proposal.candidate.returnRoute ? [proposal.candidate.returnRoute] : []),
          ]
        : [],
    [proposal],
  );
  const scenes = useMemo(
    () =>
      w.snapshot.project.scenes.flatMap((scene) => {
        let displayed = scene;
        for (const route of routes) {
          if (scene.id === route.sourceSceneId)
            displayed = {
              ...displayed,
              exits: [...displayed.exits.filter((e) => e.id !== route.exit.id), route.exit],
            };
          if (scene.id === route.destinationSceneId)
            displayed = {
              ...displayed,
              entrances: [
                ...displayed.entrances.filter((e) => e.id !== route.entrance.id),
                route.entrance,
              ],
            };
        }
        return displayed !== scene || scene.id === view.revealed || matchesView(scene, view)
          ? [displayed]
          : [];
      }),
    [w.snapshot.project.scenes, routes, view],
  );
  const labels = useMemo(
    () => new Map(searchRooms(w.snapshot.project.scenes, "").map(({ id, label }) => [id, label])),
    [w.snapshot.project.scenes],
  );
  const [focusedCard, setFocusedCard] = useState<string>();
  const crowded = w.snapshot.project.scenes.length > shortRoomList;
  const small = crowded && w.camera.zoom < 0.8;
  const scale = view.compact ? 0.7 : 1;
  const labelRows = new Map<string, number>();
  const camera = w.camera;
  function fit(rooms = scenes) {
    if (!map.current || !rooms.length) return;
    const left = Math.min(...rooms.map((s) => s.world.x)),
      top = Math.min(...rooms.map((s) => s.world.y));
    const width = Math.max(...rooms.map((s) => s.world.x)) - left + cardWidth * scale;
    const height = Math.max(...rooms.map((s) => s.world.y + cardHeight(s) * scale)) - top;
    const { clientHeight } = map.current;
    const review =
      proposal?.id.startsWith("local-") && document.querySelector(".connection-review");
    const clientWidth =
      review && window.innerWidth >= 1024
        ? Math.min(
            map.current.clientWidth,
            review.getBoundingClientRect().left - map.current.getBoundingClientRect().left,
          )
        : map.current.clientWidth;
    camera.zoom = Math.max(
      0.000001,
      Math.min(1.25, (clientWidth - 32) / width, (clientHeight - 32) / height),
    );
    camera.x = (clientWidth - width * camera.zoom) / 2 - left * camera.zoom;
    camera.y = (clientHeight - height * camera.zoom) / 2 - top * camera.zoom;
    redraw((n) => n + 1);
  }
  // The map stays mounted while viewing a scene, preserving camera and keyboard focus target.
  // A direct Scene URL first mounts the map hidden. Wait for its fitted transform
  // to reach the DOM before measuring the destination card on return.
  const [initialFitDone, setInitialFitDone] = useState(false);
  useLayoutEffect(() => {
    if (
      initialFitDone ||
      w.desk !== "world" ||
      !map.current?.clientWidth ||
      !map.current.clientHeight
    )
      return;
    setInitialFitDone(true);
    fit();
  });
  const previousCamera = useRef<typeof camera>(undefined);
  useLayoutEffect(() => {
    if (proposal?.id.startsWith("local-")) {
      previousCamera.current ??= { ...camera };
    } else if (previousCamera.current) {
      Object.assign(camera, previousCamera.current);
      previousCamera.current = undefined;
      redraw((n) => n + 1);
    }
  }, [proposal, camera]);
  const fittedProposal = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (!proposal || !map.current?.clientWidth) return;
    const fitReview = () =>
      fit(
        scenes.filter((s) =>
          routes.some((r) => r.sourceSceneId === s.id || r.destinationSceneId === s.id),
        ),
      );
    if (proposal.id !== fittedProposal.current) {
      fitReview();
      fittedProposal.current = proposal.id;
    }
    if (!proposal.id.startsWith("local-")) return;
    window.addEventListener("resize", fitReview);
    return () => window.removeEventListener("resize", fitReview);
  });
  useLayoutEffect(() => {
    if (!initialFitDone || !revealScene || !map.current) return;
    const card = map.current.querySelector<HTMLButtonElement>(
      `[data-scene="${CSS.escape(revealScene)}"]`,
    );
    if (card) {
      revealCard(map.current, card, camera, crowded ? 6 : 0);
      redraw((n) => n + 1);
      map.current.scrollIntoView({ block: "nearest" });
    }
    onRevealed(card);
  }, [initialFitDone, revealScene, onRevealed, camera, crowded]);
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
  function moved(e: PointerEvent<HTMLFieldSetElement>, g: Exclude<Drag, { kind: "background" }>) {
    const dx = e.clientX - g.start.x,
      dy = e.clientY - g.start.y;
    if (g.kind === "card")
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
      <WorldMapToolbar
        workspace={w}
        changed={changed}
        busy={busy}
        play={play}
        setPlay={setPlay}
        openHandoff={openHandoff}
      >
        {scenes.length > 0 && (
          <ViewportZoom
            label="Map view controls"
            fitLabel="Fit all scenes in view"
            percent={Math.round(camera.zoom * 100)}
            zoomOut={() => zoom(0.8)}
            zoomIn={() => zoom(1.25)}
            fit={() => fit()}
          />
        )}
      </WorldMapToolbar>
      <span id={`${statusPrefix}-saved`} hidden>
        Saved
      </span>
      <span id={`${statusPrefix}-unsaved`} hidden>
        Unsaved
      </span>
      <Fieldset
        ref={map}
        className="real-world-map"
        data-panning={panning || undefined}
        aria-label="World map canvas"
        // The map itself accepts arrow keys for panning and Shift+F10 for background actions.
        tabIndex={0}
        aria-haspopup="menu"
        onContextMenu={(e) => {
          if (e.defaultPrevented || (e.target as Element).closest("button")) return;
          e.preventDefault();
          openBackgroundMenu(e.currentTarget, { x: e.clientX, y: e.clientY });
        }}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && isContextMenuKey(e)) {
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            openBackgroundMenu(e.currentTarget, {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
            });
            return;
          }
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
            if (e.repeat) return;
            if (!drag.current) select();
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
          if (
            isMacControlClick(e) ||
            !scenes.length ||
            (e.button !== 0 && e.button !== 1) ||
            drag.current
          )
            return;
          if (e.button === 1) e.preventDefault();
          if (keyboardMove) finishKeyboardMove(false, false);
          const card =
            e.button === 0
              ? (e.target as Element).closest<HTMLButtonElement>("[data-scene]")
              : null;
          const id = card?.dataset.scene;
          const press = { pointer: e.pointerId, start: { x: e.clientX, y: e.clientY } };
          if (id) {
            if (savingPosition) return;
            select(id);
            drag.current = { ...press, kind: "card", scene: id, origin: { ...w.positionFor(id) } };
          } else if (e.button === 1) {
            setPanning(true);
            drag.current = { ...press, kind: "pan", origin: { ...camera } };
          } else {
            drag.current = { ...press, kind: "background" };
          }
          // Capture on the card to preserve native click and double-click delivery.
          (card ?? e.currentTarget).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const g = drag.current;
          if (!g || g.pointer !== e.pointerId) return;
          if (g.kind === "background") {
            if (Math.hypot(e.clientX - g.start.x, e.clientY - g.start.y) > 4) end();
            return;
          }
          if (!(e.buttons & (g.kind === "card" ? 1 : 4))) {
            end();
            return;
          }
          const p = moved(e, g);
          if (g.kind === "card") previewMove({ id: g.scene, point: p });
          else {
            Object.assign(camera, p);
            redraw((n) => n + 1);
          }
        }}
        onPointerUp={(e) => {
          const g = drag.current;
          if (!g || g.pointer !== e.pointerId) return;
          end();
          if (e.button !== 0) return;
          const distance = Math.hypot(e.clientX - g.start.x, e.clientY - g.start.y);
          if (g.kind === "background" && distance <= 4) select();
          if (g.kind === "card" && distance > 4) move(g.scene, moved(e, g));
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
          data-small={small || undefined}
          data-tiny={(small && camera.zoom < 0.34) || undefined}
          style={
            {
              transform: `translate(${camera.x}px,${camera.y}px) scale(${camera.zoom})`,
              "--map-label-size": `${12 / camera.zoom}px`,
            } as CSSProperties
          }
        >
          {sceneConnections({ scenes }).map((link) => {
            const preview = routes.find(
              (r) => r.sourceSceneId === link.source.id && r.exit.id === link.exit.id,
            );
            const saved =
              preview &&
              w.snapshot.project.scenes
                .find((s) => s.id === link.source.id)
                ?.exits.find((e) => e.id === link.exit.id);
            const details =
              preview &&
              (["facing", "velocity"] as const).flatMap((setting) => {
                return saved?.[setting] !== preview.exit[setting]
                  ? [
                      `Arrival ${setting} · ${saved?.[setting] || "World default"} → ${preview.exit[setting] || "World default"}`,
                    ]
                  : [];
              });
            const from = positionFor(link.source.id),
              to = positionFor(link.target.id),
              dx = to.x - from.x,
              dy =
                to.y +
                (cardHeight(link.target) * scale) / 2 -
                from.y -
                (cardHeight(link.source) * scale) / 2;
            const x = from.x + (cardWidth * scale) / 2;
            const y = from.y + (cardHeight(link.source) * scale) / 2;
            const pair = [link.source.id, link.target.id].sort().join("/");
            const row = labelRows.get(pair) ?? 0;
            labelRows.set(pair, row + 1);
            return (
              <Fragment key={`${link.source.id}/${link.exit.id}`}>
                <span
                  className="map-line"
                  data-pending={preview ? true : undefined}
                  aria-hidden="true"
                  title={connectionLabel(link)}
                  style={{
                    left: x,
                    top: y,
                    width: Math.hypot(dx, dy),
                    transform: `rotate(${Math.atan2(dy, dx)}rad)`,
                  }}
                />
                {(view.labels || preview) && !(preview && proposal?.id.startsWith("local-")) && (
                  <span
                    className="map-line-label"
                    data-live-route={preview ? proposal?.id : undefined}
                    aria-hidden={preview ? undefined : true}
                    style={
                      {
                        left: x + dx / 2,
                        top: y + dy / 2,
                        // Keep both directions readable even if only one wraps.
                        "--label-offset":
                          preview && !proposal?.id.startsWith("local-")
                            ? preview === routes[0]
                              ? "0%"
                              : "-100%"
                            : `${row * 100}%`,
                      } as CSSProperties
                    }
                  >
                    {preview ? (
                      <>
                        {link.exit.name} → {link.entrance.name}
                        {details?.map((detail) => (
                          <small key={detail}>{detail}</small>
                        ))}
                      </>
                    ) : (
                      link.exit.name
                    )}
                  </span>
                )}
              </Fragment>
            );
          })}
          {scenes.map((scene) => {
            const p = positionFor(scene.id);
            const status = dirtySceneIds.has(scene.id) ? "unsaved" : "saved";
            const moveHint = keyboardMove?.id === scene.id ? "world-move-hint" : undefined;
            const label = labels.get(scene.id);
            const description =
              `${statusPrefix}-${status}` +
              (label !== scene.name ? ` ${statusPrefix}-id-${scene.id}` : "");
            return (
              <Button
                type="button"
                className="map-card"
                {...sceneMenuTrigger(scene.id, showSceneMenu)}
                data-scene={scene.id}
                key={scene.id}
                aria-label={scene.name}
                title={label}
                onFocus={(event) => {
                  setFocusedCard(scene.id);
                  if (tabNavigationActive && map.current) {
                    revealCard(map.current, event.currentTarget, camera, 6);
                    redraw((n) => n + 1);
                  }
                }}
                aria-keyshortcuts="Enter"
                aria-describedby={moveHint ? `${moveHint} ${description}` : description}
                onBlur={() => {
                  setFocusedCard(undefined);
                  if (keyboardMove?.id === scene.id) finishKeyboardMove(false, false, true);
                }}
                aria-pressed={w.selected === scene.id}
                onClick={() => select(scene.id)}
                onDoubleClick={() => open(scene.id)}
                style={{
                  left: p.x,
                  top: p.y,
                  width: cardWidth * scale,
                  height: cardHeight(scene) * scale,
                  borderTopColor: scene.color,
                }}
              >
                <SceneImage
                  scene={scene}
                  showEmptyGrid
                  tileImageVersions={w.snapshot.tileImageVersions}
                  deferArtwork
                />
                <strong>
                  <bdi>{label}</bdi>
                </strong>
                {label !== scene.name && (
                  <span hidden id={`${statusPrefix}-id-${scene.id}`}>
                    {scene.id}
                  </span>
                )}
                <span className="map-card-meta">
                  <small>
                    {scene.width} × {scene.height} tiles
                  </small>
                  <span className="map-status-dot" data-status={status} aria-hidden="true" />
                </span>
              </Button>
            );
          })}
        </div>
        {focusedCard && labels.has(focusedCard) && crowded && !keyboardMove && (
          <div
            className="map-focus-name"
            aria-hidden="true"
            data-bottom={positionFor(focusedCard).y * camera.zoom + camera.y < 50 || undefined}
          >
            {labels.get(focusedCard)}
            {focusedCard === view.revealed &&
              scenes.some((scene) => scene.id === focusedCard && !matchesView(scene, view)) &&
              " · Outside filters"}
          </div>
        )}
        {!scenes.length && w.snapshot.project.scenes.length > 0 && (
          <p className="world-move-hint">No scenes match these filters.</p>
        )}
        {w.snapshot.project.scenes.length === 0 && (
          <AddActionButton
            variant="plain"
            iconSize={15}
            type="button"
            className="world-first-scene"
            onClick={(event) => createScene(event.currentTarget)}
          >
            Create first scene
          </AddActionButton>
        )}
      </Fieldset>
      {backgroundMenu && w.desk === "world" && (
        <ContextMenu
          target={backgroundMenu}
          label="World map actions"
          close={() => setBackgroundMenu(undefined)}
        >
          <ContextMenuItem
            choose={() => {
              setBackgroundMenu(undefined);
              createScene(backgroundMenu.trigger, backgroundMenu.world);
            }}
          >
            <Plus size={14} aria-hidden="true" />
            New scene here…
          </ContextMenuItem>
          <ContextMenuItem
            disabled={!scenes.length}
            choose={() => {
              backgroundMenu.trigger.focus({ preventScroll: true });
              setBackgroundMenu(undefined);
              fit();
            }}
          >
            <Maximize size={14} aria-hidden="true" />
            Fit all scenes in view
          </ContextMenuItem>
        </ContextMenu>
      )}
    </div>
  );
}
