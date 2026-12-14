import { Trash2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  artworkImage,
  loadArtworkImports,
  type ArtworkAsset,
  type ArtworkImportSummary,
} from "../artwork-model.js";
import { ConfirmationDialog } from "./confirmation-dialog.js";
import { ActionButton, WorkbenchDialog } from "./ui/controls.js";
import { Fieldset } from "./ui/fields.js";
import { useDialogTrigger } from "./ui/use-dialog-trigger.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import "./manage-imports.css";

function countLabel(count: number, unit: string) {
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

function usageLabel(pack: ArtworkImportSummary) {
  return pack.usedBy.length ? `Used in ${countLabel(pack.usedBy.length, "scene")}` : "Unused";
}

export function ManageImports({
  assets,
  revision,
  hasDrafts,
  dismiss,
  openScene,
  remove,
}: {
  assets: ArtworkAsset[];
  revision: string;
  hasDrafts: boolean;
  dismiss: () => void;
  openScene: (id: string) => void;
  remove: (packId: string, revision: string) => Promise<void>;
}) {
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof loadArtworkImports>>>();
  const [selected, setSelected] = useState<string>();
  const [confirming, setConfirming] = useState<{ pack: ArtworkImportSummary; revision: string }>();
  const deleteTrigger = useDialogTrigger(!!confirming);
  const [pending, setPending] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { dialogProps, close, cancel } = useNativeDialog(dismiss, { pending });
  const heading = useRef<HTMLHeadingElement>(null);
  const selection = useRef<HTMLButtonElement>(null);
  const focusAfterDelete = useRef(false);
  const packs = catalog?.imports ?? [];
  const pack = packs.find(({ packId }) => packId === selected) ?? packs[0];
  const preview = (id: string) => assets.find((asset) => asset.packId === id);
  const details = pack && preview(pack.packId);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload after a project revision or a deletion attempt
  useEffect(() => {
    const controller = new AbortController();
    loadArtworkImports(controller.signal)
      .then(setCatalog)
      .catch((err: Error) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [revision, attempt]);

  useLayoutEffect(() => {
    if (!focusAfterDelete.current || pending) return;
    focusAfterDelete.current = false;
    (selection.current ?? heading.current)?.focus();
  });

  async function deletePack(target: ArtworkImportSummary, baseRevision: string) {
    const index = packs.findIndex(({ packId }) => packId === target.packId);
    setPending(true);
    setError("");
    try {
      await remove(target.packId, baseRevision);
      const remaining = packs.filter(({ packId }) => packId !== target.packId);
      setSelected(remaining[Math.min(Math.max(index, 0), remaining.length - 1)]?.packId);
      setCatalog({ revision: baseRevision, imports: remaining });
      setDeleted(true);
      focusAfterDelete.current = true;
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
      setAttempt((n) => n + 1);
    }
  }

  const thumbnail = (asset?: ArtworkAsset) =>
    asset ? (
      <img alt="" src={artworkImage(asset.kind, asset.id)} />
    ) : (
      <span className="import-thumbnail-placeholder" aria-hidden="true" />
    );

  return (
    <WorkbenchDialog
      {...dialogProps}
      className="world-dialog manage-imports"
      aria-labelledby="manage-imports-title"
    >
      <header className="manage-imports-header">
        <div>
          <small>
            Asset library
            <span role="status">{deleted && !error ? " · Artwork import deleted." : ""}</span>
          </small>
          <h2 id="manage-imports-title" ref={heading} tabIndex={-1}>
            Manage imports
          </h2>
        </div>
        <ActionButton type="button" autoFocus disabled={pending} onClick={cancel}>
          Close
        </ActionButton>
      </header>
      {!catalog && !error && <p role="status">Loading imports…</p>}
      {catalog && !pack && <p role="status">No artwork imports.</p>}
      {pack && (
        <div className="manage-imports-columns">
          <Fieldset className="import-pack-list ui-preview-list" aria-label="Imported packs">
            {packs.map((item) => (
              <ActionButton
                variant="plain"
                key={item.packId}
                type="button"
                ref={pack.packId === item.packId ? selection : undefined}
                aria-pressed={pack.packId === item.packId}
                disabled={pending}
                onClick={() => {
                  setDeleted(false);
                  setSelected(item.packId);
                }}
                fullWidth
                icon={thumbnail(preview(item.packId))}
              >
                {item.name}
                <small>
                  {countLabel(item.assetCount, "asset")} · {usageLabel(item)}
                </small>
              </ActionButton>
            ))}
          </Fieldset>
          <section className="import-pack-details" aria-label="Selected import">
            <div className="import-pack-identity">
              {thumbnail(details)}
              <div>
                <h3>{pack.name}</h3>
                <small>
                  {countLabel(pack.assetCount, "asset")} · {usageLabel(pack)}
                </small>
              </div>
            </div>
            {pack.usedBy.length ? (
              <>
                <ul className="import-usage-list">
                  {pack.usedBy.map((usage) => (
                    <li key={usage.sceneId}>
                      <span>
                        {usage.name}
                        <small>
                          {[
                            usage.paintedCells && countLabel(usage.paintedCells, "painted cell"),
                            usage.actors && countLabel(usage.actors, "actor"),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </span>
                      <ActionButton
                        type="button"
                        disabled={pending}
                        aria-label={`Open scene ${usage.name}`}
                        onClick={() => {
                          close();
                          openScene(usage.sceneId);
                        }}
                      >
                        Open scene
                      </ActionButton>
                    </li>
                  ))}
                </ul>
                <p>Remove these placements to delete this import.</p>
              </>
            ) : (
              <p>No saved scenes use this import.</p>
            )}
            {hasDrafts && <p>Save or discard scene drafts before deleting imports.</p>}
            <ActionButton
              type="button"
              aria-haspopup="dialog"
              icon={<Trash2 size={14} aria-hidden="true" />}
              ref={deleteTrigger}
              disabled={pending || hasDrafts || !!pack.usedBy.length || !catalog}
              onClick={() => {
                setDeleted(false);
                if (catalog) setConfirming({ pack, revision: catalog.revision });
              }}
            >
              {pending ? "Deleting…" : "Delete import"}
            </ActionButton>
          </section>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {confirming && catalog && (
        <ConfirmationDialog
          title={`Delete ${confirming.pack.name}?`}
          message={`This removes all ${countLabel(confirming.pack.assetCount, "asset")} in this import from the project.`}
          action="Delete import"
          close={() => setConfirming(undefined)}
          confirm={() => void deletePack(confirming.pack, confirming.revision)}
        />
      )}
    </WorkbenchDialog>
  );
}
