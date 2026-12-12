import { historyButton } from "./helpers/history.mjs";
import { stageSpriteAt } from "./helpers/sprites.mjs";
import {
  chooseWorkbenchOption,
  chooseSourceSheet,
  chooseEditingMode,
  openCellInfo,
  openTileImportAction,
  sceneSaveState,
  sceneTypeField,
  showSceneInspector,
  switchScene,
} from "./helpers/scene-controls.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { artworkLayerMenu, artworkTile, selectArtworkLayer } from "./helpers/artwork-layers.mjs";
import {
  checkToolbarEscape,
  placeMarkerArea,
  stroke,
  tileEdgePixel,
  tilePoint,
} from "./helpers/canvas.mjs";
import { snapshot, reopenWorld, projectURL } from "./helpers/project.mjs";

test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } });

// Start and finish just beyond the outer edges of the requested cells.
async function encloseCells(page, x, y, endX, endY) {
  const dx = x <= endX ? 0.625 : -0.625;
  const dy = y <= endY ? 0.625 : -0.625;
  await stroke(page, x - dx, y - dy, endX + dx, endY + dy);
  await page.mouse.up();
}

async function openSelectionRoom(page, workspace) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = {
      profile: "top-down",
      terrain: [{ kind: "water", x: 3, y: 3, width: 2, height: 1 }],
    };
    room.tileLayers = [
      { id: "ground", name: "Ground", tiles: [{ tile: "floor", x: 1, y: 1, width: 4, height: 4 }] },
      { id: "detail", name: "Detail", tiles: [] },
    ];
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await openCellInfo(page);
  const commands = page.getByRole("group", { name: "Selection actions" });
  const areaTools = page.getByRole("group", { name: "Area tool" });
  const expectDisabledHint = async (name, reason, group = commands) => {
    const action = group.getByRole("button", { name, exact: true });
    await expect(action).toBeDisabled();
    await expect(action).toHaveAccessibleDescription(reason);
    await action.hover();
    await expect(group.getByRole("tooltip", { name: `${name} · ${reason}` })).toBeInViewport({
      ratio: 1,
    });
  };
  return { button, commands, areaTools, expectDisabledHint };
}

test("enables Copy, Cut, Duplicate, and Clear only for paint on the selected target @platform-parity", async ({
  page,
  workspace,
}) => {
  const { button, commands, areaTools, expectDisabledHint } = await openSelectionRoom(
    page,
    workspace,
  );
  const select = async (x, y, endX, endY) => {
    await stroke(page, x, y, endX, endY);
    await page.mouse.up();
  };
  const expectPaintActions = async (enabled) => {
    for (const name of ["Copy", "Cut", "Duplicate", "Clear"]) {
      await expect(button(name)).toBeEnabled({ enabled });
    }
  };
  const fillSelection = button("Fill selection");
  const fillHint = "Use Marquee to select an area first.";
  const fillTooltip = areaTools.getByRole("tooltip", {
    name: `Fill selection · ${fillHint}`,
    exact: true,
  });
  await expect(commands).toBeVisible();
  await expect(fillSelection).toBeDisabled();
  await expect(fillSelection).toHaveAccessibleDescription(fillHint);
  await fillSelection.hover();
  await expect(fillTooltip).toBeInViewport({ ratio: 1 });
  await page.mouse.move(0, 0);
  await button("Contiguous fill").press("ArrowRight");
  await expect(fillSelection).toBeFocused();
  await expect(fillTooltip).toBeVisible();
  await fillSelection.press("Enter");
  await expect(button("Freehand")).toHaveAttribute("aria-pressed", "true");
  const commandBounds = await commands.boundingBox();
  await expectPaintActions(false);
  await expect(button("Paste")).toBeDisabled();
  await expectDisabledHint("Copy", "Use Select / move or Marquee to select painted cells.");
  await expectDisabledHint("Paste", "Copy or cut terrain cells first.");
  await page.mouse.move(0, 0);
  await button("Copy").press("ArrowRight");
  await expect(button("Cut")).toBeFocused();
  await expect(
    commands.getByRole("tooltip", {
      name: "Cut · Use Select / move or Marquee to select painted cells.",
    }),
  ).toBeVisible();
  await button("Cut").press("Enter");
  await expect(button("Save blockout")).toBeDisabled();
  await button("Marquee").click();
  expect(await commands.boundingBox()).toEqual(commandBounds);
  await encloseCells(page, 1, 1, 2, 2);
  await expect(fillSelection).toBeDisabled();
  await expectPaintActions(false);
  const info = page.getByRole("region", { name: "Cell info" });
  await expect(info.getByRole("status", { name: "Selection" })).toHaveText("Selection -");
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const sceneURL = page.url();
  for (const key of ["Control+c", "Control+x", "Control+d", "Delete", "Backspace"]) {
    await canvas.press(key);
    await expect(page).toHaveURL(sceneURL);
    await expect(canvas).toBeFocused();
  }
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(button("Paste")).toBeDisabled();
  await expect(button("Save blockout")).toBeDisabled();
  await encloseCells(page, 5, 4, 4, 3);
  await expectPaintActions(true);
  await button("Cut").hover();
  await expect(commands.getByRole("tooltip", { name: "Cut (Ctrl/⌘+X)" })).toBeVisible();
  await button("Cut").click();
  await expectPaintActions(false);
  await expect(button("Paste")).toBeEnabled();
  await historyButton(page, "Undo").click();
  await expectPaintActions(true);
  await expect(historyButton(page, "Undo")).toBeDisabled();
  await expect(button("Save blockout")).toBeDisabled();
  await button("Brush").click();
  expect(await commands.boundingBox()).toEqual(commandBounds);
  await expect(button("Paste")).toBeEnabled();
  await chooseEditingMode(page, "Artwork");
  await expect(fillSelection).toHaveAccessibleDescription("Use Marquee to select an area first.");
  expect(await commands.boundingBox()).toEqual(commandBounds);
  await expectDisabledHint("Paste", "The clipboard contains terrain. Copy or cut artwork cells.");
  await expectPaintActions(false);
  await selectArtworkLayer(page, "detail");
  await button("Select / move").click();
  await select(1, 1, 2, 2);
  await expect(fillSelection).toBeEnabled();
  await expectPaintActions(false);
  await selectArtworkLayer(page, "ground");
  await button("Select / move").click();
  await select(1, 1, 2, 2);
  await expectPaintActions(true);
  await button("Copy").click();
  await expect(button("Paste")).toBeEnabled();
  await button("Eraser").click();
  expect(await commands.boundingBox()).toEqual(commandBounds);
  await expectPaintActions(true);
  await page.getByLabel("Artwork canvas", { exact: true }).press("Delete");
  await expectPaintActions(false);
  await historyButton(page, "Undo").click();
  await expectPaintActions(true);
  await artworkLayerMenu(page, "ground").click();
  await button("Lock layer").click();
  await expectPaintActions(false);
  await expectDisabledHint("Duplicate", "Unlock the active layer.");
  await expectDisabledHint("Paste", "Unlock the active layer.");
});

