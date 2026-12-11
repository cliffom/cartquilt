import { projectPath } from "./editor-route.js";
import type { TileArea } from "./grid-geometry.js";
import type { Actor, ActorFootprint, Point } from "./model.js";

export const roomTiles = {
  floor: "Floor",
  wall: "Wall",
  doorway: "Doorway",
  rug: "Rug",
} as const;
export const courierSprite = "starter:courier";
const projectPNG = /^[a-zA-Z0-9_-]+\.png$/;
const importedID = /^asset-[a-f0-9]{32}$/;
export type ArtworkKind = "tile" | "sprite";
export type TiledStamp = {
  id: number;
  width: number;
  height: number;
  cells: string[];
  probability?: number | null;
};

export type ArtworkAsset = {
  tiled?: TiledStamp;
  id: string;
  name: string;
  kind: ArtworkKind;
  packId?: string;
  updatable?: boolean;
  packName?: string;
  sourceCell?: Point;
  width: number;
  height: number;
};
export type ArtworkTerrainSet = {
  id: string;
  name: string;
  packName: string;
  size: 1 | 2;
  colors: string[];
  colorProbabilities?: (number | null)[];
};

export type TerrainPlacement = Point & { setId?: string; cells: string[] };
export type PaintedTile = TileArea & { tile: string };
export type TileLayer = {
  id: string;
  name: string;
  hidden: boolean;
  locked?: boolean;
  tiles: PaintedTile[];
  terrainPlacements?: TerrainPlacement[];
};
export type ActorChange =
  | { op: "move"; actorId: string; position: Point; expected?: string }
  | { op: "remove"; actorId: string; expected?: string }
  | { op: "insert"; actorId: string; actor: Actor }
  | { op: "restore"; actorId: string; record: string; index: number };
export type ActorBatchEdit = {
  op: "edit-actors";
  actorChanges: ActorChange[];
  expectedOrder?: string[];
};

export function decodeActorBatchUndo(value: unknown): ActorChange[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw Error("Invalid actor undo response.");
  return value.map((change: Record<string, unknown>) => {
    if (typeof change?.actorId === "string" && change.actorId) {
      const { actorId, expected, index, record, position, op } = change;
      if (
        op === "restore" &&
        typeof record === "string" &&
        typeof index === "number" &&
        Number.isSafeInteger(index) &&
        index >= 0
      )
        return { op, actorId, record, index };
      if (typeof expected === "string" && expected) {
        if (op === "remove") return { op, actorId, expected };
        if (
          op === "move" &&
          position &&
          typeof position === "object" &&
          "x" in position &&
          typeof position.x === "number" &&
          Number.isSafeInteger(position.x) &&
          "y" in position &&
          typeof position.y === "number" &&
          Number.isSafeInteger(position.y)
        )
          return { op, actorId, expected, position: { x: position.x, y: position.y } };
      }
    }
    throw Error("Invalid actor undo response.");
  });
}

export type ArtworkEdit =
  | { op: "add-layer"; name: string }
  | { op: "remove-layer" | "toggle-layer"; layerId: string }
  | { op: "raise-layer" | "lower-layer"; layerId: string }
  | { op: "reorder-layer"; layerId: string; adjacentLayerId: string; above: boolean }
  | { op: "paint"; layerId: string; tile: string; area: TileArea }
  | { op: "erase"; layerId: string; area: TileArea }
  | { op: "move-tiles"; layerId: string; area: TileArea; position: Point }
  | { op: "place-sprite"; sprite: string; area: TileArea; actorId?: string }
  | { op: "move-actor"; actorId: string; position: Point }
  | { op: "edit-actor"; actorId: string; position: Point; footprint: ActorFootprint | null }
  | { op: "remove-actor"; actorId: string }
  | { op: "restore-actor"; actorRecord: string; actorIndex: number; position?: Point };

