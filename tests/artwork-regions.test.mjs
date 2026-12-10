import assert from "node:assert/strict";
import test from "node:test";
import { artworkInArea } from "../.local/test-js/artwork-regions.js";

test("indexes dense layer regions conservatively without duplicates and preserves draw order", () => {
  const regular = Array.from({ length: 1024 }, (_, i) => ({
    x: i % 32,
    y: Math.floor(i / 32),
    width: 1,
    height: 1,
    tile: "floor",
  }));
  const crossing = { x: 31, y: 31, width: 2, height: 2, tile: "rug" };
  const broad = { x: 16, y: 14, width: 48, height: 18, tile: "wall" };
  const tiles = [...regular.slice(0, 512), crossing, broad, ...regular.slice(512)];
  const area = { x: 9, y: 9, width: 30, height: 30 };
  const intersects = ({ x, y, width, height }) =>
    x < area.x + area.width &&
    y < area.y + area.height &&
    x + width > area.x &&
    y + height > area.y;
  assert.deepEqual(artworkInArea(tiles, area).filter(intersects), tiles.filter(intersects));
  assert.ok(artworkInArea(tiles, { x: 63, y: 30, width: 2, height: 2 }).includes(broad));
  assert.ok(artworkInArea(tiles, { x: 32, y: 32, width: 4, height: 4 }).includes(crossing));
  const remote = { x: 9, y: 9, width: 1, height: 1 };
  assert.ok(artworkInArea(tiles, remote).length < tiles.length);
  const edited = tiles.filter((tile) => tile !== crossing);
  assert.ok(!artworkInArea(edited, area).includes(crossing));
  assert.ok(artworkInArea(tiles, area).includes(crossing));
});
