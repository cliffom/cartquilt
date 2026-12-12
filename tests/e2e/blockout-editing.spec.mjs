import {
  chooseCollisionBrush,
  chooseEditingMode,
  chooseSceneType,
  openCellInfo,
  openSceneView,
  sceneDraftState,
  sceneSaveState,
  sceneTypeField,
  setSceneReference,
  showSceneInspector,
  toggleCollisionOverlay,
} from "./helpers/scene-controls.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { placeMarkerArea, stroke, tilePoint } from "./helpers/canvas.mjs";
import { save } from "./helpers/dialogs.mjs";
import { projectURL, reopenWorld, snapshot } from "./helpers/project.mjs";

test("hides blockout markers and guides independently of connections and the GBC viewport", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.entrances = [{ id: "entry", name: "Entry", x: 1, y: 1 }];
    scene.blockout = {
      profile: "top-down",
      terrain: [],
      elements: [
        { id: "start", kind: "player-spawn", x: 2, y: 2, width: 1, height: 1 },
        { id: "patrol", kind: "patrol", x: 3, y: 3, width: 3, height: 1 },
      ],
    };
  });
  const before = await snapshot(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await openSceneView(page);
  const guide = button("GBC viewport");
  await expect(guide.locator(".lucide-eye-off")).toBeVisible();
  await guide.press("Enter");
  await expect(guide.locator(".lucide-eye")).toBeVisible();
  const plane = page.locator(".blockout-plane");
  const spawn = plane.locator('[data-element="player-spawn"]');
  const patrol = plane.locator('[data-element="patrol"]');
  for (const tab of ["Artwork", "Sprites"]) {
    await chooseEditingMode(page, tab);
    await expect(spawn).toBeVisible();
    await expect(patrol).toBeVisible();
    await setSceneReference(page, "Blockout", false);
    await expect(spawn).toBeHidden();
    await expect(patrol).toBeHidden();
    await expect(plane.locator(".scene-marker-entrance")).toBeVisible();
    await expect(plane.locator(".scene-gbc-frame")).toBeVisible();
  }
  await chooseEditingMode(page, "Artwork");
  await expect(spawn).toBeHidden();
  await setSceneReference(page, "Blockout", true);
  await expect(spawn).toBeVisible();
  await expect(patrol).toBeVisible();
  await expect(button("Undo")).toBeDisabled();
  expect(await snapshot(page)).toEqual(before);
});

