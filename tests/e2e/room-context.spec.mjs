import { expect, openWorld, test } from "./fixtures.mjs";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { confirmAction } from "./helpers/dialogs.mjs";
import {
  artworkLayerMenu,
  activeArtworkLayer,
  selectArtworkLayer,
} from "./helpers/artwork-layers.mjs";
import { historyButton } from "./helpers/history.mjs";
import { snapshot } from "./helpers/project.mjs";
import {
  chooseEditingMode,
  editingMode,
  sceneSaveState,
  switchScene,
} from "./helpers/scene-controls.mjs";
import { desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";

function layers() {
  return Array.from({ length: 12 }, (_, i) => ({
    id: "layer-" + i,
    name: "Layer " + i,
    tiles: [],
  }));
}
function camera(page) {
  return page.locator(".blockout-viewport").evaluate((view) => ({
    x: view.scrollLeft,
    y: view.scrollTop,
    zoom: document.querySelector(".scene-desk .zoom-level").textContent,
  }));
}
for (const size of desktopSizes) {
  test(`World and the picker resume each room at ${size.width} @platform-parity`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize(size);
    await openWorld(page, workspace, ({ scenes: [, loom] }) => {
      loom.tileLayers = layers();
    });
    const saved = await snapshot(page);
    const writes = [];
    page.on("request", (request) => {
      if (request.method() !== "GET") writes.push(request.url());
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const map = page.getByLabel("World map canvas");
    const card = (name) => map.getByRole("button", { name, exact: true });
    const heading = (name) => page.getByRole("heading", { name, exact: true });
    const back = button("World map");
    const willow = "Willow Bank";
    const loom = "Loom Yard";
    // Keep the transformed map card fully inside the canvas at every scale.
    await button("Zoom out").click();
    await card(willow).press("Enter");
    await expect(editingMode(page)).toHaveAccessibleName("Blockout");
    await chooseEditingMode(page, "Artwork");
    await button("Add artwork layer").click();
    const undo = historyButton(page, "Undo");
    const previousAction = await undo.getAttribute("aria-label");
    await chooseEditingMode(page, "Sprites", "keyboard");
    const actor = page.locator('[data-actor-id="courier"].scene-actor');
    await actor.press("Enter");
    await button("Zoom in").click();
    const view = page.locator(".blockout-viewport");
    const { x, y } = await view.boundingBox();
    await page.mouse.move(x + 24, y + 24);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(x + 60, y + 46, { steps: 3 });
    await page.mouse.up({ button: "middle" });
    await expect.poll(async () => (await camera(page)).x).toBeGreaterThan(0);
    const willowCamera = await camera(page);
    await back.press("Enter");
    await expectKeyboardFocus(card(willow));
    await card(loom).press("Enter");
    await expect(editingMode(page)).toHaveAccessibleName("Blockout");
    await chooseEditingMode(page, "Artwork", "keyboard");
    await selectArtworkLayer(page, "layer-5");
    const stack = page.locator(".artwork-layer-stack");
    const scrollTop = await stack.evaluate((list) =>
      Math.min(180, list.scrollHeight - list.clientHeight),
    );
    expect(scrollTop).toBeGreaterThan(0);
    await stack.evaluate((list, top) => (list.scrollTop = top), scrollTop);
    await expect(stack).toHaveJSProperty("scrollTop", scrollTop);
    await expect(activeArtworkLayer(page)).toBeInViewport({ ratio: 1 });
    const loomCamera = await camera(page);
    expect(loomCamera.zoom).not.toEqual(willowCamera.zoom);
    const browserHistory = () => page.evaluate(() => history.length);
    const entries = await browserHistory();
    async function checkWillow() {
      await expect(page).toHaveURL(/willow-bank\/#sprites$/);
      await expect(editingMode(page)).toHaveAccessibleName("Sprites");
      await expect(actor).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".scene-actor-selection")).toHaveAttribute(
        "data-actor-id",
        "courier",
      );
      await expect(page.getByLabel("Sprite canvas", { exact: true })).toHaveCSS(
        "image-rendering",
        "pixelated",
      );
      await expect.poll(() => camera(page)).toEqual(willowCamera);
      await expect(undo).toHaveAttribute("aria-label", previousAction);
      await expect(sceneSaveState(page)).toHaveText("Artwork unsaved");
    }
    async function checkLoom() {
      await expect(page).toHaveURL(/loom-yard\/#artwork$/);
      await expect(editingMode(page)).toHaveAccessibleName("Artwork");
      await expect(activeArtworkLayer(page)).toHaveAttribute("data-layer-id", "layer-5");
      await expect(stack).toHaveJSProperty("scrollTop", scrollTop);
      await expect.poll(() => camera(page)).toEqual(loomCamera);
      await expect(undo).toBeDisabled();
    }
    await back.press("Enter");
    await card(willow).press("Enter");
    await expectKeyboardFocus(heading(willow));
    await checkWillow();
    await switchScene(page, loom);
    await expect(heading(loom)).toBeFocused();
    await checkLoom();
    await switchScene(page, willow);
    await checkWillow();
    await back.click();
    await card(loom).dblclick();
    await checkLoom();
    expect(await browserHistory()).toBe(entries + 6);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".scene-width-gate")).toBeVisible();
    await page.setViewportSize(size);
    await checkLoom();
    await page.goBack();
    // Double-click selects Loom Yard in the current World entry before opening it.
    await expect(card(loom)).toBeFocused();
    await expect(card(loom)).toHaveAttribute("aria-pressed", "true");
    await page.goBack();
    await expect(heading(willow)).toBeFocused();
    await checkWillow();
    await undo.click();
    await expect(undo).toBeDisabled();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    expect(writes).toEqual([]);
    expect(await snapshot(page)).toEqual(saved);
  });
}

