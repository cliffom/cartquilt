import { ChevronRight, Move, Pencil, Trash2 } from "lucide-react";
import type { KeyboardEvent, MouseEvent } from "react";
import { ContextMenu, isContextMenuKey } from "./ui/context-menu.js";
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
      <button
        key={id}
        type="button"
        role={contextual ? "menuitem" : undefined}
        tabIndex={contextual ? -1 : 0}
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
  return (
    <ContextMenu target={target} label="Scene actions" close={close}>
      <SceneActionItems contextual choose={choose} />
    </ContextMenu>
  );
}
