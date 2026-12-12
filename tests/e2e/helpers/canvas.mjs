import { editingMode } from "./scene-controls.mjs";
import { chooseEditingMode, openCellInfo, setSceneReference } from "./scene-controls.mjs";
import { expect, openWorld } from "../fixtures.mjs";

export async function blockoutPixel(page, x, y) {
  return page.getByLabel("Blockout canvas").evaluate(
    (canvas, [x, y]) => {
      const plane = canvas.parentElement;
      const scroller = plane.parentElement;
      const tile = plane.offsetWidth / 20;
      return canvas
        .getContext("2d")
        .getImageData(
          x * tile + tile / 2 - scroller.scrollLeft,
          y * tile + tile / 2 - scroller.scrollTop,
          1,
          1,
        ).data[3];
    },
    [x, y],
  );
}

export async function terrainPreviewAlpha(canvas, x, y, columns = 20, rows = 14) {
  await expect(canvas).toBeVisible();
  return canvas.evaluate(
    (node, { x, y, columns, rows }) =>
      node.getContext("2d").getImageData((x * node.width) / columns, (y * node.height) / rows, 1, 1)
        .data[3],
    { x, y, columns, rows },
  );
}

export async function tilePoint(page, x, y, width = 20) {
  const plane = await page.locator(".blockout-plane").boundingBox();
  const tile = plane.width / width;
  return { x: plane.x + (x + 0.5) * tile, y: plane.y + (y + 0.5) * tile };
}

export async function sceneCellPixel(page, x, y) {
  const point = await tilePoint(page, x, y);
  return scenePixel(page, point);
}

export async function tileEdgePixel(page, x, y) {
  const bounds = await page.locator(".blockout-plane").boundingBox();
  const tile = bounds.width / 20;
  return scenePixel(page, {
    x: Math.round(bounds.x + x * tile) + 2,
    y: Math.round(bounds.y + y * tile),
  });
}

export async function scenePixel(page, point) {
  const image = await page.screenshot({
    clip: { x: Math.floor(point.x), y: Math.floor(point.y), width: 1, height: 1 },
  });
  return page.evaluate(async (data) => {
    const pixel = new Image();
    pixel.src = `data:image/png;base64,${data}`;
    await pixel.decode();
    const canvas = new OffscreenCanvas(1, 1);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(pixel, 0, 0);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
  }, image.toString("base64"));
}

export async function stroke(page, x, y, endX, endY) {
  const from = await tilePoint(page, x, y);
  const to = await tilePoint(page, endX, endY);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y);
}

export async function placeMarkerArea(page, x, y, endX = x, endY = y, columns = 20) {
  const grid = page.getByRole("button", { name: "Place marker or guide on scene grid" });
  await expect(grid).toBeVisible();
  const start = await tilePoint(page, x, y, columns);
  const end = await tilePoint(page, endX, endY, columns);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
}
export async function saveWillowBlockoutStroke(page) {
  await chooseEditingMode(page, "Blockout");
  await setSceneReference(page, "Actors", true);
  await stroke(page, 1, 1, 2, 1);
  await page.mouse.up();
  const save = page.getByRole("button", { name: "Save blockout" });
  await save.click();
  await expect(editingMode(page)).not.toHaveAccessibleDescription("Unsaved changes");
}

export async function checkToolbarEscape({ page, workspace }) {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    const cell = { x: 2, y: 2, width: 1, height: 1 };
    room.blockout = { profile: "top-down", terrain: [{ kind: "water", ...cell }] };
    room.tileLayers = [{ id: "floor", name: "Floor", tiles: [{ tile: "rug", ...cell }] }];
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const selectionOptions = button("Selection options");
  await button("Open scene").click();
  await openCellInfo(page);
  for (const [tab, tool, save] of [
    ["Blockout", "Select / move", "Save blockout"],
    ["Artwork", "Select / move", "Save artwork"],
  ]) {
    await chooseEditingMode(page, tab);
    await button(tool).click();
    await stroke(page, 2, 2, 2, 2);
    await page.mouse.up();
    const compact = await selectionOptions.isVisible();
    if (compact) await selectionOptions.press("Enter");
    await button("Copy").click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("status", { name: "Selection" })).toHaveText("Selection -");
    await page.keyboard.press("Delete");
    await expect(button(save)).toBeDisabled();
    if (compact) await selectionOptions.press("Enter");
    await expect(button("Clear")).toBeDisabled();
    await expect(button("Paste")).toBeEnabled();
    if (compact) await page.keyboard.press("Escape");
  }
}
