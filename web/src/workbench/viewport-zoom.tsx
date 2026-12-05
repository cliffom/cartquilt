import { Fieldset } from "./ui/fields.js";
import { Button } from "./ui/controls.js";
import { Maximize, Minus, Plus } from "lucide-react";
import { TooltipButton } from "./tooltip-button.js";

export function ViewportZoom({
  label,
  fitLabel,
  percent,
  zoomOut,
  zoomIn,
  fit,
}: {
  label: string;
  fitLabel: string;
  percent: number;
  zoomOut?: () => void;
  zoomIn?: () => void;
  fit: () => void;
}) {
  return (
    <Fieldset className="viewport-zoom" aria-label={label}>
      <Button
        type="button"
        onClick={zoomOut}
        disabled={!zoomOut}
        aria-label="Zoom out"
        title="Zoom out"
      >
        <Minus size={15} aria-hidden="true" />
      </Button>
      <span className="zoom-level">{percent}%</span>
      <Button
        type="button"
        onClick={zoomIn}
        disabled={!zoomIn}
        aria-label="Zoom in"
        title="Zoom in"
      >
        <Plus size={15} aria-hidden="true" />
      </Button>
      <TooltipButton label={fitLabel} onClick={fit}>
        <Maximize size={15} aria-hidden="true" />
      </TooltipButton>
    </Fieldset>
  );
}
