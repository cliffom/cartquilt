import { sceneExportFormats, type SceneExportFormat } from "../scene-export.js";
import { Check, ChevronDown, Download, Ellipsis, Footprints, Pencil } from "lucide-react";
import { useEffect, useRef, useState, type Ref } from "react";
import { isKeyOf, movementProfiles, type MovementProfile } from "../blockout-model.js";
import type { Scene } from "../model.js";

const profileChoices = Object.keys(movementProfiles).filter((id) => isKeyOf(movementProfiles, id));

export function SceneHeaderNavigation({
  scene,
  scenes,
  heading,
  disabled,
  openScene,
  renameScene,
  changeProfile,
  editingBlockout,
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
  changeProfile: (profile: MovementProfile) => void;
  editingBlockout: boolean;
  hasDraft: boolean;
  exportScene: (format: SceneExportFormat) => Promise<boolean>;
  exporting?: SceneExportFormat;
}) {
  const [panel, setPanel] = useState<"picker" | "actions" | "profile">();
  const actionsOpen = panel === "actions" || panel === "profile";
  const group = useRef<HTMLDivElement>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const actionsButton = useRef<HTMLButtonElement>(null);
  const profileButton = useRef<HTMLButtonElement>(null);

  function closeProfile() {
    profileButton.current?.focus();
    setPanel("actions");
  }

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
        if (panel === "profile") {
          closeProfile();
          return;
        }
        (panel === "picker" ? pickerButton : actionsButton).current?.focus();
        setPanel(undefined);
      }}
    >
      <h2 ref={heading} tabIndex={-1} aria-label={scene.name} title={scene.name}>
        {scenes.length > 1 ? (
          <button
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
          </button>
        ) : (
          scene.name
        )}
      </h2>
      {panel === "picker" && (
        <fieldset className="world-title-menu-items scene-header-picker" aria-label="Scenes">
          {scenes.map(({ id, name }) => (
            <button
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
            </button>
          ))}
        </fieldset>
      )}
      <span className="scene-dimensions">
        {scene.width} × {scene.height} tiles
      </span>
      <button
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
      </button>
      {actionsOpen && (
        <div className="world-title-menu-items scene-header-actions">
          <button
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
            <Pencil size={14} aria-hidden="true" />
            Rename scene…
          </button>
          <button
            className="scene-movement-action"
            ref={profileButton}
            type="button"
            aria-label="Movement profile"
            aria-describedby="scene-movement-value"
            aria-expanded={panel === "profile"}
            disabled={disabled}
            onClick={() => setPanel(panel === "profile" ? "actions" : "profile")}
          >
            <Footprints size={14} aria-hidden="true" />
            Movement profile
            <span id="scene-movement-value">{movementProfiles[scene.blockout.profile]}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
          {panel === "profile" && (
            <fieldset className="scene-movement-choices" aria-label="Movement profile choices">
              {profileChoices.map((profile) => (
                <button
                  key={profile}
                  type="button"
                  aria-pressed={profile === scene.blockout.profile}
                  disabled={disabled}
                  onClick={() => {
                    changeProfile(profile);
                    closeProfile();
                  }}
                >
                  {movementProfiles[profile]}
                  {profile === scene.blockout.profile && <Check size={14} aria-hidden="true" />}
                </button>
              ))}
              {!editingBlockout && <small>Save changes in Blockout.</small>}
            </fieldset>
          )}
          {(["tiled", "gbdk"] as const).map((format) => {
            const label = `Export to ${sceneExportFormats[format]}`;
            const note = `scene-export-note-${format}`;
            return (
              <button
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
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
