import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ArtworkImportRequest } from "./world-service.js";

export function ArtworkImport({
  initialKind,
  upload,
  dismiss,
}: {
  initialKind: "tiles" | "sprite";
  upload: (request: ArtworkImportRequest) => Promise<void>;
  dismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef<string>(undefined);
  const [kind, setKind] = useState(initialKind);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function close() {
    dialog.current?.close();
    dismiss();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (importing) return;
    const png = new FormData(event.currentTarget).get("png");
    if (!(png instanceof File) || !png.name) return;
    const retry = requestId.current !== undefined;
    requestId.current ??= `import-${crypto.randomUUID().replaceAll("-", "")}`;
    const id = requestId.current;
    setImporting(true);
    setError("");
    try {
      await upload({ id, kind, png, retry });
      close();
    } catch (err) {
      setError((err as Error).message);
      setImporting(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal world-dialog"
      aria-labelledby="scene-import-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!importing) close();
      }}
    >
      <form onSubmit={submit}>
        <h2 id="scene-import-title">Import PNG artwork</h2>
        <fieldset disabled={importing}>
          <label>
            Import format
            <select
              value={kind}
              aria-describedby="scene-import-guidance"
              onChange={(event) => {
                requestId.current = undefined;
                setKind(event.currentTarget.value === "sprite" ? "sprite" : "tiles");
              }}
            >
              <option value="tiles">PNG tilesheet</option>
              <option value="sprite">Single sprite PNG</option>
            </select>
          </label>
          <span id="scene-import-guidance">
            {kind === "tiles"
              ? "The sheet is split into 8×8 tiles."
              : "The whole PNG becomes one sprite."}
          </span>
          <label>
            PNG image
            <input
              type="file"
              name="png"
              accept="image/png,.png"
              required
              onChange={() => {
                requestId.current = undefined;
              }}
            />
          </label>
        </fieldset>
        <p role="status">{importing ? "Importing artwork…" : ""}</p>
        {error && <p role="alert">{error}</p>}
        <div className="world-actions">
          <button type="button" onClick={close} disabled={importing}>
            Cancel
          </button>
          <button type="submit" className="world-primary" disabled={importing}>
            Import
          </button>
        </div>
      </form>
    </dialog>
  );
}
