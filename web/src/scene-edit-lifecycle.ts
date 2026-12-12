import type { TileLayer } from "./artwork-model.js";
import type { SceneDocument, Workspace } from "./model.js";
import {
  terrainStrokeCells,
  type TerrainAreaTarget,
  type TerrainBrushPreview,
  type TerrainBrushTarget,
} from "./terrain-brush.js";

export type StrokeState = "active" | "committed" | "canceled";

export type TerrainEdit = {
  preview: TerrainBrushPreview;
  width: number;
  isCurrent: () => boolean;
  apply: (layer: TileLayer) => void;
};

export function createTerrainEdit(
  workspace: Workspace,
  doc: SceneDocument,
  layer: TileLayer,
  revision: string,
  preview: TerrainBrushPreview,
  erase: boolean,
): TerrainEdit {
  const { id, width, height } = doc.scene;
  return {
    preview,
    width,
    isCurrent: () =>
      workspace.snapshot.revision === revision &&
      workspace.documents.get(id) === doc &&
      doc.scene.width === width &&
      doc.scene.height === height &&
      doc.scene.tileLayers.includes(layer),
    apply: (next) => doc.applyTerrainLayer(layer, next, erase),
  };
}

type Match = {
  controller: AbortController;
  finish: () => void;
};

// SceneDocument owns mutations and history. This keeps a Save request attached
// to the gesture that was active when Save was requested.
export class SceneEditLifecycle {
  private gesture?: { terrain?: TerrainEdit };
  private match?: Match;
  private saveQueued = false;

  get matchingTerrain() {
    return !!this.match;
  }

  deferSave() {
    if (!this.gesture && !this.match) return false;
    this.saveQueued = true;
    return true;
  }

  startGesture(terrain?: TerrainEdit) {
    this.gesture = { terrain };
  }

  finishGesture(state: "committed" | "canceled") {
    this.gesture = undefined;
    if (this.match) return false;
    return this.takeSave() && state === "committed";
  }

  cancel() {
    this.gesture = undefined;
    this.saveQueued = false;
    const match = this.match;
    this.match = undefined;
    match?.controller.abort();
    match?.finish();
  }

  async commitTerrain(
    terrain: TerrainEdit | undefined,
    target: Set<number> | TerrainAreaTarget,
    events: {
      start: () => void;
      finish: () => void;
      matched: (changed: boolean) => void;
      rejected: (message: string) => void;
      save: () => void;
    },
  ) {
    const edit = this.gesture ? this.gesture.terrain : terrain;
    if (!edit || this.match) return;
    if (edit !== terrain || !edit.isCurrent()) {
      events.rejected("The scene changed. Try the terrain stroke again.");
      return;
    }

    const match = { controller: new AbortController(), finish: events.finish };
    this.match = match;
    events.start();
    let matched = false;
    try {
      const layer = await edit.preview.request(
        target instanceof Set ? terrainStrokeCells(target, edit.width, edit.preview.size) : target,
        match.controller.signal,
      );
      if (this.match !== match) return;
      if (!edit.isCurrent()) throw Error("The scene changed. Try the terrain stroke again.");
      if (layer) edit.apply(layer);
      events.matched(!!layer);
      matched = true;
    } catch (error) {
      if (this.match === match) events.rejected((error as Error).message);
    } finally {
      if (this.match === match) {
        this.match = undefined;
        const save = this.takeSave();
        events.finish();
        if (matched && save) events.save();
      }
    }
  }

  get terrainGesture() {
    return !!this.gesture?.terrain;
  }

  private takeSave() {
    const queued = this.saveQueued;
    this.saveQueued = false;
    return queued;
  }
}

export function previewTerrainStroke(
  brush: TerrainBrushPreview,
  key: string,
  receive: (result: { layer?: TileLayer; error?: string }) => void,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    const target: TerrainBrushTarget = JSON.parse(key);
    void brush.request(target, controller.signal).then(
      (layer) => {
        if (!controller.signal.aborted) receive({ layer });
      },
      (error: Error) => {
        if (!controller.signal.aborted) receive({ error: error.message });
      },
    );
  }, 40);
  return () => {
    clearTimeout(timer);
    controller.abort();
  };
}
