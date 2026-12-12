import { useNativeDialog } from "./ui/use-native-dialog.js";
import { Fieldset, Field, Select, Input } from "./ui/fields.js";
import { Button, ActionButton, WorkbenchDialog, DialogActions, Disclosure } from "./ui/controls.js";
import { filterBySearch } from "./ui/list-search.js";
import { TooltipButton } from "./tooltip-button.js";
import { Plus, Search, Trash2, X } from "lucide-react";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
  type FormEvent,
} from "react";
import {
  blockoutElementName,
  elementKinds,
  isKeyOf,
  type BlockoutElementEdit,
  type ElementKind,
} from "../blockout-model.js";
import { tileArea, type TileArea } from "../grid-geometry.js";
import type { Scene, Point } from "../model.js";

export type MarkerDraft = { id?: string; kind: ElementKind; label: string; area: TileArea };

const arrowSteps = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

export function BlockoutElements({
  scene,
  disabled,
  selection,
  add,
  addButton,
  picking,
  edit,
}: {
  scene: Scene;
  disabled: boolean;
  selection?: TileArea;
  add: () => void;
  addButton: RefObject<HTMLButtonElement | null>;
  picking: boolean;
  edit: (id: string, trigger: HTMLButtonElement) => void;
}) {
  const { elements } = scene.blockout;
  const list = useRef<HTMLDetailsElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchId = useId();
  const [query, setQuery] = useState<string>();
  const searching = query !== undefined;
  const filtered = searching
    ? filterBySearch(elements, query, (item) => [item.label, elementKinds[item.kind].label])
    : elements;

  useLayoutEffect(() => {
    if (searching) searchInput.current?.focus();
  }, [searching]);

  function closeSearch() {
    setQuery(undefined);
    searchButton.current?.focus({ preventScroll: true });
  }

  return (
    <section className="scene-inspector-section scene-elements" aria-label="Markers and guides">
      <div className="scene-element-tools">
        <TooltipButton
          ref={searchButton}
          label="Search markers and guides"
          aria-expanded={searching}
          aria-controls={searching ? searchId : undefined}
          onClick={() => {
            if (searching) closeSearch();
            else if (list.current) {
              list.current.open = true;
              setQuery("");
            }
          }}
        >
          <Search size={15} aria-hidden="true" />
        </TooltipButton>
        <TooltipButton
          ref={addButton}
          className="scene-element-add"
          label={
            picking ? "Cancel placement" : selection ? "Add at selection" : "Add marker or guide"
          }
          aria-haspopup={selection ? "dialog" : undefined}
          disabled={disabled}
          onClick={add}
        >
          {picking ? <X size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
        </TooltipButton>
      </div>
      <Disclosure
        ref={list}
        label={
          <>
            Markers <small className="scene-element-count">{elements.length}</small>
          </>
        }
        summaryProps={{ "aria-label": `Markers and guides (${elements.length})` }}
        onToggle={(event) => {
          if (!event.currentTarget.open) setQuery(undefined);
        }}
      >
        {searching && (
          <Field label="Search markers and guides" hideLabel>
            <Input
              ref={searchInput}
              id={searchId}
              type="search"
              placeholder="Find a marker or guide"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                closeSearch();
              }}
            />
          </Field>
        )}
        {query?.trim() && (
          <small role="status">
            {filtered.length
              ? `${filtered.length} of ${elements.length} items`
              : "No matching markers or guides."}
          </small>
        )}
        {filtered.length > 0 && (
          <ul>
            {filtered.map((element) => (
              <li key={element.id}>
                <ActionButton
                  variant="plain"
                  className="world-list-item"
                  type="button"
                  aria-haspopup="dialog"
                  disabled={disabled}
                  onClick={(event) => edit(element.id, event.currentTarget)}
                >
                  {blockoutElementName(element)} ({element.x}, {element.y})
                </ActionButton>
              </li>
            ))}
          </ul>
        )}
        {!elements.length && !query?.trim() && <p>No markers or guides.</p>}
      </Disclosure>
    </section>
  );
}

