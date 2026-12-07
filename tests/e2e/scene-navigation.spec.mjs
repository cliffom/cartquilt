import { expect, openWorld, test } from "./fixtures.mjs";
import { activeArtworkLayer, artworkTile, starterLayerPixel } from "./helpers/artwork-layers.mjs";
import { blockoutPixel, sceneCellPixel, stroke, tilePoint } from "./helpers/canvas.mjs";
import { confirmAction, save } from "./helpers/dialogs.mjs";
import { projectURL, snapshot } from "./helpers/project.mjs";
import {
  openCellInfo,
  sceneTypeField,
  sceneActionsMenu,
  sceneCommands,
  setSceneReference,
  switchScene,
  toggleCollisionOverlay,
} from "./helpers/scene-controls.mjs";

// Option+Tab includes buttons in macOS WebKit’s default keyboard navigation.
function tabThroughControls(browserName) {
  return browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
}

for (const width of [1440, 390]) {
  test(`restores map and scene focus on browser Back and Forward at ${width}px`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openWorld(page, workspace);
    const scene = { name: "Loom Yard", exact: true };
    await page.locator(".world-sidebar").getByRole("button", scene).click();
    const card = page.getByLabel("World map canvas").getByRole("button", scene);
    const heading = page.getByRole("heading", scene);
    await card.press("Enter");
    await expect(heading).toBeFocused();
    await expect(heading).toHaveCSS("outline-style", "solid");

    // Browser-driven traversal supplies no pointer event to reset the prior keyboard input.
    await page.goBack();
    await expect(card).toBeFocused();
    await expect(card).toHaveAttribute("aria-pressed", "true");
    await expect(card).toHaveCSS("outline-style", "none");
    await page.keyboard.press("Tab");
    await page.goForward();
    await expect(heading).toBeFocused();
    await expect(heading).toHaveCSS("outline-style", "none");

    const mac = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform));
    await heading.click();
    await page.keyboard.press(mac ? "Meta+[" : "Alt+ArrowLeft");
    await expect(card).toBeFocused();
    await expect(card).toHaveAttribute("aria-pressed", "true");
    await expect(card).toHaveCSS("outline-style", "solid");
    await card.click();
    await page.keyboard.press(mac ? "Meta+]" : "Alt+ArrowRight");
    await expect(heading).toBeFocused();
    await expect(heading).toHaveCSS("outline-style", "solid");
  });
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
  await expect(create.getByRole("combobox", { name: "Scene type" })).toHaveValue("top-down");
  const sceneName = create.getByLabel("Scene name");
  await sceneName.click();
  await sceneName.fill("");
  await sceneName.pressSequentially("Pump House");
  await expect(sceneName).toHaveCSS("outline-style", "none");
  await sceneName.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(sceneName).toBeFocused();
  await expect(sceneName).toHaveCSS("outline-style", "solid");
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
  await expect(title(sluice.name)).toBeFocused();
  await expect(title(sluice.name)).toHaveCSS("outline-style", "none");
  await expect(tab("Blockout")).toHaveAttribute("aria-pressed", "true");
  await tab("Artwork").click();
  await expect(page).toHaveURL(editorURL(sluice.id, "#artwork"));
  await switchScene(page, pump.name);
  await expect(title(pump.name)).toBeFocused();
  await expect(title(pump.name)).toHaveCSS("outline-style", "none");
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
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await expect(title(sluice.name)).not.toBeFocused();
  await expect(tab("Sprites")).toHaveAttribute("aria-pressed", "true");

  const freshContext = await browser.newContext();
  try {
    const fresh = await freshContext.newPage();
    expect((await fresh.goto(spritesURL)).ok()).toBe(true);
    const freshHeading = sceneCommands(fresh).getByRole("heading", { name: sluice.name });
    await expect(freshHeading).toBeVisible();
    await fresh.evaluate(() => new Promise(requestAnimationFrame));
    await expect(freshHeading).not.toBeFocused();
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
  await expect(
    page
      .getByLabel("World map canvas")
      .getByRole("button", { name: "Willow Bank", exact: true })
      .locator('.map-status-dot[data-status="unsaved"]'),
  ).toBeInViewport();
  await page.evaluate(() => history.forward());
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  await expect(canvas).toBeVisible();
  await expect(
    page.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
  ).toBeVisible();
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

test("distinguishes saved and unsaved World map cards at desktop and narrow widths @platform-parity", async ({
  page,
  workspace,
  browserName,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const map = page.getByLabel("World map canvas");
  const card = (name) => map.getByRole("button", { name, exact: true });
  const dot = (name) => card(name).locator(".map-status-dot");
  const worldStatus = page.locator(".world-map-toolbar").getByRole("status");
  const willow = "Willow Bank";
  const loom = "Loom Yard";
  const clean = "Clean room";
  const world = () => button("World map").click();
  const enter = (name) => card(name).press("Enter");
  const fit = () => button("Fit all scenes in view").click();
  const saveBlockout = button("Save blockout");
  const savedState = page.getByRole("status", { name: "Scene save state" });
  async function paint() {
    await stroke(page, 1, 2, 4, 2);
    await page.mouse.up();
    await expect(savedState).toHaveText("Draft");
  }
  async function expectDrafts(names) {
    if (names.length) await expect(worldStatus).toHaveText("Unsaved changes");
    else await expect(worldStatus).toHaveCount(0);
    for (const name of [willow, loom, clean]) {
      const unsaved = names.includes(name);
      await expect(dot(name)).toHaveAttribute("data-status", unsaved ? "unsaved" : "saved");
      await expect(card(name)).toHaveAccessibleDescription(unsaved ? "Unsaved" : "Saved");
    }
  }

  await button("New scene").click();
  const create = page.getByRole("dialog", { name: "New scene", exact: true });
  await create.getByLabel("Scene name").fill(clean);
  await save(create, "Create scene");
  await expectDrafts([]);
  await enter(willow);
  await paint();
  await switchScene(page, loom);
  await paint();
  await world();

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await fit();
    await expectDrafts([willow, loom]);
    await expect(worldStatus).toBeInViewport();
    await expect(dot(willow)).toBeInViewport();
    await expect(dot(loom)).toBeInViewport();
    await expect(dot(clean)).toBeInViewport();
    for (const [name, diameter, fill] of [
      [willow, "11px", "rgb(222, 192, 133)"],
      [clean, "7px", "rgb(196, 223, 160)"],
    ]) {
      const rendered = await dot(name).evaluate((element) => {
        const style = getComputedStyle(element, "::before");
        return { width: style.width, height: style.height, fill: style.backgroundColor };
      });
      expect(rendered).toEqual({ width: diameter, height: diameter, fill });
    }
    await map.focus();
    await page.keyboard.press(tabThroughControls(browserName));
    await expect(card(willow)).toBeFocused();
    await expect(card(willow)).toHaveCSS("outline-style", "solid");
    await page.keyboard.press(tabThroughControls(browserName));
    await expect(card(loom)).toBeFocused();
    await page.keyboard.press(tabThroughControls(browserName));
    await expect(card(clean)).toBeFocused();
    await page
      .locator(".world-map-pane")
      .screenshot({ path: testInfo.outputPath(`draft-cards-${width}.png`) });
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await fit();
  await enter(willow);
  await expect(sceneCommands(page).getByRole("heading", { name: willow })).toBeFocused();
  await page.route(
    "**/api/project/scenes/willow-bank/blockout",
    (route) => route.fulfill({ status: 503, body: "Service temporarily unavailable" }),
    { times: 1 },
  );
  await saveBlockout.click();
  await expect(page.getByRole("alert")).toContainText("Service temporarily unavailable");
  await world();
  await expectDrafts([willow, loom]);
  await enter(willow);
  await saveBlockout.click();
  await expect(savedState).toHaveText("Saved");
  await world();
  await expectDrafts([loom]);
  await enter(loom);
  await button("Undo").click();
  await expect(savedState).toHaveText("Saved");
  await world();
  await expectDrafts([]);

  await enter(loom);
  await paint();
  const { revision } = await snapshot(page);
  const resize = await page.request.post(
    new URL("./api/project/scenes/loom-yard/actions", projectURL(page)).href,
    {
      data: {
        action: "resize",
        baseRevision: revision,
        size: { width: 21, height: 14, anchor: "top-left" },
      },
    },
  );
  await expect(resize).toBeOK();
  await saveBlockout.click();
  const drafts = page.getByRole("region", { name: "Detached blockout drafts" });
  await expect(drafts).toBeVisible();
  if (await button("World map").isVisible()) await world();
  await expectDrafts([loom]);
  await drafts.getByRole("button", { name: "Discard Loom Yard blockout draft" }).click();
  await confirmAction(page, "Discard draft");
  await expectDrafts([]);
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
    browserName,
  }, testInfo) => {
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
    const eraser = toolbar.getByRole("button", { name: "Eraser", exact: true });
    const freehand = toolbar.getByRole("button", { name: "Freehand", exact: true });
    const tabKey = tabThroughControls(browserName);
    await eraser.press(tabKey);
    await expect(freehand).toBeFocused();
    const eraserBounds = await eraser.boundingBox();
    const freehandBounds = await freehand.boundingBox();
    const gap = freehandBounds.x - (eraserBounds.x + eraserBounds.width);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(20);
    expect(freehandBounds.y).toBe(eraserBounds.y);
    for (const group of ["Canvas tools", "Area tool"]) {
      const gaps = await toolbar
        .getByRole("group", { name: group })
        .locator("button svg")
        .evaluateAll((icons) => {
          const bounds = icons.map((icon) => icon.getBoundingClientRect());
          return bounds.slice(1).map((icon, i) => icon.left - bounds[i].right);
        });
      expect(gaps).toEqual(group === "Canvas tools" ? [6, 6, 6, 6] : [6, 6, 6]);
    }
    await expect(toolbar.getByText("Paint · Solid ground", { exact: true })).toHaveCount(0);
    await expect(freehand).toHaveAttribute("aria-pressed", "true");
    await fit.focus();
    const sprites = modes.getByRole("button", { name: "Sprites", exact: true });
    const tabPadding = width <= 1100 ? 6 : 9;
    for (const tab of await modes.getByRole("button").all()) {
      await tab.hover();
      await expect(tab).toHaveCSS("padding-inline-start", `${tabPadding}px`);
      await expect(tab).toHaveCSS("padding-inline-end", `${tabPadding}px`);
    }
    const spritesBounds = await sprites.boundingBox();
    const firstDivider = await toolbar.locator(".scene-tool-divider").first().boundingBox();
    const select = toolbar.getByRole("button", { name: "Select", exact: true });
    const selectBorder = await select.locator("svg").boundingBox();
    expect(firstDivider.x - (spritesBounds.x + spritesBounds.width)).toBe(
      selectBorder.x - (firstDivider.x + firstDivider.width),
    );
    await toolbar.screenshot({ path: testInfo.outputPath("scene-tools.png") });
    const editorBounds = await editor.boundingBox();
    const stageBounds = await stage.boundingBox();
    const sceneInspector = editor.getByRole("complementary", { name: "Scene inspector" });
    const inspectorBounds = await sceneInspector.boundingBox();
    const footer = editor.locator(".scene-viewbar");
    const footerBounds = await footer.boundingBox();
    expect(toolbarBounds.x).toBe(editorBounds.x);
    expect(toolbarBounds.width).toBe(stageBounds.width);
    expect(stageBounds.x).toBe(editorBounds.x);
    expect(stageBounds.y).toBe(toolbarBounds.y + toolbarBounds.height);
    expect(footerBounds.y).toBe(stageBounds.y + stageBounds.height);
    expect(footerBounds.width).toBe(stageBounds.width);
    const headerBounds = await sceneCommands(page).boundingBox();
    expect(inspectorBounds.y).toBe(headerBounds.y + headerBounds.height);
    expect(inspectorBounds.y).toBe(toolbarBounds.y);
    expect(inspectorBounds.y + inspectorBounds.height).toBe(footerBounds.y + footerBounds.height);
    expect(inspectorBounds.x).toBe(stageBounds.x + stageBounds.width);
    await expect(sceneInspector.getByText("Inspector", { exact: true })).toHaveCount(0);
    const terrainHeading = sceneInspector.getByRole("heading").first();
    await expect(terrainHeading).toHaveText("Terrain");
    const terrainBounds = await terrainHeading.boundingBox();
    const help = sceneInspector.getByRole("button", { name: "Terrain help" });
    const note = sceneInspector.getByRole("note", { name: "Terrain behavior in Play" });
    await expect(note).toBeHidden();
    await help.press("Enter");
    await expect(note).toContainText("Solid terrain blocks movement.");
    await expect(note).toBeInViewport({ ratio: 1 });
    expect(await terrainHeading.boundingBox()).toEqual(terrainBounds);
    await page.keyboard.press("Escape");
    await expect(note).toBeHidden();
    await expect(help).toBeFocused();
    await select.click();
    await expect(select).toHaveAttribute("aria-pressed", "true");
    await expect(toolbar.getByText("Select and move", { exact: true })).toHaveCount(0);
    const commands = toolbar.getByRole("group", { name: "Selection actions" });
    await expect(commands.getByRole("button")).toHaveCount(5);
    const dividerGaps = await toolbar.locator(".scene-tool-divider").evaluateAll((dividers) =>
      dividers.map((divider) => {
        const previous = Array.from(divider.previousElementSibling.querySelectorAll("button")).at(
          -1,
        );
        const left = (previous.querySelector("svg") ?? previous).getBoundingClientRect();
        const right = divider.nextElementSibling
          .querySelector("button svg")
          .getBoundingClientRect();
        const line = divider.getBoundingClientRect();
        return [Math.round(line.left - left.right), Math.round(right.left - line.right)];
      }),
    );
    expect(dividerGaps).toEqual([
      [9, 9],
      [9, 9],
      [9, 9],
    ]);
    expect(await freehand.boundingBox()).toEqual(freehandBounds);
    const clear = commands.getByRole("button", { name: "Clear" });
    await expect(clear).toBeInViewport({ ratio: 1 });
    const clearBounds = await clear.boundingBox();
    expect(clearBounds.x + clearBounds.width).toBeLessThanOrEqual(inspectorBounds.x);
    expect(await terrainHeading.boundingBox()).toEqual(terrainBounds);
    expect(await stage.boundingBox()).toEqual(stageBounds);
    await toolbar.getByRole("button", { name: "Brush", exact: true }).click();
    await expect(footer.getByRole("button", { name: "Fit scene", exact: true })).toBeVisible();
    await expect(
      footer.getByRole("button", { name: "Collision overlay", exact: true }),
    ).toBeHidden();
    await openCellInfo(page);
    await expect(sceneInspector.locator(".scene-coordinates")).toHaveText("Tile -");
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
    await canvas.press(`Shift+${tabKey}`);
    await page.keyboard.press(tabKey);
    await expect(canvas).toBeFocused();
    expect(await canvas.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe("solid");
    const view = await stage.boundingBox();
    await toggleCollisionOverlay(page);
    expect(await stage.boundingBox()).toEqual(view);
    const cell = await tilePoint(page, 2, 2);
    await page.mouse.move(cell.x, cell.y);
    const collision = page.getByLabel("Cell collision");
    await expect(page.locator(".scene-cell-info .scene-coordinates")).toHaveText("Tile 2, 2");
    await expect(collision).toHaveText("Open");
    await page.mouse.click(cell.x, cell.y);
    await expect(
      page.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
    ).toBeVisible();
    await expect(page.locator(".scene-cell-info .scene-coordinates")).toHaveText("Tile 2, 2");
    await expect(collision).toHaveText("Blocked");
    expect(await stage.boundingBox()).toEqual(view);
    await canvas.press("Control+z");
    await expect(page.locator(".scene-cell-info .scene-coordinates")).toHaveText("Tile 2, 2");
    await expect(collision).toHaveText("Open");
    await toggleCollisionOverlay(page);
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
    await sprites.press("Enter");
    await expect(sprites).toBeFocused();
    await expect(sprites).toHaveAttribute("aria-pressed", "true");
    const labelOffset = await sprites.evaluate((button) => {
      const range = document.createRange();
      range.selectNodeContents(button);
      const label = range.getBoundingClientRect();
      const tab = button.getBoundingClientRect();
      return (label.left + label.right - tab.left - tab.right) / 2;
    });
    expect(Math.abs(labelOffset)).toBeLessThan(0.5);
    await expect(sceneInspector.getByRole("region", { name: "Project sprites" })).toBeVisible();
    expect(await modes.boundingBox()).toEqual(modeBounds);
    const cancelPreview = toolbar.getByRole("button", { name: "Cancel preview", exact: true });
    const cancelIcon = cancelPreview.locator("svg");
    await expect(cancelPreview).toBeVisible();
    await expect(cancelPreview).toBeDisabled();
    const emptyHint = "Place a sprite preview first.";
    const disabledTooltip = toolbar.getByRole("tooltip", {
      name: `Cancel preview · ${emptyHint}`,
      exact: true,
    });
    await expect(cancelPreview).toHaveAccessibleDescription(emptyHint);
    await cancelPreview.hover();
    await expect(disabledTooltip).toBeInViewport({ ratio: 1 });
    await page.mouse.move(cell.x, cell.y);
    await sprites.press(tabKey);
    await expect(cancelPreview).toBeFocused();
    await expect(disabledTooltip).toBeVisible();
    await cancelPreview.press("Enter");
    await expect(cancelPreview).toBeDisabled();
    expect(await cancelIcon.boundingBox()).toEqual(selectBorder);
    await sceneInspector.getByRole("button", { name: "Courier", exact: true }).click();
    await expect(cancelPreview).toBeDisabled();
    await page.mouse.click(cell.x, cell.y);
    await expect(cancelPreview).toBeEnabled();
    expect(await toolbar.locator(".scene-tool-divider").boundingBox()).toEqual(firstDivider);
    expect(await cancelIcon.boundingBox()).toEqual(selectBorder);
    await toolbar.screenshot({ path: testInfo.outputPath("sprite-preview-tools.png") });
    const cancelTooltip = toolbar.getByRole("tooltip", { name: "Cancel preview", exact: true });
    await cancelPreview.hover();
    await expect(cancelTooltip).toBeVisible();
    await page.mouse.move(cell.x, cell.y);
    await expect(cancelTooltip).toBeHidden();
    await sprites.press(tabKey);
    await expect(cancelPreview).toBeFocused();
    await expect(cancelTooltip).toBeVisible();
    await cancelPreview.press("Enter");
    await expect(cancelPreview).toBeDisabled();
    await expect(cancelPreview).toHaveAccessibleDescription(emptyHint);
    expect(await cancelIcon.boundingBox()).toEqual(selectBorder);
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
    await expect(page.getByTitle(/^Unsaved .*artwork/)).toBeVisible();
    await artworkCanvas.press("Control+s");
    await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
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
  browserName,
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
  await page.keyboard.press(`Shift+${tabThroughControls(browserName)}`);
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
  const sceneHeading = page
    .locator(".scene-width-gate")
    .getByRole("heading", { name: title, exact: true });
  await expect(sceneHeading).toBeFocused();
  await expect(sceneHeading).toHaveCSS("outline-style", "solid");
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
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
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
  await expect(page.getByTitle(/^Unsaved .*artwork/)).toBeVisible();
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
  await expect(page.getByTitle(/^Unsaved .*artwork/)).toBeVisible();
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

test("switches rooms and opens scene actions from the shared Scene header", async ({
  page,
  workspace,
  browserName,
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
  const profile = sceneTypeField(page);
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
    await expect(header.getByRole("button", { name: "Scene settings", exact: true })).toHaveText(
      "",
    );
    await picker.press("Enter");
    await expect(current).toHaveAttribute("aria-current", "true");
    await expect(current.locator("svg")).toBeVisible();
    await expect(pump).toBeVisible();
    await page.keyboard.press(tabThroughControls(browserName));
    await expect(current).toBeFocused();
    await current.press("Escape");
    await expect(picker).toBeFocused();
    await expect(rooms).toBeHidden();

    await actions.press("Enter");
    await expect(rename).toBeVisible();
    await expect(profile).toHaveValue("top-down");
    await rename.focus();
    await page.keyboard.press(tabThroughControls(browserName));
    await expect(profile).toBeFocused();
    await expect(profile.locator("option")).toHaveText(["Logo", "Platformer", "Top Down 2D"]);
    await expect(
      header.getByRole("button", { name: "Export to Tiled", exact: true }),
    ).toHaveAccessibleDescription("");
    await expect(header.getByText("Exports the last saved scene")).toHaveCount(0);
    await rename.press("Escape");
    await expect(actions).toBeFocused();
  }

  await editing.getByRole("button", { name: "Artwork", exact: true }).click();
  await actions.press("Enter");
  await page.screenshot({ path: testInfo.outputPath("scene-type-1440x900.png") });
  await profile.selectOption("platformer");
  await expect(profile).toHaveValue("platformer");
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
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  expect((await snapshot(page)).project.scenes[0].blockout.profile).toBe("platformer");
  await editing.getByRole("button", { name: "Artwork", exact: true }).click();
  await picker.press("Enter");
  await page.screenshot({ path: testInfo.outputPath("scene-picker-1440x900.png") });
  await pump.press("Enter");
  const heading = header.getByRole("heading", { name: "Pump House", exact: true });
  await expect(heading).toBeFocused();
  await expect(heading).toHaveCSS("outline-style", "solid");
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
  const back = header.getByRole("button", { name: "World map", exact: true });
  const selectedCard = card("Pump House");
  await back.click();
  await expect(selectedCard).toBeFocused();
  await expect(selectedCard).toHaveAttribute("aria-pressed", "true");
  await expect(selectedCard).toHaveCSS("outline-style", "none");

  await selectedCard.press("Enter");
  await expect(heading).toBeFocused();
  await back.press("Enter");
  await expect(selectedCard).toBeFocused();
  await expect(selectedCard).toHaveAttribute("aria-pressed", "true");
  await expect(selectedCard).toHaveCSS("outline-style", "solid");
});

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
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 8, y: 7, width: 1, height: 1 },
  ]);
  await fit.click();
  await expect.poll(() => plane.boundingBox()).toEqual(original);
});

test("saves a Logo scene type and previews only its artwork after reopening", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const room = (await snapshot(page)).project.scenes.find((scene) => scene.art);
  await page
    .getByLabel("World map canvas")
    .getByRole("button", { name: room.name, exact: true })
    .press("Enter");
  await sceneActionsMenu(page).click();
  await sceneTypeField(page).selectOption("logo");
  await sceneTypeField(page).press("Escape");
  await expect(page.getByLabel("Collision override", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Save blockout", exact: true }).click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  await page.reload();
  await sceneActionsMenu(page).click();
  await expect(sceneTypeField(page)).toHaveValue("logo");
  await sceneTypeField(page).press("Escape");
  const play = sceneCommands(page).getByRole("button", { name: "Play scene", exact: true });
  await play.click();
  const preview = page.getByRole("region", { name: "Logo preview" });
  await expect(preview.locator("img.background")).toBeVisible();
  await expect(preview.locator("img.background")).toHaveCSS("image-rendering", "pixelated");
  await expect(page.getByRole("img", { name: "Player" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "D-pad" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Close playtest" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(play).toBeFocused();
});
