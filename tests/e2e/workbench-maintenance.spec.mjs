import { expect, openWorld, test } from "./fixtures.mjs";

import { chooseEditingMode, editingMode } from "./helpers/scene-controls.mjs";
import { artworkLayerMenu } from "./helpers/artwork-layers.mjs";
import { controlTab, desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });

test("zoom and connection commands preserve native targets through suspension @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, ({ scenes }) => {
    scenes[1].entrances = [{ id: "south", name: "South", x: 2, y: 2 }];
  });
  for (const desk of ["World", "Scene"]) {
    if (desk === "Scene") await button(page, "Open scene").press("Enter");
    const controls = page.locator(".viewport-zoom:visible");
    const level = controls.locator(".zoom-level");
    const zoomIn = button(controls, "Zoom in"),
      zoomOut = button(controls, "Zoom out");
    await expect(level).toBeVisible();
    const start = await level.textContent();
    const first = (await zoomIn.isEnabled()) ? zoomIn : zoomOut;
    const second = first === zoomIn ? zoomOut : zoomIn;
    await first.press("Space");
    await expect(level).not.toHaveText(start);
    await second.click();
    await expect(level).toHaveText(start);
    for (const command of [zoomIn, zoomOut]) {
      const rect = await command.boundingBox();
      expect(rect.width).toBeGreaterThanOrEqual(30);
      expect(rect.height).toBeGreaterThanOrEqual(30);
      await command.hover();
      const hint = command.locator("..").getByRole("tooltip");
      await expect(hint).toBeVisible();
      await expect(hint).toBeInViewport({ ratio: 1 });
    }
    if (desk === "World") {
      for (const name of ["Add entrance", "Add exit"]) {
        const command = button(page, name);
        await expect(command).toBeEnabled();
        await command.press("Space");
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
        await expectKeyboardFocus(command);
      }
    }
  }
  await page.setViewportSize({ width: 640, height: 768 });
  await expect(page.locator(".scene-width-gate")).toBeVisible();
  await button(page, "World map").press("Enter");
  await expect(button(page, "Open scene")).toBeVisible();
});
test("menu hover and locked layer deletion are distinct from keyboard focus @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.tileLayers = [{ id: "base", name: "Base", tiles: [] }];
  });
  const compare = async (disabled = false) => {
    const danger = page.locator(".ui-menu-danger:visible");
    const rename = page.locator(".ui-menu:visible button").filter({ hasText: "Rename" }).first();
    await rename.focus();
    await rename.hover();
    await expect(rename).toHaveCSS("background-color", "rgb(52, 70, 52)");
    await danger.hover();
    expect(await danger.isDisabled()).toBe(disabled);
    await expect(danger).toHaveCSS(
      "background-color",
      disabled ? "rgba(0, 0, 0, 0)" : "rgb(58, 48, 49)",
    );
    await expect(danger).toHaveCSS("color", "rgb(255, 185, 173)");
    await expect(rename).toBeFocused();
    await page.mouse.move(0, 0);
    await expect(danger).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await page.keyboard.press("Escape");
  };
  await page.getByLabel("Scene actions", { exact: true }).press("Enter");
  await compare();
  await page.locator(".map-card").first().press("Shift+F10");
  await compare();
  await button(page, "Open scene").click();
  await chooseEditingMode(page, "Artwork");
  const menu = artworkLayerMenu(page, "base");
  await menu.press("Enter");
  await compare();
  await menu.click();
  await button(page, "Lock layer").click();
  await menu.press("Enter");
  await compare(true);
});

test("editing mode has a persistent edge apart from keyboard focus in forced colors", async ({
  page,
  workspace,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Chromium emulates Windows forced colors.");
  await page.emulateMedia({ forcedColors: "active" });
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace);
  await button(page, "Open scene").press("Enter");
  const row = page.locator(".scene-options");
  const plane = page.locator(".blockout-plane");
  await expect(plane).toBeVisible();
  const bounds = await plane.boundingBox();
  for (const mode of ["Artwork", "Sprites", "Blockout"]) {
    await chooseEditingMode(page, mode, "keyboard");
    await expectKeyboardFocus(editingMode(page));
    await page.keyboard.press(controlTab(browserName));
    await expectKeyboardFocus(
      page.getByRole("toolbar", { name: "Editing tools" }).locator("button:focus"),
    );
    const selected = editingMode(page);
    await expect(selected).toHaveText(mode);
    await expect(selected).not.toHaveAttribute("data-dirty");
    await expect(selected).toHaveCSS("border-bottom-style", "solid");
    await expect(selected).toHaveCSS("border-bottom-width", "3px");
    for (const tab of await page.getByRole("tab", { selected: false }).all())
      await expect(tab).toHaveCSS("border-bottom-width", "0px");
    expect((await row.boundingBox()).height).toBe(48);
    expect(await plane.boundingBox()).toEqual(bounds);
  }
});

test("ellipsizing scene and layer names leave descenders intact @platform-parity", async ({
  page,
  workspace,
}, info) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.name = "Upper Rigging";
    scene.tileLayers = [{ id: "rope", name: "Rungs", tiles: [] }];
  });
  await button(page, "Open scene").press("Enter");
  await chooseEditingMode(page, "Artwork");
  await page.evaluate(() => document.fonts.ready);
  for (const name of ["Select layer Rungs", "Switch scene, current scene Upper Rigging"]) {
    const action = button(page, name);
    const label = action.locator("span").first();
    await expect(label).toHaveCSS("text-overflow", "ellipsis");
    // Short names must paint the same with and without the ellipsis clip.
    const shown = await action.screenshot({ path: info.outputPath(name + ".png") });
    await label.evaluate((node) => {
      node.style.overflow = "visible";
    });
    const unclipped = await action.screenshot({ path: info.outputPath(name + "-reference.png") });
    await label.evaluate((node) => {
      node.style.removeProperty("overflow");
    });
    expect.soft(shown.equals(unclipped), name).toBe(true);
  }
});
