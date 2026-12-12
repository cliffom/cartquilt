import { checkControlLabel, checkWorldControlLabels } from "./helpers/control-label.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { snapshot, projectURL, reopenWorld } from "./helpers/project.mjs";
import { tilePoint } from "./helpers/canvas.mjs";
import {
  chooseWorkbenchOption,
  chooseCollisionBrush,
  switchScene,
} from "./helpers/scene-controls.mjs";
const button = (parent, name) => parent.getByRole("button", { name, exact: true });
const overview = (page) => page.getByRole("radio", { name: "World overview", exact: true });
const settings = (page) => page.getByRole("dialog", { name: "World settings", exact: true });
async function save(dialog) {
  await button(dialog, "Save settings").press("Enter");
  await expect(dialog).toBeHidden();
}
test.describe("high-density controls", () => {
  test.use({ deviceScaleFactor: 2 });
  test("centers the New scene icon and label together", { tag: "@platform-parity" }, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    await checkControlLabel(button(page, "New scene"), { horizontal: true, includeIcon: true });
  });
});

for (const size of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(
    `authors named World entry, filters and checks by keyboard at ${size.width}px`,
    { tag: "@platform-parity" },
    async ({ page, workspace }, testInfo) => {
      await page.setViewportSize(size);
      await openWorld(page, workspace, undefined, "world-options");
      await checkWorldControlLabels(page);
      const open = button(page, "World settings");
      await open.press("Enter");
      const d = settings(page);
      await expect(d.getByLabel("Settings section")).toBeFocused();
      await expect(button(d, "Cancel")).toBeInViewport();
      const scroll = await d.locator(".world-settings-scroll").boundingBox();
      const footer = await button(d, "Cancel").boundingBox();
      expect(scroll.y + scroll.height).toBeLessThanOrEqual(footer.y);
      await page.screenshot({ path: testInfo.outputPath("world-settings.png") });
      await d.getByLabel("Starting scene").selectOption("pump");
      await d.getByLabel("Starting location").selectOption("dock");
      await save(d);
      await expect(open).toBeFocused();
      await reopenWorld(page);
      await button(page, "Play World").press("Enter");
      const play = page.getByRole("dialog");
      await expect(play.getByRole("heading", { name: "Pump House" })).toBeVisible();
      const player = play.getByRole("img", { name: "Player", exact: true });
      await expect(player).toHaveCSS("--player-x", "16");
      await expect(player).toHaveCSS("--player-y", "32");
      await expect(player).toHaveAttribute("data-facing", "right");
      expect((await player.boundingBox()).width).toBeGreaterThan(5);
      expect(await play.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      if (size.width < 600) {
        const pad = await play.getByRole("group", { name: "D-pad" }).boundingBox();
        const start = await button(play, "Start (Pause)").boundingBox();
        const face = await play.getByRole("group", { name: "Face buttons" }).boundingBox();
        expect(start.x).toBeGreaterThanOrEqual(pad.x + pad.width);
        expect(start.x + start.width).toBeLessThanOrEqual(face.x);
      }
      await page.screenshot({ path: testInfo.outputPath("play-world.png") });
      await page.keyboard.press("Escape");
      await expect(button(page, "Play World")).toBeFocused();
      const revision = (await snapshot(page)).revision;
      await overview(page).check();
      await page.locator("summary").filter({ hasText: "World view" }).press("Enter");
      await chooseWorkbenchOption(button(page, "Filter by region"), "canal");
      await chooseWorkbenchOption(button(page, "Filter by floor"), "ground");
      const map = page.getByLabel("World map canvas");
      await expect(map.locator("[data-scene]")).toHaveCount(1);
      await page.getByLabel("Compact thumbnails").check();
      await page.getByLabel("Connection labels").check();
      await button(map, "Sluice Walk").click();
      await button(page, "Go to Pump House · Dock").press("Enter");
      await expect(button(map, "Pump House")).toBeFocused();
      await overview(page).check();
      await expect(button(page, "Filter by region")).toHaveAttribute("data-choice-value", "");
      await expect(button(page, "Filter by floor")).toHaveAttribute("data-choice-value", "");
      await expect(page.getByLabel("Compact thumbnails")).toBeChecked();
      await button(page, "Clear filters").press("Enter");
      await expect(map.locator("[data-scene]")).toHaveCount(3);
      await expect(map.locator(".map-line-label")).toHaveText("Pump door", { ignoreCase: true });
      expect(
        await map.locator(".map-line").evaluate((el) => getComputedStyle(el, "::after").content),
      ).toBe('""');
      expect((await snapshot(page)).revision).toBe(revision);
      await button(map, "Sluice Walk").click();
      await overview(page).check();
      const checks = page.locator("summary").filter({ hasText: "Traversal checks" });
      await checks.press("Enter");
      if (size.width === 1440) {
        await page.getByRole("complementary", { name: "World inspector" }).screenshot({
          path: testInfo.outputPath("world-filters-checks.png"),
        });
      }
      const showStart = button(page, "Show starting scene · Pump House");
      await expect(showStart.getByText("Starting scene", { exact: true })).toBeVisible();
      await checks.press("Tab");
      await expect(showStart).toBeFocused();
      await expect(showStart).toHaveCSS("outline-style", "solid");
      await showStart.press("Enter");
      await expect(button(map, "Pump House")).toBeFocused();
      await expect(button(map, "Pump House")).toHaveAttribute("aria-pressed", "true");
      await overview(page).check();
      const unreachable = page.getByRole("region", { name: "Unreachable scenes" });
      const blocked = page.getByRole("region", { name: "Blocked entrances" });
      await expect(unreachable.getByText("Gauge Tower", { exact: true })).toBeVisible();
      const showTower = button(unreachable, "Show scene · Gauge Tower");
      await expect(showTower).toHaveText("");
      await expect(showTower.locator("svg")).toBeVisible();
      await showStart.press("Tab");
      await expect(button(unreachable, "Show scene · Sluice Walk")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(showTower).toBeFocused();
      await expect(showTower).toHaveCSS("outline-style", "solid");
      await expect(page.getByRole("tooltip", { name: "Show scene", exact: true })).toBeVisible();
      await showTower.press("Enter");
      await expect(button(map, "Gauge Tower")).toBeFocused();
      await button(page, "Scene gameplay settings").press("Enter");
      const sd = page.getByRole("dialog");
      await sd.getByLabel("Deliberately isolated scene").check();
      await save(sd);
      await expect(button(page, "Scene gameplay settings")).toBeFocused();
      await overview(page).check();
      await expect(showTower).toHaveCount(0);
      await button(blocked, "Edit entrance · Gauge Tower · Sill is on a blocked tile.").press(
        "Enter",
      );
      await expect(page.getByRole("dialog").getByLabel("Name", { exact: true })).toHaveValue(
        "Sill",
      );
    },
  );
}
test("reveals a filtered scene when moving its card or returning from the scene editor", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, undefined, "world-options");
  const map = page.getByLabel("World map canvas");
  const pump = button(map, "Pump House");
  await pump.click();
  await overview(page).check();
  await page.getByText("World view", { exact: true }).click();
  const filter = button(page, "Filter by region");
  await chooseWorkbenchOption(filter, "canal");
  await expect(pump).toHaveCount(0);
  await page.getByRole("radio", { name: "Scene details" }).check();
  await page.getByLabel("Scene actions", { exact: true }).press("Enter");
  await button(page, "Move on map").press("Enter");
  await expect(pump).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await expect(pump).toBeFocused();
  await overview(page).check();
  await chooseWorkbenchOption(filter, "canal");
  await button(map, "Sluice Walk").click();
  await button(page, "Open scene").click();
  await switchScene(page, "Pump House");
  await button(page, "World map").press("Enter");
  await expect(pump).toBeFocused();
});

