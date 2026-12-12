import { readFile } from "node:fs/promises";
import { historyButton } from "./helpers/history.mjs";
import { previewWillowSprite, stageSpriteAt } from "./helpers/sprites.mjs";
import { snapshot } from "./helpers/project.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { artworkTile, openWillowArtwork } from "./helpers/artwork-layers.mjs";
import { tilePoint } from "./helpers/canvas.mjs";
import { chooseEditingMode, editingMode, modeTab } from "./helpers/scene-controls.mjs";

test("names the next history step after switching modes @platform-parity", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.tileLayers = [{ id: "floor", name: "Floor", tiles: [] }];
  });
  await openWillowArtwork(page, "rug");
  await expect(artworkTile(page, "rug").locator("img")).toHaveCSS("image-rendering", "pixelated");
  const point = await tilePoint(page, 2, 3);
  await page.mouse.click(point.x, point.y);
  await expect(page.getByRole("button", { name: "Save artwork" })).toBeEnabled();
  await chooseEditingMode(page, "Sprites", "keyboard");
  const undo = historyButton(page, "Undo");
  const redo = historyButton(page, "Redo");
  const tooltip = page.getByRole("tooltip");
  await undo.hover();
  await expect(tooltip).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("after.png") });
  await expect(undo).toHaveAccessibleName("Undo paint · Artwork · Floor");
  await expect(tooltip).toHaveText("Undo paint · Artwork · Floor (Ctrl/⌘+Z)");
  for (const [width, height] of [
    [1024, 768],
    [1280, 800],
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await undo.hover();
    await expect(tooltip).toBeInViewport({ ratio: 1 });
    await expect(redo).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Save sprites", exact: true })).toBeInViewport({
      ratio: 1,
    });
  }
  await undo.click();
  await expect(undo).toBeDisabled();
  await expect(redo).toHaveAccessibleName("Redo paint · Artwork · Floor");
  await expect(editingMode(page)).toHaveAccessibleName("Sprites");
  await page.mouse.move(0, 0);
  await modeTab(page, "Sprites").press("Escape");
  await redo.focus();
  await expect(redo).toBeFocused();
  await expect(redo).toHaveCSS("outline-style", "solid");
  await expect(tooltip).toHaveText("Redo paint · Artwork · Floor (Ctrl/⌘+Shift+Z)");
  await page.keyboard.press("Control+Shift+z");
  await expect(undo).toBeEnabled();
  await expect(redo).toBeDisabled();
  await expect(redo).toHaveAccessibleDescription("Nothing to redo.");
  await modeTab(page, "Sprites").press("Control+z");
  await chooseEditingMode(page, "Blockout", "keyboard");
  await page.getByLabel("Blockout canvas", { exact: true }).press("Enter");
  await expect(undo).toHaveAccessibleName("Undo paint terrain · Blockout");
  await expect(redo).toBeDisabled();
});

test("distinguishes preview cancellation from persisted placement history @platform-parity", async ({
  page,
  workspace,
}) => {
  const { preview } = await previewWillowSprite(page, workspace);
  const undo = historyButton(page, "Undo");
  const redo = historyButton(page, "Redo");
  const before = await snapshot(page);
  await expect(undo).toHaveAccessibleName("Undo placement preview · Sprites");
  await expect(redo).toHaveAccessibleDescription("Finish or cancel the placement first.");
  await undo.press("Enter");
  await expect(preview).toBeHidden();
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  expect(await snapshot(page)).toEqual(before);
  await stageSpriteAt(page, await tilePoint(page, 2, 3));
  await page.getByRole("button", { name: "Save placement", exact: true }).click();
  await expect(undo).toHaveAccessibleName("Undo placement · Sprites");
  await undo.click();
  await expect(redo).toHaveAccessibleName("Redo placement · Sprites");
  await expect(redo).toBeEnabled();
  expect((await snapshot(page)).project).toEqual(before.project);
});

test("keeps keyboard focus after the final undo for immediate redo @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  await canvas.press("ArrowRight");
  await canvas.press("Enter");
  const undo = historyButton(page, "Undo");
  const redo = historyButton(page, "Redo");
  await expect(undo).toHaveAccessibleName("Undo paint terrain · Blockout");
  await undo.focus();
  await page.keyboard.press("Enter");
  await expect(undo).toBeDisabled();
  await expect(redo).toBeEnabled();
  await expect(undo).toBeFocused();
  await expect(undo).toHaveAccessibleDescription("Nothing to undo.");
  await expect(page.getByRole("tooltip")).toHaveText("Undo · Nothing to undo.");
  await page.keyboard.press("Control+Shift+z");
  await expect(undo).toBeEnabled();
  await expect(redo).toBeDisabled();
  await page.keyboard.press("ArrowRight");
  await expect(redo).toBeFocused();
  await expect(redo).toHaveAccessibleDescription("Nothing to redo.");
});

test("desktop review can observe and operate both history directions", async ({
  page,
  workspace,
}) => {
  const review = await readFile("cmd/cartquilt/desktop/testdata/live-review.js", "utf8");
  await page.addInitScript({ content: review + "\nwindow.observe = observe;" });
  await page.route("**/desktop/test-observation", (route) => route.fulfill({ status: 204 }));
  const observe = async (command) => {
    const request = page.waitForRequest("**/desktop/test-observation");
    await page.evaluate((command) => window.observe(command), command);
    return (await request).postDataJSON();
  };
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await expect(historyButton(page, "Undo")).toBeDisabled();
  await observe("paint");
  await expect(historyButton(page, "Undo")).toBeEnabled();
  expect(await observe("")).toMatchObject({ draft: true, undo: true });
  await observe("undo");
  await expect(historyButton(page, "Redo")).toBeEnabled();
  expect(await observe("")).toMatchObject({ draft: false, undo: false });
  await observe("dense-redo");
  await expect(historyButton(page, "Undo")).toBeEnabled();
  expect(await observe("")).toMatchObject({ draft: true, undo: true });
});
