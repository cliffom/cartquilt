import type { PaintedTile, TerrainPlacement, TileLayer } from "./artwork-model.js";
import { editorWrite } from "./desktop.js";
import { projectPath } from "./editor-route.js";
import type { TileArea } from "./grid-geometry.js";
import { decodeTileLayers, type Point, type Scene } from "./model.js";

export type TerrainAreaTarget =
  | { area: TileArea }
  | { fill: { seed: Point; bounds?: TileArea } }
  | { selection: TileArea };
export type TerrainBrushTarget = number[] | TerrainAreaTarget;

export type TerrainBrushPreview = {
  key: string;
  size: number;
  request: (target: TerrainBrushTarget, signal: AbortSignal) => Promise<TileLayer | undefined>;
};

type Splice<T> = { at: number; delete?: number; insert?: T[] };
export type TerrainLayerPatch = {
  tiles?: Splice<PaintedTile>[];
  placements?: Splice<TerrainPlacement>[];
};
type LayerDraft = TerrainLayerPatch & { name: string; hidden?: boolean; locked?: boolean };
type PreviewScene = Pick<Scene, "id" | "width" | "height">;

export function terrainStrokeCells(cells: Iterable<number>, width: number, size: number) {
  const snapped = new Set<number>();
  for (const cell of cells) {
    const x = cell % width;
    const y = Math.floor(cell / width);
    snapped.add((y - (y % size)) * width + x - (x % size));
  }
  return [...snapped].sort((a, b) => a - b);
}

function draftSplices<T extends { x: number; y: number }>(
  base: readonly T[],
  draft: readonly T[],
  same: (before: T, after: T) => boolean,
  width: number,
): Splice<T>[] | undefined {
  if (base === draft) return;
  let start = 0;
  while (start < base.length && start < draft.length && same(base[start], draft[start])) start++;
  let endBase = base.length;
  let endDraft = draft.length;
  while (endBase > start && endDraft > start && same(base[endBase - 1], draft[endDraft - 1])) {
    endBase--;
    endDraft--;
  }
  if (start === endBase && start === endDraft) return;
  const key = ({ x, y }: T) => y * width + x;
  const baseIndices = new Map<number, number>();
  for (let i = start; i < endBase; i++) baseIndices.set(key(base[i]), i);
  const splices: Splice<T>[] = [];
  let at = start;
  let pending = start;
  function splice(nextBase: number, nextDraft: number) {
    if (nextBase !== at || nextDraft !== pending)
      splices.push({ at, delete: nextBase - at, insert: draft.slice(pending, nextDraft) });
    at = nextBase + 1;
    pending = nextDraft + 1;
  }
  for (let i = start; i < endDraft; i++) {
    const index = baseIndices.get(key(draft[i]));
    if (index !== undefined && index >= at && same(base[index], draft[i])) splice(index, i);
  }
  splice(endBase, endDraft);
  return splices;
}

function layerDraft(
  base: TileLayer | undefined,
  layer: TileLayer,
  width: number,
): LayerDraft | undefined {
  const tiles = draftSplices(
    base?.tiles ?? [],
    layer.tiles,
    (a, b) =>
      a === b ||
      (a.x === b.x &&
        a.y === b.y &&
        a.width === b.width &&
        a.height === b.height &&
        a.tile === b.tile),
    width,
  );
  const placements = draftSplices(
    base?.terrainPlacements ?? [],
    layer.terrainPlacements ?? [],
    (a, b) =>
      a === b ||
      (a.x === b.x &&
        a.y === b.y &&
        a.setId === b.setId &&
        a.cells.length === b.cells.length &&
        a.cells.every((tile, i) => tile === b.cells[i])),
    width,
  );
  if (
    !tiles &&
    !placements &&
    base?.name === layer.name &&
    !!base.hidden === !!layer.hidden &&
    !!base.locked === !!layer.locked
  )
    return;
  return { name: layer.name, hidden: layer.hidden, locked: layer.locked, tiles, placements };
}

function readSplices(value: unknown, length: number, limit: number): Splice<unknown>[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.length) throw Error("Invalid terrain preview patch.");
  let previous = -1;
  let end = 0;
  let count = length;
  for (const splice of value) {
    if (!splice || typeof splice !== "object") throw Error("Invalid terrain preview patch.");
    const { at, delete: remove = 0, insert } = splice;
    if (
      !Number.isSafeInteger(at) ||
      at <= previous ||
      at < end ||
      at > length ||
      !Number.isSafeInteger(remove) ||
      remove < 0 ||
      remove > length - at ||
      (insert !== undefined && !Array.isArray(insert)) ||
      (!remove && !insert?.length)
    )
      throw Error("Invalid terrain preview patch.");
    previous = at;
    end = at + remove;
    count += (insert?.length ?? 0) - remove;
  }
  if (count > limit) throw Error("Invalid terrain preview patch.");
  return value;
}

