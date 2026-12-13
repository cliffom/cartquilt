import { type TileLayer, terrainPlacementArea } from "./artwork-model.js";
import type { Blockout } from "./blockout-model.js";
import type { TileArea } from "./grid-geometry.js";
import type { Scene } from "./model.js";
import { withCollisionOverrides } from "./terrain-collision.js";
import { terrainForRendering } from "./terrain-rendering.js";

// A matching canvas ID alone can't certify that an edit was painted. Include
// erasures and both ends of moved markers, and exclude gaps between edits.
export function blockoutFrame(saved: Scene, proposed: Blockout) {
  const { width, height, blockout } = saved;
  const changed = new Uint8Array(width * height);
  function markElements(a: Blockout, b: Blockout) {
    const other = new Map(b.elements.map((e) => [e.id, e]));
    for (const element of a.elements) {
      if (JSON.stringify(element) === JSON.stringify(other.get(element.id))) continue;
      for (let y = element.y; y < element.y + element.height; y++) {
        const start = y * width + element.x;
        changed.fill(1, start, start + element.width);
      }
    }
  }
  markElements(blockout, proposed);
  markElements(proposed, blockout);
  const before = terrainForRendering(saved);
  const after = terrainForRendering({ width, height, blockout: proposed });
  const overrides = (layer: Blockout) =>
    layer.collisionOverrides &&
    withCollisionOverrides(width, height, layer.collisionOverrides, () => undefined);
  const oldOverride = overrides(blockout);
  const newOverride = overrides(proposed);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (
        !changed[index] &&
        before(x, y) === after(x, y) &&
        oldOverride?.(x, y)?.override === newOverride?.(x, y)?.override
      )
        continue;
      changed[index] = 1;
    }
  }

  return frame(width, height, changed);
}

// Compare the resolved cells, not the storage rectangles. A stamp may split
// an existing rectangle without changing the artwork on either side.
export function terrainFrame(saved: Scene, layer: TileLayer) {
  const { width, height } = saved;
  const baseline = saved.tileLayers.find((t) => t.id === layer.id);
  if (!baseline) return;
  const changed = new Uint8Array(width * height);
  const values = new Map<string, number>();
  const cells = new Uint32Array(changed.length);
  function mark(area: TileArea, value: string, compare: boolean) {
    let code = values.get(value);
    if (!code) {
      code = values.size + 1;
      values.set(value, code);
    }
    for (let y = area.y; y < area.y + area.height; y++) {
      const start = y * width + area.x;
      if (!compare) cells.fill(code, start, start + area.width);
      else
        for (let i = start; i < start + area.width; i++) {
          if (cells[i] !== code) changed[i] = 1;
          cells[i] = 0;
        }
    }
  }
  for (const placements of [false, true]) {
    for (const entry of [baseline, layer]) {
      if (placements) {
        for (const p of entry.terrainPlacements ?? [])
          mark(terrainPlacementArea(p), JSON.stringify([p.setId, p.cells]), entry === layer);
      } else {
        for (const tile of entry.tiles) mark(tile, tile.tile, entry === layer);
      }
    }
    for (let i = 0; i < cells.length; i++) if (cells[i]) changed[i] = 1;
    cells.fill(0);
  }
  return frame(width, height, changed);
}

function frame(width: number, height: number, changed: Uint8Array) {
  let left = width,
    right = 0,
    bottom = 0;
  for (let i = changed.indexOf(1); i >= 0; i = changed.indexOf(1, i + 1)) {
    const x = i % width;
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    bottom = Math.floor(i / width) + 1;
  }
  const first = changed.indexOf(1);
  if (first < 0) return;
  const focus = { x: first % width, y: Math.floor(first / width) };
  return {
    focus,
    bounds: { x: left, y: focus.y, width: right - left, height: bottom - focus.y },
    visible(area: TileArea, covered?: TileArea) {
      const start = Math.max(0, Math.ceil(area.x));
      const end = Math.min(width, Math.floor(area.x + area.width));
      for (
        let row = Math.max(0, Math.ceil(area.y));
        row < Math.min(height, Math.floor(area.y + area.height));
        row++
      ) {
        for (let x = start; x < end; x++) {
          if (!changed[row * width + x]) continue;
          if (
            !covered ||
            x + 1 <= covered.x ||
            x >= covered.x + covered.width ||
            row + 1 <= covered.y ||
            row >= covered.y + covered.height
          )
            return true;
        }
      }
      return false;
    },
  };
}
