import { blockoutFrame, terrainFrame } from "../proposal-frame.js";
import { ProposalReview } from "./proposal-review.js";
import { Toolbar } from "./ui/toolbar.js";
import { brushSizes, type BrushSize } from "../brush-footprint.js";
import { pixelsPerTile } from "../project-constants.js";
import { checkSpawnTile } from "../playtest-spawn.js";
import type { SceneCollision } from "../terrain-collision.js";
import { PlatformerChecks } from "./platformer-checks.js";
import { ToastRegion } from "./ui/toast-region.js";
import { SceneSelectionToolbar } from "./scene-selection-toolbar.js";
import { Fieldset } from "./ui/fields.js";
import { PopoverChoice } from "./ui/popover-choice.js";
import {
  CommandPopover,
  ControlLabel,
  Button,
  ActionButton,
  DisclosureSurface,
  InspectorHeading,
  SegmentedChoice,
} from "./ui/controls.js";
import { SettingsPlayActions } from "./ui/settings-play-actions.js";
import { useDialogTrigger } from "./ui/use-dialog-trigger.js";
import { SettingsDialog } from "./world-settings-dialog.js";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Info,
  Move,
  MousePointer2,
  SquareDashedMousePointer,
  PanelRight,
  PanelRightClose,
  PaintBucket,
  Paintbrush,
  PencilLine,
  Pipette,
  Pencil,
  RectangleHorizontal,
  Redo2,
  Save,
  SquareDashed,
  Undo2,
} from "lucide-react";
import {
  loadArtworkAssets,
  type ActorHistoryEdit,
  type ActorGeometryEdit,
  type ArtworkAsset,
} from "../artwork-model.js";
import { offsetSprites, pasteSprites, spritesFit, type SpriteTool } from "../sprite-editing.js";
import { createTerrainPreview } from "../terrain-brush.js";
import {
  createTerrainEdit,
  SceneEditLifecycle,
  type StrokeState,
} from "../scene-edit-lifecycle.js";
import { fitsScene } from "../artwork-preview.js";
import type { CollisionOverrideBrush } from "../blockout-paint.js";
import {
  elementKinds,
  isKeyOf,
  sceneTypes,
  type BlockoutElementEdit,
  terrainKinds,
  type TerrainKind,
} from "../blockout-model.js";
import { createPortal } from "react-dom";
import { SaveStatus } from "./save-status.js";
import { sceneConnections } from "../connections.js";
import { terrainColors } from "../terrain-rendering.js";
import { sceneModes, type SceneMode } from "../editor-route.js";
import { estimateGbcSprites, gbcCameraBounds, gbcSpriteLimits } from "../gbc-diagnostics.js";
import {
  applySelectionCommand,
  selectionShortcuts,
  type SelectionCommand,
  type SelectionTarget,
} from "../selection-command.js";
import {
  randomArtworkPattern,
  type RandomArtworkChoice,
  type RandomArtworkPattern,
} from "../artwork-random.js";
import { tiledStampPattern, terrainTarget, type ScenePattern } from "../scene-area.js";
import {
  paintedSelection,
  selectionParts,
  areasOverlap,
  containsTile,
  tileArea,
  type TileArea,
  type TileSelection,
} from "../grid-geometry.js";
import type { HistoryDirection, Point, Scene, SceneLayer, Workspace } from "../model.js";
import { playsDraft } from "./play-inputs.js";
import { capturePlaytest, type PlaytestRecording, type PlaytestSnapshot } from "../playtest.js";
import { downloadScene, sceneExportFormats, type SceneExportFormat } from "../scene-export.js";
import { ActorInspector, finishActorPosition } from "./actor-inspector.js";
import { ArtworkLayers, ArtworkTiles, ProjectSprites } from "./artwork-inspector.js";
import { CellActions, cellMarkers } from "./cell-info.js";
import { ResizeRoom } from "./resize-room.js";
import { TilesetUpdateDialog, type TilesetUpdatePack } from "./tileset-update.js";
import { ManageImports } from "./manage-imports.js";
import { ArtworkImport } from "./artwork-import.js";
import { CollisionOverridePicker, overrideLabels } from "./collision-override-picker.js";
import {
  BlockoutElements,
  ElementDialog,
  MarkerPlacementGrid,
  type MarkerDraft,
} from "./blockout-elements.js";
import { GbcViewportControl } from "./gbc-viewport-control.js";
import { SceneHeaderNavigation } from "./scene-header-navigation.js";
import { ScenePlaytest, type PlaytestSession } from "./scene-playtest.js";
import { SceneTileMenu } from "./scene-tile-menu.js";
import type { CanvasProposal } from "./live-project.js";
import { type CanvasStroke, SceneViewport } from "./scene-viewport.js";
import { TooltipButton } from "./tooltip-button.js";
import { useTouchButtonAction } from "./touch-button-action.js";
import { ConflictReview } from "./conflict-review.js";
import {
  ActorHistoryConflict,
  importSceneArtwork,
  deleteSceneArtwork,
  readProjectSnapshot,
  reviewLatestScene,
  RevisionConflict,
  SceneLayerConflict,
  resizeScene,
  saveActorGeometry,
  saveActorCanvas,
  saveSceneActorEdit,
  saveSceneLayer,
  saveCombinedMove,
  resolveBlockout,
  type BlockoutReview,
  type ResolutionSide,
  type ArtworkImportRequest,
} from "./world-service.js";

type CanvasTool = "paint" | "erase" | "sample" | "select" | "marquee";

const sceneReferences = [
  { mode: "blockout", key: "blockout", label: "Blockout" },
  { mode: "tileLayers", key: "artwork", label: "Artwork" },
  { mode: "sprites", key: "actors", label: "Actors" },
] as const;

const brushTool = { id: "paint", name: "Brush", shortcut: "B", Icon: Paintbrush } as const;
const paintTools = [
  { id: "sample", name: "Eyedropper", shortcut: "I", Icon: Pipette },
  brushTool,
  { id: "erase", name: "Eraser", shortcut: "E", Icon: Eraser },
] as const;
const selectTool = {
  id: "select",
  name: "Select / move",
  shortcut: "V",
  Icon: MousePointer2,
} as const;
const marqueeTool = {
  id: "marquee",
  name: "Marquee",
  shortcut: "M",
  Icon: SquareDashedMousePointer,
} as const;
const blockoutTools = [
  { ...selectTool, hint: "Click a painted cell or drag it to move." },
  { ...marqueeTool, hint: "Enclose painted cells, then drag them to move." },
  ...paintTools,
] as const;
const artworkTools = [
  { ...selectTool, hint: "Drag to select tiles, then drag inside to move." },
  { ...marqueeTool, hint: "Enclose whole tiles, including empty cells." },
  ...paintTools,
] as const;
function toolLabels({ name, shortcut, hint }: { name: string; shortcut: string; hint?: string }) {
  return {
    label: name,
    "aria-keyshortcuts": shortcut,
    "aria-description": hint,
    tooltip: `${name} (${shortcut})${hint ? " · " + hint : ""}`,
  };
}

const areaTools = [
  { id: "freehand", name: "Freehand", Icon: PencilLine },
  { id: "rectangle", name: "Rectangle", shortcut: "R", Icon: RectangleHorizontal },
  { id: "fill", name: "Contiguous fill", shortcut: "G", Icon: PaintBucket },
  { id: "selection", name: "Fill selection", Icon: SquareDashed },
] as const;

type SceneSaveTarget = "blockout" | "artwork" | "placement" | "sprites" | "scene type";

