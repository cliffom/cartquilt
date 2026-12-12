import { desktopSizes, controlTab, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import {
  chooseEditingMode,
  openTileImportAction,
  sceneSaveState,
} from "./helpers/scene-controls.mjs";
import {
  activeArtworkLayer,
  artworkLayerMenu,
  artworkLayerRow,
  artworkStack,
} from "./helpers/artwork-layers.mjs";
import { tilePoint } from "./helpers/canvas.mjs";
import { historyButton } from "./helpers/history.mjs";
import { reopenWorld, snapshot } from "./helpers/project.mjs";

async function openStack(page, workspace, count = 12) {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.tileLayers = Array.from({ length: count }, (_, i) => ({
      id: `layer-${i + 1}`,
      name: `Artwork ${i + 1}`,
      tiles: [],
    }));
    if (count > 12)
      Object.assign(scene.tileLayers[0], {
        name: "Canopy ".repeat(12).trim(),
        hidden: true,
        locked: true,
      });
  });
  const open = async () => {
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await chooseEditingMode(page, "Artwork");
  };
  await open();
  await openTileImportAction(page, "Import artwork", "keyboard");
  const dialog = page.getByRole("dialog", { name: "Import artwork" });
  await dialog
    .getByLabel("PNG image")
    .setInputFiles(fileURLToPath(new URL("../fixtures/atlas/room.png", import.meta.url)));
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog).toBeHidden();
  await reopenWorld(page);
  await open();
  const swatches = page.getByRole("group", { name: "Tile palette" }).getByRole("button");
  await expect(swatches).toHaveCount(8);
  return swatches;
}

async function camera(page) {
  const view = page.locator(".blockout-viewport");
  return {
    zoom: await page.locator(".scene-viewbar .zoom-level").textContent(),
    bounds: await view.boundingBox(),
    plane: await page.locator(".blockout-plane").boundingBox(),
    scroll: await view.evaluate((node) => [node.scrollLeft, node.scrollTop]),
  };
}

