import { Plus } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { elementKinds, isKeyOf, type BlockoutElementEdit } from "../blockout-model.js";
import type { Scene } from "../model.js";

type BlockoutElement = Scene["blockout"]["elements"][number];

export function BlockoutElements({
  scene,
  disabled,
  edit,
}: {
  scene: Scene;
  disabled: boolean;
  edit: (operation: BlockoutElementEdit) => boolean;
}) {
  const [selected, setSelected] = useState<BlockoutElement | "new">();
  const add = useRef<HTMLButtonElement>(null);
  const focusAfterRemove = useRef(false);
  useLayoutEffect(() => {
    if (!selected && focusAfterRemove.current) {
      focusAfterRemove.current = false;
      add.current?.focus();
    }
  }, [selected]);

  return (
    <section className="scene-inspector-section scene-elements" aria-label="Markers and guides">
      <h3>Markers and guides</h3>
      <button
        ref={add}
        aria-haspopup="dialog"
        type="button"
        disabled={disabled}
        onClick={() => setSelected("new")}
      >
        <Plus size={14} aria-hidden="true" /> Add marker or guide
      </button>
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
          element={selected === "new" ? undefined : selected}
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

function ElementDialog({
  scene,
  element,
  edit,
  close,
}: {
  scene: Scene;
  element?: BlockoutElement;
  edit: (operation: BlockoutElementEdit) => boolean;
  close: (removed?: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState(element?.kind ?? "player-spawn");
  const [error, setError] = useState("");
  const title = element ? "Edit marker or guide" : "Add marker or guide";
  const point = elementKinds[kind].point;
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
    const fields = new FormData(event.currentTarget);
    const label = String(fields.get("label")).trim();
    finish({
      op: "place",
      id: element?.id,
      kind,
      label: element ? label : label || undefined,
      area: {
        x: Number(fields.get("x")),
        y: Number(fields.get("y")),
        width: point ? 1 : Number(fields.get("width")),
        height: point ? 1 : Number(fields.get("height")),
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
          <div className="world-fields">
            <label>
              Tile X
              <input
                required
                type="number"
                data-1p-ignore=""
                name="x"
                min={0}
                max={scene.width - 1}
                defaultValue={element?.x ?? 0}
              />
            </label>
            <label>
              Tile Y
              <input
                required
                type="number"
                data-1p-ignore=""
                name="y"
                min={0}
                max={scene.height - 1}
                defaultValue={element?.y ?? 0}
              />
            </label>
            {!point && (
              <>
                <label>
                  Width (tiles)
                  <input
                    required
                    type="number"
                    data-1p-ignore=""
                    name="width"
                    min={1}
                    max={scene.width}
                    defaultValue={element?.width ?? 1}
                  />
                </label>
                <label>
                  Height (tiles)
                  <input
                    required
                    type="number"
                    data-1p-ignore=""
                    name="height"
                    min={1}
                    max={scene.height}
                    defaultValue={element?.height ?? 1}
                  />
                </label>
              </>
            )}
          </div>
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