async function openLockedArtwork(page, workspace) {
  const controls = await openSelectionRoom(page, workspace);
  const { button } = controls;
  await chooseEditingMode(page, "Artwork");
  await selectArtworkLayer(page, "ground");
  await button("Eraser").click();
  await artworkLayerMenu(page, "ground").click();
  await button("Lock layer").click();
  const shapes = ["Freehand", "Rectangle", "Contiguous fill"];
  const canvasTools = page.getByRole("group", { name: "Canvas tools" });
  const editingTools = ["Select / move", "Marquee", "Brush", "Eraser"];
  return { ...controls, shapes, canvasTools, editingTools };
}

test("locked artwork explains unavailable selection and area tools @platform-parity", async ({
  page,
  workspace,
}) => {
  const { button, areaTools, expectDisabledHint, shapes, canvasTools, editingTools } =
    await openLockedArtwork(page, workspace);
  for (const name of editingTools)
    await expectDisabledHint(name, "Unlock the active layer.", canvasTools);
  await page.mouse.move(0, 0);
  await button("Eyedropper").press("ArrowRight");
  await expect(button("Brush")).toBeFocused();
  await expect(
    canvasTools.getByRole("tooltip", { name: "Brush · Unlock the active layer." }),
  ).toBeVisible();
  await button("Brush").press("Enter");
  await expect(button("Brush")).toHaveAttribute("aria-pressed", "false");
  for (const name of shapes) await expectDisabledHint(name, "Unlock the active layer.", areaTools);
  await page.mouse.move(0, 0);
  await button("Freehand").press("ArrowRight");
  await expect(button("Rectangle")).toBeFocused();
  await expect(
    areaTools.getByRole("tooltip", { name: "Rectangle · Unlock the active layer." }),
  ).toBeVisible();
  await button("Rectangle").press("Enter");
  await expect(button("Rectangle")).toHaveAttribute("aria-pressed", "false");
});

test("hidden artwork updates selection and area tools on unlock and show @platform-parity", async ({
  page,
  workspace,
}) => {
  const { button, areaTools, expectDisabledHint, shapes, canvasTools, editingTools } =
    await openLockedArtwork(page, workspace);
  await button("Hide Ground").click();
  await expect(button("Eyedropper")).toBeEnabled();
  await expectDisabledHint("Select / move", "Show and unlock the active layer.", canvasTools);
  await expectDisabledHint("Rectangle", "Show and unlock the active layer.", areaTools);
  await artworkLayerMenu(page, "ground").click();
  await button("Unlock layer").click();
  for (const name of editingTools)
    await expectDisabledHint(name, "Show the active layer.", canvasTools);
  for (const name of shapes) await expectDisabledHint(name, "Show the active layer.", areaTools);
  await button("Show Ground").click();
  for (const name of [...shapes, ...editingTools]) await expect(button(name)).toBeEnabled();
  await button("Brush").hover();
  await expect(canvasTools.getByRole("tooltip", { name: "Brush (B)", exact: true })).toBeVisible();
  await expect(button("Rectangle")).toHaveAttribute("aria-pressed", "false");
  await button("Rectangle").hover();
  await expect(
    areaTools.getByRole("tooltip", { name: "Rectangle (R)", exact: true }),
  ).toBeVisible();
});

test("places horizontal and vertical guides and a single-tile marker from their selection defaults", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = {
      profile: "top-down",
      terrain: [{ kind: "walkable", x: 2, y: 3, width: 7, height: 4 }],
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await button("Marquee").click();
  const dialog = page.getByRole("dialog", { name: "Add marker or guide" });
  const placements = [
    { x: 4, y: 3, width: 3, height: 1, kind: "section" },
    { x: 2, y: 4, width: 1, height: 3, kind: "section" },
    { x: 8, y: 6, width: 1, height: 1, kind: "player-spawn" },
  ];
  for (const { x, y, width, height, kind } of placements) {
    await encloseCells(page, x + width - 1, y + height - 1, x, y);
    await button("Add at selection").press("Enter");
    await expect(dialog.getByLabel("Marker or guide type")).toHaveValue(kind);
    await dialog.getByRole("button", { name: "Add to blockout" }).click();
  }
  await button("Save blockout").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const [room] = (await snapshot(page)).project.scenes;
  expect(room.blockout.elements).toEqual(
    expect.arrayContaining(placements.map((p) => expect.objectContaining(p))),
  );
});

