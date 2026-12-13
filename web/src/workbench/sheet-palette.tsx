import type { TilesetUpdatePack } from "./tileset-update.js";
import { PopoverChoice } from "./ui/popover-choice.js";
import { ActionButton, Button, Disclosure } from "./ui/controls.js";
import {
  type Ref,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { artworkImage, type ArtworkAsset } from "../artwork-model.js";
import { containsTile, tileArea } from "../grid-geometry.js";
import type { Point } from "../model.js";
import type { ScenePattern } from "../scene-area.js";

export function SheetPalette({
  cancelSelection,
  tiles,
  choose,
  versions,
  update,
  disabled,
}: {
  cancelSelection: Ref<() => boolean>;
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
  function resetSelection() {
    pointer.current = undefined;
    setAnchor(undefined);
    setEnd(undefined);
  }
  useImperativeHandle(cancelSelection, () => () => {
    if (!anchor) return false;
    resetSelection();
    return true;
  });

  // Scene restores focus without scrolling. Keep the cell visible as the inspector
  // resizes, but never scroll the grid under a captured pointer.
  const revealFocusedCell = useCallback(() => {
    const cell = document.activeElement;
    if (pointer.current === undefined && cell && grid.current?.contains(cell))
      cell.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []);
  const showGrid = !!sheet && source.length > 0;
  useLayoutEffect(() => {
    if (!showGrid) return;
    const inspector = grid.current?.closest(".scene-inspector");
    if (!inspector) return;
    const observer = new ResizeObserver(revealFocusedCell);
    observer.observe(inspector);
    return () => observer.disconnect();
  }, [showGrid, revealFocusedCell]);

  function finish(first: Point, last: Point) {
    const area = tileArea(first, last);
    const regions = source.flatMap(({ id, sourceCell }) =>
      sourceCell && containsTile(area, sourceCell.x, sourceCell.y)
        ? [{ tile: id, x: sourceCell.x - area.x, y: sourceCell.y - area.y, width: 1, height: 1 }]
        : [],
    );
    if (regions.length)
      choose({ width: area.width, height: area.height, tiles: regions, target: "artwork" });
    resetSelection();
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
      <PopoverChoice
        label="Source sheet"
        menuLabel="Source sheets"
        items={[
          { id: "", name: "Choose a sheet" },
          ...[...packs.values()].map(({ id, name }) => ({ id, name })),
        ]}
        value={selectedPack ? sheet : ""}
        disabled={disabled}
        change={(id) => {
          setSheet(id);
          resetSelection();
        }}
      />
      {sheet && (
        <>
          {selectedPack?.updatable && (
            <ActionButton
              type="button"
              aria-haspopup="dialog"
              disabled={disabled}
              onClick={(event) => update(selectedPack, event.currentTarget)}
            >
              Update from PNG
            </ActionButton>
          )}
          {showGrid && (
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
                    const last = at(e.clientX, e.clientY);
                    if (anchor && last) finish(anchor, last);
                    else resetSelection();
                  }}
                  onPointerCancel={resetSelection}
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
                          onFocus={revealFocusedCell}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            // WebKit's default mouse down can leave Escape targeting the page.
                            e.preventDefault();
                            pointer.current = e.pointerId;
                            e.currentTarget.setPointerCapture(e.pointerId);
                            e.currentTarget.focus({ preventScroll: true });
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
