import type { TileLayer } from "./artwork-model.js";
import { editorWrite } from "./desktop.js";
import { projectPath } from "./editor-route.js";
import { decodeTileLayers, type Scene } from "./model.js";

export type TerrainBrushPreview = {
  size: number;
  request: (cells: readonly number[], signal: AbortSignal) => Promise<TileLayer | undefined>;
};

export function terrainStrokeCells(cells: Iterable<number>, width: number, size: number) {
  const snapped = new Set<number>();
  for (const cell of cells) {
    const x = cell % width;
    const y = Math.floor(cell / width);
    snapped.add((y - (y % size)) * width + x - (x % size));
  }
  return [...snapped].sort((a, b) => a - b);
}

export async function previewArtworkTerrain(
  scene: Pick<Scene, "id" | "width" | "height">,
  baseRevision: string,
  layer: TileLayer,
  setId: string,
  color: number,
  cells: readonly number[],
  signal: AbortSignal,
): Promise<TileLayer | undefined> {
  const response = await editorWrite(
    projectPath(`api/project/scenes/${scene.id}/terrain-preview`),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baseRevision,
        layer,
        stroke: {
          setId,
          color,
          cells: cells.map((cell) => ({
            x: cell % scene.width,
            y: Math.floor(cell / scene.width),
          })),
        },
      }),
      signal,
    },
  );
  if (!response.ok)
    throw Error((await response.text()).trim().replace(/^invalid project input: /, ""));
  const proposal = await response.json();
  if (typeof proposal.changed !== "boolean") throw Error("Invalid terrain preview.");
  const [next] = decodeTileLayers([proposal.layer], scene.width, scene.height);
  if (next.id !== layer.id) throw Error("Invalid terrain preview layer.");
  return proposal.changed ? next : undefined;
}