test("places a marker on an empty tile by touch without painting terrain", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  const add = button("Add marker or guide");
  await add.tap();
  const tile = await tilePoint(page, 5, 3);
  await page.touchscreen.tap(tile.x, tile.y);
  const dialog = page.getByRole("dialog", { name: "Add marker or guide" });
  await expect(dialog.getByText("Tile (5, 3)")).toBeVisible();
  await expect(dialog.getByRole("spinbutton")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).tap();
  await expect(button("Save blockout")).toBeDisabled();
  await add.tap();
  await page.touchscreen.tap(tile.x, tile.y);
  await dialog.getByRole("button", { name: "Add to blockout" }).tap();
  await button("Save blockout").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const { blockout } = (await snapshot(page)).project.scenes[0];
  expect(blockout.elements).toMatchObject([
    { kind: "player-spawn", x: 5, y: 3, width: 1, height: 1 },
  ]);
  expect(blockout.terrain ?? []).toEqual([]);
});

test("stops selection erasing when the last selected terrain disappears", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = {
      profile: "top-down",
      terrain: [
        { kind: "water", x: 2, y: 2, width: 1, height: 1 },
        { kind: "pit", x: 8, y: 2, width: 1, height: 1 },
      ],
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = async (x, y) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  await button("Open scene").click();
  await button("Select / move").click();
  await click(2, 2);
  await button("Eraser").click();
  await button("Fill selection").click();
  await click(2, 2);
  await expect(button("Fill selection")).toBeDisabled();
  await click(8, 2);
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  await canvas.press("Enter");
  await canvas.press("Enter");
  await button("Save blockout").click();
  await expect
    .poll(async () => (await snapshot(page)).project.scenes[0].blockout.terrain)
    .toEqual([{ kind: "pit", x: 8, y: 2, width: 1, height: 1 }]);
});

test("Escape after clicking Copy clears the selection in both tabs", checkToolbarEscape);

test("keeps contiguous fill active when choosing terrain and respects connected cells", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = {
      profile: "top-down",
      terrain: [{ kind: "blocked", x: 3, y: 0, width: 1, height: room.height }],
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const clickCell = async (x, y) => {
    const p = await tilePoint(page, x, y);
    await page.mouse.click(p.x, p.y);
  };
  await button("Open scene").click();
  await openCellInfo(page);
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const save = button("Save blockout");
  const fill = button("Contiguous fill");
  await fill.click();
  await button("Water").click();
  await expect(fill).toHaveAttribute("aria-pressed", "true");
  await clickCell(1, 1);
  await save.click();
  const saveState = sceneSaveState(page);
  await expect(saveState).toHaveText("Saved");
  const room = (await snapshot(page)).project.scenes[0];
  const wall = { kind: "blocked", x: 3, y: 0, width: 1, height: room.height };
  const pool = { kind: "water", x: 0, y: 0, width: 3, height: room.height };
  expect(room.blockout.terrain).toEqual(expect.arrayContaining([wall, pool]));
  expect(room.blockout.terrain).toHaveLength(2);
  await clickCell(2, 2);
  await expect(save).toBeDisabled();
  await expect(page.getByText("This area already matches the fill.")).toBeVisible();

  await button("Eraser").click();
  await button("Select / move").click();
  await clickCell(1, 1);
  await canvas.press("g");
  await expect(button("Brush")).toHaveAttribute("aria-pressed", "true");
  await button("Walkable").click();
  await clickCell(3, 1);
  await expect(save).toBeDisabled();
  await expect(
    page.getByText("Fill inside the selection, or press Escape to clear it."),
  ).toBeVisible();
  await clickCell(1, 1);
  await expect(save).toBeEnabled();
  await historyButton(page, "Undo").click();
  await expect(save).toBeDisabled();
  await canvas.press("Escape");
  await expect(page.getByRole("status", { name: "Selection" })).toHaveText("Selection -");
  await clickCell(1, 1);
  await save.click();
  await expect(saveState).toHaveText("Saved");
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual(
    expect.arrayContaining([wall, { ...pool, kind: "walkable" }]),
  );
});

