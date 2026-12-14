import test from "node:test";
import assert from "node:assert/strict";
import { blockoutHistoryPatch } from "../.local/test-js/history-refresh.js";
import { subtractArea } from "../.local/test-js/grid-geometry.js";
import { Workspace } from "../.local/test-js/model.js";
import { blockoutReview } from "../.local/test-js/independent-review.js";

function fixture() {
  const scene = {
    id: "brook",
    width: 20,
    height: 18,
    world: { x: 0, y: 0 },
    actors: [],
    entrances: [],
    exits: [],
    tileLayers: [{ id: "ground", name: "Ground", hidden: false, tiles: [] }],
    blockout: { profile: "top-down", elements: [], terrain: [] },
  };
  const w = new Workspace({ project: { id: "river", scenes: [scene] }, revision: "before" });
  const doc = w.active;
  const paint = (x) => doc.paintTiles("ground", "rug", new Set([x]));
  const proposal = {
    ...scene.blockout,
    terrain: [{ kind: "water", x: 4, y: 0, width: 2, height: 1 }],
  };
  const review = () => blockoutReview(w, scene, proposal);
  return { w, doc, scene, proposal, paint, review };
}

test("independent paint retains selection, camera and both history directions on refresh", () => {
  const { w, doc, scene, proposal, paint, review } = fixture();
  paint(1);
  paint(2);
  doc.restoreDraft("undo");
  w.openScene(scene.id, true);
  Object.assign(w.viewportCamera, { x: 17, y: 33, zoom: 3 });
  w.tileLayerSelections.set(scene.id, "ground");
  const camera = { ...w.viewportCamera };
  const draft = structuredClone(doc.scene.tileLayers);
  assert.equal(review()(w), "independent");
  w.refreshSceneSnapshot({
    revision: "accepted",
    project: { id: "river", scenes: [{ ...scene, blockout: proposal }] },
  });
  assert.equal(w.active, doc);
  assert.deepEqual(w.viewportCamera, camera);
  assert.equal(w.tileLayerSelections.get(scene.id), "ground");
  assert.deepEqual(doc.scene.tileLayers, draft);
  assert.deepEqual(doc.draftTargets, ["tileLayers"]);
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.tileLayers, scene.tileLayers);
  assert.deepEqual(doc.scene.blockout, proposal);
  doc.restoreDraft("redo");
  assert.deepEqual(doc.scene.tileLayers, draft);
  doc.restoreDraft("redo");
  assert.notDeepEqual(doc.scene.tileLayers, draft);
  assert.deepEqual(doc.baseline.blockout, proposal);
});

test("a review cannot follow changed work even after undo, another workspace or revision", () => {
  const { w, paint, review, doc } = fixture();
  const clean = review();
  paint(1);
  assert.equal(clean(w), "changed");
  const check = review();
  assert.equal(check(fixture().w), "changed");
  paint(2);
  assert.equal(check(w), "changed");
  doc.restoreDraft("undo");
  assert.equal(check(w), "changed");
  const next = review();
  w.snapshot.revision = "other";
  assert.equal(next(w), "changed");
});

test("overlap, uncertain dependencies, structure and pending edits block approval", () => {
  for (const change of [
    ({ paint }) => paint(5),
    ({ doc }) => doc.addTileLayer("other", "Other"),
    ({ doc }) => doc.renameTileLayer("ground", "Other"),
    ({ doc }) => doc.paintBlockout(new Set([8]), "blocked"),
    ({ doc }) => (doc.combinedMovePending = true),
    ({ doc }) => (doc.pendingLayers.tileLayers = {}),
    ({ doc }) => (doc.blockoutReviewRequired = true),
    ({ doc }) => (doc.actorPositionInput = "ready"),
    ({ doc }) => (doc.scene.tileLayers[0].terrainPlacements = [{ x: 1, y: 0, cells: ["rug"] }]),
    ({ scene }) => scene.actors.push({ footprint: { x: 0, y: 0, width: 8, height: 8 } }),
    ({ proposal }) => (proposal.profile = "platformer"),
    ({ proposal }) =>
      (proposal.elements = [{ id: "note", kind: "note", x: 1, y: 1, width: 1, height: 1 }]),
    ({ proposal }) =>
      (proposal.collisionOverrides = [{ kind: "open", x: 4, y: 0, width: 1, height: 1 }]),
    ({ proposal }) => (proposal.terrain = []),
    ({ w }) => w.positions.set("brook", { x: 10, y: 0 }),
    ({ w, doc }) => w.detachedBlockouts.set(1, doc),
  ]) {
    const f = fixture();
    f.paint(1);
    change(f);
    assert.equal(f.review()(f.w), "blocked", String(change));
  }
});

