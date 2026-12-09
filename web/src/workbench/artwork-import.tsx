import { Fieldset, FieldLabel, Select, Input } from "./ui/fields.js";
import { DialogSurface, ActionButton } from "./ui/controls.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { useRef, useState, type FormEvent } from "react";
import type { ArtworkImportRequest, ArtworkImportSource } from "./world-service.js";

const guidance = {
  tiled: "Choose a Tiled tileset and its referenced PNG. Import 8×8 tiles or 16×16 stamps.",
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
  const requestId = useRef<string>(undefined);
  const [kind, setKind] = useState<ArtworkImportRequest["kind"]>(initialKind);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  const { dialogProps, close, cancel } = useNativeDialog(dismiss, { pending: importing });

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
    if (kind === "gbc-atlas" || kind === "tiled") {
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
    <DialogSurface
      {...dialogProps}
      className="modal world-dialog"
      aria-labelledby="scene-import-title"
    >
      <form onSubmit={submit} autoComplete="off">
        <h2 id="scene-import-title">
          {kind === "tiled"
            ? "Import Tiled tileset"
            : initialKind === "sprite" && kind === "sprite"
              ? "Import sprite"
              : "Import artwork"}
        </h2>
        <Fieldset disabled={importing}>
          <FieldLabel>
            Import format
            <Select
              data-1p-ignore=""
              value={kind}
              aria-describedby="scene-import-guidance"
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (
                  value === "tiles" ||
                  value === "sprite" ||
                  value === "gbc-atlas" ||
                  value === "tiled"
                ) {
                  changeFiles();
                  setKind(value);
                }
              }}
            >
              <option value="tiles">PNG tilesheet</option>
              <option value="sprite">Single sprite PNG</option>
              <option value="gbc-atlas">GBC Atlas pack</option>
              <option value="tiled">Tiled tileset (.tsj or .tsx)</option>
            </Select>
          </FieldLabel>
          <span id="scene-import-guidance">{guidance[kind]}</span>
          {kind === "tiled" && (
            <FieldLabel>
              Tiled tileset
              <Input
                type="file"
                name="manifest"
                accept=".tsj,.tsx"
                required
                onChange={changeFiles}
              />
            </FieldLabel>
          )}
          <FieldLabel>
            {kind === "tiled" ? "Referenced PNG" : "PNG image"}
            <Input
              type="file"
              data-1p-ignore=""
              name="png"
              accept="image/png,.png"
              required
              onChange={changeFiles}
            />
          </FieldLabel>
          {kind === "gbc-atlas" && (
            <FieldLabel>
              Atlas manifest
              <Input
                type="file"
                data-1p-ignore=""
                name="manifest"
                accept=".json,application/json"
                required
                onChange={changeFiles}
              />
            </FieldLabel>
          )}
        </Fieldset>
        <p role="status">{importing ? "Importing artwork…" : ""}</p>
        {error && <p role="alert">{error}</p>}
        <div className="world-actions">
          <ActionButton variant="plain" type="button" onClick={cancel} disabled={importing}>
            Cancel
          </ActionButton>
          <ActionButton variant="primary" type="submit" disabled={importing}>
            Import
          </ActionButton>
        </div>
      </form>
    </DialogSurface>
  );
}
