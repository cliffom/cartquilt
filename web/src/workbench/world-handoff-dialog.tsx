import { Trash2 } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { editorWrite } from "../desktop.js";
import { projectPath } from "../editor-route.js";
import { decode, type Snapshot, type Workspace } from "../model.js";
import type { PlaytestRecording } from "../playtest.js";
import { runSavedPlaytestRoute } from "../playtest-route.js";
import { downloadWorld } from "../scene-export.js";
import { searchRooms, shortRoomList } from "./room-search.js";
import { ActionButton, WorkbenchDialog, DialogActions } from "./ui/controls.js";
import { CheckField, Choice, Field, Fieldset, Input } from "./ui/fields.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { readProjectSnapshot } from "./world-service.js";

type Recording = { recording: PlaytestRecording; destinationSceneId: string };
type Props = {
  mode: "export" | "routes" | "save-route";
  workspace: Workspace;
  recording?: Recording;
  refresh: (snapshot: Snapshot) => void;
  onMount?: (mounted: true) => void;
  canOpenRoutes: () => boolean;
  onRoutesBlocked: () => void;
  dismiss: () => void;
};

export default function WorldHandoffDialog(props: Props) {
  const { mode, onMount, canOpenRoutes, onRoutesBlocked } = props;
  const [ready, setReady] = useState(mode !== "routes");
  useLayoutEffect(() => {
    if (ready) {
      onMount?.(true);
      return;
    }
    if (canOpenRoutes()) setReady(true);
    else onRoutesBlocked();
  }, [ready, onMount, canOpenRoutes, onRoutesBlocked]);
  if (!ready) return null;
  return mode === "export" ? <WorldExportDialog {...props} /> : <PlaytestRoutesDialog {...props} />;
}

