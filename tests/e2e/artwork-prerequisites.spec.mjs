import { expect, openWorld, test } from "./fixtures.mjs";
import { artworkTile, starterLayerPixel } from "./helpers/artwork-layers.mjs";
import { sceneCellPixel, tileEdgePixel, tilePoint } from "./helpers/canvas.mjs";
import { snapshot } from "./helpers/project.mjs";
import { chooseEditingMode, showSceneInspector } from "./helpers/scene-controls.mjs";

async function openBrush(
  page,
  workspace,
  layers = [{ id: "artwork", name: "Artwork", tiles: [] }],
) {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.tileLayers = layers;
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).press("Enter");
  await chooseEditingMode(page, "Artwork", "keyboard");
  await expect(artworkTile(page, "floor")).toBeVisible();
  return page.getByLabel("Artwork canvas", { exact: true });
}

for (const [width, height] of [
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
]) {
  test(`resolve a missing brush at ${width} × ${height} @platform-parity`, async ({
    page,
    workspace,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    const canvas = await openBrush(page, workspace);
    const before = await snapshot(page);
    const palette = page.getByRole("group", { name: "Tile palette" });
    const floor = artworkTile(page, "floor");
    const save = page.getByRole("button", { name: "Save artwork" });
    const undo = page.getByRole("button", { name: /^Undo/ });
    const context = page.locator(".scene-tool-context");
    const reason = "Choose a tile to paint on Artwork";
    await expect(context).toHaveText(reason);
    await expect(context).toBeInViewport({ ratio: 1 });
    await expect(canvas).toHaveAccessibleDescription(reason);
    await showSceneInspector(page, "Details");
    await page.getByRole("button", { name: "Inspector", exact: true }).press("Enter");
    // ResizeObserver recomputes Fit after the inspector collapses. Measure the tile
    // only once the rendered zoom matches the new viewport.
    const view = await page.locator(".blockout-viewport").boundingBox();
    const { width: columns, height: rows } = before.project.scenes[0];
    const fit = Math.floor(Math.min(8, view.width / (columns * 8), view.height / (rows * 8)));
    await expect(page.locator(".scene-viewbar .zoom-level")).toHaveText(`${fit * 100}%`);
    const { x, y } = await tilePoint(page, 2, 3);
    await page.mouse.click(x, y);
    await expect(floor).toBeFocused();
    await expect(palette).toHaveAccessibleDescription("Choose a tile · Esc to return");
    await expect(floor).toHaveAttribute("aria-pressed", "false");
    await expect(undo).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(canvas).toBeFocused();
    await expect(page.locator(".scene-coordinates")).toHaveText("Tile 2, 3");
    await expect(palette).not.toHaveAttribute("aria-describedby");
    await page.keyboard.down("Enter");
    await expect(floor).toBeFocused();
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await expect(floor).toHaveAttribute("aria-pressed", "false");
    await expect(floor).toHaveCSS("outline-style", "solid");
    await expect(floor).toBeInViewport({ ratio: 1 });
    await expect(floor.locator("img")).toHaveCSS("image-rendering", "pixelated");
    await expect(undo).toBeDisabled();
    await expect(save).toBeDisabled();
    expect(await snapshot(page)).toEqual(before);
    await page.screenshot({ path: testInfo.outputPath("choose-tile.png") });
    await page.keyboard.down("Enter");
    await expect(floor).toHaveAttribute("aria-pressed", "true");
    await expect(canvas).toBeFocused();
    await expect(page.locator(".scene-coordinates")).toHaveText("Tile 2, 3");
    await expect(context).toHaveText("Brush · Freehand · Floor — Artwork");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await expect(save).toBeDisabled();
    await expect(undo).toBeDisabled();
    await page.keyboard.press("Enter");
    const pixel = await starterLayerPixel(page, "floor");
    await expect.poll(() => sceneCellPixel(page, 2, 3)).toEqual(pixel);
    await expect(save).toBeEnabled();
    await page.keyboard.press("Control+z");
    await expect(undo).toBeDisabled();
    await expect(save).toBeDisabled();
    await page.getByRole("button", { name: /^Redo/ }).click();
    await save.click();
    await expect(save).toBeDisabled();
    await expect
      .poll(async () => (await snapshot(page)).project.scenes[0].tileLayers[0].tiles)
      .toEqual([{ tile: "floor", x: 2, y: 3, width: 1, height: 1 }]);
  });
}

test("keep layer remedies distinct and preserve a filtered palette @platform-parity", async ({
  page,
  workspace,
}) => {
  const canvas = await openBrush(page, workspace, []);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const context = page.locator(".scene-tool-context");
  await expect(context).toHaveText("Add an artwork layer first.");
  await canvas.press("Enter");
  await expect(page.getByRole("button", { name: /^Undo/ })).toBeDisabled();
  await button("Add artwork layer").click();
  await button("Hide Artwork").click();
  await expect(context).toHaveText("Show the active layer.");
  await button("Show Artwork").click();
  const menu = page.getByLabel("Actions for Artwork", { exact: true });
  await menu.click();
  await button("Lock layer").click();
  await expect(context).toHaveText("Unlock the active layer.");
  await menu.click();
  await button("Unlock layer").click();
  await expect(menu).toBeFocused();
  const search = page.getByRole("searchbox", { name: "Search tiles by name or pack" });
  await search.fill("missing");
  await canvas.press("Enter");
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(canvas).toBeFocused();
  await expect(search).toHaveValue("missing");
  await search.fill("");
  const point = await tilePoint(page, 3, 4);
  const outline = [231, 251, 255, 255];
  await page.mouse.move(point.x, point.y);
  expect(await tileEdgePixel(page, 3, 4)).not.toEqual(outline);
  await page.mouse.click(point.x, point.y);
  await artworkTile(page, "rug").click();
  await expect(canvas).toBeFocused();
  await page.mouse.move(point.x, point.y);
  await expect.poll(() => tileEdgePixel(page, 3, 4)).toEqual(outline);
  await page.mouse.click(point.x, point.y);
  const pixel = await starterLayerPixel(page, "rug");
  await expect.poll(() => sceneCellPixel(page, 3, 4)).toEqual(pixel);
});
