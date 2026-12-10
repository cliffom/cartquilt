import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import {
  loadArtworkImports,
  type ArtworkAsset,
  type ArtworkImportSummary,
} from "../artwork-model.js";
import { projectPath } from "../editor-route.js";
import { TileThumbnail, tileDisplayName } from "./tile-thumbnail.js";
import { ActionButton, Button, DialogSurface } from "./ui/controls.js";
import { Field, Input, Select } from "./ui/fields.js";
import { filterBySearch } from "./ui/list-search.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import "./tile-browser.css";

export type TileBrowserPreferences = {
  source?: string;
  query: string;
  zoom: "fit" | number;
};

type SheetTile = { tile: ArtworkAsset; column: number; row: number };

const windowThreshold = 1024;
const overscan = 2;

function tileSources(tiles: ArtworkAsset[], packs: ArtworkImportSummary[]) {
  const catalog = new Map(packs.map((pack) => [pack.packId, pack]));
  const nameCounts = new Map<string, number>();
  const nameOrdinals = new Map<string, number>();
  const sourceLabels = new Map<string, string>();
  for (const { name, tileSheet } of packs) {
    if (tileSheet) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }
  for (const { name, packId, tileSheet } of packs) {
    if (!tileSheet || nameCounts.get(name) === 1) continue;
    const ordinal = (nameOrdinals.get(name) ?? 0) + 1;
    nameOrdinals.set(name, ordinal);
    sourceLabels.set(packId, `${name} · Import ${ordinal}`);
  }
  const byPack = new Map<string, ArtworkAsset[]>();
  for (const tile of tiles) {
    if (tile.packId && !catalog.get(tile.packId)?.tileSheet) continue;
    const key = tile.packId ?? "";
    const group = byPack.get(key);
    if (group) group.push(tile);
    else byPack.set(key, [tile]);
  }
  return [...byPack].map(([id, group]) => {
    const pack = catalog.get(id);
    const layout = pack?.tileSheet;
    const columns = layout?.columns ?? Math.min(10, group.length);
    const tileSize = layout?.tileSize ?? 16;
    const spacing = layout?.spacing ?? 2;
    const margin = layout?.margin ?? 0;
    const step = tileSize + spacing;
    const rows = layout
      ? 1 + Math.floor((layout.height - 2 * margin - tileSize) / step)
      : Math.ceil(group.length / columns);
    const positions: SheetTile[] = [];
    for (const [index, tile] of group.entries()) {
      const slot = layout ? tile.tiled?.id : index;
      const cell = layout ? tile.sourceCell : undefined;
      const column = slot === undefined ? cell?.x : slot % columns;
      const row = slot === undefined ? cell?.y : Math.floor(slot / columns);
      if (column === undefined || row === undefined) continue;
      if (column < columns && row < rows) positions.push({ tile, column, row });
    }
    positions.sort((a, b) => a.row - b.row || a.column - b.column);
    return {
      id,
      name: sourceLabels.get(id) ?? pack?.name ?? "Starter and loose tiles",
      layout,
      tileSize,
      width: layout?.width ?? columns * step - spacing,
      height: layout?.height ?? rows * step - spacing,
      columns,
      rows,
      step,
      margin,
      positions,
    };
  });
}

function tileMatches(tiles: SheetTile[], query: string) {
  const term = query.trim();
  const numeric = /^(?:tile +)?(\d+)$/i.exec(term);
  return filterBySearch(tiles, term, ({ tile }) =>
    numeric && tile.tiled
      ? [tile.tiled.id === Number(numeric[1]) ? term : undefined]
      : [tileDisplayName(tile), tile.id],
  );
}

function paperOffset(viewport: HTMLElement, paper: HTMLElement) {
  const view = viewport.getBoundingClientRect();
  const sheet = paper.getBoundingClientRect();
  return {
    x: sheet.left - view.left - viewport.clientLeft,
    y: sheet.top - view.top - viewport.clientTop,
  };
}

