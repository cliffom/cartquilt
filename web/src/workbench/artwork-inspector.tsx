import { useDialogTrigger } from "./ui/use-dialog-trigger.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { Field, Input, Fieldset } from "./ui/fields.js";
import { PopoverChoice } from "./ui/popover-choice.js";
import { filterBySearch } from "./ui/list-search.js";
import {
  AddActionButton,
  ActionButton,
  Button,
  Disclosure,
  InspectorHeading,
  CommandPopover,
  WorkbenchDialog,
  DialogActions,
} from "./ui/controls.js";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Ellipsis,
  Eye,
  EyeOff,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from "react";
import {
  artworkImage,
  type ArtworkAsset,
  type ArtworkTerrainSet,
  type TileLayer,
} from "../artwork-model.js";
import { pixelsPerTile } from "../project-constants.js";
import { useBeforeUnload } from "./use-before-unload.js";
import { ConfirmationDialog } from "./confirmation-dialog.js";
import { TooltipButton } from "./tooltip-button.js";
import { TileBrowser, type TileBrowserPreferences } from "./tile-browser.js";
import { TileThumbnail, tileDisplayName } from "./tile-thumbnail.js";
import { RandomArtworkPicker } from "./random-artwork-picker.js";
import type { RandomArtworkChoice } from "../artwork-random.js";
import { TerrainPicker } from "./terrain-picker.js";

import type { TilesetUpdatePack } from "./tileset-update.js";
import { SheetPalette } from "./sheet-palette.js";
import type { ScenePattern } from "../scene-area.js";

// Native drag events can still name the previous row after the stack scrolls.
function layerAtPoint(list: HTMLUListElement, x: number, y: number) {
  const hit = document.elementFromPoint(x, y);
  // An insertion between rows also accepts the four-pixel gap.
  const row =
    hit === list ? document.elementFromPoint(x, y + 4)?.closest("li") : hit?.closest("li");
  if (!row?.dataset.layerId || row.parentElement !== list) return;
  const { top, height } = row.getBoundingClientRect();
  return { id: row.dataset.layerId, above: y < top + height / 2 };
}

