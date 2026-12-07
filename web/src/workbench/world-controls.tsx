import { useMemo, useState, type ReactNode } from "react";
import { capturePlaytest, type PlaytestRecording, type PlaytestSnapshot } from "../playtest.js";
import type { Workspace } from "../model.js";
import { startingScene, type WorldView } from "../world-settings.js";
import { worldChecks } from "../world-checks.js";
import { SettingsDialog } from "./world-settings-dialog.js";
import { SettingsPlayActions } from "./ui/settings-play-actions.js";
import { ActionButton, Disclosure } from "./ui/controls.js";
import { ScenePlaytest } from "./scene-playtest.js";
import { Choice, CheckField } from "./ui/fields.js";
import { useDialogTrigger } from "./ui/use-dialog-trigger.js";

export function WorldMapToolbar({
  workspace,
  changed,
  busy,
  children,
  hasUnsavedChanges,
  play,
  setPlay,
}: {
  workspace: Workspace;
  changed: () => void;
  busy: boolean;
  children: ReactNode;
  hasUnsavedChanges: boolean;
  play?: PlaytestSnapshot;
  setPlay: (snapshot?: PlaytestSnapshot) => void;
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsTrigger = useDialogTrigger(settingsOpen);
  const [recording, setRecording] = useState<PlaytestRecording>();
  const playTrigger = useDialogTrigger(!!play);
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
        />
        {hasUnsavedChanges && (
          <span className="world-map-save-status" role="status">
            <span className="map-status-dot" data-status="unsaved" aria-hidden="true" />
            Unsaved changes
          </span>
        )}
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
          snapshot={play}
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
  const p = workspace.snapshot.project;
  const findings = useMemo(
    () =>
      checks
        ? worldChecks({ ...p, scenes: p.scenes.map((s) => workspace.documentFor(s.id).scene) })
        : [],
    [p, workspace, checks],
  );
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
          (!start ? (
            <p>Create a scene to check traversal.</p>
          ) : findings.length ? (
            findings.map((f) => (
              <ActionButton
                type="button"
                fullWidth
                key={f.sceneId + "/" + (f.entranceId ?? "")}
                onClick={() => inspect(f.sceneId, f.entranceId)}
              >
                {f.message}
              </ActionButton>
            ))
          ) : (
            <p>All scenes are reachable and all entrances are clear.</p>
          ))}
      </Disclosure>
      {children}
    </section>
  );
}
