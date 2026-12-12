import { historyButton } from "./helpers/history.mjs";
import {
  chooseEditingMode,
  editingMode,
  openCellInfo,
  sceneSaveState,
  setSceneReference,
} from "./helpers/scene-controls.mjs";
import { cp, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import {
  artworkTile,
  checkArtworkCanvasSelection,
  openWillowArtwork,
  selectArtworkLayer,
  starterLayerPixel,
} from "./helpers/artwork-layers.mjs";
import { sceneCellPixel, stroke, tilePoint } from "./helpers/canvas.mjs";
import { desktopSizes } from "./helpers/workbench-layout.mjs";
import { projectURL, reopenWorld, snapshot } from "./helpers/project.mjs";

test(
  "keeps paint and erase separate from explicit selection and keyboard focus",
  checkArtworkCanvasSelection,
);

test("aligns Brush size with the other tile picker fields @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await openWillowArtwork(page, "rug");
  const tiles = page.getByRole("region", { name: "Tiles", exact: true });
  const pack = tiles.getByRole("button", { name: "Pack", exact: true });
  const size = tiles.getByRole("button", { name: "Brush size", exact: true });
  for (const viewport of desktopSizes) {
    await page.setViewportSize(viewport);
    const packBox = await pack.boundingBox();
    const search = await tiles.getByRole("searchbox").boundingBox();
    const label = await tiles.getByText("Brush size", { exact: true }).boundingBox();
    const field = await size.boundingBox();
    const gap = search.y - packBox.y - packBox.height;
    expect(gap).toBe(8);
    expect(label.y - search.y - search.height).toBe(gap);
    expect(field).toMatchObject({ x: packBox.x, width: packBox.width, height: packBox.height });
    expect(label.x).toBe(packBox.x);
  }
});

test("previews a manual tile on the active layer without painting @platform-parity", async ({
  page,
  workspace,
}, info) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.actors = [];
    room.tileLayers = [
      { id: "ground", name: "Ground", tiles: [] },
      {
        id: "details",
        name: "Details",
        tiles: [{ tile: "wall", x: 3, y: 3, width: 1, height: 1 }],
      },
    ];
  });
  await openWillowArtwork(page, "rug");
  await selectArtworkLayer(page, "ground");
  await setSceneReference(page, "Blockout", false);
  const before = await snapshot(page);
  const rug = await starterLayerPixel(page, "rug");
  const cell = await tilePoint(page, 4, 3);
  const pixel = () => sceneCellPixel(page, 4, 3);
  const empty = await pixel();
  const coveringTile = await sceneCellPixel(page, 3, 3);
  expect(coveringTile).not.toEqual(rug);
  expect(empty).not.toEqual(rug);
  await page.mouse.move(cell.x, cell.y);
  await page.screenshot({ path: info.outputPath("manual-hover.png") });
  await expect.poll(pixel).toEqual(rug);
  await expect(historyButton(page, "Undo")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save artwork" })).toBeDisabled();
  await page.mouse.move(1, 1);
  await expect.poll(pixel).toEqual(empty);
  expect(await snapshot(page)).toEqual(before);
  await page.mouse.click(cell.x, cell.y);
  await expect(historyButton(page, "Undo")).toBeEnabled();
  await expect.poll(pixel).toEqual(rug);
  await page.keyboard.press("Control+z");
  await expect.poll(pixel).toEqual(empty);
  const canvas = page.getByLabel("Artwork canvas", { exact: true });
  await canvas.press("ArrowRight");
  await expect.poll(() => sceneCellPixel(page, 5, 3)).toEqual(rug);
  await canvas.press("Escape");
  await expect.poll(() => sceneCellPixel(page, 5, 3)).not.toEqual(rug);
  await expect(historyButton(page, "Undo")).toBeDisabled();
  await expect(historyButton(page, "Redo")).toBeEnabled();
  const size = page.getByRole("button", { name: "Brush size", exact: true });
  await size.press("ArrowDown");
  await page.getByRole("menuitemradio", { name: "3 × 3 tiles" }).press("Enter");
  await expect(size).toBeFocused();
  await page.mouse.move(1, 1);
  await page.mouse.move(cell.x, cell.y);
  await expect.poll(() => sceneCellPixel(page, 5, 4)).toEqual(rug);
  expect(await sceneCellPixel(page, 3, 3)).toEqual(coveringTile);
  expect(await sceneCellPixel(page, 6, 4)).not.toEqual(rug);
  await page.keyboard.press("Escape");
  await expect.poll(pixel).toEqual(empty);
  await expect(historyButton(page, "Redo")).toBeEnabled();

  // Desk shortcuts still work with the pointer over the canvas and focus in the inspector.
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(pixel).toEqual(rug);
  await page.mouse.move(1, 1);
  await page.mouse.move(cell.x, cell.y);
  await expect(size).toBeFocused();
  await expect.poll(() => sceneCellPixel(page, 5, 4)).toEqual(rug);
  await page.keyboard.press("Control+z");
  await expect(historyButton(page, "Redo")).toBeEnabled();
  await expect.poll(pixel).toEqual(empty);
});

