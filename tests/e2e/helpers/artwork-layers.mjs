import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { openWorld } from "../fixtures.mjs";
import { reopenWorld, snapshot } from "./project.mjs";
import { setSceneReference } from "./scene-controls.mjs";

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
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await artworkTile(page, tile).click();
  await artworkTile(page, tile)
    .locator("img")
    .evaluate((image) => image.decode());
}
