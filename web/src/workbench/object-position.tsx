import { FieldLabel, Input } from "./ui/fields.js";
import { Button } from "./ui/controls.js";
import { useRef, useState } from "react";
import type { Scene, Point } from "../model.js";
import { containsTile, type TileArea } from "../grid-geometry.js";
import { pixelsPerTile } from "../project-constants.js";
import { SceneImage } from "./world-map.js";

const steps: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export function ObjectPosition({
  scene,
  area,
  change,
}: {
  scene: Scene;
  area: TileArea;
  change: (area: TileArea) => void;
}) {
  const [snap, setSnap] = useState(false);
  const drag = useRef<{ pointer: number; start: Point; origin: TileArea }>(undefined);
  const scale = pixelsPerTile;
  const width = scene.width * scale,
    height = scene.height * scale;
  const step = snap ? scale : 1;
  function adjust(origin: TileArea, dx: number, dy: number) {
    change({
      ...origin,
      x: clamp(Math.round((origin.x + dx) / step) * step, 0, width - origin.width),
      y: clamp(Math.round((origin.y + dy) / step) * step, 0, height - origin.height),
    });
  }
  return (
    <div>
      <FieldLabel>
        <Input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> Snap to
        tiles
      </FieldLabel>
      <Button
        type="button"
        aria-label="Drag actor or nudge with arrow keys"
        className="object-position-map"
        style={{ aspectRatio: width / height, width: `min(100%, ${(160 * width) / height}px)` }}
        onKeyDown={(e) => {
          const delta = steps[e.key];
          if (delta) {
            e.preventDefault();
            adjust(area, delta.x * step, delta.y * step);
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          if (
            !containsTile(
              area,
              ((e.clientX - rect.left) * width) / rect.width,
              ((e.clientY - rect.top) * height) / rect.height,
            )
          )
            return;
          drag.current = {
            pointer: e.pointerId,
            start: { x: e.clientX, y: e.clientY },
            origin: area,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const active = drag.current;
          if (active?.pointer !== e.pointerId) return;
          const rect = e.currentTarget.getBoundingClientRect();
          adjust(
            active.origin,
            ((e.clientX - active.start.x) * width) / rect.width,
            ((e.clientY - active.start.y) * height) / rect.height,
          );
        }}
        onPointerUp={() => {
          drag.current = undefined;
        }}
        onPointerCancel={() => {
          if (drag.current) change(drag.current.origin);
          drag.current = undefined;
        }}
      >
        <SceneImage scene={scene} />
        <span
          className="object-position-outline"
          style={{
            left: `${(100 * area.x) / width}%`,
            top: `${(100 * area.y) / height}%`,
            width: `${(100 * area.width) / width}%`,
            height: `${(100 * area.height) / height}%`,
          }}
        />
      </Button>
    </div>
  );
}
