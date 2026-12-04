import { Fragment } from "react";
import type { Point, Scene } from "../model.js";
import { areasOverlap, containsTile, type TileArea } from "../grid-geometry.js";
import { roomTiles } from "../artwork-model.js";
import {
  collisionOverrideKinds,
  elementKinds,
  isKeyOf,
  terrainKinds,
  type CollisionOverrideKind,
} from "../blockout-model.js";
import type { TerrainBrush } from "../blockout-paint.js";
import { pixelsPerTile } from "../project-constants.js";

export function CellContents({
  scene,
  cell,
  previewTerrain,
  previewArtwork,
  collision,
}: {
  scene: Scene;
  cell: Point;
  previewTerrain?: TerrainBrush;
  previewArtwork?: { layerId: string; tile: string | undefined };
  collision?: { state: string; detail: string; override?: CollisionOverrideKind };
}) {
  const { x, y } = cell;
  const covers = (area: TileArea) => containsTile(area, x, y);
  const pixelArea = {
    x: x * pixelsPerTile,
    y: y * pixelsPerTile,
    width: pixelsPerTile,
    height: pixelsPerTile,
  };
  const { blockout } = scene;
  const terrain = previewTerrain ?? blockout.terrain.find(covers)?.kind;
  const entries: [string, string[]][] = [
    [
      "Actors",
      scene.actors.filter((actor) => areasOverlap(pixelArea, actor)).map((actor) => actor.name),
    ],
    [
      "Markers and guides",
      blockout.elements.filter(covers).map((item) => item.label || elementKinds[item.kind].label),
    ],
    [
      "Entrances",
      scene.entrances.filter((item) => item.x === x && item.y === y).map((item) => item.name),
    ],
    [
      "Artwork",
      scene.tileLayers.flatMap((layer) => {
        const tile =
          previewArtwork?.layerId === layer.id
            ? previewArtwork.tile
            : layer.tiles.find(covers)?.tile;
        if (!tile) return [];
        const name = isKeyOf(roomTiles, tile) ? roomTiles[tile] : tile.replace(/^tile:/, "");
        return [`${name} · ${layer.name}${layer.hidden ? " (hidden)" : ""}`];
      }),
    ],
  ];
  return (
    <dl className="cell-contents">
      <dt>Terrain</dt>
      <dd>{terrain && terrain !== "erase" ? terrainKinds[terrain] : "Unpainted"}</dd>
      {collision && (
        <>
          <dt>Collision</dt>
          <dd>
            <output aria-label="Cell collision" title={collision.detail}>
              {collision.state}
            </output>
          </dd>
          <dt>Override</dt>
          <dd>{collision.override ? collisionOverrideKinds[collision.override] : "None"}</dd>
        </>
      )}
      {entries.map(
        ([label, values]) =>
          values.length > 0 && (
            <Fragment key={label}>
              <dt>{label}</dt>
              <dd>{values.join(", ")}</dd>
            </Fragment>
          ),
      )}
    </dl>
  );
}
