import { Maximize, Minus, Plus } from "lucide-react";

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
      <span>{percent}%</span>
      <button
        type="button"
        onClick={zoomIn}
        disabled={!zoomIn}
        aria-label="Zoom in"
        title="Zoom in"
      >
        <Plus size={15} aria-hidden="true" />
      </button>
      <div className="viewport-fit-control">
        <button type="button" onClick={fit} aria-label={fitLabel}>
          <Maximize size={15} aria-hidden="true" />
        </button>
        <div className="viewport-fit-tooltip" role="tooltip">
          {fitLabel}
        </div>
      </div>
    </fieldset>
  );
}