test("a reviewed change cannot evict an unrepresentable Blockout Undo or Redo", () => {
  const { scene, proposal } = fixture();
  scene.width = scene.height = 128;
  const w = new Workspace({ project: { id: "river", scenes: [scene] }, revision: "before" });
  const doc = w.active;
  doc.paintTiles("ground", "rug", new Set([1]));
  const cells = new Set(
    Array.from({ length: 4096 }, (_, i) => 2 * (i % 64) + 256 * Math.floor(i / 64)),
  );
  doc.paintBlockout(cells, "blocked");
  const dense = doc.scene.blockout;
  assert.equal(dense.terrain.length, 4096);
  doc.restoreDraft("undo");
  proposal.terrain[0].x = 3;
  proposal.terrain[0].width = 1;
  assert.equal(blockoutReview(w, scene, proposal)(w), "history");
  assert.deepEqual(doc.draftTargets, ["tileLayers"]);
  doc.restoreDraft("redo");
  assert.deepEqual(doc.scene.blockout, dense);
  doc.paintBlockout(cells, "erase");
  assert.equal(blockoutReview(w, scene, proposal)(w), "history");
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.blockout, dense);
});

for (const operation of ["delete", "replace", "retain"]) {
  test("check private imported tile coverage after catalog " + operation, () => {
    const { scene, proposal } = fixture();
    const tile = "tile:asset-" + "1".repeat(32);
    const versions = new Map([[tile, "a".repeat(64)]]);
    const project = { id: "river", scenes: [scene] };
    const w = new Workspace({ revision: "base", project, tileImageVersions: versions });
    const doc = w.active;
    doc.paintTiles("ground", tile, new Set([0]));
    const next = new Map(versions);
    if (operation === "delete") next.delete(tile);
    if (operation === "replace") next.set(tile, "b".repeat(64));
    const draft = structuredClone(doc.scene.tileLayers);
    w.refreshSceneSnapshot({ revision: "current", project, tileImageVersions: next });
    assert.equal(
      blockoutReview(w, scene, proposal)(w),
      operation === "retain" ? "independent" : "assets",
    );
    assert.deepEqual(doc.scene.tileLayers, draft);
    assert.equal(doc.canUndo, true);
  });
}

test("unchanged missing tile coverage can remain while another cell changes", () => {
  const { scene, proposal } = fixture();
  scene.tileLayers[0].tiles.push({
    x: 0,
    y: 0,
    width: 2,
    height: 1,
    tile: "tile:asset-" + "1".repeat(32),
  });
  const w = new Workspace({ revision: "base", project: { id: "river", scenes: [scene] } });
  w.active.paintTiles("ground", "rug", new Set([1]));
  assert.equal(blockoutReview(w, scene, proposal)(w), "independent");
});

test("new private coverage uses the catalog at paint time across replacement and Undo", () => {
  const { scene, proposal } = fixture();
  const tile = "tile:asset-" + "1".repeat(32);
  const snapshot = (revision, image) => ({
    revision,
    project: { id: "river", scenes: [scene] },
    tileImageVersions: new Map([[tile, image.repeat(64)]]),
  });
  const w = new Workspace(snapshot("start", "a"));
  const doc = w.active;
  const check = () => blockoutReview(w, scene, proposal)(w);
  doc.paintTiles("ground", "rug", new Set([0]));
  w.refreshSceneSnapshot(snapshot("replaced", "b"));
  doc.paintTiles("ground", tile, new Set([1]));
  const fresh = check();
  w.refreshSceneSnapshot(snapshot("reverted", "a"));
  assert.equal(check(), "assets");
  assert.equal(fresh, "independent");
  doc.restoreDraft("undo");
  assert.equal(check(), "independent");
  doc.restoreDraft("redo");
  assert.equal(check(), "assets");
  doc.paintTiles("ground", tile, new Set([2]));
  assert.equal(check(), "assets");
  w.refreshSceneSnapshot(snapshot("again", "b"));
  assert.equal(check(), "assets");
  doc.restoreDraft("undo");
  assert.equal(check(), "independent");
});

