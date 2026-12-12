import { ActionButton } from "./ui/controls.js";
import { Pencil } from "lucide-react";
import type { ReactNode } from "react";
import type { Point, Scene } from "../model.js";
import { areasOverlap, containsTile, type TileArea } from "../grid-geometry.js";
import { roomTiles } from "../artwork-model.js";
import {
  collisionOverrideKinds,
  blockoutElementName,
  isKeyOf,
  terrainKinds,
} from "../blockout-model.js";
import { isLandingOnly, type SceneCollision } from "../terrain-collision.js";
import type { TerrainBrush } from "../blockout-paint.js";
import { pixelsPerTile } from "../project-constants.js";

type ArtworkPreview = { layerId: string; tile: string | undefined };

// Format the same resolved cell as the mask and Play, including brush previews.
export function describeCollision(position: string, cell: ReturnType<SceneCollision>) {
  const { terrain, actor, override } = cell ?? {};
  const landing = isLandingOnly(cell);
  const state = landing ? "Landing only" : cell?.blocked ? "Blocked" : "Open";
  const material = terrain && terrainKinds[terrain];
  const result = `Tile ${position} · ${state}`;
  let detail = result;
  let cause: string | undefined = material;
  let qualifier: string | undefined;
  if (override) {
    const sources = [material && `Terrain · ${material}`, actor && `Actor · ${actor.name}`].filter(
      Boolean,
    );
    detail += ` · Override · ${collisionOverrideKinds[override]} Underlying · ${sources.join(" · ") || "Open"}`;
    const base = [material, actor && "actor footprint"].filter(Boolean).join(" + ");
    cause = `overrides ${base || "open terrain"}`;
    if (terrain === "climb" && override === "open") cause = qualifier = "climbable";
    else if (actor) qualifier = "overrides footprint";
    else if (terrain || cell?.blocked) qualifier = "by override";
  } else {
    if (material) detail += ` · Terrain · ${material}`;
    if (actor) {
      detail += ` Actor · ${actor.name}`;
      cause = qualifier = "actor footprint";
    } else if (landing) {
      cause = qualifier = "from above";
    } else if (!material) detail += " · No terrain blocker";
  }
  return {
    state,
    override,
    qualifier,
    detail: position && detail,
    caption: position && (cause ? `${result} · ${cause}` : result),
  };
}

export function cellMarkers(scene: Scene, { x, y }: Point) {
  return scene.blockout.elements.filter((item) => containsTile(item, x, y));
}

function cellEntries(scene: Scene, cell: Point, previewArtwork?: ArtworkPreview) {
  const { x, y } = cell;
  const covers = (area: TileArea) => containsTile(area, x, y);
  const pixelArea = {
    x: x * pixelsPerTile,
    y: y * pixelsPerTile,
    width: pixelsPerTile,
    height: pixelsPerTile,
  };
  return {
    actors: scene.actors
      .filter((actor) => areasOverlap(pixelArea, actor))
      .map((actor) => actor.name),
    markers: cellMarkers(scene, cell),
    entrances: scene.entrances
      .filter((item) => item.x === x && item.y === y)
      .map((item) => item.name),
    artwork: scene.tileLayers.flatMap((layer) => {
      const tile =
        previewArtwork?.layerId === layer.id ? previewArtwork.tile : layer.tiles.find(covers)?.tile;
      if (!tile) return [];
      const name = isKeyOf(roomTiles, tile) ? roomTiles[tile] : tile.replace(/^tile:/, "");
      return [`${name} · ${layer.name}${layer.hidden ? " (hidden)" : ""}`];
    }),
  };
}