export function SceneDesk({
  workspace,
  sceneId,
  target,
  activeStroke,
  proposal,
  acknowledged,
  setTarget,
  heading,
  editingAvailable,
  back,
  saving,
  setSaving,
  saveStatusHost,
  changed,
  onDraftDetached,
  openScene,
  renameScene,
  detachedDrafts,
  playSession,
  finishSpawnPlacement,
  setPlaySnapshot,
  openPlaytestRoutes,
  editObject,
}: {
  workspace: Workspace;
  sceneId: string;
  target: SceneMode;
  activeStroke: RefObject<boolean>;
  proposal?: CanvasProposal;
  acknowledged?: string;
  setTarget: (target: SceneMode) => void;
  heading?: Ref<HTMLHeadingElement>;
  editingAvailable: boolean;
  back: () => void;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  saveStatusHost: HTMLElement | null;
  changed: () => void;
  onDraftDetached: () => void;
  openScene: (id: string, mode?: SceneMode) => void;
  renameScene: (trigger: HTMLButtonElement) => void;
  detachedDrafts: ReactNode;
  playSession?: PlaytestSession;
  finishSpawnPlacement?: (cancel?: boolean) => void;
  setPlaySnapshot: (snapshot?: PlaytestSnapshot) => void;
  openPlaytestRoutes: (trigger: HTMLButtonElement) => void;
  editObject: (kind: "artwork" | "exit" | "entrance", id: string, trigger: HTMLElement) => void;
}) {
  const playSnapshot = playSession?.snapshot;
  const buttonAction = useTouchButtonAction();
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const inspectorId = useId();
  const canvasPanelId = useId();
  const [inspectorScope, setInspectorScope] = useState<"editing" | "details">("editing");
  const [saveFailures, setSaveFailures] = useState<SceneSaveTarget[]>([]);
  const [saveTarget, setSaveTarget] = useState<SceneSaveTarget>();
  const [sceneTypeError, setSceneTypeError] = useState("");
  const sceneTypeField = useRef<HTMLButtonElement | HTMLSelectElement>(null);
  const restoreSceneTypeFocus = useRef(false);
  useLayoutEffect(() => {
    if (saving || !restoreSceneTypeFocus.current) return;
    restoreSceneTypeFocus.current = false;
    if (document.activeElement === document.body) {
      sceneTypeField.current?.focus({ preventScroll: true });
    }
  }, [saving]);
  const exportPickerId = useId();
  const exportMenu = useRef<HTMLFieldSetElement>(null);
  const exportTrigger = useRef<HTMLButtonElement>(null);
  function updateSaveFailure(name: SceneSaveTarget, failed: boolean) {
    if (failed) setReceipt(undefined);
    setSaveFailures((previous) => {
      const others = previous.filter((target) => target !== name);
      return failed ? [...others, name] : others;
    });
  }

  const doc = workspace.documentFor(sceneId);
  // A receipt belongs only to the working version that completed this save.
  const [receipt, setReceipt] = useState<{ scene: Scene; label: string }>();
  function confirmSave(label: string) {
    setReceipt(doc.hasUnresolvedEdits ? { scene: doc.scene, label } : undefined);
  }
  const previewCamera = useMemo(() => (proposal ? { x: 0, y: 0, zoom: 0 } : undefined), [proposal]);
  const project = workspace.snapshot.project;
  const sceneExits = useMemo(
    () => sceneConnections(project).filter((link) => link.source.id === sceneId),
    [project, sceneId],
  );
  const playButton = useRef<HTMLButtonElement>(null);
  const entrancePickerId = useId();
  const terrainHelpId = useId();
  const entranceButton = useRef<HTMLButtonElement>(null);
  const entrancePicker = useRef<HTMLFieldSetElement>(null);
  const previousPlay = useRef<PlaytestSnapshot>(undefined);
  useLayoutEffect(() => {
    const finished = previousPlay.current;
    previousPlay.current = playSnapshot;
    if (!playSnapshot && finished && !finishSpawnPlacement) {
      const trigger = finished.entranceId ? entranceButton.current : playButton.current;
      (trigger ?? playButton.current)?.focus({ preventScroll: true });
    }
  }, [playSnapshot, finishSpawnPlacement]);
  const [gameplay, setGameplay] = useState(false);
  const gameplayTrigger = useDialogTrigger(gameplay);
  const [playRecording, setPlayRecording] = useState<PlaytestRecording>();
  const [terrain, setTerrain] = useState<TerrainKind>("blocked");
  const [cellInfoHost, setCellInfoHost] = useState<HTMLElement | null>(null);
  const cancelCanvasInteraction = useRef<() => boolean>(null);
  const cancelSheetSelection = useRef<() => boolean>(null);
  const resizeTrigger = useRef<HTMLElement>(null);
  const [resizeOpen, setResizeOpen] = useState(false);
  const [grid, setGrid] = useState(true);
  const [hand, setHand] = useState(false);
  const [topVisible, setTopVisible] = useState(false);
  const [terrainTool, setTerrainTool] = useState<CanvasTool>("paint");
  const [brushSize, setBrushSize] = useState<BrushSize>("1");
  const [shape, setShape] = useState<"freehand" | "rectangle" | "fill" | "selection">("freehand");
  const [pattern, setPattern] = useState<ScenePattern>();
  const [randomChoices, setRandomChoices] = useState<readonly RandomArtworkChoice[]>();
  const [pasting, setPasting] = useState(false);
  const [rememberedByMode, setRememberedByMode] = useState<Partial<Record<SceneMode, number>>>({});
  const rememberedCell = rememberedByMode[target];
  function rememberCell(cell: number | undefined) {
    setRememberedByMode((previous) =>
      previous[target] === cell ? previous : { ...previous, [target]: cell },
    );
  }
  const [markerDraft, setMarkerDraft] = useState<MarkerDraft>();
  const [pickingManualMarker, setPickingMarker] = useState(false);
  const [spawnIssue, setSpawnIssue] = useState("");
  const pickingMarker = pickingManualMarker || !!finishSpawnPlacement;
  const markerStart = (finishSpawnPlacement &&
    doc.scene.blockout.elements.find(({ kind }) => kind === "player-spawn")) ??
    markerDraft?.area ?? {
      x: (rememberedCell ?? 0) % doc.scene.width,
      y: Math.floor((rememberedCell ?? 0) / doc.scene.width),
      width: 1,
      height: 1,
    };

  const addMarkerButton = useRef<HTMLButtonElement>(null);
  const markerTrigger = useRef<HTMLElement | null>(null);
  const restoreMarkerFocus = useRef(false);
  useLayoutEffect(() => {
    if (!restoreMarkerFocus.current || markerDraft || pickingMarker) return;
    restoreMarkerFocus.current = false;
    const trigger = markerTrigger.current;
    (trigger?.isConnected ? trigger : (addMarkerButton.current ?? cellInfoHost))?.focus({
      preventScroll: true,
    });
  }, [markerDraft, pickingMarker, cellInfoHost]);
  function openMarker(id: string, trigger: HTMLElement) {
    const element = doc.scene.blockout.elements.find((item) => item.id === id);
    if (!element) return;
    markerTrigger.current = trigger;
    const { kind, label, x, y, width, height } = element;
    setMarkerDraft({ id, kind, label: label ?? "", area: { x, y, width, height } });
  }
  function chooseMarkerArea(area: TileArea, collision?: SceneCollision) {
    if (finishSpawnPlacement) {
      if (!collision) {
        setSpawnIssue("Choose a playable scene type before placing a player spawn.");
        return;
      }
      const { width, height } = doc.scene;
      const { position, blocker } = checkSpawnTile(
        area,
        collision,
        width,
        height,
        project.settings?.footprint,
      );
      if (!position) {
        if (!blocker) setSpawnIssue("Keep the whole player footprint inside the room.");
        else {
          const { x, y, cell } = blocker;
          const reason = cell.override
            ? "Collision override"
            : (cell.actor?.name ?? "Solid ground");
          setSpawnIssue(`Blocked at (${x}, ${y}) · ${reason}`);
        }
        return;
      }
      try {
        if (!editBlockoutElement({ op: "place", kind: "player-spawn", area })) {
          setSpawnIssue("Finish the current edit before placing the player spawn.");
          return;
        }
      } catch (error) {
        setSpawnIssue((error as Error).message);
        return;
      }
      finishSpawnPlacement();
      setSpawnIssue("");
      markerTrigger.current = playButton.current;
      closeMarkerEditor();
      return;
    }
    setPickingMarker(false);
    setMarkerDraft(
      markerDraft
        ? { ...markerDraft, area }
        : {
            kind: area.width > 1 || area.height > 1 ? "section" : "player-spawn",
            label: "",
            area,
          },
    );
  }
  function closeMarkerEditor() {
    restoreMarkerFocus.current = true;
    setMarkerDraft(undefined);
    setPickingMarker(false);
  }
  function cancelMarkerPick() {
    if (finishSpawnPlacement) {
      setSpawnIssue("");
      finishSpawnPlacement(true);
    } else if (markerDraft) setPickingMarker(false);
    else closeMarkerEditor();
  }
  function dismissPlacementOutside(target: EventTarget) {
    if (
      pickingMarker &&
      target instanceof Element &&
      !target.closest(".marker-placement-grid") &&
      !addMarkerButton.current?.contains(target)
    ) {
      setPickingMarker(false);
      setSpawnIssue("");
      finishSpawnPlacement?.();
    }
  }
  const [overrideBrush, setOverrideBrush] = useState<CollisionOverrideBrush>();
  const [references, setReferences] = useState({
    blockout: { blockout: true, artwork: false, actors: false, collision: false },
    tileLayers: { blockout: true, artwork: true, actors: false, collision: false },
    sprites: { blockout: true, artwork: true, actors: true, collision: false },
  });
  const viewMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function dismissOutside(event: Event) {
      const menu = viewMenu.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target))
        menu.open = false;
    }
    function dismissOnEscape(event: KeyboardEvent) {
      const menu = viewMenu.current;
      if (event.key !== "Escape" || !menu?.open) return;
      event.preventDefault();
      event.stopPropagation();
      menu.open = false;
      menu.querySelector("summary")?.focus();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("focusin", dismissOutside, true);
    // WebKit may leave focus on the page after a pointer activates a View button.
    document.addEventListener("keydown", dismissOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("focusin", dismissOutside, true);
      document.removeEventListener("keydown", dismissOnEscape, true);
    };
  }, []);
  const view = references[target];
  function setReference(reference: keyof typeof view, visible: boolean) {
    setReferences((current) => ({
      ...current,
      [target]: { ...current[target], [reference]: visible },
    }));
  }
  const [showGbcViewport, setShowGbcViewport] = useState(false);
  const [showPeak, setShowPeak] = useState(false);
  const [, redrawGbcCamera] = useState(0);
  const gbcOrigin = workspace.gbcCameras.get(sceneId) ?? { x: 0, y: 0 };
  const gbcBounds = gbcCameraBounds(doc.scene);
  const gbcCamera = {
    x: Math.min(gbcOrigin.x, gbcBounds.x),
    y: Math.min(gbcOrigin.y, gbcBounds.y),
  };
  function changeGbcOrigin(origin: Point) {
    const x = Math.max(0, Math.min(origin.x, gbcBounds.x));
    const y = Math.max(0, Math.min(origin.y, gbcBounds.y));
    if (x === gbcCamera.x && y === gbcCamera.y) return;
    workspace.gbcCameras.set(sceneId, { x, y });
    redrawGbcCamera((revision) => revision + 1);
  }
  const gbcActors = doc.scene.actors;
  const gbcEstimate = useMemo(
    () => estimateGbcSprites(gbcActors, { x: gbcCamera.x, y: gbcCamera.y }),
    [gbcActors, gbcCamera.x, gbcCamera.y],
  );
  const overScanlineBudget = gbcEstimate.peak > gbcSpriteLimits.perScanline;
  if (showPeak && !overScanlineBudget) setShowPeak(false);
  const highlightPeak = showPeak && overScanlineBudget;
  const canEditOverrides = doc.scene.blockout.profile !== "logo";
  const override = canEditOverrides ? overrideBrush : undefined;
  const [includeTerrain, setIncludeTerrain] = useState(false);
  const [artworkTool, setArtworkTool] = useState<CanvasTool>("paint");
  const [tileRequest, setTileRequest] = useState<HTMLCanvasElement>();
  const [toolFeedback, setToolFeedback] = useState("");
  const [error, setError] = useState("");

  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState<SceneExportFormat>();
  const [conflicts, setConflicts] = useState<Partial<Record<SceneLayer, Scene>>>({});
  function rememberConflict(layer: SceneLayer, saved?: Scene, paired = false) {
    setConflicts((previous) =>
      paired ? { blockout: saved, tileLayers: saved } : { ...previous, [layer]: saved },
    );
  }
  const catalogKey = workspace.snapshot.artworkCatalogKey ?? "";
  const loadedCatalog = useRef<string | undefined>(undefined);
  const [assets, setAssets] = useState<ArtworkAsset[]>();
  const [importedAssets, setImportedAssets] = useState<ArtworkAsset[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const manageTrigger = useDialogTrigger(manageOpen);
  const [updatePack, setUpdatePack] = useState<TilesetUpdatePack>();
  const updateTrigger = useDialogTrigger(!!updatePack);
  const importFallback = useRef<HTMLButtonElement>(null);
  const importTrigger = useDialogTrigger(importOpen, importFallback);
  const [importNotice, setImportNotice] = useState<{
    scene: Scene;
    target: SceneMode;
    revision: string;
    message: string;
  }>();
  const clearImportNotice = importNotice && (() => setImportNotice(undefined));
  // Route changes and Live updates can arrive without an input event on the desk.
  if (
    importNotice &&
    (importNotice.scene !== doc.scene ||
      importNotice.target !== target ||
      importNotice.revision !== workspace.snapshot.revision ||
      proposal)
  ) {
    setImportNotice(undefined);
  }
  // Retire the displayed count on suspension. An upload that finishes later
  // while the desk is hidden still gets its first announcement on return.
  useLayoutEffect(() => {
    if (!editingAvailable) setImportNotice(undefined);
  }, [editingAvailable]);
  useEffect(() => {
    if (!importNotice || !editingAvailable) return;
    const timer = window.setTimeout(() => {
      setImportNotice((current) => (current === importNotice ? undefined : current));
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [importNotice, editingAvailable]);
  const [assetError, setAssetError] = useState("");
  const [pickedTile, setTile] = useState("");
  const [terrainSelection, setTerrainSelection] = useState("");
  const terrainSets = workspace.snapshot.terrainSets ?? [];
  const [setId, colorIndex] = terrainSelection.split("/");
  const terrainSet = terrainSets.find(({ id }) => id === setId);
  const terrainColor = Number(colorIndex);
  const [sceneEdits] = useState(() => new SceneEditLifecycle());
  useLayoutEffect(
    () => () => {
      sceneEdits.cancel();
      activeStroke.current = false;
    },
    [sceneEdits, activeStroke],
  );
  const placement = doc.stagedSprite;
  const [spriteId, setSpriteId] = useState(
    placement?.spriteId ?? workspace.spritePalette.get(sceneId) ?? "",
  );
  const [reviewActorSave, setReviewActorSave] = useState(false);
  const [blockedHistory, setBlockedHistory] = useState<{
    direction: HistoryDirection;
    edit: ActorHistoryEdit | ActorGeometryEdit;
  }>();
  const importIDs = workspace.snapshot.artworkImportIDs;
  const library = useMemo(() => {
    const entries = new Map<string, ArtworkAsset>();
    for (const asset of [...(assets ?? []), ...importedAssets]) {
      if (!asset.packId || importIDs?.has(asset.packId)) entries.set(asset.id, asset);
    }
    return entries;
  }, [assets, importedAssets, importIDs]);
  const tile = !pickedTile.startsWith("tile:asset-") || library.has(pickedTile) ? pickedTile : "";
  const selectedStamp = library.get(tile)?.tiled;
  const tileStamp = useMemo(
    () =>
      selectedStamp && selectedStamp.cells.length > 1
        ? tiledStampPattern(selectedStamp)
        : undefined,
    [selectedStamp],
  );
  const sprite = library.get(spriteId);
  const spritePreview = sprite && placement ? { asset: sprite, ...placement } : undefined;
  const [spriteTool, setSpriteTool] = useState<SpriteTool>(spriteId ? "place" : "select");
  const activeSpriteTool = pasting ? "paste" : spriteTool;
  const actorSelection = workspace.actorSelections.get(sceneId);
  const selectedIds = useMemo(() => new Set(actorSelection), [actorSelection]);
  const selectedActors = useMemo(
    () => gbcActors.filter(({ id }) => selectedIds.has(id)),
    [gbcActors, selectedIds],
  );
  const spriteTools = [
    { ...selectTool, hint: "Click a sprite or drag it to move." },
    { ...marqueeTool, hint: "Enclose whole sprites, then drag them to move." },
    {
      id: "move",
      name: "Move",
      shortcut: "G",
      Icon: Move,
      hint: "Compatibility shortcut. V also moves groups.",
    },
    { id: "erase", name: "Eraser", shortcut: "E", Icon: Eraser },
    { id: "place", name: "Place sprite", shortcut: brushTool.shortcut, Icon: brushTool.Icon },
  ] as const;
  const spriteEditingReason = saving
    ? "Wait for the save to finish."
    : doc.pendingActorBatch
      ? "Confirm the pending sprite save first."
      : proposal
        ? "Finish reviewing the proposal first."
        : undefined;
  const spriteEditingBlocked = !!spriteEditingReason;
  const label =
    target === "blockout"
      ? "blockout"
      : target === "sprites"
        ? doc.hasActorCanvasChanges || !spritePreview
          ? "sprites"
          : "placement"
        : "artwork";
  const selectedLayer = workspace.tileLayerSelections.get(sceneId);
  const layers = doc.scene.tileLayers;
  const layer =
    layers.find((item) => item.id === selectedLayer) ??
    layers.filter((item) => !item.hidden).at(-1) ??
    layers.at(-1);
  const editableLayer = layer?.hidden || layer?.locked ? undefined : layer;
  const activeTool = target === "blockout" ? terrainTool : artworkTool;
  const erase = activeTool === "erase";
  const terrainMode = target === "tileLayers" && terrainSet;
  const terrainSnapshot = workspace.snapshot;
  const terrainRevision = terrainSnapshot.revision;
  // A retained draft's conflict baseline can predate the request revision.
  const savedTerrainLayer = terrainSnapshot.project.scenes
    .find((scene) => scene.id === sceneId)
    ?.tileLayers.find((item) => item.id === editableLayer?.id);
  const { width, height } = doc.scene;
  const freehandBrushSize = target === "tileLayers" && shape === "freehand" ? Number(brushSize) : 1;
  const terrainEdit = useMemo(() => {
    if (!terrainMode || !editableLayer || (artworkTool !== "paint" && artworkTool !== "erase"))
      return;
    const preview = createTerrainPreview(
      { id: sceneId, width, height },
      terrainRevision,
      editableLayer,
      savedTerrainLayer,
      terrainMode.id,
      erase ? 0 : terrainColor,
      terrainMode.size,
      freehandBrushSize,
    );
    return createTerrainEdit(workspace, doc, editableLayer, terrainRevision, preview, erase);
  }, [
    workspace,
    doc,
    terrainMode,
    editableLayer,
    savedTerrainLayer,
    artworkTool,
    sceneId,
    width,
    height,
    terrainRevision,
    erase,
    terrainColor,
    freehandBrushSize,
  ]);
  const terrainPreview = terrainEdit?.preview;
  const usingRandom =
    target === "tileLayers" && artworkTool === "paint" && !!randomChoices && !pasting;
  const { randomBrush, randomProblem } = useMemo<{
    randomBrush?: RandomArtworkPattern;
    randomProblem?: string;
  }>(() => {
    if (!usingRandom || !randomChoices) return {};
    try {
      return { randomBrush: randomArtworkPattern(randomChoices, library) };
    } catch (err) {
      return { randomProblem: (err as Error).message };
    }
  }, [library, randomChoices, usingRandom]);
  function artworkAreaDisabledReason(value: typeof shape) {
    if (target !== "tileLayers" || erase) return;
    if (randomChoices)
      return value === "freehand" ? undefined : "The random brush uses freehand strokes.";
    if (tileStamp && !terrainMode) return "Choose a single tile to use area painting tools.";
  }
  const canvasTools = target === "blockout" ? blockoutTools : artworkTools;
  const selecting = activeTool === "select" || activeTool === "marquee";
  const targetId = target === "blockout" ? terrainTarget : layer?.id;
  const writable = target === "blockout" || !!editableLayer;
  const activePattern =
    target !== "sprites" && writable && !usingRandom
      ? pasting
        ? workspace.clipboard
        : target === "tileLayers" && artworkTool === "paint" && !terrainMode
          ? (pattern ?? tileStamp)
          : undefined
      : undefined;
  function unavailablePattern(candidate: ScenePattern) {
    if (
      candidate.target === "artwork" &&
      candidate.tiles.some(
        ({ tile }) =>
          tile.startsWith("tile:asset-") && !workspace.snapshot.tileImageVersions?.has(tile),
      )
    )
      return "This pattern uses deleted artwork. Choose a new pattern or tile.";
  }
  const patternProblem = activePattern ? unavailablePattern(activePattern) : undefined;
  const inFlight = useRef(false);
  const historyToolbar = useRef<HTMLFieldSetElement>(null);
  const editingToolbar = useRef<HTMLDivElement>(null);
  const [compactSelection, setCompactSelection] = useState(true);
  useLayoutEffect(() => {
    const bar = editingToolbar.current;
    if (!bar) return;
    const touch = window.matchMedia("(pointer: coarse)");
    const measure = () => {
      // A suspended desk has no layout. Keep its commands mounted for focus
      // restoration and measure again when the row is visible.
      const width = bar.clientWidth;
      if (width) setCompactSelection(width < (touch.matches ? 1220 : 960));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    touch.addEventListener("change", measure);
    measure();
    return () => {
      observer.disconnect();
      touch.removeEventListener("change", measure);
    };
  }, []);

  useEffect(() => {
    if (target === "blockout" || loadedCatalog.current === catalogKey) return;
    const controller = new AbortController();
    setAssetError("");
    void loadArtworkAssets(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          loadedCatalog.current = catalogKey;
          setAssets(result);
        }
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setAssetError(err.message);
      });
    return () => controller.abort();
  }, [target, catalogKey]);

  const tileAssets = [...library.values()].filter((asset) => asset.kind === "tile");
  const spriteAssets = [...library.values()].filter((asset) => asset.kind === "sprite");
  const moving = target !== "sprites" && selecting && writable && !pasting && targetId;
  const areaSelection = workspace.tileAreaSelections.get(sceneId);

  const storedArea = areaSelection?.layerId === targetId ? areaSelection?.area : undefined;
  const terrainRegions = doc.scene.blockout.terrain;
  const selectedArea = useMemo(
    () =>
      target === "blockout" && (storedArea?.parts || selecting)
        ? paintedSelection(storedArea, terrainRegions)
        : storedArea,
    [storedArea, target, selecting, terrainRegions],
  );
  const brush =
    activePattern ||
    usingRandom ||
    activeTool === "sample" ||
    selecting ||
    (shape === "selection" && !selectedArea)
      ? undefined
      : target === "blockout"
        ? override
          ? { target, override }
          : { target, terrain: erase ? ("erase" as const) : terrain }
        : target === "tileLayers" &&
            editableLayer &&
            (terrainPreview || artworkTool === "erase" || (artworkTool === "paint" && tile))
          ? { target, layerId: editableLayer.id, tile: artworkTool === "erase" ? undefined : tile }
          : undefined;
  const canSizeBrush =
    target === "tileLayers" &&
    shape === "freehand" &&
    !pasting &&
    !hand &&
    (!!brush || !!randomBrush || (!!activePattern?.tiled && !patternProblem));
  const brushUnit =
    terrainMode || randomBrush?.width === 2 || activePattern?.tiled ? "stamp" : "tile";
  const paintRegions = target === "blockout" ? doc.scene.blockout.terrain : editableLayer?.tiles;
  const hasSelectedPaint = useMemo(
    () =>
      !!selectedArea &&
      selectionParts(selectedArea).some((part) =>
        paintRegions?.some((region) => areasOverlap(region, part)),
      ),
    [selectedArea, paintRegions],
  );
  function editingDisabledReason(): string | undefined {
    if (saving) return "Wait for the save to finish.";
    if (!writable) {
      if (!layer) return "Add an artwork layer first.";
      if (layer.hidden && layer.locked) return "Show and unlock the active layer.";
      if (layer.hidden) return "Show the active layer.";
      return "Unlock the active layer.";
    }
  }
  const editingReason = editingDisabledReason();
  const artworkBrushActive =
    target === "tileLayers" &&
    !hand &&
    !proposal &&
    !pasting &&
    !saving &&
    (artworkTool === "paint" || artworkTool === "erase");
  const missingTile =
    artworkBrushActive &&
    editableLayer &&
    !erase &&
    !terrainMode &&
    !usingRandom &&
    !activePattern &&
    !tile;
  const tileHelp = tileAssets.length
    ? `Choose a tile to paint on ${layer?.name}`
    : !assets && !assetError
      ? "Loading tiles…"
      : "Import tiles to start painting.";
  const brushHelp = artworkBrushActive && (editingReason ?? (missingTile ? tileHelp : undefined));
  if (tileRequest && !missingTile) setTileRequest(undefined);
  function revealBrushControls(canvas: HTMLCanvasElement) {
    setInspectorOpen(true);
    setInspectorScope("editing");
    if (missingTile && tileAssets.length) setTileRequest(canvas);
  }
  function canvasToolDisabledReason(tool: CanvasTool): string | undefined {
    if (tool !== "sample" || saving) return editingReason;
    if (target === "tileLayers" && !layers.some((item) => !item.hidden))
      return layers.length ? "Show a layer first." : "Add an artwork layer first.";
  }
  const sampling =
    target !== "sprites" && activeTool === "sample" && !canvasToolDisabledReason("sample");
  function chooseCanvasTool(tool: CanvasTool) {
    if (target === "sprites" || canvasToolDisabledReason(tool)) return;
    if (target === "blockout" && (tool === "paint" || tool === "erase"))
      chooseTerrainBrush(tool === "erase");
    else
      chooseEditingTool(
        tool,
        terrainMode && (tool === "paint" || tool === "erase") ? shape : "freehand",
      );
  }
  const selection: SelectionTarget = { area: selectedArea, painted: hasSelectedPaint };
  function selectionDisabledReason(
    command: SelectionCommand,
    subject: SelectionTarget,
  ): string | undefined {
    if (editingReason) return editingReason;
    if (command === "paste") {
      const kind = target === "blockout" ? "terrain" : "artwork";
      if (!workspace.clipboard) return `Copy or cut ${kind} cells first.`;
      if (workspace.clipboard.target !== kind)
        return `The clipboard contains ${workspace.clipboard.target}. Copy or cut ${kind} cells.`;
      if (unavailablePattern(workspace.clipboard))
        return "The clipboard uses deleted artwork. Copy or cut a new selection.";
    } else if (!subject.painted) {
      if (subject.destination) return "This tile has no paint on the active layer.";
      return subject.area
        ? "Select an area that contains painted cells."
        : "Use Select / move or Marquee to select painted cells.";
    }
  }
  function selectionCommand(command: SelectionCommand, subject: SelectionTarget) {
    if (
      !targetId ||
      target === "sprites" ||
      inFlight.current ||
      activeStroke.current ||
      selectionDisabledReason(command, subject)
    )
      return;
    try {
      const result = applySelectionCommand(command, workspace, doc, targetId, subject);
      if (command === "copy" || command === "cut" || command === "duplicate")
        workspace.actorClipboard = [];
      setError("");
      setToolFeedback(result === "copied" ? "Selection copied." : "");
      if (result === "preview") {
        setPasting(true);
        setHand(false);
      } else if (command === "paste") setPasting(false);
      changed();
    } catch (err) {
      setError((err as Error).message);
    }
  }
  function placePattern(
    layerId: string,
    pattern: ScenePattern,
    position: Point | readonly Point[],
    overwrite: boolean,
  ) {
    if (inFlight.current) return false;
    try {
      const unavailable = unavailablePattern(pattern);
      if (unavailable) throw Error(unavailable);
      doc.placePattern(layerId, pattern, position, overwrite);
      setPasting(false);
      setError("");
      changed();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  }
  function tileMenu(
    point: Point,
    choose: (action: () => void) => void,
    trigger: HTMLElement,
    showCellInfo: () => void,
  ) {
    const area = tileArea(point);
    const cell = point.y * doc.scene.width + point.x;
    const painted = !!paintRegions?.some((region) => containsTile(region, point.x, point.y));
    const sample = canvasToolDisabledReason("sample") ? undefined : sampleActionAt(point);
    const subject = { area, painted, destination: point };
    function tileDisabledReason(command: SelectionCommand | "move") {
      const reason = selectionDisabledReason(command === "move" ? "copy" : command, subject);
      if (reason || command !== "paste" || !targetId || !workspace.clipboard) return reason;
      try {
        doc.previewPattern(targetId, workspace.clipboard, point, false);
      } catch (err) {
        return (err as Error).message;
      }
    }
    const current = doc.scene.blockout.collisionOverrides?.find((region) =>
      containsTile(region, point.x, point.y),
    );
    return (
      <SceneTileMenu
        point={point}
        blockout={target === "blockout"}
        markers={target === "blockout" ? cellMarkers(doc.scene, point) : []}
        editMarker={saving ? undefined : (id) => choose(() => openMarker(id, trigger))}
        showCellInfo={() => choose(showCellInfo)}
        disabledReason={tileDisabledReason}
        edit={(command) =>
          choose(() => {
            if (command === "move") {
              if (!targetId || editingReason || inFlight.current || activeStroke.current) return;
              chooseEditingTool("select");
              workspace.tileAreaSelections.set(sceneId, { layerId: targetId, area });
              rememberCell(cell);
              setToolFeedback("Drag the tile or use Shift + arrow keys to move it.");
              changed();
            } else selectionCommand(command, subject);
          })
        }
        sample={sample && (() => choose(sample))}
        collision={
          target === "blockout" && canEditOverrides
            ? {
                current: current?.kind,
                disabled: saving,
                apply: (override) =>
                  choose(() => {
                    if (commit({ cells: new Set([cell]), brush: { target: "blockout", override } }))
                      setReference("collision", true);
                  }),
              }
            : undefined
        }
        addMarker={
          saving
            ? undefined
            : () =>
                choose(() => {
                  markerTrigger.current = trigger;
                  chooseMarkerArea(area);
                })
        }
      />
    );
  }

  function dismissEntrancePicker(event: FocusEvent<HTMLButtonElement>) {
    const next = event.relatedTarget;
    if (next && next !== entranceButton.current && !entrancePicker.current?.contains(next))
      entrancePicker.current?.hidePopover();
  }

  function startPlaytest(entranceId?: string) {
    if (!editingAvailable || saving || inFlight.current || activeStroke.current) return;
    entrancePicker.current?.hidePopover();
    setPlaySnapshot(
      capturePlaytest(
        doc.scene,
        (id) => workspace.documentFor(id).scene,
        entranceId,
        workspace.snapshot.project.settings,
      ),
    );
  }

  function finishPlaytest(openBlockout = false) {
    setPlaySnapshot(undefined);
    if (openBlockout) setTarget("blockout");
  }

  function chooseEditingTool(tool: CanvasTool, nextShape: typeof shape = "freehand") {
    if (inFlight.current || activeStroke.current) return;
    if (tool === "paint") setPattern(undefined);
    setPasting(false);
    setHand(false);
    setShape(nextShape);
    if (target === "blockout") {
      setTerrainTool(tool);
      setOverrideBrush(undefined);
    } else setArtworkTool(tool);
    setToolFeedback("");
  }

  function sampleActionAt(point: Point) {
    if (target === "blockout") {
      const region = doc.scene.blockout.terrain.find((r) => containsTile(r, point.x, point.y));
      return region && (() => chooseTerrain(region.kind));
    }
    const sources = topVisible ? layers.slice().reverse() : layer ? [layer] : [];
    for (const source of sources) {
      const id = doc.sampleTile(source.id, point);
      if (!id) continue;
      return () => {
        chooseTile(id);
        if (source.id !== layer?.id) setToolFeedback(`Source layer · ${source.name}.`);
      };
    }
  }

  function sampleTile(point: Point) {
    if (inFlight.current || activeStroke.current) return;
    const sample = sampleActionAt(point);
    if (sample) return sample();
    setToolFeedback(
      target === "blockout"
        ? "No authored terrain at this cell."
        : topVisible
          ? "No visible artwork tile at this cell."
          : "There’s no tile on the active layer at this cell.",
    );
  }

  function moveSelection(
    layerId: string,
    area: TileSelection,
    destination: Point,
    withTerrain: boolean,
  ) {
    if (inFlight.current) return false;
    try {
      if (!doc.moveArea(layerId, area, destination, withTerrain)) return false;
      setToolFeedback("");
      changed();
      return true;
    } catch (err) {
      setToolFeedback((err as Error).message);
      return false;
    }
  }

  async function importArtwork(request: ArtworkImportRequest) {
    inFlight.current = true;
    setSaving(true);
    try {
      const imported = await importSceneArtwork(workspace, request);
      setImportedAssets((current) => [...current, ...imported]);
      const tiles = imported.filter((asset) => asset.kind === "tile").length;
      const sprites = imported.length - tiles;
      const counts = [];
      if (tiles) counts.push(`${tiles} ${tiles === 1 ? "tile" : "tiles"}`);
      if (sprites) counts.push(`${sprites} ${sprites === 1 ? "sprite" : "sprites"}`);
      setImportNotice({
        scene: doc.scene,
        target,
        revision: workspace.snapshot.revision,
        message: `Imported ${counts.join(" and ")}.`,
      });
      changed();
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  function addLayer() {
    if (inFlight.current || activeStroke.current) return;
    const id = `layer-${crypto.randomUUID()}`;
    const names = new Set(doc.scene.tileLayers.map((item) => item.name));
    let name = "Artwork";
    for (let index = 2; names.has(name); index++) name = `Artwork ${index}`;
    doc.addTileLayer(id, name);
    workspace.tileLayerSelections.set(sceneId, id);
    changed();
  }

  function selectLayer(id: string) {
    if (saving || inFlight.current || activeStroke.current) return;
    workspace.tileLayerSelections.set(sceneId, id);
    if (shape === "selection") setShape("freehand");
    setToolFeedback("");
    changed();
  }

  function reorderLayer(id: string, above: boolean) {
    const index = layers.findIndex((item) => item.id === id);
    const neighbor = layers[index + (above ? 1 : -1)];
    if (index < 0 || !neighbor) return;
    moveLayer(id, neighbor.id, above);
  }

  function moveLayer(id: string, targetId: string, above: boolean) {
    if (saving || inFlight.current || activeStroke.current) return;
    if (
      doc.reorderTileLayer({
        op: "reorder-layer",
        layerId: id,
        adjacentLayerId: targetId,
        above,
      })
    ) {
      if (layer) workspace.tileLayerSelections.set(sceneId, layer.id);
      setError("");
      changed();
    }
  }

  function renameLayer(id: string, name: string) {
    if (saving || inFlight.current || activeStroke.current) return false;
    doc.renameTileLayer(id, name);
    changed();
    return true;
  }

  function editLayer(id: string, op: "toggle-layer" | "remove-layer") {
    if (saving || inFlight.current || activeStroke.current) return false;
    if (!layers.some((item) => item.id === id)) return false;
    if (layer) workspace.tileLayerSelections.set(sceneId, layer.id);
    doc.editTileLayer({ op, layerId: id });
    setError("");
    setToolFeedback("");
    changed();
    return true;
  }

  function openImportManager(trigger: HTMLButtonElement) {
    if (saving || activeStroke.current || inFlight.current) return;
    manageTrigger.current = trigger;
    setManageOpen(true);
  }

  async function refreshTileCatalog(revision: string, signal: AbortSignal) {
    const latest = await readProjectSnapshot(revision, signal);
    if (signal.aborted || workspace.snapshot.revision !== revision) return;
    if (!latest) throw Error("Could not refresh the tile library. Try again.");
    workspace.refreshSceneSnapshot(latest);
    changed();
  }

  function openArtworkImport(trigger: HTMLButtonElement, fallback?: HTMLButtonElement) {
    if (saving || activeStroke.current || inFlight.current) return;
    importTrigger.current = trigger;
    importFallback.current = fallback ?? null;
    setImportOpen(true);
  }
  function chooseTerrainBrush(eraseTerrain: boolean, nextShape: typeof shape = "freehand") {
    if (activeStroke.current || inFlight.current) return;
    setToolFeedback("");
    setOverrideBrush(undefined);
    setTerrainTool(eraseTerrain ? "erase" : "paint");
    setPasting(false);
    setShape(nextShape);
    setHand(false);
  }

  function toggleCollision() {
    if (activeStroke.current) return;
    setReference("collision", !view.collision);
  }

  function commit(stroke: CanvasStroke, contiguousFill = false, applied?: () => void) {
    if (inFlight.current) return false;
    const { brush } = stroke;
    if (sceneEdits.terrainGesture || (brush.target === "tileLayers" && terrainEdit)) {
      void sceneEdits.commitTerrain(
        terrainEdit,
        "terrain" in stroke ? stroke.terrain : stroke.cells,
        {
          start: () => {
            inFlight.current = true;
            setSaving(true);
            setToolFeedback("");
          },
          finish: () => {
            inFlight.current = false;
            setSaving(false);
          },
          matched: (changedLayer) => {
            applied?.();
            if (changedLayer) changed();
            setError("");
          },
          rejected: setToolFeedback,
          save: () => void save(),
        },
      );
      return false;
    }
    if ("terrain" in stroke) return false;
    const { cells } = stroke;
    try {
      if (contiguousFill && !cells.size) {
        setToolFeedback("Fill inside the selection, or press Escape to clear it.");
        return false;
      }
      const before = doc.scene;
      if (brush.target === "blockout") {
        if (brush.override) doc.paintCollisionOverrides(cells, brush.override);
        else doc.paintBlockout(cells, brush.terrain);
      } else doc.paintTiles(brush.layerId, brush.tile, cells);
      setToolFeedback(
        contiguousFill && doc.scene === before ? "This area already matches the fill." : "",
      );
      setError("");
      changed();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  }
  // Keep only the return destination of a diagnostic jump. The actual selection
  // stays in Workspace and can be replaced by any ordinary actor command.
  const [returnIds, setReturnIds] = useState<string[]>();
  const previousActors = useMemo(() => {
    if (!returnIds) return [];
    const ids = new Set(returnIds);
    return gbcActors.filter((actor) => ids.has(actor.id)).map((actor) => actor.id);
  }, [gbcActors, returnIds]);
  const focusActor = useRef<string>(undefined);
  useLayoutEffect(() => {
    if (!focusActor.current || target !== "sprites") return;
    const row = document
      .getElementById(inspectorId)
      ?.querySelector<HTMLElement>(`[data-actor-id="${CSS.escape(focusActor.current)}"]`);
    focusActor.current = undefined;
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  });

  function selectActors(ids: string[], returnTo?: string[]) {
    setReturnIds(returnTo);
    workspace.selectActors(sceneId, ids);
    setToolFeedback("");
    changed();
  }

  function inspectActors(ids: string[], returnTo?: string[]) {
    if (activeStroke.current || inFlight.current || spriteEditingBlocked) return false;
    if (target !== "sprites") setTarget("sprites");
    setInspectorScope("editing");
    setInspectorOpen(true);
    setPasting(false);
    setHand(false);
    setSpriteTool("select");
    focusActor.current = ids[0];
    selectActors(ids, returnTo);
    return true;
  }

  function revealContributor(id: string) {
    const replacing =
      selectedActors.length > 1 || (selectedActors.length === 1 && selectedActors[0].id !== id);
    return inspectActors(
      [id],
      returnIds ?? (replacing ? selectedActors.map((actor) => actor.id) : undefined),
    );
  }

  function chooseSpriteTool(tool: SpriteTool) {
    if (inFlight.current || activeStroke.current || spriteEditingBlocked) return;
    setHand(false);
    setToolFeedback("");
    setPasting(false);
    setSpriteTool(tool);
    if (!references.sprites.actors)
      setReferences({
        ...references,
        sprites: { ...references.sprites, actors: true },
      });
  }

  async function saveSpriteDraft() {
    inFlight.current = true;
    setSaving(true);
    setSaveTarget("sprites");
    updateSaveFailure("sprites", false);
    setError("");
    try {
      if ((await saveActorCanvas(workspace, sceneId)) === "detached") {
        onDraftDetached();
        return false;
      }
      if (!doc.hasActorChanges) confirmSave("Sprites");
      return true;
    } catch (error) {
      setError(`Could not save sprites. ${(error as Error).message}`);
      updateSaveFailure("sprites", true);
      return false;
    } finally {
      inFlight.current = false;
      setSaving(false);
      setSaveTarget(undefined);
      changed();
    }
  }

  function moveActors(ids: string[], delta: Point) {
    if ((!delta.x && !delta.y) || spriteEditingBlocked) return false;
    const requested = new Set(ids);
    const moved = new Map(
      offsetSprites(
        doc.scene.actors.filter(({ id }) => requested.has(id)),
        delta,
      ).map((actor) => [actor.id, actor]),
    );
    if (moved.size !== requested.size || !spritesFit([...moved.values()], doc.scene)) {
      setToolFeedback("Keep the full selection inside the scene.");
      return false;
    }
    if (!doc.changeActorCanvas(doc.scene.actors.map((actor) => moved.get(actor.id) ?? actor)))
      return false;
    setToolFeedback("");
    changed();
    return true;
  }

  function eraseActors(ids: string[], erasePreview = false) {
    if (spriteEditingBlocked) return false;
    const edited =
      ids.length > 0 &&
      doc.changeActorCanvas(doc.scene.actors.filter(({ id }) => !ids.includes(id)));
    const cancel = erasePreview && !!doc.stagedSprite;
    if (cancel) cancelPlacement();
    else if (edited) changed();
    if (edited || cancel) setToolFeedback("");
    return edited || cancel;
  }

  function spriteSelectionReason(
    command: SelectionCommand,
    subject = selectedActors,
    includePreview = true,
  ) {
    if (spriteEditingReason) return spriteEditingReason;
    if (command === "paste") {
      if (!workspace.actorClipboard.length) return "Copy or cut sprites first.";
    } else if (!subject.length && !(command === "clear" && includePreview && spritePreview))
      return "Use Select / move or Marquee to select sprites.";
  }

  function spriteSelectionCommand(command: SelectionCommand, subject = selectedActors, at?: Point) {
    if (activeStroke.current || inFlight.current || spriteSelectionReason(command, subject, !at))
      return;
    if (command === "copy" || command === "duplicate" || command === "cut") {
      workspace.clipboard = undefined;
      workspace.actorClipboard = subject;
      setToolFeedback(command === "copy" ? "Selection copied." : "");
    }
    if (command === "cut" || command === "clear")
      eraseActors(
        subject.map(({ id }) => id),
        command === "clear" && !at && !subject.length,
      );
    if (command === "paste" || command === "duplicate") {
      if (at) pasteActors(at);
      else {
        setPasting(true);
        setHand(false);
      }
    }
    changed();
  }

  function pasteActors(point: Point) {
    if (spriteEditingBlocked) return;
    const actors = pasteSprites(workspace.actorClipboard, point);
    if (!spritesFit(actors, doc.scene)) {
      setToolFeedback("Keep the full selection inside the scene.");
      return;
    }
    if (!actors.length) return;
    const copies = actors.map((actor) => ({
      ...actor,
      id: `actor-${crypto.randomUUID().replaceAll("-", "")}`,
    }));
    if (doc.changeActorCanvas([...doc.scene.actors, ...copies], copies)) {
      selectActors(copies.map(({ id }) => id));
      setPasting(false);
    }
  }

  function addSprite(point: Point) {
    if (inFlight.current || spriteEditingBlocked || !sprite) return;
    if (!fitsScene(sprite, point, doc.scene)) {
      setToolFeedback("Keep the full sprite inside the scene.");
      return;
    }
    const actor = placementActor(sprite, point);
    if (doc.changeActorCanvas([...doc.scene.actors, actor])) {
      selectActors([actor.id]);
      setError("");
    }
  }
  function placementActor(
    asset: ArtworkAsset,
    point: Point,
    id = `actor-${crypto.randomUUID().replaceAll("-", "")}`,
  ) {
    return {
      id,
      name: asset.name,
      sprite: asset.id,
      width: asset.width,
      height: asset.height,
      x: point.x * pixelsPerTile,
      y: point.y * pixelsPerTile,
    };
  }
  function selectSpritePosition(point: Point, movingPreview = false) {
    if (inFlight.current || !sprite) return false;
    if (!fitsScene(sprite, point, doc.scene)) {
      setError("The sprite needs room for its full image inside the scene.");
      return false;
    }
    setError("");
    const pending = doc.pendingSpritePlacement(
      ({ sprite: id, area }) => id === sprite.id && area.x === point.x && area.y === point.y,
    );
    if (placement?.point.x === point.x && placement.point.y === point.y) return false;
    doc.stagedSprite = {
      spriteId: sprite.id,
      point,
      actorId:
        pending?.actorId ??
        (movingPreview &&
        placement &&
        !doc.pendingSpritePlacement(({ actorId }) => actorId === placement.actorId)
          ? placement.actorId
          : undefined) ??
        `actor-${crypto.randomUUID().replaceAll("-", "")}`,
    };
    if (!movingPreview) selectActors([]);
    else changed();
    return true;
  }
  function cancelPlacement() {
    if (inFlight.current) return;
    doc.stagedSprite = undefined;
    setError("");
    setReviewActorSave(false);
    changed();
  }
  async function changeActor(
    edit: ActorHistoryEdit | ActorGeometryEdit,
    direction?: HistoryDirection,
  ) {
    inFlight.current = true;
    if (!direction) updateSaveFailure("placement", false);
    setSaveTarget(direction ? undefined : "placement");
    setSaving(true);
    setError("");
    setBlockedHistory(undefined);
    try {
      const outcome =
        edit.op === "edit-actor"
          ? await saveActorGeometry(workspace, sceneId, edit, direction)
          : await saveSceneActorEdit(workspace, sceneId, edit, direction);
      if (edit.op === "place-sprite" && doc.stagedSprite?.actorId === edit.actorId) {
        doc.stagedSprite = undefined;
        if (!direction) {
          selectActors([edit.actorId]);
          if (outcome === "saved" && !doc.hasActorChanges) confirmSave("Sprites");
        }
      }
      if (outcome === "placement-changed")
        setError("This sprite was saved and then changed on disk. Its saved actor was kept.");
      setReviewActorSave(false);
      changed();
    } catch (err) {
      if (!direction) updateSaveFailure("placement", true);
      setError(`Could not ${direction ?? "save placement"}. ${(err as Error).message}`);
      setReviewActorSave(err instanceof RevisionConflict || err instanceof TypeError);
      if (
        edit.op === "place-sprite" &&
        direction === "undo" &&
        doc.stagedSprite?.actorId === edit.actorId &&
        !doc.pendingSpritePlacement(({ actorId }) => actorId === edit.actorId)
      ) {
        doc.stagedSprite = undefined;
        changed();
      }
      if (err instanceof ActorHistoryConflict && direction) {
        // Recovering an unconfirmed removal can replace the pending entry with its inverse.
        const current = doc.artworkHistory(direction);
        if (
          current?.op === "remove-actor" ||
          current?.op === "restore-actor" ||
          current?.op === "place-sprite" ||
          current?.op === "edit-actor"
        )
          setBlockedHistory({ direction, edit: current });
        changed();
      }
    } finally {
      inFlight.current = false;
      setSaveTarget(undefined);
      setSaving(false);
    }
  }
  function skipHistory(direction: HistoryDirection, edit: ActorHistoryEdit | ActorGeometryEdit) {
    if (inFlight.current || activeStroke.current || !doc.skipActorHistory(direction, edit)) return;
    setBlockedHistory(undefined);
    setError("");
    if (edit.op === "place-sprite" && doc.stagedSprite?.actorId === edit.actorId)
      doc.stagedSprite = undefined;
    changed();
    requestAnimationFrame(() => {
      const toolbar = historyToolbar.current;
      const next = toolbar?.querySelector<HTMLButtonElement>(
        `button[data-history="${direction}"]:enabled:not([aria-disabled="true"])`,
      );
      const fallback = document.getElementById(`${canvasPanelId}-${target}`);
      (
        next ??
        toolbar?.querySelector<HTMLButtonElement>('button:enabled:not([aria-disabled="true"])') ??
        fallback
      )?.focus();
    });
  }
  async function reviewSavedActors() {
    if (inFlight.current || activeStroke.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      const savedScene = await reviewLatestScene(workspace, sceneId);
      if (!savedScene && doc.hasUnresolvedEdits) {
        onDraftDetached();
        return;
      }
      setReviewActorSave(false);
      setError("");
      changed();
    } catch (err) {
      setError(`Could not review latest. ${(err as Error).message}`);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }
  const previewHistory =
    target === "sprites" && spritePreview && (spriteTool === "place" || !doc.hasActorCanvasChanges);
  const undoCancelsPreview =
    previewHistory &&
    !doc.pendingSpritePlacement(({ actorId }) => actorId === spritePreview.actorId);

  function historyCommand(direction: HistoryDirection) {
    const undo = direction === "undo";
    const action = undo ? "Undo" : "Redo";
    const description =
      undo && undoCancelsPreview ? "placement preview · Sprites" : doc.describeHistory(direction);

    function disabled(reason: string) {
      return { label: action, disabledReason: reason };
    }
    if (spriteEditingReason) return disabled(spriteEditingReason);
    if (!undo && previewHistory) return disabled("Finish or cancel the placement first.");
    if (!description) return disabled("Nothing to " + direction + ".");

    const label = action + " " + description;
    return { label, tooltip: label + (undo ? " (Ctrl/⌘+Z)" : " (Ctrl/⌘+Shift+Z)") };
  }
  async function history(direction: HistoryDirection) {
    if (inFlight.current || activeStroke.current || doc.pendingActorBatch) return;
    if (direction === "redo" && previewHistory) return;
    if (direction === "undo" && undoCancelsPreview) {
      cancelPlacement();
      return;
    }
    const resize = doc.resizeHistory(direction);
    if (resize) {
      inFlight.current = true;
      setSaving(true);
      void resizeScene(workspace, sceneId, resize, direction)
        .then(changed)
        .catch((err) => setError(err.message))
        .finally(() => {
          inFlight.current = false;
          setSaving(false);
        });
      return;
    }
    const edit = doc.artworkHistory(direction);
    if (
      edit?.op === "remove-actor" ||
      edit?.op === "restore-actor" ||
      edit?.op === "place-sprite" ||
      edit?.op === "edit-actor"
    ) {
      if (doc.actorHistoryNeedsDraftSave(edit) && !(await saveSpriteDraft())) return;
      await changeActor(edit, direction);
      return;
    }
    workspace.restoreSceneDraft(sceneId, direction);
    const latest = workspace.snapshot.project.scenes.find(({ id }) => id === sceneId);
    if (latest) doc.refreshActors(latest.actors);
    setError("");
    setBlockedHistory(undefined);
    changed();
  }
  function canSaveLayers(layer: SceneLayer) {
    return (
      doc.hasLayerChanges(layer) ||
      (doc.combinedMovePending &&
        (doc.hasLayerChanges("blockout") || doc.hasLayerChanges("tileLayers")))
    );
  }

  function saveDisabledReason() {
    if (saving) return "Wait for the save to finish.";
    if (proposal) return "Save is for your edits. Use Accept to apply the proposal.";
    if (target === "sprites") {
      if (spritePreview || doc.hasActorCanvasChanges || doc.actorPositionInput === "ready") return;
      if (doc.actorPositionInput) return "Finish editing the position first.";
    } else if (canSaveLayers(target)) return;
    return "No changes to save.";
  }

  async function save() {
    if (proposal || sceneEdits.deferSave() || inFlight.current) return;
    if (target === "sprites") {
      if (doc.actorPositionInput) finishActorPosition();
      if (doc.hasActorCanvasChanges) {
        if (
          spritePreview &&
          !doc.pendingActorBatch &&
          !doc.pendingSpritePlacement(({ actorId }) => actorId === spritePreview.actorId)
        ) {
          const actor = placementActor(
            spritePreview.asset,
            spritePreview.point,
            spritePreview.actorId,
          );
          if (doc.changeActorCanvas([...doc.scene.actors, actor])) doc.stagedSprite = undefined;
        }
        if (!(await saveSpriteDraft())) return;
      }
      if (spritePreview && doc.stagedSprite)
        await changeActor({
          op: "place-sprite",
          actorId: spritePreview.actorId,
          sprite: spritePreview.asset.id,
          area: { ...spritePreview.point, width: 1, height: 1 },
        });
      return;
    }
    if (!canSaveLayers(target)) return;
    inFlight.current = true;
    updateSaveFailure(label, false);
    setSaveTarget(label);
    setSaving(true);
    setError("");
    setReviewActorSave(false);
    setBlockedHistory(undefined);
    try {
      const paired = doc.combinedMovePending;
      const outcome = paired
        ? await saveCombinedMove(workspace, sceneId)
        : await saveSceneLayer(workspace, sceneId, target);
      if (outcome === "detached") onDraftDetached();
      else {
        confirmSave(paired ? "Artwork + Terrain" : target === "blockout" ? "Blockout" : "Artwork");
        if (target === "blockout") {
          updateSaveFailure("scene type", false);
          setSceneTypeError("");
        }
        rememberConflict(target, undefined, paired);
        changed();
      }
    } catch (err) {
      updateSaveFailure(label, true);
      const message = `Could not save ${label}. ${(err as Error).message}`;
      setError(message);
      if (err instanceof SceneLayerConflict)
        rememberConflict(target, err.saved, doc.combinedMovePending);
    } finally {
      inFlight.current = false;
      setSaveTarget(undefined);
      setSaving(false);
    }
  }
  const returnAfterResolution = useRef(false);
  useLayoutEffect(() => {
    if (!returnAfterResolution.current || saving) return;
    returnAfterResolution.current = false;
    document.getElementById(`${canvasPanelId}-${target}`)?.focus({ preventScroll: true });
  });
  async function saveResolution(review: BlockoutReview, choices: ResolutionSide[]) {
    if (inFlight.current || activeStroke.current) throw Error("Finish the current edit first.");
    inFlight.current = true;
    setSaving(true);
    setSaveTarget("blockout");
    try {
      await resolveBlockout(workspace, review, choices);
      updateSaveFailure("blockout", false);
      updateSaveFailure("scene type", false);
      setError("");
      setSceneTypeError("");
      rememberConflict("blockout");
      confirmSave("Blockout");
      returnAfterResolution.current = true;
      changed();
    } catch (error) {
      if (doc.pendingLayers.blockout?.resolution) changed();
      throw error;
    } finally {
      inFlight.current = false;
      setSaving(false);
      setSaveTarget(undefined);
    }
  }
  async function saveSceneType() {
    if (inFlight.current || activeStroke.current) return;
    inFlight.current = true;
    updateSaveFailure("scene type", false);
    setSaveTarget("scene type");
    setSaving(true);
    setSceneTypeError("");
    try {
      const outcome = await saveSceneLayer(workspace, sceneId, "blockout", true);
      if (outcome === "detached") onDraftDetached();
      else {
        rememberConflict("blockout");
        changed();
      }
    } catch (err) {
      if (err instanceof SceneLayerConflict) rememberConflict("blockout", err.saved);
      updateSaveFailure("scene type", true);
      setSceneTypeError(`Could not save scene type. ${(err as Error).message}`);
    } finally {
      inFlight.current = false;
      setSaveTarget(undefined);
      setSaving(false);
    }
  }
  function strokeStateChanged(state: StrokeState) {
    activeStroke.current = state === "active";
    if (state === "active") {
      sceneEdits.startGesture(terrainEdit);
      setToolFeedback("");
      return;
    }
    if (sceneEdits.finishGesture(state)) void save();
  }
  async function exportScene(format: SceneExportFormat) {
    if (exporting || inFlight.current || saving) return false;
    setExporting(format);
    setExportError("");
    try {
      return await downloadScene(sceneId, format);
    } catch (err) {
      setExportError(
        `Could not export to ${sceneExportFormats[format]}. ${(err as Error).message}`,
      );
      return false;
    } finally {
      setExporting(undefined);
    }
  }
  function chooseTerrain(kind: TerrainKind) {
    if (activeStroke.current || saving) return;
    setTerrain(kind);
    chooseTerrainBrush(false, shape);
  }
  function chooseShape(value: typeof shape) {
    if (activeStroke.current || saving || (value === "selection" && !selectedArea)) return;
    const blocked = artworkAreaDisabledReason(value);
    setToolFeedback(blocked ?? "");
    if (blocked) return;
    if (target === "blockout") {
      setTerrainTool(erase ? "erase" : "paint");
      setOverrideBrush(undefined);
    } else setArtworkTool(artworkTool === "erase" ? "erase" : "paint");
    setPattern(undefined);
    setPasting(false);
    setShape(value);
    setHand(false);
  }
  function chooseTile(id: string) {
    if (activeStroke.current || saving) return;
    setTerrainSelection("");
    setRandomChoices(undefined);
    setTile(id);
    chooseEditingTool("paint", shape);
  }
  function chooseArtworkTerrain(value: string) {
    if (activeStroke.current || inFlight.current) return;
    setRandomChoices(undefined);
    setTerrainSelection(value);
    chooseEditingTool("paint", shape);
  }
  function editBlockoutElement(operation: BlockoutElementEdit) {
    if (inFlight.current || activeStroke.current) return false;
    doc.editBlockoutElement(operation);
    setError("");
    changed();
    return true;
  }
  const [compareSaved, setCompareSaved] = useState<string>();
  const [contextTerrain, setContextTerrain] = useState<string>();
  const terrainProposal = proposal?.kind === "Terrain" ? proposal : undefined;
  const showingSaved = !!proposal && compareSaved === proposal.id;
  const showingUpperArtwork = !!terrainProposal && contextTerrain === terrainProposal.id;
  const layersAboveReview = terrainProposal?.candidate.saved.tileLayers
    .slice(
      terrainProposal.candidate.saved.tileLayers.findIndex(
        ({ id }) => id === terrainProposal.candidate.layer.id,
      ) + 1,
    )
    .some(({ hidden }) => !hidden);
  const savedBlockout =
    proposal?.kind === "Blockout"
      ? workspace.snapshot.project.scenes.find(({ id }) => id === sceneId)
      : undefined;
  const reviewFrame = useMemo(
    () =>
      proposal?.kind === "Terrain"
        ? terrainFrame(proposal.candidate.saved, proposal.candidate.layer)
        : savedBlockout && proposal?.kind === "Blockout"
          ? blockoutFrame(savedBlockout, proposal.candidate.blockout)
          : undefined,
    [savedBlockout, proposal],
  );
  const displayedScene = useMemo(() => {
    if (proposal?.kind === "Blockout" && savedBlockout)
      return showingSaved
        ? savedBlockout
        : { ...savedBlockout, blockout: proposal.candidate.blockout };
    if (!terrainProposal) return doc.scene;
    const { layer, saved } = terrainProposal.candidate;
    const targetIndex = saved.tileLayers.findIndex(({ id }) => id === layer.id);
    const visible = showingUpperArtwork
      ? saved.tileLayers
      : saved.tileLayers.slice(0, targetIndex + 1);
    return {
      ...saved,
      tileLayers: showingSaved
        ? visible
        : visible.map((entry) => (entry.id === layer.id ? layer : entry)),
    };
  }, [proposal, terrainProposal, showingSaved, showingUpperArtwork, doc.scene, savedBlockout]);
  const dirtyModes = new Set(doc.draftTargets);
  // Unfinished input guards close, but cannot replace a receipt or a list of authored edits.
  const draftModes = sceneModes
    .filter(({ id }) => (id === "sprites" ? doc.hasActorChanges : dirtyModes.has(id)))
    .map(({ label }) => label);
  const partialSave =
    receipt?.scene === doc.scene &&
    !proposal &&
    !(receipt.label === "Sprites" && doc.hasActorChanges)
      ? receipt.label + " saved · "
      : "";
  const pairedSave = target !== "sprites" && doc.combinedMovePending && canSaveLayers(target);
  const sceneDraft = draftModes.length > 0;
  const playDescription =
    !proposal && playsDraft(workspace, sceneId) ? "Uses working changes" : undefined;
  const exportNote =
    "Exports the last saved scene" +
    (sceneDraft ? ". Excludes unsaved " + draftModes.join(", ") + "." : "");
  const placementPending = !!placement || doc.hasPendingSpritePlacement;
  const pendingBlockout = doc.pendingLayers.blockout?.value;
  const sceneTypePending =
    doc.scene.blockout.profile !== doc.baseline.blockout.profile ||
    (!!pendingBlockout &&
      !Array.isArray(pendingBlockout) &&
      pendingBlockout.profile !== doc.baseline.blockout.profile);
  const pendingSaveTargets: Record<SceneSaveTarget, boolean> = {
    blockout: dirtyModes.has("blockout"),
    artwork: dirtyModes.has("tileLayers"),
    placement: placementPending,
    sprites: doc.hasActorCanvasChanges,
    "scene type": sceneTypePending,
  };
  const activeSaveFailures = saveFailures.filter((target) => pendingSaveTargets[target]);
  const saveFailure = activeSaveFailures.at(-1);
  // Forget resolved failures before a later draft can reactivate them.
  if (activeSaveFailures.length !== saveFailures.length) setSaveFailures(activeSaveFailures);
  if (!sceneTypePending && sceneTypeError) setSceneTypeError("");
  const unconfirmedSave =
    !saving && (target === "sprites" ? doc.pendingActorBatch : doc.pendingLayers[target]);
  const patternAction = usingRandom
    ? "Random brush"
    : activePattern
      ? `${pasting ? "Paste" : pattern ? "Pattern" : "Stamp"} · ${activePattern.width} × ${activePattern.height}`
      : undefined;
  function describeAction() {
    if (hand || target === "sprites") return "";
    if (randomProblem || patternProblem) return randomProblem ?? patternProblem ?? "";
    if (pasting && patternAction) return patternAction;
    return "";
  }
  const canvasAction = describeAction();
  function describeKeys() {
    if (saving) return;
    if (hand) return "Drag or use the arrow keys to pan. H restores the previous tool.";
    if (target === "sprites") {
      if (activeSpriteTool === "place")
        return sprite
          ? "Click empty canvas or use arrows and Enter to add sprites. Drag a sprite to move it. Save sprites writes the draft."
          : "Choose a sprite in the inspector.";
      if (activeSpriteTool === "paste")
        return "Click a tile or use arrows and Enter to paste. Escape cancels.";
      if (activeSpriteTool === "marquee")
        return "Marquee (M). Enclose whole sprites or use Enter to mark corners. Drag selected sprites or use Shift + arrows to move.";
      if (activeSpriteTool === "move")
        return "Move (G). Drag a sprite or selection. Shift + arrows moves the selection one tile. V also moves groups.";
      if (activeSpriteTool === "erase")
        return "Drag across sprites or press Enter to erase. Delete erases the selection.";
      return "Select / move (V). Click or press Enter to select a sprite. Drag or use Shift + arrows to move.";
    }
    if (brushHelp) return brushHelp;
    if (moving && target === "blockout" && activeTool === "select")
      return "Select / move (V). Click a painted cell or press Enter to select it. Right-click or press Shift + F10 for tile actions. Drag selected terrain or use Shift + arrows to move it.";
    if (moving && activeTool === "marquee")
      return "Marquee (M). Enclose whole cells, then drag inside to move. Use Enter to mark corners and Shift + arrows to move.";
    if (moving)
      return "Select / move (V). Drag to select, then drag inside to move. Use Enter to mark corners and Shift + arrows to move.";
    if (sampling) {
      if (target === "blockout")
        return "Click or use arrow keys and Enter to sample authored terrain.";
      const source = topVisible ? "the top visible tile" : "the active layer";
      return `Click or use arrow keys and Enter to sample ${source}.`;
    }
    if (randomProblem || patternProblem) return;
    if (usingRandom && randomBrush)
      return "Drag to paint a random stroke. Use arrows to preview, Enter to place or Escape to cancel.";
    if (patternAction) {
      const dragHelp =
        !pasting && activePattern && activePattern.tiled ? " Drag to paint a stamp stroke." : "";
      return `${patternAction}. Use arrows to preview, Enter to place or Escape to cancel.${dragHelp}`;
    }
    if (terrainPreview && brush && !pasting) {
      const action = erase ? "erase" : "paint";
      if (shape === "freehand")
        return `Drag to ${action} connected terrain. Use arrows to preview and Enter to apply. Shift-click or Shift+Enter draws a line from the last stroke.`;
      const gesture =
        shape === "rectangle"
          ? `Drag a rectangle to ${action} connected terrain.`
          : shape === "fill"
            ? `Hover to preview the connected region. Click to ${action} it.`
            : `Click to ${action} eligible terrain in the selection.`;
      return `${gesture} Use arrows and Enter twice to preview and apply. Escape cancels.`;
    }
    if (!brush) return;
    if (shape !== "freehand") {
      const action =
        target === "blockout"
          ? erase
            ? "Erase terrain"
            : `Paint · ${terrainKinds[terrain]}`
          : artworkTool === "erase"
            ? "Erase tiles"
            : (library.get(tile)?.name ?? tile);
      return `${action}. Use arrows and Enter twice to preview and apply. Escape cancels.`;
    }
    const action = target === "blockout" && override ? overrideLabels[override] : "the brush";
    const keys = `Arrow keys move the canvas cursor. Enter applies ${action}.`;
    if (erase)
      return "Arrow keys move the canvas cursor. Enter applies the eraser. Hold Shift to preview a line, then click or press Enter to erase it.";
    return `${keys} Shift-click or Shift+Enter paints a line from the last tile.`;
  }
  const keyboardHelp = describeKeys();
  const showTerrainBrush = !proposal && !activePattern && terrainPreview;
  const toolName = canvasTools.find(({ id }) => id === activeTool)?.name;
  const shapeName = areaTools.find(({ id }) => id === shape)?.name;
  const brushName =
    target === "blockout"
      ? terrainKinds[terrain]
      : terrainMode
        ? terrainMode.colors[terrainColor - 1]
        : library.get(tile)?.name;
  let toolContext: string | undefined;
  if (finishSpawnPlacement) {
    toolContext = spawnIssue || "Player spawn · Pick an open tile · Esc to cancel";
  } else if (target === "sprites") {
    const action = hand
      ? "Pan"
      : activeSpriteTool === "paste"
        ? "Paste sprites"
        : spriteTools.find(({ id }) => id === activeSpriteTool)?.name;
    const selection =
      hand || pasting
        ? undefined
        : selectedActors.length
          ? `${selectedActors.length} selected`
          : !doc.scene.actors.length && !sprite
            ? "Choose a sprite to place"
            : undefined;
    toolContext = [action, selection].filter(Boolean).join(" · ");
  } else if (!proposal) {
    const action = hand
      ? "Pan"
      : (patternAction ??
        (target === "blockout" && override
          ? overrideLabels[override]
          : [toolName, brush && shapeName, brush && !erase && brushName]
              .filter(Boolean)
              .join(" · ")));
    toolContext = [action, target === "tileLayers" && (layer?.name ?? "No artwork layer")]
      .filter(Boolean)
      .join(" — ");
  }
  useLayoutEffect(() => {
    if (error || exportError || saveFailure) setInspectorOpen(true);
  }, [error, exportError, saveFailure]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Desk shortcuts are delegated from its focusable controls.
    <div
      className="world-detail scene-desk"
      data-inspector-open={inspectorOpen}
      hidden={!editingAvailable}
      onPointerDownCapture={(e) => {
        clearImportNotice?.();
        dismissPlacementOutside(e.target);
      }}
      onClickCapture={clearImportNotice}
      onKeyDownCapture={clearImportNotice}
      onFocusCapture={(e) => dismissPlacementOutside(e.target)}
      onKeyDown={(e) => {
        if (
          e.defaultPrevented ||
          e.nativeEvent.isComposing ||
          (e.target instanceof HTMLElement &&
            (e.target.isContentEditable || e.target.closest("input, textarea, select")))
        )
          return;
        const key = e.key.toLowerCase();
        // Backspace navigates WebKit history even when Clear has no eligible subject.
        const clear = key === "delete" || key === "backspace";
        if (clear) e.preventDefault();
        if (
          importOpen ||
          !!updatePack ||
          entrancePicker.current?.matches(":popover-open") ||
          exportMenu.current?.matches(":popover-open") ||
          (e.target instanceof HTMLElement &&
            e.target.closest(
              "dialog, [role=menu], .scene-title:has(.scene-header-picker), .artwork-layer-menu[open], .scene-override-picker, .artwork-import-menu, .artwork-terrain-picker",
            ))
        )
          return;
        if (
          e.repeat &&
          ((key === "enter" && e.target === playButton.current) ||
            ((e.metaKey || e.ctrlKey) && ["s", "z", "y"].includes(key)))
        ) {
          e.preventDefault();
          return;
        }
        if (proposal) {
          if ((e.metaKey || e.ctrlKey) && key === "s") e.preventDefault();
          return;
        }
        // Keep Save and history on the Terrain trigger, even with its choices open.
        if ((e.metaKey || e.ctrlKey) && (key === "s" || key === "z" || key === "y")) {
          e.preventDefault();
          if (key === "s") void save();
          else history(key === "y" || e.shiftKey ? "redo" : "undo");
          return;
        }
        if (viewMenu.current?.open || e.currentTarget.querySelector(":popover-open")) return;
        if (key === "escape") {
          if (e.repeat) return;
          // Tabbing out of the sheet doesn't end a drag or a two-corner selection.
          if (cancelSheetSelection.current?.()) {
            e.preventDefault();
            return;
          }
          if (finishSpawnPlacement) {
            e.preventDefault();
            cancelMarkerPick();
            return;
          }
          if (target === "sprites" && pasting) {
            setPasting(false);
            setToolFeedback("");
            return;
          }
          setToolFeedback("");
          if (
            e.target instanceof HTMLElement &&
            e.target.closest(".cell-actions, .cell-marker-edit")
          )
            cellInfoHost?.focus({ preventScroll: true });
          rememberCell(undefined);
          if (hand) {
            setHand(false);
            return;
          }
          sceneEdits.cancel();
          if (cancelCanvasInteraction.current?.()) return;
          setPasting(false);
          setPattern(undefined);
        }
        const command = clear
          ? "clear"
          : (e.metaKey || e.ctrlKey) && isKeyOf(selectionShortcuts, key)
            ? selectionShortcuts[key]
            : undefined;
        if (command) {
          e.preventDefault();
          if (e.repeat) return;
          if (target === "sprites") spriteSelectionCommand(command);
          else selectionCommand(command, selection);
          return;
        }
        if (key === "escape" && target === "sprites") {
          if (spritePreview) cancelPlacement();
          else selectActors([]);
        } else if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
          if (key === "h" && !activeStroke.current) setHand(!hand);
          if (target !== "sprites" && writable && (key === "g" || key === "r"))
            chooseShape(key === "g" ? "fill" : "rectangle");
          if (target === "sprites") {
            const tool = spriteTools.find(({ shortcut }) => shortcut.toLowerCase() === key);
            if (tool) chooseSpriteTool(tool.id);
          } else {
            const tool = canvasTools.find(({ shortcut }) => shortcut.toLowerCase() === key);
            if (tool) chooseCanvasTool(tool.id);
          }
        }
      }}
    >
      <div
        className="world-toolbar scene-heading-bar"
        onClickCapture={(event) => {
          // WebKit can leave focus on the page after a mouse click on a toolbar button.
          if (event.detail && event.target instanceof Element)
            event.target.closest("button")?.focus({ preventScroll: true });
        }}
      >
        <div className="scene-header-leading">
          <Button
            type="button"
            className="scene-back"
            aria-label="World map"
            title="World map"
            onClick={back}
            disabled={saving}
          >
            <ArrowLeft size={16} />
          </Button>
          <SceneHeaderNavigation
            scene={displayedScene}
            scenes={project.scenes}
            heading={heading ?? null}
            disabled={saving || !!proposal}
            openScene={openScene}
          />
        </div>
        <Toolbar label="Scene commands" className="scene-command-bar">
          {playDescription && <small>Play uses draft</small>}
          <TooltipButton
            ref={exportTrigger}
            label="Export scene"
            aria-description={sceneDraft ? exportNote : undefined}
            tooltip={sceneDraft ? "Export scene · Saved version" : undefined}
            popoverTarget={exportPickerId}
            disabled={saving || !!proposal}
          >
            <Download size={16} aria-hidden="true" />
          </TooltipButton>
          <CommandPopover
            id={exportPickerId}
            ref={exportMenu}
            className="world-title-menu-items scene-export-menu"
            aria-label="Export scene"
          >
            <small id={`${exportPickerId}-note`}>{exportNote}</small>
            {(["tiled", "gbdk"] as const).map((format) => (
              <Button
                key={format}
                aria-label={`Export to ${sceneExportFormats[format]}`}
                aria-describedby={`${exportPickerId}-note`}
                aria-disabled={saving || !!exporting}
                aria-busy={exporting === format || undefined}
                onClick={async () => {
                  if (saving || exporting || !(await exportScene(format))) return;
                  if (!exportMenu.current?.matches(":popover-open")) return;
                  const restoreFocus = exportMenu.current.contains(document.activeElement);
                  exportMenu.current.hidePopover();
                  if (restoreFocus) exportTrigger.current?.focus({ preventScroll: true });
                }}
              >
                {exporting === format ? "Exporting…" : `Export to ${sceneExportFormats[format]}`}
              </Button>
            ))}
          </CommandPopover>
          <SettingsPlayActions
            scope="Scene"
            playDescription={playDescription}
            busy={saving || !!proposal}
            settingsRef={gameplayTrigger}
            playRef={playButton}
            openSettings={() => setGameplay(true)}
            play={() => startPlaytest()}
            openPlaytestRoutes={(trigger) => {
              if (!activeStroke.current && !inFlight.current) openPlaytestRoutes(trigger);
            }}
          >
            {doc.scene.blockout.profile !== "logo" && doc.scene.entrances.length > 0 && (
              <>
                <TooltipButton
                  ref={entranceButton}
                  label="Play from entrance"
                  aria-description={playDescription}
                  popoverTarget={entrancePickerId}
                  onBlur={dismissEntrancePicker}
                  disabled={saving}
                >
                  <ChevronDown size={15} aria-hidden="true" />
                </TooltipButton>
                <CommandPopover
                  id={entrancePickerId}
                  ref={entrancePicker}
                  className="world-title-menu-items scene-play-entrances"
                  aria-label="Play from entrance"
                >
                  {doc.scene.entrances.map(({ id, name }) => (
                    <ActionButton
                      variant="plain"
                      type="button"
                      key={id}
                      disabled={saving}
                      onBlur={dismissEntrancePicker}
                      onClick={() => startPlaytest(id)}
                    >
                      {name}
                    </ActionButton>
                  ))}
                </CommandPopover>
              </>
            )}
          </SettingsPlayActions>
          <TooltipButton
            className="scene-inspector-toggle"
            label="Inspector"
            tooltip={inspectorOpen ? "Hide inspector" : "Show inspector"}
            aria-expanded={inspectorOpen}
            aria-controls={inspectorId}
            disabled={!!proposal}
            {...buttonAction(() => {
              if (!activeStroke.current) setInspectorOpen(!inspectorOpen);
            })}
          >
            {inspectorOpen ? (
              <PanelRightClose size={16} aria-hidden="true" />
            ) : (
              <PanelRight size={16} aria-hidden="true" />
            )}
          </TooltipButton>
        </Toolbar>
      </div>
      {saveStatusHost &&
        createPortal(
          <SaveStatus
            scope="Scene"
            name={displayedScene.name}
            state={
              saving
                ? "Saving…"
                : saveFailure
                  ? "Save failed"
                  : sceneDraft || doc.actorPositionInput
                    ? "Unsaved changes"
                    : "Saved"
            }
            detail={
              saving
                ? saveTarget && `Saving ${saveTarget}…`
                : saveFailure
                  ? partialSave
                    ? `${partialSave}${saveFailure[0].toUpperCase()}${saveFailure.slice(1)} save failed`
                    : `Save failed · ${saveFailure}`
                  : sceneDraft
                    ? partialSave + draftModes.join(", ") + " unsaved"
                    : doc.actorPositionInput
                      ? "Editing position"
                      : undefined
            }
            title={
              draftModes.length
                ? `${displayedScene.name}: unsaved ${draftModes.join(", ")}`
                : displayedScene.name
            }
          />,
          saveStatusHost,
        )}
      {gameplay && (
        <SettingsDialog
          workspace={workspace}
          scene={doc.scene}
          changed={changed}
          close={() => setGameplay(false)}
        />
      )}
      {playSession && (
        <ScenePlaytest
          session={playSession}
          playTrigger={playButton}
          recording={playRecording}
          saveRecording={setPlayRecording}
          editingAvailable={editingAvailable}
          close={finishPlaytest}
          canOpenBlockout={target !== "blockout"}
        />
      )}
      <div
        className="scene-options"
        ref={editingToolbar}
        onClickCapture={(event) => {
          // WebKit can leave focus on the page after a mouse click on a toolbar button.
          if (event.detail && event.target instanceof Element)
            event.target.closest("button")?.focus({ preventScroll: true });
        }}
      >
        <div className="scene-mode-tabs" role="tablist" aria-label="Editing mode">
          {sceneModes.map(({ id, label }, index) => (
            <Button
              key={id}
              id={`${canvasPanelId}-${id}`}
              type="button"
              role="tab"
              aria-selected={target === id}
              aria-controls={canvasPanelId}
              aria-description={dirtyModes.has(id) ? "Unsaved changes" : undefined}
              data-dirty={dirtyModes.has(id) || undefined}
              tabIndex={target === id ? 0 : -1}
              disabled={saving || !!proposal}
              onKeyDown={(event) => {
                const count = sceneModes.length;
                const next =
                  event.key === "ArrowLeft"
                    ? (index + count - 1) % count
                    : event.key === "ArrowRight"
                      ? (index + 1) % count
                      : event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? count - 1
                          : undefined;
                if (next === undefined) return;
                event.preventDefault();
                if (activeStroke.current || next === index) return;
                const tab =
                  event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
                    '[role="tab"]',
                  )[next];
                tab?.focus({ preventScroll: true });
                tab?.click();
              }}
              onClick={() => {
                if (activeStroke.current || target === id) return;
                setInspectorScope("editing");
                setTarget(id);
                setPasting(false);
                setShape("freehand");
                setToolFeedback("");
              }}
            >
              <ControlLabel>{label}</ControlLabel>
              {dirtyModes.has(id) && <span className="scene-draft-mark" aria-hidden="true" />}
            </Button>
          ))}
        </div>
        <Toolbar
          key={target}
          label="Editing tools"
          className="scene-canvas-actions"
          inert={!!proposal}
        >
          {target !== "sprites" ? (
            <>
              <Fieldset className="scene-paint-tools scene-canvas-tools" aria-label="Canvas tools">
                {canvasTools.map((tool) => (
                  <TooltipButton
                    key={tool.id}
                    {...toolLabels(tool)}
                    disabledReason={canvasToolDisabledReason(tool.id)}
                    aria-pressed={activeTool === tool.id && (target !== "blockout" || !override)}
                    {...buttonAction(() => chooseCanvasTool(tool.id))}
                  >
                    <tool.Icon size={16} aria-hidden="true" />
                  </TooltipButton>
                ))}
              </Fieldset>
              <Fieldset className="scene-paint-tools" aria-label="Area tool">
                {areaTools.map((tool) => {
                  const reason =
                    editingReason ??
                    artworkAreaDisabledReason(tool.id) ??
                    (tool.id === "selection" && !selectedArea
                      ? "Use Marquee to select an area first."
                      : undefined);
                  const tooltip =
                    "shortcut" in tool ? `${tool.name} (${tool.shortcut})` : tool.name;
                  return (
                    <TooltipButton
                      key={tool.id}
                      label={tool.name}
                      tooltip={tooltip}
                      disabledReason={reason}
                      aria-pressed={
                        (!!brush || usingRandom) &&
                        (target !== "blockout" || !override) &&
                        !hand &&
                        shape === tool.id
                      }
                      {...buttonAction(() => chooseShape(tool.id))}
                    >
                      <tool.Icon size={16} aria-hidden="true" />
                    </TooltipButton>
                  );
                })}
              </Fieldset>
              <SceneSelectionToolbar
                compact={compactSelection}
                options={
                  target === "tileLayers" &&
                  selecting && (
                    <Button
                      type="button"
                      data-toolbar-command="include-terrain"
                      aria-pressed={includeTerrain}
                      disabled={saving || !!proposal}
                      onClick={() => {
                        if (activeStroke.current) return;
                        setToolFeedback("");
                        setIncludeTerrain(!includeTerrain);
                      }}
                    >
                      Include terrain
                    </Button>
                  )
                }
                disabledReason={(id) => selectionDisabledReason(id, selection)}
                dispatch={(id) => selectionCommand(id, selection)}
              />
            </>
          ) : (
            <>
              <Fieldset className="scene-paint-tools" aria-label="Canvas tools">
                {spriteTools.map((tool) => (
                  <TooltipButton
                    key={tool.id}
                    {...toolLabels(tool)}
                    aria-pressed={!hand && activeSpriteTool === tool.id}
                    disabledReason={spriteEditingReason}
                    {...buttonAction(() => chooseSpriteTool(tool.id))}
                  >
                    <tool.Icon size={16} aria-hidden="true" />
                  </TooltipButton>
                ))}
              </Fieldset>
              <SceneSelectionToolbar
                compact={compactSelection}
                disabledReason={spriteSelectionReason}
                dispatch={spriteSelectionCommand}
              />
            </>
          )}
        </Toolbar>
        <Toolbar label="Edit history and saving">
          <Fieldset
            className="scene-paint-tools scene-history-actions"
            aria-label="History and save"
            ref={historyToolbar}
          >
            <TooltipButton
              {...historyCommand("undo")}
              data-history="undo"
              onClick={() => history("undo")}
            >
              <Undo2 size={16} aria-hidden="true" />
            </TooltipButton>
            <TooltipButton
              {...historyCommand("redo")}
              data-history="redo"
              onClick={() => history("redo")}
            >
              <Redo2 size={16} aria-hidden="true" />
            </TooltipButton>
            <TooltipButton
              label={`Save ${label}`}
              aria-description={pairedSave ? "Saves Artwork and Terrain together" : undefined}
              tooltip={`Save ${pairedSave ? "Artwork + Terrain" : label} (Ctrl/⌘+S)`}
              {...buttonAction(save)}
              disabledReason={saveDisabledReason()}
            >
              <Save size={16} aria-hidden="true" />
            </TooltipButton>
          </Fieldset>
        </Toolbar>
      </div>
      {proposal && editingAvailable && (
        <ProposalReview
          key={proposal.id}
          proposal={proposal}
          scope={
            terrainProposal
              ? `Terrain · ${displayedScene.name} · ${terrainProposal.candidate.layer.name} (${terrainProposal.candidate.layer.id})`
              : `Replace Blockout · ${displayedScene.name} (${sceneId}) · ${sceneTypes[displayedScene.blockout.profile]}`
          }
          compare={showingSaved}
          disabled={showingUpperArtwork || acknowledged !== proposal.id}
          toggle={() => setCompareSaved(showingSaved ? undefined : proposal.id)}
        >
          {terrainProposal && layersAboveReview && (
            <ActionButton
              aria-pressed={showingUpperArtwork}
              onClick={() =>
                setContextTerrain(showingUpperArtwork ? undefined : terrainProposal.id)
              }
            >
              Show artwork layers above
            </ActionButton>
          )}
        </ProposalReview>
      )}
      <div
        className="scene-editor"
        id={canvasPanelId}
        role="tabpanel"
        aria-labelledby={`${canvasPanelId}-${target}`}
      >
        <ToastRegion>
          <div role="status" aria-atomic="true">
            {editingAvailable && importNotice?.message}
          </div>
        </ToastRegion>
        <SceneViewport
          tileImageVersions={workspace.snapshot.tileImageVersions}
          cellInfoHost={cellInfoHost}
          revealCellInfo={() => {
            setInspectorScope("editing");
            setInspectorOpen(true);
          }}
          toolContext={brushHelp || toolContext}
          resolveBrush={brushHelp ? revealBrushControls : undefined}
          proposalId={showingSaved || showingUpperArtwork ? undefined : proposal?.id}
          reviewFrame={reviewFrame}
          terrainReview={terrainProposal?.candidate}
          scene={displayedScene}
          artwork={terrainProposal?.candidate.saved ?? savedBlockout ?? doc.baseline}
          exits={sceneExits}
          visibility={
            proposal?.kind === "Blockout"
              ? {
                  ...view,
                  blockout: true,
                  collision:
                    view.collision ||
                    !!savedBlockout?.blockout.collisionOverrides?.length ||
                    !!proposal.candidate.blockout.collisionOverrides?.length,
                }
              : terrainProposal
                ? { ...view, artwork: true }
                : target === "tileLayers" && moving && includeTerrain
                  ? { ...view, artwork: true, blockout: true }
                  : view
          }
          gbcFrame={showGbcViewport ? gbcCamera : undefined}
          gbcPeak={highlightPeak ? gbcEstimate : undefined}
          changeGbcOrigin={changeGbcOrigin}
          viewMenu={
            <div className="scene-view-buttons">
              <DisclosureSurface
                summary={
                  <>
                    <Eye size={15} aria-hidden="true" />
                    <ControlLabel>View</ControlLabel>
                  </>
                }
                key={target}
                ref={viewMenu}
                className="scene-view-menu"
              >
                <div className="scene-view-menu-panel">
                  <ViewToggle label="Tile grid" visible={grid} toggle={() => setGrid(!grid)} />
                  {canEditOverrides && (
                    <ViewToggle
                      label="Collision overlay"
                      visible={view.collision}
                      toggle={toggleCollision}
                    />
                  )}
                  <ViewToggle
                    label="GBC viewport"
                    visible={showGbcViewport}
                    toggle={() => {
                      if (showGbcViewport) setShowPeak(false);
                      setShowGbcViewport(!showGbcViewport);
                    }}
                  />
                  {sceneReferences
                    .filter(({ mode }) => mode !== target)
                    .map(({ key, label }) => (
                      <ViewToggle
                        key={key}
                        label={label}
                        accessibleLabel={`${label} reference`}
                        visible={view[key]}
                        toggle={() => setReference(key, !view[key])}
                      />
                    ))}
                </div>
              </DisclosureSurface>
              <GbcViewportControl
                viewMenu={viewMenu}
                diagnostics={{
                  bounds: gbcBounds,
                  origin: gbcCamera,
                  estimate: gbcEstimate,
                  highlightPeak,
                  changeOrigin: changeGbcOrigin,
                  reveal: spriteEditingBlocked ? undefined : revealContributor,
                  restore:
                    !spriteEditingBlocked && previousActors.length
                      ? () => inspectActors(previousActors)
                      : undefined,
                  togglePeak: () => {
                    if (!highlightPeak) setShowGbcViewport(true);
                    setShowPeak(!highlightPeak);
                  },
                }}
              />
            </div>
          }
          grid={grid}
          hand={!!proposal || hand}
          shape={shape}
          brushSize={canSizeBrush ? freehandBrushSize : 1}
          markerGrid={
            pickingMarker
              ? (collision, visibleTile) => (
                  <MarkerPlacementGrid
                    scene={doc.scene}
                    start={
                      finishSpawnPlacement
                        ? { ...visibleTile(markerStart), width: 1, height: 1 }
                        : markerStart
                    }
                    pointOnly={
                      !!finishSpawnPlacement ||
                      (markerDraft && elementKinds[markerDraft.kind].point)
                    }
                    choose={(area) => chooseMarkerArea(area, collision)}
                    cancel={cancelMarkerPick}
                  />
                )
              : undefined
          }
          bound={selectedArea}
          onSelectArea={(area) => {
            if (!targetId || target === "sprites") return;
            setToolFeedback("");
            if (area) workspace.tileAreaSelections.set(sceneId, { layerId: targetId, area });
            else if (storedArea) workspace.tileAreaSelections.delete(sceneId);
            else return;
            changed();
          }}
          cancelInteraction={cancelCanvasInteraction}
          rememberedCell={rememberedCell}
          rememberCell={rememberCell}
          editMarker={openMarker}
          cellActions={(point) => (
            <CellActions
              scene={doc.scene}
              point={point}
              disabled={saving}
              actorEditDisabledReason={
                doc.hasActorCanvasChanges
                  ? "Save sprite edits before editing actor properties."
                  : undefined
              }
              editObject={editObject}
            />
          )}
          stamp={
            !proposal && randomBrush && editableLayer
              ? {
                  pattern: randomBrush,
                  drag: true,
                  preview: (positions) =>
                    doc.previewRandomArtwork(editableLayer.id, randomBrush, positions),
                  commit: (positions) => {
                    if (inFlight.current) return false;
                    try {
                      doc.placeRandomArtwork(editableLayer.id, randomBrush, positions);
                      setError("");
                      changed();
                      return true;
                    } catch (err) {
                      setError((err as Error).message);
                      return false;
                    }
                  },
                }
              : !proposal && activePattern && !patternProblem && targetId
                ? {
                    pattern: activePattern,
                    drag: !pasting && !!activePattern.tiled,
                    preview: (position) =>
                      doc.previewPattern(targetId, activePattern, position, !pasting),
                    commit: (position) => placePattern(targetId, activePattern, position, !pasting),
                  }
                : undefined
          }
          camera={previewCamera ?? workspace.viewportCamera}
          editingAvailable={editingAvailable}
          brush={proposal ? undefined : brush}
          terrainBrush={showTerrainBrush || undefined}
          terrainCommitPending={saving && sceneEdits.matchingTerrain}
          terrainFeedback={showTerrainBrush ? toolFeedback : undefined}
          target={target}
          disabled={saving || !!proposal || (target === "sprites" && !!doc.pendingActorBatch)}
          hasKeyboardHelp={!!keyboardHelp}
          commit={(stroke, applied) => commit(stroke, shape === "fill", applied)}
          onStrokeStateChange={strokeStateChanged}
          placeSprite={
            target === "sprites" && !doc.pendingActorBatch
              ? activeSpriteTool === "place"
                ? addSprite
                : activeSpriteTool === "paste"
                  ? pasteActors
                  : undefined
              : undefined
          }
          stageSprite={
            target === "sprites" && activeSpriteTool === "place" && !doc.pendingActorBatch
              ? selectSpritePosition
              : undefined
          }
          spriteEditing={
            target === "sprites"
              ? {
                  tool: activeSpriteTool,
                  selected: selectedActors.map(({ id }) => id),
                  clipboard: workspace.actorClipboard,
                  select: selectActors,
                  move: moveActors,
                  movePreview: (point) => selectSpritePosition(point, true),
                  erase: eraseActors,
                  menu: (point, actor, choose, onPreview) => {
                    const subject =
                      actor && selectedActors.includes(actor)
                        ? selectedActors
                        : actor
                          ? [actor]
                          : [];
                    return (
                      <SceneTileMenu
                        sprites
                        blockout={false}
                        point={point}
                        markers={[]}
                        showCellInfo={() => {}}
                        disabledReason={(command) => {
                          if (command === "clear" && onPreview) return spriteEditingReason;
                          if (
                            command === "paste" &&
                            workspace.actorClipboard.length &&
                            !spritesFit(pasteSprites(workspace.actorClipboard, point), doc.scene)
                          )
                            return "Keep the full selection inside the scene.";
                          return spriteSelectionReason(
                            command === "move" ? "copy" : command,
                            subject,
                            false,
                          );
                        }}
                        edit={(command) =>
                          choose(() => {
                            if (command === "clear" && onPreview) eraseActors([], true);
                            else if (command === "move") {
                              selectActors(subject.map(({ id }) => id));
                              chooseSpriteTool("move");
                            } else spriteSelectionCommand(command, subject, point);
                          })
                        }
                      />
                    );
                  },
                }
              : undefined
          }
          sampleTile={!proposal && sampling ? sampleTile : undefined}
          tileMenu={proposal ? () => null : tileMenu}
          toggleGrid={() => setGrid(!grid)}
          tileMove={
            !proposal && moving
              ? {
                  mode:
                    activeTool === "marquee"
                      ? "marquee"
                      : target === "blockout"
                        ? "single"
                        : "rectangle",
                  layerId: moving,
                  selection: selectedArea,
                  includeTerrain: target === "tileLayers" && includeTerrain,
                  preview: (area, destination) =>
                    doc.previewAreaMove(
                      moving,
                      area,
                      destination,
                      target === "tileLayers" && includeTerrain,
                    ),
                  commit: (area, destination) =>
                    moveSelection(
                      moving,
                      area,
                      destination,
                      target === "tileLayers" && includeTerrain,
                    ),
                }
              : undefined
          }
          selectedSprite={target === "sprites" && activeSpriteTool === "place" ? sprite : undefined}
          spritePreview={target === "sprites" ? spritePreview : undefined}
        />
      </div>
      <aside
        className="scene-inspector"
        id={inspectorId}
        aria-label="Scene inspector"
        hidden={!inspectorOpen}
      >
        <SegmentedChoice
          label="Inspector scope"
          value={inspectorScope}
          options={[
            { value: "editing", label: "Editing" },
            { value: "details", label: "Details" },
          ]}
          onChange={setInspectorScope}
        />
        <div hidden={inspectorScope !== "details"}>
          <section className="scene-inspector-section scene-details" aria-label="Scene details">
            <InspectorHeading className="scene-detail-name" label={displayedScene.name}>
              <TooltipButton
                label="Rename scene…"
                aria-haspopup="dialog"
                disabled={saving || !!proposal}
                onClick={(event) => renameScene(event.currentTarget)}
              >
                <Pencil size={14} aria-hidden="true" />
              </TooltipButton>
            </InspectorHeading>
            <div className="scene-type-setting">
              <PopoverChoice
                controlRef={sceneTypeField}
                label="Scene type"
                menuLabel="Scene types"
                items={Object.entries(sceneTypes).map(([id, name]) => ({ id, name }))}
                value={displayedScene.blockout.profile}
                change={(profile) => {
                  if (
                    !isKeyOf(sceneTypes, profile) ||
                    !editBlockoutElement({ op: "profile", profile })
                  )
                    return;
                  restoreSceneTypeFocus.current = document.activeElement === sceneTypeField.current;
                  void saveSceneType();
                }}
                disabled={saving || !!proposal}
              />
              {sceneTypeError && (
                <div className="scene-type-feedback">
                  <p role="alert">{sceneTypeError}</p>
                  {target !== "blockout" && conflicts.blockout && (
                    <ConflictReview
                      saveResolution={saveResolution}
                      saved={conflicts.blockout}
                      doc={doc}
                      projectId={project.id}
                      target="blockout"
                      disabled={saving || !!proposal}
                    />
                  )}
                  <ActionButton
                    disabled={saving || !!proposal}
                    onClick={() => {
                      restoreSceneTypeFocus.current = true;
                      void saveSceneType();
                    }}
                  >
                    Retry scene type
                  </ActionButton>
                </div>
              )}
            </div>
            <div className="scene-detail-size">
              <span>Size</span>
              <span className="scene-detail-dimensions">
                {displayedScene.width} × {displayedScene.height} tiles
              </span>
              <TooltipButton
                label="Resize room…"
                aria-haspopup="dialog"
                disabled={saving || !!proposal}
                onClick={(event) => {
                  resizeTrigger.current = event.currentTarget;
                  setResizeOpen(true);
                }}
              >
                <Pencil size={14} aria-hidden="true" />
              </TooltipButton>
            </div>
          </section>
        </div>
        <div hidden={inspectorScope !== "editing"} inert={!!proposal}>
          {sampling && target === "tileLayers" && (
            <section className="scene-inspector-section">
              <PopoverChoice
                label="Sample source"
                menuLabel="Sample sources"
                value={topVisible ? "visible" : "active"}
                disabled={saving}
                items={[
                  { id: "active", name: "Active layer" },
                  { id: "visible", name: "Top visible artwork tile" },
                ]}
                change={(id) => setTopVisible(id === "visible")}
              />
            </section>
          )}
          {target === "blockout" && (
            <>
              <section className="scene-inspector-section">
                <InspectorHeading className="scene-terrain-heading" label="Terrain">
                  <TooltipButton
                    label="Terrain help"
                    className="scene-terrain-help-trigger"
                    popoverTarget={terrainHelpId}
                  >
                    <Info size={16} aria-hidden="true" />
                  </TooltipButton>
                </InspectorHeading>
                <p
                  id={terrainHelpId}
                  className="scene-terrain-help"
                  popover="auto"
                  role="note"
                  aria-label="Terrain behavior in Play"
                >
                  {doc.scene.blockout.profile === "logo" ? (
                    "Logo previews artwork only."
                  ) : (
                    <>
                      {terrain === "blocked"
                        ? "Solid terrain blocks movement."
                        : terrain === "one-way" && doc.scene.blockout.profile === "platformer"
                          ? "Land on this surface while descending. Jump through from below."
                          : terrain === "climb" && doc.scene.blockout.profile === "platformer"
                            ? "Hold Up or Down to climb here in Play."
                            : `${terrainKinds[terrain]} leaves movement open.`}{" "}
                      Collision overrides take precedence.{" "}
                      {doc.scene.blockout.profile === "top-down"
                        ? "Actor footprints block traversal."
                        : "Actor footprints do not block platformer movement."}{" "}
                      Stage-exit markers are planning notes. Enter a linked exit to travel to its
                      destination entrance in a platformer or top-down scene.
                    </>
                  )}
                </p>
                <Fieldset className="scene-brush-palette" aria-label="Terrain palette">
                  {Object.entries(terrainKinds).map(
                    ([kind, name]) =>
                      isKeyOf(terrainColors, kind) && (
                        <Button
                          type="button"
                          key={kind}
                          aria-pressed={!override && terrain === kind}
                          disabled={saving}
                          onClick={() => chooseTerrain(kind)}
                        >
                          <span
                            className="scene-terrain-swatch"
                            style={{ backgroundColor: terrainColors[kind] }}
                          />
                          <ControlLabel>{name}</ControlLabel>
                          {!override && terrain === kind && <Check size={14} aria-hidden="true" />}
                        </Button>
                      ),
                  )}
                </Fieldset>
              </section>
              {canEditOverrides && (
                <CollisionOverridePicker
                  value={override}
                  disabled={saving}
                  choose={(brush) => {
                    if (activeStroke.current) return;
                    chooseTerrainBrush(false);
                    setOverrideBrush(brush);
                    setReference("collision", true);
                  }}
                />
              )}
            </>
          )}
          {target === "tileLayers" && (
            <>
              <ArtworkLayers
                initialScrollTop={workspace.layerScrollTops.get(sceneId)}
                rememberScroll={(top) => workspace.layerScrollTops.set(sceneId, top)}
                layers={layers.slice().reverse()}
                active={layer?.id}
                disabled={saving}
                select={selectLayer}
                add={addLayer}
                reorder={reorderLayer}
                move={moveLayer}
                rename={renameLayer}
                lock={(id) => {
                  if (!activeStroke.current && !inFlight.current) {
                    doc.toggleLayerLock(id);
                    changed();
                  }
                }}
                toggle={(id) => editLayer(id, "toggle-layer")}
                remove={(id) => editLayer(id, "remove-layer")}
              />
              <ArtworkTiles
                cancelSheetSelection={cancelSheetSelection}
                requestedBy={tileRequest}
                endRequest={() => setTileRequest(undefined)}
                strokeSizeControl={
                  <PopoverChoice
                    label="Brush size"
                    menuLabel="Brush sizes"
                    value={brushSize}
                    items={brushSizes.map((id) => ({
                      id,
                      name: `${id} × ${id} ${brushUnit}${id === "1" ? "" : "s"}`,
                    }))}
                    change={(size) => {
                      if (saving || activeStroke.current) return;
                      const selected = brushSizes.find((id) => id === size);
                      if (selected) {
                        setToolFeedback("");
                        setBrushSize(selected);
                      }
                    }}
                    disabled={!canSizeBrush || saving || !!proposal}
                  />
                }
                choosePattern={(value) => {
                  if (inFlight.current || activeStroke.current) return;
                  setRandomChoices(undefined);
                  setTerrainSelection("");
                  chooseEditingTool("paint");
                  setPattern(value);
                }}
                patternBrush={pattern}
                randomChoices={randomChoices}
                chooseRandom={(choices) => {
                  if (inFlight.current || activeStroke.current) return;
                  setTerrainSelection("");
                  chooseEditingTool("paint");
                  setRandomChoices(choices);
                }}
                tiles={tileAssets}
                pack={workspace.artworkPack(sceneId, "tile")}
                choosePack={(id) => {
                  workspace.selectArtworkPack(sceneId, "tile", id);
                  changed();
                }}
                terrainSets={terrainSets}
                terrainValue={terrainSet ? terrainSelection : ""}
                chooseTerrain={chooseArtworkTerrain}
                selected={terrainSet || pattern || randomChoices ? "" : tile}
                revision={workspace.snapshot.revision}
                refreshCatalog={refreshTileCatalog}
                disabled={saving}
                loading={!assets && !assetError}
                choose={chooseTile}
                openImport={openArtworkImport}
                openManager={openImportManager}
                versions={workspace.snapshot.tileImageVersions}
                update={(pack, trigger) => {
                  if (inFlight.current || activeStroke.current) return;
                  updateTrigger.current = trigger;
                  setUpdatePack(pack);
                }}
              />
            </>
          )}
          {target === "sprites" && (
            <ProjectSprites
              sprites={spriteAssets}
              pack={workspace.artworkPack(sceneId, "sprite")}
              choosePack={(id) => {
                workspace.selectArtworkPack(sceneId, "sprite", id);
                changed();
              }}
              selected={spriteId}
              disabled={saving}
              loading={!assets && !assetError}
              choose={(id) => {
                if (inFlight.current || activeStroke.current || doc.pendingActorBatch) return;
                if (spriteId !== id) cancelPlacement();
                workspace.spritePalette.set(sceneId, id);
                setSpriteId(id);
                chooseSpriteTool("place");
              }}
              openImport={openArtworkImport}
              openManager={openImportManager}
            />
          )}
          {unconfirmedSave && (
            <div className="scene-feedback">
              <span role="status" className="scene-draft">
                Save outcome unconfirmed
              </span>
            </div>
          )}
          <div aria-live="polite">
            {!showTerrainBrush && toolFeedback && (
              <span className="scene-feedback">{toolFeedback}</span>
            )}
          </div>
        </div>
        <div className="scene-feedback">
          {target !== "blockout" && assetError && <p role="alert">{assetError}</p>}
          {error && <p role="alert">{error}</p>}
          {exportError && <p role="alert">{exportError}</p>}
          {error && reviewActorSave && (
            <ActionButton
              variant="plain"
              type="button"
              disabled={saving}
              onClick={reviewSavedActors}
            >
              Review latest
            </ActionButton>
          )}
          {error &&
            blockedHistory &&
            doc.artworkHistory(blockedHistory.direction) === blockedHistory.edit && (
              <ActionButton
                variant="plain"
                type="button"
                disabled={saving}
                onClick={() => skipHistory(blockedHistory.direction, blockedHistory.edit)}
              >
                Skip history entry
              </ActionButton>
            )}
          {target !== "sprites" && conflicts[target] && canSaveLayers(target) && (
            <ConflictReview
              saveResolution={saveResolution}
              key={target}
              saved={conflicts[target]}
              doc={doc}
              projectId={project.id}
              target={target}
              disabled={saving || !!proposal}
            />
          )}
        </div>
        {canvasAction && (
          <div
            className={`scene-feedback ${target === "blockout" ? "scene-blockout-action" : "scene-artwork-action"}`}
          >
            {canvasAction}
          </div>
        )}
        <div hidden={inspectorScope !== "editing"} inert={!!proposal}>
          {keyboardHelp && (
            <span id="scene-canvas-keys" hidden>
              {keyboardHelp}
            </span>
          )}
          {target === "sprites" && doc.scene.actors.length > 0 && (
            <ActorInspector
              activeStroke={activeStroke}
              workspace={workspace}
              changed={changed}
              initialScrollTop={workspace.actorScrollTops.get(sceneId)}
              rememberScroll={(top) => workspace.actorScrollTops.set(sceneId, top)}
              scene={doc.scene}
              selected={selectedActors}
              selectedIds={selectedIds}
              disabled={spriteEditingBlocked}
              dirty={doc.hasActorCanvasChanges}
              positionPending={(pending) => {
                doc.actorPositionInput = pending;
                changed();
              }}
              inspect={(id) => inspectActors([id])}
              move={moveActors}
              properties={(id, trigger) => editObject("artwork", id, trigger)}
            />
          )}
          <section
            ref={setCellInfoHost}
            tabIndex={-1}
            className="scene-inspector-section scene-cell-info"
            aria-label="Cell info"
          />
          {target === "blockout" && (
            <BlockoutElements
              selection={selectedArea}
              addButton={addMarkerButton}
              picking={pickingMarker}
              add={() => {
                if (pickingMarker) cancelMarkerPick();
                else if (!activeStroke.current) {
                  markerTrigger.current = addMarkerButton.current;
                  if (selectedArea) chooseMarkerArea(selectedArea);
                  else setPickingMarker(true);
                }
              }}
              scene={displayedScene}
              disabled={saving}
              edit={openMarker}
            />
          )}
          {target === "blockout" && doc.scene.blockout.profile === "platformer" && (
            <PlatformerChecks scene={doc.scene} settings={workspace.snapshot.project.settings} />
          )}
        </div>
        {detachedDrafts}
      </aside>
      {resizeOpen && (
        <ResizeRoom
          scene={doc.scene}
          dirty={doc.hasUnresolvedEdits || doc.dirty}
          busy={saving}
          close={() => {
            setResizeOpen(false);
            resizeTrigger.current?.focus();
          }}
          save={async (size) => {
            if (inFlight.current) return false;
            inFlight.current = true;
            setSaving(true);
            try {
              await resizeScene(workspace, sceneId, size);
              changed();
              return true;
            } finally {
              inFlight.current = false;
              setSaving(false);
            }
          }}
        />
      )}
      {markerDraft && !pickingMarker && (
        <ElementDialog
          draft={markerDraft}
          change={setMarkerDraft}
          pick={() => setPickingMarker(true)}
          edit={editBlockoutElement}
          close={closeMarkerEditor}
        />
      )}
      {updatePack && (
        <TilesetUpdateDialog
          workspace={workspace}
          pack={updatePack}
          dismiss={() => setUpdatePack(undefined)}
          changed={changed}
        />
      )}
      {manageOpen && (
        <ManageImports
          assets={[...library.values()]}
          revision={workspace.snapshot.revision}
          hasDrafts={workspace.dirtySceneIds.size > 0}
          dismiss={() => setManageOpen(false)}
          openScene={(id) => openScene(id, target)}
          remove={async (packId, revision) => {
            if (inFlight.current || activeStroke.current)
              throw Error("Wait for the edit to finish.");
            inFlight.current = true;
            setSaving(true);
            try {
              await deleteSceneArtwork(workspace, packId, revision);
              setImportedAssets((current) => current.filter((asset) => asset.packId !== packId));
            } finally {
              inFlight.current = false;
              setSaving(false);
              changed();
            }
          }}
        />
      )}
      {importOpen && (
        <ArtworkImport
          initialKind={target === "sprites" ? "sprite" : "tiles"}
          upload={importArtwork}
          dismiss={() => setImportOpen(false)}
        />
      )}
    </div>
  );
}

function ViewToggle({
  label,
  accessibleLabel,
  visible,
  toggle,
}: {
  label: string;
  accessibleLabel?: string;
  visible: boolean;
  toggle: () => void;
}) {
  const Icon = visible ? Eye : EyeOff;
  return (
    <Button
      type="button"
      className="scene-reference-toggle"
      aria-label={accessibleLabel}
      aria-pressed={visible}
      onClick={toggle}
    >
      <Icon size={15} aria-hidden="true" />
      <span>{label}</span>
    </Button>
  );
}