test("dense disjoint history stays inside the Live authorization window", () => {
  const { scene } = fixture();
  scene.width = scene.height = 128;
  const terrain = Array.from({ length: 4096 }, (_, i) => ({
    kind: "blocked",
    x: 2 * (i % 64),
    y: 2 * Math.floor(i / 64),
    width: 1,
    height: 1,
  }));
  scene.blockout.terrain = terrain;
  const w = new Workspace({ revision: "base", project: { id: "river", scenes: [scene] } });
  const doc = w.active;
  doc.paintTiles("ground", "rug", new Set([128]));
  doc.paintBlockout(new Set(terrain.map((t) => t.y * 128 + t.x)), "erase");
  doc.paintBlockout(new Set(terrain.map((t) => t.y * 128 + t.x + 1)), "blocked");
  for (let i = 0; i < 48; i++) doc.paintBlockout(new Set([1]), i % 2 ? "blocked" : "erase");
  const expected = doc.scene.blockout;
  for (let i = 0; i < 50; i++) doc.restoreDraft("undo");
  const proposal = { ...scene.blockout, terrain: [] };
  const start = performance.now();
  assert.equal(blockoutReview(w, scene, proposal)(w), "independent");
  const elapsed = performance.now() - start;
  // Go allows eight seconds including polling, transport and display checks.
  assert.ok(elapsed < 4000, "history preflight took " + elapsed + " ms");
  w.refreshSceneSnapshot({
    revision: "accepted",
    project: { id: "river", scenes: [{ ...scene, blockout: proposal }] },
  });
  for (let i = 0; i < 50; i++) doc.restoreDraft("redo");
  assert.deepEqual(doc.scene.blockout, expected);
  for (let i = 0; i < 50; i++) doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.blockout, proposal);
});

test("tall strips stay inside the Live window and preserve all 50 history steps", () => {
  const { scene } = fixture();
  const size = 1024;
  scene.width = scene.height = size;
  scene.blockout.terrain = Array.from({ length: size / 2 }, (_, i) => ({
    kind: "blocked",
    x: 2 * i,
    y: 0,
    width: 1,
    height: size - 1,
  }));
  const w = new Workspace({ revision: "base", project: { id: "river", scenes: [scene] } });
  const doc = w.active;
  const last = size * size - 1;
  doc.paintTiles("ground", "rug", new Set([last]));
  for (let i = 0; i < 50; i++) doc.paintBlockout(new Set([last - 1]), i % 2 ? "erase" : "water");
  for (let i = 0; i < 50; i++) doc.restoreDraft("undo");
  const proposal = { ...scene.blockout, terrain: [] };
  const start = performance.now();
  assert.equal(blockoutReview(w, scene, proposal)(w), "independent");
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 4000, "tall strip preflight took " + elapsed + " ms");
  w.refreshSceneSnapshot({
    revision: "accepted",
    project: { id: "river", scenes: [{ ...scene, blockout: proposal }] },
  });
  const water = [{ kind: "water", x: size - 2, y: size - 1, width: 1, height: 1 }];
  for (const direction of ["redo", "undo"]) {
    for (let i = 0; i < 50; i++) {
      doc.restoreDraft(direction);
      assert.deepEqual(doc.scene.blockout.terrain, i % 2 ? [] : water);
    }
  }
  assert.deepEqual(doc.draftTargets, ["tileLayers"]);
  assert.equal(doc.sampleTile("ground", { x: size - 1, y: size - 1 }), "rug");
});

