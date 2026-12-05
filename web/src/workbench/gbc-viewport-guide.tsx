import { Button } from "./ui/controls.js";
import { GripHorizontal } from "lucide-react";
import { type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { GbcSpriteEstimate } from "../gbc-diagnostics.js";
import type { Point } from "../model.js";
import { gbcViewportTiles, pixelsPerTile } from "../project-constants.js";

const arrowSteps = new Map<string, Point>([
  ["ArrowLeft", { x: -1, y: 0 }],
  ["ArrowRight", { x: 1, y: 0 }],
  ["ArrowUp", { x: 0, y: -1 }],
  ["ArrowDown", { x: 0, y: 1 }],
]);

export function GbcViewportGuide({
  origin,
  zoom,
  columns,
  rows,
  peak,
  changeOrigin,
  readoutHost,
}: {
  origin: Point;
  zoom: number;
  columns: number;
  rows: number;
  peak?: GbcSpriteEstimate;
  readoutHost: HTMLDivElement;
  changeOrigin: (origin: Point) => void;
}) {
  const guide = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ pointerId: number; offset: Point }>(undefined);
  const [dragging, setDragging] = useState(false);
  const [nudging, setNudging] = useState(false);
  const left = origin.x * zoom;
  const top = origin.y * zoom;
  const tile = pixelsPerTile * zoom;
  const width = Math.min(columns, gbcViewportTiles.width) * tile;
  const height = Math.min(rows, gbcViewportTiles.height) * tile;

  const movable = columns > gbcViewportTiles.width || rows > gbcViewportTiles.height;

  // biome-ignore lint/correctness/useExhaustiveDependencies: Reveal the new position after each keyboard move.
  useLayoutEffect(() => {
    if (!nudging) return;
    handle.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [nudging, left, top]);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current || event.button !== 0 || !event.isPrimary) return;
    const grabbedHandle = event.target instanceof Node && handle.current?.contains(event.target);
    if (event.pointerType !== "mouse" && !grabbedHandle) return;
    const frame = event.currentTarget.getBoundingClientRect();
    drag.current = {
      pointerId: event.pointerId,
      offset: { x: (event.clientX - frame.left) / zoom, y: (event.clientY - frame.top) / zoom },
    };
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    handle.current?.focus({ preventScroll: true });
    setNudging(false);
    setDragging(true);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    const bounds = guide.current?.getBoundingClientRect();
    if (!active || active.pointerId !== event.pointerId || !bounds) return;
    changeOrigin({
      x: Math.round((event.clientX - bounds.left) / zoom - active.offset.x),
      y: Math.round((event.clientY - bounds.top) / zoom - active.offset.y),
    });
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    if (event.type === "pointerup") moveDrag(event);
    drag.current = undefined;
    setDragging(false);
  }

  return (
    <div className="scene-gbc-guide" ref={guide}>
      <div className="scene-gbc-shade" style={{ left: 0, right: 0, top: 0, height: top }} />
      <div className="scene-gbc-shade" style={{ left: 0, top, width: left, height }} />
      <div className="scene-gbc-shade" style={{ left: left + width, right: 0, top, height }} />
      <div
        className="scene-gbc-shade"
        style={{ left: 0, right: 0, top: top + height, bottom: 0 }}
      />
      <div
        className="scene-gbc-frame"
        style={{ left, top, width, height }}
        data-dragging={dragging || undefined}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      >
        <span className="scene-gbc-corner" />
        <span className="scene-gbc-corner" />
        <span className="scene-gbc-corner" />
        <span className="scene-gbc-corner" />
        {movable && (
          <>
            <span className="scene-gbc-edge scene-gbc-edge-top" />
            <span className="scene-gbc-edge scene-gbc-edge-bottom" />
            <span className="scene-gbc-edge scene-gbc-edge-left" />
            <span className="scene-gbc-edge scene-gbc-edge-right" />
            <Button
              type="button"
              ref={handle}
              className="scene-gbc-handle"
              aria-label="Move GBC viewport"
              title="Drag or use arrow keys. Hold Shift to move by a tile."
              onBlur={() => setNudging(false)}
              onKeyDown={(event) => {
                const step = arrowSteps.get(event.key);
                if (!step) return;
                event.preventDefault();
                event.stopPropagation();
                if (drag.current) return;
                const distance = event.shiftKey ? pixelsPerTile : 1;
                changeOrigin({ x: origin.x + step.x * distance, y: origin.y + step.y * distance });
                setNudging(true);
              }}
            >
              <GripHorizontal aria-hidden="true" size={16} />
            </Button>
          </>
        )}
        {peak && <span className="scene-gbc-scanline" style={{ top: peak.scanline * zoom }} />}
      </div>
      {movable &&
        createPortal(
          <output
            className="scene-gbc-position"
            aria-live={dragging ? "off" : "polite"}
            hidden={!dragging && !nudging}
          >
            X {origin.x}, Y {origin.y} px
          </output>,
          readoutHost,
        )}
      {peak?.contributors.map((actor) => (
        <span
          key={actor.id}
          className="scene-gbc-contributor"
          data-actor-id={actor.id}
          style={{
            left: actor.x * zoom,
            top: actor.y * zoom,
            width: actor.width * zoom,
            height: actor.height * zoom,
          }}
        />
      ))}
    </div>
  );
}
