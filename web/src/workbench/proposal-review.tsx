import { useState, useLayoutEffect, useEffect, useRef, type ReactNode } from "react";
import { intersection, type TileArea } from "../grid-geometry.js";
import { editorWrite } from "../desktop.js";
import { projectRoot } from "../editor-route.js";
import type { blockoutFrame } from "../proposal-frame.js";
import type { Point } from "../model.js";
import type { Proposal } from "./live-project.js";
import { ActionButton, Disclosure } from "./ui/controls.js";
import { ToastRegion } from "./ui/toast-region.js";

function visible(element: Element | null) {
  if (!element?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
  const rect = element.getBoundingClientRect();
  const clip = element.closest(".real-world-map")?.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  // A transition can change just the final line of an otherwise familiar link.
  if (clip)
    return (
      rect.left >= Math.max(0, clip.left) &&
      rect.top >= Math.max(0, clip.top) &&
      rect.right <= Math.min(innerWidth, clip.right) &&
      rect.bottom <= Math.min(innerHeight, clip.bottom)
    );
  return rect.right > 0 && rect.bottom > 0 && rect.left < innerWidth && rect.top < innerHeight;
}

// Free panning can clip a stationary bitmap. Recheck its actual screen
// position at decision time, even before the next React scroll update.
type Frame = NonNullable<ReturnType<typeof blockoutFrame>>;
type Sample = ReturnType<Frame["inspect"]>;
type PaintedReview = {
  sample: (remember?: boolean) => Sample | undefined;
  reveal: (point: Point) => void;
};
const checks = new WeakMap<HTMLCanvasElement, PaintedReview>();
export function paintedChange(
  canvas: HTMLCanvasElement,
  view: HTMLElement,
  plane: HTMLElement,
  id: string,
  tile: number,
  frame: Frame | undefined,
  reveal: (point: Point) => void,
) {
  const origin = plane.getBoundingClientRect();
  const bitmap = canvas.getBoundingClientRect();
  const sample = (remember = false) => {
    const drawn = canvas.getBoundingClientRect();
    const current = plane.getBoundingClientRect();
    if (
      drawn.left - current.left !== bitmap.left - origin.left ||
      drawn.top - current.top !== bitmap.top - origin.top
    )
      return;
    const clip = view.getBoundingClientRect();
    const area = intersection(drawn, {
      x: clip.x,
      y: clip.y,
      width: view.clientWidth,
      height: view.clientHeight,
    });
    const onscreen =
      area && intersection(area, { x: 0, y: 0, width: innerWidth, height: innerHeight });
    if (!onscreen) return;
    const panel = document
      .querySelector(`[data-review="${CSS.escape(id)}"]`)
      ?.getBoundingClientRect();
    const cells = (part: TileArea) => ({
      x: (part.x - current.x) / tile,
      y: (part.y - current.y) / tile,
      width: part.width / tile,
      height: part.height / tile,
    });
    const cover = panel && intersection(onscreen, panel);
    return (
      frame?.inspect(cells(onscreen), cover && cells(cover), remember) ?? {
        visible: 1,
        remaining: 0,
        next: undefined,
      }
    );
  };
  checks.set(canvas, { sample, reveal });
  return !!sample()?.visible;
}

type DisplayTarget = Pick<Proposal, "kind" | "id"> & { candidate: object };
export function displayed(target: DisplayTarget) {
  if (document.hidden || document.querySelector("dialog[open]")) return false;
  const id = CSS.escape(target.id);
  if (target.kind === "Tileset")
    return visible(document.querySelector(`[data-live-tileset="${id}"]`));
  const panel = document.querySelector(`[data-review="${id}"]`);
  if (!panel || !visible(panel)) return false;
  if (target.kind === "Connection") {
    const routes = [...document.querySelectorAll(`[data-live-route="${id}"]`)];
    return (
      routes.length ===
        ("returnRoute" in target.candidate && target.candidate.returnRoute ? 2 : 1) &&
      routes.every(
        (route) =>
          visible(route) &&
          !intersection(route.getBoundingClientRect(), panel.getBoundingClientRect()),
      )
    );
  }
  const sample = canvasReview(target)?.sample();
  return !!sample?.visible && sample.remaining === 0;
}

function canvasReview(target: DisplayTarget) {
  if (
    document.hidden ||
    document.querySelector("dialog[open], :popover-open, .scene-view-menu[open]")
  )
    return;
  const id = CSS.escape(target.id);
  if (!visible(document.querySelector(`[data-review="${id}"]`))) return;
  const canvas = document.querySelector<HTMLCanvasElement>(`canvas[data-live-proposal="${id}"]`);
  if (
    canvas?.width &&
    canvas.height &&
    visible(canvas) &&
    (target.kind === "Terrain" ? canvas.dataset.terrainPainted : canvas.dataset.blockoutPainted) ===
      target.id
  )
    return checks.get(canvas);
}
function ScopeInspection({ frame, proposal }: { frame: Frame; proposal: Proposal }) {
  const [region, setRegion] = useState(0);
  const part = frame.bounds.parts?.[region];
  const heading = useRef<HTMLSpanElement>(null);
  const advanced = useRef(false);
  const [status, setStatus] = useState(() => frame.inspect());
  useEffect(() => {
    function refresh() {
      const sample = canvasReview(proposal)?.sample() ?? frame.inspect();
      setStatus((old) =>
        old.remaining === sample.remaining &&
        old.visible === sample.visible &&
        old.next?.x === sample.next?.x &&
        old.next?.y === sample.next?.y
          ? old
          : sample,
      );
    }
    refresh();
    const timer = window.setInterval(refresh, 150);
    return () => clearInterval(timer);
  }, [frame, proposal]);
  useLayoutEffect(() => {
    if (advanced.current && !status.next) {
      heading.current?.focus({ preventScroll: true });
      advanced.current = false;
    }
  }, [status]);
  function reveal(point: Point) {
    const canvas = document.querySelector<HTMLCanvasElement>(
      `canvas[data-live-proposal="${CSS.escape(proposal.id)}"]`,
    );
    if (canvas) checks.get(canvas)?.reveal(point);
  }
  function advance() {
    const review = canvasReview(proposal);
    const sample = review?.sample() ?? frame.inspect();
    if (!sample.next) return;
    review?.sample(true);
    advanced.current = true;
    reveal(sample.next);
  }
  return (
    <>
      <span role="status" ref={heading} tabIndex={-1}>
        {frame.count} changed {frame.count === 1 ? "cell" : "cells"} · First at ({frame.focus.x},{" "}
        {frame.focus.y}) · {status.remaining} still to inspect
      </span>
      {part && frame.bounds.parts && frame.bounds.parts.length > 1 && (
        <Disclosure label={`${frame.bounds.parts.length} changed areas`}>
          <span>
            Area {region + 1} of {frame.bounds.parts.length} · ({part.x + frame.bounds.x},{" "}
            {part.y + frame.bounds.y}) · {part.width} × {part.height}
          </span>
          <div className="proposal-actions">
            <ActionButton disabled={region === 0} onClick={() => setRegion(region - 1)}>
              Previous
            </ActionButton>
            <ActionButton
              disabled={region + 1 === frame.bounds.parts.length}
              onClick={() => setRegion(region + 1)}
            >
              Next
            </ActionButton>
            <ActionButton
              onClick={() => reveal({ x: part.x + frame.bounds.x, y: part.y + frame.bounds.y })}
            >
              Locate
            </ActionButton>
          </div>
        </Disclosure>
      )}
      {status.next && (
        <ActionButton onClick={advance}>
          Inspect ({status.next.x}, {status.next.y})
        </ActionButton>
      )}
    </>
  );
}

export function ProposalReview({
  proposal,
  scope,
  compare,
  toggle,
  children,
  frame,
  coveringArtwork = false,
  disabled = false,
}: {
  proposal: Proposal;
  scope: string;
  compare: boolean;
  toggle: () => void;
  children?: ReactNode;
  frame?: Frame;
  coveringArtwork?: boolean;
  disabled?: boolean;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const heading = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  async function decide(action: "accept" | "dismiss") {
    if (pending) return;
    if (action === "accept" && !displayed(proposal)) {
      setError(
        frame
          ? "Show the proposed change on the canvas. Use Inspect to visit the remaining cells."
          : "Show the proposed change on the canvas before accepting.",
      );
      return;
    }
    setPending(true);
    setError("");
    try {
      const slug = projectRoot(location.pathname).split("/")[2];
      const response = await editorWrite(`/desktop/live/${slug}/${proposal.id}/${action}`, {
        method: "POST",
      });
      if (!response.ok) throw Error((await response.text()).trim());
    } catch (err) {
      setError((err as Error).message);
      setPending(false);
    }
  }
  return (
    <ToastRegion windowCorner>
      <section
        aria-label="Agent proposal"
        data-review={proposal.id}
        className="proposal-review"
        aria-busy={pending}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s")
            event.preventDefault();
          if (event.repeat && ["Enter", " ", "Escape"].includes(event.key)) {
            event.preventDefault();
            return;
          }
          if (event.key === "Escape") {
            event.stopPropagation();
            void decide("dismiss");
          }
        }}
      >
        <strong role="status" ref={heading} tabIndex={-1}>
          Agent proposal · {scope}
        </strong>
        <span>
          {compare ? "Showing saved version" : "Showing proposal"} · Save is for your edits only.
        </span>
        {!frame && (proposal.kind === "Blockout" || proposal.kind === "Terrain") && (
          <span>0 changed cells</span>
        )}
        {frame && !compare && !coveringArtwork && (
          <ScopeInspection frame={frame} proposal={proposal} />
        )}
        {children}
        <div className="proposal-actions">
          <ActionButton
            aria-pressed={compare}
            disabled={pending}
            onClick={() => {
              setError("");
              toggle();
            }}
          >
            Compare
          </ActionButton>
          <ActionButton aria-disabled={pending} onClick={() => void decide("dismiss")}>
            Dismiss
          </ActionButton>
          <ActionButton
            variant="primary"
            aria-label="Accept proposal"
            disabled={disabled || compare}
            aria-disabled={disabled || pending || compare}
            onClick={() => void decide("accept")}
          >
            Accept
          </ActionButton>
        </div>
        {error && <span role="alert">{error}</span>}
      </section>
    </ToastRegion>
  );
}
