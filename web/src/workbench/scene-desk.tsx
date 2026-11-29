import { useRef, useState, type Ref } from "react";
import { ArrowLeft, Eraser, Paintbrush, Redo2, Save, Undo2 } from "lucide-react";
import { isKeyOf, terrainKinds, type TerrainKind } from "../blockout-model.js";
import type { Scene, Workspace } from "../model.js";
import type { Stroke } from "./blockout-renderer.js";
import { SceneViewport, type StrokeState } from "./scene-viewport.js";
import { SceneImage } from "./world-map.js";
import { BlockoutConflict, saveSceneBlockout } from "./world-service.js";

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
  const [saved, setSaved] = useState(false);
  const [conflict, setConflict] = useState<Scene>();
  const activeStroke = useRef(false);
  const saveAfterStroke = useRef(false);
  const inFlight = useRef(false);

  function commit({ cells, brush }: Stroke) {
    if (inFlight.current) return false;
    try {
      doc.paintBlockout(cells, brush);
      changed();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  }
  function history(direction: "undo" | "redo") {
    if (inFlight.current || activeStroke.current) return;
    doc.restoreBlockoutDraft(direction);
    setError("");
    changed();
  }
  async function save() {
    if (inFlight.current) return;
    if (activeStroke.current) {
      saveAfterStroke.current = true;
      return;
    }
    if (!doc.hasBlockoutChanges) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    setConflict(undefined);
    try {
      const outcome = await saveSceneBlockout(workspace, sceneId);
      if (outcome === "detached") onDraftDetached();
      else {
        setSaved(true);
        changed();
      }
    } catch (err) {
      setError(`Could not save blockout. ${(err as Error).message}`);
      if (err instanceof BlockoutConflict) setConflict(err.saved);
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
          disabled={saving || !doc.hasBlockoutDraftHistory("undo")}
          title="Undo (Ctrl/⌘+Z)"
        >
          <Undo2 size={14} />
          Undo
        </button>
        <button
          type="button"
          onClick={() => history("redo")}
          disabled={saving || !doc.hasBlockoutDraftHistory("redo")}
          title="Redo (Ctrl/⌘+Shift+Z)"
        >
          <Redo2 size={14} />
          Redo
        </button>
        <button
          type="button"
          className="world-primary"
          onClick={save}
          disabled={saving || !doc.hasBlockoutChanges}
          title="Save (Ctrl/⌘+S)"
        >
          <Save size={14} />
          Save blockout
        </button>
      </div>
      <div className="world-toolbar scene-brush">
        <strong>Blockout</strong>
        <button
          type="button"
          aria-pressed={!erase}
          onClick={() => setErase(false)}
          title="Brush (B)"
        >
          <Paintbrush size={14} />
          Brush
        </button>
        <button type="button" aria-pressed={erase} onClick={() => setErase(true)} title="Erase (E)">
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
      <SceneViewport
        scene={doc.scene}
        artwork={doc.baseline}
        camera={workspace.viewportCamera}
        brush={erase ? "erase" : terrain}
        disabled={saving}
        commit={commit}
        onStrokeStateChange={strokeStateChanged}
      />
      <div className="scene-feedback">
        <span role="status" className={doc.hasBlockoutChanges ? "scene-draft" : undefined}>
          {saving
            ? "Saving blockout…"
            : doc.blockoutDirty
              ? "Unsaved blockout"
              : doc.unconfirmedBlockout
                ? "Save outcome unconfirmed"
                : saved
                  ? "Blockout saved"
                  : "Blockout up to date"}
        </span>
        <span id="blockout-keys">Arrow keys select a tile. Enter applies the brush.</span>
        {error && <p role="alert">{error}</p>}
        {conflict && (
          <details className="blockout-comparison">
            <summary>Review latest blockout</summary>
            <div className="blockout-comparison-grid">
              <BlockoutComparison label="Latest saved blockout" scene={conflict} />
              <BlockoutComparison label="Your blockout draft" scene={doc.scene} />
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

function BlockoutComparison({ label, scene }: { label: string; scene: Scene }) {
  return (
    <figure>
      <figcaption>{label}</figcaption>
      <SceneImage
        scene={{ ...scene, art: "", tileLayers: [], actors: [], entrances: [], exits: [] }}
      />
      <div>
        {scene.blockout.terrain.length} terrain regions · {scene.blockout.elements.length} markers
        and guides
      </div>
    </figure>
  );
}
