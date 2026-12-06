import { useId, useRef, useState } from "react";
import type { Scene, Snapshot, Workspace } from "../model.js";
import { ActionButton, DialogSurface } from "./ui/controls.js";
import { CheckField, Field, Fieldset, Textarea } from "./ui/fields.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { readProjectSnapshot, RevisionConflict, saveSceneMigration } from "./world-service.js";

export type Migration = { kind: "grid"; scene: Scene } | { kind: "batch" | "layout" };

export function MigrationDialog({
  workspace,
  migration,
  close,
  refresh,
  setSaving,
}: {
  workspace: Workspace;
  migration: Migration;
  close: () => void;
  refresh: (snapshot: Snapshot) => void;
  setSaving: (saving: boolean) => void;
}) {
  const title = useId();
  const help = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [chooseLayoutScope, setChooseLayoutScope] = useState(false);
  const [text, setText] = useState("");
  const [baseRevision, setBaseRevision] = useState(workspace.snapshot.revision);
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const layout = migration.kind === "layout";
  const grid = migration.kind === "grid";
  const {
    dialogProps,
    cancel,
    close: finish,
  } = useNativeDialog(close, {
    pending,
    initialFocus: layout ? cancelButton : input,
  });

  async function review() {
    setPending(true);
    try {
      const snapshot = await readProjectSnapshot();
      if (!snapshot) throw Error("The project is unavailable.");
      if (grid && !snapshot.project.scenes.some(({ id }) => id === migration.scene.id))
        throw Error("The scene was removed. Close this dialog to return to the project.");
      if (layout) {
        const present = new Set(snapshot.project.scenes.map(({ id }) => id));
        const surviving = selected.filter((id) => present.has(id));
        if (surviving.length !== selected.length) {
          setSelected(surviving);
          setChooseLayoutScope(surviving.length === 0);
        }
      }
      refresh(snapshot);
      setBaseRevision(snapshot.revision);
      setConflict(false);
      setError("");
      setNotice("Latest revision loaded. Review your entries and submit again.");
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setPending(false);
    }
  }

  async function submit() {
    if (pending || conflict || chooseLayoutScope) return;
    setError("");
    setNotice("");
    setPending(true);
    setSaving(true);
    try {
      const data: unknown = layout ? { sceneIds: selected } : JSON.parse(text);
      if (!data || typeof data !== "object" || Array.isArray(data))
        throw Error("Enter a JSON object.");
      if (grid && (!("rows" in data) || !("legend" in data)))
        throw Error("Enter a grid with rows and a legend.");
      if (migration.kind === "batch" && !("scenes" in data))
        throw Error("Enter a scene batch with a scenes array.");
      const next = await saveSceneMigration(
        layout
          ? "layout"
          : grid
            ? `scenes/${encodeURIComponent(migration.scene.id)}/grid`
            : "scenes/batch",
        baseRevision,
        grid ? { grid: data } : data,
      );
      refresh(next);
      finish();
    } catch (error) {
      setConflict(error instanceof RevisionConflict);
      setError(error instanceof SyntaxError ? "Enter valid JSON." : (error as Error).message);
    } finally {
      setSaving(false);
      setPending(false);
    }
  }

  return (
    <DialogSurface
      {...dialogProps}
      className="modal world-dialog world-styled-dialog"
      aria-labelledby={title}
      aria-describedby={help}
    >
      <h2 id={title}>
        {layout ? "Arrange World map" : grid ? "Import blockout grid" : "Import scenes"}
      </h2>
      <p id={help}>
        {layout
          ? "Choose the cards to move. With no selection, all cards are arranged."
          : grid
            ? `Replace the saved blockout in ${migration.scene.name}. Enter one character per tile in rows and map each character in the legend.`
            : "Paste scene definitions in a JSON object with a scenes array. Use stable scene and entrance IDs for exits."}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        aria-busy={pending}
      >
        {layout ? (
          <Fieldset aria-label="Scene cards" disabled={pending}>
            {workspace.snapshot.project.scenes.map((scene) => (
              <CheckField
                key={scene.id}
                label={scene.name}
                checked={selected.includes(scene.id)}
                onChange={(event) => {
                  setSelected(
                    event.target.checked
                      ? [...selected, scene.id]
                      : selected.filter((id) => id !== scene.id),
                  );
                  setChooseLayoutScope(false);
                }}
              />
            ))}
          </Fieldset>
        ) : (
          <Field label={grid ? "Grid JSON" : "Scene batch JSON"}>
            <Textarea
              ref={input}
              required
              rows={8}
              spellCheck={false}
              value={text}
              readOnly={pending}
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
        )}
        {chooseLayoutScope ? (
          <p role="status">The selected cards were removed. Choose which cards to arrange.</p>
        ) : (
          notice && <p role="status">{notice}</p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="world-actions">
          <ActionButton ref={cancelButton} type="button" disabled={pending} onClick={cancel}>
            Cancel
          </ActionButton>
          {conflict ? (
            <ActionButton type="button" disabled={pending} onClick={() => void review()}>
              Review latest
            </ActionButton>
          ) : chooseLayoutScope ? (
            <ActionButton
              type="button"
              disabled={pending}
              onClick={() => setChooseLayoutScope(false)}
            >
              Use all cards
            </ActionButton>
          ) : (
            <ActionButton type="submit" variant="primary" disabled={pending}>
              {layout ? "Arrange cards" : "Import"}
            </ActionButton>
          )}
        </div>
      </form>
    </DialogSurface>
  );
}
