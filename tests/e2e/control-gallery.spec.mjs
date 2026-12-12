import { expect, test } from "@playwright/test";
import { createServer } from "vite";
import { controlTab, desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";

test("production controls keep their visual and keyboard states @platform-parity", async ({
  page,
  browserName,
}, info) => {
  const tab = controlTab(browserName);
  const server = await createServer({
    root: "web",
    configFile: "web/vite.config.mjs",
    cacheDir: "../node_modules/.vite-gallery",
    server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false, open: false },
  });
  try {
    await server.listen();
    await page.goto(server.resolvedUrls.local[0] + "gallery.html");
    const button = (name) => page.getByRole("button", { name, exact: true });
    const add = button("Add layer");
    const save = button("Save layers");
    const revert = button("Revert");
    await expect(add).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const size of desktopSizes) {
      await page.setViewportSize(size);
      await expect(revert).toBeInViewport({ ratio: 1 });
      await expect(button("Hide layer")).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
    }
    await page.setViewportSize(desktopSizes[0]);
    await expect(revert).toBeDisabled();
    await expect(save).toHaveCSS("background-color", "rgb(196, 223, 160)");
    await expect(add).toHaveCSS("background-color", "rgb(38, 47, 48)");
    await expect(add).toHaveCSS("border-radius", "4px");
    await expect(add).toHaveCSS("min-height", "32px");
    await page.keyboard.press(tab);
    await expectKeyboardFocus(add);
    await page.screenshot({ path: info.outputPath("gallery-focus.png") });
    await page.keyboard.press("Enter");
    await expect(revert).toBeEnabled();
    await revert.click();
    await expect(revert).toBeDisabled();

    const editing = page.getByRole("radio", { name: "Editing" });
    await editing.focus();
    await page.keyboard.press("ArrowRight");
    const details = page.getByRole("radio", { name: "Details" });
    await expect(details).toBeChecked();
    await expect(details.locator("+ span")).not.toHaveCSS("box-shadow", "none");
    await expect(page.getByRole("heading", { name: "Scene details" })).toBeVisible();
    const summary = page.locator("summary").filter({ hasText: "Movement and camera" });
    await page.keyboard.press(tab);
    await expectKeyboardFocus(summary);
    await summary.press("Space");
    await expect(page.getByLabel("Override camera")).toBeDisabled();
    const switcher = page.locator(".gallery-inspector");
    expect(await switcher.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath("gallery-disclosure.png") });
    await summary.press("Enter");
    await expect(page.getByLabel("Override camera")).toBeHidden();
    await expectKeyboardFocus(summary);
    await details.press("ArrowLeft");
    await expect(editing).toBeChecked();
    const references = page.getByLabel("All references");
    await expect(references).toBeChecked({ indeterminate: true });
    await references.press("Space");
    await expect(page.getByLabel("Show grid")).toBeChecked();
    await expect(references).toBeChecked();
    await references.press("Space");
    await expect(page.getByLabel("Show collision")).not.toBeChecked();
    await expect(references).not.toBeChecked();
    const x = page.getByRole("spinbutton");
    const root = page.locator("html");
    await x.click();
    await expect(x).toBeFocused();
    await expect(root).toHaveAttribute("data-pointer-input");
    await expect(x).toHaveCSS("outline-style", "none");
    await x.fill("160");
    await expect(x).toHaveAccessibleDescription("Enter a whole pixel from 0 to 159.");
    await expect(x).toHaveCSS("border-top-color", "rgb(255, 185, 173)");
    await x.fill("4");
    await expect(x).toHaveAttribute("aria-invalid", "false");
    await page.keyboard.press(tab);
    await expect(root).not.toHaveAttribute("data-pointer-input");
    await expectKeyboardFocus(button("Hide layer"));
    await expect(button("Hide layer")).toHaveAccessibleDescription("Select a layer first");
    const toolbar = page.getByRole("toolbar", { name: "Layer history" });
    const remove = button("Remove last");
    await toolbar.getByRole("button", { name: "Add", exact: true }).press("ArrowRight");
    await expectKeyboardFocus(button("Move down"));
    await page.keyboard.press("End");
    await expectKeyboardFocus(remove);
    await page.keyboard.press("Space");
    await page.keyboard.press("Enter");
    await expect(remove).toBeDisabled();
    await expect(button("Remove layer")).toBeDisabled();
    await expect(page.locator("output")).toHaveText("1 layer · Unsaved changes");
    await expectKeyboardFocus(button("Move down"));
    await page.keyboard.press("ArrowRight");
    await expectKeyboardFocus(toolbar.getByRole("button", { name: "Add", exact: true }));
    const search = page.getByRole("searchbox", { name: "Search scenes" });
    await search.fill("pump 32");
    await search.press("ArrowDown");
    await expectKeyboardFocus(button("Pump House 32"));
    // Fractional row bounds must leave clearance for keyboard focus.
    const result = await button("Pump House 32").boundingBox();
    expect(result.y + result.height).toBeLessThan(page.viewportSize().height);
    await page.keyboard.press("Enter");
    await expect(button("Pump House 32")).toHaveAttribute("aria-current", "true");
    await page.keyboard.press("Escape");
    await expect(search).toHaveValue("");
    await expect(button("Reservoir · north")).toBeVisible();
  } finally {
    await server.close();
  }
});