export function ArtworkLayers({
  initialScrollTop,
  rememberScroll,
  layers,
  active,
  disabled,
  select,
  add,
  reorder,
  move,
  rename,
  toggle,
  lock,
  remove,
}: {
  layers: TileLayer[];
  initialScrollTop?: number;
  rememberScroll: (top: number) => void;
  active?: string;
  disabled: boolean;
  select: (id: string) => void;
  add: () => void;
  reorder: (id: string, above: boolean) => void;
  move: (id: string, targetId: string, above: boolean) => void;
  rename: (id: string, name: string) => boolean;
  lock: (id: string) => void;
  toggle: (id: string) => void;
  remove: (id: string) => void;
}) {
  const stack = useRef<HTMLUListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [renaming, setRenaming] = useState<TileLayer>();
  const [deleting, setDeleting] = useState<TileLayer>();
  const layerTrigger = useDialogTrigger<HTMLElement>(!!renaming || !!deleting);
  const [dragged, setDragged] = useState<string>();
  const [dropTarget, setDropTarget] = useState<{ id: string; above: boolean }>();

  const menuId = useId();
  const restoreScroll = useRef(initialScrollTop);
  const activeIndex = layers.findIndex((layer) => layer.id === active);
  useLayoutEffect(() => {
    const list = stack.current;
    if (!list || !active || activeIndex < 0 || dragged) return;
    // Opening below the editing minimum mounts a hidden list. Wait for its first
    // usable layout, then keep the active row visible even if the stack changed.
    const reveal = (resizing: boolean) => {
      if (!list.clientHeight) return;
      if (restoreScroll.current !== undefined) {
        list.scrollTop = restoreScroll.current;
        restoreScroll.current = undefined;
      }
      const row = list.children[activeIndex];
      if (!row) return;
      if (!resizing) {
        row.scrollIntoView({ block: "nearest" });
        return;
      }
      // On resume, scrolling the whole inspector can hide the restored sheet focus.
      // Keep the active layer visible within its own scroll area only.
      const bounds = list.getBoundingClientRect();
      const target = row.getBoundingClientRect();
      const inset = Number.parseFloat(getComputedStyle(list).scrollPaddingTop) || 0;
      if (target.top < bounds.top + inset) list.scrollTop += target.top - bounds.top - inset;
      else if (target.bottom > bounds.bottom - inset)
        list.scrollTop += target.bottom - bounds.bottom + inset;
    };
    reveal(false);
    const observer = new ResizeObserver(() => reveal(true));
    observer.observe(list);
    return () => observer.disconnect();
  }, [active, activeIndex, dragged]);

  const dragPoint = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const list = stack.current;
    if (!dragged || !list || disabled) return;
    // WebKit can leave an edge drag stationary. Keep scrolling and resolving
    // the insertion line under the pointer even without another dragover.
    let frame: number;
    let previous = performance.now();
    const update = (time: number) => {
      const point = dragPoint.current;
      if (point) {
        const { x, y } = point;
        const { top, bottom } = list.getBoundingClientRect();
        const direction = y < top + 16 ? -1 : y > bottom - 16 ? 1 : 0;
        if (direction)
          list.scrollTop += direction * Math.min(12, Math.max(0, time - previous) * 0.3);
        const target = layerAtPoint(list, x, y);
        const next = target?.id === dragged ? undefined : target;
        setDropTarget((old) => (old?.id === next?.id && old?.above === next?.above ? old : next));
      }
      previous = time;
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [disabled, dragged]);

  function endDrag() {
    dragPoint.current = null;
    setDragged(undefined);
    setDropTarget(undefined);
  }

  function trackDrag(event: DragEvent<HTMLUListElement>) {
    if (disabled || !dragged) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    dragPoint.current = { x: event.clientX, y: event.clientY };
  }

  function runAction(event: MouseEvent<HTMLButtonElement>, action: () => void) {
    const menu = event.currentTarget.closest("fieldset");
    const trigger = menu?.closest("li")?.querySelector<HTMLButtonElement>("[popovertarget]");
    menu?.hidePopover();
    layerTrigger.current = trigger ?? null;
    trigger?.focus({ preventScroll: true });
    action();
    // React can detach a reordered row during reconciliation.
    requestAnimationFrame(() => {
      if (!trigger?.isConnected) return;
      if (document.activeElement === document.body) trigger.focus({ preventScroll: true });
      if (document.activeElement === trigger)
        trigger.closest("li")?.scrollIntoView({ block: "nearest" });
    });
  }

  // Adding or deleting another row can leave the active index unchanged.
  function focusActiveLayer() {
    const row = stack.current?.querySelector<HTMLButtonElement>(
      '.artwork-layer-select[aria-pressed="true"]',
    );
    row?.closest("li")?.scrollIntoView({ block: "nearest" });
    (row ?? addButton.current)?.focus({ preventScroll: true });
  }

  function addLayer() {
    add();
    requestAnimationFrame(focusActiveLayer);
  }

  return (
    <section className="scene-inspector-section artwork-layers" aria-label="Layers">
      <InspectorHeading
        label={
          <>
            Layers{" "}
            {layers.length > 1 && <small className="scene-element-count">{layers.length}</small>}
          </>
        }
      >
        {layers.length > 0 && (
          <TooltipButton label="Add artwork layer" disabled={disabled} onClick={addLayer}>
            <Plus size={15} aria-hidden="true" />
          </TooltipButton>
        )}
      </InspectorHeading>
      {layers.length === 0 ? (
        <AddActionButton
          variant="primary"
          iconSize={15}
          type="button"
          ref={addButton}
          disabled={disabled}
          onClick={addLayer}
        >
          Add artwork layer
        </AddActionButton>
      ) : (
        <ul
          className="artwork-layer-stack"
          ref={stack}
          onScroll={({ currentTarget: list }) => {
            if (list.clientHeight) rememberScroll(list.scrollTop);
            // Keyboard focus can scroll the launcher into view as its menu opens.
            const menu = list.querySelector<HTMLElement>(":popover-open");
            const row = menu?.closest("li")?.getBoundingClientRect();
            if (!menu || !row) return;
            const bounds = list.getBoundingClientRect();
            if (row.bottom <= bounds.top || row.top >= bounds.bottom) menu.hidePopover();
          }}
          onDragEnd={endDrag}
          onDragEnter={trackDrag}
          onDragOver={trackDrag}
          onDragLeave={(event) => {
            if (
              event.relatedTarget instanceof Node &&
              event.currentTarget.contains(event.relatedTarget)
            )
              return;
            dragPoint.current = null;
            setDropTarget(undefined);
          }}
          onDrop={(event) => {
            if (disabled || !dragged) return;
            event.preventDefault();
            const target = layerAtPoint(event.currentTarget, event.clientX, event.clientY);
            if (target && target.id !== dragged) move(dragged, target.id, target.above);
            endDrag();
          }}
          onKeyDown={(event) => {
            if (!event.currentTarget.querySelector(":popover-open")) return;
            // Keep desk Save and history available, but never clear canvas content
            // or navigate WebKit history from a layer command.
            const key = event.key.toLowerCase();
            if ((event.metaKey || event.ctrlKey) && ["s", "z", "y"].includes(key)) return;
            if (key === "backspace" || key === "delete") event.preventDefault();
            event.stopPropagation();
          }}
        >
          {layers.map((layer, index) => (
            <li
              key={layer.id}
              data-layer-id={layer.id}
              data-hidden={layer.hidden || undefined}
              data-dragging={layer.id === dragged || undefined}
              data-drop-edge={
                dropTarget?.id === layer.id ? (dropTarget.above ? "above" : "below") : undefined
              }
            >
              {layers.length > 1 && (
                <span
                  className="artwork-layer-grip"
                  title="Drag to reorder layer"
                  aria-hidden="true"
                  draggable={!disabled}
                  onDragStart={(event) => {
                    event.dataTransfer.setData("text/plain", layer.id);
                    event.dataTransfer.effectAllowed = "move";
                    const row = event.currentTarget.parentElement;
                    if (row) event.dataTransfer.setDragImage(row, 12, 16);
                    setDragged(layer.id);
                  }}
                >
                  <GripVertical size={14} />
                </span>
              )}
              <ActionButton
                variant="plain"
                type="button"
                fullWidth
                truncate
                className="artwork-layer-select"
                aria-pressed={active === layer.id}
                aria-label={`Select layer ${layer.name}`}
                aria-description={
                  [layer.hidden && "Hidden", layer.locked && "Locked"].filter(Boolean).join(", ") ||
                  undefined
                }
                title={layer.name}
                disabled={disabled}
                onClick={() => select(layer.id)}
                trailing={
                  layer.locked ? <small>Locked</small> : layer.hidden ? <small>Hidden</small> : null
                }
              >
                {layer.name}
              </ActionButton>
              <TooltipButton
                label={`${layer.hidden ? "Show" : "Hide"} ${layer.name}`}
                disabled={disabled}
                onClick={() => toggle(layer.id)}
              >
                {layer.hidden ? (
                  <EyeOff size={15} aria-hidden="true" />
                ) : (
                  <Eye size={15} aria-hidden="true" />
                )}
              </TooltipButton>
              <TooltipButton
                label={`Actions for ${layer.name}`}
                popoverTarget={`${menuId}-${index}`}
                disabled={disabled}
              >
                <Ellipsis size={15} aria-hidden="true" />
              </TooltipButton>
              <CommandPopover
                id={`${menuId}-${index}`}
                aria-label={`Layer actions for ${layer.name}`}
                className="ui-menu"
              >
                <ActionButton
                  variant="plain"
                  icon={<Pencil size={14} aria-hidden="true" />}
                  type="button"
                  aria-haspopup="dialog"
                  disabled={disabled}
                  onClick={(event) => runAction(event, () => setRenaming(layer))}
                >
                  Rename layer
                </ActionButton>
                <ActionButton
                  variant="plain"
                  type="button"
                  aria-pressed={!!layer.locked}
                  disabled={disabled}
                  onClick={(event) => runAction(event, () => lock(layer.id))}
                >
                  {layer.locked ? "Unlock layer" : "Lock layer"}
                </ActionButton>
                <ActionButton
                  variant="plain"
                  icon={<ArrowUp size={14} aria-hidden="true" />}
                  type="button"
                  disabled={disabled || index === 0}
                  onClick={(event) => runAction(event, () => reorder(layer.id, true))}
                >
                  Raise layer
                </ActionButton>
                <ActionButton
                  variant="plain"
                  icon={<ArrowDown size={14} aria-hidden="true" />}
                  type="button"
                  disabled={disabled || index === layers.length - 1}
                  onClick={(event) => runAction(event, () => reorder(layer.id, false))}
                >
                  Lower layer
                </ActionButton>
                <ActionButton
                  variant="plain"
                  icon={<Trash2 size={14} aria-hidden="true" />}
                  type="button"
                  className="ui-menu-danger"
                  aria-haspopup="dialog"
                  disabled={disabled || layer.locked}
                  onClick={(event) => runAction(event, () => setDeleting(layer))}
                >
                  Delete layer
                </ActionButton>
              </CommandPopover>
            </li>
          ))}
        </ul>
      )}
      {renaming && (
        <RenameLayer layer={renaming} rename={rename} close={() => setRenaming(undefined)} />
      )}
      {deleting && (
        <ConfirmationDialog
          title="Delete layer"
          message={`Delete “${deleting.name}” and its painted tiles? You can undo this in Artwork.`}
          action="Delete layer"
          close={() => setDeleting(undefined)}
          confirm={() => {
            remove(deleting.id);
            requestAnimationFrame(focusActiveLayer);
          }}
        />
      )}
    </section>
  );
}

