import { test } from "node:test";
import assert from "node:assert/strict";
import { Workspace } from "../.local/test-js/model.js";
import { playsDraft } from "../.local/test-js/workbench/play-inputs.js";

test("Play reports only reachable working inputs, with artwork-only Logo previews", () => {
  const scene = (id, profile) => ({
    id,
    blockout: { profile, terrain: [], elements: [] },
    tileLayers: [],
    actors: [],
    exits: [],
  });
  const start = scene("start", "top-down");
  start.exits = ["next", "logo"].map((sceneId) => ({ destination: { sceneId } }));
  const workspace = new Workspace({
    project: {
      scenes: [
        start,
        scene("next", "platformer"),
        scene("logo", "logo"),
        scene("other", "top-down"),
      ],
    },
  });
  workspace.documentFor("other").addTileLayer("other", "Other");
  workspace.documentFor("start").stagedSprite = { spriteId: "courier", point: { x: 2, y: 3 } };
  const logo = workspace.documentFor("logo");
  logo.stagedSprite = { spriteId: "courier", point: { x: 1, y: 2 } };
  assert.equal(playsDraft(workspace, "logo"), false);
  logo.addTileLayer("title", "Title");
  assert.equal(playsDraft(workspace, "logo"), true);
  assert.equal(playsDraft(workspace, "start"), false);
  workspace.documentFor("next").addTileLayer("hills", "Hills");
  assert.equal(playsDraft(workspace, "start"), true);
});
