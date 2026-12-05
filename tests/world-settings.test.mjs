import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { decode } from "../.local/test-js/model.js";
import { resolveProfiles, standardMovement } from "../.local/test-js/world-settings.js";
import { worldChecks } from "../.local/test-js/world-checks.js";
import { cameraAxis, jumpPhysics, jumpLayout } from "../.local/test-js/play-physics.js";
import { capturePlaytest, startPlaytest } from "../.local/test-js/playtest.js";
import { startPlatformer } from "../.local/test-js/platformer.js";
import { startTopDown } from "../.local/test-js/top-down.js";
const read = (path) =>
  JSON.parse(readFileSync(new URL("./fixtures/" + path, import.meta.url), "utf8"));
const parse = (project) => decode({ revision: "0".repeat(64), project }).project;
const project = () => parse(read("world-options/project.json"));

test("Go and TypeScript accept the same World fixture and reject broken fields and references", () => {
  assert.equal(project().settings.movements.length, 2);
  for (const { path, value } of read("world-options/invalid.json")) {
    const manifest = read("world-options/project.json"),
      keys = path.split(".");
    const obj = keys.slice(0, -1).reduce((v, k) => v[k], manifest);
    obj[keys.at(-1)] = value;
    assert.throws(() => parse(manifest), /invalid/i, path);
  }
});
test("two rooms follow shared speed edits; an explicit choice survives renaming and a default switch", () => {
  const {
    settings,
    scenes: [a, b],
  } = project();
  b.options.movement = "";
  const distance = (s) => {
    const r = startTopDown(s, undefined, settings);
    const x = r.player.x;
    r.step("right");
    return r.player.x - x;
  };
  assert.deepEqual([distance(a), distance(b)], [2, 2]);
  settings.movements[0].speed = 180;
  assert.deepEqual([distance(a), distance(b)], [3, 3]);
  b.options.movement = "walk";
  settings.movements[0].name = "Fast";
  settings.movement = "slow";
  assert.deepEqual([distance(a), distance(b)], [1, 3]);
  assert.equal(resolveProfiles(settings, b.options).movement.name, "Fast");
  const diagonal = startTopDown(b, undefined, settings),
    from = { ...diagonal.player };
  diagonal.step("up", "right");
  assert.ok(
    Math.abs(Math.hypot(diagonal.player.x - from.x, diagonal.player.y - from.y) - 3) < 1e-10,
  );
});
test("Lockkeeper's Crossing directed arrivals use facing, carry velocity and the whole offset footprint", () => {
  const p = project(),
    [sluice, pump, tower] = p.scenes;
  const play = () =>
    startPlaytest(
      capturePlaytest(sluice, (id) => p.scenes.find((s) => s.id === id), "landing", p.settings),
    );
  const r = play();
  assert.equal(r.facing, "left");
  for (let i = 0; i < 6; i++) r.step({ direction: "right" });
  assert.equal(r.scene.id, pump.id);
  assert.equal(r.facing, "up");
  assert.equal(r.player.x, 16);
  r.step();
  assert.ok(r.player.x > 17);
  assert.deepEqual(
    worldChecks(p).map((f) => [f.sceneId, f.entranceId]),
    [
      ["tower", undefined],
      ["tower", "sill"],
    ],
  );
  tower.options = { isolated: true };
  assert.equal(worldChecks(p).length, 1);
  tower.blockout.collisionOverrides = [{ kind: "open", x: 3, y: 2, width: 1, height: 1 }];
  assert.equal(worldChecks(p).length, 0);
  sluice.exits = [];
  assert.equal(worldChecks(p)[0].sceneId, "pump");
  for (const scene of [sluice, pump]) {
    const e = scene.entrances[0];
    scene.blockout.terrain.push({ kind: "blocked", x: e.x + 1, y: e.y, width: 1, height: 1 });
    assert.throws(() => startTopDown(scene, e, p.settings), /blocked/);
  }
  p.settings.footprint.width = 7;
  for (const s of [sluice, pump])
    assert.doesNotThrow(() => startTopDown(s, s.entrances[0], p.settings));
});
test("traversal checks stop at rooms that Play cannot enter or leave", () => {
  const p = project();
  const [start, middle, last] = p.scenes;
  middle.exits = [
    { ...start.exits[0], destination: { sceneId: last.id, entranceId: last.entrances[0].id } },
  ];
  const unreachable = () =>
    worldChecks(p)
      .filter((f) => !f.entranceId)
      .map((f) => f.sceneId);
  middle.blockout.profile = "logo";
  assert.deepEqual(unreachable(), [middle.id, last.id]);
  middle.blockout.profile = "platformer";
  assert.deepEqual(unreachable(), []);
  delete p.settings;
  for (const room of [start, middle]) {
    delete room.exits[0].facing;
    delete room.exits[0].velocity;
  }
  assert.deepEqual(unreachable(), [middle.id, last.id]);
  start.blockout.profile = "platformer";
  middle.blockout.profile = "top-down";
  assert.deepEqual(unreachable(), [middle.id, last.id]);
});

