import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { capturePlaytest, type PlaytestRecording, type PlaytestSnapshot } from "../playtest.js";
import type { Workspace } from "../model.js";
import { startingScene } from "../world-settings.js";
import { worldChecks } from "../world-checks.js";
import { SettingsDialog } from "./world-settings-dialog.js";
import { ScenePlaytest } from "./scene-playtest.js";
import { Choice } from "./profile-fields.js";
import type { WorldView } from "../world-settings.js";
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
  const [dialog, setDialog] = useState<"world" | "scene">();
  const [checks, check] = useState(false);
  const [play, setPlay] = useState<PlaytestSnapshot>(),
    [recording, setRecording] = useState<PlaytestRecording>();
  const trigger = useRef<HTMLElement>(null);
  const p = workspace.snapshot.project;
  const findings = useMemo(() => (checks ? worldChecks(p) : []), [p, checks]);
  const scene = p.scenes.find((s) => s.id === workspace.selected);
  const start = startingScene(p);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (restoreFocus.current && !dialog && !play) {
      restoreFocus.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [dialog, play]);
  function finish() {
    restoreFocus.current = true;
    setDialog(undefined);
    setPlay(undefined);
  }
  return (
    <section className="world-settings-controls" aria-label="World controls">
      <div className="world-actions">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={(e) => {
            trigger.current = e.currentTarget;
            setDialog("world");
          }}
        >
          World settings
        </button>
        <button
          type="button"
          disabled={!start}
          title={!start ? "Create a scene and place a player spawn" : undefined}
          onClick={(e) => {
            if (start) {
              trigger.current = e.currentTarget;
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
          Play World
        </button>
      </div>
      <details>
        <summary>World view</summary>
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
        <button type="button" onClick={() => setView({ ...view, region: "", floor: "" })}>
          Clear filters
        </button>
        <label>
          <input
            type="checkbox"
            checked={view.compact}
            onChange={(e) => setView({ ...view, compact: e.target.checked })}
          />
          Compact thumbnails
        </label>
        <label>
          <input
            type="checkbox"
            checked={view.labels}
            onChange={(e) => setView({ ...view, labels: e.target.checked })}
          />
          Connection labels
        </label>
      </details>
      <details onToggle={(e) => check(e.currentTarget.open)}>
        <summary>Traversal checks</summary>
        {checks &&
          (!start ? (
            <p>Create a scene to check traversal.</p>
          ) : findings.length ? (
            findings.map((f) => (
              <button
                type="button"
                key={f.sceneId + "/" + (f.entranceId ?? "")}
                onClick={() => inspect(f.sceneId, f.entranceId)}
              >
                {f.message}
              </button>
            ))
          ) : (
            <p>All scenes are reachable and all entrances are clear.</p>
          ))}
      </details>
      {scene && (
        <button
          type="button"
          onClick={(e) => {
            trigger.current = e.currentTarget;
            setDialog("scene");
          }}
        >
          Scene gameplay settings
        </button>
      )}
      {dialog && (
        <SettingsDialog
          workspace={workspace}
          scene={dialog === "scene" ? scene : undefined}
          changed={changed}
          close={finish}
        />
      )}
      {play && (
        <ScenePlaytest
          snapshot={play}
          editingAvailable
          canOpenBlockout={false}
          close={finish}
          recording={recording}
          saveRecording={setRecording}
        />
      )}
    </section>
  );
}
