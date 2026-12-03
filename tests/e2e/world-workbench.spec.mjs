import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import { expect, openWorld, test } from "./fixtures.mjs";

function projectURL(page) {
  const url = new URL(page.url());
  return new URL(url.pathname.match(/^\/projects\/[^/]+\//)?.[0] ?? "/", url);
}

async function reopenWorld(page) {
  const url = projectURL(page);
  const alreadyOnMap = new URL(page.url()).pathname === url.pathname;
  if (page.url() !== url.href) await page.goto(url.href);
  if (alreadyOnMap) await page.reload();
}

function snapshot(page) {
  return page.request.get(new URL("./api/project", projectURL(page)).href).then((r) => r.json());
}
async function confirmAction(page, name) {
  await page
    .getByRole("alertdialog", { name, exact: true })
    .getByRole("button", { name, exact: true })
    .click();
}

function projectSprite(page, id) {
  return page
    .getByRole("region", { name: "Project sprites", exact: true })
    .locator(`[data-sprite-id="${id}"]`);
}

function sceneCommands(page) {
  return page.locator(".scene-command-bar");
}

function sceneActionsMenu(page) {
  return sceneCommands(page).getByRole("button", { name: "Scene actions", exact: true });
}

function movementProfile(page) {
  return sceneCommands(page).getByRole("button", { name: "Movement profile", exact: true });
}

async function chooseMovementProfile(page, name) {
  await sceneActionsMenu(page).press("Enter");
  const profile = movementProfile(page);
  await profile.press("Enter");
  await sceneCommands(page).getByRole("button", { name, exact: true }).press("Enter");
  await expect(profile).toHaveAccessibleDescription(name);
  await profile.press("Escape");
}

async function switchScene(page, name) {
  const header = sceneCommands(page);
  await header.getByRole("button", { name: /^Switch scene, current scene/ }).click();
  await header.getByRole("button", { name, exact: true }).click();
}

async function save(dialog, name = /^(Save|Create scene)$/) {
  await dialog.getByRole("button", { name, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test("restores shareable project, scene, and tab URLs with the Go service", async ({
  page,
  browser,
  workspace,
}) => {
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const root = projectURL(page).href;
  const before = await snapshot(page);
  const sluice = before.project.scenes.find(({ name }) => name === "Sluice Walk");
  await page.getByRole("button", { name: "New scene", exact: true }).click();
  const create = page.getByRole("dialog", { name: "New scene", exact: true });
  await create.getByLabel("Scene name").fill("Pump House");
  await save(create, "Create scene");
  const pump = (await snapshot(page)).project.scenes.find(({ name }) => name === "Pump House");
  const map = page.getByLabel("World map canvas");
  const list = page.locator(".world-sidebar");
  const choose = (name) => list.getByRole("button", { name, exact: true }).click();
  const editorURL = (id, tab = "") => root + "scenes/" + encodeURIComponent(id) + "/" + tab;
  const selectedURL = (id) => root + "#scene=" + encodeURIComponent(id);
  const tab = (name) =>
    page.getByRole("group", { name: "Editing target" }).getByRole("button", { name });
  const title = (name) => sceneCommands(page).getByRole("heading", { name, exact: true });

  const historyLength = await page.evaluate(() => history.length);
  await choose(pump.name);
  await choose(sluice.name);
  await choose(pump.name);
  await choose(sluice.name);
  await expect(page).toHaveURL(selectedURL(sluice.id));
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await expect(page).toHaveURL(editorURL(sluice.id, "#blockout"));
  await expect(tab("Blockout")).toHaveAttribute("aria-pressed", "true");
  await tab("Artwork").click();
  await expect(page).toHaveURL(editorURL(sluice.id, "#artwork"));
  await switchScene(page, pump.name);
  await expect(title(pump.name)).toBeVisible();
  const pumpURL = page.url();

  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(editorURL(sluice.id, "#artwork"));
  await expect(title(sluice.name)).toBeVisible();
  await expect(tab("Artwork")).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => history.back());
  await expect(tab("Blockout")).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => history.forward());
  await expect(tab("Artwork")).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => history.forward());
  await expect(page).toHaveURL(pumpURL);
  await expect(title(pump.name)).toBeVisible();

  await switchScene(page, sluice.name);
  await tab("Sprites").click();
  const spritesURL = editorURL(sluice.id, "#sprites");
  await expect(page).toHaveURL(spritesURL);
  await page.reload();
  await expect(title(sluice.name)).toBeVisible();
  await expect(tab("Sprites")).toHaveAttribute("aria-pressed", "true");

  const freshContext = await browser.newContext();
  try {
    const fresh = await freshContext.newPage();
    expect((await fresh.goto(spritesURL)).ok()).toBe(true);
    await expect(sceneCommands(fresh).getByRole("heading", { name: sluice.name })).toBeVisible();
    await expect(fresh.getByRole("button", { name: "Sprites", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await fresh.getByRole("button", { name: "World map", exact: true }).click();
    await expect(fresh).toHaveURL(selectedURL(sluice.id));
    const card = fresh.getByLabel("World map canvas").getByRole("button", { name: sluice.name });
    await expect(card).toBeInViewport({ ratio: 0.95 });
    expect((await card.boundingBox()).width).toBeGreaterThan(20);

    await fresh.goto(selectedURL(pump.id));
    await expect(
      fresh.getByLabel("World map canvas").getByRole("button", { name: pump.name }),
    ).toHaveAttribute("aria-pressed", "true");
  } finally {
    await freshContext.close();
  }

  await sceneActionsMenu(page).click();
  await sceneCommands(page).getByRole("button", { name: "Rename scene…", exact: true }).click();
  const rename = page.getByRole("dialog", { name: "Rename scene" });
  await rename.getByLabel("Name", { exact: true }).fill("Upper Sluice Walk");
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        window.addEventListener(
          "popstate",
          () => {
            window.addEventListener("popstate", () => resolve(), { once: true });
          },
          { once: true },
        );
        history.back();
      }),
  );
  await expect(page).toHaveURL(spritesURL);
  await expect(rename).toBeVisible();
  await expect(rename.getByLabel("Name", { exact: true })).toHaveValue("Upper Sluice Walk");
  await save(rename);
  await page.goto(root);
  await page.goto(spritesURL);
  await expect(title("Upper Sluice Walk")).toBeVisible();
  await expect(tab("Sprites")).toHaveAttribute("aria-pressed", "true");

  for (const hash of ["", "#unknown"]) {
    await page.goto(editorURL(sluice.id, hash));
    await expect(page).toHaveURL(editorURL(sluice.id, "#blockout"));
    await expect(title("Upper Sluice Walk")).toBeVisible();
    await expect(tab("Blockout")).toHaveAttribute("aria-pressed", "true");
  }

  await page.goto(editorURL("deleted-room", "#sprites"));
  await expect(map).toBeVisible();
  await expect(page).toHaveURL(root);
  await expect(page.getByText("This scene is unavailable.", { exact: true })).toBeVisible();
});

test("preserves native fragment history when a dialog blocks Back", async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const blockout = page.url();
  await page.evaluate(() => {
    location.hash = "artwork";
  });
  const tab = (name) =>
    page.getByRole("group", { name: "Editing target" }).getByRole("button", { name });
  await expect(tab("Artwork")).toHaveAttribute("aria-pressed", "true");
  const artwork = page.url();
  await sceneActionsMenu(page).click();
  await sceneCommands(page).getByRole("button", { name: "Rename scene…", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Rename scene" });
  await dialog.getByLabel("Name", { exact: true }).fill("Pending name");
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        window.addEventListener("popstate", () => resolve(), { once: true });
        history.back();
      }),
  );
  await expect(page).toHaveURL(artwork);
  await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue("Pending name");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(blockout);
  await expect(tab("Blockout")).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => history.forward());
  await expect(page).toHaveURL(artwork);
  await expect(tab("Artwork")).toHaveAttribute("aria-pressed", "true");
});

test("keeps an unsaved scene stroke when traversing editor history", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const baseline = await snapshot(page);
  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await page.evaluate(() => history.back());
  await expect(page.getByLabel("Blockout canvas", { exact: true })).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page.getByLabel("World map canvas")).toBeVisible();
  await page.evaluate(() => history.forward());
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  await expect(canvas).toBeVisible();
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  await expect.poll(() => blockoutPixel(page, 2, 2)).toBeGreaterThan(0);
  expect((await snapshot(page)).revision).toBe(baseline.revision);

  await switchScene(page, "Loom Yard");
  const trigger = page.getByRole("button", { name: "Switch project", exact: true });
  await trigger.press("Enter");
  const switcher = page.getByRole("dialog", { name: "Switch project" });
  await expect(switcher.getByText("Willow Bank", { exact: true })).toBeVisible();
  await expect(switcher.getByLabel("Project folder or JSON file")).toHaveCount(0);
  await switcher.getByRole("button", { name: "Return to project" }).click();
  await expect(trigger).toBeFocused();
  await switchScene(page, "Willow Bank");
  const url = page.url();
  const prompt = page.waitForEvent("dialog");
  await page.evaluate(() => {
    setTimeout(() => location.reload(), 0);
  });
  const warning = await prompt;
  expect(warning.type()).toBe("beforeunload");
  await warning.dismiss();
  await expect(page).toHaveURL(url);
  await expect(canvas).toBeVisible();
  await canvas.press("Control+z");
  await expect.poll(() => blockoutPixel(page, 2, 2)).toBe(0);
});

const sceneWidthMessage =
  "Scene editing needs a wider window. Rotate your tablet or widen this window.";

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [1280, 720],
]) {
  test(`authors Sluice Walk in the Scene workspace at ${width}×${height}`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize({ width, height });
    await openWorld(page, workspace, undefined, "lockkeepers-crossing");
    const map = page.getByLabel("World map canvas");
    const card = map.getByRole("button", { name: "Sluice Walk", exact: true });
    await page
      .locator(".world-sidebar")
      .getByRole("button", { name: "Sluice Walk", exact: true })
      .click();
    await page.getByRole("button", { name: "Zoom out", exact: true }).click();
    const camera = await map.locator(".world-plane").getAttribute("style");
    const { project } = await snapshot(page);
    const original = project.scenes.find((scene) => scene.name === "Sluice Walk");
    const open = page.getByRole("button", { name: "Open scene", exact: true });
    const inspector = page.getByRole("complementary", { name: "World inspector" });
    const inspectorTitle = inspector.getByRole("heading", { name: "Sluice Walk", exact: true });
    expect(
      await inspectorTitle.evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBeLessThanOrEqual(1);
    await expect(inspector.getByRole("button", { name: "Delete scene" })).toBeHidden();
    await expect(inspector.getByLabel("Scene actions")).toBeVisible();
    await expect(inspector.getByRole("button", { name: "Rename scene" })).toBeHidden();
    const addExit = inspector.getByRole("button", { name: "Add exit" });
    await expect(addExit).toHaveCount(0);
    await expect(inspector.getByRole("button", { name: "Move scene" })).toHaveCount(0);
    for (const panel of await page.locator(".world-inspector, .world-map-toolbar").all()) {
      expect(
        await panel.evaluate((node) => node.scrollWidth - node.clientWidth),
      ).toBeLessThanOrEqual(1);
    }
    await open.click();
    await expect(page.getByRole("heading", { name: "Sluice Walk", exact: true })).toBeFocused();
    await expect(sceneCommands(page).getByRole("button", { name: /^Switch scene/ })).toHaveCount(0);
    const canvas = page.getByLabel("Blockout canvas", { exact: true });
    const fit = page.getByRole("button", { name: "Fit scene", exact: true });
    await fit.click();
    const stage = page.locator(".blockout-viewport");
    const editor = page.locator(".scene-desk");
    const modes = editor.getByRole("group", { name: "Editing target" });
    await expect(modes.getByRole("button")).toHaveText(["Blockout", "Artwork", "Sprites"]);
    const modeBounds = await modes.boundingBox();
    const toolbar = editor.locator(".scene-options");
    const toolbarBounds = await toolbar.boundingBox();
    const editorBounds = await editor.boundingBox();
    const stageBounds = await stage.boundingBox();
    const sceneInspector = editor.getByRole("complementary", { name: "Scene inspector" });
    const inspectorBounds = await sceneInspector.boundingBox();
    const footer = editor.locator(".scene-viewbar");
    const footerBounds = await footer.boundingBox();
    expect(toolbarBounds.x).toBe(editorBounds.x);
    expect(toolbarBounds.width).toBe(editorBounds.width);
    expect(stageBounds.x).toBe(editorBounds.x);
    expect(stageBounds.y).toBe(toolbarBounds.y + toolbarBounds.height);
    expect(footerBounds.y).toBe(stageBounds.y + stageBounds.height);
    expect(footerBounds.width).toBe(stageBounds.width);
    expect(inspectorBounds.y).toBe(stageBounds.y);
    expect(inspectorBounds.x).toBe(stageBounds.x + stageBounds.width);
    await expect(sceneInspector.getByText("Inspector", { exact: true })).toHaveCount(0);
    await expect(sceneInspector.getByRole("heading").first()).toHaveText("Terrain");
    await expect(footer.getByRole("button", { name: "Fit scene", exact: true })).toBeVisible();
    await expect(
      footer.getByRole("button", { name: "Collision overlay", exact: true }),
    ).toBeVisible();
    await expect(footer.locator(".scene-coordinates")).toBeEmpty();
    if (width === 1280) {
      const room = await stage.locator(".blockout-plane").boundingBox();
      expect(room.x).toBeGreaterThanOrEqual(stageBounds.x);
      expect(room.y).toBeGreaterThanOrEqual(stageBounds.y);
      expect(room.x + room.width).toBeLessThanOrEqual(stageBounds.x + stageBounds.width);
      expect(room.y + room.height).toBeLessThanOrEqual(stageBounds.y + stageBounds.height);
      await expect(footer.getByRole("button", { name: "Zoom in" })).toBeInViewport();
      await expect(footer.getByRole("button", { name: "Fit scene" })).toBeInViewport();
      await sceneActionsMenu(page).click();
      await editor.getByRole("button", { name: "Rename scene…" }).click();
      const dialog = page.getByRole("dialog", { name: "Rename scene" });
      await expect(dialog.getByRole("button", { name: "Save", exact: true })).toBeInViewport();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(sceneActionsMenu(page)).toBeFocused();
    }
    await expect(modes.getByRole("button", { name: "Blockout" })).toHaveCSS(
      "border-bottom-width",
      "2px",
    );
    const overflow = editor.locator(".scene-options, .scene-inspector, .scene-command-bar");
    for (const panel of await overflow.all()) {
      expect(
        await panel.evaluate((node) => node.scrollWidth - node.clientWidth),
      ).toBeLessThanOrEqual(1);
    }
    await canvas.focus();
    await canvas.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(canvas).toBeFocused();
    expect(await canvas.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe("solid");
    const overlay = page.getByRole("button", { name: "Collision overlay", exact: true });
    const view = await stage.boundingBox();
    await overlay.click();
    expect(await stage.boundingBox()).toEqual(view);
    const cell = await tilePoint(page, 2, 2);
    await page.mouse.move(cell.x, cell.y);
    const collision = page.getByLabel("Cell collision");
    await expect(collision).toContainText("Tile 2, 2 · Open");
    await page.mouse.click(cell.x, cell.y);
    await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    await expect(collision).toContainText("Tile 2, 2 · Blocked · Terrain · Blocked / solid ground");
    expect(await stage.boundingBox()).toEqual(view);
    await canvas.press("Control+z");
    await expect(collision).toContainText("Tile 2, 2 · Open");
    await overlay.click();
    const artwork = modes.getByRole("button", { name: "Artwork", exact: true });
    await artwork.press("Enter");
    await expect(artwork).toBeFocused();
    await expect(artwork).toHaveAttribute("aria-pressed", "true");
    await expect(sceneInspector.getByRole("heading").first()).toHaveText("Layers");
    expect(await modes.boundingBox()).toEqual(modeBounds);
    expect(await toolbar.boundingBox()).toEqual(toolbarBounds);
    expect(await stage.boundingBox()).toEqual(view);
    const tools = toolbar.getByRole("group", { name: "Canvas tools" });
    const toolsBounds = await tools.boundingBox();
    expect(toolsBounds.x).toBeGreaterThanOrEqual(modeBounds.x + modeBounds.width);
    expect(toolsBounds.x + toolsBounds.width).toBeLessThanOrEqual(
      toolbarBounds.x + toolbarBounds.width,
    );
    expect(toolsBounds.y).toBeLessThan(toolbarBounds.y + toolbarBounds.height);
    await modes.getByRole("button", { name: "Sprites", exact: true }).press("Enter");
    await expect(sceneInspector.getByRole("region", { name: "Project sprites" })).toBeVisible();
    expect(await modes.boundingBox()).toEqual(modeBounds);
    expect(await toolbar.boundingBox()).toEqual(toolbarBounds);
    expect(await stage.boundingBox()).toEqual(view);
    expect(
      await toolbar.evaluate((node) => node.scrollWidth - node.clientWidth),
    ).toBeLessThanOrEqual(1);
    await artwork.press("Enter");
    const artworkCanvas = page.getByLabel("Artwork canvas", { exact: true });
    const add = page.getByRole("button", { name: "Add artwork layer", exact: true });
    await add.click();
    const layer = activeArtworkLayer(page);
    const layerId = await layer.getAttribute("data-layer-id");
    await page
      .getByRole("group", { name: "Tile palette" })
      .getByRole("button", { name: /^Use tile .* \(floor\)$/ })
      .click();
    await expect(artworkTile(page, "floor")).toHaveAttribute("aria-pressed", "true");
    await artworkCanvas.scrollIntoViewIfNeeded();
    const brush = await tilePoint(page, 2, 2);
    await page.mouse.click(brush.x, brush.y);
    await expect(page.getByText("Unsaved artwork", { exact: true })).toBeVisible();
    await artworkCanvas.press("Control+s");
    await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
    const saved = (await snapshot(page)).project.scenes.find((scene) => scene.id === original.id);
    expect(saved.blockout).toEqual(original.blockout);
    expect(saved.actors).toEqual(original.actors);
    expect(saved.tileLayers.find(({ id }) => id === layerId)?.tiles).toEqual([
      { tile: "floor", x: 2, y: 2, width: 1, height: 1 },
    ]);

    const back = page.getByRole("button", { name: "World map", exact: true });
    await back.click();
    await expect(card).toBeFocused();
    await expect(card).toHaveAttribute("aria-pressed", "true");
    await expect(map.locator(".world-plane")).toHaveAttribute("style", camera);
    await open.click();
    await artwork.click();
    await setSceneReference(page, "Blockout", false);
    await expect(layer).toHaveAttribute("data-layer-id", layerId);
    await expect
      .poll(() => sceneCellPixel(page, 2, 2))
      .toEqual(await starterLayerPixel(page, "floor"));
    await back.click();
    await expect(map.locator(".world-plane")).toHaveAttribute("style", camera);
  });
}

test("keeps the compact Open scene action reachable beside a long title at 390 px", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const title = `Sluice Walk ${"WestChannel".repeat(20)}`;
  await openWorld(
    page,
    workspace,
    ({ scenes: [scene] }) => {
      scene.name = title;
    },
    "lockkeepers-crossing",
  );
  const inspector = page.getByRole("complementary", { name: "World inspector" });
  const heading = inspector.getByRole("heading", { name: title, exact: true });
  const open = inspector.getByRole("button", { name: "Open scene", exact: true });
  const menu = inspector.getByLabel("Scene actions", { exact: true });
  await menu.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(open).toBeFocused();
  await expect(open).toHaveCSS("outline-style", "solid");
  await expect(open).toBeInViewport();
  const [titleBounds, openBounds, menuBounds] = await Promise.all([
    heading.boundingBox(),
    open.boundingBox(),
    menu.boundingBox(),
  ]);
  expect(titleBounds.y).toBeGreaterThanOrEqual(openBounds.y);
  expect(titleBounds.y + titleBounds.height).toBeLessThanOrEqual(openBounds.y + openBounds.height);
  expect(openBounds.x + openBounds.width).toBeLessThan(menuBounds.x);
  expect(
    await inspector.evaluate((node) => node.scrollWidth - node.clientWidth),
  ).toBeLessThanOrEqual(1);
  const entrances = inspector.getByRole("region", { name: "Entrances", exact: true });
  const [groupBounds, addBounds] = await Promise.all([
    entrances.boundingBox(),
    entrances.getByRole("button", { name: "Add entrance", exact: true }).boundingBox(),
  ]);
  expect(addBounds.y - groupBounds.y).toBeCloseTo(
    groupBounds.x + groupBounds.width - addBounds.x - addBounds.width,
  );
  await open.press("Enter");
  await expect(
    page.locator(".scene-width-gate").getByRole("heading", { name: title, exact: true }),
  ).toBeFocused();
  await expect(page.getByText(sceneWidthMessage, { exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "Editing target" })).toHaveCount(0);
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(
    page.getByLabel("World map canvas").getByRole("button", { name: title, exact: true }),
  ).toBeFocused();
});

test("preserves the scene draft and camera across the 1024 px breakpoint", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  const before = await snapshot(page);
  const modes = page.getByRole("group", { name: "Editing target" });
  const artwork = modes.getByRole("button", { name: "Artwork" });
  await artwork.click();
  await page.getByRole("button", { name: "Add artwork layer" }).click();
  await page.getByRole("button", { name: "Save artwork" }).click();
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
  const saved = await snapshot(page);
  await artworkTile(page, "rug").click();
  const stage = page.locator(".blockout-viewport");
  const canvas = page.getByLabel("Artwork canvas", { exact: true });
  const zoom = page.getByRole("group", { name: "Scene view controls" }).locator(".zoom-level");
  const fitZoom = await zoom.textContent();
  const origin = await tilePoint(page, 4, 4);
  await page.mouse.move(origin.x, origin.y);
  await page.mouse.wheel(0, -100);
  await expect(zoom).not.toHaveText(fitZoom);
  const beforePan = await tilePoint(page, 4, 4);
  const viewport = await stage.boundingBox();
  await page.mouse.move(viewport.x + 30, viewport.y + 30);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(viewport.x + 65, viewport.y + 52);
  await page.mouse.up({ button: "middle" });
  const tile = await tilePoint(page, 4, 4);
  expect(tile).not.toEqual(beforePan);
  await page.mouse.click(tile.x, tile.y);
  const canvasTools = page.getByRole("group", { name: "Canvas tools" });
  const eraser = canvasTools.getByRole("button", { name: "Eraser", exact: true });
  await eraser.click();
  const activeLayer = activeArtworkLayer(page);
  const layerId = await activeLayer.getAttribute("data-layer-id");
  const currentZoom = await zoom.textContent();
  const previousPosition = await tilePoint(page, 4, 4);
  const draftPixel = await sceneCellPixel(page, 4, 4);
  await expect(page.getByText("Unsaved artwork", { exact: true })).toBeVisible();
  const writes = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" || request.method() === "POST") writes.push(request.url());
  });

  await page.setViewportSize({ width: 1023, height: 768 });
  await expect(page.getByText(sceneWidthMessage, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "World map", exact: true })).toBeEnabled();
  await expect(canvas).toBeHidden();
  expect(await snapshot(page)).toEqual(saved);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.getByText(sceneWidthMessage, { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: before.project.scenes[0].name, exact: true }),
  ).toBeVisible();
  await expect(artwork).toHaveAttribute("aria-pressed", "true");
  await expect(eraser).toHaveAttribute("aria-pressed", "true");
  await expect(activeLayer).toHaveAttribute("data-layer-id", layerId);
  await expect(artworkTile(page, "rug")).toHaveAttribute("aria-pressed", "true");
  await expect(zoom).toHaveText(currentZoom);
  expect(await tilePoint(page, 4, 4)).toEqual(previousPosition);
  expect(await sceneCellPixel(page, 4, 4)).toEqual(draftPixel);
  await expect(page.getByText("Unsaved artwork", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save artwork", exact: true })).toBeDisabled();
  expect(await sceneCellPixel(page, 4, 4)).not.toEqual(draftPixel);

  await sceneActionsMenu(page).click();
  await sceneCommands(page).getByRole("button", { name: "Rename scene…" }).click();
  const rename = page.getByRole("dialog", { name: "Rename scene" });
  await rename.getByLabel("Name", { exact: true }).fill("Unsaved rename");
  await page.setViewportSize({ width: 1023, height: 768 });
  await expect(page.getByText(sceneWidthMessage, { exact: true })).toBeVisible();
  await expect(rename).toBeHidden();
  const narrowBack = page.locator(".scene-width-gate").getByRole("button", { name: "World map" });
  await expect(narrowBack).toBeDisabled();
  await expect(
    page.getByText("Widen the window to finish the open dialog before returning to World."),
  ).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(rename.getByLabel("Name", { exact: true })).toHaveValue("Unsaved rename");
  await rename.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(await snapshot(page)).toEqual(saved);
  expect(writes).toEqual([]);
});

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
      await expect(coordinates).toBeEmpty();
    }
    const modes = page.getByRole("group", { name: "Editing target" });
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
    await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
    const { terrain } = (await snapshot(page)).project.scenes[0].blockout;
    expect(
      terrain.filter(
        ({ x, y, width, height }) => x <= 4 && x + width > 2 && y <= 3 && y + height > 3,
      ),
    ).toEqual([]);

    const position = await tilePoint(page, 3, 3);
    await modes.getByRole("button", { name: "Sprites", exact: true }).tap();
    expect(await tilePoint(page, 3, 3)).toEqual(position);
    await modes.getByRole("button", { name: "Artwork", exact: true }).tap();
    expect(await tilePoint(page, 3, 3)).toEqual(position);
    const layers = artworkStack(page);
    await layers.getByRole("button", { name: "Add artwork layer" }).tap();
    const layer = activeArtworkLayer(page).getByRole("button", { name: "Select layer Artwork" });
    await layer.tap();
    await artworkTile(page, "rug").tap();
    const modeBounds = await modes.boundingBox();
    for (const name of ["Brush", "Eraser", "Eyedropper", "Move"]) {
      const tool = tools.getByRole("button", { name, exact: true });
      await expect(tool).toBeInViewport();
      const bounds = await tool.boundingBox();
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.y).toBeLessThan(modeBounds.y + modeBounds.height);
    }
    await setSceneReference(page, "Blockout", false);
    await touchStroke(8, 10, 6);
    await expect
      .poll(() => sceneCellPixel(page, 9, 6))
      .toEqual(await starterLayerPixel(page, "rug"));
    await page.getByRole("button", { name: "Save artwork" }).tap();
    await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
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
    await rename.getByLabel("Layer name").fill("Sluice Walk detail ".repeat(12).trim());
    await rename.getByRole("button", { name: "Rename layer", exact: true }).tap();
    const actionLabel = editor.locator(".scene-artwork-action span");
    await expect(actionLabel).toHaveCSS("text-overflow", "ellipsis");
    expect(await actionLabel.evaluate((label) => label.scrollWidth > label.clientWidth)).toBe(true);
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
    const cursor = [246, 230, 160, 255];
    const hover = [231, 251, 255, 255];
    const baseline = await snapshot(page);

    await expect(coordinates).toBeEmpty();
    expect(await tileEdge(blockout, 0, 0)).not.toEqual(cursor);
    await blockout.focus();
    await blockout.press("Tab");
    await expect(coordinates).toBeEmpty();
    await expect(page.locator(".scene-viewbar :focus-visible")).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    await expect(blockout).toBeFocused();
    await expect(blockout).toHaveCSS("outline-style", "solid");
    await expect(coordinates).toHaveText("Tile 0, 0");
    expect(await tileEdge(blockout, 0, 0)).toEqual(cursor);
    await blockout.press("ArrowRight");
    await blockout.press("ArrowDown");
    await expect(saveBlockout).toBeDisabled();
    await blockout.press("Enter");
    await expect(coordinates).toHaveText("Tile 1, 1");
    expect(await tileEdge(blockout, 1, 1)).toEqual(cursor);
    await expect.poll(() => blockoutPixel(page, 1, 1)).toBeGreaterThan(0);

    const otherTile = await tilePoint(page, 5, 4);
    await page.mouse.move(otherTile.x, otherTile.y);
    await expect(coordinates).toHaveText("Tile 5, 4");
    expect(await tileEdge(blockout, 5, 4)).toEqual(hover);
    expect(await tileEdge(blockout, 1, 1)).not.toEqual(cursor);
    await page.mouse.move(1, 1);
    await expect(coordinates).toBeEmpty();
    expect(await tileEdge(blockout, 5, 4)).not.toEqual(hover);
    expect(await tileEdge(blockout, 1, 1)).not.toEqual(cursor);
    await expect.poll(() => blockoutPixel(page, 1, 1)).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(() => blockoutPixel(page, 1, 1)).toBe(0);
    await expect(saveBlockout).toBeDisabled();

    await page.getByRole("button", { name: "Artwork", exact: true }).click();
    await expect(coordinates).toBeEmpty();
    expect(await tileEdge(artwork, 0, 0)).not.toEqual(cursor);
    await page.mouse.click(otherTile.x, otherTile.y);
    await expect(artwork).toBeFocused();
    expect(await tileEdge(artwork, 5, 4)).toEqual(hover);
    await artwork.press("ArrowRight");
    await expect(coordinates).toHaveText("Tile 6, 4");
    expect(await tileEdge(artwork, 6, 4)).toEqual(cursor);
    expect(await tileEdge(artwork, 5, 4)).not.toEqual(hover);
    await artwork.press("Tab");
    await expect(coordinates).toBeEmpty();

    await page.getByRole("button", { name: "Blockout", exact: true }).click();
    await expect(coordinates).toBeEmpty();
    const touch = await tilePoint(page, 3, 3);
    const client = await context.newCDPSession(page);
    const touchStart = () =>
      client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch] });
    await touchStart();
    await expect(coordinates).toHaveText("Tile 3, 3");
    expect(await tileEdge(blockout, 3, 3)).toEqual(hover);
    await client.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await expect(coordinates).toBeEmpty();
    await expect(saveBlockout).toBeDisabled();
    await expect.poll(() => blockoutPixel(page, 3, 3)).toBe(0);
    await touchStart();
    await expect(coordinates).toHaveText("Tile 3, 3");
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(coordinates).toBeEmpty();
    expect(await tileEdge(blockout, 3, 3)).not.toEqual(cursor);
    expect(await tileEdge(blockout, 3, 3)).not.toEqual(hover);
    await expect.poll(() => blockoutPixel(page, 3, 3)).toBeGreaterThan(0);
    expect(await snapshot(page)).toEqual(baseline);
  });

  test("keeps Sluice Walk’s staged Courier through navigation and retargets the next click", async ({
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
    await page.getByRole("button", { name: "Sprites", exact: true }).tap();
    const courier = page.getByRole("button", { name: "Courier", exact: true });
    await courier.tap();

    const coords = page.locator(".scene-coordinates");
    const preview = page.locator(".scene-sprite-preview");
    const candidate = page.locator(".scene-sprite-candidate");
    const savedBefore = await snapshot(page);
    const first = await tilePoint(page, 5, 4);
    await page.touchscreen.tap(first.x, first.y);
    await expect(page.getByText("Sprite preview at (40, 32) px")).toBeVisible();
    const stagedBounds = await preview.boundingBox();
    const next = await tilePoint(page, 8, 6);
    await page.mouse.move(next.x, next.y);
    await expect(coords).toHaveText("Tile 8, 6");
    await expect(candidate).toBeVisible();
    expect(await preview.boundingBox()).toEqual(stagedBounds);
    await page.mouse.click(next.x, next.y);
    await expect(page.getByText("Sprite preview at (64, 48) px")).toBeVisible();
    await expect(candidate).toHaveCount(0);

    const edge = await tilePoint(page, 19, 17);
    await page.mouse.move(edge.x, edge.y);
    await expect(coords).toHaveText("Tile 19, 17 · Sprite won’t fit");
    await expect(candidate).toHaveCount(0);
    await page.mouse.click(edge.x, edge.y);
    await expect(
      page.getByText("The sprite needs room for its full image inside the scene."),
    ).toBeVisible();
    await expect(preview).toBeVisible();

    await page.getByRole("button", { name: "World map", exact: true }).tap();
    await expect(open).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(page.getByText("Sprite preview at (64, 48) px")).toBeVisible();
    await expect(courier).toHaveAttribute("aria-pressed", "true");
    await switchScene(page, "Pump House");
    await expect(sceneCommands(page).getByRole("heading", { name: "Pump House" })).toBeVisible();
    await expect(preview).toHaveCount(0);
    await switchScene(page, "Sluice Walk");
    await expect(page.getByText("Sprite preview at (64, 48) px")).toBeVisible();
    expect(await snapshot(page)).toEqual(savedBefore);

    const url = page.url();
    const prompt = page.waitForEvent("dialog");
    await page.evaluate(() => window.setTimeout(() => location.reload(), 0));
    const warning = await prompt;
    expect(warning.type()).toBe("beforeunload");
    await warning.dismiss();
    await expect(page).toHaveURL(url);
    await expect(page.getByText("Sprite preview at (64, 48) px")).toBeVisible();

    await page.getByRole("button", { name: "Save placement", exact: true }).tap();
    await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
    const sluice = savedBefore.project.scenes.find(({ name }) => name === "Sluice Walk");
    const pump = savedBefore.project.scenes.find(({ name }) => name === "Pump House");
    const scenes = (await snapshot(page)).project.scenes;
    const saved = scenes.find(({ id }) => id === sluice.id);
    expect(saved.actors).toEqual([
      ...sluice.actors,
      expect.objectContaining({ sprite: "starter:courier", x: 64, y: 48 }),
    ]);
    expect(scenes.find(({ id }) => id === pump.id)).toEqual(pump);
    await page.reload();
    await expect(page.getByLabel("Sprite canvas", { exact: true })).toBeVisible();
    await expect(
      page.locator(`.scene-desk [data-actor="${saved.actors.at(-1).id}"]`),
    ).toBeVisible();
    await expect(preview).toHaveCount(0);
  });

  test("a canceled touch or drag out and back keeps placement staged", async ({
    page,
    context,
    workspace,
  }) => {
    await openWorld(page, workspace, undefined, "lockkeepers-crossing");
    await page.getByRole("button", { name: "Open scene", exact: true }).tap();
    await page.getByRole("button", { name: "Sprites", exact: true }).tap();
    await projectSprite(page, "starter:courier").tap();
    const tile = await tilePoint(page, 5, 4);
    await page.touchscreen.tap(tile.x, tile.y);
    const preview = page.getByText("Sprite preview at (40, 32) px");
    await expect(preview).toBeVisible();
    const before = await snapshot(page);
    const button = page.getByRole("button", { name: "Save placement", exact: true });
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
  }, testInfo) => {
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      scene.actors = [];
      scene.blockout = {
        profile: "top-down",
        terrain: [{ kind: "walkable", x: 4, y: 4, width: 6, height: 3 }],
      };
    });
    await page.getByRole("button", { name: "Open scene" }).tap();
    const modes = page.getByRole("group", { name: "Editing target" });
    const artwork = modes.getByRole("button", { name: "Artwork", exact: true });
    const sprites = modes.getByRole("button", { name: "Sprites", exact: true });
    const before = await snapshot(page);
    await artwork.tap();
    await page.getByRole("button", { name: "Add artwork layer", exact: true }).tap();
    await artworkTile(page, "floor").tap();
    await setSceneReference(page, "Blockout", false);
    const paint = await tilePoint(page, 4, 4);
    await page.touchscreen.tap(paint.x, paint.y);
    const floor = await starterLayerPixel(page, "floor");
    await expect.poll(() => sceneCellPixel(page, 4, 4)).toEqual(floor);

    await sprites.tap();
    const view = page.getByText("View", { exact: true });
    const blockout = page.getByRole("button", { name: "Blockout reference", exact: true });
    await view.tap();
    await expect(blockout).toHaveAttribute("aria-pressed", "true");
    await view.tap();
    await expect(
      page.getByRole("button", { name: "Collision overlay", exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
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
    const cursorColor = [246, 230, 160, 255];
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
    await expect(page.locator(".scene-options")).toContainText("Preview · Courier");
    const hover = await tilePoint(page, 5, 4);
    await page.mouse.move(hover.x, hover.y);
    await expect(coordinates).toHaveText("Tile 5, 4");
    await expect(anchor).toBeVisible();
    expect(await tileEdge(canvas, 4, 4)).not.toEqual(cursorColor);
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
    expect(await tileEdge(canvas, 6, 4)).toEqual(cursorColor);
    await expect(candidate).toHaveCount(1);
    await expect(preview).toHaveCount(0);
    await expect(savePlacement).toBeDisabled();
    expect(await snapshot(page)).toEqual(before);

    const point = await tilePoint(page, 7, 6);
    await page.touchscreen.tap(point.x, point.y);
    await expect(preview).toBeInViewport();
    await expect(preview).toHaveCSS("image-rendering", "pixelated");
    expect(await preview.evaluate((image) => image.decode().then(() => image.naturalWidth))).toBe(
      12,
    );
    await expect(page.getByText("Sprite preview at (56, 48) px")).toBeVisible();
    const initialPreview = await preview.boundingBox();
    const stagedAnchor = await anchor.boundingBox();
    const otherTile = await tilePoint(page, 10, 6);
    await page.mouse.move(otherTile.x, otherTile.y);
    await expect(coordinates).toHaveText("Tile 10, 6");
    await expect(candidate).toBeVisible();
    expect((await anchor.boundingBox()).x).toBeGreaterThan(stagedAnchor.x);
    expect(await preview.boundingBox()).toEqual(initialPreview);
    expect(await tileEdge(canvas, 6, 4)).not.toEqual(cursorColor);
    await page.mouse.move(4, 4);
    await canvas.press("ArrowRight");
    expect(await preview.boundingBox()).toEqual(initialPreview);
    await expect(page.getByText("Sprite preview at (56, 48) px")).toBeVisible();
    await canvas.press("Enter");
    await expect(page.getByText("Sprite preview at (64, 48) px")).toBeVisible();
    const adjustedPreview = await preview.boundingBox();
    const camera = await stage.evaluate((view) => [view.scrollLeft, view.scrollTop]);
    expect(adjustedPreview.x).toBeGreaterThan(initialPreview.x);
    expect(adjustedPreview.y).toBe(initialPreview.y);
    expect(await snapshot(page)).toEqual(before);

    await artwork.tap();
    await expect(page.getByText("Unsaved artwork", { exact: true })).toBeVisible();
    await expect.poll(() => sceneCellPixel(page, 4, 4)).toEqual(floor);
    await sprites.tap();
    await expect.poll(() => sceneCellPixel(page, 4, 4)).toEqual(tintedFloor);
    await view.press("Enter");
    await expect(blockout).toHaveAttribute("aria-pressed", "true");
    await blockout.press("Escape");
    await expect(view).toBeFocused();
    await view.press("Enter");
    const artworkReference = page.getByRole("button", { name: "Artwork reference", exact: true });
    await artworkReference.press("Tab");
    await expect(picker.getByRole("button", { name: "Import sprite", exact: true })).toBeFocused();
    await expect(artworkReference).toBeHidden();
    await expect(savePlacement).toBeEnabled();
    await expect(courier).toHaveAttribute("aria-pressed", "true");
    expect(await preview.boundingBox()).toEqual(adjustedPreview);
    await expect(zoom).toHaveText(zoomLevel);
    expect(await stage.evaluate((view) => [view.scrollLeft, view.scrollTop])).toEqual(camera);
    await page.screenshot({ path: testInfo.outputPath("courier-placement-1024x768.png") });

    await canvas.press("Control+z");
    await expect(preview).toHaveCount(0);
    await expect(savePlacement).toBeDisabled();
    expect(await snapshot(page)).toEqual(before);
    await canvas.press("Enter");
    await page.mouse.move(otherTile.x, otherTile.y);
    await expect(coordinates).toHaveText("Tile 10, 6");
    expect(await preview.boundingBox()).toEqual(adjustedPreview);
    await savePlacement.hover();
    await expect(coordinates).toBeEmpty();
    expect(await preview.boundingBox()).toEqual(adjustedPreview);
    await savePlacement.click();
    await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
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
    await artwork.tap();
    await expect(page.getByText("Unsaved artwork", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Save artwork", exact: true }).tap();
    await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();

    await reopenWorld(page);
    await page.getByRole("button", { name: "Open scene" }).tap();
    await expect(actor).toBeHidden();
    await sprites.tap();
    await expect(actor).toBeVisible();
    await picker.getByRole("button", { name: "Import sprite", exact: true }).tap();
    const importSprite = page.getByRole("dialog", { name: "Import sprite", exact: true });
    await expect(importSprite.getByLabel("Import format")).toHaveValue("sprite");
    await importSprite
      .getByLabel("PNG image")
      .setInputFiles(
        fileURLToPath(new URL("../../examples/threadvale/courier.png", import.meta.url)),
      );
    const scenesBeforeImport = (await snapshot(page)).project.scenes;
    await importSprite.getByRole("button", { name: "Import", exact: true }).tap();
    await expect(importSprite).toBeHidden();
    await expect(page.getByText("Imported 1 sprite.", { exact: true })).toBeVisible();
    const afterImport = (await snapshot(page)).project;
    const imported = afterImport.artworkImports.at(-1).assets[0];
    await expect(projectSprite(page, imported.id)).toBeVisible();
    expect(afterImport.scenes).toEqual(scenesBeforeImport);
    await expect(savePlacement).toBeDisabled();
  });
});

test("switches rooms and opens scene actions from the shared Scene header", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  await page.getByRole("button", { name: "New scene", exact: true }).click();
  const create = page.getByRole("dialog", { name: "New scene", exact: true });
  await create.getByLabel("Scene name").fill("Pump House");
  await save(create, "Create scene");
  const map = page.getByLabel("World map canvas");
  const card = (name) => map.getByRole("button", { name, exact: true });
  await card("Sluice Walk").press("Enter");
  const header = sceneCommands(page);
  const actions = header.getByRole("button", { name: "Scene actions", exact: true });
  const picker = header.getByRole("button", { name: "Switch scene, current scene Sluice Walk" });
  const rooms = header.getByRole("group", { name: "Scenes", exact: true });
  const current = rooms.getByRole("button", { name: "Sluice Walk", exact: true });
  const pump = rooms.getByRole("button", { name: "Pump House", exact: true });
  const rename = header.getByRole("button", { name: "Rename scene…", exact: true });
  const profile = movementProfile(page);
  const profiles = header.getByRole("group", { name: "Movement profile choices" });
  const topDown = profiles.getByRole("button", { name: "Top-down", exact: true });
  const platformer = profiles.getByRole("button", { name: "Platformer", exact: true });
  const editing = page.getByRole("group", { name: "Editing target" });

  for (const [mode, saveLabel] of [
    ["Blockout", "Save blockout"],
    ["Artwork", "Save artwork"],
    ["Sprites", "Save placement"],
  ]) {
    await editing.getByRole("button", { name: mode, exact: true }).click();
    for (const name of [saveLabel, "Undo", "Redo"])
      await expect(header.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(
      page
        .getByRole("complementary", { name: "Scene inspector" })
        .getByText("Scene actions", { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Scene settings", { exact: true })).toHaveCount(0);
    await picker.press("Enter");
    await expect(current).toHaveAttribute("aria-current", "true");
    await expect(current.locator("svg")).toBeVisible();
    await expect(pump).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(current).toBeFocused();
    await current.press("Escape");
    await expect(picker).toBeFocused();
    await expect(rooms).toBeHidden();

    await actions.press("Enter");
    await expect(rename).toBeVisible();
    await expect(profile).toHaveAccessibleDescription("Top-down");
    await profile.press("Enter");
    await page.keyboard.press("Tab");
    await expect(topDown).toBeFocused();
    await expect(topDown).toHaveAttribute("aria-pressed", "true");
    await expect(topDown.locator("svg")).toBeVisible();
    await expect(platformer).toHaveAttribute("aria-pressed", "false");
    await topDown.press("Escape");
    await expect(profiles).toBeHidden();
    await expect(profile).toBeFocused();
    await expect(
      header.getByRole("button", { name: "Export to Tiled", exact: true }),
    ).toHaveAccessibleDescription("");
    await expect(header.getByText("Exports the last saved scene")).toHaveCount(0);
    await rename.press("Escape");
    await expect(actions).toBeFocused();
  }

  await editing.getByRole("button", { name: "Artwork", exact: true }).click();
  await actions.press("Enter");
  await profile.press("Enter");
  await page.screenshot({ path: testInfo.outputPath("scene-movement-profile-1440x900.png") });
  await platformer.press("Enter");
  await expect(profile).toHaveAccessibleDescription("Platformer");
  await expect(
    header.getByRole("button", { name: "Export to Tiled", exact: true }),
  ).toHaveAccessibleDescription("Exports the last saved scene");
  await profile.press("Escape");
  await expect(editing.getByRole("button", { name: "Artwork", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(header.getByRole("button", { name: "Save artwork", exact: true })).toBeDisabled();
  expect((await snapshot(page)).project.scenes[0].blockout.profile).toBe("top-down");
  await editing.getByRole("button", { name: "Blockout", exact: true }).click();
  await header.getByRole("button", { name: "Save blockout", exact: true }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  expect((await snapshot(page)).project.scenes[0].blockout.profile).toBe("platformer");
  await editing.getByRole("button", { name: "Artwork", exact: true }).click();
  await picker.press("Enter");
  await page.screenshot({ path: testInfo.outputPath("scene-picker-1440x900.png") });
  await pump.press("Enter");
  const heading = header.getByRole("heading", { name: "Pump House", exact: true });
  await expect(heading).toBeFocused();
  await page.setViewportSize({ width: 1024, height: 768 });
  await actions.press("Enter");
  const bounds = await header.locator(".scene-header-actions").boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(1024);
  await page.screenshot({ path: testInfo.outputPath("scene-header-actions-1024x768.png") });
  await rename.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Rename scene", exact: true });
  await dialog.getByRole("button", { name: "Cancel", exact: true }).press("Enter");
  await expect(actions).toBeFocused();
  await header.getByRole("button", { name: "World map", exact: true }).click();
  await expect(card("Pump House")).toBeFocused();
  await expect(card("Pump House")).toHaveAttribute("aria-pressed", "true");
});

test("creates a destination and follows the first World connection", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const map = page.getByLabel("World map canvas");
  const card = (name) => map.getByRole("button", { name, exact: true });
  const inspector = page.getByRole("complementary", { name: "World inspector" });
  const button = (name) => inspector.getByRole("button", { name, exact: true });
  await card("Sluice Walk").click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const zoom = page.getByRole("group", { name: "Map view controls" }).locator(".zoom-level");
  const scale = await zoom.textContent();
  const create = button("Create destination scene…");
  await expect(button("Add exit")).toHaveCount(0);
  await create.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New destination scene" });
  const name = dialog.getByLabel("Scene name");
  await expect(name).toBeFocused();
  await expect(dialog).toHaveAccessibleDescription("From Sluice Walk");
  await name.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(create).toBeFocused();
  await create.press("Enter");
  await expect(name).toBeFocused();
  await expect(dialog.getByLabel("Scene size")).toHaveText("160 × 144 px · 1 Game Boy screen");
  await name.fill("Pump House");
  await name.press("Enter");
  await expect(dialog).toBeHidden();
  const pumpHouse = card("Pump House");
  await expect(pumpHouse).toHaveAttribute("aria-pressed", "true");
  await expect(zoom).toHaveText(scale);
  const [viewport, cardBounds] = await Promise.all([map.boundingBox(), pumpHouse.boundingBox()]);
  expect(cardBounds.x).toBeGreaterThanOrEqual(viewport.x - 1);
  expect(cardBounds.x + cardBounds.width).toBeLessThanOrEqual(viewport.x + viewport.width + 1);
  expect(cardBounds.y).toBeGreaterThanOrEqual(viewport.y - 1);
  expect(cardBounds.y + cardBounds.height).toBeLessThanOrEqual(viewport.y + viewport.height + 1);
  const entrances = inspector.getByRole("region", { name: "Entrances", exact: true });
  await expect(entrances.getByText("From Sluice Walk", { exact: true })).toBeVisible();
  await expect(button("Add entrance")).toHaveCount(0);
  const guided = entrances.getByRole("button", { name: "Add entrance in Pump House" });
  await expect(guided).toHaveCSS("background-color", "rgb(196, 223, 160)");
  await expect(inspector.getByRole("region", { name: "Exits", exact: true })).toHaveCount(0);
  await expect(guided).toBeFocused();
  const pumpPreview = pumpHouse.locator(".world-image");
  await expect(pumpPreview).toHaveAttribute("data-empty-grid", "true");
  await expect(pumpPreview).toHaveCSS("aspect-ratio", "1.11111 / 1");
  await expect(card("Sluice Walk").locator(".world-image")).not.toHaveAttribute("data-empty-grid");
  await page.keyboard.press("Enter");
  const entrance = page.getByRole("dialog", { name: "Add entrance in Pump House" });
  await expect(page.locator("body")).toHaveAttribute("data-1p-ignore", "");
  await expectEditingFormAutofillDisabled(entrance);
  await expect(entrance).toHaveAccessibleDescription("From Sluice Walk");
  const arrival = entrance.getByRole("button", { name: "Pump House tile grid" });
  await entrance.getByLabel("Name", { exact: true }).fill("South door");
  await page.keyboard.press("Tab");
  await expect(arrival).toBeFocused();
  await expect(arrival).toHaveCSS("outline-style", "solid");
  await clickConnectionTile(arrival, 3, 4);
  await expect(entrance.getByLabel("X (tiles)")).toHaveValue("3");
  await expect(entrance.getByLabel("Y (tiles)")).toHaveValue("4");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect(entrance.getByLabel("X (tiles)")).toHaveValue("4");
  await expect(entrance.getByLabel("Y (tiles)")).toHaveValue("5");
  await expect(entrance.getByLabel("Selected tile")).toHaveText("Tile 4, 5");
  await expectConnectionMarker(arrival, 4, 5);
  await save(entrance, "Save entrance & place exit");
  const exit = page.getByRole("dialog", { name: "Add exit" });
  await expectEditingFormAutofillDisabled(exit);
  await expect(exit).toHaveAccessibleDescription("From Sluice Walk");
  const sceneRecords = async () => {
    const { project } = await snapshot(page);
    return {
      sluice: project.scenes.find(({ name }) => name === "Sluice Walk"),
      pump: project.scenes.find(({ name }) => name === "Pump House"),
    };
  };
  const afterEntrance = await sceneRecords();
  const southDoor = afterEntrance.pump.entrances[0];
  await expect(pumpPreview).toHaveAttribute("data-empty-grid", "true");
  await expect(pumpPreview.locator(".scene-marker-entrance")).toBeVisible();
  await expect(exit.getByLabel("Destination entrance")).toHaveValue(
    `${afterEntrance.pump.id}/${southDoor.id}`,
  );
  await expect(exit.getByLabel("Destination entrance").locator("option:checked")).toHaveText(
    "Pump House · South door",
  );
  await exit.getByLabel("Name", { exact: true }).fill("To Pump House");
  const departure = exit.getByRole("button", { name: "Sluice Walk tile grid" });
  await expect(departure.locator(".blockout-terrain").first()).toBeVisible();
  await clickConnectionTile(departure, 17, 16);
  const exitX = exit.getByLabel("X (tiles)");
  const exitY = exit.getByLabel("Y (tiles)");
  const exitWidth = exit.getByLabel("Width (tiles)");
  const exitHeight = exit.getByLabel("Height (tiles)");
  const exitArea = exit.getByLabel("Selected exit area");
  await expect(exitWidth).toHaveValue("1");
  await expect(exitHeight).toHaveValue("1");
  await expect(exitArea).toHaveText("(17, 16) · 1 × 1");
  await exitWidth.fill("2");
  await exitHeight.fill("2");
  await expect(exitArea).toHaveText("(17, 16) · 2 × 2");
  await expectConnectionMarker(departure, 17, 16, 2, 2);
  await exitHeight.fill("1");
  await exitY.fill("17");
  await departure.press("ArrowRight");
  await expect(exitX).toHaveValue("18");
  await expect(exitY).toHaveValue("17");
  await expect(exitWidth).toHaveValue("2");
  await expect(exitHeight).toHaveValue("1");
  await expect(exitArea).toHaveText("(18, 17) · 2 × 1");
  await expectConnectionMarker(departure, 18, 17, 2, 1);
  await clickConnectionTile(departure, 19, 17);
  await expect(exitX).toHaveValue("19");
  await expect(exitArea).toHaveText("Exit area out of bounds");
  expect(await exitWidth.evaluate((input) => input.validity.rangeOverflow)).toBe(true);
  await expect(departure.locator(".connection-tile-marker")).toHaveAttribute(
    "data-invalid",
    "true",
  );
  await exit.getByRole("button", { name: "Create exit", exact: true }).click();
  await expect(exit).toBeVisible();
  expect((await sceneRecords()).sluice.exits ?? []).toEqual([]);
  await exitX.fill("18");
  await expect(exitArea).toHaveText("(18, 17) · 2 × 1");
  await expectConnectionMarker(departure, 18, 17, 2, 1);
  await save(exit, "Create exit");
  await expect(card("Sluice Walk")).toHaveAttribute("aria-pressed", "true");
  await expect(button("Add exit")).toBeEnabled();
  await pumpHouse.click();
  await expect(button("Set up return to Sluice Walk…")).toBeVisible();
  await page.reload();
  await card("Sluice Walk").click();
  await expect(map.locator(".map-line")).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath("two-room-world.png") });
  await button("Go to Pump House · South door").click();
  await expect(pumpHouse).toBeFocused();
  const transform = await map.locator(".world-plane").getAttribute("style");
  await button("Open scene").click();
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(pumpHouse).toBeFocused();
  await expect(pumpHouse).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".world-plane")).toHaveAttribute("style", transform);
  await expect(inspector.getByRole("button", { name: /^South door/ })).toBeVisible();
  const { sluice, pump } = await sceneRecords();
  expect(pump.entrances).toEqual([southDoor]);
  expect(southDoor).toMatchObject({ name: "South door", x: 4, y: 5 });
  expect(sluice.exits[0]).toMatchObject({
    x: 18,
    y: 17,
    width: 2,
    height: 1,
    destination: { sceneId: pump.id, entranceId: southDoor.id },
  });
});

test("inspects the same saved one-way route from either room", async ({ page, workspace }) => {
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const sidebar = page.locator(".world-sidebar");
  const inspector = page.getByRole("complementary", { name: "World inspector" });
  const entrances = inspector.getByRole("region", { name: "Entrances", exact: true });
  const exits = inspector.getByRole("region", { name: "Exits", exact: true });
  const addEntrance = page.getByRole("dialog", { name: "Add entrance", exact: true });
  const addExit = page.getByRole("dialog", { name: "Add exit", exact: true });
  const select = (name) => sidebar.getByRole("button", { name, exact: true }).click();
  const returnAction = exits.getByRole("button", { name: "Set up return to Sluice Walk…" });

  await sidebar.getByRole("button", { name: "New scene", exact: true }).click();
  const create = page.getByRole("dialog", { name: "New scene", exact: true });
  await create.getByLabel("Scene name").fill("Pump House");
  await save(create);
  for (const [name, y] of [
    ["Entrance A", "14"],
    ["Spare entrance", "15"],
  ]) {
    await entrances.getByRole("button", { name: "Add entrance", exact: true }).click();
    await addEntrance.getByLabel("Name", { exact: true }).fill(name);
    await addEntrance.getByLabel("Y (tiles)").fill(y);
    await save(addEntrance, "Add entrance");
  }
  await expect(returnAction).toHaveCount(0);
  await expect(exits.getByRole("button", { name: "Add entrance in Sluice Walk" })).toBeVisible();

  async function createExit(name, x) {
    await exits.getByRole("button", { name: "Add exit", exact: true }).click();
    await addExit.getByLabel("Name", { exact: true }).fill(name);
    await addExit.getByLabel("X (tiles)").fill(x);
    await addExit
      .getByLabel("Destination entrance")
      .selectOption({ label: "Pump House · Entrance A" });
    await save(addExit, "Create exit");
  }

  await select("Sluice Walk");
  await createExit("Exit B", "3");
  await page.reload();
  await select("Sluice Walk");
  const line = page.getByLabel("World map canvas").locator(".map-line");
  await expect(line).toHaveCount(1);
  await expect(line).toHaveAttribute("title", "Sluice Walk · Exit B → Pump House · Entrance A");
  const lineStyle = await line.getAttribute("style");
  const outgoing = exits.locator(".world-connection-entry");
  const exitB = outgoing.getByRole("button", { name: "Exit B (3, 0)", exact: true });
  await expect(exitB).toBeVisible();
  const follow = outgoing.getByRole("button", { name: "Go to Pump House · Entrance A" });
  await expect(follow).toHaveText("Pump House · Entrance A");
  const routeIndent = (await follow.boundingBox()).x - (await exitB.boundingBox()).x;
  expect(routeIndent).toBeGreaterThan(0);
  expect((await follow.boundingBox()).y).toBeGreaterThan((await exitB.boundingBox()).y);
  const saved = await snapshot(page);
  await follow.click();
  await expect(inspector.getByRole("heading", { name: "Pump House", exact: true })).toBeVisible();
  const arrival = entrances.locator(".world-connection-entry").filter({ hasText: "Entrance A" });
  const spare = entrances.locator(".world-connection-entry").filter({ hasText: "Spare entrance" });
  const entranceA = arrival.getByRole("button", { name: "Entrance A (0, 14)" });
  await expect(entranceA).toBeVisible();
  const traceSource = arrival.getByRole("button", { name: "From Sluice Walk · Exit B" });
  await expect(traceSource).toBeVisible();
  expect((await traceSource.boundingBox()).y).toBeGreaterThan((await entranceA.boundingBox()).y);
  expect((await traceSource.boundingBox()).x - (await entranceA.boundingBox()).x).toBeCloseTo(
    routeIndent,
  );
  await expect(spare.getByRole("list")).toHaveCount(0);
  await expect(line).toHaveAttribute("style", lineStyle);
  await traceSource.click();
  await expect(inspector.getByRole("heading", { name: "Sluice Walk", exact: true })).toBeVisible();
  await expect(line).toHaveAttribute("style", lineStyle);
  await follow.click();

  await returnAction.click();
  const returnEntrance = page.getByRole("dialog", { name: "Add entrance in Sluice Walk" });
  await expect(returnEntrance).toHaveAccessibleDescription("From Pump House");
  await returnEntrance.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(returnAction).toBeFocused();
  expect(await snapshot(page)).toEqual(saved);
  await expect(line).toHaveCount(1);

  // A second incoming exit appears under the same saved entrance only.
  await select("Sluice Walk");
  await createExit("Exit C", "4");
  await select("Pump House");
  await expect(arrival.getByRole("listitem")).toHaveText([
    "From Sluice Walk · Exit B",
    "From Sluice Walk · Exit C",
  ]);
  await expect(spare.getByRole("list")).toHaveCount(0);
  await expect(returnAction).toHaveCount(1);

  await select("Sluice Walk");
  await entrances.getByRole("button", { name: "Add entrance", exact: true }).click();
  await addEntrance.getByLabel("Name", { exact: true }).fill("Return dock");
  await save(addEntrance, "Add entrance");
  await page.setViewportSize({ width: 390, height: 844 });
  await select("Pump House");
  expect(
    await inspector.evaluate((panel) => panel.scrollWidth - panel.clientWidth),
  ).toBeLessThanOrEqual(1);
  const beforeReturn = await snapshot(page);
  await returnAction.press("Enter");
  await expect(addExit).toHaveAccessibleDescription("From Pump House");
  await expect(addExit.getByLabel("Destination entrance").locator("option:checked")).toHaveText(
    "Sluice Walk · Return dock",
  );
  await addExit.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(returnAction).toBeFocused();
  expect(await snapshot(page)).toEqual(beforeReturn);
});

async function clickConnectionTile(grid, x, y) {
  const bounds = await grid.boundingBox();
  await grid.click({
    position: { x: ((x + 0.5) * bounds.width) / 20, y: ((y + 0.5) * bounds.height) / 18 },
  });
}

async function expectConnectionMarker(grid, x, y, width = 1, height = 1) {
  const [bounds, marker] = await Promise.all([
    grid.boundingBox(),
    grid.locator(".connection-tile-marker").boundingBox(),
  ]);
  expect(marker.x - bounds.x).toBeCloseTo((x * bounds.width) / 20, 1);
  expect(marker.y - bounds.y).toBeCloseTo((y * bounds.height) / 18, 1);
  expect(marker.width).toBeCloseTo((width * bounds.width) / 20, 1);
  expect(marker.height).toBeCloseTo((height * bounds.height) / 18, 1);
}

for (const cancelAt of ["entrance", "exit"]) {
  test(`leaves the World inspector in its normal state after canceling the guided ${cancelAt}`, async ({
    page,
    workspace,
  }) => {
    if (cancelAt === "exit") await page.setViewportSize({ width: 390, height: 844 });
    await openWorld(page, workspace, undefined, "lockkeepers-crossing");
    const sidebar = page.locator(".world-sidebar");
    const inspector = page.getByRole("complementary", { name: "World inspector" });
    const entrances = inspector.getByRole("region", { name: "Entrances", exact: true });
    const select = (name) => sidebar.getByRole("button", { name, exact: true }).click();
    await select("Sluice Walk");
    await inspector.getByRole("button", { name: "Create destination scene…" }).click();
    const create = page.getByRole("dialog", { name: "New destination scene" });
    await create.getByLabel("Scene name").fill("Pump House");
    await save(create);
    await entrances.getByRole("button", { name: "Add entrance in Pump House" }).click();
    const entrance = page.getByRole("dialog", { name: "Add entrance in Pump House" });
    await entrance.getByLabel("Name", { exact: true }).fill("South door");
    if (cancelAt === "exit") {
      const grid = entrance.getByRole("button", { name: "Pump House tile grid" });
      await expect(grid).toBeInViewport();
      expect(
        await entrance.evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth),
      ).toBeLessThanOrEqual(1);
      await clickConnectionTile(grid, 2, 9);
      await save(entrance, "Save entrance & place exit");
      const exit = page.getByRole("dialog", { name: "Add exit" });
      await expect(exit).toHaveAccessibleDescription("From Sluice Walk");
      await exit.getByLabel("Name", { exact: true }).fill("Canceled exit");
      await clickConnectionTile(exit.getByRole("button", { name: "Sluice Walk tile grid" }), 8, 11);
      await exit.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(exit).toBeHidden();
      await expect(inspector.getByRole("heading", { name: "Sluice Walk" })).toBeVisible();
      await expect(inspector.getByRole("button", { name: "Add exit", exact: true })).toBeEnabled();
      await select("Pump House");
    } else {
      await entrance.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(entrance).toBeHidden();
      await expect(inspector.getByRole("heading", { name: "Pump House" })).toBeVisible();
    }
    await expect(
      entrances.getByRole("button", { name: "Add entrance", exact: true }),
    ).toBeVisible();
    await expect(entrances.getByText("From Sluice Walk")).toHaveCount(0);
    await expect(
      inspector.getByRole("button", { name: "Add entrance in Sluice Walk" }),
    ).toBeVisible();
    const { project } = await snapshot(page);
    const sluice = project.scenes.find(({ name }) => name === "Sluice Walk");
    const pump = project.scenes.find(({ name }) => name === "Pump House");
    expect(sluice.exits ?? []).toEqual([]);
    if (cancelAt === "exit") {
      expect(pump.entrances).toMatchObject([{ name: "South door", x: 2, y: 9 }]);
    } else {
      expect(pump.entrances ?? []).toEqual([]);
    }
  });
}

test("chooses a room when multiple World destinations need entrances", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  for (const name of ["Pump House", "Spillway"]) {
    await page.getByRole("button", { name: "New scene", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "New scene" });
    await dialog.getByLabel("Scene name").fill(name);
    await save(dialog);
    await expect(
      page.getByLabel("World map canvas").getByRole("button", { name, exact: true }),
    ).toBeFocused();
    const inspector = page.getByRole("complementary", { name: "World inspector" });
    const entrances = inspector.getByRole("region", { name: "Entrances", exact: true });
    await expect(inspector.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(
      entrances.getByRole("button", { name: "Add entrance", exact: true }),
    ).toBeVisible();
    await expect(entrances.getByText(/^From /)).toHaveCount(0);
  }
  await page
    .locator(".world-sidebar")
    .getByRole("button", { name: "Sluice Walk", exact: true })
    .click();
  const exits = page.getByRole("region", { name: "Exits", exact: true });
  const picker = exits.getByLabel("Destination scene");
  await expect(picker.locator("option")).toHaveText(["Choose a scene", "Pump House", "Spillway"]);
  await picker.selectOption({ label: "Spillway" });
  await exits.getByRole("button", { name: "Add destination entrance" }).click();
  await expect(page.getByRole("dialog", { name: "Add entrance in Spillway" })).toBeVisible();
});

async function expectEditingFormAutofillDisabled(dialog) {
  await expect(dialog.locator("form")).toHaveAttribute("autocomplete", "off");
  await expect(dialog.getByLabel("Name", { exact: true })).toHaveAttribute("autocomplete", "off");
  await expect(dialog.locator(":is(input, select):not([data-1p-ignore])")).toHaveCount(0);
}

test("New scene fits at 390 px, preserves a rejected draft, and restores focus", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const create = page.getByRole("button", { name: "New scene", exact: true });
  await create.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New scene" });
  const name = dialog.getByLabel("Scene name");
  const width = dialog.getByLabel("Width (tiles)");
  await expect(name).toBeFocused();
  await expect(dialog).toHaveAccessibleDescription("");
  const bounds = await dialog.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
    1,
  );
  await name.fill("Spillway");
  await width.fill("64");
  await expect(dialog.getByLabel("Scene size")).toHaveText("512 × 144 px");
  await page.route(
    "**/api/project/scenes",
    (route) => route.fulfill({ status: 400, body: "Choose a unique name." }),
    { times: 1 },
  );
  await name.press("Enter");
  await expect(dialog.getByRole("alert")).toHaveText(
    "Could not create scene. Choose a unique name.",
  );
  await expect(name).toHaveValue("Spillway");
  await expect(width).toHaveValue("64");
  await name.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(create).toBeFocused();
});

test("composes a layered room, reopens the bookmarked project, and exports through the promoted editor", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const bookmark = `${workspace.origin}/projects/threadvale/`;
  await expect(page).toHaveURL(bookmark);
  expect((await page.request.get(`${workspace.origin}/fixture.html`)).status()).toBe(404);
  const map = page.getByLabel("World map canvas");
  const willow = map.getByRole("button", { name: "Willow Bank", exact: true });
  const open = page.getByRole("button", { name: "Open scene", exact: true });
  await willow.click();
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const camera = await map.locator(".world-plane").getAttribute("style");
  const original = await snapshot(page);

  await open.click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await stroke(page, 2, 2, 5, 2);
  await page.mouse.up();
  await page.getByRole("button", { name: "Save blockout", exact: true }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  const geometry = (await snapshot(page)).project.scenes[0].blockout;
  expect(geometry.terrain).toEqual([{ kind: "blocked", x: 2, y: 2, width: 4, height: 1 }]);

  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await setSceneReference(page, "Blockout", false);
  const addLayer = page.getByRole("button", { name: "Add artwork layer", exact: true });
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  await addLayer.click();
  await artworkTile(page, "floor").click();
  await stroke(page, 2, 2, 5, 2);
  await page.mouse.up();
  await addLayer.click();
  await saveArtwork.click();
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
  const floor = await starterLayerPixel(page, "floor");
  const rug = await starterLayerPixel(page, "rug");
  await expect.poll(() => artworkLayerPixel(page)).toEqual(floor);
  await artworkTile(page, "rug").click();
  await stroke(page, 2, 2, 5, 2);
  await page.mouse.up();
  await expect.poll(() => artworkLayerPixel(page)).toEqual(rug);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(saveArtwork).toBeDisabled();
  await expect.poll(() => artworkLayerPixel(page)).toEqual(floor);
  const decor = await tilePoint(page, 2, 2);
  await page.mouse.click(decor.x, decor.y);
  await saveArtwork.click();
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await projectSprite(page, "starter:courier").click();
  const sprite = await tilePoint(page, 6, 5);
  await page.mouse.click(sprite.x, sprite.y);
  await expect(page.getByText("Sprite preview at (48, 40) px", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save placement", exact: true }).click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const saved = await snapshot(page);
  const [room] = saved.project.scenes;
  const [ground, upper] = room.tileLayers;
  expect(room.tileLayers).toHaveLength(2);
  expect(ground.tiles).toEqual([{ tile: "floor", x: 2, y: 2, width: 4, height: 1 }]);
  expect(upper.tiles).toEqual([{ tile: "rug", x: 2, y: 2, width: 1, height: 1 }]);
  expect(room.blockout).toEqual(geometry);
  expect(room.actors.slice(0, -1)).toEqual(original.project.scenes[0].actors);
  const placed = room.actors.at(-1);
  expect(placed).toMatchObject({ x: 48, y: 40, sprite: "starter:courier" });
  expect(room.actors.map(({ id }) => id).filter((id) => id === placed.id)).toHaveLength(1);
  expect(saved.project.scenes.slice(1)).toEqual(original.project.scenes.slice(1));

  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(willow).toBeFocused();
  await expect(willow).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".world-plane")).toHaveAttribute("style", camera);

  await page.goto(bookmark);
  await expect(willow).toBeVisible();
  await page.goto(`${bookmark}work%62ench.html?world`);
  await expect(page).toHaveURL(bookmark);
  await open.click();
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await setSceneReference(page, "Blockout", false);
  await expect.poll(() => artworkLayerPixel(page)).toEqual(rug);
  expect(await snapshot(page)).toEqual(saved);
  await sceneCommands(page).getByRole("button", { name: "Scene actions", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export to Tiled", exact: true }).click();
  const archive = unzipSync(await readFile(await (await downloading).path()));
  const readEntry = (path) => JSON.parse(Buffer.from(archive[path]).toString("utf8"));
  const tiled = readEntry("willow-bank.tmj");
  const property = (entry, name) => entry.properties?.find((item) => item.name === name)?.value;
  expect(property(tiled, "cartquiltRevision")).toBe(saved.revision);
  const cell = 2 * tiled.width + 2;
  const artwork = tiled.layers.filter((layer) => property(layer, "cartquiltLayerId"));
  expect(artwork.map((layer) => property(layer, "cartquiltLayerId"))).toEqual([
    ground.id,
    upper.id,
  ]);
  const assets = new Map();
  for (const { firstgid, source } of tiled.tilesets) {
    for (const asset of readEntry(source).tiles) {
      expect(archive[posix.join(posix.dirname(source), asset.image)]).toBeDefined();
      assets.set(firstgid + asset.id, property(asset, "cartquiltAssetId"));
    }
  }
  const exportedCells = ({ data }) =>
    data.flatMap((gid, index) => (gid ? [{ index, tile: assets.get(gid) }] : []));
  expect(exportedCells(artwork[0])).toEqual(
    Array.from({ length: 4 }, (_, offset) => ({ index: cell + offset, tile: "floor" })),
  );
  expect(exportedCells(artwork[1])).toEqual([{ index: cell, tile: "rug" }]);
  const actors = tiled.layers.find(({ name }) => name === "Actors").objects;
  expect(actors.map((actor) => property(actor, "cartquiltId"))).toEqual(
    room.actors.map(({ id }) => id),
  );
  expect(actors.at(-1)).toMatchObject({ x: 48, y: 40 });
  const blockout = tiled.layers.find(({ name }) => name === "Blockout").objects;
  expect(blockout).toEqual([
    expect.objectContaining({
      type: "terrain",
      name: "blocked",
      x: 16,
      y: 16,
      width: 32,
      height: 8,
    }),
  ]);
});

test.describe("scene references on a landscape touch screen", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("paints through an actor against faded artwork and preserves authored layers", async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      scene.blockout = { profile: "top-down", terrain: [] };
      scene.actors[0].x = 16;
      scene.actors[0].y = 16;
      const tile = { x: 2, y: 2, width: 1, height: 1 };
      scene.tileLayers = [
        { id: "floor", name: "Floor", tiles: [{ ...tile, tile: "floor" }] },
        { id: "rug", name: "Rug", hidden: true, tiles: [{ ...tile, tile: "rug" }] },
      ];
    });
    const before = await snapshot(page);
    await page.getByRole("button", { name: "Open scene", exact: true }).tap();
    const desk = page.locator(".scene-desk");
    const button = (name) => desk.getByRole("button", { name, exact: true });
    const view = desk.getByText("View", { exact: true });
    const art = desk.getByRole("button", { name: "Artwork reference", exact: true });
    const actors = desk.getByRole("button", { name: "Actors reference", exact: true });
    const courier = desk.locator('.blockout-plane [data-actor="courier"]');
    const background = desk.locator(".blockout-plane .background");
    await expect(background).toBeHidden();
    expect(await blockoutPixel(page, 2, 2)).toBe(0);
    await view.tap();
    await expect(art).toHaveAttribute("aria-pressed", "false");
    await expect(actors).toHaveAttribute("aria-pressed", "false");
    await expect(courier).toBeHidden();
    await actors.tap();
    await art.tap();
    await view.tap();
    await expect(background).toBeVisible();
    await expect.poll(() => blockoutPixel(page, 2, 2)).toBe(102);
    expect(await blockoutPixel(page, 3, 2)).toBe(0);
    await expect(button("Undo")).toBeDisabled();
    await expect(button("Save blockout")).toBeDisabled();
    expect(await snapshot(page)).toEqual(before);

    const point = await tilePoint(page, 2, 2);
    const actorBounds = await courier.boundingBox();
    expect(point.x).toBeGreaterThan(actorBounds.x);
    expect(point.x).toBeLessThan(actorBounds.x + actorBounds.width);
    await page.touchscreen.tap(point.x, point.y);
    await expect(desk.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    await button("Eraser").tap();
    await page.touchscreen.tap(point.x, point.y);
    await expect(button("Save blockout")).toBeDisabled();
    await button("Undo").tap();
    await button("Save blockout").tap();
    await expect(desk.getByText("Blockout saved", { exact: true })).toBeVisible();
    const after = await snapshot(page);
    const original = before.project.scenes[0];
    expect(after.project.scenes[0]).toEqual({
      ...original,
      blockout: {
        ...original.blockout,
        terrain: [{ x: 2, y: 2, width: 1, height: 1, kind: "blocked" }],
      },
    });

    await button("Artwork").tap();
    await expect(courier).toBeHidden();
    await setSceneReference(page, "Blockout", false);
    await expect
      .poll(() => artworkLayerPixel(page))
      .toEqual(await starterLayerPixel(page, "floor"));
    await view.tap();
    await expect(art).toHaveCount(0);
    await expect(actors).toHaveAttribute("aria-pressed", "false");
    await actors.tap();
    await expect(courier).toBeVisible();
    await button("Sprites").tap();
    await expect(courier).toBeVisible();
    await view.tap();
    await expect(actors).toHaveCount(0);
    await expect(
      desk.getByRole("button", { name: "Blockout reference", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(art).toHaveAttribute("aria-pressed", "true");
    await art.tap();
    await expect(background).toBeHidden();
    await button("Blockout").tap();
    await expect(background).toBeVisible();
    await expect(courier).toBeVisible();
    await expect(button("Undo")).toBeEnabled();
    await button("Artwork").tap();
    await expect(courier).toBeVisible();
    await button("Sprites").tap();
    await expect(background).toBeHidden();
    expect(await snapshot(page)).toEqual(after);
  });
});

for (const [width, height, hasTouch] of [
  [1024, 768, true],
  [1440, 900, false],
]) {
  test.describe(`Artwork blockout reference at ${width} × ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch });
    test("paints artwork over draft terrain with collision inspection off", async ({
      page,
      workspace,
    }) => {
      await openWorld(page, workspace, ({ scenes: [scene] }) => {
        scene.tileLayers = [
          {
            id: "ground",
            name: "Ground",
            tiles: [{ x: 2, y: 2, width: 1, height: 1, tile: "floor" }],
          },
        ];
      });
      const before = await snapshot(page);
      const button = (name) => page.getByRole("button", { name, exact: true });
      await button("Open scene").click();
      await button("Walkable").click();
      const point = await tilePoint(page, 2, 2);
      const paint = () =>
        hasTouch ? page.touchscreen.tap(point.x, point.y) : page.mouse.click(point.x, point.y);
      await paint();
      await button("Artwork").click();
      const floor = await starterLayerPixel(page, "floor");
      const view = page.getByText("View", { exact: true });
      const blockout = page.getByRole("button", { name: "Blockout reference", exact: true });
      await view.press("Enter");
      await expect(blockout).toHaveAttribute("aria-pressed", "true");
      await blockout.press("Escape");
      await expect(view).toBeFocused();
      await expect(button("Collision overlay")).toHaveAttribute("aria-pressed", "false");
      await expect.poll(() => artworkLayerPixel(page)).not.toEqual(floor);
      await expect(button("Save artwork")).toBeDisabled();

      await artworkTile(page, "rug").click();
      await paint();
      await expect(page.getByText("Unsaved artwork", { exact: true })).toBeVisible();
      await button("Blockout").click();
      await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
      await button("Artwork").click();
      await view.click();
      await expect(blockout).toHaveAttribute("aria-pressed", "true");
      const rug = await starterLayerPixel(page, "rug");
      await expect.poll(() => artworkLayerPixel(page)).not.toEqual(rug);
      if (hasTouch) await blockout.tap();
      else await blockout.click();
      await view.click();
      await expect.poll(() => artworkLayerPixel(page)).toEqual(rug);
      await button("Undo").click();
      await expect.poll(() => artworkLayerPixel(page)).toEqual(floor);
      await expect(button("Save artwork")).toBeDisabled();
      expect(await snapshot(page)).toEqual(before);
    });
  });
}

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
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const overlay = page.getByRole("button", { name: "Collision overlay", exact: true });
  const collision = page.getByRole("status", { name: "Cell collision", exact: true });
  const blockout = page.getByRole("button", { name: "Blockout", exact: true });
  const blockoutCanvas = page.getByLabel("Blockout canvas");
  const artworkCanvas = page.getByLabel("Artwork canvas");
  const blocker = "Tile 2, 2 · Blocked · Terrain · Blocked / solid ground";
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

  await expect(overlay).toHaveAttribute("aria-pressed", "false");
  await overlay.press("Enter");
  await expect(overlay).toBeFocused();
  await expect(overlay).toHaveAttribute("aria-pressed", "true");
  const canvasTop = () => blockoutCanvas.evaluate((node) => node.getBoundingClientRect().top);
  const initialTop = await canvasTop();
  await inspectBlocker();
  await page.mouse.down();
  await expect(collision).toHaveText(blocker);
  await page.mouse.up();
  await expect(collision).toHaveText(blocker);
  expect(await canvasTop()).toBe(initialTop);
  await blockoutCanvas.press("ArrowRight");
  await expect(collision).toHaveText("Tile 3, 2 · Open · No terrain blocker");
  expect(await canvasTop()).toBe(initialTop);
  expect(await snapshot(page)).toEqual(original);

  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await setSceneReference(page, "Blockout", false);
  await expect(overlay).toHaveAttribute("aria-pressed", "false");
  await overlay.click();
  await page.getByRole("button", { name: "Add artwork layer", exact: true }).click();
  await artworkTile(page, "floor").click();
  await artworkCanvas.click({ position: await blockerPosition(artworkCanvas) });
  await expect(collision).toHaveText(blocker);
  await page.getByRole("button", { name: "Save artwork", exact: true }).click();
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
  const withArtwork = (await snapshot(page)).project.scenes[0];
  expect(withArtwork.blockout).toEqual(original.project.scenes[0].blockout);
  expect(withArtwork.tileLayers[0].tiles).toEqual([
    { tile: "floor", x: 2, y: 2, width: 1, height: 1 },
  ]);
  const floor = await starterLayerPixel(page, "floor");
  await overlay.click();
  await expect(collision).toHaveCount(0);
  await expect.poll(() => artworkLayerPixel(page)).toEqual(floor);
  await overlay.click();
  await inspectBlocker(artworkCanvas);
  await expect(collision).toHaveText(blocker);
  await expect.poll(() => sceneCellPixel(page, 2, 2)).not.toEqual(floor);

  await blockout.click();
  await page.getByRole("button", { name: "Eraser", exact: true }).click();
  await inspectBlocker();
  await page.mouse.down();
  await expect(collision).toHaveText(openCell);
  await page.mouse.up();
  await expect(collision).toHaveText(openCell);
  await blockoutCanvas.press("Control+z");
  await expect(collision).toHaveText(blocker);
  await page.getByRole("button", { name: "Save blockout", exact: true }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  const saved = await snapshot(page);
  expect(saved.project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 2, y: 2, width: 1, height: 1 },
  ]);
  expect(saved.project.scenes[0].tileLayers).toEqual(withArtwork.tileLayers);

  await reopenWorld(page);
  await open.click();
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await overlay.click();
  await inspectBlocker();
  await expect(collision).toHaveText(blocker);
  expect(await snapshot(page)).toEqual(saved);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(overlay).toBeVisible();
  expect(
    await overlay.evaluate(
      (button) =>
        button.getBoundingClientRect().right <=
        button.closest(".scene-desk").getBoundingClientRect().right,
    ),
  ).toBe(true);

  await chooseMovementProfile(page, "Platformer");
  await expect(overlay).toHaveAttribute("aria-pressed", "true");
  await expect(collision).toBeVisible();
  expect(await snapshot(page)).toEqual(saved);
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
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const overlay = page.getByRole("button", { name: "Collision overlay", exact: true });
  await overlay.click();
  const collision = page.getByRole("status", { name: "Cell collision", exact: true });
  const canvas = page.getByLabel("Blockout canvas");
  const inspect = async (x, y = 3) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.move(point.x, point.y);
  };
  const crate = page.getByRole("button", { name: /Crate with a long inventory description/ });
  const dialog = page.getByRole("dialog", { name: "Move actor" });
  const enabled = dialog.getByRole("checkbox", { name: "Blocking footprint" });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const move = async (x) => {
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    await crate.click();
    await dialog.getByLabel("X (pixels)", { exact: true }).fill(String(x));
    await save(dialog);
    await page.getByRole("button", { name: "Blockout", exact: true }).click();
  };

  await inspect(3);
  await expect(collision).toHaveText("Tile 3, 3 · Open · No terrain blocker");
  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await crate.click();
  await expect(enabled).not.toBeChecked();
  await enabled.press("Space");
  await expect(enabled).toBeChecked();
  await dialog.getByLabel("Footprint X offset (px)").fill("1");
  await dialog.getByLabel("Footprint Y offset (px)").fill("2");
  await dialog.getByLabel("Footprint width (px)").fill("5");
  await dialog.getByLabel("Footprint height (px)").fill("4");
  await save(dialog);
  await page.getByRole("button", { name: "Blockout", exact: true }).click();

  const canvasTop = () => canvas.evaluate((node) => node.getBoundingClientRect().top);
  await inspect(2);
  await expect(collision).toHaveText("Tile 2, 3 · Open · No terrain blocker");
  const top = await canvasTop();
  const nextClick = await tilePoint(page, 2, 2);
  await inspect(3);
  await expect(collision).toHaveText(`Tile 3, 3 · Blocked Actor · ${name}`);
  expect(await canvasTop()).toBe(top);
  await page.mouse.click(nextClick.x, nextClick.y);
  await expect(collision).toHaveText("Tile 2, 2 · Blocked · Terrain · Blocked / solid ground");
  await undo.click();
  await expect(collision).toBeEmpty();
  await inspect(2, 2);
  await expect(collision).toHaveText("Tile 2, 2 · Open · No terrain blocker");

  await move(32);
  await inspect(3);
  await expect(collision).toHaveText("Tile 3, 3 · Open · No terrain blocker");
  await inspect(4);
  const terrain = "Tile 4, 3 · Blocked · Terrain · Blocked / solid ground";
  await expect(collision).toHaveText(`${terrain} Actor · ${name}`);
  await move(40);
  await inspect(4);
  await expect(collision).toHaveText(terrain);
  await inspect(5);
  await expect(collision).toHaveText(`Tile 5, 3 · Blocked Actor · ${name}`);

  await undo.click();
  await inspect(5);
  await expect(collision).toHaveText("Tile 5, 3 · Open · No terrain blocker");
  await inspect(4);
  await expect(collision).toHaveText(`${terrain} Actor · ${name}`);
  await redo.click();
  await inspect(4);
  await expect(collision).toHaveText(terrain);
  await inspect(5);
  await expect(collision).toHaveText(`Tile 5, 3 · Blocked Actor · ${name}`);

  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await crate.click();
  await dialog.getByLabel("Footprint width (px)").fill("6");
  await save(dialog);
  expect((await readScene()).actors[1].footprint.width).toBe(6);

  await crate.click();
  await enabled.uncheck();
  await save(dialog);
  await page.getByRole("button", { name: "Blockout", exact: true }).click();
  await inspect(5);
  await expect(collision).toHaveText("Tile 5, 3 · Open · No terrain blocker");
  expect((await readScene()).actors[1].footprint).toBeUndefined();
  await undo.click();
  await inspect(5);
  await expect(collision).toHaveText(`Tile 5, 3 · Blocked Actor · ${name}`);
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
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await overlay.click();
  await inspect(5);
  await expect(collision).toHaveText(`Tile 5, 3 · Blocked Actor · ${name}`);
  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await expect(crate).toHaveAccessibleName(/\(40, 24\) px/);
  expect(await readScene()).toEqual(saved);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(overlay).toBeVisible();
  await crate.click();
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
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const tool = page.getByLabel("Brush action", { exact: true });
  const overlay = page.getByRole("button", { name: "Collision overlay", exact: true });
  const collision = page.getByRole("status", { name: "Cell collision", exact: true });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const saveBlockout = page.getByRole("button", { name: "Save blockout", exact: true });
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const terrain = "Terrain · Blocked / solid ground";
  const hover = async (x) => {
    const point = await tilePoint(page, x, 2);
    await page.mouse.move(point.x, point.y);
  };
  const verify = async (x, readout) => {
    await hover(x);
    await expect(collision).toHaveText(`Tile ${x}, 2 · ${readout}`);
  };
  const clickCell = async (x) => {
    const point = await tilePoint(page, x, 2);
    await page.mouse.click(point.x, point.y);
  };
  await tool.selectOption("open");
  await expect(overlay).toHaveAttribute("aria-pressed", "true");
  await overlay.press("Enter");
  await expect(overlay).toHaveAttribute("aria-pressed", "false");
  await expect(tool).toHaveValue("");
  await expect(page.getByRole("button", { name: "Brush", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await clickCell(2);
  await expect(saveBlockout).toBeDisabled();
  await tool.selectOption("open");
  await expect(overlay).toHaveAttribute("aria-pressed", "true");
  await verify(2, `Blocked · ${terrain}`);
  const blockedPixel = await sceneCellPixel(page, 2, 2);
  await stroke(page, 2, 2, 3, 2);
  await expect(collision).toHaveText(
    `Tile 3, 2 · Open · Override · Force open Underlying · ${terrain}`,
  );
  await page.mouse.up();
  for (const x of [2, 3]) await verify(x, `Open · Override · Force open Underlying · ${terrain}`);
  await expect.poll(() => sceneCellPixel(page, 2, 2)).not.toEqual(blockedPixel);

  await undo.click();
  await expect(saveBlockout).toBeDisabled();
  for (const x of [2, 3]) await verify(x, `Blocked · ${terrain}`);
  await redo.click();
  for (const x of [2, 3]) await verify(x, `Open · Override · Force open Underlying · ${terrain}`);

  await tool.selectOption("blocked");
  await clickCell(5);
  await verify(5, "Blocked · Override · Force blocked Underlying · Open");
  const crate = page.getByRole("button", { name: /^Crate \(/ });
  const moveDialog = page.getByRole("dialog", { name: "Move actor" });
  const move = async (x) => {
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    await crate.click();
    await moveDialog.getByLabel("X (pixels)", { exact: true }).fill(String(x));
    await moveDialog.getByLabel("Y (pixels)", { exact: true }).fill("16");
    await save(moveDialog);
    await page.getByRole("button", { name: "Blockout", exact: true }).click();
  };
  await move(24);
  await verify(3, `Open · Override · Force open Underlying · ${terrain} · Actor · Crate`);
  await move(40);
  await verify(3, `Open · Override · Force open Underlying · ${terrain}`);
  await verify(5, "Blocked · Override · Force blocked Underlying · Actor · Crate");

  await tool.selectOption("clear");
  await hover(2);
  await page.mouse.down();
  await expect(collision).toHaveText(`Tile 2, 2 · Blocked · ${terrain}`);
  await canvas.press("Escape");
  await expect(collision).toHaveText(
    `Tile 2, 2 · Open · Override · Force open Underlying · ${terrain}`,
  );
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
  await verify(3, `Open · Override · Force open Underlying · ${terrain}`);
  expect(await snapshot(page)).toEqual(beforeSave);
  await saveBlockout.click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();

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
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await overlay.click();
  await verify(2, `Blocked · ${terrain}`);
  await verify(3, `Open · Override · Force open Underlying · ${terrain}`);
  await verify(5, "Blocked · Override · Force blocked Underlying · Actor · Crate");
  expect(await snapshot(page)).toEqual(saved);

  await tool.selectOption("clear");
  await clickCell(3);
  await verify(3, `Blocked · ${terrain}`);
  await expect(saveBlockout).toBeEnabled();
  await sceneCommands(page).getByRole("button", { name: "Scene actions", exact: true }).click();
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
  await expect(tool).toBeVisible();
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
  const tool = page.getByLabel("Brush action", { exact: true });
  await tool.selectOption("open");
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
  await expect(collision).toHaveText("Tile 11, 8 · Blocked Actor · Crate");
  const blocked = await sceneCellPixel(page, cell.x, cell.y);
  await page.mouse.down();
  await expect(collision).toHaveText(
    "Tile 11, 8 · Open · Override · Force open Underlying · Actor · Crate",
  );
  const preview = await sceneCellPixel(page, cell.x, cell.y);
  expect(preview).not.toEqual(blocked);
  await page.mouse.up();
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  expect(await sceneCellPixel(page, cell.x, cell.y)).toEqual(preview);

  await page.getByRole("button", { name: "Collision overlay", exact: true }).click();
  await expect(collision).toHaveCount(0);
  const faded = await sceneCellPixel(page, cell.x, cell.y);
  expect(faded).not.toEqual(preview);
  const floor = await starterLayerPixel(page, "floor");
  expect(faded).not.toEqual(floor);
  await page.getByRole("button", { name: "Sprites", exact: true }).click();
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
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const overlay = page.getByRole("button", { name: "Collision overlay", exact: true });
  const collision = page.getByRole("status", { name: "Cell collision", exact: true });
  const override = page.getByLabel("Brush action", { exact: true });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const saveBlockout = page.getByRole("button", { name: "Save blockout", exact: true });
  const oneWay = "Landing only · Terrain · One-way platform";
  const openTile = "Open · No terrain blocker";
  const blocked = "Blocked · Terrain · Blocked / solid ground";
  const inspect = async (x, description) => {
    const point = await tilePoint(page, x, 2);
    await page.mouse.move(point.x, point.y);
    await expect(collision).toHaveText(`Tile ${x}, 2 · ${description}`);
  };

  await overlay.press("Enter");
  await expect(overlay).toBeFocused();
  await inspect(5, "Open · Override · Force open Underlying · Terrain · Blocked / solid ground");
  await chooseMovementProfile(page, "Platformer");
  await expect(override).toBeDisabled();
  await inspect(5, blocked);
  await page.getByRole("button", { name: "One-way platform", exact: true }).click();
  await stroke(page, 3, 2, 4, 2);
  await expect(collision).toHaveText(`Tile 4, 2 · ${oneWay}`);
  await page.mouse.up();
  await inspect(3, oneWay);
  await inspect(4, oneWay);
  expect(
    await page.locator(".scene-collision-layer canvas").evaluate((canvas) => {
      const plane = canvas.closest(".blockout-plane");
      const viewport = plane.parentElement;
      const tile = plane.offsetWidth / 20;
      return Array.from(
        canvas
          .getContext("2d")
          .getImageData(3.5 * tile - viewport.scrollLeft, 2.1875 * tile - viewport.scrollTop, 1, 1)
          .data,
      );
    }),
  ).toEqual([139, 212, 250, 255]);

  await undo.click();
  await inspect(3, openTile);
  await inspect(4, openTile);
  await redo.click();
  await inspect(3, oneWay);
  await inspect(4, oneWay);
  expect((await snapshot(page)).project.scenes[0]).toEqual(original);
  await saveBlockout.click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  const saved = await snapshot(page);
  expect(saved.project.scenes[0]).toEqual({
    ...original,
    blockout: {
      ...original.blockout,
      profile: "platformer",
      terrain: [...original.blockout.terrain, { kind: "one-way", x: 3, y: 2, width: 2, height: 1 }],
    },
  });
  await reopenWorld(page);
  await open.click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await overlay.click();
  await sceneActionsMenu(page).press("Enter");
  await expect(movementProfile(page)).toHaveAccessibleDescription("Platformer");
  await movementProfile(page).press("Escape");
  await inspect(3, oneWay);
  await inspect(5, blocked);
  expect(await snapshot(page)).toEqual(saved);

  await page.setViewportSize({ width: 1024, height: 768 });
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

test("browser Browse preserves the field on cancel and selects a parent for Create", async ({
  page,
  workspace,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "platform", { value: "MacIntel" }),
  );
  const picker = "/api/project-folder-picker";
  let selected = "";
  await page.route(`**${picker}`, (route) => {
    expect(route.request().method()).toBe("POST");
    return selected ? route.fulfill({ json: { path: selected } }) : route.fulfill({ status: 204 });
  });
  await page.goto(workspace.origin);
  const browse = page.getByRole("button", { name: "Browse", exact: true });
  const choose = async (folder) => {
    selected = folder;
    const response = page.waitForResponse((r) => new URL(r.url()).pathname === picker);
    await browse.press("Enter");
    await response;
    await expect(browse).toBeFocused();
  };
  const open = page.getByLabel("Project folder or JSON file");
  await open.fill("/typed-path");
  await choose("");
  await expect(open).toHaveValue("/typed-path");
  await choose("/Projects");
  await expect(open).toHaveValue("/Projects");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Create new project" }).click();
  await page.getByLabel("Project name").fill("Willow Landing");
  await choose("/Projects");
  const destination = page.getByLabel("New project folder");
  await expect(destination).toHaveValue("/Projects/Willow Landing");
  await choose("");
  await expect(destination).toHaveValue("/Projects/Willow Landing");
});

test("creates a saved project and first scene from the workbench", async ({ page, workspace }) => {
  const folder = join(workspace.folder, "forest");
  const unrelated = '{ "tool": "forest atlas" }\n';
  await mkdir(folder);
  await writeFile(join(folder, "project.json"), unrelated);
  await page.goto(`${workspace.origin}/`);
  await page.getByRole("button", { name: "Create new project" }).click();
  await page.getByLabel("Project name").fill("Forest Path");
  await page.getByLabel("New project folder").fill(folder);
  await page.getByRole("button", { name: "Create project", exact: true }).click();
  await expect(page).toHaveURL(`${workspace.origin}/projects/forest-path/`);
  const map = page.getByLabel("World map canvas");
  const first = map.getByRole("button", { name: "Create first scene", exact: true });
  const sidebarCreate = page.getByRole("button", { name: "New scene", exact: true });
  const tools = page.getByRole("group", { name: "Map view controls" });
  const hint = page.getByText("Select a scene to see its details.", { exact: true });
  await expect(first).toBeVisible();
  await expect(sidebarCreate).toBeVisible();
  await expect(tools).toHaveCount(0);
  await expect(hint).toHaveCount(0);
  await expectCenteredInMap(first, map);
  const dialog = page.getByRole("dialog", { name: "New scene" });
  const name = dialog.getByLabel("Scene name", { exact: true });
  for (const opener of [sidebarCreate, first]) {
    await opener.press("Enter");
    await expect(name).toBeFocused();
    await name.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  }
  await first.press("Enter");
  await expect(name).toHaveAttribute("name", "scene-name");
  await expect(name).toHaveAttribute("autocomplete", "off");
  await expect(dialog.locator("form")).toHaveAttribute("autocomplete", "off");
  await expect(dialog.locator("input[data-1p-ignore]")).toHaveCount(3);
  await name.fill("Forest entryway");
  await save(dialog);
  const card = map.getByRole("button", { name: "Forest entryway", exact: true });
  await expect(card).toBeFocused();
  await expect(card).toHaveAttribute("aria-pressed", "true");
  await expect(tools).toBeVisible();
  await expect(
    page
      .getByRole("complementary", { name: "World inspector" })
      .getByRole("heading", { name: "Forest entryway" }),
  ).toBeVisible();
  await expectCenteredInMap(card, map);
  await page.reload();
  await expect(
    page.getByLabel("World map canvas").getByRole("button", { name: "Forest entryway" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Switch project", exact: true }).click();
  const recent = page.getByRole("region", { name: "Recent projects" });
  await recent.getByRole("button", { name: "Forest Path", exact: true }).click();
  const switcher = page.getByRole("dialog", { name: "Switch project" });
  await expect(switcher.getByLabel("Project folder or JSON file")).toHaveValue(
    join(folder, "cartquilt.json"),
  );
  await switcher.getByRole("button", { name: "Switch project", exact: true }).click();
  await expect(switcher).toBeHidden();
  await expect(page).toHaveURL(`${workspace.origin}/projects/forest-path/`);
  await expect(
    page.getByRole("button", { name: "Forest entryway", exact: true }).first(),
  ).toBeVisible();
  expect(await readFile(join(folder, "project.json"), "utf8")).toBe(unrelated);
  const inspector = page.getByRole("complementary", { name: "World inspector" });
  await revealDelete(inspector);
  await inspector.getByRole("button", { name: "Delete scene", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Delete scene" })
    .getByRole("button", { name: "Delete scene", exact: true })
    .click();
  await expect(first).toBeFocused();
  await expect(tools).toHaveCount(0);
  await expect(hint).toHaveCount(0);
  await expectCenteredInMap(first, map);
  expect((await snapshot(page)).project.scenes).toHaveLength(0);
  await page.getByRole("button", { name: "Switch project", exact: true }).click();
  await recent
    .getByRole("button", { name: "Remove Forest Path from recent projects" })
    .press("Enter");
  await expect(recent).toHaveCount(0);
  await expect(switcher.getByRole("button", { name: "Switch project", exact: true })).toBeFocused();
});

test("confirms a project switch and returns to the current scene after cancel or failure", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  const url = page.url();
  const trigger = page.getByRole("button", { name: "Switch project", exact: true });
  const switcher = page.getByRole("dialog", { name: "Switch project" });
  const path = switcher.getByLabel("Project folder or JSON file");
  await trigger.press("Enter");
  await expect(path).toBeFocused();
  await expect(switcher).toHaveAccessibleDescription(/will close Threadvale/);
  await path.fill(join(workspace.folder, "missing"));
  await switcher.getByRole("button", { name: "Switch project" }).click();
  await expect(switcher.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(url);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(path).toHaveValue(join(workspace.folder, "missing"));
  await expect(switcher.getByRole("button", { name: "Cancel" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(switcher).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.getByLabel("Artwork canvas", { exact: true })).toBeVisible();
  await trigger.click();
  await switcher.getByRole("button", { name: "Create new project" }).click();
  const destination = join(workspace.folder, "canal");
  await switcher.getByLabel("Project name").fill("Canal");
  await switcher.getByLabel("New project folder").fill(destination);
  await switcher.getByRole("button", { name: "Cancel" }).click();
  await expect(page).toHaveURL(url);
  await expect(switcher).toBeHidden();
  await trigger.click();
  await switcher.getByRole("button", { name: "Create new project" }).click();
  await switcher.getByLabel("Project name").fill("Canal");
  await switcher.getByLabel("New project folder").fill(destination);
  await switcher.getByRole("button", { name: "Create and switch" }).click();
  await expect(page).toHaveURL(workspace.origin + "/projects/canal/");
  await expect(page.locator(".project-name")).toHaveText("Canal");
});

test("canceling a pending project open keeps the original workspace", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const url = page.url();
  const trigger = page.getByRole("button", { name: "Switch project", exact: true });
  await trigger.click();
  const switcher = page.getByRole("dialog", { name: "Switch project" });
  await switcher.getByRole("button", { name: "Threadvale", exact: true }).click();
  const endpoint = workspace.origin + "/api/project-open";
  let release;
  const responseGate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(endpoint, async (route) => {
    await responseGate;
    await route.continue();
  });
  const started = page.waitForRequest(endpoint);
  await switcher.getByRole("button", { name: "Switch project", exact: true }).click();
  await started;
  const canceled = page.waitForEvent("requestfailed", {
    predicate: (request) => request.url() === endpoint,
  });
  try {
    await switcher.getByRole("button", { name: "Cancel", exact: true }).click();
  } finally {
    release();
  }
  await canceled;
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(url);
  await expect(page.getByLabel("World map canvas")).toBeVisible();
});

for (const create of [false, true]) {
  test(`stays in the workspace while a ${create ? "new" : "recent"} project's page is loading`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const originalURL = page.url();
    const trigger = page.getByRole("button", { name: "Switch project", exact: true });
    await trigger.click();
    const switcher = page.getByRole("dialog", { name: "Switch project" });
    const cancel = switcher.getByRole("button", { name: "Cancel", exact: true });
    const folder = join(workspace.folder, "canal");
    if (create) {
      await switcher.getByRole("button", { name: "Create new project" }).click();
      await switcher.getByLabel("Project name").fill("Canal");
      await switcher.getByLabel("New project folder").fill(folder);
    } else {
      await switcher.getByRole("button", { name: "Threadvale", exact: true }).click();
    }

    const endpoint = workspace.origin + (create ? "/api/projects" : "/api/project-open");
    let releaseResponse;
    const responseGate = new Promise((resolve) => {
      releaseResponse = resolve;
    });
    await page.route(endpoint, async (route) => {
      const response = await route.fetch();
      await responseGate;
      await route.fulfill({ response });
    });
    const destination = workspace.origin + (create ? "/projects/canal/" : "/projects/threadvale/");
    let releasePage;
    const pageGate = new Promise((resolve) => {
      releasePage = resolve;
    });
    await page.route(destination, async (route) => {
      await pageGate;
      await route.continue();
    });

    try {
      await switcher
        .getByRole("button", { name: create ? "Create and switch" : "Switch project", exact: true })
        .click();
      await expect(switcher.getByRole("status")).toHaveText(
        create ? "Creating project…" : "Opening project…",
      );
      if (create) {
        // The server has already written the project, but the picker still has no receipt.
        await expect
          .poll(
            async () =>
              JSON.parse(await readFile(join(folder, "cartquilt.json"), "utf8").catch(() => "null"))
                ?.name,
          )
          .toBe("Canal");
        await expect(cancel).toBeDisabled();
        await page.keyboard.press("Escape");
        await expect(switcher).toBeVisible();
      }
      // Locator actions wait for an in-progress navigation. Use the button's screen
      // coordinates to click the still-visible picker while the HTML is delayed.
      const bounds = await cancel.boundingBox();
      const loading = page.waitForRequest(destination);
      releaseResponse();
      await loading;
      const stopped = page.waitForEvent("requestfailed", {
        predicate: (req) => req.isNavigationRequest() && req.url() === destination,
      });
      await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      releasePage();
      await stopped;
    } finally {
      releaseResponse();
      releasePage();
    }
    await expect(switcher).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(page).toHaveURL(originalURL);
    if (create) {
      await trigger.click();
      await expect(switcher.getByRole("button", { name: "Canal", exact: true })).toBeVisible();
    }
  });
}

async function expectCenteredInMap(item, map) {
  const [bounds, viewport] = await Promise.all([item.boundingBox(), map.boundingBox()]);
  expect(
    Math.abs(bounds.x + bounds.width / 2 - viewport.x - viewport.width / 2),
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(bounds.y + bounds.height / 2 - viewport.y - viewport.height / 2),
  ).toBeLessThanOrEqual(1);
}

test("places new scenes beside a visible selection and at the center of an empty view", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const map = page.getByLabel("World map canvas");
  const plane = map.locator(".world-plane");
  const card = (name) => map.getByRole("button", { name, exact: true });
  const create = async (label) => {
    await page.getByRole("button", { name: "New scene", exact: true }).click();
    const name = page.getByRole("dialog", { name: "New scene" }).getByLabel("Scene name");
    await name.fill(label);
    await name.press("Enter");
    await expect(card(label)).toBeFocused();
    await expect(card(label)).toHaveAttribute("aria-pressed", "true");
  };
  await card("Sluice Walk").click();
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const transform = await plane.getAttribute("style");
  const start = (await snapshot(page)).project.scenes[0];
  await create("Pump House");
  await expect(plane).toHaveAttribute("style", transform);
  const joined = (await snapshot(page)).project.scenes;
  expect(joined[0]).toEqual(start);
  expect(joined[1].world).toEqual({ x: start.world.x + 232, y: start.world.y });

  const bounds = await map.boundingBox();
  await page.mouse.move(bounds.x + 40, bounds.y + 40);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(bounds.x + 670, bounds.y + 40);
  await page.mouse.up({ button: "middle" });
  const panned = await plane.getAttribute("style");
  expect(panned).not.toEqual(transform);
  await create("Spillway");
  await expect(plane).toHaveAttribute("style", panned);
  await expectCenteredInMap(card("Spillway"), map);
  const finished = await snapshot(page);
  expect(finished.project.scenes.slice(0, 2)).toEqual(joined);
  await page.reload();
  expect(await snapshot(page)).toEqual(finished);
});

test("persists pointer and keyboard card moves without changing connections", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [willow, loom] }) => {
    loom.entrances = [{ id: "west-door", name: "West door", x: 0, y: 0 }];
    willow.exits = [
      {
        id: "mill-gate",
        name: "Mill gate",
        x: 1,
        y: 1,
        width: 1,
        height: 1,
        destination: { sceneId: loom.id, entranceId: "west-door" },
      },
    ];
  });
  const map = page.getByLabel("World map canvas");
  const plane = map.locator(".world-plane");
  const willow = map.getByRole("button", { name: "Willow Bank", exact: true });
  const loom = map.getByRole("button", { name: "Loom Yard", exact: true });
  await willow.click();
  const before = await snapshot(page);
  const transform = await plane.getAttribute("style");
  const empty = await map.evaluate((element) => {
    const { left, top } = element.getBoundingClientRect();
    return { x: left + 12, y: top + 12 };
  });
  await page.mouse.move(empty.x, empty.y);
  const cursorAt = (point) =>
    page.evaluate(({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)).cursor, point);
  expect(await cursorAt(empty)).toBe("default");
  await page.mouse.down();
  await page.mouse.move(empty.x + 20, empty.y + 20);
  await expect(plane).toHaveAttribute("style", transform);
  expect(await cursorAt({ x: empty.x + 20, y: empty.y + 20 })).toBe("default");
  await page.mouse.up();
  expect(await snapshot(page)).toEqual(before);

  await page.mouse.move(empty.x, empty.y);
  await page.mouse.down({ button: "middle" });
  expect(await cursorAt(empty)).toBe("grabbing");
  await page.mouse.up({ button: "middle" });
  expect(await cursorAt(empty)).toBe("default");
  await expect(plane).toHaveAttribute("style", transform);

  const card = await loom.boundingBox();
  expect(await cursorAt({ x: card.x + card.width / 2, y: card.y + card.height / 2 })).toBe("grab");
  await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(card.x + card.width / 2 - 30, card.y + card.height / 2 + 40);
  await page.mouse.up({ button: "middle" });
  await expect(plane).not.toHaveAttribute("style", transform);
  await expect(willow).toHaveAttribute("aria-pressed", "true");
  expect(await snapshot(page)).toEqual(before);
  const zoom = await plane.evaluate(
    (element) => new DOMMatrix(getComputedStyle(element).transform).a,
  );
  const original = before.project.scenes[0].world;
  const expected = {
    x: original.x + Math.round(48 / zoom),
    y: original.y + Math.round(24 / zoom),
  };
  await expect(page.getByText("Map position", { exact: true })).toHaveCount(0);
  await beginCardDrag(page, willow);
  await expectCardPosition(willow, expected);
  expect(await snapshot(page)).toEqual(before);
  await page.keyboard.press("Escape");
  await expectCardPosition(willow, original);
  await page.mouse.up();
  expect(await snapshot(page)).toEqual(before);

  await dragCard(page, willow);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Scene position saved" })).toBeVisible();
  await expectCardPosition(willow, expected);
  const after = await snapshot(page);
  expect(after.project.scenes).toEqual([
    { ...before.project.scenes[0], world: expected },
    ...before.project.scenes.slice(1),
  ]);
  await page.reload();
  await expectCardPosition(willow, expected);
  await willow.click();
  const actions = page.getByLabel("Scene actions", { exact: true });
  await actions.press("Enter");
  const move = page.getByRole("button", { name: "Move on map", exact: true });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Rename scene", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(move).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(actions).toBeFocused();
  await expect(move).toBeHidden();
  const hint = page.getByText("Arrow keys to move · Enter to apply · Esc to cancel");
  const writes = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/scenes/willow-bank/actions")) {
      writes.push(request.postDataJSON());
    }
  });
  const moved = { x: expected.x + 32, y: expected.y - 16 };
  const nudge = async () => {
    await moveOnMap(page);
    await expect(move).toBeHidden();
    await expect(willow).toBeFocused();
    await expect(hint).toBeVisible();
    await expect(willow).toHaveAccessibleDescription(await hint.textContent());
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowUp");
    await expectCardPosition(willow, moved);
    expect(writes).toHaveLength(0);
  };
  await nudge();
  await page.keyboard.press("Escape");
  await expect(hint).toBeHidden();
  await expectCardPosition(willow, expected);
  expect(await snapshot(page)).toEqual(after);

  await nudge();
  await page.keyboard.press("Enter");
  await expect(hint).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Scene position saved" })).toBeVisible();
  expect(writes).toEqual([{ action: "position", baseRevision: after.revision, world: moved }]);
  await page.reload();
  await expectCardPosition(willow, moved);
  expect((await snapshot(page)).project.scenes).toEqual([
    { ...after.project.scenes[0], world: moved },
    ...after.project.scenes.slice(1),
  ]);
});

async function moveOnMap(page) {
  await page.getByLabel("Scene actions", { exact: true }).press("Enter");
  await page.getByRole("button", { name: "Move on map", exact: true }).press("Enter");
}

async function expectCardPosition(card, { x, y }) {
  await expect(card).toHaveCSS("left", `${x}px`);
  await expect(card).toHaveCSS("top", `${y}px`);
}

async function dragCard(page, card) {
  await beginCardDrag(page, card);
  await page.mouse.up();
}

async function beginCardDrag(page, card) {
  const position = await card.boundingBox();
  const x = position.x + position.width / 2;
  const y = position.y + position.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 48, y + 24, { steps: 4 });
}

test("a rejected card drop returns to the saved position and can be retried", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const before = await snapshot(page);
  const card = page
    .getByLabel("World map canvas")
    .getByRole("button", { name: "Willow Bank", exact: true });
  const route = "**/api/project/scenes/willow-bank/actions";
  await page.route(route, (request) => request.fulfill({ status: 500 }), { times: 1 });
  await dragCard(page, card);
  await expect(page.getByRole("alert")).toHaveText(
    "Could not save the scene position. Showing the latest saved position.",
  );
  await expectCardPosition(card, before.project.scenes[0].world);
  expect(await snapshot(page)).toEqual(before);
  await dragCard(page, card);
  await expect(page.getByRole("status").filter({ hasText: "Scene position saved" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect((await snapshot(page)).project.scenes[0].world).not.toEqual(
    before.project.scenes[0].world,
  );
});

test("arranges real scenes and reopens named connections by stable ID", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const map = page.getByLabel("World map canvas");
  const willow = map.getByRole("button", { name: "Willow Bank" });
  const loom = map.getByRole("button", { name: "Loom Yard" });
  const dialog = page.getByRole("dialog");
  await loom.click();
  await expect(loom).toHaveAttribute("aria-pressed", "true");
  await expect(
    page
      .getByRole("complementary", { name: "World inspector" })
      .getByRole("heading", { name: "Loom Yard" }),
  ).toBeVisible();
  await loom.press("ArrowLeft");
  await page.getByRole("button", { name: "Zoom out" }).click();
  const transform = await map.locator(".world-plane").getAttribute("style");
  await loom.dblclick();
  await expect(
    page.locator(".scene-desk").getByRole("heading", { name: "Loom Yard" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(loom).toBeFocused();
  await expect(loom).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".world-plane")).toHaveAttribute("style", transform);
  const fit = page.getByRole("button", { name: "Fit all scenes in view", exact: true });
  const tooltip = page.getByRole("tooltip");
  const zoomIn = page.getByRole("button", { name: "Zoom in", exact: true });
  const clipped = () =>
    map.evaluate((node) => {
      const view = node.getBoundingClientRect();
      return Array.from(node.querySelectorAll(".map-card")).filter((card) => {
        const bounds = card.getBoundingClientRect();
        return (
          bounds.left < view.left ||
          bounds.right > view.right ||
          bounds.top < view.top ||
          bounds.bottom > view.bottom
        );
      }).length;
    });
  await fit.hover();
  await expect(tooltip).toHaveText("Fit all scenes in view");
  await expect(tooltip).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(tooltip).toBeHidden();
  for (let i = 0; i < 6; i++) await loom.press("ArrowLeft");
  await expect.poll(clipped).toBeGreaterThan(0);
  await zoomIn.focus();
  await page.keyboard.press("Tab");
  await expect(fit).toBeFocused();
  await expect(tooltip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect.poll(clipped).toBe(0);
  await zoomIn.click();
  await expect.poll(clipped).toBeGreaterThan(0);
  await fit.click();
  await expect.poll(clipped).toBe(0);

  const fitted = await map.locator(".world-plane").getAttribute("style");
  await loom.press("Enter");
  await expect(
    page.locator(".scene-desk").getByRole("heading", { name: "Loom Yard" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(loom).toBeFocused();
  await expect(loom).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".world-plane")).toHaveAttribute("style", fitted);
  await page.getByRole("button", { name: "Add entrance", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("West door");
  await expect(dialog.getByRole("button", { name: "Loom Yard tile grid" })).toBeVisible();
  await save(dialog, "Add entrance");
  await expect(
    page
      .getByRole("complementary", { name: "World inspector" })
      .getByRole("button", { name: /^West door/ }),
  ).toBeVisible();
  await willow.click();
  await page.getByRole("button", { name: "Add exit", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("To the mill");
  await dialog.getByLabel("Width (tiles)", { exact: true }).fill("2");
  await dialog.getByLabel("Height (tiles)", { exact: true }).fill("2");
  await save(dialog, "Create exit");
  const before = await snapshot(page);
  const exit = before.project.scenes.find((s) => s.id === "willow-bank").exits[0];
  expect(exit).toMatchObject({ width: 2, height: 2 });
  await page.getByText("World connections", { exact: true }).click();
  await page
    .getByRole("button", { name: "Willow Bank · To the mill → Loom Yard · West door" })
    .click();
  await dialog.getByLabel("Name", { exact: true }).fill("Mill gate");
  await save(dialog);
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await loom.click();
  await page.getByLabel("Scene actions", { exact: true }).press("Enter");
  await page.getByRole("button", { name: "Rename scene", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("Mill yard");
  await save(dialog);
  await page.reload();
  await page.getByText("World connections", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Willow Bank · Mill gate → Mill yard · West door" }),
  ).toBeVisible();
  const after = (await snapshot(page)).project.scenes;
  expect(after.find((s) => s.id === "loom-yard").world).toEqual(
    before.project.scenes.find((s) => s.id === "loom-yard").world,
  );
  expect(after.find((s) => s.id === "willow-bank").exits[0]).toEqual({
    ...exit,
    name: "Mill gate",
  });
});

async function revealDelete(inspector) {
  const action = inspector.getByRole("button", { name: "Delete scene", exact: true });
  if (!(await action.isVisible()))
    await inspector.getByLabel("Scene actions", { exact: true }).press("Enter");
}

test("removes saved connections and scenes without breaking incoming links", async ({
  page,
  workspace,
}) => {
  await page.clock.install();
  await openWorld(page, workspace);
  const map = page.getByLabel("World map canvas");
  const willow = map.getByRole("button", { name: "Willow Bank", exact: true });
  const loom = map.getByRole("button", { name: "Loom Yard", exact: true });
  const inspector = page.getByRole("complementary", { name: "World inspector" });
  const dialog = page.getByRole("dialog");
  const createConnection = async (kind, name) => {
    await inspector.getByRole("button", { name: kind, exact: true }).click();
    await dialog.getByLabel("Name", { exact: true }).fill(name);
    await save(dialog, kind === "Add exit" ? "Create exit" : "Add entrance");
  };
  await loom.click();
  await createConnection("Add entrance", "West gate");
  await willow.click();
  await createConnection("Add exit", "Old gate");
  const connected = await snapshot(page);
  const removeConnection = async (name) => {
    await dialog.getByRole("button", { name, exact: true }).click();
    await confirmAction(page, name);
  };
  await loom.click();
  const entrance = inspector.getByRole("button", { name: /^West gate/ });
  await entrance.press("Enter");
  const removeEntrance = dialog.getByRole("button", { name: "Remove entrance", exact: true });
  await removeEntrance.press("Enter");
  const removal = page.getByRole("alertdialog", { name: "Remove entrance" });
  await removal.getByRole("button", { name: "Cancel" }).press("Escape");
  await expect(removal).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(removeEntrance).toBeFocused();
  expect(await snapshot(page)).toEqual(connected);
  await removeConnection("Remove entrance");
  await expect(dialog.getByRole("alert")).toContainText("Relink or remove this exit");
  // Close and focus the next control before the browser paints another frame.
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  await dialog.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(entrance).toBeFocused();
  const actions = inspector.getByLabel("Scene actions", { exact: true });
  await actions.focus();
  await page.clock.runFor(32);
  await expect(actions).toBeFocused();
  await page.keyboard.press("Enter");
  await page.clock.resume();
  await inspector.getByRole("button", { name: "Delete scene", exact: true }).click();
  await dialog.getByRole("button", { name: "Delete scene", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Relink or remove this exit");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(await snapshot(page)).toEqual(connected);

  await willow.click();
  await inspector.getByRole("button", { name: /^Old gate/ }).click();
  await removeConnection("Remove exit");
  await expect(dialog).toBeHidden();
  await expect(inspector.getByRole("heading", { name: "Willow Bank", exact: true })).toBeFocused();
  await loom.click();
  await inspector.getByRole("button", { name: /^West gate/ }).click();
  await removeConnection("Remove entrance");
  await expect(dialog).toBeHidden();
  await page.reload();
  await loom.click();
  await expect(inspector.getByRole("button", { name: /^West gate/ })).toHaveCount(0);
  await revealDelete(inspector);
  await inspector.getByRole("button", { name: "Delete scene", exact: true }).click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(loom).toBeVisible();
  await revealDelete(inspector);
  await inspector.getByRole("button", { name: "Delete scene", exact: true }).click();
  await dialog.getByRole("button", { name: "Delete scene", exact: true }).click();
  await expect(loom).toHaveCount(0);
  await expect(willow).toHaveAttribute("aria-pressed", "true");
  await expect(inspector.getByRole("heading", { name: "Willow Bank", exact: true })).toBeFocused();
  const survivingURL = projectURL(page).href + "#scene=willow-bank";
  await expect(page).toHaveURL(survivingURL);
  await page.reload();
  await expect(page).toHaveURL(survivingURL);
  await expect(willow).toHaveAttribute("aria-pressed", "true");
  await expect(loom).toHaveCount(0);
  const [remaining] = (await snapshot(page)).project.scenes;
  const { exits, ...expected } = connected.project.scenes[0];
  expect(remaining).toMatchObject(expected);
  expect(remaining.exits ?? []).toEqual([]);
});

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
  await button("GBC viewport").click();
  const plane = page.locator(".blockout-plane");
  const spawn = plane.locator('[data-element="player-spawn"]');
  const patrol = plane.locator('[data-element="patrol"]');
  for (const tab of ["Artwork", "Sprites"]) {
    await button(tab).click();
    await expect(spawn).toBeVisible();
    await expect(patrol).toBeVisible();
    await setSceneReference(page, "Blockout", false);
    await expect(spawn).toBeHidden();
    await expect(patrol).toBeHidden();
    await expect(plane.locator(".scene-marker-entrance")).toBeVisible();
    await expect(plane.locator(".scene-gbc-frame")).toBeVisible();
  }
  await button("Artwork").click();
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
  const saved = page.getByText("Blockout saved", { exact: true });
  await saveBlockout.click();
  await expect(saved).toBeVisible();
  const terrain = (await snapshot(page)).project.scenes[0].blockout.terrain;

  await chooseMovementProfile(page, "Platformer");
  const disclosure = page.getByText("View", { exact: true });
  await disclosure.click();
  const add = page.getByRole("button", { name: "Add marker or guide", exact: true });
  const dialog = page.getByRole("dialog");
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const spawn = page.locator('.scene-desk .blockout-overlays [data-element="player-spawn"]');
  const guide = page.locator('.scene-desk .blockout-overlays [data-element="patrol"]');
  await add.press("Enter");
  await dialog.getByLabel("Tile X").fill("2");
  await dialog.getByLabel("Tile Y").fill("4");
  await dialog.getByRole("button", { name: "Add to blockout", exact: true }).click();
  await expect(spawn).toBeVisible();
  await add.click();
  await dialog.getByLabel("Marker or guide type").selectOption("patrol");
  await dialog.getByLabel("Label", { exact: true }).fill("East patrol");
  await dialog.getByLabel("Tile X").fill("3");
  await dialog.getByLabel("Tile Y").fill("5");
  await dialog.getByLabel("Width (tiles)", { exact: true }).fill("4");
  await dialog.getByLabel("Height (tiles)", { exact: true }).fill("2");
  await dialog.getByRole("button", { name: "Add to blockout", exact: true }).click();
  await expect(guide).toBeVisible();
  await undo.click();
  await expect(guide).toHaveCount(0);
  await expect(spawn).toBeVisible();
  await redo.click();
  await expect(guide).toBeVisible();
  await saveBlockout.click();
  await expect(saved).toBeVisible();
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
  await sceneActionsMenu(page).press("Enter");
  await expect(movementProfile(page)).toHaveAccessibleDescription("Platformer");
  await movementProfile(page).press("Escape");
  await expect(spawn).toBeVisible();
  await expect(guide).toBeVisible();
  await disclosure.click();
  await page.getByRole("button", { name: "East patrol (3, 5)", exact: true }).click();
  await dialog.getByLabel("Tile X").fill("4");
  await dialog.getByRole("button", { name: "Apply changes", exact: true }).click();
  await saveBlockout.click();
  await expect(saved).toBeVisible();
  const blockout = (await snapshot(page)).project.scenes[0].blockout;
  expect(blockout).toEqual({
    profile: "platformer",
    terrain,
    elements: [spawnRecord, { ...patrol, x: 4 }],
  });
  await disclosure.click();
  await page.getByRole("button", { name: "East patrol (4, 5)", exact: true }).click();
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(add).toBeFocused();
  await expect(guide).toHaveCount(0);
  await undo.click();
  await expect(guide).toBeVisible();
  await redo.click();
  await saveBlockout.click();
  await expect(saved).toBeVisible();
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
  const markers = page.getByText("View", { exact: true });
  const add = page.getByRole("button", { name: "Add marker or guide", exact: true });
  const dialog = page.getByRole("dialog");
  const label = dialog.getByLabel("Label", { exact: true });
  const saveBlockout = page.getByRole("button", { name: "Save blockout", exact: true });
  const saved = page.getByText("Blockout saved", { exact: true });
  await open.click();
  await markers.click();
  await add.click();
  await label.fill("West landing");
  await dialog.getByRole("button", { name: "Add to blockout", exact: true }).click();
  await saveBlockout.click();
  await expect(saved).toBeVisible();
  const [original] = (await snapshot(page)).project.scenes[0].blockout.elements;
  expect(original).toMatchObject({ kind: "player-spawn", label: "West landing" });

  await markers.click();
  await add.click();
  await expect(label).toHaveValue("");
  await dialog.getByLabel("Tile X").fill("2");
  await dialog.getByLabel("Tile Y").fill("3");
  await dialog.getByRole("button", { name: "Add to blockout", exact: true }).click();
  await saveBlockout.click();
  await expect(saved).toBeVisible();
  const moved = { ...original, x: 2, y: 3 };
  expect((await snapshot(page)).project.scenes[0].blockout.elements).toEqual([moved]);

  await reopenWorld(page);
  await open.click();
  await markers.click();
  await page.getByRole("button", { name: "West landing (2, 3)", exact: true }).click();
  await expect(label).toHaveValue("West landing");
  await label.clear();
  await dialog.getByRole("button", { name: "Apply changes", exact: true }).click();
  await saveBlockout.click();
  await expect(saved).toBeVisible();
  await reopenWorld(page);
  await open.click();
  await markers.click();
  await expect(
    page.getByRole("button", { name: "Player spawn (2, 3)", exact: true }),
  ).toBeVisible();
  const { label: _label, ...unlabeled } = moved;
  expect((await snapshot(page)).project.scenes[0].blockout.elements).toEqual([unlabeled]);
});

test("two writers moving the same actor retain the losing draft for explicit reconciliation", async ({
  page,
  context,
  workspace,
}) => {
  await openWorld(page, workspace);
  const other = await context.newPage();
  await other.goto(page.url());
  for (const p of [page, other]) {
    await p.getByRole("button", { name: "Open scene" }).click();
    await p.getByRole("button", { name: "Sprites", exact: true }).click();
    await p.getByRole("button", { name: /^Courier \(/ }).click();
  }
  const first = page.getByRole("dialog"),
    second = other.getByRole("dialog");
  await first.getByLabel("X (pixels)").fill("24");
  await second.getByLabel("X (pixels)").fill("48");
  await save(first);
  await second.getByRole("button", { name: "Save" }).click();
  await expect(second.getByRole("alert")).toContainText("Another writer saved");
  const navigation = other.waitForEvent("dialog");
  await other.evaluate(() => {
    window.setTimeout(() => location.reload(), 0);
  });
  const warning = await navigation;
  expect(warning.type()).toBe("beforeunload");
  await warning.dismiss();
  await expect(second.getByLabel("X (pixels)")).toHaveValue("48");
  const actorX = async () => (await snapshot(page)).project.scenes[0].actors[0].x;
  expect(await actorX()).toBe(24);
  await second.getByRole("button", { name: "Review latest" }).click();
  await expect(second.getByText(/x 24/)).toBeVisible();
  await expect(second.getByLabel("X (pixels)")).toHaveValue("48");
  expect(await actorX()).toBe(24);
  await save(second);
  expect(await actorX()).toBe(48);
});

async function loseCreateResponse(page) {
  await page.route(
    "**/api/project/scenes",
    async (route) => {
      const saved = await route.fetch();
      await expect(saved).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
}

test("recovers a committed create after a lost response and reveals the saved card at the same zoom", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const zoom = page.locator(".world-toolbar span").first();
  const scale = await zoom.textContent();
  const before = await snapshot(page);
  await loseCreateResponse(page);
  await page.getByRole("button", { name: "New scene" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Scene name", { exact: true }).fill("Forest gate");
  await dialog.getByRole("button", { name: "Create scene" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  const committed = await snapshot(page);
  expect(committed.project.scenes).toHaveLength(before.project.scenes.length + 1);
  await save(dialog);
  const map = page.getByLabel("World map canvas");
  const card = map.getByRole("button", { name: "Forest gate" });
  await expect(card).toBeFocused();
  await expect(card).toHaveAttribute("aria-pressed", "true");
  await expect(zoom).toHaveText(scale);
  const bounds = await map.boundingBox(),
    tile = await card.boundingBox();
  expect(tile.x).toBeGreaterThanOrEqual(bounds.x - 1);
  expect(tile.y).toBeGreaterThanOrEqual(bounds.y - 1);
  expect(tile.x + tile.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
  expect(tile.y + tile.height).toBeLessThanOrEqual(bounds.y + bounds.height + 1);
  expect(await snapshot(page)).toEqual(committed);
});

test("retries a lost create at its original position after the World viewport resizes", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, (project) => {
    project.scenes = [];
  });
  await loseCreateResponse(page);
  await page.getByRole("button", { name: "Create first scene", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New scene" });
  await dialog.getByLabel("Scene name", { exact: true }).fill("Gate");
  await dialog.getByRole("button", { name: "Create scene", exact: true }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  const committed = await snapshot(page);
  expect(committed.project.scenes).toHaveLength(1);

  await page.setViewportSize({ width: 1440, height: 900 });
  const retry = page.waitForRequest(
    (request) => request.method() === "POST" && request.url().endsWith("/api/project/scenes"),
  );
  await save(dialog);
  expect((await retry).postDataJSON().world).toEqual(committed.project.scenes[0].world);
  expect(await snapshot(page)).toEqual(committed);
});

test("compares a revised draft with the scene saved before its response was lost", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await loseCreateResponse(page);
  await page.getByRole("button", { name: "New scene" }).click();
  const dialog = page.getByRole("dialog"),
    name = dialog.getByLabel("Scene name", { exact: true });
  await name.fill("Forest gate");
  await dialog.getByRole("button", { name: "Create scene" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  const committed = await snapshot(page);
  await name.fill("Revised gate");
  await dialog.getByRole("button", { name: "Create scene" }).click();
  await dialog.getByRole("button", { name: "Review latest" }).click();
  await expect(dialog.getByText("Scene already saved")).toBeVisible();
  await expect(dialog.locator(".world-comparison")).toContainText("Forest gate");
  await expect(name).toHaveValue("Revised gate");
  await expect(dialog.getByRole("button", { name: "Create scene", exact: true })).toBeDisabled();
  await dialog.getByRole("button", { name: "Show saved scene" }).click();
  await expect(
    page.getByLabel("World map canvas").getByRole("button", { name: "Forest gate" }),
  ).toBeFocused();
  expect(await snapshot(page)).toEqual(committed);
});

async function blockoutPixel(page, x, y) {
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

async function setSceneReference(page, name, visible) {
  const view = page.locator(".scene-viewbar").getByText("View", { exact: true });
  await view.click();
  const toggle = page.getByRole("button", { name: `${name} reference`, exact: true });
  if ((await toggle.getAttribute("aria-pressed")) !== String(visible)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", String(visible));
  await view.click();
}

async function tilePoint(page, x, y, width = 20) {
  const plane = await page.locator(".blockout-plane").boundingBox();
  const tile = plane.width / width;
  return { x: plane.x + (x + 0.5) * tile, y: plane.y + (y + 0.5) * tile };
}

function tileEdge(canvas, x, y) {
  return canvas.evaluate(
    (node, [x, y]) => {
      const room = node.parentElement.getBoundingClientRect();
      const surface = node.getBoundingClientRect();
      const tile = room.width / 20;
      return Array.from(
        node
          .getContext("2d")
          .getImageData(
            Math.round(room.x - surface.x + x * tile) + 2,
            Math.round(room.y - surface.y + y * tile),
            1,
            1,
          ).data,
      );
    },
    [x, y],
  );
}

async function sceneCellPixel(page, x, y) {
  const point = await tilePoint(page, x, y);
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

async function stroke(page, x, y, endX, endY) {
  const from = await tilePoint(page, x, y);
  const to = await tilePoint(page, endX, endY);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y);
}

test("zooms and middle-drags the Scene canvas without shifting tile targeting", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.blockout = { profile: "top-down", terrain: [], elements: [] };
  });
  const start = await snapshot(page);
  const open = page.getByRole("button", { name: "Open scene", exact: true });
  await open.click();
  const view = page.locator(".blockout-viewport");
  const plane = page.locator(".blockout-plane");
  const zoom = page.getByRole("group", { name: "Scene view controls" }).locator(".zoom-level");
  const fit = page.getByRole("button", { name: "Fit scene", exact: true });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await fit.click();
  const original = await plane.boundingBox();
  const initialZoom = await zoom.textContent();
  const bounds = await view.boundingBox();
  const startPan = { x: bounds.x + 20, y: bounds.y + 20 };
  await page.mouse.move(startPan.x, startPan.y);
  await page.mouse.down({ button: "middle" });
  await expect(view).toHaveCSS("cursor", "grabbing");
  await page.mouse.move(startPan.x + 85, startPan.y + 42, { steps: 4 });
  await page.mouse.up({ button: "middle" });
  await expect(view).not.toHaveAttribute("data-panning");
  const panned = await plane.boundingBox();
  expect(Math.abs(panned.x - original.x - 85)).toBeLessThanOrEqual(1);
  expect(Math.abs(panned.y - original.y - 42)).toBeLessThanOrEqual(1);
  await expect(zoom).toHaveText(initialZoom);
  await expect(undo).toBeDisabled();

  const cell = await tilePoint(page, 8, 7);
  await page.mouse.move(cell.x, cell.y);
  await page.mouse.wheel(0, -120);
  await expect(zoom).not.toHaveText(initialZoom);
  await expect.poll(async () => (await plane.boundingBox()).width).toBeGreaterThan(original.width);
  const zoomedCell = await tilePoint(page, 8, 7);
  expect(Math.abs(zoomedCell.x - cell.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(zoomedCell.y - cell.y)).toBeLessThanOrEqual(1);
  await page.mouse.wheel(0, 120);
  await expect(zoom).toHaveText(initialZoom);
  const restoredCell = await tilePoint(page, 8, 7);
  expect(Math.abs(restoredCell.x - cell.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(restoredCell.y - cell.y)).toBeLessThanOrEqual(1);
  expect(await snapshot(page)).toEqual(start);
  await expect(undo).toBeDisabled();

  await page.mouse.wheel(0, -120);
  await expect(zoom).not.toHaveText(initialZoom);
  const beforeReturn = await tilePoint(page, 8, 7);
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await open.click();
  const returned = await tilePoint(page, 8, 7);
  expect(Math.abs(returned.x - beforeReturn.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(returned.y - beforeReturn.y)).toBeLessThanOrEqual(1);
  await page.mouse.click(returned.x, returned.y);
  await expect(undo).toBeEnabled();
  await page.getByRole("button", { name: "Save blockout", exact: true }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 8, y: 7, width: 1, height: 1 },
  ]);
  await fit.click();
  await expect.poll(() => plane.boundingBox()).toEqual(original);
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
  const wall = palette.getByRole("button", { name: "Blocked / solid ground", exact: true });
  await palette.getByRole("button", { name: "Walkable", exact: true }).click();
  await expect(wall).toHaveAttribute("aria-pressed", "false");
  await wall.press("Enter");
  await expect(wall).toHaveAttribute("aria-pressed", "true");
  const tools = page.getByRole("group", { name: "Canvas tools" });
  const brush = tools.getByRole("button", { name: "Brush", exact: true });
  const eraser = tools.getByRole("button", { name: "Eraser", exact: true });
  const overlay = page.getByRole("button", { name: "Collision overlay", exact: true });
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const collision = page.getByLabel("Cell collision", { exact: true });
  const override = inspector.getByLabel("Brush action", { exact: true });
  await expect(override).toHaveCSS("padding-inline-end", "32px");
  await expect(override).toHaveCSS("background-position", "calc(100% - 10px) 50%");
  await expect(overlay).toHaveText("Collision overlay Off");
  await page.getByRole("button", { name: "Fit scene", exact: true }).press("Enter");
  await expect(page.getByRole("tooltip", { name: "Fit scene", exact: true })).toBeVisible();
  const canvasBounds = await canvas.boundingBox();
  const action = page.locator(".scene-blockout-action");
  await expect(brush).toHaveText("");
  await expect(eraser).toHaveText("");
  for (const tool of [brush, eraser]) {
    const { width, height } = await tool.boundingBox();
    expect(width).toBe(48);
    expect(height).toBe(width);
  }
  await brush.hover();
  await expect(page.getByRole("tooltip", { name: "Brush (B)", exact: true })).toBeVisible();
  await brush.press("Tab");
  await expect(eraser).toBeFocused();
  await expect(page.getByRole("tooltip", { name: "Eraser (E)", exact: true })).toBeVisible();
  await eraser.press("Enter");
  await expect(eraser).toHaveAttribute("aria-pressed", "true");
  await expect(brush).toHaveAttribute("aria-pressed", "false");
  await expect(action).toHaveText("Erase terrain");
  await brush.click();
  await expect(brush).toHaveAttribute("aria-pressed", "true");
  await expect(eraser).toHaveAttribute("aria-pressed", "false");
  await expect(action).toHaveText("Paint · Blocked / solid ground");
  await overlay.click();
  await expect(overlay).toHaveText("Collision overlay On");
  await expect(overlay).toHaveAttribute("aria-pressed", "true");

  const inspect = async (x, y, blocked) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.move(point.x, point.y);
    await expect(collision).toHaveText(
      `Tile ${x}, ${y} · ${blocked ? "Blocked · Terrain · Blocked / solid ground" : "Open · No terrain blocker"}`,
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
  await overlay.click();
  await overlay.click();
  expect(await canvas.boundingBox()).toEqual(canvasBounds);
  const wallStart = await tilePoint(page, 4, 6);
  await page.mouse.click(wallStart.x, wallStart.y);
  await page.mouse.move(next.x, next.y);
  await expect(collision).toContainText("Tile 4, 7 · Open");
  await canvas.press("ArrowDown");
  await canvas.press("ArrowDown");
  await canvas.press("Enter");
  await expect(collision).toContainText("Tile 4, 8 · Blocked");
  await inspect(4, 7, false);
  const exitArea = page.getByLabel("Exit area", { exact: true });
  const exitText = "Exit B → Sluice Walk · A";
  const exitPoint = await tilePoint(page, 16, 7);
  const overridePoint = await tilePoint(page, 12, 7);
  await override.selectOption("open");
  await expect(action).toHaveText("Force open");
  await page.mouse.click(overridePoint.x, overridePoint.y);
  const overrideResult = "Tile 12, 7 · Open · Override · Force open Underlying · Open";
  await expect(collision).toHaveText(overrideResult);
  await expect(override.locator("option[value='']")).toHaveText("Paint terrain");
  await override.selectOption({ label: "Paint terrain" });
  await palette.getByRole("button", { name: "Walkable", exact: true }).click();
  await expect(action).toHaveText("Paint · Walkable");
  await stroke(page, 4, 7, 16, 7);
  await page.mouse.up();
  await page.mouse.move(overridePoint.x, overridePoint.y);
  await expect(collision).toHaveText(overrideResult);
  await page.mouse.move(exitPoint.x, exitPoint.y);
  await expect(collision).toContainText("Tile 16, 7 · Open");
  await expect(exitArea).toHaveText(exitText);
  expect(await canvas.boundingBox()).toEqual(canvasBounds);
  await page.mouse.move(canvasBounds.x - 5, canvasBounds.y);
  await expect(exitArea).toBeEmpty();
  const beforeExit = await tilePoint(page, 14, 7);
  await page.mouse.click(beforeExit.x, beforeExit.y);
  await expect(exitArea).toBeEmpty();
  await canvas.press("ArrowRight");
  await expect(collision).toContainText("Tile 15, 7 · Open");
  await expect(exitArea).toHaveText(exitText);
  await canvas.press("ArrowDown");
  await expect(exitArea).toBeEmpty();
  await wall.click();
  await canvas.press("ArrowUp");
  await expect(exitArea).toHaveText(exitText);
  expect(await canvas.boundingBox()).toEqual(canvasBounds);
  await page.screenshot({ path: testInfo.outputPath("pump-house-blockout-1440x900.png") });

  await page.getByRole("button", { name: "Save blockout", exact: true }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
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
  await overlay.click();
  await inspectWall(true);
  await inspect(4, 8, true);
  await page.mouse.move(exitPoint.x, exitPoint.y);
  await expect(exitArea).toHaveText(exitText);
  await page.mouse.move(overridePoint.x, overridePoint.y);
  await expect(exitArea).toBeEmpty();
  await expect(collision).toHaveText(overrideResult);
  expect(await snapshot(page)).toEqual(saved);
});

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
  await expect(stack.getByRole("button")).toHaveCount(1);
  await expect(add).toHaveCSS("background-color", "rgb(196, 223, 160)");
  await expect(page.getByText("Add a layer", { exact: true })).toHaveCount(0);
  const keyboardHelp = page.getByText("Arrow keys select a tile. Enter applies the brush.", {
    exact: true,
  });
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
  await expect(keyboardHelp).toBeVisible();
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
  const tool = (name) =>
    page.getByRole("group", { name: "Canvas tools" }).getByRole("button", { name, exact: true });
  await tool("Eraser").press("Enter");
  await expect(tool("Eraser")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".scene-artwork-action img")).toHaveCount(0);
  await rug.hover();
  await expect(tiles.locator(".artwork-tile-name")).toHaveText("Rug");
  await rug.press("Enter");
  await expect(tool("Brush")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".scene-artwork-action")).toContainText("Rug · Artwork 2");
  await expect(page.locator(".scene-artwork-action img")).toHaveCSS("image-rendering", "pixelated");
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
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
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
  await layerName.fill("Discard this name");
  await layerName.press("Escape");
  await expect(rename).toBeHidden();
  await expect(layerMenu).toBeFocused();
  await expect(renamed).toBeVisible();
  await expect(page.getByRole("button", { name: "Save artwork", exact: true })).toBeDisabled();
});

test("paints and undoes an entire real stroke, retains a failed save, and reopens the saved geometry", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const map = page.getByLabel("World map canvas");
  const willow = map.getByRole("button", { name: "Willow Bank" });
  await willow.press("ArrowRight");
  await page.getByRole("button", { name: "Zoom out" }).click();
  const transform = await map.locator(".world-plane").getAttribute("style");
  await page.getByRole("button", { name: "Open scene" }).click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  const canvas = page.getByLabel("Blockout canvas");
  const saveBlockout = page.getByRole("button", { name: "Save blockout" });
  const before = await snapshot(page);

  await stroke(page, 1, 2, 6, 2);
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBeGreaterThan(0);
  await expect(saveBlockout).toBeDisabled();
  await page.mouse.up();
  await expect(saveBlockout).toBeEnabled();
  await canvas.press("Control+z");
  await expect(saveBlockout).toBeDisabled();
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBe(0);
  await expect.poll(() => blockoutPixel(page, 6, 2)).toBe(0);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBeGreaterThan(0);

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.locator(".blockout-viewport")).toBeInViewport();
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Water", exact: true }).click();
  await stroke(page, 2, 4, 2, 6);
  await page.mouse.up();

  await page.route(
    "**/api/project/scenes/willow-bank/blockout",
    (route) => route.fulfill({ status: 503, body: "Service temporarily unavailable" }),
    { times: 1 },
  );
  await saveBlockout.click();
  await expect(page.getByRole("alert")).toContainText("Service temporarily unavailable");
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  await expect.poll(() => blockoutPixel(page, 2, 5)).toBeGreaterThan(0);
  expect(await snapshot(page)).toEqual(before);

  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(willow).toBeFocused();
  await expect(willow).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".world-plane")).toHaveAttribute("style", transform);
  await willow.dblclick();
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  await saveBlockout.click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  const saved = await snapshot(page);
  const target = saved.project.scenes[0];
  expect(target).toMatchObject({
    ...before.project.scenes[0],
    blockout: {
      profile: "top-down",
      terrain: [
        { kind: "blocked", x: 1, y: 2, width: 6, height: 1 },
        { kind: "water", x: 2, y: 4, width: 1, height: 3 },
      ],
    },
  });
  expect(saved.project.scenes[1]).toEqual(before.project.scenes[1]);
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await expect.poll(() => blockoutPixel(page, 2, 5)).toBeGreaterThan(0);
  await expect(saveBlockout).toBeDisabled();
  await expect(canvas).toHaveCSS("image-rendering", "pixelated");
  expect(await snapshot(page)).toEqual(saved);

  await canvas.focus();
  await expect(canvas).toBeFocused();
  await canvas.press("ArrowRight");
  await canvas.press("Enter");
  await expect(saveBlockout).toBeEnabled();
  await expect.poll(() => blockoutPixel(page, 1, 0)).toBeGreaterThan(0);
  await canvas.press("Control+z");
  await expect(saveBlockout).toBeDisabled();
  await expect.poll(() => blockoutPixel(page, 1, 0)).toBe(0);

  await canvas.press("e");
  await stroke(page, 1, 2, 6, 2);
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBe(0);
  await canvas.press("Escape");
  await page.mouse.up();
  await expect(saveBlockout).toBeDisabled();
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBeGreaterThan(0);
  await stroke(page, 1, 2, 6, 2);
  await page.mouse.up();
  await expect(saveBlockout).toBeEnabled();
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBe(0);
  await canvas.press("Control+z");
  await expect(saveBlockout).toBeDisabled();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await saveBlockout.click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await expect.poll(() => blockoutPixel(page, 2, 5)).toBeGreaterThan(0);
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBe(0);
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual([
    { kind: "water", x: 2, y: 4, width: 1, height: 3 },
  ]);
});

test("keeps a blockout draft when another writer saves a different stroke", async ({
  page,
  context,
  workspace,
}) => {
  await openWorld(page, workspace);
  const other = await context.newPage();
  await other.goto(page.url());
  for (const tab of [page, other]) {
    await tab.getByRole("button", { name: "Open scene" }).click();
  }
  await stroke(page, 1, 2, 3, 2);
  await page.mouse.up();
  await stroke(other, 1, 4, 3, 4);
  await other.mouse.up();
  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  await other.getByRole("button", { name: "Save blockout" }).click();
  await expect(other.getByRole("alert")).toContainText("Another writer saved");
  await expect(other.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  await expect.poll(() => blockoutPixel(other, 2, 4)).toBeGreaterThan(0);
  await other.getByText("Review latest blockout", { exact: true }).click();
  const latest = other.locator("figure").filter({ hasText: "Latest saved blockout" });
  await expect(latest.locator("[data-terrain=blocked]")).toHaveAttribute("style", /top: 14\.2857%/);
  const draft = other.locator("figure").filter({ hasText: "Your blockout draft" });
  await expect(draft.locator("[data-terrain=blocked]")).toHaveAttribute("style", /top: 28\.5714%/);
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 1, y: 2, width: 3, height: 1 },
  ]);
});

test("paints a scrolled tile and recovers when the successful save response is lost", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  const viewport = page.locator(".blockout-viewport");
  const zoom = page.getByRole("button", { name: "Zoom in" });
  await zoom.click();
  await zoom.click();
  await zoom.click();
  const cameraOffset = () => viewport.evaluate((el) => ({ x: el.scrollLeft, y: el.scrollTop }));
  await viewport.evaluate((el) => el.scrollTo(180, 125));
  const scrolled = await cameraOffset();
  expect(scrolled.x).toBeGreaterThan(0);
  expect(scrolled.y).toBeGreaterThan(0);
  await stroke(page, 12, 7, 14, 7);
  await page.mouse.up();
  await expect.poll(() => blockoutPixel(page, 13, 7)).toBeGreaterThan(0);
  await page.route(
    "**/api/project/scenes/willow-bank/blockout",
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  const save = page.getByRole("button", { name: "Save blockout" });
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save blockout");
  const committed = await snapshot(page);
  expect(committed.project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 12, y: 7, width: 3, height: 1 },
  ]);
  await save.click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(committed);
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await page.getByRole("button", { name: "Open scene" }).click();
  await expect.poll(cameraOffset).toEqual(scrolled);
  await expect.poll(() => blockoutPixel(page, 13, 7)).toBeGreaterThan(0);
});

test("saves an undo after a committed save loses its response", async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  const canvas = page.getByLabel("Blockout canvas");
  const save = page.getByRole("button", { name: "Save blockout" });
  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  await page.route(
    "**/api/project/scenes/willow-bank/blockout",
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save blockout");
  const committed = await snapshot(page);
  expect(committed.project.scenes[0].blockout.terrain).toHaveLength(1);

  await canvas.press("Control+z");
  await expect.poll(() => blockoutPixel(page, 3, 2)).toBe(0);
  await expect(page.getByText("Save outcome unconfirmed")).toBeVisible();
  await expect(save).toBeEnabled();
  expect(
    await page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }),
  ).toBe(true);
  expect(await snapshot(page)).toEqual(committed);

  await save.click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  expect((await snapshot(page)).project.scenes[0].blockout.terrain ?? []).toEqual([]);
  await expect(save).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await expect.poll(() => blockoutPixel(page, 3, 2)).toBeGreaterThan(0);
  await expect(save).toBeEnabled();
});

test("refreshes the revision after another scene is saved without losing the draft or undo", async ({
  page,
  context,
  workspace,
}) => {
  await openWorld(page, workspace);
  const other = await context.newPage();
  await other.goto(page.url());
  await page.getByRole("button", { name: "Open scene" }).click();
  await other.getByRole("button", { name: "Loom Yard", exact: true }).last().dblclick();
  await expect(other.locator(".scene-desk h2")).toHaveText("Loom Yard");

  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  await stroke(other, 2, 4, 5, 4);
  await other.mouse.up();
  await other.getByRole("button", { name: "Save blockout" }).click();
  await expect(other.getByText("Blockout saved", { exact: true })).toBeVisible();
  const latest = await snapshot(other);

  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  const saved = await snapshot(page);
  expect(saved.project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 1, y: 2, width: 4, height: 1 },
  ]);
  expect(saved.project.scenes[1]).toEqual(latest.project.scenes[1]);
  const canvas = page.getByLabel("Blockout canvas");
  await canvas.press("Control+z");
  await expect.poll(() => blockoutPixel(page, 3, 2)).toBe(0);
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(saved);
  await canvas.press("Control+Shift+z");
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
});

test("defers the save shortcut until the active stroke commits", async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  await stroke(page, 1, 4, 4, 4);
  const canvas = page.getByLabel("Blockout canvas");
  const save = page.getByRole("button", { name: "Save blockout" });
  const requests = [];
  page.on("request", (req) => {
    if (req.method() === "PUT" && req.url().endsWith("/willow-bank/blockout"))
      requests.push(req.postDataJSON());
  });
  await canvas.press("Control+s");
  await expect(save).toBeEnabled();
  expect(requests).toHaveLength(0);
  await page.mouse.up();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  expect(requests).toHaveLength(1);
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 1, y: 2, width: 4, height: 1 },
    { kind: "blocked", x: 1, y: 4, width: 4, height: 1 },
  ]);
  await canvas.press("Control+z");
  await expect.poll(() => blockoutPixel(page, 2, 4)).toBe(0);
  await expect.poll(() => blockoutPixel(page, 2, 2)).toBeGreaterThan(0);
});

test("a scene metadata save keeps the original baseline for a conflicting blockout draft", async ({
  page,
  context,
  workspace,
}) => {
  await openWorld(page, workspace);
  const other = await context.newPage();
  await other.goto(page.url());
  const sceneActions = sceneCommands(page).getByRole("button", {
    name: "Scene actions",
    exact: true,
  });
  await page.getByRole("button", { name: "Open scene" }).click();
  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  await switchScene(page, "Loom Yard");
  await stroke(page, 1, 3, 4, 3);
  await page.mouse.up();

  await other
    .locator(".world-sidebar")
    .getByRole("button", { name: "Loom Yard", exact: true })
    .click();
  await other.getByRole("button", { name: "Open scene" }).click();
  await other.getByRole("button", { name: "Water", exact: true }).click();
  await stroke(other, 1, 5, 4, 5);
  await other.mouse.up();
  await other.getByRole("button", { name: "Save blockout" }).click();
  await expect(other.getByText("Blockout saved", { exact: true })).toBeVisible();
  const external = (await snapshot(other)).project.scenes[1].blockout;

  await switchScene(page, "Willow Bank");
  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  await switchScene(page, "Loom Yard");
  await sceneActions.click();
  await sceneCommands(page).getByRole("button", { name: "Rename scene…", exact: true }).click();
  const rename = page.getByRole("dialog", { name: "Rename scene" });
  await rename.getByLabel("Name", { exact: true }).fill("Loom Court");
  await save(rename);
  await expect(page.locator(".scene-desk h2")).toHaveText("Loom Court");

  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved this blockout.");
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  await expect.poll(() => blockoutPixel(page, 3, 3)).toBeGreaterThan(0);
  expect((await snapshot(other)).project.scenes[1]).toMatchObject({
    name: "Loom Court",
    blockout: external,
  });
});

test("saves an intact scene and retains a deleted scene's draft for download", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  await switchScene(page, "Loom Yard");
  await stroke(page, 2, 4, 5, 4);
  await page.mouse.up();
  await switchScene(page, "Willow Bank");

  const before = await snapshot(page);
  await expect(
    await page.request.post(
      new URL("./api/project/scenes/loom-yard/actions", projectURL(page)).href,
      {
        data: { action: "delete", baseRevision: before.revision },
      },
    ),
  ).toBeOK();

  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  const disk = await snapshot(page);
  expect(disk.project.scenes).toHaveLength(1);
  expect(disk.project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 1, y: 2, width: 4, height: 1 },
  ]);
  const drafts = page.getByRole("region", { name: "Detached blockout drafts" });
  await expect(drafts.getByText("Loom Yard", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Switch project", exact: true }).click();
  const switcher = page.getByRole("dialog", { name: "Switch project" });
  await expect(switcher).toContainText("Review Detached drafts");
  await expect(switcher.getByRole("button", { name: "Switch project" })).toHaveCount(0);
  await switcher.getByRole("button", { name: "Return to project" }).click();
  const downloaded = page.waitForEvent("download");
  await drafts.getByRole("button", { name: "Download Loom Yard blockout draft" }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe("loom-yard-blockout-draft.json");
  const restored = JSON.parse(await readFile(await file.path(), "utf8"));
  expect(restored).toMatchObject({
    projectId: "threadvale",
    sceneId: "loom-yard",
    width: 20,
    height: 14,
    blockout: { terrain: [{ kind: "blocked", x: 2, y: 4, width: 4, height: 1 }] },
  });
  expect(
    await page.evaluate(
      () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(
    page.getByLabel("World map canvas").getByRole("button", { name: "Loom Yard" }),
  ).toHaveCount(0);
});

test("downloads a staged sprite when another writer deletes its scene", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page
    .locator(".world-sidebar")
    .getByRole("button", { name: "Loom Yard", exact: true })
    .click();
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await projectSprite(page, "starter:courier").click();
  const tile = await tilePoint(page, 3, 4);
  await page.mouse.click(tile.x, tile.y);
  await expect(page.getByText("Sprite preview at (24, 32) px")).toBeVisible();
  await switchScene(page, "Willow Bank");
  await page.getByRole("button", { name: "Blockout", exact: true }).click();
  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  const before = await snapshot(page);
  await expect(
    await page.request.post(
      new URL("./api/project/scenes/loom-yard/actions", projectURL(page)).href,
      { data: { action: "delete", baseRevision: before.revision } },
    ),
  ).toBeOK();
  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  const disk = await snapshot(page);
  expect(disk.project.scenes).toHaveLength(1);
  expect(disk.project.scenes[0].actors).toEqual(
    before.project.scenes.find(({ id }) => id === "willow-bank").actors,
  );
  const drafts = page.getByRole("region", { name: "Detached scene drafts" });
  const download = page.waitForEvent("download");
  await drafts.getByRole("button", { name: "Download Loom Yard scene draft" }).click();
  const file = await download;
  expect(JSON.parse(await readFile(await file.path(), "utf8"))).toMatchObject({
    projectId: "threadvale",
    sceneId: "loom-yard",
    stagedSprite: {
      spriteId: "starter:courier",
      point: { x: 3, y: 4 },
      actorId: expect.stringMatching(/^actor-/),
    },
  });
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
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  const disk = await snapshot(page);
  expect(disk.project.scenes.find(({ id }) => id === "dense-yard").blockout.terrain).toEqual([
    ...terrain,
    { kind: "water", x: 15, y: 0, width: 1, height: 1 },
  ]);
});

test("saving a deleted scene exposes the active draft for download", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  await stroke(page, 2, 4, 5, 4);
  await page.mouse.up();

  const before = await snapshot(page);
  const deletion = await page.request.post(
    new URL("./api/project/scenes/willow-bank/actions", projectURL(page)).href,
    {
      data: { action: "delete", baseRevision: before.revision },
    },
  );
  await expect(deletion).toBeOK();
  const saved = await deletion.json();

  await page.getByRole("button", { name: "Save blockout" }).click();
  const drafts = page.getByRole("region", { name: "Detached blockout drafts" });
  await expect(drafts.getByRole("heading", { name: "Detached drafts" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "World map", exact: true })).toBeVisible();
  await expect(
    page.getByLabel("World map canvas").getByRole("button", { name: "Willow Bank" }),
  ).toHaveCount(0);
  const downloaded = page.waitForEvent("download");
  await drafts.getByRole("button", { name: "Download Willow Bank blockout draft" }).click();
  const draft = JSON.parse(await readFile(await (await downloaded).path(), "utf8"));
  expect(draft).toMatchObject({
    sceneId: "willow-bank",
    blockout: { terrain: [{ kind: "blocked", x: 2, y: 4, width: 4, height: 1 }] },
  });
  expect((await snapshot(page)).revision).toBe(saved.revision);
  const discard = drafts.getByRole("button", { name: "Discard Willow Bank blockout draft" });
  await discard.press("Enter");
  const confirmation = page.getByRole("alertdialog", { name: "Discard draft" });
  await expect(confirmation).toHaveAccessibleDescription(/Willow Bank/);
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(discard).toBeFocused();
  await expect(drafts).toBeVisible();
  await discard.press("Enter");
  await confirmAction(page, "Discard draft");
  await expect(drafts).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "World map", exact: true })).toBeFocused();
  expect((await snapshot(page)).revision).toBe(saved.revision);
});

test("undo and save fence out a PUT that arrives after its response was lost", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const url = new URL("./api/project/scenes/willow-bank/blockout", projectURL(page)).href;
  const base = await snapshot(page);
  // An explicit saved layer makes restoring the starting terrain a byte-identical legacy write.
  const blockout = {
    profile: "top-down",
    terrain: [{ kind: "water", x: 1, y: 1, width: 2, height: 1 }],
  };
  const seed = await page.request.put(url, { data: { baseRevision: base.revision, blockout } });
  await expect(seed).toBeOK();
  const original = await snapshot(page);
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await stroke(page, 1, 4, 4, 4);
  await page.mouse.up();
  let delayed;
  await page.route(
    url,
    async (route) => {
      delayed = route.request().postDataJSON();
      // Hold the request at the transport boundary and replay it on the server after Undo and Save.
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  const saveBlockout = page.getByRole("button", { name: "Save blockout" });
  await saveBlockout.click();
  await expect(page.getByRole("alert")).toContainText("Could not save blockout");
  expect(delayed.baseRevision).toBe(original.revision);
  expect(await snapshot(page)).toEqual(original);

  await page.getByLabel("Blockout canvas").press("Control+z");
  await expect(page.getByText("Save outcome unconfirmed")).toBeVisible();
  await saveBlockout.click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  const undone = await snapshot(page);
  expect(undone.revision).not.toBe(original.revision);
  expect(undone.project).toEqual(original.project);

  const late = await page.request.put(url, { data: delayed });
  expect(late.status()).toBe(409);
  expect(late.headers()["cartquilt-conflict"]).toBe("stale-revision");
  expect(await snapshot(page)).toEqual(undone);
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
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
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
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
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
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  await expect(saveBlockout).toBeEnabled();
  expect(await snapshot(page)).toEqual(before);
  expect(requests).toHaveLength(0);

  await saveBlockout.click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(
    (await snapshot(page)).project.scenes.find(({ id }) => id === "checker-yard").blockout.terrain,
  ).toEqual([...terrain, { kind: "water", x: 0, y: 64, width: 1, height: 1 }]);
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
  const target = page.getByRole("button", { name: "Artwork", exact: true });
  await target.focus();
  await target.press("Enter");
  await expect(target).toHaveAttribute("aria-pressed", "true");
  await setSceneReference(page, "Blockout", false);
  await selectArtworkLayer(page, "ground");
  await artworkTile(page, "tile:mosaic.png").click();
  await expect(page.locator(".scene-tile-swatch")).toHaveCSS("image-rendering", "pixelated");
  const expectedTilePixel = await page.locator(".scene-tile-swatch").evaluate(async (image) => {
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
  await stroke(page, 2, 3, 6, 3);
  await page.mouse.up();
  await expect.poll(readStroke).toEqual(painted);
  await saveArtwork.click();
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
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
  await target.click();
  await setSceneReference(page, "Blockout", false);
  await expect.poll(readStroke).toEqual(painted);
  await expect(saveArtwork).toBeDisabled();
  expect(await snapshot(page)).toEqual(saved);
});

test("places a project sprite on a zoomed and scrolled scene and undoes just that actor", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const sprites = join(workspace.folder, "threadvale", "assets", "sprites");
  await mkdir(sprites, { recursive: true });
  await cp(
    fileURLToPath(new URL("../../web/static/starter/courier.png", import.meta.url)),
    join(sprites, "scout.png"),
  );
  const sceneURL = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
  const blockout = {
    profile: "top-down",
    terrain: [{ kind: "blocked", x: 1, y: 2, width: 10, height: 2 }],
  };
  const geometry = await page.request.put(`${sceneURL}blockout`, {
    data: { baseRevision: (await snapshot(page)).revision, blockout },
  });
  await expect(geometry).toBeOK();
  const layers = [
    { id: "ground", name: "Ground", tiles: [{ tile: "floor", x: 1, y: 2, width: 10, height: 2 }] },
    { id: "details", name: "Details", tiles: [{ tile: "rug", x: 2, y: 3, width: 2, height: 1 }] },
  ];
  await expect(
    await page.request.put(`${sceneURL}artwork`, {
      data: { baseRevision: (await geometry.json()).revision, layers },
    }),
  ).toBeOK();
  const readScene = async () =>
    (await snapshot(page)).project.scenes.find(({ id }) => id === "willow-bank");
  const before = await readScene();
  expect(before.actors.map(({ id }) => id)).toEqual(["courier"]);

  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  const spritesTarget = page.getByRole("button", { name: "Sprites", exact: true });
  await spritesTarget.press("Enter");
  await expect(spritesTarget).toHaveAttribute("aria-pressed", "true");
  await projectSprite(page, "sprite:scout.png").click();
  const viewport = page.locator(".blockout-viewport");
  const zoom = page.getByRole("button", { name: "Zoom in" });
  await zoom.click();
  await zoom.click();
  await zoom.click();
  await viewport.evaluate((node) => node.scrollTo(180, 125));
  await expect
    .poll(() => viewport.evaluate((node) => [node.scrollLeft, node.scrollTop]))
    .toEqual([180, 125]);

  const canvas = page.getByLabel("Sprite canvas");
  const save = page.getByRole("button", { name: "Save placement" });
  const preview = viewport.locator(".scene-sprite-preview");
  const actorImage = (id) => viewport.locator(`[data-actor="${id}"]`);
  const place = async (x, y) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  await place(12, 7);
  await expect(canvas).toBeFocused();
  await expect(preview).toBeVisible();
  await expect(preview).toHaveCSS("image-rendering", "pixelated");
  expect(await preview.evaluate((image) => image.decode().then(() => image.naturalWidth))).toBe(12);
  await expect(page.getByText("Sprite preview at (96, 56) px")).toBeVisible();
  expect(await readScene()).toEqual(before);
  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const first = (await readScene()).actors[1];
  expect(first).toMatchObject({ sprite: "sprite:scout.png", x: 96, y: 56 });
  expect(first.id).toBeTruthy();
  expect(first.id).not.toBe(before.actors[0].id);
  await expect(actorImage(first.id)).toBeVisible();

  await canvas.press("Control+z");
  await expect(actorImage(first.id)).toHaveCount(0);
  await expect(actorImage("courier")).toBeVisible();
  expect(await readScene()).toEqual(before);
  await canvas.press("Control+Shift+z");
  await expect(actorImage(first.id)).toBeVisible();
  expect((await readScene()).actors).toEqual([...before.actors, first]);
  await canvas.press("Control+z");
  await expect(actorImage(first.id)).toHaveCount(0);

  await canvas.press("ArrowRight");
  await canvas.press("Enter");
  await expect(page.getByText("Sprite preview at (104, 56) px")).toBeVisible();
  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const second = (await readScene()).actors[1];
  expect(second).toMatchObject({ sprite: "sprite:scout.png", x: 104, y: 56 });
  expect(second.id).toBeTruthy();
  expect(second.id).not.toBe(first.id);
  expect(second.id).not.toBe(before.actors[0].id);

  await page.setViewportSize({ width: 1024, height: 768 });
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await expect(actorImage(second.id)).toBeVisible();
  await expect(actorImage(second.id)).toHaveCSS("image-rendering", "pixelated");
  await expect(page.getByRole("button", { name: /scout.*\(104, 56\) px/i })).toBeVisible();
  expect(await readScene()).toEqual({ ...before, actors: [...before.actors, second] });
});

for (const loseResponse of [false, true]) {
  test(`removes a saved actor and restores its original record and draw order${loseResponse ? " after a lost response" : ""}`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    const endpoint = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
    const blockout = {
      profile: "top-down",
      terrain: [{ kind: "blocked", x: 7, y: 5, width: 3, height: 2 }],
      elements: [{ id: "player-start", kind: "player-spawn", x: 1, y: 2, width: 1, height: 1 }],
    };
    const geometry = await page.request.put(`${endpoint}blockout`, {
      data: { baseRevision: (await snapshot(page)).revision, blockout },
    });
    await expect(geometry).toBeOK();
    await expect(
      await page.request.put(`${endpoint}artwork`, {
        data: {
          baseRevision: (await geometry.json()).revision,
          layers: [
            {
              id: "ground",
              name: "Ground",
              tiles: [{ tile: "floor", x: 2, y: 3, width: 2, height: 1 }],
            },
          ],
        },
      }),
    ).toBeOK();

    const manifestPath = join(workspace.folder, "threadvale", "project.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    const scene = manifest.scenes.find(({ id }) => id === "willow-bank");
    const [courier] = scene.actors;
    const ordinal = "9007199254740993";
    const custom = { notes: "Keep the original properties", flags: ["visible", "courier"] };
    scene.actors = [
      { ...courier, id: "behind", name: "Behind", x: courier.x - 8 },
      { ...courier, custom, customOrdinal: ordinal },
      { ...courier, id: "front", name: "Front", x: courier.x + 8 },
    ];
    await writeFile(manifestPath, JSON.stringify(manifest).replace(`"${ordinal}"`, ordinal));
    const sceneIn = ({ project }) => project.scenes.find(({ id }) => id === "willow-bank");
    await reopenWorld(page);
    const before = sceneIn(await snapshot(page));
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    const heading = page
      .locator(".scene-desk")
      .getByRole("heading", { name: "Willow Bank", exact: true });
    const inspector = page.getByRole("complementary", { name: "Scene inspector" });
    const actorButton = inspector.getByRole("button", { name: /^Courier \(/ });
    const sprites = page.locator(".scene-desk .world-sprite");
    const actorImage = sprites.and(page.locator('[data-actor="courier"]'));
    const order = () => sprites.evaluateAll((images) => images.map((image) => image.dataset.actor));
    await expect(actorImage).toBeVisible();
    expect(await order()).toEqual(["behind", "courier", "front"]);

    const writeIds = [];
    if (loseResponse) {
      page.on("request", (request) => {
        if (request.url() !== `${endpoint}actions` || request.method() !== "POST") return;
        const { artwork } = request.postDataJSON();
        if (artwork.op === "remove-actor") writeIds.push(artwork.historyWriteId);
      });
      await page.route(
        `${endpoint}actions`,
        async (route) => {
          await expect(await route.fetch()).toBeOK();
          await route.abort("connectionreset");
        },
        { times: 1 },
      );
    } else await page.setViewportSize({ width: 1024, height: 768 });

    await actorButton.click();
    const dialog = page.getByRole("dialog", { name: "Move actor" });
    const remove = dialog.getByRole("button", { name: "Remove actor", exact: true });
    await expect(remove).toBeVisible();
    await remove.press("Enter");
    await confirmAction(page, "Remove actor");
    await expect(dialog).toBeHidden();
    await expect(heading).toBeFocused();
    await expect(actorButton).toHaveCount(0);
    await expect(actorImage).toHaveCount(0);
    expect(await order()).toEqual(["behind", "front"]);
    if (loseResponse) {
      expect(writeIds).toHaveLength(2);
      expect(writeIds[0]).toBeTruthy();
      expect(writeIds[1]).toBe(writeIds[0]);
    }
    const without = { ...before, actors: before.actors.filter(({ id }) => id !== "courier") };
    expect(sceneIn(await snapshot(page))).toEqual(without);

    const undo = page.getByRole("button", { name: "Undo", exact: true });
    await undo.click();
    await expect(actorButton).toBeVisible();
    await expect(actorImage).toBeVisible();
    await actorImage.evaluate((image) => image.decode());
    expect(await order()).toEqual(["behind", "courier", "front"]);
    await expect(undo).toBeDisabled();
    expect(sceneIn(await snapshot(page))).toEqual(before);
    const restored = await readFile(manifestPath, "utf8");
    const restoredActor = JSON.parse(restored).scenes[0].actors[1];
    expect(restoredActor).toMatchObject({ ...courier, custom });
    expect(restored).toMatch(/"customOrdinal":\s*9007199254740993/);

    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(actorButton).toHaveCount(0);
    await expect(actorImage).toHaveCount(0);
    expect(sceneIn(await snapshot(page))).toEqual(without);
    await reopenWorld(page);
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    await expect(actorButton).toHaveCount(0);
    await expect(actorImage).toHaveCount(0);
    expect(await order()).toEqual(["behind", "front"]);
    expect(sceneIn(await snapshot(page))).toEqual(without);
  });
}

for (const committed of [true, false]) {
  test(`undo resolves a removal after both responses are lost and a later save refreshes the scene (${committed ? "committed" : "delayed"})`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    const actions = new URL("./api/project/scenes/willow-bank/actions", projectURL(page)).href;
    const original = (await snapshot(page)).project.scenes[0];
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const actor = page
      .getByRole("complementary", { name: "Scene inspector" })
      .getByRole("button", { name: /^Courier \(/ });
    const image = page.locator('.scene-desk .world-sprite[data-actor="courier"]');
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    const submissions = [];
    await page.route(
      actions,
      async (route) => {
        const body = route.request().postDataJSON();
        expect(body.artwork.op).toBe("remove-actor");
        submissions.push(body);
        if (committed && submissions.length === 1) await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 2 },
    );
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    await actor.click();
    const dialog = page.getByRole("dialog", { name: "Move actor" });
    await dialog.getByRole("button", { name: "Remove actor", exact: true }).press("Enter");
    await confirmAction(page, "Remove actor");
    await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
    expect(submissions).toHaveLength(2);
    expect(submissions[1]).toEqual(submissions[0]);
    expect((await snapshot(page)).project.scenes[0].actors).toEqual(
      committed ? [] : original.actors,
    );
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

    await page.getByRole("button", { name: "Switch project", exact: true }).click();
    const switcher = page.getByRole("dialog", { name: "Switch project" });
    await expect(switcher.getByText("Willow Bank", { exact: true })).toBeVisible();
    await switcher.getByRole("button", { name: "Return to project" }).click();

    await saveWillowBlockoutStroke(page);
    const afterStroke = (await snapshot(page)).project.scenes[0];
    if (committed) await expect(image).toHaveCount(0);
    await undo.click();
    await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    await expect(undo).toBeEnabled();
    const settling = page.waitForResponse(
      (response) =>
        response.url() === actions &&
        response.request().postDataJSON().cancelPendingRemoval === true,
    );
    await undo.click();
    const receipt = await settling;
    expect(receipt.request().postDataJSON().artwork.historyWriteId).toBe(
      submissions[0].artwork.historyWriteId,
    );
    await expect(receipt.ok()).toBe(true);
    expect(await receipt.json()).toMatchObject(
      committed ? { actorHistoryReplayed: true } : { actorHistoryCanceled: true },
    );
    await expect(image).toBeVisible();
    await expect(undo).toBeDisabled();
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...afterStroke,
      actors: original.actors,
    });

    await expect(redo).toBeEnabled();
    if (committed) {
      await redo.click();
      await expect(actor).toHaveCount(0);
      await expect(image).toHaveCount(0);
      expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
    } else {
      const late = await page.request.post(actions, { data: submissions[0] });
      await expect(late).toBeOK();
      expect(await late.json()).toMatchObject({ actorHistoryCanceled: true });
      await redo.click();
      await expect(page.getByRole("button", { name: "Save blockout", exact: true })).toBeDisabled();
      expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
    }
  });
}

for (const scenario of ["committed", "delayed", "receipt rollover"]) {
  test(`a new stroke keeps a removal redo undoable after its response is lost (${scenario})`, async ({
    page,
    workspace,
  }) => {
    const committed = scenario !== "delayed";
    await openWorld(page, workspace);
    const actions = new URL("./api/project/scenes/willow-bank/actions", projectURL(page)).href;
    const original = (await snapshot(page)).project.scenes[0];
    const [courier] = original.actors;
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const actor = page
      .getByRole("complementary", { name: "Scene inspector" })
      .getByRole("button", { name: `Courier (${courier.x}, ${courier.y}) px`, exact: true });
    const image = page.locator('.scene-desk .world-sprite[data-actor="courier"]');
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    await actor.click();
    await page.getByRole("button", { name: "Remove actor", exact: true }).press("Enter");
    await confirmAction(page, "Remove actor");
    await expect(actor).toHaveCount(0);
    await undo.click();
    await expect(actor).toBeVisible();

    let submission;
    await page.route(
      actions,
      async (route) => {
        submission = route.request().postDataJSON();
        expect(submission.artwork.op).toBe("remove-actor");
        if (committed) await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    await redo.click();
    await expect(page.getByRole("alert")).toContainText("Could not redo");
    expect((await snapshot(page)).project.scenes[0].actors).toEqual(
      committed ? [] : original.actors,
    );

    if (scenario === "receipt rollover") {
      let latest = await snapshot(page);
      for (let index = 0; index < 32; index++) {
        const response = await page.request.post(actions, {
          data: {
            baseRevision: latest.revision,
            action: "artwork",
            artwork: {
              op: "place-sprite",
              actorId: `actor-removal-rollover-${index}`,
              historyWriteId: `history-removal-rollover-${index}`,
              sprite: "starter:courier",
              area: { x: 4, y: 4, width: 1, height: 1 },
            },
          },
        });
        await expect(response).toBeOK();
        latest = await response.json();
      }
      const manifest = JSON.parse(
        await readFile(join(workspace.folder, "threadvale", "project.json"), "utf8"),
      );
      const recent = manifest.scenes[0].actorHistoryReceipts;
      expect(recent).toHaveLength(32);
      expect(recent.map(({ id }) => id)).not.toContain(submission.artwork.historyWriteId);
    }

    await saveWillowBlockoutStroke(page);
    const afterStroke = (await snapshot(page)).project.scenes[0];
    if (committed) await expect(image).toHaveCount(0);
    await undo.click();
    await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
    await expect(undo).toBeEnabled();

    const resolving = page.waitForResponse(
      (response) =>
        response.url() === actions &&
        response.request().postDataJSON().cancelPendingRemoval === true,
    );
    await undo.click();
    const receipt = await resolving;
    expect(receipt.request().postDataJSON().artwork.historyWriteId).toBe(
      submission.artwork.historyWriteId,
    );
    expect(receipt.ok()).toBe(true);
    expect(await receipt.json()).toMatchObject(
      committed ? { actorHistoryReplayed: true } : { actorHistoryCanceled: true },
    );
    await expect(image).toBeVisible();
    await expect(undo).toBeDisabled();
    await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...afterStroke,
      actors: committed ? [...original.actors, ...afterStroke.actors] : original.actors,
    });
    if (scenario === "receipt rollover") {
      const restored = JSON.parse(
        await readFile(join(workspace.folder, "threadvale", "project.json"), "utf8"),
      );
      expect(restored.scenes[0].actorRemovalReceipts?.courier).toBeUndefined();
    }

    if (!committed) {
      const late = await page.request.post(actions, { data: submission });
      await expect(late).toBeOK();
      expect(await late.json()).toMatchObject({ actorHistoryCanceled: true });
      expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
    }
    await redo.click();
    if (committed) {
      await expect(actor).toHaveCount(0);
      await expect(image).toHaveCount(0);
    } else
      await expect(page.getByRole("button", { name: "Save blockout", exact: true })).toBeDisabled();
    expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
  });
}

for (const lostResponses of [false, true]) {
  test(`undo leaves a newer writer's removal of the same actor ID intact (${lostResponses ? "unconfirmed" : "confirmed"})`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    const endpoint = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
    const actions = `${endpoint}actions`;
    const artwork = `${endpoint}artwork`;
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const actor = page
      .getByRole("complementary", { name: "Scene inspector" })
      .getByRole("button", { name: /^Courier \(/ });
    const image = page.locator('.scene-desk .world-sprite[data-actor="courier"]');
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    let removed;
    let removalId;
    if (lostResponses) {
      await page.route(
        actions,
        async (route) => {
          if (!removed) {
            removalId = route.request().postDataJSON().artwork.historyWriteId;
            const response = await route.fetch();
            await expect(response).toBeOK();
            removed = await response.json();
          }
          await route.abort("connectionreset");
        },
        { times: 2 },
      );
    }
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    await actor.click();
    const dialog = page.getByRole("dialog", { name: "Move actor" });
    const removing = lostResponses
      ? undefined
      : page.waitForResponse((response) => response.url() === actions);
    await dialog.getByRole("button", { name: "Remove actor", exact: true }).press("Enter");
    await confirmAction(page, "Remove actor");
    if (!removing) {
      await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    } else {
      const response = await removing;
      expect(response.ok()).toBe(true);
      removalId = response.request().postDataJSON().artwork.historyWriteId;
      removed = await response.json();
      await expect(dialog).toBeHidden();
    }

    // A second writer restores and removes the same ID without changing its public actor fields.
    const restored = await page.request.put(artwork, {
      data: {
        baseRevision: removed.revision,
        actor: {
          op: "restore-actor",
          actorRecord: removed.removedActor,
          actorIndex: 0,
          historyWriteId: "another-writer-restore",
        },
      },
    });
    await expect(restored).toBeOK();
    await expect(
      await page.request.post(actions, {
        data: {
          baseRevision: (await restored.json()).revision,
          action: "artwork",
          artwork: {
            op: "remove-actor",
            actorId: "courier",
            historyWriteId: "another-writer-remove",
          },
        },
      }),
    ).toBeOK();

    await saveWillowBlockoutStroke(page);
    const beforeUndo = await snapshot(page);
    await expect(actor).toHaveCount(0);
    await undo.click();
    await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    const reversing = page.waitForResponse(
      (response) => response.url() === artwork && response.request().method() === "PUT",
    );
    await undo.click();
    const rejected = await reversing;
    expect(rejected.status()).toBe(409);
    expect(rejected.request().postDataJSON().actor.removalWriteId).toBe(removalId);
    expect(rejected.headers()["cartquilt-conflict"]).toBe("actor-removal-changed");
    await expect(page.getByRole("alert")).toContainText("A different removal is in effect");
    await page.getByRole("button", { name: "Skip history entry" }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(actor).toHaveCount(0);
    await expect(image).toHaveCount(0);
    await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    expect(await snapshot(page)).toEqual(beforeUndo);
  });
}

async function previewWillowSprite(page, workspace) {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  const target = page.getByRole("button", { name: "Sprites", exact: true });
  await target.click();
  await projectSprite(page, "starter:courier").click();
  const point = await tilePoint(page, 2, 3);
  await page.mouse.click(point.x, point.y);
  const preview = page.getByText("Sprite preview at (16, 24) px");
  await expect(preview).toBeVisible();
  return {
    target,
    preview,
    actions: new URL("./api/project/scenes/willow-bank/actions", projectURL(page)).href,
    save: page.getByRole("button", { name: "Save placement" }),
  };
}

for (const committed of [true, false]) {
  test(`undo resolves an unconfirmed placement when the save ${committed ? "committed" : "arrives late"}`, async ({
    page,
    workspace,
  }) => {
    const { actions, preview, save } = await previewWillowSprite(page, workspace);
    const original = await snapshot(page);
    let delayed;
    await page.route(
      actions,
      async (route) => {
        delayed = route.request().postDataJSON();
        if (committed) await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    await save.click();
    await expect(page.getByRole("alert")).toContainText("Could not save placement");
    await expect(preview).toBeVisible();
    const placed = (await snapshot(page)).project.scenes[0].actors[1];
    if (committed) expect(placed.id).toBe(delayed.artwork.actorId);
    else expect(placed).toBeUndefined();

    const response = page.waitForResponse(
      (reply) =>
        reply.url() === actions && reply.request().postDataJSON()?.cancelPendingPlacement === true,
      { timeout: 5000 },
    );
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    expect((await response).ok()).toBe(true);
    await expect(page.locator(".scene-sprite-preview")).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    const undone = await snapshot(page);
    expect(undone.project).toEqual(original.project);
    const redo = page.getByRole("button", { name: "Redo", exact: true });

    if (committed) {
      await redo.click();
      await expect(page.locator(`.blockout-viewport [data-actor="${placed.id}"]`)).toBeVisible();
      expect((await snapshot(page)).project.scenes[0].actors[1]).toEqual(placed);
    } else {
      await expect(redo).toBeDisabled();
      expect(undone.revision).not.toBe(delayed.baseRevision);
      const late = await page.request.post(actions, { data: delayed });
      await expect(late).toBeOK();
      expect(await late.json()).toMatchObject({
        actorHistoryReplayed: true,
        actorHistoryCanceled: true,
      });
      expect(await snapshot(page)).toEqual(undone);
    }
  });
}

test("undo resolves a live sprite placement after its recent receipt rolls out of the scene log", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await page.route(
    actions,
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  let latest = await snapshot(page);
  const placed = latest.project.scenes[0].actors[1];
  for (let index = 0; index < 32; index++) {
    const result = await page.request.post(actions, {
      data: {
        baseRevision: latest.revision,
        action: "artwork",
        artwork: {
          op: "place-sprite",
          actorId: `actor-rollover-${index}`,
          historyWriteId: `history-rollover-${index}`,
          sprite: "starter:courier",
          area: { x: 4, y: 4, width: 1, height: 1 },
        },
      },
    });
    await expect(result).toBeOK();
    latest = await result.json();
  }
  const scene = latest.project.scenes[0];
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Redo", exact: true })).toBeEnabled();
  expect((await snapshot(page)).project.scenes[0]).toEqual({
    ...scene,
    actors: scene.actors.filter(({ id }) => id !== placed.id),
  });
});

test("settling a placement undo does not consume a later redo that also lost its response", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const canvas = page.getByLabel("Sprite canvas");
  const actors = async () => (await snapshot(page)).project.scenes[0].actors;
  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const [original, first] = await actors();
  await undo.click();
  await expect(redo).toBeEnabled();
  await canvas.press("ArrowRight");
  await canvas.press("Enter");
  await expect(page.getByText("Sprite preview at (24, 24) px")).toBeVisible();
  await page.route(
    actions,
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  const second = (await actors())[1];
  await page.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await canvas.press("Escape");
  await page.route(
    actions.replace(/actions$/, "artwork"),
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await redo.click();
  await expect(page.getByRole("alert")).toContainText("Could not redo");
  expect(await actors()).toEqual([original, first, second]);

  await undo.click();
  await expect.poll(actors).toEqual([original, first]);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect.poll(actors).toEqual([original]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("canceling a placement that never reached Go preserves an older redo", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const [original, first] = (await snapshot(page)).project.scenes[0].actors;
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  await undo.click();
  await expect(redo).toBeEnabled();

  const canvas = page.getByLabel("Sprite canvas");
  await canvas.press("ArrowRight");
  await canvas.press("Enter");
  await expect(page.getByText("Sprite preview at (24, 24) px")).toBeVisible();
  await page.route(actions, (route) => route.abort("connectionreset"), { times: 1 });
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  await undo.click();
  await expect(page.locator(".scene-sprite-preview")).toHaveCount(0);
  await expect(redo).toBeEnabled();
  expect((await snapshot(page)).project.scenes[0].actors).toEqual([original]);

  await redo.click();
  await expect(page.locator(`.blockout-viewport [data-actor="${first.id}"]`)).toBeVisible();
  expect((await snapshot(page)).project.scenes[0].actors).toEqual([original, first]);
});

test("Save placement places the actor after Go cancels its earlier write and loses the response", async ({
  page,
  workspace,
}) => {
  const { actions, preview, save } = await previewWillowSprite(page, workspace);
  const original = (await snapshot(page)).project.scenes[0];
  let firstWrite;
  await page.route(
    actions,
    async (route) => {
      firstWrite = route.request().postDataJSON();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  await page.route(
    actions,
    async (route) => {
      expect(route.request().postDataJSON()?.cancelPendingPlacement).toBe(true);
      const canceled = await route.fetch();
      await expect(canceled).toBeOK();
      expect(await canceled.json()).toMatchObject({ actorHistoryCanceled: true });
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Could not undo");
  await expect(preview).toBeVisible();
  expect((await snapshot(page)).project.scenes[0]).toEqual(original);

  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const saved = await snapshot(page);
  const placed = saved.project.scenes[0].actors[1];
  expect(placed).toMatchObject({ id: firstWrite.artwork.actorId, x: 16, y: 24 });
  expect(saved.project.scenes[0]).toEqual({ ...original, actors: [...original.actors, placed] });
  const delayed = await page.request.post(actions, { data: firstWrite });
  await expect(delayed).toBeOK();
  expect(await delayed.json()).toMatchObject({ actorHistoryCanceled: true });
  expect(await snapshot(page)).toEqual(saved);
});

test("places a retried sprite after the intervening stroke in undo history if the first write never landed", async ({
  page,
  workspace,
}) => {
  const { actions, save, target } = await previewWillowSprite(page, workspace);
  const original = (await snapshot(page)).project.scenes[0];
  await page.route(actions, (route) => route.abort("connectionreset"), { times: 1 });
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  await saveWillowBlockoutStroke(page);
  const afterStroke = (await snapshot(page)).project.scenes[0];
  expect(afterStroke.actors).toEqual(original.actors);

  await target.click();
  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const placed = (await snapshot(page)).project.scenes[0].actors[1];
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await undo.click();
  await expect(page.locator(`.blockout-viewport [data-actor="${placed.id}"]`)).toHaveCount(0);
  expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
  await page.getByRole("button", { name: "Blockout", exact: true }).click();
  await undo.click();
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
});

test("retains placement undo after dismissing and replacing an unconfirmed sprite preview", async ({
  page,
  workspace,
}) => {
  const { actions, preview, save } = await previewWillowSprite(page, workspace);
  const original = (await snapshot(page)).project.scenes[0];
  await page.route(
    actions,
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  const first = (await snapshot(page)).project.scenes[0].actors[1];
  const canvas = page.getByLabel("Sprite canvas");
  await canvas.press("Escape");
  await expect(preview).toHaveCount(0);
  await canvas.press("ArrowRight");
  await canvas.press("Enter");
  await expect(page.getByText("Sprite preview at (24, 24) px")).toBeVisible();
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved");
  await page.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const second = (await snapshot(page)).project.scenes[0].actors[2];
  expect(second).toMatchObject({ x: 24, y: 24 });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const actor = (id) => page.locator(`.blockout-viewport [data-actor="${id}"]`);
  await undo.click();
  await expect(actor(second.id)).toHaveCount(0);
  await expect(actor(first.id)).toBeVisible();
  await undo.click();
  await expect(actor(first.id)).toHaveCount(0);
  expect((await snapshot(page)).project.scenes[0]).toEqual(original);
});

async function saveWillowBlockoutStroke(page) {
  await page.getByRole("button", { name: "Blockout", exact: true }).click();
  await setSceneReference(page, "Actors", true);
  await stroke(page, 1, 1, 2, 1);
  await page.mouse.up();
  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
}

test("recovers a saved sprite without duplicating it after the response is lost", async ({
  page,
  workspace,
}) => {
  const { actions, preview, target, save } = await previewWillowSprite(page, workspace);
  await page.route(
    actions,
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  await expect(preview).toBeVisible();
  const actors = (await snapshot(page)).project.scenes[0].actors;
  expect(actors).toHaveLength(2);

  await saveWillowBlockoutStroke(page);
  const afterBlockout = await snapshot(page);
  await page.getByLabel("Blockout canvas").press("Control+z");
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  await target.click();
  await expect(preview).toBeVisible();
  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(afterBlockout);

  await page.getByRole("button", { name: "Blockout", exact: true }).click();
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  await expect(redo).toBeEnabled();
  await redo.click();
  await expect(page.getByRole("button", { name: "Save blockout" })).toBeDisabled();
  await page.getByLabel("Blockout canvas").press("Control+z");
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(afterBlockout);
  await target.click();
  await page.getByLabel("Sprite canvas").press("Control+z");
  await expect(page.locator(`.blockout-viewport [data-actor="${actors[1].id}"]`)).toHaveCount(0);
  const undone = (await snapshot(page)).project.scenes[0];
  expect(undone).toEqual({ ...afterBlockout.project.scenes[0], actors: [actors[0]] });
});

test("a footprint added by another writer prevents undoing an unconfirmed sprite placement", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await page.route(
    actions,
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Could not save placement");
  const placed = (await snapshot(page)).project.scenes[0].actors[1];
  const footprint = { x: 2, y: 4, width: 5, height: 3 };
  await writeActorFromAnotherClient(page, actions, {
    op: "edit-actor",
    actorId: placed.id,
    position: { x: placed.x, y: placed.y },
    footprint,
  });
  const external = await snapshot(page);
  expect(external.project.scenes[0].actors[1]).toEqual({ ...placed, footprint });

  await save.click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(alert).toContainText("Could not undo.");
  await expect(alert).toContainText("Its saved record was kept.");
  await expect(page.locator(`.blockout-viewport [data-actor="${placed.id}"]`)).toBeVisible();
  expect(await snapshot(page)).toEqual(external);
});

async function openFootprintEditor(page, workspace) {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const original = (await snapshot(page)).project.scenes[0];
  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await page.getByRole("button", { name: /^Courier \(/ }).click();
  const dialog = page.getByRole("dialog", { name: "Move actor" });
  await dialog.getByRole("checkbox", { name: "Blocking footprint" }).check();
  await dialog.getByLabel("Footprint width (px)").fill("5");
  return {
    original,
    dialog,
    actions: new URL("./api/project/scenes/willow-bank/actions", projectURL(page)).href,
    undo: page.getByRole("button", { name: "Undo", exact: true }),
    redo: page.getByRole("button", { name: "Redo", exact: true }),
  };
}

async function dropGeometryResponse(page, actions, commit = true) {
  let submission;
  await page.route(
    actions,
    async (route) => {
      submission = route.request().postDataJSON();
      expect(submission.artwork.op).toBe("edit-actor");
      if (commit) await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  return () => submission;
}

async function replaceWillowScene(workspace, replacement) {
  const path = join(workspace.folder, "threadvale", "project.json");
  const project = JSON.parse(await readFile(path, "utf8"));
  if (replacement === "delete") project.scenes.shift();
  else project.scenes[0].width++;
  await writeFile(path, JSON.stringify(project));
}

async function downloadWillowDraft(page, drafts) {
  const download = page.waitForEvent("download");
  await drafts.getByRole("button", { name: "Download Willow Bank scene draft" }).click();
  return JSON.parse(await readFile(await (await download).path(), "utf8"));
}

for (const replacement of ["delete", "resize"]) {
  test(`recovers an unconfirmed footprint after an external scene ${replacement}`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize(
      replacement === "resize" ? { width: 1024, height: 768 } : { width: 1440, height: 900 },
    );
    const { original, dialog, actions } = await openFootprintEditor(page, workspace);
    const lost = await dropGeometryResponse(page, actions);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
    await replaceWillowScene(workspace, replacement);
    const saved = await snapshot(page);
    await dialog.getByRole("button", { name: "Review latest" }).click();
    await expect(dialog).toBeHidden();
    const drafts = page.getByRole("region", { name: "Detached scene drafts" });
    await expect(drafts.getByRole("heading", { name: "Detached drafts" })).toBeFocused();
    await page.keyboard.press("Tab");
    const write = drafts
      .locator("details")
      .filter({ has: page.getByText("Unconfirmed actor geometry", { exact: true }) });
    await expect(write.locator("summary")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(write.locator("pre")).toContainText("courier");
    const data = await downloadWillowDraft(page, drafts);
    expect(data).toMatchObject({
      sceneId: original.id,
      width: original.width,
      unconfirmedActorWrites: [
        {
          historyWriteId: lost().artwork.historyWriteId,
          baseRevision: lost().baseRevision,
          edit: { op: "edit-actor", actorId: original.actors[0].id, footprint: { width: 5 } },
        },
      ],
    });
    await drafts.getByRole("button", { name: "Discard Willow Bank scene draft" }).click();
    await page.keyboard.press("Escape");
    await expect(
      drafts.getByRole("button", { name: "Discard Willow Bank scene draft" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await confirmAction(page, "Discard draft");
    await expect(drafts).toHaveCount(0);
    expect(await snapshot(page)).toEqual(saved);
  });
}

test("keeps the actor form after a rejected Save when the scene was resized", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const { dialog, original } = await openFootprintEditor(page, workspace);
  await dialog.getByLabel("X (pixels)").fill("48");
  await replaceWillowScene(workspace, "resize");
  const saved = await snapshot(page);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Another writer saved");
  await dialog.getByLabel("Footprint width (px)").fill("7");
  await dialog.getByRole("button", { name: "Review latest" }).click();
  const drafts = page.getByRole("region", { name: "Detached scene drafts" });
  await expect(drafts.getByRole("heading", { name: "Detached drafts" })).toBeFocused();
  await drafts.getByText("Actor form entries", { exact: true }).press("Enter");
  const form = {
    actorId: original.actors[0].id,
    fields: {
      x: "48",
      y: String(original.actors[0].y),
      blocksMovement: "on",
      footprintX: "0",
      footprintY: "0",
      footprintWidth: "7",
      footprintHeight: "8",
    },
  };
  await expect(drafts.locator("pre")).toBeVisible();
  expect(JSON.parse(await drafts.locator("pre").textContent())).toEqual(form);
  const data = await downloadWillowDraft(page, drafts);
  expect(data).toMatchObject({
    sceneId: original.id,
    width: original.width,
    actorFormDraft: form,
    unconfirmedActorWrites: [],
  });
  expect(await snapshot(page)).toEqual(saved);
});

for (const committed of [true, false]) {
  test(`exports the cancellation revision after lost actor Save and Undo responses (${committed ? "committed" : "delayed"} Save)`, async ({
    page,
    workspace,
  }) => {
    const { dialog, actions, undo, original } = await openFootprintEditor(page, workspace);
    const first = await dropGeometryResponse(page, actions, committed);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
    if (!committed) {
      const rename = await page.request.post(
        new URL("./api/project/scenes/loom-yard/actions", projectURL(page)).href,
        {
          data: { baseRevision: first().baseRevision, action: "rename", name: "Loom Court" },
        },
      );
      await expect(rename).toBeOK();
    }
    await dialog.getByRole("button", { name: "Review latest" }).click();
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

    const cancel = await dropGeometryResponse(page, actions);
    await undo.click();
    await expect(page.getByRole("alert")).toContainText("Could not undo");
    expect(cancel().cancelPendingGeometry).toBe(true);
    expect(cancel().baseRevision).not.toEqual(first().baseRevision);
    expect(cancel().artwork.historyWriteId).toEqual(first().artwork.historyWriteId);
    const replay = await page.request.post(actions, { data: first() });
    await expect(replay).toBeOK();
    expect(await replay.json()).toMatchObject(
      committed ? { actorHistoryReplayed: true } : { actorHistoryCanceled: true },
    );
    await replaceWillowScene(workspace, "delete");
    const saved = await snapshot(page);
    await page.getByRole("button", { name: "Review latest", exact: true }).click();
    const drafts = page.getByRole("region", { name: "Detached scene drafts" });
    await drafts.getByText("Unconfirmed undo of actor geometry", { exact: true }).press("Enter");
    await expect(drafts.locator("pre")).toBeVisible();
    const record = JSON.parse(await drafts.locator("pre").textContent());
    expect(record).toMatchObject({
      edit: { op: "edit-actor", actorId: original.actors[0].id, footprint: { width: 5 } },
      historyWriteId: first().artwork.historyWriteId,
      baseRevision: first().baseRevision,
      submissions: [
        { intent: "save", baseRevision: first().baseRevision },
        { intent: "undo", baseRevision: cancel().baseRevision, cancelPendingGeometry: true },
      ],
    });
    const data = await downloadWillowDraft(page, drafts);
    expect(data.unconfirmedActorWrites).toEqual([record]);
    expect(await snapshot(page)).toEqual(saved);
  });
}

test("recovers an initial footprint Save and records one Undo after a lost response", async ({
  page,
  workspace,
}) => {
  const { original, dialog, actions, undo, redo } = await openFootprintEditor(page, workspace);
  const lostWrite = await dropGeometryResponse(page, actions);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
  const committed = await snapshot(page);
  expect(committed.project.scenes[0].actors[0].footprint.width).toBe(5);
  await dialog.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByLabel("Footprint width (px)")).toHaveValue("5");

  const replay = page.waitForResponse((response) => response.url() === actions);
  await save(dialog);
  const response = await replay;
  expect(response.request().postDataJSON()).toEqual(lostWrite());
  expect((await response.json()).actorHistoryReplayed).toBe(true);
  expect(await snapshot(page)).toEqual(committed);
  await undo.click();
  await expect(redo).toBeEnabled();
  await expect(undo).toBeDisabled();
  expect((await snapshot(page)).project.scenes[0]).toEqual(original);
});

test("a corrected footprint Save fences out its delayed first write", async ({
  page,
  workspace,
}) => {
  const { original, dialog, actions, undo, redo } = await openFootprintEditor(page, workspace);
  const firstWrite = await dropGeometryResponse(page, actions, false);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
  await dialog.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByLabel("Footprint width (px)").fill("6");
  await save(dialog);
  const corrected = await snapshot(page);
  expect(corrected.project.scenes[0].actors[0].footprint.width).toBe(6);
  const delayed = await page.request.post(actions, { data: firstWrite() });
  await expect(delayed).toBeOK();
  expect(await delayed.json()).toMatchObject({ actorHistoryCanceled: true });
  expect(await snapshot(page)).toEqual(corrected);
  await undo.click();
  await expect(redo).toBeEnabled();
  await expect(undo).toBeDisabled();
  expect((await snapshot(page)).project.scenes[0]).toEqual(original);
});

for (const committed of [true, false]) {
  test(`a new stroke retains the outcome of a footprint Redo with a lost response (${committed ? "committed" : "delayed"})`, async ({
    page,
    workspace,
  }) => {
    const { original, dialog, actions, undo, redo } = await openFootprintEditor(page, workspace);
    await save(dialog);
    const withFootprint = (await snapshot(page)).project.scenes[0];
    await undo.click();
    await expect(redo).toBeEnabled();
    const lostWrite = await dropGeometryResponse(page, actions, committed);
    await redo.click();
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("Could not redo.");
    expect((await snapshot(page)).project.scenes[0]).toEqual(committed ? withFootprint : original);

    await page.getByRole("button", { name: "Blockout", exact: true }).click();
    await stroke(page, 1, 1, 2, 1);
    await page.mouse.up();
    await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    const beforeUndo = await snapshot(page);
    await undo.click();
    await expect(page.getByRole("button", { name: "Save blockout" })).toBeDisabled();
    expect(await snapshot(page)).toEqual(beforeUndo);

    const settling = page.waitForResponse(
      (response) =>
        response.url() === actions &&
        response.request().postDataJSON().cancelPendingGeometry === true,
    );
    await undo.click();
    const receipt = await settling;
    expect(receipt.ok()).toBe(true);
    expect(receipt.request().postDataJSON().artwork.historyWriteId).toBe(
      lostWrite().artwork.historyWriteId,
    );
    expect(await receipt.json()).toMatchObject(
      committed ? { actorHistoryReplayed: true } : { actorHistoryCanceled: true },
    );
    await expect(redo).toBeEnabled();
    await expect(undo).toBeDisabled();
    expect((await snapshot(page)).project.scenes[0]).toEqual(original);
    if (!committed) {
      const delayed = await page.request.post(actions, { data: lostWrite() });
      await expect(delayed).toBeOK();
      expect(await delayed.json()).toMatchObject({ actorHistoryCanceled: true });
      expect((await snapshot(page)).project.scenes[0]).toEqual(original);
    }
  });
}

async function rollFootprintReceiptLog(page, workspace, actions, lostWrite) {
  let latest = await snapshot(page);
  for (let index = 0; index < 32; index++) {
    const response = await page.request.post(actions, {
      data: {
        baseRevision: latest.revision,
        action: "artwork",
        artwork: {
          op: "place-sprite",
          actorId: `footprint-rollover-${index}`,
          historyWriteId: `history-footprint-rollover-${index}`,
          area: { x: 4, y: 4, width: 1, height: 1 },
          sprite: "starter:courier",
        },
      },
    });
    await expect(response).toBeOK();
    latest = await response.json();
  }
  const manifest = JSON.parse(
    await readFile(join(workspace.folder, "threadvale", "project.json"), "utf8"),
  );
  const scene = manifest.scenes[0];
  const writeId = lostWrite.artwork.historyWriteId;
  expect(scene.actorHistoryReceipts).toHaveLength(32);
  expect(scene.actorHistoryReceipts.map(({ id }) => id)).not.toContain(writeId);
  expect(scene.actorGeometryReceipts[writeId]).toBeTruthy();
  return latest;
}

for (const restoreActor of [false, true]) {
  test(`recovers pending footprint history after ${restoreActor ? "removing and restoring" : "editing and undoing"} the same actor and rolling over the log`, async ({
    page,
    workspace,
  }) => {
    const { original, dialog, actions, undo, redo } = await openFootprintEditor(page, workspace);
    const saveFootprint = dialog.getByRole("button", { name: "Save", exact: true });
    const courier = page.getByRole("button", { name: /^Courier \(/ });
    const width = dialog.getByLabel("Footprint width (px)");
    let lostWrite;
    if (restoreActor) {
      lostWrite = await dropGeometryResponse(page, actions);
      await saveFootprint.click();
      await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
      await dialog.getByRole("button", { name: "Review latest", exact: true }).click();
      await expect(dialog.getByRole("alert")).toHaveCount(0);
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await courier.click();
      await dialog.getByRole("button", { name: "Remove actor", exact: true }).click();
      await confirmAction(page, "Remove actor");
      await expect(courier).toHaveCount(0);
      await undo.click();
      await expect(courier).toBeVisible();
    } else {
      await save(dialog);
      await undo.click();
      await expect(redo).toBeEnabled();
      lostWrite = await dropGeometryResponse(page, actions);
      await redo.click();
      await expect(page.getByRole("alert")).toContainText("Could not redo.");
      await page.getByRole("button", { name: "Review latest", exact: true }).click();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await courier.click();
      await expect(width).toHaveValue("5");
      await width.fill("6");
      await save(dialog);
      expect((await snapshot(page)).project.scenes[0].actors[0].footprint.width).toBe(6);
      await undo.click();
      await expect(redo).toBeEnabled();
    }
    expect((await snapshot(page)).project.scenes[0].actors[0].footprint.width).toBe(5);
    const latest = await rollFootprintReceiptLog(page, workspace, actions, lostWrite());

    const recovery = page.waitForResponse(
      (response) =>
        response.url() === actions &&
        response.request().postDataJSON().artwork.historyWriteId ===
          lostWrite().artwork.historyWriteId,
    );
    await undo.click();
    const receipt = await recovery;
    expect(receipt.ok()).toBe(true);
    expect(await receipt.json()).toMatchObject({ actorHistoryReplayed: true });
    await expect(redo).toBeEnabled();
    await expect(undo).toBeDisabled();
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...original,
      actors: [...original.actors, ...latest.project.scenes[0].actors.slice(1)],
    });
    const saved = JSON.parse(
      await readFile(join(workspace.folder, "threadvale", "project.json"), "utf8"),
    );
    // The compensating Undo acknowledges both the recovered write and any later confirmed write.
    expect(Object.keys(saved.scenes[0].actorGeometryReceipts)).toHaveLength(1);
  });
}

for (const rollover of [false, true]) {
  test(`recovers footprint Undo after Go commits and the response is lost${rollover ? " and its receipt rolls over" : ""}`, async ({
    page,
    workspace,
  }) => {
    const { original, dialog, actions, undo, redo } = await openFootprintEditor(page, workspace);
    await save(dialog);
    const withFootprint = (await snapshot(page)).project.scenes[0];
    const alert = page.getByRole("alert");
    const lostWrite = await dropGeometryResponse(page, actions);
    await undo.click();
    await expect(alert).toContainText("Could not undo.");
    let committed = await snapshot(page);
    expect(committed.project.scenes[0]).toEqual(original);
    await expect(redo).toBeDisabled();
    if (rollover) committed = await rollFootprintReceiptLog(page, workspace, actions, lostWrite());
    await page.getByRole("button", { name: "Review latest", exact: true }).click();
    await expect(alert).toHaveCount(0);

    const replay = page.waitForResponse((response) => response.url() === actions);
    await undo.click();
    const response = await replay;
    expect(response.ok()).toBe(true);
    expect(response.request().postDataJSON()).toEqual(lostWrite());
    expect((await response.json()).actorHistoryReplayed).toBe(true);
    await expect(redo).toBeEnabled();
    await expect(undo).toBeDisabled();
    const latest = await snapshot(page);
    expect(latest.revision).toBe(committed.revision);
    expect(latest.project).toEqual(committed.project);

    await redo.click();
    await expect(undo).toBeEnabled();
    await expect(redo).toBeDisabled();
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...withFootprint,
      actors: [...withFootprint.actors, ...committed.project.scenes[0].actors.slice(1)],
    });
  });
}

for (const direction of ["undo", "redo"]) {
  test(`recovers sprite ${direction} after Go commits and the response is lost`, async ({
    page,
    workspace,
  }) => {
    const { actions, save } = await previewWillowSprite(page, workspace);
    const initial = (await snapshot(page)).project.scenes[0];
    await save.click();
    await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
    const placed = (await snapshot(page)).project.scenes[0].actors[1];
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    const actor = page.locator(`.blockout-viewport [data-actor="${placed.id}"]`);
    const isUndo = direction === "undo";
    if (!isUndo) {
      await undo.click();
      await expect(redo).toBeEnabled();
    }
    const endpoint = isUndo ? actions : actions.replace(/actions$/, "artwork");
    let firstWrite;
    await page.route(
      endpoint,
      async (route) => {
        firstWrite = route.request().postDataJSON();
        await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    const retry = isUndo ? undo : redo;
    const opposite = isUndo ? redo : undo;
    await retry.click();
    await expect(page.getByRole("alert")).toContainText(`Could not ${direction}`);
    const written = await snapshot(page);
    expect(written.project.scenes[0]).toEqual({
      ...initial,
      actors: isUndo ? initial.actors : [...initial.actors, placed],
    });
    await expect(
      await page.request.post(actions, {
        data: { baseRevision: written.revision, action: "rename", name: "River Bank" },
      }),
    ).toBeOK();
    const newer = await snapshot(page);
    await page.getByRole("button", { name: "Review latest", exact: true }).click();
    await expect(
      page.locator(".scene-desk").getByRole("heading", { name: "River Bank" }),
    ).toBeVisible();
    const resent = page.waitForRequest((request) => request.url() === endpoint);
    await retry.click();
    expect((await resent).postDataJSON()).toEqual(firstWrite);
    await expect(opposite).toBeEnabled();
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await snapshot(page)).toEqual(newer);

    await opposite.click();
    await expect(actor).toHaveCount(isUndo ? 1 : 0);
    const final = (await snapshot(page)).project.scenes[0];
    expect(final).toEqual({
      ...initial,
      name: "River Bank",
      actors: isUndo ? [...initial.actors, placed] : initial.actors,
    });
  });
}

for (const committed of [true, false]) {
  test(`keeps sprite history after a new stroke when the lost redo ${committed ? "committed" : "arrives late"}`, async ({
    page,
    workspace,
  }) => {
    const { actions, save } = await previewWillowSprite(page, workspace);
    const starting = (await snapshot(page)).project.scenes[0];
    await save.click();
    await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
    const placed = (await snapshot(page)).project.scenes[0].actors[1];
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    await undo.click();
    await expect(redo).toBeEnabled();

    const endpoint = actions.replace(/actions$/, "artwork");
    let delayed;
    await page.route(
      endpoint,
      async (route) => {
        delayed = route.request().postDataJSON();
        if (committed) await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    await redo.click();
    await expect(page.getByRole("alert")).toContainText("Could not redo");
    expect((await snapshot(page)).project.scenes[0].actors).toEqual(
      committed ? [...starting.actors, placed] : starting.actors,
    );

    const saveBlockout = page.getByRole("button", { name: "Save blockout" });
    await page.getByRole("button", { name: "Blockout", exact: true }).click();
    await stroke(page, 1, 1, 2, 1);
    await page.mouse.up();
    await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    if (committed) {
      await saveBlockout.click();
      await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
    }
    const afterStroke = await snapshot(page);

    await undo.click();
    if (committed) await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    else await expect(saveBlockout).toBeDisabled();
    expect(await snapshot(page)).toEqual(afterStroke);
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(undo).toBeDisabled();
    await expect(redo).toBeEnabled();
    await expect(page.getByRole("alert")).toHaveCount(0);
    const saved = await snapshot(page);
    expect(saved.project.scenes[0]).toEqual({
      ...afterStroke.project.scenes[0],
      actors: starting.actors,
    });

    if (!committed) {
      expect(saved.revision).not.toBe(delayed.baseRevision);
      const late = await page.request.put(endpoint, { data: delayed });
      await expect(late).toBeOK();
      expect(await late.json()).toMatchObject({
        actorHistoryReplayed: true,
        actorHistoryCanceled: true,
      });
      expect(await snapshot(page)).toEqual(saved);
    } else {
      await redo.click();
      await expect(undo).toBeEnabled();
      expect((await snapshot(page)).project.scenes[0].actors).toEqual([...starting.actors, placed]);
    }
  });
}

async function loseSpriteRedoResponse(page, actions) {
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  await expect(redo).toBeEnabled();
  await page.route(
    actions.replace(/actions$/, "artwork"),
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await redo.click();
  await expect(page.getByRole("alert")).toContainText("Could not redo");
  return redo;
}

for (const scenario of [
  "both responses lost",
  "later response confirmed",
  "earlier response recovered last",
]) {
  test(`preserves sprite redo commit order with ${scenario}`, async ({ page, workspace }) => {
    const { actions, save } = await previewWillowSprite(page, workspace);
    await save.click();
    await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
    const canvas = page.getByLabel("Sprite canvas");
    await canvas.press("ArrowRight");
    await canvas.press("Enter");
    await expect(page.getByText("Sprite preview at (24, 24) px")).toBeVisible();
    await save.click();
    await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
    const [original, first, second] = (await snapshot(page)).project.scenes[0].actors;

    await loseSpriteRedoResponse(page, actions);
    await page.getByRole("button", { name: "Review latest", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    if (scenario === "both responses lost") {
      await loseSpriteRedoResponse(page, actions);
    } else {
      await undo.click();
      const redo = page.getByRole("button", { name: "Redo", exact: true });
      await expect(redo).toBeEnabled();
      await redo.click();
      await expect(undo).toBeEnabled();
      if (scenario === "earlier response recovered last") {
        await redo.click();
        await expect(undo).toBeEnabled();
        await expect(redo).toBeDisabled();
      }
    }
    expect((await snapshot(page)).project.scenes[0].actors).toEqual([original, first, second]);
    await saveWillowBlockoutStroke(page);
    const afterStroke = (await snapshot(page)).project.scenes[0];
    await undo.click();
    await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    const actor = (id) => page.locator(`.blockout-viewport [data-actor="${id}"]`);
    await undo.click();
    await expect(actor(first.id)).toHaveCount(0);
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...afterStroke,
      actors: [original, second],
    });
    await undo.click();
    await expect(actor(second.id)).toHaveCount(0);
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...afterStroke,
      actors: [original],
    });
  });
}

for (const branched of [true, false]) {
  test(`keeps a same-tab inspector move undoable before recovering a ${branched ? "branched redo" : "pending redo"}`, async ({
    page,
    workspace,
  }) => {
    const { actions, save: saveSprite } = await previewWillowSprite(page, workspace);
    await saveSprite.click();
    await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
    const [original, placed] = (await snapshot(page)).project.scenes[0].actors;
    const redo = await loseSpriteRedoResponse(page, actions);
    if (branched) {
      await saveWillowBlockoutStroke(page);
      await page.getByRole("button", { name: "Sprites", exact: true }).click();
    } else {
      await page.getByRole("button", { name: "Review latest", exact: true }).click();
      await expect(page.getByRole("alert")).toHaveCount(0);
    }
    await page.getByRole("button", { name: /Courier.*16, 24/ }).click();
    const inspector = page.getByRole("dialog");
    await inspector.getByLabel("X (pixels)").fill("32");
    await save(inspector);
    const moved = (await snapshot(page)).project.scenes[0];
    expect(moved.actors).toEqual([original, { ...placed, x: 32 }]);

    const undo = page.getByRole("button", { name: "Undo", exact: true });
    await expect(redo).toBeDisabled();
    await undo.click();
    await expect(page.getByRole("button", { name: /Courier.*16, 24/ })).toBeVisible();
    const beforeMove = { ...moved, actors: [original, placed] };
    expect((await snapshot(page)).project.scenes[0]).toEqual(beforeMove);

    if (branched) {
      await page.getByRole("button", { name: "Blockout", exact: true }).click();
      await undo.click();
      await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    }
    const actor = page.locator(`.blockout-viewport [data-actor="${placed.id}"]`);
    await undo.click();
    await expect(actor).toHaveCount(0);
    expect((await snapshot(page)).project.scenes[0]).toEqual({ ...moved, actors: [original] });

    await redo.click();
    await expect(actor).toBeVisible();
    expect((await snapshot(page)).project.scenes[0]).toEqual(beforeMove);
    if (branched) {
      await redo.click();
      await expect(page.getByText("Unsaved blockout", { exact: true })).toHaveCount(0);
    }
    await redo.click();
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    await expect(page.getByRole("button", { name: /Courier.*32, 24/ })).toBeVisible();
    expect((await snapshot(page)).project.scenes[0]).toEqual(moved);
  });
}

async function writeActorFromAnotherClient(page, actions, artwork) {
  const baseRevision = (await snapshot(page)).revision;
  await expect(
    await page.request.post(actions, { data: { baseRevision, action: "artwork", artwork } }),
  ).toBeOK();
}

for (const survivingNeighbor of [true, false]) {
  test(`sprite redo ${survivingNeighbor ? "preserves draw order beside a surviving neighbor" : "surfaces a conflict when its draw-order neighbors are gone"}`, async ({
    page,
    workspace,
  }) => {
    const { actions, save } = await previewWillowSprite(page, workspace);
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    const alert = page.getByRole("alert");
    const actorIds = async () =>
      (await snapshot(page)).project.scenes[0].actors.map(({ id }) => id);
    const reviewLatest = async () => {
      await expect(alert).toContainText("Another writer saved");
      await page.getByRole("button", { name: "Review latest", exact: true }).click();
      await expect(alert).toHaveCount(0);
    };
    const placeFromAnotherClient = (actorId) =>
      writeActorFromAnotherClient(page, actions, {
        op: "place-sprite",
        sprite: "starter:courier",
        actorId,
        area: { x: 2, y: 3, width: 1, height: 1 },
      });
    await save.click();
    await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
    const placed = (await actorIds())[1];
    await placeFromAnotherClient("actor-next");
    await undo.click();
    await reviewLatest();
    await undo.click();
    await expect(redo).toBeEnabled();
    expect(await actorIds()).toEqual(["courier", "actor-next"]);

    await writeActorFromAnotherClient(page, actions, { op: "remove-actor", actorId: "courier" });
    if (!survivingNeighbor)
      await writeActorFromAnotherClient(page, actions, {
        op: "remove-actor",
        actorId: "actor-next",
      });
    await placeFromAnotherClient("actor-new");
    const latest = await snapshot(page);
    await redo.click();
    await reviewLatest();
    await redo.click();
    if (survivingNeighbor) {
      await expect.poll(actorIds).toEqual([placed, "actor-next", "actor-new"]);
      await expect(alert).toHaveCount(0);
    } else {
      await expect(alert).toContainText("original position in the draw order is unavailable");
      await page.getByRole("button", { name: "Skip history entry" }).click();
      await expect(redo).toBeDisabled();
      expect(await snapshot(page)).toEqual(latest);
    }
  });
}

test("undo after a recovered redo removes the restored actor by ID when actor order changes", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const placed = (await snapshot(page)).project.scenes[0].actors[1];
  const redo = await loseSpriteRedoResponse(page, actions);
  await writeActorFromAnotherClient(page, actions, { op: "remove-actor", actorId: "courier" });
  await writeActorFromAnotherClient(page, actions, {
    op: "place-sprite",
    sprite: "starter:courier",
    actorId: "actor-replacement",
    area: { x: 3, y: 4, width: 1, height: 1 },
  });
  const latest = await snapshot(page);
  const scene = latest.project.scenes[0];
  expect(scene.actors.map(({ id }) => id)).toEqual([placed.id, "actor-replacement"]);
  await page.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await redo.click();
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeEnabled();
  expect(await snapshot(page)).toEqual(latest);

  await undo.click();
  const actor = (id) => page.locator(`.blockout-viewport [data-actor="${id}"]`);
  await expect(actor(placed.id)).toHaveCount(0);
  await expect(actor("actor-replacement")).toBeVisible();
  expect((await snapshot(page)).project.scenes[0]).toEqual({
    ...scene,
    actors: [scene.actors[1]],
  });
});

test("skips a conflicted actor undo and keeps the older blockout stroke undoable", async ({
  page,
  workspace,
}) => {
  const { actions, preview, save, target } = await previewWillowSprite(page, workspace);
  await saveWillowBlockoutStroke(page);
  await target.click();
  await expect(preview).toBeVisible();
  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const actor = (await snapshot(page)).project.scenes[0].actors[1];
  await writeActorFromAnotherClient(page, actions, {
    op: "move-actor",
    actorId: actor.id,
    position: { x: 44, y: 54 },
  });
  const latest = await snapshot(page);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const skip = page.getByRole("button", { name: "Skip history entry", exact: true });
  expect(latest.project.scenes[0].blockout.terrain).toHaveLength(1);
  await undo.click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved");
  await expect(skip).toHaveCount(0);
  await page.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await undo.click();
  await expect(page.getByRole("alert")).toContainText("This actor changed since placement");
  await skip.press("Enter");
  await expect(skip).toHaveCount(0);
  await expect(undo).toBeFocused();
  expect(await snapshot(page)).toEqual(latest);

  await page.getByRole("button", { name: "Blockout", exact: true }).click();
  await undo.click();
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(page.getByText("Blockout saved", { exact: true })).toBeVisible();
  const saved = (await snapshot(page)).project.scenes[0];
  expect(saved.blockout.terrain ?? []).toEqual([]);
  expect(saved.actors).toEqual(latest.project.scenes[0].actors);
});

test("skips a recovered redo whose actor was moved after the write", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const actor = (await snapshot(page)).project.scenes[0].actors[1];
  const redo = await loseSpriteRedoResponse(page, actions);
  await writeActorFromAnotherClient(page, actions, {
    op: "move-actor",
    actorId: actor.id,
    position: { x: 44, y: 54 },
  });
  const latest = await snapshot(page);
  await page.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await redo.click();
  await expect(page.getByRole("alert")).toContainText(
    "The saved actor changed after the history write",
  );
  await page.getByRole("button", { name: "Skip history entry", exact: true }).click();
  await expect(redo).toBeDisabled();
  await expect(page.getByRole("button", { name: /Courier.*44, 54/ })).toBeVisible();
  expect(await snapshot(page)).toEqual(latest);
});

test("undo and redo treat an inspector move and sprite placement as separate edits", async ({
  page,
  workspace,
}) => {
  const { save: saveSprite } = await previewWillowSprite(page, workspace);
  const initial = (await snapshot(page)).project.scenes[0];
  await saveSprite.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const placed = (await snapshot(page)).project.scenes[0].actors[1];
  await page.getByRole("button", { name: /Courier.*16, 24/ }).click();
  const inspector = page.getByRole("dialog");
  await inspector.getByLabel("X (pixels)").fill("32");
  await save(inspector);

  const actor = page.locator(`.blockout-viewport [data-actor="${placed.id}"]`);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const placedScene = { ...initial, actors: [...initial.actors, placed] };

  await undo.click();
  await expect(page.getByRole("button", { name: /Courier.*16, 24/ })).toBeVisible();
  expect((await snapshot(page)).project.scenes[0]).toEqual(placedScene);
  await undo.click();
  await expect(actor).toHaveCount(0);
  expect((await snapshot(page)).project.scenes[0]).toEqual(initial);

  await redo.click();
  await expect(actor).toHaveCount(1);
  expect((await snapshot(page)).project.scenes[0]).toEqual(placedScene);
  await redo.click();
  await expect(page.getByRole("button", { name: /Courier.*32, 24/ })).toBeVisible();
  expect((await snapshot(page)).project.scenes[0]).toEqual({
    ...initial,
    actors: [...initial.actors, { ...placed, x: 32 }],
  });
});

test("sprite undo preserves an actor moved by another writer after a blockout refresh", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const placed = await snapshot(page);
  const actor = placed.project.scenes[0].actors[1];
  await expect(
    await page.request.post(actions, {
      data: {
        baseRevision: placed.revision,
        action: "artwork",
        artwork: { op: "move-actor", actorId: actor.id, position: { x: 44, y: 54 } },
      },
    }),
  ).toBeOK();
  await saveWillowBlockoutStroke(page);
  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await expect(page.getByRole("button", { name: /Courier.*44, 54/ })).toBeVisible();
  await page.getByRole("button", { name: "Blockout", exact: true }).click();
  const latest = await snapshot(page);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await undo.click();
  await expect(page.getByText("Unsaved blockout", { exact: true })).toBeVisible();
  await undo.click();
  await expect(page.getByRole("alert")).toContainText("This actor changed since placement");
  expect(await snapshot(page)).toEqual(latest);
});

test("reviews latest after a stale sprite save and keeps the preview available to save", async ({
  page,
  workspace,
}) => {
  const { actions, preview, save } = await previewWillowSprite(page, workspace);
  const original = await snapshot(page);
  await expect(
    await page.request.post(actions, {
      data: { baseRevision: original.revision, action: "rename", name: "River Bank" },
    }),
  ).toBeOK();
  const renamed = await snapshot(page);

  await save.click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved");
  await expect(preview).toBeVisible();
  await page.getByRole("button", { name: "Review latest" }).click();
  await expect(
    page.locator(".scene-desk").getByRole("heading", { name: "River Bank" }),
  ).toBeVisible();
  await expect(preview).toBeVisible();
  expect(await snapshot(page)).toEqual(renamed);

  await save.click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const scene = (await snapshot(page)).project.scenes[0];
  const actor = scene.actors[1];
  expect(actor).toMatchObject({ sprite: "starter:courier", x: 16, y: 24 });
  expect(scene).toEqual({
    ...renamed.project.scenes[0],
    actors: [...renamed.project.scenes[0].actors, actor],
  });
});

test("imports a tilesheet and sprite over an unsaved artwork stroke", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
  const blockout = {
    profile: "top-down",
    terrain: [{ kind: "blocked", x: 7, y: 5, width: 3, height: 2 }],
    elements: [{ id: "player-start", kind: "player-spawn", x: 1, y: 2, width: 1, height: 1 }],
  };
  const geometry = await page.request.put(`${endpoint}blockout`, {
    data: { baseRevision: (await snapshot(page)).revision, blockout },
  });
  await expect(geometry).toBeOK();
  await expect(
    await page.request.put(`${endpoint}artwork`, {
      data: {
        baseRevision: (await geometry.json()).revision,
        layers: [{ id: "ground", name: "Ground", tiles: [] }],
      },
    }),
  ).toBeOK();
  await reopenWorld(page);
  const sceneIn = ({ project }) => project.scenes.find(({ id }) => id === "willow-bank");
  const before = await snapshot(page);
  const original = sceneIn(before);
  expect(original.actors.length).toBeGreaterThan(0);
  await openWillowArtwork(page, "floor");
  await stroke(page, 2, 3, 5, 3);
  await page.mouse.up();
  const unsaved = page.getByText("Unsaved artwork", { exact: true });
  await expect(unsaved).toBeVisible();

  const importButton = page.getByRole("button", { name: "Import PNG artwork", exact: true });
  const dialog = page.getByRole("dialog", { name: "Import PNG artwork" });
  const format = dialog.getByLabel("Import format");
  const png = dialog.getByLabel("PNG image");
  const submit = dialog.getByRole("button", { name: "Import", exact: true });
  const sheet = fileURLToPath(new URL("../fixtures/atlas/room.png", import.meta.url));
  const sprite = {
    name: "Test courier.png",
    mimeType: "image/png",
    buffer: await readFile(new URL("../../web/static/starter/courier.png", import.meta.url)),
  };
  await page.setViewportSize({ width: 1024, height: 768 });
  await importButton.press("Enter");
  await expect(format).toBeFocused();
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await format.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(importButton).toBeFocused();
  await importButton.press("Enter");
  await expect(format).toHaveValue("tiles");
  await png.setInputFiles(sprite);
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("complete 8×8 tiles");
  expect(await snapshot(page)).toEqual(before);
  await png.setInputFiles(sheet);
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(importButton).toBeFocused();
  await expect(page.getByText("Imported 4 tiles.", { exact: true })).toBeVisible();
  await expect(unsaved).toBeVisible();
  const afterSheet = await snapshot(page);
  expect(afterSheet.revision).not.toBe(before.revision);
  expect(sceneIn(afterSheet)).toEqual(original);
  const tiles = afterSheet.project.artworkImports.at(-1).assets;
  expect(tiles).toHaveLength(4);
  const importedTile = tiles.find(({ name }) => name === "room (2, 1)");
  expect(importedTile).toMatchObject({ kind: "tile", width: 8, height: 8 });
  expect(importedTile.image).not.toBe(tiles[0].image);
  await expect(artworkTile(page, importedTile.id)).toHaveAccessibleName(
    `Use tile ${importedTile.name} (${importedTile.id})`,
  );

  await importButton.press("Enter");
  await format.selectOption("sprite");
  await png.setInputFiles(sprite);
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Imported 1 sprite.", { exact: true })).toBeVisible();
  await expect(unsaved).toBeVisible();
  const afterSprite = await snapshot(page);
  expect(afterSprite.revision).not.toBe(afterSheet.revision);
  expect(afterSprite.project.artworkImports).toHaveLength(
    afterSheet.project.artworkImports.length + 1,
  );
  expect(sceneIn(afterSprite)).toEqual(original);
  const [importedSprite] = afterSprite.project.artworkImports.at(-1).assets;
  expect(importedSprite).toMatchObject({ kind: "sprite", width: 12, height: 16 });

  await page.setViewportSize({ width: 1440, height: 900 });
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  const canvas = page.getByLabel("Artwork canvas");
  await canvas.press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await expect(unsaved).toBeVisible();
  await canvas.press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await artworkTile(page, importedTile.id).click();
  const swatch = page.locator(".scene-tile-swatch");
  await expect(swatch).toHaveCSS("image-rendering", "pixelated");
  await expect.poll(() => swatch.evaluate((image) => image.naturalWidth)).toBe(8);
  const paintPoint = await tilePoint(page, 4, 6);
  await page.mouse.click(paintPoint.x, paintPoint.y);
  await saveArtwork.click();
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  const spriteChoice = projectSprite(page, importedSprite.id);
  await expect(spriteChoice).toHaveAccessibleName("Test courier");
  await spriteChoice.click();
  const placement = await tilePoint(page, 6, 5);
  await page.mouse.click(placement.x, placement.y);
  await page.getByRole("button", { name: "Save placement", exact: true }).click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const saved = sceneIn(await snapshot(page));
  await page.reload();
  await expect(page.getByRole("button", { name: "Sprites", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const placedImage = page.locator(
    `.scene-desk .world-sprite[data-actor="${saved.actors.at(-1).id}"]`,
  );
  await expect(placedImage).toHaveAttribute(
    "src",
    new URL(
      `api/artwork-assets/sprite/${importedSprite.id.slice("sprite:".length)}`,
      projectURL(page),
    ).pathname,
  );
  expect(
    await placedImage.evaluate(async (image) => {
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }),
  ).toEqual([12, 16]);
  const reopened = sceneIn(await snapshot(page));
  expect(reopened).toEqual(saved);
  expect(reopened.tileLayers).toEqual([
    {
      ...original.tileLayers[0],
      tiles: [{ tile: importedTile.id, x: 4, y: 6, width: 1, height: 1 }],
    },
  ]);
  expect(reopened.blockout).toEqual(original.blockout);
  expect(reopened.actors.slice(0, -1)).toEqual(original.actors);
  expect(reopened.actors.at(-1)).toMatchObject({
    sprite: importedSprite.id,
    x: 48,
    y: 40,
    width: 12,
    height: 16,
  });
  expect(original.actors.map(({ id }) => id)).not.toContain(reopened.actors.at(-1).id);
});

test("imports a GBC Atlas over an unsaved stroke and reopens its placed tile and sprite", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
  const blockout = {
    profile: "top-down",
    terrain: [{ kind: "blocked", x: 7, y: 5, width: 3, height: 2 }],
    elements: [{ id: "player-start", kind: "player-spawn", x: 1, y: 2, width: 1, height: 1 }],
  };
  const geometry = await page.request.put(`${endpoint}blockout`, {
    data: { baseRevision: (await snapshot(page)).revision, blockout },
  });
  await expect(geometry).toBeOK();
  const layer = { id: "ground", name: "Ground", hidden: false, tiles: [] };
  await expect(
    await page.request.put(`${endpoint}artwork`, {
      data: { baseRevision: (await geometry.json()).revision, layers: [layer] },
    }),
  ).toBeOK();
  await reopenWorld(page);
  const before = await snapshot(page);
  const savedScene = ({ project }) => project.scenes.find(({ id }) => id === "willow-bank");
  const original = savedScene(before);
  await openWillowArtwork(page, "floor");
  await stroke(page, 2, 3, 5, 3);
  await page.mouse.up();
  const unsaved = page.getByText("Unsaved artwork", { exact: true });
  await expect(unsaved).toBeVisible();

  const atlasPNG = new URL("../fixtures/atlas/room.png", import.meta.url);
  const atlasManifest = new URL("../fixtures/atlas/room.atlas.json", import.meta.url);
  const expectedManifest = JSON.parse(await readFile(atlasManifest, "utf8"));
  await page.setViewportSize({ width: 1024, height: 768 });
  const openImport = page.getByRole("button", { name: "Import PNG artwork", exact: true });
  await openImport.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Import PNG artwork" });
  const format = dialog.getByLabel("Import format");
  await expect(format).toBeFocused();
  await format.selectOption("gbc-atlas");
  const manifest = dialog.getByLabel("Atlas manifest");
  await expect(manifest).toHaveAttribute("required", "");
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  const png = dialog.getByLabel("PNG image");
  await png.setInputFiles({
    name: "mismatch.png",
    mimeType: "image/png",
    buffer: await readFile(atlasPNG),
  });
  await manifest.setInputFiles(fileURLToPath(atlasManifest));
  const submit = dialog.getByRole("button", { name: "Import", exact: true });
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText(
    "the PNG filename must match the atlas manifest",
  );
  expect(await snapshot(page)).toEqual(before);
  await png.setInputFiles(fileURLToPath(atlasPNG));
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(openImport).toBeFocused();
  await expect(page.getByText("Imported 2 tiles and 1 sprite.", { exact: true })).toBeVisible();
  const imported = await snapshot(page);
  expect(imported.revision).not.toBe(before.revision);
  expect(savedScene(imported)).toEqual(original);
  expect(imported.project.artworkImports).toHaveLength(
    (before.project.artworkImports?.length ?? 0) + 1,
  );
  const pack = imported.project.artworkImports.at(-1);
  expect(pack.gbcAtlas).toEqual(expectedManifest);
  const tile = pack.assets.find(
    ({ region, name }) => region === "checker_floor" && name === "checker floor (1, 1)",
  );
  const sprite = pack.assets.find(({ region }) => region === "courier_frame");
  expect(tile).toMatchObject({ kind: "tile", width: 8, height: 8 });
  expect(sprite).toMatchObject({ kind: "sprite", width: 8, height: 16 });

  await page.setViewportSize({ width: 1440, height: 900 });
  const canvas = page.getByLabel("Artwork canvas");
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  await expect(unsaved).toBeVisible();
  await canvas.press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await expect(unsaved).toBeVisible();
  await canvas.press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await artworkTile(page, tile.id).click();
  const paint = await tilePoint(page, 4, 6);
  await page.mouse.click(paint.x, paint.y);
  await saveArtwork.click();
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();

  const sprites = page.getByRole("button", { name: "Sprites", exact: true });
  await sprites.click();
  await projectSprite(page, sprite.id).click();
  // Keep fit zoom from changing while the sprite toolbar and viewport settle.
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const spriteCanvas = page.getByLabel("Sprite canvas");
  const position = await spriteCanvas.evaluate((node) => {
    const plane = node.parentElement;
    const view = plane.parentElement;
    const tileSize = plane.offsetWidth / 20;
    return { x: 6.5 * tileSize - view.scrollLeft, y: 5.5 * tileSize - view.scrollTop };
  });
  await spriteCanvas.click({ position });
  await expect(page.getByText("Sprite preview at (48, 40) px", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save placement", exact: true }).click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const saved = savedScene(await snapshot(page));

  await reopenWorld(page);
  await openWillowArtwork(page, tile.id);
  await sprites.click();
  await projectSprite(page, sprite.id).click();
  const reloaded = await snapshot(page);
  const reopened = savedScene(reloaded);
  const placed = reopened.actors.at(-1);
  expect(reopened).toEqual(saved);
  expect(reopened.tileLayers).toEqual([
    { ...original.tileLayers[0], tiles: [{ tile: tile.id, x: 4, y: 6, width: 1, height: 1 }] },
  ]);
  expect(reopened.blockout).toEqual(original.blockout);
  expect(reopened.actors.slice(0, -1)).toEqual(original.actors);
  expect(placed).toMatchObject({ sprite: sprite.id, x: 48, y: 40, width: 8, height: 16 });
  expect(reloaded.project.artworkImports.at(-1)).toEqual(pack);
  await page
    .locator(`.scene-desk .world-sprite[data-actor="${placed.id}"]`)
    .evaluate((image) => image.decode());
});

for (const failedStatusCheck of [false, true]) {
  test(`recovers a committed import without reuploading${failedStatusCheck ? " after a failed status check" : ""}`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    const projectUrl = new URL("./api/project", projectURL(page)).href;
    const endpoint = new URL("./api/artwork-assets/import", projectURL(page)).href;
    const artworkUrl = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
    const before = await snapshot(page);
    await expect(
      await page.request.put(artworkUrl, {
        data: {
          baseRevision: before.revision,
          layers: [{ id: "ground", name: "Ground", tiles: [] }],
        },
      }),
    ).toBeOK();
    await reopenWorld(page);
    await openWillowArtwork(page, "floor");
    await stroke(page, 2, 3, 5, 3);
    await page.mouse.up();
    const unsaved = page.getByText("Unsaved artwork", { exact: true });
    await expect(unsaved).toBeVisible();

    const sheet = fileURLToPath(new URL("../fixtures/atlas/room.png", import.meta.url));
    let uploads = 0;
    let assetId;
    page.on("request", (request) => {
      if (request.url() === endpoint && request.method() === "POST") uploads++;
    });
    await page.route(
      endpoint,
      async (route) => {
        const request = route.request();
        // Chromium's intercepted multipart body can omit file bytes. Keep the submitted
        // fields and use the same fixture for the real Go write before dropping the response.
        const data = await new Response(request.postDataBuffer(), {
          headers: { "Content-Type": request.headers()["content-type"] },
        }).formData();
        const png = await readFile(sheet);
        const saved = await page.request.post(endpoint, {
          multipart: {
            baseRevision: data.get("baseRevision"),
            importId: data.get("importId"),
            kind: data.get("kind"),
            png: { name: "room.png", mimeType: "image/png", buffer: png },
          },
        });
        expect(saved.status(), await saved.text()).toBe(201);
        const result = await saved.json();
        assetId = result.project.artworkImports.at(-1).assets[0].id;
        const second = await page.request.post(endpoint, {
          multipart: {
            baseRevision: result.revision,
            kind: "tiles",
            png: { name: "Other sheet.png", mimeType: "image/png", buffer: png },
          },
        });
        expect(second.status()).toBe(201);
        if (failedStatusCheck) {
          await page.route(projectUrl, (check) => check.fulfill({ status: 503 }), { times: 1 });
        }
        await route.abort();
      },
      { times: 1 },
    );

    await page.getByRole("button", { name: "Import PNG artwork", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Import PNG artwork" });
    const submit = dialog.getByRole("button", { name: "Import", exact: true });
    await dialog.getByLabel("PNG image").setInputFiles(sheet);
    await submit.click();
    if (failedStatusCheck) {
      await expect(dialog.getByRole("alert")).toContainText("Try again to check its status");
      await submit.click();
    }
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Imported 4 tiles.", { exact: true })).toBeVisible();
    expect(uploads).toBe(1);
    await expect(artworkTile(page, assetId)).toHaveAccessibleName(
      `Use tile room (1, 1) (${assetId})`,
    );
    const after = await snapshot(page);
    expect(after.project.artworkImports).toHaveLength(
      (before.project.artworkImports?.length ?? 0) + 2,
    );
    await expect(unsaved).toBeVisible();
    const canvas = page.getByLabel("Artwork canvas");
    const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
    await canvas.press("Control+z");
    await expect(saveArtwork).toBeDisabled();
    await canvas.press("Control+Shift+z");
    await expect(unsaved).toBeVisible();
    const writing = page.waitForRequest(
      (request) => request.url() === artworkUrl && request.method() === "PUT",
    );
    await saveArtwork.click();
    expect((await writing).postDataJSON().baseRevision).toBe(after.revision);
    await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
  });
}

test("retries a stale PNG import after another tab saves and preserves the artwork stroke", async ({
  page,
  context,
  workspace,
}) => {
  await openWorld(page, workspace);
  const artworkUrl = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
  const importUrl = new URL("./api/artwork-assets/import", projectURL(page)).href;
  const layer = { id: "ground", name: "Ground", tiles: [] };
  await expect(
    await page.request.put(artworkUrl, {
      data: { baseRevision: (await snapshot(page)).revision, layers: [layer] },
    }),
  ).toBeOK();
  await reopenWorld(page);
  const before = await snapshot(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await openWillowArtwork(page, "floor");
  await stroke(page, 2, 3, 5, 3);
  await page.mouse.up();
  const unsaved = page.getByText("Unsaved artwork", { exact: true });
  await expect(unsaved).toBeVisible();

  await other.getByRole("button", { name: "Open scene", exact: true }).click();
  await saveWillowBlockoutStroke(other);
  const external = await snapshot(other);
  expect(external.revision).not.toBe(before.revision);
  expect(external.project.scenes[0].blockout).not.toEqual(before.project.scenes[0].blockout);

  await page.getByRole("button", { name: "Import PNG artwork", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Import PNG artwork" });
  const submit = dialog.getByRole("button", { name: "Import", exact: true });
  await dialog
    .getByLabel("PNG image")
    .setInputFiles(fileURLToPath(new URL("../fixtures/atlas/room.png", import.meta.url)));
  const rejected = page.waitForResponse((response) => response.url() === importUrl);
  await submit.click();
  expect((await rejected).status()).toBe(409);
  await expect(dialog.getByRole("alert")).toContainText("The project changed on disk");
  expect(await snapshot(page)).toEqual(external);

  const retried = page.waitForResponse((response) => response.url() === importUrl);
  await submit.click();
  const response = await retried;
  expect(response.status()).toBe(201);
  const committed = await response.json();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Imported 4 tiles.", { exact: true })).toBeVisible();
  expect(committed.project.artworkImports).toHaveLength(
    (external.project.artworkImports?.length ?? 0) + 1,
  );
  expect(committed.project.scenes).toEqual(external.project.scenes);
  const [tile] = committed.project.artworkImports.at(-1).assets;
  await artworkTile(page, tile.id).click();
  await expect(unsaved).toBeVisible();

  const canvas = page.getByLabel("Artwork canvas");
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  await canvas.press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await expect(unsaved).toBeVisible();
  const writing = page.waitForRequest(
    (request) => request.url() === artworkUrl && request.method() === "PUT",
  );
  await saveArtwork.click();
  expect((await writing).postDataJSON().baseRevision).toBe(committed.revision);
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
  expect((await snapshot(page)).project.scenes[0]).toEqual({
    ...external.project.scenes[0],
    tileLayers: [
      {
        ...external.project.scenes[0].tileLayers[0],
        tiles: [{ tile: "floor", x: 2, y: 3, width: 4, height: 1 }],
      },
    ],
  });
});

test("exports the last saved workbench scene to a Tiled ZIP and keeps the current draft", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const sceneId = "willow-bank";
  const endpoint = new URL(`./api/project/scenes/${sceneId}/`, projectURL(page)).href;
  const blockout = {
    profile: "top-down",
    terrain: [{ kind: "blocked", x: 7, y: 5, width: 3, height: 2 }],
    elements: [{ id: "player-start", kind: "player-spawn", x: 1, y: 2, width: 1, height: 1 }],
  };
  await expect(
    await page.request.put(`${endpoint}blockout`, {
      data: { baseRevision: (await snapshot(page)).revision, blockout },
    }),
  ).toBeOK();
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const artwork = page.getByRole("button", { name: "Artwork", exact: true });
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  async function clickTile(x, y) {
    const point = await tilePoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  }
  await artwork.click();
  await page.getByRole("button", { name: "Add artwork layer", exact: true }).click();
  await artworkTile(page, "floor").click();
  await clickTile(2, 3);
  await saveArtwork.click();
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await projectSprite(page, "starter:courier").click();
  await clickTile(6, 5);
  await page.getByRole("button", { name: "Save placement", exact: true }).click();
  await expect(page.getByText("Sprite edits saved", { exact: true })).toBeVisible();
  const saved = await snapshot(page);
  const scene = saved.project.scenes.find(({ id }) => id === sceneId);
  const [layer] = scene.tileLayers;
  const actor = scene.actors.find(({ sprite }) => sprite === "starter:courier");
  expect(layer.tiles).toEqual([{ tile: "floor", x: 2, y: 3, width: 1, height: 1 }]);
  expect(actor).toMatchObject({ x: 48, y: 40, width: 12, height: 16 });

  await artwork.click();
  await artworkTile(page, "rug").click();
  await clickTile(4, 3);
  const unsaved = page.getByText("Unsaved artwork", { exact: true });
  await expect(unsaved).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 768 });
  await sceneCommands(page).getByRole("button", { name: "Scene actions", exact: true }).click();
  const exportButton = page.getByRole("button", { name: "Export to Tiled", exact: true });
  await expect(exportButton).toHaveAccessibleDescription("Exports the last saved scene");
  await expect(exportButton).toBeVisible();
  expect(
    await exportButton.evaluate((button) => {
      const { right, left } = button.getBoundingClientRect();
      const pane = button.closest(".scene-desk").getBoundingClientRect();
      return left >= pane.left && right <= pane.right;
    }),
  ).toBe(true);

  const sceneURL = page.url();
  await page.route(
    `${endpoint}tiled`,
    (route) => route.fulfill({ status: 503, body: "Export temporarily unavailable." }),
    { times: 1 },
  );
  await exportButton.press("Enter");
  await expect(page.getByRole("alert")).toHaveText(
    "Could not export to Tiled. Export temporarily unavailable.",
  );
  await expect(exportButton).toBeFocused();
  await expect(unsaved).toBeVisible();
  await expect(page).toHaveURL(sceneURL);

  const downloading = page.waitForEvent("download");
  await exportButton.press("Enter");
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("willow-bank-tiled.zip");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(exportButton).toBeHidden();
  await expect(sceneCommands(page).getByRole("button", { name: "Scene actions" })).toBeFocused();
  const archive = unzipSync(await readFile(await download.path()));
  const readEntry = (path) => {
    expect(archive[path], `${path} should exist in the export`).toBeDefined();
    return Buffer.from(archive[path]);
  };
  const readJSON = (path) => JSON.parse(readEntry(path).toString("utf8"));
  const checkImage = (path) => {
    expect(readEntry(path).subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  };
  const property = (record, name) => record.properties?.find((item) => item.name === name)?.value;
  const map = readJSON("willow-bank.tmj");
  expect(map).toMatchObject({ type: "map", width: 20, height: 14, tilewidth: 8, tileheight: 8 });
  expect(property(map, "cartquiltSceneId")).toBe(sceneId);
  expect(property(map, "cartquiltRevision")).toBe(saved.revision);
  const assetsByGid = new Map();
  expect(map.tilesets).toHaveLength(1);
  for (const { firstgid, source } of map.tilesets) {
    const tileset = readJSON(source);
    expect(tileset.type).toBe("tileset");
    for (const asset of tileset.tiles) {
      checkImage(posix.join(posix.dirname(source), asset.image));
      assetsByGid.set(firstgid + asset.id, property(asset, "cartquiltAssetId"));
    }
  }
  for (const layer of map.layers.filter(({ type }) => type === "imagelayer"))
    checkImage(layer.image);

  const painted = map.layers.find((item) => property(item, "cartquiltLayerId") === layer.id);
  expect(painted).toMatchObject({ name: "Artwork", type: "tilelayer", width: 20, height: 14 });
  expect(assetsByGid.get(painted.data[3 * map.width + 2])).toBe("floor");
  expect(painted.data.filter(Boolean)).toHaveLength(1);
  expect(painted.data[3 * map.width + 4]).toBe(0);
  const geometry = map.layers.find(({ name }) => name === "Blockout");
  expect(geometry.objects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: "terrain",
        name: "blocked",
        x: 56,
        y: 40,
        width: 24,
        height: 16,
      }),
      expect.objectContaining({ type: "blockout", x: 8, y: 16, width: 8, height: 8 }),
    ]),
  );
  expect(
    property(
      geometry.objects.find(({ type }) => type === "blockout"),
      "cartquiltId",
    ),
  ).toBe("player-start");
  const actors = map.layers.find(({ name }) => name === "Actors");
  const exportedActor = actors.objects.find((item) => property(item, "cartquiltId") === actor.id);
  expect(exportedActor).toMatchObject({ type: "actor", x: 48, y: 40, width: 12, height: 16 });
  expect(assetsByGid.get(exportedActor.gid)).toBe("starter:courier");
  expect(actors.objects.map((item) => property(item, "cartquiltId"))).toEqual(
    scene.actors.map(({ id }) => id),
  );

  await expect(page).toHaveURL(sceneURL);
  await expect(unsaved).toBeVisible();
  expect(await snapshot(page)).toEqual(saved);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(saveArtwork).toBeDisabled();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(unsaved).toBeVisible();
  await saveArtwork.click();
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
  const updated = (await snapshot(page)).project.scenes.find(({ id }) => id === sceneId);
  expect(updated.tileLayers).toEqual([
    { ...layer, tiles: [...layer.tiles, { tile: "rug", x: 4, y: 3, width: 1, height: 1 }] },
  ]);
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
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  const canvas = page.getByLabel("Artwork canvas");
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  const sample = page.getByRole("button", { name: "Eyedropper", exact: true });
  const erase = page.getByRole("button", { name: "Eraser", exact: true });
  const brush = page.getByRole("button", { name: "Brush", exact: true });
  const clickCell = async (x) => {
    const point = await tilePoint(page, x, 3);
    await page.mouse.click(point.x, point.y);
  };
  const brushPixel = () =>
    page.locator(".scene-tile-swatch").evaluate(async (image) => {
      await image.decode();
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.drawImage(image, 0, 0);
      return Array.from(ctx.getImageData(4, 4, 1, 1).data);
    });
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
  const floor = await brushPixel();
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
  const wall = await brushPixel();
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
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();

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
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  const tool = page.getByRole("button", { name: "Move", exact: true });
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
  await stroke(page, 2, 3, 3, 3);
  await page.mouse.up();
  await expect(undo).toBeDisabled();

  await page.getByRole("button", { name: "World map", exact: true }).click();
  await openWillowArtwork(page, "wall");
  await tool.click();

  await stroke(page, 2, 3, 4, 3);
  await page.mouse.up();
  await expect(page.getByRole("alert")).toContainText("overlaps another tile region on this layer");
  await expect.poll(readRow).toEqual(before);
  await expect(undo).toBeDisabled();
  await expect(saveArtwork).toBeDisabled();

  await stroke(page, 2, 3, 3, 3);
  await expect.poll(readRow).toEqual(moved);
  await expect(undo).toBeDisabled();
  await page.mouse.up();
  await expect(undo).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await canvas.press("Control+z");
  await expect.poll(readRow).toEqual(before);
  await expect(undo).toBeDisabled();
  await expect(saveArtwork).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await expect.poll(readRow).toEqual(moved);
  expect(await snapshot(page)).toEqual(starting);
  await saveArtwork.click();
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();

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
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();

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

async function seedArtworkLayerControls(page, workspace, layers) {
  await openWorld(page, workspace);
  const starting = await snapshot(page);
  const endpoint = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
  const terrain = await page.request.put(`${endpoint}blockout`, {
    data: {
      baseRevision: starting.revision,
      blockout: {
        profile: "top-down",
        terrain: [{ kind: "blocked", x: 2, y: 2, width: 1, height: 1 }],
        elements: [],
      },
    },
  });
  await expect(terrain).toBeOK();
  await expect(
    await page.request.put(`${endpoint}artwork`, {
      data: { baseRevision: (await terrain.json()).revision, layers },
    }),
  ).toBeOK();
  await reopenWorld(page);
  await openWillowArtwork(page, "wall");
  await setSceneReference(page, "Blockout", false);
  return snapshot(page);
}

function artworkLayerPixel(page) {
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

function starterLayerPixel(page, tile) {
  return page.evaluate(async (id) => {
    const image = new Image();
    image.src = `/starter/${id}.png`;
    await image.decode();
    const context = document.createElement("canvas").getContext("2d");
    context.drawImage(image, 0, 0);
    return Array.from(context.getImageData(4, 4, 1, 1).data);
  }, tile);
}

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
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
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
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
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
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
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
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
  expect((await snapshot(page)).project.scenes[0].tileLayers ?? []).toEqual([]);
  await undo.click();
  await expect(pick).toHaveAttribute("data-layer-id", ground.id);
  await expect.poll(() => artworkLayerPixel(page)).toEqual(wall);
});

test("saves undo of a deleted layer with a missing PNG without accepting new missing cells", async ({
  page,
  workspace,
}) => {
  const ground = {
    id: "ground",
    name: "Ground",
    tiles: [{ tile: "wall", x: 2, y: 2, width: 1, height: 1 }],
  };
  const missingCell = { tile: "tile:missing.png", x: 2, y: 2, width: 1, height: 1 };
  const decor = { id: "decor", name: "Decor", hidden: true, tiles: [missingCell] };
  // Older projects can retain a tile reference after its PNG disappears.
  const starting = await seedArtworkLayerControls(page, workspace, [ground, decor]);
  const original = starting.project.scenes[0];
  const pick = activeArtworkLayer(page);
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  const savedStatus = page.getByText("Artwork saved", { exact: true });

  await selectArtworkLayer(page, decor.id);
  await artworkLayerMenu(page, decor.id).press("Enter");
  await artworkLayerRow(page, decor.id)
    .getByRole("button", { name: "Delete layer", exact: true })
    .click();
  await confirmAction(page, "Delete layer");
  await saveArtwork.click();
  await expect(savedStatus).toBeVisible();
  const deleted = await snapshot(page);
  expect(deleted.project.scenes[0]).toEqual({ ...original, tileLayers: [ground] });

  // The deleted layer only authorizes the saved cell, even if a request expands its region.
  const rejected = await page.request.put(
    new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href,
    {
      data: {
        baseRevision: deleted.revision,
        advanceRevision: true,
        layers: [ground, { ...decor, tiles: [{ ...missingCell, width: 2 }] }],
      },
    },
  );
  expect(rejected.status()).toBe(400);
  expect(await rejected.text()).toContain("the artwork file is unavailable");
  expect(await snapshot(page)).toEqual(deleted);

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(pick).toHaveAttribute("data-layer-id", decor.id);
  await expect(artworkLayerRow(page, decor.id)).toHaveAttribute("data-hidden", "true");
  await saveArtwork.click();
  await expect(savedStatus).toBeVisible();
  await reopenWorld(page);
  await openWillowArtwork(page, "wall");
  await expect(artworkLayerRow(page, decor.id)).toHaveAttribute("data-hidden", "true");
  expect((await snapshot(page)).project.scenes).toEqual(starting.project.scenes);
});

function artworkTile(page, id) {
  return page.getByRole("group", { name: "Tile palette" }).locator(`button[data-tile-id="${id}"]`);
}

function artworkStack(page) {
  return page.getByRole("region", { name: "Layers", exact: true });
}

function artworkLayerRow(page, id) {
  return artworkStack(page).locator(`[data-layer-id="${id}"]`);
}

function activeArtworkLayer(page) {
  return artworkStack(page).locator(
    '[data-layer-id]:has(.artwork-layer-select[aria-pressed="true"])',
  );
}

function selectArtworkLayer(page, id) {
  return artworkLayerRow(page, id)
    .getByRole("button", { name: /^Select layer / })
    .click();
}

function artworkLayerMenu(page, id) {
  return artworkLayerRow(page, id).getByLabel(/^Actions for /);
}

async function openWillowArtwork(page, tile) {
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await artworkTile(page, tile).click();
  await artworkTile(page, tile)
    .locator("img")
    .evaluate((image) => image.decode());
}

test("rejects new cells for a removed tile and retains the existing references", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const tiles = join(workspace.folder, "threadvale", "assets", "tiles");
  await mkdir(tiles, { recursive: true });
  const path = join(tiles, "mosaic.png");
  await cp(fileURLToPath(new URL("../../web/static/starter/floor.png", import.meta.url)), path);

  const endpoint = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
  const oldTile = { tile: "tile:mosaic.png", x: 2, y: 3, width: 1, height: 1 };
  const layer = { id: "ground", name: "Ground", tiles: [oldTile] };
  await expect(
    await page.request.put(endpoint, {
      data: { baseRevision: (await snapshot(page)).revision, layers: [layer] },
    }),
  ).toBeOK();
  const before = await snapshot(page);
  await reopenWorld(page);
  await openWillowArtwork(page, oldTile.tile);
  await rm(path);

  await stroke(page, 3, 3, 5, 3);
  await page.mouse.up();
  const saveArtwork = page.getByRole("button", { name: "Save artwork" });
  await saveArtwork.click();
  await expect(page.getByRole("alert")).toContainText("the artwork file is unavailable");
  await expect(page.getByText("Unsaved artwork", { exact: true })).toBeVisible();
  await expect(saveArtwork).toBeEnabled();
  expect(await snapshot(page)).toEqual(before);

  await page.getByLabel("Artwork canvas").press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await artworkTile(page, "wall").click();
  await stroke(page, 3, 3, 5, 3);
  await page.mouse.up();
  await saveArtwork.click();
  await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
  expect((await snapshot(page)).project.scenes[0].tileLayers).toEqual([
    { ...layer, tiles: [oldTile, { tile: "wall", x: 3, y: 3, width: 3, height: 1 }] },
  ]);
});

for (const originalArrivesFirst of [false, true]) {
  test(`saves corrected artwork after a rejected retry when the delayed write ${originalArrivesFirst ? "wins the race" : "arrives after the save"}`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    const tiles = join(workspace.folder, "threadvale", "assets", "tiles");
    await mkdir(tiles, { recursive: true });
    const path = join(tiles, "mosaic.png");
    const source = fileURLToPath(new URL("../../web/static/starter/floor.png", import.meta.url));
    await cp(source, path);

    const endpoint = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
    const layer = { id: "ground", name: "Ground", tiles: [] };
    await expect(
      await page.request.put(endpoint, {
        data: { baseRevision: (await snapshot(page)).revision, layers: [layer] },
      }),
    ).toBeOK();
    const before = await snapshot(page);
    await reopenWorld(page);
    await openWillowArtwork(page, "tile:mosaic.png");
    await stroke(page, 3, 3, 5, 3);
    await page.mouse.up();

    let delayed;
    await page.route(
      endpoint,
      async (route) => {
        delayed = route.request().postDataJSON();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    const saveArtwork = page.getByRole("button", { name: "Save artwork" });
    await saveArtwork.click();
    await expect(page.getByRole("alert")).toContainText("Could not save artwork");
    expect(delayed.baseRevision).toBe(before.revision);
    expect(await snapshot(page)).toEqual(before);

    await rm(path);
    await page.getByLabel("Artwork canvas").press("Control+z");
    await expect(page.getByText("Save outcome unconfirmed")).toBeVisible();
    await artworkTile(page, "wall").click();
    await stroke(page, 3, 3, 5, 3);
    await page.mouse.up();

    if (originalArrivesFirst) {
      await page.route(endpoint, async (route) => {
        const submission = route.request().postDataJSON();
        if (submission.layers[0].tiles[0].tile !== "wall") {
          await route.fallback();
          return;
        }
        // The old request becomes valid again and wins before the corrected request arrives.
        await cp(source, path);
        await expect(await page.request.put(endpoint, { data: delayed })).toBeOK();
        await route.abort("connectionreset");
      });
    }

    const rejected = page.waitForResponse(
      (response) => response.url() === endpoint && response.status() === 400,
    );
    await saveArtwork.click();
    expect(await (await rejected).text()).toContain("the artwork file is unavailable");
    if (originalArrivesFirst) {
      await expect(page.getByRole("alert")).toContainText("Could not save artwork");
      expect((await snapshot(page)).project.scenes[0].tileLayers).toEqual([
        { ...layer, tiles: [{ tile: "tile:mosaic.png", x: 3, y: 3, width: 3, height: 1 }] },
      ]);
      await page.unroute(endpoint);
      await saveArtwork.click();
    }
    await expect(page.getByText("Artwork saved", { exact: true })).toBeVisible();
    const saved = await snapshot(page);
    expect(saved.revision).not.toBe(before.revision);
    expect(saved.project.scenes[0].tileLayers).toEqual([
      { ...layer, tiles: [{ tile: "wall", x: 3, y: 3, width: 3, height: 1 }] },
    ]);

    if (!originalArrivesFirst) await cp(source, path);
    const late = await page.request.put(endpoint, { data: delayed });
    expect(late.status()).toBe(409);
    expect(late.headers()["cartquilt-conflict"]).toBe("stale-revision");
    expect(await snapshot(page)).toEqual(saved);
  });
}

test("shows saved and draft artwork separately after a conflict without writing either", async ({
  page,
  context,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
  const layer = { id: "ground", name: "Ground", tiles: [] };
  await expect(
    await page.request.put(endpoint, {
      data: { baseRevision: (await snapshot(page)).revision, layers: [layer] },
    }),
  ).toBeOK();
  await reopenWorld(page);
  const other = await context.newPage();
  await other.goto(page.url());

  await openWillowArtwork(page, "floor");
  await stroke(page, 2, 3, 4, 3);
  await page.mouse.up();
  await openWillowArtwork(other, "wall");
  await stroke(other, 6, 3, 8, 3);
  await other.mouse.up();
  await other.getByRole("button", { name: "Save artwork" }).click();
  await expect(other.getByText("Artwork saved", { exact: true })).toBeVisible();
  const external = await snapshot(other);

  const saveArtwork = page.getByRole("button", { name: "Save artwork" });
  await saveArtwork.click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved this artwork.");
  const compare = page.getByText("Review latest artwork", { exact: true });
  await compare.focus();
  await expect(compare).toBeFocused();
  await compare.press("Enter");
  const latest = page.locator("figure").filter({ hasText: "Latest saved artwork" });
  const draft = page.locator("figure").filter({ hasText: "Your artwork draft" });
  await expect(latest.locator("[data-tile=wall]")).toHaveAttribute("style", /left: 30%/);
  await expect(draft.locator("[data-tile=floor]")).toHaveAttribute("style", /left: 10%/);
  await expect(latest.locator("[data-tile=floor]")).toHaveCount(0);
  await expect(draft.locator("[data-tile=wall]")).toHaveCount(0);
  await expect(latest.getByRole("listitem")).toHaveText("Ground");
  await expect(draft.getByRole("listitem")).toHaveText("Ground");
  await expect(page.getByText("Unsaved artwork", { exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(external);
});

test("isolates a conflicted lower artwork layer in both previews under an opaque upper layer", async ({
  page,
  context,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
  const layer = { id: "ground", name: "Ground", tiles: [] };
  const cover = {
    id: "cover",
    name: "Cover",
    tiles: [{ tile: "floor", x: 2, y: 3, width: 3, height: 1 }],
  };
  await expect(
    await page.request.put(endpoint, {
      data: { baseRevision: (await snapshot(page)).revision, layers: [layer, cover] },
    }),
  ).toBeOK();
  const opaque = await page.evaluate(async () => {
    const tile = new Image();
    tile.src = "/starter/floor.png";
    await tile.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(tile, 0, 0);
    return ctx
      .getImageData(0, 0, 8, 8)
      .data.every((value, index) => index % 4 !== 3 || value === 255);
  });
  expect(opaque).toBe(true);

  await reopenWorld(page);
  const other = await context.newPage();
  await other.goto(page.url());
  for (const [tab, tile] of [
    [page, "rug"],
    [other, "wall"],
  ]) {
    await openWillowArtwork(tab, tile);
    await selectArtworkLayer(tab, "ground");
    await stroke(tab, 2, 3, 4, 3);
    await tab.mouse.up();
  }
  await other.getByRole("button", { name: "Save artwork" }).click();
  await expect(other.getByText("Artwork saved", { exact: true })).toBeVisible();
  const external = await snapshot(other);

  await page.getByRole("button", { name: "Save artwork" }).click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved this artwork.");
  await page.getByText("Review latest artwork", { exact: true }).press("Enter");
  const latest = page.locator("figure").filter({ hasText: "Latest saved artwork" });
  const draft = page.locator("figure").filter({ hasText: "Your artwork draft" });
  const selector = page.getByRole("combobox", { name: "Compare artwork layer" });
  await expect(selector).toHaveValue("");
  await expect(latest.locator("[data-tile=floor]")).toBeVisible();
  await expect(draft.locator("[data-tile=floor]")).toBeVisible();

  await selector.selectOption("ground");
  await expect(latest.locator("[data-tile=floor]")).toHaveCount(0);
  await expect(draft.locator("[data-tile=floor]")).toHaveCount(0);
  await expect(latest.locator("[data-tile=wall]")).toBeVisible();
  await expect(draft.locator("[data-tile=rug]")).toBeVisible();
  await expect(latest.getByRole("listitem")).toHaveText("Ground");
  await expect(draft.getByRole("listitem")).toHaveText("Ground");

  await selector.selectOption("cover");
  await expect(latest.locator("[data-tile=floor]")).toBeVisible();
  await expect(draft.locator("[data-tile=floor]")).toBeVisible();
  await expect(latest.locator("[data-tile=wall]")).toHaveCount(0);
  await expect(draft.locator("[data-tile=rug]")).toHaveCount(0);
  await expect(page.getByText("Unsaved artwork", { exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(external);
});

test("keeps artwork comparison inside the scene pane at 1024 px with duplicate layer names", async ({
  page,
  context,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
  const ground = "layer-2b159fc9-65a4-45f4-bbe7-9a59daa03d6b";
  const upper = "layer-2d80daca-5912-4df2-babf-d3c6778cd733";
  const layers = [ground, upper].map((id) => ({ id, name: "Artwork", tiles: [] }));
  await expect(
    await page.request.put(endpoint, {
      data: { baseRevision: (await snapshot(page)).revision, layers },
    }),
  ).toBeOK();

  await reopenWorld(page);
  const other = await context.newPage();
  await other.goto(page.url());
  for (const [tab, tile] of [
    [page, "rug"],
    [other, "wall"],
  ]) {
    await openWillowArtwork(tab, tile);
    await selectArtworkLayer(tab, ground);
    await stroke(tab, 2, 3, 4, 3);
    await tab.mouse.up();
  }
  await other.getByRole("button", { name: "Save artwork" }).click();
  await expect(other.getByText("Artwork saved", { exact: true })).toBeVisible();
  const external = await snapshot(other);
  await page.getByRole("button", { name: "Save artwork" }).click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved this artwork.");

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByText("Review latest artwork", { exact: true }).press("Enter");
  const selector = page.getByRole("combobox", { name: "Compare artwork layer" });
  await expect(
    selector.getByRole("option", { name: `Artwork (${ground})`, exact: true }),
  ).toHaveCount(1);
  await expect(
    selector.getByRole("option", { name: `Artwork (${upper})`, exact: true }),
  ).toHaveCount(1);
  await selector.selectOption(ground);
  await expect(
    page.locator("figure").filter({ hasText: "Latest saved artwork" }).locator("[data-tile=wall]"),
  ).toBeVisible();
  await expect(
    page.locator("figure").filter({ hasText: "Your artwork draft" }).locator("[data-tile=rug]"),
  ).toBeVisible();

  const bounds = await page.locator(".world-center").evaluate((pane) => {
    const { left, right } = pane.getBoundingClientRect();
    return [
      ...pane.querySelectorAll(
        ".scene-comparison, .scene-comparison-controls, #compare-artwork-layer, .scene-comparison figure",
      ),
    ].map((node) => {
      const rect = node.getBoundingClientRect();
      return {
        node: node.id || node.className || node.tagName,
        fits: rect.left >= left && rect.right <= right,
      };
    });
  });
  expect(bounds).toHaveLength(5);
  for (const { node, fits } of bounds)
    expect(fits, `${node} should fit inside the scene pane`).toBe(true);
  expect(await snapshot(page)).toEqual(external);
});

test("plays an unsaved Sluice Walk wall, returns to the same editing context, and undoes it", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(
    page,
    workspace,
    ({ scenes: [scene] }) => {
      scene.tileLayers = [
        {
          id: "ground",
          name: "Ground",
          tiles: [{ tile: "floor", x: 1, y: 7, width: 3, height: 3 }],
        },
      ];
      scene.actors = [
        {
          id: "crate",
          name: "Crate",
          sprite: "starter:courier",
          x: 40,
          y: 64,
          width: 8,
          height: 8,
          footprint: { x: 0, y: 0, width: 8, height: 8 },
        },
      ];
    },
    "lockkeepers-crossing",
  );
  const before = await snapshot(page);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const editorURL = page.url();
  const play = sceneCommands(page).getByRole("button", { name: "Play", exact: true });
  const dialog = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  const player = dialog.getByRole("img", { name: "Player" });
  const view = page.locator(".blockout-viewport");
  const playView = dialog.getByRole("region", { name: "Playtest view" });
  const zoom = page.getByRole("group", { name: "Scene view controls" }).locator(".zoom-level");
  const camera = () => view.evaluate((node) => [node.scrollLeft, node.scrollTop]);
  const collision = page.getByLabel("Cell collision");
  const tool = page.locator(".scene-blockout-action");
  const undo = sceneCommands(page).getByRole("button", { name: "Undo", exact: true });
  const pause = dialog.getByRole("button", { name: "Start (Pause)", exact: true });
  const resume = dialog.getByRole("button", { name: "Start (Resume)", exact: true });
  const restart = dialog.getByRole("button", { name: "Restart", exact: true });
  const exit = dialog.getByRole("button", { name: "Return to editor", exact: true });
  const inspect = async (x, y) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.move(point.x, point.y);
    return point;
  };
  const moveRightTo = async (x, key) => {
    await page.keyboard.down(key);
    await expect(player).toHaveCSS("--player-x", String(x));
    // Wait for more simulation frames at the edge.
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          let frames = 6;
          function next() {
            if (--frames === 0) resolve();
            else requestAnimationFrame(next);
          }
          requestAnimationFrame(next);
        }),
    );
    await page.keyboard.up(key);
    await expect(player).toHaveCSS("--player-x", String(x));
  };

  await page.getByRole("button", { name: "Collision overlay", exact: true }).click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const viewportBounds = await view.boundingBox();
  const panStart = { x: viewportBounds.x + 200, y: viewportBounds.y + 200 };
  await page.mouse.move(panStart.x, panStart.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(panStart.x - 45, panStart.y - 64, { steps: 3 });
  await page.mouse.up({ button: "middle" });
  const cameraBefore = await camera();
  expect(cameraBefore[0]).toBeGreaterThan(0);
  expect(cameraBefore[1]).toBeGreaterThan(0);
  const scale = await zoom.textContent();
  await stroke(page, 4, 7, 4, 9);
  await page.mouse.up();
  await inspect(4, 8);
  await expect(collision).toContainText("Tile 4, 8 · Blocked · Terrain");
  await expect(undo).toBeEnabled();

  await play.press("Enter");
  await expect(playView).toBeFocused();
  await expect(player).toHaveCSS("--player-x", "16");
  await expect(player).toHaveCSS("--player-y", "64");
  await expect(dialog.locator('[data-tile="floor"]')).toHaveCSS("image-rendering", "pixelated");
  await expect(dialog.locator('[data-actor="crate"]')).toHaveCSS("image-rendering", "pixelated");
  await moveRightTo(24, "ArrowRight");
  await pause.press("Enter");
  await expect(resume).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(player).toHaveCSS("--player-y", "64");
  await resume.press("Enter");
  await page.keyboard.press("s");
  await expect(player).toHaveCSS("--player-y", "65");
  await restart.press("Enter");
  await expect(playView).toBeFocused();
  await expect(player).toHaveCSS("--player-x", "16");
  await expect(player).toHaveCSS("--player-y", "64");
  await moveRightTo(24, "d");
  expect(await snapshot(page)).toEqual(before);

  await exit.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(play).toBeFocused();
  await expect(page).toHaveURL(editorURL);
  await expect(page.getByRole("button", { name: "Blockout", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(zoom).toHaveText(scale);
  expect(await camera()).toEqual(cameraBefore);
  await expect(tool).toHaveText("Paint · Blocked / solid ground");
  await page.keyboard.press("Control+z");
  await expect(undo).toBeDisabled();
  for (const y of [7, 8, 9]) {
    await inspect(4, y);
    await expect(collision).toContainText(`Tile 4, ${y} · Open`);
  }

  await sceneCommands(page).getByRole("button", { name: "Redo", exact: true }).click();
  await page.getByLabel("Brush action", { exact: true }).selectOption({ label: "Force open" });
  const point = await inspect(4, 8);
  await page.mouse.click(point.x, point.y);
  await expect(collision).toContainText("Open · Override · Force open Underlying · Terrain");
  await inspect(5, 8);
  await expect(collision).toContainText("Blocked Actor · Crate");

  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await artworkTile(page, "rug").click();
  const rug = await tilePoint(page, 2, 10);
  await page.mouse.click(rug.x, rug.y);
  await expect(page.getByText("Unsaved artwork", { exact: true })).toBeVisible();
  await play.press("Enter");
  await expect(dialog.locator('[data-tile="rug"]')).toBeVisible();
  await moveRightTo(32, "ArrowRight");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(play).toBeFocused();
  await expect(page.getByRole("button", { name: "Artwork", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await projectSprite(page, "starter:courier").click();
  const staged = await tilePoint(page, 3, 8);
  await page.mouse.click(staged.x, staged.y);
  const savePlacement = sceneCommands(page).getByRole("button", { name: "Save placement" });
  await expect(savePlacement).toBeEnabled();
  await play.click();
  await expect(dialog.locator("[data-actor]")).toHaveCount(1);
  await moveRightTo(32, "ArrowRight");
  await exit.click();
  await expect(play).toBeFocused();
  await expect(savePlacement).toBeEnabled();
  await expect(page.getByText("Sprite preview at (24, 64) px")).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
});

test.describe("touch playtest", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("plays and returns from Sluice Walk at the minimum Scene size", async ({
    page,
    workspace,
  }) => {
    await mockStandardGamepad(page);
    await openWorld(page, workspace, undefined, "lockkeepers-crossing");
    const before = await snapshot(page);
    await page.getByRole("button", { name: "Open scene", exact: true }).tap();
    const play = sceneCommands(page).getByRole("button", { name: "Play", exact: true });
    const dialog = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
    const player = dialog.getByRole("img", { name: "Player" });
    const exit = dialog.getByRole("button", { name: "Return to editor", exact: true });
    const point = await tilePoint(page, 4, 8);
    await page.touchscreen.tap(point.x, point.y);
    await play.tap();
    await expect(player).toHaveCSS("--player-x", "16");
    await expectGbcControlsToFit(dialog, false);
    const controls = dialog.getByRole("button", { name: "Keyboard shortcuts", exact: true });
    await controls.tap();
    const help = dialog.getByRole("region", { name: "Keyboard shortcuts" });
    await expect(help.locator("dd").first().locator("kbd")).toHaveText([
      "↑",
      "↓",
      "←",
      "→",
      "W",
      "S",
      "A",
      "D",
    ]);
    await expect(help.getByText("Jump", { exact: true })).toHaveCount(0);
    await controls.tap();
    await expect(help).toBeHidden();
    const move = await dialog.getByRole("button", { name: "Move right" }).boundingBox();
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: move.x + move.width / 2, y: move.y + move.height / 2 }],
    });
    await expect(player).toHaveCSS("--player-x", "24");
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await client.detach();
    await dialog.getByRole("button", { name: "Start (Pause)", exact: true }).tap();
    await expect(dialog.getByRole("button", { name: "Start (Resume)", exact: true })).toBeVisible();
    const restart = dialog.getByRole("button", { name: "Restart", exact: true });
    for (const [direction, axis, sign, origin] of [
      ["left", "x", -1, 16],
      ["right", "x", 1, 16],
      ["up", "y", -1, 64],
      ["down", "y", 1, 64],
    ]) {
      await restart.tap();
      await dialog.getByRole("button", { name: `Move ${direction}`, exact: true }).tap();
      await expect
        .poll(async () => sign * ((await playtestPosition(player, axis)) - origin))
        .toBeGreaterThan(0);
      const perpendicular = axis === "x" ? "y" : "x";
      await expect(player).toHaveCSS(`--player-${perpendicular}`, axis === "x" ? "64" : "16");
      expect(await playtestPositionsAcrossFrames(player, axis)).toHaveLength(1);
    }
    await exit.tap();
    await expect(dialog).toBeHidden();
    await expect(play).toBeFocused();
    await sceneCommands(page).getByRole("button", { name: "Undo", exact: true }).tap();
    await expect(
      sceneCommands(page).getByRole("button", { name: "Redo", exact: true }),
    ).toBeEnabled();
    expect(await snapshot(page)).toEqual(before);
  });
});

test("offers Blockout recovery when a top-down scene lacks a spawn", async ({
  page,
  workspace,
}) => {
  await openWorld(
    page,
    workspace,
    ({ scenes: [scene] }) => {
      scene.blockout.elements = [];
    },
    "lockkeepers-crossing",
  );
  const before = await snapshot(page);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  const play = sceneCommands(page).getByRole("button", { name: "Play", exact: true });
  await play.click();
  const dialog = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  await expect(dialog.getByRole("alert")).toContainText("open View and add a Player spawn");
  await dialog.getByRole("button", { name: "Open Blockout", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(play).toBeFocused();
  await expect(page.getByRole("button", { name: "Blockout", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByText("View", { exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
});

test("walks through Sluice Walk Exit B and arrives at Pump House Entrance A", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const sidebar = page.locator(".world-sidebar");
  const select = (name) => sidebar.getByRole("button", { name, exact: true }).click();
  const addEntrance = page.getByRole("dialog", { name: "Add entrance", exact: true });

  await sidebar.getByRole("button", { name: "New scene", exact: true }).click();
  const create = page.getByRole("dialog", { name: "New scene", exact: true });
  await create.getByLabel("Scene name").fill("Pump House");
  await create.getByLabel("Width (tiles)").fill("16");
  await create.getByLabel("Height (tiles)").fill("12");
  await save(create);
  for (const [name, x, y] of [
    ["Spare entrance", "2", "2"],
    ["Entrance A", "4", "5"],
  ]) {
    await button("Add entrance").click();
    await addEntrance.getByLabel("Name", { exact: true }).fill(name);
    await addEntrance.getByLabel("X (tiles)").fill(x);
    await addEntrance.getByLabel("Y (tiles)").fill(y);
    await save(addEntrance, "Add entrance");
  }
  await select("Sluice Walk");
  await button("Add exit").click();
  const addExit = page.getByRole("dialog", { name: "Add exit", exact: true });
  await addExit.getByLabel("Name", { exact: true }).fill("Exit B");
  await addExit.getByLabel("X (tiles)").fill("5");
  await addExit.getByLabel("Y (tiles)").fill("8");
  await addExit
    .getByLabel("Destination entrance")
    .selectOption({ label: "Pump House · Entrance A" });
  await save(addExit, "Create exit");
  const before = await snapshot(page);
  const pump = before.project.scenes.find(({ name }) => name === "Pump House");

  await select("Pump House");
  await button("Open scene").click();
  const entranceTile = await tilePoint(page, 4, 5, pump.width);
  await page.mouse.click(entranceTile.x, entranceTile.y);
  await expect(button("Save blockout")).toBeEnabled();
  await switchScene(page, "Sluice Walk");
  await expect(sceneCommands(page).getByRole("heading", { name: "Sluice Walk" })).toBeVisible();
  const editorURL = page.url();
  const play = sceneCommands(page).getByRole("button", { name: "Play", exact: true });
  const sluice = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  const pumpHouse = page.getByRole("dialog", { name: "Playtest Pump House" });
  const returnToEditor = () => button("Return to editor").click();
  await play.click();
  await expect(sluice.locator(".scene-marker-exit")).toHaveCount(1);
  await page.keyboard.down("ArrowRight");
  await expect(sluice.getByRole("status")).toHaveText(
    "Cannot enter Pump House. Entrance A is on a blocked tile.",
  );
  await page.keyboard.up("ArrowRight");
  await returnToEditor();
  expect(await snapshot(page)).toEqual(before);

  await switchScene(page, "Pump House");
  await sceneCommands(page).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(button("Save blockout")).toBeDisabled();
  await switchScene(page, "Sluice Walk");
  await play.press("Enter");

  const arrive = async () => {
    await page.keyboard.down("ArrowRight");
    await expect(pumpHouse.getByRole("status")).toHaveText("Exit B → Pump House · Entrance A");
    const player = pumpHouse.getByRole("img", { name: "Player" });
    await expect(player).toHaveCSS("--player-x", "32");
    await expect(player).toHaveCSS("--player-y", "40");
    await expect(pumpHouse.locator(".scene-playtest-room")).toHaveCSS("width", "384px");
    await expect(pumpHouse.locator(".scene-marker-entrance")).toHaveCount(2);
    await expect(pumpHouse.locator(".scene-marker-exit")).toHaveCount(0);
    await expect(pumpHouse.getByRole("region", { name: "Playtest view" })).toBeFocused();
    await page.keyboard.up("ArrowRight");
  };
  await arrive();
  await page.keyboard.press("ArrowDown");
  await expect
    .poll(() =>
      pumpHouse
        .getByRole("img", { name: "Player" })
        .evaluate((node) => Number(node.style.getPropertyValue("--player-y"))),
    )
    .toBeGreaterThan(40);
  await pumpHouse.getByRole("button", { name: "Restart" }).click();
  await expect(sluice.getByRole("img", { name: "Player" })).toHaveCSS("--player-x", "16");
  await expect(sluice.getByRole("img", { name: "Player" })).toHaveCSS("--player-y", "64");
  await expect(sluice.getByRole("status")).toBeEmpty();
  await arrive();
  await returnToEditor();
  await expect(pumpHouse).toBeHidden();
  await expect(play).toBeFocused();
  await expect(page).toHaveURL(editorURL);
  await expect(button("Blockout")).toHaveAttribute("aria-pressed", "true");
  expect(await snapshot(page)).toEqual(before);
});

test("keeps arrival notices outside the playfield at a lower-left entrance", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  const destination = "Pump House Maintenance Chamber";
  const entrance = "West Gallery Maintenance Entrance";
  await openWorld(
    page,
    workspace,
    ({ scenes }) => {
      scenes[0].exits = [
        {
          id: "exit-b",
          name: "Exit B",
          x: 5,
          y: 8,
          width: 1,
          height: 1,
          destination: { sceneId: "pump-house", entranceId: "entrance-a" },
        },
      ];
      scenes.push({
        id: "pump-house",
        name: destination,
        width: 20,
        height: 18,
        world: { x: 30, y: -98 },
        art: "",
        actors: [],
        entrances: [{ id: "entrance-a", name: entrance, x: 2, y: 16 }],
      });
    },
    "lockkeepers-crossing",
  );
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play", exact: true }).click();

  await page.keyboard.down("ArrowRight");
  const dialog = page.getByRole("dialog", { name: `Playtest ${destination}` });
  await expect(dialog.getByRole("status")).toHaveText(`Exit B → ${destination} · ${entrance}`);
  await page.keyboard.up("ArrowRight");
  await expect(dialog.getByRole("timer", { name: "Arrival time" })).toHaveText("0.33 s");
  const player = dialog.getByRole("img", { name: "Player" });
  await expect(player).toHaveCSS("--player-x", "16");
  await expect(player).toHaveCSS("--player-y", "128");

  const view = dialog.getByRole("region", { name: "Playtest view" });
  const notice = dialog.locator(".scene-playtest-route");
  for (const [width, height] of [
    [1024, 768],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await expectPlaytestToFit(dialog);
    await expect(notice).toBeInViewport({ ratio: 1 });
    const stage = await view.boundingBox();
    expect((await notice.boundingBox()).y).toBeGreaterThanOrEqual(stage.y + stage.height);
    await expect(dialog.getByRole("group", { name: "D-pad" })).toBeInViewport({ ratio: 1 });
  }

  await page.keyboard.press("ArrowRight");
  await expect.poll(() => playtestPosition(player, "x")).toBeGreaterThan(16);
  await expect(notice).toBeInViewport({ ratio: 1 });
});

test("follows a chained playtest route using the final room's unsaved collision edit", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await openWorld(
    page,
    workspace,
    ({ scenes }) => {
      const exit = (x, y, sceneId) => ({
        id: "exit-b",
        name: "Exit B",
        x,
        y,
        width: 1,
        height: 1,
        destination: { sceneId, entranceId: "entrance-a" },
      });
      scenes[0].exits = [exit(5, 8, "pump-house")];
      scenes.push(
        {
          id: "pump-house",
          name: "Pump House",
          width: 16,
          height: 12,
          world: { x: 30, y: -98 },
          art: "",
          actors: [],
          entrances: [{ id: "entrance-a", name: "Entrance A", x: 1, y: 2 }],
          exits: [exit(3, 2, "spillway")],
        },
        {
          id: "spillway",
          name: "Spillway",
          width: 16,
          height: 12,
          world: { x: 220, y: -98 },
          art: "",
          actors: [],
          entrances: [{ id: "entrance-a", name: "Entrance A", x: 2, y: 3 }],
          blockout: {
            profile: "top-down",
            terrain: [{ kind: "blocked", x: 2, y: 3, width: 1, height: 1 }],
          },
        },
      );
    },
    "lockkeepers-crossing",
  );

  const saved = await snapshot(page);
  await page
    .locator(".world-sidebar")
    .getByRole("button", { name: "Spillway", exact: true })
    .click();
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await page.getByLabel("Brush action", { exact: true }).selectOption({ label: "Force open" });
  const entrance = await tilePoint(page, 2, 3, 16);
  await page.mouse.click(entrance.x, entrance.y);
  const saveBlockout = sceneCommands(page).getByRole("button", { name: "Save blockout" });
  await expect(saveBlockout).toBeEnabled();

  await switchScene(page, "Sluice Walk");
  const editorURL = page.url();
  const play = sceneCommands(page).getByRole("button", { name: "Play", exact: true });
  await play.press("Enter");
  for (const [name, x, y] of [
    ["Pump House", "8", "16"],
    ["Spillway", "16", "24"],
  ]) {
    await page.keyboard.down("ArrowRight");
    const dialog = page.getByRole("dialog", { name: `Playtest ${name}` });
    await expect(dialog.getByRole("status")).toHaveText(`Exit B → ${name} · Entrance A`);
    const player = dialog.getByRole("img", { name: "Player" });
    await expect(player).toHaveCSS("--player-x", x);
    await expect(player).toHaveCSS("--player-y", y);
    await page.keyboard.up("ArrowRight");
  }

  await page.getByRole("button", { name: "Return to editor", exact: true }).click();
  await expect(page).toHaveURL(editorURL);
  await expect(play).toBeFocused();
  await switchScene(page, "Spillway");
  await expect(saveBlockout).toBeEnabled();
  await sceneCommands(page).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(saveBlockout).toBeDisabled();
  expect(await snapshot(page)).toEqual(saved);
});

async function expectPlaytestToFit(dialog) {
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("region", { name: "Playtest view" })).toBeInViewport({ ratio: 1 });
  expect(
    await dialog.evaluate((node) => [
      node.scrollWidth - node.clientWidth,
      node.scrollHeight - node.clientHeight,
    ]),
  ).toEqual([0, 0]);
}

async function expectGbcControlsToFit(dialog, platformer) {
  const view = dialog.getByRole("region", { name: "Playtest view" });
  const header = dialog.locator("header");
  const pad = dialog.getByRole("group", { name: "D-pad" });
  const faces = dialog.getByRole("group", { name: "Face buttons" });
  const up = pad.getByRole("button", { name: "Move up", exact: true });
  const left = dialog.getByRole("button", { name: "Move left", exact: true });
  const right = dialog.getByRole("button", { name: "Move right", exact: true });
  const down = pad.getByRole("button", { name: "Move down", exact: true });
  const a = faces.getByRole("button", { name: "A", exact: true });
  const b = faces.getByRole("button", { name: "B", exact: true });
  const select = dialog.getByRole("button", { name: "Select", exact: true });
  const start = dialog.getByRole("button", { name: "Start (Pause)", exact: true });
  const controls = dialog.getByRole("button", { name: "Keyboard shortcuts", exact: true });
  const run = dialog.getByRole("region", { name: "Run", exact: true });
  const runActions = run.locator(".scene-playtest-run-actions").getByRole("button");
  await expectPlaytestToFit(dialog);
  const playback = run.getByRole("group", { name: "Playback" });
  await expect(playback.getByRole("button")).toHaveText(["", ""]);
  await expect(playback.getByRole("button").first()).toHaveAccessibleName("Pause");
  await expect(playback.getByRole("button").last()).toHaveAccessibleName("Restart");
  const returnButton = header.getByRole("button", { name: "Return to editor", exact: true });
  await expect(header.getByRole("button")).toHaveText(["Return to editor"]);
  await expect(returnButton.locator("svg.lucide-arrow-left")).toBeVisible();
  await expect(returnButton).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const playbackBounds = await playback.boundingBox();
  const headerBounds = await header.boundingBox();
  expect(playbackBounds.y).toBeGreaterThanOrEqual(headerBounds.y + headerBounds.height);
  await expect(controls).toHaveAttribute("aria-expanded", "false");
  await expect(runActions).toHaveText(["", ""]);
  await expect(runActions.nth(0)).toHaveAccessibleName("Record");
  await expect(runActions.nth(1)).toHaveAccessibleName("Replay");
  await expect(faces.getByRole("button")).toHaveText(["B", "A"]);
  await expect(b).toBeDisabled();
  await expect(select).toBeDisabled();
  const [selectBounds, helpBounds, startBounds] = await Promise.all(
    [select, controls, start].map((button) => button.boundingBox()),
  );
  await expect(controls.locator("svg.lucide-circle-question-mark")).toBeVisible();
  expect(selectBounds.x + selectBounds.width).toBeLessThan(helpBounds.x);
  expect(helpBounds.x + helpBounds.width).toBeLessThan(startBounds.x);
  expect(helpBounds.y).toBe(selectBounds.y);
  expect(helpBounds.y).toBe(startBounds.y);
  for (const [button, disabled] of [
    [up, platformer],
    [down, platformer],
    [a, !platformer],
  ]) {
    if (disabled) await expect(button).toBeDisabled();
    else await expect(button).toBeEnabled();
  }
  for (const button of [
    returnButton,
    ...(await playback.getByRole("button").all()),
    up,
    left,
    right,
    down,
    b,
    a,
    select,
    start,
    controls,
    ...(await runActions.all()),
  ]) {
    await expect(button).toBeInViewport({ ratio: 1 });
    const bounds = await button.boundingBox();
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.width).toBeGreaterThanOrEqual(44);
  }

  const stage = await view.boundingBox();
  const leftBounds = await left.boundingBox();
  const rightBounds = await right.boundingBox();
  const aBounds = await a.boundingBox();
  const bBounds = await b.boundingBox();
  const recordBounds = await runActions.first().boundingBox();
  expect((await header.getByRole("heading").boundingBox()).x).toBe(stage.x);
  expect((await run.locator(".scene-playtest-run-status").boundingBox()).x).toBe(stage.x);
  expect(playbackBounds.x + playbackBounds.width).toBeLessThan(recordBounds.x);
  expect(playbackBounds.y).toBe(recordBounds.y);
  expect(recordBounds.y + recordBounds.height).toBeLessThanOrEqual(stage.y);
  await expect(run.getByRole("timer")).toHaveCSS("font-variant-numeric", "tabular-nums");
  expect(leftBounds.x).toBe(stage.x);
  expect(leftBounds.x + leftBounds.width).toBeLessThan(rightBounds.x);
  expect(rightBounds.x + rightBounds.width).toBeLessThan(stage.x + stage.width / 2);
  expect((await up.boundingBox()).x).toBe(leftBounds.x + leftBounds.width);
  expect((await down.boundingBox()).x).toBe(leftBounds.x + leftBounds.width);
  expect(bBounds.x + bBounds.width).toBeLessThan(aBounds.x);
  expect(bBounds.x).toBeGreaterThan(stage.x + stage.width / 2);
  expect(aBounds.x + aBounds.width).toBe(stage.x + stage.width);
  expect(aBounds.y).toBeGreaterThan(stage.y + stage.height);
}

test("plays Forest Path with solid ground, walls, and one-way landings", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openWorld(page, workspace, undefined, "forest-path");
  const saved = await snapshot(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await expect(page.getByRole("heading", { name: "Forest Entryway", exact: true })).toBeFocused();
  const editorURL = page.url();
  const play = sceneCommands(page).getByRole("button", { name: "Play", exact: true });
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const player = dialog.getByRole("img", { name: "Player" });
  const viewport = dialog.getByRole("region", { name: "Playtest view" });

  await play.press("Enter");
  await expect(viewport).toBeFocused();
  await expectGbcControlsToFit(dialog, true);
  await page.setViewportSize({ width: 1280, height: 820 });
  await expectGbcControlsToFit(dialog, true);
  const pause = dialog.getByRole("button", { name: "Pause", exact: true });
  const resume = dialog.getByRole("button", { name: "Resume", exact: true });
  const restart = dialog.getByRole("button", { name: "Restart", exact: true });
  await expect(pause).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await pause.hover();
  await expect(pause).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(dialog.getByRole("tooltip", { name: "Pause", exact: true })).toBeVisible();
  await viewport.hover();
  for (const name of ["Record", "Restart"]) {
    await page.keyboard.press("Shift+Tab");
    await expect(button(name)).toBeFocused();
  }
  await expect(dialog.getByRole("tooltip", { name: "Restart", exact: true })).toBeVisible();
  await expect(restart).toHaveCSS("outline-style", "solid");
  await viewport.focus();
  await expect(dialog.locator('[data-terrain="one-way"]').first()).toBeVisible();
  await expect(player).toHaveCSS("--player-x", "40");
  // The spawn starts below the branch. With no input the player falls to solid ground.
  await expect(player).toHaveCSS("--player-y", "104");
  await page.keyboard.press("Space");
  // Reaching the resting height above the branch proves the jump passed through it from below.
  await expect
    .poll(() =>
      player.evaluate(async (node) => {
        for (let frame = 0; frame < 8; frame++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          if (node.style.getPropertyValue("--player-y") !== "80") return false;
        }
        return true;
      }),
    )
    .toBe(true);

  await page.keyboard.down("ArrowRight");
  await expect(player).toHaveCSS("--player-x", "88");
  await expect(player).toHaveCSS("--player-y", "104");
  await expect(dialog).toBeVisible();
  await page.keyboard.up("ArrowRight");
  await pause.press("Space");
  await expect(dialog.getByRole("button", { name: "Start (Resume)", exact: true })).toBeVisible();
  await expect(resume.locator("svg.lucide-play")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(player).toHaveCSS("--player-x", "88");
  await dialog.getByRole("button", { name: "Start (Resume)", exact: true }).press("Space");
  await expect(dialog.getByRole("button", { name: "Start (Pause)", exact: true })).toBeVisible();
  await expect(pause.locator("svg.lucide-pause")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect
    .poll(() => player.evaluate((node) => Number(node.style.getPropertyValue("--player-x"))))
    .toBeLessThan(88);

  await restart.press("Enter");
  await expect(player).toHaveCSS("--player-x", "40");
  await expect(player).toHaveCSS("--player-y", "104");
  await expect(viewport).toBeFocused();
  await dialog.getByRole("button", { name: "Return to editor", exact: true }).press("Enter");
  await expect(play).toBeFocused();
  await expect(page).toHaveURL(editorURL);
  const draftWall = await tilePoint(page, 10, 13, 24);
  await page.mouse.click(draftWall.x, draftWall.y);
  const saveBlockout = button("Save blockout");
  await expect(saveBlockout).toBeEnabled();
  await play.press("Enter");
  await expect(player).toHaveCSS("--player-y", "104");
  await page.keyboard.down("ArrowRight");
  await expect(player).toHaveCSS("--player-x", "72");
  await page.keyboard.up("ArrowRight");
  await dialog.getByRole("button", { name: "Return to editor", exact: true }).click();
  await expect(saveBlockout).toBeEnabled();
  await button("Undo").click();
  await expect(saveBlockout).toBeDisabled();
  expect(await snapshot(page)).toEqual(saved);
});

test.describe("Forest Path touch playtest", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("jumps through a branch and lands on it at the minimum Scene size", async ({
    page,
    workspace,
  }) => {
    await mockStandardGamepad(page);
    await openWorld(
      page,
      workspace,
      ({ scenes }) => {
        scenes[0].exits = [
          {
            id: "exit-b",
            name: "Exit B",
            x: 5,
            y: 10,
            width: 1,
            height: 1,
            destination: { sceneId: "trail-end", entranceId: "entrance-a" },
          },
        ];
        scenes.push({
          id: "trail-end",
          name: "Trail End",
          width: 20,
          height: 18,
          world: { x: 200, y: 0 },
          art: "",
          actors: [],
          entrances: [{ id: "entrance-a", name: "Entrance A", x: 1, y: 1 }],
        });
      },
      "forest-path",
    );
    await page.getByRole("button", { name: "Open scene", exact: true }).tap();
    const play = sceneCommands(page).getByRole("button", { name: "Play", exact: true });
    await play.tap();
    const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
    const player = dialog.getByRole("img", { name: "Player" });
    const jump = dialog.getByRole("button", { name: "A", exact: true });
    await expect(dialog.locator(".scene-marker-exit")).toHaveCount(0);
    await expect(jump).toBeInViewport({ ratio: 1 });
    await expect(player).toHaveCSS("--player-y", "104");
    await jump.tap();
    await expect(player).toHaveCSS("--player-y", "80");
    await dialog.getByRole("button", { name: "Return to editor", exact: true }).tap();
    await expect(dialog).toBeHidden();
    await expect(play).toBeFocused();
  });
});

async function mockStandardGamepad(page, id = "Test controller") {
  await page.addInitScript((id) => {
    // Keep live controllers on the host out of automated keyboard and touch input.
    let gamepad = null;
    navigator.getGamepads = () => [gamepad];
    window.setPlaytestGamepad = ({ x = 0, y = 0, held = [], connected = true }) => {
      gamepad = connected
        ? {
            index: 0,
            id,
            connected,
            mapping: "standard",
            axes: [x, y, 0, 0],
            buttons: Array.from({ length: 17 }, (_, index) => ({
              pressed: held.includes(index),
              value: Number(held.includes(index)),
              touched: held.includes(index),
            })),
          }
        : null;
    };
  }, id);
  return (input) => page.evaluate((input) => window.setPlaytestGamepad(input), input);
}

function playtestPosition(player, axis) {
  return player.evaluate(
    (node, property) => Number(node.style.getPropertyValue(property)),
    `--player-${axis}`,
  );
}

function playtestPositionsAcrossFrames(player, axis) {
  return player.evaluate(async (node, property) => {
    const positions = new Set();
    for (let frame = 0; frame < 8; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      positions.add(Number(node.style.getPropertyValue(property)));
    }
    return [...positions];
  }, `--player-${axis}`);
}

test("uses a standard gamepad to move and jump in Forest Entryway and stops on disconnect", async ({
  page,
  workspace,
}) => {
  const setGamepad = await mockStandardGamepad(page);
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const player = dialog.getByRole("img", { name: "Player" });
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  const left = button("Move left");
  const right = button("Move right");
  const jump = button("A");
  const active = dialog.locator("[data-controller-pressed]");
  const pollOptions = { intervals: [16, 32, 50] };
  await expect(player).toHaveCSS("--player-y", "104");

  await setGamepad({ x: 0.2 });
  await expect(active).toHaveCount(0);
  await expect(player).toHaveCSS("--player-x", "40");
  await setGamepad({ x: 0.8 });
  await expect(right).toHaveAttribute("data-controller-pressed", "true");
  await expect(right).toHaveCSS("background-color", "rgb(196, 223, 160)");
  await expect.poll(() => playtestPosition(player, "x"), pollOptions).toBeGreaterThan(43);
  await setGamepad({ connected: false });
  await expect(active).toHaveCount(0);
  const stopped = await playtestPosition(player, "x");
  expect(stopped).toBeLessThan(88);
  expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([stopped]);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => playtestPosition(player, "x")).toBeLessThan(stopped);

  await button("Restart").press("Enter");
  await expect(player).toHaveCSS("--player-y", "104");
  await setGamepad({ held: [14, 0], x: 0.8 });
  await expect(left).toHaveAttribute("data-controller-pressed", "true");
  await expect(jump).toHaveAttribute("data-controller-pressed", "true");
  await expect(jump).toHaveCSS("background-color", "rgb(196, 223, 160)");
  await expect(right).not.toHaveAttribute("data-controller-pressed");
  await expect.poll(() => playtestPosition(player, "x"), pollOptions).toBeLessThan(38);
  await expect.poll(() => playtestPosition(player, "y"), pollOptions).toBeLessThan(104);
  await setGamepad({ held: [14] });
  await expect(jump).not.toHaveAttribute("data-controller-pressed");
  await expect(left).toHaveAttribute("data-controller-pressed", "true");
  await setGamepad({});
  await expect(active).toHaveCount(0);

  await setGamepad({ held: [9] });
  await expect(button("Resume")).toBeVisible();
  const startPaused = button("Start (Resume)");
  await expect(startPaused).toHaveAttribute("data-controller-pressed", "true");
  await expect(startPaused).toHaveCSS("background-color", "rgb(196, 223, 160)");
  const pausedX = await playtestPosition(player, "x");
  expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([pausedX]);
  await setGamepad({});
  await expect(active).toHaveCount(0);
  await expect(startPaused).toHaveCSS("background-color", "rgb(52, 70, 52)");
  await setGamepad({ held: [9] });
  await expect(button("Pause")).toBeVisible();
  const startRunning = button("Start (Pause)");
  await expect(startRunning).toHaveAttribute("data-controller-pressed", "true");
  await expect(startRunning).toHaveCSS("background-color", "rgb(196, 223, 160)");
  await setGamepad({});
  await expect(startRunning).not.toHaveAttribute("data-controller-pressed");
  await expect(startRunning).not.toHaveCSS("background-color", "rgb(196, 223, 160)");
});

test("uses the left stick and D-pad for top-down gamepad movement in Sluice Walk", async ({
  page,
  workspace,
}) => {
  const setGamepad = await mockStandardGamepad(page);
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  const player = dialog.getByRole("img", { name: "Player" });
  const up = dialog.getByRole("button", { name: "Move up", exact: true });
  const down = dialog.getByRole("button", { name: "Move down", exact: true });
  await expect(player).toHaveCSS("--player-y", "64");
  await setGamepad({ x: 0.5, y: -0.9 });
  await expect(up).toHaveAttribute("data-controller-pressed", "true");
  await expect.poll(() => playtestPosition(player, "y")).toBeLessThan(64);
  await expect(player).toHaveCSS("--player-x", "16");

  const aboveSpawn = await playtestPosition(player, "y");
  await setGamepad({ held: [13] });
  await expect(down).toHaveAttribute("data-controller-pressed", "true");
  await expect(up).not.toHaveAttribute("data-controller-pressed");
  await expect.poll(() => playtestPosition(player, "y")).toBeGreaterThan(aboveSpawn);
});

test("matches the SN30 Pro's printed face buttons in Forest Entryway", async ({
  page,
  workspace,
}) => {
  const setGamepad = await mockStandardGamepad(page, "SN30 Pro (STANDARD GAMEPAD)");
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const player = dialog.getByRole("img", { name: "Player" });
  const a = dialog.getByRole("button", { name: "A", exact: true });
  const b = dialog.getByRole("button", { name: "B", exact: true });
  await expect(player).toHaveCSS("--player-y", "104");

  await setGamepad({ held: [0] });
  await expect(b).toHaveAttribute("data-controller-pressed", "true");
  await expect(b).toBeDisabled();
  await expect(a).not.toHaveAttribute("data-controller-pressed");
  expect(await playtestPositionsAcrossFrames(player, "y")).toEqual([104]);

  await setGamepad({ held: [1] });
  await expect(a).toHaveAttribute("data-controller-pressed", "true");
  await expect(b).not.toHaveAttribute("data-controller-pressed");
  await expect.poll(() => playtestPosition(player, "y")).toBeLessThan(104);
});

test("jumps on Space press with a gameplay button focused", async ({ page, workspace }) => {
  await mockStandardGamepad(page);
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const player = dialog.getByRole("img", { name: "Player" });
  await expect(player).toHaveCSS("--player-y", "104");

  await dialog.getByRole("button", { name: "A", exact: true }).focus();
  await page.keyboard.down("Space");
  await expect.poll(() => playtestPosition(player, "y")).toBeLessThan(104);
  await expect.poll(() => playtestPositionsAcrossFrames(player, "y")).toEqual([80]);
  await page.keyboard.up("Space");
  expect(await playtestPositionsAcrossFrames(player, "y")).toEqual([80]);
  await page.keyboard.press("a");
  await expect(player).toHaveCSS("--player-x", "39");
  await page.keyboard.press("d");
  await expect(player).toHaveCSS("--player-x", "40");
});

test("clicking either resume control returns focus for a Space jump", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const view = dialog.getByRole("region", { name: "Playtest view" });
  const player = dialog.getByRole("img", { name: "Player" });
  const button = (name) => dialog.getByRole("button", { name, exact: true });

  for (const [pause, resume] of [
    ["Pause", "Resume"],
    ["Start (Pause)", "Start (Resume)"],
  ]) {
    await button("Restart").click();
    await expect(player).toHaveCSS("--player-y", "104");
    await button(pause).click();
    await button(resume).click();
    await expect(view).toBeFocused();
    await page.keyboard.down("Space");
    await expect.poll(() => playtestPosition(player, "y")).toBeLessThan(104);
    await page.keyboard.up("Space");

    await button(pause).press("Space");
    await expect(button(resume)).toBeFocused();
    await button(resume).press("Space");
    await expect(button(pause)).toBeFocused();
  }
});

async function paintReplayArtwork(page, width, x, y) {
  await page.getByRole("button", { name: "Return to editor", exact: true }).click();
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await artworkTile(page, "rug").click();
  const tile = await tilePoint(page, x, y, width);
  await page.mouse.click(tile.x, tile.y);
  await expect(sceneCommands(page).getByRole("button", { name: "Save artwork" })).toBeEnabled();
}

test.describe("Pump House playtest entry selection", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("starts, restarts and replays from Entrance A across an artwork edit", async ({
    page,
    workspace,
  }) => {
    await page.clock.install();
    await openWorld(
      page,
      workspace,
      ({ scenes }) => {
        scenes.push({
          id: "pump-house",
          name: "Pump House",
          width: 16,
          height: 12,
          world: { x: 30, y: -98 },
          art: "",
          actors: [],
          entrances: [
            { id: "side", name: "Side door", x: 1, y: 1 },
            { id: "entrance-a", name: "Entrance A", x: 4, y: 5 },
          ],
          blockout: {
            profile: "top-down",
            terrain: [],
            elements: [
              {
                id: "spawn",
                kind: "player-spawn",
                label: "Landing",
                x: 2,
                y: 2,
                width: 1,
                height: 1,
              },
            ],
          },
          tileLayers: [{ id: "ground", name: "Ground", tiles: [] }],
        });
      },
      "lockkeepers-crossing",
    );
    const saved = await snapshot(page);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").click();
    const picker = button("Play from entrance");
    await expect(picker).toHaveCount(0);
    await switchScene(page, "Pump House");
    const entry = button("Entrance A");
    const dialog = page.getByRole("dialog", { name: "Playtest Pump House" });
    const player = dialog.getByRole("img", { name: "Player" });
    const timer = dialog.getByRole("timer", { name: "Elapsed playtest time" });
    const expectPosition = async (x, y) => {
      await expect(player).toHaveCSS("--player-x", String(x));
      await expect(player).toHaveCSS("--player-y", String(y));
    };

    // Block the entrance on the working copy and launch it by touch.
    const tile = await tilePoint(page, 4, 5, 16);
    await page.touchscreen.tap(tile.x, tile.y);
    await picker.tap();
    await expect(entry).toBeInViewport();
    const triggerBounds = await picker.boundingBox();
    const menuBounds = await page.getByRole("group", { name: "Play from entrance" }).boundingBox();
    expect(menuBounds.y).toBeCloseTo(triggerBounds.y + triggerBounds.height + 4, 0);
    expect(menuBounds.x + menuBounds.width).toBeCloseTo(triggerBounds.x + triggerBounds.width, 0);
    await entry.tap();
    await expect(dialog.getByRole("alert")).toContainText("Entrance A is on a blocked tile.");
    await button("Return to editor").tap();
    await expect(picker).toBeFocused();
    await expect(button("Save blockout")).toBeEnabled();
    await button("Play").tap();
    await expectPosition(16, 16);
    await button("Return to editor").tap();
    await sceneCommands(page).getByRole("button", { name: "Undo", exact: true }).tap();
    await expect(button("Save blockout")).toBeDisabled();

    await picker.press("Enter");
    await page.keyboard.press("Tab");
    await expect(button("Side door")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(entry).toBeHidden();
    await expect(picker).toBeFocused();
    await picker.press("Space");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(entry).toBeFocused();
    await expect(entry).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Enter");
    await expectPosition(32, 40);
    await expect(timer).toHaveAttribute("data-ticks", "0");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => playtestPosition(player, "x")).toBeGreaterThan(32);
    await button("Restart").click();
    await expectPosition(32, 40);
    await expect(timer).toHaveAttribute("data-ticks", "0");

    await button("Record").click();
    await expectPosition(32, 40);
    await page.keyboard.down("ArrowDown");
    await expect.poll(() => playtestPosition(player, "y")).toBeGreaterThan(44);
    await page.keyboard.up("ArrowDown");
    await button("Stop recording").click();
    const endY = await playtestPosition(player, "y");
    const duration = Number(await timer.getAttribute("data-ticks"));
    await paintReplayArtwork(page, 16, 4, 5);
    // Hold animation frames to inspect the recorded origin at tick zero.
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await button("Play").press("Enter");
    await expectPosition(16, 16);
    await expect(dialog.locator('[data-tile="rug"]')).toBeVisible();

    await button("Replay").press("Enter");
    await expectPosition(32, 40);
    await expect(timer).toHaveAttribute("data-ticks", "0");
    await page.clock.runFor(Math.ceil((duration * 1000) / 60) + 64);
    await expect(dialog.getByText("Replay complete", { exact: true })).toBeVisible();
    await expect(timer).toHaveAttribute("data-ticks", String(duration));
    await expectPosition(32, endY);
    await button("Return to editor").press("Enter");
    await expect(button("Play")).toBeFocused();
    await expect(button("Save artwork")).toBeEnabled();
    await sceneCommands(page).getByRole("button", { name: "Undo", exact: true }).press("Enter");
    await expect(button("Save artwork")).toBeDisabled();
    expect(await snapshot(page)).toEqual(saved);
  });
});

for (const spawn of ["missing", "blocked"]) {
  test(`replays an entrance recording after repainting with a ${spawn} live spawn`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize(
      spawn === "missing" ? { width: 1024, height: 768 } : { width: 1440, height: 900 },
    );
    await page.clock.install();
    await openWorld(
      page,
      workspace,
      ({ scenes: [scene] }) => {
        scene.entrances = [{ id: "entrance-a", name: "Entrance A", x: 4, y: 5 }];
        scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
        if (spawn === "missing") scene.blockout.elements = [];
        else
          scene.blockout.collisionOverrides = [
            { kind: "blocked", x: 2, y: 8, width: 1, height: 1 },
          ];
      },
      "lockkeepers-crossing",
    );
    const saved = await snapshot(page);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").click();
    await button("Play from entrance").click();
    await button("Entrance A").click();
    const dialog = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
    const timer = dialog.getByRole("timer", { name: "Elapsed playtest time" });
    const player = dialog.getByRole("img", { name: "Player" });
    await button("Record").click();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => playtestPosition(player, "x")).toBeGreaterThan(32);
    await button("Stop recording").click();
    const endX = await playtestPosition(player, "x");
    const duration = Number(await timer.getAttribute("data-ticks"));
    await paintReplayArtwork(page, 20, 4, 5);
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await button("Play").press("Enter");
    const spawnError = spawn === "missing" ? /add a Player spawn/ : /spawn is on a blocked tile/;
    await expect(dialog.getByRole("alert")).toContainText(spawnError);
    await button("Replay").press("Enter");
    await expect(dialog.getByRole("region", { name: "Playtest view" })).toBeFocused();
    await expect(dialog.locator('[data-tile="rug"]')).toBeVisible();
    await expect(timer).toHaveAttribute("data-ticks", "0");
    await expect(player).toHaveCSS("--player-x", "32");
    await expect(player).toHaveCSS("--player-y", "40");
    await expect(button("Restart")).toBeDisabled();
    for (let pass = 0; pass < 2; pass++) {
      if (pass) await button("Replay again").press("Enter");
      await page.clock.runFor(Math.ceil((duration * 1000) / 60) + 64);
      await expect(button("Replay again")).toBeFocused();
      await expect(button("Play live")).toBeDisabled();
      await expect(timer).toHaveAttribute("data-ticks", String(duration));
      await expect(player).toHaveCSS("--player-x", String(endX));
      await expect(player).toHaveCSS("--player-y", "40");
    }
    await button("Return to editor").press("Enter");
    await expect(button("Play")).toBeFocused();
    await expect(button("Save artwork")).toBeEnabled();
    expect(await snapshot(page)).toEqual(saved);
  });
}

test("replays the same timed Sluice Walk exit after an artwork edit", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(
    page,
    workspace,
    ({ scenes }) => {
      scenes[0].tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
      scenes[0].exits = [
        {
          id: "exit-b",
          name: "Exit B",
          x: 5,
          y: 8,
          width: 1,
          height: 1,
          destination: { sceneId: "pump-house", entranceId: "entrance-a" },
        },
      ];
      scenes.push({
        id: "pump-house",
        name: "Pump House",
        width: 16,
        height: 12,
        world: { x: 30, y: -98 },
        art: "",
        actors: [],
        entrances: [{ id: "entrance-a", name: "Entrance A", x: 4, y: 5 }],
      });
    },
    "lockkeepers-crossing",
  );
  const saved = await snapshot(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await button("Play").click();
  const sluice = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  const pump = page.getByRole("dialog", { name: "Playtest Pump House" });
  const timer = page.getByRole("timer", { name: "Elapsed playtest time" });
  const arrival = pump.getByRole("timer", { name: "Arrival time" });
  const expectArrival = async () => {
    await expect(pump.getByRole("status")).toHaveText("Exit B → Pump House · Entrance A");
    await expect(arrival).toHaveAttribute("data-ticks", "20");
    await expect(arrival).toHaveText("0.33 s");
    const player = pump.getByRole("img", { name: "Player" });
    await expect(player).toHaveCSS("--player-x", "32");
    await expect(player).toHaveCSS("--player-y", "40");
  };

  await expect(button("Replay")).toBeDisabled();
  await button("Record").click();
  await expect(timer).toHaveAttribute("data-ticks", "0");
  await page.keyboard.down("ArrowRight");
  await expectArrival();
  await page.keyboard.up("ArrowRight");
  await button("Stop recording").click();
  const duration = await timer.getAttribute("data-ticks");
  expect(Number(duration)).toBeGreaterThanOrEqual(20);
  expect(await timer.textContent()).toBe(`${(Number(duration) / 60).toFixed(2)} s`);

  await button("Replay").click();
  await expectArrival();
  await expect(pump.getByText("Replay complete", { exact: true })).toBeVisible();
  await expect(timer).toHaveAttribute("data-ticks", duration);

  await paintReplayArtwork(page, 20, 3, 8);
  await button("Play").click();
  await expect(sluice.locator('[data-tile="rug"]')).toBeVisible();
  await button("Replay").click();
  await expectArrival();
  await expect(pump.getByText("Replay complete", { exact: true })).toBeVisible();
  await expect(timer).toHaveAttribute("data-ticks", duration);
  await button("Return to editor").click();
  await expect(button("Play")).toBeFocused();
  await expect(button("Save artwork")).toBeEnabled();
  expect(await snapshot(page)).toEqual(saved);
});

test("replays the timed Forest Entryway jump with an artwork draft", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(
    page,
    workspace,
    ({ scenes: [scene] }) => {
      scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
    },
    "forest-path",
  );
  const saved = await snapshot(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await button("Play").click();
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const player = dialog.getByRole("img", { name: "Player" });
  const timer = dialog.getByRole("timer", { name: "Elapsed playtest time" });
  await expectGbcControlsToFit(dialog, true);
  await button("Record").click();
  await expect(player).toHaveCSS("--player-y", "104");
  await page.keyboard.press("Space");
  await expect.poll(() => playtestPositionsAcrossFrames(player, "y")).toEqual([80]);
  await button("Pause").click();
  const duration = await timer.getAttribute("data-ticks");
  const finishTime = await timer.textContent();
  const pausedTicks = await timer.evaluate(async (node) => {
    for (let frame = 0; frame < 8; frame++) await new Promise(requestAnimationFrame);
    return node.dataset.ticks;
  });
  expect(pausedTicks).toBe(duration);
  await button("Stop recording").click();

  const expectReplay = async () => {
    await button("Replay").click();
    await expect(button("Move right")).toBeDisabled();
    await expect(dialog.getByText("Replay complete", { exact: true })).toBeVisible();
    await expect(timer).toHaveAttribute("data-ticks", duration);
    await expect(timer).toHaveText(finishTime);
    await expect(player).toHaveCSS("--player-x", "40");
    await expect(player).toHaveCSS("--player-y", "80");
  };
  await expectReplay();

  await paintReplayArtwork(page, 24, 5, 11);
  await button("Play").click();
  await expect(dialog.locator('[data-tile="rug"]')).toBeVisible();
  await expectReplay();
  await button("Return to editor").click();
  await expect(button("Save artwork")).toBeEnabled();
  expect(await snapshot(page)).toEqual(saved);
});

test("gameplay keys leave the modal scroll position alone during replay", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 510 });
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const timer = dialog.getByRole("timer", { name: "Elapsed playtest time" });
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  await button("Record").click();
  await expect.poll(async () => Number(await timer.getAttribute("data-ticks"))).toBeGreaterThan(90);
  await button("Stop recording").click();
  await button("Replay").click();
  await expect(dialog.getByRole("region", { name: "Playtest view" })).toBeFocused();
  const bottom = await dialog.evaluate((node) => node.scrollHeight - node.clientHeight);
  expect(bottom).toBeGreaterThan(0);

  for (const [key, top] of [
    ["Space", 0],
    ["ArrowUp", bottom],
  ]) {
    await dialog.evaluate((node, top) => {
      node.scrollTop = top;
    }, top);
    await page.keyboard.press(key);
    const offsets = await dialog.evaluate(async (node) => {
      const offsets = new Set();
      for (let frame = 0; frame < 12; frame++) {
        await new Promise(requestAnimationFrame);
        offsets.add(node.scrollTop);
      }
      return [...offsets];
    });
    expect(offsets).toEqual([top]);
  }
  await expect(dialog.getByText("Replaying", { exact: true })).toBeVisible();
});

test("focuses Play live and scrolls it into view when replay completes", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 390 });
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  await button("Record").press("Enter");
  await expect
    .poll(async () => Number(await dialog.getByRole("timer").getAttribute("data-ticks")))
    .toBeGreaterThan(60);
  await button("Stop recording").press("Enter");

  for (const [replay, pause, resume] of [
    ["Replay", "Pause", "Resume"],
    ["Replay again", "Start (Pause)", "Start (Resume)"],
  ]) {
    await button(replay).press("Enter");
    await button(pause).press("Enter");
    await expect(button(resume)).toBeFocused();
    await button(resume).press("Enter");
    await expect(button(pause)).toBeFocused();
    if (pause === "Start (Pause)") await expect(button("Restart")).not.toBeInViewport();
    await expect(dialog.getByText("Replay complete", { exact: true })).toBeVisible();
    await expect(button("Play live")).toBeFocused();
    await expect(button("Play live")).toBeInViewport({ ratio: 1 });
  }
});

for (const [width, height] of [
  [1024, 768],
  [1280, 720],
]) {
  test(`records, repeats, and resumes live play with keyboard shortcuts at ${width}×${height}`, async ({
    page,
    workspace,
  }) => {
    await mockStandardGamepad(page);
    await page.setViewportSize({ width, height });
    await openWorld(page, workspace, undefined, "forest-path");
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const play = sceneCommands(page).getByRole("button", { name: "Play", exact: true });
    await play.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
    const view = dialog.getByRole("region", { name: "Playtest view" });
    const run = dialog.getByRole("region", { name: "Run", exact: true });
    const time = run.getByRole("timer");
    const player = dialog.getByRole("img", { name: "Player" });
    const button = (name) => dialog.getByRole("button", { name, exact: true });
    await expectGbcControlsToFit(dialog, true);
    await expect(run.getByText("Ready", { exact: true })).toBeVisible();
    const layout = async () =>
      Promise.all([
        view.boundingBox(),
        dialog.getByRole("group", { name: "D-pad" }).boundingBox(),
        button("A").boundingBox(),
        button("Keyboard shortcuts").boundingBox(),
        run.boundingBox(),
      ]);
    const initialLayout = await layout();

    await expect(button("Record").locator("svg.lucide-circle")).toBeVisible();
    await button("Record").hover();
    await expect(dialog.getByRole("tooltip", { name: "Record", exact: true })).toBeVisible();
    await button("Record").click();
    await expect(run.getByText("Recording", { exact: true })).toBeVisible();
    const stop = button("Stop recording");
    const stopIcon = stop.locator("svg.lucide-square");
    await stop.hover();
    await expect(
      dialog.getByRole("tooltip", { name: "Stop recording", exact: true }),
    ).toBeVisible();
    await expect(stop).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const stopBounds = await stop.boundingBox();
    const iconBounds = await stopIcon.boundingBox();
    expect(iconBounds.x - stopBounds.x).toBeGreaterThanOrEqual(12);
    expect(iconBounds.y - stopBounds.y).toBeGreaterThanOrEqual(12);
    expect(
      stopBounds.x + stopBounds.width - iconBounds.x - iconBounds.width,
    ).toBeGreaterThanOrEqual(12);
    expect(
      stopBounds.y + stopBounds.height - iconBounds.y - iconBounds.height,
    ).toBeGreaterThanOrEqual(12);
    await expectPlaytestToFit(dialog);
    expect(await layout()).toEqual(initialLayout);
    await expect(player).toHaveCSS("--player-y", "104");
    await page.keyboard.press("Space");
    await expect.poll(() => playtestPositionsAcrossFrames(player, "y")).toEqual([80]);
    await expect
      .poll(async () => Number(await time.getAttribute("data-ticks")))
      .toBeGreaterThan(60);
    await stop.click();
    const duration = await time.getAttribute("data-ticks");
    await expect(run.getByText("Live · Paused", { exact: true })).toBeVisible();
    await view.hover();
    await page.keyboard.press("Shift+Tab");
    await expect(button("Replay")).toBeFocused();
    await expect(button("Replay").locator("svg.lucide-rotate-cw polygon")).toBeVisible();
    await expect(dialog.getByRole("tooltip", { name: "Replay", exact: true })).toBeVisible();
    const progress = run.getByRole("progressbar", { name: "Replay progress" });
    for (const action of ["Replay", "Replay again"]) {
      await button(action).click();
      await expect(run.getByText("Replaying", { exact: true })).toBeVisible();
      await expect(progress).toHaveAttribute("max", duration);
      await expect
        .poll(() => progress.evaluate((bar) => bar.value > 0 && bar.value < bar.max))
        .toBe(true);
      expect(await layout()).toEqual(initialLayout);
      await expect(run.getByText("Replay complete", { exact: true })).toBeVisible();
      await expect(progress).toHaveAttribute("value", duration);
      await expect(time).toHaveAttribute("data-ticks", duration);
      await expect(player).toHaveCSS("--player-y", "80");
      await expect(button("Play live")).toBeFocused();
      await expectPlaytestToFit(dialog);
      expect(await layout()).toEqual(initialLayout);
    }
    await page.keyboard.press("Enter");
    await expect(run.getByText("Ready", { exact: true })).toBeVisible();
    await expect(view).toBeFocused();
    await expect(progress).toHaveCount(0);
    await expect(button("Move right")).toBeEnabled();
    const controls = button("Keyboard shortcuts");
    await page.keyboard.down("ArrowRight");
    await expect.poll(() => playtestPosition(player, "x")).toBeGreaterThan(42);
    for (const name of ["Move left", "Move right", "Keyboard shortcuts"]) {
      await page.keyboard.press("Tab");
      await expect(button(name)).toBeFocused();
    }
    await expect(dialog.getByRole("tooltip", { name: "Keyboard shortcuts" })).toBeVisible();
    await page.keyboard.press("Enter");
    const help = dialog.getByRole("region", { name: "Keyboard shortcuts" });
    await expect(help).toBeFocused();
    await expect(help).toBeInViewport({ ratio: 1 });
    await expectPlaytestToFit(dialog);
    expect(await layout()).toEqual(initialLayout);
    await expect(controls).toHaveAttribute("aria-expanded", "true");
    await expect(help.locator("dd").first().locator("kbd")).toHaveText(["←", "→", "A", "D"]);
    await expect(help.locator("dd").nth(1).locator("kbd")).toHaveText("Space");
    await expect(help.locator("kbd")).toHaveText([
      "←",
      "→",
      "A",
      "D",
      "Space",
      "Tab",
      "Shift",
      "Tab",
      "Enter",
      "Space",
      "Esc",
    ]);
    const stoppedX = await playtestPosition(player, "x");
    const stoppedY = await playtestPosition(player, "y");
    const stoppedTime = await time.getAttribute("data-ticks");
    expect(stoppedX).toBeLessThan(88);
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Space");
    expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([stoppedX]);
    expect(await playtestPositionsAcrossFrames(player, "y")).toEqual([stoppedY]);
    await expect(time).toHaveAttribute("data-ticks", stoppedTime);
    await page.keyboard.down("Escape");
    await expect(help).toBeHidden();
    await expect(controls).toBeFocused();
    await page.keyboard.down("Escape");
    await page.keyboard.up("Escape");
    await expect(dialog).toBeVisible();
    await expect(controls).toBeFocused();
    expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([stoppedX]);
    await page.keyboard.up("ArrowRight");

    await controls.click();
    await expect(help).toBeVisible();
    await controls.click();
    await expect(help).toBeHidden();
    expect(
      await dialog.evaluate((node) => [
        node.scrollWidth - node.clientWidth,
        node.scrollHeight - node.clientHeight,
      ]),
    ).toEqual([0, 0]);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(play).toBeFocused();
  });
}

test("reveals Keyboard shortcuts when Escape restores focus in a short dialog", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 390 });
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const shortcuts = dialog.getByRole("button", { name: "Keyboard shortcuts", exact: true });
  const help = dialog.getByRole("region", { name: "Keyboard shortcuts" });

  await shortcuts.press("Enter");
  await expect(help).toBeFocused();
  await page.keyboard.press("Home");
  await expect(shortcuts).not.toBeInViewport();

  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  await expect(shortcuts).toBeFocused();
  await expect(shortcuts).toBeInViewport({ ratio: 1 });
});

test.describe("live playtest clock", () => {
  test.use({ hasTouch: true });

  for (const [width, height] of [
    [1024, 768],
    [1280, 720],
  ]) {
    test(`starts on gameplay input and stays ready through setup at ${width}×${height}`, async ({
      page,
      workspace,
    }) => {
      const setGamepad = await mockStandardGamepad(page);
      await page.setViewportSize({ width, height });
      await openWorld(page, workspace, undefined, "forest-path");
      await page.getByRole("button", { name: "Open scene", exact: true }).click();
      await expect(
        sceneCommands(page).getByRole("heading", { name: "Forest Entryway" }),
      ).toBeFocused();
      await sceneCommands(page).getByRole("button", { name: "Play", exact: true }).press("Enter");
      const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
      const timer = dialog.getByRole("timer");
      const player = dialog.getByRole("img", { name: "Player" });
      const button = (name) => dialog.getByRole("button", { name, exact: true });
      const ticks = async () => Number(await timer.getAttribute("data-ticks"));
      const expectReady = async () => {
        await expect(dialog.getByText("Ready", { exact: true })).toBeVisible();
        await expect(timer).toHaveText("0.00 s");
      };
      const shortcuts = button("Keyboard shortcuts");
      const help = dialog.getByRole("region", { name: "Keyboard shortcuts" });
      await expectReady();
      await setGamepad({});
      expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([40]);
      for (const name of ["Move left", "Move right", "Keyboard shortcuts"]) {
        await page.keyboard.press("Tab");
        await expect(button(name)).toBeFocused();
      }
      await page.keyboard.press("Space");
      await expect(help).toBeFocused();
      await expect(help.getByText("Close shortcuts", { exact: true })).toBeVisible();
      await expectReady();
      await page.keyboard.press("Escape");
      await expect(shortcuts).toBeFocused();
      await expect(help).toBeHidden();

      await button("Pause").click();
      await shortcuts.press("Space");
      await expect(help).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(shortcuts).toBeFocused();
      await expect(button("Resume")).toBeEnabled();
      await button("Resume").click();
      await expect(player).toHaveCSS("--player-y", "104");
      await expectReady();

      await page.keyboard.press("Space");
      await expect.poll(() => playtestPosition(player, "y")).toBeLessThan(104);
      await expect(dialog.getByText("Live", { exact: true })).toBeVisible();
      const afterJump = await ticks();
      expect(afterJump).toBeGreaterThan(0);
      await expect.poll(ticks).toBeGreaterThan(afterJump);
      await button("Pause").click();
      const pausedTime = await ticks();
      await playtestPositionsAcrossFrames(player, "y");
      expect(await ticks()).toBe(pausedTime);
      await button("Resume").click();
      await expect.poll(ticks).toBeGreaterThan(pausedTime);
      await button("Restart").click();
      await expectReady();

      await button("Move right").tap();
      await expect.poll(ticks).toBeGreaterThan(0);
      await expect.poll(() => playtestPosition(player, "x")).toBeGreaterThan(40);
      await button("Restart").click();
      await expectReady();

      await setGamepad({ held: [14] });
      await expect(button("Move left")).toHaveAttribute("data-controller-pressed", "true");
      await expect.poll(ticks).toBeGreaterThan(0);
      await expect.poll(() => playtestPosition(player, "x")).toBeLessThan(40);
      await setGamepad({});
      await expect(button("Move left")).not.toHaveAttribute("data-controller-pressed");
      await button("Restart").click();
      await playtestPositionsAcrossFrames(player, "x");
      await expectReady();
    });
  }
});

async function playtestTouches(page, dialog) {
  const client = await page.context().newCDPSession(page);
  return {
    touch: (type, touchPoints) => client.send("Input.dispatchTouchEvent", { type, touchPoints }),
    center: async (name, id) => {
      const { x, y, width, height } = await dialog
        .getByRole("button", { name, exact: true })
        .boundingBox();
      return { id, x: x + width / 2, y: y + height / 2 };
    },
    detach: () => client.detach(),
  };
}

test.describe("simultaneous platformer touch controls", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("a second finger stops and saves a recording while Right is held", async ({
    page,
    workspace,
  }) => {
    await mockStandardGamepad(page);
    await openWorld(page, workspace, undefined, "forest-path");
    await page.getByRole("button", { name: "Open scene", exact: true }).tap();
    await sceneCommands(page).getByRole("button", { name: "Play", exact: true }).tap();
    const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
    const player = dialog.getByRole("img", { name: "Player" });
    const timer = dialog.getByRole("timer", { name: "Elapsed playtest time" });
    const button = (name) => dialog.getByRole("button", { name, exact: true });
    await button("Record").tap();
    const { touch, center, detach } = await playtestTouches(page, dialog);
    const right = await center("Move right", 1);
    const stop = await center("Stop recording", 2);
    await touch("touchStart", [right]);
    await expect
      .poll(() => playtestPosition(player, "x"), { intervals: [16, 32, 50] })
      .toBeGreaterThan(42);
    await touch("touchStart", [right, stop]);
    await expect(button("Replay")).toBeDisabled();
    await touch("touchEnd", [stop]);
    await expect(button("Replay")).toBeEnabled();
    const stoppedX = await playtestPosition(player, "x");
    const duration = await timer.getAttribute("data-ticks");
    expect(stoppedX).toBeLessThan(88);
    expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([stoppedX]);
    await expect(timer).toHaveAttribute("data-ticks", duration);
    await touch("touchEnd", [right]);
    await detach();

    await button("Replay").press("Enter");
    await expect(dialog.getByText("Replay complete", { exact: true })).toBeVisible();
    await expect(timer).toHaveAttribute("data-ticks", duration);
    expect(await playtestPosition(player, "x")).toBe(stoppedX);

    await button("Play live").click();
    await button("Record").click();
    await expect
      .poll(async () => Number(await timer.getAttribute("data-ticks")))
      .toBeGreaterThan(0);
    await button("Stop recording").press("Space");
    await expect(button("Replay")).toBeEnabled();
  });

  test("holds either D-pad direction across a second-finger A press and stops on release or cancellation", async ({
    page,
    workspace,
  }) => {
    await mockStandardGamepad(page);
    await openWorld(page, workspace, undefined, "forest-path");
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").tap();
    await button("Play").tap();
    const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
    const player = dialog.getByRole("img", { name: "Player" });
    await expectGbcControlsToFit(dialog, true);

    await button("Start (Pause)").tap();
    await expect(button("Move right")).toBeDisabled();
    await expect(button("A")).toBeDisabled();
    await button("Resume").tap();
    await expect(button("Start (Pause)")).toBeVisible();
    await expect(button("Move right")).toBeEnabled();
    const { touch, center, detach } = await playtestTouches(page, dialog);
    const position = (axis) => playtestPosition(player, axis);
    const pollOptions = { intervals: [16, 32, 50] };
    for (const [direction, sign, release, viewport] of [
      ["right", 1, "touchEnd", { width: 1024, height: 768 }],
      ["left", -1, "touchEnd", { width: 1024, height: 768 }],
      ["left", -1, "touchCancel", { width: 1024, height: 768 }],
      ["right", 1, "touchEnd", { width: 1280, height: 720 }],
    ]) {
      await page.setViewportSize(viewport);
      await button("Restart").tap();
      await expect(player).toHaveCSS("--player-x", "40");
      await expect(player).toHaveCSS("--player-y", "104");

      const movement = await center(`Move ${direction}`, 1);
      const a = await center("A", 2);
      await touch("touchStart", [movement]);
      await expect
        .poll(async () => sign * ((await position("x")) - 40), pollOptions)
        .toBeGreaterThan(2);
      await touch("touchStart", [movement, a]);
      // Release only A. The other finger is still on the D-pad.
      await touch("touchEnd", [a]);
      const afterJumpRelease = await position("x");
      await expect.poll(() => position("y"), pollOptions).toBeLessThan(104);
      await expect
        .poll(async () => sign * ((await position("x")) - afterJumpRelease), pollOptions)
        .toBeGreaterThan(2);

      await touch(release, release === "touchEnd" ? [movement] : []);
      const afterMovementRelease = await position("x");
      expect(afterMovementRelease).toBeGreaterThan(0);
      expect(afterMovementRelease).toBeLessThan(88);
      expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([afterMovementRelease]);
    }
    await detach();

    await button("Return to editor").tap();
    await expect(dialog).toBeHidden();
    await expect(button("Play")).toBeFocused();
  });
});