export type ArtworkMove = Extract<ArtworkEdit, { op: "move-tiles" | "move-actor" }>;
export type ActorGeometryEdit = Extract<ArtworkEdit, { op: "edit-actor" }> & {
  expectedActor?: Actor;
};
export type SpritePlacement = Extract<ArtworkEdit, { op: "place-sprite" }> & {
  actorId: string;
  expectedActor?: Actor;
};
export type ActorRestoreHistory = Extract<ArtworkEdit, { op: "restore-actor" }> & {
  expectedActor?: Actor;
  removalWriteId?: string;
  neighbors?: { previous?: string; next?: string };
};
export type ActorHistoryEdit =
  | SpritePlacement
  | ActorRestoreHistory
  | (Extract<ArtworkEdit, { op: "remove-actor" }> & { expectedActor?: Actor });
export type ArtworkHistoryEdit =
  | ActorBatchEdit
  | ArtworkMove
  | ActorGeometryEdit
  | ActorHistoryEdit
  | { op: "restore-layers"; layers: TileLayer[] };

export function isArtworkReference(kind: ArtworkKind, value: unknown): value is string {
  return (
    typeof value === "string" &&
    ((kind === "tile" ? Object.hasOwn(roomTiles, value) : value === courierSprite) ||
      (value.startsWith(`${kind}:`) &&
        (projectPNG.test(value.slice(kind.length + 1)) ||
          importedID.test(value.slice(kind.length + 1)))))
  );
}

export function artworkImage(kind: ArtworkKind, id: string, version?: string) {
  if (kind === "sprite" && projectPNG.test(id)) return projectPath(`assets/${id}`);
  if (id.startsWith(`${kind}:`))
    return (
      projectPath(`api/artwork-assets/${kind}/${id.slice(kind.length + 1)}`) +
      (version ? `?image=${encodeURIComponent(version)}` : "")
    );
  return `/starter/${id === courierSprite ? "courier" : id}.png`;
}

export async function loadArtworkAssets(signal?: AbortSignal): Promise<ArtworkAsset[]> {
  const response = await fetch(projectPath("api/artwork-assets"), { signal });
  if (!response.ok) throw Error("Could not load the asset library.");
  return decodeArtworkAssets(await response.json());
}

export function decodeArtworkAssets(data: unknown): ArtworkAsset[] {
  if (!Array.isArray(data)) throw Error("Invalid asset library.");
  return data.filter(
    (entry): entry is ArtworkAsset =>
      entry &&
      (entry.kind === "tile" || entry.kind === "sprite") &&
      isArtworkReference(entry.kind, entry.id) &&
      (entry.updatable === undefined || typeof entry.updatable === "boolean") &&
      (entry.packId === undefined || typeof entry.packId === "string") &&
      (entry.packName === undefined || typeof entry.packName === "string") &&
      (entry.sourceCell === undefined ||
        (entry.sourceCell &&
          [entry.sourceCell.x, entry.sourceCell.y].every(
            (v: number) => Number.isInteger(v) && v >= 0 && v < 1024,
          ))) &&
      (entry.tiled === undefined || validTiledStamp(entry.tiled, entry.id)) &&
      typeof entry.name === "string" &&
      Number.isInteger(entry.width) &&
      entry.width > 0 &&
      Number.isInteger(entry.height) &&
      entry.height > 0,
  );
}

function validTiledStamp(stamp: TiledStamp | null, assetId: string) {
  return (
    stamp !== null &&
    validTiledProbability(stamp.probability) &&
    Number.isSafeInteger(stamp.id) &&
    stamp.id >= 0 &&
    [stamp.width, stamp.height].every(
      (size) => Number.isInteger(size) && size > 0 && size <= 1024,
    ) &&
    Array.isArray(stamp.cells) &&
    stamp.cells.length === stamp.width * stamp.height &&
    stamp.cells[0] === assetId &&
    stamp.cells.every((cell) => isArtworkReference("tile", cell)) &&
    new Set(stamp.cells).size === stamp.cells.length
  );
}

export function validTiledProbability(value: unknown): value is number | null | undefined {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "number" && Number.isFinite(value) && value >= 0)
  );
}

export type ArtworkUsage = {
  sceneId: string;
  name: string;
  paintedCells: number;
  actors: number;
};

