import { useLayoutEffect, useRef, type RefObject, type SyntheticEvent } from "react";

/** Mount with the form. Native modality owns focus containment and Escape. */
export function useNativeDialog(
  dismiss: () => void,
  {
    pending = false,
    initialFocus,
    requestCancel,
  }: {
    pending?: boolean;
    initialFocus?: RefObject<HTMLElement | null>;
    requestCancel?: () => void;
  } = {},
) {
  const ref = useRef<HTMLDialogElement>(null);
  const dismissed = useRef(false);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    initialFocus?.current?.focus();
    return () => dialog?.close();
  }, [initialFocus]);

  function close() {
    // A narrow Scene desk closes the surface while the form stays mounted.
    if (!ref.current || dismissed.current) return;
    dismissed.current = true;
    ref.current.close();
    dismiss();
  }
  function cancel() {
    if (!pending) (requestCancel ?? close)();
  }
  function onCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }
  return { dialogProps: { ref, onCancel }, close, cancel };
}
