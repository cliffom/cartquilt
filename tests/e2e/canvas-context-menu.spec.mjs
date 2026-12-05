import { expect, openWorld, test } from "./fixtures.mjs";
import { tilePoint } from "./helpers/canvas.mjs";
import { snapshot } from "./helpers/project.mjs";
import { projectSprite } from "./helpers/sprites.mjs";

test("right-click stays silent on workbench chrome and preserves text editing", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  async function checkRightClick(locator, cancelled, position) {
    await page.evaluate(() => {
      window.contextMenuResult = new Promise((resolve) => {
        window.addEventListener("contextmenu", (event) => resolve(event.defaultPrevented), {
          once: true,
        });
      });
    });
    await locator.click({ button: "right", position });
    expect(await page.evaluate(() => window.contextMenuResult)).toBe(cancelled);
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
  await checkRightClick(page.getByRole("heading", { name: "World map" }), true);
  await page.getByRole("button", { name: "New scene", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New scene" });
  await checkRightClick(dialog.getByRole("heading"), true);
  await checkRightClick(dialog.getByLabel("Scene name"), false);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await checkRightClick(page.locator(".scene-options"), true, { x: 2, y: 2 });
  await checkRightClick(page.getByRole("button", { name: "Play", exact: true }), true);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await checkRightClick(page.getByRole("dialog").getByRole("heading").first(), true);
});

test("empty map context menu places a scene at the requested world coordinates", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorld(page, workspace);
  const map = page.getByLabel("World map canvas");
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const at = { x: 10, y: 12 };
  const expected = await map.locator(".world-plane").evaluate((plane, at) => {
    const camera = new DOMMatrix(getComputedStyle(plane).transform);
    return {
      x: Math.round((at.x - camera.e) / camera.a),
      y: Math.round((at.y - camera.f) / camera.d),
    };
  }, at);
  const menu = page.getByRole("menu", { name: "World map actions" });
  await map.click({ button: "right", position: at });
  await expect(menu).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("world-context-menu.png") });
  await menu.getByRole("menuitem", { name: "New scene here…" }).click();
  const dialog = page.getByRole("dialog", { name: "New scene" });
  const name = dialog.getByLabel("Scene name");
  await name.click({ button: "right" });
  await expect(menu).toBeHidden();
  await name.fill("Lantern Dock");
  await name.press("Enter");
  await expect(map.getByRole("button", { name: "Lantern Dock" })).toBeFocused();
  expect((await snapshot(page)).project.scenes.at(-1).world).toEqual(expected);
  await map.press("Shift+F10");
  await expect(menu.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(menu.getByRole("menuitem", { name: "Fit all scenes in view" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await expect(map).toBeFocused();
});

test("scene canvas context menus inspect, sample and stage without a paint stroke", async ({
  page,
  workspace,
}, testInfo) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const before = await snapshot(page);
  const menu = page.getByRole("menu", { name: "Scene canvas actions" });
  const item = (name) => menu.getByRole("menuitem", { name });
  async function rightClickCell() {
    const at = await tilePoint(page, 3, 4);
    await page.mouse.click(at.x, at.y, { button: "right" });
  }
  await rightClickCell();
  await expect(item("Sample terrain")).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath("scene-context-menu.png") });
  await item("Inspect cell (3, 4)").click();
  await expect(page.getByRole("region", { name: "Cell info" })).toBeFocused();
  await page.getByLabel("Blockout canvas", { exact: true }).press("Shift+F10");
  await expect(item("Inspect cell (3, 4)")).toBeFocused();
  await item("Sample terrain").press("Enter");
  await expect(page.getByLabel("Blockout canvas", { exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await rightClickCell();
  await expect(item("Sample artwork tile")).toBeVisible();
  const toggle = item(/tile grid/);
  const first = await toggle.textContent();
  await toggle.click();
  await rightClickCell();
  await expect(toggle).not.toHaveText(first);
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Artwork canvas", { exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await projectSprite(page, "starter:courier").click();
  await rightClickCell();
  await item("Stage sprite here").click();
  await expect(
    page.getByRole("img", { name: "Sprite preview at (24, 32) px", exact: true }),
  ).toBeVisible();
  expect((await snapshot(page)).revision).toBe(before.revision);
});
