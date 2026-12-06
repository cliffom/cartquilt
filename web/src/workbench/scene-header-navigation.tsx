import { Fieldset } from "./ui/fields.js";
import { ActionButton, Button } from "./ui/controls.js";
import { sceneExportFormats, type SceneExportFormat } from "../scene-export.js";
import { Check, ChevronDown, Download, Ellipsis, Pencil } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type Ref } from "react";
import { sceneTypes, type SceneType } from "../blockout-model.js";
import type { Scene } from "../model.js";

import { SceneTypeField } from "./scene-type-field.js";

export function SceneHeaderNavigation({
  scene,
  scenes,
  heading,
  disabled,
  openScene,
  renameScene,
  changeSceneType,
  saveSettings,
  settingsDirty,
  resize,
  hasDraft,
  exportScene,
  exporting,
}: {
  scene: Scene;
  scenes: Scene[];
  heading: Ref<HTMLHeadingElement>;
  disabled: boolean;
  openScene: (id: string) => void;
  renameScene: (trigger: HTMLButtonElement) => void;
  changeSceneType: (profile: SceneType) => void;
  saveSettings: () => Promise<boolean>;
  settingsDirty: boolean;
  resize: (trigger: HTMLElement) => void;
  hasDraft: boolean;
  exportScene: (format: SceneExportFormat) => Promise<boolean>;
  exporting?: SceneExportFormat;
}) {
  const [panel, setPanel] = useState<"picker" | "actions">();
  const actionsOpen = panel === "actions";
  const group = useRef<HTMLDivElement>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const actionsButton = useRef<HTMLButtonElement>(null);
  const [restoreAfterSave, setRestoreAfterSave] = useState(false);
  useLayoutEffect(() => {
    if (restoreAfterSave && !disabled && !panel) {
      actionsButton.current?.focus();
      setRestoreAfterSave(false);
    }
  }, [restoreAfterSave, disabled, panel]);
  useEffect(() => {
    if (!panel) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !group.current?.contains(event.target))
        setPanel(undefined);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [panel]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape dismisses either header popover from its controls.
    <div
      className="scene-title"
      ref={group}
      onBlur={(event) => {
        // WebKit can blur to the page when pressing a menu button. Outside presses
        // are handled on pointerdown; keep an inside press alive through its click.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
          setPanel(undefined);
      }}
      onKeyDown={(event) => {
        if (!panel || event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        (panel === "picker" ? pickerButton : actionsButton).current?.focus();
        setPanel(undefined);
      }}
    >
      <h2 ref={heading} tabIndex={-1} aria-label={scene.name} title={scene.name}>
        {scenes.length > 1 ? (
          <Button
            type="button"
            className="scene-title-picker"
            ref={pickerButton}
            aria-label={`Switch scene, current scene ${scene.name}`}
            aria-expanded={panel === "picker"}
            disabled={disabled}
            onClick={() => setPanel(panel === "picker" ? undefined : "picker")}
          >
            <span>{scene.name}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </Button>
        ) : (
          scene.name
        )}
      </h2>
      {panel === "picker" && (
        <Fieldset className="world-title-menu-items scene-header-picker" aria-label="Scenes">
          {scenes.map(({ id, name }) => (
            <Button
              key={id}
              type="button"
              title={name}
              aria-current={id === scene.id ? "true" : undefined}
              disabled={disabled}
              onClick={() => {
                pickerButton.current?.focus();
                setPanel(undefined);
                if (id !== scene.id) openScene(id);
              }}
            >
              <span>{name}</span>
              {id === scene.id && <Check size={15} aria-hidden="true" />}
            </Button>
          ))}
        </Fieldset>
      )}
      <span className="scene-dimensions">
        <span className="scene-profile">{sceneTypes[scene.blockout.profile]}</span> · {scene.width}{" "}
        × {scene.height} tiles
      </span>
      <Button
        type="button"
        className="scene-header-more"
        ref={actionsButton}
        aria-label="Scene actions"
        title="Scene actions"
        aria-expanded={actionsOpen}
        disabled={disabled}
        onClick={() => setPanel(actionsOpen ? undefined : "actions")}
      >
        <Ellipsis size={16} aria-hidden="true" />
      </Button>
      {actionsOpen && (
        <div className="world-title-menu-items scene-header-actions">
          <ActionButton
            variant="plain"
            icon={<Pencil size={14} aria-hidden="true" />}
            type="button"
            aria-haspopup="dialog"
            disabled={disabled}
            onClick={() => {
              const trigger = actionsButton.current;
              if (!trigger) return;
              trigger.focus();
              setPanel(undefined);
              renameScene(trigger);
            }}
          >
            Rename scene…
          </ActionButton>
          <div className="scene-type-setting">
            <SceneTypeField
              value={scene.blockout.profile}
              onChange={changeSceneType}
              disabled={disabled}
            />
            <small>Save scene type only. Other drafts stay in their tabs.</small>
            <ActionButton
              variant="primary"
              disabled={disabled || !settingsDirty}
              onClick={async () => {
                await saveSettings();
                setPanel(undefined);
                setRestoreAfterSave(true);
              }}
            >
              Save scene settings
            </ActionButton>
          </div>

          <ActionButton
            variant="plain"
            type="button"
            disabled={disabled}
            onClick={() => {
              setPanel(undefined);
              if (actionsButton.current) resize(actionsButton.current);
            }}
          >
            Resize room…
          </ActionButton>
          {(["tiled", "gbdk"] as const).map((format) => {
            const label = `Export to ${sceneExportFormats[format]}`;
            const note = `scene-export-note-${format}`;
            return (
              <Button
                key={format}
                type="button"
                aria-label={label}
                aria-describedby={hasDraft ? note : undefined}
                aria-disabled={disabled || !!exporting}
                aria-busy={exporting === format || undefined}
                onClick={async (event) => {
                  const button = event.currentTarget;
                  if (!(await exportScene(format)) || !button.isConnected) return;
                  if (document.activeElement === button) actionsButton.current?.focus();
                  setPanel(undefined);
                }}
              >
                <Download size={14} aria-hidden="true" />
                <span>
                  {exporting === format ? "Exporting…" : label}
                  {hasDraft && <small id={note}>Exports the last saved scene</small>}
                </span>
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}
