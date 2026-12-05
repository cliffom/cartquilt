import { ChevronRight } from "lucide-react";
import type { ComponentPropsWithRef, ComponentPropsWithoutRef, ReactNode } from "react";
import "./controls.css";

export function ActionButton({
  variant = "secondary",
  fullWidth = false,
  className = "",
  type = "button",
  ...props
}: ComponentPropsWithRef<"button"> & {
  variant?: "primary" | "secondary" | "danger";
  fullWidth?: boolean;
}) {
  return (
    <button
      {...props}
      type={type}
      className={`ui-action ${className}`}
      data-variant={variant}
      data-full-width={fullWidth || undefined}
    />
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
        {label}
      </summary>
      <div className="ui-disclosure-body">{children}</div>
    </details>
  );
}
