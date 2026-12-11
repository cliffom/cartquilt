import { ControlLabel } from "./controls.js";
import { Fieldset } from "./fields.js";
import { Play, Settings } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { TooltipButton } from "../tooltip-button.js";

export function SettingsPlayActions({
  scope,
  settingsRef,
  playRef,
  openSettings,
  play,
  busy,
  playDisabledReason,
  beforeSettings,
  children,
}: {
  scope: "World" | "Scene";
  settingsRef: Ref<HTMLButtonElement>;
  playRef: Ref<HTMLButtonElement>;
  openSettings: () => void;
  play: () => void;
  busy: boolean;
  playDisabledReason?: string;
  beforeSettings?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Fieldset className="settings-play-actions" aria-label={`${scope} actions`} inert={busy}>
      {beforeSettings}
      <TooltipButton
        label={`${scope} settings`}
        aria-haspopup="dialog"
        ref={settingsRef}
        disabled={busy}
        onClick={openSettings}
      >
        <Settings size={16} aria-hidden="true" />
      </TooltipButton>
      <TooltipButton
        className={scope === "Scene" ? "scene-play-button" : undefined}
        label={scope === "World" ? "Play World" : "Play scene"}
        aria-haspopup="dialog"
        ref={playRef}
        disabled={busy}
        disabledReason={playDisabledReason}
        onClick={play}
      >
        <Play size={16} aria-hidden="true" />
        {scope === "Scene" && <ControlLabel>Play scene</ControlLabel>}
      </TooltipButton>
      {children}
    </Fieldset>
  );
}
