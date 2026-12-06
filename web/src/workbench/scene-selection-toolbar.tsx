import { ClipboardPaste, Copy, CopyPlus, Scissors, Trash2 } from "lucide-react";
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
  disabledReason,
  dispatch,
}: {
  disabledReason: (command: SelectionCommand) => string | undefined;
  dispatch: (command: SelectionCommand) => void;
}) {
  return (
    <Fieldset className="scene-paint-tools scene-selection-actions" aria-label="Selection actions">
      {selectionActions.map(({ id, name, shortcut, Icon }) => (
        <TooltipButton
          key={id}
          label={name}
          tooltip={`${name} (${shortcut})`}
          disabledReason={disabledReason(id)}
          onClick={() => dispatch(id)}
        >
          <Icon size={16} aria-hidden="true" />
        </TooltipButton>
      ))}
    </Fieldset>
  );
}
