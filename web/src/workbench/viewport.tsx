import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { PreviewScene } from "./fixture.js";
import { useWorkbench, currentPaint } from "./store.js";
import { paintCells, flood, type Paint } from "./commands.js";
import { drawScene } from "./renderer.js";
type Gesture = {
  pointer: number;
  start: number;
  last: number;
  cells: Set<number>;
  paint?: Paint;
  rectangle: boolean;
  pan?: { x: number; y: number; left: number; top: number };
};
export function Viewport({ scene, fitRequest }: { scene: PreviewScene; fitRequest: number }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    sprite = useRef<HTMLImageElement>(null),
    gesture = useRef<Gesture | null>(null);
  const [draft, setDraft] = useState<number[]>([]),
    [hover, setHover] = useState<number | undefined>(),
    [loaded, setLoaded] = useState(false);
  const s = useWorkbench();
  const paint = useMemo(
    () =>
      currentPaint({
        layer: s.layer,
        tool: s.tool,
        material: s.material,
        solid: s.solid,
        art: s.art,
        collision: s.collision,
      }),
    [s.layer, s.tool, s.material, s.solid, s.art, s.collision],
  );
  const provisional = gesture.current?.paint ?? paint;
  useEffect(() => {
    const img = new Image();
    img.onload = () => setLoaded(true);
    img.src = "/starter/courier.png";
    sprite.current = img;
    return () => {
      img.onload = null;
    };
  }, []);
  useEffect(() => {
    if (!scroll.current || !fitRequest) return;
    const scale = Math.max(
      1,
      Math.min(
        8,
        Math.floor((scroll.current.clientWidth - 48) / (scene.width * 8)),
        Math.floor((scroll.current.clientHeight - 72) / (scene.height * 8)),
      ),
    );
    useWorkbench.getState().update({ zoom: scale / 2 });
    scroll.current.scrollTo(0, 0);
  }, [fitRequest, scene.width, scene.height]);
  useEffect(() => {
    if (canvas.current) {
      const preview = provisional && draft.length ? paintCells(scene, draft, provisional) : scene;
      drawScene(
        canvas.current,
        preview,
        {
          art: s.art,
          collision: s.collision,
          actors: s.actors,
          grid: s.grid,
          selected: s.selected,
          hover,
          gbcFrame: s.gbcFrame,
          actorId: s.actorId,
        },
        loaded ? (sprite.current ?? undefined) : undefined,
      );
    }
  }, [
    scene,
    s.art,
    s.collision,
    s.actors,
    s.grid,
    s.selected,
    s.gbcFrame,
    s.actorId,
    draft,
    hover,
    loaded,
    provisional,
  ]);
  function index(e: PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.max(
        0,
        Math.min(scene.width - 1, Math.floor(((e.clientX - r.left) / r.width) * scene.width)),
      ),
      y = Math.max(
        0,
        Math.min(scene.height - 1, Math.floor(((e.clientY - r.top) / r.height) * scene.height)),
      );
    return y * scene.width + x;
  }
  function cancel() {
    gesture.current = null;
    setDraft([]);
  }
  function extend(i: number) {
    const g = gesture.current;
    if (!g) return;
    if (g.rectangle) {
      g.cells.clear();
      for (
        let y = Math.min(Math.floor(g.start / scene.width), Math.floor(i / scene.width));
        y <= Math.max(Math.floor(g.start / scene.width), Math.floor(i / scene.width));
        y++
      )
        for (
          let x = Math.min(g.start % scene.width, i % scene.width);
          x <= Math.max(g.start % scene.width, i % scene.width);
          x++
        )
          g.cells.add(y * scene.width + x);
    } else {
      const x = g.last % scene.width,
        y = Math.floor(g.last / scene.width),
        dx = (i % scene.width) - x,
        dy = Math.floor(i / scene.width) - y,
        n = Math.max(Math.abs(dx), Math.abs(dy), 1);
      for (let k = 0; k <= n; k++)
        g.cells.add(Math.round(y + (dy * k) / n) * scene.width + Math.round(x + (dx * k) / n));
    }
    g.last = i;
    setDraft([...g.cells]);
  }
  function act(i: number) {
    s.update({ selected: i });
    if (s.tool === "Sample") {
      const cell = scene.cells[i];
      if (s.layer === "Artwork" && s.art) {
        s.update({ material: cell.art, tool: cell.art === "empty" ? "Erase" : "Brush" });
      } else if (s.layer === "Geometry" && s.collision) {
        s.update({ solid: cell.solid, tool: "Brush" });
      }
      return;
    }
    if (s.tool === "Select" && s.actors) {
      const a = scene.actors.find(
        (a) =>
          i % scene.width >= a.x &&
          i % scene.width < a.x + 2 &&
          Math.floor(i / scene.width) >= a.y &&
          Math.floor(i / scene.width) < a.y + 2,
      );
      s.update({ actorId: a?.id ?? null });
      return;
    }
    if (paint) {
      s.paint(s.tool === "Fill" ? flood(scene, i, paint.layer) : [i], paint, scene.id);
    }
  }
  return (
    <div className="viewport" ref={scroll}>
      <div className="scene-surface" style={{ width: scene.width * 8 * 2 * s.zoom }}>
        <div className="scene-label">
          {scene.name}
          <span>
            {scene.width} × {scene.height} tiles
          </span>
        </div>
        <canvas
          ref={canvas}
          aria-label="Scene canvas"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              cancel();
              return;
            }
            const moves: Record<string, [number, number]> = {
              ArrowLeft: [-1, 0],
              ArrowRight: [1, 0],
              ArrowUp: [0, -1],
              ArrowDown: [0, 1],
            };
            const delta = moves[e.key];
            if (delta) {
              e.preventDefault();
              const x = Math.max(
                  0,
                  Math.min(scene.width - 1, (s.selected % scene.width) + delta[0]),
                ),
                y = Math.max(
                  0,
                  Math.min(scene.height - 1, Math.floor(s.selected / scene.width) + delta[1]),
                );
              s.update({ selected: y * scene.width + x });
            }
            if (e.key === "Enter") {
              e.preventDefault();
              act(s.selected);
            }
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || gesture.current) return;
            const i = index(e);
            if (s.tool === "Pan" && scroll.current) {
              gesture.current = {
                pointer: e.pointerId,
                start: i,
                last: i,
                cells: new Set(),
                rectangle: false,
                pan: {
                  x: e.clientX,
                  y: e.clientY,
                  left: scroll.current.scrollLeft,
                  top: scroll.current.scrollTop,
                },
              };
            } else if (paint && s.tool !== "Fill") {
              s.update({ selected: i, actorId: null });
              gesture.current = {
                pointer: e.pointerId,
                start: i,
                last: i,
                cells: new Set([i]),
                paint,
                rectangle: s.tool === "Rectangle",
              };
              extend(i);
            } else {
              act(i);
              return;
            }
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const i = index(e);
            setHover(i);
            const g = gesture.current;
            if (!g || g.pointer !== e.pointerId) return;
            if (g.pan && scroll.current) {
              scroll.current.scrollLeft = g.pan.left + g.pan.x - e.clientX;
              scroll.current.scrollTop = g.pan.top + g.pan.y - e.clientY;
            } else extend(i);
          }}
          onPointerLeave={() => setHover(undefined)}
          onPointerUp={(e) => {
            const g = gesture.current;
            if (!g || g.pointer !== e.pointerId) return;
            if (g.paint) {
              extend(index(e));
              s.paint([...g.cells], g.paint, scene.id);
            }
            cancel();
          }}
          onLostPointerCapture={cancel}
          onPointerCancel={cancel}
        />
        <div className="scene-ruler">
          {hover === undefined
            ? "0"
            : `Tile ${hover % scene.width}, ${Math.floor(hover / scene.width)}`}
          <span>{scene.width * 8} px</span>
        </div>
      </div>
    </div>
  );
}
