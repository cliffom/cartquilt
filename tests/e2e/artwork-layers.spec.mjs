import { expect, openWorld, test } from "./fixtures.mjs";
import {
  activeArtworkLayer,
  artworkLayerMenu,
  artworkLayerPixel,
  artworkLayerRow,
  artworkStack,
  openWillowArtwork,
  seedArtworkLayerControls,
  selectArtworkLayer,
  starterLayerPixel,
} from "./helpers/artwork-layers.mjs";
import { sceneCellPixel, stroke } from "./helpers/canvas.mjs";
import { confirmAction } from "./helpers/dialogs.mjs";
import { projectURL, reopenWorld, snapshot } from "./helpers/project.mjs";
import { setSceneReference } from "./helpers/scene-controls.mjs";

test("protects an unfinished layer rename on refresh in a clean scene", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, (project) => {
    project.scenes[0].tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  const saved = await snapshot(page);
  const menu = artworkLayerMenu(page, "ground");
  await menu.press("Enter");
  await artworkLayerRow(page, "ground")
    .getByRole("button", { name: "Rename layer" })
    .press("Enter");
  const rename = page.getByRole("dialog", { name: "Rename layer" });
  const field = rename.getByRole("textbox", { name: "Layer name" });
  const canUnload = () =>
    page.evaluate(() => window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
  expect(await canUnload()).toBe(true);
  await field.fill("Meadow");
  const prompt = page.waitForEvent("dialog", { timeout: 5000 });
  await page.evaluate(() => window.setTimeout(() => location.reload(), 0));
  const warning = await prompt;
  expect(warning.type()).toBe("beforeunload");
  await warning.dismiss();
  await expect(field).toHaveValue("Meadow");
  expect(await snapshot(page)).toEqual(saved);
  await field.fill("Ground");
  expect(await canUnload()).toBe(true);
  await field.fill("Meadow");
  await field.press("Escape");
  await expect(rename).toBeHidden();
  await expect(menu).toBeFocused();
  expect(await canUnload()).toBe(true);
  expect(await snapshot(page)).toEqual(saved);
});

test("builds and reopens an Artwork stack from the empty Layers state", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const initial = await snapshot(page);
  const original = initial.project.scenes.find(({ name }) => name === "Sluice Walk");
  expect(original.blockout.terrain.length).toBeGreaterThan(0);
  expect(original.tileLayers ?? []).toEqual([]);
  const open = page.getByRole("button", { name: "Open scene", exact: true });
  await open.click();
  const editingTarget = page.getByRole("group", { name: "Editing target" });
  const artwork = editingTarget.getByRole("button", { name: "Artwork", exact: true });
  await artwork.click();
  await setSceneReference(page, "Blockout", false);
  const stack = artworkStack(page);
  const add = stack.getByRole("button", { name: "Add artwork layer", exact: true });
  await expect(
    page.getByRole("button", { name: "Eyedropper", exact: true }),
  ).toHaveAccessibleDescription("Add an artwork layer first.");
  await expect(stack.getByRole("button")).toHaveCount(1);
  await expect(add).toHaveCSS("background-color", "rgb(196, 223, 160)");
  await expect(page.getByText("Add a layer", { exact: true })).toHaveCount(0);
  const keyboardHelp = page.getByText(
    "Arrow keys select a tile. Enter applies the brush. Shift-click or Shift+Enter paints a line from the last tile.",
    {
      exact: true,
    },
  );
  await expect(keyboardHelp).toHaveCount(0);
  const tiles = page.getByRole("region", { name: "Tiles", exact: true });
  const floor = tiles.getByRole("button", { name: "Use tile Floor (floor)", exact: true });
  const rug = tiles.getByRole("button", { name: "Use tile Rug (rug)", exact: true });
  await expect(floor).toBeVisible();
  await expect(tiles.getByRole("button", { name: "Import PNG artwork" })).toBeVisible();
  const canvas = page.getByLabel("Artwork canvas", { exact: true });
  const beforePaint = await sceneCellPixel(page, 10, 4);
  await page.screenshot({ path: testInfo.outputPath("artwork-empty-layers-1440x900.png") });

  await add.press("Enter");
  const active = activeArtworkLayer(page);
  const lowerId = await active.getAttribute("data-layer-id");
  await expect(
    active.getByRole("button", { name: "Select layer Artwork", exact: true }),
  ).toBeFocused();
  await expect(add).toHaveText("");
  await expect(keyboardHelp).toHaveCount(0);
  await floor.press("Enter");
  await expect(floor).toHaveAttribute("aria-pressed", "true");
  await expect(keyboardHelp).toBeHidden();
  await expect(canvas).toHaveAccessibleDescription(
    "Arrow keys select a tile. Enter applies the brush. Shift-click or Shift+Enter paints a line from the last tile.",
  );
  await expect(page.getByText("Unsaved artwork", { exact: true })).toHaveCount(0);
  const bounds = await canvas.boundingBox();
  for (const y of [3, 4, 5, 6]) {
    await stroke(page, 8, y, 14, y);
    await page.mouse.up();
  }
  const floorPixel = await starterLayerPixel(page, "floor");
  const rugPixel = await starterLayerPixel(page, "rug");
  expect(floorPixel).not.toEqual(beforePaint);
  expect(floorPixel).not.toEqual(rugPixel);
  await expect.poll(() => sceneCellPixel(page, 10, 4)).toEqual(floorPixel);

  await add.click();
  const upperId = await active.getAttribute("data-layer-id");
  expect(upperId).not.toBe(lowerId);
  const upper = artworkLayerRow(page, upperId);
  await expect(upper.locator(".artwork-layer-select")).toBeFocused();
  const tool = (name) =>
    page.getByRole("group", { name: "Canvas tools" }).getByRole("button", { name, exact: true });
  await tool("Eraser").press("Enter");
  await expect(tool("Eraser")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".scene-artwork-action")).toHaveCount(0);
  await canvas.press("r");
  await expect(canvas).toHaveAccessibleDescription(/Erase tiles\. Use arrows and Enter twice/);
  await expect(page.locator(".scene-artwork-action")).toHaveCount(0);
  await rug.hover();
  await expect(tiles.locator(".artwork-tile-name")).toHaveText("Rug");
  await rug.press("Enter");
  await expect(tool("Brush")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".scene-artwork-action")).toHaveCount(0);
  await expect(rug).toHaveAttribute("aria-pressed", "true");
  await expect(
    active.getByRole("button", { name: "Select layer Artwork 2", exact: true }),
  ).toBeVisible();
  expect(await canvas.boundingBox()).toEqual(bounds);
  await stroke(page, 10, 4, 12, 4);
  await page.mouse.up();
  const inspectStroke = async (pixel) => {
    for (const x of [10, 11, 12]) {
      await expect.poll(() => sceneCellPixel(page, x, 4)).toEqual(pixel);
    }
  };
  await inspectStroke(rugPixel);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await inspectStroke(floorPixel);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await inspectStroke(rugPixel);
  await page.screenshot({ path: testInfo.outputPath("artwork-painted-layers-1440x900.png") });

  await selectArtworkLayer(page, lowerId);
  await upper.getByRole("button", { name: "Hide Artwork 2" }).click();
  await expect(active).toHaveAttribute("data-layer-id", lowerId);
  await inspectStroke(floorPixel);
  await upper.getByRole("button", { name: "Show Artwork 2" }).click();
  await inspectStroke(rugPixel);
  await artworkLayerMenu(page, upperId).press("Enter");
  await upper.getByRole("button", { name: "Lower layer" }).click();
  await expect(active).toHaveAttribute("data-layer-id", lowerId);
  await inspectStroke(floorPixel);
  const layerMenu = artworkLayerMenu(page, upperId);
  await layerMenu.press("Enter");
  await upper.getByRole("button", { name: "Rename layer" }).press("Enter");
  const rename = page.getByRole("dialog", { name: "Rename layer" });
  const layerName = rename.getByRole("textbox", { name: "Layer name" });
  await expect(layerName).toBeFocused();
  await layerName.fill("   ");
  await layerName.press("Enter");
  await expect(rename.getByRole("alert")).toHaveText("Enter a layer name.");
  await layerName.fill("  Rug detail  ");
  await layerName.press("Enter");
  await expect(rename).toBeHidden();
  await expect(layerMenu).toBeFocused();
  const renamed = upper.getByRole("button", { name: "Select layer Rug detail" });
  await expect(renamed).toBeVisible();
  await expect(active).toHaveAttribute("data-layer-id", lowerId);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(upper.getByRole("button", { name: "Select layer Artwork 2" })).toBeVisible();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(renamed).toBeVisible();

  const rows = stack.locator("[data-layer-id]");
  await upper.locator(".artwork-layer-grip").dragTo(artworkLayerRow(page, lowerId), {
    targetPosition: { x: 24, y: 6 },
  });
  await expect(rows.first()).toHaveAttribute("data-layer-id", upperId);
  await expect(active).toHaveAttribute("data-layer-id", lowerId);
  await inspectStroke(rugPixel);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(rows.first()).toHaveAttribute("data-layer-id", lowerId);
  await inspectStroke(floorPixel);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(rows.first()).toHaveAttribute("data-layer-id", upperId);
  await inspectStroke(rugPixel);
  await upper.getByRole("button", { name: "Hide Rug detail" }).click();
  expect(await canvas.boundingBox()).toEqual(bounds);
  await page.getByRole("button", { name: "Save artwork", exact: true }).click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  const saved = await snapshot(page);
  const scene = saved.project.scenes.find(({ id }) => id === original.id);
  expect(scene.blockout).toEqual(original.blockout);
  expect(scene.tileLayers).toMatchObject([
    { id: lowerId, tiles: [{ tile: "floor", x: 8, y: 3, width: 7, height: 4 }] },
    {
      id: upperId,
      name: "Rug detail",
      hidden: true,
      tiles: [{ tile: "rug", x: 10, y: 4, width: 3, height: 1 }],
    },
  ]);

  await reopenWorld(page);
  await open.click();
  await artwork.click();
  await setSceneReference(page, "Blockout", false);
  await expect(rows.first()).toHaveAttribute("data-layer-id", upperId);
  await expect(rows.first()).toHaveAttribute("data-hidden", "true");
  await expect(renamed).toBeVisible();
  await inspectStroke(floorPixel);
  expect(await snapshot(page)).toEqual(saved);

  await page.setViewportSize({ width: 1024, height: 768 });
  await layerMenu.press("Enter");
  await upper.getByRole("button", { name: "Rename layer" }).press("Enter");
  await expect(layerName).toBeFocused();
  const dialogBounds = await rename.boundingBox();
  expect(dialogBounds.x).toBeGreaterThanOrEqual(0);
  expect(dialogBounds.x + dialogBounds.width).toBeLessThanOrEqual(1024);
  await layerName.fill("Suspended rename");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(rename).toBeHidden();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(layerName).toBeFocused();
  await expect(layerName).toHaveValue("Suspended rename");
  await rename.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(layerMenu).toBeFocused();
  await expect(renamed).toBeVisible();
  await layerMenu.press("Enter");
  await upper.getByRole("button", { name: "Rename layer" }).press("Enter");
  await layerName.fill("Discard this name");
  await layerName.press("Escape");
  await expect(rename).toBeHidden();
  await expect(layerMenu).toBeFocused();
  await expect(renamed).toBeVisible();
  await expect(page.getByRole("button", { name: "Save artwork", exact: true })).toBeDisabled();
});

