import { paintedChange } from "./proposal-review.js";
import { brushFootprint } from "../brush-footprint.js";
import { Disclosure } from "./ui/controls.js";
import {
  areaCells,
  contiguousCells,
  terrainTarget,
  traceStampOrigins,
  type ScenePattern,
} from "../scene-area.js";
import { Grid2X2, Maximize, Stamp } from "lucide-react";
import {
  ContextMenu,
  ContextMenuItem,
  isMacControlClick,
  isContextMenuKey,
  type ContextMenuTarget,
} from "./ui/context-menu.js";
import { createPortal } from "react-dom";
import { CellContents, cellMarkers, describeCollision } from "./cell-info.js";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useImperativeHandle,
  type Ref,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { artworkImage, type ArtworkAsset, type TileLayer } from "../artwork-model.js";
import { fitsScene } from "../artwork-preview.js";
import {
  enclosedSprites,
  pasteSprites,
  spriteAt,
  spriteContains,
  spritesFit,
  spritesIn,
  type SpriteTool,
} from "../sprite-editing.js";
import type { sceneConnections } from "../connections.js";
import type { SceneMode } from "../editor-route.js";
import type { GbcSpriteEstimate } from "../gbc-diagnostics.js";
import {
  areasOverlap,
  containsTile,
  enclosedTiles,
  overlappingTiles,
  paintedSelection,
  selectionContains,
  type TileArea,
  type TileSelection,
  tileArea,
  traceTiles,
} from "../grid-geometry.js";
import type { Actor, Point, Scene, SceneCamera } from "../model.js";
import { withCollisionOverrides, type SceneCollision } from "../terrain-collision.js";
import { resolvePlatformerCollision } from "../platformer-collision.js";
import { pixelsPerTile } from "../project-constants.js";
import {
  terrainStrokeCells,
  type TerrainAreaTarget,
  type TerrainBrushPreview,
} from "../terrain-brush.js";
import { previewTerrainStroke, type StrokeState } from "../scene-edit-lifecycle.js";
import { terrainColors, terrainForRendering } from "../terrain-rendering.js";
import { previewActorFootprints, resolveTopDownCollision } from "../top-down-collision.js";
import {
  drawCollisionOverlay,
  drawSceneViewport,
  drawSceneSelection,
  isEraser,
  type SceneBrush,
  type Stroke,
} from "./blockout-renderer.js";
import { GbcViewportGuide } from "./gbc-viewport-guide.js";
import { Toolbar } from "./ui/toolbar.js";
import { ViewportZoom } from "./viewport-zoom.js";
import { SceneImage } from "./world-map.js";

const offsets: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};
export type CanvasStroke = Stroke | { brush: SceneBrush; terrain: TerrainAreaTarget };
type BrushGesture = {
  kind: "stroke";
  start: number;
  terrain?: TerrainBrushPreview;
  stroke: CanvasStroke;
};
type TileGesture = { pointer: number; pointerType: string; last: number } & (
  | BrushGesture
  | { kind: "stamp"; start: number; positions: Map<number, Point> }
  | { kind: "select"; start: number }
  | { kind: "move"; start: number; area: TileSelection }
);
type Gesture =
  | TileGesture
  | { kind: "marquee"; pointer: number; pointerType: string; start: Point; end: Point };

type SpriteGesture = { pointer: number; start: Point; end: Point } & (
  | { kind: "move"; ids: string[] }
  | { kind: "move-preview"; origin: Point }
  | { kind: "marquee"; additive: boolean }
  | { kind: "erase"; erased: Set<string>; erasePreview: boolean }
);

