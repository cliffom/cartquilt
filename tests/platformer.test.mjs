import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { platformerReachability } from "../.local/test-js/platformer-reachability.js";
import { startPlatformer } from "../.local/test-js/platformer.js";
import { startConnectedPlaytest } from "../.local/test-js/top-down-playtest.js";
import { levelJumpTicks } from "../.local/test-js/play-physics.js";
import { standardMovement } from "../.local/test-js/world-settings.js";

const {
  scenes: [forest],
} = JSON.parse(
  readFileSync(new URL("./fixtures/forest-path/project.json", import.meta.url), "utf8"),
);

function step(run, count, input = {}) {
  for (let tick = 0; tick < count; tick++) run.step(input);
}

test("Forest Path lands on solid ground and on a one-way platform after jumping through it", () => {
  const run = startPlatformer(forest);
  assert.equal(run.player.y, 96);
  run.step({});
  assert(run.player.y > 96);
  step(run, 60);
  assert.equal(run.player.y, 104);

  run.step({ jump: true });
  step(run, 13);
  assert(run.player.y < 80);
  step(run, 60);
  assert.equal(run.player.y, 80);
  step(run, 60, { horizontal: "right" });
  assert.equal(run.player.x, 88);
  assert.equal(run.player.y, 104);
});

test("a jump still launches when movement leaves the edge on the same tick", () => {
  const run = startPlatformer(forest);
  step(run, 60);
  run.step({ jump: true });
  step(run, 60);
  step(run, 31, { horizontal: "right" });
  assert.equal(run.player.x, 71);
  assert.equal(run.player.y, 80);

  run.step({ horizontal: "right", jump: true });
  assert.equal(run.player.x, 72);
  assert(run.player.y < 80);
});

test("platformer hits solid ceilings and restart restores spawn and clears jump velocity", () => {
  const scene = structuredClone(forest);
  scene.blockout.terrain.push({ kind: "blocked", x: 5, y: 10, width: 1, height: 1 });
  const run = startPlatformer(scene);
  step(run, 60);
  run.step({ jump: true });
  const heights = [];
  for (let tick = 0; tick < 30; tick++) {
    run.step({});
    heights.push(run.player.y);
  }
  assert.equal(Math.min(...heights), 88);
  assert.equal(run.player.y, 104);

  run.step({ jump: true, horizontal: "left" });
  run.restart();
  assert.equal(run.player.x, 40);
  assert.equal(run.player.y, 96);
  run.step({});
  assert.equal(run.player.y, 96.25);
});

test("the platformer requires an authored spawn clear of solid terrain", () => {
  const scene = structuredClone(forest);
  scene.blockout.elements[0].y = 14;
  assert.throws(() => startPlatformer(scene), /spawn is on a blocked tile/);
  scene.blockout.elements = [];
  assert.throws(() => startPlatformer(scene), /add a Player spawn/);
});

test("platformer play uses overrides for jump clearance, landings and spawn validation", () => {
  const scene = structuredClone(forest);
  function jumpOntoBranch() {
    const run = startPlatformer(scene);
    step(run, 60);
    run.step({ jump: true });
    step(run, 13);
    const airborne = run.player.y;
    step(run, 60);
    return { airborne, landed: run.player.y };
  }
  const cell = { x: 5, y: 11, width: 1, height: 1 };
  scene.blockout.collisionOverrides = [{ ...cell, kind: "open" }];
  const open = jumpOntoBranch();
  assert(open.airborne < 80);
  assert.equal(open.landed, 104);
  scene.blockout.collisionOverrides[0].kind = "blocked";
  const blocked = jumpOntoBranch();
  assert(blocked.airborne >= 96);
  assert.equal(blocked.landed, 104);
  scene.blockout.collisionOverrides = [];
  assert.equal(jumpOntoBranch().landed, 80);

  scene.blockout.elements[0].y = 14;
  scene.blockout.collisionOverrides = [{ ...cell, y: 14, kind: "open" }];
  assert.equal(startPlatformer(scene).player.y, 112);
  scene.blockout.collisionOverrides = [{ ...cell, y: 11, kind: "blocked" }];
  assert.throws(
    () => startPlatformer(scene, { ...cell, name: "Branch" }),
    /Branch is on a blocked tile/,
  );
});

test("reachability reports solid targets separately from unobserved platforms and routes", () => {
  const tile = (kind, x, y, width = 1, height = 1) => ({ kind, x, y, width, height });
  const scene = {
    ...forest,
    width: 100,
    height: 32,
    entrances: [],
    exits: [],
    blockout: {
      profile: "platformer",
      terrain: [
        tile("blocked", 0, 24, 14, 1),
        tile("one-way", 2, 5, 4, 1),
        tile("blocked", 85, 24, 15, 1),
        tile("blocked", 4, 22),
      ],
      elements: [
        { id: "spawn", ...tile("player-spawn", 2, 23) },
        { id: "reward", ...tile("reward", 4, 23) },
        { id: "solid", ...tile("reward", 4, 22) },
        { id: "far", ...tile("stage-exit", 86, 23) },
      ],
    },
  };
  const result = platformerReachability(scene);
  assert.equal(result.startError, undefined);
  assert.ok(result.reachedTargets.some(({ id }) => id === "reward"));
  assert.equal(result.findings.find(({ id }) => id === "solid").certainty, "definite");
  assert.equal(result.findings.find(({ id }) => id === "far").certainty, "uncertain");
  assert.ok(result.transfers.some(({ kind, to }) => kind === "gap" && to.x === 85));
  assert.ok(result.transfers.some(({ kind, to }) => kind === "rise" && to.y === 5));
  assert.ok(result.assumptions.simulatedTicks <= result.assumptions.tickLimit);

  scene.blockout.collisionOverrides = [tile("open", 4, 22)];
  assert.ok(
    !platformerReachability(scene).findings.some(
      ({ id, certainty }) => id === "solid" && certainty === "definite",
    ),
  );
});