function WorldExportDialog({ workspace, dismiss }: Props) {
  const saved = workspace.snapshot;
  const scenes = saved.project.scenes;
  const [selected, setSelected] = useState(() => new Set(scenes.map(({ id }) => id)));
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLFieldSetElement>(null);
  const exportButton = useRef<HTMLButtonElement>(null);
  const wasPending = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const dialog = useNativeDialog(dismiss, { pending });
  const searchable = scenes.length > shortRoomList;
  const matches = useMemo(() => searchRooms(scenes, query), [scenes, query]);
  const included = matches.filter(({ id }) => selected.has(id)).length;
  const hidden = selected.size - included;

  useLayoutEffect(() => {
    // Disabled controls lose focus during export. A rejection or cancelled save panel leaves this dialog open.
    if (wasPending.current && !pending) exportButton.current?.focus();
    wasPending.current = pending;
  }, [pending]);

  function toggle(rooms: { id: string }[], checked: boolean) {
    const next = new Set(selected);
    for (const { id } of rooms) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    setSelected(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !selected.size) return;
    setPending(true);
    setError("");
    try {
      if (
        await downloadWorld(
          saved.revision,
          scenes.filter(({ id }) => selected.has(id)).map(({ id }) => id),
        )
      )
        dialog.close();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <WorkbenchDialog
      {...dialog.dialogProps}
      className="world-dialog world-export-dialog"
      aria-labelledby="world-export-title"
    >
      <form onSubmit={submit}>
        <h2 id="world-export-title">Export World to Tiled</h2>
        {searchable && (
          <>
            <Field label="Search saved scenes">
              <Input
                ref={search}
                disabled={pending}
                placeholder="Name or ID"
                value={query}
                onChange={({ target }) => {
                  setQuery(target.value);
                  if (list.current) list.current.scrollTop = 0;
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  if (!event.repeat) list.current?.querySelector("input")?.focus();
                }}
              />
            </Field>
            <div className="world-export-scope">
              <CheckField
                label={query.trim() ? `All matches (${matches.length})` : "All scenes"}
                disabled={pending || !matches.length}
                checked={!!matches.length && included === matches.length}
                indeterminate={included > 0 && included < matches.length}
                onChange={({ target }) => toggle(matches, target.checked)}
              />
              <ActionButton
                aria-description="Clears all scenes, including hidden selections."
                disabled={pending || !selected.size}
                onClick={() => {
                  setSelected(new Set());
                  search.current?.focus();
                }}
              >
                Clear all
              </ActionButton>
            </div>
          </>
        )}
        <Fieldset
          ref={list}
          className="world-export-list"
          data-searchable={searchable || undefined}
          disabled={pending}
          onKeyDown={(event) => {
            // Enter moves from search to the first result. A held key must not submit.
            if (event.key === "Enter" && event.repeat) event.preventDefault();
          }}
        >
          <legend className={searchable ? "ui-visually-hidden" : undefined}>
            Scenes from the saved project
          </legend>
          {!matches.length && <p>No matching scenes. Try a name or ID.</p>}
          {matches.map((room) => (
            <CheckField
              key={room.id}
              label={room.label}
              checked={selected.has(room.id)}
              onChange={({ target }) => toggle([room], target.checked)}
            />
          ))}
        </Fieldset>
        <div role="status" aria-atomic="true">
          {selected.size} of {scenes.length} selected
          {hidden > 0 && ` (${hidden} hidden)`}
          {query.trim() && ` · ${matches.length} shown`}
        </div>
        {error && <p role="alert">{error}</p>}
        <DialogActions>
          <ActionButton type="button" onClick={dialog.cancel} disabled={pending}>
            Cancel
          </ActionButton>
          <ActionButton
            ref={exportButton}
            type="submit"
            variant="primary"
            disabled={pending || !selected.size}
          >
            {pending ? "Exporting…" : "Export Tiled archive"}
          </ActionButton>
        </DialogActions>
      </form>
    </WorkbenchDialog>
  );
}

function PlaytestRoutesDialog({ mode, workspace, recording, refresh, dismiss }: Props) {
  const { project, revision } = workspace.snapshot;
  const { scenes, playtestRoutes: routes = [] } = project;
  const [routeId, setRouteId] = useState(routes[0]?.id ?? "");
  const [draftId, setDraftId] = useState(() => `route-${crypto.randomUUID()}`);
  const [replaceId, setReplaceId] = useState("");
  const [name, setName] = useState("");
  const [destination, setDestination] = useState(recording?.destinationSceneId ?? "");
  const [expectation, setExpectation] = useState("destination");
  const [sequence, setSequence] = useState([{ key: 0, exit: "" }]);
  const [nextKey, setNextKey] = useState(1);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>();
  const dialog = useNativeDialog(dismiss, { pending });
  const exits =
    recording && expectation === "transitions"
      ? scenes.flatMap((scene) =>
          scene.exits.map((exit) => ({
            id: `${scene.id}/${exit.id}`,
            name: `${scene.name} · ${exit.name}`,
            transition: { sceneId: scene.id, exitId: exit.id, destination: exit.destination },
          })),
        )
      : [];

  async function runRoute() {
    setPending(true);
    setFeedback(undefined);
    try {
      const saved = await readProjectSnapshot();
      if (!saved || saved.revision !== revision)
        throw Error("The project changed on disk. Reopen this dialog after refreshing.");
      const result = runSavedPlaytestRoute(saved, routeId);
      setFeedback({ message: result.message, error: !result.passed });
    } catch (error) {
      setFeedback({ message: (error as Error).message, error: true });
    } finally {
      setPending(false);
    }
  }

  async function saveRoute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !recording || !name.trim()) return;
    const transitions = sequence.flatMap(({ exit }) => {
      const match = exits.find(({ id }) => id === exit);
      return match ? [match.transition] : [];
    });
    if (expectation === "transitions" && transitions.length !== sequence.length) return;
    setPending(true);
    setFeedback(undefined);
    const id = replaceId || draftId;
    try {
      const { sceneId, entranceId, inputs } = recording.recording;
      const response = await editorWrite(projectPath("api/project/playtest-routes"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseRevision: revision,
          route: {
            id,
            name: name.trim(),
            sceneId,
            entranceId,
            inputs,
            expect:
              expectation === "destination" ? { destinationSceneId: destination } : { transitions },
          },
        }),
      });
      if (!response.ok) throw Error((await response.text()).trim());
      refresh(decode(await response.json()));
      setRouteId(id);
      setReplaceId("");
      setDraftId(`route-${crypto.randomUUID()}`);
      setName("");
      setFeedback({ message: "Playtest route saved.", error: false });
    } catch (error) {
      setFeedback({ message: (error as Error).message, error: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <WorkbenchDialog
      {...dialog.dialogProps}
      className="world-dialog"
      aria-labelledby="playtest-routes-title"
    >
      <h2 id="playtest-routes-title">
        {mode === "save-route" ? "Save as route" : "Playtest routes"}
      </h2>
      {mode === "routes" &&
        (routes.length ? (
          <Fieldset disabled={pending}>
            <Choice
              label="Saved route"
              empty="Choose a route"
              items={routes}
              value={routeId}
              change={setRouteId}
            />
            <ActionButton type="button" onClick={() => void runRoute()} disabled={!routeId}>
              Run saved route
            </ActionButton>
          </Fieldset>
        ) : (
          <p>No saved routes yet.</p>
        ))}
      {recording ? (
        <form onSubmit={saveRoute}>
          <Fieldset disabled={pending}>
            <legend>Save last recording</legend>
            {routes.length > 0 && (
              <Choice
                label="Save as"
                empty="New route"
                items={routes}
                value={replaceId}
                change={(id) => {
                  setReplaceId(id);
                  const existing = routes.find((route) => route.id === id);
                  if (existing) setName(existing.name);
                }}
              />
            )}
            <Field label="Route name">
              <Input required value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            <Choice
              label="Expected result"
              empty="Choose a result"
              items={[
                { id: "destination", name: "Final scene" },
                { id: "transitions", name: "Transition sequence" },
              ]}
              value={expectation}
              change={setExpectation}
              required
            />
            {expectation === "destination" ? (
              <Choice
                label="Expected scene"
                empty="Choose a scene"
                items={scenes}
                value={destination}
                change={setDestination}
                required
              />
            ) : (
              <>
                {sequence.map(({ key, exit }, index) => (
                  <div key={key} className="world-actions">
                    <Choice
                      label={`Transition ${index + 1}`}
                      items={exits}
                      value={exit}
                      empty="Choose an exit"
                      required
                      change={(value) =>
                        setSequence(
                          sequence.map((step) => (step.key === key ? { key, exit: value } : step)),
                        )
                      }
                    />
                    {sequence.length > 1 && (
                      <ActionButton
                        type="button"
                        icon={<Trash2 size={14} aria-hidden="true" />}
                        aria-label={`Remove transition ${index + 1}`}
                        onClick={() => setSequence(sequence.filter((step) => step.key !== key))}
                      >
                        Remove
                      </ActionButton>
                    )}
                  </div>
                ))}
                <ActionButton
                  type="button"
                  disabled={!exits.length}
                  onClick={() => {
                    setSequence([...sequence, { key: nextKey, exit: "" }]);
                    setNextKey(nextKey + 1);
                  }}
                >
                  Add transition
                </ActionButton>
              </>
            )}
            <ActionButton type="submit" variant="primary" disabled={!name.trim()}>
              Save route
            </ActionButton>
          </Fieldset>
        </form>
      ) : (
        <p>Record inputs in Play to save a new route.</p>
      )}
      {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
      <DialogActions>
        <ActionButton type="button" onClick={dialog.cancel} disabled={pending}>
          Close
        </ActionButton>
      </DialogActions>
    </WorkbenchDialog>
  );
}
