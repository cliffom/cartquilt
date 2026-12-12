import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { actorShareBlocker } from "../actor-handoff.js";
import { inDesktop } from "../desktop.js";
import type { Workspace } from "../model.js";
import { readProjectSnapshot } from "./world-service.js";
import { artworkImage } from "../artwork-model.js";
import type { Actor, Point, Scene, SceneDocument } from "../model.js";
import { spritePositionRange } from "../sprite-editing.js";
import { ActionButton, InspectorHeading } from "./ui/controls.js";
import { NumberField } from "./ui/fields.js";

type InspectorProps = {
  workspace: Workspace;
  activeStroke: React.RefObject<boolean>;
  changed: () => void;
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
  workspace,
  activeStroke,
  changed,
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
          {inDesktop() && (
            <ActorShare
              activeStroke={activeStroke}
              workspace={workspace}
              changed={changed}
              disabled={disabled}
            />
          )}
        </div>
      )}
    </section>
  );
}

// The action must still identify the displayed suggestion, including when the
// inspector has been hidden, scrolled away, or suspended mid-request.
export function actorMoveVisible(id: string) {
  const el = document.querySelector<HTMLElement>("[data-actor-review]");
  if (!el || el.dataset.actorReview !== id || document.hidden || el.closest("[inert]"))
    return false;
  const inspector = el.closest(".scene-inspector")?.getBoundingClientRect();
  if (!inspector) return false;
  const rect = el.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.left >= Math.max(0, inspector.left) &&
    rect.top >= Math.max(0, inspector.top) &&
    rect.right <= Math.min(window.innerWidth, inspector.right) &&
    rect.bottom <= Math.min(window.innerHeight, inspector.bottom) &&
    el.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))
  );
}

function ActorShare({
  workspace,
  activeStroke,
  changed,
  disabled,
}: Pick<InspectorProps, "workspace" | "activeStroke" | "changed" | "disabled">) {
  const handoff = workspace.actorHandoff;
  const shared = handoff.current(workspace);
  const review = shared && handoff.review;
  const blocker = actorShareBlocker(workspace);
  const description = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const [failure, setFailure] = useState<{ id: string; message: string }>();
  const [checkingId, setCheckingId] = useState<string>();
  const checking = review && checkingId === review.id;
  const controls = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (review) controls.current?.scrollIntoView({ block: "nearest" });
  }, [review]);
  const unavailable = useRef(disabled);
  useLayoutEffect(() => {
    unavailable.current = disabled;
  }, [disabled]);
  async function decide(action: "stage" | "dismiss") {
    if (!review || !shared || checking) return;
    setFailure(undefined);
    try {
      if (action === "stage") {
        setCheckingId(review.id);
        const saved = await readProjectSnapshot();
        if (handoff.review !== review || unavailable.current) return;
        if (activeStroke.current) throw Error("Finish the canvas gesture before staging.");
        if (!saved || saved.revision !== shared.revision)
          throw Error("The saved revision changed. Dismiss and refresh before sharing again.");
        if (!actorMoveVisible(review.id)) throw Error("Show the actor suggestion before staging.");
      }
      handoff.run(workspace, {
        action,
        reviewId: review.id,
        sceneId: shared.sceneId,
        baseRevision: shared.revision,
        generation: shared.generation,
      });
      changed();
      const target =
        action === "dismiss"
          ? toggle.current
          : document.querySelector<HTMLButtonElement>('.scene-actor[aria-pressed="true"]');
      target?.focus();
    } catch (error) {
      if (handoff.review === review)
        setFailure({ id: review.id, message: (error as Error).message });
    } finally {
      setCheckingId((id) => (id === review.id ? undefined : id));
    }
  }
  function reviewKey(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      void decide("dismiss");
    }
    if (event.key === "Enter" && event.repeat) event.preventDefault();
  }
  return (
    <>
      <ActionButton
        ref={toggle}
        aria-describedby={description}
        disabled={disabled || !!blocker}
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.repeat) event.preventDefault();
        }}
        onClick={() => {
          if (shared) handoff.clear();
          else if (!actorShareBlocker(workspace)) handoff.share(workspace);
          setFailure(undefined);
          changed();
        }}
      >
        {shared ? "Stop sharing" : "Share selection"}
      </ActionButton>
      <small role="status" id={description}>
        {shared ? (
          <>
            Shared with Live · {shared.actorIds.join(", ")}
            <br />
            {shared.bounds.width} × {shared.bounds.height} px at ({shared.bounds.x},{" "}
            {shared.bounds.y})
          </>
        ) : (
          (blocker ?? "Share saved actor IDs and bounds with Live.")
        )}
      </small>
      {review && (
        <div className="scene-actor-fields" ref={controls} key={review.id}>
          <strong role="status" data-actor-review={review.id}>
            Live suggests moving {shared.actorIds.length}{" "}
            {shared.actorIds.length === 1 ? "actor" : "actors"} by ({review.offset.x},{" "}
            {review.offset.y}) px
          </strong>
          <ActionButton
            onKeyDown={reviewKey}
            disabled={disabled || checking}
            onClick={() => void decide("dismiss")}
          >
            Dismiss
          </ActionButton>
          <ActionButton
            variant="primary"
            onKeyDown={reviewKey}
            disabled={disabled || checking}
            onClick={() => void decide("stage")}
          >
            Stage in sprite draft
          </ActionButton>
          {failure?.id === review.id && <small role="alert">{failure.message}</small>}
        </div>
      )}
    </>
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
