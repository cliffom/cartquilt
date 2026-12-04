import { ChevronDown, TriangleAlert, X } from "lucide-react";
import {
  type ComponentProps,
  type MouseEvent,
  type RefObject,
  useId,
  useRef,
  useState,
} from "react";
import { gbcSpriteLimits } from "../gbc-diagnostics.js";
import { GbcDiagnosticsPanel } from "./gbc-diagnostics-panel.js";

function backdropTarget(event: MouseEvent<HTMLDialogElement>, viewMenu: HTMLDetailsElement | null) {
  if (event.target !== event.currentTarget) return null;
  const containsClick = (element: Element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return (
      event.clientX >= left &&
      event.clientX < right &&
      event.clientY >= top &&
      event.clientY < bottom
    );
  };
  if (containsClick(event.currentTarget)) return null;
  const summary = viewMenu?.querySelector("summary");
  return summary && containsClick(summary) ? "view" : "backdrop";
}

export function GbcViewportControl({
  guide,
  viewMenu,
  diagnostics,
}: {
  guide: boolean;
  viewMenu: RefObject<HTMLDetailsElement | null>;
  diagnostics: ComponentProps<typeof GbcDiagnosticsPanel>;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef<ReturnType<typeof backdropTarget>>(null);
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
          pressedBackdrop.current = backdropTarget(event, viewMenu.current);
        }}
        onClick={(event) => {
          // The modal backdrop receives clicks on both halves of the footer control.
          const menu = viewMenu.current;
          const released = backdropTarget(event, menu);
          if (!pressedBackdrop.current || !released) return;
          event.currentTarget.close();
          if (menu && pressedBackdrop.current === "view" && released === "view") {
            menu.open = true;
            menu.querySelector("summary")?.focus({ preventScroll: true });
          }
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
