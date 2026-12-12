import { sceneTypes, terrainKinds } from "../blockout-model.js";
import { Fieldset } from "./ui/fields.js";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Scene, SceneDocument, SceneLayer } from "../model.js";
import { pixelsPerTile } from "../project-constants.js";
import { ActionButton, DialogActions, SegmentedChoice, WorkbenchDialog } from "./ui/controls.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { useDialogTrigger } from "./ui/use-dialog-trigger.js";
import { PopoverChoice } from "./ui/popover-choice.js";
import { SceneImage } from "./world-map.js";
import { downloadDraft } from "./draft-download.js";
import {
  type BlockoutReview,
  type ResolutionSide,
  reviewBlockout,
  RevisionConflict,
} from "./world-service.js";

type Props = {
  saveResolution: (review: BlockoutReview, sides: ResolutionSide[]) => Promise<void>;
  saved: Scene;
  doc: SceneDocument;
  projectId: string;
  target: SceneLayer;
};
type Framing = { tile: number; x: number; y: number };

export function ConflictReview({ disabled, ...props }: Props & { disabled: boolean }) {
  const [framing, setFraming] = useState<Framing>();
  const trigger = useDialogTrigger(!!framing);
  function open() {
    // Sample the rendered plane, including fitted zoom and free-pan margins.
    // Review never writes back to the Workspace camera.
    const viewport = trigger.current?.closest(".scene-desk")?.querySelector(".blockout-viewport");
    const plane = viewport?.querySelector(".blockout-plane")?.getBoundingClientRect();
    if (!viewport || !plane) return;
    const view = viewport.getBoundingClientRect();
    setFraming({
      tile: Math.max(pixelsPerTile, Math.round(plane.width / props.doc.scene.width)),
      x: view.left + viewport.clientWidth / 2 - plane.left,
      y: view.top + viewport.clientHeight / 2 - plane.top,
    });
  }
  return (
    <>
      <ActionButton ref={trigger} aria-haspopup="dialog" onClick={open} disabled={disabled}>
        Review {props.target === "blockout" ? "blockout" : "artwork"} conflict
      </ActionButton>
      {framing && <Comparison {...props} framing={framing} dismiss={() => setFraming(undefined)} />}
    </>
  );
}

