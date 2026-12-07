import { expect, openWorld, test } from "./fixtures.mjs";
import {
  chooseEditingMode,
  editingMode,
  sceneInspector,
  sceneTypeField,
  showSceneInspector,
} from "./helpers/scene-controls.mjs";
import { tilePoint } from "./helpers/canvas.mjs";
import { snapshot } from "./helpers/project.mjs";

test("undoing a rejected blockout draft clears its save failure", async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const scene = page.getByRole("status", { name: "Scene save state" });
  const save = page.getByRole("button", { name: "Save blockout", exact: true });
  const point = await tilePoint(page, 2, 2);
  await page.mouse.click(point.x, point.y);
  await page.route("**/api/project/scenes/*/blockout", (route) => route.fulfill({ status: 400 }), {
    times: 1,
  });
  await save.click();
  await expect(scene).toContainText("Save failed · blockout");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(save).toBeDisabled();
  await expect(scene).toContainText("Saved");
});

test("keeps scene controls on one row and reports independent drafts in the shared header", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(
    page,
    workspace,
    ({ scenes: [room] }) => {
      room.entrances = [{ id: "arrival", name: "Arrival", x: 0, y: 0 }];
    },
    "lockkeepers-crossing",
  );
  const header = page.getByRole("banner");
  const world = header.getByRole("status", { name: "World save state" });
  const scene = header.getByRole("status", { name: "Scene save state" });
  await expect(world).toContainText("Saved");
  const worldInspector = page.getByRole("complementary", { name: "World inspector" });
  const worldInspectorWidth = (await worldInspector.boundingBox()).width;
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await expect(scene).toContainText("Saved");
  const toolbar = page.locator(".scene-options");
  const inspector = sceneInspector(page);
  const desk = page.locator(".scene-desk");
  const inspectorBounds = await inspector.boundingBox();
  expect(inspectorBounds.y).toBe((await desk.boundingBox()).y);
  expect(inspectorBounds.width).toBe(worldInspectorWidth);
  await expect(toolbar.getByRole("button", { name: "Export scene", exact: true })).toBeInViewport({
    ratio: 1,
  });
  const positions = await toolbar.getByRole("button").evaluateAll((buttons) =>
    buttons.map((button) => {
      const { left, right, top, height } = button.getBoundingClientRect();
      return { left, right, center: top + height / 2 };
    }),
  );
  expect(new Set(positions.map(({ center }) => Math.round(center))).size).toBe(1);
  expect(Math.max(...positions.map(({ right }) => right))).toBeLessThan(
    (await inspector.boundingBox()).x,
  );
  await toolbar.getByRole("button", { name: "Export scene", exact: true }).press("Enter");
  const tiled = toolbar.getByRole("button", { name: "Export to Tiled", exact: true });
  await expect(tiled).toHaveAccessibleDescription("Exports the last saved scene");
  await tiled.press("Escape");
  await expect(toolbar.getByRole("button", { name: "Export scene", exact: true })).toBeFocused();

  await showSceneInspector(page, "Details");
  const nameRow = inspector.locator(".scene-detail-name");
  const name = nameRow.getByRole("heading", { name: "Sluice Walk" });
  const rename = nameRow.getByRole("button", { name: "Rename scene…" });
  const sizeRow = inspector.locator(".scene-detail-size");
  const size = sizeRow.locator(".scene-detail-dimensions");
  const resize = sizeRow.getByRole("button", { name: "Resize room…" });
  for (const [label, pencil] of [
    [name, rename],
    [size, resize],
  ]) {
    await expect(label).toBeVisible();
    await expect(pencil).toBeVisible();
    const textBounds = await label.boundingBox();
    const iconBounds = await pencil.locator("svg").boundingBox();
    const delta = textBounds.y + textBounds.height / 2 - iconBounds.y - iconBounds.height / 2;
    expect(Math.abs(delta)).toBeLessThan(1);
  }
  await expect(inspector.getByRole("combobox", { name: "Scene type" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("scene-details-1024.png") });
  await showSceneInspector(page, "Editing");
  const point = await tilePoint(page, 2, 2);
  await page.mouse.click(point.x, point.y);
  await expect(scene).toContainText("Unsaved changes");
  await expect(world).toContainText("Unsaved changes");
  await expect(editingMode(page)).toHaveAccessibleName(/Blockout.*Unsaved: Blockout/);
  await chooseEditingMode(page, "Artwork", "keyboard");
  await expect(editingMode(page)).toBeFocused();
  await expect(scene).toContainText("Unsaved changes");
  await inspector.getByRole("button", { name: "Add artwork layer", exact: true }).click();

  const original = (await snapshot(page)).project.scenes[0];
  await showSceneInspector(page, "Details");
  const profile = sceneTypeField(page);
  await page.route("**/api/project/scenes/*/blockout", (route) => route.abort(), { times: 1 });
  await profile.selectOption("platformer");
  await expect(scene).toContainText("Save failed · scene type");
  await expect(inspector.getByRole("alert")).toContainText("Could not save scene type");
  await expect(profile).toHaveValue("platformer");
  await inspector.getByRole("button", { name: "Retry scene type" }).click();
  await expect(profile).toBeEnabled();
  await expect(inspector.getByRole("alert")).toHaveCount(0);
  expect((await snapshot(page)).project.scenes[0]).toEqual({
    ...original,
    blockout: { ...original.blockout, profile: "platformer" },
  });
  await expect(editingMode(page)).toHaveAccessibleName(/Unsaved: Blockout, Artwork/);

  await chooseEditingMode(page, "Blockout", "keyboard");
  const saveBlockout = toolbar.getByRole("button", { name: "Save blockout", exact: true });
  const gate = Promise.withResolvers();
  await page.route(
    "**/api/project/scenes/*/blockout",
    async (route) => {
      await gate.promise;
      await route.abort();
    },
    { times: 1 },
  );
  await saveBlockout.click();
  try {
    await expect(scene).toContainText("Saving blockout…");
  } finally {
    gate.resolve();
  }
  await expect(scene).toContainText("Save failed · blockout");
  await expect(world).toContainText("Unsaved changes");
  await saveBlockout.click();
  await expect(editingMode(page)).toHaveAccessibleName(/Blockout.*Unsaved: Artwork/);
  await expect(scene).toContainText("Unsaved changes");
  await expect(world).toContainText("Unsaved changes");
  await chooseEditingMode(page, "Artwork", "keyboard");
  await toolbar.getByRole("button", { name: "Save artwork", exact: true }).click();
  await expect(scene).toContainText("Saved");
  await expect(world).toContainText("Saved");
  await chooseEditingMode(page, "Blockout", "keyboard");
  await page.screenshot({ path: testInfo.outputPath("scene-1024.png") });
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(world).toBeInViewport({ ratio: 1 });
  await expect(scene).toHaveCount(0);
});
