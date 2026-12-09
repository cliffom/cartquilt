import { artworkImage, type ArtworkAsset } from "../artwork-model.js";

export function tileDisplayName(tile: ArtworkAsset) {
  if (!tile.tiled) return tile.name;
  const number = `Tile ${tile.tiled.id}`;
  return tile.name === `${tile.packName} · ${number}` ? number : tile.name;
}

export function TileThumbnail({
  tile,
  versions,
}: {
  tile: ArtworkAsset;
  versions?: ReadonlyMap<string, string>;
}) {
  const stamp = tile.tiled;
  const image = (id: string) => (
    <img
      key={id}
      src={artworkImage("tile", id, versions?.get(id))}
      alt=""
      loading="lazy"
      draggable={false}
    />
  );
  return stamp && stamp.cells.length > 1 ? (
    <span
      className="tile-stamp-thumbnail"
      style={{ gridTemplateColumns: `repeat(${stamp.width}, 1fr)` }}
    >
      {stamp.cells.map(image)}
    </span>
  ) : (
    image(tile.id)
  );
}
