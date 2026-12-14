import { type TileLayer, terrainPlacementArea } from "./artwork-model.js";
import type { Blockout } from "./blockout-model.js";
import type { TileArea, TileSelection } from "./grid-geometry.js";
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

  return frame(width, changed);
}

// Compare the resolved cells, not the storage rectangles. A stamp may split
// an existing rectangle without changing the artwork on either side.
export function terrainFrame(saved: Scene, layer: TileLayer) {
  const { width, height } = saved;
  const baseline = saved.tileLayers.find((t) => t.id === layer.id);
  if (!baseline) return;
  const changed = new Uint8Array(width * height);
  const values = new Map<string, number>();
  const before = new Uint32Array(changed.length);
  const after = new Uint32Array(changed.length);
  function mark(cells: Uint32Array, area: TileArea, value: string) {
    let code = values.get(value);
    if (!code) {
      code = values.size + 1;
      values.set(value, code);
    }
    for (let y = area.y; y < area.y + area.height; y++) {
      const start = y * width + area.x;
      cells.fill(code, start, start + area.width);
    }
  }
  function render(entry: TileLayer, cells: Uint32Array, placements: boolean) {
    if (placements) {
      for (const p of entry.terrainPlacements ?? [])
        mark(cells, terrainPlacementArea(p), JSON.stringify([p.setId, p.cells]));
    } else {
      for (const tile of entry.tiles) mark(cells, tile, tile.tile);
    }
  }
  for (const placements of [false, true]) {
    render(baseline, before, placements);
    render(layer, after, placements);
    for (let i = 0; i < changed.length; i++) if (before[i] !== after[i]) changed[i] = 1;
    before.fill(0);
    after.fill(0);
  }
  return frame(width, changed);
}

function frame(width: number, changed: Uint8Array) {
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
  const parts: TileArea[] = [];
  let count = 0;
  const active = new Map<string, TileArea>();
  for (let row = focus.y; row < bottom; row++) {
    for (let x = left; x < right; ) {
      if (!changed[row * width + x]) {
        x++;
        continue;
      }
      const start = x++;
      while (x < right && changed[row * width + x]) x++;
      count += x - start;
      const key = start + "," + x;
      const prior = active.get(key);
      if (prior && prior.y + prior.height === row - focus.y) prior.height++;
      else {
        const rect = { x: start - left, y: row - focus.y, width: x - start, height: 1 };
        parts.push(rect);
        active.set(key, rect);
      }
    }
  }
  const bounds: TileSelection = {
    x: left,
    y: focus.y,
    width: right - left,
    height: bottom - focus.y,
    parts,
  };
  // A cell becomes reviewed only when Inspect advances from a qualified paint.
  // The final page always has to pass a fresh geometry check at decision time.
  let lastSample:
    | {
        key: string;
        result: { remaining: number; visible: number; next: typeof focus | undefined };
      }
    | undefined;
  function inspect(area?: TileArea, covered?: TileArea, remember = false) {
    const key = [
      area?.x,
      area?.y,
      area?.width,
      area?.height,
      covered?.x,
      covered?.y,
      covered?.width,
      covered?.height,
    ].join(",");
    if (!remember && lastSample?.key === key) return lastSample.result;
    let remaining = 0,
      visible = 0,
      next: typeof focus | undefined;
    for (const part of parts) {
      for (let y = part.y + bounds.y; y < part.y + bounds.y + part.height; y++) {
        for (let x = part.x + bounds.x; x < part.x + bounds.x + part.width; x++) {
          const index = y * width + x;
          if (
            area &&
            x >= area.x &&
            y >= area.y &&
            x + 1 <= area.x + area.width &&
            y + 1 <= area.y + area.height &&
            (!covered ||
              x + 1 <= covered.x ||
              y + 1 <= covered.y ||
              x >= covered.x + covered.width ||
              y >= covered.y + covered.height)
          ) {
            visible++;
            if (remember) changed[index] = 2;
          } else if (changed[index] === 1) {
            remaining++;
            next ??= { x, y };
          }
        }
      }
    }
    const result = { remaining, visible, next };
    lastSample = { key, result };
    return result;
  }
  return { focus, bounds, count, inspect };
}
