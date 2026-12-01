import { useId, type CSSProperties } from "react";
import type { Point, Scene } from "../model.js";
import { SceneImage } from "./world-map.js";

export type TileCoordinates = { x: string; y: string };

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
  coordinates,
  onChange,
}: {
  scene: Scene;
  kind: "entrance" | "exit";
  coordinates: TileCoordinates;
  onChange: (coordinates: TileCoordinates) => void;
}) {
  const description = useId();
  const { width, height } = scene;
  const x = Number(coordinates.x);
  const y = Number(coordinates.y);
  const valid =
    coordinates.x !== "" &&
    coordinates.y !== "" &&
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    x < width &&
    y >= 0 &&
    y < height;

  function choose(x: number, y: number) {
    onChange({ x: String(clampTile(x, width)), y: String(clampTile(y, height)) });
  }

  return (
    <div className="connection-picker">
      <div className="connection-picker-heading">
        <strong>{kind === "entrance" ? "Arrival tile" : "Departure tile"}</strong>
        <output aria-label="Selected tile">
          {valid ? `Tile ${x}, ${y}` : "Tile out of range"}
        </output>
      </div>
      <button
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
        {valid && (
          <span
            aria-hidden="true"
            className="connection-tile-marker"
            style={{ left: `${(100 * x) / width}%`, top: `${(100 * y) / height}%` }}
          />
        )}
      </button>
      <p id={description}>Click a tile or use the arrow keys.</p>
      <div className="world-fields">
        {(["x", "y"] as const).map((axis) => (
          <label key={axis}>
            {axis.toUpperCase()} (tiles)
            <input
              type="number"
              name={axis}
              value={coordinates[axis]}
              onChange={(event) => onChange({ ...coordinates, [axis]: event.currentTarget.value })}
              min={0}
              max={(axis === "x" ? width : height) - 1}
              step={1}
              required
              data-1p-ignore=""
            />
          </label>
        ))}
      </div>
    </div>
  );
}
