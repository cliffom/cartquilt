import { expect, openWorld, test } from "./fixtures.mjs";
import {
  chooseEditingMode,
  editingMode,
  modeTab,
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

test("separates scene commands from canvas tools and reports independent drafts in the shared header", async ({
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
  const commands = page.locator(".scene-command-bar");
  const inspector = sceneInspector(page);
  const history = toolbar.getByRole("group", { name: "History and save" });
  const toolbarBounds = await toolbar.boundingBox();
  const inspectorBounds = await inspector.boundingBox();
  expect(inspectorBounds.y).toBe((await page.locator(".scene-desk").boundingBox()).y);
  expect(toolbarBounds.x + toolbarBounds.width).toBe(inspectorBounds.x);
  expect(toolbarBounds.height).toBe(48);
  expect(inspectorBounds.width).toBe(worldInspectorWidth);
  await expect(commands.getByRole("button", { name: "Export scene", exact: true })).toBeInViewport({
    ratio: 1,
  });
  const actionBounds = await toolbar.getByRole("button").evaluateAll((buttons) =>
    buttons.map((button) => {
      const { left, right, top, bottom } = button.getBoundingClientRect();
      return { left, right, top, bottom };
    }),
  );
  for (const { left, right, top, bottom } of actionBounds) {
    expect(left).toBeGreaterThanOrEqual(toolbarBounds.x);
    expect(right).toBeLessThanOrEqual(inspectorBounds.x);
    expect(top).toBeGreaterThanOrEqual(toolbarBounds.y);
    expect(bottom).toBeLessThanOrEqual(toolbarBounds.y + toolbarBounds.height);
  }
  await expect(commands.getByRole("button", { name: "Play scene", exact: true })).toHaveText("");
  for (const name of ["Undo", "Redo", "Save blockout"]) {
    const action = history.getByRole("button", { name, exact: true });
    await expect(action).toHaveText("");
    await expect(action.locator("svg")).toBeVisible();
  }
  expect((await commands.boundingBox()).y).toBeLessThan((await toolbar.boundingBox()).y);
  await commands.getByRole("button", { name: "Export scene", exact: true }).press("Enter");
  const tiled = commands.getByRole("button", { name: "Export to Tiled", exact: true });
  await expect(tiled).toHaveAccessibleDescription("Exports the last saved scene");
  await tiled.press("Escape");
  await expect(commands.getByRole("button", { name: "Export scene", exact: true })).toBeFocused();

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
  await expect(modeTab(page, "Blockout")).toHaveAccessibleDescription("Unsaved changes");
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
  await expect(modeTab(page, "Blockout")).toHaveAccessibleDescription("Unsaved changes");
  await expect(modeTab(page, "Artwork")).toHaveAccessibleDescription("Unsaved changes");

  await chooseEditingMode(page, "Blockout", "keyboard");
  const saveBlockout = history.getByRole("button", { name: "Save blockout", exact: true });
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
  await expect(modeTab(page, "Blockout")).not.toHaveAccessibleDescription("Unsaved changes");
  await expect(modeTab(page, "Artwork")).toHaveAccessibleDescription("Unsaved changes");
  await expect(scene).toContainText("Unsaved changes");
  await expect(world).toContainText("Unsaved changes");
  await chooseEditingMode(page, "Artwork", "keyboard");
  await history.getByRole("button", { name: "Save artwork", exact: true }).click();
  await expect(scene).toContainText("Saved");
  await expect(world).toContainText("Saved");
  await chooseEditingMode(page, "Blockout", "keyboard");
  await page.screenshot({ path: testInfo.outputPath("scene-1024.png") });
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(world).toBeInViewport({ ratio: 1 });
  await expect(scene).toHaveCount(0);
});

test("edits Sluice Walk with the inspector collapsed at 1024 × 768 @platform-parity", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const inspector = sceneInspector(page);
  const toggle = btn("Inspector");
  const stage = page.locator(".blockout-viewport");
  const currentZoom = page
    .getByRole("group", { name: "Scene view controls" })
    .locator(".zoom-level");
  const context = page.locator(".scene-tool-context");
  const tabs = page.getByRole("tablist", { name: "Editing mode" });
  const baseline = await snapshot(page);

  await expect(page.getByRole("heading", { name: "Sluice Walk" })).toBeVisible();
  for (const name of ["Blockout", "Artwork", "Sprites"]) {
    await expect(modeTab(page, name)).toBeInViewport({ ratio: 1 });
  }
  const blockoutBounds = await modeTab(page, "Blockout").boundingBox();
  expect(blockoutBounds.x).toBe(0);
  const spritesBounds = await modeTab(page, "Sprites").boundingBox();
  const tabStripBounds = await tabs.boundingBox();
  expect(tabStripBounds.width).toBeLessThan(240);
  expect(tabStripBounds.x + tabStripBounds.width - (spritesBounds.x + spritesBounds.width)).toBe(1);
  for (const name of ["Blockout", "Artwork", "Sprites"]) {
    const tab = modeTab(page, name);
    const label = await tab.getByText(name, { exact: true }).boundingBox();
    const bounds = await tab.boundingBox();
    expect(bounds.width - label.width).toBeCloseTo(24, 0);
    expect(label.x + label.width / 2).toBeCloseTo(bounds.x + bounds.width / 2, 0);
  }
  const blockoutLabel = modeTab(page, "Blockout").getByText("Blockout", { exact: true });
  const labelBeforeEdit = await blockoutLabel.boundingBox();
  await expect(context).toHaveText("Brush · Freehand · Solid ground");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  for (const name of ["Play scene", "Inspector"]) {
    const action = btn(name);
    await expect(action).toBeInViewport({ ratio: 1 });
    await expect(action).toHaveText("");
    await expect(action.locator("svg")).toBeVisible();
  }
  await page.screenshot({ path: testInfo.outputPath("sluice-walk-blockout-1024.png") });
  await btn("Zoom out").click();
  await btn("Zoom in").click();
  const zoom = await currentZoom.textContent();
  const openWidth = (await stage.boundingBox()).width;

  await toggle.press("Enter");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("tooltip", { name: "Show inspector", exact: true })).toBeVisible();
  await expect(inspector).toBeHidden();
  await expect.poll(async () => (await stage.boundingBox()).width).toBeGreaterThan(openWidth);
  await expect(currentZoom).toHaveText(zoom);
  await expect(tabs).toBeInViewport({ ratio: 1 });

  const point = await tilePoint(page, 3, 3);
  await page.mouse.click(point.x, point.y);
  await expect(modeTab(page, "Blockout")).toHaveAccessibleDescription("Unsaved changes");
  await btn("Save blockout").hover();
  await expect(page.getByRole("tooltip", { name: "Save blockout (Ctrl/⌘+S)" })).toBeInViewport();
  await page.mouse.move(point.x, point.y);
  const labelAfterEdit = await blockoutLabel.boundingBox();
  expect(labelAfterEdit).toEqual(labelBeforeEdit);
  const indicator = modeTab(page, "Blockout").locator('.scene-mode-draft[data-dirty="true"]');
  const indicatorBounds = await indicator.boundingBox();
  expect(indicatorBounds.x + indicatorBounds.width / 2).toBeCloseTo(
    labelAfterEdit.x + labelAfterEdit.width / 2,
    0,
  );
  expect(indicatorBounds.y - (labelAfterEdit.y + labelAfterEdit.height)).toBeGreaterThanOrEqual(2);
  await page.screenshot({ path: testInfo.outputPath("sluice-walk-inspector-collapsed-1024.png") });

  await modeTab(page, "Blockout").press("ArrowRight");
  await expect(modeTab(page, "Artwork")).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Artwork" })).toBeVisible();
  await expect(modeTab(page, "Blockout")).toHaveAccessibleDescription("Unsaved changes");
  await expect(inspector).toBeHidden();

  await modeTab(page, "Artwork").press("End");
  await expect(modeTab(page, "Sprites")).toBeFocused();
  await expect(page.getByLabel("Sprite canvas")).toBeVisible();
  await modeTab(page, "Sprites").press("Home");
  await expect(modeTab(page, "Blockout")).toBeFocused();

  const inspected = await tilePoint(page, 3, 3);
  await page.mouse.click(inspected.x, inspected.y, { button: "right" });
  await page.getByRole("menuitem", { name: "Cell info", exact: true }).click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const cellInfo = inspector.getByRole("region", { name: "Cell info" });
  await expect(cellInfo.locator("summary")).toBeFocused();
  await expect(cellInfo.locator(".scene-coordinates")).toHaveText("Tile 3, 3");
  await expect(cellInfo.getByRole("status", { name: "Cell collision" })).toHaveText("Blocked");
  await expect(currentZoom).toHaveText(zoom);

  await btn("Play scene").press("Enter");
  const play = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  await expect(play.getByRole("region", { name: "Playtest view" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(btn("Play scene")).toBeFocused();
  await expect(modeTab(page, "Blockout")).toHaveAccessibleDescription("Unsaved changes");
  await btn("Undo").click();
  await expect(modeTab(page, "Blockout")).not.toHaveAccessibleDescription("Unsaved changes");
  expect(await snapshot(page)).toEqual(baseline);
});