function RenameLayer({
  layer,
  rename,
  close,
}: {
  layer: TileLayer;
  rename: (id: string, name: string) => boolean;
  close: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(layer.name);
  const [error, setError] = useState("");
  useBeforeUnload(name !== layer.name);

  const { dialogProps, close: dismiss, cancel } = useNativeDialog(close, { initialFocus: field });
  useLayoutEffect(() => {
    field.current?.select();
  }, []);

  return (
    <WorkbenchDialog {...dialogProps} className="world-dialog" aria-label="Rename layer">
      <form
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          try {
            if (rename(layer.id, name)) dismiss();
          } catch (err) {
            setError((err as Error).message);
            field.current?.focus();
          }
        }}
      >
        <h2>Rename layer</h2>
        <Field label="Layer name">
          <Input
            ref={field}
            name="layer-name"
            value={name}
            autoComplete="off"
            data-1p-ignore
            required
            aria-invalid={!!error}
            aria-describedby={error ? "artwork-layer-name-error" : undefined}
            onChange={(event) => {
              setName(event.currentTarget.value);
              setError("");
            }}
          />
        </Field>
        {error && (
          <p role="alert" id="artwork-layer-name-error">
            {error}
          </p>
        )}
        <DialogActions>
          <ActionButton type="button" onClick={cancel}>
            Cancel
          </ActionButton>
          <ActionButton variant="primary" type="submit">
            Rename layer
          </ActionButton>
        </DialogActions>
      </form>
    </WorkbenchDialog>
  );
}

