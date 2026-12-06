import type { ReactNode } from "react";

export function ToastRegion({
  children,
  windowCorner = false,
}: {
  children: ReactNode;
  windowCorner?: boolean;
}) {
  return (
    <div className={windowCorner ? "toast-region window-toasts" : "toast-region"}>{children}</div>
  );
}
