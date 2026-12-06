import { useLayoutEffect, useRef } from "react";

/** Attach the returned ref to the button that opens this dialog. */
export function useDialogTrigger<T extends HTMLElement = HTMLButtonElement>(open: boolean) {
  const trigger = useRef<T>(null);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (wasOpen.current && !open) trigger.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);
  return trigger;
}
