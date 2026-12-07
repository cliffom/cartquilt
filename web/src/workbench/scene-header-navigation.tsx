import { Fieldset } from "./ui/fields.js";
import { Button } from "./ui/controls.js";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type Ref } from "react";
import type { Scene } from "../model.js";

export function SceneHeaderNavigation({
  scene,
  scenes,
  heading,
  disabled,
  openScene,
}: {
  scene: Scene;
  scenes: Scene[];
  heading: Ref<HTMLHeadingElement>;
  disabled: boolean;
  openScene: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !group.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape dismisses the scene picker from its controls.
    <div
      className="scene-title"
      ref={group}
      onBlur={(event) => {
        // WebKit can blur to the page when pressing a menu button. Outside presses
        // are handled on pointerdown; keep an inside press alive through its click.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
          setOpen(false);
      }}
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        pickerButton.current?.focus();
        setOpen(false);
      }}
    >
      <h2 ref={heading} tabIndex={-1} aria-label={scene.name} title={scene.name}>
        {scenes.length > 1 ? (
          <Button
            type="button"
            className="scene-title-picker"
            ref={pickerButton}
            aria-label={`Switch scene, current scene ${scene.name}`}
            aria-expanded={open}
            disabled={disabled}
            onClick={() => setOpen(!open)}
          >
            <span>{scene.name}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </Button>
        ) : (
          scene.name
        )}
      </h2>
      {open && (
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
                setOpen(false);
                if (id !== scene.id) openScene(id);
              }}
            >
              <span>{name}</span>
              {id === scene.id && <Check size={15} aria-hidden="true" />}
            </Button>
          ))}
        </Fieldset>
      )}
    </div>
  );
}
