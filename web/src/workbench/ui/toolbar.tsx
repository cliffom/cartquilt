import { useLayoutEffect, useRef, type ReactNode } from "react";

// Button commands only. A nested popover owns its own entry point and keys.
function commands(bar: HTMLElement) {
  return Array.from(bar.querySelectorAll<HTMLButtonElement>("button:enabled")).filter(
    (button) =>
      button.closest('[role="toolbar"], [popover]') === bar &&
      !bar.contains(button.closest("[hidden],[inert]")),
  );
}

// The popover can still be open after a click on its padding blurred the
// button. Close it even when the document body owns focus during suspension.
export function suspendToolbarPopover(root: HTMLElement | null) {
  const popover = root?.querySelector<HTMLElement>('[role="toolbar"] [popover]:popover-open');
  if (!popover) return;
  const bar = popover.parentElement?.closest('[role="toolbar"]');
  const trigger = Array.from(
    bar?.querySelectorAll<HTMLButtonElement>("button[popovertarget]") ?? [],
  ).find((button) => button.popoverTargetElement === popover);
  popover.hidePopover();
  return trigger;
}

function setEntry(bar: HTMLElement, button: HTMLButtonElement, active: boolean) {
  button.tabIndex = active ? 0 : -1;
  // Native focus runs synchronously as the popover opens, before the next key.
  if (bar.parentElement?.hasAttribute("popover")) button.toggleAttribute("autofocus", active);
}

export function Toolbar({
  label,
  className,
  children,
  vertical = false,
  inert,
}: {
  label: string;
  className?: string;
  children: ReactNode;
  vertical?: boolean;
  inert?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const entry = useRef<HTMLButtonElement | undefined>(undefined);
  const focused = useRef<HTMLButtonElement | undefined>(undefined);
  const position = useRef(0);

  useLayoutEffect(() => {
    const bar = root.current;
    if (!bar) return;
    function sync() {
      if (!bar) return;
      const buttons = commands(bar);
      const previous = entry.current;
      const command = focused.current?.dataset.toolbarCommand;
      const current =
        previous && buttons.includes(previous)
          ? previous
          : previous
            ? (command && buttons.find((button) => button.dataset.toolbarCommand === command)) ||
              buttons[Math.min(position.current, buttons.length - 1)]
            : (buttons.find((button) => button.getAttribute("aria-disabled") !== "true") ??
              buttons[0]);
      entry.current = current;
      if (current) position.current = buttons.indexOf(current);
      for (const button of buttons) setEntry(bar, button, button === current);

      // Replacing the overflow launcher or a focused command can leave focus on body.
      const lost = focused.current;
      if (
        lost &&
        (!lost.isConnected || lost.matches(":disabled") || lost.closest("[inert],[hidden]"))
      ) {
        focused.current = undefined;
        if (document.activeElement === document.body || document.activeElement === lost)
          current?.focus({ preventScroll: true });
      }
    }
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(bar, {
      subtree: true,
      childList: true,
      attributeFilter: ["disabled", "hidden", "inert"],
    });
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={root}
      role="toolbar"
      aria-label={label}
      className={className}
      inert={inert}
      aria-orientation={vertical ? "vertical" : "horizontal"}
      onFocusCapture={(event) => {
        const button: EventTarget = event.target;
        if (!(button instanceof HTMLButtonElement)) return;
        focused.current = button;
        const bar = event.currentTarget;
        if (button.closest('[role="toolbar"], [popover]') !== bar) return;
        if (entry.current) setEntry(bar, entry.current, false);
        entry.current = button;
        position.current = commands(bar).indexOf(button);
        setEntry(bar, button, true);
      }}
      onBlurCapture={(event) => {
        const button: EventTarget = event.target;
        if (!(button instanceof HTMLButtonElement)) return;
        // Native popovers light-dismiss on pointer input, but can otherwise
        // stay open and keep owning shortcuts after Tab leaves the commands.
        const next = event.relatedTarget;
        const popover = event.currentTarget.querySelector<HTMLElement>("[popover]:popover-open");
        if (
          popover &&
          next instanceof Element &&
          !popover.contains(next) &&
          !(next instanceof HTMLButtonElement && next.popoverTargetElement === popover)
        )
          popover.hidePopover();

        // A removal may fire blur before the node leaves the tree.
        queueMicrotask(() => {
          if (
            focused.current === button &&
            button.isConnected &&
            !button.matches(":disabled") &&
            !button.closest("[hidden],[inert]") &&
            document.activeElement !== button
          )
            focused.current = undefined;
        });
      }}
      onKeyDown={(event) => {
        const button: EventTarget = event.target;
        if (
          !(button instanceof HTMLButtonElement) ||
          button.closest('[role="toolbar"], [popover]') !== event.currentTarget ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing
        )
          return;
        const key = event.key;
        if (event.repeat && (key === "Enter" || key === " ")) {
          event.preventDefault();
          return;
        }
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const previous = vertical ? "ArrowUp" : "ArrowLeft";
        const next = vertical ? "ArrowDown" : "ArrowRight";
        if (![previous, next, "Home", "End"].includes(key)) return;
        event.preventDefault();
        const buttons = commands(event.currentTarget);
        const count = buttons.length;
        const index = buttons.indexOf(button);
        const to =
          key === "Home"
            ? 0
            : key === "End"
              ? count - 1
              : (index + (key === previous ? -1 : 1) + count) % count;
        buttons[to]?.focus();
      }}
    >
      {children}
    </div>
  );
}
