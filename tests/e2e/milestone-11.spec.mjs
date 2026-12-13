import { historyButton } from "./helpers/history.mjs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import { tilePoint, stroke } from "./helpers/canvas.mjs";
import {
  chooseSourceSheet,
  chooseEditingMode,
  sceneSaveState,
  setSceneReference,
} from "./helpers/scene-controls.mjs";
import { snapshot } from "./helpers/project.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { originalSheet, replacementSheet, wrongGrid } from "./helpers/tileset.mjs";
import { controlTab, desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { checkControlLabel } from "./helpers/control-label.mjs";

const binary = fileURLToPath(new URL("../../.local/cartquilt-e2e.exe", import.meta.url));
const mcpTest = test.extend({
  call: async ({ workspace }, use) => {
    const path = join(workspace.folder, "threadvale");
    await withMCP(binary, workspace.folder, ["-mcp"], (tool) =>
      use((name, args) => tool(name, { path, ...args })),
    );
  },
});
const button = (page, name) => page.getByRole("button", { name, exact: true });
const position = (card) => card.evaluate((element) => [element.style.left, element.style.top]);

mcpTest(
  "refreshes the open World from another session and resolves a card position conflict",
  { tag: "@platform-parity" },
  async ({ page, workspace, call }) => {
    await openWorld(page, workspace);
    const map = page.getByLabel("World map canvas");
    const willow = button(map, "Willow Bank");
    const loom = button(map, "Loom Yard");
    await willow.click();
    await button(page, "Zoom out").click();
    await map.press("ArrowRight");
    const transform = await map.locator(".world-plane").getAttribute("style");
    const before = await snapshot(page);
    const added = await call("create_scene_batch", {
      baseRevision: before.revision,
      scenes: [
        {
          id: "orchard",
          name: "Orchard",
          width: 12,
          height: 10,
          world: { x: 180, y: 250 },
          entrances: [{ id: "path", name: "Path", x: 1, y: 1 }],
        },
      ],
      existingSceneConnections: [
        {
          sceneId: "willow-bank",
          exits: [
            {
              id: "orchard-gate",
              name: "Orchard gate",
              x: 3,
              y: 3,
              width: 1,
              height: 1,
              destination: { sceneId: "orchard", entranceId: "path" },
            },
          ],
        },
      ],
    });
    await expect(button(page.locator(".world-sidebar"), "Orchard")).toBeVisible();
    await expect(button(map, "Orchard")).toBeVisible();
    await expect(map.locator('.map-line[title*="Orchard gate"]')).toBeAttached();
    await expect(willow).toHaveAttribute("aria-pressed", "true");
    await expect(map.locator(".world-plane")).toHaveAttribute("style", transform);

    await willow.click();
    await page.getByLabel("Scene actions", { exact: true }).press("Enter");
    await button(page, "Move on map").press("Enter");
    await expect(willow).toBeFocused();
    await willow.press("ArrowRight");
    const draft = await position(willow);
    const savedPosition = { x: 112, y: 64 };
    const changed = await call("edit_scene", {
      sceneId: "willow-bank",
      baseRevision: added.revision,
      action: "position",
      world: savedPosition,
    });
    await call("edit_scene", {
      sceneId: "loom-yard",
      baseRevision: changed.revision,
      action: "rename",
      name: "Loom Garden",
    });
    const review = button(page, "Review external changes");
    await expect(review).toBeVisible();
    await expect(loom).toBeVisible();
    expect(await position(willow)).toEqual(draft);
    await review.press("Enter");
    const dialog = page.getByRole("dialog", { name: "External changes" });
    await expect(dialog.getByText(/Overlaps local edits · map position/)).toBeVisible();
    await expect(dialog.getByText("Loom Yard")).toBeVisible();
    await button(dialog, "Defer").press("Enter");
    await expect(review).toBeFocused();
    expect(await position(willow)).toEqual(draft);
    await review.press("Enter");
    await button(dialog, "Keep local positions").click();
    await expect(button(map, "Loom Garden")).toBeVisible();
    expect(await position(willow)).toEqual(draft);
    await expect(page.getByRole("status", { name: "World save state" })).toContainText(
      "Unsaved changes",
    );
    await button(page, "Open scene").click();
    await stroke(page, 1, 1, 2, 1);
    await page.mouse.up();
    await button(page, "Save blockout").click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    await button(page, "World map").click();
    expect(await position(willow)).toEqual(draft);
    await expect(page.getByRole("status", { name: "World save state" })).toContainText(
      "Unsaved changes",
    );
    const savedBeforeSwitch = await snapshot(page);
    await button(page, "Switch project").press("Enter");
    const switcher = page.getByRole("dialog", { name: "Switch project" });
    await expect(switcher.getByText(/Resolve unsaved changes/)).toBeVisible();
    await expect(button(switcher, "Open Project…")).toHaveCount(0);
    await button(switcher, "Willow Bank · Map position").press("Enter");
    const savePosition = button(page, "Save position for Willow Bank");
    await expect(savePosition).toBeFocused();
    expect(await position(willow)).toEqual(draft);
    expect(await snapshot(page)).toEqual(savedBeforeSwitch);
    await savePosition.click();
    await expect(page.getByRole("status", { name: "World save state" })).toContainText("Saved");
    expect((await snapshot(page)).project.scenes[0].world).toEqual({
      x: parseInt(draft[0], 10),
      y: parseInt(draft[1], 10),
    });
  },
);

mcpTest(
  "moves a ladder's pixels and climb region together with one Undo and one save",
  { tag: "@platform-parity" },
  async ({ page, workspace, call }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    const area = { x: 2, y: 2, width: 1, height: 3 };
    const neighbor = { x: 4, y: 2, width: 1, height: 2 };
    await openWorld(page, workspace, ({ scenes: [room] }) => {
      room.art = "";
      room.actors = [];
      room.exits = [];
      room.entrances = [{ id: "new-base", name: "New base", x: 3, y: 4 }];
      room.blockout = {
        profile: "platformer",
        terrain: [
          { ...area, kind: "climb" },
          { ...neighbor, kind: "blocked" },
          { x: 0, y: 5, width: 20, height: 1, kind: "blocked" },
        ],
        elements: [{ id: "spawn", kind: "player-spawn", x: 2, y: 4, width: 1, height: 1 }],
      };
      room.tileLayers = [{ id: "rungs", name: "Rungs", tiles: [{ ...area, tile: "rug" }] }];
    });
    const before = await snapshot(page);
    const play = (revision, entranceId, inputs) =>
      call("playtest", {
        sceneId: "willow-bank",
        baseRevision: revision,
        entranceId,
        inputs,
        replay: true,
      });
    const up = [{ direction: "up", ticks: 12 }];
    const original = await play(before.revision, undefined, up);
    expect(original.player.y).toBeLessThan(32);
    await button(page, "Open scene").click();
    await chooseEditingMode(page, "Artwork");
    await button(page, "Select / move").click();
    const selectionOptions = button(page, "Selection options");
    await selectionOptions.press("Enter");
    await button(page, "Include terrain").press("Enter");
    await expect(button(page, "Include terrain")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(selectionOptions).toBeFocused();
    await stroke(page, 2, 2, 2, 4);
    await page.mouse.up();
    await stroke(page, 2, 2, 3, 2);
    await page.mouse.up();
    const save = button(page, "Save artwork");
    await expect(save).toBeEnabled();
    await expect(save).toHaveAccessibleDescription("Saves Artwork and Terrain together");
    const grid = page.getByLabel("Artwork canvas", { exact: true });
    await grid.press("Shift+ArrowRight");
    await expect(
      page.getByText("The destination overlaps another tile region on this layer."),
    ).toBeVisible();
    const undo = historyButton(page, "Undo");
    const redo = historyButton(page, "Redo");
    await expect(undo).toHaveAccessibleName("Undo move · Artwork + Blockout");
    await undo.click();
    await expect(save).toBeDisabled();
    await expect(undo).toBeDisabled();
    await expect(redo).toHaveAccessibleName("Redo move · Artwork + Blockout");
    await redo.click();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const updated = await snapshot(page);
    const scene = updated.project.scenes[0];
    expect(scene.tileLayers[0].tiles).toEqual([{ ...area, x: 3, tile: "rug" }]);
    expect(scene.blockout.terrain).toEqual([
      { ...area, x: 3, kind: "climb" },
      ...before.project.scenes[0].blockout.terrain.slice(1),
    ]);
    const oldLadder = await play(updated.revision, undefined, up);
    expect(oldLadder.player.y).toBe(32);
    const newLadder = await play(updated.revision, "new-base", up);
    expect(newLadder.player.y).toBe(original.player.y);
    await page.clock.install();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await button(page, "Play scene").click();
    const player = page.getByRole("img", { name: "Player", exact: true });
    await expect(player).toHaveCSS("--player-y", "32");
    await page.keyboard.down("ArrowUp");
    await page.clock.runFor(200);
    await page.keyboard.up("ArrowUp");
    await expect(player).toHaveCSS("--player-y", "32");
    await page.keyboard.down("ArrowRight");
    await page.clock.runFor(100);
    await page.keyboard.up("ArrowRight");
    expect(
      Number(await player.evaluate((node) => node.style.getPropertyValue("--player-x"))),
    ).toBeGreaterThan(16);
    await button(page, "Close playtest").click();

    await button(page, "Play from entrance").click();
    await button(page, "New base").click();
    await expect(player).toHaveCSS("--player-x", "24");
    await expect(player).toHaveCSS("--player-y", "32");
    await page.keyboard.down("ArrowUp");
    await page.clock.runFor(100);
    await page.keyboard.up("ArrowUp");
    expect(
      Number(await player.evaluate((node) => node.style.getPropertyValue("--player-y"))),
    ).toBeLessThan(32);
    await button(page, "Close playtest").click();
    await historyButton(page, "Undo").click();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const restored = (await snapshot(page)).project.scenes[0];
    expect(restored.tileLayers).toEqual(before.project.scenes[0].tileLayers);
    expect(restored.blockout).toEqual(before.project.scenes[0].blockout);
  },
);

mcpTest(
  "reviews and replaces one tile pixel across two rooms without moving the camera",
  { tag: "@platform-parity" },
  async ({ page, workspace, call }) => {
    await openWorld(page, workspace);
    const base = await snapshot(page);
    const imported = await call("import_artwork", {
      baseRevision: base.revision,
      importId: "import-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      kind: "tiles",
      pngName: "Rungs.png",
      png: originalSheet,
    });
    const pack = imported.project.artworkImports[0];
    const [tile] = pack.assets;
    let revision = imported.revision;
    for (const sceneId of ["willow-bank", "loom-yard"]) {
      const layer = await call("edit_scene", {
        sceneId,
        baseRevision: revision,
        action: "artwork",
        artwork: { op: "add-layer", name: "Rungs" },
      });
      const layerId = layer.project.scenes.find(({ id }) => id === sceneId).tileLayers.at(-1).id;
      const result = await call("edit_scene", {
        sceneId,
        baseRevision: layer.revision,
        action: "artwork",
        artwork: { op: "paint", layerId, tile: tile.id, area: { x: 2, y: 2, width: 2, height: 1 } },
      });
      revision = result.revision;
    }
    const placements = await snapshot(page);
    expect(placements.revision).toBe(revision);
    // Wait for the workbench to observe the catalog write before opening the Artwork desk.
    await page.reload();
    const openRoom = async (name) => {
      await button(page.locator(".world-sidebar"), name).click();
      await button(page, "Open scene").click();
      await chooseEditingMode(page, "Artwork");
      await setSceneReference(page, "Blockout", false);
    };
    await openRoom("Willow Bank");
    await button(page, "Zoom in").click();
    const pixel = async (x) => {
      const point = await tilePoint(page, x, 2);
      return page.getByLabel("Artwork canvas", { exact: true }).evaluate((node, point) => {
        const rect = node.getBoundingClientRect();
        return [
          ...node
            .getContext("2d")
            .getImageData(Math.floor(point.x - rect.x), Math.floor(point.y - rect.y), 1, 1).data,
        ];
      }, point);
    };
    const red = [255, 0, 0, 255],
      green = [0, 255, 0, 255];
    await expect.poll(() => pixel(2)).toEqual(red);
    const camera = await tilePoint(page, 2, 2);
    await page.getByText("Sheet pattern", { exact: true }).click();
    await chooseSourceSheet(page, pack.id);
    const trigger = button(page, "Update from PNG");
    const dialog = page.getByRole("dialog", { name: "Update Rungs from PNG" });
    const choose = async (image) => {
      await dialog.getByLabel("Replacement PNG").setInputFiles({
        name: "replacement.png",
        mimeType: "image/png",
        buffer: Buffer.from(image, "base64"),
      });
      await button(dialog, "Review changes").click();
    };
    await trigger.click();
    await choose(wrongGrid);
    await expect(dialog.getByRole("alert")).toContainText("Choose a 16×8 PNG");
    await choose(replacementSheet);
    await expect(dialog.getByText("Cell 1, 1 · Willow Bank, Loom Yard")).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveCount(1);
    await button(dialog, "Cancel").click();
    await expect(trigger).toBeFocused();
    expect((await snapshot(page)).revision).toBe(revision);
    expect(await pixel(2)).toEqual(red);

    await trigger.press("Enter");
    await choose(replacementSheet);
    await button(dialog, "Apply update").press("Enter");
    await expect(dialog).toBeHidden();
    await expect.poll(() => pixel(2)).toEqual(green);
    await expect.poll(() => pixel(3)).toEqual(green);
    expect(await tilePoint(page, 2, 2)).toEqual(camera);
    const after = await snapshot(page);
    expect(after.project.artworkImports[0].id).toBe(pack.id);
    expect(after.project.artworkImports[0].assets.map(({ id }) => id)).toEqual(
      pack.assets.map(({ id }) => id),
    );
    expect(after.project.scenes).toEqual(placements.project.scenes);
    expect(after.project.artworkImports[0].assets[1]).toEqual(pack.assets[1]);
    await page.reload();
    await expect.poll(() => pixel(2)).toEqual(green);
    await button(page, "World map").click();
    await openRoom("Loom Yard");
    await expect.poll(() => pixel(2)).toEqual(green);
  },
);

mcpTest(
  "Update from PNG launcher follows the selected sheet and restores keyboard focus",
  { tag: "@platform-parity" },
  async ({ page, workspace, call, browserName }, testInfo) => {
    await openWorld(page, workspace);
    const imported = await call("import_artwork", {
      baseRevision: (await snapshot(page)).revision,
      importId: "import-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      kind: "tiles",
      pngName: "Rungs.png",
      png: originalSheet,
    });
    const [pack] = imported.project.artworkImports;
    await page.reload();
    await button(page, "Open scene").click();
    await chooseEditingMode(page, "Artwork");
    await page.getByText("Sheet pattern", { exact: true }).click();
    const trigger = button(page, "Update from PNG");
    const source = button(page, "Source sheet");
    const dialog = page.getByRole("dialog", { name: "Update Rungs from PNG" });
    await expect(source).toBeVisible();
    await expect(trigger).toHaveCount(0);
    await chooseSourceSheet(page, pack.id);
    await expect(trigger).toHaveAttribute("type", "button");
    await expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    await expect(trigger).toHaveAttribute("data-variant", "secondary");
    await expect(trigger).toHaveText("Update from PNG");
    const tab = controlTab(browserName);
    const firstTile = page.locator('[data-sheet-x="0"][data-sheet-y="0"]');
    for (const size of desktopSizes) {
      await page.setViewportSize(size);
      await source.press(tab);
      await expectKeyboardFocus(trigger);
      await checkControlLabel(trigger, { horizontal: true });
      expect(await trigger.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await page.locator(".sheet-palette").screenshot({
        path: testInfo.outputPath(`sheet-${size.width}.png`),
      });
      await page.keyboard.press(tab);
      await expect(firstTile).toBeFocused();
      await expect(firstTile).toBeInViewport({ ratio: 1 });
    }
    await page.setViewportSize(desktopSizes[0]);
    await source.press(tab);
    await page.keyboard.press("Space");
    await expect(dialog).toBeVisible();
    await page.setViewportSize({ width: 1023, height: 768 });
    await expect(dialog).toBeHidden();
    await expect(button(page.locator(".scene-width-gate"), "World map")).toBeDisabled();
    await page.setViewportSize(desktopSizes[0]);
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expectKeyboardFocus(trigger);
    await expect(source).toHaveAttribute("data-choice-value", pack.id);
    expect((await snapshot(page)).revision).toBe(imported.revision);

    // Hold an actual save in flight so the launcher must inherit the native disabled state.
    await button(page, "Add artwork layer").click();
    let releaseSave;
    const saveGate = new Promise((resolve) => {
      releaseSave = resolve;
    });
    await page.route(
      "**/scenes/willow-bank/artwork",
      async (route) => {
        await saveGate;
        await route.continue();
      },
      { times: 1 },
    );
    try {
      await button(page, "Save artwork").click();
      await expect(trigger).toHaveJSProperty("disabled", true);
    } finally {
      releaseSave();
    }
    await expect(sceneSaveState(page)).toHaveText("Saved");
    await expect(trigger).toBeEnabled();
    await chooseSourceSheet(page, "");
    await expect(trigger).toHaveCount(0);
    await button(page, "World map").click();
    await expect(button(page.getByLabel("World map canvas"), "Willow Bank")).toBeFocused();

    // A pack with incomplete source coordinates can supply a pattern but cannot be replaced.
    const { project } = await snapshot(page);
    delete project.artworkImports[0].assets[1].sourceCell;
    await writeFile(join(workspace.folder, "threadvale", "project.json"), JSON.stringify(project));
    await page.reload();
    await button(page, "Open scene").click();
    await chooseEditingMode(page, "Artwork");
    await page.getByText("Sheet pattern", { exact: true }).click();
    await chooseSourceSheet(page, pack.id);
    await expect(firstTile).toBeVisible();
    await expect(trigger).toHaveCount(0);
  },
);
