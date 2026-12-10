import { ArrowRight, ChevronDown, Download } from "lucide-react";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { capturePlaytest, type PlaytestRecording, type PlaytestSnapshot } from "../playtest.js";
import type { Workspace } from "../model.js";
import { startingScene, type WorldView } from "../world-settings.js";
import { worldChecks } from "../world-checks.js";
import { SettingsDialog } from "./world-settings-dialog.js";
import { SettingsPlayActions } from "./ui/settings-play-actions.js";
import { ActionButton, Button, Disclosure } from "./ui/controls.js";
import { ScenePlaytest, type PlaytestSession } from "./scene-playtest.js";
import { Choice, CheckField, Fieldset } from "./ui/fields.js";
import { useDialogTrigger } from "./ui/use-dialog-trigger.js";
import { TooltipButton } from "./tooltip-button.js";

export function WorldMapToolbar({
  workspace,
  changed,
  busy,
  children,
  openHandoff,
  play,
  setPlay,
}: {
  workspace: Workspace;
  changed: () => void;
  busy: boolean;
  children: ReactNode;
  openHandoff: (mode: "export" | "routes", trigger: HTMLButtonElement) => void;
  play?: PlaytestSession;
  setPlay: (snapshot?: PlaytestSnapshot) => void;
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsTrigger = useDialogTrigger(settingsOpen);
  const [recording, setRecording] = useState<PlaytestRecording>();
  const playTrigger = useDialogTrigger(!!play);
  const playOptionsId = useId();
  const playOptions = useRef<HTMLFieldSetElement>(null);
  const playOptionsTrigger = useRef<HTMLButtonElement>(null);
  const routesCommand = useRef<HTMLButtonElement>(null);
  const p = workspace.snapshot.project;
  const start = startingScene(p);
  return (
    <>
      <div className="world-toolbar world-map-toolbar">
        <h2 tabIndex={-1}>World map</h2>
        {children}
        <SettingsPlayActions
          scope="World"
          busy={busy}
          settingsRef={settingsTrigger}
          playRef={playTrigger}
          openSettings={() => setSettingsOpen(true)}
          playDisabledReason={start ? undefined : "Create a scene to play the World"}
          beforeSettings={
            <TooltipButton
              label="Export World to Tiled"
              aria-haspopup="dialog"
              disabled={busy}
              disabledReason={start ? undefined : "Create a scene to export the World"}
              onClick={(event) => openHandoff("export", event.currentTarget)}
            >
              <Download size={16} aria-hidden="true" />
            </TooltipButton>
          }
          play={() => {
            if (start) {
              setPlay(
                capturePlaytest(
                  workspace.documentFor(start.id).scene,
                  (id) => workspace.documentFor(id).scene,
                  p.settings?.start?.entranceId || undefined,
                  p.settings,
                ),
              );
            }
          }}
        >
          <TooltipButton
            ref={playOptionsTrigger}
            className="world-play-options-trigger"
            label="Play World options"
            popoverTarget={playOptionsId}
            disabled={busy}
          >
            <ChevronDown size={14} aria-hidden="true" />
          </TooltipButton>
          <Fieldset
            id={playOptionsId}
            ref={playOptions}
            className="world-title-menu-items world-play-options"
            popover="auto"
            aria-label="Play World options"
            onToggle={(event) => {
              if (event.currentTarget.matches(":popover-open"))
                routesCommand.current?.focus({ preventScroll: true });
            }}
          >
            <ActionButton
              ref={routesCommand}
              variant="plain"
              aria-haspopup="dialog"
              onClick={() => {
                playOptions.current?.hidePopover();
                const trigger = playOptionsTrigger.current;
                if (trigger) openHandoff("routes", trigger);
              }}
            >
              Playtest routes
            </ActionButton>
          </Fieldset>
        </SettingsPlayActions>
      </div>
      {settingsOpen && (
        <SettingsDialog
          workspace={workspace}
          changed={changed}
          close={() => setSettingsOpen(false)}
        />
      )}
      {play && (
        <ScenePlaytest
          session={play}
          editingAvailable
          canOpenBlockout={false}
          close={() => setPlay(undefined)}
          recording={recording}
          saveRecording={setRecording}
        />
      )}
    </>
  );
}

export function WorldControls({
  workspace,
  view,
  setView,
  inspect,
  children,
}: {
  workspace: Workspace;
  view: WorldView;
  setView: (v: WorldView) => void;
  inspect: (sceneId: string, entranceId?: string) => void;
  children: ReactNode;
}) {
  const [checks, check] = useState(false);
  const traversalId = useId();
  const p = workspace.snapshot.project;
  const { unreachableScenes, blockedEntrances } = useMemo(() => {
    if (!checks) return { unreachableScenes: [], blockedEntrances: [] };
    const findings = worldChecks({
      ...p,
      scenes: p.scenes.map((s) => workspace.documentFor(s.id).scene),
    });
    const unreachableIds = new Set(
      findings.filter((finding) => !finding.entranceId).map((finding) => finding.sceneId),
    );
    return {
      unreachableScenes: p.scenes.filter(({ id }) => unreachableIds.has(id)),
      blockedEntrances: findings.filter(({ entranceId }) => entranceId),
    };
  }, [p, workspace, checks]);
  const start = startingScene(p);
  return (
    <section className="world-settings-controls" aria-label="World controls">
      <Disclosure label="World view">
        {(["region", "floor"] as const).map((k) => (
          <Choice
            key={k}
            label={`Filter by ${k}`}
            empty={`All ${k}s`}
            value={view[k]}
            items={[
              { id: "@none", name: "Unassigned" },
              ...(p.settings?.[k === "region" ? "regions" : "floors"] ?? []),
            ]}
            change={(id) => setView({ ...view, [k]: id })}
          />
        ))}
        <ActionButton type="button" onClick={() => setView({ ...view, region: "", floor: "" })}>
          Clear filters
        </ActionButton>
        <CheckField
          label="Compact thumbnails"
          checked={view.compact}
          onChange={(e) => setView({ ...view, compact: e.target.checked })}
        />
        <CheckField
          label="Connection labels"
          checked={view.labels}
          onChange={(e) => setView({ ...view, labels: e.target.checked })}
        />
      </Disclosure>
      <Disclosure label="Traversal checks" onToggle={(e) => check(e.currentTarget.open)}>
        {checks &&
          (start ? (
            <>
              <Button
                className="world-traversal-start"
                tabIndex={0}
                aria-label={`Show starting scene · ${start.name}`}
                onClick={() => inspect(start.id)}
              >
                <span>
                  <span className="world-traversal-start-label">Starting scene</span>
                  <strong>{start.name}</strong>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
              {unreachableScenes.length > 0 && (
                <section
                  className="world-traversal-group"
                  aria-labelledby={`${traversalId}-unreachable`}
                >
                  <h3 id={`${traversalId}-unreachable`}>Unreachable scenes</h3>
                  <ul className="world-traversal-findings">
                    {unreachableScenes.map(({ id, name }) => (
                      <li key={id}>
                        <span className="world-traversal-message">{name}</span>
                        <TooltipButton
                          className="world-show-scene"
                          label={`Show scene · ${name}`}
                          tooltip="Show scene"
                          onClick={() => inspect(id)}
                        >
                          <ArrowRight size={16} aria-hidden="true" />
                        </TooltipButton>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {blockedEntrances.length > 0 && (
                <section
                  className="world-traversal-group"
                  aria-labelledby={`${traversalId}-blocked`}
                >
                  <h3 id={`${traversalId}-blocked`}>Blocked entrances</h3>
                  <ul className="world-traversal-findings">
                    {blockedEntrances.map(({ sceneId, entranceId, message }) => (
                      <li key={`${sceneId}/${entranceId}`}>
                        <span className="world-traversal-message">{message}</span>
                        <ActionButton
                          variant="plain"
                          aria-label={`Edit entrance · ${message}`}
                          aria-haspopup="dialog"
                          onClick={() => inspect(sceneId, entranceId)}
                        >
                          Edit entrance
                        </ActionButton>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {!unreachableScenes.length && !blockedEntrances.length && (
                <p>No traversal issues found.</p>
              )}
            </>
          ) : (
            <p>Create a scene to check traversal.</p>
          ))}
      </Disclosure>
      {children}
    </section>
  );
}
