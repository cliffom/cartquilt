import { ChevronDown, Eye, EyeOff, TriangleAlert } from "lucide-react";
import { type ComponentProps, useEffect, useId, useRef, useState } from "react";
import { gbcSpriteLimits } from "../gbc-diagnostics.js";
import { GbcDiagnosticsPanel } from "./gbc-diagnostics-panel.js";

export function GbcViewportControl({
  guide,
  toggleGuide,
  diagnostics,
}: {
  guide: boolean;
  toggleGuide: () => void;
  diagnostics: ComponentProps<typeof GbcDiagnosticsPanel>;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const warningId = useId();
  const { onscreen, peak } = diagnostics.estimate;
  const GuideVisibilityIcon = guide ? Eye : EyeOff;
  const overBudget =
    (guide || open) && (onscreen > gbcSpriteLimits.onscreen || peak > gbcSpriteLimits.perScanline);

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => document.removeEventListener("pointerdown", dismissOutside, true);
  }, [open]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape dismisses the panel from its controls.
    <div
      ref={root}
      className="scene-gbc-control"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
          setOpen(false);
      }}
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <div className="scene-gbc-buttons">
        <button
          type="button"
          className="scene-overlay-toggle"
          aria-pressed={guide}
          title={`${guide ? "Hide" : "Show"} the 160 × 144 px diagnostic viewport`}
          onClick={toggleGuide}
        >
          <GuideVisibilityIcon size={15} aria-hidden="true" />
          GBC viewport
        </button>
        <button
          ref={trigger}
          type="button"
          className="scene-gbc-trigger"
          aria-label="GBC diagnostics"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-describedby={overBudget ? warningId : undefined}
          title={overBudget ? "GBC diagnostics · Over sprite budget" : "GBC diagnostics"}
          onClick={() => setOpen(!open)}
        >
          {overBudget && (
            <TriangleAlert className="scene-gbc-warning" size={15} aria-hidden="true" />
          )}
          <ChevronDown className="scene-gbc-chevron" size={15} aria-hidden="true" />
        </button>
        {overBudget && (
          <span id={warningId} className="scene-gbc-warning-description">
            Over sprite budget
          </span>
        )}
      </div>
      {open && (
        <section id={panelId} className="scene-gbc-popover" aria-label="GBC diagnostics">
          <GbcDiagnosticsPanel {...diagnostics} />
        </section>
      )}
    </div>
  );
}
