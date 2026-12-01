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
    <fieldset className="viewport-zoom" aria-label={label}>
      <button
        type="button"
        onClick={zoomOut}
        disabled={!zoomOut}
        aria-label="Zoom out"
        title="Zoom out"
      >
        <Minus size={15} aria-hidden="true" />
      </button>
      <span className="zoom-level">{percent}%</span>
      <button
        type="button"
        onClick={zoomIn}
        disabled={!zoomIn}
        aria-label="Zoom in"
        title="Zoom in"
      >
        <Plus size={15} aria-hidden="true" />
      </button>
      <TooltipButton label={fitLabel} onClick={fit}>
        <Maximize size={15} aria-hidden="true" />
      </TooltipButton>
    </fieldset>
  );
}
