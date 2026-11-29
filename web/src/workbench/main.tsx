import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Brush,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Grid2X2,
  Hand,
  Layers,
  Map as MapIcon,
  MousePointer2,
  PanelLeft,
  Play,
  PaintBucket,
  Pipette,
  Maximize,
  Monitor,
  Redo2,
  Search,
  Square,
  Undo2,
  Eraser,
  ZoomIn,
  ZoomOut,
  Image as ImageIcon,
  Scan,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useWorkbench, type Tool, type Layer, type Workspace } from "./store.js";
import { materials, type PreviewScene, type Material } from "./fixture.js";
import { Viewport } from "./viewport.js";
import { drawScene, tile } from "./renderer.js";
import "./workbench.css";
const spriteUrl = "/starter/courier.png";
const toolIcons = {
  Select: MousePointer2,
  Brush,
  Erase: Eraser,
  Rectangle: Square,
  Fill: PaintBucket,
  Sample: Pipette,
  Pan: Hand,
};
const shortcuts: Record<string, Tool> = {
  v: "Select",
  b: "Brush",
  e: "Erase",
  r: "Rectangle",
  h: "Pan",
  g: "Fill",
  i: "Sample",
};
function IconButton({
  label,
  children,
  active,
  onClick,
  disabled = false,
}: {
  label: string;
  children: ReactNode;
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`icon-button ${active ? "active" : ""}`}
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
function Panel({
  title,
  extra,
  children,
}: {
  title: string;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <header className="panel-heading">
        <span>{title}</span>
        {extra}
      </header>
      {children}
    </section>
  );
}
function Thumbnail({ scene }: { scene: PreviewScene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current)
      drawScene(ref.current, scene, { art: true, collision: false, actors: true, grid: false });
  }, [scene]);
  return <canvas ref={ref} />;
}
function Swatch({ material }: { material: Material }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) tile(ctx, material, 0, 0);
  }, [material]);
  return <canvas ref={ref} width={8} height={8} />;
}
function PlayPreview({ scene, close }: { scene: PreviewScene; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog className="modal" ref={dialog} aria-label="Playtest preview" onClose={close}>
      <header>
        <strong>Playtest preview</strong>
        <IconButton label="Close preview" onClick={() => dialog.current?.close()}>
          <X size={18} />
        </IconButton>
      </header>
      <Thumbnail scene={scene} />
      <p>
        Geometry and artwork preview only. The existing playable top-down simulator remains
        available in the legacy editor. React playtest integration is planned for R6.
      </p>
      <button type="button" onClick={() => dialog.current?.close()}>
        Back to workbench
      </button>
    </dialog>
  );
}
function App() {
  const s = useWorkbench();
  const scene = s.scenes.find((x) => x.id === s.sceneId) ?? s.scenes[0];
  const [query, setQuery] = useState("");
  const [left, setLeft] = useState(() => (window.innerWidth < 1100 ? 175 : 225));
  const [right, setRight] = useState(() => (window.innerWidth < 1100 ? 200 : 260));
  const [play, setPlay] = useState(false);
  const [palette, setPalette] = useState("Tiles");
  const [fitRequest, setFitRequest] = useState(0);
  const actor = scene.actors.find((a) => a.id === s.actorId);
  function open(id: string) {
    s.update({ workspace: "Scene", sceneId: id, actorId: null, selected: 0 });
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || play)
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (e.key.toLowerCase() === "f" && s.workspace === "Scene") setFitRequest((v) => v + 1);
      if (!e.ctrlKey && !e.metaKey && !e.altKey && shortcuts[e.key.toLowerCase()]) {
        const tool = shortcuts[e.key.toLowerCase()];
        if (s.layer !== "Actors" || tool === "Select" || tool === "Pan") s.update({ tool });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [s, play]);
  function splitter(side: "left" | "right") {
    return (
      <hr
        className="splitter"
        aria-valuenow={side === "left" ? left : right}
        aria-valuemin={170}
        aria-valuemax={340}
        aria-label={`Resize ${side} panel`}
        aria-orientation="vertical"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            const delta = e.key === "ArrowRight" ? 12 : -12;
            const setter = side === "left" ? setLeft : setRight;
            setter((v) => Math.max(170, Math.min(340, v + (side === "left" ? delta : -delta))));
          }
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const v = side === "left" ? e.clientX : window.innerWidth - e.clientX;
          (side === "left" ? setLeft : setRight)(Math.max(170, Math.min(340, v)));
        }}
      />
    );
  }
  return (
    <div className="workbench">
      <header className="app-header">
        <div className="brand">
          <img src="/cartquilt-32.png" alt="" />
          cartquilt<span>WORKBENCH</span>
        </div>
        <div className="project-name">Threadvale</div>
        <span className="preview-badge">R1 · FIXTURE PREVIEW</span>
        <a className="legacy" href="./workbench.html?world">
          Open world workspace
        </a>
        <a className="legacy" href="/">
          <ArrowLeft size={14} /> Legacy editor
        </a>
      </header>
      <div className="workspace-bar">
        <nav aria-label="Workspaces">
          {(["World", "Scene", "Assets"] as Workspace[]).map((w, i) => {
            const Icon = [MapIcon, Layers, ImageIcon][i];
            return (
              <button
                type="button"
                key={w}
                className={s.workspace === w ? "selected-tab" : ""}
                aria-pressed={s.workspace === w}
                onClick={() => s.update({ workspace: w })}
              >
                <Icon size={16} />
                {w}
              </button>
            );
          })}
        </nav>
        <span className="breadcrumb">
          Threadvale <ChevronRight size={13} /> {s.workspace === "Scene" ? scene.name : s.workspace}
        </span>
        <div className="history">
          <IconButton label="Undo (Ctrl+Z)" disabled={!s.past.length} onClick={s.undo}>
            <Undo2 size={16} />
          </IconButton>
          <IconButton label="Redo (Ctrl+Shift+Z)" disabled={!s.future.length} onClick={s.redo}>
            <Redo2 size={16} />
          </IconButton>
        </div>
        <button type="button" className="play" onClick={() => setPlay(true)}>
          <Play size={15} fill="currentColor" /> Play scene
        </button>
      </div>
      <main
        className="layout"
        style={{ gridTemplateColumns: `${left}px 5px minmax(0,1fr) 5px ${right}px` }}
      >
        <aside className="left-panel">
          <Panel title="PROJECT" extra={<PanelLeft size={14} />}>
            <div className="search">
              <Search size={14} />
              <input
                aria-label="Search scenes"
                placeholder="Find a scene…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="tree-title">
              <ChevronDown size={14} /> Threadvale <span>{s.scenes.length}</span>
            </div>
            {s.scenes
              .filter((x) => x.name.toLowerCase().includes(query.toLowerCase()))
              .map((x) => (
                <button
                  type="button"
                  className={`tree-row ${x.id === scene.id ? "current" : ""}`}
                  key={x.id}
                  onClick={() => open(x.id)}
                >
                  <ImageIcon size={14} />
                  {x.name}
                  <span>
                    {x.width}×{x.height}
                  </span>
                </button>
              ))}
          </Panel>
          <Panel title="LAYERS" extra={<Layers size={14} />}>
            {(["Actors", "Artwork", "Geometry"] as Layer[]).map((l) => {
              const visible = l === "Artwork" ? s.art : l === "Actors" ? s.actors : s.collision;
              return (
                <div className={`layer-row ${s.layer === l ? "current" : ""}`} key={l}>
                  <button
                    type="button"
                    className="layer-name"
                    aria-pressed={s.layer === l}
                    onClick={() => {
                      s.update({
                        layer: l,
                        tool: l === "Actors" ? "Select" : "Brush",
                        actorId: null,
                      });
                      if (l === "Geometry") s.update({ collision: true });
                      if (l === "Artwork") s.update({ art: true });
                      if (l === "Actors") s.update({ actors: true });
                      setPalette(
                        l === "Geometry" ? "Materials" : l === "Actors" ? "Sprites" : "Tiles",
                      );
                    }}
                  >
                    <Box size={15} />
                    {l}
                  </button>
                  <IconButton
                    label={`${visible ? "Hide" : "Show"} ${l}`}
                    onClick={() =>
                      s.update(
                        l === "Artwork"
                          ? { art: !visible }
                          : l === "Actors"
                            ? { actors: !visible }
                            : { collision: !visible },
                      )
                    }
                  >
                    {visible ? <Eye size={15} /> : <EyeOff size={15} />}
                  </IconButton>
                </div>
              );
            })}
            <div className="hint">Geometry and artwork are independent.</div>
          </Panel>
        </aside>
        {splitter("left")}
        <section className="center">
          {s.workspace === "Scene" ? (
            <>
              <div className="context">
                <strong>{s.tool}</strong>
                <span className="muted">{s.layer}</span>
                <span>8 × 8 px</span>
                <span className="grow" />
                <IconButton
                  label="Toggle grid"
                  active={s.grid}
                  onClick={() => s.update({ grid: !s.grid })}
                >
                  <Grid2X2 size={16} />
                </IconButton>
                <IconButton
                  label="Toggle collision"
                  active={s.collision}
                  onClick={() => s.update({ collision: !s.collision })}
                >
                  <Scan size={16} />
                </IconButton>
                <IconButton
                  label="GBC viewport (160 × 144)"
                  active={s.gbcFrame}
                  onClick={() => s.update({ gbcFrame: !s.gbcFrame })}
                >
                  <Monitor size={16} />
                </IconButton>
                <IconButton label="Fit scene (F)" onClick={() => setFitRequest((v) => v + 1)}>
                  <Maximize size={16} />
                </IconButton>
                <IconButton
                  label="Zoom out"
                  onClick={() => s.update({ zoom: Math.max(0.5, s.zoom - 0.5) })}
                >
                  <ZoomOut size={16} />
                </IconButton>
                <span>{Math.round(s.zoom * 200)}%</span>
                <IconButton
                  label="Zoom in"
                  onClick={() => s.update({ zoom: Math.min(4, s.zoom + 0.5) })}
                >
                  <ZoomIn size={16} />
                </IconButton>
              </div>
              <div className="editing-area">
                <fieldset className="tools" aria-label="Editing tools">
                  {(Object.keys(toolIcons) as Tool[]).map((t) => {
                    const Icon = toolIcons[t];
                    return (
                      <IconButton
                        key={t}
                        label={t}
                        active={s.tool === t}
                        disabled={s.layer === "Actors" && t !== "Select" && t !== "Pan"}
                        onClick={() => s.update({ tool: t })}
                      >
                        <Icon size={19} />
                      </IconButton>
                    );
                  })}
                </fieldset>
                <Viewport key={scene.id} scene={scene} fitRequest={fitRequest} />
              </div>
            </>
          ) : s.workspace === "World" ? (
            <div className="world">
              <h2>World map</h2>
              <p>Scene navigation · illustrative connections</p>
              <div className="world-cards">
                {s.scenes.map((x, i) => (
                  <div className="world-node" key={x.id}>
                    <button type="button" onClick={() => open(x.id)}>
                      <span>{x.name}</span>
                      <Thumbnail scene={x} />
                      <small>
                        {x.width} × {x.height} tiles
                      </small>
                    </button>
                    {i < s.scenes.length - 1 && <ArrowRight size={20} />}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="asset-workspace">
              <h2>Asset library</h2>
              <p>Original fixture tiles and bundled Courier sprite</p>
              <div className="asset-grid">
                {materials.map((m) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => {
                      s.update({
                        material: m,
                        art: true,
                        actorId: null,
                        workspace: "Scene",
                        layer: "Artwork",
                        tool: "Brush",
                      });
                      setPalette("Tiles");
                    }}
                  >
                    <Swatch material={m} />
                    <span>{m}</span>
                  </button>
                ))}
                <div className="sprite-asset">
                  <img src={spriteUrl} alt="Courier" />
                  Courier
                </div>
              </div>
            </div>
          )}
          <div className="palette">
            <div className="palette-tabs">
              {["Tiles", "Sprites", "Materials"].map((p) => (
                <button
                  type="button"
                  key={p}
                  aria-pressed={palette === p}
                  className={palette === p ? "selected-tab" : ""}
                  onClick={() => setPalette(p)}
                >
                  {p}
                </button>
              ))}
              <span className="grow" />
              <small>FIXTURE ASSETS</small>
            </div>
            <div className="swatches">
              {palette === "Tiles"
                ? materials.map((m) => (
                    <button
                      type="button"
                      key={m}
                      title={m}
                      aria-label={`Tile ${m}`}
                      aria-pressed={s.layer === "Artwork" && s.material === m}
                      className={s.layer === "Artwork" && s.material === m ? "chosen" : ""}
                      onClick={() =>
                        s.update({
                          material: m,
                          layer: "Artwork",
                          tool: "Brush",
                          actorId: null,
                          art: true,
                        })
                      }
                    >
                      <Swatch material={m} />
                      <span>{m}</span>
                    </button>
                  ))
                : palette === "Sprites"
                  ? scene.actors.map((a) => (
                      <button
                        type="button"
                        key={a.id}
                        onClick={() =>
                          s.update({ actorId: a.id, layer: "Actors", tool: "Select", actors: true })
                        }
                      >
                        <img src={spriteUrl} alt="" />
                        <span>{a.name}</span>
                      </button>
                    ))
                  : ["Solid", "Passable"].map((m) => (
                      <button
                        type="button"
                        key={m}
                        aria-pressed={s.layer === "Geometry" && s.solid === (m === "Solid")}
                        onClick={() =>
                          s.update({
                            layer: "Geometry",
                            collision: true,
                            tool: "Brush",
                            solid: m === "Solid",
                            actorId: null,
                          })
                        }
                      >
                        <span className={`material ${m.toLowerCase()}`} />
                        <span>{m}</span>
                      </button>
                    ))}
            </div>
          </div>
        </section>
        {splitter("right")}
        <aside className="right-panel">
          <Panel title="INSPECTOR" extra={<SlidersHorizontal size={14} />}>
            <div className="inspector-body">
              <div className="section-label">{actor ? "ACTOR" : "ACTIVE TOOL"}</div>
              {actor ? (
                <>
                  <strong>{actor.name}</strong>
                  <label>
                    X (tiles)
                    <input
                      type="number"
                      min={0}
                      max={scene.width - 2}
                      step={1}
                      value={actor.x}
                      onChange={(e) => {
                        if (e.target.value !== "")
                          s.moveActor(actor.id, e.target.valueAsNumber, actor.y);
                      }}
                    />
                  </label>
                  <label>
                    Y (tiles)
                    <input
                      type="number"
                      min={0}
                      max={scene.height - 2}
                      step={1}
                      value={actor.y}
                      onChange={(e) => {
                        if (e.target.value !== "")
                          s.moveActor(actor.id, actor.x, e.target.valueAsNumber);
                      }}
                    />
                  </label>
                </>
              ) : (
                <>
                  <dl>
                    <dt>Tool</dt>
                    <dd>{s.tool}</dd>
                    <dt>Target</dt>
                    <dd>{s.layer}</dd>
                    <dt>Brush</dt>
                    <dd>
                      {s.layer === "Geometry"
                        ? s.tool === "Erase" || !s.solid
                          ? "Passable"
                          : "Solid"
                        : s.material}
                    </dd>
                  </dl>
                  <div className="section-label">CELL</div>
                  <dl>
                    <dt>Coordinates</dt>
                    <dd>
                      {s.selected % scene.width}, {Math.floor(s.selected / scene.width)}
                    </dd>
                    <dt>Artwork</dt>
                    <dd>{scene.cells[s.selected]?.art}</dd>
                    <dt>Collision</dt>
                    <dd>{scene.cells[s.selected]?.solid ? "Solid" : "Passable"}</dd>
                  </dl>
                </>
              )}
            </div>
          </Panel>
          <Panel title="GBC HARDWARE" extra={<span className="target">GBC</span>}>
            <div className="inspector-body">
              <div className="section-label">ILLUSTRATIVE · NOT COMPILED</div>
              {[
                { label: "Background tiles", n: 6, max: 256 },
                { label: "BG palettes", n: 4, max: 8 },
                { label: "OBJ palettes", n: 1, max: 8 },
                { label: "Sprites / viewport", n: 8, max: 40 },
              ].map((m) => (
                <div className="metric" key={m.label}>
                  <div>
                    {m.label}
                    <span>
                      {m.n} / {m.max}
                    </span>
                  </div>
                  <progress value={m.n} max={m.max} />
                </div>
              ))}
              <p className="hint">
                Target diagnostics will use actual scene and engine allocation in R7.
              </p>
            </div>
          </Panel>
        </aside>
      </main>
      <footer>
        <span>
          <span className="status-dot" /> Fixture-only · no project writes
        </span>
        <span>
          {scene.width} × {scene.height} tiles · 8 px grid
        </span>
        <span>{s.gbcFrame ? "GBC viewport · 160 × 144 px" : "GBC preview"}</span>
      </footer>
      {play && <PlayPreview scene={scene} close={() => setPlay(false)} />}
    </div>
  );
}
const root = document.getElementById("workbench-root");
if (root) {
  const app = createRoot(root);
  if (new URLSearchParams(location.search).has("world")) {
    document.title = "Cartquilt · World workspace";
    void import("./world.js").then(({ WorldWorkbench }) => app.render(<WorldWorkbench />));
  } else app.render(<App />);
}