test("selects one Blockout cell or moves a marquee together in one undo step", async ({
  page,
  workspace,
}) => {
  const cell = (kind, x, y) => ({ kind, x, y, width: 1, height: 1 });
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = { profile: "top-down", terrain: [cell("water", 2, 2), cell("blocked", 3, 2)] };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await openCellInfo(page);
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const selection = page.getByRole("status", { name: "Selection" });
  const drag = async (x, y, endX, endY) => {
    await stroke(page, x, y, endX, endY);
    await page.mouse.up();
  };
  await canvas.press("v");
  await expect(button("Select / move")).toHaveAttribute("aria-pressed", "true");
  await drag(2, 2, 4, 3);
  await expect(selection).toHaveText("Selection 4, 3 · 1 × 1");
  await canvas.press("m");
  await expect(button("Marquee")).toHaveAttribute("aria-pressed", "true");
  await encloseCells(page, 5, 4, 3, 2);
  await expect(selection).toHaveText("Selection 2 cells");
  const gap = await tilePoint(page, 4, 2);
  await page.mouse.move(gap.x, gap.y);
  await expect(canvas).toHaveCSS("cursor", "crosshair");
  const painted = await tilePoint(page, 4, 3);
  await page.mouse.move(painted.x, painted.y);
  await expect(canvas).toHaveCSS("cursor", "grab");
  await button("Select / move").click();
  await drag(4, 3, 7, 4);
  await expect(selection).toHaveText("Selection 2 cells");
  const saveTerrain = async () => {
    await button("Save blockout").click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const terrain = (await snapshot(page)).project.scenes[0].blockout.terrain;
    expect(terrain).toHaveLength(2);
    return terrain;
  };
  expect(await saveTerrain()).toEqual(
    expect.arrayContaining([cell("water", 7, 4), cell("blocked", 6, 3)]),
  );
  await historyButton(page, "Undo").click();
  expect(await saveTerrain()).toEqual(
    expect.arrayContaining([cell("water", 4, 3), cell("blocked", 3, 2)]),
  );
  // Clicking the empty gap drops the whole group and releases the inspected tile.
  await page.mouse.click(gap.x, gap.y);
  await expect(selection).toHaveText("Selection -");
  await button("Selection options").press("Enter");
  await expect(button("Copy")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.locator(".scene-cell-outline")).toHaveCount(0);
  await drag(4, 2, 4, 3);
  await expect(selection).toHaveText("Selection -");
  await drag(4, 3, 4, 3);
  await expect(selection).toHaveText("Selection 4, 3 · 1 × 1");
  await canvas.press("ArrowLeft");
  await canvas.press("Enter");
  await expect(selection).toHaveText("Selection -");
  await canvas.press("ArrowUp");
  await canvas.press("Enter");
  await expect(selection).toHaveText("Selection 3, 2 · 1 × 1");
  await expect(button("Save blockout")).toBeDisabled();
});

test("clears a rejected Blockout move when selection changes or Escape cancels", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = {
      profile: "top-down",
      terrain: [
        { kind: "blocked", x: 0, y: 2, width: 1, height: 1 },
        { kind: "water", x: 3, y: 2, width: 1, height: 1 },
      ],
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await openCellInfo(page);
  await button("Select / move").click();
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const selection = page.getByRole("status", { name: "Selection" });
  const feedback = page.getByText("Keep the full selection inside the scene.", { exact: true });
  const boundary = await tilePoint(page, 0, 2);
  const rejectMove = async () => {
    await page.mouse.click(boundary.x, boundary.y);
    await canvas.press("Shift+ArrowLeft");
    await expect(feedback).toBeVisible();
    await expect(selection).toHaveText("Selection 0, 2 · 1 × 1");
    await expect(button("Save blockout")).toBeDisabled();
  };
  await rejectMove();
  const another = await tilePoint(page, 3, 2);
  await page.mouse.click(another.x, another.y);
  await expect(feedback).toBeHidden();
  await expect(selection).toHaveText("Selection 3, 2 · 1 × 1");

  await rejectMove();
  await canvas.press("Escape");
  await expect(feedback).toBeHidden();
  await expect(selection).toHaveText("Selection -");

  await rejectMove();
  await canvas.press("Shift+ArrowRight");
  await expect(feedback).toBeHidden();
  await expect(selection).toHaveText("Selection 1, 2 · 1 × 1");
  await expect(button("Save blockout")).toBeEnabled();
});

test("draws a free dashed marquee and selects only fully enclosed Blockout cells", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = {
      profile: "top-down",
      terrain: [
        { kind: "blocked", x: 0, y: 0, width: 1, height: 1 },
        { kind: "water", x: 2, y: 2, width: 6, height: 5 },
      ],
    };
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await openCellInfo(page);
  await page.getByRole("button", { name: "Marquee", exact: true }).click();
  const box = page.locator(".scene-marquee");
  const selection = page.getByRole("status", { name: "Selection" });
  // From the middle of (2, 2) to the middle of (6, 5), only (3..5, 3..4) fit.
  await stroke(page, 2, 2, 6, 5);
  await expect(box).toHaveCSS("border-top-style", "dashed");
  const bounds = await box.boundingBox();
  const end = await tilePoint(page, 6, 5);
  await page.mouse.move(end.x + 3, end.y + 2);
  await expect.poll(async () => (await box.boundingBox()).width).toBeCloseTo(bounds.width + 3);
  await expect(selection).toHaveText("Selection 3, 3 · 3 × 2");
  await page.mouse.up();
  await expect(box).toHaveCount(0);
  await expect(selection).toHaveText("Selection 3, 3 · 3 × 2");
  await stroke(page, 1, 1, 1.25, 1.25);
  await page.mouse.up();
  await expect(selection).toHaveText("Selection -");
  await encloseCells(page, 0, 0, 0, 0);
  await expect(selection).toHaveText("Selection 0, 0 · 1 × 1");
  await expect(page.getByRole("button", { name: "Save blockout" })).toBeDisabled();
});

