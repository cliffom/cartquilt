import { FieldLabel, Fieldset, Input } from "./fields.js";
import { ChevronRight, Plus } from "lucide-react";
import {
  useId,
  type ComponentPropsWithRef,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import "./controls.css";

export function Button({ type = "button", ...props }: ComponentPropsWithRef<"button">) {
  return <button type={type} {...props} />;
}

export function ControlLabel({ children }: { children: ReactNode }) {
  return <span className="ui-control-label">{children}</span>;
}

export function ActionButton({
  variant = "secondary",
  fullWidth = false,
  compact = false,
  truncate = false,
  className = "",
  type = "button",
  icon,
  trailing,
  children,
  ...props
}: ComponentPropsWithRef<"button"> & {
  variant?: "primary" | "secondary" | "danger" | "plain";
  fullWidth?: boolean;
  compact?: boolean;
  truncate?: boolean;
  icon?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <Button
      {...props}
      type={type}
      className={`ui-action ${className}`}
      data-variant={variant}
      data-compact={compact || undefined}
      data-truncate={truncate || undefined}
      data-full-width={fullWidth || undefined}
    >
      {icon}
      <ControlLabel>{children}</ControlLabel>
      {trailing}
    </Button>
  );
}

/** Size the leading plus to its painted width so centering includes only the visible mark and label. */
export function AddActionButton({
  iconSize = 14,
  ...props
}: Omit<ComponentPropsWithRef<typeof ActionButton>, "icon"> & { iconSize?: number }) {
  // Lucide's plus occupies x=4..20 including its round stroke in the 24-unit viewBox.
  const icon = (
    <Plus viewBox="4 0 16 24" width={(iconSize * 16) / 24} height={iconSize} aria-hidden="true" />
  );
  return <ActionButton {...props} icon={icon} />;
}

/** Native details keeps disclosure state, keyboard activation and named groups in the browser. */
export function DisclosureSurface({
  summary,
  summaryProps,
  children,
  ...props
}: ComponentPropsWithRef<"details"> & {
  summary: ReactNode;
  summaryProps?: ComponentPropsWithoutRef<"summary">;
}) {
  return (
    <details {...props}>
      <summary {...summaryProps}>{summary}</summary>
      {children}
    </details>
  );
}

export function DialogSurface(props: ComponentPropsWithRef<"dialog">) {
  return <dialog aria-modal="true" {...props} />;
}

export function WorkbenchDialog({ className = "", ...props }: ComponentPropsWithRef<"dialog">) {
  return <DialogSurface {...props} className={`modal ui-dialog ${className}`} />;
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="ui-dialog-actions">{children}</div>;
}

/** Keep heading semantics separate from adjacent commands and their accessible names. */
export function InspectorHeading({
  label,
  children,
  className = "",
}: {
  label: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`ui-inspector-heading ${className}`}>
      <h3 className="ui-control-label">{label}</h3>
      {children}
    </div>
  );
}

export function Disclosure({
  label,
  children,
  className = "",
  summaryProps,
  ...props
}: ComponentPropsWithRef<"details"> & {
  label: ReactNode;
  children: ReactNode;
  summaryProps?: ComponentPropsWithoutRef<"summary">;
}) {
  return (
    <DisclosureSurface
      className={`ui-disclosure ${className}`}
      {...props}
      summaryProps={summaryProps}
      summary={
        <>
          <ControlLabel>{label}</ControlLabel>
          <ChevronRight size={14} aria-hidden="true" />
        </>
      }
    >
      <div className="ui-disclosure-body">{children}</div>
    </DisclosureSurface>
  );
}

export function SegmentedChoice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <Fieldset className="ui-segmented-choice" aria-label={label}>
      {options.map((option) => (
        <FieldLabel key={option.value}>
          <Input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            disabled={option.disabled}
            onChange={() => onChange(option.value)}
          />
          <span>
            <ControlLabel>{option.label}</ControlLabel>
          </span>
        </FieldLabel>
      ))}
    </Fieldset>
  );
}

// Keep this immediately after the TooltipButton whose popoverTarget points at id.
// The native invoker is both the positioning anchor and Escape focus destination.
export function CommandPopover({
  className = "",
  ...props
}: Omit<ComponentPropsWithRef<"fieldset">, "popover"> & { id: string; "aria-label": string }) {
  return <Fieldset {...props} popover="auto" className={`ui-command-popover ${className}`} />;
}

/** Automatic activation for a horizontal tablist. A pending gesture may veto navigation. */
export function TabButton({
  canNavigate,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "role" | "onKeyDown" | "tabIndex"> & {
  canNavigate?: () => boolean;
  "aria-selected": boolean;
}) {
  return (
    <ActionButton
      {...props}
      variant="plain"
      role="tab"
      tabIndex={props["aria-selected"] ? 0 : -1}
      onKeyDown={(event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        if (canNavigate && !canNavigate()) return;
        const current = event.currentTarget;
        if (!current.parentElement) return;
        const tabs = Array.from(
          current.parentElement.querySelectorAll<HTMLButtonElement>(
            ':scope > [role="tab"]:enabled',
          ),
        );
        const offset = event.key === "ArrowLeft" ? -1 : 1;
        const next =
          event.key === "Home"
            ? tabs[0]
            : event.key === "End"
              ? tabs.at(-1)
              : tabs[(tabs.indexOf(current) + offset + tabs.length) % tabs.length];
        if (!next || next === current) return;
        next.focus({ preventScroll: true });
        next.click();
      }}
    />
  );
}