test("scene-only edits preserve legacy settings and the starting scene can follow the first room", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await button(page.getByLabel("World map canvas"), "Willow Bank").click();
  await button(page, "Scene gameplay settings").click();
  const scene = page.getByRole("dialog");
  await scene.getByLabel("Deliberately isolated scene").check();
  await save(scene);
  const { project } = await snapshot(page);
  expect(project.settings).toBeUndefined();
  await button(page, "World settings").click();
  const d = settings(page);
  const start = d.getByLabel("Starting scene");
  await expect(start).toHaveValue("");
  await start.selectOption(project.scenes[0].id);
  await expect(start).toHaveValue(project.scenes[0].id);
  await save(d);
  expect((await snapshot(page)).project.settings.start.sceneId).toBe(project.scenes[0].id);
  await button(page, "World settings").click();
  await start.selectOption("");
  await expect(start).toHaveValue("");
  await save(d);
  expect((await snapshot(page)).project.settings.start).toBeUndefined();
});

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [390, 844],
]) {
  test(`inspector actions follow the selected scene at ${width}px`, async ({
    page,
    workspace,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    await openWorld(page, workspace);
    const map = page.getByLabel("World map canvas");
    const card = button(map, "Willow Bank");
    await card.click();
    const inspector = page.getByRole("complementary", { name: "World inspector" });
    const scene = inspector.getByRole("region", { name: "Willow Bank" });
    const action = button(scene, "Scene gameplay settings");
    const header = page.locator(".world-map-toolbar");
    const commands = header.getByRole("group", { name: "World actions" });
    const exportWorld = button(commands, "Export World to Tiled");
    const world = button(commands, "World settings");
    const play = button(commands, "Play World");
    const routes = button(commands, "Playtest routes");
    for (const control of [exportWorld, world, play, routes]) {
      await expect(control).toHaveAttribute("aria-haspopup", "dialog");
      await expect(control).toHaveText("");
      await expect(control).toBeInViewport();
    }
    const fit = button(header, "Fit all scenes in view");
    const fitBox = await fit.boundingBox();
    const exportBox = await exportWorld.boundingBox();
    const settingsBox = await world.boundingBox();
    const playBox = await play.boundingBox();
    const routesBox = await routes.boundingBox();
    expect(exportBox.x).toBeGreaterThan(fitBox.x + fitBox.width);
    expect(settingsBox.x).toBeGreaterThan(exportBox.x + exportBox.width);
    expect(playBox.x).toBeGreaterThan(settingsBox.x + settingsBox.width);
    expect(routesBox.x).toBeGreaterThan(playBox.x + playBox.width);
    expect(routesBox.y).toBe(playBox.y);
    expect(playBox.y).toBe(settingsBox.y);
    expect(settingsBox.y).toBe(fitBox.y);
    await fit.press("ArrowRight");
    await expect(exportWorld).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(world).toBeFocused();
    await expect(commands.getByRole("tooltip", { name: "World settings" })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(play).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(routes).toBeFocused();
    await expect(action).toHaveAttribute("aria-haspopup", "dialog");
    await expect(action).toHaveCSS("border-top-style", "solid");
    await expect(action).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(action).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await card.click();
    expect((await action.boundingBox()).width).toBeCloseTo((await scene.boundingBox()).width, 0);
    await action.scrollIntoViewIfNeeded();
    await expect(action).toBeInViewport();
    expect(await inspector.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(map.locator(".world-image img").first()).toHaveCSS("image-rendering", "pixelated");
    await page.screenshot({ path: testInfo.outputPath("scene-inspector.png") });

    const detailScope = inspector.getByRole("radio", { name: "Scene details" });
    await expect(detailScope).toBeChecked();
    await detailScope.press("ArrowLeft");
    await expect(overview(page)).toBeChecked();
    await expect(card).toHaveAttribute("aria-pressed", "true");
    await expect(action).toBeHidden();
    for (const label of ["World view", "Traversal checks", "World connections"]) {
      await expect(inspector.getByText(label, { exact: true })).toBeVisible();
    }
    await overview(page).press("ArrowRight");
    await expect(detailScope).toBeChecked();
    await expect(inspector.getByText("World connections", { exact: true })).toBeHidden();
    await action.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Scene gameplay settings" });
    await expect(dialog.getByRole("heading", { name: "Willow Bank" })).toBeVisible();
    await expect(dialog.getByLabel("Settings section")).toBeFocused();
    await dialog.getByLabel("Set scene camera bounds").check();
    const boundsWidth = dialog.getByLabel("Bounds width (tiles)");
    await expect(boundsWidth).toHaveCSS("background-color", "rgb(20, 26, 27)");
    await boundsWidth.fill("");
    await expect(boundsWidth).toHaveValue("");
    await page.keyboard.press("Escape");
    await expect(action).toBeFocused();
    await expect(action).toHaveCSS("outline-style", "solid");
    await action.click();
    await button(dialog, "Cancel").click();
    await expect(action).toBeFocused();

    await card.press("Escape");
    await expect(button(inspector, "Scene gameplay settings")).toHaveCount(0);
    await expect(world).toBeVisible();
    await expect(overview(page)).toBeChecked();
    await expect(detailScope).toBeDisabled();
    await page.screenshot({ path: testInfo.outputPath("world-overview.png") });
  });
}
for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [390, 844],
]) {
  test(`settings fields, drafts and actions stay usable at ${width}px`, async ({
    page,
    workspace,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    await openWorld(page, workspace, undefined, "world-options");
    await button(page, "World settings").press("Enter");
    const d = settings(page);
    const section = d.getByLabel("Settings section");
    await section.selectOption("cameras");
    await d.getByLabel("Camera mode").selectOption("fixed");
    await expect(d.getByLabel("Dead zone width (px)")).toHaveCount(0);
    await d.getByLabel("Camera mode").selectOption("follow");
    const widthField = d.getByLabel("Dead zone width (px)");
    await expect(widthField).toHaveValue("16");
    // A separate document keeps the workbench's global box-sizing reset out of this check.
    const standalone = await page.context().newPage();
    try {
      await standalone.setViewportSize({ width, height });
      const label = await widthField.evaluate((input) => input.closest("label").outerHTML);
      await standalone.setContent(`<!doctype html><main class="editor-theme">${label}</main>`);
      await standalone.addStyleTag({ path: "web/src/workbench/ui/controls.css" });
      const number = standalone.getByRole("spinbutton");
      await expect(number).toHaveCSS(
        "background-color",
        await widthField.evaluate((el) => getComputedStyle(el).backgroundColor),
      );
      await standalone.keyboard.press("Tab");
      await expect(number).toBeFocused();
      await expect(number).toHaveCSS("outline-style", "solid");
      await number.fill("");
      await number.press("Tab");
      expect(await number.evaluate((el) => el.validity.valueMissing)).toBe(true);
      await expect(number).toHaveCSS("border-top-color", "rgb(255, 185, 173)");
      await number.evaluate((el) => {
        el.disabled = true;
      });
      await expect(number).toHaveCSS("cursor", "not-allowed");
      expect(
        await number.evaluate(
          (el) => el.getBoundingClientRect().width <= el.parentElement.clientWidth,
        ),
      ).toBe(true);
    } finally {
      await standalone.close();
    }
    for (const [id, create] of [
      ["regions", "New region"],
      ["floors", "New floor"],
    ]) {
      await section.selectOption(id);
      await button(d, create).press("Enter");
      await expect(d.getByLabel("Name", { exact: true })).toBeFocused();
      await expect(d.getByText("Unsaved changes", { exact: true })).toBeVisible();
    }
    await section.selectOption("presets");
    const layers = d.getByLabel("Starting artwork layers");
    const name = d.getByLabel("Name", { exact: true });
    await expect(layers).toHaveCSS(
      "background-color",
      await name.evaluate((el) => getComputedStyle(el).backgroundColor),
    );
    await layers.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(layers).toBeFocused();
    await expect(layers).toHaveCSS("outline-style", "solid");
    await expect(button(d, "Save settings")).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath("preset-fields.png") });
    await page.keyboard.press("Escape");
    await expect(button(page, "World settings")).toBeFocused();

    await button(page.getByLabel("World map canvas"), "Sluice Walk").click();
    await button(page, "Add exit").press("Enter");
    const exit = page.getByRole("dialog", { name: "Add exit" });
    await expect(exit.getByLabel("Name", { exact: true })).toBeFocused();
    const reverse = exit.getByLabel("Create return route");
    await reverse.press("Space");
    await expect(reverse).toBeChecked();
    await expect(exit.getByText("Unsaved changes", { exact: true })).toBeVisible();
    const label = reverse.locator("..");
    await expect(label).toHaveCSS("display", "flex");
    const inputBounds = await reverse.boundingBox(),
      row = await label.boundingBox();
    expect(inputBounds.width).toBeLessThan(24);
    expect(inputBounds.x - row.x).toBeLessThan(2);
    await exit.getByLabel("Return exit Y (tiles)").scrollIntoViewIfNeeded();
    await expect(button(exit, "Create exit")).toBeInViewport();
    expect(await exit.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("exit-fields.png") });
    await button(exit, "Cancel").click();
    await expect(button(page, "Add exit")).toBeFocused();
  });
}
test("presets copy dimensions and layers while saved scene profile references stay independent", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, undefined, "world-options");
  async function create(name) {
    await button(page, "New scene").press("Enter");
    const d = page.getByRole("dialog");
    await d.getByLabel("Scene name").fill(name);
    await expect(d.getByLabel("Scene preset")).toHaveValue("cabin");
    await button(d, "Create scene").press("Enter");
    await expect(d).toBeHidden();
  }
  await button(page, "World settings").click();
  const defaults = settings(page);
  await defaults.getByLabel("Default scene width (tiles)").fill("26");
  await save(defaults);
  await button(page, "New scene").press("Enter");
  const preview = page.getByRole("dialog");
  await preview.getByLabel("Scene preset").selectOption("");
  await expect(preview.getByLabel("Width (tiles)", { exact: true })).toHaveValue("26");
  await page.keyboard.press("Escape");
  await overview(page).check();
  await page.getByText("World view", { exact: true }).click();
  await chooseWorkbenchOption(button(page, "Filter by region"), "canal");
  await create("First cabin");
  await expect(button(page.getByLabel("World map canvas"), "First cabin")).toBeFocused();
  await button(page, "World settings").click();
  const d = settings(page);
  await d.getByLabel("Settings section").selectOption("presets");
  await d.getByLabel("Preset width (tiles)").fill("14");
  await d.getByLabel("Starting artwork layers").fill("Stone\nMoss");
  await save(d);
  await button(page, "New scene").press("Enter");
  await page.getByRole("dialog").getByLabel("Scene name").fill("Cancelled cabin");
  await page.getByRole("dialog").getByLabel("Width (tiles)", { exact: true }).fill("0");
  await button(page.getByRole("dialog"), "Create scene").click();
  await expect(page.getByRole("dialog").getByLabel("Width (tiles)", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await create("Second cabin");
  await reopenWorld(page);
  const { project } = await snapshot(page);
  const first = project.scenes.find((s) => s.name === "First cabin"),
    second = project.scenes.find((s) => s.name === "Second cabin");
  expect([first.width, second.width]).toEqual([12, 14]);
  expect(first.tileLayers.map((l) => l.name)).toEqual(["Floor", "Lights"]);
  expect(second.tileLayers.map((l) => l.name)).toEqual(["Stone", "Moss"]);
  expect(first.options.movement).toBe("slow");
});
test("a new platformer exit takes the player from Water Way to Forest with default settings", async ({
  page,
  workspace,
}) => {
  await openWorld(
    page,
    workspace,
    (project) => {
      const water = project.scenes[0];
      water.name = "Water Way";
      water.blockout.elements[0].y = 13;
      project.scenes.push({
        ...structuredClone(water),
        id: "forest",
        name: "Forest",
        world: { x: 400, y: 0 },
        entrances: [{ id: "a", name: "A", x: 2, y: 13 }],
      });
    },
    "forest-path",
  );
  await button(page.getByLabel("World map canvas"), "Water Way").click();
  await button(page, "Add exit").click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Name", { exact: true }).fill("Forest gate");
  await d.getByLabel("X (tiles)", { exact: true }).fill("7");
  await d.getByLabel("Y (tiles)", { exact: true }).fill("13");
  await d.getByLabel("Destination entrance").selectOption("forest/a");
  await button(d, "Create exit").click();
  await expect(d).toBeHidden();
  await reopenWorld(page);
  const { project } = await snapshot(page);
  expect(project.settings).toBeUndefined();
  const [exit] = project.scenes[0].exits;
  expect(exit.facing).toBeUndefined();
  expect(exit.velocity).toBeUndefined();
  await overview(page).check();
  await page.getByText("Traversal checks", { exact: true }).click();
  await expect(page.getByText("No traversal issues found.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Unreachable scenes" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Blocked entrances" })).toHaveCount(0);
  await button(page, "Play World").click();
  const play = page.getByRole("dialog", { name: "Playtest Water Way" });
  await expect(play.locator(".scene-marker-exit")).toBeVisible();
  await expect(play.getByRole("region", { name: "Playtest view" })).toBeFocused();
  await page.keyboard.down("ArrowRight");
  const forest = page.getByRole("dialog", { name: "Playtest Forest" });
  await expect(forest.getByRole("status")).toHaveText("Forest gate → Forest · A");
  await page.keyboard.up("ArrowRight");
  await expect(forest.getByRole("button", { name: "Open playtest info" })).toBeVisible();
});

test("World checks and Play World see the same unsaved entrance blocker", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, undefined, "world-options");
  const revision = (await snapshot(page)).revision;
  await button(page.getByLabel("World map canvas"), "Pump House").click();
  await button(page, "Open scene").click();
  await chooseCollisionBrush(page, "Force blocked");
  const dock = await tilePoint(page, 2, 4, 24);
  await page.mouse.click(dock.x, dock.y);
  await expect(button(page, "Save blockout")).toBeEnabled();
  await button(page, "World map").click();
  await overview(page).check();
  await page.getByText("Traversal checks", { exact: true }).click();
  const blocked = page.getByRole("region", { name: "Blocked entrances" });
  await expect(
    button(blocked, "Edit entrance · Pump House · Dock is on a blocked tile."),
  ).toBeVisible();
  await button(page, "Play World").click();
  await page.keyboard.down("ArrowRight");
  const play = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  const message = "Cannot enter Pump House. Dock is on a blocked tile.";
  await expect(play.getByRole("status")).toHaveText(message);
  await page.keyboard.up("ArrowRight");
  await expect(play.getByText("Check Playtest info", { exact: true })).toBeVisible();
  await play.getByRole("button", { name: "Open playtest info" }).press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Playtest info" }).getByText(message),
  ).toBeVisible();
  expect((await snapshot(page)).revision).toBe(revision);
});

