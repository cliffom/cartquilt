import { useMemo, useState } from "react";
import { capturePlaytest, type PlaytestRecording, type PlaytestSnapshot } from "../playtest.js";
import type { Workspace } from "../model.js";
import { startingScene, type WorldView } from "../world-settings.js";
import { worldChecks } from "../world-checks.js";
import { SettingsAction } from "./settings-action.js";
import { ActionButton, Disclosure } from "./ui/controls.js";
import { Play } from "lucide-react";
import { ScenePlaytest } from "./scene-playtest.js";
import { Choice, CheckField } from "./ui/fields.js";
import { useDialogTrigger } from "./ui/use-dialog-trigger.js";

export function WorldControls({
  workspace,
  view,
  setView,
  changed,
  inspect,
}: {
  workspace: Workspace;
  view: WorldView;
  setView: (v: WorldView) => void;
  changed: () => void;
  inspect: (sceneId: string, entranceId?: string) => void;
}) {
  const [checks, check] = useState(false);
  const [play, setPlay] = useState<PlaytestSnapshot>(),
    [recording, setRecording] = useState<PlaytestRecording>();
  const playTrigger = useDialogTrigger(!!play);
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
      <div className="world-actions">
        <SettingsAction workspace={workspace} changed={changed} />
        <ActionButton
          type="button"
          aria-haspopup="dialog"
          disabled={!start}
          title={!start ? "Create a scene and place a player spawn" : undefined}
          ref={playTrigger}
          onClick={() => {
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
          <Play size={14} aria-hidden="true" /> Play World
        </ActionButton>
      </div>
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
    </section>
  );
}