test("raises and lowers the active artwork layer without changing its selection or contents", async ({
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
  const layers = [
    {
      id: "wall-layer",
      name: "Artwork",
      tiles: [{ tile: "wall", x: 4, y: 3, width: 1, height: 1 }],
    },
    { id: "rug-layer", name: "Artwork", tiles: [{ tile: "rug", x: 4, y: 3, width: 1, height: 1 }] },
  ];
  await expect(
    await page.request.put(`${endpoint}artwork`, {
      data: { baseRevision: (await geometry.json()).revision, layers },
    }),
  ).toBeOK();
  const starting = await snapshot(page);
  const original = starting.project.scenes[0];
  expect(original.actors.length).toBeGreaterThan(0);

  await reopenWorld(page);
  await openWillowArtwork(page, "wall");
  const layer = activeArtworkLayer(page);
  const canvas = page.getByLabel("Artwork canvas");
  const row = artworkLayerRow(page, "rug-layer");
  const menu = artworkLayerMenu(page, "rug-layer");
  const raise = row.getByRole("button", { name: "Raise layer", exact: true });
  const lower = row.getByRole("button", { name: "Lower layer", exact: true });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  const [wall, rug] = await page.evaluate(async () => {
    const ctx = document.createElement("canvas").getContext("2d");
    const pixels = [];
    for (const id of ["wall", "rug"]) {
      const image = new Image();
      image.src = `/starter/${id}.png`;
      await image.decode();
      ctx.clearRect(0, 0, 8, 8);
      ctx.drawImage(image, 0, 0);
      pixels.push(Array.from(ctx.getImageData(4, 4, 1, 1).data));
    }
    return pixels;
  });
  expect(wall).not.toEqual(rug);
  const visibleTile = () =>
    canvas.evaluate((node) => {
      const plane = node.parentElement;
      const viewport = plane.parentElement;
      const size = plane.offsetWidth / 20;
      return Array.from(
        node
          .getContext("2d")
          .getImageData(4.5 * size - viewport.scrollLeft, 3.5 * size - viewport.scrollTop, 1, 1)
          .data,
      );
    });
  await expect.poll(visibleTile).toEqual(rug);
  await expect(layer).toHaveAttribute("data-layer-id", "rug-layer");
  await menu.press("Enter");
  await expect(raise).toBeDisabled();
  await expect(undo).toBeDisabled();
  await lower.press("Enter");
  await expect(menu).toBeFocused();
  await menu.press("Enter");
  await expect(lower).toBeDisabled();
  await menu.press("Escape");
  await expect(menu).toBeFocused();
  await expect(layer).toHaveAttribute("data-layer-id", "rug-layer");
  await expect.poll(visibleTile).toEqual(wall);

  await undo.click();
  await expect(layer).toHaveAttribute("data-layer-id", "rug-layer");
  await expect.poll(visibleTile).toEqual(rug);
  await expect(undo).toBeDisabled();
  await expect(saveArtwork).toBeDisabled();
  await redo.click();
  await expect(layer).toHaveAttribute("data-layer-id", "rug-layer");
  await expect.poll(visibleTile).toEqual(wall);
  await expect(redo).toBeDisabled();

  await menu.press("Enter");
  await raise.click();
  await expect(layer).toHaveAttribute("data-layer-id", "rug-layer");
  await expect.poll(visibleTile).toEqual(rug);
  await undo.click();
  await expect(layer).toHaveAttribute("data-layer-id", "rug-layer");
  await expect.poll(visibleTile).toEqual(wall);
  expect(await snapshot(page)).toEqual(starting);
  await saveArtwork.click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");

  await reopenWorld(page);
  await openWillowArtwork(page, "wall");
  expect(
    await artworkStack(page)
      .locator("[data-layer-id]")
      .evaluateAll((rows) => rows.map((row) => row.dataset.layerId)),
  ).toEqual(["wall-layer", "rug-layer"]);
  await expect.poll(visibleTile).toEqual(wall);
  const reopened = (await snapshot(page)).project.scenes[0];
  expect(reopened.tileLayers).toEqual([original.tileLayers[1], original.tileLayers[0]]);
  expect(reopened.blockout).toEqual(original.blockout);
  expect(reopened.actors).toEqual(original.actors);

  await page.setViewportSize({ width: 1024, height: 768 });
  await menu.press("Enter");
  await expect(raise).toBeVisible();
  await expect(lower).toBeVisible();
  expect(
    await lower.evaluate(
      (button) =>
        button.getBoundingClientRect().right <=
        button.closest(".scene-desk").getBoundingClientRect().right,
    ),
  ).toBe(true);
});

test("shows a saved hidden layer and undoes visibility without changing its artwork", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const decor = {
    id: "decor",
    name: "Decor",
    hidden: true,
    tiles: [{ tile: "rug", x: 2, y: 2, width: 1, height: 1 }],
  };
  const starting = await seedArtworkLayerControls(page, workspace, [decor]);
  const original = starting.project.scenes[0];
  const rug = await starterLayerPixel(page, "rug");
  const pick = activeArtworkLayer(page);
  const sample = page.getByRole("button", { name: "Eyedropper", exact: true });
  const show = page.getByRole("button", { name: "Show Decor", exact: true });
  const hide = page.getByRole("button", { name: "Hide Decor", exact: true });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  await expect(pick).toHaveAttribute("data-layer-id", decor.id);
  await expect(artworkLayerRow(page, decor.id)).toHaveAttribute("data-hidden", "true");
  await expect(sample).toBeDisabled();
  const hint = "Show a layer first.";
  const tooltip = page.getByRole("tooltip", { name: `Eyedropper · ${hint}`, exact: true });
  await expect(sample).toHaveAccessibleDescription(hint);
  await sample.hover();
  await expect(tooltip).toBeInViewport({ ratio: 1 });
  await page.mouse.move(0, 0);
  await page.getByRole("button", { name: "Move", exact: true }).press("Tab");
  await expect(sample).toBeFocused();
  await expect(tooltip).toBeVisible();
  await sample.press("Enter");
  await sample.press("i");
  await expect(sample).toHaveAttribute("aria-pressed", "false");
  expect(
    await show.evaluate((button) => {
      const bounds = button.getBoundingClientRect();
      const pane = button.closest(".scene-desk").getBoundingClientRect();
      return bounds.left >= pane.left && bounds.right <= pane.right;
    }),
  ).toBe(true);
  const covered = await artworkLayerPixel(page);
  expect(covered).not.toEqual(rug);
  await show.press("Enter");
  await expect(hide).toBeFocused();
  await expect(sample).toBeEnabled();
  await sample.hover();
  await expect(page.getByRole("tooltip", { name: "Eyedropper (I)", exact: true })).toBeVisible();
  await expect.poll(() => artworkLayerPixel(page)).toEqual(rug);
  await undo.click();
  await expect(pick).toHaveAttribute("data-layer-id", decor.id);
  await expect(sample).toBeDisabled();
  await expect.poll(() => artworkLayerPixel(page)).toEqual(covered);
  await expect(undo).toBeDisabled();
  await expect(saveArtwork).toBeDisabled();
  await redo.click();
  await expect(pick).toHaveAttribute("data-layer-id", decor.id);
  await expect.poll(() => artworkLayerPixel(page)).toEqual(rug);
  expect(await snapshot(page)).toEqual(starting);
  await saveArtwork.click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  const { hidden, ...visible } = decor;
  const revealed = await snapshot(page);
  expect(revealed.project.scenes).toEqual([
    { ...original, tileLayers: [visible] },
    ...starting.project.scenes.slice(1),
  ]);

  await hide.click();
  await expect.poll(() => artworkLayerPixel(page)).toEqual(covered);
  await undo.click();
  await expect.poll(() => artworkLayerPixel(page)).toEqual(rug);
  await expect(saveArtwork).toBeDisabled();
  await redo.click();
  await page.route(
    "**/api/project/scenes/willow-bank/artwork",
    (route) => route.fulfill({ status: 503, body: "Service temporarily unavailable" }),
    { times: 1 },
  );
  await saveArtwork.click();
  await expect(page.getByRole("alert")).toContainText("Service temporarily unavailable");
  await expect(pick).toHaveAttribute("data-layer-id", decor.id);
  await expect(undo).toBeEnabled();
  expect(await snapshot(page)).toEqual(revealed);
  await saveArtwork.click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(
    page.getByLabel("World map canvas").getByRole("button", { name: "Willow Bank" }),
  ).toBeFocused();
  await reopenWorld(page);
  await openWillowArtwork(page, "wall");
  await setSceneReference(page, "Blockout", false);
  await expect(pick).toHaveAttribute("data-layer-id", decor.id);
  await expect(show).toBeEnabled();
  await expect.poll(() => artworkLayerPixel(page)).toEqual(covered);
  expect((await snapshot(page)).project.scenes).toEqual(starting.project.scenes);
});

