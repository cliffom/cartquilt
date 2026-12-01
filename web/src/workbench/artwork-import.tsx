import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ArtworkImportRequest, ArtworkImportSource } from "./world-service.js";

const guidance = {
  tiles: "The sheet is split into 8×8 tiles.",
  sprite: "The whole PNG becomes one sprite.",
  "gbc-atlas": "Choose the atlas PNG and its matching v1 .atlas.json file.",
};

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
  const [kind, setKind] = useState<ArtworkImportRequest["kind"]>(initialKind);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function close() {
    dialog.current?.close();
    dismiss();
  }

  function changeFiles() {
    requestId.current = undefined;
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (importing) return;
    const files = new FormData(event.currentTarget);
    const png = files.get("png");
    if (!(png instanceof File) || !png.name) return;
    let format: ArtworkImportSource;
    if (kind === "gbc-atlas") {
      const manifest = files.get("manifest");
      if (!(manifest instanceof File) || !manifest.name) return;
      format = { kind, manifest };
    } else {
      format = { kind };
    }
    const retry = requestId.current !== undefined;
    requestId.current ??= `import-${crypto.randomUUID().replaceAll("-", "")}`;
    const id = requestId.current;
    setImporting(true);
    setError("");
    try {
      await upload({ id, png, retry, ...format });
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
      <form onSubmit={submit} autoComplete="off">
        <h2 id="scene-import-title">
          {initialKind === "sprite" && kind === "sprite" ? "Import sprite" : "Import PNG artwork"}
        </h2>
        <fieldset disabled={importing}>
          <label>
            Import format
            <select
              data-1p-ignore=""
              value={kind}
              aria-describedby="scene-import-guidance"
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (value === "tiles" || value === "sprite" || value === "gbc-atlas") {
                  changeFiles();
                  setKind(value);
                }
              }}
            >
              <option value="tiles">PNG tilesheet</option>
              <option value="sprite">Single sprite PNG</option>
              <option value="gbc-atlas">GBC Atlas pack</option>
            </select>
          </label>
          <span id="scene-import-guidance">{guidance[kind]}</span>
          <label>
            PNG image
            <input
              type="file"
              data-1p-ignore=""
              name="png"
              accept="image/png,.png"
              required
              onChange={changeFiles}
            />
          </label>
          {kind === "gbc-atlas" && (
            <label>
              Atlas manifest
              <input
                type="file"
                data-1p-ignore=""
                name="manifest"
                accept=".json,application/json"
                required
                onChange={changeFiles}
              />
            </label>
          )}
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
