import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateGbcSprites, gbcCameraBounds } from "../.local/test-js/gbc-diagnostics.js";

test("GBC estimates cull each object at pixel-aligned viewport edges", () => {
  const actors = [{ x: 8, y: 8, width: 12, height: 16 }];
  assert.deepEqual(gbcCameraBounds({ width: 32, height: 24 }), { x: 96, y: 48 });
  assert.deepEqual(gbcCameraBounds({ width: 12, height: 11 }), { x: 0, y: 0 });
  assert.deepEqual(estimateGbcSprites(actors, { x: 16, y: 16 }), {
    onscreen: 1,
    peak: 1,
    scanline: 0,
    contributors: actors,
  });
  assert.deepEqual(estimateGbcSprites(actors, { x: 15, y: 15 }), {
    onscreen: 4,
    peak: 2,
    scanline: 0,
    contributors: actors,
  });
  assert.deepEqual(estimateGbcSprites(actors, { x: 24, y: 0 }), {
    onscreen: 0,
    peak: 0,
    scanline: 0,
    contributors: [],
  });
  const corner = [{ x: 159, y: 143, width: 16, height: 16 }];
  assert.deepEqual(estimateGbcSprites(corner, { x: 0, y: 0 }), {
    onscreen: 1,
    peak: 1,
    scanline: 143,
    contributors: corner,
  });
});

test("peak attribution uses clipped object footprints and takes the first tied scanline", () => {
  const actor = { id: "first", x: 8, y: 110, width: 9, height: 8 };
  const neighbor = { id: "neighbor", x: 174, y: 109, width: 8, height: 8 };
  const padding = { id: "padded", x: 43, y: 106, width: 8, height: 2 };
  const offscreen = { id: "offscreen", x: 176, y: 110, width: 8, height: 8 };
  const result = estimateGbcSprites([actor, neighbor, padding, offscreen], { x: 16, y: 100 });
  assert.deepEqual(result, {
    onscreen: 3,
    peak: 3,
    scanline: 10,
    contributors: [actor, neighbor, padding],
  });
});
