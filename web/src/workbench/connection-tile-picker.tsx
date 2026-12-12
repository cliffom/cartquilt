import { Button } from "./ui/controls.js";
import { Field, Input } from "./ui/fields.js";
import { useId, type CSSProperties } from "react";
import type { Point, Scene } from "../model.js";
import { SceneImage } from "./world-map.js";

export type TilePlacement = { x: string; y: string; width: string; height: string };

const arrowSteps: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

function clampTile(value: number, size: number) {
  return Math.max(0, Math.min(size - 1, Math.floor(value)));
}

export function ConnectionTilePicker({
  scene,
  kind,
  prefix = "",
  coordinates,
  onChange,
}: {
  prefix?: string;
  scene: Scene;
  kind: "entrance" | "exit";
  coordinates: TilePlacement;
  onChange: (coordinates: TilePlacement) => void;
}) {
  const description = useId();
  const { width, height } = scene;
  const x = Number(coordinates.x);
  const y = Number(coordinates.y);
  const exit = kind === "exit";
  const areaWidth = exit ? Number(coordinates.width) : 1;
  const areaHeight = exit ? Number(coordinates.height) : 1;
  const inRange = (value: string, max: number) =>
    value !== "" && Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) < max;
  const validX = inRange(coordinates.x, width);
  const validY = inRange(coordinates.y, height);
  const validSize =
    Number.isInteger(areaWidth) && Number.isInteger(areaHeight) && areaWidth > 0 && areaHeight > 0;
  const valid = validX && validY && validSize && x + areaWidth <= width && y + areaHeight <= height;
  const fields = [
    { key: "x", label: "X", min: 0, max: width - 1 },
    { key: "y", label: "Y", min: 0, max: height - 1 },
  ] as const;
  const dimensions = [
    { key: "width", label: "Width", min: 1, max: validX ? width - x : width },
    { key: "height", label: "Height", min: 1, max: validY ? height - y : height },
  ] as const;
  const selection = exit
    ? valid
      ? `(${x}, ${y}) · ${areaWidth} × ${areaHeight}`
      : "Exit area out of bounds"
    : valid
      ? `Tile ${x}, ${y}`
      : "Tile out of range";

  function choose(x: number, y: number) {
    onChange({ ...coordinates, x: String(clampTile(x, width)), y: String(clampTile(y, height)) });
  }

  return (
    <div className="connection-picker">
      <div className="connection-picker-heading">
        <strong>{exit ? "Exit area" : "Arrival tile"}</strong>
        <output
          aria-label={exit ? "Selected exit area" : "Selected tile"}
          data-invalid={!valid || undefined}
        >
          {selection}
        </output>
      </div>
      <Button
        type="button"
        className="connection-grid"
        aria-label={`${scene.name} tile grid`}
        aria-describedby={description}
        style={
          {
            "--tile-width": `${100 / width}%`,
            "--tile-height": `${100 / height}%`,
            "--grid-width": `${(240 * width) / height}px`,
            aspectRatio: width / height,
          } as CSSProperties
        }
        onClick={(event) => {
          if (event.detail === 0) return;
          event.currentTarget.focus({ preventScroll: true });
          const bounds = event.currentTarget.getBoundingClientRect();
          choose(
            ((event.clientX - bounds.left) * width) / bounds.width,
            ((event.clientY - bounds.top) * height) / bounds.height,
          );
        }}
        onKeyDown={(event) => {
          if (!Object.hasOwn(arrowSteps, event.key)) return;
          event.preventDefault();
          const step = arrowSteps[event.key];
          choose(clampTile(x, width) + step.x, clampTile(y, height) + step.y);
        }}
      >
        <SceneImage scene={scene} />
        {validX && validY && validSize && (
          <span
            aria-hidden="true"
            className="connection-tile-marker"
            data-invalid={!valid || undefined}
            style={{
              left: `${(100 * x) / width}%`,
              top: `${(100 * y) / height}%`,
              width: `${(100 * Math.min(areaWidth, width - x)) / width}%`,
              height: `${(100 * Math.min(areaHeight, height - y)) / height}%`,
            }}
          />
        )}
      </Button>
      <div className={exit ? "world-fields connection-area-fields" : "world-fields"}>
        {(exit ? [...fields, ...dimensions] : fields).map(({ key, label, min, max }) => (
          <Field key={key} label={`${label} (tiles)`}>
            <Input
              type="number"
              name={prefix + key}
              value={coordinates[key]}
              onChange={(event) => onChange({ ...coordinates, [key]: event.currentTarget.value })}
              min={min}
              max={max}
              step={1}
              required
              data-1p-ignore=""
            />
          </Field>
        ))}
      </div>
      <p id={description}>
        {exit
          ? "Click to set the top-left corner or use the arrow keys."
          : "Click a tile or use the arrow keys."}
      </p>
    </div>
  );
}
