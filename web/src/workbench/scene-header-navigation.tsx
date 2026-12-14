import { CommandSearch } from "./ui/command-search.js";
import { searchRooms, shortRoomList } from "./room-search.js";
import { ActionButton } from "./ui/controls.js";
import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type Ref } from "react";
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
  const title = useMemo(
    () => searchRooms(scenes, "").find((room) => room.id === scene.id)?.label ?? scene.name,
    [scenes, scene.id, scene.name],
  );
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
        if (!open || event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        pickerButton.current?.focus();
        setOpen(false);
      }}
    >
      <h2 ref={heading} tabIndex={-1} aria-label={title} title={title}>
        {scenes.length > 1 ? (
          <ActionButton
            variant="plain"
            type="button"
            truncate
            className="scene-title-picker ui-menu-trigger"
            ref={pickerButton}
            aria-label={`Switch scene, current scene ${scene.name}`}
            aria-description={title !== scene.name ? scene.id : undefined}
            aria-expanded={open}
            disabled={disabled}
            onClick={() => setOpen(!open)}
            trailing={<ChevronDown size={15} aria-hidden="true" />}
          >
            {title}
          </ActionButton>
        ) : (
          scene.name
        )}
      </h2>
      {open && (
        <div className="ui-menu scene-header-picker">
          <CommandSearch
            label="Scenes"
            current={scene.id}
            searchable={scenes.length > shortRoomList}
            focusSearch
            disabled={disabled}
            matches={(query) => searchRooms(scenes, query)}
            cancel={() => {
              pickerButton.current?.focus();
              setOpen(false);
            }}
            open={(id) => {
              pickerButton.current?.focus();
              setOpen(false);
              if (id !== scene.id) openScene(id);
            }}
          />
        </div>
      )}
    </div>
  );
}