export function MarkerPlacementGrid({
  scene,
  start,
  pointOnly = false,
  choose,
  cancel,
}: {
  scene: Scene;
  start: TileArea;
  pointOnly?: boolean;
  choose: (area: TileArea) => void;
  cancel: () => void;
}) {
  const grid = useRef<HTMLButtonElement>(null);
  const outline = useRef<HTMLSpanElement>(null);
  const pointer = useRef<number>(undefined);
  const [cell, setCell] = useState<Point>({ x: start.x, y: start.y });
  const [anchor, setAnchor] = useState<Point | undefined>(
    !pointOnly && (start.width > 1 || start.height > 1)
      ? { x: start.x + start.width - 1, y: start.y + start.height - 1 }
      : undefined,
  );
  const area = tileArea(pointOnly ? cell : (anchor ?? cell), cell);
  useLayoutEffect(() => {
    grid.current?.focus({ preventScroll: true });
  }, []);
  function tileAt(event: PointerEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(
          scene.width - 1,
          Math.floor(((event.clientX - rect.left) * scene.width) / rect.width),
        ),
      ),
      y: Math.max(
        0,
        Math.min(
          scene.height - 1,
          Math.floor(((event.clientY - rect.top) * scene.height) / rect.height),
        ),
      ),
    };
  }
  return (
    <Button
      ref={grid}
      type="button"
      className="marker-placement-grid"
      aria-label="Place marker or guide on scene grid"
      aria-describedby="marker-grid-keys marker-grid-position"
      onPointerDown={(e) => {
        if (e.button !== 0 || pointer.current !== undefined) return;
        e.stopPropagation();
        pointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        const tile = tileAt(e);
        setAnchor(tile);
        setCell(tile);
      }}
      onPointerMove={(e) => {
        if (
          pointer.current === e.pointerId ||
          (e.pointerType === "mouse" && pointer.current === undefined)
        ) {
          if (pointer.current === undefined) setAnchor(undefined);
          setCell(tileAt(e));
        }
      }}
      onPointerUp={(e) => {
        if (pointer.current !== e.pointerId || !anchor) return;
        pointer.current = undefined;
        // WebKit blurs buttons on click. A rejected tile must keep arrows and Escape available.
        e.currentTarget.focus({ preventScroll: true });
        const end = tileAt(e);
        choose(tileArea(pointOnly ? end : anchor, end));
      }}
      onLostPointerCapture={() => {
        pointer.current = undefined;
        setAnchor(undefined);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          cancel();
          return;
        }
        if (pointer.current !== undefined) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (!e.repeat) choose(area);
          return;
        }
        if (!isKeyOf(arrowSteps, e.key)) return;
        const delta = arrowSteps[e.key];
        e.preventDefault();
        setAnchor(!pointOnly && e.shiftKey ? (anchor ?? cell) : undefined);
        setCell({
          x: Math.max(0, Math.min(scene.width - 1, cell.x + delta.x)),
          y: Math.max(0, Math.min(scene.height - 1, cell.y + delta.y)),
        });
        requestAnimationFrame(() =>
          outline.current?.scrollIntoView({ block: "nearest", inline: "nearest" }),
        );
      }}
      onClick={(e) => {
        if (e.detail === 0) choose(area);
      }}
    >
      <span id="marker-grid-keys" hidden>
        Use arrow keys to move. {!pointOnly && "Shift + arrows extend the area. "}Enter confirms and
        Escape cancels.
      </span>
      <span id="marker-grid-position" hidden>
        Tile {cell.x}, {cell.y}. Selection {area.width} by {area.height}.
      </span>
      <span
        ref={outline}
        className="scene-marquee"
        style={{
          left: `${(area.x * 100) / scene.width}%`,
          top: `${(area.y * 100) / scene.height}%`,
          width: `${(area.width * 100) / scene.width}%`,
          height: `${(area.height * 100) / scene.height}%`,
        }}
      />
    </Button>
  );
}

export function ElementDialog({
  draft,
  change,
  pick,
  edit,
  close: dismiss,
}: {
  draft: MarkerDraft;
  change: (draft: MarkerDraft) => void;
  pick: () => void;
  edit: (operation: BlockoutElementEdit) => boolean;
  close: () => void;
}) {
  const { dialogProps, close, cancel } = useNativeDialog(dismiss);
  const [error, setError] = useState("");
  const { id, kind, area } = draft;
  const title = id ? "Edit marker or guide" : "Add marker or guide";
  const point = elementKinds[kind].point;

  function finish(operation: BlockoutElementEdit) {
    try {
      if (edit(operation)) close();
      else setError("Finish the current edit before applying this change.");
    } catch (err) {
      setError((err as Error).message);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = draft.label.trim();
    finish({
      op: "place",
      id,
      kind,
      label: id ? label : label || undefined,
      area: {
        x: area.x,
        y: area.y,
        width: point ? 1 : area.width,
        height: point ? 1 : area.height,
      },
    });
  }
  return (
    <WorkbenchDialog className="world-dialog" {...dialogProps} aria-label={title}>
      <form onSubmit={submit} autoComplete="off">
        <h2>{title}</h2>
        <p>
          {point ? "Tile" : `${area.width} × ${area.height} tiles at`} ({area.x}, {area.y})
        </p>
        {(id || !point) && (
          <ActionButton variant="plain" type="button" onClick={pick}>
            {point ? "Move marker on grid" : "Redraw guide on grid"}
          </ActionButton>
        )}
        <Fieldset>
          <Field label="Marker or guide type">
            <Select
              data-1p-ignore=""
              value={kind}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (isKeyOf(elementKinds, value)) change({ ...draft, kind: value });
              }}
            >
              {Object.entries(elementKinds).map(([id, option]) => (
                <option key={id} value={id}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Label">
            <Input
              name="label"
              autoComplete="off"
              data-1p-ignore=""
              value={draft.label}
              onChange={(e) => change({ ...draft, label: e.currentTarget.value })}
            />
          </Field>
        </Fieldset>
        {error && <p role="alert">{error}</p>}
        <DialogActions>
          {id && (
            <ActionButton
              variant="plain"
              type="button"
              icon={<Trash2 size={14} aria-hidden="true" />}
              onClick={() => finish({ op: "remove", id })}
            >
              Remove
            </ActionButton>
          )}
          <ActionButton type="button" onClick={cancel}>
            Cancel
          </ActionButton>
          <ActionButton variant="primary" type="submit">
            {id ? "Apply changes" : "Add to blockout"}
          </ActionButton>
        </DialogActions>
      </form>
    </WorkbenchDialog>
  );
}
