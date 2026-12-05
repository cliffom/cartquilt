import { ChevronRight } from "lucide-react";
import {
  useId,
  type ComponentPropsWithRef,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import "./controls.css";

export function ControlLabel({ children }: { children: ReactNode }) {
  return <span className="ui-control-label">{children}</span>;
}

export function ActionButton({
  variant = "secondary",
  fullWidth = false,
  className = "",
  type = "button",
  icon,
  children,
  ...props
}: ComponentPropsWithRef<"button"> & {
  variant?: "primary" | "secondary" | "danger";
  fullWidth?: boolean;
  icon?: ReactNode;
}) {
  return (
    <button
      {...props}
      type={type}
      className={`ui-action ${className}`}
      data-variant={variant}
      data-full-width={fullWidth || undefined}
    >
      {icon}
      <ControlLabel>{children}</ControlLabel>
    </button>
  );
}

export function Disclosure({
  label,
  children,
  className = "",
  ...props
}: ComponentPropsWithoutRef<"details"> & { label: string; children: ReactNode }) {
  return (
    <details className={`ui-disclosure ${className}`} {...props}>
      <summary>
        <ChevronRight size={14} aria-hidden="true" />
        <ControlLabel>{label}</ControlLabel>
      </summary>
      <div className="ui-disclosure-body">{children}</div>
    </details>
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
    <fieldset className="ui-segmented-choice" aria-label={label}>
      {options.map((option) => (
        <label key={option.value}>
          <input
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
        </label>
      ))}
    </fieldset>
  );
}
