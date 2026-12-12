import assert from "node:assert/strict";
import test from "node:test";
import { startTopDown, ticksPerSecond } from "../.local/test-js/top-down.js";
import {
  previewActorFootprints,
  resolveTopDownCollision,
} from "../.local/test-js/top-down-collision.js";
import { capturePlaytest } from "../.local/test-js/playtest.js";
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

test("sparse footprint previews match committed collision for clipped and overlapping actors", () => {
  const crate = {
    id: "crate",
    name: "Crate",
    x: 0,
    y: 0,
    footprint: { x: -1, y: -1, width: 12, height: 12 },
  };
  const cart = { ...crate, id: "cart", name: "Cart", x: 8, y: 8 };
  const flag = { id: "flag", name: "Flag", x: 0, y: 0 };
  const actors = [crate, flag, cart];
  const terrain = [{ kind: "blocked", x: 2, y: 1, width: 1, height: 1 }];
  const overrides = [{ kind: "open", x: 1, y: 1, width: 1, height: 1 }];
  const resolve = (list) => resolveTopDownCollision(4, 3, terrain, list, overrides);
  const draft = resolve(actors);
  const preview = (list) => previewActorFootprints(4, 3, actors, list);
  assert.equal(preview([crate, { ...flag, x: 8 }, cart]), undefined);
  assert.equal(draft(1, 1).actor.id, "cart");
  assert.equal(draft(1, 1, preview([crate])).actor.id, "crate");
  for (const list of [
    [crate],
    [flag],
    [cart, crate],
    [crate, { ...cart, x: 24, y: 16 }],
    [...actors, { ...crate, id: "copy", y: 8 }],
  ]) {
    const proposed = preview(list);
    const committed = resolve(list);
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 4; x++) assert.deepEqual(draft(x, y, proposed), committed(x, y));
  }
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
  const snapshot = { scene: source, scenes: [source, target] };
  const blocked = startTopDownPlaytest(snapshot);
  steps(blocked, "right", 40);
  assert.equal(blocked.scene, source);
  assert.deepEqual(blocked.player, { x: 16, y: 8 });

  source.blockout.collisionOverrides = [{ kind: "open", x: 3, y: 1, width: 1, height: 1 }];
  const run = startTopDownPlaytest(snapshot);
  steps(run, "right", 11);
  assert.equal(run.scene, source);
  assert.deepEqual(run.step("right"), {
    kind: "arrival",
    message: "Exit B → Pump House · Entrance A",
    sceneId: source.id,
    exitId: source.exits[0].id,
    destination: source.exits[0].destination,
    sourceName: source.name,
    exitName: "Exit B",
    entranceName: "Entrance A",
  });
  assert.equal(run.scene, target);
  assert.deepEqual(run.player, { x: 32, y: 16 });
  run.restart();
  assert.equal(run.scene, source);
  assert.deepEqual(run.player, { x: 8, y: 8 });
});

test("a playtest snapshot reads reachable rooms once and isolates their drafts", () => {
  const source = { ...room(), id: "sluice-walk" };
  const pump = { ...room(), id: "pump-house" };
  const spillway = { ...room(), id: "spillway" };
  const island = { ...room(), id: "island" };
  const exitTo = (scene) => ({ destination: { sceneId: scene.id } });
  source.exits = [exitTo(pump)];
  pump.exits = [exitTo(spillway), exitTo(source)];
  spillway.exits = [exitTo(pump)];
  island.exits = [exitTo(source)];
  const rooms = new Map([source, pump, spillway, island].map((scene) => [scene.id, scene]));
  const reads = [];
  const snapshot = capturePlaytest(source, (id) => {
    reads.push(id);
    return rooms.get(id);
  });

  assert.deepEqual(reads, ["pump-house", "spillway"]);
  assert.deepEqual(
    snapshot.scenes.map(({ id }) => id),
    ["sluice-walk", "pump-house", "spillway"],
  );
  assert.equal(snapshot.scene, snapshot.scenes[0]);
  spillway.blockout.terrain[0].x = 4;
  assert.equal(snapshot.scenes[2].blockout.terrain[0].x, 3);
  snapshot.scene.blockout.elements[0].x = 0;
  assert.equal(source.blockout.elements[0].x, 1);
});

test("a top-down snapshot retains a Logo destination without following its exits", () => {
  const exitTo = (sceneId) => ({
    id: "exit-b",
    name: "Exit B",
    x: 2,
    y: 1,
    width: 1,
    height: 1,
    destination: { sceneId, entranceId: "entrance-a" },
  });
  const source = { ...room(), id: "sluice-walk", entrances: [], exits: [exitTo("forest")] };
  const entrance = { id: "entrance-a", name: "Entrance A", x: 1, y: 1 };
  const forest = {
    ...room(),
    id: "forest",
    name: "Forest",
    entrances: [entrance],
    exits: [exitTo("spillway")],
  };
  forest.blockout.profile = "logo";
  const spillway = { ...room(), id: "spillway", entrances: [entrance], exits: [] };
  const rooms = new Map([forest, spillway].map((scene) => [scene.id, scene]));
  const reads = [];
  const snapshot = capturePlaytest(source, (id) => {
    reads.push(id);
    return rooms.get(id);
  });

  assert.deepEqual(reads, ["forest"]);
  assert.deepEqual(
    snapshot.scenes.map(({ id }) => id),
    ["sluice-walk", "forest"],
  );
  const run = startTopDownPlaytest(snapshot);
  steps(run, "right", 3);
  assert.deepEqual(run.step("right"), {
    kind: "blocked",
    message: "Forest is a Logo scene and has no player movement.",
  });
  assert.equal(run.scene, snapshot.scene);
});
