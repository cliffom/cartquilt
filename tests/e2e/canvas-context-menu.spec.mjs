import { historyButton } from "./helpers/history.mjs";
import {
  chooseWorkbenchOption,
  chooseEditingMode,
  sceneSaveState,
} from "./helpers/scene-controls.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { placeMarkerArea, tilePoint } from "./helpers/canvas.mjs";
import { snapshot } from "./helpers/project.mjs";
import { artworkTile } from "./helpers/artwork-layers.mjs";
import { projectSprite } from "./helpers/sprites.mjs";

test("keeps keyboard focus in the Blockout menu when hover switches flyouts", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const menu = page.getByRole("menu", { name: "Scene canvas actions" });
  const collision = menu.getByRole("menuitem", { name: "Collision override" });
  const markers = menu.getByRole("menuitem", { name: "Markers" });
  const markerMenu = page.getByRole("menu", { name: "Markers", exact: true });
  const add = markerMenu.getByRole("menuitem", { name: "Add marker or guide…" });

  await canvas.press("Shift+F10");
  await collision.press("ArrowRight");
  await expect(
    page
      .getByRole("menu", { name: "Collision override" })
      .getByRole("menuitem", { name: "Force open" }),
  ).toBeFocused();
  await markers.hover();
  await expect(markerMenu).toBeVisible();
  await expect(markers).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(add).toBeFocused();

  // WebKit does not focus buttons on click, so put focus on the opener first.
  await markers.focus();
  await markers.click();
  await expect(add).toBeFocused();
  await markers.press("ArrowRight");
  await expect(add).toBeFocused();

  const paste = menu.getByRole("menuitem", { name: "Paste here" });
  await expect(paste).toBeDisabled();
  await paste.hover();
  await expect(markerMenu).toBeHidden();
  await expect(markers).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(canvas).toBeFocused();
});

test("closes a hovered Blockout flyout when keyboard focus moves to another branch", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const menu = page.getByRole("menu", { name: "Scene canvas actions" });
  const markers = menu.getByRole("menuitem", { name: "Markers" });
  const flyout = page.getByRole("menu", { name: "Markers", exact: true });

  await canvas.press("Shift+F10");
  await markers.hover();
  await expect(flyout).toBeVisible();
  await page.keyboard.press("End");
  await expect(markers).toBeFocused();
  await expect(flyout).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await expect(menu.getByRole("menuitem", { name: "Collision override" })).toBeFocused();
  await expect(flyout).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(canvas).toBeFocused();
});

test("cancels a delayed Blockout flyout when the pointer leaves the opener for the heading or canvas", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await page.getByLabel("Blockout canvas", { exact: true }).press("Shift+F10");
  const menu = page.getByRole("menu", { name: "Scene canvas actions" });
  const markers = menu.getByRole("menuitem", { name: "Markers" });
  const flyout = page.getByRole("menu", { name: "Markers", exact: true });
  const box = await markers.boundingBox();
  const heading = await menu.getByText("Tile (0, 0)", { exact: true }).boundingBox();
  const hoverMarkers = () => page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

  await page.clock.install();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  await hoverMarkers();
  await page.mouse.move(heading.x + heading.width / 2, heading.y + heading.height / 2);
  await page.clock.runFor(200);
  await expect(flyout).toBeHidden();

  await hoverMarkers();
  await page.mouse.move(5, 5);
  await page.clock.runFor(200);
  await expect(menu).toBeVisible();
  await expect(flyout).toBeHidden();

  await hoverMarkers();
  await page.clock.runFor(200);
  await expect(flyout).toBeVisible();
});

test("wraps a wide marker flyout beside the parent at the minimum editor width", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  const label = "Long marker label near the eastern passage ".repeat(6).trim();
  await page.setViewportSize({ width: 1024, height: 720 });
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.blockout = {
      profile: "top-down",
      terrain: [],
      elements: [{ id: "east-note", kind: "note", label, x: 10, y: 6, width: 1, height: 1 }],
    };
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const point = await tilePoint(page, 10, 6);
  await page.mouse.click(point.x, point.y, { button: "right" });
  const menu = page.getByRole("menu", { name: "Scene canvas actions" });
  await menu.getByRole("menuitem", { name: "Markers" }).hover();
  const flyout = page.getByRole("menu", { name: "Markers", exact: true });
  await expect(flyout).toBeInViewport({ ratio: 1 });
  const parent = await menu.boundingBox();
  const child = await flyout.boundingBox();
  const roomLeft = parent.x;
  const roomRight = 1024 - (parent.x + parent.width);
  if (roomLeft > roomRight) {
    expect(child.x + child.width).toBeCloseTo(parent.x);
  } else {
    expect(child.x).toBeCloseTo(parent.x + parent.width);
  }
  await flyout.getByRole("menuitem", { name: `Edit ${label}` }).click();
  await expect(page.getByRole("dialog").getByLabel("Label", { exact: true })).toHaveValue(label);
});

