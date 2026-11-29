import { expect, test } from "./fixtures.mjs";

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
]) {
  test(`opt-in workbench supports authoring at ${viewport.width}×${viewport.height}`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(`${workspace.origin}/workbench.html`);
    await expect(page.getByText("Fixture-only · no project writes")).toBeVisible();
    const canvas = page.getByLabel("Scene canvas");
    await expect(canvas).toBeVisible();
    await page.getByRole("button", { name: "Tile stone" }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await expect(
      page
        .locator("dt")
        .filter({ hasText: /^Artwork$/ })
        .locator("+ dd")
        .filter({ hasText: /^stone$/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Undo (Ctrl+Z)" }).click();
    await expect(
      page
        .locator("dt")
        .filter({ hasText: /^Artwork$/ })
        .locator("+ dd")
        .filter({ hasText: /^empty$/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Toggle collision" }).click();
    await expect(page.getByRole("button", { name: "Toggle collision" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const splitter = page.getByRole("separator", { name: "Resize left panel" });
    const previous = Number(await splitter.getAttribute("aria-valuenow"));
    await splitter.focus();
    await page.keyboard.press("ArrowRight");
    await expect(splitter).toHaveAttribute("aria-valuenow", String(previous + 12));
    await page.getByRole("button", { name: "World", exact: true }).click();
    await expect(page.getByRole("heading", { name: "World map" })).toBeVisible();
    await page
      .locator(".world-cards")
      .getByRole("button", { name: /Sluice Walk/ })
      .click();
    await expect(canvas).toBeVisible();
    await page.getByRole("button", { name: "Assets", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Asset library" })).toBeVisible();
    await page.getByRole("button", { name: "Scene", exact: true }).click();
    await page.getByRole("button", { name: "Play scene" }).click();
    await expect(page.getByRole("dialog", { name: "Playtest preview" })).toBeVisible();
    await page.getByRole("button", { name: "Back to workbench" }).click();
    await expect(canvas).toBeVisible();
  });
}
