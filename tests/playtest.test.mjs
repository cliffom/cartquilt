import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { capturePlaytest, startPlaytest } from "../.local/test-js/playtest.js";

const {
  scenes: [forest],
} = JSON.parse(
  readFileSync(new URL("../examples/forest-path/project.json", import.meta.url), "utf8"),
);

test("live timing starts with a blocked movement attempt and continues through idle ticks", () => {
  const room = {
    ...forest,
    exits: [],
    blockout: {
      profile: "top-down",
      terrain: [{ kind: "blocked", x: 1, y: 0, width: 1, height: 1 }],
      elements: [{ kind: "player-spawn", x: 0, y: 0 }],
    },
  };
  const live = startPlaytest(capturePlaytest(room, () => assert.fail("unexpected linked room")));
  live.step();
  assert.equal(live.elapsedTicks, 0);
  live.step({ direction: "right" });
  assert.equal(live.player.x, 0);
  assert.equal(live.elapsedTicks, 1);
  live.step();
  assert.equal(live.elapsedTicks, 2);
  live.restart();
  assert.equal(live.elapsedTicks, 0);
});

test("replays every platformer tick through idle, jump, landing, and wall contact", () => {
  const live = startPlaytest(capturePlaytest(forest, () => assert.fail("unexpected linked room")));
  const spawn = { ...live.player };
  for (let tick = 0; tick < 20; tick++) live.step();
  assert.notEqual(live.player.y, spawn.y);
  assert.equal(live.elapsedTicks, 0);
  live.startRecording();
  const positions = [];
  for (const [count, input] of [
    [20, {}],
    [1, { jump: true }],
    [45, {}],
    [60, { direction: "right" }],
  ]) {
    for (let tick = 0; tick < count; tick++) {
      live.step(input);
      positions.push({ ...live.player });
    }
  }
  assert.equal(positions[65].y, 80);
  assert.equal(positions.at(-1).x, 88);
  assert.equal(positions.at(-1).y, 104);
  const recording = live.stopRecording();
  assert.equal(live.elapsedTicks, positions.length);
  assert.deepEqual(
    recording.inputs.map(({ ticks }) => ticks),
    [20, 1, 45, 60],
  );

  const repainted = { ...forest, art: "foliage.png" };
  const replay = startPlaytest(
    capturePlaytest(repainted, () => assert.fail("unexpected linked room")),
  );
  for (let pass = 0; pass < 2; pass++) {
    replay.startReplay(recording);
    assert.equal(replay.scene.art, "foliage.png");
    assert.equal(replay.ticks, 0);
    assert.equal(replay.replayTicks, positions.length);
    for (const expected of positions) {
      replay.step({ direction: "left", jump: true });
      assert.deepEqual(replay.player, expected);
    }
    assert.equal(replay.mode, "complete");
    replay.step();
    assert.equal(replay.ticks, positions.length);
    assert.deepEqual(replay.player, positions.at(-1));
  }
});

test("recordings resolve entrance IDs in the working scene and legacy inputs at the spawn", () => {
  const entrance = { id: "west", name: "West gate", x: 2, y: 5 };
  const scene = { ...structuredClone(forest), entrances: [entrance] };
  const capture = (id) => capturePlaytest(scene, () => assert.fail("unexpected linked room"), id);
  const live = startPlaytest(capture(entrance.id));
  live.startRecording();
  assert.equal(live.player.x, 16);
  assert.equal(live.player.y, 40);
  live.step({ direction: "right" });
  const recording = live.stopRecording();
  assert.equal(recording.entranceId, entrance.id);

  const { entranceId, ...legacy } = recording;
  live.startReplay(legacy);
  assert.equal(live.player.x, 40);
  assert.equal(live.player.y, 96);
  live.restart();
  assert.equal(live.player.x, 16);
  assert.equal(live.player.y, 40);

  entrance.x = 3;
  entrance.name = "Upper gate";
  const reopened = startPlaytest(capture());
  reopened.startReplay(recording);
  assert.equal(reopened.player.x, 24);
  assert.equal(reopened.player.y, 40);

  scene.blockout.terrain.push({ kind: "blocked", x: 3, y: 5, width: 1, height: 1 });
  const blocked = startPlaytest(capture());
  blocked.step({ direction: "right" });
  const before = { ...blocked.player };
  assert.throws(() => blocked.startReplay(recording), /Upper gate is on a blocked tile/);
  assert.deepEqual(blocked.player, before);
  assert.equal(blocked.ticks, 1);
  scene.entrances = [];
  assert.throws(() => startPlaytest(capture()).startReplay(recording), /entrance is no longer/);
});