test("crossing strips prepare before approval and retain every Redo after refresh", () => {
  const { scene } = fixture();
  const width = 512,
    height = 320;
  scene.width = width;
  scene.height = height + 1;
  // Paint the even columns first. A left-to-right cut order would hide
  // the growth in intermediate fragments that occurs with alternating cuts.
  scene.blockout.terrain = Array.from({ length: width }, (_, i) => ({
    kind: i < width / 2 ? "blocked" : "water",
    x: 2 * (i % (width / 2)) + Math.floor(i / (width / 2)),
    y: 0,
    width: 1,
    height,
  }));
  const w = new Workspace({ revision: "base", project: { id: "river", scenes: [scene] } });
  const doc = w.active;
  const bottom = width * height;
  doc.paintTiles("ground", "rug", new Set([bottom + 1]));
  doc.paintBlockout(new Set(Array.from({ length: bottom }, (_, i) => i)), "erase");
  for (let row = 0; row < 2; row++) {
    const cells = Array.from(
      { length: bottom / 2 },
      (_, i) => (2 * Math.floor(i / width) + row) * width + (i % width),
    );
    doc.paintBlockout(new Set(cells), row ? "hazard" : "pit");
  }
  for (let i = 0; i < 47; i++) doc.paintBlockout(new Set([bottom]), i % 2 ? "erase" : "water");
  for (let i = 0; i < 50; i++) doc.restoreDraft("undo");
  const proposal = { ...scene.blockout, terrain: [] };
  const start = performance.now();
  const review = blockoutReview(w, scene, proposal);
  const prepared = performance.now();
  assert.equal(review(w), "independent");
  const checked = performance.now();
  assert.ok(
    checked - prepared < 1000,
    "crossing strip authorization took " + (checked - prepared) + " ms",
  );
  assert.ok(
    prepared - start < 4000,
    "crossing strip preparation took " + (prepared - start) + " ms",
  );
  assert.deepEqual(doc.scene.blockout, scene.blockout);
  w.refreshSceneSnapshot({
    revision: "accepted",
    project: { id: "river", scenes: [{ ...scene, blockout: proposal }] },
  });
  assert.ok(performance.now() - checked < 4000, "crossing strip refresh exceeded budget");
  const water = [{ kind: "water", x: 0, y: height, width: 1, height: 1 }];
  for (const direction of ["redo", "undo"]) {
    for (let i = 0; i < 50; i++) {
      assert.equal(direction === "redo" ? doc.canRedo : doc.canUndo, true);
      doc.restoreDraft(direction);
      const step = direction === "redo" ? i + 1 : 49 - i;
      assert.deepEqual(doc.scene.blockout.terrain, step >= 4 && step % 2 === 0 ? water : []);
    }
  }
  assert.deepEqual(doc.draftTargets, ["tileLayers"]);
  assert.equal(doc.sampleTile("ground", { x: 1, y: height }), "rug");
});

test("a pending history entry invalidates preflight even before the scene changes", () => {
  const { w, doc, paint, review } = fixture();
  paint(1);
  const check = review();
  const working = doc.scene;
  const finish = doc.beginBlockoutEdit();
  assert.equal(doc.scene, working);
  assert.equal(check(w), "changed");
  finish();
  assert.equal(review()(w), "independent");
});

test("partial crossing cuts retain sequential fragment order across repeated history entries", () => {
  const { scene } = fixture();
  const before = {
    ...scene.blockout,
    terrain: [
      { kind: "water", x: 5, y: 3, width: 2, height: 6 },
      { kind: "water", x: 1, y: 0, width: 2, height: 6 },
      { kind: "water", x: 9, y: 1, width: 1, height: 5 },
    ],
  };
  const after = {
    ...scene.blockout,
    terrain: [
      { kind: "pit", x: 2, y: 4, width: 9, height: 1 },
      { kind: "water", x: 5, y: 5, width: 2, height: 1 },
    ],
  };
  const previous = {
    ...scene.blockout,
    terrain: [
      { kind: "blocked", x: 0, y: 1, width: 12, height: 6 },
      { kind: "hazard", x: 1, y: 8, width: 10, height: 2 },
    ],
  };
  // The retained water cell range splits the first removal into two cuts.
  const [first, ...others] = before.terrain;
  const cuts = [...subtractArea(first, after.terrain[1]), ...others, after.terrain[0]];
  let expected = previous.terrain;
  for (const area of cuts) expected = expected.flatMap((piece) => subtractArea(piece, area));
  const patch = blockoutHistoryPatch(before, after);
  for (const history of [
    previous,
    { ...previous, terrain: previous.terrain.slice() },
    structuredClone(previous),
  ]) {
    assert.deepEqual(patch(history).terrain, [...expected, after.terrain[0]]);
  }
});