test("reviewing a concurrent exit edit keeps untouched overrides and shows both saved values", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, undefined, "world-options");
  await button(page.getByLabel("World map canvas"), "Sluice Walk").click();
  await page.getByRole("button", { name: /^Pump door \(/ }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Name", { exact: true }).fill("Pump gate");
  await d.getByLabel("Override arrival facing").selectOption("");
  const original = await snapshot(page);
  const exit = { ...original.project.scenes[0].exits[0], facing: "left", velocity: "reset" };
  const response = await page.request.post(
    new URL("api/project/scenes/sluice/actions", projectURL(page)).href,
    {
      data: { baseRevision: original.revision, action: "exit", exit },
    },
  );
  expect(response.ok()).toBe(true);
  await button(d, "Save").click();
  await button(d, "Review latest").click();
  await expect(d.getByText("Facing · left · Velocity · reset")).toBeVisible();
  await expect(d.getByLabel("Override arrival facing")).toHaveValue("");
  await expect(d.getByLabel("Override arrival velocity")).toHaveValue("reset");
  await button(d, "Save").click();
  await expect(d).toBeHidden();
  const stored = (await snapshot(page)).project.scenes[0].exits[0];
  expect(stored).toMatchObject({ name: "Pump gate", velocity: "reset" });
  expect(stored.facing).toBeUndefined();
});

