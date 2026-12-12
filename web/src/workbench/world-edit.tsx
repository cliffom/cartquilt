import { connectionRoomLabels } from "./connection-room-labels.js";
import type { Proposal } from "./live-project.js";
import { Trash2 } from "lucide-react";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { standardPreset, type Velocity } from "../world-settings.js";
import { FacingField } from "./world-settings-dialog.js";
import { ActionButton, WorkbenchDialog, DialogActions } from "./ui/controls.js";
import { Choice, Field, CheckField, Input, Fieldset, Textarea, Select } from "./ui/fields.js";
import { useMemo, useLayoutEffect, useEffect, useRef, useState, type FormEvent } from "react";
import {
  maxFootprintPixels,
  type Exit,
  type Point,
  type Scene,
  type Snapshot,
  type Workspace,
} from "../model.js";
import { defaultMovementProfile, sceneTypes, type SceneType } from "../blockout-model.js";
import { SceneTypeField } from "./scene-type-field.js";
import { gbcViewportTiles, maxSceneTilesPerAxis, pixelsPerTile } from "../project-constants.js";
import { ObjectPosition } from "./object-position.js";
import { ConnectionTilePicker, type TilePlacement } from "./connection-tile-picker.js";
import { useBeforeUnload } from "./use-before-unload.js";
import { ConfirmationDialog } from "./confirmation-dialog.js";
import {
  requestConnection,
  RejectedWorldWrite,
  connectionCandidate,
  type ConnectionRequest,
  readProjectSnapshot,
  removeSceneActor,
  saveActorGeometry,
  RevisionConflict,
  saveWorldEdit,
  type WorldEdit,
} from "./world-service.js";

