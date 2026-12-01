import type { ComponentPropsWithoutRef } from "react";

export function TooltipButton({
  label,
  tooltip = label,
  children,
  ...props
}: Omit<ComponentPropsWithoutRef<"button">, "type" | "aria-label"> & {
  label: string;
  tooltip?: string;
}) {
  return (
    <span className="tooltip-control">
      <button type="button" aria-label={label} {...props}>
        {children}
      </button>
      <span className="control-tooltip" role="tooltip">
        {tooltip}
      </span>
    </span>
  );
}