test("authors, edits, and removes saved blockout markers and guides", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const original = (await snapshot(page)).project.scenes[0];
  const open = page.getByRole("button", { name: "Open scene", exact: true });
  await open.click();
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await stroke(page, 4, 2, 6, 2);
  await page.mouse.up();
  const saveBlockout = page.getByRole("button", { name: "Save blockout", exact: true });
  const saved = sceneSaveState(page);
  await saveBlockout.click();
  await expect(saved).toHaveText("Saved");
  const terrain = (await snapshot(page)).project.scenes[0].blockout.terrain;

  await chooseSceneType(page, "Platformer");
  const markers = page
    .getByRole("complementary", { name: "Scene inspector" })
    .getByRole("region", { name: "Markers and guides" });
  const add = markers.getByRole("button", { name: "Add marker or guide", exact: true });
  const markerList = markers.locator("details");
  const markerListSummary = markerList.locator("summary");
  const dialog = page.getByRole("dialog");
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const spawn = page.locator('.scene-desk .blockout-overlays [data-element="player-spawn"]');
  const guide = page.locator('.scene-desk .blockout-overlays [data-element="patrol"]');
  await expect(markerList).toHaveJSProperty("open", false);
  await expect(markerListSummary).toHaveText("Markers 0");
  await expect(add).toBeVisible();
  await add.press("Enter");
  await placeMarkerArea(page, 2, 4);
  await dialog.getByRole("button", { name: "Add to blockout", exact: true }).click();
  await expect(spawn).toBeVisible();
  await expect(markerListSummary).toHaveText("Markers 1");
  await add.click();
  await placeMarkerArea(page, 6, 6, 3, 5);
  await dialog.getByLabel("Marker or guide type").selectOption("patrol");
  await dialog.getByLabel("Label", { exact: true }).fill("East patrol");
  await dialog.getByRole("button", { name: "Add to blockout", exact: true }).click();
  await expect(guide).toBeVisible();
  await expect(markerListSummary).toHaveText("Markers 2");
  await expect(markerList).toHaveJSProperty("open", false);
  await undo.click();
  await expect(guide).toHaveCount(0);
  await expect(spawn).toBeVisible();
  await redo.click();
  await expect(guide).toBeVisible();
  await saveBlockout.click();
  await expect(saved).toHaveText("Saved");
  const [spawnRecord, patrol] = (await snapshot(page)).project.scenes[0].blockout.elements;
  expect(spawnRecord).toMatchObject({ kind: "player-spawn", x: 2, y: 4, width: 1, height: 1 });
  expect(patrol).toMatchObject({
    kind: "patrol",
    label: "East patrol",
    x: 3,
    y: 5,
    width: 4,
    height: 2,
  });

  await reopenWorld(page);
  await open.click();
  await showSceneInspector(page, "Details");
  await expect(sceneTypeField(page)).toHaveAttribute("data-choice-value", "platformer");
  await showSceneInspector(page, "Editing");
  await expect(spawn).toBeVisible();
  await expect(guide).toBeVisible();
  await expect(markerList).toHaveJSProperty("open", false);
  await markerListSummary.press("Enter");
  await expect(markerList).toHaveJSProperty("open", true);
  await expect(add).toBeVisible();
  await markers.getByRole("button", { name: "East patrol (3, 5)", exact: true }).click();
  await expect(dialog.getByRole("spinbutton")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Redraw guide on grid" }).click();
  await placeMarkerArea(page, 10, 4, 12, 8);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(saveBlockout).toBeDisabled();
  const originalGuide = markers.getByRole("button", { name: "East patrol (3, 5)", exact: true });
  await expect(originalGuide).toBeFocused();
  await originalGuide.press("Enter");
  const kind = dialog.getByLabel("Marker or guide type");
  const label = dialog.getByLabel("Label", { exact: true });
  await kind.selectOption("player-spawn");
  await label.fill("Second spawn");
  await label.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("one player spawn");
  await label.focus();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toBeHidden();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(label).toBeFocused();
  await expect(label).toHaveValue("Second spawn");
  await expect(kind).toHaveValue("player-spawn");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await label.press("Escape");
  await expect(originalGuide).toBeFocused();
  await expect(saveBlockout).toBeDisabled();
  await originalGuide.click();
  await dialog.getByRole("button", { name: "Redraw guide on grid" }).click();
  await placeMarkerArea(page, 6, 7, 4, 5);
  await dialog.getByRole("button", { name: "Apply changes", exact: true }).click();
  await undo.click();
  await expect(originalGuide).toBeVisible();
  await expect(saveBlockout).toBeDisabled();
  await redo.click();
  await saveBlockout.click();
  await expect(saved).toHaveText("Saved");
  const blockout = (await snapshot(page)).project.scenes[0].blockout;
  expect(blockout).toEqual({
    profile: "platformer",
    terrain,
    elements: [spawnRecord, { ...patrol, x: 4, width: 3, height: 3 }],
  });
  await markers.getByRole("button", { name: "East patrol (4, 5)", exact: true }).click();
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(add).toBeFocused();
  await expect(guide).toHaveCount(0);
  await expect(markerListSummary).toHaveText("Markers 1");
  await undo.click();
  await expect(guide).toBeVisible();
  await redo.click();
  await saveBlockout.click();
  await expect(saved).toHaveText("Saved");
  await reopenWorld(page);
  await open.click();
  await expect(spawn).toBeVisible();
  await expect(guide).toHaveCount(0);
  const reopened = (await snapshot(page)).project.scenes[0];
  expect(reopened).toEqual({ ...original, blockout: { ...blockout, elements: [spawnRecord] } });
});

test("moving a player spawn through Add preserves its label while Edit can clear it", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const open = page.getByRole("button", { name: "Open scene", exact: true });
  const markers = page
    .getByRole("complementary", { name: "Scene inspector" })
    .getByRole("region", { name: "Markers and guides" });
  const add = markers.getByRole("button", { name: "Add marker or guide", exact: true });
  const dialog = page.getByRole("dialog");
  const label = dialog.getByLabel("Label", { exact: true });
  const saveBlockout = page.getByRole("button", { name: "Save blockout", exact: true });
  const saved = sceneSaveState(page);
  await open.click();
  await add.click();
  await placeMarkerArea(page, 0, 0);
  await label.fill("West landing");
  await dialog.getByRole("button", { name: "Add to blockout", exact: true }).click();
  await saveBlockout.click();
  await expect(saved).toHaveText("Saved");
  const [original] = (await snapshot(page)).project.scenes[0].blockout.elements;
  expect(original).toMatchObject({ kind: "player-spawn", label: "West landing" });

  await add.click();
  await placeMarkerArea(page, 2, 3);
  await expect(label).toHaveValue("");
  await dialog.getByRole("button", { name: "Add to blockout", exact: true }).click();
  await saveBlockout.click();
  await expect(saved).toHaveText("Saved");
  const moved = { ...original, x: 2, y: 3 };
  expect((await snapshot(page)).project.scenes[0].blockout.elements).toEqual([moved]);

  await reopenWorld(page);
  await open.click();
  await markers.locator("summary").press("Enter");
  await markers.getByRole("button", { name: "West landing (2, 3)", exact: true }).click();
  await expect(label).toHaveValue("West landing");
  await label.clear();
  const reposition = dialog.getByRole("button", { name: "Move marker on grid" });
  await reposition.click();
  await placeMarkerArea(page, 4, 5);
  await expect(dialog.getByText("Tile (4, 5)")).toBeVisible();
  await expect(label).toHaveValue("");
  await reposition.click();
  await page.keyboard.press("Escape");
  await expect(dialog.getByText("Tile (4, 5)")).toBeVisible();
  await dialog.getByRole("button", { name: "Apply changes", exact: true }).click();
  await saveBlockout.click();
  await expect(saved).toHaveText("Saved");
  await reopenWorld(page);
  await open.click();
  await markers.locator("summary").click();
  await expect(
    markers.getByRole("button", { name: "Player spawn (4, 5)", exact: true }),
  ).toBeVisible();
  const { label: _label, ...unlabeled } = moved;
  expect((await snapshot(page)).project.scenes[0].blockout.elements).toEqual([
    { ...unlabeled, x: 4, y: 5 },
  ]);
});

