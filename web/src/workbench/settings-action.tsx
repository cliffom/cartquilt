import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import type { Scene, Workspace } from "../model.js";
import { useDialogTrigger } from "./ui/use-dialog-trigger.js";
import { ActionButton } from "./ui/controls.js";
import { SettingsDialog } from "./world-settings-dialog.js";

export function SettingsAction({
  workspace,
  scene,
  changed,
}: {
  workspace: Workspace;
  scene: Scene;
  changed: () => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useDialogTrigger(open);
  return (
    <>
      <ActionButton
        icon={<SlidersHorizontal size={14} aria-hidden="true" />}
        ref={trigger}
        aria-haspopup="dialog"
        fullWidth
        onClick={() => setOpen(true)}
      >
        Scene gameplay settings
      </ActionButton>
      {open && (
        <SettingsDialog
          workspace={workspace}
          scene={scene}
          changed={changed}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}