export type EditTarget = {
  kind: Exclude<WorldEdit["action"], "position" | "remove-entrance" | "remove-exit">;
  sceneId: string;
  objectId?: string;
  newEntranceIn?: string;
  sourceSceneId?: string;
  world?: Point;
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
    case "entrance":
      return scene?.entrances.find((p) => p.id === target.objectId);
    case "exit":
      return scene?.exits.find((p) => p.id === target.objectId);
    case "artwork":
      return scene?.actors.find((p) => p.id === target.objectId);
  }
}
function formValues(form: HTMLFormElement, connection: boolean) {
  const fields = new FormData(form);
  if (connection) {
    fields.delete("x");
    fields.delete("y");
  }
  return JSON.stringify([...fields]);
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
  showLink,
  placementForScene,
}: {
  w: Workspace;
  target: EditTarget;
  close: (saved?: boolean) => void;
  showLink: (proposal?: Extract<Proposal, { kind: "Connection" }>) => void;
  refresh: (snapshot: Snapshot) => void;
  placementForScene: (size: { width: number; height: number }) => Point | undefined;
}) {
  const cancelButton = useRef<HTMLButtonElement>(null);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [conflict, setConflict] = useState(false),
    [review, setReview] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const sceneName = useRef<HTMLInputElement>(null);
  const world = w.snapshot.project.settings;
  const worldPreset = { ...standardPreset, ...world?.sceneSize };
  const initialPreset = world?.presets?.find((p) => p.id === world.preset) ?? worldPreset;
  const [presetId, setPreset] = useState(initialPreset === worldPreset ? "" : initialPreset.id);
  const [movement, setMovement] = useState(initialPreset.movement ?? "");
  const [layers, setLayers] = useState(initialPreset.layers?.join("\n") ?? "");
  const [createSize, setCreateSize] = useState<{ width: number; height: number }>(initialPreset);
  const [sceneType, setSceneType] = useState<SceneType>(() =>
    target.sourceSceneId
      ? w.documentFor(target.sourceSceneId).scene.blockout.profile
      : defaultMovementProfile,
  );
  const lastCreate = useRef<Extract<WorldEdit, { action: "create" }>>(undefined);
  const initialValues = useRef("");
  const [dirty, setDirty] = useState(false);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const scene = w.snapshot.project.scenes.find((s) => s.id === target.sceneId);
  const paired = !!target.newEntranceIn;
  const roomLabel = useMemo(
    () => connectionRoomLabels(w.snapshot.project.scenes),
    [w.snapshot.project.scenes],
  );
  const destinationRoom = w.snapshot.project.scenes.find((s) => s.id === target.newEntranceIn);
  const [arrival, setArrival] = useState<TilePlacement>({
    x: "0",
    y: "0",
    width: "1",
    height: "1",
  });
  const [entranceFacing, setEntranceFacing] = useState<Exit["facing"]>();
  const [preview, setPreview] = useState<{
    input: ConnectionRequest;
    candidate: ReturnType<typeof connectionCandidate>;
  }>();
  const [uncertain, setUncertain] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const latest = useRef<HTMLButtonElement>(null);
  const reviewing = !!preview;
  const lastReviewing = useRef(false);
  useLayoutEffect(() => {
    if (paired && !busy && error) (conflict ? latest : primary).current?.focus();
    else if (reviewing !== lastReviewing.current || (paired && review && !busy))
      heading.current?.focus();
    lastReviewing.current = reviewing;
  }, [reviewing, paired, busy, conflict, error, review]);
  const actor = scene?.actors.find((p) => p.id === target.objectId);
  const [blocksMovement, setBlocksMovement] = useState(!!actor?.footprint);
  const creating = target.kind === "create";
  const deleting = target.kind === "delete";
  const connectionKind =
    target.kind === "entrance" || target.kind === "exit" ? target.kind : undefined;
  const connection = !!connectionKind;
  const sourceName =
    target.kind === "exit"
      ? scene?.name
      : w.snapshot.project.scenes.find(({ id }) => id === target.sourceSceneId)?.name;
  const nameField = connection ? "connection-label" : "scene-name";
  const alreadyCreated = creating && !!scene;
  const stored = savedFields(w, target);
  const [transitionEdits, setTransitionEdits] = useState<Pick<Exit, "facing" | "velocity">>({});
  const facing = "facing" in transitionEdits ? transitionEdits.facing : stored?.facing;
  const velocity = "velocity" in transitionEdits ? transitionEdits.velocity : stored?.velocity;
  const [returnRoute, setReturnRoute] = useState(!!world?.returnRoute);
  const [returnEntrance, setReturnEntrance] = useState(scene?.entrances[0]?.id ?? "");
  const [coordinates, setCoordinates] = useState<TilePlacement>(() => ({
    x: String(stored?.x ?? 0),
    y: String(stored?.y ?? 0),
    width: String(stored?.width ?? 1),
    height: String(stored?.height ?? 1),
  }));
  const initialCoordinates = useRef(coordinates);
  const coordinatesChanged =
    coordinates.x !== initialCoordinates.current.x ||
    coordinates.y !== initialCoordinates.current.y;
  const missing =
    (paired && !destinationRoom) ||
    (target.kind !== "create" && !scene) ||
    (!!target.objectId && !stored);
  const options = destinations(w.snapshot.project.scenes, target.sceneId);
  const initial = stored?.destination ?? target.destination;
  const [destination, setDestination] = useState(
    initial ? `${initial.sceneId}/${initial.entranceId}` : (options[0]?.value ?? ""),
  );
  const title = {
    create: target.sourceSceneId ? "New destination scene" : "New scene",
    rename: "Rename scene",
    delete: "Delete scene",
    artwork: "Move actor",
    entrance: target.objectId ? "Edit entrance" : "Add entrance",
    exit: paired
      ? preview
        ? "Review connection"
        : "Connect rooms"
      : target.objectId
        ? "Edit exit"
        : "Add exit",
  }[target.kind];
  const { dialogProps, cancel } = useNativeDialog(close, {
    pending: busy,
    initialFocus: deleting ? cancelButton : sceneName,
  });
  useEffect(() => {
    if (form.current) initialValues.current = formValues(form.current, connection);
  }, [connection]);
  useBeforeUnload(
    dirty || coordinatesChanged || busy || !!preview || arrival.x !== "0" || arrival.y !== "0",
  );

  function revise() {
    setPreview(undefined);
    showLink(undefined);
    setError("");
  }
  async function apply() {
    if (!preview || saving.current || conflict) return;
    saving.current = true;
    setBusy(true);
    try {
      const next = await requestConnection(w, preview.input, true);
      refresh(next);
      close(true);
    } catch (err) {
      if (err instanceof RevisionConflict) {
        revise();
        setConflict(true);
        setUncertain(false);
        setError(err.message);
      } else if (!uncertain && err instanceof RejectedWorldWrite) {
        setError(err.message);
      } else {
        setUncertain(true);
        setError(
          "Save unconfirmed. Retry the same connection or reopen to check before making changes. " +
            (err as Error).message,
        );
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current || conflict || missing || alreadyCreated || preview) return;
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
      case "create": {
        const size = { width: n("width"), height: n("height") };
        const previous = lastCreate.current;
        edit = {
          action: "create",
          sceneId: target.sceneId,
          name,
          sceneType,
          ...(movement && { options: { movement } }),
          ...(layers && { layers: layers.split("\n").map((n) => n.trim()) }),
          ...size,
          // Keep the requested position on retry even if the viewport was resized.
          world:
            previous?.width === size.width && previous.height === size.height
              ? previous.world
              : (target.world ?? placementForScene(size)),
        };
        lastCreate.current = edit;
        break;
      }
      case "rename":
        edit = { action: "rename", name };
        break;
      case "artwork": {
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
      case "entrance":
        edit = { action: "entrance", entrance: { id, name, ...position, facing } };
        break;
      case "exit": {
        const [sceneId, entranceId] = destination.split("/");
        const existing = scene?.entrances.find((e) => e.id === returnEntrance);
        edit = {
          action: "exit",
          ...(!target.objectId &&
            returnRoute && {
              returnRoute: {
                trigger: { x: n("reverseX"), y: n("reverseY") },
                entranceId: returnEntrance,
                arrival: { x: existing?.x ?? n("arrivalX"), y: existing?.y ?? n("arrivalY") },
              },
            }),
          exit: {
            id,
            name,
            ...position,
            width: n("width"),
            height: n("height"),
            destination: { sceneId, entranceId },
            facing,
            velocity,
          },
        };
        break;
      }
    }
    if (edit.action === "exit" && destinationRoom) {
      const input: ConnectionRequest = {
        baseRevision: w.snapshot.revision,
        sourceSceneId: target.sceneId,
        destinationSceneId: destinationRoom.id,
        exitName: name,
        entranceName: String(data.get("entranceName")),
        trigger: { ...position, width: edit.exit.width, height: edit.exit.height },
        arrival: { x: n("entryx"), y: n("entryy") },
        exitFacing: facing,
        entranceFacing,
        velocity,
        returnRoute: edit.returnRoute,
      };
      await write(
        async () => {
          const next = await requestConnection(w, input, false);
          const candidate = connectionCandidate(next, input);
          setPreview({ input, candidate });
          showLink({
            id: "local-" + crypto.randomUUID(),
            kind: "Connection",
            revision: input.baseRevision,
            candidate,
          });
        },
        false,
        () => {},
      );
      return;
    }
    await write(() => saveWorldEdit(w, target.sceneId, edit));
  }
  async function removeActor() {
    if (!actor || saving.current || conflict) return;
    await write(() => removeSceneActor(w, target.sceneId, actor));
  }
  function removeConnection() {
    const id = target.objectId;
    const kind = target.kind;
    if (!id || !stored || saving.current || conflict || (kind !== "entrance" && kind !== "exit"))
      return;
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
    // Disabled controls are omitted from FormData while Review latest is fetching.
    const actorDoc = target.kind === "artwork" && actor ? w.documentFor(target.sceneId) : undefined;
    const actorForm =
      actorDoc && actor && form.current && (dirty || actorDoc.pendingActorGeometry.has(actor.id))
        ? {
            actorId: actor.id,
            fields: Object.fromEntries(
              Array.from(new FormData(form.current), ([key, value]) => [key, String(value)]),
            ),
          }
        : undefined;
    saving.current = true;
    setBusy(true);
    try {
      const next = await readProjectSnapshot();
      if (!next || next.project.id !== w.snapshot.project.id)
        throw Error("Reopen this project to continue.");
      if (actorForm && actorDoc && !w.compatibleSceneIn(next, target.sceneId))
        actorDoc.actorFormDraft = actorForm;
      refresh(next);
      if (
        returnEntrance &&
        !next.project.scenes
          .find((s) => s.id === target.sceneId)
          ?.entrances.some((e) => e.id === returnEntrance)
      )
        setReturnEntrance("");
      lastCreate.current = undefined;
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
  const point = { x: Number(coordinates.x), y: Number(coordinates.y) };
  const numeric = (label: string, key: string, value: number, min?: number, max?: number) => (
    <Field label={label}>
      <Input
        type="number"
        name={key}
        {...(target.kind === "artwork" && (key === "x" || key === "y")
          ? {
              value: coordinates[key],
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                setCoordinates({ ...coordinates, [key]: e.target.value }),
            }
          : { defaultValue: value })}
        min={min}
        max={max}
        step={1}
        required
        data-1p-ignore=""
      />
    </Field>
  );
  const { width, height } = createSize;
  const validSize = [width, height].every(
    (value) => Number.isInteger(value) && value >= 1 && value <= maxSceneTilesPerAxis,
  );
  const submitLabel = target.objectId
    ? "Save"
    : {
        create: "Create scene",
        rename: "Save",
        delete: "Delete scene",
        artwork: "Save",
        entrance: "Add entrance",
        exit: paired ? "Preview connection" : "Create exit",
      }[target.kind];
  return (
    <WorkbenchDialog
      className={
        preview
          ? "world-dialog connection-review"
          : paired
            ? "world-dialog connection-edit"
            : "world-dialog"
      }
      {...dialogProps}
      aria-label={title}
      aria-describedby={paired ? "link-pending" : sourceName ? "world-dialog-source" : undefined}
    >
      <form
        className={creating || connection ? "settings-edit-form" : undefined}
        ref={form}
        autoComplete="off"
        onSubmit={submit}
        onKeyDown={(event) => {
          // An error can move focus to Retry while Enter is still held.
          if (paired && event.key === "Enter" && event.repeat) event.preventDefault();
        }}
        onChange={(e) => {
          setDirty(formValues(e.currentTarget, connection) !== initialValues.current);
          if (creating) {
            const data = new FormData(e.currentTarget);
            setCreateSize({ width: Number(data.get("width")), height: Number(data.get("height")) });
          }
        }}
      >
        <h2 ref={heading} tabIndex={-1}>
          {title}
        </h2>
        {creating && target.sourceSceneId && (
          <p>Creating saves the room separately. Connect it next or keep it unlinked.</p>
        )}
        {paired && (
          <p id="link-pending" role="status" className="settings-draft">
            {uncertain ? "Save unconfirmed" : busy ? "Working…" : "Link pending"} ·{" "}
            {roomLabel(scene)} → {roomLabel(destinationRoom)}
            {returnRoute ? " · with return" : ""}
          </p>
        )}
        {preview && (
          <div className="world-edit-fields">
            {[preview.candidate, preview.candidate.returnRoute].map(
              (route, i) =>
                route && (
                  <section key={route.sourceSceneId} className="connection-summary">
                    <strong>
                      {i ? "Return" : "Outbound"} · {roomLabel(i ? destinationRoom : scene)} →{" "}
                      {roomLabel(i ? scene : destinationRoom)}
                    </strong>
                    <p>
                      {route.exit.name} · ({route.exit.x}, {route.exit.y}) · {route.exit.width} ×{" "}
                      {route.exit.height}
                    </p>
                    <p>
                      Arrive at {route.entrance.name} · ({route.entrance.x}, {route.entrance.y})
                    </p>
                    {(route.entrance.facing || route.exit.facing || world?.facing) && (
                      <>
                        <p>Entrance facing · {route.entrance.facing || "Scene facing"}</p>
                        <p>
                          Exit facing ·{" "}
                          {route.exit.facing ||
                            (world?.facing ? `World default (${world.facing})` : "Use entrance")}
                        </p>
                      </>
                    )}
                    {(route.exit.velocity || world?.velocity) && (
                      <p>
                        Velocity · {route.exit.velocity || `World default (${world?.velocity})`}
                      </p>
                    )}
                    <small>
                      {route.sourceSceneId} → {route.destinationSceneId}
                    </small>
                  </section>
                ),
            )}
          </div>
        )}

        {sourceName && !paired && (
          <p className="world-dialog-source" id="world-dialog-source">
            From {sourceName}
          </p>
        )}
        <div className="world-edit-fields" hidden={!!preview}>
          <Fieldset disabled={busy || !!preview}>
            {target.kind === "delete" && (
              <p className="world-confirmation-message">
                Delete “{scene?.name}”? Its saved contents and any draft for this scene will be
                removed.
              </p>
            )}
            {paired && (
              <div className="connection-pair">
                <section aria-label="Source exit">
                  <strong>Exit · {roomLabel(scene)}</strong>
                  <Field label="Exit name">
                    <Input
                      required
                      ref={sceneName}
                      name={nameField}
                      autoComplete="off"
                      data-1p-ignore=""
                    />
                  </Field>
                  {scene && (
                    <ConnectionTilePicker
                      scene={scene}
                      kind="exit"
                      coordinates={coordinates}
                      onChange={setCoordinates}
                    />
                  )}
                </section>
                <section aria-label="Destination entrance">
                  <strong>Entrance · {roomLabel(destinationRoom)}</strong>
                  <Field label="Entrance name">
                    <Input required name="entranceName" autoComplete="off" data-1p-ignore="" />
                  </Field>
                  {destinationRoom && (
                    <ConnectionTilePicker
                      prefix="entry"
                      scene={destinationRoom}
                      kind="entrance"
                      coordinates={arrival}
                      onChange={setArrival}
                    />
                  )}
                </section>
              </div>
            )}
            {target.kind === "exit" && !target.objectId && scene && (
              <>
                <CheckField
                  name="returnRoute"
                  label="Create return route"
                  checked={returnRoute}
                  onChange={(e) => setReturnRoute(e.target.checked)}
                />
                {returnRoute && (
                  <>
                    <Choice
                      name="returnEntrance"
                      label="Return arrival"
                      items={scene.entrances}
                      value={returnEntrance}
                      empty="Create entrance"
                      change={setReturnEntrance}
                    />
                    {!returnEntrance && (
                      <div className="world-fields">
                        {numeric("Return arrival X (tiles)", "arrivalX", 0, 0, scene.width - 1)}
                        {numeric("Return arrival Y (tiles)", "arrivalY", 0, 0, scene.height - 1)}
                      </div>
                    )}
                    <div className="world-fields">
                      {numeric("Return exit X (tiles)", "reverseX", 0, 0)}
                      {numeric("Return exit Y (tiles)", "reverseY", 0, 0)}
                    </div>
                  </>
                )}
              </>
            )}
            {paired && (
              <FacingField
                label="Entrance facing"
                name="entranceFacing"
                value={entranceFacing}
                empty="Scene facing"
                change={setEntranceFacing}
              />
            )}
            {!paired && target.kind !== "artwork" && target.kind !== "delete" && (
              <Field label={creating ? "Scene name" : "Name"}>
                <Input
                  required
                  name={nameField}
                  ref={sceneName}
                  defaultValue={stored?.name ?? ""}
                  autoComplete="off"
                  data-1p-ignore=""
                />
              </Field>
            )}
            {creating && !!world?.presets?.length && (
              <Choice
                name="preset"
                label="Scene preset"
                items={world.presets}
                value={presetId}
                empty={`World dimensions (${worldPreset.width} × ${worldPreset.height})`}
                change={(id) => {
                  const p = world.presets?.find((v) => v.id === id) ?? worldPreset;
                  setPreset(id);
                  setCreateSize(p);
                  setMovement(p.movement ?? "");
                  setLayers(p.layers?.join("\n") ?? "");
                  for (const key of ["width", "height"] as const) {
                    const field = form.current?.elements.namedItem(key);
                    if (field instanceof HTMLInputElement) field.value = String(p[key]);
                  }
                }}
              />
            )}
            {creating && (!!world?.movements?.length || !!world?.presets?.length) && (
              <>
                <Choice
                  name="movement"
                  label="Movement profile"
                  items={world.movements ?? []}
                  value={movement}
                  empty="Use World default"
                  change={setMovement}
                />
                <Field label="Starting artwork layers (one per line)">
                  <Textarea
                    name="layers"
                    value={layers}
                    onChange={(e) => setLayers(e.target.value)}
                  />
                </Field>
              </>
            )}
            {creating && <SceneTypeField value={sceneType} onChange={setSceneType} />}
            {!paired && connectionKind && scene && (
              <ConnectionTilePicker
                scene={scene}
                kind={connectionKind}
                coordinates={coordinates}
                onChange={setCoordinates}
              />
            )}
            {target.kind === "artwork" && actor && scene && (
              <ObjectPosition
                scene={{
                  ...scene,
                  actors: scene.actors.map((entry) =>
                    entry.id === actor.id ? { ...entry, ...point } : entry,
                  ),
                }}
                area={{ ...point, width: actor.width, height: actor.height }}
                change={(p) => {
                  setCoordinates({ ...coordinates, x: String(p.x), y: String(p.y) });
                  setDirty(true);
                }}
              />
            )}
            {target.kind === "artwork" && (
              <div className="world-fields">
                {numeric(
                  "X (pixels)",
                  "x",
                  point.x,
                  0,
                  (scene?.width ?? 1) * pixelsPerTile - (actor?.width ?? 1),
                )}
                {numeric(
                  "Y (pixels)",
                  "y",
                  point.y,
                  0,
                  (scene?.height ?? 1) * pixelsPerTile - (actor?.height ?? 1),
                )}
              </div>
            )}
            {target.kind === "artwork" && actor && (
              <div className="actor-footprint">
                <CheckField
                  label="Blocking footprint"
                  name="blocksMovement"
                  checked={blocksMovement}
                  onChange={(e) => setBlocksMovement(e.currentTarget.checked)}
                />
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
            {creating && (
              <div className="world-fields">
                {numeric(
                  "Width (tiles)",
                  "width",
                  stored?.width ?? initialPreset.width,
                  1,
                  maxSceneTilesPerAxis,
                )}
                {numeric(
                  "Height (tiles)",
                  "height",
                  stored?.height ?? initialPreset.height,
                  1,
                  maxSceneTilesPerAxis,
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
            {!paired && target.kind === "exit" && (
              <Field label="Destination entrance">
                <Select
                  required
                  name="destination"
                  data-1p-ignore=""
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                >
                  <option value="">Choose an entrance</option>
                  {options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {connection && (
              <FacingField
                label={target.kind === "exit" ? "Override arrival facing" : "Entrance facing"}
                name="facing"
                value={facing}
                empty={target.kind === "exit" ? "World default" : "Scene facing"}
                change={(facing) => setTransitionEdits({ ...transitionEdits, facing })}
              />
            )}
            {target.kind === "exit" && (
              <>
                <Field label="Override arrival velocity">
                  <Select
                    data-1p-ignore=""
                    name="velocity"
                    value={velocity ?? ""}
                    onChange={(e) =>
                      setTransitionEdits({
                        ...transitionEdits,
                        velocity: (e.target.value || undefined) as Velocity | undefined,
                      })
                    }
                  >
                    <option value="">World default</option>
                    <option value="reset">Reset</option>
                    <option value="carry">Carry velocity</option>
                  </Select>
                </Field>
              </>
            )}
          </Fieldset>
        </div>
        {review && !preview && (
          <section className="world-comparison">
            <strong>{alreadyCreated ? "Scene already saved" : "Latest saved values"}</strong>
            <p>
              {missing
                ? "This scene or object was removed."
                : paired
                  ? "Review both rooms and preview the link again."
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
            {alreadyCreated && <p>Scene type · {sceneTypes[scene.blockout.profile]}</p>}
            {connection && stored && (
              <p>
                Facing ·{" "}
                {stored.facing || (target.kind === "exit" ? "World default" : "Scene facing")}
                {target.kind === "exit" && ` · Velocity · ${stored.velocity || "World default"}`}
              </p>
            )}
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
        <DialogActions>
          {!paired && (creating || connection) && (dirty || coordinatesChanged) && (
            <span className="settings-draft" role="status">
              Unsaved changes
            </span>
          )}
          {actor && target.kind === "artwork" && (
            <ActionButton
              type="button"
              icon={<Trash2 size={14} aria-hidden="true" />}
              aria-haspopup="dialog"
              onClick={(event) => {
                event.currentTarget.focus();
                setConfirmRemoval(true);
              }}
              disabled={busy || conflict}
            >
              Remove actor
            </ActionButton>
          )}
          {stored && target.objectId && (target.kind === "entrance" || target.kind === "exit") && (
            <ActionButton
              type="button"
              icon={<Trash2 size={14} aria-hidden="true" />}
              aria-haspopup="dialog"
              onClick={(event) => {
                event.currentTarget.focus();
                setConfirmRemoval(true);
              }}
              disabled={busy || conflict}
            >
              Remove {target.kind}
            </ActionButton>
          )}
          <ActionButton ref={cancelButton} type="button" onClick={cancel} disabled={busy}>
            Cancel
          </ActionButton>
          {conflict && (
            <ActionButton ref={latest} type="button" onClick={() => void compare()} disabled={busy}>
              Review latest
            </ActionButton>
          )}
          {alreadyCreated && (
            <ActionButton type="button" onClick={() => close(true)}>
              Show saved scene
            </ActionButton>
          )}
          {preview ? (
            <>
              <ActionButton type="button" disabled={busy || uncertain} onClick={revise}>
                Edit endpoints
              </ActionButton>
              <ActionButton
                ref={primary}
                variant="primary"
                type="button"
                disabled={busy}
                onClick={() => void apply()}
              >
                {busy ? "Saving…" : uncertain ? "Retry save" : "Apply connection"}
              </ActionButton>
            </>
          ) : (
            <ActionButton
              ref={primary}
              variant={deleting ? "danger" : "primary"}
              icon={deleting ? <Trash2 size={14} aria-hidden="true" /> : undefined}
              type="submit"
              disabled={
                busy ||
                conflict ||
                missing ||
                alreadyCreated ||
                (!paired && target.kind === "exit" && !options.some((o) => o.value === destination))
              }
            >
              {busy ? "Working…" : submitLabel}
            </ActionButton>
          )}
        </DialogActions>
      </form>
      {confirmRemoval && (
        <ConfirmationDialog
          title={target.kind === "artwork" ? "Remove actor" : `Remove ${connectionKind}`}
          message={
            target.kind === "artwork"
              ? `Remove “${actor?.name}” from this scene?`
              : `Remove ${connectionKind} “${stored?.name}”?`
          }
          action={target.kind === "artwork" ? "Remove actor" : `Remove ${connectionKind}`}
          close={() => setConfirmRemoval(false)}
          confirm={target.kind === "artwork" ? removeActor : removeConnection}
        />
      )}
    </WorkbenchDialog>
  );
}
