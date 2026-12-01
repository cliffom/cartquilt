import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import {
  ArrowLeft,
  Box,
  Check,
  Grid2X2,
  Layers,
  Upload,
  Download,
  Eraser,
  Move,
  Paintbrush,
  Pipette,
  Redo2,
  Save,
  Undo2,
} from "lucide-react";
import {
  artworkImage,
  loadArtworkAssets,
  type ActorHistoryEdit,
  type ActorGeometryEdit,
  type ArtworkAsset,
} from "../artwork-model.js";
import { fitsScene } from "../artwork-preview.js";
import type { CollisionOverrideBrush } from "../blockout-paint.js";
import {
  collisionOverrideKinds,
  isKeyOf,
  movementProfiles,
  type BlockoutElementEdit,
  terrainKinds,
  type TerrainKind,
} from "../blockout-model.js";
import { sceneConnections } from "../connections.js";
import type { TileArea } from "../grid-geometry.js";
import type { HistoryDirection, Point, Scene, SceneLayer, Workspace } from "../model.js";
import { pixelsPerTile } from "../project-constants.js";
import { downloadTiledScene } from "../tiled-export.js";
import { ArtworkLayers, ArtworkTiles } from "./artwork-inspector.js";
import { ArtworkImport } from "./artwork-import.js";
import { BlockoutElements } from "./blockout-elements.js";
import { terrainColors, type Stroke } from "./blockout-renderer.js";
import { SceneViewport, type StrokeState } from "./scene-viewport.js";
import { TooltipButton } from "./tooltip-button.js";
import { SceneImage } from "./world-map.js";
import {
  ActorHistoryConflict,
  importSceneArtwork,
  reviewLatestScene,
  RevisionConflict,
  SceneLayerConflict,
  saveActorGeometry,
  saveSceneActorEdit,
  saveSceneLayer,
  type ArtworkImportRequest,
} from "./world-service.js";

type SceneTarget = SceneLayer | "sprites";
type ArtworkTool = "paint" | "erase" | "sample" | "move";

const artworkTools = [
  { id: "paint", name: "Brush", shortcut: "B", Icon: Paintbrush },
  { id: "erase", name: "Eraser", shortcut: "E", Icon: Eraser },
  { id: "sample", name: "Eyedropper", shortcut: "I", Icon: Pipette },
  { id: "move", name: "Move", shortcut: "V", Icon: Move },
] as const;