function Comparison({
  saved: atConflict,
  saveResolution,
  doc,
  projectId,
  target,
  framing,
  dismiss,
}: Props & { framing: Framing; dismiss: () => void }) {
  const [version, setVersion] = useState<"saved" | "draft">("saved");
  const [layerId, setLayerId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { dialogProps, cancel, close } = useNativeDialog(dismiss, { pending });
  const viewport = useRef<HTMLFieldSetElement>(null);
  useLayoutEffect(() => {
    const view = viewport.current;
    if (view) view.scrollTo(framing.x - view.clientWidth / 2, framing.y - view.clientHeight / 2);
  }, [framing]);
  const [comparison, setComparison] = useState<Awaited<ReturnType<typeof reviewBlockout>>>();
  const review = comparison && "input" in comparison ? comparison : undefined;
  const [problem, setProblem] = useState("");
  const [choices, setChoices] = useState<ResolutionSide[]>([]);
  const summaryId = useId();
  const [current, setCurrent] = useState(0);
  const saved = comparison?.saved ?? atConflict;
  useEffect(() => {
    if (target !== "blockout" || review || problem) return;
    let ignore = false;
    void reviewBlockout(projectId, doc)
      .then((result) => {
        if (!ignore) {
          setComparison(result);
          if ("problem" in result && result.problem) setProblem(result.problem);
        }
      })
      .catch((err: Error) => {
        if (!ignore) setProblem(err.message);
      });
    return () => {
      ignore = true;
    };
  }, [doc, target, projectId, review, problem]);
  const selected = review?.conflicts[current];
  useLayoutEffect(() => {
    if (selected)
      viewport.current
        ?.querySelector("[data-current=true]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected]);
  async function apply() {
    if (pending || !review) return;
    setPending(true);
    setError("");
    try {
      await saveResolution(review, choices);
      close();
    } catch (err) {
      if (err instanceof RevisionConflict) {
        setComparison(undefined);
        setProblem("");
        setVersion("saved");
        setCurrent(0);
        setChoices([]);
        setError("Another writer saved. Review the updated cells and choose again.");
        viewport.current?.focus();
      } else if (doc.pendingLayers.blockout?.resolution) {
        setComparison(undefined);
        setProblem("Resolution outcome unconfirmed.");
        setError("Defer and use Save blockout to check the saved revision.");
        viewport.current?.focus();
      } else setError((err as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function recover() {
    setPending(true);
    setError("");
    try {
      await downloadDraft(projectId, doc);
    } catch (err) {
      setError(`Could not save the draft. ${(err as Error).message}`);
    } finally {
      setPending(false);
    }
  }
  const draft = review ? { ...doc.scene, blockout: review.input.draft } : doc.scene;
  const scene = version === "saved" ? saved : draft;
  const artwork = target === "tileLayers";
  const label = artwork ? "artwork" : "blockout";
  const layerChoices = new Map<string, string>();
  if (artwork)
    for (const layer of [...saved.tileLayers, ...draft.tileLayers])
      layerChoices.set(layer.id, layer.name);
  const names = new Map<string, number>();
  for (const name of layerChoices.values()) names.set(name, (names.get(name) ?? 0) + 1);
  const layers = layerId ? scene.tileLayers.filter((l) => l.id === layerId) : scene.tileLayers;
  const unresolved = (review?.conflicts.length ?? 0) - choices.filter(Boolean).length;
  return (
    <WorkbenchDialog
      {...dialogProps}
      aria-label={`Compare ${label}`}
      className="scene-comparison"
      aria-describedby={artwork ? undefined : summaryId}
      data-disputed={!!selected}
    >
      <div className="scene-comparison-controls">
        <h2>
          {draft.name} · {artwork ? "Artwork" : "Blockout"}
        </h2>
        <SegmentedChoice
          label="Version"
          value={version}
          onChange={setVersion}
          options={[
            { value: "saved", label: "Saved" },
            { value: "draft", label: "Draft" },
          ]}
        />
        {artwork && layerChoices.size > 0 && (
          <PopoverChoice
            label="Compare artwork layer"
            menuLabel="Artwork layers to compare"
            hideLabel
            value={layerId}
            disabled={false}
            items={[
              { id: "", name: "All visible layers" },
              ...[...layerChoices].map(([id, name]) => ({
                id,
                name: names.get(name) === 1 ? name : `${name} (${id})`,
              })),
            ]}
            change={setLayerId}
          />
        )}
      </div>
      <figure>
        <Fieldset
          ref={viewport}
          className="scene-comparison-scroll"
          aria-label="Comparison canvas"
          tabIndex={0}
        >
          <div
            className="scene-comparison-plane"
            style={{ width: scene.width * framing.tile, height: scene.height * framing.tile }}
          >
            <SceneImage
              showOverrides={!artwork}
              scene={{
                ...scene,
                art: "",
                actors: [],
                entrances: [],
                exits: [],
                blockout: artwork
                  ? { ...scene.blockout, terrain: [], elements: [], collisionOverrides: [] }
                  : scene.blockout,
                tileLayers: !artwork
                  ? []
                  : layerId
                    ? layers.map((layer) => ({ ...layer, hidden: false }))
                    : layers,
              }}
            />
            {review?.conflicts.map(({ x, y }, i) => (
              <span
                key={`${x},${y}`}
                className="scene-disputed-cell"
                aria-hidden="true"
                data-current={current === i}
                style={{
                  left: x * framing.tile,
                  top: y * framing.tile,
                  width: framing.tile,
                  height: framing.tile,
                }}
              />
            ))}
          </div>
        </Fieldset>
        <figcaption aria-live="polite">
          <strong>
            {version === "saved" ? `Saved ${label} at conflict` : `Your ${label} draft`}
            {review && version === "saved" && ` · ${review.input.baseRevision.slice(0, 8)}`}
          </strong>
          {!artwork ? (
            <span>
              {sceneTypes[scene.blockout.profile]} · {scene.blockout.terrain.length} terrain regions
              · {scene.blockout.elements.length} markers and guides ·{" "}
              {scene.blockout.collisionOverrides?.length ?? 0} override regions
            </span>
          ) : layers.length ? (
            <ul className="scene-comparison-layers" aria-label="Artwork layers">
              {layers.map((layer) => (
                <li key={layer.id}>
                  {layer.name}
                  {layer.hidden ? " (hidden)" : ""}
                </li>
              ))}
            </ul>
          ) : (
            <span>{layerId ? "Layer absent" : "No artwork layers"}</span>
          )}
        </figcaption>
      </figure>
      {!artwork && (
        <div className="scene-resolution">
          <div id={summaryId} role="status">
            {review ? (
              <>
                <strong>
                  {review.conflicts.length
                    ? `${unresolved} of ${review.conflicts.length} disputed tiles left`
                    : "No disputed tiles"}
                </strong>{" "}
                · Kept automatically · {review.savedOnly} saved only · {review.draftOnly} draft only
                · {review.identical} matching
              </>
            ) : problem ? (
              `Compare only. ${problem} Download the draft to recover your work.`
            ) : (
              "Checking saved terrain…"
            )}
          </div>
          {review && selected && (
            <ol className="scene-disputed-cells" aria-label="Disputed terrain">
              {review.conflicts.map(({ x, y, baseline, saved, draft }, i) => {
                const label = `Tile ${x}, ${y} · Originally ${baseline ? terrainKinds[baseline] : "unpainted"}`;
                return (
                  <li key={`${x},${y}`} onFocus={() => setCurrent(i)}>
                    <span>{label}</span>
                    <SegmentedChoice<ResolutionSide | "">
                      label={label}
                      value={choices[i] ?? ""}
                      options={[
                        {
                          value: "saved",
                          label: `Saved · ${terrainKinds[saved]}`,
                          disabled: pending,
                        },
                        {
                          value: "draft",
                          label: `Draft · ${terrainKinds[draft]}`,
                          disabled: pending,
                        },
                      ]}
                      onChange={(side) => {
                        if (!side) return;
                        setError("");
                        setCurrent(i);
                        const next = choices.slice();
                        next[i] = side;
                        setChoices(next);
                      }}
                    />
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
      <footer>
        <span>Defer keeps your draft open and leaves the saved scene unchanged.</span>
        <DialogActions>
          <ActionButton onClick={cancel} disabled={pending}>
            Defer
          </ActionButton>
          <ActionButton onClick={recover} disabled={pending}>
            Download draft
          </ActionButton>
          {review && (
            <ActionButton
              variant="primary"
              disabled={pending || unresolved !== 0}
              onClick={() => void apply()}
            >
              Save resolution
            </ActionButton>
          )}
        </DialogActions>
      </footer>
      {error && <p role="alert">{error}</p>}
    </WorkbenchDialog>
  );
}
