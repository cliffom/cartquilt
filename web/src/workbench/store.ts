import { create } from "zustand";
import { type Material, type PreviewScene, fixtureSource } from "./fixture.js";
export type Workspace = "World" | "Scene" | "Assets";
export type Tool = "Select" | "Brush" | "Erase" | "Rectangle" | "Pan";
export type Layer = "Artwork" | "Geometry" | "Actors";
type State = {
  workspace: Workspace;
  scenes: PreviewScene[];
  sceneId: string;
  tool: Tool;
  layer: Layer;
  material: Material;
  art: boolean;
  collision: boolean;
  actors: boolean;
  grid: boolean;
  selected: number;
  actorId: string | null;
  zoom: number;
  past: PreviewScene[][];
  future: PreviewScene[][];
  update: (patch: Partial<State>) => void;
  paint: (indices: number[]) => void;
  moveActor: (id: string, x: number, y: number) => void;
  undo: () => void;
  redo: () => void;
};
export const useWorkbench = create<State>((set, get) => ({
  workspace: "Scene",
  scenes: fixtureSource.load(),
  sceneId: "willow",
  tool: "Brush",
  layer: "Artwork",
  material: "grass",
  art: true,
  collision: false,
  actors: true,
  grid: false,
  selected: 0,
  actorId: null,
  zoom: 1,
  past: [],
  future: [],
  update: (patch) => set(patch),
  paint: (indices) => {
    const s = get();
    if (s.layer === "Actors" || indices.length === 0) return;
    const mask = new Set(indices);
    const scenes = s.scenes.map((scene) =>
      scene.id !== s.sceneId
        ? scene
        : {
            ...scene,
            cells: scene.cells.map((cell, i) =>
              !mask.has(i)
                ? cell
                : s.layer === "Geometry"
                  ? { ...cell, solid: s.tool !== "Erase" }
                  : { ...cell, art: s.tool === "Erase" ? ("empty" as const) : s.material },
            ),
          },
    );
    set({ scenes, past: [...s.past, s.scenes], future: [] });
  },
  moveActor: (id, x, y) => {
    const s = get();
    set({
      scenes: s.scenes.map((scene) =>
        scene.id !== s.sceneId
          ? scene
          : {
              ...scene,
              actors: scene.actors.map((a) =>
                a.id !== id
                  ? a
                  : {
                      ...a,
                      x: Math.max(0, Math.min(scene.width - 2, x)),
                      y: Math.max(0, Math.min(scene.height - 2, y)),
                    },
              ),
            },
      ),
      past: [...s.past, s.scenes],
      future: [],
    });
  },
  undo: () => {
    const s = get();
    const scenes = s.past.at(-1);
    if (scenes) set({ scenes, past: s.past.slice(0, -1), future: [s.scenes, ...s.future] });
  },
  redo: () => {
    const s = get();
    const scenes = s.future[0];
    if (scenes) set({ scenes, past: [...s.past, s.scenes], future: s.future.slice(1) });
  },
}));