test("renames a movement profile with a jump height below 0.001 tiles", async ({
  page,
  workspace,
}) => {
  await openWorld(
    page,
    workspace,
    (project) => {
      Object.assign(project.settings.movements[0], { gravity: 1, launchSpeed: 0.1 });
    },
    "world-options",
  );
  const original = (await snapshot(page)).project.settings.movements[0];
  await button(page, "World settings").click();
  const d = settings(page);
  await d.getByLabel("Settings section").selectOption("movements");
  const height = Number(await d.getByLabel("Jump height (tiles)").inputValue());
  expect(height).toBeGreaterThan(0);
  expect(height).toBeLessThan(0.001);
  await d.getByLabel("Name", { exact: true }).fill("Small hop");
  await save(d);
  await reopenWorld(page);
  expect((await snapshot(page)).project.settings.movements[0]).toEqual({
    ...original,
    name: "Small hop",
  });
});

test("stale settings preserve the edited field and the competing revision", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, undefined, "world-options");
  await button(page, "World settings").press("Enter");
  const d = settings(page);
  await d.getByLabel("Settings section").selectOption("movements");
  const speed = d.getByLabel("Horizontal speed (px/s)");
  await speed.fill("");
  await expect(speed).toHaveValue("");
  await speed.fill("180");
  await expect(speed).toHaveAccessibleDescription("22.50 tiles/s");
  const initial = await snapshot(page);
  const response = await page.request.put(new URL("api/project/settings", projectURL(page)).href, {
    data: {
      baseRevision: initial.revision,
      settings: { ...initial.project.settings, velocity: "carry" },
    },
  });
  expect(response.ok()).toBe(true);
  await button(d, "Save settings").press("Enter");
  await expect(d.getByRole("alert")).toContainText("Another writer");
  const discard = button(d, "Discard draft and load latest");
  await discard.press("Enter");
  const confirmation = page.getByRole("alertdialog");
  await expect(button(confirmation, "Cancel")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(discard).toBeFocused();
  await expect(d.getByLabel("Horizontal speed (px/s)")).toHaveValue("180");
  const current = await snapshot(page);
  expect(current.project.settings.movements[0].speed).toBe(120);
  expect(current.project.settings.velocity).toBe("carry");
});