test("shows a grab cursor only on selected terrain and leaves hovered marquee cells unhighlighted", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = { profile: "top-down", terrain: [] };
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await openCellInfo(page);
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const hover = async (x, y) => {
    const position = await tilePoint(page, x, y);
    await page.mouse.move(position.x, position.y);
  };
  await stroke(page, 4, 4, 4, 4);
  await page.mouse.up();
  await page.getByRole("button", { name: "Marquee", exact: true }).click();
  const info = page.getByRole("region", { name: "Cell info" });
  const selection = info.getByRole("status", { name: "Selection" });
  const terrain = info.getByText("Terrain", { exact: true });
  await expect(selection).toHaveText("Selection -");
  const terrainBounds = await terrain.boundingBox();
  await encloseCells(page, 3, 3, 5, 5);
  await hover(4, 4);
  await expect(selection).toHaveText("Selection 4, 4 · 1 × 1");
  expect(await terrain.boundingBox()).toEqual(terrainBounds);
  await expect(canvas).toHaveCSS("cursor", "grab");
  await hover(6, 4);
  await expect(canvas).toHaveCSS("cursor", "crosshair");
  expect(await tileEdgePixel(page, 6, 4)).not.toEqual([231, 251, 255, 255]);
  const restingEdge = await tileEdgePixel(page, 4, 4);
  await hover(4, 4);
  await expect(canvas).toHaveCSS("cursor", "grab");
  expect(await tileEdgePixel(page, 4, 4)).toEqual(restingEdge);
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile -");
  await hover(4, 4);
  await page.mouse.down();
  await hover(7, 4);
  await expect(canvas).toHaveCSS("cursor", "grabbing");
  await page.mouse.up();
  await expect(canvas).toHaveCSS("cursor", "grab");
  await hover(4, 4);
  await expect(canvas).toHaveCSS("cursor", "crosshair");
  await canvas.press("Escape");
  await expect(selection).toHaveText("Selection -");
  expect(await terrain.boundingBox()).toEqual(terrainBounds);
});

test("authors, copies and reopens a six-tile doorway with independent terrain, settings and layer drafts", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, (project) => {
    const [room, other] = project.scenes;
    room.tileLayers = [
      { id: "ground", name: "Ground", tiles: [{ tile: "floor", x: 2, y: 2, width: 2, height: 3 }] },
      { id: "doors", name: "Doors", tiles: [] },
    ];
    other.tileLayers = [{ id: "decor", name: "Decor", tiles: [] }];
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tap = async (x, y) => {
    const p = await tilePoint(page, x, y);
    await page.touchscreen.tap(p.x, p.y);
  };
  const drag = async (x, y, toX, toY) => {
    await stroke(page, x, y, toX, toY);
    await page.mouse.up();
  };
  await button("Open scene").click();
  await chooseEditingMode(page, "Artwork");
  const image = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 24;
    const ctx = canvas.getContext("2d");
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = `hsl(${i * 60} 100% 50%)`;
      ctx.fillRect((i % 2) * 8, Math.floor(i / 2) * 8, 8, 8);
    }
    return canvas.toDataURL().split(",")[1];
  });
  await openTileImportAction(page);
  const dialog = page.getByRole("dialog", { name: "Import artwork" });
  await dialog.getByLabel("PNG image").setInputFiles({
    name: "Quay doorway.png",
    mimeType: "image/png",
    buffer: Buffer.from(image, "base64"),
  });
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog).toBeHidden();
  await openTileImportAction(page);
  await dialog.getByLabel("PNG image").setInputFiles({
    name: "Quay lintel.png",
    mimeType: "image/png",
    buffer: Buffer.from(image, "base64"),
  });
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog).toBeHidden();
  const imported = await snapshot(page);
  const pack = imported.project.artworkImports[0];
  expect(new Set(pack.assets.map((a) => a.image)).size).toBe(6);
  await artworkLayerMenu(page, "ground").click();
  await button("Lock layer").click();
  await page.getByText("Sheet pattern", { exact: true }).click();
  await chooseSourceSheet(page, pack.id);
  await page.locator('[data-sheet-x="0"][data-sheet-y="0"]').press("Enter");
  await page.locator('[data-sheet-x="1"][data-sheet-y="2"]').press("Enter");
  await page.locator(".artwork-current-brush > summary").press("Enter");
  const brush = page.getByRole("status", { name: "Current brush" });
  await expect(brush.locator("strong")).toHaveText("Sheet pattern");
  await expect(brush.getByText("2 × 3 tiles", { exact: true })).toBeVisible();
  await expect(page.locator(".scene-artwork-action")).toHaveCount(0);
  const search = page.getByRole("searchbox", { name: "Search tiles by name or pack" });
  await search.fill("Quay lintel");
  await expect(page.locator("[data-tile-id]")).toHaveCount(6);
  await search.fill("missing pack");
  await expect(page.getByText("No matching tiles.")).toBeVisible();
  await expect(brush.getByText("2 × 3 tiles", { exact: true })).toBeVisible();
  await search.fill("");
  await tap(19, 13);
  await expect(page.getByRole("alert")).toContainText("inside the scene");
  await tap(2, 2);
  await historyButton(page, "Undo").click();
  await historyButton(page, "Redo").click();
  await button("Save artwork").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const saved = await snapshot(page);
  const motif = pack.assets.map((a) => ({
    tile: a.id,
    x: 2 + a.sourceCell.x,
    y: 2 + a.sourceCell.y,
    width: 1,
    height: 1,
  }));
  expect(saved.project.scenes[0].tileLayers[1].tiles).toEqual(motif);
  expect(saved.project.scenes[0].tileLayers[0]).toMatchObject({
    locked: true,
    tiles: imported.project.scenes[0].tileLayers[0].tiles,
  });
  await selectArtworkLayer(page, "ground");
  await expect(button("Eraser")).toBeDisabled();
  await expect(button("Select layer Ground")).toHaveAccessibleDescription("Locked");
  await expect(page.locator(".scene-artwork-action")).toHaveCount(0);
  await button("Eyedropper").click();
  const source = page.getByRole("button", { name: "Sample source", exact: true });
  const canvas = page.getByLabel("Artwork canvas", { exact: true });
  const action = page.locator(".scene-artwork-action");
  await expect(source).toHaveAttribute("data-choice-value", "active");
  await expect(action).toHaveCount(0);
  await expect(canvas).toHaveAccessibleDescription(/Enter to sample the active layer/);
  await chooseWorkbenchOption(source, "visible");
  await expect(action).toHaveCount(0);
  await expect(canvas).toHaveAccessibleDescription(/Enter to sample the top visible tile/);
  await tap(2, 2);
  await expect(artworkTile(page, pack.assets[0].id)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Source layer · Doors.", { exact: true })).toBeVisible();
  await selectArtworkLayer(page, "doors");
  await canvas.press("v");
  await drag(2, 2, 3, 4);
  await canvas.press("Control+c");
  await canvas.press("Control+v");
  await expect(action).toHaveText("Paste · 2 × 3");
  await canvas.press("Escape");
  expect((await snapshot(page)).revision).toBe(saved.revision);
  await switchScene(page, "Loom Yard");
  await chooseEditingMode(page, "Artwork");
  await canvas.press("Control+v");
  await tap(6, 4);
  await button("Save artwork").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect((await snapshot(page)).project.scenes[1].tileLayers[0].tiles).toEqual(
    motif.map((r) => ({ ...r, x: r.x + 4, y: r.y + 2 })),
  );
  await switchScene(page, "Willow Bank");
  await chooseEditingMode(page, "Blockout");
  await button("Rectangle").click();
  await drag(6, 6, 3, 5);
  await button("Marquee").click();
  await encloseCells(page, 3, 5, 6, 6);
  await button("Water").click();
  await button("Contiguous fill").click();
  await tap(4, 6);
  await chooseEditingMode(page, "Artwork");
  await selectArtworkLayer(page, "doors");
  await artworkTile(page, "rug").click();
  await tap(1, 1);
  await showSceneInspector(page, "Details");
  let releaseSave;
  const saveGate = new Promise((resolve) => {
    releaseSave = resolve;
  });
  await page.route(
    "**/api/project/scenes/willow-bank/blockout",
    async (route) => {
      await saveGate;
      await route.continue();
    },
    { times: 1 },
  );
  await chooseWorkbenchOption(sceneTypeField(page), "platformer");
  try {
    await expect(sceneTypeField(page)).toBeDisabled();
  } finally {
    releaseSave();
  }
  await expect(sceneTypeField(page)).toBeEnabled();
  const settings = await snapshot(page);
  expect(settings.project.scenes[0].blockout).toEqual({ profile: "platformer" });
  expect(settings.project.scenes[0].tileLayers).toEqual(saved.project.scenes[0].tileLayers);
  await expect(button("Save artwork")).toBeEnabled();
  await chooseEditingMode(page, "Blockout");
  await button("Save blockout").click();
  await expect(sceneSaveState(page)).toHaveText("Blockout saved · Artwork unsaved");
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual([
    { kind: "water", x: 3, y: 5, width: 4, height: 2 },
  ]);
  await chooseEditingMode(page, "Sprites");
  await openCellInfo(page);
  await tap(9, 8);
  await button("Edit Courier").click();
  const actor = page.getByRole("dialog", { name: "Move actor" });
  await actor
    .getByRole("button", { name: "Drag actor or nudge with arrow keys" })
    .press("ArrowRight");
  await actor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(actor).toBeHidden();
  await chooseEditingMode(page, "Artwork");
  await button("Save artwork").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const final = await snapshot(page);
  expect(final.project.scenes[0].actors[0]).toMatchObject({ id: "courier", x: 74 });
  await reopenWorld(page);
  await button("Open scene").click();
  await chooseEditingMode(page, "Artwork");
  await selectArtworkLayer(page, "ground");
  await expect(button("Eraser")).toBeDisabled();
  expect(await snapshot(page)).toEqual(final);
});

