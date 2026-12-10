import type { TilesetUpdatePack } from "./tileset-update.js";
import { FieldLabel, Select } from "./ui/fields.js";
import { Disclosure, Button } from "./ui/controls.js";
import { useState, useRef } from "react";
import { artworkImage, type ArtworkAsset } from "../artwork-model.js";
import { containsTile, tileArea } from "../grid-geometry.js";
import type { Point } from "../model.js";
import type { ScenePattern } from "../scene-area.js";

export function SheetPalette({
  tiles,
  choose,
  versions,
  update,
  disabled,
}: {
  tiles: ArtworkAsset[];
  versions?: ReadonlyMap<string, string>;
  update: (pack: TilesetUpdatePack, trigger: HTMLButtonElement) => void;
  disabled: boolean;
  choose: (pattern: ScenePattern) => void;
}) {
  const packs = new Map<string, TilesetUpdatePack & { updatable?: boolean }>();
  for (const tile of tiles) {
    if (
      tile.packId &&
      (tile.sourceCell || (tile.tiled && tile.updatable)) &&
      !packs.has(tile.packId)
    )
      packs.set(tile.packId, {
        id: tile.packId,
        name: tile.packName ?? tile.packId,
        updatable: tile.updatable,
        tiled: !!tile.tiled,
      });
  }
  const [sheet, setSheet] = useState("");
  const [anchor, setAnchor] = useState<Point>();
  const [end, setEnd] = useState<Point>();
  const pointer = useRef<number>(undefined);
  const grid = useRef<HTMLDivElement>(null);
  const source = tiles.filter((t) => t.packId === sheet && t.sourceCell);
  const selectedPack = packs.get(sheet);
  const bounds = anchor && end && tileArea(anchor, end);
  function finish(first: Point, last: Point) {
    const area = tileArea(first, last);
    const regions = source.flatMap(({ id, sourceCell }) =>
      sourceCell && containsTile(area, sourceCell.x, sourceCell.y)
        ? [{ tile: id, x: sourceCell.x - area.x, y: sourceCell.y - area.y, width: 1, height: 1 }]
        : [],
    );
    if (regions.length)
      choose({ width: area.width, height: area.height, tiles: regions, target: "artwork" });
    setAnchor(undefined);
    setEnd(undefined);
  }
  function at(x: number, y: number) {
    const node = document
      .elementFromPoint(x, y)
      ?.closest<HTMLButtonElement>("button[data-sheet-x]");
    if (node && grid.current?.contains(node))
      return { x: Number(node.dataset.sheetX), y: Number(node.dataset.sheetY) };
  }
  if (!packs.size) return null;
  return (
    <Disclosure label="Sheet pattern" className="sheet-palette">
      <FieldLabel>
        Source sheet{" "}
        <Select
          value={sheet}
          onChange={(e) => {
            setSheet(e.target.value);
            setAnchor(undefined);
            setEnd(undefined);
          }}
        >
          <option value="">Choose a sheet</option>
          {[...packs].map(([id, { name }]) => (
            <option value={id} key={id}>
              {name}
            </option>
          ))}
        </Select>
      </FieldLabel>
      {sheet && (
        <>
          {selectedPack?.updatable && (
            <Button
              type="button"
              aria-haspopup="dialog"
              disabled={disabled}
              onClick={(event) => update(selectedPack, event.currentTarget)}
            >
              Update from PNG
            </Button>
          )}
          {!!source.length && (
            <>
              <small>Drag across tiles or activate two corners with Enter. Escape cancels.</small>
              <div className="sheet-scroll">
                <div
                  className="sheet-grid"
                  ref={grid}
                  onPointerMove={(e) => {
                    if (pointer.current === e.pointerId) setEnd(at(e.clientX, e.clientY));
                  }}
                  onPointerUp={(e) => {
                    if (pointer.current !== e.pointerId) return;
                    pointer.current = undefined;
                    const last = at(e.clientX, e.clientY);
                    if (anchor && last) finish(anchor, last);
                    else setAnchor(undefined);
                  }}
                  onPointerCancel={() => {
                    pointer.current = undefined;
                    setAnchor(undefined);
                  }}
                >
                  {source.map(
                    ({ id, name, sourceCell: p }) =>
                      p && (
                        <Button
                          type="button"
                          key={id}
                          data-sheet-x={p.x}
                          data-sheet-y={p.y}
                          aria-label={`${name} at ${p.x}, ${p.y}`}
                          aria-pressed={!!bounds && containsTile(bounds, p.x, p.y)}
                          style={{ gridColumn: p.x + 1, gridRow: p.y + 1 }}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            pointer.current = e.pointerId;
                            e.currentTarget.setPointerCapture(e.pointerId);
                            setAnchor(p);
                            setEnd(p);
                          }}
                          onClick={(e) => {
                            if (e.detail === 0) {
                              if (anchor) finish(anchor, p);
                              else {
                                setAnchor(p);
                                setEnd(p);
                              }
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              pointer.current = undefined;
                              setAnchor(undefined);
                              setEnd(undefined);
                            }
                          }}
                        >
                          <img
                            alt=""
                            src={artworkImage("tile", id, versions?.get(id))}
                            loading="lazy"
                          />
                        </Button>
                      ),
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}
      {bounds && (
        <output>
          {bounds.width} × {bounds.height}
        </output>
      )}
    </Disclosure>
  );
}