test("maximum-size scene with 6,000 Artwork layers only compares changed coverage before authorization", () => {
  const { scene, proposal } = fixture();
  scene.width = scene.height = 1024;
  for (let i = 1; i < 6000; i++)
    scene.tileLayers.push({ id: "layer" + i, name: "Layer " + i, hidden: false, tiles: [] });
  const w = new Workspace({ revision: "base", project: { id: "river", scenes: [scene] } });
  const doc = w.active;
  const cell = 1023 * 1024 + 1;
  doc.paintTiles("ground", "rug", new Set([cell]));
  const start = performance.now();
  const check = blockoutReview(w, scene, proposal);
  const prepared = performance.now();
  assert.equal(check(w), "independent");
  const duration = performance.now() - prepared;
  assert.ok(duration < 1000, "many-layer authorization took " + duration + " ms");
  assert.ok(prepared - start < 4000, "many-layer preparation took " + (prepared - start) + " ms");
  doc.renameTileLayer("layer5999", "Changed");
  assert.equal(check(w), "changed");
  assert.equal(blockoutReview(w, scene, proposal)(w), "blocked");
  doc.restoreDraft("undo");
  doc.paintTiles("layer5999", "rug", new Set([2]));
  assert.equal(blockoutReview(w, scene, proposal)(w), "blocked");
  doc.restoreDraft("undo");
  assert.equal(blockoutReview(w, scene, proposal)(w), "independent");
  w.refreshSceneSnapshot({
    revision: "accepted",
    project: { id: "river", scenes: [{ ...scene, blockout: proposal }] },
  });
  assert.deepEqual(doc.draftTargets, ["tileLayers"]);
  doc.restoreDraft("undo");
  assert.equal(doc.scene.tileLayers[0].tiles.length, 0);
  doc.restoreDraft("redo");
  assert.equal(doc.sampleTile("ground", { x: 1, y: 1023 }), "rug");
  assert.deepEqual(doc.scene.blockout, proposal);
});

test("authorization rechecks catalog identity and live blockers without repeating tile work", () => {
  const { scene, proposal } = fixture();
  const tile = "tile:asset-" + "1".repeat(32);
  const versions = new Map([[tile, "a".repeat(64)]]);
  const w = new Workspace({
    revision: "base",
    project: { id: "river", scenes: [scene] },
    tileImageVersions: versions,
  });
  const doc = w.active;
  doc.paintTiles("ground", tile, new Set([1]));
  let reads = 0;
  const verify = doc.hasCurrentTileImage.bind(doc);
  doc.hasCurrentTileImage = (id) => {
    reads++;
    return verify(id);
  };
  const check = blockoutReview(w, scene, proposal);
  assert.equal(reads, 1);
  assert.equal(check(w), "independent");
  doc.pendingLayers.tileLayers = {};
  assert.equal(check(w), "blocked");
  doc.pendingLayers.tileLayers = undefined;
  doc.updateTileCatalog(new Map());
  assert.equal(check(w), "changed");
  assert.equal(reads, 1);
  assert.equal(blockoutReview(w, scene, proposal)(w), "assets");
});

test("equal rectangle counts still detect replacement and erasure on the proposal", () => {
  const { scene, proposal } = fixture();
  scene.tileLayers[0].tiles = [{ x: 4, y: 0, width: 1, height: 1, tile: "rug" }];
  const w = new Workspace({ revision: "base", project: { id: "river", scenes: [scene] } });
  const doc = w.active;
  doc.paintTiles("ground", "floor", new Set([4]));
  assert.equal(doc.scene.tileLayers[0].tiles.length, 1);
  assert.equal(blockoutReview(w, scene, proposal)(w), "blocked");
  doc.restoreDraft("undo");
  doc.paintTiles("ground", undefined, new Set([4]));
  doc.paintTiles("ground", "rug", new Set([1]));
  assert.equal(doc.scene.tileLayers[0].tiles.length, 1);
  assert.equal(blockoutReview(w, scene, proposal)(w), "blocked");
});