function CellDetail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="cell-readout-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function CellContents({
  scene,
  cell,
  previewTerrain,
  previewArtwork,
  collision,
  editMarker,
  disabled,
}: {
  scene: Scene;
  cell: Point | undefined;
  previewTerrain?: TerrainBrush;
  previewArtwork?: ArtworkPreview;
  collision?: ReturnType<typeof describeCollision>;
  editMarker?: (id: string, trigger: HTMLButtonElement) => void;
  disabled: boolean;
}) {
  const terrain =
    cell &&
    (previewTerrain ??
      scene.blockout.terrain.find((area) => containsTile(area, cell.x, cell.y))?.kind);
  const entries = cell && cellEntries(scene, cell, previewArtwork);
  return (
    <dl className="cell-contents">
      <CellDetail label="Terrain">
        {!cell ? "-" : terrain && terrain !== "erase" ? terrainKinds[terrain] : "Unpainted"}
      </CellDetail>
      {collision && (
        <>
          <CellDetail label="Collision">
            <output aria-label="Cell collision" title={collision.detail || undefined}>
              {cell ? collision.state : "-"}
            </output>
            {cell && collision.qualifier && <span> · {collision.qualifier}</span>}
          </CellDetail>
          <CellDetail label="Override">
            {!cell ? "-" : collision.override ? collisionOverrideKinds[collision.override] : "None"}
          </CellDetail>
        </>
      )}
      <CellDetail label="Actors">{entries?.actors.join(", ") || "-"}</CellDetail>
      <CellDetail label="Markers and guides">
        {editMarker && entries?.markers.length ? (
          <div className="cell-marker-values">
            {entries.markers.map((item) => {
              const name = blockoutElementName(item);
              return (
                <ActionButton
                  key={item.id}
                  variant="plain"
                  className="cell-marker-edit"
                  aria-label={`Edit ${name}`}
                  aria-haspopup="dialog"
                  disabled={disabled}
                  onClick={(event) => editMarker(item.id, event.currentTarget)}
                >
                  <span>{name}</span>
                  <Pencil size={12} aria-hidden="true" />
                </ActionButton>
              );
            })}
          </div>
        ) : (
          entries?.markers.map(blockoutElementName).join(", ") || "-"
        )}
      </CellDetail>
      <CellDetail label="Entrances">{entries?.entrances.join(", ") || "-"}</CellDetail>
      <CellDetail label="Artwork">{entries?.artwork.join(", ") || "-"}</CellDetail>
    </dl>
  );
}

function cellEditTargets(scene: Scene, point: Point) {
  const { x, y } = point;
  const cell = {
    x: x * pixelsPerTile,
    y: y * pixelsPerTile,
    width: pixelsPerTile,
    height: pixelsPerTile,
  };
  const covers = (area: TileArea) => containsTile(area, x, y);
  return [
    ...scene.actors
      .filter((actor) => areasOverlap(actor, cell))
      .map((a) => ({ kind: "artwork" as const, id: a.id, name: a.name })),
    ...scene.exits.filter(covers).map((e) => ({ kind: "exit" as const, id: e.id, name: e.name })),
    ...scene.entrances
      .filter((e) => e.x === x && e.y === y)
      .map((e) => ({ kind: "entrance" as const, id: e.id, name: e.name })),
  ];
}

export function CellActions({
  scene,
  point,
  disabled,
  actorEditDisabledReason,
  editObject,
}: {
  scene: Scene;
  point: Point;
  disabled: boolean;
  actorEditDisabledReason?: string;
  editObject: (kind: "artwork" | "entrance" | "exit", id: string, trigger: HTMLElement) => void;
}) {
  const items = cellEditTargets(scene, point);
  if (!items.length) return null;
  const showActorEditReason =
    actorEditDisabledReason && items.some(({ kind }) => kind === "artwork");
  return (
    <div className="cell-actions">
      {items.map(({ kind, id, name }) => (
        <ActionButton
          variant="plain"
          type="button"
          key={kind + id}
          aria-haspopup="dialog"
          title={
            kind === "artwork"
              ? (actorEditDisabledReason ?? `Edit actor · ${id}`)
              : `Edit ${kind} · ${id}`
          }
          aria-description={kind === "artwork" ? actorEditDisabledReason : undefined}
          disabled={disabled || (kind === "artwork" && !!actorEditDisabledReason)}
          onClick={(event) => editObject(kind, id, event.currentTarget)}
        >
          Edit {name}
        </ActionButton>
      ))}
      {showActorEditReason && <small>{actorEditDisabledReason}</small>}
    </div>
  );
}
