import { ActionButton } from "./ui/controls.js";
import { SceneListAction } from "../desktop-bindings/cartquilt/cmd/cartquilt/desktop/models.js";
import { ChevronRight, Move, Pencil, Trash2 } from "lucide-react";
import type { KeyboardEvent, MouseEvent } from "react";
import { ContextMenu, isContextMenuKey } from "./ui/context-menu.js";
import type { Point } from "../model.js";

const actions = [
  { id: "open", text: SceneListAction.OpenScene, Icon: ChevronRight },
  { id: "rename", text: SceneListAction.RenameScene, Icon: Pencil },
  { id: "move", text: SceneListAction.MoveScene, Icon: Move },
  { id: "delete", text: SceneListAction.DeleteScene, Icon: Trash2 },
] as const;
export type SceneAction = (typeof actions)[number]["id"];
export function sceneActionForChoice(choice: SceneListAction) {
  return actions.find(({ text }) => text === choice)?.id;
}
export type SceneMenuTarget = {
  id: string;
  trigger: HTMLButtonElement;
  point: Point;
  nativeInvocation?: string;
};
export type ShowSceneMenu = (target: SceneMenuTarget) => boolean;

export function sceneMenuTrigger(id: string, show: ShowSceneMenu, nativePointerMenu = false) {
  return {
    "aria-haspopup": "menu" as const,
    onContextMenu(event: MouseEvent<HTMLButtonElement>) {
      event.preventDefault();
      const trigger = event.currentTarget;
      const point = { x: event.clientX, y: event.clientY };
      if (nativePointerMenu) {
        const nativeInvocation = crypto.randomUUID();
        if (!show({ id, trigger, point, nativeInvocation })) {
          event.stopPropagation();
          return;
        }
        trigger.focus({ preventScroll: true });
        trigger.style.setProperty("--custom-contextmenu", "scene-list");
        trigger.style.setProperty("--custom-contextmenu-data", nativeInvocation);
      } else {
        show({ id, trigger, point });
      }
    },
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      if (!isContextMenuKey(event)) return;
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
      <ActionButton
        variant="plain"
        icon={<Icon size={14} aria-hidden="true" />}
        key={id}
        type="button"
        role={contextual ? "menuitem" : undefined}
        tabIndex={contextual ? -1 : 0}
        aria-label={text}
        className={id === "delete" ? "ui-menu-danger" : undefined}
        onClick={(event) => choose(id, event.currentTarget)}
      >
        {id === "rename" && !contextual ? "Rename" : text}
      </ActionButton>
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
  return (
    <ContextMenu target={target} label="Scene actions" close={close}>
      <SceneActionItems contextual choose={choose} />
    </ContextMenu>
  );
}