export function SceneDesk({
  workspace,
  sceneId,
  heading,
  back,
  saving,
  setSaving,
  changed,
  onDraftDetached,
  sceneTools,
  detachedDrafts,
  actors,
}: {
  workspace: Workspace;
  sceneId: string;
  heading: Ref<HTMLHeadingElement>;
  back: () => void;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  changed: () => void;
  onDraftDetached: () => void;
  sceneTools: ReactNode;
  detachedDrafts: ReactNode;
  actors: ReactNode;
}) {
  const doc = workspace.documentFor(sceneId);
  const project = workspace.snapshot.project;
  const sceneExits = useMemo(
    () => sceneConnections(project).filter((link) => link.source.id === sceneId),
    [project, sceneId],
  );
  const [terrain, setTerrain] = useState<TerrainKind>("blocked");
  const [erase, setErase] = useState(false);
  const [overrideBrush, setOverrideBrush] = useState<CollisionOverrideBrush>();
  const [showCollision, setShowCollision] = useState(false);
  const canEditOverrides = doc.scene.blockout.profile === "top-down";
  const override = canEditOverrides ? overrideBrush : undefined;
  const [artworkTool, setArtworkTool] = useState<ArtworkTool>("paint");
  const [sampleFeedback, setSampleFeedback] = useState("");
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [target, setTarget] = useState<SceneTarget>("blockout");
  const [saved, setSaved] = useState<SceneTarget>();
  const [conflict, setConflict] = useState<{ scene: Scene; target: SceneLayer }>();
  const [assets, setAssets] = useState<ArtworkAsset[]>();
  const [importedAssets, setImportedAssets] = useState<ArtworkAsset[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [importStatus, setImportStatus] = useState("");
  const [assetError, setAssetError] = useState("");
  const [tile, setTile] = useState("");
  const [spriteId, setSpriteId] = useState("");
  const [placement, setPlacement] = useState<{ point: Point; actorId: string }>();
  const [reviewActorSave, setReviewActorSave] = useState(false);
  const [blockedHistory, setBlockedHistory] = useState<{
    direction: HistoryDirection;
    edit: ActorHistoryEdit | ActorGeometryEdit;
  }>();
  const library = new Map(assets?.map((asset) => [asset.id, asset]));
  for (const asset of importedAssets) library.set(asset.id, asset);
  const sprite = library.get(spriteId);
  const spritePreview = sprite && placement ? { asset: sprite, ...placement } : undefined;
  const label = target === "blockout" ? "blockout" : target === "sprites" ? "sprite" : "artwork";
  const selectedLayer = workspace.tileLayerSelections.get(sceneId);
  const layers = doc.scene.tileLayers;
  const layer =
    layers.find((item) => item.id === selectedLayer) ??
    layers.filter((item) => !item.hidden).at(-1) ??
    layers.at(-1);
  const editableLayer = layer?.hidden ? undefined : layer;
  const brush =
    target === "blockout"
      ? override
        ? { target, override }
        : { target, terrain: erase ? ("erase" as const) : terrain }
      : target === "tileLayers" &&
          editableLayer &&
          (artworkTool === "erase" || (artworkTool === "paint" && tile))
        ? { target, layerId: editableLayer.id, tile: artworkTool === "erase" ? undefined : tile }
        : undefined;
  const activeStroke = useRef(false);
  const saveAfterStroke = useRef(false);
  const inFlight = useRef(false);
  const historyToolbar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (target === "blockout" || assets) return;
    const controller = new AbortController();
    setAssetError("");
    void loadArtworkAssets(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setAssets(result);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setAssetError(err.message);
      });
    return () => controller.abort();
  }, [target, assets]);

  const tileAssets = [...library.values()].filter((asset) => asset.kind === "tile");
  const spriteAssets = [...library.values()].filter((asset) => asset.kind === "sprite");
  const sampling = target === "tileLayers" && artworkTool === "sample" && !!editableLayer;
  const moving = target === "tileLayers" && artworkTool === "move" && editableLayer;
  const areaSelection = workspace.tileAreaSelections.get(sceneId);

  function chooseArtworkTool(tool: ArtworkTool) {
    if (inFlight.current || activeStroke.current) return;
    setArtworkTool(tool);
    setSampleFeedback("");
  }

  function sampleTile(point: Point) {
    if (inFlight.current || activeStroke.current || !editableLayer) return;
    const id = doc.sampleTile(editableLayer.id, point);
    if (!id) {
      setSampleFeedback("There’s no tile on the active layer at this cell.");
      return;
    }
    setTile(id);
    setArtworkTool("paint");
    setSampleFeedback(`Sampled ${library.get(id)?.name ?? id}.`);
  }

  function moveArtwork(layerId: string, area: TileArea, destination: Point) {
    if (inFlight.current) return false;
    try {
      if (!doc.moveTiles(layerId, area, destination)) return false;
      setError("");
      changed();
      return true;
    } catch (err) {
      setError((err as Error).message);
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
      setImportStatus(`Imported ${counts.join(" and ")}.`);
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
    setSampleFeedback("");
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
    const edited = layers.find((item) => item.id === id);
    if (
      !edited ||
      (op === "remove-layer" && !window.confirm(`Delete the “${edited.name}” tile layer?`))
    )
      return false;
    if (layer) workspace.tileLayerSelections.set(sceneId, layer.id);
    doc.editTileLayer({ op, layerId: id });
    setError("");
    setSampleFeedback("");
    changed();
    return true;
  }

  function openArtworkImport() {
    if (saving || activeStroke.current || inFlight.current) return;
    setImportStatus("");
    setImportOpen(true);
  }
  function chooseTerrainBrush(eraseTerrain: boolean) {
    setOverrideBrush(undefined);
    setErase(eraseTerrain);
  }

  function toggleCollision() {
    if (activeStroke.current) return;
    if (showCollision) setOverrideBrush(undefined);
    setShowCollision(!showCollision);
  }

  function commit({ cells, brush }: Stroke) {
    if (inFlight.current) return false;
    try {
      if (brush.target === "blockout") {
        if (brush.override) doc.paintCollisionOverrides(cells, brush.override);
        else doc.paintBlockout(cells, brush.terrain);
      } else doc.paintTiles(brush.layerId, brush.tile, cells);
      changed();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  }
  function selectSpritePosition(point: Point) {
    if (inFlight.current || !sprite) return;
    if (!fitsScene(sprite, point, doc.scene)) {
      setError("The sprite needs room for its full image inside the scene.");
      return;
    }
    setError("");
    const pending = doc.pendingSpritePlacement(
      ({ sprite: id, area }) => id === sprite.id && area.x === point.x && area.y === point.y,
    );
    setPlacement((current) =>
      current?.point.x === point.x && current.point.y === point.y
        ? current
        : {
            point,
            actorId: pending?.actorId ?? `actor-${crypto.randomUUID().replaceAll("-", "")}`,
          },
    );
  }
  function cancelPlacement() {
    if (inFlight.current) return;
    setPlacement(undefined);
    setError("");
    setReviewActorSave(false);
  }
  async function changeActor(
    edit: ActorHistoryEdit | ActorGeometryEdit,
    direction?: HistoryDirection,
  ) {
    inFlight.current = true;
    setSaving(true);
    setError("");
    setBlockedHistory(undefined);
    try {
      const outcome =
        edit.op === "edit-actor"
          ? await saveActorGeometry(workspace, sceneId, edit, direction)
          : await saveSceneActorEdit(workspace, sceneId, edit, direction);
      setSaved("sprites");
      if (edit.op === "place-sprite")
        setPlacement((current) => (current?.actorId === edit.actorId ? undefined : current));
      if (outcome === "placement-changed")
        setError("This sprite was saved and then changed on disk. Its saved actor was kept.");
      setReviewActorSave(false);
      changed();
    } catch (err) {
      setError(`Could not ${direction ?? "save sprite"}. ${(err as Error).message}`);
      setReviewActorSave(err instanceof RevisionConflict || err instanceof TypeError);
      if (
        edit.op === "place-sprite" &&
        direction === "undo" &&
        !doc.pendingSpritePlacement(({ actorId }) => actorId === edit.actorId)
      )
        setPlacement((current) => (current?.actorId === edit.actorId ? undefined : current));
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
      setSaving(false);
    }
  }
  function skipHistory(direction: HistoryDirection, edit: ActorHistoryEdit | ActorGeometryEdit) {
    if (inFlight.current || activeStroke.current || !doc.skipActorHistory(direction, edit)) return;
    setBlockedHistory(undefined);
    setError("");
    if (edit.op === "place-sprite")
      setPlacement((current) => (current?.actorId === edit.actorId ? undefined : current));
    changed();
    requestAnimationFrame(() => {
      const toolbar = historyToolbar.current;
      const next = toolbar?.querySelector<HTMLButtonElement>(
        `button[data-history="${direction}"]:not(:disabled)`,
      );
      (next ?? toolbar?.querySelector<HTMLButtonElement>("button:not(:disabled)"))?.focus();
    });
  }
  async function reviewSavedActors() {
    if (inFlight.current || activeStroke.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      await reviewLatestScene(workspace, sceneId);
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
  function history(direction: HistoryDirection) {
    if (inFlight.current || activeStroke.current) return;
    if (
      target === "sprites" &&
      spritePreview &&
      (direction === "redo" ||
        !doc.pendingSpritePlacement(({ actorId }) => actorId === spritePreview.actorId))
    ) {
      if (direction === "undo") cancelPlacement();
      return;
    }
    const edit = doc.artworkHistory(direction);
    if (
      edit?.op === "remove-actor" ||
      edit?.op === "restore-actor" ||
      edit?.op === "place-sprite" ||
      edit?.op === "edit-actor"
    ) {
      void changeActor(edit, direction);
      return;
    }
    workspace.restoreSceneDraft(sceneId, direction);
    setError("");
    setBlockedHistory(undefined);
    changed();
  }
  async function save() {
    if (inFlight.current) return;
    if (activeStroke.current) {
      saveAfterStroke.current = true;
      return;
    }
    if (target === "sprites") {
      if (spritePreview)
        await changeActor({
          op: "place-sprite",
          actorId: spritePreview.actorId,
          sprite: spritePreview.asset.id,
          area: { ...spritePreview.point, width: 1, height: 1 },
        });
      return;
    }
    if (!doc.hasLayerChanges(target)) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    setConflict(undefined);
    setReviewActorSave(false);
    setBlockedHistory(undefined);
    try {
      const outcome = await saveSceneLayer(workspace, sceneId, target);
      if (outcome === "detached") onDraftDetached();
      else {
        setSaved(target);
        changed();
      }
    } catch (err) {
      setError(`Could not save ${label}. ${(err as Error).message}`);
      if (err instanceof SceneLayerConflict) setConflict({ scene: err.saved, target });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }
  function strokeStateChanged(state: StrokeState) {
    activeStroke.current = state === "active";
    if (activeStroke.current || !saveAfterStroke.current) return;
    saveAfterStroke.current = false;
    if (state === "committed") void save();
  }
  async function exportScene() {
    if (exporting || inFlight.current || saving) return;
    setExporting(true);
    setExportError("");
    try {
      await downloadTiledScene(sceneId);
    } catch (err) {
      setExportError(`Could not export to Tiled. ${(err as Error).message}`);
    } finally {
      setExporting(false);
    }
  }
  function chooseTerrain(kind: TerrainKind) {
    if (activeStroke.current || saving) return;
    setTerrain(kind);
    chooseTerrainBrush(false);
  }
  function chooseTile(id: string) {
    if (activeStroke.current || saving) return;
    setTile(id);
    chooseArtworkTool("paint");
  }
  function editBlockoutElement(operation: BlockoutElementEdit) {
    if (inFlight.current || activeStroke.current) return false;
    doc.editBlockoutElement(operation);
    setError("");
    changed();
    return true;
  }
  const sceneDraft = [
    doc.hasLayerChanges("blockout") && "blockout",
    doc.hasLayerChanges("tileLayers") && "artwork",
    spritePreview && "sprite",
  ]
    .filter(Boolean)
    .join(", ");
  const canvasAction =
    target === "blockout"
      ? override === "clear"
        ? "Clear override"
        : override
          ? collisionOverrideKinds[override]
          : erase
            ? "Erase terrain"
            : `Paint · ${terrainKinds[terrain]}`
      : target === "sprites"
        ? sprite
          ? "Preview sprite"
          : "Choose a sprite"
        : !editableLayer
          ? layer
            ? "Layer hidden"
            : ""
          : artworkTool === "erase"
            ? "Erase tiles"
            : artworkTool === "sample"
              ? "Sample tile"
              : artworkTool === "move"
                ? "Select and move"
                : tile
                  ? (library.get(tile)?.name ?? tile)
                  : "Choose a tile";
  const keyboardHelp = saving
    ? undefined
    : target === "sprites"
      ? sprite && "Click or use arrow keys and Enter to preview a position."
      : moving
        ? "Drag to select, then drag inside to move. Use Enter to mark corners and Shift + arrows to move."
        : sampling
          ? "Click or use arrow keys and Enter to sample from the active layer."
          : brush && "Arrow keys select a tile. Enter applies the brush.";
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Desk shortcuts are delegated from its focusable controls.
    <div
      className="world-detail scene-desk"
      onKeyDown={(e) => {
        if (
          importOpen ||
          e.target instanceof HTMLSelectElement ||
          (e.target instanceof HTMLElement && e.target.closest("dialog"))
        )
          return;
        const key = e.key.toLowerCase();
        if ((e.metaKey || e.ctrlKey) && (key === "s" || key === "z" || key === "y")) {
          e.preventDefault();
          if (key === "s") void save();
          else history(key === "y" || e.shiftKey ? "redo" : "undo");
        } else if (key === "escape" && target === "sprites") {
          cancelPlacement();
        } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          if (target === "blockout" && (key === "b" || key === "e"))
            chooseTerrainBrush(key === "e");
          if (target === "tileLayers" && editableLayer) {
            if (key === "b") chooseArtworkTool("paint");
            if (key === "e") chooseArtworkTool("erase");
            if (key === "i") chooseArtworkTool("sample");
            if (key === "v") chooseArtworkTool("move");
          }
        }
      }}
    >
      <div className="world-toolbar scene-command-bar" ref={historyToolbar}>
        <button
          type="button"
          className="scene-back"
          aria-label="World map"
          title="World map"
          onClick={back}
          disabled={saving}
        >
          <ArrowLeft size={16} />
        </button>
        <div className="scene-title">
          <h2 ref={heading} tabIndex={-1}>
            {doc.scene.name}
          </h2>
          <span>
            {doc.scene.width} × {doc.scene.height} tiles
          </span>
        </div>
        <span
          className="scene-save-state"
          data-draft={!!sceneDraft}
          title={sceneDraft ? `Unsaved ${sceneDraft}` : undefined}
        >
          {saving ? "Saving…" : sceneDraft ? "Draft" : "Saved"}
        </span>
        <div className="scene-command-actions">
          <button
            type="button"
            data-history="undo"
            onClick={() => history("undo")}
            disabled={
              saving ||
              (!(target === "sprites" && spritePreview) &&
                !doc.hasDraftHistory("undo") &&
                !doc.artworkHistory("undo"))
            }
            title="Undo (Ctrl/⌘+Z)"
          >
            <Undo2 size={14} />
            <span className="scene-icon-label">Undo</span>
          </button>
          <button
            type="button"
            data-history="redo"
            onClick={() => history("redo")}
            disabled={
              saving ||
              (target === "sprites" && !!spritePreview) ||
              (!doc.hasDraftHistory("redo") && !doc.artworkHistory("redo"))
            }
            title="Redo (Ctrl/⌘+Shift+Z)"
          >
            <Redo2 size={14} />
            <span className="scene-icon-label">Redo</span>
          </button>
          <button
            type="button"
            className="world-primary"
            onClick={save}
            disabled={
              saving || (target === "sprites" ? !spritePreview : !doc.hasLayerChanges(target))
            }
            title="Save (Ctrl/⌘+S)"
          >
            <Save size={14} />
            Save {label}
          </button>
        </div>
      </div>
      <div className="scene-rail">
        <fieldset className="scene-target" aria-label="Editing target">
          <button
            type="button"
            aria-pressed={target === "blockout"}
            disabled={saving}
            onClick={() => {
              if (!activeStroke.current) setTarget("blockout");
            }}
          >
            <Grid2X2 size={17} />
            Blockout
          </button>
          <button
            type="button"
            aria-pressed={target === "tileLayers"}
            disabled={saving}
            onClick={() => {
              if (!activeStroke.current) setTarget("tileLayers");
            }}
          >
            <Layers size={17} />
            Artwork
          </button>
          <button
            type="button"
            aria-pressed={target === "sprites"}
            disabled={saving}
            onClick={() => {
              if (!activeStroke.current) setTarget("sprites");
            }}
          >
            <Box size={17} />
            Sprites
          </button>
        </fieldset>
      </div>
      <div className="scene-editor">
        <div
          className={target === "sprites" ? "scene-options" : "scene-options scene-paint-options"}
        >
          {target === "sprites" && <span className="scene-action">{canvasAction}</span>}
          {target === "blockout" ? (
            <>
              <fieldset className="scene-paint-tools" aria-label="Canvas tools">
                <TooltipButton
                  label="Brush"
                  tooltip="Brush (B)"
                  aria-pressed={!override && !erase}
                  disabled={saving}
                  onClick={() => chooseTerrainBrush(false)}
                >
                  <Paintbrush size={16} aria-hidden="true" />
                </TooltipButton>
                <TooltipButton
                  label="Eraser"
                  tooltip="Eraser (E)"
                  aria-pressed={!override && erase}
                  disabled={saving}
                  onClick={() => chooseTerrainBrush(true)}
                >
                  <Eraser size={16} aria-hidden="true" />
                </TooltipButton>
              </fieldset>
              <span className="scene-blockout-action" title={canvasAction}>
                {canvasAction}
              </span>
            </>
          ) : target === "tileLayers" ? (
            <>
              <fieldset className="scene-paint-tools" aria-label="Canvas tools">
                {artworkTools.map(({ id, name, shortcut, Icon }) => (
                  <TooltipButton
                    key={id}
                    label={name}
                    tooltip={`${name} (${shortcut})`}
                    aria-pressed={artworkTool === id}
                    disabled={saving || !editableLayer}
                    onClick={() => chooseArtworkTool(id)}
                  >
                    <Icon size={16} aria-hidden="true" />
                  </TooltipButton>
                ))}
              </fieldset>
              {canvasAction && (
                <div className="scene-artwork-action">
                  {artworkTool === "paint" && editableLayer && tile && (
                    <img className="scene-tile-swatch" src={artworkImage("tile", tile)} alt="" />
                  )}
                  <span title={layer?.name}>
                    {canvasAction}
                    {editableLayer && ` · ${editableLayer.name}`}
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="scene-brush">
              <div className="scene-terrain">
                <label htmlFor="scene-project-sprite">Project sprite</label>
                <select
                  id="scene-project-sprite"
                  value={spriteId}
                  disabled={saving || !spriteAssets.length}
                  onChange={(event) => {
                    setSpriteId(event.currentTarget.value);
                    cancelPlacement();
                  }}
                >
                  <option value="">
                    {spriteAssets.length || assets
                      ? "Choose sprite"
                      : assetError
                        ? "Sprites unavailable"
                        : "Loading sprites…"}
                  </option>
                  {spriteAssets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.name}
                    </option>
                  ))}
                </select>
              </div>
              {spritePreview && (
                <button type="button" disabled={saving} onClick={cancelPlacement}>
                  Cancel preview
                </button>
              )}
            </div>
          )}
        </div>
        <SceneViewport
          scene={doc.scene}
          artwork={doc.baseline}
          exits={sceneExits}
          showCollision={showCollision}
          toggleCollision={toggleCollision}
          markers={
            target === "blockout" && (
              <BlockoutElements scene={doc.scene} disabled={saving} edit={editBlockoutElement} />
            )
          }
          camera={workspace.viewportCamera}
          brush={brush}
          target={target === "sprites" ? "tileLayers" : target}
          disabled={saving}
          hasKeyboardHelp={!!keyboardHelp}
          commit={commit}
          onStrokeStateChange={strokeStateChanged}
          placeSprite={target === "sprites" ? selectSpritePosition : undefined}
          sampleTile={sampling ? sampleTile : undefined}
          tileMove={
            moving
              ? {
                  layerId: moving.id,
                  selection: areaSelection?.layerId === moving.id ? areaSelection.area : undefined,
                  select: (area) => {
                    if (area)
                      workspace.tileAreaSelections.set(sceneId, { layerId: moving.id, area });
                    else workspace.tileAreaSelections.delete(sceneId);
                    changed();
                  },
                  preview: (area, destination) => doc.previewTileMove(moving.id, area, destination),
                  commit: (area, destination) => moveArtwork(moving.id, area, destination),
                }
              : undefined
          }
          spritePreview={target === "sprites" ? spritePreview : undefined}
        />
      </div>
      <aside className="scene-inspector" aria-label="Scene inspector">
        <div className="scene-inspector-title">Inspector</div>
        {target === "blockout" && (
          <>
            <section className="scene-inspector-section">
              <h3>Terrain</h3>
              <fieldset className="scene-terrain-palette" aria-label="Terrain palette">
                {Object.entries(terrainKinds).map(
                  ([kind, name]) =>
                    isKeyOf(terrainColors, kind) && (
                      <button
                        type="button"
                        key={kind}
                        aria-pressed={terrain === kind}
                        disabled={saving}
                        onClick={() => chooseTerrain(kind)}
                      >
                        <span
                          className="scene-terrain-swatch"
                          style={{ backgroundColor: terrainColors[kind] }}
                        />
                        <span>{name}</span>
                        {terrain === kind && <Check size={14} aria-hidden="true" />}
                      </button>
                    ),
                )}
              </fieldset>
            </section>
            <section className="scene-inspector-section scene-override">
              <div className="scene-terrain">
                <label htmlFor="scene-collision-override">Brush action</label>
                <select
                  id="scene-collision-override"
                  value={override ?? ""}
                  disabled={saving || !canEditOverrides}
                  title={canEditOverrides ? undefined : "Available for top-down scenes"}
                  onChange={(event) => {
                    if (activeStroke.current) return;
                    const value = event.currentTarget.value;
                    const tool =
                      value === "clear" || isKeyOf(collisionOverrideKinds, value)
                        ? value
                        : undefined;
                    setOverrideBrush(tool);
                    if (tool) setShowCollision(true);
                  }}
                >
                  <option value="">{erase ? "Erase terrain" : "Paint terrain"}</option>
                  {Object.entries(collisionOverrideKinds).map(([kind, label]) => (
                    <option key={kind} value={kind}>
                      {label}
                    </option>
                  ))}
                  <option value="clear">Clear override</option>
                </select>
              </div>
            </section>
          </>
        )}
        {target === "tileLayers" && (
          <>
            <ArtworkLayers
              layers={layers.slice().reverse()}
              active={layer?.id}
              disabled={saving}
              select={selectLayer}
              add={addLayer}
              reorder={reorderLayer}
              move={moveLayer}
              rename={renameLayer}
              toggle={(id) => editLayer(id, "toggle-layer")}
              remove={(id) => editLayer(id, "remove-layer")}
            />
            <ArtworkTiles
              tiles={tileAssets}
              selected={tile}
              disabled={saving}
              loading={!assets && !assetError}
              choose={chooseTile}
              openImport={openArtworkImport}
            />
          </>
        )}
        <div
          className="scene-feedback"
          data-idle={!saving && !importStatus && !sceneDraft && saved !== target}
        >
          {importStatus && <span role="status">{importStatus}</span>}
          <span
            role="status"
            className={
              (target === "sprites" ? spritePreview : doc.hasLayerChanges(target))
                ? "scene-draft"
                : undefined
            }
          >
            {saving
              ? `Saving ${label}…`
              : target === "sprites"
                ? spritePreview
                  ? `Sprite preview at (${spritePreview.point.x * pixelsPerTile}, ${spritePreview.point.y * pixelsPerTile}) px`
                  : saved === target
                    ? "Sprite edits saved"
                    : ""
                : doc.layerDirty(target)
                  ? `Unsaved ${label}`
                  : doc.pendingLayers[target]
                    ? "Save outcome unconfirmed"
                    : saved === target
                      ? `${target === "blockout" ? "Blockout" : "Artwork"} saved`
                      : `${target === "blockout" ? "Blockout" : "Artwork"} up to date`}
          </span>
        </div>
        <div className="scene-feedback">
          {target !== "blockout" && assetError && <p role="alert">{assetError}</p>}
          {target === "tileLayers" && <span aria-live="polite">{sampleFeedback}</span>}
          {error && <p role="alert">{error}</p>}
          {exportError && <p role="alert">{exportError}</p>}
          {error && reviewActorSave && (
            <button type="button" disabled={saving} onClick={reviewSavedActors}>
              Review latest
            </button>
          )}
          {error &&
            blockedHistory &&
            doc.artworkHistory(blockedHistory.direction) === blockedHistory.edit && (
              <button
                type="button"
                disabled={saving}
                onClick={() => skipHistory(blockedHistory.direction, blockedHistory.edit)}
              >
                Skip history entry
              </button>
            )}
          {conflict?.target === target && (
            <SceneConflictComparison saved={conflict.scene} draft={doc.scene} target={target} />
          )}
        </div>
        {(target === "sprites" || keyboardHelp) && (
          <section
            className={target === "sprites" ? "scene-inspector-section" : "scene-blockout-help"}
          >
            {target === "sprites" && <h3>Sprite placement</h3>}
            {target === "sprites" && sprite && (
              <div className="scene-sprite-choice">
                <img className="scene-tile-swatch" src={artworkImage("sprite", sprite.id)} alt="" />
                <span>{sprite.name}</span>
              </div>
            )}
            {keyboardHelp && <span id="blockout-keys">{keyboardHelp}</span>}
          </section>
        )}
        {actors}
        {target === "sprites" && (
          <section className="scene-inspector-section scene-io" aria-label="Import artwork">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-disabled={saving}
              onClick={openArtworkImport}
            >
              <Upload size={15} />
              Import PNG artwork
            </button>
          </section>
        )}
        {target === "blockout" && (
          <details className="scene-inspector-section scene-more">
            <summary>Scene settings</summary>
            <label className="scene-picker">
              Movement profile
              <select
                value={doc.scene.blockout.profile}
                disabled={saving}
                onChange={(event) => {
                  const profile = event.currentTarget.value;
                  if (isKeyOf(movementProfiles, profile))
                    editBlockoutElement({ op: "profile", profile });
                }}
              >
                {Object.entries(movementProfiles).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </details>
        )}
        <details className="scene-inspector-section scene-more">
          <summary>Scene actions</summary>
          {sceneTools}
          <div className="scene-terrain scene-export">
            <button
              type="button"
              onClick={exportScene}
              aria-disabled={saving || exporting}
              aria-describedby="scene-export-note"
            >
              <Download size={14} />
              Export scene to Tiled
            </button>
            <small id="scene-export-note" aria-live="polite">
              {exporting ? "Exporting last saved scene…" : "Uses the last saved scene."}
            </small>
          </div>
        </details>
        {detachedDrafts}
      </aside>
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

function SceneConflictComparison({
  saved,
  draft,
  target,
}: {
  saved: Scene;
  draft: Scene;
  target: SceneLayer;
}) {
  const [layerId, setLayerId] = useState("");
  const artwork = target === "tileLayers";
  const label = artwork ? "artwork" : "blockout";
  const layers = new Map<string, string>();
  if (artwork) {
    for (const layer of [...saved.tileLayers, ...draft.tileLayers])
      layers.set(layer.id, layer.name);
  }
  const nameCounts = new Map<string, number>();
  for (const name of layers.values()) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  const selectedLayer = layers.has(layerId) ? layerId : "";
  return (
    <details className="scene-comparison">
      <summary>Review latest {label}</summary>
      {artwork && layers.size > 0 && (
        <div className="scene-terrain scene-comparison-controls">
          <label htmlFor="compare-artwork-layer">Compare artwork layer</label>
          <select
            id="compare-artwork-layer"
            value={selectedLayer}
            onChange={(event) => setLayerId(event.currentTarget.value)}
          >
            <option value="">All visible layers</option>
            {[...layers].map(([id, name]) => (
              <option key={id} value={id}>
                {nameCounts.get(name) === 1 ? name : `${name} (${id})`}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="scene-comparison-grid">
        <SceneLayerComparison
          label={`Latest saved ${label}`}
          scene={saved}
          target={target}
          layerId={selectedLayer}
        />
        <SceneLayerComparison
          label={`Your ${label} draft`}
          scene={draft}
          target={target}
          layerId={selectedLayer}
        />
      </div>
    </details>
  );
}

function SceneLayerComparison({
  label,
  scene,
  target,
  layerId,
}: {
  label: string;
  scene: Scene;
  target: SceneLayer;
  layerId: string;
}) {
  const blockout = target === "blockout";
  const layers = layerId
    ? scene.tileLayers.filter((layer) => layer.id === layerId)
    : scene.tileLayers;
  return (
    <figure>
      <figcaption>{label}</figcaption>
      <SceneImage
        showOverrides={blockout}
        scene={{
          ...scene,
          art: "",
          blockout: blockout ? scene.blockout : { ...scene.blockout, terrain: [], elements: [] },
          tileLayers: blockout
            ? []
            : layerId
              ? layers.map((layer) => ({ ...layer, hidden: false }))
              : layers,
          actors: [],
          entrances: [],
          exits: [],
        }}
      />
      {blockout ? (
        <div>
          {scene.blockout.terrain.length} terrain regions · {scene.blockout.elements.length} markers
          and guides
          {scene.blockout.collisionOverrides?.length
            ? ` · ${scene.blockout.collisionOverrides.length} override regions`
            : ""}
        </div>
      ) : layers.length ? (
        <ul className="scene-comparison-layers" aria-label="Artwork layers">
          {layers.map((layer) => (
            <li key={layer.id}>
              {layer.name}
              {layer.hidden ? " (hidden)" : ""}
            </li>
          ))}
        </ul>
      ) : (
        <div>{layerId ? "Layer absent" : "No artwork layers"}</div>
      )}
    </figure>
  );
}
