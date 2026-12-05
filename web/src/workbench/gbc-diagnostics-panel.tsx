import { FieldLabel, Input } from "./ui/fields.js";
import { Button } from "./ui/controls.js";
import { Crosshair } from "lucide-react";
import { useId } from "react";
import { type GbcSpriteEstimate, gbcSpriteLimits } from "../gbc-diagnostics.js";
import type { Point } from "../model.js";

function budgetLabel(value: number, limit: number) {
  const count = `${value} / ${limit}`;
  if (value > limit) return `${count} · ${value - limit} over`;
  if (value === limit) return `${count} · At limit`;
  return count;
}

export function GbcDiagnosticsPanel({
  bounds,
  origin,
  estimate,
  highlightPeak,
  changeOrigin,
  togglePeak,
}: {
  bounds: Point;
  origin: Point;
  estimate: GbcSpriteEstimate;
  highlightPeak: boolean;
  changeOrigin: (origin: Point) => void;
  togglePeak: () => void;
}) {
  const usageHeading = useId();
  const { onscreen, peak, scanline } = estimate;
  const overPeak = peak > gbcSpriteLimits.perScanline;
  const peakLabel = budgetLabel(peak, gbcSpriteLimits.perScanline);

  return (
    <div className="gbc-diagnostics">
      <p className="gbc-viewport-size">160 × 144 px viewport</p>
      {(["x", "y"] as const)
        .filter((axis) => bounds[axis] > 0)
        .map((axis) => (
          <FieldLabel key={axis}>
            <span>
              Camera {axis.toUpperCase()} · {origin[axis]} px
            </span>
            <Input
              aria-label={`Camera ${axis.toUpperCase()}`}
              aria-valuetext={`${origin[axis]} pixels`}
              type="range"
              min={0}
              max={bounds[axis]}
              value={origin[axis]}
              onChange={(event) =>
                changeOrigin({ ...origin, [axis]: event.currentTarget.valueAsNumber })
              }
            />
          </FieldLabel>
        ))}
      <section className="gbc-sprite-usage" aria-labelledby={usageHeading}>
        <h4 id={usageHeading}>Estimated sprite usage</h4>
        <div className="gbc-usage-row" data-over-budget={onscreen > gbcSpriteLimits.onscreen}>
          <span>8 × 8 objects in view</span>
          <strong>{budgetLabel(onscreen, gbcSpriteLimits.onscreen)}</strong>
        </div>
        {overPeak ? (
          <Button
            type="button"
            className="gbc-usage-row gbc-peak-action"
            aria-pressed={highlightPeak}
            title="Highlight peak scanline and contributing actors"
            data-over-budget="true"
            onClick={togglePeak}
          >
            <span>Peak objects per scanline</span>
            <Crosshair size={16} aria-hidden="true" />
            <span className="gbc-peak-details">
              <strong>{peakLabel}</strong>
              <span className="gbc-peak-coordinate">Scene Y {origin.y + scanline} px</span>
            </span>
          </Button>
        ) : (
          <div className="gbc-usage-row">
            <span>Peak objects per scanline</span>
            <strong>{peakLabel}</strong>
          </div>
        )}
        <p className="gbc-estimate-note">
          Counts visible 8 × 8 objects from actor placements. Engine allocation can differ.
        </p>
      </section>
    </div>
  );
}
