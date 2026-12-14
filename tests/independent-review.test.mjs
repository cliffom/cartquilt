import test from "node:test";
import assert from "node:assert/strict";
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
