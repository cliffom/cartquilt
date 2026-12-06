import {
  ClipboardPaste,
  Copy,
  Eraser,
  Info,
  MapPinPlus,
  Move,
  Pipette,
  Scissors,
} from "lucide-react";
import type { CollisionOverrideBrush } from "../blockout-paint.js";
import type { Point } from "../model.js";
import { overrideBrushes, overrideLabels } from "./collision-override-picker.js";
import { ContextMenuGroup, ContextMenuItem } from "./ui/context-menu.js";

const edits = [
  { id: "copy", label: "Copy", Icon: Copy },
  { id: "cut", label: "Cut", Icon: Scissors },
  { id: "paste", label: "Paste here", Icon: ClipboardPaste },
  { id: "move", label: "Move", Icon: Move },
  { id: "clear", label: "Erase", Icon: Eraser },
] as const;
type TileMenuEdit = (typeof edits)[number]["id"];

export function SceneTileMenu({
  point,
  blockout,
  showCellInfo,
  disabledReason,
  edit,
  sample,
  collision,
  addMarker,
}: {
  point: Point;
  blockout: boolean;
  showCellInfo: () => void;
  disabledReason: (command: TileMenuEdit) => string | undefined;
  edit: (command: TileMenuEdit) => void;
  sample?: () => void;
  collision?: {
    current?: CollisionOverrideBrush;
    apply: (brush: CollisionOverrideBrush) => void;
    disabled: boolean;
  };
  addMarker?: () => void;
}) {
  return (
    <>
      <ContextMenuGroup label={`Tile (${point.x}, ${point.y})`}>
        {blockout && (
          <ContextMenuItem choose={showCellInfo}>
            <Info size={14} aria-hidden="true" /> Show cell info
          </ContextMenuItem>
        )}
        {edits.map(({ id, label, Icon }) => (
          <ContextMenuItem key={id} disabledReason={disabledReason(id)} choose={() => edit(id)}>
            <Icon size={14} aria-hidden="true" /> {label}
          </ContextMenuItem>
        ))}
        <ContextMenuItem choose={() => sample?.()} disabled={!sample}>
          <Pipette size={14} aria-hidden="true" />{" "}
          {blockout ? "Sample terrain" : "Sample artwork tile"}
        </ContextMenuItem>
      </ContextMenuGroup>
      {collision && (
        <ContextMenuGroup label="Collision override">
          {overrideBrushes.map((brush) => (
            <ContextMenuItem
              key={brush}
              disabled={collision.disabled || (collision.current ?? "clear") === brush}
              choose={() => collision.apply(brush)}
            >
              <span className="override-tile" data-brush={brush} aria-hidden="true" />{" "}
              {overrideLabels[brush]}
            </ContextMenuItem>
          ))}
        </ContextMenuGroup>
      )}
      {blockout && (
        <ContextMenuGroup label="Markers and guides">
          <ContextMenuItem disabled={!addMarker} choose={() => addMarker?.()}>
            <MapPinPlus size={14} aria-hidden="true" /> Add marker or guide…
          </ContextMenuItem>
        </ContextMenuGroup>
      )}
    </>
  );
}
