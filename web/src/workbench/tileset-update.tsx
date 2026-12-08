import { useState, type FormEvent } from "react";
import type { Workspace } from "../model.js";
import { applyTilesetUpdate, reviewTilesetUpdate, type TilesetReview } from "./world-service.js";
import { ActionButton, DialogSurface } from "./ui/controls.js";
import { FieldLabel, Input } from "./ui/fields.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";

export function TilesetChanges({ review }: { review: TilesetReview }) {
  return review.changes.length ? (
    <ul className="tileset-changes">
      {review.changes.map(({ cell, tileId, scenes }) => (
        <li key={tileId}>
          Cell {cell.x + 1}, {cell.y + 1} ·{" "}
          {scenes.length ? scenes.map(({ name }) => name).join(", ") : "Unused"}
        </li>
      ))}
    </ul>
  ) : (
    <p>The replacement has the same pixels.</p>
  );
}

export function TilesetUpdateDialog({
  workspace,
  pack,
  dismiss,
  changed,
}: {
  workspace: Workspace;
  pack: { id: string; name: string };
  dismiss: () => void;
  changed: () => void;
}) {
  const [review, setReview] = useState<{ report: TilesetReview; png: File }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { dialogProps, close, cancel } = useNativeDialog(dismiss, { pending });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const png = review?.png ?? new FormData(event.currentTarget).get("png");
    if (!(png instanceof File) || !png.name) return;
    setPending(true);
    setError("");
    try {
      if (review) {
        await applyTilesetUpdate(workspace, review.report, png);
        changed();
        close();
      } else {
        const report = await reviewTilesetUpdate(pack.id, workspace.snapshot.revision, png);
        setReview({ report, png });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <DialogSurface
      {...dialogProps}
      className="modal world-dialog"
      aria-labelledby="tileset-update-title"
    >
      <form onSubmit={submit}>
        <h2 id="tileset-update-title">Update {pack.name} from PNG</h2>
        <FieldLabel>
          Replacement PNG
          <Input
            type="file"
            name="png"
            accept="image/png,.png"
            required
            disabled={pending}
            onChange={() => {
              setReview(undefined);
              setError("");
            }}
          />
        </FieldLabel>
        {review && <TilesetChanges review={review.report} />}
        {error && <p role="alert">{error}</p>}
        <div className="world-actions">
          <ActionButton variant="plain" type="button" onClick={cancel} disabled={pending}>
            Cancel
          </ActionButton>
          <ActionButton
            variant="primary"
            type="submit"
            disabled={pending || review?.report.changes.length === 0}
          >
            {review ? "Apply update" : "Review changes"}
          </ActionButton>
        </div>
      </form>
    </DialogSurface>
  );
}