test("Forest Path creates a low-gravity scene profile and retries the jump from its authored start", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, undefined, "forest-path");
  await page
    .getByLabel("World map canvas")
    .getByRole("button", { name: "Forest Entryway" })
    .dblclick();
  const actions = page.getByRole("group", { name: "Scene actions", exact: true });
  const gear = button(actions, "Scene settings");
  const launch = button(actions, "Play scene");
  for (const control of [gear, launch]) {
    await expect(control).toHaveAttribute("aria-haspopup", "dialog");
  }
  await expect(gear).toHaveText("");
  await expect(launch).toHaveText("");
  await gear.press("ArrowRight");
  await expect(launch).toBeFocused();
  await gear.press("Enter");
  const d = page.getByRole("dialog");
  await button(d, "Create profile from current").press("Enter");
  await d.getByLabel("Name", { exact: true }).fill("Canopy jump");
  await d.getByLabel("Jump height (tiles)").fill("4");
  await d.getByLabel("Time to apex (seconds)").fill("0.32");
  await d.getByLabel("Advanced jump physics").check();
  await expect(d.getByLabel("Gravity (px/s²)")).toHaveValue("625");
  await save(d);
  await expect(gear).toBeFocused();
  await page.reload();
  const { project: p } = await snapshot(page);
  expect(p.scenes[0].options.movement).toBe(p.settings.movements[0].id);
  // Advance actual animation frames so a busy runner cannot trigger the playtest's
  // long-frame auto-pause or miss the brief apex between polling assertions.
  await page.clock.install();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  await button(page, "Play scene").press("Enter");
  const player = page.getByRole("img", { name: "Player", exact: true });
  await page.clock.runFor(600);
  await expect(player).toHaveCSS("--player-y", "104");
  await page.keyboard.press("Space");
  await page.clock.runFor(320);
  expect(
    Number(await player.evaluate((el) => el.style.getPropertyValue("--player-y"))),
  ).toBeLessThan(80);
  await page.clock.runFor(800);
  await expect(player).toHaveCSS("--player-y", "80");
  await button(page, "Restart").press("Enter");
  await page.clock.runFor(600);
  await expect(player).toHaveCSS("--player-x", "40");
  await expect(player).toHaveCSS("--player-y", "104");
  await page.keyboard.press("Escape");
  await expect(button(page, "Play scene")).toBeFocused();
});
test("return route cancellation and an invalid reverse exit leave the graph intact", async ({
  page,
  workspace,
}) => {
  await openWorld(
    page,
    workspace,
    (p) => {
      p.settings.returnRoute = true;
    },
    "world-options",
  );
  const map = page.getByLabel("World map canvas");
  await button(map, "Sluice Walk").click();
  const add = button(page, "Add exit");
  const before = await snapshot(page);
  await add.press("Enter");
  let d = page.getByRole("dialog");
  await expect(d.getByLabel("Create return route")).toBeChecked();
  await page.keyboard.press("Escape");
  expect((await snapshot(page)).revision).toBe(before.revision);
  await add.press("Enter");
  d = page.getByRole("dialog");
  await d.getByLabel("Name", { exact: true }).fill("Ladder");
  await d.getByLabel("X (tiles)", { exact: true }).fill("9");
  await d.getByLabel("Y (tiles)", { exact: true }).fill("9");
  await d.getByLabel("Destination entrance").selectOption("pump/dock");
  await d.getByLabel("Return exit X").fill("2");
  await d.getByLabel("Return exit Y").fill("4");
  await button(d, "Create exit").press("Enter");
  await expect(d.getByRole("alert")).toContainText("overlaps");
  expect((await snapshot(page)).revision).toBe(before.revision);
  await d.getByLabel("Return exit X").fill("1");
  await d.getByLabel("Override arrival facing").selectOption("left");
  await button(d, "Create exit").press("Enter");
  await expect(d).toBeHidden();
  await reopenWorld(page);
  const { project: p } = await snapshot(page);
  expect(p.scenes[0].exits.at(-1).facing).toBe("left");
  expect(p.scenes[1].exits[0].destination).toEqual({ sceneId: "sluice", entranceId: "landing" });
  await overview(page).check();
  await page.getByText("World view", { exact: true }).click();
  await page.getByLabel("Connection labels").check();
  const labels = map.locator(".map-line-label");
  await expect(labels).toHaveText(["Pump door", "Ladder", p.scenes[1].exits[0].name]);
  const boxes = await Promise.all((await labels.all()).map((label) => label.boundingBox()));
  for (let i = 1; i < boxes.length; i++)
    expect(boxes[i].y).toBeGreaterThanOrEqual(boxes[i - 1].y + boxes[i - 1].height - 0.1);
});

