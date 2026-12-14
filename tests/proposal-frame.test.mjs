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
  assert.equal(frame.regions.length, 1);
  assert.equal(frame.inspect(area(0, 0, 96.5, 120), undefined, true).remaining, 96 * 120);
  assert.equal(frame.inspect(area(96, 0, 96, 120)).remaining, 0);
});

test("profile-only preview reviews effective landing, climb and footprint changes", () => {
  const blockout = {
    profile: "top-down",
    elements: [],
    terrain: [
      { kind: "one-way", ...area(189, 117) },
      { kind: "climb", ...area(2, 2) },
      { kind: "blocked", ...area(3, 2) },
      { kind: "one-way", ...area(4, 2) },
    ],
    collisionOverrides: [{ kind: "open", ...area(4, 2) }],
  };
  const scene = {
    width: 192,
    height: 120,
    blockout,
    actors: [{ id: "gate", name: "Gate", x: 48, y: 48, footprint: area(0, 0, 8, 8) }],
  };
  const frame = blockoutFrame(scene, { ...blockout, profile: "platformer" });
  assert.equal(frame?.count, 3);
  assert.deepEqual(frame.inspect(area(0, 0, 16, 16), undefined, true).next, { x: 189, y: 117 });
  assert.equal(frame.inspect(area(189, 117)).remaining, 0);
});

test("fragmented proposal strokes only rectangles overlapping the bitmap", async () => {
  const { drawSceneSelection } = await import("../.local/test-js/workbench/blockout-renderer.js");
  const stripes = (vertical) => ({
    profile: "top-down",
    elements: [],
    terrain: Array.from({ length: 512 }, (_, i) => ({
      kind: "water",
      ...area(vertical ? 2 * i : 0, vertical ? 0 : 2 * i, vertical ? 1 : 1024, vertical ? 1024 : 1),
    })),
  });
  const frame = blockoutFrame(
    { width: 1024, height: 1024, blockout: stripes(false) },
    stripes(true),
  );
  assert.equal(frame.count, 524288);
  let strokes = 0;
  const ctx = {
    clearRect() {},
    strokeRect() {
      strokes++;
    },
  };
  const canvas = { width: 64, height: 64, getContext: () => ctx };
  drawSceneSelection(canvas, 1024, { x: 1024, y: 1024 }, 1, undefined, {
    area: frame.bounds,
    blocked: false,
    visibleParts: frame.visibleParts,
  });
  assert.equal(strokes, 64);
});
