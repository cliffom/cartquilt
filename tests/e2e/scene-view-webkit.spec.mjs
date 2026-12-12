import { historyButton } from "./helpers/history.mjs";
import { checkArtworkCanvasSelection } from "./helpers/artwork-layers.mjs";
import { openCellInfo, chooseCollisionBrush } from "./helpers/scene-controls.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { checkToolbarEscape, tilePoint } from "./helpers/canvas.mjs";

test.use({ browserName: "webkit" });

test(
  "keeps paint and erase separate from explicit selection and keyboard focus",
  checkArtworkCanvasSelection,
);

test("Escape after clicking Copy clears the selection in both tabs", checkToolbarEscape);

test("applies the chosen collision brush on the first canvas click", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await openCellInfo(page);
  const brushes = page.getByRole("button", { name: "Collision override", exact: true });
  const readout = page.getByLabel("Cell collision", { exact: true });
  const info = page.getByRole("region", { name: "Cell info" });
  await page.getByText("Collision override", { exact: true }).click();
  await expect(brushes).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("menu", { name: "Collision override brushes" })).toBeHidden();
  const undo = historyButton(page, "Undo");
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

  await brushes.click();
  const menu = page.getByRole("menu", { name: "Collision override brushes" });
  await expect(menu).toBeVisible();
  const next = await tilePoint(page, 5, 7);
  await page.mouse.click(next.x, next.y);
  await expect(menu).toBeHidden();
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile 5, 7");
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
  const shortcut =
    "Arrow keys move the canvas cursor. Enter applies the brush. Shift-click or Shift+Enter paints a line from the last tile.";
  await expect(page.getByText(shortcut, { exact: true })).toBeHidden();
  await expect(page.getByLabel("Blockout canvas", { exact: true })).toHaveAccessibleDescription(
    shortcut,
  );
  const menu = page.locator(".scene-view-menu");
  const view = menu.locator("summary");
  const actors = menu.getByRole("button", { name: "Actors reference", exact: true });
  await view.press("Enter");
  const grid = menu.getByRole("button", { name: "Tile grid", exact: true });
  await expect(menu.getByRole("button", { name: /Hand pan/ })).toHaveCount(0);
  await expect(grid.locator(".lucide-eye")).toBeVisible();
  const gridLabel = await grid.locator("span").boundingBox();
  for (const label of ["Actors", "Artwork", "Collision overlay"]) {
    expect((await menu.getByText(label, { exact: true }).boundingBox()).x).toBe(gridLabel.x);
  }
  await grid.press("Enter");
  await expect(grid).toHaveAttribute("aria-pressed", "false");
  await expect(grid.locator(".lucide-eye-off")).toBeVisible();
  await grid.click();
  await expect(grid.locator(".lucide-eye")).toBeVisible();
  const collision = menu.getByRole("button", { name: "Collision overlay", exact: true });
  const layer = page.locator(".scene-collision-layer");
  await expect(collision.locator(".lucide-eye-off")).toBeVisible();
  await collision.click();
  await expect(collision.locator(".lucide-eye")).toBeVisible();
  await expect(layer).toBeVisible();
  await collision.press("Enter");
  await expect(layer).toBeHidden();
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
  const picker = page.getByRole("button", { name: "Place marker or guide on scene grid" });
  await expect(picker).toBeFocused();
  await picker.press("Escape");
  await expect(add).toBeFocused();
  await add.press("Enter");
  await picker.press("ArrowRight");
  await picker.press("Shift+ArrowDown");
  await picker.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Add marker or guide" });
  await expect(dialog.getByLabel("Marker or guide type")).toHaveValue("section");
  await expect(dialog.getByText("1 × 2 tiles at (1, 0)")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
  await expect(actors).toBeHidden();
});

test("keeps the terrain palette aligned when the inspector starts scrolling", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1200, height: 1300 });
  await openWorld(page, workspace);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await button("Marquee").click();
  const inspector = page.getByRole("complementary", { name: "Scene inspector" });
  const overflows = () => inspector.evaluate((node) => node.scrollHeight > node.clientHeight);
  await expect.poll(overflows).toBe(false);
  await expect(inspector).toHaveCSS("overflow-y", "auto");
  const palette = inspector.getByRole("group", { name: "Terrain palette" });
  const bounds = await palette.boundingBox();
  // The collapsed sections now fit at 550px. Exercise real overflow with the
  // readout expanded and verify that opening it also leaves the palette fixed.
  await openCellInfo(page);
  await expect.poll(overflows).toBe(false);
  expect(await palette.boundingBox()).toEqual(bounds);
  await page.setViewportSize({ width: 1200, height: 550 });
  await expect.poll(overflows).toBe(true);
  await expect(inspector).toHaveCSS("scrollbar-gutter", "stable");
  expect(await palette.boundingBox()).toEqual(bounds);
  const help = button("Terrain help");
  await help.press("Enter");
  const note = inspector.getByRole("note");
  await expect(note).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("terrain-help.png") });
  await page.keyboard.press("Escape");
  await expect(note).toBeHidden();
  await expect(help).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath("area-toolbar.png") });
});

test("toggles anchored GBC diagnostics from the GBC button with the viewport hidden", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const menu = page.locator(".scene-view-menu");
  const chevron = page.getByRole("button", { name: "GBC diagnostics", exact: true });
  const dialog = page.getByRole("dialog", { name: "GBC diagnostics" });
  await menu.locator("summary").click();
  const labels = menu.getByRole("button");
  await expect(labels.nth(1)).toHaveAccessibleName("Collision overlay");
  await expect(labels.nth(2)).toHaveAccessibleName("GBC viewport");
  await expect(labels.nth(2).locator(".lucide-eye-off")).toBeVisible();
  await chevron.click();
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await expect(menu).not.toHaveAttribute("open");
  await expect(dialog.getByRole("heading", { name: "Estimated sprite usage" })).toBeVisible();
  await expect(page.locator(".scene-gbc-frame")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(chevron).toBeFocused();
  await chevron.press("Enter");
  await dialog.getByRole("button", { name: "Close GBC diagnostics" }).press("Enter");
  await expect(dialog).toBeHidden();
  await expect(chevron).toBeFocused();
  await chevron.click();
  // Exercise dismissal without relying on the host WebView's native light dismiss.
  await dialog.evaluate((element) => element.setAttribute("closedby", "closerequest"));
  await dialog.getByRole("heading", { name: "Estimated sprite usage" }).click();
  await expect(dialog).toBeVisible();
  const trigger = await page.locator(".scene-gbc-trigger").boundingBox();
  const bounds = await dialog.boundingBox();
  expect(bounds.y + bounds.height).toBeCloseTo(trigger.y - 6, 0);
  await page.mouse.click(trigger.x + trigger.width / 2, trigger.y + trigger.height / 2);
  await expect(dialog).toBeHidden();
  await expect(chevron).toBeFocused();
  await expect(menu).not.toHaveAttribute("open");

  await chevron.click();
  await expect(dialog).toBeVisible();
  const summary = menu.locator("summary");
  const view = await summary.boundingBox();
  await page.mouse.click(view.x + view.width / 2, view.y + view.height / 2);
  await expect(dialog).toBeHidden();
  await expect(summary).toBeFocused();
  const grid = menu.getByRole("button", { name: "Tile grid" });
  await expect(grid).toBeVisible();
  await grid.press("Escape");
  await expect(summary).toBeFocused();
});
