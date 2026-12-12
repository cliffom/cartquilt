import { Toolbar } from "./ui/toolbar.js";
import { ClipboardPaste, Copy, CopyPlus, Ellipsis, Scissors, Trash2 } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";
import type { SelectionCommand } from "../selection-command.js";
import { TooltipButton } from "./tooltip-button.js";
import { Fieldset } from "./ui/fields.js";

const selectionActions = [
  { id: "copy", name: "Copy", shortcut: "Ctrl/⌘+C", Icon: Copy },
  { id: "cut", name: "Cut", shortcut: "Ctrl/⌘+X", Icon: Scissors },
  { id: "duplicate", name: "Duplicate", shortcut: "Ctrl/⌘+D", Icon: CopyPlus },
  { id: "paste", name: "Paste", shortcut: "Ctrl/⌘+V", Icon: ClipboardPaste },
  { id: "clear", name: "Clear", shortcut: "Delete", Icon: Trash2 },
] as const;

export function SceneSelectionToolbar({
  compact,
  options,
  disabledReason,
  dispatch,
}: {
  compact: boolean;
  options?: ReactNode;
  disabledReason: (command: SelectionCommand) => string | undefined;
  dispatch: (command: SelectionCommand) => void;
}) {
  const menuId = useId();
  const menu = useRef<HTMLFieldSetElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const actions = selectionActions.map(({ id, name, shortcut, Icon }) => (
    <TooltipButton
      key={id}
      label={name}
      tooltip={`${name} (${shortcut})`}
      disabledReason={disabledReason(id)}
      onClick={() => {
        if (compact) {
          menu.current?.hidePopover();
          trigger.current?.focus({ preventScroll: true });
        }
        dispatch(id);
      }}
    >
      <Icon size={16} aria-hidden="true" />
      {compact && <span>{name}</span>}
    </TooltipButton>
  ));

  if (!compact) {
    return (
      <>
        {options}
        <Fieldset
          className="scene-paint-tools scene-selection-actions"
          aria-label="Selection actions"
        >
          {actions}
        </Fieldset>
      </>
    );
  }

  return (
    <>
      <div className="scene-selection-trigger">
        <TooltipButton ref={trigger} label="Selection options" popoverTarget={menuId}>
          <Ellipsis size={16} aria-hidden="true" />
        </TooltipButton>
      </div>
      <Fieldset
        ref={menu}
        id={menuId}
        className="world-title-menu-items scene-selection-menu"
        popover="auto"
        onToggle={(event) => {
          if (event.newState === "open" && document.activeElement === trigger.current)
            menu.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
        }}
        aria-label="Selection actions"
      >
        <Toolbar label="Selection commands" vertical>
          {options}
          {actions}
        </Toolbar>
      </Fieldset>
    </>
  );
}