async function checkPicker(page, swatches) {
  await expect(activeArtworkLayer(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("heading", { name: "Tiles", exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect(swatches.first()).toBeInViewport({ ratio: 1 });
  await expect(swatches.last()).toBeInViewport({ ratio: 1 });
  expect((await swatches.first().boundingBox()).y).toBeLessThan(
    (await swatches.last().boundingBox()).y,
  );
}

test("alternate distant layers, paint and reorder in one artwork save @platform-parity", async ({
  page,
  workspace,
  browserName,
}, testInfo) => {
  await page.setViewportSize(desktopSizes[0]);
  const swatches = await openStack(page, workspace);
  const active = activeArtworkLayer(page);
  const stack = artworkStack(page).getByRole("list");
  const rows = stack.getByRole("listitem");
  const save = page.getByRole("button", { name: "Save artwork", exact: true });
  const undo = historyButton(page, "Undo");
  const redo = historyButton(page, "Redo");
  const heading = artworkStack(page).getByRole("heading");
  await expect(heading).toHaveText("Layers 12");
  await expect(page.locator(".scene-viewbar .zoom-level")).toHaveText("400%");
  const framing = await camera(page);
  await page.mouse.move(0, 0);
  await swatches
    .locator("img")
    .evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
  await page.screenshot({ path: testInfo.outputPath("stack.png") });
  await checkPicker(page, swatches);
  const strokes = Array.from({ length: 12 }, () => []);
  for (let i = 0; i < 10; i++) {
    const index = i % 2 ? 11 : 0;
    const id = `layer-${index + 1}`;
    await artworkLayerRow(page, id)
      .getByRole("button", { name: /Select layer/ })
      .click();
    await expect(active).toHaveAttribute("data-layer-id", id);
    await checkPicker(page, swatches);
    const swatch = swatches.nth(4 + (i % 2));
    await swatch.click();
    const point = await tilePoint(page, 5 + i, 5);
    await page.mouse.click(point.x, point.y);
    strokes[index].push({
      tile: await swatch.getAttribute("data-tile-id"),
      x: 5 + i,
      y: 5,
      width: 1,
      height: 1,
    });
    if (i === 1) await page.screenshot({ path: testInfo.outputPath("paint.png") });
    expect(await camera(page)).toEqual(framing);
    expect(await page.locator(".scene-inspector").evaluate((node) => node.scrollTop)).toBe(0);
  }
  const menu = artworkLayerMenu(page, "layer-12");
  const lower = active.getByRole("button", { name: "Lower layer" });
  await menu.focus();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Enter");
    await expect(lower).toBeInViewport({ ratio: 1 });
    // Rename, Lock, Raise (except at the top) then Lower.
    for (let j = 0; j < (i === 0 ? 3 : 4); j++) await page.keyboard.press(controlTab(browserName));
    await expectKeyboardFocus(lower);
    if (i === 4) await page.screenshot({ path: testInfo.outputPath("menu.png") });
    await page.keyboard.press("Enter");
    await expectKeyboardFocus(menu);
    await expect(active).toBeInViewport({ ratio: 1 });
    await expect(rows.nth(i + 1)).toHaveAttribute("data-layer-id", "layer-12");
  }
  await expect(active.getByRole("tooltip", { name: "Actions for Artwork 12" })).toBeInViewport({
    ratio: 1,
  });
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(lower).toBeHidden();
  await expectKeyboardFocus(menu);
  const last = artworkLayerRow(page, "layer-1");
  await expect(last).not.toBeInViewport();
  const bounds = await stack.boundingBox();
  const handle = await active.locator(".artwork-layer-grip").boundingBox();
  await page.mouse.move(handle.x + 8, handle.y + 8);
  await page.mouse.down();
  const edge = bounds.y + bounds.height - 7;
  await page.mouse.move(bounds.x + 32, edge, { steps: 12 });
  await page.mouse.move(bounds.x + 33, edge);
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(last).toHaveAttribute("data-drop-edge", "below");
  await page.screenshot({ path: testInfo.outputPath("drag.png") });
  await page.mouse.up();
  await expect(rows.last()).toHaveAttribute("data-layer-id", "layer-12");
  await checkPicker(page, swatches);
  await undo.click();
  await expect(rows.nth(5)).toHaveAttribute("data-layer-id", "layer-12");
  await expect(active).toBeInViewport({ ratio: 1 });
  await redo.click();
  await expect(rows.last()).toHaveAttribute("data-layer-id", "layer-12");
  await checkPicker(page, swatches);
  expect(await camera(page)).toEqual(framing);
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  await expect(rows.last()).toHaveAttribute("data-layer-id", "layer-12");
  const saved = (await snapshot(page)).project.scenes[0].tileLayers;
  const expected = strokes.map((tiles, i) => ({ id: `layer-${i + 1}`, tiles }));
  expected.unshift(expected.pop());
  expect(saved).toMatchObject(expected);
  await checkPicker(page, swatches);
  expect(await camera(page)).toEqual(framing);
});

test("large stack keeps layer states, keyboard brush recovery and focus at desktop sizes @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  const swatches = await openStack(page, workspace, 40);
  const active = activeArtworkLayer(page);
  const stack = artworkStack(page).getByRole("list");
  const canvas = page.getByLabel("Artwork canvas");
  for (const size of desktopSizes) {
    await page.setViewportSize(size);
    await checkPicker(page, swatches);
    await canvas.press("Enter");
    await expectKeyboardFocus(swatches.first());
    await expect(swatches.first().locator("img")).toHaveCSS("image-rendering", "pixelated");
    await page.keyboard.press("Escape");
    await expect(canvas).toBeFocused();
    await checkPicker(page, swatches);
  }
  const bottom = artworkLayerRow(page, "layer-1");
  const name = bottom.getByRole("button", { name: /Select layer/ });
  await name.click();
  await expect(name).toHaveAccessibleDescription("Hidden, Locked");
  await expect(bottom.getByRole("button", { name: /^Show Canopy/ })).toBeInViewport({ ratio: 1 });
  await expect(bottom.getByText("Locked")).toBeInViewport({ ratio: 1 });
  expect(await stack.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.setViewportSize(desktopSizes[0]);
  await checkPicker(page, swatches);
  await expect(historyButton(page, "Undo")).toBeDisabled();
  await stack.evaluate((node) => {
    node.scrollTop = 0;
  });
  await expect(active).not.toBeInViewport();
  const actions = artworkLayerMenu(page, "layer-1");
  await actions.press("Enter");
  const remove = bottom.getByRole("button", { name: "Delete layer" });
  await expect(remove).toBeInViewport({ ratio: 1 });
  await expect(remove).toBeDisabled();
  await page.keyboard.press("Escape");
  await expectKeyboardFocus(actions);
  await actions.press("Enter");
  await expect(remove).toBeVisible();
  await stack.evaluate((node) => {
    node.scrollTop = 0;
  });
  await expect(remove).toBeHidden();
  await page.getByRole("button", { name: "Add artwork layer" }).press("Enter");
  await expectKeyboardFocus(active.getByRole("button", { name: /Select layer/ }));
  await historyButton(page, "Undo").click();
  await checkPicker(page, swatches);
  await expect(historyButton(page, "Undo")).toBeDisabled();
});

test("keep focus visible when reordering and deleting an inactive layer @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  const swatches = await openStack(page, workspace);
  const active = activeArtworkLayer(page);
  const actions = artworkLayerMenu(page, "layer-1");
  const row = artworkLayerRow(page, "layer-1");
  await expect(active).toHaveAttribute("data-layer-id", "layer-12");
  for (let i = 0; i < 5; i++) {
    await actions.press("Enter");
    await row.getByRole("button", { name: "Raise layer" }).press("Enter");
    await expectKeyboardFocus(actions);
    await expect(row).toBeInViewport({ ratio: 1 });
    await expect(active).toHaveAttribute("data-layer-id", "layer-12");
  }
  await actions.press("Enter");
  await row.getByRole("button", { name: "Delete layer" }).press("Enter");
  const confirmation = page.getByRole("alertdialog", { name: "Delete layer" });
  await expect(active).not.toBeInViewport();
  await confirmation.getByRole("button", { name: "Delete layer" }).press("Enter");
  await expect(row).toHaveCount(0);
  await expect(active).toHaveAttribute("data-layer-id", "layer-12");
  await expectKeyboardFocus(active.getByRole("button", { name: "Select layer Artwork 12" }));
  await checkPicker(page, swatches);
});

test("layer actions keep Backspace in the scene and allow scoped Save @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  await page.getByRole("button", { name: "Add artwork layer" }).press("Enter");
  const active = activeArtworkLayer(page);
  await expectKeyboardFocus(active.getByRole("button", { name: /Select layer/ }));
  const id = await active.getAttribute("data-layer-id");
  const url = page.url();
  const actions = artworkLayerMenu(page, id);
  await actions.press("Enter");
  const rename = active.getByRole("button", { name: "Rename layer" });
  await rename.focus();
  for (const key of ["Backspace", "Delete"]) {
    await page.keyboard.press(key);
    await expectKeyboardFocus(rename);
    await expect(page).toHaveURL(url);
    await expect(active).toHaveAttribute("data-layer-id", id);
    await expect(sceneSaveState(page)).toHaveText("Artwork unsaved");
  }
  await page.keyboard.press("Escape");
  await expectKeyboardFocus(actions);
  await actions.press("Enter");
  await page.keyboard.press("Control+s");
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect((await snapshot(page)).project.scenes[0].tileLayers.at(-1).id).toBe(id);
});
