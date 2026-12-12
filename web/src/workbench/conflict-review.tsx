import { sceneTypes } from "../blockout-model.js";
import { Fieldset } from "./ui/fields.js";
import { useLayoutEffect, useRef, useState } from "react";
import type { Scene, SceneDocument, SceneLayer } from "../model.js";
import { pixelsPerTile } from "../project-constants.js";
import { ActionButton, DialogActions, SegmentedChoice, WorkbenchDialog } from "./ui/controls.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { useDialogTrigger } from "./ui/use-dialog-trigger.js";
import { PopoverChoice } from "./ui/popover-choice.js";
import { SceneImage } from "./world-map.js";
import { downloadDraft } from "./draft-download.js";

type Props = { saved: Scene; doc: SceneDocument; projectId: string; target: SceneLayer };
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
  saved,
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
  const { dialogProps, cancel } = useNativeDialog(dismiss, { pending });
  const viewport = useRef<HTMLFieldSetElement>(null);
  useLayoutEffect(() => {
    const view = viewport.current;
    if (view) view.scrollTo(framing.x - view.clientWidth / 2, framing.y - view.clientHeight / 2);
  }, [framing]);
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
  const draft = doc.scene;
  const scene = version === "saved" ? saved : draft;
  const artwork = target === "tileLayers";
  const label = artwork ? "artwork" : "blockout";
  const choices = new Map<string, string>();
  if (artwork)
    for (const layer of [...saved.tileLayers, ...draft.tileLayers])
      choices.set(layer.id, layer.name);
  const names = new Map<string, number>();
  for (const name of choices.values()) names.set(name, (names.get(name) ?? 0) + 1);
  const layers = layerId ? scene.tileLayers.filter((l) => l.id === layerId) : scene.tileLayers;
  return (
    <WorkbenchDialog {...dialogProps} aria-label={`Compare ${label}`} className="scene-comparison">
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
        {artwork && choices.size > 0 && (
          <PopoverChoice
            label="Compare artwork layer"
            menuLabel="Artwork layers to compare"
            hideLabel
            value={layerId}
            disabled={false}
            items={[
              { id: "", name: "All visible layers" },
              ...[...choices].map(([id, name]) => ({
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
          </div>
        </Fieldset>
        <figcaption aria-live="polite">
          <strong>
            {version === "saved" ? `Saved ${label} at conflict` : `Your ${label} draft`}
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
      <footer>
        <span>Defer keeps your draft open and leaves the saved scene unchanged.</span>
        <DialogActions>
          <ActionButton onClick={cancel} disabled={pending}>
            Defer
          </ActionButton>
          <ActionButton onClick={recover} disabled={pending}>
            Download draft
          </ActionButton>
        </DialogActions>
      </footer>
      {error && <p role="alert">{error}</p>}
    </WorkbenchDialog>
  );
}
