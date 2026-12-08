import type { ExternalWorldChange } from "../world-refresh.js";
import { ActionButton, DialogSurface } from "./ui/controls.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";

export function ExternalWorldReview({
  changes,
  dismiss,
  resolve,
}: {
  changes: ExternalWorldChange[];
  dismiss: () => void;
  resolve: (keepPositions: boolean) => void;
}) {
  const { dialogProps, close, cancel } = useNativeDialog(dismiss);
  const positionConflict = changes.some(({ overlaps }) => overlaps.includes("map position"));

  function apply(keepPositions: boolean) {
    resolve(keepPositions);
    close();
  }

  return (
    <DialogSurface
      {...dialogProps}
      className="modal world-dialog"
      aria-labelledby="external-world-title"
    >
      <h2 id="external-world-title">External changes</h2>
      {changes.length ? (
        <ul>
          {changes.map(({ sceneId, name, changes, overlaps }) => (
            <li key={sceneId ?? "project"}>
              <strong>{name}</strong> · {changes.join(", ")}
              {overlaps.length > 0 && <div>Overlaps local edits · {overlaps.join(", ")}</div>}
            </li>
          ))}
        </ul>
      ) : (
        <p>The saved revision changed.</p>
      )}
      {changes.some(
        ({ changes, overlaps }) =>
          changes.includes("scene removed") && overlaps.includes("map position"),
      ) && <p>A draft position for a removed scene will be cleared when you load the changes.</p>}
      <div className="world-actions">
        <ActionButton type="button" variant="plain" onClick={cancel}>
          Defer
        </ActionButton>
        {positionConflict && (
          <ActionButton type="button" onClick={() => apply(false)}>
            Use saved positions
          </ActionButton>
        )}
        <ActionButton type="button" variant="primary" onClick={() => apply(true)}>
          {positionConflict ? "Keep local positions" : "Load external changes"}
        </ActionButton>
      </div>
    </DialogSurface>
  );
}
