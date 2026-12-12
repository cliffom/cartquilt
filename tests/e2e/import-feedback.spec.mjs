import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import { activeArtworkLayer, artworkTile } from "./helpers/artwork-layers.mjs";
import { stroke, tilePoint } from "./helpers/canvas.mjs";
import { historyButton } from "./helpers/history.mjs";
import { reopenWorld, snapshot } from "./helpers/project.mjs";
import {
  chooseEditingMode,
  modeTab,
  openTileImportAction,
  sceneSaveState,
  tileImportsTrigger,
} from "./helpers/scene-controls.mjs";
import { projectSprite } from "./helpers/sprites.mjs";
import { desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";

const sheet = fileURLToPath(new URL("../fixtures/atlas/room.png", import.meta.url));
const button = (page, name) => page.getByRole("button", { name, exact: true });
const success = (page) => page.getByText("Imported 4 tiles.", { exact: true });

async function importSheet(page) {
  await openTileImportAction(page, "Import artwork", "keyboard");
  const dialog = page.getByRole("dialog", { name: "Import artwork" });
  await dialog.getByLabel("PNG image").setInputFiles(sheet);
  await button(dialog, "Import").press("Enter");
  await expect(dialog).toBeHidden();
  await expectKeyboardFocus(tileImportsTrigger(page));
  await expect(success(page)).toBeVisible();
}

for (const size of desktopSizes) {
  test(`four-tile import clears on authoring at ${size.width} @platform-parity`, async ({
    page,
    workspace,
  }, testInfo) => {
    await page.setViewportSize(size);
    await openWorld(page, workspace);
    await button(page, "Open scene").press("Enter");
    await chooseEditingMode(page, "Artwork", "keyboard");
    const plane = page.locator(".blockout-plane");
    await expect(plane).toBeVisible();
    const bounds = await plane.boundingBox();
    await importSheet(page);
    const status = page.locator(".scene-editor .toast-region").getByRole("status");
    await expect(status).toHaveText("Imported 4 tiles.");
    await expect(status).toHaveCSS("pointer-events", "none");
    const toast = await status.boundingBox();
    expect(toast.y + toast.height).toBeLessThan(
      (await page.locator(".scene-viewbar").boundingBox()).y,
    );
    expect(await plane.boundingBox()).toEqual(bounds);
    await page.screenshot({ path: testInfo.outputPath("import.png") });
    const afterImport = await snapshot(page);
    const [tile] = afterImport.project.artworkImports.at(-1).assets;
    await button(page, "Add artwork layer").press("Enter");
    // Check immediately so the idle timeout cannot hide a missed edit.
    expect(await success(page).count()).toBe(0);
    await expect(button(page, "Select layer Artwork")).toBeFocused();
    await artworkTile(page, tile.id).press("Enter");
    await expect(artworkTile(page, tile.id)).toHaveAttribute("aria-pressed", "true");
    const layer = await activeArtworkLayer(page).getAttribute("data-layer-id");
    await stroke(page, 2, 2, 4, 2);
    await page.mouse.up();
    await chooseEditingMode(page, "Sprites", "keyboard");
    await projectSprite(page, "starter:courier").press("Enter");
    for (const x of [4, 7]) {
      const point = await tilePoint(page, x, 6);
      await page.mouse.click(point.x, point.y);
    }
    const rows = page.getByRole("region", { name: "Actors", exact: true }).locator(".scene-actor");
    await expect(rows).toHaveCount(3);
    await button(page, "Marquee").press("Enter");
    await stroke(page, 3, 5, 9, 8);
    await page.mouse.up();
    await expect(page.getByText(/Marquee · 2 selected/)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("actors.png") });

    await expect(success(page)).toHaveCount(0);
    await expect(sceneSaveState(page)).toHaveText("Artwork, Sprites unsaved");
    await rows.nth(1).press("Enter");
    const y = page.getByLabel("Y (px)", { exact: true });
    for (const key of ["v", "m", "b", "g", "r"]) await y.press(key);
    await expectKeyboardFocus(y);
    await expect(button(page, "Select / move")).toHaveAttribute("aria-pressed", "true");
    await y.press("ArrowUp");
    await y.press("Enter");
    await expect(rows.nth(1)).toContainText("(32, 49) px");
    await historyButton(page, "Undo").press("Enter");
    await expect(rows.nth(1)).toContainText("(32, 48) px");
    await historyButton(page, "Redo").press("Enter");
    await expect(rows.nth(1)).toContainText("(32, 49) px");
    await button(page, "Save sprites").press("Enter");
    await expect(sceneSaveState(page)).toHaveText("Sprites saved · Artwork unsaved");
    expect((await snapshot(page)).project.scenes[0].tileLayers).toEqual(
      afterImport.project.scenes[0].tileLayers,
    );
    await chooseEditingMode(page, "Artwork", "keyboard");
    await expect(artworkTile(page, tile.id)).toHaveAttribute("aria-pressed", "true");
    await expect(activeArtworkLayer(page)).toHaveAttribute("data-layer-id", layer);
    expect(await plane.boundingBox()).toEqual(bounds);
    await button(page, "Save artwork").press("Enter");
    await expect(sceneSaveState(page)).toHaveText("Saved");
    await reopenWorld(page);
    await button(page, "Open scene").press("Enter");
    const [scene] = (await snapshot(page)).project.scenes;
    expect(scene.tileLayers).toMatchObject([
      { id: layer, tiles: [{ tile: tile.id, x: 2, y: 2, width: 3, height: 1 }] },
    ]);
    expect(scene.actors.slice(-2)).toMatchObject([
      { sprite: "starter:courier", x: 32, y: 49 },
      { sprite: "starter:courier", x: 56, y: 48 },
    ]);
  });
}