test("an explicitly configured platformer exit works without enabling its legacy siblings", () => {
  const p = project();
  delete p.settings;
  const [from, to, unused] = p.scenes;
  from.blockout = {
    profile: "platformer",
    terrain: [],
    elements: [{ kind: "player-spawn", x: 2, y: 1 }],
  };
  to.blockout.profile = "platformer";
  const drop = { ...from.exits[0], x: 2, y: 3 };
  from.exits = [
    drop,
    {
      ...drop,
      id: "untuned",
      facing: undefined,
      velocity: undefined,
      x: 4,
      destination: { sceneId: unused.id, entranceId: unused.entrances[0].id },
    },
  ];
  for (const overrides of [{ facing: "up" }, { velocity: "carry" }]) {
    from.exits[0] = { ...drop, facing: undefined, velocity: undefined, ...overrides };
    const snap = capturePlaytest(from, (id) => p.scenes.find((s) => s.id === id));
    assert.deepEqual(
      snap.scenes.map((s) => s.id),
      [from.id, to.id],
    );
    assert.deepEqual(
      worldChecks(p)
        .filter((f) => !f.entranceId)
        .map((f) => f.sceneId),
      [unused.id],
    );
    const run = startPlaytest(snap);
    for (let i = 0; i < 60 && run.scene.id === from.id; i++) run.step();
    assert.equal(run.scene.id, to.id);
    assert.equal(run.facing, overrides.facing ?? to.entrances[0].facing);
  }
});

test("four-way turns clear perpendicular momentum while eight-way turns retain it", () => {
  const scene = {
    width: 20,
    height: 18,
    blockout: {
      profile: "top-down",
      terrain: [],
      elements: [{ kind: "player-spawn", x: 4, y: 4 }],
    },
  };
  for (const directions of [4, 8]) {
    const m = { ...standardMovement, directions, braking: 360, acceleration: 3600 };
    const run = startTopDown(scene, undefined, { movement: m.id, movements: [m] });
    run.step("right");
    const before = { ...run.player };
    run.step("up");
    assert.equal(run.player.x, before.x + (directions === 4 ? 0 : 0.9));
    assert.equal(run.player.y, before.y - 1);
    run.step();
    assert.equal(run.velocity.y, -0.9);
  }
});

test("fractional air control affects a platformer with immediate horizontal acceleration and braking", () => {
  const scene = parse(read("forest-path/project.json")).scenes[0];
  function velocities(airControl) {
    const movement = { ...standardMovement, airControl };
    const run = startPlatformer(
      scene,
      { x: 2, y: 0 },
      { movements: [movement], movement: movement.id },
    );
    run.step({ horizontal: "right" });
    const moving = run.velocity.x;
    run.step({});
    return [moving, run.velocity.x];
  }
  assert.deepEqual(velocities(0), [0, 0]);
  assert.deepEqual(velocities(0.5), [0.5, 0.25]);
  assert.deepEqual(velocities(1), [1, 0]);
});

