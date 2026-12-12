import { historyButton } from "./helpers/history.mjs";
import {
  chooseCollisionBrush,
  chooseEditingMode,
  chooseSceneType,
  openCellInfo,
  openSceneView,
  sceneCommands,
  sceneDraftState,
  sceneSaveState,
  sceneTypeField,
  setSceneReference,
  showSceneInspector,
  toggleCollisionOverlay,
} from "./helpers/scene-controls.mjs";
import { unzipSync } from "fflate";
import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import { artworkLayerPixel, artworkTile, starterLayerPixel } from "./helpers/artwork-layers.mjs";
import { sceneCellPixel, stroke, tilePoint } from "./helpers/canvas.mjs";
import { save } from "./helpers/dialogs.mjs";
import { reopenWorld, snapshot } from "./helpers/project.mjs";

test("inspects draft terrain collision independently of artwork and reopens the saved blocker", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const original = await snapshot(page);
  const open = page.getByRole("button", { name: "Open scene", exact: true });
  await open.click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  await openCellInfo(page);
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const overlay = page.getByRole("button", { name: "Collision overlay", exact: true });
  const collision = page.getByRole("status", { name: "Cell collision", exact: true });
  const blockoutCanvas = page.getByLabel("Blockout canvas");
  const artworkCanvas = page.getByLabel("Artwork canvas");
  const blocker = "Tile 2, 2 · Blocked · Terrain · Solid ground";
  const openCell = "Tile 2, 2 · Open · No terrain blocker";
  const blockerPosition = (canvas) =>
    canvas.evaluate((node) => {
      const plane = node.parentElement;
      const viewport = plane.parentElement;
      const tile = plane.getBoundingClientRect().width / 20;
      return { x: 2.5 * tile - viewport.scrollLeft, y: 2.5 * tile - viewport.scrollTop };
    });
  const inspectBlocker = async (canvas = blockoutCanvas) => {
    await canvas.hover({ position: await blockerPosition(canvas) });
  };

  await openSceneView(page);
  await expect(overlay).toHaveAttribute("aria-pressed", "false");
  await overlay.press("Enter");
  await expect(overlay).toBeFocused();
  await expect(overlay).toHaveAttribute("aria-pressed", "true");
  await overlay.press("Escape");
  const canvasTop = () => blockoutCanvas.evaluate((node) => node.getBoundingClientRect().top);
  const initialTop = await canvasTop();
  await inspectBlocker();
  await page.mouse.down();
  await expect(collision).toHaveAttribute("title", blocker);
  await page.mouse.up();
  await expect(collision).toHaveAttribute("title", blocker);
  expect(await canvasTop()).toBe(initialTop);
  await blockoutCanvas.press("ArrowRight");
  await expect(collision).toHaveAttribute("title", "Tile 3, 2 · Open · No terrain blocker");
  expect(await canvasTop()).toBe(initialTop);
  expect(await snapshot(page)).toEqual(original);

  await chooseEditingMode(page, "Artwork");
  await setSceneReference(page, "Blockout", false);
  await openSceneView(page);
  await expect(overlay).toHaveAttribute("aria-pressed", "false");
  await overlay.click();
  await overlay.press("Escape");
  await page.getByRole("button", { name: "Add artwork layer", exact: true }).click();
  await artworkTile(page, "floor").click();
  await artworkCanvas.click({ position: await blockerPosition(artworkCanvas) });
  await expect(collision).toHaveAttribute("title", blocker);
  await page.getByRole("button", { name: "Save artwork", exact: true }).click();
  const saveState = sceneSaveState(page);
  await expect(saveState).toHaveText("Artwork saved · Blockout unsaved");
  await expect(saveState).toHaveText("Artwork saved · Blockout unsaved");
  const withArtwork = (await snapshot(page)).project.scenes[0];
  expect(withArtwork.blockout).toEqual(original.project.scenes[0].blockout);
  expect(withArtwork.tileLayers[0].tiles).toEqual([
    { tile: "floor", x: 2, y: 2, width: 1, height: 1 },
  ]);
  const floor = await starterLayerPixel(page, "floor");
  await toggleCollisionOverlay(page);
  await expect(collision).toHaveText("Blocked");
  await expect.poll(() => artworkLayerPixel(page)).toEqual(floor);
  await toggleCollisionOverlay(page);
  await inspectBlocker(artworkCanvas);
  await expect(collision).toHaveAttribute("title", blocker);
  await expect.poll(() => sceneCellPixel(page, 2, 2)).not.toEqual(floor);

  await chooseEditingMode(page, "Blockout");
  await page.getByRole("button", { name: "Eraser", exact: true }).click();
  await inspectBlocker();
  await page.mouse.down();
  await expect(collision).toHaveAttribute("title", openCell);
  await page.mouse.up();
  await expect(collision).toHaveAttribute("title", openCell);
  await blockoutCanvas.press("Control+z");
  await expect(collision).toHaveAttribute("title", blocker);
  await page.getByRole("button", { name: "Save blockout", exact: true }).click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const saved = await snapshot(page);
  expect(saved.project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 2, y: 2, width: 1, height: 1 },
  ]);
  expect(saved.project.scenes[0].tileLayers).toEqual(withArtwork.tileLayers);

  await reopenWorld(page);
  await open.click();
  await openCellInfo(page);
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await toggleCollisionOverlay(page);
  await inspectBlocker();
  await expect(collision).toHaveAttribute("title", blocker);
  expect(await snapshot(page)).toEqual(saved);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openSceneView(page);
  await expect(overlay).toBeVisible();
  expect(
    await overlay.evaluate(
      (button) =>
        button.getBoundingClientRect().right <=
        button.closest(".scene-desk").getBoundingClientRect().right,
    ),
  ).toBe(true);
  await overlay.press("Escape");

  await chooseSceneType(page, "Platformer");
  await openSceneView(page);
  await expect(overlay).toHaveAttribute("aria-pressed", "true");
  await overlay.press("Escape");
  await inspectBlocker();
  await expect(collision).toHaveAttribute("title", blocker);
  const withProfile = await snapshot(page);
  expect(withProfile.project.scenes[0]).toEqual({
    ...saved.project.scenes[0],
    blockout: { ...saved.project.scenes[0].blockout, profile: "platformer" },
  });
});

