import { Fieldset } from "./ui/fields.js";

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
      <TooltipButton onClick={zoomOut} disabled={!zoomOut} label="Zoom out">
        <Minus size={15} aria-hidden="true" />
      </TooltipButton>
      <span className="zoom-level">{percent}%</span>
      <TooltipButton onClick={zoomIn} disabled={!zoomIn} label="Zoom in">
        <Plus size={15} aria-hidden="true" />
      </TooltipButton>
      <TooltipButton label={fitLabel} onClick={fit}>
        <Maximize size={15} aria-hidden="true" />
      </TooltipButton>
    </Fieldset>
  );
}
