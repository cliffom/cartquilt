import assert from "node:assert/strict";
import { test } from "node:test";
import { SceneDocument, Workspace } from "../.local/test-js/model.js";
import {
  createTerrainEdit,
  SceneEditLifecycle,
  previewTerrainStroke,
} from "../.local/test-js/scene-edit-lifecycle.js";

function setup() {
  const edits = new SceneEditLifecycle();
  const original = { id: "ground", name: "Ground", tiles: [] };
  const scene = {
    id: "room",
    width: 8,
    height: 8,
    world: { x: 0, y: 0 },
    tileLayers: [original],
    actors: [],
    entrances: [],
    exits: [],
    blockout: { profile: "top-down", terrain: [], elements: [] },
  };
  const snapshot = { revision: "initial", project: { id: "project", scenes: [scene] } };
  const workspace = new Workspace(snapshot);
  const doc = workspace.documentFor(scene.id);
  const next = {
    ...original,
    tiles: [{ tile: "floor", x: 2, y: 2, width: 1, height: 1 }],
  };
  const response = Promise.withResolvers();
  const calls = [];
  const edit = createTerrainEdit(
    workspace,
    doc,
    doc.scene.tileLayers[0],
    snapshot.revision,
    {
      size: 2,
      request(cells, signal) {
        calls.push(["request", cells, signal]);
        return response.promise;
      },
    },
    false,
  );
  const events = {
    start: () => calls.push("start"),
    finish: () => calls.push("finish"),
    matched: (changed) => calls.push(["matched", changed]),
    rejected: (message) => calls.push(["rejected", message]),
    save: () => calls.push(["save", doc.scene.tileLayers[0]]),
  };
  return { edits, edit, doc, next, response, calls, events, workspace, snapshot };
}

test("a late match after cancellation leaves history and queued Save untouched", async () => {
  const { edits, edit, doc, next, response, calls, events } = setup();
  const match = edits.commitTerrain(edit, new Set([18]), events);
  assert.equal(edits.deferSave(), true);
  edits.cancel();
  assert.equal(calls[1][2].aborted, true);
  assert.equal(edits.matchingTerrain, false);
  // A transport may resolve despite cancellation.
  response.resolve(next);
  await match;
  assert.deepEqual(calls.slice(2), ["finish"]);
  assert.equal(doc.hasDraftHistory("undo"), false);
  assert.equal(edits.deferSave(), false);
});

test("a gesture cannot switch to a new Terrain context on release", async () => {
  const { edits, edit, doc, calls, events } = setup();
  edits.startGesture(edit);
  assert.equal(edits.deferSave(), true);
  await edits.commitTerrain({ ...edit }, new Set([18]), events);
  assert.equal(edits.finishGesture("canceled"), false);
  assert.deepEqual(calls, [["rejected", "The scene changed. Try the terrain stroke again."]]);
  assert.equal(doc.hasDraftHistory("undo"), false);
  assert.equal(edits.deferSave(), false);
});

for (const reason of ["revision", "document", "layer"]) {
  test(`a match made stale by a ${reason} change drops its queued Save`, async () => {
    const { edits, edit, doc, next, response, calls, events, workspace, snapshot } = setup();
    const match = edits.commitTerrain(edit, new Set([18]), events);
    assert.equal(edits.deferSave(), true);
    if (reason === "revision") workspace.refreshSceneSnapshot({ ...snapshot, revision: "new" });
    else if (reason === "document")
      workspace.documents.set(doc.scene.id, new SceneDocument(doc.scene));
    else doc.renameTileLayer("ground", "Renamed");
    const draft = doc.scene;
    response.resolve(next);
    await match;
    assert.deepEqual(calls.slice(2), [
      ["rejected", "The scene changed. Try the terrain stroke again."],
      "finish",
    ]);
    assert.equal(doc.scene, draft);
    assert.equal(edits.deferSave(), false);
  });
}

test("Save queued during a gesture runs once after the match and sees one undoable edit", async () => {
  const { edits, edit, doc, next, response, calls, events } = setup();
  edits.startGesture(edit);
  assert.equal(edits.deferSave(), true);
  const match = edits.commitTerrain(edit, new Set([19, 27, 20]), events);
  assert.equal(edits.finishGesture("canceled"), false);
  assert.equal(edits.deferSave(), true);
  assert.deepEqual(calls[1][1], [18, 20]);
  response.resolve(next);
  await match;
  assert.deepEqual(calls.slice(2), [["matched", true], "finish", ["save", next]]);
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.tileLayers[0].tiles, []);
  assert.equal(doc.hasDraftHistory("undo"), false);
  doc.restoreDraft("redo");
  assert.deepEqual(doc.scene.tileLayers[0], next);
});

test("a canceled preview ignores a response that completes after the pointer has moved", async () => {
  const { next, response } = setup();
  const started = Promise.withResolvers();
  const cancel = previewTerrainStroke(
    {
      size: 2,
      request(cells, signal) {
        started.resolve({ cells, signal });
        return response.promise;
      },
    },
    "[18,20]",
    () => assert.fail("Canceled preview should not be displayed"),
  );
  const { cells, signal } = await started.promise;
  assert.deepEqual(cells, [18, 20]);
  cancel();
  assert.equal(signal.aborted, true);
  response.resolve(next);
  await response.promise;
});