test("Scene Play uses its selected entrance independently of World start and restores its editor", async ({
  page,
  workspace,
}) => {
  await openWorld(
    page,
    workspace,
    (p) => {
      p.scenes[1].tileLayers = [
        {
          id: "floor",
          name: "Tiled floor",
          tiles: [{ tile: "floor", x: 1, y: 1, width: 4, height: 4 }],
        },
      ];
    },
    "world-options",
  );
  await button(page.getByLabel("World map canvas"), "Pump House").dblclick();
  const playFrom = button(page, "Play from entrance");
  await playFrom.click();
  const entrance = page.getByRole("button", { name: /Dock/ });
  await entrance.click();
  const dialog = page.getByRole("dialog", { name: "Playtest Pump House" });
  const player = dialog.getByRole("img", { name: "Player", exact: true });
  await expect(player).toHaveCSS("--player-y", "32");
  await expect(dialog.locator(".scene-playtest-room")).toHaveCSS("--camera-x", "-8");
  await expect(dialog.locator('[data-tile="floor"]')).toHaveCSS("image-rendering", "pixelated");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "Pump House", exact: true })).toBeVisible();
  const p = (await snapshot(page)).project;
  expect(p.settings.start.sceneId).toBe("sluice");
});

test("Scene settings keep a pending save across Escape and a narrow desk", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await button(page, "Open scene").press("Enter");
  const launcher = button(page, "Scene settings");
  await launcher.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Scene gameplay settings" });
  const isolated = dialog.getByLabel("Deliberately isolated scene");
  await isolated.check();
  let resume;
  const gate = new Promise((resolve) => {
    resume = resolve;
  });
  await page.route("**/api/project/settings", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await button(dialog, "Save settings").press("Enter");
    await expect(button(dialog, "Cancel")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(dialog).toBeHidden();
  } finally {
    resume();
  }
  await expect(page.locator(".world-settings-dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 1024, height: 768 });
  await launcher.press("Enter");
  await expect(isolated).toBeChecked();
  await button(dialog, "Cancel").press("Enter");
  await expect(launcher).toBeFocused();
});
