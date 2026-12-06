import { Button } from "./ui/controls.js";
import { Check, ChevronDown } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { collisionOverrideKinds } from "../blockout-model.js";
import type { CollisionOverrideBrush } from "../blockout-paint.js";

export const overrideLabels = { ...collisionOverrideKinds, clear: "Clear override" };
export const overrideBrushes = ["open", "blocked", "clear"] as const;

export function CollisionOverridePicker({
  value,
  disabled,
  choose,
}: {
  value?: CollisionOverrideBrush;
  disabled: boolean;
  choose: (brush: CollisionOverrideBrush) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const typed = useRef({ prefix: "", time: 0 });

  function focusItem(brush: CollisionOverrideBrush) {
    menu.current
      ?.querySelector<HTMLButtonElement>(`[value="${brush}"]`)
      ?.focus({ preventScroll: true });
  }
  function select(brush: CollisionOverrideBrush) {
    choose(brush);
    menu.current?.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  }
  function navigate(event: KeyboardEvent, current?: CollisionOverrideBrush) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // Native visibility changes before the queued toggle event updates aria-expanded.
    const open = menu.current?.matches(":popover-open");
    const key = event.key;
    const index = current ? overrideBrushes.indexOf(current) : -1;
    let next: CollisionOverrideBrush | undefined;
    if (key === "Tab" || key === "Escape") {
      if (!open) return;
      menu.current?.hidePopover();
      trigger.current?.focus({ preventScroll: true });
      if (key === "Escape") event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (key === "ArrowDown" || key === "ArrowUp") {
      if (!open) {
        event.preventDefault();
        menu.current?.showPopover();
        focusItem(value ?? overrideBrushes[0]);
        return;
      }
      next =
        overrideBrushes[
          (index + (key === "ArrowDown" ? 1 : -1) + overrideBrushes.length) % overrideBrushes.length
        ];
    } else if (key === "Home") next = overrideBrushes[0];
    else if (key === "End") next = overrideBrushes[overrideBrushes.length - 1];
    else if (key.length === 1 && key !== " ") {
      const letter = key.toLowerCase();
      const prefix = event.timeStamp - typed.current.time < 700 ? typed.current.prefix : "";
      const search = prefix === letter ? letter : prefix + letter;
      typed.current = { prefix: search, time: event.timeStamp };
      const start = search.length === 1 ? index + 1 : Math.max(index, 0);
      for (let i = 0; i < overrideBrushes.length; i++) {
        const brush = overrideBrushes[(start + i) % overrideBrushes.length];
        if (overrideLabels[brush].toLowerCase().startsWith(search)) {
          next = brush;
          break;
        }
      }
    } else return;
    event.preventDefault();
    event.stopPropagation();
    if (next) {
      if (open) focusItem(next);
      else choose(next);
    }
  }
  return (
    <section className="scene-inspector-section scene-override-picker">
      <h3 id={id}>Collision override</h3>
      <Button
        aria-labelledby={id}
        ref={trigger}
        type="button"
        className="scene-override-trigger"
        aria-haspopup="menu"
        aria-expanded={expanded}
        aria-controls={`${id}-menu`}
        aria-describedby={`${id}-value`}
        popoverTarget={`${id}-menu`}
        disabled={disabled}
        onKeyDown={(event) => navigate(event, value)}
      >
        {value && <span aria-hidden="true" className="override-tile" data-brush={value} />}
        <span id={`${id}-value`}>{value ? overrideLabels[value] : "Choose override…"}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </Button>
      <div
        id={`${id}-menu`}
        ref={menu}
        role="menu"
        aria-label="Collision override brushes"
        popover="auto"
        className="scene-override-menu"
        onToggle={(event) => {
          const visible = event.currentTarget.matches(":popover-open");
          setExpanded(visible);
          typed.current = { prefix: "", time: 0 };
          if (visible && !event.currentTarget.contains(document.activeElement))
            focusItem(value ?? overrideBrushes[0]);
        }}
      >
        {overrideBrushes.map((brush) => (
          <Button
            key={brush}
            type="button"
            role="menuitemradio"
            value={brush}
            aria-checked={brush === value}
            tabIndex={-1}
            disabled={disabled}
            onKeyDown={(event) => navigate(event, brush)}
            onClick={() => select(brush)}
          >
            <span aria-hidden="true" className="override-tile" data-brush={brush} />
            {overrideLabels[brush]}
            {brush === value && <Check size={14} aria-hidden="true" />}
          </Button>
        ))}
      </div>
    </section>
  );
}