type ImportActions = {
  openImport: (trigger: HTMLButtonElement, fallback?: HTMLButtonElement) => void;
  openManager: (trigger: HTMLButtonElement) => void;
};

function ArtworkImportActions({
  kind,
  disabled,
  primaryImport = false,
  openImport,
  openManager,
}: ImportActions & { kind: "tile" | "sprite"; disabled: boolean; primaryImport?: boolean }) {
  const id = useId();
  const launcher = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLFieldSetElement>(null);
  const importLabel = kind === "tile" ? "Import artwork" : "Import sprite";
  const anchoredPopover =
    typeof HTMLElement.prototype.showPopover === "function" &&
    CSS.supports("position-anchor", "--artwork-imports-trigger") &&
    CSS.supports("top", "anchor(bottom)");

  function openAction(open: (trigger: HTMLButtonElement) => void, button: HTMLButtonElement) {
    const trigger = launcher.current ?? button;
    menu.current?.hidePopover();
    trigger.focus({ preventScroll: true });
    open(trigger);
  }

  const importButton = (
    <ActionButton
      icon={primaryImport ? <Upload size={14} aria-hidden="true" /> : undefined}
      aria-haspopup="dialog"
      aria-label={importLabel}
      disabled={disabled}
      variant={primaryImport ? "primary" : anchoredPopover ? "plain" : "secondary"}
      onClick={(event) => {
        if (primaryImport) {
          event.currentTarget.focus({ preventScroll: true });
          openImport(event.currentTarget, launcher.current ?? undefined);
        } else openAction(openImport, event.currentTarget);
      }}
    >
      Import
    </ActionButton>
  );
  const manageButton = (
    <ActionButton
      aria-haspopup="dialog"
      disabled={disabled}
      variant={anchoredPopover ? "plain" : "secondary"}
      onClick={(event) => openAction(openManager, event.currentTarget)}
    >
      Manage imports
    </ActionButton>
  );
  if (!anchoredPopover)
    return (
      <>
        {importButton}
        {manageButton}
      </>
    );

  return (
    <>
      {primaryImport && importButton}
      <ActionButton
        ref={launcher}
        className="artwork-imports-trigger"
        variant="plain"
        icon={<ChevronDown size={13} aria-hidden="true" />}
        popoverTarget={id}
        disabled={disabled}
      >
        Imports
      </ActionButton>
      <Fieldset
        ref={menu}
        id={id}
        className="artwork-import-menu ui-menu"
        aria-label={kind === "tile" ? "Tile imports" : "Sprite imports"}
        popover="auto"
      >
        {!primaryImport && importButton}
        {manageButton}
      </Fieldset>
    </>
  );
}

