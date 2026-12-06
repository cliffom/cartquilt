import type { TileLayer } from "./artwork-model.js";
import { maxBlockoutEntries, type Blockout } from "./blockout-model.js";
import { intersection, type TileArea } from "./grid-geometry.js";

function equal(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Keep the pieces of a painted rectangle outside a changed area.
function subtract<T extends TileArea>(region: T, area: TileArea): T[] {
  const cut = intersection(region, area);
  if (!cut) return [region];
  const right = cut.x + cut.width,
    bottom = cut.y + cut.height;
  return [
    { ...region, height: cut.y - region.y },
    { ...region, y: bottom, height: region.y + region.height - bottom },
    { ...region, y: cut.y, height: cut.height, width: cut.x - region.x },
    { ...region, x: right, y: cut.y, height: cut.height, width: region.x + region.width - right },
  ].filter((piece) => piece.width && piece.height);
}

function difference<T extends TileArea>(from: T[], other: T[], value: keyof T) {
  return from.flatMap((region) => {
    let pieces = [region];
    for (const match of other) {
      if (match[value] === region[value] && intersection(region, match)) {
        pieces = pieces.flatMap((piece) => subtract(piece, match));
        if (!pieces.length) break;
      }
    }
    return pieces;
  });
}

function regionPatch<T extends TileArea>(before: T[], after: T[], value: keyof T) {
  if (equal(before, after)) return (history: T[]) => history;
  const added = difference(after, before, value);
  const changed = [...difference(before, after, value), ...added];
  return (history: T[]) => {
    let regions = history;
    for (const area of changed) regions = regions.flatMap((region) => subtract(region, area));
    return regions.concat(added);
  };
}

export function blockoutHistoryPatch(before: Blockout, after: Blockout) {
  const terrainPatch = regionPatch(before.terrain, after.terrain, "kind");
  const overridePatch = regionPatch(
    before.collisionOverrides ?? [],
    after.collisionOverrides ?? [],
    "kind",
  );
  return (history: Blockout): Blockout | undefined => {
    const terrain = terrainPatch(history.terrain);
    const overrides = overridePatch(history.collisionOverrides ?? []);
    if (Math.max(terrain.length, overrides.length) > maxBlockoutEntries) return;
    return {
      profile: before.profile === after.profile ? history.profile : after.profile,
      elements: equal(before.elements, after.elements) ? history.elements : after.elements,
      terrain,
      ...(overrides.length && { collisionOverrides: overrides }),
    };
  };
}

export function tileHistoryPatch(before: TileLayer[], after: TileLayer[]) {
  const patches = new Map(
    after.map((layer) => {
      const previous = before.find((item) => item.id === layer.id);
      return [layer.id, previous && regionPatch(previous.tiles, layer.tiles, "tile")];
    }),
  );
  const ids = (layers: TileLayer[]) => layers.map((layer) => layer.id);
  return (history: TileLayer[]): TileLayer[] | undefined => {
    // A concurrent stack edit can invalidate a historical reorder or removal.
    if (!equal(ids(before), ids(after)) && !equal(ids(history), ids(before))) return;
    const order = equal(ids(before), ids(after)) ? ids(history) : ids(after);
    const result: TileLayer[] = [];
    for (const id of order) {
      const local = history.find((item) => item.id === id);
      const old = before.find((item) => item.id === id);
      const remote = after.find((item) => item.id === id);
      if (!local || !old || !remote) {
        const layer = remote ?? local;
        if (layer) result.push(layer);
        continue;
      }
      const patch = patches.get(id);
      if (!patch) return;
      result.push({
        ...local,
        name: old.name === remote.name ? local.name : remote.name,
        hidden: old.hidden === remote.hidden ? local.hidden : remote.hidden,
        locked: old.locked === remote.locked ? local.locked : remote.locked,
        tiles: patch(local.tiles),
      });
    }
    // Restoring a stack that omits a remotely edited layer would lose its changes.
    if (
      after.some(
        (layer) =>
          !order.includes(layer.id) &&
          !equal(
            layer,
            before.find((item) => item.id === layer.id),
          ),
      )
    )
      return;
    return result;
  };
}
