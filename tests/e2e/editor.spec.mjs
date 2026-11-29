import { join } from "node:path";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, openExample, test } from "./fixtures.mjs";

const exampleGrid = { columns: 20, rows: 14 };

async function openDisclosure(details) {
  if (!(await details.evaluate((element) => element.open)))
    await details.locator("summary").click();
}

async function useLayerControl(page, name) {
  await openDisclosure(page.locator("#layer-switcher"));
  await page
    .getByRole("region", { name: "Scene layers" })
    .getByRole("button", { name, exact: true })
    .click();
}

async function tileCenter(card, x, y) {
  const bounds = await card.locator(".art").boundingBox();
  if (!bounds) throw Error("Scene grid is outside the viewport");
  return [
    bounds.x + (bounds.width * (x + 0.5)) / exampleGrid.columns,
    bounds.y + (bounds.height * (y + 0.5)) / exampleGrid.rows,
  ];
}

test("creates a project and scene, then reopens it from recents", async ({ page, workspace }) => {
  await page.goto(workspace.origin);
  await page.getByRole("button", { name: "New project", exact: true }).click();
  const project = page.getByRole("dialog", { name: "New project" });
  await project.getByLabel("Project name").fill("Fern Garden");
  await project.getByLabel("Project folder").fill(join(workspace.folder, "fern-garden"));
  await project.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveTitle("Fern Garden · Cartquilt");

  await page.getByRole("button", { name: "New scene" }).click();
  const scene = page.getByRole("dialog", { name: "New scene" });
  await expect(scene.getByLabel("Width in tiles")).toHaveValue("20");
  await expect(scene.getByLabel("Height in tiles")).toHaveValue("18");
  await scene.getByLabel("Scene name").fill("Greenhouse");
  await scene.getByRole("button", { name: "Create scene" }).click();
  const canvas = page.getByLabel("World map canvas");
  await expect(canvas.getByRole("button", { name: "Greenhouse" })).toBeVisible();

  await page.locator("#project-menu summary").click();
  await page.getByRole("button", { name: "Close project", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Close project?" })
    .getByRole("button", { name: "Close project" })
    .click();
  await expect(page).toHaveURL(`${workspace.origin}/`);
  await page
    .getByRole("region", { name: "Recent projects" })
    .getByRole("button", { name: /^Fern Garden/ })
    .click();
  await expect(canvas.getByRole("button", { name: "Greenhouse" })).toBeVisible();
});

test("links a multi-tile exit to a named entrance from the world map", async ({
  page,
  workspace,
}) => {
  await openExample(page, workspace);
  const canvas = page.getByLabel("World map canvas");
  const loom = canvas.getByRole("button", { name: "Loom Yard", exact: true });
  const willow = canvas.getByRole("button", { name: "Willow Bank", exact: true });
  const menu = page.getByRole("menu", { name: "Scene tile actions" });
  await page.mouse.click(...(await tileCenter(loom, 2, 8)), { button: "right" });
  await menu.getByRole("menuitem", { name: "Entrance" }).click();
  const entrance = page.getByRole("dialog", { name: "Add entrance" });
  await expect(entrance.getByLabel("Tile X")).toHaveValue("2");
  await expect(entrance.getByLabel("Tile Y")).toHaveValue("8");
  await entrance.getByLabel("Name", { exact: true }).fill("West gate");
  await entrance.getByRole("button", { name: "Save" }).click();
  await expect(loom.locator(".scene-marker-entrance")).toBeVisible();

  await page.mouse.move(...(await tileCenter(willow, 15, 8)));
  await page.mouse.down();
  await page.mouse.move(...(await tileCenter(willow, 13, 6)), { steps: 4 });
  await page.mouse.up();
  await expect(willow.locator(".scene-tile-selection")).toBeVisible();
  await page.mouse.move(...(await tileCenter(willow, 14, 7)));
  await expect(willow.locator(".scene-cell-hover")).toBeHidden();
  await page.mouse.click(...(await tileCenter(willow, 14, 7)), { button: "right" });
  await expect(menu.getByRole("menuitem", { name: "Entrance" })).toBeHidden();
  await menu.getByRole("menuitem", { name: "Exit" }).click();
  const exit = page.getByRole("dialog", { name: "Add exit" });
  await expect(exit.getByLabel("Tile X")).toHaveValue("13");
  await expect(exit.getByLabel("Tile Y")).toHaveValue("6");
  await expect(exit.getByLabel("Width in tiles")).toHaveValue("3");
  await expect(exit.getByLabel("Height in tiles")).toHaveValue("3");
  await exit.getByLabel("Name", { exact: true }).fill("East gate");
  await exit.getByLabel("Destination scene").selectOption({ label: "Loom Yard" });
  await exit.getByLabel("Destination entrance").selectOption({ label: "West gate" });
  await exit.getByRole("button", { name: "Save" }).click();
  await expect(willow.locator(".scene-marker-exit")).toBeVisible();

  await page.reload();
  await expect(willow.locator(".scene-marker-exit")).toBeVisible();
  await canvas
    .getByRole("button", { name: "Willow Bank · East gate → Loom Yard · West gate" })
    .click();
  const edit = page.getByRole("dialog", { name: "Edit exit" });
  await expect(edit.getByLabel("Name", { exact: true })).toHaveValue("East gate");
  await expect(edit.getByLabel("Width in tiles")).toHaveValue("3");
});

test("middle-drag pans over a card while header drag saves the card position", async ({
  page,
  workspace,
}) => {
  await openExample(page, workspace);
  const card = page
    .getByLabel("World map canvas")
    .getByRole("button", { name: "Willow Bank", exact: true });
  const plane = page.locator("#plane");
  const camera = await plane.evaluate((el) => getComputedStyle(el).transform);
  const initialLayout = await card.evaluate((el) => el.style.left);
  const [x, y] = await tileCenter(card, 5, 5);
  await page.mouse.move(x, y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(x + 28, y + 20, { steps: 4 });
  await page.mouse.up({ button: "middle" });
  await expect(plane).not.toHaveCSS("transform", camera);
  await expect(card).toHaveCSS("left", initialLayout);

  const header = await card.locator(".scene-card-header").boundingBox();
  if (!header) throw Error("Scene card header is outside the viewport");
  const start = { x: header.x + header.width / 2, y: header.y + header.height / 2 };
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/scenes/willow-bank/actions"),
  );
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 40, start.y + 24, { steps: 4 });
  await page.mouse.up();
  expect((await saved).ok()).toBe(true);
  await expect(page.locator("#status")).toHaveText("No unsaved scene edits");
  const updatedLayout = await card.evaluate((el) => el.style.left);
  expect(updatedLayout).not.toBe(initialLayout);
  await page.reload();
  await expect(card).toHaveCSS("left", updatedLayout);
});

test("paints, erases, and reopens a saved scene blockout", async ({ page, workspace }) => {
  await openExample(page, workspace);
  const card = page.getByLabel("World map canvas").getByRole("button", { name: "Willow Bank" });
  await card.dblclick();
  const canvas = page.getByLabel("Willow Bank scene canvas");
  await useLayerControl(page, "Blockout");
  const tools = page.getByRole("region", { name: "Blockout tools" });
  const saved = page.locator("#blockout-status");
  const brush = tools.getByLabel("Brush");
  const setup = tools.getByText("Setup", { exact: true });
  await setup.click();
  const movement = tools.getByLabel("Movement");
  await movement.focus();
  await movement.selectOption("platformer");
  await expect(saved).toHaveText("Blockout saved.");
  await expect(movement).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(tools.getByLabel("Movement")).toBeHidden();

  await brush.selectOption("walkable");
  await page.mouse.click(...(await tileCenter(canvas, 2, 2)));
  const ground = canvas.locator('[data-terrain="walkable"]');
  await expect(ground).toHaveCount(1);
  await expect(ground).toHaveAttribute("style", /left: 10%;/);

  await brush.selectOption("select");
  await page.mouse.click(...(await tileCenter(canvas, 2, 2)));
  await page.keyboard.down("Shift");
  await page.mouse.click(...(await tileCenter(canvas, 3, 3)));
  await page.keyboard.up("Shift");
  await expect(tools.locator("#blockout-selection-info")).toHaveText(
    "2×2 tiles · Walkable, Unpainted",
  );

  await brush.selectOption("blocked");
  await page.mouse.move(...(await tileCenter(canvas, 5, 4)));
  await page.mouse.down();
  await page.mouse.move(...(await tileCenter(canvas, 7, 5)), { steps: 4 });
  await page.mouse.up();
  const wall = canvas.locator('[data-terrain="blocked"]');
  await expect(wall).toHaveCount(1);
  await expect(wall).toHaveAttribute("style", /width: 15%;/);

  await brush.selectOption("player-spawn");
  await tools.getByLabel("Label").fill("Courier start");
  await page.mouse.click(...(await tileCenter(canvas, 5, 4)));
  await expect(canvas.locator('[data-element="player-spawn"]')).toHaveCount(1);

  await brush.selectOption("select");
  await page.mouse.click(...(await tileCenter(canvas, 5, 4)));
  await page.keyboard.down("Shift");
  await page.mouse.click(...(await tileCenter(canvas, 7, 5)));
  await page.keyboard.up("Shift");
  await expect(canvas.locator(".scene-tile-selection")).toBeVisible();
  await brush.selectOption("erase");
  await tools.getByRole("button", { name: "Apply to selection" }).click();
  await expect(wall).toHaveCount(0);
  await expect(canvas.locator(".scene-tile-selection")).toBeHidden();
  await expect(ground).toHaveCount(1);
  await expect(canvas.locator('[data-element="player-spawn"]')).toHaveCount(1);

  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  await undo.click();
  await expect(wall).toHaveCount(1);
  const snapshotURL = new URL("./api/project", page.url()).href;
  const restored = await page.request.get(snapshotURL);
  const scene = (await restored.json()).project.scenes.find((item) => item.id === "willow-bank");
  expect(scene.blockout.terrain.some((region) => region.kind === "blocked")).toBe(true);
  await redo.click();
  await expect(wall).toHaveCount(0);
  await expect(canvas.locator('[data-element="player-spawn"]')).toHaveCount(1);

  await brush.selectOption("one-way");
  await setup.click();
  await tools.getByLabel("Tile X", { exact: true }).fill("10");
  await tools.getByLabel("Tile Y", { exact: true }).fill("7");
  await tools.getByLabel("Width in tiles").fill("4");
  await tools.getByRole("button", { name: "Apply brush" }).click();
  await expect(canvas.locator('[data-terrain="one-way"]')).toHaveAttribute("style", /width: 20%;/);
  await page.keyboard.press("Escape");
  let releaseStroke;
  const heldStroke = new Promise((resolve) => {
    releaseStroke = resolve;
  });
  await page.route(
    "**/api/project/scenes/*/actions",
    async (route) => {
      await heldStroke;
      await route.continue();
    },
    { times: 1 },
  );
  await brush.selectOption("water");
  try {
    await page.mouse.click(...(await tileCenter(canvas, 1, 10)));
    await page.mouse.click(...(await tileCenter(canvas, 3, 10)));
    await expect(page.locator("#status")).toHaveText("Saving blockout…");
    expect(
      await page.evaluate(() => {
        const event = new Event("beforeunload", { cancelable: true });
        return !window.dispatchEvent(event);
      }),
    ).toBe(true);
    await page.locator("#project-menu summary").click();
    await page.getByRole("button", { name: "Close project", exact: true }).click();
    const close = page.getByRole("dialog", { name: "Close project?" });
    await expect(close).toContainText("Unsaved edits in this tab will be discarded.");
    await close.getByRole("button", { name: "Cancel" }).click();
  } finally {
    releaseStroke();
  }
  await expect(canvas.locator('[data-terrain="water"]')).toHaveCount(2);
  await expect(page.locator("#status")).toHaveText("No unsaved scene edits");
  await expect(undo).toBeEnabled();
  await canvas.press("Control+z");
  await expect(canvas.locator('[data-terrain="water"]')).toHaveCount(1);
  await expect(redo).toBeEnabled();
  await canvas.press("Control+Shift+z");
  await expect(canvas.locator('[data-terrain="water"]')).toHaveCount(2);
  await useLayerControl(page, "Show blockout");
  await expect(canvas.locator(".blockout-layer")).toHaveCount(0);
  await useLayerControl(page, "Show blockout");
  await expect(ground).toBeVisible();

  await page.reload();
  await card.dblclick();
  await expect(ground).toBeVisible();
  await expect(wall).toHaveCount(0);
  await expect(canvas.locator('[data-terrain="one-way"]')).toHaveCount(1);
  await expect(canvas.locator('[data-element="player-spawn"]')).toHaveCount(1);
  await useLayerControl(page, "Blockout");
  await setup.click();
  await expect(tools.getByLabel("Movement")).toHaveValue("platformer");
  await tools.getByText("Markers and guides", { exact: true }).click();
  await expect(tools.getByLabel("Movement")).toBeHidden();
  await expect(tools.getByText("Courier start · 5, 4")).toBeVisible();
});

test("switches editing layers on one grid and controls visibility independently", async ({
  page,
  workspace,
}) => {
  await openExample(page, workspace);
  const world = page.getByLabel("World map canvas");
  await world.getByRole("button", { name: "Willow Bank", exact: true }).dblclick();
  const canvas = page.getByLabel("Willow Bank scene canvas");
  const layers = page.getByRole("region", { name: "Scene layers" });
  const control = (name) => layers.getByRole("button", { name, exact: true });
  const switcher = layers.locator("#layer-switcher");
  const target = switcher.locator("summary");
  await expect(target).toHaveText("Editing artwork");
  await expect(control("Blockout")).toBeHidden();
  const coordinates = layers.getByText("Coordinates", { exact: true });
  const closedBounds = await coordinates.boundingBox();
  const icons = await layers.getByRole("group", { name: "Artwork editing tools" }).boundingBox();
  expect(closedBounds.y).toBeGreaterThanOrEqual(icons.y + icons.height);
  await coordinates.click();
  await expect(layers.getByRole("spinbutton", { name: "Tile X", exact: true })).toBeVisible();
  expect(await coordinates.boundingBox()).toEqual(closedBounds);
  await coordinates.click();
  await expect(page.getByLabel("Inspector", { exact: true }).locator(".preview")).toHaveCount(0);
  const stats = page.locator("#scene-info");
  await expect(stats.getByText("Dimensions")).toBeHidden();
  await stats.locator("summary").click();
  await expect(stats.getByText("Dimensions")).toBeVisible();
  await stats.locator("summary").click();
  await target.press("Enter");
  const stack = layers.getByRole("group", { name: "Scene layers", exact: true });
  await expect(stack.getByRole("button")).toHaveText(["Artwork", "", "Blockout", ""]);
  const overlays = layers.getByRole("group", { name: "Overlays" });
  await expect(overlays.getByRole("button", { name: "Connections", exact: true })).toBeVisible();
  await expect(target).toHaveText("Editing artwork");
  await expect(control("Artwork")).toHaveAttribute("aria-pressed", "true");
  const sceneTools = page.getByRole("group", { name: "Scene tools" });
  await expect(sceneTools.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect(sceneTools.getByRole("group", { name: "History" }).getByRole("button")).toHaveCount(
    2,
  );
  await page.getByRole("button", { name: "Zoom in" }).click();
  const gridBounds = await canvas.locator(".art").boundingBox();
  await useLayerControl(page, "Blockout");
  await expect(target).toHaveText("Editing blockout");
  await expect(target).toBeFocused();
  await expect(control("Artwork")).toBeHidden();
  await layers.getByLabel("Brush").selectOption("walkable");
  await page.mouse.click(...(await tileCenter(canvas, 5, 4)));
  const ground = canvas.locator('[data-terrain="walkable"]');
  await expect(ground).toHaveCount(1);
  const groundBounds = await ground.boundingBox();
  await useLayerControl(page, "Connections");
  await expect(target).toHaveText("Editing connections");
  await expect(layers.getByLabel("Brush")).toBeHidden();
  await control("Entrance").click();
  await page.mouse.click(...(await tileCenter(canvas, 5, 4)));
  const dialog = page.getByRole("dialog", { name: "Add entrance" });
  await dialog.getByLabel("Name", { exact: true }).fill("Doorway");
  await dialog.getByRole("button", { name: "Save" }).click();
  const entrance = canvas.locator(".scene-marker-entrance");
  await expect(entrance).toBeVisible();
  expect(await entrance.boundingBox()).toEqual(groundBounds);
  await useLayerControl(page, "Show blockout");
  await useLayerControl(page, "Show artwork");
  await expect(ground).toHaveCount(0);
  await expect(canvas.locator(".background")).toHaveCount(0);
  await expect(entrance).toBeVisible();
  await useLayerControl(page, "Blockout");
  await expect(ground).toBeVisible();
  await expect(canvas.getByRole("button", { name: "Entrance · Doorway" })).toHaveCount(0);
  await useLayerControl(page, "Show blockout");
  await expect(target).toHaveText("Blockout hidden");
  await expect(layers.getByLabel("Brush")).toBeHidden();
  await useLayerControl(page, "Show connections");
  await expect(entrance).toHaveCount(0);
  expect(await canvas.locator(".art").boundingBox()).toEqual(gridBounds);

  await page.setViewportSize({ width: 640, height: 720 });
  await page.getByRole("button", { name: "Layers & inspector" }).click();
  await useLayerControl(page, "Artwork");
  await expect(layers.getByRole("button", { name: "Choose asset" })).toBeVisible();
  await page
    .getByLabel("Inspector", { exact: true })
    .getByRole("button", { name: "Close" })
    .click();
  await page.getByRole("button", { name: "← World map" }).click();
  await expect(world.locator(".scene-marker-entrance")).toBeVisible();
});

test("reports a failed blockout save after opening another scene", async ({ page, workspace }) => {
  await openExample(page, workspace);
  const world = page.getByLabel("World map canvas");
  const willow = world.getByRole("button", { name: "Willow Bank", exact: true });
  const back = page.getByRole("button", { name: "← World map" });
  await willow.dblclick();
  const canvas = page.getByLabel("Willow Bank scene canvas");
  await useLayerControl(page, "Blockout");
  await page.getByLabel("Brush").selectOption("walkable");

  let releaseSave;
  const held = new Promise((resolve) => {
    releaseSave = resolve;
  });
  await page.route(
    "**/api/project/scenes/willow-bank/actions",
    async (route) => {
      await held;
      await route.fulfill({ status: 409, headers: { "Cartquilt-Conflict": "stale-revision" } });
    },
    { times: 1 },
  );
  try {
    await page.mouse.click(...(await tileCenter(canvas, 2, 2)));
    await expect(page.locator("#status")).toHaveText("Saving blockout…");
    await back.click();
    await world.getByRole("button", { name: "Loom Yard", exact: true }).dblclick();
  } finally {
    releaseSave();
  }

  const saveError = page
    .getByRole("alert")
    .filter({ hasText: "Could not save blockout for Willow Bank" });
  await expect(saveError).toBeVisible();
  await expect(saveError).toContainText("Reopen it to load the latest blockout.");
  await expect(page.locator("#status")).toHaveText("Blockout save failed");
  await back.click();
  await willow.dblclick();
  await expect(saveError).toBeVisible();
  await expect(canvas.locator('[data-terrain="walkable"]')).toHaveCount(0);

  await useLayerControl(page, "Blockout");
  await page.getByLabel("Brush").selectOption("walkable");
  await page.mouse.click(...(await tileCenter(canvas, 3, 3)));
  const terrain = canvas.locator('[data-terrain="walkable"]');
  await expect(terrain).toHaveCount(1);
  await expect(terrain).toHaveAttribute("style", /left: 15%;/);
  await expect(saveError).toBeVisible();
  await expect(page.locator("#status")).toHaveText("Blockout save failed");
  await page.getByRole("button", { name: "Dismiss blockout save warnings" }).click();
  await expect(saveError).toBeHidden();
  await expect(page.locator("#status")).toHaveText("No unsaved scene edits");
  await expect(canvas).toBeFocused();
});

test("zooms and fits the scene while keeping blockout strokes aligned", async ({
  page,
  workspace,
}) => {
  await openExample(page, workspace);
  const zoom = page.getByRole("group", { name: "Zoom controls" });
  const percentage = zoom.locator("#percentage");
  const fit = zoom.getByRole("button", { name: "Fit view" });
  await expect(fit.locator("svg")).toBeVisible();
  await expect(fit).toHaveText("");
  await zoom.getByRole("button", { name: "Zoom in" }).click();
  const worldZoom = await percentage.textContent();
  const world = page.getByLabel("World map canvas");
  await world.getByRole("button", { name: "Willow Bank", exact: true }).dblclick();
  const canvas = page.getByLabel("Willow Bank scene canvas");
  const art = canvas.locator(".art");
  await useLayerControl(page, "Blockout");
  await page.getByLabel("Brush").selectOption("walkable");
  await expect(percentage).toHaveText("100%");

  const xTile = 8;
  const yTile = 6;
  const [x, y] = await tileCenter(canvas, xTile, yTile);
  const before = await art.boundingBox();
  if (!before) throw Error("Expected the fitted artwork to be visible");
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -240);
  await expect(percentage).not.toHaveText("100%");
  const zoomed = await art.boundingBox();
  if (!zoomed) throw Error("Expected the zoomed artwork to be visible");
  expect(zoomed.width).toBeGreaterThan(before.width);
  const [zoomedX, zoomedY] = await tileCenter(canvas, xTile, yTile);
  expect(Math.abs(zoomedX - x)).toBeLessThan(1);
  expect(Math.abs(zoomedY - y)).toBeLessThan(1);

  await page.mouse.click(x, y);
  const paint = canvas.locator('[data-terrain="walkable"]');
  await expect(paint).toHaveAttribute("style", /left: 40%;/);
  await page.mouse.move(x, y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(x + 36, y + 18, { steps: 4 });
  await page.mouse.up({ button: "middle" });
  const panned = await art.boundingBox();
  if (!panned) throw Error("Expected the panned artwork to be visible");
  expect(panned.x - zoomed.x).toBeCloseTo(36, 0);
  expect(panned.y - zoomed.y).toBeCloseTo(18, 0);

  await page.getByRole("button", { name: "← World map" }).click();
  await expect(percentage).toHaveText(worldZoom);
  await world.getByRole("button", { name: "Willow Bank", exact: true }).dblclick();
  await expect(percentage).toHaveText("100%");
  const fitted = await art.boundingBox();
  const viewport = await canvas.boundingBox();
  if (!fitted || !viewport) throw Error("Expected the artwork to fit within the canvas");
  expect(fitted.x + fitted.width / 2).toBeCloseTo(viewport.x + viewport.width / 2, 0);
  expect(fitted.y + fitted.height / 2).toBeCloseTo(viewport.y + viewport.height / 2, 0);

  await canvas.press("=");
  await expect(canvas).toBeFocused();
  await expect(canvas).toHaveCSS("outline-style", "none");
  await expect(percentage).toHaveText("120%");
  await fit.click();
  await expect(percentage).toHaveText("100%");
  await canvas.press("=");
  await expect(percentage).toHaveText("120%");
  await canvas.press("f");
  await expect(percentage).toHaveText("100%");
});

test("paints a layered room, places the Courier, and reopens the saved artwork", async ({
  page,
  workspace,
}) => {
  await openExample(page, workspace);
  const projectTiles = join(workspace.folder, "threadvale", "assets", "tiles");
  await mkdir(projectTiles, { recursive: true });
  await cp(
    new URL("../../web/static/starter/rug.png", import.meta.url),
    join(projectTiles, "Quilt-square.png"),
  );
  await page.getByRole("button", { name: "New scene" }).click();
  const dialog = page.getByRole("dialog", { name: "New scene" });
  await dialog.getByLabel("Scene name").fill("Doorway Room");
  await dialog.getByLabel("Height in tiles").fill(String(exampleGrid.rows));
  await dialog.getByRole("button", { name: "Create scene" }).click();
  const card = page
    .getByLabel("World map canvas")
    .getByRole("button", { name: "Doorway Room", exact: true });
  await card.dblclick();
  const canvas = page.getByLabel("Doorway Room scene canvas");
  const tools = page.getByRole("region", { name: "Artwork tools" });
  const layers = tools.getByRole("list", { name: "Tile layers", exact: true });
  const library = page.getByRole("dialog", { name: "Asset library" });
  async function selectAsset(name, kind = "tile") {
    await tools.getByRole("button", { name: "Choose asset" }).click();
    await library.getByLabel("Asset type").selectOption(kind);
    await library.getByRole("searchbox", { name: "Search assets" }).fill(name);
    await library.getByRole("button", { name, exact: true }).click();
    await library
      .getByRole("button", { name: kind === "tile" ? "Use tile" : "Use sprite" })
      .click();
  }
  const clickTile = async (x, y) => page.mouse.click(...(await tileCenter(canvas, x, y)));
  const dragTiles = async (x, y, endX, endY) => {
    await page.mouse.move(...(await tileCenter(canvas, x, y)));
    await page.mouse.down();
    await page.mouse.move(...(await tileCenter(canvas, endX, endY)), { steps: 4 });
    await page.mouse.up();
  };
  const addLayer = async (name) => {
    await tools.getByRole("button", { name: "New tile layer" }).click();
    await tools.getByLabel("New tile layer name").fill(name);
    await tools.getByRole("button", { name: "Add layer" }).click();
    await expect(layers.getByRole("button", { name, exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  };

  await useLayerControl(page, "Blockout");
  await page.getByLabel("Brush").selectOption("blocked");
  await clickTile(4, 3);
  const blocked = canvas.locator('[data-terrain="blocked"]');
  await expect(blocked).toHaveCount(1);

  await useLayerControl(page, "Artwork");
  await addLayer("Room");
  const chooseAsset = tools.getByRole("button", { name: "Choose asset", exact: true });
  const chooseTooltip = tools.locator("#choose-artwork-asset-label");
  await expect(chooseAsset.locator("use")).toHaveAttribute("href", "#icon-library");
  await expect(chooseTooltip).toBeHidden();
  await chooseAsset.hover();
  await expect(chooseTooltip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chooseTooltip).toBeHidden();
  await page.mouse.move(0, 0);
  await chooseAsset.press("Tab");
  const selectMove = tools.getByRole("button", { name: "Select & move", exact: true });
  await expect(selectMove).toBeFocused();
  await expect(selectMove).toHaveAttribute("aria-pressed", "true");
  await expect(tools.locator("#select-artwork-label")).toBeVisible();
  await selectAsset("Floor");
  const paint = tools.getByRole("button", { name: "Paint", exact: true });
  const swatch = chooseAsset.locator("img");
  await expect(paint).toHaveAttribute("aria-pressed", "true");
  await expect(swatch).toHaveAttribute("src", "/starter/floor.png");
  await selectMove.click();
  await expect(paint).toHaveAttribute("aria-pressed", "false");
  await paint.click();
  await expect(library).toBeHidden();
  await page.mouse.move(...(await tileCenter(canvas, 4, 3)));
  const ghost = canvas.locator(".artwork-placement-preview");
  await expect(ghost.locator("img")).toHaveAttribute("src", "/starter/floor.png");
  await expect(canvas.locator(".art")).toHaveCSS("cursor", "crosshair");
  await dragTiles(4, 3, 10, 8);
  await expect(canvas.locator('[data-tile="floor"]')).toHaveCount(1);
  await selectAsset("Wall");
  await dragTiles(4, 3, 10, 3);
  await expect(canvas.locator('[data-tile="wall"]')).toHaveCount(1);
  await selectAsset("Doorway");
  await clickTile(7, 3);
  await expect(canvas.locator('[data-tile="doorway"]')).toHaveCount(1);
  await expect(canvas.locator('[data-tile="wall"]')).toHaveCount(2);

  await addLayer("Decor");
  await selectAsset("Quilt square");
  await clickTile(6, 5);
  await clickTile(7, 5);
  const rug = canvas.locator('[data-tile="tile:Quilt-square.png"]');
  await expect(rug).toHaveCount(2);
  const eraseTile = tools.getByRole("button", { name: "Erase tile" });
  await eraseTile.click();
  await expect(eraseTile).toHaveAttribute("aria-pressed", "true");
  await expect(canvas.locator(".art")).toHaveCSS("cursor", /eraser-cursor\.svg.*crosshair/);
  expect((await page.request.get(new URL("/eraser-cursor.svg", page.url()).href)).ok()).toBe(true);
  await page.keyboard.down("Shift");
  await clickTile(5, 5);
  await clickTile(6, 5);
  await page.keyboard.up("Shift");
  const selectedArea = canvas.locator(".scene-tile-selection");
  await expect(selectedArea).toBeVisible();
  await dragTiles(5, 5, 6, 5);
  await expect(rug).toHaveCount(1);
  await expect(selectedArea).toBeHidden();
  await expect(canvas.locator(".tile-drag-preview")).toHaveCount(0);
  await expect(tools.getByRole("button", { name: "Apply to selection" })).toBeHidden();
  await paint.click();
  await expect(chooseAsset).toHaveAccessibleDescription("Quilt square");
  const sample = page.getByRole("menuitem", { name: "Use tile as brush" });
  const contextAt = async (x, y) =>
    page.mouse.click(...(await tileCenter(canvas, x, y)), { button: "right" });
  await contextAt(6, 5);
  await expect(page.getByRole("menu", { name: "Scene tile actions" })).toBeVisible();
  await expect(sample).toBeHidden();
  await page.keyboard.press("Escape");
  await layers.getByRole("button", { name: "Room", exact: true }).click();
  await contextAt(7, 5);
  await sample.click();
  await expect(chooseAsset).toHaveAccessibleDescription("Floor");
  await expect(paint).toHaveAttribute("aria-pressed", "true");
  await layers.getByRole("button", { name: "Decor", exact: true }).click();
  await addLayer("Notes");
  const names = layers.locator(".tile-stack-name");
  const notes = layers.getByRole("button", { name: "Notes", exact: true });
  const room = layers.getByRole("button", { name: "Room", exact: true });
  const decor = layers.getByRole("button", { name: "Decor", exact: true });
  await notes.dragTo(room, { targetPosition: { x: 8, y: 25 } });
  await expect(names).toHaveText(["Decor", "Room", "Notes"]);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(names).toHaveText(["Notes", "Decor", "Room"]);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(names).toHaveText(["Decor", "Room", "Notes"]);
  await decor.click();
  const deleteNotes = layers.getByRole("button", { name: "Delete Notes layer" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await deleteNotes.click();
  await expect(notes).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await deleteNotes.click();
  await expect(notes).toHaveCount(0);
  await decor.press("Alt+ArrowDown");
  await expect(names).toHaveText(["Room", "Decor"]);
  await expect(decor).toBeFocused();
  await expect(decor).toHaveAttribute("aria-pressed", "true");
  await room.click();
  const hideLayer = layers.getByRole("button", { name: "Hide Decor layer", exact: true });
  await expect(hideLayer.locator("use")).toHaveAttribute("href", "#icon-eye");
  await hideLayer.click();
  await expect(rug).toHaveCount(0);
  const showLayer = layers.getByRole("button", { name: "Show Decor layer", exact: true });
  await expect(showLayer.locator("use")).toHaveAttribute("href", "#icon-eye-off");
  await expect(room).toHaveAttribute("aria-pressed", "true");
  await eraseTile.click();
  await decor.click();
  await expect(eraseTile).toBeDisabled();
  await expect(selectMove).toHaveAttribute("aria-pressed", "true");
  expect(await showLayer.locator("use").evaluate((icon) => icon.getBBox().width)).toBeGreaterThan(
    0,
  );

  await contextAt(7, 5);
  await expect(page.getByRole("menu", { name: "Scene tile actions" })).toBeVisible();
  await expect(sample).toBeHidden();
  await page.keyboard.press("Escape");
  await selectAsset("Courier", "sprite");
  await page.mouse.move(
    ...(await tileCenter(canvas, exampleGrid.columns - 1, exampleGrid.rows - 1)),
  );
  await expect(ghost).toHaveClass(/blocked/);
  await expect(ghost.locator("img")).toHaveJSProperty("naturalWidth", 12);
  const gridBounds = await canvas.locator(".art").boundingBox();
  const ghostBounds = await ghost.boundingBox();
  expect(ghostBounds.width).toBeCloseTo((2 * gridBounds.width) / exampleGrid.columns, 0);
  expect(ghostBounds.height).toBeCloseTo((2 * gridBounds.height) / exampleGrid.rows, 0);
  await clickTile(exampleGrid.columns - 1, exampleGrid.rows - 1);
  await expect(page.locator("#artwork-feedback")).toContainText("needs room for its full image");
  await expect(chooseAsset).toHaveAttribute("data-active", "");
  await page.mouse.move(...(await tileCenter(canvas, 8, 6)));
  await expect(ghost).toBeVisible();
  await expect(ghost).not.toHaveClass(/blocked/);
  await clickTile(8, 6);
  const courier = canvas.getByRole("button", { name: "Courier", exact: true });
  await expect(courier).toHaveCSS("left", /px$/);
  const undoArt = page.getByRole("button", { name: "Undo", exact: true });
  const redoArt = page.getByRole("button", { name: "Redo", exact: true });
  const actorID = await courier.getAttribute("data-actor-id");
  await undoArt.click();
  await expect(courier).toHaveCount(0);
  await redoArt.click();
  await expect(courier).toHaveAttribute("data-actor-id", actorID);
  await expect(courier.locator("img")).toHaveJSProperty("naturalWidth", 12);
  await useLayerControl(page, "Show artwork");
  await expect(canvas.locator(".artwork-tiles")).toHaveCount(0);
  await expect(courier).toHaveCount(0);
  await expect(blocked).toBeVisible();

  await page.reload();
  await card.dblclick();
  await expect(canvas.locator('[data-tile="doorway"]')).toBeVisible();
  await expect(courier).toHaveAttribute("style", /left: 40%;/);
  await expect(courier.locator("img")).toHaveJSProperty("naturalWidth", 12);
  await expect(rug).toHaveCount(0);
  await useLayerControl(page, "Artwork");
  await expect(names).toHaveText(["Room", "Decor"]);
  await layers.getByRole("button", { name: "Decor", exact: true }).click();
  await showLayer.click();
  await expect(hideLayer.locator("use")).toHaveAttribute("href", "#icon-eye");
  await expect(rug).toBeVisible();
  await contextAt(7, 5);
  await sample.click();
  await expect(chooseAsset).toHaveAccessibleDescription("Quilt square");
  await expect(swatch).toHaveAttribute("src", "./api/artwork-assets/tile/Quilt-square.png");
  await selectMove.click();

  await courier.click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("spinbutton", { name: "X", exact: true }).fill("72");
  await inspector.getByRole("button", { name: "Save position" }).click();
  await expect(page.locator("#status")).toHaveText("No unsaved scene edits");
  const manifestPath = join(workspace.folder, "threadvale", "project.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const savedRoom = manifest.scenes.find((scene) => scene.name === "Doorway Room");
  const actorMetadata = { notes: "x".repeat(40 * 1024) };
  savedRoom.actors[0].custom = actorMetadata;
  const largeInteger = "9007199254740993";
  savedRoom.actors[0].customOrdinal = largeInteger;
  await writeFile(
    manifestPath,
    JSON.stringify(manifest).replace(`"${largeInteger}"`, largeInteger),
  );
  await page.reload();
  await card.dblclick();
  await expect(courier).toHaveAttribute("style", /left: 45%;/);
  await courier.click();
  page.once("dialog", (dialog) => dialog.dismiss());
  await inspector.getByRole("button", { name: "Remove actor" }).click();
  await expect(courier).toHaveCount(1);
  page.once("dialog", (dialog) => dialog.accept());
  await inspector.getByRole("button", { name: "Remove actor" }).click();
  await expect(courier).toHaveCount(0);
  await undoArt.click();
  await expect(courier).toHaveAttribute("data-actor-id", actorID);
  await expect(courier).toHaveAttribute("style", /left: 45%;/);
  const restored = await readFile(manifestPath, "utf8");
  const restoredRoom = JSON.parse(restored).scenes.find((scene) => scene.id === savedRoom.id);
  expect(restoredRoom.actors[0].custom).toEqual(actorMetadata);
  expect(restored).toMatch(/"customOrdinal":\s*9007199254740993/);
  await redoArt.click();
  await expect(courier).toHaveCount(0);
  await page.reload();
  await card.dblclick();
  await expect(courier).toHaveCount(0);
});

test("imports PNGs and atlas packs through the library and downloads a Tiled scene", async ({
  page,
  workspace,
}) => {
  await openExample(page, workspace);
  const world = page.getByLabel("World map canvas");
  const library = page.getByRole("dialog", { name: "Asset library" });
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 760 });
  await page.locator("#project-menu summary").click();
  await page.getByRole("button", { name: "Asset library", exact: true }).click();
  await library.getByRole("button", { name: "Floor", exact: true }).click();
  await expect(library.getByRole("button", { name: "Use tile", includeHidden: true })).toBeHidden();
  await library.getByRole("button", { name: "Import assets" }).click();
  await expect(library.getByLabel("Import format")).toBeFocused();
  expect(await library.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true,
  );
  await page.keyboard.press("Escape");
  if (desktop) await page.setViewportSize(desktop);
  const card = world.getByRole("button", { name: "Loom Yard", exact: true });
  await card.dblclick();
  const canvas = page.getByLabel("Loom Yard scene canvas");
  await useLayerControl(page, "Artwork");
  const tools = page.getByRole("region", { name: "Artwork tools" });
  await tools.getByRole("button", { name: "New tile layer" }).click();
  await tools.getByLabel("New tile layer name").fill("Imported floor");
  await tools.getByRole("button", { name: "Add layer" }).click();
  await expect(tools.getByRole("button", { name: "Imported floor", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  const png = fileURLToPath(new URL("../fixtures/atlas/room.png", import.meta.url));
  const manifest = fileURLToPath(new URL("../fixtures/atlas/room.atlas.json", import.meta.url));
  async function importDialog(format) {
    await tools.getByRole("button", { name: "Choose asset" }).click();
    await library.getByRole("button", { name: "Import assets" }).click();
    await library.getByLabel("Import format").selectOption(format);
  }
  await importDialog("tiles");
  await expect(library.getByLabel("Atlas manifest")).toBeHidden();
  await library.getByLabel("PNG image").setInputFiles(png);
  await expect(library.getByAltText("Selected PNG preview")).toHaveJSProperty("naturalWidth", 16);
  await library.getByRole("button", { name: "Import", exact: true }).click();
  await expect(library.getByRole("status").filter({ hasText: "of 4 imported" })).toBeVisible();
  await library.getByRole("button", { name: "room (1, 1)", exact: true }).click();
  await library.getByRole("button", { name: "Use tile" }).click();
  await page.mouse.click(...(await tileCenter(canvas, 3, 4)));
  await expect(canvas.locator('[data-tile^="tile:asset-"]')).toHaveCount(1);

  await importDialog("gbc-atlas");
  await expect(library.getByLabel("Atlas manifest")).toBeVisible();
  await library
    .getByLabel("PNG image")
    .setInputFiles({ name: "wrong.png", mimeType: "image/png", buffer: await readFile(png) });
  await library.getByLabel("Atlas manifest").setInputFiles(manifest);
  await library.getByRole("button", { name: "Import", exact: true }).click();
  await expect(library.getByRole("alert")).toHaveText(
    "the PNG filename must match the atlas manifest",
  );
  await library.getByLabel("PNG image").setInputFiles(png);
  await library.getByRole("button", { name: "Import", exact: true }).click();
  await expect(library.getByRole("status").filter({ hasText: "of 2 imported" })).toBeVisible();
  await library.getByLabel("Asset type").selectOption("sprite");
  await library.getByRole("button", { name: "courier frame", exact: true }).click();
  await library.getByRole("button", { name: "Use sprite" }).click();
  await page.mouse.click(...(await tileCenter(canvas, 6, 5)));
  const actor = canvas.getByRole("button", { name: "courier frame", exact: true });
  await expect(actor.locator("img")).toHaveJSProperty("naturalHeight", 16);

  await page.reload();
  await card.dblclick();
  await expect(actor.locator("img")).toHaveJSProperty("naturalWidth", 8);
  const download = page.waitForEvent("download");
  await page.locator("#project-menu summary").click();
  await page.getByRole("button", { name: "Export scene to Tiled" }).click();
  const bundle = await download;
  expect(bundle.suggestedFilename()).toBe("loom-yard-tiled.zip");
  expect((await readFile(await bundle.path())).subarray(0, 2).toString()).toBe("PK");
});

test("selects, drags, and nudges placed artwork without changing nearby tiles", async ({
  page,
  workspace,
}) => {
  await openExample(page, workspace);
  const card = page
    .getByLabel("World map canvas")
    .getByRole("button", { name: "Willow Bank", exact: true });
  await card.dblclick();
  const canvas = page.getByLabel("Willow Bank scene canvas");
  const sprite = canvas.getByRole("button", { name: "Courier", exact: true });
  await expect(sprite).toHaveCSS("cursor", "move");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const art = await canvas.locator(".art").boundingBox();
  const spriteBounds = await sprite.boundingBox();
  if (!art || !spriteBounds) throw Error("Expected the actor and scene canvas to be visible");
  const center = [
    spriteBounds.x + spriteBounds.width / 2,
    spriteBounds.y + spriteBounds.height / 2,
  ];
  await page.mouse.move(...center);
  await page.mouse.down();
  await page.mouse.move(center[0] + art.width / 9, center[1] + art.height / 13, { steps: 4 });
  await expect(canvas.locator(".artwork-move-preview")).toBeVisible();
  await expect(canvas).toHaveCSS("cursor", "grabbing");
  const footprint = canvas.locator(".artwork-move-footprint");
  // The 12 × 16 pixel Courier covers two columns and two rows.
  await expect(footprint).toHaveAttribute("style", /left: 55%;.*width: 10%; height: 14\.2857%;/);
  await expect(footprint).toHaveCSS("background-size", "50% 50%, 50% 50%");
  await page.mouse.up();
  await expect(footprint).toHaveCount(0);
  const spriteX = inspector.getByRole("spinbutton", { name: "X", exact: true });
  const spriteY = inspector.getByRole("spinbutton", { name: "Y", exact: true });
  await expect(spriteX).toHaveValue("88");
  await expect(spriteY).toHaveValue("72");
  await undo.click();
  await expect(spriteX).toHaveValue("73");
  await expect(spriteY).toHaveValue("66");
  await expect(undo).toBeDisabled();
  await redo.click();
  await expect(spriteX).toHaveValue("88");
  await expect(spriteY).toHaveValue("72");
  await expect(page.locator("#status")).toHaveText("No unsaved scene edits");
  await spriteX.fill("97");
  await inspector.getByRole("button", { name: "Save position" }).click();
  await expect(page.locator("#status")).toHaveText("No unsaved scene edits");
  await undo.click();
  await expect(spriteX).toHaveValue("88");
  await undo.click();
  await expect(spriteX).toHaveValue("73");
  await redo.click();
  await expect(spriteX).toHaveValue("88");
  await expect(page.locator("#status")).toHaveText("No unsaved scene edits");
  await canvas.press("ArrowRight");
  await expect(spriteX).toHaveValue("96");
  await expect(page.locator("#status")).toHaveText("No unsaved scene edits");

  await useLayerControl(page, "Artwork");
  const tools = page.getByRole("region", { name: "Artwork tools" });
  await tools.getByRole("button", { name: "New tile layer" }).click();
  await tools.getByLabel("New tile layer name").fill("Movable art");
  await tools.getByRole("button", { name: "Add layer" }).click();
  await expect(tools.getByRole("button", { name: "Movable art", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await tools.getByRole("button", { name: "Choose asset" }).click();
  const library = page.getByRole("dialog", { name: "Asset library" });
  await library.getByRole("button", { name: "Floor", exact: true }).click();
  await library.getByRole("button", { name: "Use tile" }).click();
  await page.mouse.move(...(await tileCenter(canvas, 2, 3)));
  await page.mouse.down();
  await page.mouse.move(...(await tileCenter(canvas, 3, 4)), { steps: 4 });
  await page.mouse.up();
  await page.mouse.click(...(await tileCenter(canvas, 7, 3)));
  const floor = canvas.locator('[data-tile="floor"]');
  await expect(floor).toHaveCount(2);
  // Painting the same tile inside the first region leaves it intact and adds no undo step.
  await page.mouse.click(...(await tileCenter(canvas, 3, 4)));
  await expect(undo).toBeEnabled();
  await expect(floor).toHaveCount(2);
  const restoreRoute = "**/api/project/scenes/*/artwork";
  await page.route(restoreRoute, (route) =>
    route.fulfill({ status: 409, body: "Temporary save conflict." }),
  );
  await undo.click();
  await expect(page.locator("#artwork-error")).toContainText("Temporary save conflict.");
  await expect(floor).toHaveCount(2);
  await expect(undo).toBeEnabled();
  await page.unroute(restoreRoute);
  await page.getByRole("button", { name: "Dismiss artwork save warning" }).click();
  await undo.click();
  await expect(floor).toHaveCount(1);
  await expect(sprite).toHaveAttribute("style", /left: 60%;/);
  await undo.click();
  await expect(floor).toHaveCount(0);
  await expect(sprite).toHaveAttribute("style", /left: 60%;/);
  await redo.click();
  await expect(floor).toHaveCount(1);
  await redo.click();
  await expect(floor).toHaveCount(2);
  await tools.getByRole("button", { name: "Erase tile" }).click();
  await page.mouse.click(...(await tileCenter(canvas, 2, 3)));
  await expect(floor).toHaveCount(3);
  await undo.click();
  await expect(floor).toHaveCount(2);
  await expect(floor.first()).toHaveAttribute("style", /left: 10%;.*width: 10%;/);
  await tools.getByRole("button", { name: "Select & move" }).click();
  const selection = canvas.locator(".scene-tile-selection");
  async function dragCells(x, y, endX, endY, preview) {
    await page.mouse.move(...(await tileCenter(canvas, x, y)));
    await page.mouse.down();
    await page.mouse.move(...(await tileCenter(canvas, endX, endY)), { steps: 4 });
    if (preview) await preview();
    await page.mouse.up();
  }
  const cells = () =>
    floor.evaluateAll((regions, grid) => {
      const cells = [];
      for (const { style } of regions) {
        const units = (value, count) => Math.round((parseFloat(value) * count) / 100);
        const x = units(style.left, grid.columns);
        const y = units(style.top, grid.rows);
        for (let dx = 0; dx < units(style.width, grid.columns); dx++)
          for (let dy = 0; dy < units(style.height, grid.rows); dy++)
            cells.push([x + dx, y + dy].join(","));
      }
      return cells.sort();
    }, exampleGrid);
  const original = ["2,3", "2,4", "3,3", "3,4", "7,3"];
  const oneMoved = ["2,4", "3,3", "3,4", "4,3", "7,3"];
  await page.mouse.click(...(await tileCenter(canvas, 2, 3)));
  await expect(selection).toHaveAttribute("style", /width: 5%;/);
  await dragCells(2, 3, 4, 3, () =>
    expect(footprint).toHaveAttribute("style", /left: 20%;.*width: 5%;/),
  );
  await expect.poll(cells).toEqual(oneMoved);
  await expect(selection).toHaveAttribute("style", /left: 20%;/);
  await dragCells(4, 3, 7, 3, () => expect(footprint).toHaveClass(/blocked/));
  await expect(page.locator("#artwork-feedback")).toContainText("overlaps another tile region");
  await undo.click();
  await expect.poll(cells).toEqual(original);
  await expect(selection).toHaveAttribute("style", /left: 10%;/);
  await redo.click();
  await expect.poll(cells).toEqual(oneMoved);

  // Combine cells across paint actions, including the empty cells between them.
  await page.keyboard.down("Shift");
  await page.mouse.click(...(await tileCenter(canvas, 7, 3)));
  await page.keyboard.up("Shift");
  await expect(selection).toHaveAttribute("style", /left: 20%;.*width: 20%;/);
  await dragCells(7, 3, 7, 5, () =>
    expect(footprint).toHaveAttribute("style", /left: 20%;.*width: 20%;/),
  );
  await expect.poll(cells).toEqual(["2,4", "3,3", "3,4", "4,5", "7,5"]);
  await undo.click();
  await expect.poll(cells).toEqual(oneMoved);

  // Dragging from an unselected painted cell makes a new rectangular selection.
  await dragCells(2, 4, 3, 4);
  await expect(selection).toHaveAttribute("style", /left: 10%;.*width: 10%;/);
  await canvas.press("ArrowDown");
  await expect.poll(cells).toEqual(["2,5", "3,3", "3,5", "4,3", "7,3"]);
  await undo.click();
  await expect.poll(cells).toEqual(oneMoved);
  await tools.getByText("Coordinates", { exact: true }).click();
  await tools.getByLabel("Tile X", { exact: true }).fill("4");
  await tools.getByLabel("Tile Y", { exact: true }).fill("3");
  await tools.getByRole("button", { name: "Select at coordinates", exact: true }).click();
  await expect(canvas).toBeFocused();
  await canvas.press("ArrowRight");
  await expect.poll(cells).toEqual(["2,4", "3,3", "3,4", "5,3", "7,3"]);
  await expect(page.locator("#status")).toHaveText("No unsaved scene edits");
  await page.reload();
  await card.dblclick();
  await expect(sprite).toHaveAttribute("style", /left: 60%;/);
  await expect.poll(cells).toEqual(["2,4", "3,3", "3,4", "5,3", "7,3"]);
});

test("plays a saved top-down blockout without artwork or editor changes", async ({
  page,
  workspace,
}) => {
  await openExample(page, workspace);
  await page.getByRole("button", { name: "New scene" }).click();
  const create = page.getByRole("dialog", { name: "New scene" });
  await create.getByLabel("Scene name").fill("Traversal room");
  await create.getByLabel("Height in tiles").fill(String(exampleGrid.rows));
  await create.getByRole("button", { name: "Create scene" }).click();
  await page
    .getByLabel("World map canvas")
    .getByRole("button", { name: "Traversal room", exact: true })
    .dblclick();
  const canvas = page.getByLabel("Traversal room scene canvas");
  const play = page.getByRole("button", { name: "Play", exact: true });
  const dialog = page.getByRole("dialog", { name: "Traversal room · Blockout preview" });
  const player = dialog.getByRole("img", { name: "Player" });
  const timer = dialog.getByRole("timer");
  const brush = page.getByRole("combobox", { name: "Brush", exact: true });
  await play.click();
  await expect(dialog).toContainText("Player spawn brush");
  await dialog.getByRole("button", { name: "Back to editor" }).click();

  await brush.selectOption("player-spawn");
  await page.mouse.click(...(await tileCenter(canvas, 1, 3)));
  await expect(canvas.locator('[data-element="player-spawn"]')).toHaveCount(1);
  await brush.selectOption("blocked");
  await page.mouse.click(...(await tileCenter(canvas, 3, 3)));
  await expect(canvas.locator('[data-terrain="blocked"]')).toHaveCount(1);
  await useLayerControl(page, "Show blockout");
  await expect(canvas.locator(".blockout-layer")).toHaveCount(0);
  const url = new URL("./api/project", page.url()).href;
  const before = await (await page.request.get(url)).json();
  await page.clock.install();
  await play.click();
  await expect(dialog.locator('[data-terrain="blocked"]')).toHaveCount(1);
  await expect(player).toHaveAttribute("style", /left: 5%;/);
  await expect(timer).toHaveText("0.00 s");
  await page.keyboard.down("ArrowRight");
  await page.clock.runFor(500);
  await page.keyboard.up("ArrowRight");
  await expect(player).toHaveAttribute("style", /left: 10%;/);
  await dialog.getByRole("button", { name: "Pause", exact: true }).click();
  const elapsed = await timer.textContent();
  expect(parseFloat(elapsed)).toBeGreaterThan(0);
  await page.clock.runFor(200);
  await expect(timer).toHaveText(elapsed);
  await dialog.getByRole("button", { name: "Resume", exact: true }).click();
  await page.keyboard.down("w");
  await page.clock.runFor(180);
  await page.keyboard.up("w");
  await page.keyboard.down("d");
  await page.clock.runFor(250);
  await page.keyboard.up("d");
  expect(await player.evaluate((node) => parseFloat(node.style.left))).toBeGreaterThan(15);
  await dialog.getByRole("button", { name: "Restart" }).click();
  await expect(timer).toHaveText("0.00 s");
  await expect(player).toHaveAttribute("style", /left: 5%;/);
  // Losing focus before the first tick must still leave a started run resumable.
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
  await page.keyboard.press("d");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(timer).toHaveText("0.00 s");
  await dialog.getByRole("button", { name: "Resume", exact: true }).click();
  await page.clock.runFor(100);
  expect(parseFloat(await timer.textContent())).toBeGreaterThan(0);
  await expect(player).toHaveAttribute("style", /left: 5%;/);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(play).toBeFocused();
  await expect(canvas.locator(".blockout-layer")).toHaveCount(0);
  expect(await (await page.request.get(url)).json()).toEqual(before);
});