test("previews clipping and preserves connected geometry through anchored resize, undo and reopen", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, (p) => {
    const [room, other] = p.scenes;
    room.entrances = [{ id: "entry", name: "Arrival", x: 0, y: 0 }];
    room.options = { bounds: { x: 0, y: 1, width: 3, height: 4 } };
    room.actors[0].footprint = { x: 1, y: 2, width: 8, height: 8 };
    other.exits = [
      {
        id: "gate",
        name: "Gate",
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        destination: { sceneId: room.id, entranceId: "entry" },
      },
    ];
  });
  const baseline = await snapshot(page);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  async function openResize() {
    await showSceneInspector(page, "Details");
    await page.getByRole("button", { name: "Resize room…" }).click();
    return page.getByRole("dialog", { name: "Resize room" });
  }
  let d = await openResize();
  await d.getByLabel("Keep corner fixed").selectOption("bottom-right");
  await d.getByLabel("Width (tiles)").fill("18");
  await expect(d.getByRole("status")).toContainText("Entrances");
  await expect(d.getByRole("status")).toContainText("Camera bounds");
  await expect(d.getByRole("button", { name: "Resize room" })).toBeDisabled();
  await d.getByRole("button", { name: "Cancel" }).click();
  expect(await snapshot(page)).toEqual(baseline);
  d = await openResize();
  await d.getByLabel("Keep corner fixed").selectOption("bottom-right");
  await d.getByLabel("Width (tiles)").fill("23");
  await d.getByLabel("Height (tiles)").fill("16");
  await d.getByRole("button", { name: "Resize room" }).click();
  await expect(d).toBeHidden();
  const grown = await snapshot(page);
  expect(grown.project.scenes[0].entrances[0]).toMatchObject({ id: "entry", x: 3, y: 2 });
  expect(grown.project.scenes[0].options.bounds).toEqual({ x: 3, y: 3, width: 3, height: 4 });
  expect(grown.project.scenes[0].actors[0]).toMatchObject({
    id: "courier",
    x: 97,
    y: 82,
    footprint: baseline.project.scenes[0].actors[0].footprint,
  });
  expect(grown.project.scenes[1]).toEqual(baseline.project.scenes[1]);
  const endpoint = new URL("./api/project/scenes/willow-bank/actions", projectURL(page));
  const stale = await page.request.post(endpoint.href, {
    data: {
      baseRevision: baseline.revision,
      action: "resize",
      size: { width: 17, height: 16, anchor: "top-left" },
    },
  });
  expect(stale.status()).toBe(409);
  await expect(historyButton(page, "Undo")).toHaveAccessibleName("Undo resize · Scene");
  await historyButton(page, "Undo").click();
  await expect.poll(async () => (await snapshot(page)).project).toEqual(baseline.project);
  await expect(historyButton(page, "Redo")).toHaveAccessibleName("Redo resize · Scene");
  await historyButton(page, "Redo").click();
  await expect.poll(async () => (await snapshot(page)).project).toEqual(grown.project);
  await reopenWorld(page);
  expect((await snapshot(page)).project).toEqual(grown.project);
});

