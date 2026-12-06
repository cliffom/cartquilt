import { Button } from "./ui/controls.js";
import { Check, ChevronDown } from "lucide-react";
import { useId } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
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
  return (
    <section className="scene-inspector-section scene-override-picker">
      <h3 id={id}>Collision override</h3>
      <Menu.Root modal={false}>
        <Menu.Trigger asChild>
          <Button
            aria-labelledby={id}
            type="button"
            className="scene-override-trigger"
            aria-describedby={`${id}-value`}
            disabled={disabled}
          >
            {value && <span aria-hidden="true" className="override-tile" data-brush={value} />}
            <span id={`${id}-value`}>{value ? overrideLabels[value] : "Choose override…"}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </Button>
        </Menu.Trigger>
        <Menu.Content
          aria-label="Collision override brushes"
          className="scene-override-menu"
          sideOffset={3}
          loop
          align="start"
        >
          <Menu.RadioGroup value={value}>
            {overrideBrushes.map((brush) => (
              <Menu.RadioItem
                key={brush}
                value={brush}
                textValue={overrideLabels[brush]}
                disabled={disabled}
                onSelect={() => choose(brush)}
                asChild
              >
                <Button type="button" value={brush}>
                  <span aria-hidden="true" className="override-tile" data-brush={brush} />
                  {overrideLabels[brush]}
                  <Menu.ItemIndicator>
                    <Check size={14} aria-hidden="true" />
                  </Menu.ItemIndicator>
                </Button>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Root>
    </section>
  );
}
