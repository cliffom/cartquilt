import { expect, openWorld, test } from "./fixtures.mjs";
import { desktopSizes } from "./helpers/workbench-layout.mjs";

test("Scene command popovers stay with their launchers @platform-parity", async ({
  page,
  workspace,
}, info) => {
  await openWorld(
    page,
    workspace,
    ({ scenes: [room] }) => {
      room.entrances = [{ id: "arrival", name: "Arrival", x: 0, y: 0 }];
    },
    "lockkeepers-crossing",
  );
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  for (const size of desktopSizes) {
    await page.setViewportSize(size);
    for (const name of ["Export scene", "Play from entrance"]) {
      await test.step(name + " at " + size.width, async () => {
        const trigger = page.getByRole("button", { name, exact: true });
        const menu = page.getByRole("group", { name, exact: true });
        await trigger.hover();
        const tooltip = trigger.locator("..").getByRole("tooltip", { includeHidden: true });
        await expect(tooltip).toBeVisible();
        await trigger.click();
        await expect(menu).toBeInViewport({ ratio: 1 });
        const opener = await trigger.boundingBox();
        const popup = await menu.boundingBox();
        if (size.width === 1920 && name === "Export scene")
          await page.screenshot({ path: info.outputPath("export-wide.png") });
        expect.soft(popup.x + popup.width).toBeGreaterThan(opener.x);
        expect.soft(popup.x).toBeLessThan(opener.x + opener.width);
        const gap = popup.y - opener.y - opener.height;
        expect.soft(gap).toBeGreaterThanOrEqual(4);
        expect.soft(gap).toBeLessThanOrEqual(8);
        expect.soft(await tooltip.isVisible()).toBe(false);
        await menu.getByRole("button").first().focus();
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
        await expect(trigger).toBeFocused();
      });
    }
  }
});
