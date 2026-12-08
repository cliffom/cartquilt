import { Check, ChevronDown } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "./ui/controls.js";

const views = [
  { label: "Artwork", blockoutOnly: false },
  { label: "Blockout only", blockoutOnly: true },
] as const;

export function PlaytestViewMenu({
  blockoutOnly,
  choose,
  focusViewport,
}: {
  blockoutOnly: boolean;
  choose: (blockoutOnly: boolean) => void;
  focusViewport: () => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const [expanded, setExpanded] = useState(false);
  const selected = blockoutOnly ? 1 : 0;

  function focusTrigger() {
    trigger.current?.focus({ preventScroll: true });
  }

  function navigate(event: KeyboardEvent, index?: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const open = menu.current?.matches(":popover-open");
    if (event.key === "Tab" || event.key === "Escape") {
      if (!open) return;
      if (event.key === "Escape") event.preventDefault();
      event.stopPropagation();
      menu.current?.hidePopover();
      focusTrigger();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      if (!open) menu.current?.showPopover();
      items.current[index === undefined ? selected : 1 - index]?.focus({ preventScroll: true });
    } else if (index !== undefined) {
      // Keep gameplay's key handler from consuming Space or movement keys in the menu.
      event.stopPropagation();
    }
  }

  return (
    <>
      <Button
        type="button"
        className="scene-playtest-view-trigger"
        ref={trigger}
        aria-label={`Playtest view: ${views[selected].label}`}
        aria-haspopup="menu"
        aria-expanded={expanded}
        aria-controls={id}
        data-blockout-only={blockoutOnly || undefined}
        popoverTarget={id}
        onKeyDown={navigate}
      >
        <ChevronDown size={15} aria-hidden="true" />
      </Button>
      <div
        id={id}
        ref={menu}
        role="menu"
        aria-label="Playtest view"
        popover="auto"
        className="scene-playtest-view-menu"
        onToggle={(event) => {
          const visible = event.currentTarget.matches(":popover-open");
          setExpanded(visible);
          if (visible && !event.currentTarget.contains(document.activeElement))
            items.current[selected]?.focus({ preventScroll: true });
        }}
      >
        {views.map((view, index) => (
          <Button
            key={view.label}
            type="button"
            role="menuitemradio"
            aria-checked={index === selected}
            tabIndex={-1}
            ref={(item) => {
              items.current[index] = item;
            }}
            onKeyDown={(event) => navigate(event, index)}
            onClick={(event) => {
              choose(view.blockoutOnly);
              menu.current?.hidePopover();
              if (event.detail) focusViewport();
              else focusTrigger();
            }}
          >
            <Check size={14} aria-hidden="true" />
            {view.label}
          </Button>
        ))}
      </div>
    </>
  );
}