function applySplices<T>(base: T[], splices: Splice<unknown>[], insertions: T[]): T[] {
  if (!splices.length) return base;
  const removed = splices.reduce((count, splice) => count + (splice.delete ?? 0), 0);
  const result: T[] = new Array(base.length - removed + insertions.length);
  let end = 0;
  let inserted = 0;
  let written = 0;
  for (const splice of splices) {
    for (let i = end; i < splice.at; i++) result[written++] = base[i];
    const count = splice.insert?.length ?? 0;
    for (let i = 0; i < count; i++) result[written++] = insertions[inserted++];
    end = splice.at + (splice.delete ?? 0);
  }
  for (let i = end; i < base.length; i++) result[written++] = base[i];
  return result;
}

function decodePreviewInsertions(
  tiles: unknown[],
  placements: unknown[],
  { width, height }: PreviewScene,
  layer: TileLayer,
) {
  // The patch carries every cell of each new placement. Decode the inserts in
  // their own bounding box so a one-cell preview does not allocate scene-sized grids.
  if (!tiles.length && !placements.length) return { tiles: [], terrainPlacements: [] };
  let left = width,
    top = height,
    right = 0,
    bottom = 0;
  for (const region of tiles) {
    if (!region || typeof region !== "object") throw Error("Invalid terrain preview tile.");
    const { x, y, width: w, height: h } = region as PaintedTile;
    if (
      ![x, y, w, h].every(Number.isSafeInteger) ||
      x < 0 ||
      y < 0 ||
      w < 1 ||
      h < 1 ||
      x + w > width ||
      y + h > height
    )
      throw Error("Invalid terrain preview tile.");
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + w);
    bottom = Math.max(bottom, y + h);
  }
  const local = (value: unknown) => {
    if (
      !value ||
      typeof value !== "object" ||
      !("x" in value) ||
      !("y" in value) ||
      typeof value.x !== "number" ||
      typeof value.y !== "number"
    )
      throw Error("Invalid terrain preview entry.");
    return { ...value, x: value.x - left, y: value.y - top };
  };
  const [inserted] = decodeTileLayers(
    [
      {
        id: layer.id,
        name: layer.name,
        tiles: tiles.map(local),
        terrainPlacements: placements.map(local),
      },
    ],
    right - left,
    bottom - top,
  );
  const absolute = <T extends { x: number; y: number }>(value: T): T => ({
    ...value,
    x: value.x + left,
    y: value.y + top,
  });
  return {
    tiles: inserted.tiles.map(absolute),
    terrainPlacements: inserted.terrainPlacements?.map(absolute),
  };
}

export function decodeTerrainPreview(value: unknown, scene: PreviewScene, layer: TileLayer) {
  if (!value || typeof value !== "object" || !("changed" in value))
    throw Error("Invalid terrain preview.");
  const patch = "patch" in value ? value.patch : undefined;
  if (value.changed === false && patch === undefined) return;
  if (value.changed !== true || !patch || typeof patch !== "object")
    throw Error("Invalid terrain preview patch.");
  const { width, height } = scene;
  const { terrainPlacements = [], ...fields } = layer;
  const tiles = readSplices(
    "tiles" in patch ? patch.tiles : undefined,
    layer.tiles.length,
    width * height,
  );
  const placements = readSplices(
    "placements" in patch ? patch.placements : undefined,
    terrainPlacements.length,
    width * height,
  );
  if (!tiles.length && !placements.length) throw Error("Invalid terrain preview patch.");
  const inserted = decodePreviewInsertions(
    tiles.flatMap((splice) => splice.insert ?? []),
    placements.flatMap((splice) => splice.insert ?? []),
    scene,
    layer,
  );
  const nextPlacements = applySplices(
    terrainPlacements,
    placements,
    inserted.terrainPlacements ?? [],
  );
  return {
    ...fields,
    tiles: applySplices(layer.tiles, tiles, inserted.tiles),
    ...(nextPlacements.length ? { terrainPlacements: nextPlacements } : {}),
  };
}

export function createTerrainPreview(
  scene: PreviewScene,
  baseRevision: string,
  layer: TileLayer,
  savedLayer: TileLayer | undefined,
  setId: string,
  color: number,
  size: number,
  brushSize = 1,
): TerrainBrushPreview {
  const draft = layerDraft(savedLayer, layer, scene.width);
  return {
    key: `${setId}/${color}`,
    size,
    async request(target, signal) {
      const footprint = Array.isArray(target)
        ? {
            ...(brushSize > 1 && { brushSize }),
            cells: target.map((cell) => ({
              x: cell % scene.width,
              y: Math.floor(cell / scene.width),
            })),
          }
        : target;
      const response = await editorWrite(
        projectPath(`api/project/scenes/${scene.id}/terrain-preview`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            baseRevision,
            layerId: layer.id,
            draft,
            stroke: { setId, color, ...footprint },
          }),
          signal,
        },
      );
      if (!response.ok)
        throw Error((await response.text()).trim().replace(/^invalid project input: /, ""));
      const preview: unknown = await response.json();
      signal.throwIfAborted();
      return decodeTerrainPreview(preview, scene, layer);
    },
  };
}