test("paints and undoes a project tile stroke without changing saved blockout or actors", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const tiles = join(workspace.folder, "threadvale", "assets", "tiles");
  await mkdir(tiles, { recursive: true });
  await cp(
    fileURLToPath(new URL("../../web/static/starter/floor.png", import.meta.url)),
    join(tiles, "mosaic.png"),
  );

  const starting = await snapshot(page);
  const sceneURL = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
  const blockout = {
    profile: "top-down",
    terrain: [{ kind: "water", x: 1, y: 2, width: 10, height: 4 }],
    elements: [{ id: "courier-start", kind: "player-spawn", x: 1, y: 1, width: 1, height: 1 }],
  };
  const geometry = await page.request.put(`${sceneURL}blockout`, {
    data: { baseRevision: starting.revision, blockout },
  });
  await expect(geometry).toBeOK();
  const layers = [
    { id: "ground", name: "Ground", tiles: [] },
    { id: "details", name: "Details", tiles: [{ tile: "rug", x: 9, y: 6, width: 2, height: 1 }] },
  ];
  await expect(
    await page.request.put(`${sceneURL}artwork`, {
      data: { baseRevision: (await geometry.json()).revision, layers },
    }),
  ).toBeOK();
  const baseline = await snapshot(page);

  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await expect(
    page.locator(".scene-desk").getByRole("heading", { name: "Willow Bank" }),
  ).toBeFocused();
  await editingMode(page).focus();
  await chooseEditingMode(page, "Artwork", "keyboard");
  await expect(editingMode(page)).toHaveAccessibleName("Artwork");
  await setSceneReference(page, "Blockout", false);
  await selectArtworkLayer(page, "ground");
  const mosaic = artworkTile(page, "tile:mosaic.png");
  await mosaic.click();
  await expect(mosaic.locator("img")).toHaveCSS("image-rendering", "pixelated");
  const expectedTilePixel = await mosaic.locator("img").evaluate(async (image) => {
    await image.decode();
    const preview = document.createElement("canvas").getContext("2d");
    preview.drawImage(image, 0, 0);
    return Array.from(preview.getImageData(4, 4, 1, 1).data);
  });
  const canvas = page.getByLabel("Artwork canvas");
  const readStroke = () =>
    canvas.evaluate((node) => {
      const plane = node.parentElement;
      const viewport = plane.parentElement;
      const tileSize = plane.offsetWidth / 20;
      const ctx = node.getContext("2d");
      return Array.from({ length: 5 }, (_, index) =>
        Array.from(
          ctx.getImageData(
            (index + 2) * tileSize + Math.floor(tileSize / 2) - viewport.scrollLeft,
            3 * tileSize + Math.floor(tileSize / 2) - viewport.scrollTop,
            1,
            1,
          ).data,
        ),
      );
    });
  const original = await readStroke();
  const painted = Array.from({ length: 5 }, () => expectedTilePixel);
  expect(original).not.toEqual(painted);
  await stroke(page, 2, 3, 6, 3);
  await expect.poll(readStroke).toEqual(painted);
  const saveArtwork = page.getByRole("button", { name: "Save artwork" });
  await expect(saveArtwork).toBeDisabled();
  await page.mouse.up();
  await expect(saveArtwork).toBeEnabled();
  await canvas.press("Control+z");
  await expect.poll(readStroke).toEqual(original);
  await expect(saveArtwork).toBeDisabled();
  expect(await snapshot(page)).toEqual(baseline);

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(canvas).toBeInViewport();
  const start = await tilePoint(page, 2, 3);
  const end = await tilePoint(page, 6, 3);
  await page.mouse.click(start.x, start.y);
  await page.mouse.move(end.x, end.y);
  const anchorOnly = await readStroke();
  expect(anchorOnly).not.toEqual(painted);
  await page.keyboard.down("Shift");
  await expect
    .poll(async () => (await readStroke())[2][3])
    .toBeCloseTo(expectedTilePixel[3] * 0.4, 0);
  await page.keyboard.up("Shift");
  await expect.poll(readStroke).toEqual(anchorOnly);
  await page.keyboard.down("Shift");
  await page.mouse.click(end.x, end.y);
  await page.keyboard.up("Shift");
  await expect.poll(readStroke).toEqual(painted);
  await saveArtwork.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const saved = await snapshot(page);
  const willow = saved.project.scenes.find(({ id }) => id === "willow-bank");
  const before = baseline.project.scenes.find(({ id }) => id === "willow-bank");
  expect(willow.tileLayers).toEqual([
    { ...layers[0], tiles: [{ tile: "tile:mosaic.png", x: 2, y: 3, width: 5, height: 1 }] },
    layers[1],
  ]);
  expect(willow.blockout).toEqual(before.blockout);
  expect(willow.actors).toEqual(before.actors);
  expect(willow.actors.map(({ id }) => id)).toEqual(["courier"]);

  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await chooseEditingMode(page, "Artwork");
  await setSceneReference(page, "Blockout", false);
  await expect.poll(readStroke).toEqual(painted);
  await expect(saveArtwork).toBeDisabled();
  expect(await snapshot(page)).toEqual(saved);
});