test("the active artwork row retains its scroll position across a picker round trip @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, ({ scenes }) => {
    for (const scene of scenes) scene.tileLayers = layers();
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  await selectArtworkLayer(page, "layer-5");
  const stack = page.locator(".artwork-layer-stack");
  await stack.evaluate((list) => (list.scrollTop = 180));
  await expect(stack).toHaveJSProperty("scrollTop", 180);
  await switchScene(page, "Loom Yard");
  await expect(page.getByRole("heading", { name: "Loom Yard" })).toBeFocused();
  await expect(editingMode(page)).toHaveAccessibleName("Blockout");
  await chooseEditingMode(page, "Artwork");
  await switchScene(page, "Willow Bank");
  await expect(page.getByRole("heading", { name: "Willow Bank" })).toBeFocused();
  await expect(activeArtworkLayer(page)).toHaveAttribute("data-layer-id", "layer-5");
  await expect(stack).toHaveJSProperty("scrollTop", 180);
});

test("removing a remembered layer keeps the Artwork draft and safe fallback @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.tileLayers = [
      { id: "lower", name: "Lower", tiles: [], locked: true },
      { id: "upper", name: "Upper", tiles: [] },
    ];
  });
  const saved = await snapshot(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await chooseEditingMode(page, "Artwork");
  await selectArtworkLayer(page, "upper");
  await artworkLayerMenu(page, "upper").press("Enter");
  await button("Delete layer").press("Enter");
  await confirmAction(page, "Delete layer");
  await button("World map").click();
  await button("Open scene").click();
  await expect(editingMode(page)).toHaveAccessibleName("Artwork");
  await expect(activeArtworkLayer(page)).toHaveAttribute("data-layer-id", "lower");
  await expect(button("Select layer Lower")).toHaveAccessibleDescription("Locked");
  await expect(button("Eraser")).toBeDisabled();
  await expect(sceneSaveState(page)).toHaveText("Artwork unsaved");
  await historyButton(page, "Undo").click();
  await expect(button("Select layer Upper")).toBeVisible();
  await expect(activeArtworkLayer(page)).toHaveAttribute("data-layer-id", "upper");
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect(await snapshot(page)).toEqual(saved);
});

test("an exit and a fragment override mode without losing the room camera @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room, other] }) => {
    other.entrances = [{ id: "gate", name: "Gate", x: 0, y: 4 }];
    room.exits = [
      {
        id: "bridge",
        name: "Bridge",
        x: 17,
        y: 4,
        width: 2,
        height: 1,
        destination: { sceneId: other.id, entranceId: "gate" },
      },
    ];
  });
  const saved = await snapshot(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await chooseEditingMode(page, "Sprites");
  await button("Zoom in").click();
  const original = await camera(page);
  await button("World map").click();
  await page.getByRole("radio", { name: "World overview" }).check();
  await page.getByText("World connections", { exact: true }).click();
  await button("Willow Bank · Bridge → Loom Yard · Gate").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue("Bridge");
  await expect(dialog.getByLabel("X (tiles)", { exact: true })).toHaveValue("17");
  await expect(dialog.getByLabel("Y (tiles)", { exact: true })).toHaveValue("4");
  await dialog.press("Escape");
  await expect(editingMode(page)).toHaveAccessibleName("Blockout");
  await expect.poll(() => camera(page)).toEqual(original);
  await page.evaluate(() => {
    location.hash = "artwork";
  });
  await expect(editingMode(page)).toHaveAccessibleName("Artwork");
  await button("World map").click();
  await button("Open scene").click();
  await expect(editingMode(page)).toHaveAccessibleName("Artwork");
  await expect.poll(() => camera(page)).toEqual(original);
  await expect(historyButton(page, "Undo")).toBeDisabled();
  expect(await snapshot(page)).toEqual(saved);
});

