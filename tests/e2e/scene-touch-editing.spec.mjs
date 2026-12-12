import { controlTab } from "./helpers/workbench-layout.mjs";
import { historyButton } from "./helpers/history.mjs";
import {
  artworkImportsTrigger,
  chooseEditingMode,
  openArtworkImportAction,
  sceneCommands,
  sceneSaveState,
  setSceneReference,
  switchScene,
} from "./helpers/scene-controls.mjs";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import {
  activeArtworkLayer,
  artworkStack,
  artworkTile,
  starterLayerPixel,
} from "./helpers/artwork-layers.mjs";
import { blockoutPixel, sceneCellPixel, tileEdgePixel, tilePoint } from "./helpers/canvas.mjs";
import { save } from "./helpers/dialogs.mjs";
import { reopenWorld, snapshot } from "./helpers/project.mjs";
import { projectSprite, stageSpriteAt } from "./helpers/sprites.mjs";

test.describe("landscape tablet scene editing", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("paints terrain and populated artwork with touch", async ({
    page,
    workspace,
    context,
  }, testInfo) => {
    await openWorld(page, workspace, undefined, "lockkeepers-crossing");
    await page.getByRole("button", { name: "Open scene" }).tap();
    const client = await context.newCDPSession(page);
    const coordinates = page.locator(".scene-coordinates");
    async function touchStroke(fromX, toX, y) {
      for (let x = fromX; x <= toX; x++) {
        const point = await tilePoint(page, x, y);
        await client.send("Input.dispatchTouchEvent", {
          type: x === fromX ? "touchStart" : "touchMove",
          touchPoints: [point],
        });
        await expect(coordinates).toHaveText(`Tile ${x}, ${y}`);
      }
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(coordinates).toHaveText(`Tile ${toX}, ${y}`);
    }
    const editor = page.locator(".scene-desk");
    const tools = editor.getByRole("group", { name: "Canvas tools" });
    const initialPixel = await sceneCellPixel(page, 3, 3);
    await touchStroke(2, 4, 3);
    const paintedPixel = await sceneCellPixel(page, 3, 3);
    expect(paintedPixel).not.toEqual(initialPixel);
    const eraser = tools.getByRole("button", { name: "Eraser", exact: true });
    await eraser.tap();
    await expect(eraser).toHaveAttribute("aria-pressed", "true");
    await touchStroke(2, 4, 3);
    for (const x of [2, 3, 4]) await expect.poll(() => blockoutPixel(page, x, 3)).toBe(0);
    await page.getByRole("button", { name: "Save blockout" }).tap();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    await expect(page.getByText("Blockout saved", { exact: true })).toHaveCount(0);
    const { terrain } = (await snapshot(page)).project.scenes[0].blockout;
    expect(
      terrain.filter(
        ({ x, y, width, height }) => x <= 4 && x + width > 2 && y <= 3 && y + height > 3,
      ),
    ).toEqual([]);

    const position = await tilePoint(page, 3, 3);
    await chooseEditingMode(page, "Sprites", "tap");
    expect(await tilePoint(page, 3, 3)).toEqual(position);
    await chooseEditingMode(page, "Artwork", "tap");
    expect(await tilePoint(page, 3, 3)).toEqual(position);
    const layers = artworkStack(page);
    await layers.getByRole("button", { name: "Add artwork layer" }).tap();
    const layer = activeArtworkLayer(page).getByRole("button", { name: "Select layer Artwork" });
    await layer.tap();
    await artworkTile(page, "rug").tap();
    const toolbarBounds = await editor.locator(".scene-options").boundingBox();
    for (const name of ["Brush", "Eraser", "Eyedropper", "Select / move", "Marquee"]) {
      const tool = tools.getByRole("button", { name, exact: true });
      await expect(tool).toBeInViewport();
      const bounds = await tool.boundingBox();
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.y).toBeGreaterThanOrEqual(toolbarBounds.y);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(toolbarBounds.y + toolbarBounds.height);
    }
    await setSceneReference(page, "Blockout", false);
    await touchStroke(8, 10, 6);
    await expect
      .poll(() => sceneCellPixel(page, 9, 6))
      .toEqual(await starterLayerPixel(page, "rug"));
    await page.getByRole("button", { name: "Save artwork" }).tap();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    await expect(page.getByText("Artwork saved", { exact: true })).toHaveCount(0);
    expect((await snapshot(page)).project.scenes[0].tileLayers[0].tiles).toEqual([
      { tile: "rug", x: 8, y: 6, width: 3, height: 1 },
    ]);
    await expect(editor.locator(".scene-viewbar")).toBeInViewport();
    await expect(layers).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath("artwork-tablet-1024x768.png") });

    const brush = tools.getByRole("button", { name: "Brush", exact: true });
    const brushBounds = await brush.boundingBox();
    await activeArtworkLayer(page).getByLabel("Actions for Artwork", { exact: true }).tap();
    await layers.getByRole("button", { name: "Rename layer", exact: true }).tap();
    const rename = page.getByRole("dialog", { name: "Rename layer", exact: true });
    const longName = "Sluice Walk detail ".repeat(12).trim();
    await rename.getByLabel("Layer name").fill(longName);
    await rename.getByRole("button", { name: "Rename layer", exact: true }).tap();
    await expect(
      activeArtworkLayer(page).getByRole("button", {
        name: `Select layer ${longName}`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(editor.locator(".scene-artwork-action")).toHaveCount(0);
    expect(await brush.boundingBox()).toEqual(brushBounds);
  });

  test("shows only the active tile across keyboard, mouse, and touch input", async ({
    page,
    context,
    workspace,
  }) => {
    await openWorld(
      page,
      workspace,
      ({ scenes: [scene] }) => {
        scene.blockout.terrain = [];
      },
      "lockkeepers-crossing",
    );
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const coordinates = page.locator(".scene-coordinates");
    const blockout = page.getByLabel("Blockout canvas", { exact: true });
    const artwork = page.getByLabel("Artwork canvas", { exact: true });
    const saveBlockout = page.getByRole("button", { name: "Save blockout", exact: true });
    const outline = page.locator(".scene-cell-outline");
    const hover = [231, 251, 255, 255];
    const baseline = await snapshot(page);

    await expect(coordinates).toHaveText("Tile -");
    await expect(outline).toHaveCount(0);
    await blockout.focus();
    await blockout.press("Tab");
    await expect(coordinates).toHaveText("Tile -");
    await expect(page.locator(".scene-viewbar :focus-visible")).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    await expect(blockout).toBeFocused();
    await expect(blockout).toHaveCSS("outline-style", "solid");
    await expect(coordinates).toHaveText("Tile 0, 0");
    await expect(outline).toHaveCSS("border-top-style", "dashed");
    await blockout.press("ArrowRight");
    await blockout.press("ArrowDown");
    await expect(saveBlockout).toBeDisabled();
    await blockout.press("Enter");
    await expect(coordinates).toHaveText("Tile 1, 1");
    await expect(outline).toHaveCSS("border-top-style", "dashed");
    await expect.poll(() => blockoutPixel(page, 1, 1)).toBeGreaterThan(0);

    const otherTile = await tilePoint(page, 5, 4);
    await page.mouse.move(otherTile.x, otherTile.y);
    await expect(coordinates).toHaveText("Tile 5, 4");
    expect(await tileEdgePixel(page, 5, 4)).toEqual(hover);
    await expect(outline).toHaveCount(0);
    await page.mouse.move(1, 1);
    await expect(coordinates).toHaveText("Tile 1, 1");
    expect(await tileEdgePixel(page, 5, 4)).not.toEqual(hover);
    await expect(outline).toHaveCount(0);
    await expect.poll(() => blockoutPixel(page, 1, 1)).toBeGreaterThan(0);
    await historyButton(page, "Undo").click();
    await expect.poll(() => blockoutPixel(page, 1, 1)).toBe(0);
    await expect(saveBlockout).toBeDisabled();

    await chooseEditingMode(page, "Artwork");
    await expect(coordinates).toHaveText("Tile -");
    await expect(outline).toHaveCount(0);
    await page.mouse.click(otherTile.x, otherTile.y);
    await expect(artwork).toBeFocused();
    expect(await tileEdgePixel(page, 5, 4)).toEqual(hover);
    await expect(outline).toHaveCount(0);
    await artwork.press("ArrowRight");
    await expect(coordinates).toHaveText("Tile 6, 4");
    await expect(outline).toHaveCSS("border-top-style", "dashed");
    expect(await tileEdgePixel(page, 5, 4)).not.toEqual(hover);
    await artwork.press("Tab");
    await expect(coordinates).toHaveText("Tile 6, 4");

    await chooseEditingMode(page, "Blockout");
    await expect(coordinates).toHaveText("Tile 1, 1");
    const touch = await tilePoint(page, 3, 3);
    const client = await context.newCDPSession(page);
    const touchStart = () =>
      client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch] });
    await touchStart();
    await expect(coordinates).toHaveText("Tile 3, 3");
    expect(await tileEdgePixel(page, 3, 3)).toEqual(hover);
    await expect(outline).toHaveCount(0);
    await client.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await expect(coordinates).toHaveText("Tile 3, 3");
    await expect(saveBlockout).toBeDisabled();
    await expect.poll(() => blockoutPixel(page, 3, 3)).toBe(0);
    await touchStart();
    await expect(coordinates).toHaveText("Tile 3, 3");
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(coordinates).toHaveText("Tile 3, 3");
    expect(await tileEdgePixel(page, 3, 3)).not.toEqual(hover);
    await expect(outline).toHaveCount(0);
    await blockout.press("Escape");
    await expect(outline).toHaveCount(0);
    await expect.poll(() => blockoutPixel(page, 3, 3)).toBeGreaterThan(0);
    expect(await snapshot(page)).toEqual(baseline);
  });

  test("keeps repeated Courier placements in Sluice Walk’s draft through navigation", async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace, undefined, "lockkeepers-crossing");
    await page.getByRole("button", { name: "New scene", exact: true }).click();
    const create = page.getByRole("dialog", { name: "New scene", exact: true });
    await create.getByLabel("Scene name").fill("Pump House");
    await save(create, "Create scene");
    await page.locator(".world-sidebar").getByRole("button", { name: "Sluice Walk" }).tap();
    const open = page.getByRole("button", { name: "Open scene", exact: true });
    await open.tap();
    await chooseEditingMode(page, "Sprites", "tap");
    const courier = page.getByRole("button", { name: "Courier", exact: true });
    await courier.tap();

    const coords = page.locator(".scene-coordinates");
    const actors = page
      .getByRole("region", { name: "Actors", exact: true })
      .locator(".scene-actor");
    const preview = actors.getByText("(40, 32) px", { exact: true });
    const candidate = page.locator(".scene-sprite-candidate");
    const savedBefore = await snapshot(page);
    const first = await tilePoint(page, 5, 4);
    await page.touchscreen.tap(first.x, first.y);
    await expect(preview).toBeVisible();
    const stagedBounds = await preview.boundingBox();
    const next = await tilePoint(page, 8, 6);
    await page.mouse.move(next.x, next.y);
    await expect(coords).toHaveText("Tile 8, 6");
    await expect(candidate).toBeVisible();
    expect(await preview.boundingBox()).toEqual(stagedBounds);
    await page.touchscreen.tap(next.x, next.y);
    await expect(actors.getByText("(64, 48) px", { exact: true })).toBeVisible();
    await expect(candidate).toHaveCount(0);

    const edge = await tilePoint(page, 19, 17);
    await page.mouse.move(edge.x, edge.y);
    await expect(coords).toHaveText("Tile 19, 17");
    await expect(page.getByText("Sprite won’t fit", { exact: true })).toBeVisible();
    await expect(candidate).toHaveCount(0);
    await page.mouse.click(edge.x, edge.y);
    await expect(page.getByText("Keep the full sprite inside the scene.")).toBeVisible();
    await expect(preview).toBeVisible();

    await page.getByRole("button", { name: "World map", exact: true }).tap();
    await expect(open).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(actors.getByText("(64, 48) px", { exact: true })).toBeVisible();
    await expect(courier).toHaveAttribute("aria-pressed", "true");
    await switchScene(page, "Pump House");
    await expect(sceneCommands(page).getByRole("heading", { name: "Pump House" })).toBeVisible();
    await expect(preview).toHaveCount(0);
    await switchScene(page, "Sluice Walk");
    await expect(actors.getByText("(64, 48) px", { exact: true })).toBeVisible();
    expect(await snapshot(page)).toEqual(savedBefore);

    const url = page.url();
    const prompt = page.waitForEvent("dialog");
    await page.evaluate(() => window.setTimeout(() => location.reload(), 0));
    const warning = await prompt;
    expect(warning.type()).toBe("beforeunload");
    await warning.dismiss();
    await expect(page).toHaveURL(url);
    await expect(actors.getByText("(64, 48) px", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Save sprites", exact: true }).tap();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const sluice = savedBefore.project.scenes.find(({ name }) => name === "Sluice Walk");
    const pump = savedBefore.project.scenes.find(({ name }) => name === "Pump House");
    const scenes = (await snapshot(page)).project.scenes;
    const saved = scenes.find(({ id }) => id === sluice.id);
    expect(saved.actors).toEqual([
      ...sluice.actors,
      expect.objectContaining({ sprite: "starter:courier", x: 40, y: 32 }),
      expect.objectContaining({ sprite: "starter:courier", x: 64, y: 48 }),
    ]);
    expect(scenes.find(({ id }) => id === pump.id)).toEqual(pump);
    await page.reload();
    await expect(page.getByLabel("Sprite canvas", { exact: true })).toBeVisible();
    await expect(
      page.locator(`.scene-desk [data-actor="${saved.actors.at(-1).id}"]`),
    ).toBeVisible();
    await expect(actors).toHaveCount(2);
  });

  test("a canceled touch or drag out and back keeps the placement draft", async ({
    page,
    context,
    workspace,
  }) => {
    await openWorld(page, workspace, undefined, "lockkeepers-crossing");
    await page.getByRole("button", { name: "Open scene", exact: true }).tap();
    await chooseEditingMode(page, "Sprites", "tap");
    await projectSprite(page, "starter:courier").tap();
    const tile = await tilePoint(page, 5, 4);
    await page.touchscreen.tap(tile.x, tile.y);
    const preview = page
      .getByRole("region", { name: "Actors", exact: true })
      .getByText("(40, 32) px", { exact: true });
    await expect(preview).toBeVisible();
    const before = await snapshot(page);
    const button = page.getByRole("button", { name: "Save sprites", exact: true });
    const bounds = await button.boundingBox();
    const start = { x: bounds.x + 4, y: bounds.y + bounds.height / 2 };
    const client = await context.newCDPSession(page);
    const send = (type, touchPoints) =>
      client.send("Input.dispatchTouchEvent", { type, touchPoints });
    await send("touchStart", [start]);
    await send("touchCancel", []);
    await expect(button).toBeEnabled();
    expect(await snapshot(page)).toEqual(before);
    await send("touchStart", [start]);
    await send("touchMove", [{ ...start, x: start.x - 12 }]);
    await send("touchMove", [start]);
    await send("touchEnd", []);
    await expect(preview).toBeVisible();
    await expect(button).toBeEnabled();
    expect(await snapshot(page)).toEqual(before);
  });

  test("previews, positions, and saves Courier over artwork", async ({
    page,
    workspace,
    browserName,
  }, testInfo) => {
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      scene.actors = [];
      scene.blockout = {
        profile: "top-down",
        terrain: [{ kind: "walkable", x: 4, y: 4, width: 6, height: 3 }],
      };
    });
    await page.getByRole("button", { name: "Open scene" }).tap();
    const before = await snapshot(page);
    await chooseEditingMode(page, "Artwork", "tap");
    await page.getByRole("button", { name: "Add artwork layer", exact: true }).tap();
    await artworkTile(page, "floor").tap();
    await setSceneReference(page, "Blockout", false);
    const paint = await tilePoint(page, 4, 4);
    await page.touchscreen.tap(paint.x, paint.y);
    const floor = await starterLayerPixel(page, "floor");
    await expect.poll(() => sceneCellPixel(page, 4, 4)).toEqual(floor);

    await chooseEditingMode(page, "Sprites", "tap");
    const view = page.locator(".scene-view-menu > summary");
    const blockout = page.getByRole("button", { name: "Blockout reference", exact: true });
    await view.tap();
    await expect(blockout).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("button", { name: "Collision overlay", exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
    await view.tap();
    await expect.poll(() => sceneCellPixel(page, 4, 4)).not.toEqual(floor);
    const tintedFloor = await sceneCellPixel(page, 4, 4);
    const picker = page.getByRole("region", { name: "Project sprites", exact: true });
    const courier = picker.getByRole("button", { name: "Courier", exact: true });
    const savePlacement = page.getByRole("button", { name: "Save placement", exact: true });
    const canvas = page.getByLabel("Sprite canvas", { exact: true });
    const stage = page.locator(".blockout-viewport");
    const candidate = stage.locator(".scene-sprite-candidate");
    const preview = stage.locator(".scene-sprite-preview");
    const anchor = stage.locator(".scene-sprite-anchor");
    const coordinates = page.locator(".scene-coordinates");
    const outline = page.locator(".scene-cell-outline");
    const zoom = page.getByRole("group", { name: "Scene view controls" }).locator(".zoom-level");
    await page.getByRole("button", { name: "Zoom in" }).tap();
    const stageBounds = await stage.boundingBox();
    await page.mouse.move(stageBounds.x + 50, stageBounds.y + 50);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(stageBounds.x + 65, stageBounds.y + 65);
    await page.mouse.up({ button: "middle" });
    const zoomLevel = await zoom.textContent();

    await courier.tap();
    await expect(courier).toHaveAttribute("aria-pressed", "true");
    await expect(courier.locator("img")).toHaveCSS("image-rendering", "pixelated");
    const toolbar = page.locator(".scene-options");
    await expect(toolbar).not.toContainText("Courier");
    const hover = await tilePoint(page, 5, 4);
    await page.mouse.move(hover.x, hover.y);
    await expect(coordinates).toHaveText("Tile 5, 4");
    await expect(anchor).toBeVisible();
    await expect(outline).toHaveCount(0);
    await canvas.focus();
    // Focusing the canvas can scroll its viewport before the next keydown.
    await stage.evaluate(
      (view) =>
        new Promise((resolve) => {
          view.addEventListener("scroll", () => resolve(), { once: true });
          view.scrollTop += 1;
        }),
    );
    await canvas.press("ArrowRight");
    await expect(coordinates).toHaveText("Tile 6, 4");
    await expect(anchor).toHaveCount(0);
    await expect(outline).toHaveCSS("border-top-style", "dashed");
    await expect(candidate).toHaveCount(1);
    await expect(preview).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save sprites", exact: true })).toBeDisabled();
    expect(await snapshot(page)).toEqual(before);

    const point = await tilePoint(page, 7, 6);
    await stageSpriteAt(page, point);
    await expect(preview).toBeInViewport();
    await expect(preview).toHaveCSS("image-rendering", "pixelated");
    expect(await preview.evaluate((image) => image.decode().then(() => image.naturalWidth))).toBe(
      12,
    );
    await expect(
      page.getByRole("img", { name: "Sprite preview at (56, 48) px", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/^Sprite preview at /)).toHaveCount(0);
    await expect(toolbar).not.toContainText("Courier");
    await expect(toolbar.getByRole("button", { name: "Place sprite", exact: true })).toBeVisible();
    const initialPreview = await preview.boundingBox();
    await page.mouse.move(point.x, point.y);
    const stagedAnchor = await anchor.boundingBox();
    const otherTile = await tilePoint(page, 10, 6);
    await page.mouse.move(otherTile.x, otherTile.y);
    await expect(coordinates).toHaveText("Tile 10, 6");
    await expect(candidate).toBeVisible();
    expect((await anchor.boundingBox()).x).toBeGreaterThan(stagedAnchor.x);
    await expect(outline).toHaveCount(0);
    expect(await preview.boundingBox()).toEqual(initialPreview);
    await page.mouse.move(4, 4);
    await canvas.press("ArrowRight");
    expect(await preview.boundingBox()).toEqual(initialPreview);
    await expect(
      page.getByRole("img", { name: "Sprite preview at (56, 48) px", exact: true }),
    ).toBeVisible();
    await canvas.press("Shift+ArrowRight");
    await expect(
      page.getByRole("img", { name: "Sprite preview at (64, 48) px", exact: true }),
    ).toBeVisible();
    const adjustedPreview = await preview.boundingBox();
    const camera = await stage.evaluate((view) => [view.scrollLeft, view.scrollTop]);
    expect(adjustedPreview.x).toBeGreaterThan(initialPreview.x);
    expect(adjustedPreview.y).toBe(initialPreview.y);
    expect(await snapshot(page)).toEqual(before);

    await chooseEditingMode(page, "Artwork", "tap");
    await expect(page.getByTitle(/unsaved .*Artwork/)).toBeVisible();
    await expect.poll(() => sceneCellPixel(page, 4, 4)).toEqual(floor);
    await chooseEditingMode(page, "Sprites", "tap");
    await expect.poll(() => sceneCellPixel(page, 4, 4)).toEqual(tintedFloor);
    await view.press("Enter");
    await expect(blockout).toHaveAttribute("aria-pressed", "true");
    await blockout.press("Escape");
    await expect(view).toBeFocused();
    await view.press("Enter");
    const artworkReference = page.getByRole("button", { name: "Artwork reference", exact: true });
    await artworkReference.press(controlTab(browserName));
    const diagnostics = page.getByRole("button", { name: "GBC diagnostics", exact: true });
    await expect(diagnostics).toBeFocused();
    await diagnostics.press(controlTab(browserName));
    const editing = page.getByRole("radio", { name: "Editing", exact: true });
    await expect(editing).toBeFocused();
    await editing.press(controlTab(browserName));
    await expect(artworkImportsTrigger(page, "Project sprites")).toBeFocused();
    await expect(artworkReference).toBeHidden();
    await expect(savePlacement).toBeEnabled();
    await expect(courier).toHaveAttribute("aria-pressed", "true");
    expect(await preview.boundingBox()).toEqual(adjustedPreview);
    await expect(zoom).toHaveText(zoomLevel);
    expect(await stage.evaluate((view) => [view.scrollLeft, view.scrollTop])).toEqual(camera);
    await page.screenshot({ path: testInfo.outputPath("courier-placement-1024x768.png") });

    await canvas.press("Control+z");
    await expect(preview).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save sprites", exact: true })).toBeDisabled();
    expect(await snapshot(page)).toEqual(before);
    await stageSpriteAt(page, await tilePoint(page, 8, 6));
    await page.mouse.move(otherTile.x, otherTile.y);
    await expect(coordinates).toHaveText("Tile 10, 6");
    expect(await preview.boundingBox()).toEqual(adjustedPreview);
    await savePlacement.hover();
    await expect(coordinates).toHaveText("Tile 8, 6");
    expect(await preview.boundingBox()).toEqual(adjustedPreview);
    await savePlacement.click();
    await expect(sceneSaveState(page)).toHaveText("Sprites saved · Artwork unsaved");
    const saved = (await snapshot(page)).project.scenes[0];
    expect(saved.tileLayers).toEqual(before.project.scenes[0].tileLayers);
    expect(saved.actors).toEqual([
      expect.objectContaining({ sprite: "starter:courier", x: 64, y: 48, width: 12, height: 16 }),
    ]);
    const actor = stage.locator(`[data-actor="${saved.actors[0].id}"]`);
    await expect(actor).toBeVisible();
    await canvas.press("Control+z");
    await expect(actor).toHaveCount(0);
    await canvas.press("Control+Shift+z");
    await expect(actor).toBeVisible();
    expect((await snapshot(page)).project.scenes[0]).toEqual(saved);
    await chooseEditingMode(page, "Artwork", "tap");
    await expect(page.getByTitle(/unsaved .*Artwork/)).toBeVisible();
    await page.getByRole("button", { name: "Save artwork", exact: true }).tap();
    await expect(sceneSaveState(page)).toHaveText("Saved");

    await reopenWorld(page);
    await page.getByRole("button", { name: "Open scene" }).tap();
    await expect(actor).toBeHidden();
    await chooseEditingMode(page, "Sprites", "tap");
    await expect(actor).toBeVisible();
    await openArtworkImportAction(page, "Project sprites", "Import sprite", "tap");
    const importSprite = page.getByRole("dialog", { name: "Import sprite", exact: true });
    await expect(importSprite.getByLabel("Import format")).toHaveValue("sprite");
    await importSprite
      .getByLabel("PNG image")
      .setInputFiles(join(workspace.folder, "threadvale", "courier.png"));
    const scenesBeforeImport = (await snapshot(page)).project.scenes;
    await importSprite.getByRole("button", { name: "Import", exact: true }).tap();
    await expect(importSprite).toBeHidden();
    await expect(page.getByText("Imported 1 sprite.", { exact: true })).toBeVisible();
    const afterImport = (await snapshot(page)).project;
    const imported = afterImport.artworkImports.at(-1).assets[0];
    await expect(projectSprite(page, imported.id)).toBeVisible();
    expect(afterImport.scenes).toEqual(scenesBeforeImport);
    await expect(page.getByRole("button", { name: "Save sprites", exact: true })).toBeDisabled();
  });
});
