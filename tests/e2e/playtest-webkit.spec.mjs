import { devices } from "@playwright/test";
import { expect, openWorld, test } from "./fixtures.mjs";

test.use({
  ...devices["Desktop Safari"],
  browserName: "webkit",
  viewport: { width: 1024, height: 768 },
  hasTouch: true,
});

test("one WebKit tap starts recording once and mouse and keyboard still activate the control", async ({
  page,
  workspace,
}) => {
  await page.addInitScript(() => {
    navigator.getGamepads = () => [];
  });
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).tap();
  // Keep runner delays from triggering Playtest's intentional frame-gap pause.
  const setupTime = new Date();
  await page.clock.install({ time: setupTime });
  await page.clock.pauseAt(new Date(setupTime.getTime() + 1000));
  await page.getByRole("button", { name: "Play scene", exact: true }).tap();
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const timer = dialog.getByRole("timer", { name: "Elapsed playtest time" });
  const button = (name) => dialog.getByRole("button", { name, exact: true });

  await button("Keyboard shortcuts").click();
  await button("Record").click();
  await expect(dialog.getByRole("region", { name: "Keyboard shortcuts" })).toBeHidden();
  await expect(button("Keyboard shortcuts")).toBeFocused();
  await expect(button("Record")).toBeVisible();

  await button("Record").tap();
  await expect(button("Stop recording")).toBeVisible();
  await page.clock.runFor(160);
  expect(Number(await timer.getAttribute("data-ticks"))).toBeGreaterThan(6);
  await expect(button("Stop recording")).toBeVisible();
  await expect(button("Replay")).toBeDisabled();
  await button("Stop recording").tap();
  await expect(button("Record")).toBeVisible();
  await expect(button("Replay")).toBeEnabled();

  await button("Record").click();
  await expect(button("Stop recording")).toBeVisible();
  await page.clock.runFor(160);
  expect(Number(await timer.getAttribute("data-ticks"))).toBeGreaterThan(0);
  await button("Stop recording").press("Space");
  await expect(button("Record")).toBeVisible();
  await expect(button("Replay")).toBeEnabled();
});
