import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { artworkImage } from "../artwork-model.js";
import type { Actor, Point, Scene, SceneDocument } from "../model.js";
import { spritePositionRange } from "../sprite-editing.js";
import { ActionButton, InspectorHeading } from "./ui/controls.js";
import { NumberField } from "./ui/fields.js";

type InspectorProps = {
  scene: Scene;
  initialScrollTop?: number;
  rememberScroll: (top: number) => void;
  selected: readonly Actor[];
  selectedIds: ReadonlySet<string>;
  disabled: boolean;
  dirty: boolean;
  positionPending: (input: SceneDocument["actorPositionInput"]) => void;
  inspect: (id: string) => void;
  move: (ids: string[], delta: Point) => boolean;
  properties: (id: string, trigger: HTMLElement) => void;
};

export function finishActorPosition() {
  document.querySelector<HTMLInputElement>("[data-actor-input-pending]")?.blur();
}

export function ActorInspector({
  scene,
  initialScrollTop,
  rememberScroll,
  selected,
  selectedIds,
  inspect,
  disabled,
  dirty,
  positionPending,
  move,
  properties,
}: InspectorProps) {
  const row = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const restoreScroll = useRef(initialScrollTop);
  const actor = selected.length === 1 ? selected[0] : undefined;
  const footprint = actor?.footprint;
  const ids = selected.map(({ id }) => id);
  useLayoutEffect(() => {
    const view = list.current;
    if (!view) return;
    const reveal = () => {
      if (!view.clientHeight) return;
      if (restoreScroll.current !== undefined) {
        view.scrollTop = restoreScroll.current;
        restoreScroll.current = undefined;
      }
      if (actor?.id) row.current?.scrollIntoView({ block: "nearest" });
    };
    if (view.clientHeight) return reveal();
    const observer = new ResizeObserver(() => {
      if (view.clientHeight) {
        reveal();
        observer.disconnect();
      }
    });
    observer.observe(view);
    return () => observer.disconnect();
  }, [actor?.id]);
  return (
    <section className="scene-inspector-section" aria-label="Actors">
      <InspectorHeading
        label={
          <>
            Actors{" "}
            {selected.length > 0 && (
              <span className="scene-element-count">{selected.length} selected</span>
            )}
          </>
        }
      />
      <div
        className="scene-actor-list"
        ref={list}
        onScroll={({ currentTarget }) => {
          if (currentTarget.clientHeight) rememberScroll(currentTarget.scrollTop);
        }}
      >
        {scene.actors.map((item, index) => (
          <ActionButton
            key={item.id}
            ref={actor === item ? row : undefined}
            className="scene-actor"
            data-actor-id={item.id}
            fullWidth
            disabled={disabled}
            aria-pressed={selectedIds.has(item.id)}
            aria-description={`Actor ${index + 1}, ${item.id}`}
            icon={<img src={artworkImage("sprite", item.sprite)} alt="" loading="lazy" />}
            onKeyDown={(event) => {
              // Focus can arrive while Enter is still held on a diagnostic command.
              if (event.key === "Enter" && event.repeat) event.preventDefault();
            }}
            onClick={() => inspect(item.id)}
          >
            {item.name}
            <small>
              <span>
                ({item.x}, {item.y}) px
              </span>{" "}
              <span aria-hidden="true">· #{index + 1}</span>
            </small>
          </ActionButton>
        ))}
      </div>
      {selected.length > 0 && (
        <div className="scene-actor-fields" key={ids.join(",")}>
          <div className="scene-actor-coordinates">
            {(["x", "y"] as const).map((axis) => (
              <Coordinate
                key={axis}
                label={`${actor ? "" : "Offset "}${axis.toUpperCase()} (px)`}
                {...spritePositionRange(selected, scene, axis)}
                disabled={disabled}
                positionPending={positionPending}
                adjust={(delta) =>
                  move(ids, axis === "x" ? { x: delta, y: 0 } : { x: 0, y: delta })
                }
              />
            ))}
          </div>
          {actor && (
            <>
              {footprint && (
                <small>
                  Footprint {footprint.width} × {footprint.height} px at ({footprint.x},{" "}
                  {footprint.y})
                </small>
              )}
              {dirty ? (
                <small>Save sprites to edit footprints.</small>
              ) : (
                <ActionButton
                  aria-haspopup="dialog"
                  disabled={disabled}
                  onClick={(e) => properties(actor.id, e.currentTarget)}
                >
                  Actor properties…
                </ActionButton>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Coordinate({
  label,
  value,
  min,
  max,
  disabled,
  positionPending,
  adjust,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  positionPending: InspectorProps["positionPending"];
  adjust: (delta: number) => boolean;
}) {
  const [draft, setDraft] = useState<number>();
  const error = useId();
  const pending = draft !== undefined;
  const invalid = pending && (!Number.isInteger(draft) || draft < min || draft > max);
  const input = pending ? (!invalid && draft !== value ? "ready" : "editing") : undefined;
  const notify = useEffectEvent(positionPending);
  useLayoutEffect(() => {
    if (!input) return;
    notify(input);
    return () => notify(undefined);
  }, [input]);
  function commit() {
    if (draft !== undefined && draft !== value && !invalid) adjust(draft - value);
    setDraft(undefined);
  }
  return (
    <div>
      <NumberField
        label={pending ? label + " *" : label}
        aria-label={label}
        aria-description={
          pending ? "Editing position. Enter applies a valid value. Escape cancels." : undefined
        }
        min={min}
        max={max}
        disabled={disabled}
        value={draft ?? value}
        change={setDraft}
        data-actor-input-pending={pending || undefined}
        aria-invalid={invalid}
        aria-describedby={invalid ? error : undefined}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            e.preventDefault();
            setDraft(undefined);
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (!invalid) commit();
          }
        }}
      />
      {invalid && (
        <small id={error} role="alert">
          Use whole pixels from {min} to {max}.
        </small>
      )}
    </div>
  );
}
