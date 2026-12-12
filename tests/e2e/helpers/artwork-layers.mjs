import { scenePixel, tilePoint } from "./canvas.mjs";
import { chooseEditingMode, setSceneReference } from "./scene-controls.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, openWorld } from "../fixtures.mjs";
import { reopenWorld, snapshot } from "./project.mjs";

export async function seedArtworkLayerControls(page, workspace, layers) {
  await openWorld(page, workspace);
  const manifestPath = join(workspace.folder, "threadvale", "project.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const willow = manifest.scenes.find(({ id }) => id === "willow-bank");
  willow.blockout = {
    profile: "top-down",
    terrain: [{ kind: "blocked", x: 2, y: 2, width: 1, height: 1 }],
    elements: [],
  };
  willow.tileLayers = layers;
  await writeFile(manifestPath, JSON.stringify(manifest));
  await reopenWorld(page);
  await openWillowArtwork(page, "wall");
  await setSceneReference(page, "Blockout", false);
  return snapshot(page);
}

export function artworkLayerPixel(page) {
  return page.getByLabel("Artwork canvas").evaluate((canvas) => {
    const plane = canvas.parentElement;
    const viewport = plane.parentElement;
    const tileSize = plane.offsetWidth / 20;
    const { data } = canvas
      .getContext("2d")
      .getImageData(
        2.5 * tileSize - viewport.scrollLeft,
        2.5 * tileSize - viewport.scrollTop,
        1,
        1,
      );
    return Array.from(data);
  });
}

export function starterLayerPixel(page, tile) {
  return page.evaluate(async (id) => {
    const image = new Image();
    image.src = `/starter/${id}.png`;
    await image.decode();
    const context = document.createElement("canvas").getContext("2d");
    context.drawImage(image, 0, 0);
    return Array.from(context.getImageData(4, 4, 1, 1).data);
  }, tile);
}

export function artworkTile(page, id) {
  return page.getByRole("group", { name: "Tile palette" }).locator(`button[data-tile-id="${id}"]`);
}

export function artworkStack(page) {
  return page.getByRole("region", { name: "Layers", exact: true });
}

export function artworkLayerRow(page, id) {
  return artworkStack(page).locator(`[data-layer-id="${id}"]`);
}

export function activeArtworkLayer(page) {
  return artworkStack(page).locator(
    '[data-layer-id]:has(.artwork-layer-select[aria-pressed="true"])',
  );
}

export function selectArtworkLayer(page, id) {
  return artworkLayerRow(page, id)
    .getByRole("button", { name: /^Select layer / })
    .click();
}

export function artworkLayerMenu(page, id) {
  return artworkLayerRow(page, id).getByLabel(/^Actions for /);
}

export async function openWillowArtwork(page, tile) {
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  await artworkTile(page, tile).click();
  await artworkTile(page, tile)
    .locator("img")
    .evaluate((image) => image.decode());
}

export async function checkArtworkCanvasSelection({ page, workspace }) {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.tileLayers = [{ id: "floor", name: "Floor", tiles: [] }];
  });
  await openWillowArtwork(page, "floor");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const expectCopyEnabled = async (enabled) => {
    await button("Selection options").press("Enter");
    await expect(button("Copy")).toBeEnabled({ enabled });
    await page.keyboard.press("Escape");
    await expect(button("Selection options")).toBeFocused();
  };
  const canvas = page.getByLabel("Artwork canvas");
  const outline = page.locator(".scene-cell-outline");
  const heading = page.locator(".scene-desk h2");
  const cell = await tilePoint(page, 4, 3);
  const next = await tilePoint(page, 5, 3);
  const left = { x: Math.round(cell.x - (next.x - cell.x) / 2) + 1, y: cell.y };
  const edge = { x: left.x - 1, y: left.y };
  const selectionColor = [246, 230, 160, 255];

  await page.mouse.click(cell.x, cell.y);
  await heading.hover();
  await expect(outline).toHaveCount(0);
  await expectCopyEnabled(false);
  expect(await scenePixel(page, edge)).not.toEqual(selectionColor);

  await button("Select / move").click();
  await page.mouse.click(cell.x, cell.y);
  await heading.hover();
  await expectCopyEnabled(true);
  await expect.poll(() => scenePixel(page, left)).toEqual(selectionColor);

  await canvas.press("ArrowRight");
  await expect(canvas).toBeFocused();
  await expect(outline).toHaveCSS("border-top-style", "dashed");
  const focus = await outline.boundingBox();
  expect(focus.x + focus.width / 2).toBeCloseTo(next.x, 0);
  await expectCopyEnabled(true);
  await canvas.focus();
  await page.keyboard.press("Tab");
  await expect(canvas).not.toBeFocused();
  await expect(outline).toHaveCount(0);
  await expectCopyEnabled(true);
  await canvas.press("Escape");
  await expectCopyEnabled(false);

  await button("Eraser").click();
  await page.mouse.click(cell.x, cell.y);
  await heading.hover();
  await expect(outline).toHaveCount(0);
  await expectCopyEnabled(false);
  expect(await scenePixel(page, edge)).not.toEqual(selectionColor);
  await expect(button("Save artwork")).toBeDisabled();
}
