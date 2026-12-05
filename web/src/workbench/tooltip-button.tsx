import { Button } from "./ui/controls.js";
import type { ComponentPropsWithRef } from "react";

import "./ui/controls.css";

export function TooltipButton({
  label,
  tooltip = label,
  disabledReason,
  children,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "type" | "aria-label"> & {
  label: string;
  tooltip?: string;
  disabledReason?: string;
}) {
  return (
    <span className="tooltip-control">
      <Button
        type="button"
        tabIndex={0}
        aria-label={label}
        {...props}
        {...(disabledReason && {
          "aria-disabled": true,
          "aria-description": disabledReason,
          onClick: undefined,
          onPointerDown: undefined,
          onPointerUp: undefined,
        })}
      >
        {children}
      </Button>
      <span className="control-tooltip" role="tooltip">
        {disabledReason ? `${label} · ${disabledReason}` : tooltip}
      </span>
    </span>
  );
}
