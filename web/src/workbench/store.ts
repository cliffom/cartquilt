import { create } from "zustand";
import { type Material, type PreviewScene, fixtureSource } from "./fixture.js";
import { paintCells, moveActor, type Paint } from "./commands.js";
export type Workspace = "World" | "Scene" | "Assets";
export type Tool = "Select" | "Brush" | "Erase" | "Rectangle" | "Fill" | "Sample" | "Pan";
export type Layer = "Artwork" | "Geometry" | "Actors";
type History = { id: string; before: PreviewScene; after: PreviewScene };
type State = {
  workspace: Workspace;
  scenes: PreviewScene[];
  sceneId: string;
  tool: Tool;
  layer: Layer;
  material: Material;
  solid: boolean;
  art: boolean;
  collision: boolean;
  actors: boolean;
  grid: boolean;
  gbcFrame: boolean;
  selected: number;
  actorId: string | null;
  zoom: number;
  past: History[];
  future: History[];
  update: (patch: Partial<State>) => void;
  paint: (indices: number[], paint?: Paint, sceneId?: string) => void;
  moveActor: (id: string, x: number, y: number) => void;
  undo: () => void;
  redo: () => void;
};
export function currentPaint(
  s: Pick<State, "layer" | "tool" | "material" | "solid" | "art" | "collision">,
): Paint | undefined {
  if (s.layer === "Actors" || !(["Brush", "Erase", "Rectangle", "Fill"] as Tool[]).includes(s.tool))
    return;
  if ((s.layer === "Artwork" && !s.art) || (s.layer === "Geometry" && !s.collision)) return;
  return { layer: s.layer, material: s.material, solid: s.solid, erase: s.tool === "Erase" };
}
export const useWorkbench = create<State>((set, get) => {
  function commit(before: PreviewScene, after: PreviewScene) {
    if (before === after) return;
    const s = get();
    set({
      scenes: s.scenes.map((x) => (x.id === before.id ? after : x)),
      past: [...s.past, { id: before.id, before, after }].slice(-100),
      future: [],
    });
  }
  function history(redo: boolean) {
    const s = get();
    const entry = (redo ? s.future : s.past).at(-1);
    if (!entry) return;
    set({
      scenes: s.scenes.map((x) => (x.id === entry.id ? (redo ? entry.after : entry.before) : x)),
      sceneId: entry.id,
      workspace: "Scene",
      actorId: null,
      selected: 0,
      past: redo ? [...s.past, entry] : s.past.slice(0, -1),
      future: redo ? s.future.slice(0, -1) : [...s.future, entry],
    });
  }
  return {
    workspace: "Scene",
    scenes: fixtureSource.load(),
    sceneId: "willow",
    tool: "Brush",
    layer: "Artwork",
    material: "grass",
    solid: true,
    art: true,
    collision: false,
    actors: true,
    grid: false,
    gbcFrame: false,
    selected: 0,
    actorId: null,
    zoom: 1,
    past: [],
    future: [],
    update: (patch) => set(patch),
    paint: (indices, paint = currentPaint(get()), sceneId = get().sceneId) => {
      const before = get().scenes.find((x) => x.id === sceneId);
      if (before && paint) commit(before, paintCells(before, indices, paint));
    },
    moveActor: (id, x, y) => {
      const before = get().scenes.find((x) => x.id === get().sceneId);
      if (before) commit(before, moveActor(before, id, x, y));
    },
    undo: () => history(false),
    redo: () => history(true),
  };
});
