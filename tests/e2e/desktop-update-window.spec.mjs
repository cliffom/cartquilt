import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("desktop updater shows progress and requires an explicit keyboard restart", {
  tag: "@platform-parity",
}, async ({ browserName, page }) => {
  const html = await readFile("cmd/cartquilt/desktop/update.html", "utf8");
  await page.setViewportSize({ width: 340, height: 360 });
  await page.setContent(`<script>
    window.updateRequests = [];
    const listeners = new Map();
    window.wails = { Events: {
      On: (name, listener) => listeners.set(name, listener),
      Emit: name => window.updateRequests.push(name),
    }};
    window.sendUpdate = (name, data) => listeners.get("cartquilt:update:" + name)({data});
    window.startUpdateRuntime = () => {
      window._wails = { invoke() {} };
      window.dispatchEvent(new Event("wails:runtime-config-ready"));
    };
  </script>${html.replace("__UPDATE_WINDOW_NAME__", "smoke")}`);
  const update = (data) => page.evaluate((value) => window.renderCartquiltUpdate(value), data);
  const requests = () => page.evaluate(() => window.updateRequests);
  const title = page.getByRole("heading", { level: 1 });
  const close = page.getByRole("button", { name: "Close" });
  await expect(close).toBeFocused();
  await expect(title).toHaveText("Checking for updates");
  expect(await requests()).toEqual([]);
  await page.evaluate(() => window.startUpdateRuntime());
  await update({ status: "Cartquilt is up to date", version: "1.0.0" });
  await expect(title).toHaveText("Cartquilt is up to date");
  await expect(page.getByText("Version 1.0.0")).toBeVisible();

  const notes = "<img src=unused onerror=alert(1)>\n" + "More release notes. ".repeat(90);
  await update({ status: "Update available", version: "2.0.0", notes, action: "download" });
  const releaseNotes = page.getByRole("region", { name: "Release notes" });
  await expect(releaseNotes).toContainText("<img src=unused onerror=alert(1)>");
  await expect(releaseNotes.locator("img")).toHaveCount(0);
  const download = page.getByRole("button", { name: "Download Update" });
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  await page.keyboard.press(tab);
  await expect(download).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await requests()).toEqual([
    "cartquilt:update:ready:smoke",
    "cartquilt:update:download:smoke",
  ]);
  await update({ status: "Downloading update", version: "2.0.0" });
  await page.evaluate(() => window.sendUpdate("progress", { written: 75, total: 100 }));
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "75");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();

  await update({ status: "Update ready", version: "2.0.0", action: "restart" });
  const restart = page.getByRole("button", { name: "Restart & Apply" });
  await expect(restart).toBeVisible();
  expect(await requests()).toHaveLength(2);
  await restart.press("Enter");
  expect(await requests()).toContain("cartquilt:update:restart:smoke");
  await update({ status: "Waiting to restart", version: "2.0.0" });
  await page.keyboard.press("Escape");
  await expect(close).toBeDisabled();
  expect(await requests()).toHaveLength(3);

  await update({
    status: "Couldn’t prepare the update",
    message: "The archive signature is invalid.",
  });
  await expect(page.getByText("The archive signature is invalid.")).toBeVisible();
  await page.setViewportSize({ width: 510, height: 420 });
  await page.keyboard.press("Escape");
  expect(await requests()).toContain("cartquilt:update:close:smoke");
});
