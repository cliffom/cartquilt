import { Check, ChevronDown } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "./controls.js";
import { Field, Fieldset, Select } from "./fields.js";
import { positionChoicePopover } from "./use-choice-popover.js";

export function GroupedChoice({
  groups,
  label,
  empty,
  value,
  name,
  disabled,
  choose,
}: {
  label: string;
  empty: string;
  groups: readonly { id: string; label: string; items: readonly { id: string; name: string }[] }[];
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
    const reposition = () => positionChoicePopover(button, menu);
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

  if (typeof HTMLElement.prototype.showPopover !== "function") {
    return (
      <Field label={label}>
        <Select
          value={value}
          disabled={disabled}
          onChange={(event) => choose(event.currentTarget.value)}
        >
          <option value="">{empty}</option>
          {groups.map((group) => (
            <optgroup key={group.id} label={group.label}>
              {group.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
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
      <span id={`${id}-label`}>{label}</span>
      <Button
        ref={trigger}
        className="artwork-terrain-trigger"
        aria-labelledby={`${id}-label ${id}-value`}
        popoverTarget={id}
        disabled={disabled}
      >
        <span id={`${id}-value`}>{name ?? empty}</span>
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
          positionChoicePopover(button, menu);
          if (!document.documentElement.hasAttribute("data-pointer-input"))
            menu.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
        }}
        onKeyDown={navigate}
      >
        {choice("", empty)}
        {groups.map((group) => (
          <Fieldset key={group.id} className="artwork-terrain-group">
            <legend>{group.label}</legend>
            {group.items.map((item) => choice(item.id, item.name))}
          </Fieldset>
        ))}
      </Fieldset>
    </div>
  );
}
