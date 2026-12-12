import { Check, ChevronDown } from "lucide-react";
import { useId, type ReactNode, type RefObject } from "react";
import { Button } from "./controls.js";
import { Choice } from "./fields.js";
import { useChoicePopover } from "./use-choice-popover.js";

export function PopoverChoice({
  label,
  menuLabel,
  hideLabel,
  items,
  value,
  placeholder = "",
  disabled,
  reselect = false,
  change,
  controlRef,
}: {
  label: string;
  menuLabel: string;
  hideLabel?: boolean;
  items: readonly { id: string; name: string; icon?: ReactNode }[];
  value: string;
  placeholder?: string;
  disabled: boolean;
  reselect?: boolean;
  change: (id: string) => void;
  controlRef?: RefObject<HTMLButtonElement | HTMLSelectElement | null>;
}) {
  const description = useId();
  const selected = items.findIndex(({ id }) => id === value);
  const current = items[selected];
  function choose(id: string) {
    if (reselect || id !== current?.id) change(id);
  }
  const { dismiss, triggerProps, menuProps } = useChoicePopover({
    selected,
    alignToTrigger: true,
    chooseFromTrigger: (index) => choose(items[index].id),
  });

  if (typeof HTMLElement.prototype.showPopover !== "function") {
    return (
      <Choice
        ref={(control) => {
          if (controlRef) controlRef.current = control;
        }}
        label={label}
        hideLabel={hideLabel}
        items={items.filter(({ id }) => id !== "")}
        value={current?.id ?? ""}
        empty={items.find(({ id }) => id === "")?.name ?? placeholder}
        disabled={disabled}
        change={change}
      />
    );
  }
  return (
    <div className="ui-field">
      {!hideLabel && <span>{label}</span>}
      <Button
        {...triggerProps}
        ref={(control) => {
          triggerProps.ref.current = control;
          if (controlRef) controlRef.current = control;
        }}
        className="artwork-terrain-trigger artwork-choice-trigger"
        aria-label={label}
        aria-describedby={description}
        data-choice-value={current?.id ?? ""}
        disabled={disabled}
      >
        <span className="artwork-choice-content">
          {current?.icon}
          <span id={description}>{current?.name ?? placeholder}</span>
        </span>
        <ChevronDown size={13} aria-hidden="true" />
      </Button>
      <div
        {...menuProps}
        className="artwork-terrain-picker artwork-choice-menu world-title-menu-items"
        role="menu"
        aria-label={menuLabel}
        onFocus={(event) => event.target.scrollIntoView({ block: "nearest" })}
      >
        {items.map(({ id, name, icon }) => (
          <Button
            key={id}
            role="menuitemradio"
            tabIndex={-1}
            aria-checked={id === current?.id}
            data-choice-value={id}
            disabled={disabled}
            onClick={() => {
              dismiss();
              choose(id);
            }}
          >
            <span className="artwork-choice-content">
              {icon}
              <span>{name}</span>
            </span>
            {id === current?.id && <Check size={13} aria-hidden="true" />}
          </Button>
        ))}
        {items.length === 0 && <p>{placeholder}</p>}
      </div>
    </div>
  );
}
