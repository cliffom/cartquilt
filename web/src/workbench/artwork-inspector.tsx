import { useDialogTrigger } from "./ui/use-dialog-trigger.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { FieldLabel, Input, Fieldset } from "./ui/fields.js";
import { filterBySearch } from "./ui/list-search.js";
import {
  AddActionButton,
  ActionButton,
  Button,
  Disclosure,
  DisclosureSurface,
  DialogSurface,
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
  type MouseEvent,
} from "react";
import {
  artworkImage,
  type ArtworkAsset,
  type ArtworkTerrainSet,
  type TileLayer,
} from "../artwork-model.js";
import { useBeforeUnload } from "./use-before-unload.js";
import { ConfirmationDialog } from "./confirmation-dialog.js";
import { TooltipButton } from "./tooltip-button.js";
import { TileBrowser, type TileBrowserPreferences } from "./tile-browser.js";
import { TileThumbnail, tileDisplayName } from "./tile-thumbnail.js";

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
    <DialogSurface
      {...dialogProps}
      className="modal world-dialog world-styled-dialog"
      aria-label="Rename layer"
    >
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
        <div className="world-actions">
          <ActionButton variant="plain" type="button" onClick={cancel}>
            Cancel
          </ActionButton>
          <ActionButton variant="primary" type="submit">
            Rename layer
          </ActionButton>
        </div>
      </form>
    </DialogSurface>
  );
}