test("samples and erases only the active artwork layer across undo, redo, and reopening", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
  const geometry = await page.request.put(`${endpoint}blockout`, {
    data: {
      baseRevision: (await snapshot(page)).revision,
      blockout: {
        profile: "top-down",
        terrain: [{ kind: "blocked", x: 7, y: 5, width: 3, height: 2 }],
        elements: [{ id: "player-start", kind: "player-spawn", x: 1, y: 2, width: 1, height: 1 }],
      },
    },
  });
  await expect(geometry).toBeOK();
  const ground = {
    id: "ground",
    name: "Ground",
    tiles: [{ tile: "floor", x: 1, y: 3, width: 8, height: 1 }],
  };
  const upper = {
    id: "walls",
    name: "Walls",
    tiles: [{ tile: "wall", x: 2, y: 3, width: 6, height: 1 }],
  };
  await expect(
    await page.request.put(`${endpoint}artwork`, {
      data: { baseRevision: (await geometry.json()).revision, layers: [ground, upper] },
    }),
  ).toBeOK();
  const starting = await snapshot(page);
  const original = starting.project.scenes[0];
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  const canvas = page.getByLabel("Artwork canvas");
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  const sample = page.getByRole("button", { name: "Eyedropper", exact: true });
  const erase = page.getByRole("button", { name: "Eraser", exact: true });
  const brush = page.getByRole("button", { name: "Brush", exact: true });
  const clickCell = async (x) => {
    const point = await tilePoint(page, x, 3);
    await page.mouse.click(point.x, point.y);
  };
  const rowPixels = () =>
    canvas.evaluate((node) => {
      const plane = node.parentElement;
      const viewport = plane.parentElement;
      const size = plane.offsetWidth / 20;
      const ctx = node.getContext("2d");
      return Array.from({ length: 8 }, (_, index) =>
        Array.from(
          ctx.getImageData(
            (index + 1.5) * size - viewport.scrollLeft,
            3.5 * size - viewport.scrollTop,
            1,
            1,
          ).data,
        ),
      );
    });

  await selectArtworkLayer(page, "ground");
  await clickCell(2);
  await canvas.press("i");
  await expect(sample).toHaveAttribute("aria-pressed", "true");
  await canvas.press("Enter");
  await expect(artworkTile(page, "floor")).toHaveAttribute("aria-pressed", "true");
  const floor = await starterLayerPixel(page, "floor");
  await expect(brush).toHaveAttribute("aria-pressed", "true");
  await expect(saveArtwork).toBeDisabled();

  await selectArtworkLayer(page, "walls");
  await sample.click();
  await clickCell(1);
  await expect(page.getByText("There’s no tile on the active layer at this cell.")).toBeVisible();
  await expect(sample).toHaveAttribute("aria-pressed", "true");
  await expect(artworkTile(page, "floor")).toHaveAttribute("aria-pressed", "true");
  await clickCell(2);
  await expect(artworkTile(page, "wall")).toHaveAttribute("aria-pressed", "true");
  const wall = await starterLayerPixel(page, "wall");
  expect(floor).not.toEqual(wall);
  const originalPixels = [floor, wall, wall, wall, wall, wall, wall, floor];
  const erasedPixels = [floor, wall, floor, floor, floor, floor, wall, floor];
  await expect.poll(rowPixels).toEqual(originalPixels);
  await clickCell(1);
  await expect.poll(rowPixels).toEqual([wall, ...originalPixels.slice(1)]);
  await canvas.press("Control+z");
  await expect(saveArtwork).toBeDisabled();

  await canvas.press("e");
  await expect(erase).toHaveAttribute("aria-pressed", "true");
  await clickCell(1);
  const lineEnd = await tilePoint(page, 6, 3);
  await page.mouse.move(lineEnd.x, lineEnd.y);
  await page.keyboard.down("Shift");
  await expect.poll(rowPixels).not.toEqual(originalPixels);
  const preview = await rowPixels();
  expect(preview[0]).toEqual(floor);
  expect(preview[5]).not.toEqual(wall);
  expect(preview[5]).not.toEqual(floor);
  expect(preview[6]).toEqual(wall);
  await expect(saveArtwork).toBeDisabled();
  await page.keyboard.up("Shift");
  await expect.poll(rowPixels).toEqual(originalPixels);
  await page.keyboard.down("Shift");
  await clickCell(6);
  await page.keyboard.up("Shift");
  await expect.poll(rowPixels).toEqual([floor, floor, floor, floor, floor, floor, wall, floor]);
  await canvas.press("Control+z");
  await expect.poll(rowPixels).toEqual(originalPixels);
  await expect(saveArtwork).toBeDisabled();
  await stroke(page, 3, 3, 6, 3);
  await expect.poll(rowPixels).toEqual(erasedPixels);
  await expect(saveArtwork).toBeDisabled();
  await page.mouse.up();
  await expect(saveArtwork).toBeEnabled();
  await canvas.press("Control+z");
  await expect.poll(rowPixels).toEqual(originalPixels);
  await expect(saveArtwork).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await expect.poll(rowPixels).toEqual(erasedPixels);
  expect(await snapshot(page)).toEqual(starting);
  await saveArtwork.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");

  await reopenWorld(page);
  await openWillowArtwork(page, "wall");
  await expect.poll(rowPixels).toEqual(erasedPixels);
  const reopened = (await snapshot(page)).project.scenes[0];
  expect(reopened.tileLayers).toEqual([
    original.tileLayers[0],
    {
      ...original.tileLayers[1],
      tiles: [
        { tile: "wall", x: 2, y: 3, width: 1, height: 1 },
        { tile: "wall", x: 7, y: 3, width: 1, height: 1 },
      ],
    },
  ]);
  expect(reopened.blockout).toEqual(original.blockout);
  expect(reopened.actors).toEqual(original.actors);

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(sample).toBeVisible();
  expect(
    await sample.evaluate((button) => {
      const bounds = button.getBoundingClientRect();
      const pane = button.closest(".scene-desk").getBoundingClientRect();
      return bounds.left >= pane.left && bounds.right <= pane.right;
    }),
  ).toBe(true);
});

