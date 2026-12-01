import { useEffect, useRef, useState, type Ref } from "react";
import { ArrowDownLeft, ArrowUpRight, Grid2X2, Pencil, Plus, Trash2 } from "lucide-react";
import { artworkImage } from "../artwork-model.js";
import { connectionLabel, sceneConnections } from "../connections.js";
import type { Point, SceneDocument, Workspace } from "../model.js";
import { ProjectPicker } from "./project-picker.js";
import { EditDialog, type EditTarget } from "./world-edit.js";
import { WorldMap } from "./world-map.js";
import { SceneDesk } from "./scene-desk.js";
import { loadWorld, saveWorldEdit } from "./world-service.js";
import "./world.css";
import "./scene.css";

export function WorldWorkbench() {
  const [w, setWorld] = useState<Workspace>(),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [target, setTarget] = useState<EditTarget>(),
    [, draw] = useState(0);
  const [revealScene, setRevealScene] = useState<string>();
  const [status, setStatus] = useState("");
  const [savingScene, setSavingScene] = useState(false);
  const [dragPreview, setDragPreview] = useState<{ id: string; point: Point }>();
  const [pendingMove, setPendingMove] = useState<{ id: string; point: Point }>();
  const [moveError, setMoveError] = useState("");
  const busy = savingScene || !!pendingMove;
  const hasDraft =
    w &&
    (w.detachedBlockouts.size > 0 || [...w.documents.values()].some((doc) => doc.hasSceneDraft));
  const sceneHeading = useRef<HTMLHeadingElement>(null);
  const draftHeading = useRef<HTMLHeadingElement>(null);
  const mapArea = useRef<HTMLDivElement>(null);
  const inspectorHeading = useRef<HTMLHeadingElement>(null);
  const returnFocus = useRef<HTMLElement | null>(undefined);
  useEffect(() => {
    if (target || returnFocus.current === undefined) return;
    // Resolve the focus target after React has removed the modal and any deleted actor button.
    const frame = requestAnimationFrame(() => {
      const trigger = returnFocus.current;
      returnFocus.current = undefined;
      const focus = trigger?.isConnected
        ? trigger
        : (sceneHeading.current ??
          inspectorHeading.current ??
          mapArea.current?.querySelector("h2"));
      focus?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  useEffect(() => {
    let active = true;
    async function start() {
      try {
        if (!new URLSearchParams(location.search).has("open")) {
          const world = await loadWorld();
          if (active) {
            setWorld(world);
            if (world) document.title = `${world.snapshot.project.name} · Cartquilt`;
          }
        }
      } catch (err) {
        if (active) setError((err as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    }
    void start();
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!hasDraft) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasDraft]);
  function changed() {
    draw((n) => n + 1);
  }
  function edit(t: EditTarget) {
    if (busy) return;
    returnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setTarget(t);
  }
  function close(saved = false) {
    setTarget(undefined);
    if (saved) setStatus("Changes saved");
    if (saved && target?.kind === "delete") returnFocus.current = null;
    if (saved && w && target?.kind === "create") {
      returnFocus.current = undefined;
      w.selected = target.sceneId;
      w.desk = "world";
      setRevealScene(target.sceneId);
      return;
    }
  }
  const scenes = w?.snapshot.project.scenes ?? [];
  const scene = scenes.find((s) => s.id === w?.selected);
  function select(id: string) {
    if (w) {
      w.selected = id;
      changed();
    }
  }
  function open(id: string) {
    if (w && !busy) {
      w.openScene(id, true);
      changed();
      requestAnimationFrame(() => sceneHeading.current?.focus());
    }
  }
  function back() {
    if (w && !savingScene) {
      w.desk = "world";
      changed();
      requestAnimationFrame(() =>
        mapArea.current
          ?.querySelector<HTMLButtonElement>('.map-card[aria-pressed="true"]')
          ?.focus({ preventScroll: true }),
      );
    }
  }
  function refresh(next: Workspace) {
    if (!w) return;
    w.refreshSceneSnapshot(next.snapshot);
    changed();
  }
  async function moveScene(id: string, point: Point) {
    if (!w || busy || target) return;
    const previous = w.positionFor(id);
    if (previous.x === point.x && previous.y === point.y) return;
    setPendingMove({ id, point });
    setMoveError("");
    setStatus("");
    try {
      await saveWorldEdit(w, id, { action: "position", world: point });
      setStatus("Scene position saved");
    } catch {
      try {
        const latest = await loadWorld();
        if (!latest) throw Error("The project is unavailable.");
        refresh(latest);
        const saved = latest.snapshot.project.scenes.find((scene) => scene.id === id)?.world;
        if (saved?.x === point.x && saved.y === point.y) setStatus("Scene position saved");
        else setMoveError("Could not save the scene position. Showing the latest saved position.");
      } catch {
        setMoveError("Could not confirm the scene position. Reopen the project to check it.");
      }
    } finally {
      setPendingMove(undefined);
    }
  }
  function editCurrent(kind: EditTarget["kind"], objectId?: string) {
    if (scene) edit({ kind, sceneId: scene.id, objectId });
  }
  function positionFor(workspace: Workspace, id: string) {
    if (dragPreview?.id === id) return dragPreview.point;
    if (pendingMove?.id === id) return pendingMove.point;
    return workspace.positionFor(id);
  }
  const scenePosition = w && scene && positionFor(w, scene.id);
  const inScene = w?.desk === "scene";
  const exitAvailable = scenes.some((other) => other.id !== scene?.id && other.entrances.length);
  const connections = w ? sceneConnections(w.snapshot.project) : [];
  const workspaceClass = w
    ? inScene
      ? " project-workspace scene-workspace"
      : " project-workspace world-workspace"
    : "";
  return (
    <div className={`workbench real-world${workspaceClass}`}>
      <header className="app-header">
        <div className="brand">
          <img src="/cartquilt-32.png" alt="" />
          cartquilt<span>WORKBENCH</span>
        </div>
        <strong className="project-name">{w?.snapshot.project.name}</strong>
        {w && (
          <a className="project-switch" href="/?open">
            Switch project
          </a>
        )}
      </header>
      {loading ? (
        <p role="status">Opening workspace…</p>
      ) : !w ? (
        <ProjectPicker error={error} />
      ) : (
        <>
          <main className={inScene ? "world-layout scene-layout" : "world-layout world-desk"}>
            {!inScene && (
              <aside className="world-sidebar" inert={busy}>
                <div className="world-panel-heading">
                  <h2>Scenes</h2>
                  <span aria-hidden="true">{scenes.length}</span>
                </div>
                <button
                  type="button"
                  className="world-add"
                  onClick={() => edit({ kind: "create", sceneId: `scene-${crypto.randomUUID()}` })}
                >
                  <Plus size={14} />
                  New scene
                </button>
                {scenes.map((s) => (
                  <button
                    type="button"
                    className="world-list-item"
                    key={s.id}
                    aria-pressed={s.id === scene?.id}
                    onClick={() => select(s.id)}
                    onDoubleClick={() => open(s.id)}
                  >
                    <Grid2X2 size={14} aria-hidden="true" />
                    <span>{s.name}</span>
                  </button>
                ))}
                {w.detachedBlockouts.size > 0 && (
                  <DetachedBlockouts workspace={w} changed={changed} heading={draftHeading} />
                )}
              </aside>
            )}
            <section className="world-center">
              <div className="world-map-holder" ref={mapArea} hidden={w.desk !== "world"}>
                <WorldMap
                  w={w}
                  open={open}
                  select={select}
                  revealScene={revealScene}
                  onRevealed={() => setRevealScene(undefined)}
                  savingPosition={!!pendingMove}
                  positionFor={(id) => positionFor(w, id)}
                  previewMove={setDragPreview}
                  move={moveScene}
                  editPosition={(sceneId) => edit({ kind: "position", sceneId })}
                />
              </div>
              {scene && w.desk === "scene" && (
                <SceneDesk
                  key={`${scene.id}/${scene.width}/${scene.height}`}
                  workspace={w}
                  sceneId={scene.id}
                  heading={sceneHeading}
                  back={back}
                  saving={savingScene}
                  setSaving={setSavingScene}
                  changed={changed}
                  actors={
                    scene.actors.length > 0 && (
                      <section className="scene-inspector-section" aria-label="Actors">
                        <h3>Actors</h3>
                        {scene.actors.map((actor) => (
                          <button
                            type="button"
                            className="scene-actor world-list-item"
                            key={actor.id}
                            disabled={savingScene}
                            onClick={() => editCurrent("artwork", actor.id)}
                          >
                            <img src={artworkImage("sprite", actor.sprite)} alt="" loading="lazy" />
                            <span>
                              {actor.name}
                              <small>
                                ({actor.x}, {actor.y}) px
                              </small>
                            </span>
                          </button>
                        ))}
                      </section>
                    )
                  }
                  sceneTools={
                    <>
                      <div className="world-actions">
                        <button
                          type="button"
                          onClick={() => editCurrent("rename")}
                          disabled={savingScene}
                        >
                          Rename
                        </button>
                      </div>
                      {scenes.length > 1 && (
                        <label className="scene-picker">
                          Open another scene
                          <select
                            value={scene.id}
                            disabled={savingScene}
                            onChange={(event) => open(event.currentTarget.value)}
                          >
                            {scenes.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </>
                  }
                  detachedDrafts={
                    w.detachedBlockouts.size > 0 && (
                      <DetachedBlockouts workspace={w} changed={changed} heading={draftHeading} />
                    )
                  }
                  onDraftDetached={() => {
                    changed();
                    requestAnimationFrame(() => draftHeading.current?.focus());
                  }}
                />
              )}
            </section>
            {!inScene && (
              <aside className="world-inspector" aria-label="World inspector" inert={busy}>
                {scene ? (
                  <>
                    <div className="world-scene-header">
                      <div className="world-scene-title">
                        <h2 ref={inspectorHeading} tabIndex={-1}>
                          {scene.name}
                        </h2>
                        <div className="world-title-actions">
                          <button
                            type="button"
                            onClick={() => editCurrent("rename")}
                            aria-label="Rename scene"
                            title="Rename scene"
                          >
                            <Pencil size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="world-danger"
                            onClick={() => editCurrent("delete")}
                            aria-label="Delete scene"
                            title="Delete scene"
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <button type="button" className="world-open" onClick={() => open(scene.id)}>
                        Open scene
                        <ArrowUpRight size={16} aria-hidden="true" />
                      </button>
                      <dl className="world-scene-meta">
                        <div>
                          <dt>Size</dt>
                          <dd>
                            {scene.width} × {scene.height} tiles
                          </dd>
                        </div>
                        <div>
                          <dt>Map position</dt>
                          <dd>
                            {scenePosition?.x}, {scenePosition?.y}
                          </dd>
                        </div>
                      </dl>
                    </div>
                    <section className="world-connections" aria-label="Scene connections">
                      <h3>Connections</h3>
                      <section className="world-connection-group" aria-label="Entrances">
                        <div className="world-group-heading">
                          <h4>
                            <ArrowDownLeft size={14} aria-hidden="true" /> Entrances
                          </h4>
                          <button
                            type="button"
                            onClick={() => editCurrent("entrance")}
                            aria-label="Add entrance"
                            title="Add entrance"
                          >
                            <Plus size={15} aria-hidden="true" />
                          </button>
                        </div>
                        {scene.entrances.map((p) => (
                          <button
                            className="world-list-item"
                            type="button"
                            key={p.id}
                            onClick={() => editCurrent("entrance", p.id)}
                          >
                            <span>{p.name}</span>
                            <small>
                              ({p.x}, {p.y})
                            </small>
                          </button>
                        ))}
                        {scene.entrances.length === 0 && <p>No entrances yet</p>}
                      </section>
                      <section className="world-connection-group" aria-label="Exits">
                        <div className="world-group-heading">
                          <h4>
                            <ArrowUpRight size={14} aria-hidden="true" /> Exits
                          </h4>
                          <button
                            type="button"
                            onClick={() => editCurrent("exit")}
                            disabled={!exitAvailable}
                            aria-label="Add exit"
                            title={
                              exitAvailable ? "Add exit" : "Add an entrance in another scene first"
                            }
                          >
                            <Plus size={15} aria-hidden="true" />
                          </button>
                        </div>
                        {scene.exits.map((p) => (
                          <button
                            className="world-list-item"
                            type="button"
                            key={p.id}
                            onClick={() => editCurrent("exit", p.id)}
                          >
                            <span>{p.name}</span>
                            <small>
                              ({p.x}, {p.y})
                            </small>
                          </button>
                        ))}
                        {scene.exits.length === 0 && (
                          <p>
                            {exitAvailable
                              ? "No exits yet"
                              : "Exits need an entrance in another scene."}
                          </p>
                        )}
                      </section>
                    </section>
                  </>
                ) : (
                  <p className="world-inspector-empty">Select a scene to see its details.</p>
                )}
                {connections.length > 0 && (
                  <>
                    <h3>World connections</h3>
                    {connections.map((link) => (
                      <button
                        type="button"
                        key={`${link.source.id}/${link.exit.id}`}
                        className="world-list-item"
                        onClick={() => {
                          open(link.source.id);
                          edit({ kind: "exit", sceneId: link.source.id, objectId: link.exit.id });
                        }}
                      >
                        {connectionLabel(link)}
                      </button>
                    ))}
                  </>
                )}
              </aside>
            )}
          </main>
          {!inScene && (
            <footer>
              <span role="status">
                {pendingMove ? "Saving scene position…" : status || "Project open"}
                {hasDraft && " · Unsaved scene changes"}
              </span>
              {moveError && <span role="alert">{moveError}</span>}
            </footer>
          )}
          {target && <EditDialog w={w} target={target} close={close} refresh={refresh} />}
        </>
      )}
    </div>
  );
}

function DetachedBlockouts({
  workspace,
  changed,
  heading,
}: {
  workspace: Workspace;
  changed: () => void;
  heading: Ref<HTMLHeadingElement>;
}) {
  function download(doc: SceneDocument) {
    const { scene, pendingLayers } = doc;
    const { id, name, width, height, blockout } = scene;
    const data = {
      projectId: workspace.snapshot.project.id,
      sceneId: id,
      name,
      width,
      height,
      blockout,
      tileLayers: scene.tileLayers,
      unconfirmedBlockout: pendingLayers.blockout?.value,
      unconfirmedArtwork: pendingLayers.tileLayers?.value,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${id}-${draftKind(doc)}-draft.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  const draftKind = (doc: SceneDocument) =>
    doc.hasLayerChanges("tileLayers") ? "scene" : "blockout";
  const anyArtwork = [...workspace.detachedBlockouts.values()].some((doc) =>
    doc.hasLayerChanges("tileLayers"),
  );
  function discard(id: number, document: SceneDocument) {
    if (
      !window.confirm(
        `Discard the local ${draftKind(document)} draft for “${document.scene.name}”?`,
      )
    )
      return;
    workspace.detachedBlockouts.delete(id);
    changed();
  }
  return (
    <section
      className="detached-blockouts"
      aria-label={anyArtwork ? "Detached scene drafts" : "Detached blockout drafts"}
    >
      <h3 ref={heading} tabIndex={-1}>
        Detached drafts
      </h3>
      <p>These scenes were removed or resized on disk.</p>
      {[...workspace.detachedBlockouts].map(([id, document]) => (
        <div key={id}>
          <strong>{document.scene.name}</strong>
          <div className="world-actions">
            <button
              type="button"
              onClick={() => download(document)}
              aria-label={`Download ${document.scene.name} ${draftKind(document)} draft`}
            >
              Download
            </button>
            <button
              type="button"
              onClick={() => discard(id, document)}
              aria-label={`Discard ${document.scene.name} ${draftKind(document)} draft`}
            >
              Discard
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