test("paints a Pump House wall from the named Blockout palette", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const sidebar = page.locator(".world-sidebar");
  const worldInspector = page.getByRole("complementary", { name: "World inspector" });
  await sidebar.getByRole("button", { name: "Sluice Walk", exact: true }).click();
  await worldInspector.getByRole("button", { name: "Add entrance", exact: true }).click();
  const entrance = page.getByRole("dialog", { name: "Add entrance", exact: true });
  await entrance.getByLabel("Name", { exact: true }).fill("A");
  await save(entrance, "Add entrance");

  await page.getByRole("button", { name: "New scene", exact: true }).click();
  const create = page.getByRole("dialog", { name: "New scene", exact: true });
  await create.getByLabel("Scene name").fill("Pump House");
  await save(create);
  await worldInspector.getByRole("button", { name: "Add exit", exact: true }).click();
  const exit = page.getByRole("dialog", { name: "Add exit", exact: true });
  await exit.getByLabel("Name", { exact: true }).fill("Exit B");
  await exit.getByLabel("X (tiles)", { exact: true }).fill("15");
  await exit.getByLabel("Y (tiles)", { exact: true }).fill("7");
  await exit.getByLabel("Width (tiles)", { exact: true }).fill("2");
  await expect(exit.getByLabel("Destination entrance").locator("option:checked")).toHaveText(
    "Sluice Walk · A",
  );
  await save(exit, "Create exit");
  const pumpPreview = page
    .getByLabel("World map canvas")
    .getByRole("button", { name: "Pump House", exact: true })
    .locator(".world-image");
  await expect(pumpPreview).toHaveAttribute("data-empty-grid", "true");
  await expect(pumpPreview.locator(".scene-marker-exit")).toBeVisible();
  const open = page.getByRole("button", { name: "Open scene", exact: true });
  await open.click();
  const inspector = page.getByRole("complementary", { name: "Scene inspector" });
  const palette = inspector.getByRole("group", { name: "Terrain palette" });
  await expect(palette.getByRole("button")).toHaveCount(7);
  const wall = palette.getByRole("button", { name: "Solid ground", exact: true });
  await palette.getByRole("button", { name: "Walkable", exact: true }).click();
  await expect(wall).toHaveAttribute("aria-pressed", "false");
  await wall.press("Enter");
  await expect(wall).toHaveAttribute("aria-pressed", "true");
  const tools = page.getByRole("group", { name: "Canvas tools" });
  const brush = tools.getByRole("button", { name: "Brush", exact: true });
  const eraser = tools.getByRole("button", { name: "Eraser", exact: true });
  const overlay = page.getByRole("button", { name: "Collision overlay", exact: true });
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  await openCellInfo(page);
  const collision = page.getByLabel("Cell collision", { exact: true });
  const override = inspector.getByLabel("Collision override", { exact: true });
  await openSceneView(page);
  await expect(overlay.locator(".lucide-eye-off")).toBeVisible();
  await overlay.press("Escape");
  await page.getByRole("button", { name: "Fit scene", exact: true }).press("Enter");
  await expect(page.getByRole("tooltip", { name: "Fit scene", exact: true })).toBeVisible();
  const canvasBounds = await canvas.boundingBox();
  const action = page.locator(".scene-blockout-action");
  await expect(brush).toHaveText("");
  await expect(eraser).toHaveText("");
  for (const tool of [brush, eraser]) {
    const { width, height } = await tool.boundingBox();
    expect(width).toBe(28);
    expect(height).toBe(28);
  }
  await brush.hover();
  await expect(page.getByRole("tooltip", { name: "Brush (B)", exact: true })).toBeVisible();
  await brush.press("Tab");
  await expect(eraser).toBeFocused();
  await expect(page.getByRole("tooltip", { name: "Eraser (E)", exact: true })).toBeVisible();
  await eraser.press("Enter");
  await expect(eraser).toHaveAttribute("aria-pressed", "true");
  await expect(brush).toHaveAttribute("aria-pressed", "false");
  await expect(action).toHaveCount(0);
  await brush.click();
  await expect(brush).toHaveAttribute("aria-pressed", "true");
  await expect(eraser).toHaveAttribute("aria-pressed", "false");
  await expect(action).toHaveCount(0);
  await expect(wall).toHaveAttribute("aria-pressed", "true");
  await openSceneView(page);
  await overlay.click();
  await expect(overlay.locator(".lucide-eye")).toBeVisible();
  await expect(overlay).toHaveAttribute("aria-pressed", "true");
  await overlay.press("Escape");

  const inspect = async (x, y, blocked) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.move(point.x, point.y);
    await expect(collision).toHaveAttribute(
      "title",
      `Tile ${x}, ${y} · ${blocked ? "Blocked · Terrain · Solid ground" : "Open · No terrain blocker"}`,
    );
    expect(await canvas.boundingBox()).toEqual(canvasBounds);
  };
  const inspectWall = async (blocked) => {
    for (let x = 4; x <= 15; x++) await inspect(x, 6, blocked);
  };

  await stroke(page, 4, 6, 15, 6);
  await page.mouse.up();
  await inspectWall(true);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await inspectWall(false);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await inspectWall(true);

  const next = await tilePoint(page, 4, 7);
  await toggleCollisionOverlay(page);
  await toggleCollisionOverlay(page);
  expect(await canvas.boundingBox()).toEqual(canvasBounds);
  const wallStart = await tilePoint(page, 4, 6);
  await palette.getByRole("button", { name: "Walkable", exact: true }).click();
  await canvas.press("i");
  await expect(page.getByRole("button", { name: "Eyedropper", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(action).toHaveCount(0);
  await expect(canvas).toHaveAccessibleDescription(/Enter to sample authored terrain/);
  await page.mouse.click(wallStart.x, wallStart.y);
  await expect(wall).toHaveAttribute("aria-pressed", "true");
  await expect(brush).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(next.x, next.y);
  await expect(page.locator(".scene-cell-info .scene-coordinates")).toHaveText("Tile 4, 7");
  await expect(collision).toHaveText("Open");
  await canvas.press("ArrowDown");
  await canvas.press("ArrowDown");
  await canvas.press("Enter");
  await expect(page.locator(".scene-cell-info .scene-coordinates")).toHaveText("Tile 4, 8");
  await expect(collision).toHaveText("Blocked");
  await inspect(4, 7, false);
  const exitArea = page.getByLabel("Exit area", { exact: true });
  const exitText = "Exit B → Sluice Walk · A";
  const exitPoint = await tilePoint(page, 16, 7);
  const overridePoint = await tilePoint(page, 12, 7);
  await chooseCollisionBrush(page, "Force open");
  await expect(action).toHaveCount(0);
  await expect(override).toHaveText("Force open");
  await expect(canvas).toHaveAccessibleDescription(/Enter applies Force open/);
  await page.mouse.click(overridePoint.x, overridePoint.y);
  const overrideResult = page
    .getByRole("region", { name: "Cell info" })
    .getByText("Force open", { exact: true });
  await expect(overrideResult).toBeVisible();
  await brush.click();
  await expect(override).toHaveText("Choose override…");
  await expect(brush).toHaveAttribute("aria-pressed", "true");
  await palette.getByRole("button", { name: "Walkable", exact: true }).click();
  await expect(action).toHaveCount(0);
  await expect(palette.getByRole("button", { name: "Walkable", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await stroke(page, 4, 7, 16, 7);
  await page.mouse.up();
  await page.mouse.move(overridePoint.x, overridePoint.y);
  await expect(overrideResult).toBeVisible();
  await page.mouse.move(exitPoint.x, exitPoint.y);
  await expect(page.locator(".scene-cell-info .scene-coordinates")).toHaveText("Tile 16, 7");
  await expect(collision).toHaveText("Open");
  await expect(exitArea).toHaveText(exitText);
  expect(await canvas.boundingBox()).toEqual(canvasBounds);
  await page.mouse.move(canvasBounds.x - 5, canvasBounds.y);
  await expect(exitArea).toHaveText(exitText);
  const beforeExit = await tilePoint(page, 14, 7);
  await page.mouse.click(beforeExit.x, beforeExit.y);
  await expect(exitArea).toBeEmpty();
  await canvas.press("ArrowRight");
  await expect(page.locator(".scene-cell-info .scene-coordinates")).toHaveText("Tile 15, 7");
  await expect(collision).toHaveText("Open");
  await expect(exitArea).toHaveText(exitText);
  await canvas.press("ArrowDown");
  await expect(exitArea).toBeEmpty();
  await wall.click();
  await canvas.press("ArrowUp");
  await expect(exitArea).toHaveText(exitText);
  expect(await canvas.boundingBox()).toEqual(canvasBounds);
  await page.screenshot({ path: testInfo.outputPath("pump-house-blockout-1440x900.png") });

  await page.getByRole("button", { name: "Save blockout", exact: true }).click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const saved = await snapshot(page);
  const blockout = saved.project.scenes.find(({ name }) => name === "Pump House").blockout;
  expect(blockout.terrain).toEqual([
    { kind: "blocked", x: 4, y: 6, width: 12, height: 1 },
    { kind: "blocked", x: 4, y: 8, width: 1, height: 1 },
    { kind: "walkable", x: 4, y: 7, width: 13, height: 1 },
  ]);
  expect(blockout.collisionOverrides).toEqual([{ kind: "open", x: 12, y: 7, width: 1, height: 1 }]);
  await reopenWorld(page);
  await page
    .locator(".world-sidebar")
    .getByRole("button", { name: "Pump House", exact: true })
    .click();
  await expect(pumpPreview).not.toHaveAttribute("data-empty-grid");
  await expect(pumpPreview.locator(".scene-marker-exit")).toBeVisible();
  await open.click();
  await openCellInfo(page);
  await toggleCollisionOverlay(page);
  await inspectWall(true);
  await inspect(4, 8, true);
  await page.mouse.move(exitPoint.x, exitPoint.y);
  await expect(exitArea).toHaveText(exitText);
  await page.mouse.move(overridePoint.x, overridePoint.y);
  await expect(exitArea).toBeEmpty();
  await expect(overrideResult).toBeVisible();
  expect(await snapshot(page)).toEqual(saved);
});

async function seedBlockoutScene(page, { id, name, width, height, blockout }) {
  const before = await snapshot(page);
  const api = new URL("./api/project/scenes", projectURL(page)).href;
  const created = await page.request.post(api, {
    data: { baseRevision: before.revision, sceneId: id, name, width, height },
  });
  await expect(created).toBeOK();
  const seeded = await page.request.put(`${api}/${id}/blockout`, {
    data: { baseRevision: (await created.json()).revision, blockout },
  });
  await expect(seeded).toBeOK();
  await reopenWorld(page);
  await page.locator(".world-sidebar").getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: "Open scene" }).click();
}

test("adds one tile to a dense blockout without repartitioning untouched terrain", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const before = await snapshot(page);
  const width = 16,
    height = 1024;
  const api = new URL("./api/project/scenes", projectURL(page)).href;
  const created = await page.request.post(api, {
    data: {
      baseRevision: before.revision,
      sceneId: "dense-yard",
      name: "Dense Yard",
      width,
      height,
    },
  });
  await expect(created).toBeOK();
  const terrain = [];
  for (let x = 0; x < 15; x += 2) terrain.push({ kind: "blocked", x, y: 0, width: 1, height });
  for (let y = 0; y < height; y += 2) {
    for (let x = 1; x < 14; x += 2) terrain.push({ kind: "blocked", x, y, width: 1, height: 1 });
  }
  expect(terrain).toHaveLength(3592);
  await seedBlockoutScene(page, {
    id: "dense-yard",
    name: "Dense Yard",
    width,
    height,
    blockout: { profile: "top-down", terrain },
  });
  await page.getByRole("button", { name: "Water", exact: true }).click();
  const point = await tilePoint(page, 15, 0, width);
  await page.mouse.click(point.x, point.y);
  const saveBlockout = page.getByRole("button", { name: "Save blockout" });
  await expect(saveBlockout).toBeEnabled();
  await saveBlockout.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const disk = await snapshot(page);
  expect(disk.project.scenes.find(({ id }) => id === "dense-yard").blockout.terrain).toEqual([
    ...terrain,
    { kind: "water", x: 15, y: 0, width: 1, height: 1 },
  ]);
});

test("compacts fragmented terrain losslessly when a new stroke exceeds the region cap", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const width = 64,
    height = 65;
  const terrain = [];
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width; x++) terrain.push({ kind: "blocked", x, y, width: 1, height: 1 });
  }
  expect(terrain).toHaveLength(4096);
  const elements = [{ id: "spawn", kind: "player-spawn", x: 1, y: 64, width: 1, height: 1 }];
  const blockout = { profile: "top-down", terrain, elements };
  await seedBlockoutScene(page, { id: "cap-yard", name: "Cap Yard", width, height, blockout });
  await page.getByRole("button", { name: "Water", exact: true }).click();
  const viewport = page.locator(".blockout-viewport");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect
    .poll(() => viewport.evaluate((view) => view.scrollHeight - view.clientHeight))
    .toBeGreaterThan(0);
  await viewport.evaluate((view) => {
    view.scrollTop = view.scrollHeight;
  });
  await expect.poll(() => viewport.evaluate((view) => view.scrollTop)).toBeGreaterThan(0);

  const point = await tilePoint(page, 0, 64, width);
  await page.mouse.click(point.x, point.y);
  const saveBlockout = page.getByRole("button", { name: "Save blockout" });
  await saveBlockout.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const savedBlockout = async () =>
    (await snapshot(page)).project.scenes.find(({ id }) => id === "cap-yard").blockout;
  expect(await savedBlockout()).toEqual({
    profile: "top-down",
    elements,
    terrain: [
      { kind: "blocked", x: 0, y: 0, width: 64, height: 64 },
      { kind: "water", x: 0, y: 64, width: 1, height: 1 },
    ],
  });

  await page.getByLabel("Blockout canvas").press("Control+z");
  await saveBlockout.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect(await savedBlockout()).toEqual(blockout);
});