test("edits and moves a blocking footprint with undo and reopens the saved crate", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  const name = `Crate ${"with a long inventory description ".repeat(7).trim()}`;
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.actors.push({
      id: "crate",
      name,
      sprite: "starter:courier",
      width: 12,
      height: 16,
      x: 24,
      y: 24,
    });
    scene.blockout = {
      profile: "top-down",
      terrain: [{ kind: "blocked", x: 4, y: 3, width: 1, height: 1 }],
      elements: [],
    };
  });
  const readScene = async () => (await snapshot(page)).project.scenes[0];
  const before = await readScene();
  const open = page.getByRole("button", { name: "Open scene", exact: true });
  await open.click();
  await openCellInfo(page);
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const overlay = page.getByRole("button", { name: "Collision overlay", exact: true });
  await toggleCollisionOverlay(page);
  const collision = page.getByRole("status", { name: "Cell collision", exact: true });
  const canvas = page.getByLabel("Blockout canvas");
  const inspect = async (x, y = 3) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.move(point.x, point.y);
  };
  const crate = page.getByRole("button", { name: /Crate with a long inventory description/ });
  const dialog = page.getByRole("dialog", { name: "Move actor" });
  const enabled = dialog.getByRole("checkbox", { name: "Blocking footprint" });
  const undo = historyButton(page, "Undo");
  const redo = historyButton(page, "Redo");
  const move = async (x) => {
    await chooseEditingMode(page, "Sprites");
    await crate.click();
    await page.getByRole("button", { name: "Actor properties…", exact: true }).click();
    await dialog.getByLabel("X (pixels)", { exact: true }).fill(String(x));
    await save(dialog);
    await chooseEditingMode(page, "Blockout");
  };

  await inspect(3);
  await expect(collision).toHaveAttribute("title", "Tile 3, 3 · Open · No terrain blocker");
  await chooseEditingMode(page, "Sprites");
  await crate.click();
  await page.getByRole("button", { name: "Actor properties…", exact: true }).click();
  await expect(enabled).not.toBeChecked();
  await enabled.press("Space");
  await expect(enabled).toBeChecked();
  await dialog.getByLabel("Footprint X offset (px)").fill("1");
  await dialog.getByLabel("Footprint Y offset (px)").fill("2");
  await dialog.getByLabel("Footprint width (px)").fill("5");
  await dialog.getByLabel("Footprint height (px)").fill("4");
  await save(dialog);
  await chooseEditingMode(page, "Blockout");

  const canvasTop = () => canvas.evaluate((node) => node.getBoundingClientRect().top);
  await inspect(2);
  await expect(collision).toHaveAttribute("title", "Tile 2, 3 · Open · No terrain blocker");
  const top = await canvasTop();
  const nextClick = await tilePoint(page, 2, 2);
  await inspect(3);
  await expect(collision).toHaveAttribute("title", `Tile 3, 3 · Blocked Actor · ${name}`);
  expect(await canvasTop()).toBe(top);
  await page.mouse.click(nextClick.x, nextClick.y);
  await expect(collision).toHaveAttribute("title", "Tile 2, 2 · Blocked · Terrain · Solid ground");
  await undo.click();
  await expect(collision).toHaveAttribute("title", "Tile 2, 2 · Open · No terrain blocker");
  await inspect(2, 2);
  await expect(collision).toHaveAttribute("title", "Tile 2, 2 · Open · No terrain blocker");

  await move(32);
  await inspect(3);
  await expect(collision).toHaveAttribute("title", "Tile 3, 3 · Open · No terrain blocker");
  await inspect(4);
  const terrain = "Tile 4, 3 · Blocked · Terrain · Solid ground";
  await expect(collision).toHaveAttribute("title", `${terrain} Actor · ${name}`);
  await move(40);
  await inspect(4);
  await expect(collision).toHaveAttribute("title", terrain);
  await inspect(5);
  await expect(collision).toHaveAttribute("title", `Tile 5, 3 · Blocked Actor · ${name}`);

  await undo.click();
  await inspect(5);
  await expect(collision).toHaveAttribute("title", "Tile 5, 3 · Open · No terrain blocker");
  await inspect(4);
  await expect(collision).toHaveAttribute("title", `${terrain} Actor · ${name}`);
  await redo.click();
  await inspect(4);
  await expect(collision).toHaveAttribute("title", terrain);
  await inspect(5);
  await expect(collision).toHaveAttribute("title", `Tile 5, 3 · Blocked Actor · ${name}`);

  await chooseEditingMode(page, "Sprites");
  await crate.click();
  await page.getByRole("button", { name: "Actor properties…", exact: true }).click();
  await dialog.getByLabel("Footprint width (px)").fill("6");
  await save(dialog);
  expect((await readScene()).actors[1].footprint.width).toBe(6);

  await crate.click();
  await page.getByRole("button", { name: "Actor properties…", exact: true }).click();
  await enabled.uncheck();
  await save(dialog);
  await chooseEditingMode(page, "Blockout");
  await inspect(5);
  await expect(collision).toHaveAttribute("title", "Tile 5, 3 · Open · No terrain blocker");
  expect((await readScene()).actors[1].footprint).toBeUndefined();
  await undo.click();
  await inspect(5);
  await expect(collision).toHaveAttribute("title", `Tile 5, 3 · Blocked Actor · ${name}`);
  const saved = await readScene();
  expect(saved).toEqual({
    ...before,
    actors: [
      before.actors[0],
      {
        ...before.actors[1],
        x: 40,
        footprint: { x: 1, y: 2, width: 6, height: 4 },
      },
    ],
  });
  await reopenWorld(page);
  await open.click();
  await openCellInfo(page);
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await toggleCollisionOverlay(page);
  await inspect(5);
  await expect(collision).toHaveAttribute("title", `Tile 5, 3 · Blocked Actor · ${name}`);
  await chooseEditingMode(page, "Sprites");
  await expect(crate).toHaveAccessibleName(/\(40, 24\) px/);
  expect(await readScene()).toEqual(saved);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openSceneView(page);
  await expect(overlay).toBeVisible();
  await overlay.press("Escape");
  await crate.click();
  await page.getByRole("button", { name: "Actor properties…", exact: true }).click();
  await expect(enabled).toBeChecked();
  await expect(dialog.getByLabel("Footprint width (px)")).toHaveValue("6");
  await expect(dialog.getByLabel("Footprint Y offset (px)")).toHaveValue("2");
});

