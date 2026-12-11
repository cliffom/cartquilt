import {
  ClipboardPaste,
  Copy,
  Eraser,
  Info,
  MapPinPlus,
  Move,
  Pencil,
  Pipette,
  Scissors,
  Shield,
} from "lucide-react";
import type { CollisionOverrideBrush } from "../blockout-paint.js";
import { blockoutElementName, type Blockout } from "../blockout-model.js";
import type { Point } from "../model.js";
import { overrideBrushes, overrideLabels } from "./collision-override-picker.js";
import { ContextMenuGroup, ContextMenuItem, ContextMenuSubmenu } from "./ui/context-menu.js";

const edits = [
  { id: "copy", label: "Copy", Icon: Copy },
  { id: "cut", label: "Cut", Icon: Scissors },
  { id: "paste", label: "Paste here", Icon: ClipboardPaste },
  { id: "move", label: "Move", Icon: Move },
] as const;
type TileMenuEdit = (typeof edits)[number]["id"] | "clear";

export function SceneTileMenu({
  point,
  blockout,
  sprites,
  showCellInfo,
  disabledReason,
  edit,
  sample,
  collision,
  markers,
  editMarker,
  addMarker,
}: {
  point: Point;
  blockout: boolean;
  sprites?: boolean;
  showCellInfo: () => void;
  disabledReason: (command: TileMenuEdit) => string | undefined;
  edit: (command: TileMenuEdit) => void;
  sample?: () => void;
  collision?: {
    current?: CollisionOverrideBrush;
    apply: (brush: CollisionOverrideBrush) => void;
    disabled: boolean;
  };
  markers: Blockout["elements"];
  editMarker?: (id: string) => void;
  addMarker?: () => void;
}) {
  const paintActions = (
    <>
      {!sprites && (
        <ContextMenuItem choose={() => sample?.()} disabled={!sample}>
          <Pipette size={14} aria-hidden="true" />{" "}
          {blockout ? "Sample terrain" : "Sample artwork tile"}
        </ContextMenuItem>
      )}
      <ContextMenuItem choose={() => edit("clear")} disabledReason={disabledReason("clear")}>
        <Eraser size={14} aria-hidden="true" /> Erase
      </ContextMenuItem>
    </>
  );
  return (
    <ContextMenuGroup label={`Tile (${point.x}, ${point.y})`}>
      {blockout && (
        <ContextMenuItem choose={showCellInfo}>
          <Info size={14} aria-hidden="true" /> Cell info
        </ContextMenuItem>
      )}
      {edits.map(({ id, label, Icon }) => (
        <ContextMenuItem key={id} disabledReason={disabledReason(id)} choose={() => edit(id)}>
          <Icon size={14} aria-hidden="true" /> {label}
        </ContextMenuItem>
      ))}
      {blockout ? (
        <ContextMenuSubmenu label="Terrain" icon={<Pipette size={14} aria-hidden="true" />}>
          {paintActions}
        </ContextMenuSubmenu>
      ) : (
        paintActions
      )}
      {collision && (
        <ContextMenuSubmenu
          label="Collision override"
          icon={<Shield size={14} aria-hidden="true" />}
          disabled={collision.disabled}
        >
          {overrideBrushes.map((brush) => (
            <ContextMenuItem
              key={brush}
              disabled={(collision.current ?? "clear") === brush}
              choose={() => collision.apply(brush)}
            >
              <span className="override-tile" data-brush={brush} aria-hidden="true" />{" "}
              {overrideLabels[brush]}
            </ContextMenuItem>
          ))}
        </ContextMenuSubmenu>
      )}
      {blockout && (
        <ContextMenuSubmenu
          label="Markers"
          icon={<MapPinPlus size={14} aria-hidden="true" />}
          disabled={!addMarker && !editMarker}
        >
          {markers.map((item) => (
            <ContextMenuItem
              key={item.id}
              disabled={!editMarker}
              choose={() => editMarker?.(item.id)}
            >
              <Pencil size={14} aria-hidden="true" /> Edit {blockoutElementName(item)}
            </ContextMenuItem>
          ))}
          <ContextMenuItem disabled={!addMarker} choose={() => addMarker?.()}>
            <MapPinPlus size={14} aria-hidden="true" /> Add marker or guide…
          </ContextMenuItem>
        </ContextMenuSubmenu>
      )}
    </ContextMenuGroup>
  );
}
