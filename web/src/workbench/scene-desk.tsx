import { useEffect, useRef, useState, type Ref } from "react";
import { ArrowLeft, Eraser, Paintbrush, Redo2, Save, Undo2 } from "lucide-react";
import { artworkImage, loadArtworkAssets, type ArtworkAsset } from "../artwork-model.js";
import { isKeyOf, terrainKinds, type TerrainKind } from "../blockout-model.js";
import type { Scene, SceneLayer, Workspace } from "../model.js";
import type { Stroke } from "./blockout-renderer.js";
import { SceneViewport, type StrokeState } from "./scene-viewport.js";
import { SceneImage } from "./world-map.js";
import { SceneLayerConflict, saveSceneLayer } from "./world-service.js";

export function SceneDesk({
  workspace,
  sceneId,
  heading,
  back,
  saving,
  setSaving,
  changed,
  onDraftDetached,
}: {
  workspace: Workspace;
  sceneId: string;
  heading: Ref<HTMLHeadingElement>;
  back: () => void;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  changed: () => void;
  onDraftDetached: () => void;
}) {
  const doc = workspace.documentFor(sceneId);
  const [terrain, setTerrain] = useState<TerrainKind>("blocked");
  const [erase, setErase] = useState(false);
  const [error, setError] = useState("");
  const [target, setTarget] = useState<SceneLayer>("blockout");
  const [saved, setSaved] = useState<SceneLayer>();
  const [conflict, setConflict] = useState<{ scene: Scene; target: SceneLayer }>();
  const [assets, setAssets] = useState<ArtworkAsset[]>();
  const [assetError, setAssetError] = useState("");
  const [tile, setTile] = useState("");
  const label = target === "blockout" ? "blockout" : "artwork";
  const selectedLayer = workspace.tileLayerSelections.get(sceneId);
  const layer =
    doc.scene.tileLayers.find((item) => item.id === selectedLayer && !item.hidden) ??
    doc.scene.tileLayers.filter((item) => !item.hidden).at(-1);
  const brush =
    target === "blockout"
      ? { target, terrain: erase ? ("erase" as const) : terrain }
      : layer && tile
        ? { target, layerId: layer.id, tile }
        : undefined;
  const activeStroke = useRef(false);
  const saveAfterStroke = useRef(false);
  const inFlight = useRef(false);

  useEffect(() => {
    if (target !== "tileLayers" || assets) return;
    const controller = new AbortController();
    setAssetError("");
    void loadArtworkAssets(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setAssets(result.filter((asset) => asset.kind === "tile"));
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setAssetError(err.message);
      });
    return () => controller.abort();
  }, [target, assets]);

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

  function commit({ cells, brush }: Stroke) {
    if (inFlight.current) return false;
    try {
      if (brush.target === "blockout") doc.paintBlockout(cells, brush.terrain);
      else doc.paintTiles(brush.layerId, brush.tile, cells);
      changed();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  }
  function history(direction: "undo" | "redo") {
    if (inFlight.current || activeStroke.current) return;
    doc.restoreDraft(direction);
    setError("");
    changed();
  }
  async function save() {
    if (inFlight.current) return;
    if (activeStroke.current) {
      saveAfterStroke.current = true;
      return;
    }
    if (!doc.hasLayerChanges(target)) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    setConflict(undefined);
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
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Desk shortcuts are delegated from its focusable controls.
    <div
      className="world-detail scene-desk"
      onKeyDown={(e) => {
        if (e.target instanceof HTMLSelectElement) return;
        const key = e.key.toLowerCase();
        if ((e.metaKey || e.ctrlKey) && (key === "s" || key === "z" || key === "y")) {
          e.preventDefault();
          if (key === "s") void save();
          else history(key === "y" || e.shiftKey ? "redo" : "undo");
        } else if (!e.metaKey && !e.ctrlKey && !e.altKey && (key === "b" || key === "e")) {
          setErase(key === "e");
        }
      }}
    >
      <div className="world-toolbar">
        <button type="button" onClick={back} disabled={saving}>
          <ArrowLeft size={14} />
          World map
        </button>
        <h2 ref={heading} tabIndex={-1}>
          {doc.scene.name}
        </h2>
        <button
          type="button"
          onClick={() => history("undo")}
          disabled={saving || !doc.hasDraftHistory("undo")}
          title="Undo (Ctrl/⌘+Z)"
        >
          <Undo2 size={14} />
          Undo
        </button>
        <button
          type="button"
          onClick={() => history("redo")}
          disabled={saving || !doc.hasDraftHistory("redo")}
          title="Redo (Ctrl/⌘+Shift+Z)"
        >
          <Redo2 size={14} />
          Redo
        </button>
        <button
          type="button"
          className="world-primary"
          onClick={save}
          disabled={saving || !doc.hasLayerChanges(target)}
          title="Save (Ctrl/⌘+S)"
        >
          <Save size={14} />
          Save {label}
        </button>
      </div>
      <fieldset className="world-toolbar scene-target" aria-label="Editing target">
        <button
          type="button"
          aria-pressed={target === "blockout"}
          disabled={saving}
          onClick={() => {
            if (!activeStroke.current) setTarget("blockout");
          }}
        >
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
          Artwork
        </button>
      </fieldset>
      {target === "blockout" ? (
        <div className="world-toolbar scene-brush">
          <button
            type="button"
            aria-pressed={!erase}
            onClick={() => setErase(false)}
            title="Brush (B)"
          >
            <Paintbrush size={14} />
            Brush
          </button>
          <button
            type="button"
            aria-pressed={erase}
            onClick={() => setErase(true)}
            title="Erase (E)"
          >
            <Eraser size={14} />
            Erase
          </button>
          <div className="scene-terrain">
            <label htmlFor="scene-terrain">Terrain</label>
            <select
              id="scene-terrain"
              value={terrain}
              onChange={(e) => {
                const value = e.currentTarget.value;
                if (isKeyOf(terrainKinds, value)) {
                  setTerrain(value);
                  setErase(false);
                }
              }}
            >
              {Object.entries(terrainKinds).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : (
        <div className="world-toolbar scene-brush">
          <div className="scene-terrain">
            <label htmlFor="scene-artwork-layer">Artwork layer</label>
            <select
              id="scene-artwork-layer"
              value={layer?.id ?? ""}
              disabled={saving || !layer}
              onChange={(event) => {
                workspace.tileLayerSelections.set(sceneId, event.currentTarget.value);
                changed();
              }}
            >
              {!layer && <option value="">No visible layer</option>}
              {doc.scene.tileLayers.map((item) => (
                <option key={item.id} value={item.id} disabled={item.hidden}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <button type="button" disabled={saving} onClick={addLayer}>
            Add artwork layer
          </button>
          <div className="scene-terrain">
            <label htmlFor="scene-project-tile">Project tile</label>
            <select
              id="scene-project-tile"
              value={tile}
              disabled={saving || !assets?.length}
              onChange={(event) => setTile(event.currentTarget.value)}
            >
              <option value="">
                {assetError ? "Tiles unavailable" : assets ? "Choose tile" : "Loading tiles…"}
              </option>
              {assets?.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.name}
                </option>
              ))}
            </select>
            {tile && <img className="scene-tile-swatch" src={artworkImage("tile", tile)} alt="" />}
          </div>
          {assetError && <span role="alert">{assetError}</span>}
        </div>
      )}
      <SceneViewport
        scene={doc.scene}
        artwork={doc.baseline}
        camera={workspace.viewportCamera}
        brush={brush}
        target={target}
        disabled={saving}
        commit={commit}
        onStrokeStateChange={strokeStateChanged}
      />
      <div className="scene-feedback">
        <span role="status" className={doc.hasLayerChanges(target) ? "scene-draft" : undefined}>
          {saving
            ? `Saving ${label}…`
            : doc.layerDirty(target)
              ? `Unsaved ${label}`
              : doc.pendingLayers[target]
                ? "Save outcome unconfirmed"
                : saved === target
                  ? `${target === "blockout" ? "Blockout" : "Artwork"} saved`
                  : `${target === "blockout" ? "Blockout" : "Artwork"} up to date`}
        </span>
        <span id="blockout-keys">Arrow keys select a tile. Enter applies the brush.</span>
        {error && <p role="alert">{error}</p>}
        {conflict?.target === target && (
          <SceneConflictComparison saved={conflict.scene} draft={doc.scene} target={target} />
        )}
      </div>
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
