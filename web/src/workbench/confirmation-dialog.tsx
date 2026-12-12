import { Trash2 } from "lucide-react";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { ActionButton, WorkbenchDialog, DialogActions } from "./ui/controls.js";
import { useId, useRef } from "react";

export function ConfirmationDialog({
  title,
  message,
  action,
  close,
  confirm,
}: {
  title: string;
  message: string;
  action: string;
  close: () => void;
  confirm: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();

  const cancelButton = useRef<HTMLButtonElement>(null);
  const { dialogProps, cancel } = useNativeDialog(close, { initialFocus: cancelButton });

  return (
    <WorkbenchDialog
      {...dialogProps}
      className="world-dialog"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
    >
      <h2 id={titleId}>{title}</h2>
      <p className="world-confirmation-message" id={descriptionId}>
        {message}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          cancel();
          confirm();
        }}
      >
        <DialogActions>
          <ActionButton type="button" ref={cancelButton} onClick={cancel}>
            Cancel
          </ActionButton>
          <ActionButton
            variant="danger"
            type="submit"
            icon={<Trash2 size={14} aria-hidden="true" />}
          >
            {action}
          </ActionButton>
        </DialogActions>
      </form>
    </WorkbenchDialog>
  );
}