test("deletion feedback stays in Manage imports @platform-parity", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace);
  await button(page, "Open scene").click();
  await chooseEditingMode(page, "Artwork");
  await importSheet(page);
  await importSheet(page);
  await openTileImportAction(page, "Manage imports", "keyboard");
  const manager = page.getByRole("dialog", { name: "Manage imports" });
  await button(manager, "Delete import").press("Enter");
  await button(page.getByRole("alertdialog"), "Delete import").press("Enter");
  await expect(manager.getByRole("button", { name: /room/ })).toHaveCount(1);
  await expect(manager.getByRole("button", { name: /room/ })).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath("delete.png") });
  await expect(
    manager.getByRole("status").filter({ hasText: "Artwork import deleted." }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tileImportsTrigger(page)).toBeFocused();
  await expect(page.getByText("Artwork import deleted.")).toHaveCount(0);
});

test("import notices expire on route changes and leave failed saves recoverable @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await button(page, "Open scene").click();
  await chooseEditingMode(page, "Artwork");
  await importSheet(page);
  await page.goBack();
  await expect(modeTab(page, "Blockout")).toHaveAttribute("aria-selected", "true");
  expect(await success(page).count()).toBe(0);
  await page.goForward();
  await expect(modeTab(page, "Artwork")).toHaveAttribute("aria-selected", "true");
  expect(await success(page).count()).toBe(0);
  await button(page, "Add artwork layer").click();
  await expect(button(page, "Select layer Artwork")).toBeFocused();
  await artworkTile(page, "wall").click();
  await page.getByLabel("Artwork canvas").press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(historyButton(page, "Undo")).toHaveAccessibleName(/^Undo paint · Artwork/);
  await page.route("**/scenes/willow-bank/artwork", (route) => route.abort("connectionreset"), {
    times: 1,
  });
  await button(page, "Save artwork").click();
  const error = page.getByRole("alert").filter({ hasText: "Could not save artwork" });
  const uncertain = page.getByText("Save outcome unconfirmed");
  await expect(error).toBeVisible();
  await expect(uncertain).toBeVisible();
  await importSheet(page);
  const saved = await snapshot(page);
  await expect(error).toBeVisible();
  await expect(uncertain).toBeVisible();
  await artworkTile(page, "floor").click();
  expect(await success(page).count()).toBe(0);
  await expect(error).toBeVisible();
  await expect(uncertain).toBeVisible();
  await expect(modeTab(page, "Artwork")).toHaveAttribute("data-dirty", "true");
  expect(await snapshot(page)).toEqual(saved);
  await button(page, "Save artwork").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect((await snapshot(page)).project.scenes[0].tileLayers[0].tiles).toMatchObject([
    { tile: "wall" },
  ]);
});

test("identical imports each get one fresh announcement and cannot hide a later error @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await button(page, "Open scene").press("Enter");
  await chooseEditingMode(page, "Artwork", "keyboard");
  await page.clock.install();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  const status = page.locator(".scene-editor .toast-region").getByRole("status");
  await status.evaluate((node) => {
    window.importAnnouncements = [];
    new MutationObserver(() => {
      if (node.textContent) window.importAnnouncements.push(node.textContent);
    }).observe(node, { childList: true, subtree: true, characterData: true });
  });
  await importSheet(page);
  await page.clock.fastForward(2000);
  await importSheet(page);
  await page.clock.fastForward(1000);
  await expect(success(page)).toBeVisible();
  await page.clock.fastForward(2000);
  await expect(status).toBeEmpty();
  await expectKeyboardFocus(tileImportsTrigger(page));
  expect(await page.evaluate(() => window.importAnnouncements)).toEqual([
    "Imported 4 tiles.",
    "Imported 4 tiles.",
  ]);
  await importSheet(page);
  const saved = await snapshot(page);
  await openTileImportAction(page, "Import artwork", "keyboard");
  expect(await success(page).count()).toBe(0);
  const dialog = page.getByRole("dialog", { name: "Import artwork" });
  await dialog
    .getByLabel("PNG image")
    .setInputFiles(fileURLToPath(new URL("../../web/static/starter/courier.png", import.meta.url)));
  await button(dialog, "Import").press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("complete 8×8 tiles");
  await page.clock.fastForward(3000);
  await expect(dialog.getByRole("alert")).toContainText("complete 8×8 tiles");
  await page.keyboard.press("Escape");
  await expect(tileImportsTrigger(page)).toBeFocused();
  expect(await snapshot(page)).toEqual(saved);
});