for (const input of ["pointer", "keyboard"]) {
  test(`closing a marker editor preserves focus for the next ${input} command`, {
    tag: "@platform-parity",
  }, async ({ page, workspace }) => {
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      scene.blockout = {
        profile: "top-down",
        terrain: [],
        elements: [
          { id: "note", kind: "note", label: "Corner note", x: 0, y: 0, width: 1, height: 1 },
        ],
      };
    });
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const canvas = page.getByLabel("Blockout canvas", { exact: true });
    const menu = page.getByRole("menu", { name: "Scene canvas actions" });
    const cellInfo = menu.getByRole("menuitem", { name: "Cell info" });
    const summary = page.getByRole("region", { name: "Cell info" }).locator("summary");
    const dialog = page.getByRole("dialog", { name: "Edit marker or guide" });

    await canvas.press("Shift+F10");
    await menu.getByRole("menuitem", { name: "Markers" }).press("ArrowRight");
    await expect(page.getByRole("menuitem", { name: "Edit Corner note" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();

    // Run the next command before any frame scheduled by the editor's close can fire.
    await page.clock.install();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await dialog.press("Escape");
    await expect(dialog).toBeHidden();

    let destination = cellInfo;
    if (input === "pointer") {
      const point = await tilePoint(page, 0, 0);
      await page.mouse.click(point.x, point.y, { button: "right" });
    } else {
      await canvas.press("Shift+F10");
      await expect(cellInfo).toBeFocused();
      await page.keyboard.press("Enter");
      destination = summary;
    }
    await expect(destination).toBeFocused();
    await page.clock.runFor(32);
    await expect(destination).toBeFocused();
  });
}

test("right-click stays silent on workbench chrome and preserves text editing", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  async function checkRightClick(locator, cancelled, position) {
    await page.evaluate(() => {
      window.contextMenuResult = new Promise((resolve) => {
        window.addEventListener("contextmenu", (event) => resolve(event.defaultPrevented), {
          once: true,
        });
      });
    });
    await locator.click({ button: "right", position });
    expect(await page.evaluate(() => window.contextMenuResult)).toBe(cancelled);
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
  await checkRightClick(page.getByRole("heading", { name: "World map" }), true);
  await page.getByRole("button", { name: "New scene", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New scene" });
  await checkRightClick(dialog.getByRole("heading"), true);
  await checkRightClick(dialog.getByLabel("Scene name"), false);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await checkRightClick(page.locator(".scene-options"), true, { x: 2, y: 2 });
  await checkRightClick(page.getByRole("button", { name: "Play scene", exact: true }), true);
  await page.getByRole("button", { name: "Play scene", exact: true }).click();
  await checkRightClick(page.getByRole("dialog").getByRole("heading").first(), true);
});

test("empty map context menu places a scene at the requested world coordinates", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorld(page, workspace);
  const map = page.getByLabel("World map canvas");
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const at = { x: 10, y: 12 };
  const expected = await map.locator(".world-plane").evaluate((plane, at) => {
    const camera = new DOMMatrix(getComputedStyle(plane).transform);
    return {
      x: Math.round((at.x - camera.e) / camera.a),
      y: Math.round((at.y - camera.f) / camera.d),
    };
  }, at);
  const menu = page.getByRole("menu", { name: "World map actions" });
  await map.click({ button: "right", position: at });
  await expect(menu).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("world-context-menu.png") });
  await menu.getByRole("menuitem", { name: "New scene here…" }).click();
  const dialog = page.getByRole("dialog", { name: "New scene" });
  const name = dialog.getByLabel("Scene name");
  await name.click({ button: "right" });
  await expect(menu).toBeHidden();
  await name.fill("Lantern Dock");
  await name.press("Enter");
  await expect(map.getByRole("button", { name: "Lantern Dock" })).toBeFocused();
  expect((await snapshot(page)).project.scenes.at(-1).world).toEqual(expected);
  await map.press("Shift+F10");
  await expect(menu.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(menu.getByRole("menuitem", { name: "Fit all scenes in view" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await expect(map).toBeFocused();
});

test("scene canvas context menus sample and stage without a paint stroke", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.blockout = { profile: "top-down", terrain: [] };
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const before = await snapshot(page);
  const menu = page.getByRole("menu", { name: "Scene canvas actions" });
  const item = (name) => menu.getByRole("menuitem", { name });
  const terrain = page.getByRole("menu", { name: "Terrain", exact: true });
  async function rightClickCell() {
    const at = await tilePoint(page, 3, 4);
    await page.mouse.click(at.x, at.y, { button: "right" });
  }
  await rightClickCell();
  await expect(menu.getByRole("group", { name: "Tile (3, 4)" })).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText([
    "Cell info",
    "Copy",
    "Cut",
    "Paste here",
    "Move",
    "Terrain",
    "Collision override",
    "Markers",
  ]);
  await item("Terrain").hover();
  await expect(menu).toBeVisible();
  await expect(terrain.getByRole("menuitem", { name: "Sample terrain" })).toBeDisabled();
  await item("Terrain").press("ArrowRight");
  await expect(terrain).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(item("Terrain")).toBeFocused();
  await page.keyboard.press("Escape");
  await page.getByLabel("Blockout canvas", { exact: true }).press("Shift+F10");
  await item("Terrain").press("ArrowRight");
  await expect(terrain.getByRole("menuitem", { name: "Sample terrain" })).toBeDisabled();
  await page.keyboard.press("ArrowLeft");
  await expect(item("Terrain")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Blockout canvas", { exact: true })).toBeFocused();
  await chooseEditingMode(page, "Artwork");
  await rightClickCell();
  // The starter scene has no artwork layer and therefore no tile commands.
  await expect(menu).toHaveCount(0);
  await chooseEditingMode(page, "Sprites");
  await projectSprite(page, "starter:courier").click();
  await rightClickCell();
  await item("Stage sprite here").click();
  await expect(
    page.getByRole("img", { name: "Sprite preview at (24, 32) px", exact: true }),
  ).toBeVisible();
  expect((await snapshot(page)).revision).toBe(before.revision);
});

test("tile sampling follows the source selected for the toolbar Eyedropper", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.tileLayers = [
      {
        id: "ground",
        name: "Ground",
        locked: true,
        tiles: [{ x: 3, y: 4, width: 1, height: 1, tile: "rug" }],
      },
      { id: "detail", name: "Detail", tiles: [] },
    ];
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await chooseEditingMode(page, "Artwork");
  await button("Eyedropper").click();
  const point = await tilePoint(page, 3, 4);
  const open = () => page.mouse.click(point.x, point.y, { button: "right" });
  const menu = page.getByRole("menu", { name: "Scene canvas actions" });
  await open();
  await expect(menu).toHaveCount(0);
  const source = page.getByRole("button", { name: "Sample source" });
  await chooseWorkbenchOption(source, "visible");
  await source.click();
  const sources = page.getByRole("menu", { name: "Sample sources" });
  await expect(sources).toBeVisible();
  await page.mouse.click(point.x, point.y);
  await expect(sources).toBeHidden();
  await expect(artworkTile(page, "rug")).toHaveAttribute("aria-pressed", "true");
  await button("Eyedropper").click();
  await open();
  const cut = menu.getByRole("menuitem", { name: "Cut", exact: true });
  await expect(cut).toBeDisabled();
  await expect(cut).toHaveAccessibleDescription("This tile has no paint on the active layer.");
  await menu.getByRole("menuitem", { name: "Sample artwork tile" }).click();
  await expect(artworkTile(page, "rug")).toHaveAttribute("aria-pressed", "true");
});

for (const mode of ["Blockout", "Artwork"]) {
  test(`${mode} tile commands edit the clicked cell and use scene undo`, async ({
    page,
    workspace,
  }, testInfo) => {
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      const region = { x: 3, y: 4, width: 2, height: 1 };
      scene.blockout = { profile: "top-down", terrain: [{ ...region, kind: "water" }] };
      scene.tileLayers = [{ id: "floor", name: "Floor", tiles: [{ ...region, tile: "rug" }] }];
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").click();
    await chooseEditingMode(page, mode);
    const canvas = page.getByLabel(mode + " canvas", { exact: true });
    const menu = page.getByRole("menu", { name: "Scene canvas actions" });
    const item = (name) => menu.getByRole("menuitem", { name, exact: true });
    const terrain = page.getByRole("menu", { name: "Terrain", exact: true });
    const erase = (mode === "Blockout" ? terrain : menu).getByRole("menuitem", {
      name: "Erase",
      exact: true,
    });
    async function open(x, y) {
      const p = await tilePoint(page, x, y);
      await page.mouse.click(p.x, p.y, { button: "right" });
      await expect(menu.getByRole("group", { name: `Tile (${x}, ${y})` })).toBeVisible();
    }
    await open(3, 4);
    await expect(item("Paste here")).toBeDisabled();
    if (mode === "Artwork") {
      await expect(item("Sample artwork tile")).toBeEnabled();
      await expect(menu.getByRole("group", { name: "Collision override" })).toHaveCount(0);
    }
    if (mode === "Blockout")
      await page.screenshot({ path: testInfo.outputPath("scene-context-menu.png") });
    await item("Copy").click();
    await open(3, 4);
    await expect(item("Paste here")).toHaveAccessibleDescription(
      "The destination contains painted cells.",
    );
    await page.keyboard.press("Escape");
    await open(5, 4);
    if (mode === "Blockout") await item("Terrain").click();
    await expect(erase).toBeDisabled();
    if (mode === "Blockout") await page.keyboard.press("ArrowLeft");
    await item("Paste here").click();
    await open(3, 4);
    await item("Cut").click();
    await open(3, 4);
    await expect(item("Copy")).toBeDisabled();
    await item("Paste here").click();
    await open(4, 4);
    if (mode === "Blockout") await item("Terrain").click();
    await erase.click();
    await historyButton(page, "Undo").click();
    await open(4, 4);
    await item("Move").click();
    await expect(canvas).toBeFocused();
    await canvas.press("Shift+ArrowDown");
    await open(4, 4);
    await expect(item("Move")).toBeDisabled();
    await page.keyboard.press("Escape");
    await open(4, 5);
    await expect(item("Move")).toBeEnabled();
    await page.keyboard.press("Escape");
    await button(mode === "Blockout" ? "Save blockout" : "Save artwork").click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const scene = (await snapshot(page)).project.scenes[0];
    const regions = mode === "Blockout" ? scene.blockout.terrain : scene.tileLayers[0].tiles;
    const cells = regions.flatMap((r) =>
      Array.from({ length: r.width * r.height }, (_, i) =>
        [r.x + (i % r.width), r.y + Math.floor(i / r.width)].join(","),
      ),
    );
    expect(cells.sort()).toEqual(["3,4", "4,5", "5,4"]);
  });
}

test("blockout tile collision and marker actions use the chosen coordinates", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 480 });
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Scene canvas actions" });
  const item = (name) => menu.getByRole("menuitem", { name, exact: true });
  const collision = page.getByRole("menu", { name: "Collision override", exact: true });
  const override = (name) => collision.getByRole("menuitem", { name, exact: true });
  const markers = page.getByRole("menu", { name: "Markers", exact: true });
  const addMarker = markers.getByRole("menuitem", { name: "Add marker or guide…" });
  const p = await tilePoint(page, 2, 3);
  const open = () => page.mouse.click(p.x, p.y, { button: "right" });
  await open();
  await item("Collision override").click();
  await override("Force blocked").click();
  await open();
  await item("Collision override").click();
  await expect(override("Force blocked")).toBeDisabled();
  await override("Clear override").click();
  await open();
  await item("Collision override").click();
  await expect(override("Clear override")).toBeDisabled();
  await override("Force open").click();
  await open();
  await item("Markers").click();
  await addMarker.click();
  const dialog = page.getByRole("dialog", { name: "Add marker or guide" });
  await expect(dialog).toContainText("Tile (2, 3)");
  await dialog.getByLabel("Marker or guide type").selectOption("section");
  await dialog.getByLabel("Label", { exact: true }).fill("Footbridge");
  await dialog.getByRole("button", { name: "Redraw guide on grid" }).click();
  await placeMarkerArea(page, 2, 3, 4, 4);
  await expect(dialog).toContainText("3 × 2 tiles at (2, 3)");
  await dialog.getByRole("button", { name: "Add to blockout" }).click();
  await expect(page.getByLabel("Blockout canvas", { exact: true })).toBeFocused();
  const save = page.getByRole("button", { name: "Save blockout" });
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const { collisionOverrides, elements } = (await snapshot(page)).project.scenes[0].blockout;
  expect(collisionOverrides).toContainEqual({ x: 2, y: 3, width: 1, height: 1, kind: "open" });
  expect(elements).toContainEqual(
    expect.objectContaining({
      kind: "section",
      label: "Footbridge",
      x: 2,
      y: 3,
      width: 3,
      height: 2,
    }),
  );
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  await canvas.press("Shift+F10");
  await expect(menu).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("End");
  await expect(item("Markers")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("End");
  await expect(addMarker).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(item("Markers")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(canvas).toBeFocused();
});