export function ArtworkTiles({
  cancelSheetSelection,
  requestedBy,
  endRequest,
  strokeSizeControl,
  choosePattern,
  patternBrush,
  randomChoices,
  chooseRandom,
  tiles,
  pack,
  choosePack,
  terrainSets,
  terrainValue,
  chooseTerrain,
  selected,
  revision,
  refreshCatalog,
  disabled,
  loading,
  choose,
  openImport,
  openManager,
  versions,
  update,
}: {
  cancelSheetSelection: Ref<() => boolean>;
  requestedBy?: HTMLElement;
  endRequest: () => void;
  strokeSizeControl?: ReactNode;
  choosePattern: (pattern: ScenePattern) => void;
  patternBrush?: ScenePattern;
  randomChoices?: readonly RandomArtworkChoice[];
  chooseRandom: (choices: readonly RandomArtworkChoice[]) => void;
  tiles: ArtworkAsset[];
  pack: string;
  choosePack: (id: string) => void;
  terrainSets: ArtworkTerrainSet[];
  terrainValue: string;
  chooseTerrain: (value: string) => void;
  versions?: ReadonlyMap<string, string>;
  update: (pack: TilesetUpdatePack, trigger: HTMLButtonElement) => void;
  selected: string;
  revision: string;
  refreshCatalog: (revision: string, signal: AbortSignal) => Promise<void>;
  disabled: boolean;
  loading: boolean;
  choose: (id: string) => void;
} & ImportActions) {
  const [query, setQuery] = useState("");
  const [browseOpen, setBrowseOpen] = useState(false);
  const browseTrigger = useDialogTrigger(browseOpen);
  const [browsePreferences, setBrowsePreferences] = useState<TileBrowserPreferences>({
    query: "",
    zoom: "fit",
  });
  const choices = useMemo(() => {
    const stampParts = new Set(tiles.flatMap(({ tiled }) => tiled?.cells.slice(1) ?? []));
    return tiles.filter(({ id }) => !stampParts.has(id));
  }, [tiles]);
  const filtered = filterAssets(choices, pack, query);
  const firstTile = useRef<HTMLButtonElement>(null);
  const mouseTile = useRef<HTMLButtonElement | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const helpId = useId();
  useLayoutEffect(() => {
    if (requestedBy) (firstTile.current ?? search.current)?.focus();
  }, [requestedBy]);

  function returnToCanvas() {
    if (!requestedBy) return;
    endRequest();
    requestedBy.focus({ preventScroll: true });
  }
  function handleRequestKey(event: KeyboardEvent) {
    if (!requestedBy) return;
    if (event.key === "Escape") {
      event.preventDefault();
      returnToCanvas();
    } else if (event.key === "Enter") {
      // A held Enter from the canvas must never pick the first tile.
      if (event.repeat) event.preventDefault();
      else if (event.target === search.current) firstTile.current?.focus();
    }
  }
  const selectedTile = tiles.find(({ id }) => id === selected);
  const [terrainId, terrainColor] = terrainValue.split("/");
  const terrainSet = terrainSets.find(({ id }) => id === terrainId);
  const terrainName = terrainSet?.colors[Number(terrainColor) - 1];
  const selectedBrushName =
    terrainName ??
    (randomChoices
      ? "Random brush"
      : patternBrush
        ? "Sheet pattern"
        : selectedTile && tileDisplayName(selectedTile));
  const brushName = selectedBrushName ?? "No tile selected";
  const brushDetail = terrainName ? terrainSet?.packName : selectedTile?.packName;
  const brushSource = brushDetail !== brushName ? brushDetail : undefined;
  const brushSize = patternBrush ?? selectedTile?.tiled;
  const terrainPixels = terrainName && terrainSet ? terrainSet.size * pixelsPerTile : undefined;
  const brushDimensions = terrainPixels
    ? `${terrainPixels} × ${terrainPixels} px`
    : brushSize && `${brushSize.width} × ${brushSize.height} ${patternBrush ? "tiles" : "cells"}`;

  return (
    <section className="scene-inspector-section artwork-tiles" aria-label="Tiles">
      <InspectorHeading className="artwork-picker-heading" label="Tiles">
        <div className="artwork-picker-actions">
          {!!choices.length && (
            <ActionButton
              ref={browseTrigger}
              aria-label="Browse tiles"
              aria-haspopup="dialog"
              disabled={disabled}
              onClick={() => setBrowseOpen(true)}
            >
              Browse
            </ActionButton>
          )}
          <ArtworkImportActions
            kind="tile"
            disabled={disabled}
            openImport={openImport}
            openManager={openManager}
          />
        </div>
      </InspectorHeading>
      {terrainSets.length > 0 && (
        <TerrainPicker
          sets={terrainSets}
          value={terrainValue}
          name={terrainName}
          disabled={disabled}
          choose={chooseTerrain}
        />
      )}
      <ArtworkPackField assets={tiles} value={pack} choose={choosePack} disabled={disabled} />
      {tiles.length > 0 ? (
        <>
          <Field label="Search tiles by name or pack" hideLabel>
            <Input
              type="search"
              ref={search}
              onKeyDown={handleRequestKey}
              aria-describedby={requestedBy ? helpId : undefined}
              onBlur={(event) => {
                if (!firstTile.current || event.relatedTarget !== firstTile.current) endRequest();
              }}
              placeholder="Find tile or pack"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </Field>
          {strokeSizeControl}
          {!filtered.length && !requestedBy && <small>No matching tiles.</small>}
          {requestedBy && (
            <small role="status" id={helpId}>
              {filtered.length ? "Choose a tile" : "Change the search"} · Esc to return
            </small>
          )}
          <Fieldset
            className="scene-palette ui-thumbnail-list"
            aria-label="Tile palette"
            aria-describedby={requestedBy ? helpId : undefined}
            onKeyDown={handleRequestKey}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) endRequest();
            }}
          >
            {filtered.map((asset, index) => (
              <Button
                type="button"
                key={asset.id}
                data-tile-id={asset.id}
                ref={index === 0 ? firstTile : undefined}
                aria-pressed={selected === asset.id}
                title={[asset.name, asset.packName].filter(Boolean).join(" · ")}
                aria-label={`Use tile ${asset.name} (${asset.id})`}
                disabled={disabled}
                onPointerDown={(event) => {
                  // WebKit can report a touch release as a mouse click.
                  mouseTile.current = event.pointerType === "mouse" ? event.currentTarget : null;
                }}
                onMouseDown={(event) => {
                  // WebKit blurs a focused tile before clicking a different button.
                  if (requestedBy && event.button === 0) event.preventDefault();
                }}
                onClick={(event) => {
                  // Keep scene shortcuts active when WebKit leaves focus on the page.
                  if (
                    !requestedBy &&
                    event.detail &&
                    document.activeElement === document.body &&
                    mouseTile.current === event.currentTarget
                  )
                    event.currentTarget.focus({ preventScroll: true });
                  mouseTile.current = null;
                  choose(asset.id);
                  returnToCanvas();
                }}
              >
                <TileThumbnail tile={asset} versions={versions} />
              </Button>
            ))}
          </Fieldset>
          {browseOpen && (
            <TileBrowser
              tiles={choices}
              revision={revision}
              refreshCatalog={refreshCatalog}
              versions={versions}
              selected={selected}
              brushName={brushName}
              brushDetail={brushDetail ?? brushDimensions}
              preferences={browsePreferences}
              setPreferences={setBrowsePreferences}
              disabled={disabled}
              choose={choose}
              dismiss={() => setBrowseOpen(false)}
            />
          )}
          {choices.length > 0 && (
            <RandomArtworkPicker
              tiles={choices}
              packLabels={artworkPackLabels(tiles)}
              active={randomChoices}
              applyBrush={chooseRandom}
              disabled={disabled}
              versions={versions}
            />
          )}
          <SheetPalette
            cancelSelection={cancelSheetSelection}
            tiles={tiles}
            choose={choosePattern}
            versions={versions}
            update={update}
            disabled={disabled}
          />
          <Disclosure
            className="artwork-current-brush"
            summaryProps={{ "aria-label": `Current brush, ${brushName}` }}
            label={
              <span className="artwork-brush-heading">
                <span>{selectedBrushName ? "Current brush" : "No tile selected"}</span>
                {selectedBrushName && (
                  <span className="artwork-brush-preview">{selectedBrushName}</span>
                )}
              </span>
            }
          >
            <div className="artwork-brush-details" role="status" aria-label="Current brush">
              {selectedBrushName ? (
                <>
                  <strong>{selectedBrushName}</strong>
                  {randomChoices && <small>{randomChoices.length} choices</small>}
                  {brushDimensions && <small>{brushDimensions}</small>}
                  {brushSource && <small>{brushSource}</small>}
                </>
              ) : (
                <p>Choose a tile from the palette or Browse.</p>
              )}
            </div>
          </Disclosure>
        </>
      ) : (
        <p>{loading ? "Loading tiles…" : "Import tiles to start painting."}</p>
      )}
    </section>
  );
}

