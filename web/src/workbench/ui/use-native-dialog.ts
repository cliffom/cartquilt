import { useLayoutEffect, useRef, type RefObject, type SyntheticEvent } from "react";

/** Mount with the form. Native modality owns focus containment and Escape. */
export function useNativeDialog(
  dismiss: () => void,
  pending = false,
  initialFocus?: RefObject<HTMLElement | null>,
) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    initialFocus?.current?.focus();
    return () => dialog?.close();
  }, [initialFocus]);

  function close() {
    if (!ref.current?.open) return;
    ref.current.close();
    dismiss();
  }
  function cancel() {
    if (!pending) close();
  }
  function onCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }
  return { dialogProps: { ref, onCancel }, close, cancel };
}
