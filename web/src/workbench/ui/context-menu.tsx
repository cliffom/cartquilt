import { Button } from "./controls.js";
import { Fieldset } from "./fields.js";
import { useEffectEvent, useLayoutEffect, useRef, type ReactNode } from "react";
import type { Point } from "../../model.js";

export type ContextMenuTarget = { trigger: HTMLElement; point: Point };

export function isContextMenuKey(event: { key: string; shiftKey: boolean }) {
  return event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
}

export function isMacControlClick(event: { button: number; ctrlKey: boolean }) {
  return event.button === 0 && event.ctrlKey && /Mac|iPhone|iPad/.test(navigator.platform);
}

export function ContextMenuGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Fieldset aria-label={label} className="context-menu-group">
      <div aria-hidden="true" className="context-menu-group-label">
        {label}
      </div>
      {children}
    </Fieldset>
  );
}

export function ContextMenuItem({
  children,
  choose,
  disabled,
  disabledReason,
}: {
  children: ReactNode;
  choose: () => void;
  disabled?: boolean;
  disabledReason?: string;
}) {
  return (
    <Button
      type="button"
      role="menuitem"
      tabIndex={-1}
      disabled={disabled || !!disabledReason}
      aria-description={disabledReason}
      title={disabledReason}
      onClick={choose}
    >
      {children}
    </Button>
  );
}

export function ContextMenu({
  target,
  label,
  close,
  children,
}: {
  target: ContextMenuTarget;
  label: string;
  close: () => void;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const dismiss = useEffectEvent(close);
  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    const firstAction = element.querySelector<HTMLButtonElement>("button:enabled");
    if (!firstAction) {
      dismiss();
      return;
    }
    element.showPopover();
    const { width, height } = element.getBoundingClientRect();
    element.style.left = `${Math.max(0, Math.min(target.point.x, innerWidth - width))}px`;
    element.style.top = `${Math.max(0, Math.min(target.point.y, innerHeight - height))}px`;
    firstAction.focus({ preventScroll: true });
    // WebKit releases the secondary button after contextmenu. Dismiss on the
    // next outside press so releasing the opening click keeps the menu open.
    const outside = (event: Event) => {
      if (!event.composedPath().includes(element)) dismiss();
    };
    const onWindowChange = () => dismiss();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    window.addEventListener("blur", onWindowChange);
    window.addEventListener("resize", onWindowChange);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      window.removeEventListener("blur", onWindowChange);
      window.removeEventListener("resize", onWindowChange);
    };
  }, [target]);
  return (
    <div
      ref={menu}
      popover="manual"
      role="menu"
      aria-label={label}
      className="world-title-menu-items world-context-menu"
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape" || event.key === "Tab") {
          if (event.key === "Escape") event.preventDefault();
          target.trigger.focus({ preventScroll: true });
          close();
          return;
        }
        const items = Array.from(
          event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"),
        );
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        let next: number;
        switch (event.key) {
          case "Home":
            next = 0;
            break;
          case "End":
            next = items.length - 1;
            break;
          case "ArrowDown":
            next = (index + 1) % items.length;
            break;
          case "ArrowUp":
            next = (index - 1 + items.length) % items.length;
            break;
          default:
            return;
        }
        event.preventDefault();
        items[next]?.focus();
      }}
    >
      {children}
    </div>
  );
}