function reachabilityRoom(width, height, spawn, terrain) {
  return {
    ...forest,
    id: "room",
    width,
    height,
    entrances: [],
    exits: [],
    blockout: {
      profile: "platformer",
      elements: [{ id: "spawn", kind: "player-spawn", width: 1, height: 1, ...spawn }],
      terrain,
    },
  };
}

test("reachability uses the same swept center tile as playtest exits with shifted footprints", () => {
  const base = reachabilityRoom(12, 6, { x: 1, y: 3 }, [
    { kind: "blocked", x: 0, y: 4, width: 12, height: 2 },
  ]);
  const destination = {
    ...base,
    id: "other",
    entrances: [{ id: "arrival", name: "Arrival", x: 2, y: 3 }],
  };
  for (const offset of [8, -8]) {
    const scene = structuredClone(base);
    scene.exits = [
      {
        id: "gate",
        name: "Gate",
        x: 5,
        y: 3,
        width: 1,
        height: 1,
        destination: { sceneId: destination.id, entranceId: "arrival" },
      },
    ];
    scene.blockout.terrain.push({
      kind: "blocked",
      x: offset === 8 ? 6 : 5,
      y: 0,
      width: 1,
      height: 4,
    });
    const settings = { footprint: { x: offset, y: 0, width: 8, height: 8 } };
    const run = startConnectedPlaytest({ scene, scenes: [scene, destination], settings });
    for (let tick = 0; tick < 120 && run.scene.id === scene.id; tick++) run.step("right");
    assert.equal(run.scene.id === destination.id, offset === -8);
    const diagnostics = platformerReachability(scene, settings);
    assert.equal(
      diagnostics.reachedTargets.some(({ id }) => id === "gate"),
      offset === -8,
    );
    if (offset === 8)
      assert.equal(diagnostics.findings.find(({ id }) => id === "gate").certainty, "uncertain");
  }
});

test("wide gap diagnostics account for capped fall speed", () => {
  const scene = reachabilityRoom(44, 20, { x: 4, y: 13 }, [
    { kind: "blocked", x: 0, y: 14, width: 6, height: 1 },
    { kind: "blocked", x: 15, y: 14, width: 29, height: 1 },
  ]);
  const movement = { ...standardMovement, speed: 100, maxFallSpeed: 24 };
  const settings = { movements: [movement], movement: movement.id };
  const run = startPlatformer(scene, undefined, settings);
  run.step({ horizontal: "right", jump: true });
  let landingTick = 1;
  while (run.player.y < 13 * 8 && landingTick < 200) {
    run.step({ horizontal: "right" });
    landingTick++;
  }
  assert.equal(run.player.y, 13 * 8);
  assert.ok(run.player.x >= 15 * 8);
  assert.equal(levelJumpTicks(movement), landingTick);
  assert.ok(platformerReachability(scene, settings).assumptions.nominalLevelJumpTiles >= 9);
  assert.ok(!platformerReachability(scene, settings).transfers.some(({ kind }) => kind === "gap"));
  assert.ok(
    platformerReachability(scene, {
      ...settings,
      movements: [{ ...movement, maxFallSpeed: 240 }],
    }).transfers.some(({ kind }) => kind === "gap"),
  );
});

test("large footprints check authored markers only and stop revisiting collected markers", () => {
  const scene = reachabilityRoom(512, 512, { x: 50, y: 1 }, [
    { kind: "blocked", x: 0, y: 301, width: 512, height: 1 },
  ]);
  scene.blockout.elements.push(
    { id: "near", kind: "reward", x: 51, y: 2, width: 1, height: 1 },
    { id: "distant", kind: "reward", x: 500, y: 510, width: 1, height: 1 },
  );
  const result = platformerReachability(scene, {
    footprint: { x: 0, y: 0, width: 1200, height: 2400 },
  });
  assert.equal(result.startError, undefined);
  assert.equal(result.assumptions.simulatedTicks, result.assumptions.tickLimit);
  assert.ok(result.assumptions.markerChecks <= result.assumptions.simulatedTicks + 3);
  assert.deepEqual(
    result.reachedTargets.map(({ id }) => id),
    ["near"],
  );
});

test("dense unreachable marker clusters are pruned from each reachability sample", () => {
  const scene = reachabilityRoom(512, 66, { x: 50, y: 64 }, [
    { kind: "blocked", x: 0, y: 65, width: 512, height: 1 },
    { kind: "blocked", x: 256, y: 0, width: 1, height: 65 },
  ]);
  const distant = Array.from({ length: 4093 }, (_, index) => ({
    id: `distant-${index}`,
    kind: "reward",
    x: 300 + (index % 64),
    y: Math.floor(index / 64),
    width: 1,
    height: 1,
  }));
  scene.blockout.elements.push(
    ...distant,
    { id: "coin", kind: "reward", x: 51, y: 64, width: 1, height: 1 },
    { id: "gem", kind: "reward", x: 51, y: 64, width: 1, height: 1 },
  );
  const result = platformerReachability(scene);
  assert.equal(result.startError, undefined);
  assert.equal(result.assumptions.simulatedTicks, result.assumptions.tickLimit);
  assert.ok(result.assumptions.markerChecks < 2 * result.assumptions.simulatedTicks);
  assert.deepEqual(
    result.reachedTargets.map(({ id }) => id),
    ["coin", "gem"],
  );
  const unreached = result.findings.filter(({ id }) => id.startsWith("distant-"));
  assert.equal(unreached.length, distant.length);
  assert.ok(unreached.every(({ certainty }) => certainty === "uncertain"));
});
