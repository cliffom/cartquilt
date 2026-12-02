import { expect, openWorld, test } from "./fixtures.mjs";

test.use({ browserName: "webkit" });

test("activates View labels and marker controls before dismissing outside", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  const menu = page.locator(".scene-view-menu");
  const view = menu.locator("summary");
  const actors = menu.getByRole("checkbox", { name: "Actors", exact: true });
  await view.press("Enter");
  await menu.getByText("Actors", { exact: true }).click();
  await expect(actors).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(actors).toBeHidden();
  await expect(view).toBeFocused();
  await view.press("Enter");
  await menu.getByRole("button", { name: "Add marker or guide" }).click();
  const dialog = page.getByRole("dialog", { name: "Add marker or guide" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(actors).toBeVisible();
  await page.locator(".scene-dimensions").click();
  await expect(actors).toBeHidden();
});
