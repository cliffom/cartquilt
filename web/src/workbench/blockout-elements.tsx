import { ObjectPosition } from "./object-position.js";
import { Plus, X } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
  type FormEvent,
} from "react";
import { elementKinds, isKeyOf, type BlockoutElementEdit } from "../blockout-model.js";
import { tileArea, type TileArea } from "../grid-geometry.js";
import type { Scene, Point } from "../model.js";

type BlockoutElement = Scene["blockout"]["elements"][number];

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
  edit: (operation: BlockoutElementEdit) => boolean;
}) {
  const [selected, setSelected] = useState<BlockoutElement>();
  const focusAfterRemove = useRef(false);
  useLayoutEffect(() => {
    if (!selected && focusAfterRemove.current) {
      focusAfterRemove.current = false;
      addButton.current?.focus();
    }
  }, [selected, addButton]);

  return (
    <section className="scene-inspector-section scene-elements" aria-label="Markers and guides">
      <h3>Markers and guides</h3>
      <button
        ref={addButton}
        className="scene-inspector-add"
        aria-haspopup={selection ? "dialog" : undefined}
        type="button"
        disabled={disabled}
        onClick={add}
      >
        {picking ? <X size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}{" "}
        {picking ? "Cancel placement" : selection ? "Add at selection" : "Add marker or guide"}
      </button>
      {picking && <p id="marker-grid-help">Click a tile or drag a guide.</p>}
      {scene.blockout.elements.length > 0 && (
        <ul>
          {scene.blockout.elements.map((element) => (
            <li key={element.id}>
              <button
                className="world-list-item"
                type="button"
                aria-haspopup="dialog"
                disabled={disabled}
                onClick={() => setSelected(element)}
              >
                {element.label || elementKinds[element.kind].label} ({element.x}, {element.y})
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <ElementDialog
          scene={scene}
          element={selected}
          edit={edit}
          close={(removed) => {
            focusAfterRemove.current = removed === true;
            setSelected(undefined);
          }}
        />
      )}
    </section>
  );
}

export function MarkerPlacementGrid({
  scene,
  start,
  choose,
  cancel,
}: {
  scene: Scene;
  start: Point;
  choose: (area: TileArea) => void;
  cancel: () => void;
}) {
  const grid = useRef<HTMLButtonElement>(null);
  const outline = useRef<HTMLSpanElement>(null);
  const pointer = useRef<number>(undefined);
  const [cell, setCell] = useState(start);
  const [anchor, setAnchor] = useState<Point>();
  const area = tileArea(anchor ?? cell, cell);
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
    <button
      ref={grid}
      type="button"
      className="marker-placement-grid"
      aria-label="Place marker or guide on scene grid"
      aria-describedby="marker-grid-help marker-grid-keys marker-grid-position"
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
        )
          setCell(tileAt(e));
      }}
      onPointerUp={(e) => {
        if (pointer.current !== e.pointerId || !anchor) return;
        pointer.current = undefined;
        choose(tileArea(anchor, tileAt(e)));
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
          choose(area);
          return;
        }
        if (!isKeyOf(arrowSteps, e.key)) return;
        const delta = arrowSteps[e.key];
        e.preventDefault();
        setAnchor(e.shiftKey ? (anchor ?? cell) : undefined);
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
        Use arrow keys to move, Shift + arrows to extend, Enter to confirm, or Escape to cancel.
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
    </button>
  );
}

export function ElementDialog({
  initialArea,
  scene,
  element,
  edit,
  close,
}: {
  scene: Scene;
  edit: (operation: BlockoutElementEdit) => boolean;
  close: (removed?: boolean) => void;
} & (
  | { element: BlockoutElement; initialArea?: never }
  | { element?: never; initialArea: TileArea }
)) {
  const dialog = useRef<HTMLDialogElement>(null);
  const initial = element ?? initialArea;
  const multiTile = initial.width > 1 || initial.height > 1;
  const [kind, setKind] = useState(element?.kind ?? (multiTile ? "section" : "player-spawn"));
  const [error, setError] = useState("");
  const title = element ? "Edit marker or guide" : "Add marker or guide";
  const point = elementKinds[kind].point;
  const [fields, setFields] = useState({
    x: String(initial.x),
    y: String(initial.y),
    width: String(initial.width),
    height: String(initial.height),
  });
  const area = {
    x: Number(fields.x),
    y: Number(fields.y),
    width: Number(fields.width),
    height: Number(fields.height),
  };
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function finish(operation: BlockoutElementEdit) {
    try {
      if (edit(operation)) {
        dialog.current?.close();
        close(operation.op === "remove");
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = String(new FormData(event.currentTarget).get("label")).trim();
    finish({
      op: "place",
      id: element?.id,
      kind,
      label: element ? label : label || undefined,
      area: {
        x: area.x,
        y: area.y,
        width: point ? 1 : area.width,
        height: point ? 1 : area.height,
      },
    });
  }
  function cancel() {
    dialog.current?.close();
    close();
  }
  return (
    <dialog
      className="modal world-dialog"
      ref={dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <form onSubmit={submit} autoComplete="off">
        <h2>{title}</h2>
        {!element && (
          <p>
            {point ? "Tile" : `${area.width} × ${area.height} tiles at`} ({area.x}, {area.y})
          </p>
        )}
        <fieldset>
          <label>
            Marker or guide type
            <select
              data-1p-ignore=""
              value={kind}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (isKeyOf(elementKinds, value)) setKind(value);
              }}
            >
              {Object.entries(elementKinds).map(([id, option]) => (
                <option key={id} value={id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Label
            <input
              name="label"
              autoComplete="off"
              data-1p-ignore=""
              defaultValue={element?.label}
            />
          </label>
          {element && !point && (
            <ObjectPosition
              kind="guide"
              scene={{
                ...scene,
                blockout: {
                  ...scene.blockout,
                  elements: scene.blockout.elements.filter((e) => e.id !== element?.id),
                },
              }}
              area={area}
              change={(next) =>
                setFields({
                  x: String(next.x),
                  y: String(next.y),
                  width: String(next.width),
                  height: String(next.height),
                })
              }
            />
          )}
          {element && (
            <div className="world-fields">
              {(["x", "y", "width", "height"] as const)
                .filter((key) => !point || key === "x" || key === "y")
                .map((key) => (
                  <label key={key}>
                    {
                      {
                        x: "Tile X",
                        y: "Tile Y",
                        width: "Width (tiles)",
                        height: "Height (tiles)",
                      }[key]
                    }
                    <input
                      required
                      type="number"
                      data-1p-ignore=""
                      name={key}
                      min={key === "x" || key === "y" ? 0 : 1}
                      max={
                        {
                          x: scene.width - 1,
                          y: scene.height - 1,
                          width: scene.width,
                          height: scene.height,
                        }[key]
                      }
                      value={fields[key]}
                      onChange={(e) => setFields({ ...fields, [key]: e.target.value })}
                    />
                  </label>
                ))}
            </div>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="world-actions">
          {element && (
            <button type="button" onClick={() => finish({ op: "remove", id: element.id })}>
              Remove
            </button>
          )}
          <button type="button" onClick={cancel}>
            Cancel
          </button>
          <button type="submit" className="world-primary">
            {element ? "Apply changes" : "Add to blockout"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