function nextTile(tiles: SheetTile[], current: SheetTile, event: KeyboardEvent<HTMLButtonElement>) {
  const { row, column } = current;
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    const adjacent =
      event.key === "ArrowUp"
        ? tiles.filter((tile) => tile.row < row).at(-1)
        : tiles.find((tile) => tile.row > row);
    if (!adjacent) return;
    return tiles.reduce<SheetTile | undefined>((nearest, tile) => {
      if (
        tile.row === adjacent.row &&
        (!nearest || Math.abs(tile.column - column) < Math.abs(nearest.column - column))
      )
        return tile;
      return nearest;
    }, undefined);
  }
  const rowTiles = tiles.filter((tile) => tile.row === row);
  switch (event.key) {
    case "ArrowLeft":
      return rowTiles.reverse().find((tile) => tile.column < column);
    case "ArrowRight":
      return rowTiles.find((tile) => tile.column > column);
    case "Home":
      return (event.ctrlKey || event.metaKey ? tiles : rowTiles)[0];
    case "End":
      return (event.ctrlKey || event.metaKey ? tiles : rowTiles).at(-1);
  }
}

export function TileBrowser({
  tiles,
  revision,
  refreshCatalog,
  versions,
  selected,
  brushName,
  brushDetail,
  preferences,
  setPreferences,
  disabled,
  choose,
  dismiss,
}: {
  tiles: ArtworkAsset[];
  revision: string;
  refreshCatalog: (revision: string, signal: AbortSignal) => Promise<void>;
  versions?: ReadonlyMap<string, string>;
  selected: string;
  brushName: string;
  brushDetail?: string;
  preferences: TileBrowserPreferences;
  setPreferences: (next: TileBrowserPreferences) => void;
  disabled: boolean;
  choose: (id: string) => void;
  dismiss: () => void;
}) {
  const search = useRef<HTMLInputElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string>(undefined);
  const centerAfterZoom = useRef<{ x: number; y: number }>(undefined);
  const { dialogProps, close, cancel } = useNativeDialog(dismiss, { initialFocus: search });
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof loadArtworkImports>>>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [focusId, setFocusId] = useState<string>();
  const [hoverId, setHoverId] = useState<string>();
  const [fit, setFit] = useState(1);
  const [visible, setVisible] = useState({ left: 0, top: 0, right: 0, bottom: 0 });
  const [failedImage, setFailedImage] = useState<string>();
  const { source: sourceId, query, zoom } = preferences;
  const refresh = useEffectEvent(refreshCatalog);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry reloads the same saved revision.
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    loadArtworkImports(controller.signal)
      .then(async (result) => {
        if (controller.signal.aborted) return;
        if (result.revision !== revision) {
          await refresh(revision, controller.signal);
          return;
        }
        setCatalog(result);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [revision, attempt]);

  const imports = catalog?.revision === revision ? catalog.imports : undefined;
  const sources = useMemo(() => (imports ? tileSources(tiles, imports) : []), [tiles, imports]);
  const source =
    sources.find(({ id }) => sourceId === id) ??
    sources.find(({ positions }) => positions.some(({ tile }) => tile.id === selected)) ??
    sources.find(({ layout }) => layout) ??
    sources[0];
  const scale = zoom === "fit" ? fit : zoom;
  const width = source?.width ?? 0;
  const height = source?.height ?? 0;
  const sheetImage = source?.layout
    ? projectPath(
        `api/artwork-imports/${encodeURIComponent(source.id)}/sheet.png?revision=${revision}`,
      )
    : undefined;
  const showSheetImage = sheetImage && sheetImage !== failedImage;

  useLayoutEffect(() => {
    const element = viewport.current;
    if (error || !element || !width || !height) return;
    const measure = () => {
      if (!element.clientWidth || !element.clientHeight) return;
      setFit(
        Math.max(
          1,
          Math.min(
            8,
            Math.floor(Math.min(element.clientWidth / width, element.clientHeight / height)),
          ),
        ),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width, height, error]);

  const matching = useMemo(
    () => (source ? tileMatches(source.positions, query) : []),
    [source, query],
  );
  const matches = useMemo(() => new Set(matching.map(({ tile }) => tile.id)), [matching]);
  const searching = query.trim() !== "";
  const rows = useMemo(() => {
    const groups = new Map<number, SheetTile[]>();
    for (const entry of source?.positions ?? []) {
      const group = groups.get(entry.row);
      if (group) group.push(entry);
      else groups.set(entry.row, [entry]);
    }
    return [...groups];
  }, [source]);
  const focused =
    source?.positions.find(({ tile }) => tile.id === focusId) ??
    (searching ? matching[0] : undefined) ??
    source?.positions.find(({ tile }) => tile.id === selected) ??
    source?.positions[0];
  const inspected =
    source?.positions.find(({ tile }) => tile.id === hoverId) ??
    (searching && focusId === undefined ? matching[0] : focused);
  const activeInSheet = source?.positions.some(({ tile }) => tile.id === selected) ? selected : "";
  const firstMatch = searching ? matching[0]?.tile.id : undefined;
  const windowTiles = (source?.positions.length ?? 0) > windowThreshold;

  const visibleRows = windowTiles
    ? rows.flatMap(([row, entries]): [number, SheetTile[]][] => {
        const inWindow = row >= visible.top && row <= visible.bottom;
        if (!inWindow && row !== focused?.row) return [];
        return [
          [
            row,
            entries.filter(
              (entry) =>
                entry === focused ||
                (inWindow && entry.column >= visible.left && entry.column <= visible.right),
            ),
          ],
        ];
      })
    : rows;

  function measureWindow() {
    const element = viewport.current;
    const sheet = paper.current;
    if (!windowTiles || !element || !sheet) return;
    const { x, y } = paperOffset(element, sheet);
    const step = (source?.step ?? 1) * scale;
    const margin = (source?.margin ?? 0) * scale;
    const next = {
      left: Math.floor((-x - margin) / step) - overscan,
      top: Math.floor((-y - margin) / step) - overscan,
      right: Math.ceil((element.clientWidth - x - margin) / step) + overscan,
      bottom: Math.ceil((element.clientHeight - y - margin) / step) + overscan,
    };
    setVisible((old) =>
      old.left === next.left &&
      old.top === next.top &&
      old.right === next.right &&
      old.bottom === next.bottom
        ? old
        : next,
    );
  }

  const measureResize = useEffectEvent(measureWindow);
  useLayoutEffect(() => {
    const element = viewport.current;
    if (error || !windowTiles || !element) return;
    const observer = new ResizeObserver(() => measureResize());
    observer.observe(element);
    return () => observer.disconnect();
  }, [windowTiles, error]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Sheet geometry changes with the source or zoom.
  useLayoutEffect(() => measureResize(), [source, scale]);

  useLayoutEffect(() => {
    if (!pendingFocus.current || pendingFocus.current !== focused?.tile.id) return;
    const candidate = viewport.current?.querySelector<HTMLButtonElement>(
      `[data-browse-tile="${CSS.escape(pendingFocus.current)}"]`,
    );
    if (!candidate) return;
    pendingFocus.current = undefined;
    candidate.focus();
  }, [focused]);

  useLayoutEffect(() => {
    const element = viewport.current;
    const sheet = paper.current;
    if (!element || !sheet) return;
    const center = centerAfterZoom.current;
    if (center) {
      centerAfterZoom.current = undefined;
      const offset = paperOffset(element, sheet);
      element.scrollTo(
        element.scrollLeft + offset.x + center.x * scale - element.clientWidth / 2,
        element.scrollTop + offset.y + center.y * scale - element.clientHeight / 2,
      );
      return;
    }
    const id = firstMatch ?? activeInSheet;
    if (id) {
      const button = element.querySelector(`[data-browse-tile="${CSS.escape(id)}"]`);
      if (button) button.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [activeInSheet, firstMatch, scale]);

  function focusTile(entry: SheetTile) {
    const id = entry.tile.id;
    const button = viewport.current?.querySelector<HTMLButtonElement>(
      `[data-browse-tile="${CSS.escape(id)}"]`,
    );
    if (button) button.focus();
    else if (windowTiles) {
      pendingFocus.current = id;
      setFocusId(id);
      setHoverId(undefined);
    }
  }

  function changeZoom(value: string) {
    const element = viewport.current;
    const sheet = paper.current;
    const next = value === "fit" ? value : Number(value);
    if (element && sheet && (next === "fit" ? fit : next) !== scale) {
      const offset = paperOffset(element, sheet);
      centerAfterZoom.current = {
        x: (element.clientWidth / 2 - offset.x) / scale,
        y: (element.clientHeight / 2 - offset.y) / scale,
      };
    }
    setPreferences({ ...preferences, zoom: next });
  }

  return (
    <DialogSurface
      {...dialogProps}
      className="modal world-dialog world-styled-dialog tile-browser"
      aria-labelledby="tile-browser-title"
    >
      <header className="tile-browser-header">
        <h2 id="tile-browser-title">Browse tiles</h2>
        <ActionButton onClick={cancel}>Close</ActionButton>
      </header>
      <div className="tile-browser-fields">
        <Field label="Source">
          <Select
            value={source?.id ?? ""}
            disabled={!sources.length}
            onChange={(event) => {
              setPreferences({ ...preferences, source: event.currentTarget.value });
              setFocusId(undefined);
              setHoverId(undefined);
              viewport.current?.scrollTo(0, 0);
            }}
          >
            {!sources.length && <option value="">Tile library</option>}
            {sources.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Find tile">
          <Input
            type="search"
            ref={search}
            placeholder="Name or Tiled ID"
            value={query}
            onChange={(event) => {
              setPreferences({ ...preferences, query: event.currentTarget.value });
              setFocusId(undefined);
              setHoverId(undefined);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (matching[0]) focusTile(matching[0]);
              }
            }}
          />
        </Field>
        <Field label="Zoom">
          <Select
            value={zoom}
            disabled={!source}
            onChange={(event) => changeZoom(event.currentTarget.value)}
          >
            <option value="fit">Fit</option>
            {[1, 2, 3, 4, 6, 8].map((level) => (
              <option key={level} value={level}>
                {level}×
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {error ? (
        <div className="tile-browser-status">
          <p role="alert">{error}</p>
          <ActionButton
            onClick={() => {
              setError("");
              setCatalog(undefined);
              setAttempt(attempt + 1);
            }}
          >
            Retry
          </ActionButton>
        </div>
      ) : !source ? (
        <p role="status">{imports ? "No tiles are available." : "Loading tiles…"}</p>
      ) : (
        <>
          <div className="tile-browser-sheet-heading">
            <strong>{source.layout ? "Original sheet" : "Tiles"}</strong>
            <span role="status">
              {searching
                ? matching.length === 0
                  ? "No matching tiles"
                  : `${matching.length} of ${source.positions.length} tiles match`
                : `${source.positions.length} ${source.positions.length === 1 ? "tile" : "tiles"}`}
            </span>
          </div>
          {sheetImage && !showSheetImage && (
            <p className="tile-browser-hint">
              The sheet image is unavailable. Showing tile previews.
            </p>
          )}
          <div
            className="tile-browser-viewport"
            ref={viewport}
            onScroll={measureWindow}
            style={{ "--tile-browser-viewport-height": `${height * 4}px` } as CSSProperties}
          >
            <div
              ref={paper}
              className="tile-browser-paper"
              style={{ width: width * scale, height: height * scale }}
            >
              {showSheetImage && (
                <img
                  className="tile-browser-sheet-art"
                  src={sheetImage}
                  alt=""
                  draggable={false}
                  onError={() => setFailedImage(sheetImage)}
                />
              )}
              <table
                className="tile-browser-sheet"
                // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: Arrow keys and roving focus operate this spatial grid.
                role="grid"
                aria-label={source.layout ? "Original sheet tile positions" : "Tile positions"}
                aria-describedby="tile-browser-keys"
                aria-rowcount={source.rows}
                aria-colcount={source.columns}
                data-sheet-image={showSheetImage || undefined}
              >
                <tbody>
                  {visibleRows.map(([row, entries]) => (
                    <tr
                      className="tile-browser-row"
                      key={row}
                      aria-rowindex={row + 1}
                      style={{
                        top: (source.margin + row * source.step) * scale,
                        height: source.tileSize * scale,
                      }}
                    >
                      {entries.map((entry) => {
                        const { tile, column } = entry;
                        return (
                          <td
                            key={tile.id}
                            className="tile-browser-cell"
                            aria-colindex={column + 1}
                            style={{
                              left: (source.margin + column * source.step) * scale,
                              width: source.tileSize * scale,
                            }}
                          >
                            <Button
                              data-browse-tile={tile.id}
                              aria-label={tileDisplayName(tile)}
                              aria-pressed={selected === tile.id}
                              data-dimmed={(searching && !matches.has(tile.id)) || undefined}
                              tabIndex={focused?.tile.id === tile.id ? 0 : -1}
                              disabled={disabled}
                              onPointerEnter={() => setHoverId(tile.id)}
                              onPointerLeave={() => setHoverId(undefined)}
                              onFocus={() => {
                                setFocusId(tile.id);
                                setHoverId(undefined);
                              }}
                              onClick={() => {
                                choose(tile.id);
                                close();
                              }}
                              onKeyDown={(event) => {
                                if (
                                  ![
                                    "ArrowLeft",
                                    "ArrowRight",
                                    "ArrowUp",
                                    "ArrowDown",
                                    "Home",
                                    "End",
                                  ].includes(event.key)
                                )
                                  return;
                                event.preventDefault();
                                const next = nextTile(source.positions, entry, event);
                                if (next) focusTile(next);
                              }}
                            >
                              {!showSheetImage && <TileThumbnail tile={tile} versions={versions} />}
                            </Button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="tile-browser-details">
            <div className="tile-browser-inspected">
              {inspected && (
                <>
                  {showSheetImage ? (
                    <span
                      className="tile-browser-preview-crop"
                      aria-hidden="true"
                      style={{
                        backgroundImage: `url("${sheetImage}")`,
                        backgroundSize: `${(32 * width) / source.tileSize}px ${(32 * height) / source.tileSize}px`,
                        backgroundPosition: `${(-32 * (source.margin + inspected.column * source.step)) / source.tileSize}px ${(-32 * (source.margin + inspected.row * source.step)) / source.tileSize}px`,
                      }}
                    />
                  ) : (
                    <TileThumbnail tile={inspected.tile} versions={versions} />
                  )}
                  <div>
                    <strong>{tileDisplayName(inspected.tile)}</strong>
                    <small>
                      {source.layout &&
                        `Column ${inspected.column + 1}, row ${inspected.row + 1} · `}
                      {inspected.tile.tiled ? inspected.tile.tiled.width * 8 : inspected.tile.width}{" "}
                      ×{" "}
                      {inspected.tile.tiled
                        ? inspected.tile.tiled.height * 8
                        : inspected.tile.height}{" "}
                      px
                    </small>
                  </div>
                </>
              )}
            </div>
            <div>
              <small>Current brush</small>
              <strong>{brushName}</strong>
              {brushDetail && brushDetail !== brushName && <small>{brushDetail}</small>}
            </div>
          </div>
          <p id="tile-browser-keys" className="tile-browser-hint">
            Click a tile to choose it. Use the arrow keys to move and Enter to choose.
          </p>
        </>
      )}
    </DialogSurface>
  );
}