test("a second project with the same scene IDs opens fresh @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const second = join(workspace.folder, "second");
  await cp(join(workspace.folder, "threadvale"), second, { recursive: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  const initial = await camera(page);
  await chooseEditingMode(page, "Sprites");
  await page.locator(".scene-actor").first().click();
  await button("Zoom in").click();
  await expect.poll(() => camera(page)).not.toEqual(initial);
  const url = page.url();
  await button("Switch project").click();
  await button("Open Project…").click();
  await page.getByLabel("Project folder or JSON file").fill(second);
  await button("Open project").click();
  await button("Open scene").click();
  await expect(page).not.toHaveURL(url);
  await expect(editingMode(page)).toHaveAccessibleName("Blockout");
  await expect.poll(() => camera(page)).toEqual(initial);
  await chooseEditingMode(page, "Sprites");
  await expect(page.locator(".scene-actor").first()).toHaveAttribute("aria-pressed", "false");
});

test.describe("touch navigation", () => {
  test.use({ hasTouch: true });
  test("resumes a room opened while the editing desk is suspended @platform-parity", async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize(desktopSizes[0]);
    await openWorld(page, workspace, ({ scenes: [room] }) => {
      room.tileLayers = layers();
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").tap();
    await chooseEditingMode(page, "Artwork", "tap");
    await button("Select layer Layer 5").tap();
    const stack = page.locator(".artwork-layer-stack");
    await stack.evaluate((list) => (list.scrollTop = 180));
    await expect(stack).toHaveJSProperty("scrollTop", 180);
    await button("World map").tap();
    await page.setViewportSize({ width: 390, height: 844 });
    await button("Open scene").tap();
    await expect(page.locator(".scene-width-gate")).toBeVisible();
    await page.setViewportSize(desktopSizes[0]);
    await expect(editingMode(page)).toHaveAccessibleName("Artwork");
    await expect(activeArtworkLayer(page)).toHaveAttribute("data-layer-id", "layer-5");
    await expect(stack).toHaveJSProperty("scrollTop", 180);
  });
});

test("World restores the visible range around a selected actor @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.actors = Array.from({ length: 18 }, (_, i) => ({
      ...room.actors[0],
      id: "courier-" + i,
      x: (i % 9) * 16,
      y: Math.floor(i / 9) * 20,
    }));
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await chooseEditingMode(page, "Sprites");
  const row = page.locator('.scene-actor[data-actor-id="courier-10"]');
  await row.press("Enter");
  const top = await row.evaluate((node) => {
    const list = node.parentElement;
    list.scrollTop += Math.round(
      node.getBoundingClientRect().top - list.getBoundingClientRect().top - 60,
    );
    return list.scrollTop;
  });
  expect(top).toBeGreaterThan(0);
  await expect(row).toBeInViewport({ ratio: 1 });
  await button("World map").click();
  await button("Open scene").click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".scene-actor-list")).toHaveJSProperty("scrollTop", top);
  const saved = await snapshot(page);
  await page.getByLabel("Sprite canvas", { exact: true }).press("Delete");
  await expect(row).toHaveCount(0);
  await button("World map").click();
  await button("Open scene").click();
  await expect(page.locator(".scene-actor-selection")).toHaveCount(0);
  await historyButton(page, "Undo").click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".scene-actor-selection")).toHaveAttribute(
    "data-actor-id",
    "courier-10",
  );
  expect(await snapshot(page)).toEqual(saved);
});

test("World remembers a finished pan before the next scroll event @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openWorld(page, workspace);
  const willow = page
    .getByLabel("World map canvas")
    .getByRole("button", { name: "Willow Bank", exact: true });
  await willow.press("Enter");
  await chooseEditingMode(page, "Sprites", "keyboard");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const view = page.locator(".blockout-viewport");
  const { x, y } = await view.boundingBox();
  await page.mouse.move(x + 24, y + 24);
  await page.mouse.down({ button: "middle" });
  await expect.poll(async () => (await camera(page)).x).toBeGreaterThan(36);
  const start = await camera(page);
  // Model leaving the room before the browser delivers the queued scroll notification.
  // Only the outgoing viewport loses its notifications. Real scrolling still takes place.
  await view.evaluate((node) => {
    node.addEventListener("scroll", (event) => event.stopImmediatePropagation(), { capture: true });
  });
  await page.mouse.move(x + 60, y + 46);
  await page.mouse.up({ button: "middle" });
  const moved = { x: start.x - 36, y: start.y - 22, zoom: start.zoom };
  await expect.poll(() => camera(page)).toEqual(moved);
  await page.getByRole("button", { name: "World map", exact: true }).press("Enter");
  await expectKeyboardFocus(willow);
  await willow.press("Enter");
  await expect(editingMode(page)).toHaveAccessibleName("Sprites");
  await expect.poll(() => camera(page)).toEqual(moved);
});
