import { Fieldset } from "./fields.js";
import { Play, Route, Settings } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { TooltipButton } from "../tooltip-button.js";

export function SettingsPlayActions({
  scope,
  settingsRef,
  playRef,
  openSettings,
  play,
  openPlaytestRoutes,
  busy,
  playDisabledReason,
  playDescription,
  beforeSettings,
  children,
}: {
  scope: "World" | "Scene";
  settingsRef: Ref<HTMLButtonElement>;
  playRef: Ref<HTMLButtonElement>;
  openSettings: () => void;
  play: () => void;
  openPlaytestRoutes: (trigger: HTMLButtonElement) => void;
  busy: boolean;
  playDisabledReason?: string;
  playDescription?: string;
  beforeSettings?: ReactNode;
  children?: ReactNode;
}) {
  const playLabel = scope === "World" ? "Play World" : "Play scene";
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
        label={playLabel}
        aria-description={playDescription}
        tooltip={playDescription ? playLabel + " · " + playDescription : undefined}
        aria-haspopup="dialog"
        ref={playRef}
        disabled={busy}
        disabledReason={playDisabledReason}
        onClick={play}
      >
        <Play size={16} aria-hidden="true" />
      </TooltipButton>
      {children}
      <TooltipButton
        label="Playtest routes"
        aria-haspopup="dialog"
        disabled={busy}
        onClick={(event) => openPlaytestRoutes(event.currentTarget)}
      >
        <Route size={16} aria-hidden="true" />
      </TooltipButton>
    </Fieldset>
  );
}
