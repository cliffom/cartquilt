import { Button } from "./controls.js";
import { Fieldset } from "./fields.js";
import { ChevronRight } from "lucide-react";
import {
  createContext,
  useContext,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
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
  ...props
}: Pick<
  ComponentPropsWithoutRef<"button">,
  "aria-controls" | "aria-expanded" | "aria-haspopup" | "onKeyDown" | "onPointerEnter"
> & {
  children: ReactNode;
  choose: NonNullable<ComponentPropsWithoutRef<"button">["onClick"]>;
  disabled?: boolean;
  disabledReason?: string;
}) {
  return (
    <Button
      {...props}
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

type MenuLevel = { id: string; opener: HTMLButtonElement; focus: boolean };
const SubmenuContext = createContext<{
  levels: readonly MenuLevel[];
  host: HTMLDivElement | null;
  open: (level: MenuLevel) => void;
  schedule: (action: () => void) => void;
  cancelHover: () => void;
} | null>(null);

function menuPanel(element: Element | null) {
  return element?.closest<HTMLElement>("[data-menu-depth]");
}

function menuDepth(element: Element | null) {
  return Number(menuPanel(element)?.dataset.menuDepth ?? 0);
}

function menuActions(element: HTMLElement) {
  return Array.from(element.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:enabled'));
}

function clampMenuPosition(position: number, menuSize: number, windowSize: number) {
  return Math.max(0, Math.min(position, windowSize - menuSize));
}

function ContextMenuFlyout({
  level,
  depth,
  label,
  children,
  cancelHover,
}: {
  level: MenuLevel;
  depth: number;
  label: string;
  children: ReactNode;
  cancelHover: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const { opener, id } = level;
  useLayoutEffect(() => {
    const element = panel.current;
    const parent = menuPanel(opener);
    if (!element || !parent) return;
    function position() {
      if (!element || !parent) return;
      const { left, right } = parent.getBoundingClientRect();
      const { top } = opener.getBoundingClientRect();
      element.style.maxWidth = "";
      const preferredWidth = element.getBoundingClientRect().width;
      const rightRoom = innerWidth - right;
      const opensLeft = rightRoom < preferredWidth && left > rightRoom;
      element.style.maxWidth = `${opensLeft ? left : rightRoom}px`;
      const { width, height } = element.getBoundingClientRect();
      element.style.left = `${opensLeft ? left - width : right}px`;
      element.style.top = `${clampMenuPosition(top, height, innerHeight)}px`;
    }
    position();
    const resize = new ResizeObserver(position);
    resize.observe(element);
    parent.addEventListener("scroll", position);
    return () => {
      resize.disconnect();
      parent.removeEventListener("scroll", position);
    };
  }, [opener]);
  useLayoutEffect(() => {
    const element = panel.current;
    if (level.focus && element) (menuActions(element)[0] ?? element).focus();
  }, [level]);
  return (
    <div
      ref={panel}
      id={id}
      role="menu"
      tabIndex={-1}
      aria-label={label}
      className="world-title-menu-items world-context-menu context-menu-flyout"
      data-menu-depth={depth}
      style={{ zIndex: depth }}
      onPointerEnter={cancelHover}
    >
      {children}
    </div>
  );
}

export function ContextMenuSubmenu({
  label,
  icon,
  disabled,
  children,
}: {
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const navigation = useContext(SubmenuContext);
  if (!navigation) throw Error("A submenu requires a context menu.");
  const { levels, host, open, schedule, cancelHover } = navigation;
  const depth = levels.findIndex((level) => level.id === id);
  const level = levels[depth];
  return (
    <>
      <ContextMenuItem
        aria-haspopup="menu"
        aria-expanded={!!level}
        aria-controls={level ? id : undefined}
        disabled={disabled}
        choose={(event) => open({ id, opener: event.currentTarget, focus: true })}
        onPointerEnter={(event) => {
          if (disabled || event.pointerType === "touch") return;
          const opener = event.currentTarget;
          if (level) cancelHover();
          else schedule(() => open({ id, opener, focus: false }));
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowRight") return;
          event.preventDefault();
          open({ id, opener: event.currentTarget, focus: true });
        }}
      >
        {icon} {label}{" "}
        <ChevronRight className="context-submenu-chevron" size={14} aria-hidden="true" />
      </ContextMenuItem>
      {level &&
        host &&
        createPortal(
          <ContextMenuFlyout
            level={level}
            depth={depth + 1}
            label={label}
            cancelHover={cancelHover}
          >
            {children}
          </ContextMenuFlyout>,
          host,
        )}
    </>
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
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [levels, setLevels] = useState<MenuLevel[]>([]);
  const [previousTarget, setPreviousTarget] = useState(target);
  const hoverTimer = useRef<number>(undefined);
  if (previousTarget !== target) {
    setPreviousTarget(target);
    setLevels([]);
  }
  function cancelHover() {
    window.clearTimeout(hoverTimer.current);
  }
  function schedule(action: () => void) {
    cancelHover();
    // Give the pointer time to travel diagonally across neighboring rows.
    hoverTimer.current = window.setTimeout(action, 180);
  }
  function open(level: MenuLevel) {
    cancelHover();
    const depth = menuDepth(level.opener);
    if (!level.focus && menuDepth(document.activeElement) > depth) {
      level.opener.focus({ preventScroll: true });
    }
    setLevels((previous) => [...previous.slice(0, depth), level]);
  }
  function back(depth: number) {
    cancelHover();
    levels[depth - 1]?.opener.focus({ preventScroll: true });
    setLevels(levels.slice(0, depth - 1));
  }
  const dismiss = useEffectEvent(close);
  useLayoutEffect(() => {
    if (!host) return;
    host.showPopover();
    // WebKit releases the secondary button after contextmenu. Dismiss on the
    // next outside press so releasing the opening click keeps the menu open.
    const outside = (event: Event) => {
      if (!event.composedPath().includes(host)) dismiss();
    };
    const onWindowChange = () => dismiss();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    window.addEventListener("blur", onWindowChange);
    window.addEventListener("resize", onWindowChange);
    return () => {
      window.clearTimeout(hoverTimer.current);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      window.removeEventListener("blur", onWindowChange);
      window.removeEventListener("resize", onWindowChange);
    };
  }, [host]);
  useLayoutEffect(() => {
    const element = menu.current;
    if (!host || !element) return;
    window.clearTimeout(hoverTimer.current);
    const [first] = menuActions(element);
    if (!first) {
      dismiss();
      return;
    }
    const { width, height } = element.getBoundingClientRect();
    element.style.left = `${clampMenuPosition(target.point.x, width, innerWidth)}px`;
    element.style.top = `${clampMenuPosition(target.point.y, height, innerHeight)}px`;
    element.scrollTop = 0;
    first.focus({ preventScroll: true });
  }, [host, target]);
  return (
    <SubmenuContext.Provider value={{ levels, host, open, schedule, cancelHover }}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: The host delegates events from its menus and menu items. */}
      <div
        ref={setHost}
        popover="manual"
        className="context-menu-host"
        onPointerLeave={cancelHover}
        onPointerOver={(event) => {
          if (event.pointerType === "touch" || !(event.target instanceof Element)) return;
          const item = event.target.closest<HTMLButtonElement>('button[role="menuitem"]');
          if (!item) {
            cancelHover();
            return;
          }
          if (
            item.getAttribute("aria-haspopup") === "menu" ||
            (event.relatedTarget instanceof Node && item.contains(event.relatedTarget))
          )
            return;
          const depth = menuDepth(item);
          schedule(() => {
            if (menuDepth(document.activeElement) > depth) {
              const focusTarget = item.disabled ? levels[depth]?.opener : item;
              focusTarget?.focus({ preventScroll: true });
            }
            setLevels((previous) =>
              previous.length > depth ? previous.slice(0, depth) : previous,
            );
          });
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.defaultPrevented) return;
          const panel = menuPanel(document.activeElement);
          if (!panel) return;
          cancelHover();
          const depth = menuDepth(panel);
          if (event.key === "Escape" && levels.length) {
            event.preventDefault();
            back(levels.length);
            return;
          }
          if (depth && event.key === "ArrowLeft") {
            event.preventDefault();
            back(depth);
            return;
          }
          if (event.key === "Escape" || event.key === "Tab") {
            if (event.key === "Escape") event.preventDefault();
            target.trigger.focus({ preventScroll: true });
            close();
            return;
          }
          const items = menuActions(panel);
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
          const nextItem = items[next];
          if (levels[depth] && levels[depth].opener !== nextItem) {
            setLevels(levels.slice(0, depth));
          }
          nextItem?.focus();
        }}
      >
        <div
          ref={menu}
          role="menu"
          aria-label={label}
          data-menu-depth="0"
          className="world-title-menu-items world-context-menu"
        >
          {children}
        </div>
      </div>
    </SubmenuContext.Provider>
  );
}
