import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { platformerReachability } from "../.local/test-js/platformer-reachability.js";
import { startPlatformer } from "../.local/test-js/platformer.js";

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
