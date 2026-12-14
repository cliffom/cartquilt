import assert from "node:assert/strict";
import test from "node:test";
import { blockoutFrame, terrainFrame } from "../.local/test-js/proposal-frame.js";
const area = (x, y, width = 1, height = 1) => ({ x, y, width, height });
test("move endpoints, overlapping collision and erasure count distinct cells", () => {
  const marker = { id: "note", kind: "note", ...area(0, 0, 2) };
  const blockout = {
    profile: "top-down",
    elements: [marker],
    terrain: [{ kind: "water", ...area(0, 0) }],
  };
  const frame = blockoutFrame(
    { width: 192, height: 120, blockout },
    {
      ...blockout,
      elements: [{ ...marker, x: 190, y: 119 }],
      terrain: [],
      collisionOverrides: [{ kind: "open", ...area(191, 119) }],
    },
  );
  assert.equal(frame.count, 4);
  assert.equal(frame.inspect(area(0, 0, 2), area(0.25, 0)).remaining, 4);
  assert.equal(frame.inspect(area(0, 0, 2), undefined, true).remaining, 2);
  assert.deepEqual(frame.inspect(area(190, 119, 2)), { visible: 2, remaining: 0, next: undefined });
  assert.equal(frame.inspect(area(100, 50)).visible, 0);
});
test("resolved Terrain ignores storage splits and unchanged overlaps, includes changed neighbor", () => {
  const base = {
    id: "base",
    tiles: [
      { tile: "wall", ...area(0, 0, 10) },
      { tile: "roof", ...area(5, 0) },
    ],
  };
  const scene = { width: 10, height: 4, tileLayers: [base] };
  const split = {
    ...base,
    tiles: [{ tile: "wall", ...area(0, 0, 5) }, { tile: "wall", ...area(5, 0, 5) }, base.tiles[1]],
  };
  assert.equal(terrainFrame(scene, base), undefined);
  assert.equal(terrainFrame(scene, split), undefined);
  const changed = terrainFrame(scene, {
    ...split,
    terrainPlacements: [{ x: 3, y: 2, setId: "roads", cells: ["new"] }],
  });
  assert.equal(changed.count, 1);
  assert.deepEqual(changed.focus, { x: 3, y: 2 });
});
test("dense changes can be reviewed across clipped pages", () => {
  const blockout = { profile: "top-down", elements: [], terrain: [] };
  const frame = blockoutFrame(
    { width: 192, height: 120, blockout },
    { ...blockout, terrain: [{ kind: "water", ...area(0, 0, 192, 120) }] },
  );
  assert.equal(frame.count, 192 * 120);
  assert.equal(frame.bounds.parts.length, 1);
  assert.equal(frame.inspect(area(0, 0, 96.5, 120), undefined, true).remaining, 96 * 120);
  assert.equal(frame.inspect(area(96, 0, 96, 120)).remaining, 0);
});
