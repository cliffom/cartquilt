import { useState, useLayoutEffect, useRef, type ReactNode } from "react";
import { intersection, type TileArea } from "../grid-geometry.js";
import { editorWrite } from "../desktop.js";
import { projectRoot } from "../editor-route.js";
import type { Proposal } from "./live-project.js";
import { ActionButton } from "./ui/controls.js";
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
const checks = new WeakMap<HTMLCanvasElement, () => boolean>();
export function paintedChange(
  canvas: HTMLCanvasElement,
  view: HTMLElement,
  plane: HTMLElement,
  id: string,
  tile: number,
  frame: { visible: (area: TileArea, covered?: TileArea) => boolean } | undefined,
) {
  const origin = plane.getBoundingClientRect();
  const bitmap = canvas.getBoundingClientRect();
  const check = () => {
    const drawn = canvas.getBoundingClientRect();
    const current = plane.getBoundingClientRect();
    if (
      drawn.left - current.left !== bitmap.left - origin.left ||
      drawn.top - current.top !== bitmap.top - origin.top
    )
      return false;
    const clip = view.getBoundingClientRect();
    const area = intersection(drawn, {
      x: clip.x,
      y: clip.y,
      width: view.clientWidth,
      height: view.clientHeight,
    });
    if (!area) return false;
    const panel = document
      .querySelector(`[data-review="${CSS.escape(id)}"]`)
      ?.getBoundingClientRect();
    const cells = (part: TileArea) => ({
      x: (part.x - current.x) / tile,
      y: (part.y - current.y) / tile,
      width: part.width / tile,
      height: part.height / tile,
    });
    const cover = panel && intersection(area, panel);
    return !frame || frame.visible(cells(area), cover && cells(cover));
  };
  checks.set(canvas, check);
  return check();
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
  const canvas = document.querySelector<HTMLCanvasElement>(`canvas[data-live-proposal="${id}"]`);
  return (
    !!canvas &&
    canvas.width > 0 &&
    canvas.height > 0 &&
    visible(canvas) &&
    checks.get(canvas)?.() === true &&
    (target.kind === "Terrain" ? canvas.dataset.terrainPainted : canvas.dataset.blockoutPainted) ===
      target.id
  );
}

export function ProposalReview({
  proposal,
  scope,
  compare,
  toggle,
  children,
  disabled = false,
}: {
  proposal: Proposal;
  scope: string;
  compare: boolean;
  toggle: () => void;
  children?: ReactNode;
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
      setError("Show the proposed change on the canvas before accepting.");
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
