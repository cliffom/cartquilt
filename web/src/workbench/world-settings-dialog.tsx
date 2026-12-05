import { useLayoutEffect, useRef, useState } from "react";
import type { Workspace, Scene } from "../model.js";
import {
  facings,
  resolveProfiles,
  standardCamera,
  standardFootprint,
  standardMovement,
  standardPreset,
  validateWorld,
  type SceneOptions,
  type WorldSettings,
  type Named,
  type Facing,
  type Velocity,
} from "../world-settings.js";
import {
  Choice,
  NumberField,
  Field,
  CheckField,
  Fieldset,
  Select,
  Input,
  Textarea,
} from "./ui/fields.js";
import { ConfirmationDialog } from "./confirmation-dialog.js";
import { useDialogTrigger } from "./ui/use-dialog-trigger.js";
import { ActionButton, DialogSurface } from "./ui/controls.js";
import { MovementFields } from "./profile-fields.js";
import { saveWorldSettings, RevisionConflict, readProjectSnapshot } from "./world-service.js";
import { useBeforeUnload } from "./use-before-unload.js";

type Catalog = "movements" | "cameras" | "presets" | "regions" | "floors";
const titles = {
  movements: "Movement profiles",
  cameras: "Camera profiles",
  presets: "Scene presets",
  regions: "Regions",
  floors: "Floors",
};
const kinds = {
  movements: "movement profile",
  cameras: "camera profile",
  presets: "scene preset",
  regions: "region",
  floors: "floor",
};
export function SettingsDialog({
  workspace,
  scene,
  close,
  changed,
}: {
  workspace: Workspace;
  scene?: Scene;
  close: () => void;
  changed: () => void;
}) {
  const sectionField = useRef<HTMLSelectElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const newItemId = useRef<string>(undefined);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const discardTrigger = useDialogTrigger(confirmDiscard);
  const dialog = useRef<HTMLDialogElement>(null);
  const [revision] = useState(workspace.snapshot.revision);
  const [world, setWorld] = useState<WorldSettings>(() =>
    structuredClone(workspace.snapshot.project.settings ?? {}),
  );
  const [options, setOptions] = useState<SceneOptions>(() => structuredClone(scene?.options ?? {}));
  const [section, setSection] = useState<Catalog | "world" | "scene">(scene ? "scene" : "world");
  const [selection, select] = useState("");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [conflict, setConflict] = useState(false);
  const scenes = workspace.snapshot.project.scenes;
  const start = scenes.find((s) => s.id === (world.start?.sceneId || scenes[0]?.id));
  const effective = resolveProfiles(world, options);
  const sceneSize = world.sceneSize ?? standardPreset;
  const footprint = world.footprint ?? standardFootprint;
  const list = section === "world" || section === "scene" ? [] : (world[section] ?? []);
  const item = list.find((n) => n.id === selection) ?? list[0];
  const movement =
    section === "movements" ? world.movements?.find((n) => n.id === item?.id) : undefined;
  const camera = section === "cameras" ? world.cameras?.find((n) => n.id === item?.id) : undefined;
  const preset = section === "presets" ? world.presets?.find((n) => n.id === item?.id) : undefined;
  const [worldDirty, setWorldDirty] = useState(false);
  const [optionsDirty, setOptionsDirty] = useState(false);
  const dirty = worldDirty || optionsDirty;
  useBeforeUnload(dirty || busy);
  useLayoutEffect(() => {
    dialog.current?.showModal();
    sectionField.current?.focus();
  }, []);
  useLayoutEffect(() => {
    if (newItemId.current === item?.id && newItemId.current && nameField.current) {
      newItemId.current = undefined;
      nameField.current.focus();
      nameField.current.select();
    }
  }, [item?.id]);
  function updateWorld(patch: Partial<WorldSettings>) {
    setWorld({ ...world, ...patch });
    setWorldDirty(true);
  }
  function updateOptions(patch: Partial<SceneOptions>) {
    setOptions({ ...options, ...patch });
    setOptionsDirty(true);
  }
  function replace(value: Named) {
    if (section === "scene" || section === "world") return;
    updateWorld({ [section]: list.map((n) => (n.id === value.id ? value : n)) });
  }
  function add(key: Catalog, base: Named, prefix: string) {
    const id = key + "-" + crypto.randomUUID();
    const value = { ...base, id, name: prefix };
    updateWorld({ [key]: [...(world[key] ?? []), value] });
    newItemId.current = id;
    select(id);
    return id;
  }
  async function submit() {
    if (!dirty || busy || conflict) return;
    setError("");
    setBusy(true);
    try {
      validateWorld(
        world,
        scenes.map((s) => (s.id === scene?.id ? { ...s, options } : s)),
      );
      await saveWorldSettings(
        workspace,
        revision,
        worldDirty ? world : undefined,
        optionsDirty ? scene?.id : undefined,
        optionsDirty ? options : undefined,
      );
      changed();
      close();
    } catch (e) {
      setError((e as Error).message);
      setConflict(e instanceof RevisionConflict);
    } finally {
      setBusy(false);
    }
  }
  return (
    <DialogSurface
      ref={dialog}
      aria-label={scene ? "Scene gameplay settings" : "World settings"}
      className="modal world-styled-dialog world-settings-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2>{scene && section === "scene" ? scene.name : "World settings"}</h2>
        <div className="world-settings-scroll">
          <Fieldset disabled={busy}>
            <Field label="Settings section">
              <Select
                data-1p-ignore=""
                ref={sectionField}
                value={section}
                onChange={(e) => {
                  setSection(e.target.value as typeof section);
                  select("");
                }}
              >
                {scene && <option value="scene">Scene gameplay</option>}
                <option value="world">World defaults</option>
                {Object.entries(titles).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
            {section === "world" && (
              <>
                <h3>Starting point</h3>
                {start ? (
                  <>
                    <Choice
                      label="Starting scene"
                      items={scenes}
                      value={world.start?.sceneId}
                      empty="First scene"
                      change={(id) =>
                        updateWorld({ start: id ? { sceneId: id, entranceId: "" } : undefined })
                      }
                    />
                    <Choice
                      label="Starting location"
                      items={start.entrances}
                      value={world.start?.entranceId}
                      empty="Player spawn"
                      change={(entranceId) =>
                        updateWorld({ start: { sceneId: start.id, entranceId } })
                      }
                    />
                  </>
                ) : (
                  <p>Create a scene and place a player spawn to play this World.</p>
                )}
                <h3>Gameplay defaults</h3>
                <Choice
                  label="Default movement"
                  items={world.movements ?? []}
                  value={world.movement}
                  empty="Standard"
                  change={(movement) => updateWorld({ movement })}
                />
                <Choice
                  label="Default camera"
                  items={world.cameras ?? []}
                  value={world.camera}
                  empty="Follow player"
                  change={(camera) => updateWorld({ camera })}
                />
                <h3>New scenes</h3>
                <div className="settings-fields">
                  {(["width", "height"] as const).map((k) => (
                    <NumberField
                      key={k}
                      label={`Default scene ${k} (tiles)`}
                      value={sceneSize[k]}
                      min={1}
                      max={1024}
                      change={(v) =>
                        updateWorld({
                          sceneSize: { width: sceneSize.width, height: sceneSize.height, [k]: v },
                        })
                      }
                    />
                  ))}
                </div>
                <Choice
                  label="Default scene preset"
                  items={world.presets ?? []}
                  value={world.preset}
                  empty={`World dimensions (${sceneSize.width} × ${sceneSize.height})`}
                  change={(preset) => updateWorld({ preset })}
                />
                <h3>Player footprint</h3>
                <div className="settings-fields">
                  {(["width", "height", "x", "y"] as const).map((k) => (
                    <NumberField
                      key={k}
                      label={`Footprint ${k === "x" || k === "y" ? k.toUpperCase() + " offset" : k} (px)`}
                      value={footprint[k]}
                      min={k === "width" || k === "height" ? 1 : -8192}
                      max={8192}
                      change={(v) => updateWorld({ footprint: { ...footprint, [k]: v } })}
                    />
                  ))}
                </div>
                <h3>Transitions</h3>
                <FacingField
                  label="Arrival facing"
                  value={world.facing}
                  empty="Destination facing"
                  change={(facing) => updateWorld({ facing })}
                />
                <Field label="Arrival velocity">
                  <Select
                    data-1p-ignore=""
                    value={world.velocity || "reset"}
                    onChange={(e) => updateWorld({ velocity: e.target.value as Velocity })}
                  >
                    <option value="reset">Reset</option>
                    <option value="carry">Carry velocity</option>
                  </Select>
                </Field>
                <CheckField
                  label="Select return route by default"
                  checked={!!world.returnRoute}
                  onChange={(e) => updateWorld({ returnRoute: e.target.checked })}
                />
              </>
            )}
            {section === "scene" && scene && (
              <>
                <Choice
                  label="Scene movement"
                  empty={`Use World default · ${resolveProfiles(world).movement.name}`}
                  items={world.movements ?? []}
                  value={options.movement}
                  change={(movement) => updateOptions({ movement })}
                />
                <output>
                  {effective.movementSource} · {effective.movement.name} ·{" "}
                  {effective.movement.speed} px/s
                </output>
                <ActionButton
                  type="button"
                  onClick={() => {
                    const id = add(
                      "movements",
                      effective.movement,
                      effective.movement.name + " copy",
                    );
                    updateOptions({ movement: id });
                    setSection("movements");
                  }}
                >
                  Create profile from current
                </ActionButton>
                <Choice
                  label="Scene camera"
                  empty={`Use World default · ${resolveProfiles(world).camera.name}`}
                  items={world.cameras ?? []}
                  value={options.camera}
                  change={(camera) => updateOptions({ camera })}
                />
                <CheckField
                  label="Set scene camera bounds"
                  checked={!!options.bounds}
                  onChange={(e) =>
                    updateOptions({
                      bounds: e.target.checked
                        ? { x: 0, y: 0, width: scene.width, height: scene.height }
                        : undefined,
                    })
                  }
                />
                {options.bounds && (
                  <div className="settings-fields">
                    {(["x", "y", "width", "height"] as const).map((k) => (
                      <NumberField
                        key={k}
                        label={`Bounds ${k} (tiles)`}
                        min={k === "width" || k === "height" ? 1 : 0}
                        max={
                          k === "x"
                            ? scene.width - 1
                            : k === "y"
                              ? scene.height - 1
                              : k === "width"
                                ? scene.width - (options.bounds?.x ?? 0)
                                : scene.height - (options.bounds?.y ?? 0)
                        }
                        value={options.bounds?.[k] ?? 0}
                        change={(v) => {
                          if (options.bounds)
                            updateOptions({ bounds: { ...options.bounds, [k]: v } });
                        }}
                      />
                    ))}
                  </div>
                )}
                <FacingField
                  label="Spawn facing"
                  value={options.facing}
                  empty="Down"
                  change={(facing) => updateOptions({ facing })}
                />
                <Choice
                  label="Scene region"
                  items={world.regions ?? []}
                  value={options.region}
                  empty="Unassigned"
                  change={(region) => updateOptions({ region })}
                />
                <Choice
                  label="Scene floor"
                  items={world.floors ?? []}
                  value={options.floor}
                  empty="Unassigned"
                  change={(floor) => updateOptions({ floor })}
                />
                <CheckField
                  label="Deliberately isolated scene"
                  checked={!!options.isolated}
                  onChange={(e) => updateOptions({ isolated: e.target.checked })}
                />
              </>
            )}
            {section !== "scene" && section !== "world" && (
              <>
                {list.length > 0 && (
                  <Field label={titles[section]}>
                    <Select
                      data-1p-ignore=""
                      value={item?.id}
                      onChange={(e) => select(e.target.value)}
                    >
                      {list.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                <div className="world-actions">
                  <ActionButton
                    type="button"
                    onClick={() =>
                      add(
                        section,
                        section === "movements"
                          ? standardMovement
                          : section === "cameras"
                            ? standardCamera
                            : section === "presets"
                              ? standardPreset
                              : { id: "", name: "" },
                        `New ${kinds[section]}`,
                      )
                    }
                  >
                    New {kinds[section]}
                  </ActionButton>
                  {item && (
                    <ActionButton
                      type="button"
                      onClick={() => add(section, item, item.name + " copy")}
                    >
                      Duplicate
                    </ActionButton>
                  )}
                </div>
                {item && (
                  <Field label="Name">
                    <Input
                      ref={nameField}
                      required
                      pattern={".*\\S.*"}
                      value={item.name}
                      onChange={(e) => replace({ ...item, name: e.target.value })}
                    />
                  </Field>
                )}
                {movement && (
                  <MovementFields key={movement.id} profile={movement} change={replace} />
                )}
                {camera && (
                  <>
                    <Field label="Camera mode">
                      <Select
                        data-1p-ignore=""
                        value={camera.mode}
                        onChange={(e) =>
                          replace({ ...camera, mode: e.target.value } as typeof camera)
                        }
                      >
                        <option value="follow">Scrolling follow</option>
                        <option value="fixed">Fixed room</option>
                      </Select>
                    </Field>
                    {camera.mode === "follow" && (
                      <>
                        {(["deadX", "deadY"] as const).map((k) => (
                          <NumberField
                            key={k}
                            label={`Dead zone ${k === "deadX" ? "width" : "height"} (px)`}
                            value={camera[k]}
                            max={k === "deadX" ? 160 : 144}
                            change={(v) => replace({ ...camera, [k]: v })}
                          />
                        ))}
                        <CheckField
                          label="Clamp to scene edges"
                          checked={camera.clamp}
                          onChange={(e) =>
                            replace({ ...camera, clamp: e.target.checked } as typeof camera)
                          }
                        />
                      </>
                    )}
                  </>
                )}
                {preset && (
                  <>
                    {(["width", "height"] as const).map((k) => (
                      <NumberField
                        key={k}
                        label={`Preset ${k} (tiles)`}
                        value={preset[k]}
                        min={1}
                        max={1024}
                        change={(v) => replace({ ...preset, [k]: v })}
                      />
                    ))}
                    <Choice
                      label="Preset movement"
                      items={world.movements ?? []}
                      value={preset.movement}
                      empty="Use World default"
                      change={(movement) => replace({ ...preset, movement } as typeof preset)}
                    />
                    <Field label="Starting artwork layers (one per line)">
                      <Textarea
                        value={preset.layers?.join("\n") ?? ""}
                        onChange={(e) =>
                          replace({
                            ...preset,
                            layers: e.target.value ? e.target.value.split("\n") : [],
                          } as typeof preset)
                        }
                      />
                    </Field>
                  </>
                )}
              </>
            )}
          </Fieldset>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="world-actions">
          {dirty && (
            <span className="settings-draft" role="status">
              {busy ? "Working…" : "Unsaved changes"}
            </span>
          )}
          {conflict && (
            <ActionButton
              ref={discardTrigger}
              disabled={busy}
              aria-haspopup="dialog"
              onClick={() => setConfirmDiscard(true)}
            >
              Discard draft and load latest
            </ActionButton>
          )}
          <ActionButton type="button" disabled={busy} onClick={close}>
            Cancel
          </ActionButton>
          <ActionButton variant="primary" type="submit" disabled={!dirty || busy || conflict}>
            Save settings
          </ActionButton>
        </div>
      </form>
      {confirmDiscard && (
        <ConfirmationDialog
          title="Discard settings draft?"
          message="Discard these unsaved settings and load the latest saved project."
          action="Discard draft"
          close={() => setConfirmDiscard(false)}
          confirm={async () => {
            setBusy(true);
            try {
              const latest = await readProjectSnapshot();
              if (!latest || latest.project.id !== workspace.snapshot.project.id)
                throw Error("Reopen this project to load its latest settings.");
              workspace.refreshSceneSnapshot(latest);
              changed();
              close();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </DialogSurface>
  );
}
export function FacingField({
  label,
  value,
  empty,
  name,
  change,
}: {
  label: string;
  value?: Facing;
  empty: string;
  name?: string;
  change: (v: Facing | undefined) => void;
}) {
  return (
    <Choice
      label={label}
      value={value}
      empty={empty}
      name={name}
      items={facings.map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }))}
      change={(v) => change((v as Facing) || undefined)}
    />
  );
}
