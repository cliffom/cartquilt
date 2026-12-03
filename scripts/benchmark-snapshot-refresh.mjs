// Run npx tsc first. Exercise the same service read, decoder, and workspace reconciliation as Review latest.
import assert from "node:assert/strict";
import { decode, Workspace } from "../.local/test-js/model.js";
import { reviewLatestScene } from "../.local/test-js/workbench/world-service.js";

const terrain = Array.from({ length: 1024 }, (_, i) => ({
  kind: "blocked",
  x: i % 32,
  y: Math.floor(i / 32),
  width: 1,
  height: 1,
}));
const scenes = Array.from({ length: 40 }, (_, i) => ({
  id: `room-${i}`,
  name: `Room ${i}`,
  art: "",
  width: 32,
  height: 32,
  world: { x: 280 * i, y: 0 },
  actors: [],
  blockout: { profile: "top-down", terrain },
}));
const snapshot = {
  revision: "a".repeat(64),
  project: { version: 1, id: "benchmark", name: "Benchmark", scenes },
};
const live = new Workspace(decode(snapshot));
const documents = [...live.documents.values()];
const savedRevision = "b".repeat(64);
const body = JSON.stringify({ ...snapshot, revision: savedRevision });
globalThis.location = new URL("http://localhost/projects/benchmark/");
globalThis.fetch = async () => ({ status: 200, ok: true, json: async () => JSON.parse(body) });

const clone = globalThis.structuredClone;
let sceneClones = 0;
globalThis.structuredClone = (value, options) => {
  if (value?.blockout && Array.isArray(value.actors)) sceneClones++;
  return clone(value, options);
};

const times = [];
for (let i = 0; i < 10; i++) {
  sceneClones = 0;
  const start = performance.now();
  await reviewLatestScene(live, "room-0");
  if (i >= 3) times.push(performance.now() - start);
  assert.equal(live.snapshot.revision, savedRevision, "refresh must accept the saved revision");
  assert.equal(sceneClones, 0, "refresh must not deep-clone unchanged scenes");
  for (const doc of documents) assert.equal(live.documentFor(doc.scene.id), doc);
}
times.sort((a, b) => a - b);
console.log(
  `Median refresh ${times[3].toFixed(1)} ms, ${sceneClones} scene clones, Node ${process.version} (${process.platform}/${process.arch}).`,
);
