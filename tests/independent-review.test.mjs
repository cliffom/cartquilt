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
