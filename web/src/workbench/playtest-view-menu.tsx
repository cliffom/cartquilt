import { TooltipButton } from "./tooltip-button.js";
import { Check, ChevronDown } from "lucide-react";
import { useChoicePopover } from "./ui/use-choice-popover.js";
import { ActionButton } from "./ui/controls.js";

const views = [
  { label: "Artwork", blockoutOnly: false },
  { label: "Blockout only", blockoutOnly: true },
] as const;

export function PlaytestViewMenu({
  blockoutOnly,
  choose,
  focusViewport,
}: {
  blockoutOnly: boolean;
  choose: (blockoutOnly: boolean) => void;
  focusViewport: () => void;
}) {
  const selected = blockoutOnly ? 1 : 0;
  const { dismiss, triggerProps, menuProps } = useChoicePopover({ selected });

  return (
    <>
      <TooltipButton
        className="scene-playtest-view-trigger"
        {...triggerProps}
        label={`Playtest view: ${views[selected].label}`}
        data-blockout-only={blockoutOnly || undefined}
      >
        <ChevronDown size={15} aria-hidden="true" />
      </TooltipButton>
      <div
        {...menuProps}
        role="menu"
        aria-label="Playtest view"
        className="scene-playtest-view-menu ui-radio-menu"
      >
        {views.map((view, index) => (
          <ActionButton
            variant="plain"
            key={view.label}
            type="button"
            fullWidth
            role="menuitemradio"
            aria-checked={index === selected}
            tabIndex={-1}
            onClick={() => {
              choose(view.blockoutOnly);
              dismiss(focusViewport);
            }}
            icon={<Check size={14} aria-hidden="true" />}
          >
            {view.label}
          </ActionButton>
        ))}
      </div>
    </>
  );
}
