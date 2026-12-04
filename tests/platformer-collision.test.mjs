import assert from "node:assert/strict";
import test from "node:test";
import {
  resolvePlatformerCollision,
  sweepPlatformerAxis,
} from "../.local/test-js/platformer-collision.js";

const terrain = [
  { kind: "one-way", x: 2, y: 3, width: 2, height: 1 },
  { kind: "blocked", x: 4, y: 2, width: 1, height: 3 },
  { kind: "water", x: 1, y: 3, width: 1, height: 1 },
];
const room = resolvePlatformerCollision(6, 6, terrain);
const body = (x, y, width = 8, height = 8) => ({ x, y, width, height });

test("a platformer lands only when descending across a one-way top edge", () => {
  assert.deepEqual(room.cellAt(2, 3), { terrain: "one-way", blocked: false });
  assert.equal(sweepPlatformerAxis(room, body(16, 10), "y", 30), 6);
  assert.equal(sweepPlatformerAxis(room, body(16, 16), "y", 1), 0);
  assert.equal(sweepPlatformerAxis(room, body(16, 32), "y", -20), -20);
  assert.equal(sweepPlatformerAxis(room, body(16, 20), "y", 8), 8);
  assert.equal(sweepPlatformerAxis(room, body(8, 24), "x", 8), 8);
  assert.equal(sweepPlatformerAxis(room, body(8, 10), "y", 18), 18);
  assert.equal(sweepPlatformerAxis(room, body(9, 10), "y", 18), 6);
});

test("solid terrain and scene edges stop platformer movement at the first crossed face", () => {
  assert.deepEqual(room.cellAt(4, 2), { terrain: "blocked", blocked: true });
  assert.equal(sweepPlatformerAxis(room, body(16, 20), "x", 30), 8);
  assert.equal(sweepPlatformerAxis(room, body(40, 20), "x", -30), 0);
  assert.equal(sweepPlatformerAxis(room, body(32, 41), "y", -16), -1);
  assert.equal(sweepPlatformerAxis(room, body(32, 0), "y", 30), 8);
  assert.equal(sweepPlatformerAxis(room, body(8, 8), "x", -20), -8);
  assert.equal(sweepPlatformerAxis(room, body(40, 0), "x", 16), 0);
});

test("a one-way tile can be opened or made solid on every face independently of its neighbors", () => {
  const override = (kind) =>
    resolvePlatformerCollision(6, 6, terrain, [{ kind, x: 2, y: 3, width: 1, height: 1 }]);
  const open = override("open");
  assert.equal(sweepPlatformerAxis(open, body(16, 10), "y", 30), 30);
  // The neighboring tile under the right edge of the player is still one-way.
  assert.equal(sweepPlatformerAxis(open, body(17, 10), "y", 30), 6);
  const solid = override("blocked");
  assert.equal(sweepPlatformerAxis(solid, body(16, 10), "y", 30), 6);
  assert.equal(sweepPlatformerAxis(solid, body(16, 32), "y", -20), 0);
  assert.equal(sweepPlatformerAxis(solid, body(8, 24), "x", 8), 0);
  assert.equal(sweepPlatformerAxis(solid, body(24, 24), "x", -8), 0);
});
