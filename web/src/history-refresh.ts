import { type TileLayer, withMatchingTerrainPlacements } from "./artwork-model.js";
import { maxBlockoutEntries, type Blockout } from "./blockout-model.js";
import { areasOverlap, subtractArea, type TileArea } from "./grid-geometry.js";

function equal(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Subtract in source order without rebuilding the entire fragment list
// after every cut. Each child resumes at the next cut. Reverse the push
// order so the result matches sequential flatMap, even for nested splits.
function subtractCuts<T extends TileArea>(region: T, cuts: readonly TileArea[]) {
  if (!cuts.length) return [region];
  if (cuts.length === 1) return subtractArea(region, cuts[0]);
  const result: T[] = [];
  const pending = [{ piece: region, start: 0 }];
  for (let next = pending.pop(); next; next = pending.pop()) {
    const { piece, start } = next;
    let i = start;
    while (i < cuts.length && !areasOverlap(piece, cuts[i])) i++;
    if (i === cuts.length) {
      result.push(piece);
      continue;
    }
    const children = subtractArea(piece, cuts[i]);
    for (let j = children.length - 1; j >= 0; j--)
      pending.push({ piece: children[j], start: i + 1 });
  }
  return result;
}

function difference<T extends TileArea>(from: T[], other: T[], value: keyof T) {
  return from.flatMap((region) =>
    subtractCuts(
      region,
      other.filter((match) => match[value] === region[value] && areasOverlap(region, match)),
    ),
  );
}

function regionPatch<T extends TileArea>(before: T[], after: T[], value: keyof T) {
  if (equal(before, after)) return (history: T[]) => history;
  const added = difference(after, before, value);
  const changed = [...difference(before, after, value), ...added];
  // At the first row of a historical rectangle, consider every active
  // cut. Below it only newly starting cuts can enter the rectangle.
  // This visits each candidate pair once even for full-height strips.
  const active: number[][] = [];
  const starts: number[][] = [];
  for (const [index, area] of changed.entries()) {
    starts[area.y] ??= [];
    starts[area.y].push(index);
    for (let y = area.y; y < area.y + area.height; y++) {
      active[y] ??= [];
      active[y].push(index);
    }
  }
  // Unchanged rectangles are shared across history entries. Reuse their
  // fragments only for this exact patch.
  const retained = new WeakMap<T, T[]>();
  function retain(region: T): T[] {
    const cached = retained.get(region);
    if (cached) return cached;
    const cuts: number[] = [];
    for (let y = region.y; y < region.y + region.height; y++) {
      const candidates = y === region.y ? active[y] : starts[y];
      if (!candidates) continue;
      for (const index of candidates) {
        if (areasOverlap(region, changed[index])) cuts.push(index);
      }
    }
    // Restore source order so subtraction produces identical fragments.
    if (region.height > 1 && cuts.length > 1) cuts.sort((a, b) => a - b);
    const pieces = subtractCuts(
      region,
      cuts.map((index) => changed[index]),
    );
    retained.set(region, pieces);
    return pieces;
  }
  return (history: T[]) => history.flatMap(retain).concat(added);
}

// Insert missing IDs next to their nearest surviving neighbor in the incoming order.
function insertMissing(order: string[], incoming: string[]) {
  const present = new Set(order);
  const insertions = new Map<string, string[]>();
  let pending: string[] = [];
  for (const id of incoming) {
    if (!present.has(id)) pending.push(id);
    else if (pending.length) {
      insertions.set(id, pending);
      pending = [];
    }
  }
  return order.flatMap((id) => [...(insertions.get(id) ?? []), id]).concat(pending);
}

function historyOrder(before: string[], after: string[], history: string[]) {
  if (equal(before, after)) return history;
  const original = new Set(before),
    saved = new Set(after),
    historical = new Set(history);
  const local = history.filter((id) => !original.has(id) || saved.has(id));
  const remote = after.filter((id) => !original.has(id) || historical.has(id));
  const common = before.filter((id) => saved.has(id) && historical.has(id));
  const shared = new Set(common);
  const remoteOrder = remote.filter((id) => shared.has(id));
  if (equal(common, remoteOrder)) return insertMissing(local, remote);
  const localOrder = local.filter((id) => shared.has(id));
  if (equal(localOrder, common) || equal(localOrder, remoteOrder))
    return insertMissing(remote, local);
}

export function blockoutHistoryPatch(before: Blockout, after: Blockout) {
  const terrainPatch = regionPatch(before.terrain, after.terrain, "kind");
  const overridePatch = regionPatch(
    before.collisionOverrides ?? [],
    after.collisionOverrides ?? [],
    "kind",
  );
  const oldElements = new Map(before.elements.map((e) => [e.id, e]));
  const changedElements = after.elements.filter((e) => !equal(oldElements.get(e.id), e));
  const beforeIDs = [...oldElements.keys()];
  const afterIDs = after.elements.map((e) => e.id);
  const savedIDs = new Set(afterIDs);
  return (history: Blockout): Blockout | undefined => {
    const terrain = terrainPatch(history.terrain);
    const overrides = overridePatch(history.collisionOverrides ?? []);
    if (Math.max(terrain.length, overrides.length) > maxBlockoutEntries) return;
    const local = new Map(history.elements.map((e) => [e.id, e]));
    // A remote edit to a marker takes precedence over historical deletion.
    for (const element of changedElements) local.set(element.id, element);
    const order = historyOrder(
      beforeIDs,
      afterIDs,
      [...local.keys()].filter((id) => oldElements.has(id) || !savedIDs.has(id)),
    );
    if (!order) return;
    const elements = order.flatMap((id) => local.get(id) ?? []);
    if (
      elements.length > maxBlockoutEntries ||
      elements.filter((e) => e.kind === "player-spawn").length > 1
    )
      return;
    // Match decodeBlockout's key order for the save acknowledgement comparison.
    return {
      profile: before.profile === after.profile ? history.profile : after.profile,
      terrain,
      elements,
      ...(overrides.length && { collisionOverrides: overrides }),
    };
  };
}

export function tileHistoryPatch(
  before: TileLayer[],
  after: TileLayer[],
  width: number,
  height: number,
) {
  const patches = new Map(
    after.map((layer) => {
      const previous = before.find((item) => item.id === layer.id);
      return [layer.id, previous && regionPatch(previous.tiles, layer.tiles, "tile")];
    }),
  );
  const ids = (layers: TileLayer[]) => layers.map((layer) => layer.id);
  return (history: TileLayer[]): TileLayer[] | undefined => {
    const order = historyOrder(ids(before), ids(after), ids(history));
    if (!order) return;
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
      const key = ({ x, y }: { x: number; y: number }) => y * width + x;
      const oldPlacements = new Map((old.terrainPlacements ?? []).map((p) => [key(p), p]));
      const newPlacements = new Map((remote.terrainPlacements ?? []).map((p) => [key(p), p]));
      const added = [...newPlacements.values()].filter((p) => !equal(p, oldPlacements.get(key(p))));
      const retained = local.terrainPlacements?.filter((p) =>
        equal(oldPlacements.get(key(p)), newPlacements.get(key(p))),
      );
      const { terrainPlacements: _, ...localFields } = local;
      const terrainPlacements = [...added, ...(retained ?? [])];
      result.push(
        withMatchingTerrainPlacements(
          {
            ...localFields,
            ...(terrainPlacements.length > 0 && { terrainPlacements }),
            name: old.name === remote.name ? local.name : remote.name,
            hidden: old.hidden === remote.hidden ? local.hidden : remote.hidden,
            locked: old.locked === remote.locked ? local.locked : remote.locked,
            tiles: patch(local.tiles),
          },
          width,
          height,
        ),
      );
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
