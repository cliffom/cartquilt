import { ArrowDown, ArrowUp, Ellipsis, Eye, EyeOff, Plus, Trash2, Upload } from "lucide-react";
import { useRef, useState, type MouseEvent } from "react";
import { artworkImage, type ArtworkAsset, type TileLayer } from "../artwork-model.js";
import { TooltipButton } from "./tooltip-button.js";

export function ArtworkLayers({
  layers,
  active,
  disabled,
  select,
  add,
  reorder,
  toggle,
  remove,
}: {
  layers: TileLayer[];
  active?: string;
  disabled: boolean;
  select: (id: string) => void;
  add: () => void;
  reorder: (id: string, above: boolean) => void;
  toggle: (id: string) => void;
  remove: (id: string) => void;
}) {
  const stack = useRef<HTMLUListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);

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
        <button
          type="button"
          className="world-primary"
          ref={addButton}
          disabled={disabled}
          onClick={addLayer}
        >
          <Plus size={15} aria-hidden="true" /> Add artwork layer
        </button>
      ) : (
        <ul className="artwork-layer-stack" ref={stack}>
          {layers.map((layer, index) => (
            <li key={layer.id} data-layer-id={layer.id} data-hidden={layer.hidden || undefined}>
              <button
                type="button"
                className="artwork-layer-select"
                aria-pressed={active === layer.id}
                aria-label={`Select layer ${layer.name}`}
                title={layer.name}
                disabled={disabled}
                onClick={() => select(layer.id)}
              >
                <span>{layer.name}</span>
                {layer.hidden && <small>Hidden</small>}
              </button>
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
              <details
                className="world-title-menu artwork-layer-menu"
                name="artwork-layer-actions"
                onKeyDown={(event) => {
                  if (event.key !== "Escape" || !event.currentTarget.open) return;
                  event.preventDefault();
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }}
              >
                <summary
                  aria-label={`Actions for ${layer.name}`}
                  title={`Actions for ${layer.name}`}
                >
                  <Ellipsis size={15} aria-hidden="true" />
                </summary>
                <div className="world-title-menu-items">
                  <button
                    type="button"
                    disabled={disabled || index === 0}
                    onClick={(event) => runAction(event, () => reorder(layer.id, true))}
                  >
                    <ArrowUp size={14} aria-hidden="true" /> Raise layer
                  </button>
                  <button
                    type="button"
                    disabled={disabled || index === layers.length - 1}
                    onClick={(event) => runAction(event, () => reorder(layer.id, false))}
                  >
                    <ArrowDown size={14} aria-hidden="true" /> Lower layer
                  </button>
                  <button
                    type="button"
                    className="world-danger"
                    disabled={disabled}
                    onClick={(event) => runAction(event, () => remove(layer.id))}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Delete layer
                  </button>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ArtworkTiles({
  tiles,
  selected,
  disabled,
  loading,
  choose,
  openImport,
}: {
  tiles: ArtworkAsset[];
  selected: string;
  disabled: boolean;
  loading: boolean;
  choose: (id: string) => void;
  openImport: () => void;
}) {
  const [hover, setHover] = useState<string>();
  const [focus, setFocus] = useState<string>();
  const inspected = tiles.find(({ id }) => id === (hover ?? focus ?? selected));
  return (
    <section className="scene-inspector-section artwork-tiles" aria-label="Tiles">
      <div className="artwork-section-heading">
        <h3>Tiles</h3>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label="Import PNG artwork"
          aria-disabled={disabled}
          className={tiles.length === 0 && !loading ? "world-primary" : undefined}
          onClick={openImport}
        >
          <Upload size={14} aria-hidden="true" /> Import
        </button>
      </div>
      {tiles.length > 0 ? (
        <>
          <fieldset className="scene-palette" aria-label="Tile palette">
            {tiles.map((asset) => (
              <button
                type="button"
                key={asset.id}
                data-tile-id={asset.id}
                aria-pressed={selected === asset.id}
                title={asset.name}
                aria-label={`Use tile ${asset.name} (${asset.id})`}
                disabled={disabled}
                onClick={() => choose(asset.id)}
                onPointerEnter={() => setHover(asset.id)}
                onPointerLeave={() => setHover(undefined)}
                onFocus={() => setFocus(asset.id)}
                onBlur={() => setFocus(undefined)}
              >
                <img src={artworkImage("tile", asset.id)} alt="" loading="lazy" />
              </button>
            ))}
          </fieldset>
          <div className="artwork-tile-name" title={inspected?.id}>
            {inspected?.name}
          </div>
        </>
      ) : (
        <p>{loading ? "Loading tiles…" : "Import tiles to start painting."}</p>
      )}
    </section>
  );
}