test("cancels a queued save when the active stroke exceeds the region cap", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const width = 128,
    height = 65;
  const terrain = [];
  for (let y = 0; y < height - 1; y++) {
    for (let x = y % 2; x < width; x += 2) {
      if (x !== 0 || y !== 0) terrain.push({ kind: "blocked", x, y, width: 1, height: 1 });
    }
  }
  expect(terrain).toHaveLength(4095);
  await seedBlockoutScene(page, {
    id: "checker-yard",
    name: "Checker Yard",
    width,
    height,
    blockout: { profile: "top-down", terrain },
  });
  const before = await snapshot(page);
  await page.getByRole("button", { name: "Water", exact: true }).click();
  const viewport = page.locator(".blockout-viewport");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect
    .poll(() => viewport.evaluate((view) => view.scrollHeight - view.clientHeight))
    .toBeGreaterThan(0);
  await viewport.evaluate((view) => {
    view.scrollTop = view.scrollHeight;
  });
  await expect.poll(() => viewport.evaluate((view) => view.scrollTop)).toBeGreaterThan(0);

  const accepted = await tilePoint(page, 0, 64, width);
  await page.mouse.click(accepted.x, accepted.y);
  const saveBlockout = page.getByRole("button", { name: "Save blockout" });
  await expect(saveBlockout).toBeEnabled();

  const requests = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().endsWith("/checker-yard/blockout")) {
      requests.push(request.postDataJSON());
    }
  });
  const rejected = await tilePoint(page, 2, 64, width);
  await page.mouse.move(rejected.x, rejected.y);
  await page.mouse.down();
  await page.getByLabel("Blockout canvas").press("Control+s");
  expect(requests).toHaveLength(0);
  await page.mouse.up();

  await expect(page.getByRole("alert")).toHaveText(
    "A blockout supports up to 4096 terrain regions.",
  );
  await expect(sceneDraftState(page)).toBeVisible();
  await expect(saveBlockout).toBeEnabled();
  expect(await snapshot(page)).toEqual(before);
  expect(requests).toHaveLength(0);

  await saveBlockout.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect(requests).toHaveLength(1);
  expect(
    (await snapshot(page)).project.scenes.find(({ id }) => id === "checker-yard").blockout.terrain,
  ).toEqual([...terrain, { kind: "water", x: 0, y: 64, width: 1, height: 1 }]);
});