const allArtworkLabel = "All artwork";

function artworkPackLabels(assets: readonly ArtworkAsset[]) {
  const packs = new Map<string, string>();
  for (const { packId, packName } of assets) {
    if (packId) packs.set(packId, packName?.replace(/\s+/g, " ").trim() || packId);
  }
  const counts = new Map([[allArtworkLabel, 1]]);
  for (const name of packs.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
  // Reserve literal names before assigning numbered labels.
  const used = new Set(counts.keys());
  const ordinals = new Map<string, number>();
  return new Map(
    [...packs].map(([id, name]): [string, string] => {
      if (counts.get(name) === 1) return [id, name];
      let ordinal = ordinals.get(name) ?? 0;
      let label: string;
      do {
        label = `${name} · Import ${++ordinal}`;
      } while (used.has(label));
      used.add(label);
      ordinals.set(name, ordinal);
      return [id, label];
    }),
  );
}

function ArtworkPackField({
  assets,
  value,
  choose,
  disabled,
}: {
  assets: ArtworkAsset[];
  value: string;
  choose: (id: string) => void;
  disabled: boolean;
}) {
  const options = artworkPackLabels(assets);
  return (
    <div className="artwork-pack-field">
      <PopoverChoice
        label="Pack"
        menuLabel="Artwork packs"
        items={[
          { id: "", name: allArtworkLabel },
          ...[...options].map(([id, name]) => ({ id, name })),
        ]}
        value={options.has(value) ? value : ""}
        change={choose}
        disabled={disabled}
      />
    </div>
  );
}

function filterAssets(assets: ArtworkAsset[], pack: string, query: string) {
  const fromPack = pack ? assets.filter(({ packId }) => packId === pack) : assets;
  return filterBySearch(fromPack, query, ({ name, packName, id }) => [name, packName, id]);
}

export function ProjectSprites({
  sprites,
  pack,
  choosePack,
  selected,
  disabled,
  loading,
  choose,
  openImport,
  openManager,
}: {
  sprites: ArtworkAsset[];
  pack: string;
  choosePack: (id: string) => void;
  selected: string;
  disabled: boolean;
  loading: boolean;
  choose: (id: string) => void;
} & ImportActions) {
  const [query, setQuery] = useState("");
  const filtered = filterAssets(sprites, pack, query);
  return (
    <section className="scene-inspector-section project-sprites" aria-label="Project sprites">
      <InspectorHeading className="artwork-picker-heading" label="Project sprites">
        <div className="artwork-picker-actions">
          <ArtworkImportActions
            kind="sprite"
            disabled={disabled}
            primaryImport={!sprites.length && !loading}
            openImport={openImport}
            openManager={openManager}
          />
        </div>
      </InspectorHeading>
      <ArtworkPackField assets={sprites} value={pack} choose={choosePack} disabled={disabled} />
      {!!sprites.length && (
        <Field label="Search sprites by name or pack" hideLabel>
          <Input
            type="search"
            placeholder="Find sprite or pack"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </Field>
      )}
      {!!sprites.length && !filtered.length && <small>No matching sprites.</small>}
      {sprites.length ? (
        <Fieldset className="project-sprite-list" aria-label="Sprite palette">
          {filtered.map(({ id, name, packName }) => (
            <Button
              key={id}
              type="button"
              data-sprite-id={id}
              aria-pressed={id === selected}
              title={[name, packName].filter(Boolean).join(" · ")}
              disabled={disabled}
              onClick={() => choose(id)}
            >
              <span className="project-sprite-thumbnail">
                <img src={artworkImage("sprite", id)} alt="" loading="lazy" />
              </span>
              <span className="project-sprite-name">
                {name}
                {packName && packName !== name && <small>{packName}</small>}
              </span>
              {id === selected && <Check size={14} aria-hidden="true" />}
            </Button>
          ))}
        </Fieldset>
      ) : (
        <p>{loading ? "Loading sprites…" : "Import a PNG sprite to start placing it."}</p>
      )}
    </section>
  );
}
