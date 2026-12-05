import { useEffect, useRef, useState } from "react";
import type { RoomSize, Scene } from "../model.js";
import type { TileArea } from "../grid-geometry.js";
import { pixelsPerTile } from "../project-constants.js";

export function ResizeRoom({
  scene,
  dirty,
  busy,
  save,
  close,
}: {
  scene: Scene;
  dirty: boolean;
  busy: boolean;
  save: (size: RoomSize) => Promise<boolean>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [size, setSize] = useState<RoomSize>({
    width: scene.width,
    height: scene.height,
    anchor: "top-left",
  });
  const dx = size.anchor.endsWith("right") ? size.width - scene.width : 0;
  const dy = size.anchor.startsWith("bottom") ? size.height - scene.height : 0;
  const clipped: string[] = [];
  function check(name: string, areas: TileArea[], scale = 1) {
    const count = areas.filter(
      (a) =>
        a.x + dx * scale < 0 ||
        a.y + dy * scale < 0 ||
        a.x + a.width + dx * scale > size.width * scale ||
        a.y + a.height + dy * scale > size.height * scale,
    ).length;
    if (count) clipped.push(`${name} (${count})`);
  }
  check("Terrain", scene.blockout.terrain);
  check("Overrides", scene.blockout.collisionOverrides ?? []);
  for (const layer of scene.tileLayers) check(layer.name, layer.tiles);
  check("Markers and guides", scene.blockout.elements);
  check("Actors", scene.actors, pixelsPerTile);
  check(
    "Footprints",
    scene.actors.flatMap((a) =>
      a.footprint ? [{ ...a.footprint, x: a.x + a.footprint.x, y: a.y + a.footprint.y }] : [],
    ),
    pixelsPerTile,
  );
  check(
    "Entrances",
    scene.entrances.map((e) => ({ ...e, width: 1, height: 1 })),
  );
  check("Exits", scene.exits);
  if (scene.options?.bounds) check("Camera bounds", [scene.options.bounds]);
  const [error, setError] = useState("");
  return (
    <dialog
      ref={dialog}
      className="modal world-dialog world-styled-dialog"
      aria-label="Resize room"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            if (await save(size)) close();
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <h2>Resize room</h2>
        <fieldset disabled={busy}>
          <div className="world-fields">
            {(["width", "height"] as const).map((axis) => (
              <label key={axis}>
                {axis === "width" ? "Width" : "Height"} (tiles)
                <input
                  type="number"
                  min="1"
                  max="1024"
                  required
                  value={size[axis] || ""}
                  onChange={(e) => setSize({ ...size, [axis]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <label>
            Keep corner fixed
            <select
              value={size.anchor}
              onChange={(e) => setSize({ ...size, anchor: e.target.value as RoomSize["anchor"] })}
            >
              {(["top-left", "top-right", "bottom-left", "bottom-right"] as const).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <p>
            Terrain, tiles, markers and links shift by ({dx}, {dy}) tiles. Actors and footprints
            shift by ({dx * pixelsPerTile}, {dy * pixelsPerTile}) pixels.
          </p>
          {scene.art && <p>The backdrop fits the new room dimensions.</p>}
          <output>
            {clipped.length
              ? `Would clip: ${clipped.join(", ")}. Move these items or change the bounds.`
              : "All authored objects fit."}
          </output>
          {dirty && <p>Save or undo this room’s drafts before resizing.</p>}
          {error && <p role="alert">{error}</p>}
          <div className="world-actions">
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                dirty ||
                !!clipped.length ||
                (size.width === scene.width && size.height === scene.height)
              }
            >
              Resize room
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