test("paints collision overrides, reveals their sources, and reopens the saved geometry", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.blockout = {
      profile: "top-down",
      terrain: [{ kind: "blocked", x: 2, y: 2, width: 2, height: 1 }],
    };
    scene.tileLayers = [
      { id: "floor", name: "Floor", tiles: [{ tile: "floor", x: 2, y: 2, width: 4, height: 1 }] },
    ];
    scene.actors.push({
      id: "crate",
      name: "Crate",
      sprite: "starter:courier",
      width: 12,
      height: 16,
      x: 32,
      y: 24,
      footprint: { x: 0, y: 0, width: 8, height: 8 },
    });
  });
  const original = (await snapshot(page)).project.scenes[0];
  const open = page.getByRole("button", { name: "Open scene", exact: true });
  await open.click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  await openCellInfo(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const tool = page.getByLabel("Collision override", { exact: true });
  const overlay = page.getByRole("button", { name: "Collision overlay", exact: true });
  const collision = page.getByRole("status", { name: "Cell collision", exact: true });
  const undo = historyButton(page, "Undo");
  const redo = historyButton(page, "Redo");
  const saveBlockout = page.getByRole("button", { name: "Save blockout", exact: true });
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const terrain = "Terrain · Solid ground";
  const hover = async (x) => {
    const point = await tilePoint(page, x, 2);
    await page.mouse.move(point.x, point.y);
  };
  const verify = async (x, readout) => {
    await hover(x);
    await expect(collision).toHaveAttribute("title", `Tile ${x}, 2 · ${readout}`);
  };
  const info = page.getByRole("region", { name: "Cell info" });
  const verifyOverride = async (x, rule, terrain, actor) => {
    await hover(x);
    await expect(info.locator(".scene-coordinates")).toHaveText(`Tile ${x}, 2`);
    await expect(info.getByText(rule, { exact: true })).toBeVisible();
    await expect(info.getByText(terrain, { exact: true })).toBeVisible();
    await expect(info.getByText("Crate", { exact: true })).toHaveCount(actor ? 1 : 0);
    await expect(info).not.toContainText("Underlying");
  };
  const clickCell = async (x) => {
    const point = await tilePoint(page, x, 2);
    await page.mouse.click(point.x, point.y);
  };
  await chooseCollisionBrush(page, "Force open");
  await openSceneView(page);
  await expect(overlay).toHaveAttribute("aria-pressed", "true");
  await overlay.press("Enter");
  await expect(overlay).toHaveAttribute("aria-pressed", "false");
  await overlay.press("Escape");
  await expect(tool).toHaveText("Force open");
  await expect(page.getByRole("button", { name: "Brush", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(saveBlockout).toBeDisabled();
  await clickCell(2);
  await expect(saveBlockout).toBeEnabled();
  await canvas.press("Control+z");
  await expect(saveBlockout).toBeDisabled();
  await openSceneView(page);
  await overlay.click();
  await expect(overlay).toHaveAttribute("aria-pressed", "true");
  await overlay.press("Escape");
  await verify(2, `Blocked · ${terrain}`);
  const blockedPixel = await sceneCellPixel(page, 2, 2);
  await stroke(page, 2, 2, 3, 2);
  await expect(info.getByText("Force open", { exact: true })).toBeVisible();
  await page.mouse.up();
  for (const x of [2, 3]) await verifyOverride(x, "Force open", "Solid ground");
  await expect.poll(() => sceneCellPixel(page, 2, 2)).not.toEqual(blockedPixel);

  await undo.click();
  await expect(saveBlockout).toBeDisabled();
  for (const x of [2, 3]) await verify(x, `Blocked · ${terrain}`);
  await redo.click();
  for (const x of [2, 3]) await verifyOverride(x, "Force open", "Solid ground");

  await chooseCollisionBrush(page, "Force blocked");
  await clickCell(5);
  await verifyOverride(5, "Force blocked", "Unpainted");
  const crate = page.getByRole("button", { name: /^Crate \(/ });
  const moveDialog = page.getByRole("dialog", { name: "Move actor" });
  const move = async (x) => {
    await chooseEditingMode(page, "Sprites");
    await crate.click();
    await page.getByRole("button", { name: "Actor properties…", exact: true }).click();
    await moveDialog.getByLabel("X (pixels)", { exact: true }).fill(String(x));
    await moveDialog.getByLabel("Y (pixels)", { exact: true }).fill("16");
    await save(moveDialog);
    await chooseEditingMode(page, "Blockout");
  };
  await move(24);
  await verifyOverride(3, "Force open", "Solid ground", true);
  await move(40);
  await verifyOverride(3, "Force open", "Solid ground");
  await verifyOverride(5, "Force blocked", "Unpainted", true);

  await chooseCollisionBrush(page, "Clear override");
  await hover(2);
  await page.mouse.down();
  await expect(collision).toHaveAttribute("title", `Tile 2, 2 · Blocked · ${terrain}`);
  await canvas.press("Escape");
  await expect(info.getByText("Force open", { exact: true })).toBeVisible();
  await page.mouse.up();
  await clickCell(2);
  await verify(2, `Blocked · ${terrain}`);
  const beforeSave = await snapshot(page);
  expect(beforeSave.project.scenes[0].blockout).toEqual(original.blockout);
  await page.route(
    "**/scenes/willow-bank/blockout",
    (route) =>
      route.fulfill({
        status: 500,
        body: "Blockout write failed",
      }),
    { times: 1 },
  );
  await saveBlockout.click();
  await expect(page.getByRole("alert")).toContainText("Blockout write failed");
  await verifyOverride(3, "Force open", "Solid ground");
  expect(await snapshot(page)).toEqual(beforeSave);
  await saveBlockout.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");

  const saved = await snapshot(page);
  expect(saved.project.scenes[0]).toEqual({
    ...original,
    blockout: {
      ...original.blockout,
      collisionOverrides: [
        { kind: "open", x: 3, y: 2, width: 1, height: 1 },
        { kind: "blocked", x: 5, y: 2, width: 1, height: 1 },
      ],
    },
    actors: [original.actors[0], { ...original.actors[1], x: 40, y: 16 }],
  });
  await reopenWorld(page);
  await open.click();
  await openCellInfo(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await toggleCollisionOverlay(page);
  await verify(2, `Blocked · ${terrain}`);
  await verifyOverride(3, "Force open", "Solid ground");
  await verifyOverride(5, "Force blocked", "Unpainted", true);
  expect(await snapshot(page)).toEqual(saved);

  await chooseCollisionBrush(page, "Clear override");
  await clickCell(3);
  await verify(3, `Blocked · ${terrain}`);
  await expect(saveBlockout).toBeEnabled();
  await sceneCommands(page).getByRole("button", { name: "Export scene", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export to Tiled", exact: true }).click();
  const archive = unzipSync(await readFile(await (await downloading).path()));
  const tiled = JSON.parse(Buffer.from(archive["willow-bank.tmj"]).toString("utf8"));
  const property = (record, name) => record.properties?.find((item) => item.name === name)?.value;
  expect(property(tiled, "cartquiltRevision")).toBe(saved.revision);
  expect(property(tiled, "movementProfile")).toBe("top-down");
  const blockout = tiled.layers.find(({ name }) => name === "Blockout").objects;
  expect(blockout).toContainEqual(
    expect.objectContaining({ type: "terrain", x: 16, y: 16, width: 16, height: 8 }),
  );
  expect(
    blockout
      .filter(({ type }) => type === "collision-override")
      .map((object) => ({
        x: object.x,
        y: object.y,
        width: object.width,
        height: object.height,
        kind: property(object, "cartquiltKind"),
      })),
  ).toEqual([
    { x: 24, y: 16, width: 8, height: 8, kind: "open" },
    { x: 40, y: 16, width: 8, height: 8, kind: "blocked" },
  ]);
  await verify(3, `Blocked · ${terrain}`);
  await expect(saveBlockout).toBeEnabled();

  await page.setViewportSize({ width: 1024, height: 768 });
  await tool.focus();
  await expect(tool).toBeFocused();
  await tool.press("f");
  await expect(tool).toHaveText("Force open");
  expect(
    await tool.evaluate(
      (node) =>
        node.getBoundingClientRect().right <=
        node.closest(".scene-desk").getBoundingClientRect().right,
    ),
  ).toBe(true);
});

test("renders collision override previews above a faded actor when zoomed and scrolled", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  const cell = { x: 11, y: 8 };
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.actors.push({
      id: "crate",
      name: "Crate",
      sprite: "crate.png",
      width: 8,
      height: 8,
      x: cell.x * 8,
      y: cell.y * 8,
      footprint: { x: 0, y: 0, width: 8, height: 8 },
    });
  });
  await cp(
    fileURLToPath(new URL("../../web/static/starter/floor.png", import.meta.url)),
    join(workspace.folder, "threadvale", "crate.png"),
  );
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  await openCellInfo(page);
  await chooseCollisionBrush(page, "Force open");
  const zoom = page.getByRole("button", { name: "Zoom in", exact: true });
  for (let index = 0; index < 4; index++) await zoom.click();
  const viewport = page.locator(".blockout-viewport");
  await viewport.evaluate((node) => node.scrollTo(240, 160));
  await expect
    .poll(() => viewport.evaluate((node) => [node.scrollLeft, node.scrollTop]))
    .toEqual([240, 160]);
  await setSceneReference(page, "Actors", true);
  await viewport.locator('[data-actor="crate"]').evaluate(async (image) => {
    await image.decode();
  });

  const collision = page.getByRole("status", { name: "Cell collision", exact: true });
  const point = await tilePoint(page, cell.x, cell.y);
  await page.mouse.move(point.x, point.y);
  await expect(collision).toHaveAttribute("title", "Tile 11, 8 · Blocked Actor · Crate");
  const blocked = await sceneCellPixel(page, cell.x, cell.y);
  await page.mouse.down();
  const info = page.getByRole("region", { name: "Cell info" });
  await expect(info.getByText("Force open", { exact: true })).toBeVisible();
  await expect(info.getByText("Crate", { exact: true })).toBeVisible();
  const preview = await sceneCellPixel(page, cell.x, cell.y);
  expect(preview).not.toEqual(blocked);
  await page.mouse.up();
  await expect(sceneDraftState(page)).toBeVisible();
  expect(await sceneCellPixel(page, cell.x, cell.y)).toEqual(preview);

  await toggleCollisionOverlay(page);
  await expect(collision).toHaveText("Open");
  const faded = await sceneCellPixel(page, cell.x, cell.y);
  expect(faded).not.toEqual(preview);
  const floor = await starterLayerPixel(page, "floor");
  expect(faded).not.toEqual(floor);
  await chooseEditingMode(page, "Sprites");
  await expect.poll(() => sceneCellPixel(page, cell.x, cell.y)).toEqual(floor);
});

test("inspects one-way platforms from the draft through undo, redo, and reopening", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.blockout = {
      profile: "top-down",
      terrain: [{ kind: "blocked", x: 5, y: 2, width: 1, height: 1 }],
      collisionOverrides: [{ kind: "open", x: 5, y: 2, width: 1, height: 1 }],
    };
  });
  const original = (await snapshot(page)).project.scenes[0];
  const open = page.getByRole("button", { name: "Open scene", exact: true });
  await open.click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  await openCellInfo(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const overlay = page.getByRole("button", { name: "Collision overlay", exact: true });
  const collision = page.getByRole("status", { name: "Cell collision", exact: true });
  const override = page.getByLabel("Collision override", { exact: true });
  const undo = historyButton(page, "Undo");
  const redo = historyButton(page, "Redo");
  const saveBlockout = page.getByRole("button", { name: "Save blockout", exact: true });
  const oneWay = "Landing only · Terrain · One-way platform";
  const openTile = "Open · No terrain blocker";
  const openFloor = "Force open";
  const blockedBranch = "Force blocked";
  const expectCell = async (x, description) => {
    const info = page.getByRole("region", { name: "Cell info" });
    await expect(info.locator(".scene-coordinates")).toHaveText(`Tile ${x}, 2`);
    if (description === "Force open" || description === "Force blocked") {
      await expect(collision).toHaveText(description === "Force open" ? "Open" : "Blocked");
      await expect(info.getByText(description, { exact: true })).toBeVisible();
      await expect(
        info.getByText(x === 5 ? "Solid ground" : "One-way platform", { exact: true }),
      ).toBeVisible();
    } else {
      await expect(collision).toHaveAttribute("title", `Tile ${x}, 2 · ${description}`);
    }
  };
  const inspect = async (x, description) => {
    const point = await tilePoint(page, x, 2);
    await page.mouse.move(point.x, point.y);
    await expectCell(x, description);
  };

  await openSceneView(page);
  await overlay.press("Enter");
  await expect(overlay).toBeFocused();
  await overlay.press("Escape");
  await inspect(5, openFloor);
  await chooseSceneType(page, "Platformer");
  await expect(override).toBeEnabled();
  await inspect(5, openFloor);
  await page.getByRole("button", { name: "One-way platform", exact: true }).click();
  await stroke(page, 3, 2, 4, 2);
  await expect(collision).toHaveAttribute("title", `Tile 4, 2 · ${oneWay}`);
  await page.mouse.up();
  await inspect(3, oneWay);
  await inspect(4, oneWay);
  const overlayPixel = (rowOffset) =>
    page.locator(".scene-collision-layer canvas").evaluate((canvas, rowOffset) => {
      const plane = canvas.closest(".blockout-plane");
      const viewport = plane.parentElement;
      const tile = plane.offsetWidth / 20;
      return Array.from(
        canvas
          .getContext("2d")
          .getImageData(
            3.5 * tile - viewport.scrollLeft,
            (2 + rowOffset) * tile - viewport.scrollTop,
            1,
            1,
          ).data,
      );
    }, rowOffset);
  const stripe = [139, 212, 250, 255];
  expect(await overlayPixel(0.1875)).toEqual(stripe);

  await undo.click();
  await inspect(3, openTile);
  await inspect(4, openTile);
  await redo.click();
  await inspect(3, oneWay);
  await inspect(4, oneWay);
  const cell = await tilePoint(page, 3, 2);
  for (const [name, description] of [
    ["Force open", "Force open"],
    ["Force blocked", blockedBranch],
    ["Clear override", oneWay],
  ]) {
    await chooseCollisionBrush(page, name);
    await page.mouse.move(cell.x, cell.y);
    await page.mouse.down();
    await expectCell(3, description);
    const center = await overlayPixel(0.5);
    if (name === "Clear override") {
      expect(center[3]).toBe(0);
      expect(await overlayPixel(0.1875)).toEqual(stripe);
    } else {
      expect(center[3]).toBeGreaterThan(0);
      expect(await overlayPixel(0.1875)).not.toEqual(stripe);
      if (name === "Force open") expect(center[1]).toBeGreaterThan(center[0]);
      else expect(center[0]).toBeGreaterThan(center[1]);
    }
    await page.mouse.up();
    await inspect(3, description);
  }
  await undo.click();
  await inspect(3, blockedBranch);
  expect((await snapshot(page)).project.scenes[0]).toEqual({
    ...original,
    blockout: { ...original.blockout, profile: "platformer" },
  });
  await saveBlockout.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const saved = await snapshot(page);
  expect(saved.project.scenes[0]).toEqual({
    ...original,
    blockout: {
      ...original.blockout,
      profile: "platformer",
      collisionOverrides: expect.arrayContaining([
        ...original.blockout.collisionOverrides,
        { kind: "blocked", x: 3, y: 2, width: 1, height: 1 },
      ]),
      terrain: [...original.blockout.terrain, { kind: "one-way", x: 3, y: 2, width: 2, height: 1 }],
    },
  });
  await reopenWorld(page);
  await open.click();
  await openCellInfo(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await toggleCollisionOverlay(page);
  await showSceneInspector(page, "Details");
  await expect(sceneTypeField(page)).toHaveAttribute("data-choice-value", "platformer");
  await showSceneInspector(page, "Editing");
  await inspect(3, blockedBranch);
  await inspect(4, oneWay);
  await inspect(5, openFloor);
  expect(await snapshot(page)).toEqual(saved);

  await page.setViewportSize({ width: 1024, height: 768 });
  await openSceneView(page);
  await overlay.focus();
  await expect(overlay).toBeFocused();
  await expect(overlay).toBeVisible();
  expect(
    await overlay.evaluate(
      (node) =>
        node.getBoundingClientRect().right <=
        node.closest(".scene-desk").getBoundingClientRect().right,
    ),
  ).toBe(true);
});
