import { ChevronDown, TriangleAlert, X } from "lucide-react";
import { type ComponentProps, type MouseEvent, useId, useRef, useState } from "react";
import { gbcSpriteLimits } from "../gbc-diagnostics.js";
import { GbcDiagnosticsPanel } from "./gbc-diagnostics-panel.js";

function onBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const { left, top, right, bottom } = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom
  );
}

export function GbcViewportControl({
  guide,
  diagnostics,
}: {
  guide: boolean;
  diagnostics: ComponentProps<typeof GbcDiagnosticsPanel>;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const panelId = useId();
  const headingId = useId();
  const warningId = useId();
  const { onscreen, peak } = diagnostics.estimate;
  const overBudget =
    (guide || open) && (onscreen > gbcSpriteLimits.onscreen || peak > gbcSpriteLimits.perScanline);

  return (
    <>
      <button
        type="button"
        className="scene-gbc-trigger"
        aria-label="GBC diagnostics"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        aria-describedby={overBudget ? warningId : undefined}
        title={overBudget ? "GBC diagnostics · Over sprite budget" : "GBC diagnostics"}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          dialog.current?.showModal();
        }}
      >
        {overBudget && <TriangleAlert className="scene-gbc-warning" size={15} aria-hidden="true" />}
        <ChevronDown className="scene-gbc-chevron" size={15} aria-hidden="true" />
      </button>
      {overBudget && (
        <span id={warningId} className="scene-gbc-warning-description">
          Over sprite budget
        </span>
      )}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape and the close button provide keyboard dismissal. */}
      <dialog
        ref={dialog}
        id={panelId}
        className="scene-gbc-dialog"
        aria-labelledby={headingId}
        onPointerDownCapture={(event) => {
          pressedBackdrop.current = onBackdrop(event);
        }}
        onClick={(event) => {
          // While modal, the backdrop receives pointer clicks over the footer chevron.
          if (pressedBackdrop.current && onBackdrop(event)) event.currentTarget.close();
        }}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <header>
          <h3 id={headingId}>GBC diagnostics</h3>
          <button
            type="button"
            aria-label="Close GBC diagnostics"
            onClick={() => dialog.current?.close()}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <GbcDiagnosticsPanel {...diagnostics} />
      </dialog>
    </>
  );
}
