import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { connectionLabel, sceneConnections } from "../connections.js";
import type { Workspace } from "../model.js";
import { accessProject } from "../project-access.js";
import { EditDialog, type EditTarget } from "./world-edit.js";
import { WorldMap, SceneImage } from "./world-map.js";
import { loadWorld } from "./world-service.js";
import "./world.css";

function ProjectPicker({ error: loadError }: { error: string }) {
  const [create, setCreate] = useState(false),
    [error, setError] = useState(loadError),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const project = await accessProject(
        String(data.get("path")).trim(),
        create ? String(data.get("name")).trim() : undefined,
      );
      location.assign(`${project.url}workbench.html?world`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="world-picker">
      <form onSubmit={submit} className="world-dialog">
        <h1>{create ? "Create project" : "Open project"}</h1>
        <fieldset disabled={busy}>
          {create && (
            <label>
              Project name
              <input name="name" required />
            </label>
          )}
          <label>
            {create ? "New project folder" : "Project folder or JSON file"}
            <input name="path" required spellCheck={false} placeholder="/path/to/project" />
          </label>
          <div className="world-actions">
            <button
              type="button"
              onClick={() => {
                setCreate(!create);
                setError("");
              }}
            >
              {create ? "Open existing project" : "Create new project"}
            </button>
            <button type="submit" className="world-primary">
              {create ? "Create project" : "Open project"}
            </button>
          </div>
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </form>
    </main>
  );
}
export function WorldWorkbench() {
  const [w, setWorld] = useState<Workspace>(),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [target, setTarget] = useState<EditTarget>(),
    [, draw] = useState(0);
  const [revealScene, setRevealScene] = useState<string>();
  const [status, setStatus] = useState("");
  const sceneHeading = useRef<HTMLHeadingElement>(null);
  const mapArea = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    let active = true;
    async function start() {
      try {
        if (!new URLSearchParams(location.search).has("open")) {
          const world = await loadWorld();
          if (active) setWorld(world);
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
  function edit(t: EditTarget) {
    returnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setTarget(t);
  }
  function close(saved = false) {
    setTarget(undefined);
    if (saved) setStatus("Changes saved");
    if (saved && w && target?.kind === "create") {
      w.selected = target.sceneId;
      w.desk = "world";
      setRevealScene(target.sceneId);
      return;
    }
    requestAnimationFrame(() => returnFocus.current?.focus({ preventScroll: true }));
  }
  const scenes = w?.snapshot.project.scenes ?? [];
  const scene = scenes.find((s) => s.id === w?.selected);
  function select(id: string) {
    if (w) {
      w.selected = id;
      draw((n) => n + 1);
    }
  }
  function open(id: string) {
    if (w) {
      w.openScene(id);
      draw((n) => n + 1);
      requestAnimationFrame(() => sceneHeading.current?.focus());
    }
  }
  function back() {
    if (w) {
      w.desk = "world";
      draw((n) => n + 1);
      requestAnimationFrame(() =>
        mapArea.current
          ?.querySelector<HTMLButtonElement>('.map-card[aria-pressed="true"]')
          ?.focus({ preventScroll: true }),
      );
    }
  }
  function refresh(next: Workspace) {
    if (!w) return;
    next.camera = { ...w.camera };
    if (w.selected && next.documents.has(w.selected)) {
      next.selected = w.selected;
      next.desk = w.desk;
    }
    setWorld(next);
  }
  function editCurrent(kind: EditTarget["kind"], objectId?: string) {
    if (scene) edit({ kind, sceneId: scene.id, objectId });
  }
  return (
    <div className="workbench real-world">
      <header className="app-header">
        <div className="brand">
          <img src="/cartquilt-32.png" alt="" />
          cartquilt<span>WORKBENCH</span>
        </div>
        <strong className="project-name">{w?.snapshot.project.name}</strong>
        {w && (
          <a className="legacy" href="/workbench.html?world&open">
            Switch project
          </a>
        )}
        <a className="legacy" href="./">
          Legacy editor
        </a>
      </header>
      {loading ? (
        <p role="status">Opening workspace…</p>
      ) : !w ? (
        <ProjectPicker error={error} />
      ) : (
        <>
          <div className="workspace-bar">
            <nav aria-label="Workspaces">
              <button type="button" aria-pressed={w.desk === "world"} onClick={back}>
                World
              </button>
              <button
                type="button"
                aria-pressed={w.desk === "scene"}
                disabled={!scene}
                onClick={() => scene && open(scene.id)}
              >
                Scene
              </button>
            </nav>
            <span className="breadcrumb">
              {w.snapshot.project.name} / {w.desk === "world" ? "World map" : scene?.name}
            </span>
          </div>
          <main className="world-layout">
            <aside className="world-sidebar">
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
                  onClick={() => (w.desk === "scene" ? open(s.id) : select(s.id))}
                >
                  {s.name}
                </button>
              ))}
            </aside>
            <section className="world-center">
              <div className="world-map-holder" ref={mapArea} hidden={w.desk !== "world"}>
                <WorldMap
                  w={w}
                  open={open}
                  select={select}
                  revealScene={revealScene}
                  onRevealed={() => setRevealScene(undefined)}
                  move={(sceneId, point) => edit({ kind: "position", sceneId, point })}
                />
              </div>
              {scene && w.desk === "scene" && (
                <div className="world-detail">
                  <div className="world-toolbar">
                    <button type="button" onClick={back}>
                      <ArrowLeft size={14} />
                      World map
                    </button>
                    <h2 ref={sceneHeading} tabIndex={-1}>
                      {scene.name}
                    </h2>
                  </div>
                  <SceneImage scene={scene} />
                </div>
              )}
            </section>
            <aside className="world-inspector" aria-label="World inspector">
              {scene && (
                <>
                  <h2>{scene.name}</h2>
                  <p>
                    {scene.width} × {scene.height} tiles · World ({scene.world.x}, {scene.world.y})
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
                  {w.desk === "scene" && scene.actors.length > 0 && (
                    <>
                      <h3>Actors</h3>
                      {scene.actors.map((a) => (
                        <button
                          type="button"
                          className="world-list-item"
                          key={a.id}
                          onClick={() => editCurrent("artwork", a.id)}
                        >
                          {a.name}{" "}
                          <small>
                            ({a.x}, {a.y}) px
                          </small>
                        </button>
                      ))}
                    </>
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
          </main>
          <footer>
            <span role="status">{status || "Project open"}</span>
            <span>{scenes.length} scenes</span>
          </footer>
          {target && <EditDialog w={w} target={target} close={close} refresh={refresh} />}
        </>
      )}
    </div>
  );
}
