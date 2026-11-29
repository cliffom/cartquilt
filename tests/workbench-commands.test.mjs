import assert from "node:assert/strict";
import test from "node:test";
import { flood, moveActor, paintCells } from "../.local/test-js/workbench/commands.js";
import { initialScenes } from "../.local/test-js/workbench/fixture.js";
import { useWorkbench } from "../.local/test-js/workbench/store.js";
const artwork = { layer: "Artwork", material: "stone", solid: true, erase: false };
const geometry = { ...artwork, layer: "Geometry" };
test("art and geometry commands are independent and no-ops preserve identity", () => {
  const scene = initialScenes()[0];
  const art = paintCells(scene, [0, 1], artwork);
  assert.deepEqual(art.cells[0], { art: "stone", solid: false });
  assert.equal(paintCells(art, [0, 1], artwork), art);
  const solid = paintCells(art, [0], geometry);
  assert.deepEqual(solid.cells[0], { art: "stone", solid: true });
  assert.equal(scene.cells[0].art, "empty");
  assert.deepEqual(paintCells(solid, [0], { ...geometry, solid: false }).cells[0], art.cells[0]);
});
test("fill uses contiguous cells without wrapping across rows", () => {
  const scene = {
    ...initialScenes()[0],
    width: 3,
    height: 2,
    cells: ["empty", "stone", "grass", "grass", "stone", "empty"].map((art) => ({
      art,
      solid: false,
    })),
  };
  assert.deepEqual(flood(scene, 2, "Artwork"), [2]);
  assert.equal(flood(scene, 0, "Geometry").length, 6);
});
test("actor coordinates remain integral and in bounds", () => {
  const scene = initialScenes()[0],
    id = scene.actors[0].id;
  assert.equal(moveActor(scene, id, NaN, 0), scene);
  const next = moveActor(scene, id, 999, 2.6);
  assert.equal(next.actors[0].x, scene.width - 2);
  assert.equal(next.actors[0].y, 3);
});
test("undo follows the edited scene and hidden layers reject implicit edits", () => {
  const s = useWorkbench.getState();
  s.paint([0], artwork);
  const edited = useWorkbench.getState();
  assert.equal(edited.past.length, 1);
  edited.paint([0], artwork);
  assert.equal(useWorkbench.getState().past.length, 1);
  edited.update({ sceneId: "sluice" });
  edited.undo();
  assert.equal(useWorkbench.getState().sceneId, "willow");
  assert.equal(useWorkbench.getState().scenes[0].cells[0].art, "empty");
  edited.redo();
  assert.equal(useWorkbench.getState().scenes[0].cells[0].art, "stone");
  edited.update({ art: false });
  edited.paint([1]);
  assert.equal(useWorkbench.getState().scenes[0].cells[1].art, "empty");
});
