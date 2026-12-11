import { useLayoutEffect, useRef, type RefObject } from "react";

/** Attach the returned ref to the button that opens this dialog. */
export function useDialogTrigger<T extends HTMLElement = HTMLButtonElement>(
  open: boolean,
  fallback?: RefObject<T | null>,
) {
  const trigger = useRef<T>(null);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (wasOpen.current && !open) {
      const target = trigger.current?.isConnected ? trigger.current : fallback?.current;
      target?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open, fallback]);
  return trigger;
}
