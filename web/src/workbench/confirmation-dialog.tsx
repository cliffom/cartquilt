import { ActionButton } from "./ui/controls.js";
import { useEffect, useId, useRef } from "react";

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
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function dismiss() {
    dialog.current?.close();
    close();
  }

  return (
    <dialog
      ref={dialog}
      className="modal world-dialog world-styled-dialog"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <p className="world-confirmation-message" id={descriptionId}>
        {message}
      </p>
      <form
        className="world-actions"
        onSubmit={(event) => {
          event.preventDefault();
          dismiss();
          confirm();
        }}
      >
        <ActionButton type="button" onClick={dismiss}>
          Cancel
        </ActionButton>
        <ActionButton variant="danger" type="submit">
          {action}
        </ActionButton>
      </form>
    </dialog>
  );
}
