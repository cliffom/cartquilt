import { Check } from "lucide-react";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type ReactNode,
} from "react";
import { setKeyboardFocus } from "../focus-input.js";
import { ActionButton } from "./controls.js";
import { Field, Fieldset, Input } from "./fields.js";

type Item = { id: string; label: string; hint?: string };

// Keep native commands (including each button's context menu), not listbox options.
export function CommandSearch({
  label,
  searchable,
  focusSearch,
  current,
  matches,
  open,
  select,
  cancel,
  itemProps,
  icon,
  disabled,
}: {
  label: string;
  searchable: boolean;
  focusSearch?: boolean;
  current?: string;
  matches: (query: string) => Item[];
  open: (id: string) => void;
  select?: (id: string) => void;
  cancel?: () => void;
  itemProps?: (id: string) => ComponentPropsWithRef<"button">;
  icon?: ReactNode;
  disabled?: boolean;
}) {
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  const status = useId();
  const query = searchable ? text : "";
  const results = matches(query);
  useLayoutEffect(() => {
    if (focusSearch) field.current?.focus();
  }, [focusSearch]);
  // Enter acts on the first match even after the author scrolled to the end.
  useLayoutEffect(() => {
    if (field.current?.value === query && field.current === document.activeElement)
      list.current?.firstElementChild?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [query]);
  return (
    <Fieldset
      className="ui-command-search"
      aria-label={label}
      disabled={disabled}
      onFocus={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          previous.current =
            event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
      }}
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        )
          return;
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if (event.repeat) return;
          setText("");
          if (cancel) cancel();
          else if (previous.current?.isConnected) previous.current.focus();
          else field.current?.focus();
          return;
        }
        if (!searchable) return;
        const input = event.target === field.current;
        if (event.key === "Enter") {
          event.preventDefault();
          if (event.repeat || disabled) return;
          const id = input ? results[0]?.id : (event.target as HTMLElement).dataset.command;
          if (id) open(id);
          return;
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const buttons = Array.from(
          event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-command]"),
        );
        const index = buttons.indexOf(event.target as HTMLButtonElement);
        const target =
          event.key === "ArrowDown"
            ? buttons[index + 1]
            : input
              ? buttons.at(-1)
              : buttons[index - 1];
        setKeyboardFocus(true);
        (target ?? field.current)?.focus();
      }}
    >
      {searchable && (
        <div className="ui-command-filter">
          <Field label={`Search ${label.toLocaleLowerCase()}`} hideLabel>
            <Input
              ref={field}
              type="search"
              placeholder={`Find ${label.toLocaleLowerCase()}`}
              value={query}
              aria-describedby={status}
              onChange={(event) => setText(event.currentTarget.value)}
            />
          </Field>
          <div role="status" id={status} aria-atomic="true">
            {results.length
              ? query.trim() && `${results.length} found · Enter opens first`
              : "No matches. Try a name or ID."}
          </div>
        </div>
      )}
      <div className="ui-command-results" ref={list}>
        {results.map(({ id, label, hint }) => (
          <ActionButton
            key={id}
            variant="plain"
            fullWidth
            title={label}
            data-command={id}
            icon={icon}
            {...itemProps?.(id)}
            aria-current={!select && id === current ? "true" : undefined}
            aria-pressed={select ? id === current : undefined}
            onClick={() => (select ?? open)(id)}
            onDoubleClick={select ? () => open(id) : undefined}
          >
            {label}
            {hint && <small>{hint}</small>}
            {!select && id === current && <Check size={15} aria-hidden="true" />}
          </ActionButton>
        ))}
      </div>
    </Fieldset>
  );
}
