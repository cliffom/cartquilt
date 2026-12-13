import { expect, openWorld, test } from "./fixtures.mjs";

import { desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";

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
