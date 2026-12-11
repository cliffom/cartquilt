import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import {
  artworkImportsTrigger,
  chooseEditingMode,
  showSceneInspector,
} from "./helpers/scene-controls.mjs";

test("matches the World and Scene Play button styles", { tag: "@platform-parity" }, async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const appearance = (button) =>
    button.evaluate((element) => {
      const { backgroundColor, borderColor, borderRadius, color } = getComputedStyle(element);
      return { backgroundColor, borderColor, borderRadius, color };
    });
  const worldPlay = page.getByRole("button", { name: "Play World", exact: true });
  const worldResting = await appearance(worldPlay);
  await worldPlay.hover();
  const worldHover = await appearance(worldPlay);

  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const scenePlay = page.getByRole("button", { name: "Play scene", exact: true });
  await expect(scenePlay).toBeInViewport({ ratio: 1 });
  expect(await appearance(scenePlay)).toEqual(worldResting);
  await scenePlay.hover();
  expect(await appearance(scenePlay)).toEqual(worldHover);
});

test("shares dialog styling and import launcher focus across desks and pickers", {
  tag: "@platform-parity",
}, async ({ page, workspace, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorld(page, workspace);
  const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
  const exportWorld = button("Export World to Tiled");
  const worldExport = page.getByRole("dialog", { name: "Export World to Tiled" });
  const appearance = (dialog) =>
    dialog.evaluate((element) => ({
      background: getComputedStyle(element).backgroundColor,
      border: getComputedStyle(element).borderColor,
      backdrop: getComputedStyle(element, "::backdrop").backgroundColor,
    }));
  const cancelButton = (dialog) => button("Cancel", dialog);
  const cancelAppearance = (dialog) =>
    cancelButton(dialog).evaluate((element) => ({
      height: element.getBoundingClientRect().height,
      background: getComputedStyle(element).backgroundColor,
      border: getComputedStyle(element).borderColor,
    }));

  await exportWorld.press("Enter");
  await expect(worldExport).toBeInViewport({ ratio: 1 });
  await expect(cancelButton(worldExport)).toBeInViewport({ ratio: 1 });
  const surface = await appearance(worldExport);
  const cancel = await cancelAppearance(worldExport);
  expect(cancel.height).toBeGreaterThanOrEqual(32);
  await page.keyboard.press("Escape");
  await expect(worldExport).toBeHidden();
  await expect(exportWorld).toBeFocused();

  await page.setViewportSize({ width: 1024, height: 768 });
  await button("Open scene").click();
  const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  for (const [mode, picker, action] of [
    ["Artwork", "Tiles", "Import artwork"],
    ["Sprites", "Project sprites", "Import sprite"],
  ]) {
    await chooseEditingMode(page, mode);
    const region = page.getByRole("region", { name: picker, exact: true });
    const launcher = artworkImportsTrigger(page, picker);
    const importAction = button(action, region);
    const manageAction = button("Manage imports", region);
    await expect(launcher).toBeInViewport({ ratio: 1 });
    await launcher.press("Enter");
    await page.keyboard.press(tab);
    await expect(importAction).toBeFocused();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: action, exact: true });
    await expect(dialog).toBeInViewport({ ratio: 1 });
    expect(await appearance(dialog)).toEqual(surface);
    expect(await cancelAppearance(dialog)).toEqual(cancel);
    await cancelButton(dialog).click();
    await expect(launcher).toBeFocused();

    await launcher.press("Enter");
    await manageAction.click();
    const manager = page.getByRole("dialog", { name: "Manage imports", exact: true });
    await expect(manager).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(manager).toBeHidden();
    await expect(launcher).toBeFocused();
  }

  await showSceneInspector(page, "Details");
  const resize = button("Resize room…");
  await resize.press("Enter");
  const room = page.getByRole("dialog", { name: "Resize room", exact: true });
  await expect(room).toBeInViewport({ ratio: 1 });
  expect(await appearance(room)).toEqual(surface);
  expect(await cancelAppearance(room)).toEqual(cancel);
  await cancelButton(room).click();
  await expect(resize).toBeFocused();
});

test("restores focus when the first sprite import removes the empty picker action", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.route("**/api/artwork-assets", async (route) => {
    const response = await route.fetch();
    const assets = await response.json();
    await route.fulfill({
      response,
      json: assets.filter(({ id }) => id !== "starter:courier"),
    });
  });
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Sprites");
  const region = page.getByRole("region", { name: "Project sprites", exact: true });
  const primary = region.getByRole("button", { name: "Import sprite", exact: true });
  await expect(primary).toHaveAttribute("data-variant", "primary");
  await primary.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Import sprite", exact: true });
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(primary).toBeFocused();

  await primary.press("Enter");
  await dialog
    .getByLabel("PNG image")
    .setInputFiles(join(workspace.folder, "threadvale", "courier.png"));
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(primary).toBeHidden();
  await expect(artworkImportsTrigger(page, "Project sprites")).toBeFocused();
});

test("keeps both pickers' import actions reachable without CSS anchors", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (property, value) =>
      property === "position-anchor" ? false : supports(property, value);
  });
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  for (const [mode, picker, action] of [
    ["Artwork", "Tiles", "Import artwork"],
    ["Sprites", "Project sprites", "Import sprite"],
  ]) {
    await chooseEditingMode(page, mode);
    const region = page.getByRole("region", { name: picker, exact: true });
    await expect(artworkImportsTrigger(page, picker)).toBeHidden();
    for (const label of [action, "Manage imports"]) {
      const launcher = region.getByRole("button", { name: label, exact: true });
      await expect(launcher).toBeInViewport({ ratio: 1 });
      await launcher.press("Enter");
      const dialog = page.getByRole("dialog", { name: label, exact: true });
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(launcher).toBeFocused();
    }
  }
});

test("keeps the World Export footer reachable below a long scene list", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await page.setViewportSize({ width: 1024, height: 480 });
  await openWorld(page, workspace, ({ scenes }) => {
    for (let index = 1; index <= 24; index++) {
      scenes.push({
        id: `annex-${index}`,
        name: `Annex ${index}`,
        width: 20,
        height: 14,
        actors: [],
        world: { x: index * 25, y: 30 },
      });
    }
  });
  await page.getByRole("button", { name: "Export World to Tiled", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Export World to Tiled", exact: true });
  await dialog.getByRole("button", { name: "Export Tiled archive", exact: true }).focus();
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await expect(
    dialog.getByRole("button", { name: "Export Tiled archive", exact: true }),
  ).toBeInViewport({
    ratio: 1,
  });
  await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeInViewport({
    ratio: 1,
  });
});
