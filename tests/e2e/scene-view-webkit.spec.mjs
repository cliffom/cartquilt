import { chooseCollisionBrush } from "./helpers/scene-controls.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { tilePoint } from "./helpers/canvas.mjs";

test.use({ browserName: "webkit" });

test("applies the chosen collision brush on the first canvas click", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const brushes = page.getByRole("button", { name: "Collision override" });
  const readout = page.getByLabel("Cell collision", { exact: true });
  const info = page.getByRole("region", { name: "Cell info" });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const tile = await tilePoint(page, 4, 7);
  for (const [kind, name] of [
    ["open", "Force open"],
    ["blocked", "Force blocked"],
    ["clear", "Clear override"],
  ]) {
    await chooseCollisionBrush(page, name);
    await page.mouse.move(tile.x, tile.y);
    if (kind === "open") {
      await expect(info.getByText("None", { exact: true })).toBeVisible();
      await expect(readout).toHaveText("Open");
    }
    await page.mouse.click(tile.x, tile.y);
    await expect(info.locator(".scene-coordinates")).toHaveText("Tile 4, 7");
    await expect(info.locator("dt").filter({ hasText: /^(Collision|Override)$/ })).toHaveText([
      "Collision",
      "Override",
    ]);
    await expect(readout).toHaveText(kind === "blocked" ? "Blocked" : "Open");
    if (kind === "clear") {
      await expect(info.getByText("None", { exact: true })).toBeVisible();
    } else await expect(info.getByText(name, { exact: true })).toBeVisible();
    await expect(brushes.locator(".override-tile")).toHaveAttribute("data-brush", kind);
  }
  for (let i = 0; i < 3; i++) await undo.click();
  await expect(undo).toBeDisabled();

  await brushes.press("ArrowDown");
  const clear = page.getByRole("menuitemradio", { name: "Clear override" });
  await expect(clear).toBeFocused();
  await clear.press("Home");
  const open = page.getByRole("menuitemradio", { name: "Force open" });
  await expect(open).toBeFocused();
  await open.press("Enter");
  await expect(brushes).toBeFocused();
  await page.mouse.click(tile.x, tile.y);
  await expect(info.getByText("Force open", { exact: true })).toBeVisible();
});

test("activates View labels and marker controls before dismissing outside", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  const shortcut = "Arrow keys select a tile. Enter applies the brush.";
  await expect(page.getByText(shortcut, { exact: true })).toBeHidden();
  await expect(page.getByLabel("Blockout canvas", { exact: true })).toHaveAccessibleDescription(
    shortcut,
  );
  const menu = page.locator(".scene-view-menu");
  const view = menu.locator("summary");
  const actors = menu.getByRole("button", { name: "Actors reference", exact: true });
  await view.press("Enter");
  await expect(actors.locator(".lucide-eye-off")).toBeVisible();
  await menu.getByText("Actors", { exact: true }).click();
  await expect(actors.locator(".lucide-eye")).toBeVisible();
  await expect(actors).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(actors).toBeHidden();
  await expect(view).toBeFocused();
  await view.press("Enter");
  await expect(menu.getByRole("button", { name: "Add marker or guide" })).toHaveCount(0);
  const add = page
    .getByRole("complementary", { name: "Scene inspector" })
    .getByRole("button", { name: "Add marker or guide" });
  await expect(add).toBeInViewport();
  await add.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Add marker or guide" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
  await expect(actors).toBeHidden();
});
