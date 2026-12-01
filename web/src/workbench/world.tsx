import { useEffect, useRef, useState, type Ref } from "react";
import { Plus } from "lucide-react";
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
  const inScene = w?.desk === "scene";
  return (
    <div className={inScene ? "workbench real-world scene-workspace" : "workbench real-world"}>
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
          {!inScene && (
            <div className="workspace-bar">
              <nav aria-label="Workspaces">
                <button
                  type="button"
                  aria-pressed={w.desk === "world"}
                  disabled={savingScene}
                  onClick={back}
                >
                  World
                </button>
                <button
                  type="button"
                  aria-pressed={w.desk === "scene"}
                  disabled={!scene || busy}
                  onClick={() => scene && open(scene.id)}
                >
                  Scene
                </button>
              </nav>
              <span className="breadcrumb">{w.snapshot.project.name} / World map</span>
            </div>
          )}
          <main className={inScene ? "world-layout scene-layout" : "world-layout"}>
            {!inScene && (
              <aside className="world-sidebar" inert={busy}>
                <h2>Scenes</h2>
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
                  >
                    {s.name}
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
                  pendingMove={pendingMove}
                  move={moveScene}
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
                {scene && (
                  <>
                    <h2 ref={inspectorHeading} tabIndex={-1}>
                      {scene.name}
                    </h2>
                    <p>
                      {scene.width} × {scene.height} tiles · World ({scene.world.x}, {scene.world.y}
                      )
                    </p>
                    <div className="world-actions">
                      {w.desk === "world" && (
                        <button type="button" onClick={() => open(scene.id)}>
                          Open scene
                        </button>
                      )}
                      <button type="button" onClick={() => editCurrent("rename")}>
                        Rename
                      </button>
                      <button type="button" onClick={() => editCurrent("position")}>
                        Move scene
                      </button>
                      <button type="button" onClick={() => editCurrent("delete")}>
                        Delete scene
                      </button>
                    </div>
                    <h3>Entrances</h3>
                    {scene.entrances.map((p) => (
                      <button
                        className="world-list-item"
                        type="button"
                        key={p.id}
                        onClick={() => editCurrent("entrance", p.id)}
                      >
                        {p.name}{" "}
                        <small>
                          ({p.x}, {p.y})
                        </small>
                      </button>
                    ))}
                    <button type="button" onClick={() => editCurrent("entrance")}>
                      Add entrance
                    </button>
                    <h3>Exits</h3>
                    {scene.exits.map((p) => (
                      <button
                        className="world-list-item"
                        type="button"
                        key={p.id}
                        onClick={() => editCurrent("exit", p.id)}
                      >
                        {p.name}{" "}
                        <small>
                          ({p.x}, {p.y})
                        </small>
                      </button>
                    ))}
                    {scenes.some((s) => s.id !== scene.id && s.entrances.length) ? (
                      <button type="button" onClick={() => editCurrent("exit")}>
                        Add exit
                      </button>
                    ) : (
                      <p>Add an entrance in another scene to connect an exit.</p>
                    )}
                  </>
                )}
                {sceneConnections(w.snapshot.project).length > 0 && (
                  <>
                    <h3>World connections</h3>
                    {sceneConnections(w.snapshot.project).map((link) => (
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
              <span>{scenes.length} scenes</span>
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
