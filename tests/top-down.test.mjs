import assert from "node:assert/strict";
import test from "node:test";
import { startTopDown, ticksPerSecond } from "../.local/test-js/top-down.js";
import { startTopDownPlaytest } from "../.local/test-js/top-down-playtest.js";

import { terrainKinds } from "../.local/test-js/blockout-model.js";

function room() {
  return {
    width: 6,
    height: 4,
    blockout: {
      profile: "top-down",
      elements: [{ kind: "player-spawn", x: 1, y: 1, width: 1, height: 1 }],
      terrain: [{ kind: "blocked", x: 3, y: 1, width: 1, height: 2 }],
    },
  };
}
function steps(run, direction, count) {
  for (let i = 0; i < count; i++) run.step(direction);
}
test("top-down run starts at the authored spawn and times a route around solid terrain", () => {
  const scene = room();
  const original = structuredClone(scene);
  const run = startTopDown(scene);
  assert.deepEqual(run.player, { x: 8, y: 8 });
  steps(run, "right", 12);
  assert.deepEqual(run.player, { x: 16, y: 8 });
  steps(run, "up", 7);
  run.step("right");
  assert.deepEqual(run.player, { x: 16, y: 1 }); // Lower edge still touches the blocked row.
  run.step("up");
  steps(run, "right", 24);
  assert.deepEqual(run.player, { x: 40, y: 0 });
  steps(run, "down", 30);
  steps(run, "left", 50);
  assert.deepEqual(run.player, { x: 0, y: 24 });
  assert.equal(run.seconds, 125 / ticksPerSecond);
  run.restart();
  assert.deepEqual(run.player, { x: 8, y: 8 });
  assert.equal(run.seconds, 0);
  assert.deepEqual(scene, original);
});
test("preview requires a top-down scene and a passable player spawn", () => {
  const scene = room();
  scene.blockout.profile = "platformer";
  assert.throws(() => startTopDown(scene), /top-down/i);
  scene.blockout.profile = "top-down";
  scene.blockout.elements[0].x = 3;
  assert.throws(() => startTopDown(scene), /blocked tile/);
  scene.blockout.elements.length = 0;
  assert.throws(() => startTopDown(scene), /Player spawn/);
});

test("top-down movement crosses non-solid terrain and stops at blocked terrain", () => {
  const scene = room();
  const passable = Object.keys(terrainKinds).filter((kind) => kind !== "blocked");
  scene.width = passable.length + 3;
  scene.blockout.terrain = [...passable, "blocked"].map((kind, index) => ({
    kind,
    x: index + 1,
    y: 1,
    width: 1,
    height: 1,
  }));
  const run = startTopDown(scene);
  steps(run, "right", 100);
  assert.deepEqual(run.player, { x: passable.length * 8, y: 8 });
});

test("an off-grid actor footprint blocks both touched cells, independent of its sprite", () => {
  const scene = room();
  scene.blockout.terrain = [];
  scene.actors = [
    {
      id: "crate",
      name: "Crate",
      x: 16,
      y: 0,
      width: 16,
      height: 16,
      footprint: { x: 7, y: 1, width: 2, height: 6 },
    },
  ];
  for (const column of [2, 3]) {
    scene.blockout.elements[0].x = column;
    const run = startTopDown(scene);
    run.step("up");
    assert.deepEqual(run.player, { x: column * 8, y: 8 });
  }
  scene.blockout.elements[0].x = 4;
  const edge = startTopDown(scene);
  edge.step("up");
  assert.deepEqual(edge.player, { x: 32, y: 7 });
  delete scene.actors[0].footprint;
  scene.blockout.elements[0].x = 2;
  const passable = startTopDown(scene);
  passable.step("up");
  assert.deepEqual(passable.player, { x: 16, y: 7 });
});

test("top-down collision overrides take precedence over terrain and actor footprints", () => {
  const scene = room();
  scene.actors = [
    {
      id: "crate",
      name: "Crate",
      x: 32,
      y: 8,
      footprint: { x: 0, y: 0, width: 8, height: 8 },
    },
  ];
  scene.blockout.collisionOverrides = [
    { kind: "open", x: 3, y: 1, width: 2, height: 1 },
    { kind: "blocked", x: 5, y: 1, width: 1, height: 1 },
  ];
  const overridden = startTopDown(scene);
  steps(overridden, "right", 40);
  assert.deepEqual(overridden.player, { x: 32, y: 8 });

  scene.blockout.collisionOverrides.shift();
  const derived = startTopDown(scene);
  steps(derived, "right", 40);
  assert.deepEqual(derived.player, { x: 16, y: 8 });

  scene.blockout.elements[0].x = 5;
  assert.throws(() => startTopDown(scene), /blocked tile/);
});

test("connected top-down play enters an exit after collision and uses the linked entrance", () => {
  const source = {
    ...room(),
    id: "sluice-walk",
    entrances: [],
    exits: [
      {
        id: "exit-b",
        name: "Exit B",
        x: 3,
        y: 1,
        width: 1,
        height: 1,
        destination: { sceneId: "pump-house", entranceId: "entrance-a" },
      },
    ],
  };
  const target = {
    ...room(),
    id: "pump-house",
    name: "Pump House",
    entrances: [
      { id: "spare", name: "Spare", x: 1, y: 1 },
      { id: "entrance-a", name: "Entrance A", x: 4, y: 2 },
    ],
    exits: [],
  };
  const project = { scenes: [source, target] };
  const blocked = startTopDownPlaytest(source, project);
  steps(blocked, "right", 40);
  assert.equal(blocked.scene, source);
  assert.deepEqual(blocked.player, { x: 16, y: 8 });

  source.blockout.collisionOverrides = [{ kind: "open", x: 3, y: 1, width: 1, height: 1 }];
  const run = startTopDownPlaytest(source, project);
  steps(run, "right", 11);
  assert.equal(run.scene, source);
  assert.deepEqual(run.step("right"), {
    kind: "arrival",
    message: "Exit B → Pump House · Entrance A",
  });
  assert.equal(run.scene, target);
  assert.deepEqual(run.player, { x: 32, y: 16 });
  run.restart();
  assert.equal(run.scene, source);
  assert.deepEqual(run.player, { x: 8, y: 8 });
});
