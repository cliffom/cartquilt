import { Check, ChevronDown } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ArtworkTerrainSet } from "../artwork-model.js";
import { Button } from "./ui/controls.js";
import { Field, Fieldset, Select } from "./ui/fields.js";

function positionPicker(button: HTMLButtonElement, menu: HTMLFieldSetElement) {
  const rect = button.getBoundingClientRect();
  const viewportHeight = document.documentElement.clientHeight;
  const gap = 3;
  menu.style.left = `${rect.left}px`;
  menu.style.width = `${rect.width}px`;
  const below = viewportHeight - rect.bottom - gap;
  const above = rect.top - gap;
  const desiredHeight = Math.min(360, viewportHeight / 2, menu.scrollHeight + 2);
  const flip = below < desiredHeight && above > below;
  menu.style.maxHeight = `${Math.max(0, Math.min(desiredHeight, flip ? above : below))}px`;
  menu.style.top = flip ? "auto" : `${rect.bottom + gap}px`;
  menu.style.bottom = flip ? `${viewportHeight - rect.top + gap}px` : "auto";
  menu.setAttribute("data-positioned", "");
}

export function TerrainPicker({
  sets,
  value,
  name,
  disabled,
  choose,
}: {
  sets: ArtworkTerrainSet[];
  value: string;
  name?: string;
  disabled: boolean;
  choose: (value: string) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLFieldSetElement>(null);
  const [open, setOpen] = useState(false);
  const typeahead = useRef({ text: "", time: 0 });

  useLayoutEffect(() => {
    const button = trigger.current;
    const menu = picker.current;
    if (!open || !button || !menu) return;
    const reposition = () => positionPicker(button, menu);
    function followScroll(event: Event) {
      if (event.target instanceof Node && event.target.contains(button)) reposition();
    }
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", followScroll, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", followScroll, true);
    };
  }, [open]);

  function navigate(event: KeyboardEvent<HTMLFieldSetElement>) {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing)
      return;
    const options = [...event.currentTarget.querySelectorAll("button")];
    const index = options.findIndex((option) => option === event.target);
    let next: HTMLButtonElement | undefined;
    const offset = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (offset || event.key === "Home" || event.key === "End") {
      typeahead.current.text = "";
      const target =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? options.length - 1
            : (index + offset + options.length) % options.length;
      next = options[target];
    } else if (event.key.length === 1 && event.key !== " ") {
      const key = event.key.toLocaleLowerCase();
      const previous = event.timeStamp - typeahead.current.time < 500 ? typeahead.current.text : "";
      const repeated = previous.length > 0 && [...previous].every((letter) => letter === key);
      const text = repeated ? key : previous + key;
      typeahead.current = { text, time: event.timeStamp };
      const start = Math.max(0, previous && !repeated ? index : index + 1);
      next = [...options.slice(start), ...options.slice(0, start)].find((option) =>
        option.textContent?.trim().toLocaleLowerCase().startsWith(text),
      );
    } else return;
    event.preventDefault();
    next?.focus();
  }

  const groupName = (set: ArtworkTerrainSet) =>
    set.name === set.packName ? set.name : `${set.name} · ${set.packName}`;

  if (typeof HTMLElement.prototype.showPopover !== "function") {
    return (
      <Field label="Terrain brush">
        <Select
          value={value}
          disabled={disabled}
          onChange={(event) => choose(event.currentTarget.value)}
        >
          <option value="">Manual tiles</option>
          {sets.map((set) => (
            <optgroup key={set.id} label={groupName(set)}>
              {set.colors.map((name, index) => {
                const option = `${set.id}/${index + 1}`;
                return (
                  <option key={option} value={option}>
                    {name}
                  </option>
                );
              })}
            </optgroup>
          ))}
        </Select>
      </Field>
    );
  }

  function choice(option: string, label: string) {
    return (
      <Button
        key={option}
        aria-pressed={value === option}
        onClick={() => {
          choose(option);
          picker.current?.hidePopover();
          trigger.current?.focus({ preventScroll: true });
        }}
      >
        <span>{label}</span>
        {value === option && <Check size={13} aria-hidden="true" />}
      </Button>
    );
  }

  return (
    <div className="ui-field">
      <span id={`${id}-label`}>Terrain brush</span>
      <Button
        ref={trigger}
        className="artwork-terrain-trigger"
        aria-labelledby={`${id}-label ${id}-value`}
        popoverTarget={id}
        disabled={disabled}
      >
        <span id={`${id}-value`}>{name ?? "Manual tiles"}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </Button>
      <Fieldset
        ref={picker}
        id={id}
        aria-labelledby={`${id}-label`}
        disabled={disabled}
        className="artwork-terrain-picker world-title-menu-items"
        popover="auto"
        onToggle={(event) => {
          typeahead.current.text = "";
          const menu = event.currentTarget;
          const button = trigger.current;
          const showing = menu.matches(":popover-open");
          setOpen(showing);
          if (!showing || !button) {
            menu.removeAttribute("data-positioned");
            return;
          }
          positionPicker(button, menu);
          if (!document.documentElement.hasAttribute("data-pointer-input"))
            menu.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
        }}
        onKeyDown={navigate}
      >
        {choice("", "Manual tiles")}
        {sets.map((set) => (
          <Fieldset key={set.id} className="artwork-terrain-group">
            <legend>{groupName(set)}</legend>
            {set.colors.map((name, index) => choice(`${set.id}/${index + 1}`, name))}
          </Fieldset>
        ))}
      </Fieldset>
    </div>
  );
}