export function SceneViewport({
  proposalId,
  reviewFrame,
  terrainReview,
  scene,
  artwork,
  exits,
  camera,
  editingAvailable,
  brush,
  brushSize,
  terrainBrush,
  terrainCommitPending,
  terrainFeedback,
  target,
  disabled,
  hasKeyboardHelp,
  commit,
  onStrokeStateChange,
  placeSprite,
  stageSprite,
  spriteEditing,
  sampleTile,
  tileMenu,
  toggleGrid,
  tileMove,
  tileImageVersions,
  shape,
  bound,
  markerGrid,
  onSelectArea,
  stamp,
  grid,
  hand,
  cancelInteraction,
  cellActions,
  editMarker,
  rememberedCell,
  rememberCell,
  selectedSprite,
  spritePreview,
  visibility,
  gbcFrame,
  gbcPeak,
  changeGbcOrigin,
  viewMenu,
  cellInfoHost,
  revealCellInfo,
  toolContext,
  resolveBrush,
}: {
  proposalId?: string;
  reviewFrame?: ReturnType<typeof import("../proposal-frame.js").blockoutFrame>;
  terrainReview?: {
    bounds: TileArea;
    focus: Point;
    requiredImages: ReadonlySet<string>;
  };
  tileImageVersions?: ReadonlyMap<string, string>;
  scene: Scene;
  artwork: Scene;
  exits: ReturnType<typeof sceneConnections>;
  camera: SceneCamera;
  editingAvailable: boolean;
  brush?: SceneBrush;
  brushSize: number;
  terrainBrush?: TerrainBrushPreview;
  terrainCommitPending: boolean;
  terrainFeedback?: string;
  target: SceneMode;
  disabled: boolean;
  hasKeyboardHelp: boolean;
  commit: (stroke: CanvasStroke, applied?: () => void) => boolean;
  onStrokeStateChange: (state: StrokeState) => void;
  placeSprite?: (point: Point) => void;
  stageSprite?: (point: Point) => void;
  spriteEditing?: {
    tool: SpriteTool;
    selected: string[];
    clipboard: readonly Actor[];
    select: (ids: string[]) => void;
    move: (ids: string[], delta: Point) => boolean;
    movePreview: (point: Point) => boolean;
    erase: (ids: string[], erasePreview?: boolean) => boolean;
    menu: (
      point: Point,
      actor: Actor | undefined,
      choose: (action: () => void) => void,
      onPreview: boolean,
    ) => ReactNode;
  };
  sampleTile?: (point: Point) => void;
  tileMenu: (
    point: Point,
    choose: (action: () => void) => void,
    trigger: HTMLElement,
    showCellInfo: () => void,
  ) => ReactNode;
  toggleGrid: () => void;
  grid: boolean;
  hand: boolean;
  shape: "freehand" | "rectangle" | "fill" | "selection";
  markerGrid?: (
    collision: SceneCollision | undefined,
    visibleTile: (preferred: Point) => Point,
  ) => ReactNode;
  bound?: TileSelection;
  onSelectArea: (area?: TileSelection) => void;
  stamp?: {
    pattern: Pick<ScenePattern, "width" | "height" | "target"> &
      Partial<Pick<ScenePattern, "paintedCellsOnly" | "tiles">>;
    drag: boolean;
    preview: (position: Point | readonly Point[]) => Scene;
    commit: (position: Point | readonly Point[]) => boolean;
  };
  cancelInteraction: Ref<() => boolean>;
  cellActions: (cell: Point) => ReactNode;
  editMarker: (id: string, trigger: HTMLButtonElement) => void;
  rememberedCell?: number;
  rememberCell: (cell: number | undefined) => void;
  tileMove?: {
    mode: "single" | "marquee" | "rectangle";
    layerId: string;
    includeTerrain?: boolean;
    selection?: TileSelection;
    preview: (area: TileSelection, destination: Point) => Scene;
    commit: (area: TileSelection, destination: Point) => boolean;
  };
  selectedSprite?: ArtworkAsset;
  spritePreview?: { asset: ArtworkAsset; point: Point };
  visibility: { blockout: boolean; artwork: boolean; actors: boolean; collision: boolean };
  gbcFrame?: Point;
  gbcPeak?: GbcSpriteEstimate;
  changeGbcOrigin: (origin: Point) => void;
  viewMenu: ReactNode;
  cellInfoHost: HTMLElement | null;
  revealCellInfo: () => void;
  toolContext?: string;
  resolveBrush?: (canvas: HTMLCanvasElement) => void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const plane = useRef<HTMLDivElement>(null);
  const [viewbar, setViewbar] = useState<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const enterStartedOnCanvas = useRef(false);
  const cellInfo = useRef<HTMLDetailsElement>(null);
  const [cellActionFocused, setCellActionFocused] = useState(false);
  useLayoutEffect(() => {
    // Undo can remove the focused action during a commit without firing blur.
    if (!cellActionFocused) return;
    const details = cellInfo.current;
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && details?.contains(active) && !active.disabled)
      return;
    setCellActionFocused(false);
    if (active === document.body && details?.open) details.querySelector("summary")?.focus();
  });
  const [inspection, setInspection] = useState<{ markerCell?: number; pinnedCell?: number }>();
  useLayoutEffect(() => {
    const details = cellInfo.current;
    if (inspection?.pinnedCell === undefined || !details) return;
    details.open = true;
    details.scrollIntoView({ block: "nearest" });
    details.querySelector("summary")?.focus({ preventScroll: true });
  }, [inspection]);
  const [canvasMenu, setCanvasMenu] = useState<ContextMenuTarget & { cell?: number }>();
  function openCanvasMenu(location: Point, cell?: number) {
    if (!canvas.current || gesture.current || spriteGesture.current || pan.current || markerGrid)
      return;
    setCanvasMenu({ trigger: canvas.current, point: location, cell });
  }
  function chooseMenuAction(action: () => void) {
    canvas.current?.focus({ preventScroll: true });
    setCanvasMenu(undefined);
    action();
  }
  const selectionCanvas = useRef<HTMLCanvasElement>(null);
  const lastPaint = useRef<readonly unknown[]>(undefined);
  const lastCollisionPaint = useRef<readonly unknown[]>(undefined);
  const collisionCanvas = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const pan = useRef<{ pointer: number; start: Point; origin: Point }>(undefined);
  const [corner, setCorner] = useState<number>();
  const lineBrush = shape === "freehand" && !hand && !markerGrid && brush;
  const manualBrush =
    lineBrush && lineBrush.target === "tileLayers" && lineBrush.tile && !terrainBrush
      ? lineBrush
      : undefined;
  const [tilePreviewFor, setTilePreviewFor] = useState<Scene["tileLayers"]>();
  // Desk-level Undo can change the artwork while focus stays in the inspector.
  // Wait for fresh pointer or keyboard movement before covering the result.
  if (tilePreviewFor && tilePreviewFor !== scene.tileLayers) setTilePreviewFor(undefined);
  const lineStamp = brushSize > 1 && !!stamp?.drag && !hand && !markerGrid;
  const [brushAnchor, setBrushAnchor] = useState<number>();
  const [shiftHeld, setShiftHeld] = useState(false);
  useEffect(() => {
    const updateShift = (event: KeyboardEvent) => setShiftHeld(event.shiftKey);
    const clearShift = () => setShiftHeld(false);
    window.addEventListener("keydown", updateShift, true);
    window.addEventListener("keyup", updateShift, true);
    window.addEventListener("blur", clearShift);
    return () => {
      window.removeEventListener("keydown", updateShift, true);
      window.removeEventListener("keyup", updateShift, true);
      window.removeEventListener("blur", clearShift);
    };
  }, []);
  const gestureMode = [
    target,
    hand,
    shape,
    brushSize,
    !!lineBrush,
    lineStamp,
    brush && isEraser(brush),
    brush?.target === "blockout" && !!brush.override,
    tileMove?.layerId,
    tileMove?.mode,
    tileMove?.includeTerrain,
    !!stamp,
    !!sampleTile,
    brush?.target === "tileLayers" ? brush.layerId : "",
    terrainBrush?.key,
  ].join("/");
  const [lastMode, setLastMode] = useState(gestureMode);
  const [lastTerrainBrush, setLastTerrainBrush] = useState(terrainBrush);
  const [selectionAnchor, setSelectionAnchor] = useState<{ layerId: string; cell: number }>();
  if (lastMode !== gestureMode) {
    setInspection(undefined);
    setTilePreviewFor(undefined);
    setBrushAnchor(undefined);
    setSelectionAnchor(undefined);
    setLastMode(gestureMode);
    setCorner(undefined);
  }
  if (lastTerrainBrush !== terrainBrush) {
    setLastTerrainBrush(terrainBrush);
    setCorner(undefined);
  }
  const [panning, setPanning] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0, outerWidth: 0, outerHeight: 0 });
  // Carry the readout across the viewport margin without keeping a brush preview
  // active or changing the keyboard cursor, selection or context-menu target.
  const [sidebarCell, setSidebarCell] = useState<number>();
  const inspector = useMemo(() => cellInfoHost?.closest(".scene-inspector"), [cellInfoHost]);
  function entersReadout(target: EventTarget | null) {
    return target instanceof Node && (target === inspector || cellInfoHost?.contains(target));
  }
  useEffect(() => {
    if (sidebarCell === undefined || !inspector || !cellInfoHost) return;
    const leave = () => setSidebarCell(undefined);
    // A pointer can land on the inspector border before entering Cell info.
    const over = ({ target }: Event) => {
      if (target instanceof Node && target !== inspector && !cellInfoHost.contains(target)) leave();
    };
    inspector.addEventListener("pointerover", over);
    inspector.addEventListener("pointerleave", leave);
    return () => {
      inspector.removeEventListener("pointerover", over);
      inspector.removeEventListener("pointerleave", leave);
    };
  }, [sidebarCell, inspector, cellInfoHost]);
  const [pointerCell, setPointerCell] = useState<number>();
  const [previousTarget, setPreviousTarget] = useState(target);
  const [keyboardTarget, setKeyboardTarget] = useState(false);

  if (target !== previousTarget) {
    setPreviousTarget(target);
    setSidebarCell(undefined);
    setPointerCell(undefined);
    setKeyboardTarget(false);
    setSelectionAnchor(undefined);
  }
  const selectedArea = tileMove?.selection;
  const anchor = selectionAnchor?.layerId === tileMove?.layerId ? selectionAnchor?.cell : undefined;
  const [, redraw] = useState(0);
  const [imageRevision, refreshImages] = useState(0);
  const images = useRef(new Map<string, HTMLImageElement>());
  const elements = scene.blockout.elements;
  const { terrain, profile, collisionOverrides } = scene.blockout;
  const { width: columns, height: rows, actors } = scene;
  const { actors: showActors, artwork: showArtwork } = visibility;
  // A restore can change overrides preserved in a Logo scene. Show the
  // actual override marks during review without inventing movement rules.
  const inspectCollision =
    profile !== "logo" || (target === "blockout" && !!reviewFrame && !!collisionOverrides?.length);
  const collisionEnabled = inspectCollision && visibility.collision;
  const [spriteDrag, setSpriteDrag] = useState<SpriteGesture>();
  const spriteGesture = useRef<SpriteGesture>(undefined);
  const suppressSpriteClick = useRef(false);
  const spritePlacementPress = useRef<{ pointer: number; x: number; y: number }>(undefined);
  const [spriteHovered, setSpriteHovered] = useState(false);
  const [spriteCorner, setSpriteCorner] = useState<Point>();
  const spriteMode = showActors || spritePreview ? spriteEditing?.tool : undefined;
  const [lastSpriteMode, setLastSpriteMode] = useState(spriteMode);
  if (lastSpriteMode !== spriteMode) {
    setLastSpriteMode(spriteMode);
    setSpriteCorner(undefined);
  }
  function spriteDelta(start: Point, end: Point) {
    const snapped = (value: number) => Math.floor(value / pixelsPerTile) * pixelsPerTile;
    return { x: snapped(end.x) - snapped(start.x), y: snapped(end.y) - snapped(start.y) };
  }
  function previewDestination(drag: Extract<SpriteGesture, { kind: "move-preview" }>) {
    const delta = spriteDelta(drag.start, drag.end);
    return {
      x: drag.origin.x + delta.x / pixelsPerTile,
      y: drag.origin.y + delta.y / pixelsPerTile,
    };
  }
  // Reuse the sprite list and its collision index while the snapped position is unchanged.
  const movingIds = spriteDrag?.kind === "move" ? spriteDrag.ids : undefined;
  const erasedIds = spriteDrag?.kind === "erase" ? spriteDrag.erased : undefined;
  const { x: dx, y: dy } =
    spriteDrag?.kind === "move" ? spriteDelta(spriteDrag.start, spriteDrag.end) : { x: 0, y: 0 };
  const visibleSprites = useMemo(() => {
    if (erasedIds?.size) return actors.filter(({ id }) => !erasedIds.has(id));
    if (!movingIds || (!dx && !dy)) return actors;
    return actors.map((actor) =>
      movingIds.includes(actor.id) ? { ...actor, x: actor.x + dx, y: actor.y + dy } : actor,
    );
  }, [actors, movingIds, erasedIds, dx, dy]);
  const movingSpritesFit =
    spriteDrag?.kind !== "move" ||
    spritesFit(
      visibleSprites.filter(({ id }) => spriteDrag.ids.includes(id)),
      scene,
    );
  const overlay = useMemo(
    () => ({
      ...artwork,
      actors: showActors ? visibleSprites : [],
      blockout: { ...artwork.blockout, elements: visibility.blockout ? elements : [] },
    }),
    [artwork, visibleSprites, elements, showActors, visibility.blockout],
  );
  const fit = Math.max(
    1,
    Math.min(
      8,
      Math.floor(size.width / (scene.width * pixelsPerTile)),
      Math.floor(size.height / (scene.height * pixelsPerTile)),
    ),
  );
  const freePan = !!camera.freePan;
  const zoom = camera.zoom || fit;
  const tile = pixelsPerTile * zoom;
  const width = scene.width * tile;
  const height = scene.height * tile;

  useLayoutEffect(() => {
    const view = scroll.current;
    if (!view || !editingAvailable) return;
    const resize = () => {
      setSize({
        width: view.clientWidth,
        height: view.clientHeight,
        outerWidth: view.offsetWidth,
        outerHeight: view.offsetHeight,
      });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(view);
    resize();
    return () => observer.disconnect();
  }, [editingAvailable]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Apply the camera after the scroll bounds change with zoom or panning.
  useLayoutEffect(() => {
    const view = scroll.current;
    if (editingAvailable && view?.clientWidth) view.scrollTo(camera.x, camera.y);
  }, [camera, editingAvailable, freePan, zoom, size.width, size.height]);

  const fittedProposal = useRef<typeof reviewFrame>(undefined);
  useLayoutEffect(() => {
    const view = scroll.current;
    if (
      !reviewFrame ||
      reviewFrame === fittedProposal.current ||
      !view?.clientWidth ||
      !editingAvailable
    )
      return;
    const { x, y, width, height } = reviewFrame.bounds;
    const focusX = width * tile <= view.clientWidth ? x + width / 2 : reviewFrame.focus.x + 0.5;
    const focusY = height * tile <= view.clientHeight ? y + height / 2 : reviewFrame.focus.y + 0.5;
    view.scrollTo(focusX * tile - view.clientWidth / 2, focusY * tile - view.clientHeight / 2);
    camera.x = view.scrollLeft;
    camera.y = view.scrollTop;
    fittedProposal.current = reviewFrame;
  }, [camera, editingAvailable, reviewFrame, tile]);

  useLayoutEffect(() => {
    const node = canvas.current;
    if (!terrainReview || !node) return;
    return () => {
      delete node.dataset.terrainPainted;
    };
  }, [terrainReview]);

  const active = gesture.current;
  let preview = scene;
  // Artwork keeps the entire rectangle for bounded fills, including empty cells.
  function selectionIn(bounds: TileArea | undefined): TileSelection | undefined {
    return target === "blockout" ? paintedSelection(bounds, terrain) : bounds;
  }
  let area = selectedArea;
  if (anchor !== undefined && rememberedCell !== undefined) {
    const bounds = tileArea(point(anchor), point(rememberedCell));
    area = selectionIn(bounds);
  }
  let blocked = false;
  if (active?.kind === "select") area = tileArea(point(active.start), point(active.last));
  if (active?.kind === "move" && tileMove) {
    area = { ...active.area, ...moveDestination(active, active.last) };
    if (active.last !== active.start) {
      try {
        preview = tileMove.preview(active.area, area);
      } catch {
        blocked = true;
      }
    }
  }

  const marqueeMode = tileMove?.mode === "marquee" || spriteMode === "marquee";
  const marquee = active?.kind === "marquee" ? active : undefined;
  const marqueeSelection = (start: Point, end: Point) =>
    selectionIn(enclosedTiles(start, end, columns, rows));
  const inspectedSelection = marquee
    ? marqueeSelection(marquee.start, marquee.end)
    : (area ?? bound);
  const paintedCount = inspectedSelection?.parts?.reduce(
    (total, part) => total + part.width * part.height,
    0,
  );
  const hoverCell = canvasMenu?.cell ?? (keyboardTarget ? rememberedCell : pointerCell);
  const pastedActors =
    !hand && showActors && hoverCell !== undefined && spriteEditing?.tool === "paste"
      ? pasteSprites(spriteEditing.clipboard, point(hoverCell))
      : [];
  const pasteValid = spritesFit(pastedActors, scene);
  // Hiding a reference only hides the image. Its footprint still blocks in Play.
  const previewActors = pastedActors.length ? [...visibleSprites, ...pastedActors] : visibleSprites;
  const previewFootprints = useMemo(
    () =>
      profile === "top-down"
        ? previewActorFootprints(columns, rows, actors, previewActors)
        : undefined,
    [profile, columns, rows, actors, previewActors],
  );
  const draftCollision = useMemo(() => {
    if (!inspectCollision) return;
    if (profile === "logo")
      return withCollisionOverrides(columns, rows, collisionOverrides, () => undefined);
    return profile === "platformer"
      ? resolvePlatformerCollision(columns, rows, terrain, collisionOverrides).cellAt
      : resolveTopDownCollision(columns, rows, terrain, actors, collisionOverrides);
  }, [inspectCollision, profile, columns, rows, terrain, actors, collisionOverrides]);
  const stampStroke = active?.kind === "stamp" ? active : undefined;
  let stampError = "";
  if (stamp && (stampStroke || hoverCell !== undefined)) {
    const cursor = hoverCell === undefined ? undefined : point(hoverCell);
    const outline = (origin: Point) => {
      area = {
        ...origin,
        width: stamp.pattern.width,
        height: stamp.pattern.height,
        parts: stamp.pattern.paintedCellsOnly ? stamp.pattern.tiles : undefined,
      };
      if (lineStamp && origin.x + area.width <= columns && origin.y + area.height <= rows)
        area = brushFootprint(scene, origin, brushSize, stamp.pattern.width, stamp.pattern.height);
    };
    try {
      if (stampStroke) {
        if (cursor)
          traceStampOrigins(
            scene,
            stamp.pattern,
            point(stampStroke.start),
            cursor,
            cursor,
            outline,
          );
        if (stampStroke.positions.size)
          preview = stamp.preview([...stampStroke.positions.values()]);
      } else if (hoverCell !== undefined) {
        const origin = point(hoverCell);
        const start = brushStart(hoverCell, shiftHeld);
        if (lineStamp && start !== hoverCell)
          traceStampOrigins(scene, stamp.pattern, point(start), origin, origin, outline);
        else outline(origin);
        const positions = lineStamp ? stampPositions(start, hoverCell) : undefined;
        preview = stamp.preview(positions?.size ? [...positions.values()] : origin);
      }
    } catch (err) {
      blocked = true;
      stampError = (err as Error).message;
    }
  }
  const previewLine =
    shiftHeld &&
    lineBrush &&
    !disabled &&
    !active &&
    !panning &&
    brushAnchor !== undefined &&
    hoverCell !== undefined;
  const previewStart = previewLine ? brushAnchor : corner;
  const pendingStroke =
    previewStart !== undefined && brush && hoverCell !== undefined
      ? brushStroke(previewStart, hoverCell, brush)
      : undefined;
  const canvasStroke = active?.kind === "stroke" ? active.stroke : pendingStroke;
  const displayStroke = canvasStroke && "cells" in canvasStroke ? canvasStroke : undefined;
  const terrainFootprint =
    terrainBrush &&
    !disabled &&
    !hand &&
    !panning &&
    !markerGrid &&
    (active?.kind !== "stroke" || active.terrain === terrainBrush)
      ? terrainStrokeTarget(canvasStroke, hoverCell, terrainBrush.size)
      : undefined;
  const terrainKey = terrainFootprint && JSON.stringify(terrainFootprint);
  const terrainDrag = terrainKey && active?.kind === "stroke" ? active : undefined;
  const readTerrainDrag = useEffectEvent(() => terrainDrag);
  const [terrainResult, setTerrainResult] = useState<{
    brush: TerrainBrushPreview;
    key: string;
    drag?: BrushGesture;
    layer?: TileLayer;
    error?: string;
  }>();
  const [terrainCommitPreview, setTerrainCommitPreview] = useState<{
    brush: TerrainBrushPreview;
    layer: TileLayer;
  }>();
  useEffect(() => {
    if (!terrainBrush || !terrainKey) return;
    const drag = readTerrainDrag();
    return previewTerrainStroke(terrainBrush, terrainKey, (result) =>
      setTerrainResult({ brush: terrainBrush, key: terrainKey, drag, ...result }),
    );
  }, [terrainBrush, terrainKey]);

  const brushResult = terrainResult?.brush === terrainBrush ? terrainResult : undefined;
  const terrainCandidate = brushResult?.key === terrainKey ? brushResult : undefined;
  const startedFromHover =
    terrainDrag &&
    terrainBrush &&
    brushResult &&
    !brushResult.drag &&
    brushResult.key ===
      JSON.stringify(terrainStrokeTarget(undefined, terrainDrag.start, terrainBrush.size));
  const previousDragLayer =
    terrainDrag && (brushResult?.drag === terrainDrag || startedFromHover)
      ? brushResult?.layer
      : undefined;
  const displayedDrag = useRef<{
    brush: TerrainBrushPreview;
    drag: BrushGesture;
    layer: TileLayer;
  }>(undefined);
  const retainedLayer =
    displayedDrag.current?.drag === terrainDrag && displayedDrag.current?.brush === terrainBrush
      ? displayedDrag.current?.layer
      : undefined;
  const dragLayer = terrainCandidate
    ? terrainCandidate.layer
    : (previousDragLayer ?? retainedLayer);
  // A retraced stroke can show an exact cached match produced for a different
  // gesture. Keep that visible layer with this gesture while its next match loads.
  useLayoutEffect(() => {
    displayedDrag.current =
      terrainBrush && terrainDrag && dragLayer
        ? { brush: terrainBrush, drag: terrainDrag, layer: dragLayer }
        : undefined;
  }, [terrainBrush, terrainDrag, dragLayer]);
  const candidateLayer =
    terrainCommitPending && terrainCommitPreview?.brush === terrainBrush
      ? terrainCommitPreview?.layer
      : dragLayer;
  const previewError = terrainFeedback || terrainCandidate?.error || stampError;
  if (candidateLayer)
    preview = {
      ...scene,
      tileLayers: scene.tileLayers.map((layer) =>
        layer.id === candidateLayer.id ? candidateLayer : layer,
      ),
    };
  if (brush && !terrainBrush && brushSize > 1 && !disabled && !hand && !panning) {
    const cell = hoverCell ?? (active?.kind === "stroke" ? active.last : undefined);
    if (cell !== undefined) area = brushFootprint(scene, point(cell), brushSize);
  }
  if (terrainBrush && terrainFootprint) {
    const size = terrainBrush.size;
    if ("area" in terrainFootprint) {
      const { x, y, width, height } = terrainFootprint.area;
      const left = x - (x % size);
      const top = y - (y % size);
      area = {
        x: left,
        y: top,
        width: Math.ceil((x + width - left) / size) * size,
        height: Math.ceil((y + height - top) / size) * size,
      };
    } else if ("selection" in terrainFootprint) {
      area = terrainFootprint.selection;
    } else if (hoverCell !== undefined) {
      const { x, y } = point(hoverCell);
      const origin = { x: x - (x % size), y: y - (y % size) };
      area = { ...origin, width: size, height: size };
      if (brushSize > 1 && origin.x + size <= columns && origin.y + size <= rows)
        area = brushFootprint(scene, origin, brushSize, size);
    }
    blocked =
      !!terrainCandidate?.error ||
      (!!area && (area.x + area.width > columns || area.y + area.height > rows));
  }

  const terrainReviewImages = useMemo(() => {
    if (!terrainReview) return;
    const ids = new Set<string>();
    for (const layer of scene.tileLayers) {
      if (layer.hidden) continue;
      for (const region of layer.tiles)
        if (overlappingTiles(region, terrainReview.bounds)) ids.add(region.tile);
    }
    return [...ids];
  }, [scene.tileLayers, terrainReview]);

  const previewTiles = stamp?.pattern.tiles;
  const selectedTile = brush?.target === "tileLayers" ? brush.tile : undefined;
  useEffect(() => {
    if (!showArtwork) return;
    const needed = new Set<string>();
    if (selectedTile) needed.add(selectedTile);
    if (candidateLayer) for (const region of candidateLayer.tiles) needed.add(region.tile);
    if (previewTiles && stamp?.pattern.target === "artwork")
      for (const region of previewTiles) needed.add(region.tile);
    for (const layer of scene.tileLayers) {
      if (!layer.hidden) for (const region of layer.tiles) needed.add(region.tile);
    }
    for (const id of needed) {
      const url = artworkImage("tile", id, tileImageVersions?.get(id));
      if (images.current.get(id)?.getAttribute("src") === url) continue;
      const image = new Image();
      image.onload = image.onerror = () => refreshImages((n) => n + 1);
      image.src = url;
      images.current.set(id, image);
    }
  }, [
    candidateLayer,
    scene.tileLayers,
    selectedTile,
    showArtwork,
    previewTiles,
    stamp?.pattern.target,
    tileImageVersions,
  ]);
  // Moves and pastes already supply indexed preview terrain to the renderer.
  // Feed it through the resolver's preview input, retaining footprints and overrides.
  const previewTerrain =
    draftCollision && preview.blockout.terrain !== terrain
      ? terrainForRendering(preview)
      : undefined;
  const collisionAt =
    draftCollision &&
    ((x: number, y: number) => {
      if (displayStroke?.brush.target === "blockout" && displayStroke.cells.has(y * columns + x)) {
        const { terrain, override } = displayStroke.brush;
        return draftCollision(x, y, {
          terrain: terrain === "erase" ? null : terrain,
          override: override === "clear" ? null : override,
        });
      }
      return previewTerrain
        ? draftCollision(x, y, { terrain: previewTerrain(x, y) ?? null })
        : draftCollision(x, y, previewFootprints);
    });
  if ((shape === "selection" || shape === "fill") && bound) area = bound;
  useLayoutEffect(() => {
    if (!collisionCanvas.current) lastCollisionPaint.current = undefined;
    if (!editingAvailable) return;
    const node = canvas.current,
      view = scroll.current;
    const surface = plane.current;
    if (node && view && surface) {
      const origin = surface.getBoundingClientRect();
      const drawn = node.getBoundingClientRect();
      const offset = { x: drawn.left - origin.left, y: drawn.top - origin.top };
      // Keep hover out of the gesture and Cell info. Use the same clipped cells and
      // layer order as a single click, with real strokes and Shift lines taking precedence.
      let stroke = terrainBrush ? undefined : displayStroke;
      if (
        !stroke &&
        manualBrush &&
        tilePreviewFor === scene.tileLayers &&
        hoverCell !== undefined &&
        !disabled &&
        !active &&
        !panning &&
        !canvasMenu
      ) {
        stroke = { brush: manualBrush, cells: strokeCells(hoverCell, hoverCell, manualBrush) };
      }
      const paint = [
        node,
        node.width,
        node.height,
        offset.x,
        offset.y,
        zoom,
        preview,
        proposalId,
        target,
        visibility.artwork,
        visibility.blockout,
        grid,
        imageRevision,
      ];
      // Strokes can mutate their cell set in place. Always draw their local feedback.
      if (stroke || paint.some((part, index) => part !== lastPaint.current?.[index])) {
        drawSceneViewport(
          node,
          preview,
          offset,
          zoom,
          target,
          { ...visibility, grid },
          images.current,
          stroke,
          previewLine,
        );
        lastPaint.current = stroke ? undefined : paint;
      }
      if (proposalId) {
        const onCanvas = paintedChange(
          node,
          view,
          surface,
          proposalId,
          tile,
          reviewFrame,
          (point) => {
            camera.freePan = true;
            camera.x = size.outerWidth + (point.x + 0.5) * tile - view.clientWidth / 3;
            camera.y = size.outerHeight + (point.y + 0.5) * tile - view.clientHeight / 3;
            if (freePan) view.scrollTo(camera.x, camera.y);
            redraw((n) => n + 1);
          },
        );
        if (target === "blockout" && onCanvas) node.dataset.blockoutPainted = proposalId;
        else delete node.dataset.blockoutPainted;
        if (terrainReview) {
          const ready =
            reviewFrame &&
            onCanvas &&
            terrainReviewImages?.every((id) => {
              const image = images.current.get(id);
              return (
                image?.complete &&
                (image.naturalWidth > 0 || !terrainReview.requiredImages.has(id)) &&
                image.getAttribute("src") === artworkImage("tile", id, tileImageVersions?.get(id))
              );
            });
          if (ready) node.dataset.terrainPainted = proposalId;
          else delete node.dataset.terrainPainted;
        }
      } else if (node.dataset.terrainPainted || node.dataset.blockoutPainted) {
        delete node.dataset.terrainPainted;
        delete node.dataset.blockoutPainted;
      }
      if (selectionCanvas.current) {
        drawSceneSelection(
          selectionCanvas.current,
          columns,
          offset,
          zoom,
          cursorCell !== undefined &&
            cursorCell !== outlinedCell &&
            // With no artwork layers the cursor still locates a cell for inspection.
            (!resolveBrush || !scene.tileLayers.length) &&
            (!marqueeMode || keyboardTarget) &&
            !selectionCursor &&
            !spriteAnchor
            ? { cell: cursorCell, blocked: spriteBlocked }
            : undefined,
          reviewFrame
            ? { area: reviewFrame.bounds, blocked: false }
            : marquee
              ? inspectedSelection && { area: inspectedSelection, blocked: false }
              : area && { area, blocked },
        );
      }
      if (collisionAt && collisionCanvas.current) {
        const overlay = collisionCanvas.current;
        const paint = [
          overlay,
          overlay.width,
          overlay.height,
          offset.x,
          offset.y,
          zoom,
          draftCollision,
          previewTerrain,
          previewFootprints,
        ];
        // The pointer alone changes the readout, not the mask. A stroke's mutable
        // cell set must still repaint on every frame and once more on release.
        const painting = displayStroke?.brush.target === "blockout";
        if (!painting && paint.every((part, i) => part === lastCollisionPaint.current?.[i])) return;
        lastCollisionPaint.current = painting ? undefined : paint;
        drawCollisionOverlay(
          overlay,
          scene,
          offset,
          zoom,
          collisionAt,
          previewLine && brush?.target === "blockout" ? displayStroke?.cells : undefined,
        );
      }
    }
  });

  function index(e: { clientX: number; clientY: number }) {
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
  function spritePoint(event: { clientX: number; clientY: number }) {
    const origin = plane.current?.getBoundingClientRect();
    if (!origin) return { x: 0, y: 0 };
    return { x: (event.clientX - origin.left) / zoom, y: (event.clientY - origin.top) / zoom };
  }
  function spriteMarquee(start: Point, end: Point) {
    return {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(start.x - end.x),
      height: Math.abs(start.y - end.y),
    };
  }
  function keyboardSpriteBox(start: Point, end: Point) {
    const toCell = ({ x, y }: Point) => ({
      x: Math.floor(x / pixelsPerTile),
      y: Math.floor(y / pixelsPerTile),
    });
    const { x, y, width, height } = tileArea(toCell(start), toCell(end));
    return {
      x: x * pixelsPerTile,
      y: y * pixelsPerTile,
      width: width * pixelsPerTile,
      height: height * pixelsPerTile,
    };
  }
  function spriteBoxSelection(box: TileArea, additive: boolean) {
    const enclosed = showActors ? enclosedSprites(actors, box) : [];
    return additive
      ? new Set([...(spriteEditing?.selected ?? []), ...enclosed])
      : new Set(enclosed);
  }
  function selectSpriteBox(box: TileArea, additive: boolean) {
    spriteEditing?.select([...spriteBoxSelection(box, additive)]);
  }
  function activateActor(actor: Actor | undefined, additive: boolean) {
    if (!spriteEditing) return;
    const ids = spriteEditing.selected;
    if (spriteMode === "erase") {
      if (actor) spriteEditing.erase([actor.id]);
    } else if (actor && additive) {
      spriteEditing.select(
        ids.includes(actor.id) ? ids.filter((id) => id !== actor.id) : [...ids, actor.id],
      );
    } else if (!actor || spriteMode !== "move" || !ids.includes(actor.id)) {
      spriteEditing.select(actor ? [actor.id] : []);
    }
  }
  function extendSpriteGesture(drag: SpriteGesture, end: Point): SpriteGesture {
    if (drag.kind !== "erase") return { ...drag, end };
    const erased = new Set(drag.erased);
    let erasePreview = drag.erasePreview;
    const dx = end.x - drag.end.x;
    const dy = end.y - drag.end.y;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
    for (let step = 0; step <= steps; step++) {
      const position = {
        x: drag.end.x + (step * dx) / steps,
        y: drag.end.y + (step * dy) / steps,
      };
      if (previewBounds && spriteContains(previewBounds, position)) {
        erasePreview = true;
      } else if (showActors) {
        const actor = spriteAt(actors, position);
        if (actor) erased.add(actor.id);
      }
    }
    return {
      ...drag,
      end,
      erased: erased.size === drag.erased.size ? drag.erased : erased,
      erasePreview,
    };
  }
  function finishSpriteGesture(committed = false) {
    if (!spriteGesture.current) return;
    spriteGesture.current = undefined;
    setSpriteDrag(undefined);
    onStrokeStateChange(committed ? "committed" : "canceled");
  }
  function marqueePoint(event: MouseEvent<HTMLDivElement>): Point {
    const view = event.currentTarget;
    const bounds = view.getBoundingClientRect();
    const origin = plane.current?.getBoundingClientRect();
    if (!origin) throw Error("Missing scene surface during marquee selection.");
    const x = Math.max(bounds.left, Math.min(event.clientX, bounds.left + view.clientWidth));
    const y = Math.max(bounds.top, Math.min(event.clientY, bounds.top + view.clientHeight));
    return { x: (x - origin.left) / tile, y: (y - origin.top) / tile };
  }
  function point(cell: number): Point {
    return { x: cell % scene.width, y: Math.floor(cell / scene.width) };
  }
  function paintedCell(cell: number) {
    return paintedSelection(tileArea(point(cell)), terrain);
  }
  function moveDestination(active: Extract<Gesture, { kind: "move" }>, cell: number): Point {
    const start = point(active.start);
    const end = point(cell);
    return { x: active.area.x + end.x - start.x, y: active.area.y + end.y - start.y };
  }
  function selectArea(area: TileSelection | undefined) {
    setSelectionAnchor(undefined);
    onSelectArea(area);
  }
  function selectCell(cell: number, clearEmptyCursor = false) {
    const painted = paintedCell(cell);
    const hasMarkers = target === "blockout" && cellMarkers(scene, point(cell)).length > 0;
    selectArea(painted);
    setInspection(hasMarkers ? { markerCell: cell } : undefined);
    if (hasMarkers) rememberCell(cell);
    else if (clearEmptyCursor) rememberCell(undefined);
  }
  function moveArea(area: TileSelection, destination: Point) {
    if (!tileMove?.commit(area, destination)) return false;
    selectArea({ ...area, ...destination });
    return true;
  }
  function strokeCells(start: number, end: number, brush: SceneBrush) {
    if (shape === "rectangle") return areaCells(tileArea(point(start), point(end)), scene.width);
    if (shape === "selection") return bound ? areaCells(bound, scene.width) : new Set<number>();
    if (shape === "fill")
      return contiguousCells(
        scene,
        brush.target === "blockout" ? terrainTarget : brush.layerId,
        point(end),
        bound,
      );
    const cells = new Set<number>();
    addStrokeCenter(cells, end);
    if (start !== end) traceTiles(scene.width, start, end, (cell) => addStrokeCenter(cells, cell));
    return cells;
  }
  function addStrokeCenter(cells: Set<number>, cell: number) {
    if (brushSize === 1 || terrainBrush) cells.add(cell);
    else {
      const { x, y, width, height } = brushFootprint(scene, point(cell), brushSize);
      for (let row = y; row < y + height; row++)
        for (let col = x; col < x + width; col++) cells.add(row * columns + col);
    }
  }
  function brushStroke(start: number, end: number, brush: SceneBrush): CanvasStroke {
    const terrain = terrainBrush && terrainAreaTarget(end, start);
    return terrain ? { brush, terrain } : { brush, cells: strokeCells(start, end, brush) };
  }
  function terrainAreaTarget(
    cell: number | undefined,
    start = cell,
  ): TerrainAreaTarget | undefined {
    const bounds = bound && { x: bound.x, y: bound.y, width: bound.width, height: bound.height };
    if (shape === "selection") return bounds && { selection: bounds };
    if (cell === undefined || start === undefined) return;
    if (shape === "rectangle") return { area: tileArea(point(start), point(cell)) };
    if (shape === "fill") return { fill: { seed: point(cell), bounds } };
  }
  function terrainStrokeTarget(
    stroke: CanvasStroke | undefined,
    cell: number | undefined,
    size: number,
  ) {
    // Leaving the canvas dismisses pointer area previews even during a drag.
    if (shape !== "freehand" && shape !== "selection" && cell === undefined) return;
    if (stroke && "terrain" in stroke) return stroke.terrain;
    const areaTarget = terrainAreaTarget(cell);
    if (areaTarget) return areaTarget;
    const cells = stroke?.cells ?? (cell !== undefined ? [cell] : undefined);
    return cells && terrainStrokeCells(cells, columns, size);
  }
  function brushStart(cell: number, shift: boolean) {
    return shift && (lineBrush || lineStamp) ? (brushAnchor ?? cell) : cell;
  }
  function commitBrush(stroke: CanvasStroke, end: number) {
    if (terrainBrush) {
      const exact =
        terrainKey === JSON.stringify(terrainStrokeTarget(stroke, end, terrainBrush.size));
      const layer =
        "terrain" in stroke
          ? exact
            ? terrainCandidate?.layer
            : undefined
          : exact || stroke === terrainDrag?.stroke
            ? candidateLayer
            : undefined;
      setTerrainCommitPreview(layer ? { brush: terrainBrush, layer } : undefined);
    }
    const rememberAnchor = () => {
      if (lineBrush) setBrushAnchor(end);
    };
    const applied = commit(stroke, terrainBrush ? rememberAnchor : undefined);
    if (applied) rememberAnchor();
    return applied;
  }
  function extend(active: TileGesture, target: number) {
    if (active.kind === "stroke") {
      const stroke = active.stroke;
      if (shape !== "freehand") {
        if (active.last !== target) active.stroke = brushStroke(active.start, target, stroke.brush);
      } else if ("cells" in stroke) {
        traceTiles(scene.width, active.last, target, (cell) => addStrokeCenter(stroke.cells, cell));
      }
    } else if (active.kind === "stamp") {
      stampPositions(active.start, target, active.last, active.positions);
    }
    active.last = target;
  }
  function stampPositions(
    start: number,
    end: number,
    from = start,
    positions = new Map<number, Point>(),
  ) {
    if (!stamp) return positions;
    const { width, height } = stamp.pattern;
    traceStampOrigins(scene, stamp.pattern, point(start), point(from), point(end), (origin) => {
      const area = brushFootprint(scene, origin, brushSize, width, height);
      for (let y = area.y; y < area.y + area.height; y += height)
        for (let x = area.x; x < area.x + area.width; x += width)
          positions.set(y * columns + x, { x, y });
    });
    return positions;
  }
  function commitStamp(start: number, end: number, positions = stampPositions(start, end)) {
    if (!stamp) return false;
    const applied = positions.size
      ? stamp.commit([...positions.values()])
      : start === end && stamp.commit(point(start));
    if (applied && lineStamp)
      traceStampOrigins(
        scene,
        stamp.pattern,
        point(start),
        point(start),
        point(end),
        ({ x, y }) => {
          setBrushAnchor(y * columns + x);
        },
      );
    return applied;
  }
  const activeSpritePlacement = target === "sprites" && spriteEditing?.tool === "place";
  const activateTile = stamp?.commit ?? placeSprite ?? sampleTile;
  function activate(cell: number) {
    activateTile?.(point(cell));
  }
  function trackSpritePlacementPress(event: {
    pointerId: number;
    clientX: number;
    clientY: number;
  }) {
    const press = spritePlacementPress.current;
    if (
      press?.pointer === event.pointerId &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 4
    )
      suppressSpriteClick.current = true;
  }
  function cancelSpritePlacementPress(pointerId: number) {
    if (spritePlacementPress.current?.pointer !== pointerId) return;
    spritePlacementPress.current = undefined;
    suppressSpriteClick.current = true;
  }
  function finishStroke(state: "committed" | "canceled") {
    if (!gesture.current) return;
    gesture.current = null;
    onStrokeStateChange(state);
    redraw((n) => n + 1);
  }
  useImperativeHandle(cancelInteraction, () => () => {
    setTilePreviewFor(undefined);
    if (spritePlacementPress.current) {
      cancelSpritePlacementPress(spritePlacementPress.current.pointer);
      return true;
    }
    if (spriteGesture.current || spriteCorner) {
      finishSpriteGesture();
      setSpriteCorner(undefined);
      return true;
    }
    setInspection(undefined);
    setSidebarCell(undefined);
    setKeyboardTarget(false);
    if (terrainBrush && shape === "fill") setPointerCell(undefined);
    setCorner(undefined);
    setSelectionAnchor(undefined);
    if (gesture.current) {
      if (gesture.current.pointerType !== "mouse") setPointerCell(undefined);
      finishStroke("canceled");
    } else {
      setBrushAnchor(undefined);
      if (!stamp && corner === undefined) onSelectArea(undefined);
    }
    return false;
  });

  function anchorCamera(nextZoom: number, anchor?: Point) {
    const view = scroll.current;
    const surface = plane.current;
    if (!view || !surface) return;
    const viewport = view.getBoundingClientRect();
    const origin = surface.getBoundingClientRect();
    const { x, y } = anchor ?? {
      x: viewport.left + view.clientWidth / 2,
      y: viewport.top + view.clientHeight / 2,
    };
    camera.freePan = true;
    camera.x = size.outerWidth + ((x - origin.left) * nextZoom) / zoom - (x - viewport.left);
    camera.y = size.outerHeight + ((y - origin.top) * nextZoom) / zoom - (y - viewport.top);
  }

  function changeZoom(value: number, anchor?: Point) {
    if (gesture.current || spriteGesture.current || pan.current) return;
    if (!value) {
      camera.freePan = false;
      camera.x = camera.y = 0;
      scroll.current?.scrollTo(0, 0);
    } else if (anchor || freePan) {
      anchorCamera(value, anchor);
    }
    camera.zoom = value;
    setPointerCell(undefined);
    redraw((n) => n + 1);
  }

  const zoomFromWheel = useEffectEvent((event: WheelEvent) => {
    if (!event.deltaY || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    setKeyboardTarget(false);
    const next = Math.max(1, Math.min(8, zoom - Math.sign(event.deltaY)));
    if (next !== zoom) changeZoom(next, { x: event.clientX, y: event.clientY });
  });
  useEffect(() => {
    const view = scroll.current;
    if (!view) return;
    const wheel = (event: WheelEvent) => zoomFromWheel(event);
    view.addEventListener("wheel", wheel, { passive: false });
    return () => view.removeEventListener("wheel", wheel);
  }, []);

  function finishPan(pointer: number) {
    if (pan.current?.pointer !== pointer) return;
    // A room switch can unmount the viewport before its last scroll event.
    const view = scroll.current;
    if (editingAvailable && view?.clientWidth) {
      camera.x = view.scrollLeft;
      camera.y = view.scrollTop;
    }
    pan.current = undefined;
    setPanning(false);
  }
  // Keep a spawn target in the visible part of a zoomed room without moving the camera.
  function visibleTile(preferred: Point) {
    function visible(value: number, offset: number, extent: number, count: number) {
      const first = Math.ceil(offset / tile);
      const last = Math.floor((offset + extent) / tile) - 1;
      return Math.max(0, Math.min(count - 1, Math.max(first, Math.min(last, value))));
    }
    return {
      x: visible(preferred.x, camera.x - (freePan ? size.outerWidth : 0), size.width, columns),
      y: visible(preferred.y, camera.y - (freePan ? size.outerHeight : 0), size.height, rows),
    };
  }
  function showKeyboardCell(cell: number) {
    setSidebarCell(undefined);
    rememberCell(cell);
    setKeyboardTarget(true);
    const { x, y } = point(cell);
    const view = scroll.current;
    if (!view) return;
    const left = x * tile + (freePan ? size.outerWidth : 0),
      top = y * tile + (freePan ? size.outerHeight : 0);
    view.scrollTo(
      Math.min(left, Math.max(view.scrollLeft, left + tile - view.clientWidth)),
      Math.min(top, Math.max(view.scrollTop, top + tile - view.clientHeight)),
    );
  }
  function moveSelection(delta: Point) {
    const from = point(keyboardOrigin);
    const x = Math.max(0, Math.min(scene.width - 1, from.x + delta.x));
    const y = Math.max(0, Math.min(scene.height - 1, from.y + delta.y));
    showKeyboardCell(y * scene.width + x);
  }
  const keyboardOrigin = rememberedCell ?? (placeSprite ? pointerCell : undefined) ?? 0;
  const cursorCell = hoverCell;
  const inspectionCell = inspection?.pinnedCell ?? inspection?.markerCell;
  const outlinedCell = keyboardTarget ? rememberedCell : inspectionCell;
  const outlinedPoint = outlinedCell === undefined ? undefined : point(outlinedCell);
  const menuCell = canvasMenu?.cell;
  const menuPoint = menuCell === undefined ? undefined : point(menuCell);
  const infoCell =
    canvasMenu?.cell ??
    inspectionCell ??
    // Moving the pointer must not unmount an action that owns keyboard focus.
    (marqueeMode || cellActionFocused
      ? rememberedCell
      : (cursorCell ?? sidebarCell ?? rememberedCell));
  const inspected = infoCell === undefined ? undefined : point(infoCell);
  const editCell = inspectionCell ?? rememberedCell;
  const editPoint = editCell === infoCell && visibleSprites === actors ? inspected : undefined;
  const cursorPoint = cursorCell === undefined ? undefined : point(cursorCell);
  const overSelection =
    !active &&
    !hand &&
    !panning &&
    !disabled &&
    !keyboardTarget &&
    selectedArea &&
    cursorPoint &&
    selectionContains(selectedArea, cursorPoint.x, cursorPoint.y);
  const selectionCursor = active?.kind === "move" ? "grabbing" : overSelection ? "grab" : undefined;
  const keyboardSpritePoint = (cell: number, center: boolean) => {
    const { x, y } = point(cell);
    const offset = center ? pixelsPerTile / 2 : 0;
    return { x: x * pixelsPerTile + offset, y: y * pixelsPerTile + offset };
  };
  const spriteBox =
    spriteDrag?.kind === "marquee"
      ? spriteMarquee(spriteDrag.start, spriteDrag.end)
      : spriteCorner && rememberedCell !== undefined
        ? keyboardSpriteBox(spriteCorner, keyboardSpritePoint(rememberedCell, true))
        : undefined;
  const highlightedSprites = spriteBox
    ? spriteBoxSelection(
        spriteBox,
        spriteDrag?.kind === "marquee" ? spriteDrag.additive : shiftHeld,
      )
    : new Set(spriteEditing?.selected);
  const actorStyle = (box: TileArea) => ({
    left: box.x * zoom,
    top: box.y * zoom,
    width: box.width * zoom,
    height: box.height * zoom,
  });
  const previewBounds = spritePreview && {
    x: spritePreview.point.x * pixelsPerTile,
    y: spritePreview.point.y * pixelsPerTile,
    width: spritePreview.asset.width,
    height: spritePreview.asset.height,
  };
  const spriteCursor =
    !hand &&
    !disabled &&
    !panning &&
    (spriteDrag?.kind === "move" || spriteDrag?.kind === "move-preview"
      ? "grabbing"
      : spriteHovered
        ? "grab"
        : spriteMode === "select"
          ? "default"
          : undefined);
  const displayedSpritePreview =
    spriteDrag?.kind === "erase" && spriteDrag.erasePreview
      ? undefined
      : spritePreview && spriteDrag?.kind === "move-preview"
        ? { ...spritePreview, point: previewDestination(spriteDrag) }
        : spritePreview;
  const menuSpritePosition =
    canvasMenu &&
    spritePoint({
      clientX: canvasMenu.point.x,
      clientY: canvasMenu.point.y,
    });
  const overPlacedSprite =
    !keyboardTarget &&
    !spritePreview &&
    showActors &&
    cursorPoint &&
    (spriteHovered ||
      actors.some(
        ({ x, y }) => x === cursorPoint.x * pixelsPerTile && y === cursorPoint.y * pixelsPerTile,
      ));
  const spriteFits = selectedSprite && cursorPoint && fitsScene(selectedSprite, cursorPoint, scene);
  const spriteBlocked =
    spriteDrag?.kind === "move-preview" && displayedSpritePreview
      ? !fitsScene(displayedSpritePreview.asset, displayedSpritePreview.point, scene)
      : !!(selectedSprite && cursorPoint && !spriteFits);
  const spriteCandidate =
    !spriteDrag &&
    !overPlacedSprite &&
    spriteFits &&
    (spritePreview?.point.x !== cursorPoint.x || spritePreview.point.y !== cursorPoint.y)
      ? { asset: selectedSprite, point: cursorPoint }
      : undefined;
  const spriteAnchor =
    spriteDrag?.kind === "move-preview"
      ? displayedSpritePreview?.point
      : keyboardTarget || spriteDrag || overPlacedSprite
        ? undefined
        : cursorPoint
          ? spriteFits
            ? cursorPoint
            : undefined
          : spritePreview?.point;
  const exitDetail = inspected
    ? exits
        .filter((link) => containsTile(link.exit, inspected.x, inspected.y))
        .map((link) => `${link.exit.name} → ${link.target.name} · ${link.entrance.name}`)
        .join(", ")
    : "";
  const tilePosition = inspected ? `${inspected.x}, ${inspected.y}` : "";
  const collision = inspectCollision
    ? describeCollision(tilePosition, inspected && collisionAt?.(inspected.x, inspected.y))
    : undefined;
  const previewBrush =
    displayStroke && infoCell !== undefined && displayStroke.cells.has(infoCell)
      ? displayStroke.brush
      : undefined;
  const readout = (
    <div className="cell-readout">
      <span className="cell-readout-row scene-coordinates">
        <span>Tile</span> <span>{tilePosition || "-"}</span>
      </span>
      <output className="cell-readout-row" aria-label="Selection">
        <span>Selection</span>{" "}
        <span>
          {inspectedSelection
            ? paintedCount !== undefined &&
              paintedCount < inspectedSelection.width * inspectedSelection.height
              ? `${paintedCount} cells`
              : `${inspectedSelection.x}, ${inspectedSelection.y} · ${inspectedSelection.width} × ${inspectedSelection.height}`
            : "-"}
        </span>
      </output>
      {collisionEnabled && (
        <small id="collision-inspect-help" hidden>
          Hover or use arrow keys to inspect.
        </small>
      )}
      <output
        aria-label="Exit area"
        className="scene-exit-inspection"
        title={exitDetail || undefined}
      >
        {exitDetail}
      </output>
    </div>
  );
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: The viewport handles pointer actions in its margins. The focusable canvas handles the keyboard equivalents. */}
      <div
        className="blockout-viewport"
        ref={scroll}
        data-panning={panning || undefined}
        data-marquee={(tileMove?.mode === "marquee" && !hand && !disabled) || undefined}
        onContextMenu={(event) => {
          if (
            (event.target as Element).closest(
              "button, input, select, textarea, [contenteditable=true]",
            )
          )
            return;
          event.preventDefault();
          openCanvasMenu({ x: event.clientX, y: event.clientY }, index(event));
        }}
        onAuxClick={(event) => {
          if (event.button === 1) event.preventDefault();
        }}
        onPointerDown={(event) => {
          if (isMacControlClick(event)) return;
          if (
            event.button === 0 &&
            !hand &&
            !disabled &&
            tileMove?.mode === "marquee" &&
            !gesture.current &&
            !pan.current &&
            (event.target === event.currentTarget ||
              event.target === canvas.current ||
              event.target === plane.current)
          ) {
            const start = marqueePoint(event);
            event.preventDefault();
            canvas.current?.focus({ preventScroll: true });
            setKeyboardTarget(false);
            setSelectionAnchor(undefined);
            gesture.current = {
              kind: "marquee",
              pointer: event.pointerId,
              pointerType: event.pointerType,
              start,
              end: start,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
            onStrokeStateChange("active");
            redraw((n) => n + 1);
            return;
          }
          if (event.button !== 1 && !(hand && event.button === 0)) return;
          event.preventDefault();
          if (gesture.current || spriteGesture.current || pan.current) return;
          const view = event.currentTarget;
          if (!freePan) anchorCamera(zoom);
          pan.current = {
            pointer: event.pointerId,
            start: { x: event.clientX, y: event.clientY },
            origin: {
              x: freePan ? view.scrollLeft : camera.x,
              y: freePan ? view.scrollTop : camera.y,
            },
          };
          view.setPointerCapture(event.pointerId);
          setPointerCell(undefined);
          setKeyboardTarget(false);
          setPanning(true);
        }}
        onPointerMove={(event) => {
          const drag = gesture.current;
          if (drag?.kind === "marquee" && drag.pointer === event.pointerId) {
            drag.end = marqueePoint(event);
            redraw((n) => n + 1);
            return;
          }
          const active = pan.current;
          if (active?.pointer !== event.pointerId) return;
          if (!(event.buttons & 5)) {
            finishPan(event.pointerId);
            return;
          }
          event.currentTarget.scrollTo(
            active.origin.x - (event.clientX - active.start.x),
            active.origin.y - (event.clientY - active.start.y),
          );
        }}
        onPointerUp={(event) => {
          const drag = gesture.current;
          if (drag?.kind === "marquee" && drag.pointer === event.pointerId) {
            const end = marqueePoint(event);
            const selected = marqueeSelection(drag.start, end);
            selectArea(selected);
            rememberCell(undefined);
            const x = Math.floor(end.x),
              y = Math.floor(end.y);
            setPointerCell(
              event.pointerType === "mouse" && x >= 0 && y >= 0 && x < columns && y < rows
                ? y * columns + x
                : undefined,
            );
            finishStroke("canceled");
          }
          if (event.button === 1 || hand) finishPan(event.pointerId);
        }}
        onPointerLeave={(event) => {
          if (!entersReadout(event.relatedTarget)) setSidebarCell(undefined);
        }}
        onPointerCancel={(event) => finishPan(event.pointerId)}
        onLostPointerCapture={(event) => {
          if (gesture.current?.kind === "marquee" && gesture.current.pointer === event.pointerId)
            finishStroke("canceled");
          finishPan(event.pointerId);
        }}
        onScroll={(e) => {
          if (!editingAvailable || !e.currentTarget.clientWidth) return;
          camera.x = e.currentTarget.scrollLeft;
          camera.y = e.currentTarget.scrollTop;
          setPointerCell(undefined);
          redraw((n) => n + 1);
        }}
      >
        <div
          className="blockout-plane"
          data-target={target}
          ref={plane}
          style={{
            width,
            height,
            margin: freePan ? `${size.outerHeight}px ${size.outerWidth}px` : undefined,
          }}
        >
          {showArtwork && <SceneImage scene={artwork} content="backdrop" />}
          <canvas
            data-live-proposal={proposalId}
            ref={canvas}
            style={{
              cursor:
                (spriteCursor || undefined) ??
                selectionCursor ??
                (tileMove?.mode === "single" && !hand && !panning ? "default" : undefined),
            }}
            width={Math.min(width, size.width)}
            height={Math.min(height, size.height)}
            aria-label={
              target === "sprites"
                ? "Sprite canvas"
                : target === "blockout"
                  ? "Blockout canvas"
                  : "Artwork canvas"
            }
            aria-describedby={
              [hasKeyboardHelp && "scene-canvas-keys", collisionEnabled && "collision-inspect-help"]
                .filter(Boolean)
                .join(" ") || undefined
            }
            tabIndex={0}
            aria-haspopup="menu"
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible")) showKeyboardCell(keyboardOrigin);
              else if (placeSprite && rememberedCell === undefined && pointerCell !== undefined) {
                // Focus can scroll the viewport and clear the hover before the first arrow key.
                rememberCell(pointerCell);
              }
            }}
            onBlur={() => {
              enterStartedOnCanvas.current = false;
              if (keyboardTarget) {
                setPointerCell(undefined);
                setTilePreviewFor(undefined);
              }
              setKeyboardTarget(false);
            }}
            onKeyDown={(e) => {
              if (gesture.current || spriteGesture.current || pan.current) return;
              if (
                e.key === "Enter" &&
                e.repeat &&
                (spriteEditing || tileMove || shape !== "freehand")
              ) {
                e.preventDefault();
                return;
              }
              if (isContextMenuKey(e)) {
                e.preventDefault();
                const bounds = plane.current?.getBoundingClientRect();
                const viewport = scroll.current?.getBoundingClientRect();
                if (bounds && viewport) {
                  const cell = point(keyboardOrigin);
                  openCanvasMenu(
                    {
                      x: Math.min(
                        viewport.right - 1,
                        Math.max(viewport.left, bounds.left + (cell.x + 0.5) * tile),
                      ),
                      y: Math.min(
                        viewport.bottom - 1,
                        Math.max(viewport.top, bounds.top + (cell.y + 0.5) * tile),
                      ),
                    },
                    keyboardOrigin,
                  );
                }
                return;
              }
              const delta = offsets[e.key];
              if (e.key !== "Shift")
                setTilePreviewFor(manualBrush && delta ? scene.tileLayers : undefined);
              if (hand && delta) {
                e.preventDefault();
                if (!freePan) {
                  anchorCamera(zoom);
                  redraw((n) => n + 1);
                }
                camera.x += delta.x * tile;
                camera.y += delta.y * tile;
                scroll.current?.scrollTo(camera.x, camera.y);
                return;
              }
              if (hand) return;
              if (delta) {
                if ((tileMove || spriteEditing) && (e.altKey || e.ctrlKey || e.metaKey)) return;
                e.preventDefault();
                setInspection(undefined);
                if (
                  spriteEditing?.selected.length &&
                  showActors &&
                  spriteMode &&
                  e.shiftKey &&
                  !disabled &&
                  (spriteMode === "select" ||
                    spriteMode === "marquee" ||
                    spriteMode === "move" ||
                    spriteMode === "place")
                ) {
                  if (
                    spriteEditing.move(spriteEditing.selected, {
                      x: delta.x * pixelsPerTile,
                      y: delta.y * pixelsPerTile,
                    })
                  )
                    moveSelection(delta);
                } else if (
                  spriteEditing &&
                  spritePreview &&
                  e.shiftKey &&
                  !disabled &&
                  (spriteMode === "select" || spriteMode === "move" || spriteMode === "place")
                ) {
                  if (
                    spriteEditing.movePreview({
                      x: spritePreview.point.x + delta.x,
                      y: spritePreview.point.y + delta.y,
                    })
                  )
                    moveSelection(delta);
                } else if (selectedArea && e.shiftKey && !disabled) {
                  if (
                    moveArea(selectedArea, {
                      x: selectedArea.x + delta.x,
                      y: selectedArea.y + delta.y,
                    })
                  )
                    moveSelection(delta);
                } else moveSelection(delta);
              } else if (e.key === "Enter" && spriteMode && !placeSprite && !disabled) {
                e.preventDefault();
                showKeyboardCell(keyboardOrigin);
                const position = keyboardSpritePoint(keyboardOrigin, true);
                if (spriteMode === "marquee") {
                  if (spriteCorner) {
                    selectSpriteBox(keyboardSpriteBox(spriteCorner, position), e.shiftKey);
                    setSpriteCorner(undefined);
                  } else setSpriteCorner(position);
                } else {
                  const box = keyboardSpriteBox(position, position);
                  if (spriteMode === "erase" && previewBounds && areasOverlap(box, previewBounds)) {
                    spriteEditing?.erase([], true);
                  } else {
                    const actorId = showActors ? spritesIn(actors, box).at(-1) : undefined;
                    activateActor(
                      actors.find(({ id }) => id === actorId),
                      e.shiftKey,
                    );
                  }
                }
              } else if (
                e.key === "Enter" &&
                tileMove &&
                !disabled &&
                rememberedCell !== undefined
              ) {
                e.preventDefault();
                showKeyboardCell(rememberedCell);
                if (tileMove.mode === "single") selectCell(rememberedCell);
                else if (anchor === undefined) {
                  setSelectionAnchor({ layerId: tileMove.layerId, cell: rememberedCell });
                  onSelectArea(undefined);
                } else {
                  const box = tileArea(point(anchor), point(rememberedCell));
                  selectArea(selectionIn(box));
                }
              } else if (e.key === "Enter" && !disabled && resolveBrush) {
                e.preventDefault();
                if (!e.repeat) resolveBrush(e.currentTarget);
              } else if (e.key === "Enter" && !disabled && (brush || activateTile)) {
                e.preventDefault();
                // Choosing a tile returns focus here before Enter is released.
                if (e.repeat && !enterStartedOnCanvas.current) return;
                enterStartedOnCanvas.current = true;
                const cell = placeSprite ? (cursorCell ?? rememberedCell) : rememberedCell;
                if (cell === undefined) return;
                showKeyboardCell(cell);
                if (brush && shape !== "freehand" && corner === undefined) setCorner(cell);
                else if (brush) {
                  const start = corner ?? brushStart(cell, e.shiftKey);
                  commitBrush(brushStroke(start, cell, brush), cell);
                  setCorner(undefined);
                } else if (lineStamp) commitStamp(brushStart(cell, e.shiftKey), cell);
                else activate(cell);
              }
            }}
            onPointerDown={(e) => {
              if (isMacControlClick(e) || e.button !== 0) return;
              setTilePreviewFor(undefined);
              suppressSpriteClick.current = false;
              spritePlacementPress.current = undefined;
              setKeyboardTarget(false);
              if (hand || disabled || gesture.current || spriteGesture.current || pan.current)
                return;
              const target = index(e);
              if (target === undefined) return;
              setInspection(undefined);
              const start = spriteEditing && spritePoint(e);
              const actor = start && showActors ? spriteAt(actors, start) : undefined;
              const onPreview = start && previewBounds && spriteContains(previewBounds, start);
              if (
                spriteEditing &&
                spriteMode &&
                start &&
                spriteMode !== "paste" &&
                (spriteMode !== "place" || actor || onPreview)
              ) {
                e.currentTarget.focus({ preventScroll: true });
                rememberCell(target);
                suppressSpriteClick.current = true;
                const selected = actor && spriteEditing.selected.includes(actor.id);
                const base = { pointer: e.pointerId, start, end: start };
                let drag: SpriteGesture;
                if (
                  onPreview &&
                  spritePreview &&
                  (spriteMode === "move" || spriteMode === "place" || spriteMode === "select")
                ) {
                  spriteEditing.select([]);
                  drag = { ...base, kind: "move-preview", origin: spritePreview.point };
                } else if (spriteMode === "erase") {
                  drag = {
                    ...base,
                    kind: "erase",
                    erased: new Set(actor && !onPreview ? [actor.id] : []),
                    erasePreview: !!onPreview,
                  };
                } else if (spriteMode === "marquee" && (!selected || e.shiftKey)) {
                  drag = { ...base, kind: "marquee", additive: e.shiftKey };
                } else {
                  if (!actor || e.shiftKey) {
                    activateActor(actor, e.shiftKey);
                    return;
                  }
                  const ids = selected ? spriteEditing.selected : [actor.id];
                  spriteEditing.select(ids);
                  drag = { ...base, kind: "move", ids };
                }
                spriteGesture.current = drag;
                setSpriteDrag(drag);
                setSpriteCorner(undefined);
                e.currentTarget.setPointerCapture(e.pointerId);
                onStrokeStateChange("active");
                return;
              }
              if (activeSpritePlacement && placeSprite && e.isPrimary) {
                spritePlacementPress.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY };
                e.currentTarget.setPointerCapture(e.pointerId);
              }
              const cell = point(target);
              const inside = selectedArea && selectionContains(selectedArea, cell.x, cell.y);
              if (tileMove?.mode === "marquee" && !inside) return;
              setCorner(undefined);
              setPointerCell(target);
              const dragArea = inside
                ? selectedArea
                : tileMove?.mode === "single"
                  ? paintedCell(target)
                  : undefined;
              if (tileMove?.mode === "single" && !dragArea) {
                selectCell(target, true);
                return;
              }
              rememberCell(target);
              const pointer = { pointer: e.pointerId, pointerType: e.pointerType, last: target };
              if (tileMove) {
                setSelectionAnchor(undefined);
                if (dragArea) {
                  gesture.current = {
                    ...pointer,
                    kind: "move",
                    start: target,
                    area: dragArea,
                  };
                } else gesture.current = { ...pointer, kind: "select", start: target };
              } else if (brush) {
                const start = brushStart(target, e.shiftKey);
                gesture.current = {
                  ...pointer,
                  kind: "stroke",
                  start,
                  terrain: terrainBrush,
                  stroke: brushStroke(start, target, brush),
                };
              } else if (stamp?.drag) {
                const stroke = {
                  ...pointer,
                  kind: "stamp" as const,
                  start: brushStart(target, e.shiftKey),
                  positions: new Map<number, Point>(),
                };
                stampPositions(stroke.start, target, stroke.start, stroke.positions);
                gesture.current = stroke;
              } else return;
              e.currentTarget.setPointerCapture(e.pointerId);
              onStrokeStateChange("active");
              redraw((n) => n + 1);
            }}
            onPointerMove={(e) => {
              if (pan.current || (e.pointerType === "touch" && !e.buttons)) return;
              setTilePreviewFor(manualBrush && !e.buttons ? scene.tileLayers : undefined);
              trackSpritePlacementPress(e);
              setShiftHeld(e.shiftKey);
              const target = index(e);
              setSidebarCell(undefined);
              setPointerCell(target);
              setKeyboardTarget(false);
              if (
                spriteEditing &&
                spriteMode &&
                !hand &&
                !disabled &&
                target !== undefined &&
                spriteMode !== "paste" &&
                spriteMode !== "erase"
              ) {
                const position = spritePoint(e);
                const actor = showActors ? spriteAt(actors, position) : undefined;
                setSpriteHovered(
                  spriteMode === "marquee"
                    ? !!actor && spriteEditing.selected.includes(actor.id)
                    : !!actor || (!!previewBounds && spriteContains(previewBounds, position)),
                );
              } else setSpriteHovered(false);
              const drag = spriteGesture.current;
              if (drag?.pointer === e.pointerId) {
                const next = extendSpriteGesture(drag, spritePoint(e));
                spriteGesture.current = next;
                setSpriteDrag(next);
                return;
              }
              const active = gesture.current;
              if (
                active?.pointer !== e.pointerId ||
                active.kind === "marquee" ||
                target === undefined ||
                target === active.last
              )
                return;
              extend(active, target);
              redraw((n) => n + 1);
            }}
            onPointerLeave={(e) => {
              if (
                e.pointerType === "mouse" &&
                !e.buttons &&
                !keyboardTarget &&
                inspectionCell === undefined &&
                !canvasMenu &&
                e.relatedTarget instanceof Node &&
                (entersReadout(e.relatedTarget) || scroll.current?.contains(e.relatedTarget))
              ) {
                setSidebarCell(pointerCell);
              }
              setSpriteHovered(false);
              if (!keyboardTarget) setTilePreviewFor(undefined);
              setPointerCell(undefined);
            }}
            onPointerUp={(e) => {
              const target = index(e);
              if (spritePlacementPress.current?.pointer === e.pointerId) {
                trackSpritePlacementPress(e);
                spritePlacementPress.current = undefined;
              }
              const drag = spriteGesture.current;
              if (drag?.pointer === e.pointerId) {
                const ended = extendSpriteGesture(drag, spritePoint(e));
                let committed = false;
                if (ended.kind === "move") {
                  if (target !== undefined)
                    committed =
                      spriteEditing?.move(ended.ids, spriteDelta(ended.start, ended.end)) ?? false;
                } else if (ended.kind === "move-preview") {
                  if (target !== undefined)
                    committed = spriteEditing?.movePreview(previewDestination(ended)) ?? false;
                } else if (ended.kind === "marquee") {
                  selectSpriteBox(spriteMarquee(ended.start, ended.end), ended.additive);
                } else {
                  committed = spriteEditing?.erase([...ended.erased], ended.erasePreview) ?? false;
                }
                finishSpriteGesture(committed);
                return;
              }
              const active = gesture.current;
              const releasingStamp = active?.kind === "stamp" && active.pointer === e.pointerId;
              setPointerCell(e.pointerType === "mouse" && !releasingStamp ? target : undefined);
              if (active?.pointer !== e.pointerId || active.kind === "marquee") return;
              if (target !== undefined) extend(active, target);
              rememberCell(active.last);
              if (active.kind === "select") {
                if (target !== undefined) selectArea(tileArea(point(active.start), point(target)));
                finishStroke("canceled");
              } else if (active.kind === "move") {
                if (tileMove?.mode === "single" && target === active.start) selectCell(target);
                const moved =
                  target !== undefined &&
                  target !== active.start &&
                  moveArea(active.area, moveDestination(active, target));
                finishStroke(moved ? "committed" : "canceled");
              } else if (active.kind === "stamp") {
                const applied =
                  stamp?.drag && commitStamp(active.start, active.last, active.positions);
                finishStroke(applied ? "committed" : "canceled");
              } else if ("terrain" in active.stroke && target === undefined)
                finishStroke("canceled");
              else finishStroke(commitBrush(active.stroke, active.last) ? "committed" : "canceled");
            }}
            onPointerCancel={(e) => {
              cancelSpritePlacementPress(e.pointerId);
              if (spriteGesture.current?.pointer === e.pointerId) finishSpriteGesture();
              if (gesture.current?.pointer !== e.pointerId) return;
              setPointerCell(undefined);
              finishStroke("canceled");
            }}
            onLostPointerCapture={(e) => {
              cancelSpritePlacementPress(e.pointerId);
              if (spriteGesture.current?.pointer === e.pointerId) finishSpriteGesture();
              if (gesture.current?.pointer !== e.pointerId) return;
              setPointerCell(undefined);
              finishStroke("canceled");
            }}
            onClick={(e) => {
              if (suppressSpriteClick.current) {
                suppressSpriteClick.current = false;
                return;
              }
              if (
                isMacControlClick(e) ||
                hand ||
                disabled ||
                (!activateTile && !resolveBrush) ||
                pan.current ||
                stamp?.drag
              )
                return;
              const cell = index(e);
              if (cell === undefined) return;
              if (resolveBrush) {
                resolveBrush(e.currentTarget);
                return;
              }
              if (placeSprite) rememberCell(cell);
              activate(cell);
            }}
          />
          <div className="scene-selection-layer" aria-hidden="true">
            <canvas
              ref={selectionCanvas}
              width={Math.min(width, size.width)}
              height={Math.min(height, size.height)}
            />
          </div>
          {(overlay.actors.length > 0 ||
            overlay.blockout.elements.length > 0 ||
            overlay.entrances.length > 0 ||
            overlay.exits.length > 0) && (
            <div className="blockout-overlays" aria-hidden="true">
              <SceneImage scene={overlay} content="overlay" showTerrain={false} />
            </div>
          )}
          {spriteEditing && showActors && (
            <div className="scene-selection-layer scene-sprite-selection-layer" aria-hidden="true">
              {spriteBox && <span className="scene-marquee" style={actorStyle(spriteBox)} />}
              {visibleSprites
                .filter(({ id }) => highlightedSprites.has(id))
                .map((actor) => (
                  <span
                    className="scene-actor-selection"
                    key={actor.id}
                    data-actor-id={actor.id}
                    data-invalid={!movingSpritesFit || undefined}
                    style={actorStyle(actor)}
                  />
                ))}
              {pastedActors.map((actor) => (
                <img
                  key={actor.id}
                  className="scene-sprite-image scene-sprite-candidate"
                  data-invalid={!pasteValid || undefined}
                  alt=""
                  src={artworkImage("sprite", actor.sprite)}
                  style={actorStyle(actor)}
                />
              ))}
            </div>
          )}
          {target === "sprites" && (
            <div aria-live="polite">
              {[
                { sprite: displayedSpritePreview, kind: "preview" },
                { sprite: spriteCandidate, kind: "candidate" },
              ].map(
                ({ sprite, kind }) =>
                  sprite && (
                    <img
                      key={kind}
                      className={`scene-sprite-image scene-sprite-${kind}`}
                      src={artworkImage("sprite", sprite.asset.id)}
                      alt={
                        kind === "preview"
                          ? `Sprite preview at (${sprite.point.x * pixelsPerTile}, ${sprite.point.y * pixelsPerTile}) px`
                          : ""
                      }
                      style={{
                        left: sprite.point.x * tile,
                        top: sprite.point.y * tile,
                        width: sprite.asset.width * zoom,
                        height: sprite.asset.height * zoom,
                      }}
                    />
                  ),
              )}
            </div>
          )}
          {spriteAnchor && (
            <span
              className="scene-sprite-anchor"
              aria-hidden="true"
              style={{
                left: spriteAnchor.x * tile,
                top: spriteAnchor.y * tile,
                width: tile,
                height: tile,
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
          {marquee && (
            <span
              className="scene-marquee"
              aria-hidden="true"
              style={{
                left: Math.min(marquee.start.x, marquee.end.x) * tile,
                top: Math.min(marquee.start.y, marquee.end.y) * tile,
                width: Math.abs(marquee.end.x - marquee.start.x) * tile,
                height: Math.abs(marquee.end.y - marquee.start.y) * tile,
              }}
            />
          )}
          {outlinedPoint && !marquee && (
            <span
              className={keyboardTarget ? "scene-cell-outline keyboard" : "scene-cell-outline"}
              aria-hidden="true"
              style={{
                left: outlinedPoint.x * tile,
                top: outlinedPoint.y * tile,
                width: tile,
                height: tile,
                borderColor:
                  spriteBlocked && cursorCell === outlinedCell ? terrainColors.blocked : undefined,
              }}
            />
          )}
          {size.width > 0 && markerGrid?.(draftCollision, visibleTile)}
          {gbcFrame && viewbar && (
            <GbcViewportGuide
              origin={gbcFrame}
              readoutHost={viewbar}
              zoom={zoom}
              columns={columns}
              rows={rows}
              peak={gbcPeak}
              changeOrigin={changeGbcOrigin}
            />
          )}
        </div>
      </div>
      {canvasMenu && editingAvailable && (
        <ContextMenu
          label="Scene canvas actions"
          target={canvasMenu}
          close={() => setCanvasMenu(undefined)}
        >
          {menuPoint &&
            menuCell !== undefined &&
            target !== "sprites" &&
            tileMenu(menuPoint, chooseMenuAction, canvasMenu.trigger, () => {
              revealCellInfo();
              setInspection((previous) => ({ ...previous, pinnedCell: menuCell }));
            })}
          {menuPoint &&
            menuSpritePosition &&
            spriteEditing?.menu(
              menuPoint,
              showActors ? spriteAt(actors, menuSpritePosition) : undefined,
              chooseMenuAction,
              !!previewBounds && spriteContains(previewBounds, menuSpritePosition),
            )}
          {menuPoint && activeSpritePlacement && (
            <ContextMenuItem
              disabled={disabled || !selectedSprite || !fitsScene(selectedSprite, menuPoint, scene)}
              choose={() =>
                chooseMenuAction(() => {
                  rememberCell(menuCell);
                  stageSprite?.(menuPoint);
                })
              }
            >
              <Stamp size={14} aria-hidden="true" />
              Stage sprite here
            </ContextMenuItem>
          )}
          {(!menuPoint || target === "sprites") && (
            <>
              <ContextMenuItem choose={() => chooseMenuAction(toggleGrid)}>
                <Grid2X2 size={14} aria-hidden="true" />
                {grid ? "Hide tile grid" : "Show tile grid"}
              </ContextMenuItem>
              <ContextMenuItem choose={() => chooseMenuAction(() => changeZoom(0))}>
                <Maximize size={14} aria-hidden="true" />
                Fit scene
              </ContextMenuItem>
            </>
          )}
        </ContextMenu>
      )}
      <div className="scene-viewbar" ref={setViewbar}>
        <div className="scene-view-controls">
          <Toolbar label="Scene zoom">
            <ViewportZoom
              label="Scene view controls"
              fitLabel="Fit scene"
              percent={zoom * 100}
              zoomOut={zoom > 1 ? () => changeZoom(zoom - 1) : undefined}
              zoomIn={zoom < 8 ? () => changeZoom(zoom + 1) : undefined}
              fit={() => changeZoom(0)}
            />
          </Toolbar>
          {viewMenu}
        </div>
        {spriteBlocked || previewError ? (
          <small role="status">{spriteBlocked ? "Sprite won’t fit" : previewError}</small>
        ) : (
          <div className="scene-view-context">
            {collisionEnabled && collision?.caption && !markerGrid && (
              <span
                className="scene-collision-context"
                aria-live={keyboardTarget ? "polite" : "off"}
                title={collision.detail}
              >
                {collision.caption}
              </span>
            )}
            {toolContext && (
              <span
                className="scene-tool-context"
                role={markerGrid ? "status" : undefined}
                title={toolContext}
              >
                {toolContext}
              </span>
            )}
          </div>
        )}
      </div>
      {cellInfoHost &&
        createPortal(
          <Disclosure
            ref={cellInfo}
            label="Cell info"
            onClickCapture={(event) => {
              // Opening a dialog moves focus before the canvas receives pointerleave.
              // Drop the previous hover now so the launcher stays mounted for return.
              if (
                event.target instanceof Element &&
                event.target.closest('button[aria-haspopup="dialog"]')
              ) {
                setPointerCell(undefined);
                setSidebarCell(undefined);
              }
            }}
            onFocus={(event) => setCellActionFocused(event.target instanceof HTMLButtonElement)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setCellActionFocused(false);
            }}
            onToggle={(event) => {
              if (event.currentTarget.open || inspection?.pinnedCell === undefined) return;
              const markerCell = inspection.markerCell;
              setInspection(markerCell === undefined ? undefined : { markerCell });
            }}
          >
            {editPoint && cellActions(editPoint)}
            {readout}
            <CellContents
              scene={previewActors === actors ? preview : { ...preview, actors: previewActors }}
              cell={inspected}
              editMarker={!proposalId && infoCell === editCell ? editMarker : undefined}
              disabled={disabled}
              previewTerrain={
                previewBrush?.target === "blockout" ? previewBrush.terrain : undefined
              }
              previewArtwork={previewBrush?.target === "tileLayers" ? previewBrush : undefined}
              collision={collision}
            />
          </Disclosure>,
          cellInfoHost,
        )}
    </>
  );
}