test("moves selected tiles across their source and protects unrelated artwork on the same layer", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
  const geometry = await page.request.put(`${endpoint}blockout`, {
    data: {
      baseRevision: (await snapshot(page)).revision,
      blockout: {
        profile: "top-down",
        terrain: [{ kind: "blocked", x: 7, y: 5, width: 3, height: 2 }],
        elements: [{ id: "player-start", kind: "player-spawn", x: 1, y: 2, width: 1, height: 1 }],
      },
    },
  });
  await expect(geometry).toBeOK();
  const cell = (tile, x) => ({ tile, x, y: 3, width: 1, height: 1 });
  const ground = { id: "ground", name: "Ground", tiles: [{ ...cell("floor", 2), width: 4 }] };
  const details = {
    id: "details",
    name: "Details",
    tiles: [cell("wall", 2), cell("rug", 3), cell("doorway", 5)],
  };
  await expect(
    await page.request.put(`${endpoint}artwork`, {
      data: { baseRevision: (await geometry.json()).revision, layers: [ground, details] },
    }),
  ).toBeOK();
  const starting = await snapshot(page);
  const original = starting.project.scenes[0];
  await reopenWorld(page);
  await openWillowArtwork(page, "wall");
  await selectArtworkLayer(page, "details");
  const canvas = page.getByLabel("Artwork canvas");
  const undo = historyButton(page, "Undo");
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  const tool = page.getByRole("button", { name: "Select / move", exact: true });
  const pixels = await page.evaluate(async () => {
    const ctx = document.createElement("canvas").getContext("2d");
    const colors = [];
    for (const tile of ["floor", "wall", "rug", "doorway"]) {
      const image = new Image();
      image.src = `/starter/${tile}.png`;
      await image.decode();
      ctx.clearRect(0, 0, 8, 8);
      ctx.drawImage(image, 0, 0);
      colors.push(Array.from(ctx.getImageData(4, 4, 1, 1).data));
    }
    return colors;
  });
  const [floor, wall, rug, doorway] = pixels;
  expect(new Set(pixels.map((pixel) => pixel.join(","))).size).toBe(4);
  const before = [wall, rug, floor, doorway];
  const moved = [floor, wall, rug, doorway];
  const readRowAt = (y) =>
    canvas.evaluate((node, row) => {
      const plane = node.parentElement;
      const viewport = plane.parentElement;
      const size = plane.offsetWidth / 20;
      const ctx = node.getContext("2d");
      return Array.from({ length: 4 }, (_, index) =>
        Array.from(
          ctx.getImageData(
            (index + 2.5) * size - viewport.scrollLeft,
            (row + 0.5) * size - viewport.scrollTop,
            1,
            1,
          ).data,
        ),
      );
    }, y);
  const readRow = () => readRowAt(3);
  await expect.poll(readRow).toEqual(before);
  await tool.click();
  await expect(tool).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".scene-artwork-action")).toHaveCount(0);
  await stroke(page, 2, 3, 3, 3);
  await page.mouse.up();
  await expect(canvas).toHaveCSS("cursor", "grab");
  await expect(undo).toBeDisabled();

  await page.getByRole("button", { name: "World map", exact: true }).click();
  await openWillowArtwork(page, "wall");
  await tool.click();
  await openCellInfo(page);

  const info = page.getByRole("region", { name: "Cell info" });
  const moveFeedback = page.getByText(
    "The destination overlaps another tile region on this layer.",
    {
      exact: true,
    },
  );
  await stroke(page, 2, 3, 4, 3);
  await expect(canvas).toHaveCSS("cursor", "grabbing");
  await expect(info.getByText("Floor · Ground", { exact: true })).toBeVisible();
  await page.mouse.up();
  await expect(canvas).toHaveCSS("cursor", "crosshair");
  await expect(moveFeedback).toBeVisible();
  await expect.poll(readRow).toEqual(before);
  await expect(undo).toBeDisabled();
  await expect(saveArtwork).toBeDisabled();

  await stroke(page, 2, 3, 3, 3);
  await expect.poll(readRow).toEqual(moved);
  await expect(info.getByText("Floor · Ground, Wall · Details", { exact: true })).toBeVisible();
  await expect(undo).toBeDisabled();
  await page.mouse.up();
  await expect(undo).toBeEnabled();
  await expect(moveFeedback).toBeHidden();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await canvas.press("Control+z");
  await expect.poll(readRow).toEqual(before);
  await expect(undo).toBeDisabled();
  await expect(saveArtwork).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await expect.poll(readRow).toEqual(moved);
  expect(await snapshot(page)).toEqual(starting);
  await saveArtwork.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");

  await reopenWorld(page);
  await openWillowArtwork(page, "wall");
  await expect.poll(readRow).toEqual(moved);
  const reopened = (await snapshot(page)).project.scenes[0];
  expect(reopened.tileLayers).toEqual([
    original.tileLayers[0],
    { ...original.tileLayers[1], tiles: [cell("wall", 3), cell("rug", 4), cell("doorway", 5)] },
  ]);
  expect(reopened.blockout).toEqual(original.blockout);
  expect(reopened.actors).toEqual(original.actors);

  await canvas.press("v");
  await expect(tool).toHaveAttribute("aria-pressed", "true");
  const start = await tilePoint(page, 3, 3);
  await page.mouse.click(start.x, start.y);
  await expect(canvas).toBeFocused();
  await canvas.press("Enter");
  await canvas.press("ArrowRight");
  await canvas.press("Enter");
  await canvas.press("Shift+ArrowLeft");
  await expect.poll(readRow).toEqual(before);
  await canvas.press("Control+z");
  await expect.poll(readRow).toEqual(moved);
  await expect(saveArtwork).toBeDisabled();

  // The selection must follow Undo back to the two tiles on columns 3 and 4.
  await canvas.press("Shift+ArrowDown");
  await expect.poll(readRow).toEqual([floor, floor, floor, doorway]);
  await expect.poll(async () => (await readRowAt(4)).slice(1, 3)).toEqual([wall, rug]);
  await canvas.press("Control+z");
  await expect.poll(readRow).toEqual(moved);
  await canvas.press("Control+Shift+z");
  await expect.poll(readRow).toEqual([floor, floor, floor, doorway]);
  // Redo must move the selection down again too, so both tiles can return together.
  await canvas.press("Shift+ArrowUp");
  await expect.poll(readRow).toEqual(moved);
  await expect(saveArtwork).toBeDisabled();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(tool).toBeVisible();
  expect(
    await tool.evaluate(
      (button) =>
        button.getBoundingClientRect().right <=
        button.closest(".scene-desk").getBoundingClientRect().right,
    ),
  ).toBe(true);
});
