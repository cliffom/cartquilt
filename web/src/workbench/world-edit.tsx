import { useEffect, useRef, useState, type FormEvent } from "react";
import { maxFootprintPixels, type Exit, type Scene, type Workspace } from "../model.js";
import { gbcViewportTiles, maxSceneTilesPerAxis, pixelsPerTile } from "../project-constants.js";
import {
  loadWorld,
  removeSceneActor,
  saveActorGeometry,
  RevisionConflict,
  saveWorldEdit,
  type WorldEdit,
} from "./world-service.js";

export type EditTarget = {
  kind: Exclude<WorldEdit["action"], "remove-entrance" | "remove-exit">;
  sceneId: string;
  objectId?: string;
  connectFrom?: string;
  sourceSceneId?: string;
  destination?: Exit["destination"];
};
function savedFields(w: Workspace, target: EditTarget): Partial<Exit> | undefined {
  const scene = w.snapshot.project.scenes.find((s) => s.id === target.sceneId);
  switch (target.kind) {
    case "create":
      return scene && { name: scene.name, width: scene.width, height: scene.height };
    case "rename":
    case "delete":
      return { name: scene?.name };
    case "position":
      return scene?.world;
    case "entrance":
      return scene?.entrances.find((p) => p.id === target.objectId);
    case "exit":
      return scene?.exits.find((p) => p.id === target.objectId);
    case "artwork":
      return scene?.actors.find((p) => p.id === target.objectId);
  }
}
function formValues(form: HTMLFormElement) {
  return JSON.stringify([...new FormData(form)]);
}
function destinations(scenes: Scene[], sceneId?: string) {
  return scenes
    .filter((s) => s.id !== sceneId)
    .flatMap((s) =>
      s.entrances.map((entry) => ({
        value: `${s.id}/${entry.id}`,
        label: `${s.name} · ${entry.name}`,
      })),
    );
}
export function EditDialog({
  w,
  target,
  close,
  refresh,
}: {
  w: Workspace;
  target: EditTarget;
  close: (saved?: boolean, newEntranceId?: string) => void;
  refresh: (w: Workspace) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [conflict, setConflict] = useState(false),
    [review, setReview] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const sceneName = useRef<HTMLInputElement>(null);
  const [createSize, setCreateSize] = useState<{ width: number; height: number }>(gbcViewportTiles);
  const initialValues = useRef("");
  const [dirty, setDirty] = useState(false);
  const scene = w.snapshot.project.scenes.find((s) => s.id === target.sceneId);
  const actor = scene?.actors.find((p) => p.id === target.objectId);
  const [blocksMovement, setBlocksMovement] = useState(!!actor?.footprint);
  const creating = target.kind === "create";
  const sourceScene =
    creating && w.snapshot.project.scenes.find(({ id }) => id === target.sourceSceneId);
  const nameField = creating ? "scene-name" : "name";
  const ignoreAutofill = creating ? "" : undefined;
  const alreadyCreated = creating && !!scene;
  const stored = savedFields(w, target);
  const missing = (target.kind !== "create" && !scene) || (!!target.objectId && !stored);
  const options = destinations(w.snapshot.project.scenes, target.sceneId);
  const initial = stored?.destination ?? target.destination;
  const [destination, setDestination] = useState(
    initial ? `${initial.sceneId}/${initial.entranceId}` : (options[0]?.value ?? ""),
  );
  const title = {
    create: target.sourceSceneId ? "New destination scene" : "New scene",
    rename: "Rename scene",
    delete: "Delete scene",
    position: "Move scene",
    artwork: "Move actor",
    entrance: target.objectId
      ? "Edit entrance"
      : target.connectFrom
        ? `Add entrance in ${scene?.name ?? "destination"}`
        : "Add entrance",
    exit: target.objectId ? "Edit exit" : "Add exit",
  }[target.kind];
  useEffect(() => {
    if (form.current) initialValues.current = formValues(form.current);
    dialog.current?.showModal();
    sceneName.current?.focus();
  }, []);
  useEffect(() => {
    if (!dirty && !busy) return;
    function guard(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, busy]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current || conflict || missing || alreadyCreated) return;
    const data = new FormData(e.currentTarget),
      n = (key: string) => Number(data.get(key));
    const name = String(data.get(nameField) ?? ""),
      id = target.objectId ?? "";
    const position = { x: n("x"), y: n("y") };
    let edit: WorldEdit;
    switch (target.kind) {
      case "delete":
        edit = { action: "delete" };
        break;
      case "create":
        edit = {
          action: "create",
          sceneId: target.sceneId,
          name,
          width: n("width"),
          height: n("height"),
        };
        break;
      case "rename":
        edit = { action: "rename", name };
        break;
      case "position":
        edit = { action: "position", world: position };
        break;
      case "artwork":
        if (
          blocksMovement ||
          actor?.footprint ||
          w.documentFor(target.sceneId).hasActorGeometryHistory(id)
        ) {
          const footprint = blocksMovement
            ? {
                x: n("footprintX"),
                y: n("footprintY"),
                width: n("footprintWidth"),
                height: n("footprintHeight"),
              }
            : null;
          await write(
            () =>
              saveActorGeometry(w, target.sceneId, {
                op: "edit-actor",
                actorId: id,
                position,
                footprint,
              }),
            true,
          );
          return;
        }
        edit = { action: "artwork", artwork: { op: "move-actor", actorId: id, position } };
        break;
      case "entrance":
        edit = { action: "entrance", entrance: { id, name, ...position } };
        break;
      case "exit": {
        const [sceneId, entranceId] = destination.split("/");
        edit = {
          action: "exit",
          exit: {
            id,
            name,
            ...position,
            width: n("width"),
            height: n("height"),
            destination: { sceneId, entranceId },
          },
        };
        break;
      }
    }
    const existingEntrances = target.connectFrom && new Set(scene?.entrances.map(({ id }) => id));
    await write(
      () => saveWorldEdit(w, target.sceneId, edit),
      false,
      () => {
        const created =
          existingEntrances &&
          w.snapshot.project.scenes
            .find(({ id }) => id === target.sceneId)
            ?.entrances.find(({ id }) => !existingEntrances.has(id));
        close(true, created ? created.id : undefined);
      },
    );
  }
  async function removeActor() {
    if (
      !actor ||
      saving.current ||
      conflict ||
      !window.confirm(`Remove ${actor.name} from this scene?`)
    )
      return;
    await write(() => removeSceneActor(w, target.sceneId, actor));
  }
  function removeConnection() {
    const id = target.objectId;
    const kind = target.kind;
    if (!id || !stored || saving.current || conflict || (kind !== "entrance" && kind !== "exit"))
      return;
    if (!window.confirm(`Remove ${kind} “${stored.name}”?`)) return;
    void write(() =>
      saveWorldEdit(
        w,
        target.sceneId,
        kind === "entrance"
          ? { action: "remove-entrance", entrance: { id } }
          : { action: "remove-exit", exit: { id } },
      ),
    );
  }
  async function write(
    save: () => Promise<unknown>,
    reviewUnconfirmed = false,
    onSaved = () => close(true),
  ) {
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await save();
      onSaved();
    } catch (err) {
      const message = (err as Error).message;
      setError(
        creating
          ? err instanceof TypeError
            ? "Could not confirm creation. Check that Cartquilt is running, then retry with the same values."
            : `Could not create scene. ${message}`
          : message,
      );
      setConflict(
        err instanceof RevisionConflict || (reviewUnconfirmed && err instanceof TypeError),
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function compare() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const next = await loadWorld();
      if (!next || next.snapshot.project.id !== w.snapshot.project.id)
        throw Error("Reopen this project to continue.");
      refresh(next);
      setReview(true);
      setConflict(false);
      setError("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const point = { x: stored?.x ?? 0, y: stored?.y ?? 0 };
  const numeric = (label: string, key: string, value: number, min?: number, max?: number) => (
    <label>
      {label}
      <input
        type="number"
        name={key}
        defaultValue={value}
        min={min}
        max={max}
        step={1}
        required
        data-1p-ignore={ignoreAutofill}
      />
    </label>
  );
  const { width, height } = createSize;
  const validSize = [width, height].every(
    (value) => Number.isInteger(value) && value >= 1 && value <= maxSceneTilesPerAxis,
  );
  return (
    <dialog
      className={creating ? "modal world-dialog world-create-dialog" : "modal world-dialog"}
      ref={dialog}
      aria-label={title}
      aria-describedby={sourceScene ? "world-create-source" : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (!saving.current) close();
      }}
    >
      <form
        ref={form}
        autoComplete={creating ? "off" : undefined}
        onSubmit={submit}
        onChange={(e) => {
          setDirty(formValues(e.currentTarget) !== initialValues.current);
          if (creating) {
            const data = new FormData(e.currentTarget);
            setCreateSize({ width: Number(data.get("width")), height: Number(data.get("height")) });
          }
        }}
      >
        <h2>{title}</h2>
        {sourceScene && (
          <p className="world-create-source" id="world-create-source">
            From {sourceScene.name}
          </p>
        )}
        <fieldset disabled={busy}>
          {target.kind === "delete" && (
            <p>
              Delete “{scene?.name}”? Its saved contents and any draft for this scene will be
              removed.
            </p>
          )}
          {target.kind !== "position" && target.kind !== "artwork" && target.kind !== "delete" && (
            <label>
              {creating ? "Scene name" : "Name"}
              <input
                required
                name={nameField}
                ref={creating ? sceneName : undefined}
                defaultValue={stored?.name ?? ""}
                autoComplete={creating ? "off" : undefined}
                data-1p-ignore={ignoreAutofill}
              />
            </label>
          )}
          {target.kind !== "create" && target.kind !== "rename" && target.kind !== "delete" && (
            <div className="world-fields">
              {(["x", "y"] as const).map((axis) => {
                const size = axis === "x" ? "width" : "height";
                const limit = scene?.[size] ?? 1;
                return (
                  <div key={axis}>
                    {numeric(
                      axis.toUpperCase() +
                        (target.kind === "artwork"
                          ? " (pixels)"
                          : target.kind === "position"
                            ? " (world)"
                            : " (tiles)"),
                      axis,
                      point[axis],
                      target.kind === "position" ? undefined : 0,
                      target.kind === "position"
                        ? undefined
                        : target.kind === "artwork"
                          ? limit * pixelsPerTile - (actor?.[size] ?? 1)
                          : limit - 1,
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {target.kind === "artwork" && actor && (
            <div className="actor-footprint">
              <label>
                <input
                  type="checkbox"
                  name="blocksMovement"
                  checked={blocksMovement}
                  onChange={(e) => setBlocksMovement(e.currentTarget.checked)}
                />
                Blocking footprint
              </label>
              {blocksMovement && (
                <>
                  <small>Top-down collision. Offsets are relative to the actor position.</small>
                  <div className="world-fields">
                    {numeric(
                      "Footprint X offset (px)",
                      "footprintX",
                      actor.footprint?.x ?? 0,
                      -maxFootprintPixels,
                      maxFootprintPixels,
                    )}
                    {numeric(
                      "Footprint Y offset (px)",
                      "footprintY",
                      actor.footprint?.y ?? 0,
                      -maxFootprintPixels,
                      maxFootprintPixels,
                    )}
                    {numeric(
                      "Footprint width (px)",
                      "footprintWidth",
                      actor.footprint?.width ?? pixelsPerTile,
                      1,
                      maxFootprintPixels,
                    )}
                    {numeric(
                      "Footprint height (px)",
                      "footprintHeight",
                      actor.footprint?.height ?? pixelsPerTile,
                      1,
                      maxFootprintPixels,
                    )}
                  </div>
                </>
              )}
            </div>
          )}
          {(target.kind === "create" || target.kind === "exit") && (
            <div className="world-fields">
              {numeric(
                "Width (tiles)",
                "width",
                stored?.width ?? (target.kind === "create" ? gbcViewportTiles.width : 1),
                1,
                target.kind === "create" ? maxSceneTilesPerAxis : scene?.width,
              )}
              {numeric(
                "Height (tiles)",
                "height",
                stored?.height ?? (target.kind === "create" ? gbcViewportTiles.height : 1),
                1,
                target.kind === "create" ? maxSceneTilesPerAxis : scene?.height,
              )}
            </div>
          )}
          {creating && (
            <output className="world-create-size" aria-label="Scene size">
              {validSize ? (
                <>
                  {width * pixelsPerTile} × {height * pixelsPerTile} px
                  {width === gbcViewportTiles.width &&
                    height === gbcViewportTiles.height &&
                    " · 1 Game Boy screen"}
                </>
              ) : (
                `Enter whole dimensions from 1 to ${maxSceneTilesPerAxis} tiles.`
              )}
            </output>
          )}
          {target.kind === "exit" && (
            <label>
              Destination entrance
              <select
                required
                name="destination"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              >
                <option value="">Choose an entrance</option>
                {options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </fieldset>
        {review && (
          <section className="world-comparison">
            <strong>{alreadyCreated ? "Scene already saved" : "Latest saved values"}</strong>
            <p>
              {missing
                ? "This scene or object was removed."
                : stored
                  ? Object.entries(stored)
                      .filter(([k]) =>
                        ["name", "x", "y", "width", "height", "destination"].includes(k),
                      )
                      .map(([k, v]) =>
                        k === "destination"
                          ? "Destination " +
                            options.find(
                              (o) => o.value === `${initial?.sceneId}/${initial?.entranceId}`,
                            )?.label
                          : `${k} ${v}`,
                      )
                      .join(" · ")
                  : "New item"}
            </p>
            {target.kind === "artwork" && actor && (
              <p>
                {actor.footprint
                  ? `Footprint ${actor.footprint.width} × ${actor.footprint.height} px at offset (${actor.footprint.x}, ${actor.footprint.y})`
                  : "No blocking footprint"}
              </p>
            )}
          </section>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="world-actions">
          {actor && target.kind === "artwork" && (
            <button type="button" onClick={removeActor} disabled={busy || conflict}>
              Remove actor
            </button>
          )}
          {stored && target.objectId && (target.kind === "entrance" || target.kind === "exit") && (
            <button type="button" onClick={removeConnection} disabled={busy || conflict}>
              Remove {target.kind}
            </button>
          )}
          <button type="button" onClick={() => close()} disabled={busy}>
            Cancel
          </button>
          {conflict && (
            <button type="button" onClick={() => void compare()} disabled={busy}>
              Review latest
            </button>
          )}
          {alreadyCreated && (
            <button type="button" onClick={() => close(true)}>
              Show saved scene
            </button>
          )}
          <button
            className="world-primary"
            type="submit"
            disabled={
              busy ||
              conflict ||
              missing ||
              alreadyCreated ||
              (target.kind === "exit" && !options.some((o) => o.value === destination))
            }
          >
            {busy
              ? "Working…"
              : target.kind === "delete"
                ? "Delete scene"
                : creating
                  ? "Create scene"
                  : "Save"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
