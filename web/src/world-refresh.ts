import type { Point, Scene, Snapshot, Workspace } from "./model.js";

export type ExternalWorldChange = {
  sceneId?: string;
  name: string;
  changes: string[];
  overlaps: string[];
};

export function samePosition(a: Point, b: Point) {
  return a.x === b.x && a.y === b.y;
}

export function worldPositionDrafts(workspace: Workspace) {
  return new Map(
    workspace.snapshot.project.scenes.flatMap(({ id, world }) => {
      const point = workspace.positionFor(id);
      return samePosition(point, world) ? [] : [[id, point] as const];
    }),
  );
}

const sceneFields = {
  name: "name",
  color: "color",
  world: "map position",
  width: "room width",
  height: "room height",
  entrances: "entrances",
  exits: "connections",
  options: "settings",
  blockout: "blockout",
  tileLayers: "artwork",
  actors: "sprites",
  art: "background image",
} as const satisfies Partial<Record<keyof Scene, string>>;
const fields = Object.keys(sceneFields) as (keyof typeof sceneFields)[];

function different(before: unknown, after: unknown) {
  return JSON.stringify(before) !== JSON.stringify(after);
}

export function describeExternalWorld(
  workspace: Workspace,
  next: Snapshot,
  positions: ReadonlyMap<string, Point>,
): ExternalWorldChange[] {
  const previous = workspace.snapshot;
  const changes: ExternalWorldChange[] = [];
  const projectChanges = [];
  if (previous.project.name !== next.project.name) projectChanges.push("name");
  if (different(previous.project.settings, next.project.settings)) projectChanges.push("settings");
  if (previous.artworkCatalogKey !== next.artworkCatalogKey) projectChanges.push("artwork library");
  if (projectChanges.length)
    changes.push({ name: "Project", changes: projectChanges, overlaps: [] });
  const nextScenes = new Map(next.project.scenes.map((scene) => [scene.id, scene]));
  for (const before of previous.project.scenes) {
    const { id, name } = before;
    const after = nextScenes.get(id);
    const doc = workspace.documentFor(id);
    if (!after) {
      const overlaps = [];
      if (positions.has(id)) overlaps.push("map position");
      if (doc.hasUnresolvedEdits) overlaps.push("scene edits");
      changes.push({ sceneId: id, name, changes: ["scene removed"], overlaps });
      continue;
    }
    nextScenes.delete(id);
    const changed = fields.filter((key) => different(before[key], after[key]));
    if (!changed.length) continue;
    const overlaps = changed
      .filter((key) => {
        if (key === "world") {
          const point = positions.get(id);
          return point && !samePosition(point, after.world);
        }
        if (key === "blockout" || key === "tileLayers") return doc.hasLayerChanges(key);
        if (key === "actors") return doc.hasActorChanges;
        return (key === "width" || key === "height") && doc.hasUnresolvedEdits;
      })
      .map((key) => sceneFields[key]);
    changes.push({ sceneId: id, name, changes: changed.map((key) => sceneFields[key]), overlaps });
  }
  for (const scene of nextScenes.values())
    changes.push({ sceneId: scene.id, name: scene.name, changes: ["scene added"], overlaps: [] });
  return changes;
}
