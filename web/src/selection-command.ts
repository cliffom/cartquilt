import type { TileSelection } from "./grid-geometry.js";
import type { Point, SceneDocument, Workspace } from "./model.js";
import { areaCells, copyArea, terrainTarget } from "./scene-area.js";

export type SelectionCommand = "copy" | "cut" | "duplicate" | "clear" | "paste";
export const selectionShortcuts = {
  c: "copy",
  x: "cut",
  d: "duplicate",
  v: "paste",
} as const satisfies Record<string, SelectionCommand>;

export type SelectionTarget = {
  area?: TileSelection;
  painted: boolean;
  /** A tile menu places the clipboard here. Other surfaces start a preview. */
  destination?: Point;
};

export function applySelectionCommand(
  command: SelectionCommand,
  workspace: Workspace,
  doc: SceneDocument,
  layerId: string,
  { area, destination }: SelectionTarget,
): "preview" | "copied" | "edited" {
  function copy() {
    if (!area) throw Error("Select painted cells first.");
    return copyArea(doc.scene, layerId, area);
  }
  function clear() {
    if (!area) throw Error("Select painted cells first.");
    const cells = areaCells(area, doc.scene.width);
    if (layerId === terrainTarget) doc.paintBlockout(cells, "erase");
    else doc.paintTiles(layerId, undefined, cells);
  }
  switch (command) {
    case "copy":
      workspace.clipboard = copy();
      return "copied";
    case "duplicate":
      workspace.clipboard = copy();
      return "preview";
    case "cut": {
      const pattern = copy();
      clear();
      workspace.clipboard = pattern;
      return "edited";
    }
    case "clear":
      clear();
      return "edited";
    case "paste":
      if (!workspace.clipboard) throw Error("Copy or cut cells first.");
      if (!destination) return "preview";
      doc.placePattern(layerId, workspace.clipboard, destination, false);
      return "edited";
  }
}
