import { useDialogTrigger } from "./ui/use-dialog-trigger.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { FieldLabel, Input, Fieldset } from "./ui/fields.js";
import { PopoverChoice } from "./ui/popover-choice.js";
import { filterBySearch } from "./ui/list-search.js";
import {
  AddActionButton,
  ActionButton,
  Button,
  Disclosure,
  DisclosureSurface,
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

export function ArtworkLayers({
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

  function endDrag() {
    setDragged(undefined);
    setDropTarget(undefined);
  }

  function dropAbove(event: DragEvent<HTMLLIElement>) {
    const { top, height } = event.currentTarget.getBoundingClientRect();
    return event.clientY < top + height / 2;
  }

  function runAction(event: MouseEvent<HTMLButtonElement>, action: () => void) {
    const menu = event.currentTarget.closest("details");
    action();
    if (!menu) return;
    menu.open = false;
    requestAnimationFrame(() => {
      const focus =
        (menu.isConnected && menu.querySelector("summary")) ||
        stack.current?.querySelector<HTMLButtonElement>(
          '.artwork-layer-select[aria-pressed="true"]',
        ) ||
        addButton.current;
      focus?.focus({ preventScroll: true });
    });
  }

  function openLayerDialog(event: MouseEvent<HTMLButtonElement>, open: () => void) {
    const menu = event.currentTarget.closest("details");
    if (menu) menu.open = false;
    layerTrigger.current = menu?.querySelector("summary") ?? null;
    layerTrigger.current?.focus();
    open();
  }

  function addLayer() {
    add();
    requestAnimationFrame(() =>
      stack.current
        ?.querySelector<HTMLButtonElement>('.artwork-layer-select[aria-pressed="true"]')
        ?.focus({ preventScroll: true }),
    );
  }

  return (
    <section className="scene-inspector-section artwork-layers" aria-label="Layers">
      <div className="artwork-section-heading">
        <h3>Layers</h3>
        {layers.length > 0 && (
          <TooltipButton label="Add artwork layer" disabled={disabled} onClick={addLayer}>
            <Plus size={15} aria-hidden="true" />
          </TooltipButton>
        )}
      </div>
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
        <ul className="artwork-layer-stack" ref={stack} onDragEnd={endDrag}>
          {layers.map((layer, index) => (
            <li
              key={layer.id}
              data-layer-id={layer.id}
              data-hidden={layer.hidden || undefined}
              data-dragging={layer.id === dragged || undefined}
              data-drop-edge={
                dropTarget?.id === layer.id ? (dropTarget.above ? "above" : "below") : undefined
              }
              onDragOver={(event) => {
                if (disabled || !dragged || dragged === layer.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const above = dropAbove(event);
                if (dropTarget?.id !== layer.id || dropTarget.above !== above)
                  setDropTarget({ id: layer.id, above });
              }}
              onDragLeave={(event) => {
                if (
                  dropTarget?.id === layer.id &&
                  !(
                    event.relatedTarget instanceof Node &&
                    event.currentTarget.contains(event.relatedTarget)
                  )
                )
                  setDropTarget(undefined);
              }}
              onDrop={(event) => {
                if (disabled || !dragged || dragged === layer.id) return;
                event.preventDefault();
                move(dragged, layer.id, dropAbove(event));
                endDrag();
              }}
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
              <Button
                type="button"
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
              >
                <span>{layer.name}</span>
                {layer.hidden && <small>Hidden</small>}
                {layer.locked && <small>Locked</small>}
              </Button>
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
              <DisclosureSurface
                summary={
                  <>
                    <Ellipsis size={15} aria-hidden="true" />
                  </>
                }
                summaryProps={{
                  "aria-label": `Actions for ${layer.name}`,
                  title: `Actions for ${layer.name}`,
                }}
                className="world-title-menu artwork-layer-menu"
                name="artwork-layer-actions"
                onKeyDown={(event) => {
                  if (event.key !== "Escape" || !event.currentTarget.open) return;
                  event.preventDefault();
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }}
              >
                <div className="world-title-menu-items">
                  <ActionButton
                    variant="plain"
                    icon={<Pencil size={14} aria-hidden="true" />}
                    type="button"
                    aria-haspopup="dialog"
                    disabled={disabled}
                    onClick={(event) => openLayerDialog(event, () => setRenaming(layer))}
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
                    className="world-danger"
                    aria-haspopup="dialog"
                    disabled={disabled || layer.locked}
                    onClick={(event) => openLayerDialog(event, () => setDeleting(layer))}
                  >
                    Delete layer
                  </ActionButton>
                </div>
              </DisclosureSurface>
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
            requestAnimationFrame(() => {
              const focus =
                stack.current?.querySelector<HTMLButtonElement>(
                  '.artwork-layer-select[aria-pressed="true"]',
                ) ?? addButton.current;
              focus?.focus({ preventScroll: true });
            });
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
        <FieldLabel>
          Layer name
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
        </FieldLabel>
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
        className="artwork-import-menu world-title-menu-items"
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
      <div className="artwork-section-heading artwork-picker-heading">
        <h3>Tiles</h3>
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
      </div>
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
          <Input
            type="search"
            aria-label="Search tiles by name or pack"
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
          {strokeSizeControl}
          {!filtered.length && !requestedBy && <small>No matching tiles.</small>}
          {requestedBy && (
            <small role="status" id={helpId}>
              {filtered.length ? "Choose a tile" : "Change the search"} · Esc to return
            </small>
          )}
          <Fieldset
            className="scene-palette"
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
                onMouseDown={(event) => {
                  // WebKit blurs a focused tile before clicking a different button.
                  if (requestedBy && event.button === 0) event.preventDefault();
                }}
                onClick={() => {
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
      <div className="artwork-section-heading artwork-picker-heading">
        <h3>Project sprites</h3>
        <div className="artwork-picker-actions">
          <ArtworkImportActions
            kind="sprite"
            disabled={disabled}
            primaryImport={!sprites.length && !loading}
            openImport={openImport}
            openManager={openManager}
          />
        </div>
      </div>
      <ArtworkPackField assets={sprites} value={pack} choose={choosePack} disabled={disabled} />
      {!!sprites.length && (
        <Input
          type="search"
          aria-label="Search sprites by name or pack"
          placeholder="Find sprite or pack"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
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