test("keeps Cell info in place when inspecting or leaving a tile across scene tabs", async ({
  page,
  workspace,
}, testInfo) => {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.blockout = {
      profile: "top-down",
      terrain: [
        { kind: "blocked", x: 0, y: 0, width: 1, height: 1 },
        { kind: "one-way", x: 1, y: 0, width: 1, height: 1 },
      ],
    };
    scene.tileLayers = [];
    scene.actors = [];
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const info = page.getByRole("region", { name: "Cell info" });
  const summary = info.locator("summary");
  const readout = info.getByRole("status", { name: "Selection" });
  const tools = page.getByRole("group", { name: "Canvas tools" });
  const dropper = tools.getByRole("button", { name: "Eyedropper", exact: true });
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  await expect(summary).toBeVisible();
  await expect(readout).toBeHidden();
  await expect(
    page
      .getByRole("complementary", { name: "Scene inspector" })
      .getByRole("button", { name: "Eyedropper" }),
  ).toHaveCount(0);
  await canvas.press("i");
  await canvas.press("ArrowRight");
  await canvas.press("ArrowLeft");
  await expect(dropper).toHaveAttribute("aria-pressed", "true");
  await canvas.press("Enter");
  await expect(tools.getByRole("button", { name: "Brush", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(readout).toBeHidden();
  await summary.press("Enter");
  await expect(readout).toBeVisible();
  await summary.press("Space");
  await expect(readout).toBeHidden();
  await summary.press("Enter");
  await canvas.press("Escape");
  await page.addStyleTag({ content: ".scene-inspector::-webkit-scrollbar { width: 14px; }" });
  for (const width of [1200, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    for (const tab of ["Blockout", "Artwork", "Sprites"]) {
      await chooseEditingMode(page, tab);
      await expect(info.locator(".scene-coordinates")).toHaveText("Tile -");
      await expect(info.locator("dd")).toHaveText(["-", "-", "-", "-", "-", "-", "-"]);
      if (tab === "Artwork")
        await expect(page.getByRole("group", { name: "Tile palette" })).toBeVisible();
      if (tab === "Sprites")
        await expect(page.getByText("Loading sprites…", { exact: true })).toBeHidden();
      await expect(info.getByRole("status", { name: "Selection" })).toHaveText("Selection -");
      const emptyBounds = await info.boundingBox();
      const tile = await tilePoint(page, 0, 0);
      await page.mouse.move(tile.x, tile.y);
      await expect(info.locator(".scene-coordinates")).toHaveText("Tile 0, 0");
      await expect(info.locator("dd")).toHaveText([
        "Solid ground",
        "Blocked",
        "None",
        "-",
        "-",
        "-",
        "-",
      ]);
      expect(await info.boundingBox()).toEqual(emptyBounds);
      if (width === 1200 && tab === "Blockout") {
        await info.screenshot({ path: testInfo.outputPath("solid-ground-cell-info.png") });
      }
      const platform = await tilePoint(page, 1, 0);
      await page.mouse.move(platform.x, platform.y);
      await expect(info.getByText("One-way platform", { exact: true })).toBeVisible();
      expect(await info.boundingBox()).toEqual(emptyBounds);
      const spacing = await info.evaluate((section) => {
        const sections = Array.from(
          section.closest(".scene-inspector").querySelectorAll("section.scene-inspector-section"),
        ).filter((candidate) => candidate.getClientRects().length > 0);
        const previous = sections[sections.indexOf(section) - 1];
        return {
          gap:
            section.querySelector("summary").getBoundingClientRect().top -
            previous.getBoundingClientRect().bottom,
          inset: parseFloat(getComputedStyle(previous).paddingTop),
        };
      });
      expect(spacing.gap, `${tab} at ${width}px`).toBeCloseTo(spacing.inset);
      await page.mouse.move(1, 1);
      await expect(info.locator(".scene-coordinates")).toHaveText("Tile -");
      await expect(info.locator("dd")).toHaveText(["-", "-", "-", "-", "-", "-", "-"]);
    }
  }
});

test("collapsing Cell info clears its outline and preserves explicit selection", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.blockout = {
      profile: "top-down",
      terrain: [{ kind: "water", x: 3, y: 3, width: 1, height: 1 }],
      elements: [
        { id: "note", kind: "note", label: "Selected note", x: 3, y: 3, width: 1, height: 1 },
      ],
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  const info = page.getByRole("region", { name: "Cell info", exact: true });
  const summary = info.locator("summary");
  const outline = page.locator(".scene-cell-outline");
  const inspected = await tilePoint(page, 5, 3);
  const inspect = async () => {
    await page.mouse.click(inspected.x, inspected.y, { button: "right" });
    await page.getByRole("menuitem", { name: "Cell info", exact: true }).click();
    await expect(info.locator(".scene-coordinates")).toHaveText("Tile 5, 3");
    await expect(outline).toHaveCSS("border-top-style", "solid");
  };

  await inspect();
  await summary.click();
  await expect(info.locator("details")).toHaveJSProperty("open", false);
  await expect(outline).toHaveCount(0);
  await expect(button("Copy")).toBeDisabled();

  await button("Select").click();
  const selected = await tilePoint(page, 3, 3);
  await page.mouse.click(selected.x, selected.y);
  await expect(button("Copy")).toBeEnabled();
  const selectionBounds = await outline.boundingBox();
  expect(selectionBounds).not.toBeNull();
  await inspect();
  expect(await outline.boundingBox()).not.toEqual(selectionBounds);
  await summary.press("Enter");
  await expect(info.locator("details")).toHaveJSProperty("open", false);
  await expect.poll(() => outline.boundingBox()).toEqual(selectionBounds);
  await expect(button("Copy")).toBeEnabled();
  await summary.click();
  await expect(info.getByRole("status", { name: "Selection" })).toHaveText(
    "Selection 3, 3 · 1 × 1",
  );
  await expect(info.getByRole("button", { name: "Edit Selected note" })).toBeVisible();
});

test("inspects overlapping cell contents independently of visibility and without editing", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.blockout = {
      profile: "top-down",
      terrain: [{ kind: "water", x: 3, y: 3, width: 2, height: 1 }],
      elements: [
        { id: "bridge", label: "Bridge", kind: "patrol", x: 3, y: 3, width: 3, height: 1 },
      ],
      collisionOverrides: [{ kind: "open", x: 4, y: 3, width: 1, height: 1 }],
    };
    Object.assign(scene.actors[0], { x: 39, y: 24 });
    scene.entrances = [{ id: "east", name: "East gate", x: 4, y: 3 }];
    scene.tileLayers = [
      {
        id: "ground",
        name: "Ground",
        hidden: true,
        tiles: [{ tile: "floor", x: 4, y: 3, width: 1, height: 1 }],
      },
    ];
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await openCellInfo(page);
  const info = page.getByRole("region", { name: "Cell info", exact: true });
  for (const tab of ["Blockout", "Artwork", "Sprites"]) {
    await chooseEditingMode(page, tab);
    const cell = await tilePoint(page, 4, 3);
    await page.mouse.move(cell.x, cell.y);
    await expect(info.locator(".scene-coordinates")).toHaveText("Tile 4, 3");
    await expect(info.getByRole("button", { name: "Place marker here" })).toHaveCount(0);
    await expect(info.getByRole("button", { name: /^Edit / })).toHaveCount(0);
    await expect(info.locator("dt")).toHaveText([
      "Terrain",
      "Collision",
      "Override",
      "Actors",
      "Markers and guides",
      "Entrances",
      "Artwork",
    ]);
    await expect(info.locator("dd")).toHaveText([
      "Water",
      "Open",
      "Force open",
      "Courier",
      "Bridge",
      "East gate",
      "Floor · Ground (hidden)",
    ]);
    await expect(page.locator(".scene-viewbar .scene-coordinates")).toHaveCount(0);
    const empty = await tilePoint(page, 0, 0);
    await page.mouse.move(empty.x, empty.y);
    await expect(info.locator("dd")).toHaveText(["Unpainted", "Open", "None", "-", "-", "-", "-"]);
  }
  await chooseEditingMode(page, "Blockout");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  const selected = await tilePoint(page, 4, 3);
  await page.mouse.click(selected.x, selected.y);
  const actions = info.getByRole("button", { name: /^Edit / });
  const inlineEdit = info.locator("dd").getByRole("button", { name: "Edit Bridge" });
  await expect(actions).toHaveText(["Edit Courier", "Edit East gate", "Bridge"]);
  const empty = await tilePoint(page, 0, 0);
  await page.mouse.move(empty.x, empty.y);
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile 4, 3");
  await expect(info.locator("dd")).toHaveText([
    "Water",
    "Open",
    "Force open",
    "Courier",
    "Bridge",
    "East gate",
    "Floor · Ground (hidden)",
  ]);
  await inlineEdit.hover();
  await expect(inlineEdit).toBeVisible();
  await inlineEdit.click();
  const dialog = page.getByRole("dialog", { name: "Edit marker or guide" });
  await expect(dialog).toBeVisible();
  await dialog.press("Escape");
  await expect(inlineEdit).toBeFocused();
  await page.mouse.click(selected.x, selected.y, { button: "right" });
  await page.getByRole("menuitem", { name: "Cell info", exact: true }).click();
  await expect(actions).toHaveText(["Edit Courier", "Edit East gate", "Bridge"]);
  await inlineEdit.click();
  await expect(dialog).toBeVisible();
  await dialog.press("Escape");
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile 4, 3");
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  await expect(inlineEdit).toBeFocused();
  await inlineEdit.press("Escape");
  await expect(info).toBeFocused();
  await expect(actions).toHaveCount(0);
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile -");

  await page.mouse.click(selected.x, selected.y);
  await page.mouse.move(empty.x, empty.y);
  await canvas.press("ArrowUp");
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile 4, 2");
  await expect(actions).toHaveCount(0);
  await canvas.press("ArrowDown");
  await expect(actions).toHaveText(["Edit Courier", "Edit East gate", "Bridge"]);
  await canvas.press("Escape");
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile 0, 0");
  await expect(actions).toHaveCount(0);
  await page.mouse.move(selected.x, selected.y);
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile 4, 3");
  await expect(actions).toHaveCount(0);
  await page.mouse.move(1, 1);
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile -");
  await expect(page.getByRole("button", { name: "Save blockout", exact: true })).toBeDisabled();
});
