import { Button } from "./ui/controls.js";
import { Check, ChevronDown } from "lucide-react";
import { useId } from "react";
import { useChoicePopover } from "./ui/use-choice-popover.js";
import { collisionOverrideKinds } from "../blockout-model.js";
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
  const id = useId();
  const { dismiss, triggerProps, menuProps } = useChoicePopover({
    selected: value ? overrideBrushes.indexOf(value) : -1,
    chooseFromTrigger: (index) => choose(overrideBrushes[index]),
  });
  return (
    <section className="scene-inspector-section scene-override-picker">
      <h3 id={id}>Collision override</h3>
      <Button
        aria-labelledby={id}
        {...triggerProps}
        className="scene-override-trigger"
        aria-describedby={`${id}-value`}
        disabled={disabled}
      >
        {value && <span aria-hidden="true" className="override-tile" data-brush={value} />}
        <span id={`${id}-value`}>{value ? overrideLabels[value] : "Choose override…"}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </Button>
      <div
        {...menuProps}
        role="menu"
        aria-label="Collision override brushes"
        className="scene-override-menu"
      >
        {overrideBrushes.map((brush) => (
          <Button
            key={brush}
            type="button"
            role="menuitemradio"
            value={brush}
            aria-checked={brush === value}
            tabIndex={-1}
            disabled={disabled}
            onClick={() => {
              choose(brush);
              dismiss();
            }}
          >
            <span aria-hidden="true" className="override-tile" data-brush={brush} />
            {overrideLabels[brush]}
            {brush === value && <Check size={14} aria-hidden="true" />}
          </Button>
        ))}
      </div>
    </section>
  );
}
