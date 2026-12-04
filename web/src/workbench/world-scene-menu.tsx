import { ChevronRight, Move, Pencil, Trash2 } from "lucide-react";
import {
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import type { Point } from "../model.js";

const actions = [
  { id: "open", text: "Open scene", Icon: ChevronRight },
  { id: "rename", text: "Rename scene", Icon: Pencil },
  { id: "move", text: "Move on map", Icon: Move },
  { id: "delete", text: "Delete scene", Icon: Trash2 },
] as const;
export type SceneAction = (typeof actions)[number]["id"];
export type SceneMenuTarget = { id: string; trigger: HTMLButtonElement; point: Point };
export type ShowSceneMenu = (target: SceneMenuTarget) => void;

export function sceneMenuTrigger(id: string, show: ShowSceneMenu) {
  return {
    "aria-haspopup": "menu" as const,
    onContextMenu(event: MouseEvent<HTMLButtonElement>) {
      event.preventDefault();
      show({ id, trigger: event.currentTarget, point: { x: event.clientX, y: event.clientY } });
    },
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
      event.preventDefault();
      const { left, bottom } = event.currentTarget.getBoundingClientRect();
      show({ id, trigger: event.currentTarget, point: { x: left, y: bottom } });
    },
  };
}

export function SceneActionItems({
  contextual,
  choose,
}: {
  contextual?: boolean;
  choose: (action: SceneAction, trigger: HTMLButtonElement) => void;
}) {
  return actions.map(({ id, text, Icon }) => {
    if (id === "open" && !contextual) return null; // The inspector has a separate Open button.
    return (
      <button
        key={id}
        type="button"
        role={contextual ? "menuitem" : undefined}
        tabIndex={contextual ? -1 : undefined}
        aria-label={text}
        className={id === "delete" ? "world-danger" : undefined}
        onClick={(event) => choose(id, event.currentTarget)}
      >
        <Icon size={14} aria-hidden="true" /> {id === "rename" && !contextual ? "Rename" : text}
      </button>
    );
  });
}

export function SceneContextMenu({
  target,
  close,
  choose,
}: {
  target: SceneMenuTarget;
  close: () => void;
  choose: (action: SceneAction) => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const dismiss = useEffectEvent(close);
  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    element.showPopover();
    const { width, height } = element.getBoundingClientRect();
    element.style.left = `${Math.max(0, Math.min(target.point.x, innerWidth - width))}px`;
    element.style.top = `${Math.max(0, Math.min(target.point.y, innerHeight - height))}px`;
    element.querySelector("button")?.focus({ preventScroll: true });
    // WebKit releases the secondary button after contextmenu. Dismiss on the
    // next outside press so releasing the opening click keeps the menu open.
    const outside = (event: PointerEvent) => {
      if (!event.composedPath().includes(element)) dismiss();
    };
    const onWindowChange = () => dismiss();
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("blur", onWindowChange);
    window.addEventListener("resize", onWindowChange);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("blur", onWindowChange);
      window.removeEventListener("resize", onWindowChange);
    };
  }, [target]);
  return (
    <div
      ref={menu}
      popover="manual"
      role="menu"
      aria-label="Scene actions"
      className="world-title-menu-items world-context-menu"
      onKeyDown={(event) => {
        if (event.key === "Escape" || event.key === "Tab") {
          if (event.key === "Escape") event.preventDefault();
          target.trigger.focus({ preventScroll: true });
          close();
          return;
        }
        const items = Array.from(event.currentTarget.querySelectorAll("button"));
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
      <SceneActionItems contextual choose={choose} />
    </div>
  );
}
