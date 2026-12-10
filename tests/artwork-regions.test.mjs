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

test("speculative Play requests stay near an entrance and within the preload limit", async (t) => {
  const { preloadPlayArtwork } = await import(
    "../.local/test-js/workbench/artwork-preview-surface.js"
  );
  const requested = [];
  const timers = new Set();
  const mocks = {
    location: { pathname: "/projects/canal/" },
    window: {
      setTimeout(callback) {
        timers.add(callback);
        return callback;
      },
      clearTimeout(callback) {
        timers.delete(callback);
      },
    },
    Image: class {
      addEventListener() {}
      set src(url) {
        requested.push({ url, priority: this.fetchPriority });
      }
    },
  };
  for (const [name, value] of Object.entries(mocks)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
  const source = {
    id: "source",
    tileLayers: [],
    exits: [{ destination: { sceneId: "target", entranceId: "near" } }],
  };
  const destination = {
    id: "target",
    entrances: [{ id: "near", x: 12, y: 8 }],
    tileLayers: [
      {
        tiles: [
          { x: 120, y: 120, width: 1, height: 1, tile: "tile:far.png" },
          ...Array.from({ length: 64 }, (_, i) => ({
            x: (i % 8) + 8,
            y: Math.floor(i / 8) + 6,
            width: 1,
            height: 1,
            tile: `tile:near-${i}.png`,
          })),
        ],
      },
    ],
  };
  const cache = new Map();
  const stop = preloadPlayArtwork(source, { x: 0, y: 0 }, [source, destination], cache);
  try {
    for (const callback of timers) {
      timers.delete(callback);
      callback();
    }
    assert.equal(requested.length, 32);
    assert.equal(cache.size, 32);
    assert.ok(
      requested.every(({ url, priority }) => url.includes("/tile/near-") && priority === "low"),
    );
  } finally {
    stop();
  }
});