export function ArtworkTiles({
  choosePattern,
  patternBrush,
  tiles,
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
  choosePattern: (pattern: ScenePattern) => void;
  patternBrush?: ScenePattern;
  tiles: ArtworkAsset[];
  terrainSets: ArtworkTerrainSet[];
  terrainValue: string;
  chooseTerrain: (value: string) => void;
  versions?: ReadonlyMap<string, string>;
  update: (pack: { id: string; name: string }, trigger: HTMLButtonElement) => void;
  selected: string;
  revision: string;
  refreshCatalog: (revision: string, signal: AbortSignal) => Promise<void>;
  disabled: boolean;
  loading: boolean;
  choose: (id: string) => void;
  openImport: (trigger: HTMLButtonElement) => void;
  openManager: (trigger: HTMLButtonElement) => void;
}) {
  const [query, setQuery] = useState("");
  const [browseOpen, setBrowseOpen] = useState(false);
  const browseTrigger = useDialogTrigger(browseOpen);
  const importsId = useId();
  const terrainPickerId = useId();
  const terrainTrigger = useRef<HTMLButtonElement>(null);
  const terrainPicker = useRef<HTMLFieldSetElement>(null);
  const importsTrigger = useRef<HTMLButtonElement>(null);
  const importsMenu = useRef<HTMLFieldSetElement>(null);
  const [browsePreferences, setBrowsePreferences] = useState<TileBrowserPreferences>({
    query: "",
    zoom: "fit",
  });
  const choices = useMemo(() => {
    const stampParts = new Set(tiles.flatMap(({ tiled }) => tiled?.cells.slice(1) ?? []));
    return tiles.filter(({ id }) => !stampParts.has(id));
  }, [tiles]);
  const filtered = filterAssets(choices, query);
  const selectedTile = tiles.find(({ id }) => id === selected);
  const [terrainId, terrainColor] = terrainValue.split("/");
  const terrainSet = terrainSets.find(({ id }) => id === terrainId);
  const terrainName = terrainSet?.colors[Number(terrainColor) - 1];
  const selectedBrushName =
    terrainName ?? (patternBrush ? "Sheet pattern" : selectedTile && tileDisplayName(selectedTile));
  const brushName = selectedBrushName ?? "No tile selected";
  const brushDetail = terrainName ? terrainSet?.packName : selectedTile?.packName;
  const brushSource = brushDetail !== brushName ? brushDetail : undefined;
  const brushSize = patternBrush ?? selectedTile?.tiled;
  const brushDimensions = brushSize
    ? `${brushSize.width} × ${brushSize.height} ${patternBrush ? "tiles" : "cells"}`
    : undefined;

  function terrainChoice(value: string, name: string) {
    const selected = terrainValue === value;
    return (
      <Button
        key={value}
        aria-pressed={selected}
        onClick={() => {
          chooseTerrain(value);
          terrainPicker.current?.hidePopover();
          terrainTrigger.current?.focus({ preventScroll: true });
        }}
      >
        <span>{name}</span>
        {selected && <Check size={13} aria-hidden="true" />}
      </Button>
    );
  }

  function openFromImports(open: (trigger: HTMLButtonElement) => void) {
    const trigger = importsTrigger.current;
    if (!trigger) return;
    importsMenu.current?.hidePopover();
    trigger.focus({ preventScroll: true });
    open(trigger);
  }

  return (
    <section className="scene-inspector-section artwork-tiles" aria-label="Tiles">
      <div className="artwork-section-heading artwork-tiles-heading">
        <h3>Tiles</h3>
        <div className="artwork-tile-actions">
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
          <Button
            ref={importsTrigger}
            className="artwork-imports-trigger"
            popoverTarget={importsId}
            disabled={disabled}
          >
            <span>Imports</span>
            <ChevronDown size={13} aria-hidden="true" />
          </Button>
        </div>
      </div>
      <Fieldset
        ref={importsMenu}
        id={importsId}
        className="artwork-import-menu world-title-menu-items"
        aria-label="Tile imports"
        popover="auto"
      >
        <ActionButton
          type="button"
          aria-haspopup="dialog"
          aria-label="Import artwork"
          disabled={disabled}
          variant="plain"
          onClick={() => openFromImports(openImport)}
        >
          Import
        </ActionButton>
        <ActionButton
          type="button"
          aria-haspopup="dialog"
          disabled={disabled}
          variant="plain"
          onClick={() => openFromImports(openManager)}
        >
          Manage imports
        </ActionButton>
      </Fieldset>
      {terrainSets.length > 0 && (
        <div className="ui-field">
          <span id={`${terrainPickerId}-label`}>Terrain brush</span>
          <Button
            ref={terrainTrigger}
            className="artwork-terrain-trigger"
            aria-labelledby={`${terrainPickerId}-label ${terrainPickerId}-value`}
            popoverTarget={terrainPickerId}
            disabled={disabled}
          >
            <span id={`${terrainPickerId}-value`}>{terrainName ?? "Manual tiles"}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </Button>
          <Fieldset
            ref={terrainPicker}
            id={terrainPickerId}
            aria-labelledby={`${terrainPickerId}-label`}
            className="artwork-terrain-picker world-title-menu-items"
            popover="auto"
            onToggle={(event) => {
              const menu = event.currentTarget;
              if (
                menu.matches(":popover-open") &&
                !menu.ownerDocument.documentElement.hasAttribute("data-pointer-input")
              )
                menu.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
            }}
            onKeyDown={(event) => {
              const menu = event.currentTarget;
              const offset = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
              if (!offset) return;
              event.preventDefault();
              const options = [...menu.querySelectorAll("button")];
              const index = options.findIndex((option) => option === event.target);
              options[(index + offset + options.length) % options.length]?.focus();
            }}
          >
            {terrainChoice("", "Manual tiles")}
            {terrainSets.map((set) => (
              <Fieldset key={set.id} className="artwork-terrain-group">
                <legend>
                  {set.name === set.packName ? set.name : `${set.name} · ${set.packName}`}
                </legend>
                {set.colors.map((name, index) => terrainChoice(`${set.id}/${index + 1}`, name))}
              </Fieldset>
            ))}
          </Fieldset>
        </div>
      )}
      {tiles.length > 0 ? (
        <>
          <Input
            type="search"
            aria-label="Search tiles by name or pack"
            placeholder="Find tile or pack"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {!filtered.length && <small>No matching tiles.</small>}
          <Fieldset className="scene-palette" aria-label="Tile palette">
            {filtered.map((asset) => (
              <Button
                type="button"
                key={asset.id}
                data-tile-id={asset.id}
                aria-pressed={selected === asset.id}
                title={[asset.name, asset.packName].filter(Boolean).join(" · ")}
                aria-label={`Use tile ${asset.name} (${asset.id})`}
                disabled={disabled}
                onClick={() => choose(asset.id)}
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

function filterAssets(assets: ArtworkAsset[], query: string) {
  return filterBySearch(assets, query, ({ name, packName, id }) => [name, packName, id]);
}

export function ProjectSprites({
  sprites,
  selected,
  disabled,
  loading,
  choose,
  openImport,
  openManager,
}: {
  sprites: ArtworkAsset[];
  selected: string;
  disabled: boolean;
  loading: boolean;
  choose: (id: string) => void;
  openImport: (trigger: HTMLButtonElement) => void;
  openManager: (trigger: HTMLButtonElement) => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = filterAssets(sprites, query);
  return (
    <section className="scene-inspector-section project-sprites" aria-label="Project sprites">
      <div className="artwork-section-heading">
        <h3>Project sprites</h3>
        <ActionButton
          icon={<Upload size={14} aria-hidden="true" />}
          type="button"
          aria-haspopup="dialog"
          aria-label="Import sprite"
          disabled={disabled}
          variant={!sprites.length && !loading ? "primary" : "plain"}
          onClick={(event) => openImport(event.currentTarget)}
        >
          Import
        </ActionButton>
        <ActionButton
          type="button"
          variant="plain"
          aria-haspopup="dialog"
          disabled={disabled}
          onClick={(event) => openManager(event.currentTarget)}
        >
          Manage imports
        </ActionButton>
      </div>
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