test("recovers a committed resize after repeated lost responses with one undo step", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const baseline = await snapshot(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await showSceneInspector(page, "Details");
  await button("Resize room…").click();
  const dialog = page.getByRole("dialog", { name: "Resize room" });
  await dialog.getByLabel("Width (tiles)").fill("23");
  await dialog.getByLabel("Keep corner fixed").selectOption("top-right");
  const apply = dialog.getByRole("button", { name: "Resize room" });
  await page.route(
    "**/scenes/*/actions",
    async (route) => {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      await route.abort();
    },
    { times: 2 },
  );
  await apply.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  const grown = await snapshot(page);
  expect(grown.project.scenes[0].width).toBe(23);
  expect(grown.project.scenes[0].actors[0].x).toBe(baseline.project.scenes[0].actors[0].x + 24);
  await apply.click();
  await expect(dialog).toBeHidden();
  expect((await snapshot(page)).revision).toBe(grown.revision);
  await page.route(
    "**/scenes/*/actions",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await historyButton(page, "Undo").click();
  await expect(historyButton(page, "Redo")).toBeEnabled();
  await expect(historyButton(page, "Undo")).toBeDisabled();
  expect((await snapshot(page)).project).toEqual(baseline.project);
  await historyButton(page, "Redo").click();
  await expect.poll(async () => (await snapshot(page)).project).toEqual(grown.project);
});

test("pans a staged selection and sprite, then edits a guide and actor at a shared tile", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, (p) => {
    const [room, other] = p.scenes;
    other.entrances = [{ id: "landing", name: "Landing", x: 1, y: 1 }];
    room.exits = [
      {
        id: "gate",
        name: "Gate",
        x: 9,
        y: 8,
        width: 1,
        height: 1,
        destination: { sceneId: other.id, entranceId: "landing" },
      },
    ];
    room.blockout = {
      profile: "top-down",
      terrain: [{ kind: "walkable", x: 9, y: 8, width: 2, height: 1 }],
      elements: [
        { id: "patrol", kind: "patrol", label: "Patrol", x: 9, y: 8, width: 2, height: 1 },
      ],
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await openCellInfo(page);
  const baseline = await snapshot(page);
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  await canvas.press("m");
  await encloseCells(page, 9, 8, 10, 8);
  await canvas.press("h");
  await expect(page.locator(".scene-blockout-action")).toHaveCount(0);
  await expect(canvas).toHaveAccessibleDescription(/arrow keys to pan/);
  const view = page.locator(".scene-view-menu > summary");
  const p = await tilePoint(page, 9, 8);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - 32, p.y - 24);
  await page.mouse.up();
  await canvas.press("Escape");
  await expect(button("Marquee")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Selection 9, 8 · 2 × 1")).toBeVisible();
  await view.click();
  await button("Tile grid").click();
  await expect(button("Tile grid")).toHaveAttribute("aria-pressed", "false");
  await button("Tile grid").press("Escape");
  await button("Fit scene").click();
  await canvas.press("Escape");
  await button("Select / move").click();
  const tile = await tilePoint(page, 9, 8);
  await page.mouse.click(tile.x, tile.y);
  // Cell info offers all overlapping objects using their individual stable IDs.
  await expect(button("Edit Courier")).toBeVisible();
  await expect(button("Edit Gate")).toBeVisible();
  await canvas.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Markers", exact: true }).click();
  await page.getByRole("menuitem", { name: "Edit Patrol", exact: true }).click();
  const guide = page.getByRole("dialog", { name: "Edit marker or guide" });
  const redrawGuide = guide.getByRole("button", { name: "Redraw guide on grid" });
  await redrawGuide.press("Enter");
  const picker = button("Place marker or guide on scene grid");
  await expect(picker).toBeFocused();
  await picker.press("ArrowLeft");
  await picker.press("ArrowLeft");
  await picker.press("Shift+ArrowRight");
  await picker.press("Shift+ArrowRight");
  await picker.press("Enter");
  await expect(guide.getByText("3 × 1 tiles at (7, 8)")).toBeVisible();
  await guide.getByRole("button", { name: "Apply changes" }).click();
  await canvas.press("Escape");
  await button("Add marker or guide").click();
  const marker = page.getByRole("dialog", { name: "Add marker or guide" });
  await placeMarkerArea(page, 0, 0);
  await expect(marker.getByText("Tile (0, 0)")).toBeVisible();
  await expect(marker.getByRole("spinbutton")).toHaveCount(0);
  await marker.getByRole("button", { name: "Add to blockout" }).click();
  expect((await snapshot(page)).revision).toBe(baseline.revision);
  await button("Save blockout").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const [room] = (await snapshot(page)).project.scenes;
  expect(room.blockout.elements[0]).toMatchObject({ id: "patrol", x: 7, width: 3 });
  expect(room.blockout.elements[1]).toMatchObject({ kind: "player-spawn", x: 0, y: 0 });
  await chooseEditingMode(page, "Sprites");
  await page.locator('[data-sprite-id="starter:courier"]').click();
  await stageSpriteAt(page, tile);
  const preview = page.getByRole("img", { name: "Sprite preview at (72, 64) px", exact: true });
  await expect(preview).toBeVisible();
  const spriteCanvas = page.getByLabel("Sprite canvas");
  await spriteCanvas.press("h");
  await spriteCanvas.press("ArrowRight");
  await spriteCanvas.press("Escape");
  await expect(preview).toBeVisible();
  await expect(button("Save placement")).toBeEnabled();
});

test("a stale settings save keeps terrain, placement and artwork drafts available", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, (p) => {
    p.scenes[0].tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const cell = async () => {
    const p = await tilePoint(page, 2, 2);
    await page.mouse.click(p.x, p.y);
  };
  await button("Open scene").click();
  await cell();
  await chooseEditingMode(page, "Sprites");
  await page.locator('[data-sprite-id="starter:courier"]').click();
  await cell();
  await chooseEditingMode(page, "Artwork");
  await artworkTile(page, "floor").click();
  await cell();
  await showSceneInspector(page, "Details");
  const baseline = await snapshot(page);
  const response = await page.request.put(
    new URL("./api/project/scenes/willow-bank/blockout", projectURL(page)).href,
    {
      data: {
        baseRevision: baseline.revision,
        blockout: {
          profile: "top-down",
          terrain: [{ kind: "pit", x: 4, y: 4, width: 1, height: 1 }],
        },
      },
    },
  );
  await expect(response).toBeOK();
  await chooseWorkbenchOption(sceneTypeField(page), "logo");
  await expect(page.getByRole("alert")).toContainText("Another writer saved this blockout");
  await expect(button("Save artwork")).toBeEnabled();
  await chooseEditingMode(page, "Sprites");
  await expect(button("Save sprites")).toBeEnabled();
  await chooseEditingMode(page, "Blockout");
  await expect(button("Save blockout")).toBeEnabled();
  await showSceneInspector(page, "Details");
  await expect(sceneTypeField(page)).toHaveAttribute("data-choice-value", "logo");
  expect((await snapshot(page)).project.scenes[0].blockout.terrain[0].kind).toBe("pit");
});

test("previews keyboard rectangles and selected fills on one artwork layer at zoom", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, (p) => {
    p.scenes[0].tileLayers = [
      {
        id: "reference",
        name: "Reference",
        locked: true,
        tiles: [{ tile: "floor", x: 0, y: 0, width: 6, height: 4 }],
      },
      { id: "surface", name: "Surface", tiles: [] },
    ];
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await chooseEditingMode(page, "Artwork");
  await artworkTile(page, "wall").click();
  await button("Zoom in").click();
  const canvas = page.getByLabel("Artwork canvas");
  const save = button("Save artwork");
  await canvas.focus();
  await canvas.press("r");
  await canvas.press("Enter");
  await canvas.press("ArrowRight");
  await canvas.press("ArrowDown");
  await canvas.press("Escape");
  await expect(save).toBeDisabled();
  await canvas.press("ArrowRight");
  await canvas.press("ArrowDown");
  await canvas.press("Enter");
  await canvas.press("ArrowLeft");
  await canvas.press("ArrowUp");
  await canvas.press("Enter");
  await expect(save).toBeEnabled();
  await canvas.press("Control+z");
  await expect(save).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const baseline = await snapshot(page);
  expect(baseline.project.scenes[0].tileLayers[1].tiles).toEqual([
    { tile: "wall", x: 0, y: 0, width: 2, height: 2 },
  ]);
  await canvas.press("v");
  await canvas.press("Enter");
  await canvas.press("ArrowRight");
  await canvas.press("Enter");
  await artworkTile(page, "rug").click();
  await button("Fill selection").click();
  await canvas.press("Enter");
  await canvas.press("Enter");
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const filled = await snapshot(page);
  expect(filled.project.scenes[0].tileLayers[1].tiles).toContainEqual({
    tile: "rug",
    x: 0,
    y: 0,
    width: 2,
    height: 1,
  });
  await canvas.press("e");
  await canvas.press("r");
  await canvas.press("Enter");
  await canvas.press("ArrowDown");
  await canvas.press("Enter");
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const room = (await snapshot(page)).project.scenes[0];
  expect(room.tileLayers[1].tiles).toEqual(
    expect.arrayContaining([
      { tile: "wall", x: 0, y: 1, width: 1, height: 1 },
      { tile: "rug", x: 0, y: 0, width: 1, height: 1 },
    ]),
  );
  expect(room.tileLayers[1].tiles).toHaveLength(2);
  expect(room.tileLayers[0]).toEqual(baseline.project.scenes[0].tileLayers[0]);
});
