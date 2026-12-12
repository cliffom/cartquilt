import { useState, useRef } from "react";
import type { Actor, Snapshot, Workspace } from "../model.js";
import type { ExternalWorldChange } from "../world-refresh.js";
import { ActionButton, DialogActions, Disclosure, WorkbenchDialog } from "./ui/controls.js";
import { Field, Select } from "./ui/fields.js";
import { useDialogTrigger } from "./ui/use-dialog-trigger.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { actorRevertBlocker, revertActorChange } from "./world-service.js";

export type ExternalSave = {
  revision: string;
  baseRevision: string;
  changes: ExternalWorldChange[];
};

type Props = {
  workspace: Workspace;
  external?: ExternalSave;
  disabled: boolean;
  refresh: (next: Snapshot) => void;
};

export function ActorReceipts(props: Props) {
  const [open, setOpen] = useState(false);
  const trigger = useDialogTrigger(open);
  const latest = props.workspace.snapshot.actorReceipts?.[0];
  const external =
    props.external?.revision === props.workspace.snapshot.revision ? props.external : undefined;
  if (!latest && !external && !open) return null;
  const label = external
    ? "External save"
    : latest?.origin === "Editor"
      ? "Reverted change"
      : "Agent change";
  return (
    <>
      <span role="status" className="ui-visually-hidden">
        {label} · {latest && !external ? latest.sceneId : external?.revision.slice(0, 8)}
      </span>
      <ActionButton
        variant="plain"
        ref={trigger}
        aria-haspopup="dialog"
        disabled={props.disabled}
        onClick={() => setOpen(true)}
      >
        {label}
      </ActionButton>
      {open && <ReceiptDialog {...props} external={external} dismiss={() => setOpen(false)} />}
    </>
  );
}

function position(actor?: Actor) {
  return actor ? `(${actor.x}, ${actor.y}) px` : "Absent";
}
function footprint(actor?: Actor) {
  const f = actor?.footprint;
  return f ? `footprint ${f.width} × ${f.height} px at (${f.x}, ${f.y})` : "no footprint";
}

function ReceiptDialog({
  workspace,
  external,
  refresh,
  disabled,
  dismiss,
}: Props & { dismiss: () => void }) {
  const [saved] = useState(workspace.snapshot);
  const entries = saved.actorReceipts ?? [];
  const [id, setId] = useState(external ? "" : entries[0]?.id);
  const entry = entries.find((r) => r.id === id);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const done = useRef<HTMLButtonElement>(null);
  const { dialogProps, cancel, close } = useNativeDialog(dismiss, { pending, initialFocus: done });
  const room = saved.project.scenes.find((s) => s.id === entry?.sceneId);
  const blocker = entry ? actorRevertBlocker(workspace, entry) : undefined;
  async function revert() {
    if (!entry || pending || disabled || blocker) return;
    setPending(true);
    setError("");
    try {
      const next = await revertActorChange(workspace, entry, saved.revision);
      refresh(next);
      close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <WorkbenchDialog
      {...dialogProps}
      className="world-dialog actor-receipt"
      aria-labelledby="receipt-title"
    >
      <h2 id="receipt-title">Saved changes</h2>
      {entries.length + Number(!!external) > 1 && (
        <Field label="Compare change">
          <Select
            disabled={pending}
            value={id}
            onChange={(e) => {
              setId(e.target.value);
              setError("");
            }}
          >
            {external && <option value="">External save · {external.revision.slice(0, 8)}</option>}
            {entries.map((r) => (
              <option key={r.id} value={r.id}>
                {r.origin} · {r.sceneId} · {r.revision.slice(0, 8)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {entry ? (
        <>
          <p>
            <strong>
              {entry.origin} · {entry.reverts ? "Reverted sprite edit" : "Edited sprites"}
            </strong>
          </p>
          <p>
            {room?.name} · {entry.sceneId}
          </p>
          <ul className="project-drafts">
            {entry.effects.map(({ id, before, after }) => (
              <li key={id}>
                <strong>
                  {after?.name ?? before?.name} · {id}
                </strong>
                <div>
                  {position(before)} → {position(after)}
                </div>
                {(before?.footprint || after?.footprint) && (
                  <div>
                    {before && after && footprint(before) !== footprint(after)
                      ? `${footprint(before)} → ${footprint(after)}`
                      : footprint(after ?? before)}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <Disclosure label={`${entry.baseRevision.slice(0, 8)} → ${entry.revision.slice(0, 8)}`}>
            <p>Operation · {entry.operation}</p>
            <p>Receipt · {entry.id}</p>
            <p>Before · {entry.baseRevision}</p>
            <p>After · {entry.revision}</p>
            <p>Current · {saved.revision}</p>
          </Disclosure>
          <p role="status">
            {pending
              ? "Reverting…"
              : (blocker ?? "Revert saves a new change and keeps unrelated edits.")}
          </p>
        </>
      ) : (
        external && (
          <>
            <p>
              External save · {external.baseRevision.slice(0, 8)} → {external.revision.slice(0, 8)}
            </p>
            <ul>
              {external.changes.map((item) => (
                <li key={item.sceneId ?? "project"}>
                  {item.name} · {item.changes.join(", ")}
                </li>
              ))}
            </ul>
            <p>This save has no verified sprite batch to revert.</p>
          </>
        )
      )}
      {error && <p role="alert">{error}</p>}
      <DialogActions>
        <ActionButton ref={done} disabled={pending} onClick={cancel}>
          Close
        </ActionButton>
        {entry && !blocker && (
          <ActionButton variant="primary" disabled={pending || disabled} onClick={revert}>
            Revert this change
          </ActionButton>
        )}
      </DialogActions>
    </WorkbenchDialog>
  );
}
