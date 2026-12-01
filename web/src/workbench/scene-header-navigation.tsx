import { Check, ChevronDown, Download, Ellipsis, Pencil } from "lucide-react";
import { useEffect, useRef, useState, type Ref } from "react";
import type { Scene } from "../model.js";

export function SceneHeaderNavigation({
  scene,
  scenes,
  heading,
  disabled,
  openScene,
  renameScene,
  exportScene,
  exporting,
}: {
  scene: Scene;
  scenes: Scene[];
  heading: Ref<HTMLHeadingElement>;
  disabled: boolean;
  openScene: (id: string) => void;
  renameScene: (trigger: HTMLButtonElement) => void;
  exportScene: () => Promise<boolean>;
  exporting: boolean;
}) {
  const [panel, setPanel] = useState<"picker" | "actions">();
  const group = useRef<HTMLDivElement>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const actionsButton = useRef<HTMLButtonElement>(null);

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
        if (!event.currentTarget.contains(event.relatedTarget)) setPanel(undefined);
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
        aria-expanded={panel === "actions"}
        disabled={disabled}
        onClick={() => setPanel(panel === "actions" ? undefined : "actions")}
      >
        <Ellipsis size={16} aria-hidden="true" />
      </button>
      {panel === "actions" && (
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
            type="button"
            aria-label="Export to Tiled"
            aria-describedby="scene-export-note"
            aria-disabled={disabled || exporting}
            onClick={async (event) => {
              const button = event.currentTarget;
              if (!(await exportScene()) || !button.isConnected) return;
              if (document.activeElement === button) actionsButton.current?.focus();
              setPanel(undefined);
            }}
          >
            <Download size={14} aria-hidden="true" />
            <span>
              Export to Tiled
              <small id="scene-export-note" aria-live="polite">
                {exporting ? "Exporting last saved scene…" : "Exports the last saved scene"}
              </small>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
