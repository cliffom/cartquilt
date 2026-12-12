import { InspectorHeading } from "./ui/controls.js";
import { PopoverChoice } from "./ui/popover-choice.js";
import { collisionOverrideKinds, isKeyOf } from "../blockout-model.js";
import type { CollisionOverrideBrush } from "../blockout-paint.js";

export const overrideLabels = { ...collisionOverrideKinds, clear: "Clear override" };
export const overrideBrushes = ["open", "blocked", "clear"] as const;

export function CollisionOverridePicker({
  value,
  disabled,
  choose,
}: {
  value?: CollisionOverrideBrush;
  disabled: boolean;
  choose: (brush: CollisionOverrideBrush) => void;
}) {
  return (
    <section className="scene-inspector-section scene-override-picker">
      <InspectorHeading label="Collision override" />
      <PopoverChoice
        label="Collision override"
        menuLabel="Collision override brushes"
        hideLabel
        reselect
        items={overrideBrushes.map((brush) => ({
          id: brush,
          name: overrideLabels[brush],
          icon: <span aria-hidden="true" className="override-tile" data-brush={brush} />,
        }))}
        value={value ?? ""}
        placeholder="Choose override…"
        disabled={disabled}
        change={(brush) => {
          if (isKeyOf(overrideLabels, brush)) choose(brush);
        }}
      />
    </section>
  );
}