export type ArtworkSheet = {
  width: number;
  height: number;
  tileSize: 8 | 16;
  columns: number;
  margin: number;
  spacing: number;
};

export type ArtworkImportSummary = {
  packId: string;
  name: string;
  assetCount: number;
  usedBy: ArtworkUsage[];
  tileSheet?: ArtworkSheet;
};

const importID = /^[a-z][a-z0-9-]*$/;

export function isArtworkImportID(value: unknown): value is string {
  return typeof value === "string" && importID.test(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function validArtworkSheet(value: ArtworkSheet | null) {
  if (!value) return false;
  const { width, height, tileSize, columns, margin, spacing } = value;
  return (
    [width, height, columns, margin, spacing].every(isCount) &&
    (tileSize === 8 || tileSize === 16) &&
    width <= 8192 &&
    height <= 8192 &&
    width * height <= 16 * 1024 * 1024 &&
    columns >= 1 &&
    columns <= 1024 &&
    spacing <= Math.max(width, height) &&
    2 * margin + tileSize + (columns - 1) * (tileSize + spacing) <= width &&
    2 * margin + tileSize <= height
  );
}

export function decodeArtworkImports(value: unknown): {
  revision: string;
  imports: ArtworkImportSummary[];
} {
  const data = value as { revision?: unknown; imports?: unknown } | null;
  if (
    typeof data?.revision !== "string" ||
    !/^[a-f0-9]{64}$/.test(data.revision) ||
    !Array.isArray(data.imports) ||
    !data.imports.every(
      (pack) =>
        isArtworkImportID(pack?.packId) &&
        typeof pack.name === "string" &&
        isCount(pack.assetCount) &&
        pack.assetCount > 0 &&
        (pack.tileSheet === undefined || validArtworkSheet(pack.tileSheet)) &&
        Array.isArray(pack.usedBy) &&
        pack.usedBy.every(
          (usage: ArtworkUsage | null) =>
            typeof usage?.sceneId === "string" &&
            /^[a-z][a-z0-9-]*$/.test(usage.sceneId) &&
            typeof usage.name === "string" &&
            isCount(usage.paintedCells) &&
            isCount(usage.actors) &&
            usage.paintedCells + usage.actors > 0,
        ),
    )
  ) {
    throw Error("Invalid artwork import list.");
  }
  return { revision: data.revision, imports: data.imports };
}

export async function loadArtworkImports(signal: AbortSignal) {
  const response = await fetch(projectPath("api/artwork-imports"), { signal });
  if (!response.ok) throw Error("Could not load artwork imports.");
  return decodeArtworkImports(await response.json());
}

export function terrainPlacementArea(placement: TerrainPlacement): TileArea {
  const size = placement.cells.length === 4 ? 2 : 1;
  return { x: placement.x, y: placement.y, width: size, height: size };
}

export function matchingTerrainPlacements(layer: TileLayer, width: number, height: number) {
  if (!layer.terrainPlacements?.length) return [];
  const cells: string[] = new Array(width * height);
  for (const tile of layer.tiles) {
    for (let y = tile.y; y < tile.y + tile.height; y++) {
      const start = y * width + tile.x;
      cells.fill(tile.tile, start, start + tile.width);
    }
  }
  const occupied = new Set<number>();
  return layer.terrainPlacements.filter((placement) => {
    const size = terrainPlacementArea(placement).width;
    const indices = placement.cells.map(
      (_, i) => (placement.y + Math.floor(i / size)) * width + placement.x + (i % size),
    );
    if (indices.some((index, i) => occupied.has(index) || cells[index] !== placement.cells[i]))
      return false;
    for (const index of indices) occupied.add(index);
    return true;
  });
}

export function withMatchingTerrainPlacements(layer: TileLayer, width: number, height: number) {
  if (!layer.terrainPlacements) return layer;
  const placements = matchingTerrainPlacements(layer, width, height);
  if (placements.length === layer.terrainPlacements.length) return layer;
  const { terrainPlacements: _, ...rest } = layer;
  return placements.length ? { ...rest, terrainPlacements: placements } : rest;
}