test("deletes the selected artwork layer and restores its ID, tiles, and order in one undo", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const ground = {
    id: "ground",
    name: "Artwork",
    tiles: [{ tile: "wall", x: 2, y: 2, width: 1, height: 1 }],
  };
  const decor = {
    id: "decor",
    name: "Artwork",
    tiles: [{ tile: "rug", x: 2, y: 2, width: 1, height: 1 }],
  };
  const starting = await seedArtworkLayerControls(page, workspace, [ground, decor]);
  const original = starting.project.scenes[0];
  const rug = await starterLayerPixel(page, "rug");
  const wall = await starterLayerPixel(page, "wall");
  const pick = activeArtworkLayer(page);
  const removeLayer = (id) =>
    artworkLayerRow(page, id).getByRole("button", { name: "Delete layer", exact: true });
  const rows = artworkStack(page).locator("[data-layer-id]");
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  await expect(pick).toHaveAttribute("data-layer-id", decor.id);
  await expect.poll(() => artworkLayerPixel(page)).toEqual(rug);
  const menu = artworkLayerMenu(page, decor.id);
  await menu.press("Enter");
  await removeLayer(decor.id).press("Enter");
  const confirmation = page.getByRole("alertdialog", { name: "Delete layer" });
  const cancel = confirmation.getByRole("button", { name: "Cancel", exact: true });
  await expect(cancel).toBeFocused();
  await expect(confirmation).toHaveAccessibleDescription(
    "Delete “Artwork” and its painted tiles? You can undo this in Artwork.",
  );
  await page.screenshot({ path: testInfo.outputPath("delete-artwork-layer-1440x900.png") });
  await page.setViewportSize({ width: 1024, height: 768 });
  const bounds = await confirmation.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(1024);
  await cancel.press("Escape");
  await expect(confirmation).toBeHidden();
  await expect(menu).toBeFocused();
  await expect(rows).toHaveCount(2);
  await expect(undo).toBeDisabled();
  await expect(saveArtwork).toBeDisabled();

  await artworkLayerMenu(page, decor.id).press("Enter");
  await removeLayer(decor.id).press("Enter");
  await confirmAction(page, "Delete layer");
  await expect(pick.getByRole("button", { name: /^Select layer / })).toBeFocused();
  await expect(pick).toHaveAttribute("data-layer-id", ground.id);
  await expect(rows).toHaveCount(1);
  await expect.poll(() => artworkLayerPixel(page)).toEqual(wall);
  expect(await snapshot(page)).toEqual(starting);
  await undo.click();
  await expect(pick).toHaveAttribute("data-layer-id", decor.id);
  await expect(rows).toHaveCount(2);
  await expect.poll(() => artworkLayerPixel(page)).toEqual(rug);
  await expect(undo).toBeDisabled();
  await expect(saveArtwork).toBeDisabled();
  await redo.click();
  await saveArtwork.click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  await reopenWorld(page);
  await openWillowArtwork(page, "wall");
  await setSceneReference(page, "Blockout", false);
  await expect(pick).toHaveAttribute("data-layer-id", ground.id);
  await expect(rows).toHaveCount(1);
  await expect.poll(() => artworkLayerPixel(page)).toEqual(wall);
  expect((await snapshot(page)).project.scenes).toEqual([
    { ...original, tileLayers: [ground] },
    ...starting.project.scenes.slice(1),
  ]);

  await artworkLayerMenu(page, ground.id).press("Enter");
  await removeLayer(ground.id).press("Enter");
  await confirmAction(page, "Delete layer");
  await expect(rows).toHaveCount(0);
  await expect(
    artworkStack(page).getByRole("button", { name: "Add artwork layer", exact: true }),
  ).toBeFocused();
  await saveArtwork.click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  expect((await snapshot(page)).project.scenes[0].tileLayers ?? []).toEqual([]);
  await undo.click();
  await expect(pick).toHaveAttribute("data-layer-id", ground.id);
  await expect.poll(() => artworkLayerPixel(page)).toEqual(wall);
});