test("Forest Path retries one jump with equivalent physics and layout controls", () => {
  const forest = parse(read("forest-path/project.json")).scenes[0];
  const low = { ...standardMovement, id: "low", ...jumpPhysics(4, 0.32) };
  const settings = { movement: "low", movements: [low, { ...standardMovement, id: "normal" }] };
  const jump = (scene, w) => {
    const run = startPlatformer(scene, undefined, w);
    const attempt = () => {
      for (let i = 0; i < 60; i++) run.step({});
      const start = run.player.y;
      let min = start;
      for (let i = 0; i < 100; i++) {
        run.step({ jump: i === 0 });
        min = Math.min(min, run.player.y);
      }
      return { height: start - min, land: run.player.y };
    };
    const first = attempt();
    run.restart();
    assert.deepEqual(attempt(), first);
    return first;
  };
  const tuned = jump(forest, settings);
  // At 60 Hz the nearest sampled tick is at most 1/120 s from the vertex.
  assert.ok(Math.abs(tuned.height - 32) <= low.gravity / (8 * 60 ** 2) + 1e-9);
  assert.equal(tuned.land, 80);
  const layout = jumpLayout(low);
  assert.ok(Math.abs(layout.tiles - 4) < 1e-9);
  assert.ok(Math.abs(layout.seconds - 0.32) < 1e-9);
  const explicit = { ...forest, options: { movement: "low" } };
  settings.movement = "normal";
  assert.deepEqual(jump(explicit, settings), tuned);
  assert.ok(jump(forest, settings).height < tuned.height);
});
test("camera dead zones, fixed interiors and both edges resolve independently of movement", () => {
  const {
    settings,
    scenes: [a, b],
  } = project();
  const { camera } = resolveProfiles(settings, a.options);
  assert.equal(cameraAxis(camera, 85, 0, 320, 160, 16, 0), 1);
  assert.equal(cameraAxis(camera, 83, 0, 320, 160, 16, 1), 1);
  assert.equal(cameraAxis(camera, 0, 0, 320, 160, 16, 1), 0);
  assert.equal(cameraAxis(camera, 319, 0, 320, 160, 16, 100), 160);
  assert.equal(cameraAxis(camera, 32, 8, 80, 160, 16), -32);
  const interior = resolveProfiles(settings, b.options).camera;
  assert.equal(cameraAxis(interior, 225, 8, 200, 160, 0), 8);
});

test("a tuned platformer drop carries downward velocity to its directed destination and replays identically", () => {
  const p = project(),
    from = p.scenes[0],
    to = p.scenes[1];
  from.blockout = {
    profile: "platformer",
    elements: [{ kind: "player-spawn", x: 2, y: 1 }],
    terrain: [],
  };
  to.blockout = { profile: "platformer", elements: [], terrain: [] };
  from.exits[0] = { ...from.exits[0], x: 2, y: 3, facing: "left" };
  function simulate() {
    const r = startPlaytest(capturePlaytest(from, () => to, undefined, p.settings));
    r.startRecording();
    for (let tick = 0; tick < 60 && r.scene.id === from.id; tick++) r.step();
    assert.equal(r.scene.id, to.id);
    assert.equal(r.facing, "left");
    const at = r.player.y;
    r.step();
    const drop = r.player.y - at,
      recording = r.stopRecording();
    r.startReplay(recording);
    while (r.mode === "replaying") r.step();
    assert.equal(r.player.y, at + drop);
    return drop;
  }
  assert.ok(simulate() > 1);
  from.exits[0].velocity = "reset";
  assert.equal(simulate(), resolveProfiles(p.settings, to.options).movement.gravity / 60 ** 2);
});
