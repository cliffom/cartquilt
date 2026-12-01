import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { capturePlaytest, startPlaytest } from "../.local/test-js/playtest.js";

const {
  scenes: [forest],
} = JSON.parse(
  readFileSync(new URL("../examples/forest-path/project.json", import.meta.url), "utf8"),
);

test("replays every platformer tick through idle, jump, landing, and wall contact", () => {
  const live = startPlaytest(capturePlaytest(forest, () => assert.fail("unexpected linked room")));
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
