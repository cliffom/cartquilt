import { historyButton } from "./helpers/history.mjs";
import { stageSpriteAt } from "./helpers/sprites.mjs";
import {
  artworkImportsTrigger,
  chooseSourceSheet,
  chooseEditingMode,
  editingMode,
  openTileImportAction,
  tileImportsTrigger,
  sceneDraftState,
  sceneSaveState,
  setSceneReference,
  switchScene,
} from "./helpers/scene-controls.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { cp, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import { scenePixel, stroke, tilePoint } from "./helpers/canvas.mjs";
import { mockStandardGamepad } from "./helpers/playtest.mjs";
import { artworkLayerPixel, artworkTile, starterLayerPixel } from "./helpers/artwork-layers.mjs";
import { snapshot } from "./helpers/project.mjs";

// Exercise the same newline-delimited stdio transport as the installed plugin.
const mcpTest = test.extend({
  callTool: async ({ workspace }, use) => {
    const binary = fileURLToPath(new URL("../../.local/cartquilt-e2e.exe", import.meta.url));
    await withMCP(binary, workspace.folder, ["-mcp"], use);
  },
});

mcpTest(
  "identifies the same markers and guides from the Blockout canvas and MCP",
  { tag: "@platform-parity" },
  async ({ page, workspace, callTool, browserName }, testInfo) => {
    let sceneId;
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      sceneId = scene.id;
      scene.actors = [];
      scene.blockout = {
        profile: "top-down",
        terrain: [{ kind: "blocked", x: 5, y: 1, width: 1, height: 1 }],
        elements: [
          ...Array.from({ length: 36 }, (_, i) => ({
            id: `note-${i}`,
            kind: "note",
            label: `Plan note ${i + 1}`,
            x: i % 12,
            y: 5 + Math.floor(i / 12),
            width: 1,
            height: 1,
          })),
          { id: "bookcase", kind: "note", label: "West bookcase", x: 5, y: 1, width: 1, height: 1 },
          { id: "hearth", kind: "note", label: "Hearth", x: 10, y: 1, width: 1, height: 1 },
          { id: "alcove", kind: "section", label: "Alcove", x: 4, y: 1, width: 3, height: 2 },
          ...["Edge note", "Corner note", "Boundary note near the east wall"].map((label, i) => ({
            id: `edge-${i}`,
            kind: "note",
            label,
            x: 19,
            y: 13,
            width: 1,
            height: 1,
          })),
        ],
      };
    });
    const path = join(workspace.folder, "threadvale");
    const inspect = () => callTool("inspect_scene", { path, sceneId });
    const before = await inspect();
    const markersAt = (x, y) =>
      before.scene.blockout.elements.filter(
        (item) => x >= item.x && x < item.x + item.width && y >= item.y && y < item.y + item.height,
      );
    expect(markersAt(5, 1).map(({ id, kind }) => [id, kind])).toEqual([
      ["bookcase", "note"],
      ["alcove", "section"],
    ]);
    expect(markersAt(10, 1).map(({ id, kind }) => [id, kind])).toEqual([["hearth", "note"]]);

    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").click();
    const info = page.getByRole("region", { name: "Cell info" });
    const summary = info.locator("summary");
    const markerValues = info.locator(".cell-readout-row").filter({
      has: page.locator("dt").filter({ hasText: /^Markers and guides$/ }),
    });
    const actions = markerValues.getByRole("button", { name: /^Edit / });
    const canvas = page.getByLabel("Blockout canvas", { exact: true });
    const selectAt = async (x, y, options) => {
      const point = await tilePoint(page, x, y);
      await page.mouse.click(point.x, point.y, options);
    };
    const expectTile = async (x, y) => {
      await expect(info.locator(".scene-coordinates")).toHaveText(`Tile ${x}, ${y}`);
      const labels = markersAt(x, y).map(({ label }) => label);
      await expect(actions).toHaveText(labels);
      for (const label of labels) {
        await expect(markerValues.getByRole("button", { name: `Edit ${label}` })).toBeInViewport();
        await expect(info.getByText(label, { exact: true })).toHaveCount(1);
      }
    };
    const menu = page.getByRole("menu", { name: "Scene canvas actions" });
    const show = menu.getByRole("menuitem", { name: "Cell info", exact: true });
    const markersItem = menu.getByRole("menuitem", { name: "Markers", exact: true });
    const markerMenu = page.getByRole("menu", { name: "Markers", exact: true });
    const openMarkers = async (x, y) => {
      await expect(menu.getByRole("group", { name: `Tile (${x}, ${y})` })).toBeVisible();
      await markersItem.hover();
      await expect(menu).toBeVisible();
      await expect(markerMenu.getByRole("menuitem", { name: /^Edit / })).toHaveText(
        markersAt(x, y).map(({ label }) => `Edit ${label}`),
      );
    };
    const closeEditor = async (label) => {
      const dialog = page.getByRole("dialog", { name: "Edit marker or guide" });
      await expect(dialog.getByLabel("Label", { exact: true })).toHaveValue(label);
      await dialog.press("Escape");
      await expect(canvas).toBeFocused();
    };
    await button("Select / move").click();
    const notes = page.locator('.blockout-overlays [data-element="note"] .blockout-symbol');
    await expect(notes).toHaveText(Array(41).fill("N"));
    const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 720 });
      if (await summary.evaluate((node) => node.parentElement.open)) await summary.press("Enter");
      const list = page.getByRole("region", { name: "Markers and guides" });
      const listSummary = list.locator("summary");
      await expect(listSummary).toHaveText("Markers 42");
      await expect(listSummary).toHaveAccessibleName("Markers and guides (42)");
      await expect(listSummary).toBeInViewport();
      const layout = await listSummary.evaluate((summary) => {
        const inspector = summary.closest(".scene-inspector");
        const bounds = (selector) => inspector.querySelector(selector).getBoundingClientRect();
        const label = bounds(".scene-elements summary .ui-control-label");
        const search = bounds(".scene-element-tools button");
        const add = bounds(".scene-element-add");
        const markerChevron = bounds(".scene-elements summary > svg");
        return {
          labelFits: label.right <= search.left && label.height <= search.height,
          markerInset: label.left - summary.getBoundingClientRect().left,
          cellInfoInset:
            bounds(".scene-cell-info summary .ui-control-label").left -
            bounds(".scene-cell-info summary").left,
          markerChevronRight: markerChevron.right,
          cellChevronRight: bounds(".scene-cell-info summary > svg").right,
          addBeforeChevron: add.right <= markerChevron.left,
        };
      });
      expect(layout.labelFits).toBe(true);
      expect(layout.markerInset).toBeCloseTo(8);
      expect(layout.cellInfoInset).toBeCloseTo(8);
      expect(layout.markerChevronRight).toBeCloseTo(layout.cellChevronRight);
      expect(layout.addBeforeChevron).toBe(true);
      await expect(list.locator("details")).toHaveJSProperty("open", false);
      await expect(list.getByText("West bookcase (5, 1)", { exact: true })).toBeHidden();
      await expect(
        list.getByRole("button", { name: "Add marker or guide", exact: true }),
      ).toBeInViewport();
      if (width === 1024) {
        await page.screenshot({ path: testInfo.outputPath("collapsed-marker-list.png") });
        const search = list.getByRole("button", { name: "Search markers and guides" });
        const query = list.getByRole("searchbox", { name: "Search markers and guides" });
        await search.press("Enter");
        await expect(query).toBeFocused();
        await expect(list.locator("details")).toHaveJSProperty("open", true);
        await query.fill("  BOOKCASE  ");
        const [match] = before.scene.blockout.elements.filter(({ label }) =>
          label?.toLowerCase().includes("bookcase"),
        );
        const result = list.getByRole("button", {
          name: `${match.label} (${match.x}, ${match.y})`,
        });
        await expect(list.locator("li")).toHaveCount(1);
        await expect(result).toBeVisible();
        await result.click();
        const dialog = page.getByRole("dialog", { name: "Edit marker or guide" });
        await expect(dialog.getByLabel("Label", { exact: true })).toHaveValue(match.label);
        await dialog.press("Escape");
        await expect(result).toBeFocused();
        await query.fill("DESIGN NOTE");
        await expect(list.locator("li")).toHaveCount(
          before.scene.blockout.elements.filter(({ kind }) => kind === "note").length,
        );
        await query.fill("missing");
        await expect(list.getByRole("status")).toHaveText("No matching markers or guides.");
        await expect(list.locator("li")).toHaveCount(0);
        await query.press("Escape");
        await expect(search).toBeFocused();
        await expect(query).toBeHidden();
        await expect(list.locator("li")).toHaveCount(before.scene.blockout.elements.length);
        await listSummary.press("Enter");
        await expect(list.locator("details")).toHaveJSProperty("open", false);
      }
      await selectAt(5, 1);
      await expect(info.locator("details")).toHaveJSProperty("open", false);
      await expect(page.locator(".scene-cell-outline")).toHaveCSS("border-top-style", "solid");
      await expect(menu).toBeHidden();
      for (const label of ["West bookcase", "Alcove"]) {
        await selectAt(5, 1, { button: "right" });
        await openMarkers(5, 1);
        await markerMenu.getByRole("menuitem", { name: `Edit ${label}`, exact: true }).click();
        await closeEditor(label);
      }
      await selectAt(10, 1);
      await selectAt(10, 1, { button: "right" });
      await openMarkers(10, 1);
      await page.keyboard.press("Escape");
      await expect(markersItem).toBeFocused();
      await page.keyboard.press("Escape");

      await selectAt(5, 1, { button: "right" });
      await show.click();
      await expect(summary).toBeFocused();
      await expectTile(5, 1);
      await expect(page.locator(".scene-cell-outline")).toHaveCSS("border-top-style", "solid");
      if (width === 1024)
        await info.screenshot({ path: testInfo.outputPath("cell-info-inline-edit.png") });
      await actions.first().hover();
      await expectTile(5, 1);
      await expect(info.getByRole("status", { name: "Selection" })).toHaveText("Selection -");

      await summary.press("Enter");
      for (let i = 0; i < 4; i++) await canvas.press("ArrowLeft");
      await canvas.press("Shift+F10");
      await expect(menu.getByRole("group", { name: "Tile (6, 1)" })).toBeVisible();
      await expect(show).toBeFocused();
      await page.keyboard.press("End");
      await expect(markersItem).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await expect(markerMenu.getByRole("menuitem", { name: "Edit Alcove" })).toBeFocused();
      await page.keyboard.press("Enter");
      await closeEditor("Alcove");
      await canvas.press("Shift+F10");
      await page.keyboard.press("Enter");
      await expect(summary).toBeFocused();
      await expectTile(6, 1);
      await page.keyboard.press(tab);
      await expect(actions.first()).toBeFocused();
      await summary.press("Enter");

      await selectAt(0, 0, { button: "right" });
      await expect(show).toBeEnabled();
      await openMarkers(0, 0);
      await markersItem.press("ArrowRight");
      await page.keyboard.press("ArrowLeft");
      await expect(markersItem).toBeFocused();
      await expect(markerMenu).toBeHidden();
      await page.keyboard.press("Escape");
      await selectAt(19, 13, { button: "right" });
      await expect(menu).toBeInViewport({ ratio: 1 });
      await openMarkers(19, 13);
      await expect(markerMenu).toBeInViewport({ ratio: 1 });
      if (width === 1024) {
        const root = await menu.boundingBox();
        const flyout = await markerMenu.boundingBox();
        expect(flyout.x + flyout.width).toBeCloseTo(root.x);
        await page.screenshot({ path: testInfo.outputPath("marker-context-submenu.png") });
      }
      await page.keyboard.press("Escape");
      await expect(markerMenu).toBeHidden();
      await page.keyboard.press("Escape");
    }
    await expect(button("Save blockout")).toBeDisabled();
    expect(await inspect()).toEqual(before);
    expect((await snapshot(page)).revision).toBe(before.revision);

    // Terrain at a marker still selects and moves independently of the marker.
    await selectAt(5, 1);
    await selectAt(5, 1, { button: "right" });
    await show.click();
    await expect(info.getByRole("status", { name: "Selection" })).toHaveText(/5, 1/);
    await selectAt(5, 1);
    await stroke(page, 5, 1, 5, 2);
    await page.mouse.up();
    await expect(info.getByRole("status", { name: "Selection" })).toHaveText(/5, 2/);
    await button("Save blockout").click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const after = await inspect();
    expect(after.scene.blockout.elements).toEqual(before.scene.blockout.elements);
    expect(after.scene.blockout.terrain).toEqual([
      { kind: "blocked", x: 5, y: 2, width: 1, height: 1 },
    ]);
  },
);

mcpTest(
  "previews a door, preserves concurrent browser edits, and walks to the reviewed entrance",
  async ({ page, workspace, callTool }) => {
    await mockStandardGamepad(page);
    const path = join(workspace.folder, "Two rooms");
    const call = (name, args) => callTool(name, { path, ...args });
    const created = await call("create_project", { name: "Two rooms" });
    const room = { width: 20, height: 18 };
    const west = await call("create_scene", {
      ...room,
      baseRevision: created.revision,
      name: "West",
    });
    const east = await call("create_scene", { ...room, baseRevision: west.revision, name: "East" });
    const ready = await call("apply_blockout", {
      sceneId: west.sceneId,
      baseRevision: east.revision,
      edits: [{ op: "place", kind: "player-spawn", area: { x: 2, y: 4, width: 1, height: 1 } }],
    });
    const args = {
      baseRevision: ready.revision,
      sourceSceneId: west.sceneId,
      destinationSceneId: east.sceneId,
      exitName: "East gate",
      trigger: { x: 4, y: 4, width: 1, height: 2 },
      entranceName: "Landing",
      arrival: { x: 19, y: 5 },
    };
    const manifest = () => readFile(created.path, "utf8");
    const before = await manifest();
    const preview = await call("preview_connection", args);
    expect(await call("preview_connection", args)).toEqual(preview);
    expect(preview.exit.destination).toEqual({
      sceneId: east.sceneId,
      entranceId: preview.entrance.id,
    });
    expect(preview.exit).toMatchObject(args.trigger);
    expect(preview.entrance).toMatchObject(args.arrival);
    expect(await manifest()).toBe(before);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(workspace.origin);
    await page.getByRole("button", { name: "Open Project…", exact: true }).click();
    await page.getByLabel("Project folder or JSON file").fill(path);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open project").click();
    const map = page.getByLabel("World map canvas");
    await map.getByRole("button", { name: "West", exact: true }).dblclick();
    const paint = async (y) => {
      await stroke(page, 1, y, 3, y);
      await page.mouse.up();
    };
    await paint(1);
    await button("Save blockout").click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const afterSave = await manifest();
    await expect(call("apply_connection", args)).rejects.toThrow("project changed on disk");
    expect(await manifest()).toBe(afterSave);

    await paint(2);
    const inspected = await call("inspect_scene", { sceneId: west.sceneId });
    expect(inspected.scene.blockout.terrain).toEqual([
      { kind: "blocked", x: 1, y: 1, width: 3, height: 1 },
    ]);
    args.baseRevision = inspected.revision;
    const accepted = await call("preview_connection", args);
    const applied = await call("apply_connection", args);
    expect(applied.revision).not.toBe(accepted.revision);
    expect(applied).toEqual({ ...accepted, revision: applied.revision });
    const committed = await manifest();
    expect(await call("apply_connection", args)).toEqual(applied);
    expect(await manifest()).toBe(committed);
    const destination = await call("inspect_scene", { sceneId: east.sceneId });
    expect(destination.scene.entrances).toEqual([accepted.entrance]);
    expect(destination.incoming).toEqual([{ sourceSceneId: west.sceneId, exit: accepted.exit }]);

    await expect(sceneDraftState(page)).toBeVisible();
    await button("Save blockout").click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const saved = (await snapshot(page)).project.scenes;
    expect(saved[0].blockout.terrain).toEqual([
      {
        kind: "blocked",
        x: 1,
        y: 1,
        width: 3,
        height: 2,
      },
    ]);
    expect(saved[0].exits).toEqual([accepted.exit]);
    expect(saved[1].entrances).toEqual([accepted.entrance]);
    await page.reload();
    await button("Play scene").click();
    await page.keyboard.down("ArrowRight");
    const arrival = page.getByRole("dialog", { name: "Playtest East" });
    await expect(arrival.getByRole("status")).toHaveText("East gate → East · Landing");
    await page.keyboard.up("ArrowRight");
    const player = arrival.getByRole("img", { name: "Player" });
    await expect(player).toHaveCSS("--player-x", String(accepted.entrance.x * 8));
    await expect(player).toHaveCSS("--player-y", String(accepted.entrance.y * 8));
  },
);

mcpTest(
  "matches editor authoring, diagnostics, playtest and export on the same revision",
  async ({ workspace, page, callTool }) => {
    const path = join(workspace.folder, "Parity");
    const call = (name, args) => callTool(name, { path, ...args });
    const initial = await call("create_project", { name: "Parity" });
    let saved = await call("create_scene", {
      baseRevision: initial.revision,
      name: "Courtyard",
      sceneId: "courtyard",
      width: 20,
      height: 18,
    });
    const opened = await page.request.post(workspace.origin + "/api/project-open", {
      data: { path },
    });
    const root = new URL(opened.headers().location, workspace.origin);
    const sceneId = saved.sceneId;
    const compare = async (action) => {
      const input = { ...action, baseRevision: saved.revision };
      // Apply to byte-identical manifests through the two adapters.
      const twin = join(workspace.folder, "Editor copy");
      await cp(path, twin, { recursive: true });
      const editor = await page.request.post(workspace.origin + "/api/project-open", {
        data: { path: twin },
      });
      const url = new URL(
        "api/project/scenes/" + sceneId + "/actions",
        new URL(editor.headers().location, workspace.origin),
      );
      const response = await page.request.post(url.href, { data: input });
      expect(response.ok(), await response.text()).toBe(true);
      const expected = await response.json();
      const previous = saved;
      saved = await call("edit_scene", { sceneId, ...input });
      expect(await readFile(join(path, "cartquilt.json"))).toEqual(
        await readFile(join(twin, "cartquilt.json")),
      );
      if (!input.artwork) {
        expect(saved).toStrictEqual(expected);
        return;
      }
      // Only the agent adapter attributes this edit. Both writers must still
      // agree on every authoring field, including the exact revision.
      expect(expected).not.toHaveProperty("actorReceipts");
      const { actorReceipts, ...authoring } = saved;
      expect(authoring).toStrictEqual(expected);
      const prior = previous.actorReceipts ?? [];
      const { id } = actorReceipts[0];
      expect(id).toMatch(/^change-[a-f0-9]{32}$/);
      expect(prior.map((receipt) => receipt.id)).not.toContain(id);
      const actorId = input.artwork.actorId;
      const before = previous.project.scenes[0].actors.find((actor) => actor.id === actorId);
      const after = expected.project.scenes[0].actors.find((actor) => actor.id === actorId);
      expect(actorReceipts).toStrictEqual([
        {
          id,
          sceneId,
          operation: input.artwork.op,
          origin: "MCP",
          baseRevision: input.baseRevision,
          revision: expected.revision,
          effects: [{ actorId, ...(before && { before }), ...(after && { after }) }],
          blocked: "Only sprite batches have a guarded inverse.",
        },
        ...prior,
      ]);
    };
    await compare({ action: "rename", name: "River Market" });
    await compare({ action: "position", world: { x: 80, y: 56 } });
    await compare({ action: "color", color: "#307060" });
    await expect(
      call("edit_scene", {
        sceneId,
        action: "rename",
        name: "Old",
        baseRevision: initial.revision,
      }),
    ).rejects.toThrow();
    await compare({
      action: "resize",
      size: { width: 21, height: 19, anchor: "top-left" },
      resizeWriteId: "resize-courtyard",
    });
    await compare({
      action: "artwork",
      artwork: {
        op: "place-sprite",
        sprite: "starter:courier",
        actorId: "actor-courier",
        area: { x: 4, y: 4, width: 1, height: 1 },
      },
    });
    await compare({
      action: "artwork",
      artwork: {
        op: "edit-actor",
        actorId: "actor-courier",
        position: { x: 32, y: 32 },
        footprint: { x: 0, y: 4, width: 6, height: 4 },
      },
    });
    await compare({ action: "artwork", artwork: { op: "remove-actor", actorId: "actor-courier" } });
    const marker = { op: "place", kind: "player-spawn", area: { x: 1, y: 2, width: 1, height: 1 } };
    saved = await call("apply_blockout", {
      sceneId,
      baseRevision: saved.revision,
      edits: [marker],
    });
    const args = { sceneId, baseRevision: saved.revision };
    const diag = await call("diagnostics", args);
    expect(diag.findings).toEqual([]);
    expect(diag.sprites.onscreen).toBe(0);
    const movement = { ...args, inputs: [{ direction: "right", ticks: 8 }] };
    const run = await call("playtest", movement);
    expect(run.ticks).toBe(8);
    expect(run.player.x).toBeGreaterThan(8);
    expect(await call("playtest", { ...movement, replay: true })).toEqual(run);
    for (const format of ["gbdk", "tiled"]) {
      const archive = await call("export_scene", { ...args, format });
      const download = await page.request.get(
        new URL(`api/project/scenes/${sceneId}/${format}`, root).href,
      );
      expect(download.ok()).toBe(true);
      expect(Buffer.from(archive.zip, "base64")).toEqual(await download.body());
    }
    await page.goto(root.href);
    await expect(
      page.getByRole("button", { name: "River Market", exact: true }).first(),
    ).toBeVisible();
  },
);

mcpTest(
  "imports an atlas, restores tile layers and reopens its original metadata",
  async ({ callTool, workspace, page }) => {
    const path = join(workspace.folder, "Atlas");
    const call = (name, args = {}) => callTool(name, { path, ...args });
    const created = await call("create_project", { name: "Atlas" });
    const scene = await call("create_scene", {
      name: "Shop",
      width: 20,
      height: 18,
      baseRevision: created.revision,
    });
    const opened = await page.request.post(workspace.origin + "/api/project-open", {
      data: { path },
    });
    const root = new URL(opened.headers().location, workspace.origin);
    const source = new URL("../fixtures/atlas/", import.meta.url);
    const png = await readFile(new URL("room.png", source));
    const manifest = await readFile(new URL("room.atlas.json", source));
    const input = {
      baseRevision: scene.revision,
      kind: "gbc-atlas",
      importId: "import-" + "1".repeat(32),
      pngName: "room.png",
      png: png.toString("base64"),
      manifest: manifest.toString("base64"),
    };
    const imported = await call("import_artwork", input);
    expect(imported.project.artworkImports[0].gbcAtlas).toEqual(JSON.parse(manifest));
    expect((await call("open_project")).project.artworkImports).toEqual(
      imported.project.artworkImports,
    );
    const library = await call("list_artwork");
    expect(library.assets).toEqual(
      await (await page.request.get(new URL("api/artwork-assets", root).href)).json(),
    );
    const layers = [
      {
        id: "floor",
        name: "Mosaic",
        tiles: [
          {
            tile: library.assets.find((a) => a.packId === input.importId && a.kind === "tile").id,
            x: 2,
            y: 1,
            width: 1,
            height: 1,
          },
        ],
      },
    ];
    const args = { baseRevision: imported.revision, sceneId: scene.sceneId, layers };
    const result = await call("restore_scene_layer", args);
    expect(result.project.scenes[0].tileLayers).toEqual(layers);
    await expect(call("restore_scene_layer", args)).rejects.toThrow();
    expect(await (await page.request.get(new URL("api/project", root).href)).json()).toEqual({
      revision: result.revision,
      project: result.project,
    });
  },
);

mcpTest(
  "replays the editor's Forest Path jump and reports Reedwater scanline locations",
  async ({ workspace, callTool }) => {
    const fixtures = new URL("../fixtures/", import.meta.url);
    const path = join(workspace.folder, "Forest");
    await cp(new URL("forest-path/", fixtures), path, { recursive: true });
    const forest = await callTool("open_project", { path });
    // Same recording and landing coordinates as playtest.test.mjs.
    const result = await callTool("playtest", {
      path,
      baseRevision: forest.revision,
      replay: true,
      inputs: [
        { ticks: 20 },
        { ticks: 1, jump: true },
        { ticks: 45 },
        { ticks: 60, direction: "right" },
      ],
    });
    expect(result.ticks).toBe(126);
    expect(result.player).toMatchObject({ x: 88, y: 104 });
    const quay = join(workspace.folder, "Quay");
    await cp(new URL("reedwater-quay/", fixtures), quay, { recursive: true });
    const saved = await callTool("open_project", { path: quay });
    const room = saved.project.scenes[0];
    const camera = { x: (room.width - 20) * 8, y: 0 };
    const diagnostics = await callTool("diagnostics", {
      path: quay,
      baseRevision: saved.revision,
      sceneId: room.id,
      camera,
    });
    expect(diagnostics.sprites.onscreen).toBe(24);
    expect(diagnostics.sprites.contributors.length).toBeGreaterThan(0);
  },
);

mcpTest(
  "deletes only the selected unused import in the editor and MCP",
  { tag: "@platform-parity" },
  async ({ callTool, page, workspace }, testInfo) => {
    const path = join(workspace.folder, "Mossy Trail");
    const call = (name, args = {}, options) => callTool(name, { path, ...args }, options);
    const created = await call("create_project", { name: "Mossy Trail" });
    let saved = created;
    const scenes = [];
    for (const name of ["1-1 - Mossy Trail", "Forest Gate", "Lookout"]) {
      saved = await call("create_scene", {
        name,
        width: 20,
        height: 18,
        baseRevision: saved.revision,
      });
      scenes.push(saved.sceneId);
    }
    const files = new URL("../fixtures/atlas/", import.meta.url);
    const png = (await readFile(new URL("room.png", files))).toString("base64");
    const manifest = (await readFile(new URL("room.atlas.json", files))).toString("base64");
    const [mossy, gate, lookout] = scenes;
    const importIDs = ["1", "2", "3"].map((digit) => `import-${digit.repeat(32)}`);
    for (const [index, pngName] of [
      "Old Forest.png",
      "Background Trees.png",
      "room.png",
    ].entries()) {
      saved = await call("import_artwork", {
        baseRevision: saved.revision,
        kind: index === 2 ? "gbc-atlas" : "tiles",
        importId: importIDs[index],
        pngName,
        png,
        ...(index === 2 && { manifest }),
      });
    }
    // Saved imports use the normal project ID rules even though new imports use generated IDs.
    saved.project.artworkImports[0].id = "old-forest";
    await writeFile(created.path, JSON.stringify(saved.project));
    saved = await call("open_project");
    const [old, approved, atlas] = saved.project.artworkImports;
    const request = (packId, baseRevision = saved.revision) => ({ packId, baseRevision });
    saved = await call("restore_scene_layer", {
      sceneId: mossy,
      baseRevision: saved.revision,
      layers: [{ id: "ground", name: "Ground", tiles: [] }],
    });
    const unusedRevision = saved.revision;
    const tile = atlas.assets.find((asset) => asset.kind === "tile").id;
    const sprite = atlas.assets.find((asset) => asset.kind === "sprite");
    saved = await call("restore_scene_layer", {
      sceneId: gate,
      baseRevision: saved.revision,
      layers: [
        { id: "ground", name: "Ground", tiles: [{ tile, x: 1, y: 1, width: 3, height: 2 }] },
      ],
    });
    saved = await call("edit_scene", {
      sceneId: lookout,
      baseRevision: saved.revision,
      action: "artwork",
      artwork: {
        op: "place-sprite",
        sprite: sprite.id,
        area: { x: 2, y: 2, width: 1, height: 1 },
      },
    });
    await expect(call("delete_artwork_import", request(atlas.id, unusedRevision))).rejects.toThrow(
      /stale|changed/i,
    );
    for (const id of ["floor", "sprite:loose.png", `import-${"f".repeat(32)}`]) {
      await expect(call("delete_artwork_import", request(id))).rejects.toThrow(
        /saved artwork import/,
      );
    }
    const library = await call("list_artwork");
    const usage = [
      { sceneId: gate, name: "Forest Gate", paintedCells: 6, actors: 0 },
      { sceneId: lookout, name: "Lookout", paintedCells: 0, actors: 1 },
    ];
    const blocked = await call("delete_artwork_import", request(atlas.id), {
      raw: true,
      allowError: true,
    });
    expect(blocked.isError).toBe(true);
    expect(blocked.structuredContent).toEqual({
      packId: atlas.id,
      code: "import_in_use",
      usedBy: usage,
    });
    expect((await call("open_project")).revision).toBe(saved.revision);

    const clone = join(workspace.folder, "MCP copy");
    await cp(path, clone, { recursive: true });
    const removeMCP = await callTool("delete_artwork_import", { path: clone, ...request(old.id) });
    expect(removeMCP.packId).toBe(old.id);

    const opened = await page.request.post(`${workspace.origin}/api/project-open`, {
      data: { path },
    });
    const root = new URL(opened.headers().location, workspace.origin);
    const imports = new URL("api/artwork-imports", root);
    expect(await (await page.request.get(imports.href)).json()).toEqual({
      revision: saved.revision,
      imports: library.imports,
    });
    const rejectURL = new URL(`api/artwork-imports/${atlas.id}?revision=${saved.revision}`, root);
    const rejected = await page.request.delete(rejectURL.href);
    expect(rejected.status()).toBe(409);
    expect(await rejected.json()).toEqual({ code: "import_in_use", usedBy: usage });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(root.href);
    await page.getByRole("button", { name: "1-1 - Mossy Trail", exact: true }).first().click();
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await chooseEditingMode(page, "Artwork");
    await page.getByText("Sheet pattern", { exact: true }).click();
    await chooseSourceSheet(page, old.id);
    await page.locator("[data-sheet-x][data-sheet-y]").first().press("Enter");
    await page.locator("[data-sheet-x][data-sheet-y]").last().press("Enter");
    await expect(page.locator(".scene-artwork-action")).toHaveCount(0);
    await expect(page.getByLabel("Artwork canvas", { exact: true })).toHaveAccessibleDescription(
      /2 × 2.*Enter to place/,
    );
    const destination = await tilePoint(page, 2, 2);
    await page.mouse.click(destination.x, destination.y);
    await page.mouse.click(destination.x, destination.y, { button: "right" });
    await page.getByRole("menuitem", { name: "Copy", exact: true }).click();
    await historyButton(page, "Undo").click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    await openTileImportAction(page, "Manage imports", "keyboard");
    const manager = page.getByRole("dialog", { name: "Manage imports" });
    await manager.getByRole("button", { name: /atlas_room.*Used in 2 scenes/i }).click();
    await expect(manager.getByText("6 painted cells")).toBeVisible();
    const usedCapture = testInfo.outputPath("used-import.png");
    await page.screenshot({ path: usedCapture });
    await testInfo.attach("used import", {
      path: usedCapture,
      contentType: "image/png",
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByText("Widen the window to finish the open dialog before returning to World."),
    ).toBeVisible();
    await expect(manager).toBeHidden();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(manager.getByRole("button", { name: "Close" })).toBeInViewport();
    await expect(manager.getByRole("button", { name: "Open scene Lookout" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      1024,
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(manager.getByText("1 actor")).toBeVisible();
    await expect(manager.getByRole("button", { name: "Delete import" })).toBeDisabled();
    await manager.getByRole("button", { name: /Old Forest/ }).click();
    const deleteImport = manager.getByRole("button", { name: "Delete import" });
    const confirm = page.getByRole("alertdialog");
    await deleteImport.press("Enter");
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await testInfo.attach("delete confirmation", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    await page.keyboard.press("Escape");
    await expect(deleteImport).toBeFocused();
    await deleteImport.click();
    await confirm.getByRole("button", { name: "Delete import" }).click();
    await expect(manager.getByRole("button", { name: /Background Trees/ })).toBeFocused();
    await manager.getByRole("button", { name: "Close" }).click();
    await expect(tileImportsTrigger(page)).toBeFocused();
    await expect(
      page.getByText("This pattern uses deleted artwork. Choose a new pattern or tile.").first(),
    ).toBeVisible();
    const afterDelete = await tilePoint(page, 2, 2);
    await page.mouse.click(afterDelete.x, afterDelete.y);
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const paste = page.getByRole("button", { name: "Paste", exact: true });
    await expect(paste).toBeDisabled();
    await expect(paste).toHaveAccessibleDescription(
      "The clipboard uses deleted artwork. Copy or cut a new selection.",
    );
    const reopen = page.url();
    await page.goto(reopen);
    const editorSaved = await snapshot(page);
    const mcpSaved = await callTool("open_project", { path: clone });
    expect(editorSaved.revision).toBe(removeMCP.revision);
    expect(editorSaved.project).toEqual(mcpSaved.project);
    expect(editorSaved.project.artworkImports).toEqual([approved, atlas]);
    expect(editorSaved.project.scenes).toEqual(saved.project.scenes);
    expect(editorSaved.project.scenes[0].id).toBe(mossy);
    await chooseEditingMode(page, "Artwork");
    await expect(page.locator(`[data-tile-id="${approved.assets[0].id}"]`)).toBeVisible();
    await expect(page.locator(`[data-tile-id="${old.assets[0].id}"]`)).toHaveCount(0);

    saved = await call("restore_scene_layer", {
      sceneId: gate,
      baseRevision: editorSaved.revision,
      layers: [],
    });
    const last = await call("delete_artwork_import", request(atlas.id), {
      raw: true,
      allowError: true,
    });
    expect(last.structuredContent.usedBy).toEqual(usage.slice(1));
    const actor = saved.project.scenes.find(({ id }) => id === lookout).actors.at(-1);
    saved = await call("edit_scene", {
      sceneId: lookout,
      baseRevision: saved.revision,
      action: "artwork",
      artwork: { op: "remove-actor", actorId: actor.id },
    });
    const removed = await call("delete_artwork_import", request(atlas.id));
    expect((await call("list_artwork")).imports.map(({ packId }) => packId)).toEqual([approved.id]);
    await page.reload();
    await chooseEditingMode(page, "Artwork");
    await openTileImportAction(page, "Manage imports");
    await manager.getByRole("button", { name: "Delete import" }).click();
    await confirm.getByRole("button", { name: "Delete import" }).click();
    await expect(manager.getByText("No artwork imports.")).toBeVisible();
    await expect(manager.getByRole("heading", { name: "Manage imports" })).toBeFocused();
    expect((await snapshot(page)).revision).not.toBe(removed.revision);
  },
);

mcpTest(
  "imports a Tiled sheet and paints matching editor and MCP stamps",
  { tag: "@platform-parity" },
  async ({ page, workspace, callTool, browserName }, testInfo) => {
    const verdant = process.env.CARTQUILT_VERDANT_TILED;
    const pngName = verdant ? "autotile_v05_mason_on_flag.png" : "room.png";
    const source = verdant
      ? join(verdant, pngName)
      : new URL("../fixtures/atlas/room.png", import.meta.url);
    const png = await readFile(source);
    const count = verdant ? 48 : 1;
    const tsx = verdant
      ? await readFile(join(verdant, "verdant-00-sampler.autotile_v05_mason_on_flag.tsx"))
      : Buffer.from(
          '<tileset name="Meadow and Marsh — Woodland Terrain Collection — Sloped Riverside Variants" tilewidth="16" tileheight="16" tilecount="1" columns="1"><image source="room.png"/></tileset>',
        );
    const tsj = {
      type: "tileset",
      name: "JSON tiles",
      tilewidth: 16,
      tileheight: 16,
      tilecount: count,
      columns: verdant ? 12 : 1,
      image: pngName,
    };
    const path = join(workspace.folder, "threadvale");
    const call = (tool, args) => callTool(tool, { path, ...args });
    let sceneId;
    let sceneName;
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      sceneId = scene.id;
      sceneName = scene.name;
      scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
    });
    const editorRoot = page.url();
    await page.getByRole("button", { name: sceneName, exact: true }).first().click();
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await chooseEditingMode(page, "Artwork");
    const launcher = tileImportsTrigger(page);
    await openTileImportAction(page);
    await page.getByLabel("Import format").selectOption("tiled");
    const dialog = page.getByRole("dialog", { name: "Import Tiled tileset" });
    await dialog.getByLabel("Tiled tileset", { exact: true }).setInputFiles({
      name: "tiles.tsx",
      mimeType: "application/xml",
      buffer: tsx,
    });
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(dialog.getByRole("button", { name: "Import", exact: true })).toBeInViewport();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByText("Scene editing needs a wider window.", { exact: false }),
    ).toBeVisible();
    await expect(dialog).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Tiled tileset", { exact: true })).toHaveValue(/tiles\.tsx$/);
    const pngField = dialog.getByLabel("Referenced PNG");
    await pngField.setInputFiles({ name: "wrong.png", mimeType: "image/png", buffer: png });
    const before = await snapshot(page);
    await dialog.getByRole("button", { name: "Import", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText(pngName);
    expect(await snapshot(page)).toEqual(before);
    await pngField.setInputFiles({ name: pngName, mimeType: "image/png", buffer: png });
    await dialog.getByRole("button", { name: "Import", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(launcher).toBeFocused();
    const imported = await snapshot(page);
    const tsxAssets = imported.project.artworkImports[0].assets;
    const stampAssets = tsxAssets.filter(({ tiled }) => tiled);
    expect(stampAssets.map(({ tiled }) => tiled.id)).toEqual(
      Array.from({ length: count }, (_, i) => i),
    );
    const { id, tiled } = stampAssets[0];
    expect(tiled).toMatchObject({ id: 0, width: 2, height: 2 });
    expect(tiled.cells).toHaveLength(4);
    const button = artworkTile(page, id);
    await expect(artworkTile(page, tiled.cells[1])).toHaveCount(0);
    const tiles = page.getByRole("region", { name: "Tiles", exact: true });
    const brushDetails = tiles.locator(".artwork-current-brush");
    const brushSummary = brushDetails.locator("summary");
    const brush = tiles.getByRole("status", { name: "Current brush" });
    const paletteLayout = () =>
      tiles.evaluate((section) => {
        const top = section.getBoundingClientRect().top;
        return {
          height: section.getBoundingClientRect().height,
          cellInfoTop:
            section
              .closest(".scene-inspector")
              .querySelector(".scene-cell-info")
              .getBoundingClientRect().top - top,
          offsets: Array.from(
            section.querySelectorAll('input[type="search"], .scene-palette'),
            (node) => node.getBoundingClientRect().top - top,
          ),
        };
      });
    const unselectedLayout = await paletteLayout();
    const sizeControl = tiles.getByRole("button", { name: "Brush size", exact: true });
    await expect(sizeControl).toBeDisabled();
    await expect(brushSummary).toHaveText("No tile selected");
    await expect(page.locator(".scene-artwork-action")).toHaveCount(0);
    await expect(brushDetails).not.toHaveAttribute("open");
    await button.focus();
    await button.press("Enter");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    expect(await paletteLayout()).toEqual(unselectedLayout);
    await expect(sizeControl).toBeEnabled();
    await expect(page.locator(".scene-artwork-action")).toHaveCount(0);
    await expect(page.getByLabel("Artwork canvas", { exact: true })).toHaveAccessibleDescription(
      /Stamp · 2 × 2.*Enter to place/,
    );
    const packName = imported.project.artworkImports[0].name;
    const manage = tiles.getByRole("button", { name: "Manage imports" });
    const importCommand = tiles.getByRole("button", { name: "Import artwork", exact: true });
    const manager = page.getByRole("dialog", { name: "Manage imports" });
    const search = tiles.getByRole("searchbox");
    const floor = artworkTile(page, "floor");
    const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
      const importedLayout = await paletteLayout();
      await floor.press("Enter");
      await expect(brushSummary).toHaveAccessibleName("Current brush, Floor");
      expect(await paletteLayout()).toEqual(importedLayout);
      await button.press("Enter");
      await expect(brushSummary).toHaveAccessibleName("Current brush, Tile 0");
      expect(await paletteLayout()).toEqual(importedLayout);
      if (width === 1440) await brushSummary.press("Enter");
      else await brushSummary.click();
      await expect(brushDetails).toHaveAttribute("open", "");
      await expect(brush.locator("strong")).toHaveText("Tile 0");
      await expect(brush.getByText("2 × 2 cells", { exact: true })).toBeVisible();
      await expect(brush.getByText(packName, { exact: true })).toBeVisible();
      expect(await brush.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      expect(
        await brush.getByText(packName, { exact: true }).evaluate((node) => {
          const palette = node.closest("section").querySelector(".scene-palette");
          const text = document.createRange();
          text.selectNodeContents(node);
          return (
            node.getBoundingClientRect().top >= palette.getBoundingClientRect().bottom &&
            Array.from(text.getClientRects()).every((line) => line.width <= node.clientWidth + 1)
          );
        }),
      ).toBe(true);
      const expanded = await paletteLayout();
      expect(expanded.offsets).toEqual(importedLayout.offsets);
      expect(expanded.height).toBeGreaterThan(importedLayout.height);
      await floor.press("Enter");
      await expect(brush.locator("strong")).toHaveText("Floor");
      await expect(brushDetails).toHaveAttribute("open", "");
      expect((await paletteLayout()).height).toBeLessThan(expanded.height);
      await button.press("Enter");
      await expect(brush.locator("strong")).toHaveText("Tile 0");
      expect(await paletteLayout()).toEqual(expanded);
      if (width === 1024) {
        await page.screenshot({ path: testInfo.outputPath("tile-brush-expanded-narrow.png") });
      }
      await brushSummary.press("Enter");
      await expect(brushDetails).not.toHaveAttribute("open");
      expect(await paletteLayout()).toEqual(importedLayout);
      await expect(tiles.getByRole("button", { name: "Browse tiles" })).toBeVisible();
      await expect(manage).toBeHidden();
      expect(
        await search.evaluate((node) => {
          const section = node.closest("section");
          const layout = getComputedStyle(section);
          return (
            Math.abs(
              node.getBoundingClientRect().width +
                parseFloat(layout.paddingLeft) +
                parseFloat(layout.paddingRight) -
                section.clientWidth,
            ) <= 1
          );
        }),
      ).toBe(true);
      if (width === 1024) {
        await page.screenshot({ path: testInfo.outputPath("tile-brush-readout-narrow.png") });
      }
      await launcher.press("Enter");
      if (width === 1024) {
        await expect(importCommand).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath("tile-import-menu-narrow.png") });
      }
      await page.keyboard.press(tab);
      await expect(importCommand).toBeFocused();
      await page.keyboard.press(tab);
      await expect(manage).toBeFocused();
      await manage.press("Enter");
      await expect(manager).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(launcher).toBeFocused();
      await openTileImportAction(page, "Import artwork", "keyboard");
      const importDialog = page.getByRole("dialog", { name: /^Import/ });
      await expect(importDialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(launcher).toBeFocused();
      await openTileImportAction(page, "Manage imports");
      await expect(manager).toBeVisible();
      await page.keyboard.press("Escape");
      await openTileImportAction(page);
      await expect(importDialog).toBeVisible();
      await page.keyboard.press("Escape");
    }
    const narrowInspector = await page.addStyleTag({
      content: ".scene-desk { --inspector-width: 180px; }",
    });
    await expect(launcher).toBeVisible();
    expect(await search.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await narrowInspector.evaluate((node) => node.remove());
    await search.fill("no tile matches this query");
    await expect(button).toHaveCount(0);
    await expect(brushSummary).toHaveAccessibleName("Current brush, Tile 0");
    await search.clear();
    await page.setViewportSize({ width: 1440, height: 900 });
    const tool = (name) =>
      page.getByRole("group", { name: "Canvas tools" }).getByRole("button", { name, exact: true });
    const rectangle = page
      .getByRole("group", { name: "Area tool" })
      .getByRole("button", { name: "Rectangle", exact: true });
    await expect(rectangle).toBeDisabled();
    await tool("Eraser").click();
    await expect(rectangle).toBeEnabled();
    await tool("Brush").click();
    await expect(rectangle).toBeDisabled();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    const point = await tilePoint(page, 2, 2);
    const blank = await artworkLayerPixel(page);
    await page.mouse.click(point.x, point.y);
    await expect.poll(() => artworkLayerPixel(page)).not.toEqual(blank);
    const save = page.getByRole("button", { name: "Save artwork", exact: true });
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await expect.poll(() => artworkLayerPixel(page)).toEqual(blank);
    await page.mouse.click(point.x, point.y);
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const painted = await snapshot(page);
    const expected = (ids, x, y) =>
      ids.map((tile, i) => ({
        tile,
        x: x + (i % 2),
        y: y + Math.floor(i / 2),
        width: 1,
        height: 1,
      }));
    expect(painted.project.scenes[0].tileLayers[0].tiles).toEqual(expected(tiled.cells, 2, 2));

    const jsonImport = await call("import_artwork", {
      baseRevision: painted.revision,
      importId: `import-${"2".repeat(32)}`,
      kind: "tiled",
      pngName,
      png: png.toString("base64"),
      manifestName: "tiles.tsj",
      manifest: Buffer.from(JSON.stringify(tsj)).toString("base64"),
    });
    const jsonAssets = jsonImport.project.artworkImports[1].assets;
    expect(jsonAssets.map(({ image }) => image)).toEqual(tsxAssets.map(({ image }) => image));
    const { assets } = await call("list_artwork", {});
    const jsonStamp = assets.find(({ id }) => id === jsonAssets[0].id);
    expect(jsonStamp.tiled).toEqual(jsonAssets[0].tiled);
    const stampEdit = {
      baseRevision: jsonImport.revision,
      sceneId,
      action: "artwork",
      artwork: {
        op: "paint-stamp",
        layerId: "ground",
        tile: jsonStamp.id,
        position: { x: 5, y: 2 },
      },
    };
    const missing = jsonAssets[1].image;
    const blob = join(path, "assets", "imports", `${missing}.png`);
    await rename(blob, `${blob}.backup`);
    try {
      await expect(call("edit_scene", stampEdit)).rejects.toThrow(
        /imported artwork is unavailable/,
      );
      const [layer] = jsonImport.project.scenes[0].tileLayers;
      const rejected = await page.request.put(
        new URL(`api/project/scenes/${sceneId}/artwork`, editorRoot).href,
        {
          data: {
            baseRevision: jsonImport.revision,
            layers: [
              { ...layer, tiles: [...layer.tiles, ...expected(jsonStamp.tiled.cells, 5, 2)] },
            ],
          },
        },
      );
      expect(rejected.status()).toBe(400);
      expect(await rejected.text()).toContain("imported artwork is unavailable");
      expect(await snapshot(page)).toEqual({
        revision: jsonImport.revision,
        project: jsonImport.project,
      });
    } finally {
      await rename(`${blob}.backup`, blob);
    }
    const placed = await call("edit_scene", stampEdit);
    expect(placed.project.scenes[0].tileLayers[0].tiles).toEqual([
      ...expected(tiled.cells, 2, 2),
      ...expected(jsonStamp.tiled.cells, 5, 2),
    ]);
    await page.goto(editorRoot);
    await page.getByRole("button", { name: sceneName, exact: true }).first().click();
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await chooseEditingMode(page, "Artwork");
    await expect(artworkTile(page, id)).toBeVisible();
    expect(await snapshot(page)).toEqual({ revision: placed.revision, project: placed.project });
  },
);

mcpTest(
  "browses original sheet positions without changing the brush until selection",
  { tag: "@platform-parity" },
  async ({ page, workspace, callTool }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const path = join(workspace.folder, "threadvale");
    const call = (name, args = {}) => callTool(name, { path, ...args });
    let sceneId;
    let sceneName;
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      sceneId = scene.id;
      sceneName = scene.name;
      scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
    });
    const editorRoot = page.url();
    const png = await page.evaluate(() => {
      const sheet = document.createElement("canvas");
      sheet.width = 60;
      sheet.height = 43;
      const context = sheet.getContext("2d");
      const colors = ["#567551", "#6f9163", "#d19d68", "#4a779c", "#985f69"];
      for (const [id, color] of colors.entries()) {
        const x = 2 + (id % 3) * 19;
        const y = 2 + Math.floor(id / 3) * 19;
        context.fillStyle = color;
        context.fillRect(x, y, 16, 16);
        context.fillStyle = "#dcdeba";
        context.fillRect(x + 2, y + 2, 4 + id, 6);
      }
      return sheet.toDataURL().split(",")[1];
    });
    const sheetLayout = { width: 60, height: 43, tileSize: 16, columns: 3, margin: 2, spacing: 3 };
    const tiled = await call("import_artwork", {
      baseRevision: (await call("list_artwork")).revision,
      importId: `import-${"a".repeat(32)}`,
      kind: "tiled",
      pngName: "bank.png",
      png,
      manifestName: "bank.tsj",
      manifest: Buffer.from(
        JSON.stringify({
          type: "tileset",
          name: "River banks",
          image: "bank.png",
          tilecount: 5,
          columns: 3,
          margin: 2,
          spacing: 3,
          tilewidth: 16,
          tileheight: 16,
        }),
      ).toString("base64"),
    });
    const largePNG = await page.evaluate(() => {
      const sheet = document.createElement("canvas");
      sheet.width = 256;
      sheet.height = 192;
      const context = sheet.getContext("2d");
      for (let row = 0; row < 24; row++) {
        for (let column = 0; column < 32; column++) {
          context.fillStyle = ["#a98151", "#6f9163", "#54788f"][(row + column) % 3];
          context.fillRect(column * 8, row * 8, 8, 8);
        }
      }
      return sheet.toDataURL().split(",")[1];
    });
    const large = await call("import_artwork", {
      baseRevision: tiled.revision,
      importId: `import-${"c".repeat(32)}`,
      kind: "tiles",
      pngName: "River banks.png",
      png: largePNG,
    });
    const [pack, widePack] = large.project.artworkImports;
    await mkdir(join(path, "assets", "tiles"), { recursive: true });
    await cp(
      new URL("../../web/static/starter/floor.png", import.meta.url),
      join(path, "assets", "tiles", "42.png"),
    );
    await page.reload();
    const catalog = await call("list_artwork");
    const response = await page.request.get(new URL("api/artwork-imports", editorRoot).href);
    expect(response.ok()).toBeTruthy();
    expect(await response.json()).toEqual({ revision: catalog.revision, imports: catalog.imports });
    expect(catalog.imports[0].tileSheet).toEqual(sheetLayout);
    expect(catalog.imports[1].tileSheet).toEqual({
      width: 256,
      height: 192,
      tileSize: 8,
      columns: 32,
      margin: 0,
      spacing: 0,
    });
    const sourceTile = catalog.assets.find(
      (tile) => tile.packId === pack.id && tile.tiled?.id === 4,
    );
    expect(sourceTile.tiled.cells).toHaveLength(4);

    await page.getByRole("button", { name: sceneName, exact: true }).first().click();
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await chooseEditingMode(page, "Artwork");
    await artworkTile(page, "floor").click();
    const draftPoint = await tilePoint(page, 2, 2);
    await page.mouse.click(draftPoint.x, draftPoint.y);
    await expect(page.getByRole("button", { name: "Save artwork", exact: true })).toBeEnabled();
    const external = await call("edit_scene", {
      sceneId,
      action: "rename",
      name: "River Court",
      baseRevision: catalog.revision,
    });
    const launcher = page.getByRole("button", { name: "Browse tiles", exact: true });
    await launcher.press("Enter");
    const browser = page.getByRole("dialog", { name: "Browse tiles" });
    const search = browser.getByRole("searchbox", { name: "Find tile" });
    const source = browser.getByRole("combobox", { name: "Source" });
    const grid = browser.getByRole("grid", { name: "Original sheet tile positions" });
    const tile = (id) => grid.getByRole("button", { name: `Tile ${id}`, exact: true });
    const current = page
      .getByRole("region", { name: "Tiles", exact: true })
      .locator(".artwork-brush-preview");
    await expect(search).toBeFocused();
    await expect(
      source.getByRole("option", { name: "River banks · Import 1", exact: true }),
    ).toHaveAttribute("value", pack.id);
    await expect(
      source.getByRole("option", { name: "River banks · Import 2", exact: true }),
    ).toHaveAttribute("value", widePack.id);
    await source.selectOption({ label: "Starter and loose tiles" });
    await search.fill("42");
    await expect(browser.getByRole("status")).toHaveText("1 of 5 tiles match");
    await search.press("Enter");
    await expect(browser.getByRole("button", { name: "42", exact: true })).toBeFocused();
    await search.clear();
    await source.selectOption(widePack.id);
    await expect(grid.getByRole("button")).toHaveCount(768);
    await expect(grid.locator("img")).toHaveCount(0);
    const paper = browser.locator(".tile-browser-paper");
    const centeredColumn = () =>
      paper.evaluate((node) => {
        const viewport = node.parentElement;
        const sheet = node.getBoundingClientRect();
        return (
          ((viewport.getBoundingClientRect().left +
            viewport.clientLeft +
            viewport.clientWidth / 2 -
            sheet.left) /
            sheet.width) *
          256
        );
      });
    await expect.poll(centeredColumn).toBeCloseTo(128, 0);
    await browser.getByRole("combobox", { name: "Zoom" }).selectOption("6");
    await expect.poll(centeredColumn).toBeCloseTo(128, 0);
    await search.fill("(31, 24)");
    await expect(browser.getByRole("status")).toHaveText("1 of 768 tiles match");
    await expect
      .poll(() =>
        browser
          .locator(".tile-browser-viewport")
          .evaluate((node) => node.scrollTop > 0 && node.scrollLeft > 0),
      )
      .toBeTruthy();
    await search.press("Enter");
    await expect(
      grid.getByRole("button", { name: "River banks (31, 24)", exact: true }),
    ).toBeFocused();
    await expect(browser.locator(".tile-browser-details > :last-child")).toContainText("Floor");
    await search.clear();
    await source.selectOption(pack.id);
    await expect(grid).toHaveAttribute("aria-colcount", "3");
    await expect(grid).toHaveAttribute("aria-rowcount", "2");
    await expect(grid.getByRole("button")).toHaveCount(5);
    await expect(grid.locator("img")).toHaveCount(0);
    const art = browser.locator(".tile-browser-sheet-art");
    await expect.poll(() => art.evaluate((image) => image.naturalWidth)).toBe(60);
    expect(
      await art.evaluate((image) => {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0);
        return Array.from(context.getImageData(21, 21, 1, 1).data);
      }),
    ).toEqual([152, 95, 105, 255]);
    await expect(grid.locator('tr[aria-rowindex="2"] td[aria-colindex="3"]')).toHaveCount(0);
    await tile(2).focus();
    await tile(2).press("ArrowDown");
    await expect(tile(4)).toBeFocused();
    await browser.getByRole("combobox", { name: "Zoom" }).selectOption("3");
    const position = () =>
      tile(4).evaluate((node) => {
        const origin = node.closest("table").getBoundingClientRect();
        const box = node.getBoundingClientRect();
        return [box.x - origin.x, box.y - origin.y, box.width, box.height];
      });
    await expect.poll(position).toEqual([63, 63, 48, 48]);
    await tile(4).hover();
    await expect(tile(4)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(browser.locator(".tile-browser-inspected")).toContainText("Column 2, row 2");
    await expect(browser.locator(".tile-browser-details > :last-child")).toContainText("Floor");
    await search.fill("999");
    await expect(browser.getByRole("status")).toHaveText("No matching tiles");
    await search.fill("Tile 4");
    await expect(browser.getByRole("status")).toHaveText("1 of 5 tiles match");
    await expect(tile(0)).toHaveAttribute("data-dimmed", "true");
    expect(await position()).toEqual([63, 63, 48, 48]);
    await search.press("Enter");
    await expect(tile(4)).toBeFocused();
    await expect(grid.locator('button[tabindex="0"]')).toHaveCount(1);
    await expect(tile(4)).toHaveAttribute("aria-pressed", "false");
    await tile(4).press("ArrowUp");
    await expect(tile(1)).toBeFocused();
    await expect(browser.locator(".tile-browser-details > :last-child")).toContainText("Floor");
    await browser.screenshot({ path: testInfo.outputPath("tile-browser-desktop.png") });
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(browser.getByRole("button", { name: "Close", exact: true })).toBeInViewport();
    await browser.screenshot({ path: testInfo.outputPath("tile-browser-narrow.png") });
    await page.setViewportSize({ width: 900, height: 640 });
    await expect(browser).toBeHidden();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(browser).toBeVisible();
    await expect(search).toHaveValue("Tile 4");
    await page.keyboard.press("Escape");
    await expect(browser).toBeHidden();
    await expect(launcher).toBeFocused();
    await expect(current).toHaveText("Floor");
    expect((await snapshot(page)).revision).toBe(external.revision);
    await expect(page.getByRole("button", { name: "Save artwork", exact: true })).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(page.getByRole("button", { name: "Save artwork", exact: true })).toBeDisabled();

    await launcher.click();
    await tile(0).click();
    await expect(browser).toBeHidden();
    await expect(current).toHaveText("Tile 0");

    await launcher.click();
    const ring = (cell) => cell.evaluate((node) => getComputedStyle(node, "::after").boxShadow);
    await expect(tile(0)).toHaveAttribute("aria-pressed", "true");
    await search.focus();
    await tile(0).hover();
    const selectionRing = await ring(tile(0));
    expect(selectionRing).toContain("196, 223, 160");
    expect(selectionRing).toContain("4px");
    await tile(1).hover();
    expect(await ring(tile(1))).toContain("225, 233, 229");
    expect(await ring(tile(1))).toContain("3px");
    expect(await ring(tile(0))).toBe(selectionRing);
    await search.hover();
    expect(await ring(tile(1))).toBe("none");
    expect(await ring(tile(0))).toBe(selectionRing);
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("Tile 4");
    await expect(browser.getByRole("status")).toHaveText("1 of 5 tiles match");
    await search.press("Enter");
    await expect(tile(4)).toBeFocused();
    await tile(4).press("Enter");
    await expect(browser).toBeHidden();
    await expect(launcher).toBeFocused();
    await expect(current).toHaveText("Tile 4");
    expect((await snapshot(page)).revision).toBe(external.revision);
    await launcher.click();
    await expect(tile(4)).toHaveAttribute("aria-pressed", "true");
    await expect(tile(4)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await browser.getByRole("button", { name: "Close", exact: true }).click();
    await expect(current).toHaveText("Tile 4");

    const point = await tilePoint(page, 2, 2);
    await page.mouse.click(point.x, point.y);
    await page.getByRole("button", { name: "Save artwork", exact: true }).click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const painted = await snapshot(page);
    const mcp = await call("edit_scene", {
      sceneId,
      baseRevision: painted.revision,
      action: "artwork",
      artwork: {
        op: "paint-stamp",
        layerId: "ground",
        tile: sourceTile.id,
        position: { x: 5, y: 2 },
      },
    });
    const editorCells = painted.project.scenes[0].tileLayers[0].tiles;
    const mcpCells = mcp.project.scenes[0].tileLayers[0].tiles.filter(({ x }) => x >= 5);
    expect(editorCells.map(({ tile }) => tile)).toEqual(sourceTile.tiled.cells);
    expect(mcpCells).toEqual(editorCells.map((cell) => ({ ...cell, x: cell.x + 3 })));
  },
);

mcpTest(
  "paints one continuous Tiled stamp stroke in the editor and MCP",
  { tag: "@platform-parity" },
  async ({ page, workspace, callTool }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    let sceneId;
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      sceneId = scene.id;
      scene.tileLayers = [
        { id: "comparison", name: "Comparison", tiles: [] },
        { id: "ground", name: "Ground", tiles: [] },
      ];
    });
    const path = join(workspace.folder, "threadvale");
    const call = (name, args) => callTool(name, { path, ...args });
    const png = await page.evaluate(() => {
      const sheet = document.createElement("canvas");
      sheet.width = sheet.height = 16;
      const context = sheet.getContext("2d");
      ["#ac652f", "#b29c56", "#50834a", "#4e7795"].forEach((color, index) => {
        context.fillStyle = color;
        context.fillRect((index % 2) * 8, Math.floor(index / 2) * 8, 8, 8);
      });
      return sheet.toDataURL().split(",")[1];
    });
    const tiled = await call("import_artwork", {
      baseRevision: (await snapshot(page)).revision,
      importId: `import-${"a".repeat(32)}`,
      kind: "tiled",
      pngName: "clay.png",
      png,
      manifestName: "clay.tsx",
      manifest: Buffer.from(
        '<tileset name="Clay" tilewidth="16" tileheight="16" tilecount="1" columns="1"><image source="clay.png"/></tileset>',
      ).toString("base64"),
    });
    const imported = await call("import_artwork", {
      baseRevision: tiled.revision,
      importId: `import-${"b".repeat(32)}`,
      kind: "tiles",
      pngName: "clay.png",
      png,
    });
    const [stamp] = imported.project.artworkImports[0].assets;
    const [tile] = imported.project.artworkImports[1].assets;
    await page.reload();
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await chooseEditingMode(page, "Artwork");
    await page.getByRole("button", { name: "Select layer Ground" }).click();
    const canvas = page.getByLabel("Artwork canvas", { exact: true });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const save = button("Save artwork");
    const move = async (x, y) => {
      const p = await tilePoint(page, x, y);
      await page.mouse.move(p.x, p.y);
    };
    const pixelAt = (x, y) =>
      canvas.evaluate(
        (node, { x, y }) => {
          const rect = node.getBoundingClientRect();
          const plane = node.parentElement.getBoundingClientRect();
          const size = plane.width / 20;
          return [
            ...node
              .getContext("2d")
              .getImageData(
                (x + 0.5) * size + plane.x - rect.x,
                (y + 0.5) * size + plane.y - rect.y,
                1,
                1,
              ).data,
          ];
        },
        { x, y },
      );
    const blank = await pixelAt(3, 1);
    const clay = [172, 101, 47, 255];
    await artworkTile(page, tile.id).click();
    await move(2, 8);
    await page.mouse.down();
    await move(5, 8);
    await expect.poll(() => pixelAt(3, 8)).toEqual(clay);
    await page.mouse.up();
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();

    const planeWidth = () => page.locator(".blockout-plane").evaluate((plane) => plane.offsetWidth);
    const wideWidth = await planeWidth();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect.poll(planeWidth).toBeLessThan(wideWidth);
    await artworkTile(page, stamp.id).click();
    await canvas.press("ArrowRight");
    await canvas.press("Enter");
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await move(1, 1);
    await page.mouse.down();
    await move(7, 1);
    await expect.poll(() => pixelAt(3, 1)).toEqual(clay);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(save).toBeDisabled();
    await expect.poll(() => pixelAt(3, 1)).toEqual(blank);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(planeWidth).toBe(wideWidth);
    await move(1, 1);
    await page.mouse.down();
    await move(6, 1);
    const rightHalf = [178, 156, 86, 255];
    await expect.poll(() => pixelAt(6, 1)).toEqual(rightHalf);
    await page.mouse.up();
    await expect(save).toBeEnabled();
    await expect.poll(() => pixelAt(6, 1)).toEqual(rightHalf);
    await expect.poll(() => pixelAt(7, 1)).toEqual(blank);
    await move(8, 1);
    await expect.poll(() => pixelAt(8, 1)).toEqual(clay);
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();

    await move(1, 1);
    await page.mouse.down();
    await move(7, 1);
    await move(7, 5);
    await move(19, 5);
    await expect.poll(() => pixelAt(1, 1)).toEqual(clay);
    await expect.poll(() => pixelAt(7, 3)).toEqual(clay);
    await expect.poll(() => pixelAt(17, 5)).toEqual(clay);
    expect((await snapshot(page)).revision).toBe(imported.revision);
    await page.mouse.up();
    await expect(save).toBeEnabled();
    await move(19, 10);
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await expect.poll(() => pixelAt(3, 1)).toEqual(blank);
    await historyButton(page, "Redo").click();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");

    const saved = await snapshot(page);
    const editor = saved.project.scenes[0].tileLayers[1];
    const positions = [
      [1, 1],
      [3, 1],
      [5, 1],
      [7, 1],
      [7, 3],
      [7, 5],
      [9, 5],
      [11, 5],
      [13, 5],
      [15, 5],
      [17, 5],
    ].map(([x, y]) => ({ x, y }));
    expect(editor.terrainPlacements).toEqual(
      positions.map((point) => ({ ...point, cells: stamp.tiled.cells })),
    );
    const paint = (positions) =>
      call("edit_scene", {
        baseRevision: saved.revision,
        sceneId,
        action: "artwork",
        artwork: { op: "paint-stamp", layerId: "comparison", tile: stamp.id, positions },
      });
    await expect(paint([...positions, { x: 19, y: 5 }])).rejects.toThrow(/full pattern inside/);
    await expect(paint([...positions, { x: 2, y: 1 }])).rejects.toThrow(/must not overlap/);
    expect(await snapshot(page)).toEqual(saved);
    const comparison = (await paint(positions)).project.scenes[0].tileLayers[0];
    expect(comparison.tiles).toEqual(editor.tiles);
    expect(comparison.terrainPlacements).toEqual(editor.terrainPlacements);
  },
);

mcpTest(
  "preserves terrain identity only for intact aligned artwork moves in the editor and MCP",
  { tag: "@platform-parity" },
  async ({ page, workspace, callTool }) => {
    let sceneId;
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      sceneId = scene.id;
      scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
    });
    const root = page.url();
    const editorPath = join(workspace.folder, "threadvale");
    const mcpPath = join(workspace.folder, "mcp-terrain-move");
    const layerId = "ground";
    const fixture = (extension) =>
      new URL(`../fixtures/tiled-terrain/roads.${extension}`, import.meta.url);
    const imported = await callTool("import_artwork", {
      path: editorPath,
      baseRevision: (await snapshot(page)).revision,
      importId: `import-${"9".repeat(32)}`,
      kind: "tiled",
      pngName: "roads.png",
      png: (await readFile(fixture("png"))).toString("base64"),
      manifestName: "roads.tsj",
      manifest: (await readFile(fixture("tsj"))).toString("base64"),
    });
    await cp(editorPath, mcpPath, { recursive: true });
    const [{ id: setId }] = imported.project.artworkImports[0].terrainSets;
    const call = (name, args = {}) => callTool(name, { path: mcpPath, ...args });
    const edit = (baseRevision, artwork) =>
      call("edit_scene", {
        baseRevision,
        sceneId,
        action: "artwork",
        artwork: { layerId, ...artwork },
      });
    const terrain = (color, x, y) => ({
      op: "paint-terrain",
      terrain: { setId, color, cells: [{ x, y }] },
    });
    const move = (area, x, y) => ({ op: "move-tiles", area, position: { x, y } });
    const layer = ({ project }) => project.scenes.find(({ id }) => id === sceneId).tileLayers[0];
    const sortTiles = (tiles) => tiles.toSorted((a, b) => a.y - b.y || a.x - b.x);
    const expectLayer = (actual, expected) =>
      expect({ ...actual, tiles: sortTiles(actual.tiles) }).toEqual({
        ...expected,
        tiles: sortTiles(expected.tiles),
      });

    const button = (name) => page.getByRole("button", { name, exact: true });
    const canvas = page.getByLabel("Artwork canvas", { exact: true });
    const save = async () => {
      await button("Save artwork").click();
      await expect(sceneSaveState(page)).toHaveText("Saved");
      return layer(await snapshot(page));
    };
    const reopen = async () => {
      await page.goto(root);
      await button("Open scene").click();
      await chooseEditingMode(page, "Artwork");
      await setSceneReference(page, "Blockout", false);
    };
    const chooseRoad = async () => {
      await page.getByRole("button", { name: /^Terrain brush / }).click();
      await page
        .getByRole("group", { name: "Terrain brush", exact: true })
        .getByRole("button", { name: "Road", exact: true })
        .click();
    };
    const click = async (x, y) => {
      const point = await tilePoint(page, x, y);
      await page.mouse.click(point.x, point.y);
    };
    const drag = async (x, y, endX, endY) => {
      await stroke(page, x, y, endX, endY);
      await page.mouse.up();
    };

    await page.setViewportSize({ width: 1440, height: 900 });
    await reopen();
    await chooseRoad();
    await click(2, 2);
    const placed = await save();
    const mcpPlaced = await edit(imported.revision, terrain(1, 2, 2));
    expectLayer(layer(mcpPlaced), placed);
    const [placement] = placed.terrainPlacements;
    expect(placement).toEqual({
      x: 2,
      y: 2,
      setId,
      cells: sortTiles(placed.tiles).map(({ tile }) => tile),
    });
    expect(placement.cells).toHaveLength(4);

    const single = { x: 2, y: 2, width: 1, height: 1 };
    await button("Select / move").click();
    await drag(2, 2, 2, 2);
    await drag(2, 2, 6, 2);
    const partial = await save();
    expect(partial.terrainPlacements).toBeUndefined();
    expect(partial.tiles).toHaveLength(4);
    expect(partial.tiles).toContainEqual({ ...single, x: 6, tile: placement.cells[0] });
    const mcpPartial = await edit(mcpPlaced.revision, move(single, 6, 2));
    expectLayer(layer(mcpPartial), partial);
    await expect(edit(mcpPartial.revision, terrain(0, 2, 2))).rejects.toThrow(
      /other artwork occupies/i,
    );

    await historyButton(page, "Undo").click();
    expectLayer(await save(), placed);
    await historyButton(page, "Redo").click();
    expectLayer(await save(), partial);
    await historyButton(page, "Undo").click();
    expectLayer(await save(), placed);
    const restored = await call("restore_scene_layer", {
      baseRevision: mcpPartial.revision,
      sceneId,
      layers: [layer(mcpPlaced)],
    });
    const full = { ...single, width: 2, height: 2 };

    await page.setViewportSize({ width: 1024, height: 768 });
    await canvas.press("Escape");
    await drag(2, 2, 3, 3);
    await expect(canvas).toBeFocused();
    await drag(2, 2, 6, 4);
    const moved = await save();
    expectLayer(moved, {
      ...placed,
      terrainPlacements: [{ ...placement, x: 6, y: 4 }],
      tiles: placed.tiles.map((tile) => ({ ...tile, x: tile.x + 4, y: tile.y + 2 })),
    });
    await historyButton(page, "Undo").click();
    expectLayer(await save(), placed);
    await historyButton(page, "Redo").click();
    expectLayer(await save(), moved);
    const mcpMoved = await edit(restored.revision, move(full, 6, 4));
    expectLayer(layer(mcpMoved), moved);

    await canvas.press("Shift+ArrowRight");
    const unaligned = await save();
    expect(unaligned.terrainPlacements).toBeUndefined();
    expect(sortTiles(unaligned.tiles)).toEqual(
      sortTiles(moved.tiles.map((tile) => ({ ...tile, x: tile.x + 1 }))),
    );
    const mcpUnaligned = await edit(mcpMoved.revision, move({ ...full, x: 6, y: 4 }, 7, 4));
    expectLayer(layer(mcpUnaligned), unaligned);
    await historyButton(page, "Undo").click();
    expectLayer(await save(), moved);
    await call("restore_scene_layer", {
      baseRevision: mcpUnaligned.revision,
      sceneId,
      layers: [layer(mcpMoved)],
    });

    await reopen();
    expectLayer(layer(await snapshot(page)), moved);
    const mcpReopened = await call("open_project");
    expectLayer(layer(mcpReopened), moved);
    await chooseRoad();
    await button("Eraser").click();
    await click(7, 5);
    const erased = await save();
    expect(erased.tiles).toEqual([]);
    expect(erased.terrainPlacements).toBeUndefined();
    expectLayer(layer(await edit(mcpReopened.revision, terrain(0, 7, 5))), erased);
  },
);

mcpTest(
  "previews and saves a Terrain rectangle with its neighbors in the editor and MCP",
  { tag: "@platform-parity" },
  async ({ page, workspace, callTool }) => {
    const fixture = (extension) =>
      readFile(new URL(`../fixtures/tiled-terrain/roads.${extension}`, import.meta.url));
    const wall = { x: 12, y: 6, width: 1, height: 1, tile: "wall" };
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      scene.tileLayers = [
        { id: "details", name: "Details", tiles: [{ ...wall, x: 5, y: 5 }] },
        { id: "ground", name: "Ground", tiles: [wall] },
      ];
    });
    const path = join(workspace.folder, "threadvale");
    const { revision, project } = await snapshot(page);
    const [{ id: sceneId, name: sceneName }] = project.scenes;
    const imported = await callTool("import_artwork", {
      path,
      baseRevision: revision,
      importId: `import-${"8".repeat(32)}`,
      kind: "tiled",
      pngName: "roads.png",
      png: (await fixture("png")).toString("base64"),
      manifestName: "roads.tsj",
      manifest: (await fixture("tsj")).toString("base64"),
    });
    const [pack] = imported.project.artworkImports;
    const setId = pack.terrainSets[0].id;
    const layerId = "ground";
    const editArgs = (baseRevision, terrain) => ({
      sceneId,
      baseRevision,
      action: "artwork",
      artwork: { op: "paint-terrain", layerId, terrain },
    });
    const initial = await callTool("edit_scene", {
      path,
      ...editArgs(imported.revision, {
        setId,
        color: 1,
        cells: [
          { x: 0, y: 4 },
          { x: 2, y: 4 },
        ],
      }),
    });
    const mcpPath = join(workspace.folder, "mcp-rectangle");
    await cp(path, mcpPath, { recursive: true });
    const area = { x: 5, y: 5, width: 3, height: 1 };
    const terrain = { setId, color: 1, area };
    const expected = await callTool("preview_terrain", {
      path: mcpPath,
      baseRevision: initial.revision,
      sceneId,
      layerId,
      terrain,
    });
    const assetAt = (layer, x) => {
      const placement = layer.terrainPlacements.find((p) => p.x === x && p.y === 4);
      return pack.assets.find(({ id }) => id === placement.cells[0]).tiled.id;
    };
    expect(expected.changed).toBe(true);
    expect(assetAt(initial.project.scenes[0].tileLayers[1], 2)).toBe(1);
    expect([2, 4, 6].map((x) => assetAt(expected.layer, x))).toEqual([3, 3, 1]);

    await page.reload();
    await page.getByRole("button", { name: sceneName, exact: true }).first().click();
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").click();
    await chooseEditingMode(page, "Artwork");
    await setSceneReference(page, "Blockout", false);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.getByRole("button", { name: /^Terrain brush / }).click();
    await button("Road").click();
    const canvas = page.getByLabel("Artwork canvas", { exact: true });
    const save = button("Save artwork");
    const pixel = async (x, y) => scenePixel(page, await tilePoint(page, x, y));
    await expect(button("Freehand")).toHaveAttribute("aria-pressed", "true");
    await expect(button("Contiguous fill")).toBeEnabled();
    await canvas.press("r");
    await expect(canvas).toBeFocused();
    await expect(button("Rectangle")).toHaveAttribute("aria-pressed", "true");
    await page.locator(".scene-desk h2").hover();
    const nextCell = await pixel(6, 4);
    const neighbor = await pixel(2, 4);
    const rectangleResponse = () =>
      page.waitForResponse((response) => {
        if (!response.url().endsWith("/terrain-preview")) return false;
        const requested = response.request().postDataJSON().stroke.area;
        return (
          requested?.x === area.x &&
          requested?.y === area.y &&
          requested?.width === area.width &&
          requested?.height === area.height
        );
      });
    const [preview] = await Promise.all([rectangleResponse(), stroke(page, 7, 5, 5, 5)]);
    expect(preview.ok()).toBe(true);
    await expect.poll(() => pixel(6, 4)).not.toEqual(nextCell);
    await expect.poll(() => pixel(2, 4)).not.toEqual(neighbor);
    expect((await snapshot(page)).revision).toBe(initial.revision);

    const outside = await page.locator(".scene-desk h2").boundingBox();
    await page.mouse.move(outside.x + outside.width / 2, outside.y + outside.height / 2);
    await expect.poll(() => pixel(6, 4)).toEqual(nextCell);
    await expect.poll(() => pixel(2, 4)).toEqual(neighbor);
    await page.mouse.up();
    await expect(historyButton(page, "Undo")).toBeDisabled();
    await expect(save).toBeDisabled();

    await stroke(page, 7, 5, 5, 5);
    await page.mouse.up();
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await expect(historyButton(page, "Undo")).toBeDisabled();
    await historyButton(page, "Redo").click();
    await expect(save).toBeEnabled();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const saved = await snapshot(page);
    expect(saved.revision).not.toBe(initial.revision);
    expect(saved.project.scenes[0].tileLayers).toEqual([
      initial.project.scenes[0].tileLayers[0],
      expected.layer,
    ]);
    expect(expected.layer.tiles).toContainEqual(wall);

    // Keyboard corners use the same rectangle transaction for erasing.
    await button("Eraser").click();
    await expect(button("Rectangle")).toHaveAttribute("aria-pressed", "true");
    await canvas.press("Enter");
    await canvas.press("ArrowRight");
    await canvas.press("ArrowRight");
    const [erase] = await Promise.all([rectangleResponse(), canvas.press("Enter")]);
    expect(erase.request().postDataJSON().stroke.color).toBe(0);
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();

    const applied = await callTool("edit_scene", {
      path: mcpPath,
      ...editArgs(initial.revision, terrain),
    });
    expect(applied.project.scenes[0].tileLayers).toEqual(saved.project.scenes[0].tileLayers);
    await expect(
      callTool("edit_scene", {
        path: mcpPath,
        ...editArgs(initial.revision, { ...terrain, color: 0 }),
      }),
    ).rejects.toThrow(/project changed on disk/i);
  },
);

mcpTest(
  "bounds Terrain fills by stamp identity and selection in the editor and stdio",
  { tag: "@platform-parity" },
  async ({ page, workspace, callTool }) => {
    const wall = { x: 7, y: 5, width: 1, height: 1, tile: "wall" };
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [wall] }];
    });
    const path = join(workspace.folder, "threadvale");
    const { revision, project } = await snapshot(page);
    const [{ id: sceneId, name }] = project.scenes;
    const fixture = async (ext) =>
      (await readFile(new URL(`../fixtures/tiled-terrain/roads.${ext}`, import.meta.url))).toString(
        "base64",
      );
    const imported = await callTool("import_artwork", {
      path,
      baseRevision: revision,
      importId: `import-${"9".repeat(32)}`,
      kind: "tiled",
      pngName: "roads.png",
      png: await fixture("png"),
      manifestName: "roads.tsj",
      manifest: await fixture("tsj"),
    });
    const [{ id: setId }] = imported.project.artworkImports[0].terrainSets;
    const layerId = "ground";
    const layer = (result) => result.project.scenes[0].tileLayers[0];
    const edit = (path, baseRevision, terrain) =>
      callTool("edit_scene", {
        path,
        sceneId,
        baseRevision,
        action: "artwork",
        artwork: { op: "paint-terrain", layerId, terrain: { setId, ...terrain } },
      });
    const initial = await edit(path, imported.revision, { color: 1, cells: [{ x: 2, y: 4 }] });
    const mcpPath = join(workspace.folder, "mcp-fill");
    await cp(path, mcpPath, { recursive: true });
    const bounds = { x: 4, y: 4, width: 8, height: 2 };
    const fill = { seed: { x: 5, y: 5 }, bounds };
    const bucket = { color: 1, fill };
    const whole = { color: 1, selection: bounds };
    const expected = (baseRevision, terrain) =>
      callTool("preview_terrain", {
        path: mcpPath,
        sceneId,
        layerId,
        baseRevision,
        terrain: { setId, ...terrain },
      });
    const bucketPreview = await expected(initial.revision, bucket);
    const origins = (layer) =>
      layer.terrainPlacements.map(({ x, y }) => [x, y]).sort((a, b) => a[0] - b[0]);
    expect(origins(bucketPreview.layer)).toEqual([
      [2, 4],
      [4, 4],
    ]);

    await page.reload();
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button(name).first().click();
    await button("Open scene").click();
    await chooseEditingMode(page, "Artwork");
    await setSceneReference(page, "Blockout", false);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.getByRole("button", { name: /^Terrain brush / }).click();
    await button("Road").click();
    const canvas = page.getByLabel("Artwork canvas", { exact: true });
    const save = button("Save artwork");
    const undo = historyButton(page, "Undo");
    await expect(button("Fill selection")).toBeDisabled();
    await button("Select / move").click();
    await stroke(page, 4, 4, 11, 5);
    await page.mouse.up();
    await expect(button("Fill selection")).toBeEnabled();
    const pixel = async (x, y) => scenePixel(page, await tilePoint(page, x, y));
    const left = await pixel(4, 4);
    const neighbor = await pixel(2, 4);
    const right = await pixel(8, 4);
    await canvas.press("g");
    await expect(canvas).toBeFocused();
    await expect(button("Contiguous fill")).toHaveAttribute("aria-pressed", "true");
    const seed = await tilePoint(page, 5, 5);
    await page.mouse.move(seed.x, seed.y);
    await expect.poll(() => pixel(4, 4)).not.toEqual(left);
    await expect.poll(() => pixel(2, 4)).not.toEqual(neighbor);
    expect(await pixel(8, 4)).toEqual(right);
    await expect(save).toBeDisabled();
    await page.mouse.click(seed.x, seed.y);
    await expect(save).toBeEnabled();
    await undo.click();
    await expect(save).toBeDisabled();
    await expect(undo).toBeDisabled();
    await historyButton(page, "Redo").click();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    expect(layer(await snapshot(page))).toEqual(bucketPreview.layer);
    const bucketSaved = await edit(mcpPath, initial.revision, bucket);
    expect(layer(bucketSaved)).toEqual(bucketPreview.layer);

    const wholePreview = await expected(bucketSaved.revision, whole);
    expect(origins(wholePreview.layer)).toEqual([
      [2, 4],
      [4, 4],
      [8, 4],
      [10, 4],
    ]);
    expect(wholePreview.layer.tiles).toContainEqual(wall);
    await button("Fill selection").click();
    await expect.poll(() => pixel(8, 4)).not.toEqual(right);
    await expect(save).toBeDisabled();
    await canvas.press("Enter");
    await canvas.press("Enter");
    await expect(save).toBeEnabled();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    expect(layer(await snapshot(page))).toEqual(wholePreview.layer);
    const wholeSaved = await edit(mcpPath, bucketSaved.revision, whole);
    expect(layer(wholeSaved)).toEqual(wholePreview.layer);

    await page.setViewportSize({ width: 1440, height: 900 });
    const road = await pixel(8, 4);
    await button("Eraser").click();
    await expect(button("Fill selection")).toHaveAttribute("aria-pressed", "true");
    const erased = await expected(wholeSaved.revision, { ...whole, color: 0 });
    expect(origins(erased.layer)).toEqual([[2, 4]]);
    await expect.poll(() => pixel(8, 4)).not.toEqual(road);
    await canvas.press("Enter");
    await canvas.press("Enter");
    await expect(save).toBeEnabled();
    await undo.click();
    await expect(save).toBeDisabled();
    await historyButton(page, "Redo").click();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    expect(layer(await snapshot(page))).toEqual(erased.layer);
    expect(layer(await edit(mcpPath, wholeSaved.revision, { ...whole, color: 0 }))).toEqual(
      erased.layer,
    );
  },
);

mcpTest(
  "previews, paints, and erases matching Tiled terrain in the editor and MCP",
  { tag: "@platform-parity" },
  async ({ page, workspace, callTool }) => {
    const fixture = (extension) =>
      new URL(`../fixtures/tiled-terrain/roads.${extension}`, import.meta.url);
    const png = await readFile(fixture("png"));
    let sceneId;
    let sceneName;
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      sceneId = scene.id;
      sceneName = scene.name;
      scene.width = 21;
      const cell = { x: 6, y: 4, width: 1, height: 1 };
      scene.tileLayers = [
        { id: "details", name: "Details", tiles: [{ ...cell, tile: "rug" }] },
        { id: "ground", name: "Ground", tiles: [{ ...cell, x: 10, tile: "wall" }] },
      ];
      scene.blockout = {
        profile: "top-down",
        terrain: [{ ...cell, kind: "blocked" }],
        elements: [],
        collisionOverrides: [{ ...cell, kind: "open" }],
      };
    });
    const editorPath = join(workspace.folder, "threadvale");
    const mcpPath = join(workspace.folder, "mcp-terrain");
    await cp(editorPath, mcpPath, { recursive: true });
    const call = (name, args) => callTool(name, { path: mcpPath, ...args });
    const original = (await snapshot(page)).project.scenes[0];
    const openArtwork = async () => {
      await page.getByRole("button", { name: sceneName, exact: true }).first().click();
      await page.getByRole("button", { name: "Open scene", exact: true }).click();
      await chooseEditingMode(page, "Artwork");
      await setSceneReference(page, "Blockout", false);
    };
    const editorRoot = page.url();
    await openArtwork();
    const select = page.getByRole("button", { name: /^Terrain brush / });
    const expectPackGap = async (terrainControl) => {
      const pack = page
        .getByRole("region", { name: "Tiles", exact: true })
        .locator(".artwork-pack-field");
      await expect(terrainControl).toBeVisible();
      const terrainBounds = await terrainControl.boundingBox();
      const packBounds = await pack.boundingBox();
      expect(packBounds.y - terrainBounds.y - terrainBounds.height).toBeCloseTo(8, 0);
    };
    const terrainOptions = page.getByRole("group", { name: "Terrain brush", exact: true });
    const terrainOption = (name) => terrainOptions.getByRole("button", { name, exact: true });
    const chooseTerrain = async (name) => {
      await select.click();
      await terrainOption(name).click();
      await expect(terrainOptions).toBeHidden();
    };
    await expect(select).toHaveCount(0);
    await openTileImportAction(page);
    await page.getByLabel("Import format").selectOption("tiled");
    const dialog = page.getByRole("dialog", { name: "Import Tiled tileset" });
    await dialog.getByLabel("Tiled tileset", { exact: true }).setInputFiles({
      name: "roads.tsx",
      mimeType: "application/xml",
      buffer: await readFile(fixture("tsx")),
    });
    await dialog.getByLabel("Referenced PNG").setInputFiles({
      name: "roads.png",
      mimeType: "image/png",
      buffer: png,
    });
    await dialog.getByRole("button", { name: "Import", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expectPackGap(select);
    const editorImport = (await snapshot(page)).project.artworkImports[0];
    const prior = await call("list_artwork", {});
    const imported = await call("import_artwork", {
      baseRevision: prior.revision,
      importId: `import-${"8".repeat(32)}`,
      kind: "tiled",
      pngName: "roads.png",
      png: png.toString("base64"),
      manifestName: "roads.tsj",
      manifest: (await readFile(fixture("tsj"))).toString("base64"),
    });
    const mcpImport = imported.project.artworkImports[0];
    const catalog = await call("list_artwork", {});
    const [set] = catalog.imports[0].terrainSets;
    expect(set).toEqual(mcpImport.terrainSets[0]);
    const variants = (pack) =>
      pack.terrainSets[0].variants.map((variant) => ({
        ...variant,
        tile: pack.assets.find(({ id }) => id === variant.tile).tiled.id,
      }));
    expect(variants(editorImport)).toEqual(variants(mcpImport));
    expect(variants(mcpImport)[0].excluded).toBe(true);
    expect(set.colorProbabilities).toEqual([1]);
    for (const assets of [catalog.assets, editorImport.assets]) {
      expect(assets.find(({ tiled }) => tiled?.id === 5).tiled.probability).toBe(100);
    }
    const weightedRoadPixel = [120, 80, 170, 255];

    const button = (name) => page.getByRole("button", { name, exact: true });
    const save = button("Save artwork");
    const canvas = page.getByLabel("Artwork canvas", { exact: true });
    const pixelAt = (x, y) =>
      canvas.evaluate(
        (node, { x, y }) => {
          const rect = node.getBoundingClientRect();
          const plane = node.parentElement.getBoundingClientRect();
          const size = plane.width / 21;
          const pixel = node
            .getContext("2d")
            .getImageData(
              (x + 0.5) * size + plane.x - rect.x,
              (y + 0.5) * size + plane.y - rect.y,
              1,
              1,
            );
          return [...pixel.data];
        },
        { x, y },
      );
    const move = async (x, y) => {
      const point = await tilePoint(page, x, y, 21);
      await page.mouse.move(point.x, point.y);
    };
    const click = async (x, y) => {
      const point = await tilePoint(page, x, y, 21);
      await page.mouse.click(point.x, point.y);
    };
    const layout = (layer, pack) =>
      layer.terrainPlacements
        ?.map(({ x, y, cells }) => [x, y, pack.assets.find(({ id }) => id === cells[0]).tiled.id])
        .sort(([x], [other]) => x - other);
    const ground = (scene) => scene.tileLayers.find(({ id }) => id === "ground");
    const comparableLayer = (layer, pack) => ({
      ...layer,
      tiles: layer.tiles.map(({ tile, ...region }) => ({
        ...region,
        tile: pack.assets.find(({ id }) => id === tile)?.image ?? tile,
      })),
      terrainPlacements: layer.terrainPlacements?.map(({ setId, cells, ...point }) => ({
        ...point,
        setId: pack.terrainSets.find(({ id }) => id === setId)?.name,
        cells: cells.map((tile) => pack.assets.find(({ id }) => id === tile)?.image ?? tile),
      })),
    });

    await artworkTile(page, "floor").click();
    await click(2, 2);
    await expect(save).toBeEnabled();
    await chooseTerrain("Road");
    await expect(page.locator(".artwork-brush-preview")).toHaveText("Road");
    await click(5, 5);
    await move(15, 9);
    await expect.poll(() => pixelAt(4, 4)).toEqual([125, 160, 80, 255]);
    await expect(page.locator(".scene-cell-outline")).toHaveCount(0);
    await page.locator(".scene-desk h2").hover();
    await expect(page.locator(".scene-cell-outline")).toHaveCount(0);
    await expect(button("Copy")).toBeDisabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();

    const manualRoad = editorImport.assets.find((asset) => asset.tiled?.id === 0);
    await artworkTile(page, manualRoad.id).click();
    await click(4, 4);
    await expect(save).toBeEnabled();
    await chooseTerrain("Road");
    const paintPreviewAt = (x, y) =>
      page.waitForResponse((response) => {
        if (!response.url().endsWith("/terrain-preview")) return false;
        const { stroke } = response.request().postDataJSON();
        return (
          stroke.color === 1 &&
          stroke.cells.length === 1 &&
          stroke.cells[0].x === x &&
          stroke.cells[0].y === y
        );
      });
    const [draftPreview] = await Promise.all([paintPreviewAt(4, 4), click(5, 5)]);
    const draftRequest = draftPreview.request().postDataJSON();
    expect(draftRequest).toMatchObject({
      layerId: "ground",
      draft: {
        tiles: [
          { at: 1, insert: expect.arrayContaining([expect.objectContaining({ x: 4, y: 4 })]) },
        ],
        placements: [{ at: 0, insert: [{ x: 4, y: 4, cells: manualRoad.tiled.cells }] }],
      },
    });
    expect(draftRequest.layer).toBeUndefined();
    expect(await draftPreview.json()).toMatchObject({
      changed: true,
      patch: { tiles: expect.any(Array) },
    });
    await move(15, 9);
    await expect.poll(() => pixelAt(4, 4)).toEqual([125, 160, 80, 255]);
    await historyButton(page, "Undo").click();
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();

    await page.setViewportSize({ width: 1024, height: 768 });
    await expectPackGap(select);
    await chooseTerrain("Manual tiles");
    const cellInfoTop = () =>
      page
        .locator(".scene-cell-info")
        .evaluate(
          (section) =>
            section.getBoundingClientRect().top -
            section.closest(".scene-inspector").getBoundingClientRect().top,
        );
    const manualCellInfoTop = await cellInfoTop();
    await select.press("Enter");
    await expect(terrainOption("Manual tiles")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(terrainOption("Road")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(terrainOption("Manual tiles")).toBeFocused();
    await page.keyboard.type("ro");
    await expect(terrainOption("Road")).toBeFocused();
    const pickerBounds = await terrainOptions.boundingBox();
    const triggerBounds = await select.boundingBox();
    expect(pickerBounds.x).toBeCloseTo(triggerBounds.x, 0);
    expect(pickerBounds.width).toBeCloseTo(triggerBounds.width, 0);
    expect(pickerBounds.y).toBeCloseTo(triggerBounds.y + triggerBounds.height + 3, 0);
    await page.keyboard.press("Enter");
    await expect(terrainOptions).toBeHidden();
    await expect(select).toBeFocused();
    await expect(page.locator(".artwork-brush-preview")).toHaveText("Road");
    await expect(page.locator(".scene-artwork-action")).toHaveCount(0);
    expect(await cellInfoTop()).toBe(manualCellInfoTop);
    const brushSummary = page.locator(".artwork-current-brush > summary");
    const brushSize = page.getByRole("status", { name: "Current brush" }).getByText("16 × 16 px");
    await expect(brushSummary).toHaveAccessibleName("Current brush, Road");
    await expect(brushSize).toBeHidden();
    await brushSummary.click();
    await expect(brushSize).toBeVisible();
    await brushSummary.click();
    await expect(brushSize).toBeHidden();
    expect(await cellInfoTop()).toBe(manualCellInfoTop);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(select).toBeHidden();
    await expect(
      page.getByText("Scene editing needs a wider window.", { exact: false }),
    ).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(select).toHaveAccessibleName("Terrain brush Road");

    // Hover and drag preview the actual variants before any draft is applied.
    await move(5, 5);
    await expect.poll(() => pixelAt(4, 4)).toEqual([125, 160, 80, 255]);
    await expect(save).toBeDisabled();
    await page.mouse.down();
    const dragPreviewStarted = Promise.withResolvers();
    const releaseDragPreview = Promise.withResolvers();
    await page.route(
      "**/terrain-preview",
      async (route) => {
        dragPreviewStarted.resolve();
        await releaseDragPreview.promise;
        await route.continue();
      },
      { times: 1 },
    );
    try {
      await move(7, 5);
      await dragPreviewStarted.promise;
      await expect.poll(() => pixelAt(4, 4)).toEqual([125, 160, 80, 255]);
    } finally {
      releaseDragPreview.resolve();
    }
    await expect.poll(() => pixelAt(4, 4)).toEqual(weightedRoadPixel);
    await expect.poll(() => pixelAt(6, 4)).toEqual([155, 115, 58, 255]);
    const canceled = await snapshot(page);
    const thirdBefore = await pixelAt(8, 4);
    const extendedStarted = Promise.withResolvers();
    const releaseRetriedPreview = Promise.withResolvers();
    const previewRoute = "**/terrain-preview";
    const holdRetriedPreviews = async (route) => {
      if (route.request().postDataJSON().stroke.cells.length === 3) extendedStarted.resolve();
      await releaseRetriedPreview.promise;
      await route.continue().catch((error) => {
        // Extending the stroke aborts earlier requests that were also held here.
        if (!error.message.includes("Route is already handled")) throw error;
      });
    };
    await page.route(previewRoute, holdRetriedPreviews);
    try {
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await expect(save).toBeDisabled();
      await expect(historyButton(page, "Undo")).toBeDisabled();
      expect(await snapshot(page)).toEqual(canceled);
      await move(5, 5);
      await page.mouse.down();
      await move(7, 5);
      await expect.poll(() => pixelAt(4, 4)).toEqual(weightedRoadPixel);
      await expect.poll(() => pixelAt(6, 4)).toEqual([155, 115, 58, 255]);
      await move(9, 5);
      await extendedStarted.promise;
      expect(await pixelAt(4, 4)).toEqual(weightedRoadPixel);
      expect(await pixelAt(6, 4)).toEqual([155, 115, 58, 255]);
      expect(await pixelAt(8, 4)).toEqual(thirdBefore);
    } finally {
      releaseRetriedPreview.resolve();
      await page.unroute(previewRoute, holdRetriedPreviews);
    }
    await expect.poll(() => pixelAt(8, 4)).not.toEqual(thirdBefore);
    const thirdPainted = await pixelAt(8, 4);
    await page.mouse.up();
    // Move off the canvas so a hover preview cannot mask the committed pixel.
    await historyButton(page, "Undo").hover();
    await expect(save).toBeEnabled();
    await expect.poll(() => pixelAt(8, 4)).toEqual(thirdPainted);
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await expect(historyButton(page, "Undo")).toBeDisabled();
    await expect.poll(() => pixelAt(8, 4)).toEqual(thirdBefore);
    expect(await snapshot(page)).toEqual(canceled);

    await move(5, 5);
    await page.mouse.down();
    await move(7, 5);
    await expect.poll(() => pixelAt(4, 4)).toEqual(weightedRoadPixel);
    await expect.poll(() => pixelAt(6, 4)).toEqual([155, 115, 58, 255]);
    const commitStarted = Promise.withResolvers();
    const releaseCommit = Promise.withResolvers();
    await page.route(
      "**/terrain-preview",
      async (route) => {
        commitStarted.resolve();
        await releaseCommit.promise;
        await route.continue();
      },
      { times: 1 },
    );
    try {
      await page.mouse.up();
      await commitStarted.promise;
      await expect.poll(() => pixelAt(4, 4)).toEqual(weightedRoadPixel);
      await expect.poll(() => pixelAt(6, 4)).toEqual([155, 115, 58, 255]);
    } finally {
      releaseCommit.resolve();
    }
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await historyButton(page, "Redo").click();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    let editor = (await snapshot(page)).project.scenes[0];
    expect(layout(ground(editor), editorImport)).toEqual([
      [4, 4, 5],
      [6, 4, 1],
    ]);

    const terrain = {
      setId: set.id,
      color: 1,
      cells: [
        { x: 7, y: 5 },
        { x: 5, y: 5 },
      ],
    };
    const stroke = { sceneId, layerId: "ground", terrain, baseRevision: imported.revision };
    const apply = ({ sceneId, layerId, terrain, baseRevision }) =>
      call("edit_scene", {
        sceneId,
        baseRevision,
        action: "artwork",
        artwork: { op: "paint-terrain", layerId, terrain },
      });
    const preview = await call("preview_terrain", stroke);
    expect(preview.changed).toBe(true);
    expect(layout(preview.layer, mcpImport)).toEqual(layout(ground(editor), editorImport));
    const painted = await apply(stroke);
    expect(ground(painted.project.scenes[0])).toEqual(preview.layer);
    expect(comparableLayer(preview.layer, mcpImport)).toEqual(
      comparableLayer(ground(editor), editorImport),
    );
    await expect(apply(stroke)).rejects.toThrow(/project changed on disk/i);
    expect((await call("list_artwork", {})).revision).toBe(painted.revision);

    // Reopen the saved stamp and erase by keyboard, including its neighbor update.
    await page.goto(editorRoot);
    await openArtwork();
    await chooseTerrain("Road");
    await button("Eraser").click();
    const cell = await tilePoint(page, 7, 5, 21);
    await page.mouse.move(cell.x, cell.y);
    await expect.poll(() => pixelAt(4, 4)).toEqual([125, 160, 80, 255]);
    await canvas.focus();
    await expect(canvas).toBeFocused();
    // A reopened scene starts keyboard navigation at the origin.
    for (let x = 0; x < 6; x++) await canvas.press("ArrowRight");
    for (let y = 0; y < 4; y++) await canvas.press("ArrowDown");
    await expect.poll(() => pixelAt(4, 4)).toEqual([125, 160, 80, 255]);
    // Save while the released stroke is still waiting for its terrain match.
    const beforeQueuedSave = await snapshot(page);
    await page.route(
      `**/scenes/${sceneId}/artwork`,
      (route) => route.fulfill({ status: 503, body: "Try saving again." }),
      { times: 1 },
    );
    let releaseMatch;
    const matching = new Promise((resolve) => {
      releaseMatch = resolve;
    });
    await page.route(
      "**/terrain-preview",
      async (route) => {
        await matching;
        await route.continue();
      },
      { times: 1 },
    );
    try {
      await Promise.all([page.waitForRequest("**/terrain-preview"), canvas.press("Enter")]);
      await canvas.press("ControlOrMeta+s");
    } finally {
      releaseMatch();
    }
    await expect(sceneSaveState(page)).toHaveAttribute("data-state", "Save failed");
    expect(await snapshot(page)).toEqual(beforeQueuedSave);
    await expect(historyButton(page, "Undo")).toBeEnabled();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    editor = (await snapshot(page)).project.scenes[0];
    expect(layout(ground(editor), editorImport)).toEqual([[4, 4, 4]]);
    const eraseStroke = {
      ...stroke,
      terrain: { ...terrain, color: 0, cells: [{ x: 7, y: 5 }] },
      baseRevision: painted.revision,
    };
    const erasePreview = await call("preview_terrain", eraseStroke);
    expect(erasePreview.changed).toBe(true);
    const erased = await apply(eraseStroke);
    const saved = erased.project.scenes[0];
    expect(ground(saved)).toEqual(erasePreview.layer);
    expect(comparableLayer(erasePreview.layer, mcpImport)).toEqual(
      comparableLayer(ground(editor), editorImport),
    );
    expect(layout(ground(saved), mcpImport)).toEqual(layout(ground(editor), editorImport));
    for (const room of [editor, saved]) {
      expect(room.blockout).toEqual(original.blockout);
      expect(room.tileLayers[0]).toEqual(original.tileLayers[0]);
      expect(ground(room).tiles).toContainEqual(ground(original).tiles[0]);
    }

    // The odd last column and unrelated artwork are protected boundaries.
    await chooseTerrain("Manual tiles");
    await chooseTerrain("Road");
    await click(4, 6);
    await expect(page.getByText(/No matching tile in Connections at/).first()).toBeVisible();
    await expect(save).toBeDisabled();
    await click(10, 4);
    await expect(page.getByText(/Other artwork occupies this terrain tile/).first()).toBeVisible();
    await expect(save).toBeDisabled();
    for (const [x, message] of [
      [10, /Other artwork/],
      [20, /needs room/],
    ]) {
      await expect(
        apply({
          ...stroke,
          baseRevision: erased.revision,
          terrain: {
            ...terrain,
            cells: [
              { x: 2, y: 2 },
              { x, y: 4 },
            ],
          },
        }),
      ).rejects.toThrow(message);
    }
    expect((await call("list_artwork", {})).revision).toBe(erased.revision);

    await artworkTile(page, "floor").click();
    await click(2, 2);
    await expect(save).toBeEnabled();
    await select.click();
    await select.focus();
    const saveStarted = Promise.withResolvers();
    const finishSave = Promise.withResolvers();
    await page.route(
      "**/api/project/scenes/*/artwork",
      async (route) => {
        saveStarted.resolve();
        await finishSave.promise;
        await route.continue();
      },
      { times: 1 },
    );
    try {
      await page.keyboard.press("ControlOrMeta+s");
      await saveStarted.promise;
      await expect(terrainOptions).toBeVisible();
      await expect(terrainOption("Manual tiles")).toBeDisabled();
      await expect(terrainOption("Road")).toBeDisabled();
    } finally {
      finishSave.resolve();
    }
    await expect(sceneSaveState(page)).toHaveText("Saved");
    await expect(terrainOption("Road")).toBeEnabled();
    await terrainOption("Road").click();
    await expect(select).toHaveAccessibleName("Terrain brush Road");

    // Change the saved revision after the browser starts its stroke request.
    const beforeExternal = await snapshot(page);
    await canvas.focus();
    await page.route(
      "**/terrain-preview",
      async (route) => {
        await callTool("edit_scene", {
          path: editorPath,
          baseRevision: beforeExternal.revision,
          sceneId,
          action: "rename",
          name: "External terrain revision",
        });
        await route.continue();
      },
      { times: 1 },
    );
    const [stale] = await Promise.all([
      page.waitForResponse(
        (response) => response.url().endsWith("/terrain-preview") && response.status() === 409,
      ),
      canvas.press("Enter"),
    ]);
    expect(stale.headers()["cartquilt-conflict"]).toBe("stale-revision");
    await expect(page.getByText(/The project changed on disk/).first()).toBeVisible();
    await expect(save).toBeDisabled();
    expect(ground((await snapshot(page)).project.scenes[0])).toEqual(
      ground(beforeExternal.project.scenes[0]),
    );

    await page.addInitScript(() => {
      Object.defineProperty(HTMLElement.prototype, "showPopover", { value: undefined });
    });
    await page.reload();
    const nativePicker = page.getByRole("combobox", { name: "Terrain brush" });
    await expectPackGap(nativePicker);
    await nativePicker.selectOption({ label: "Road" });
    await expect(page.locator(".artwork-brush-preview")).toHaveText("Road");

    // Review an external save without replacing the dirty working artwork layer.
    await artworkTile(page, "floor").click();
    const blankDraftCell = await pixelAt(2, 6);
    await click(2, 6);
    await expect(save).toBeEnabled();
    await expect.poll(() => pixelAt(2, 6)).not.toEqual(blankDraftCell);
    const draftCell = await pixelAt(2, 6);
    const beforeReview = await snapshot(page);
    const external = await callTool("edit_scene", {
      path: editorPath,
      baseRevision: beforeReview.revision,
      sceneId,
      action: "artwork",
      artwork: {
        op: "paint",
        layerId: "ground",
        tile: "wall",
        area: { x: 12, y: 2, width: 1, height: 1 },
      },
    });
    await chooseEditingMode(page, "Sprites");
    await page.getByRole("button", { name: /^Courier \(/ }).click();
    await page.getByRole("button", { name: "Actor properties…", exact: true }).click();
    const actor = page.getByRole("dialog", { name: "Move actor" });
    await actor.getByLabel("X (pixels)").fill("24");
    await actor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(actor.getByRole("alert")).toContainText("Another writer saved");
    await actor.getByRole("button", { name: "Review latest", exact: true }).click();
    await expect(actor.getByRole("alert")).toHaveCount(0);
    await actor.press("Escape");
    await chooseEditingMode(page, "Artwork");
    await expect(save).toBeEnabled();
    await nativePicker.selectOption({ label: "Road" });

    const [reviewedPreview] = await Promise.all([paintPreviewAt(12, 2), click(12, 2)]);
    expect(reviewedPreview.request().postDataJSON().baseRevision).toBe(external.revision);
    expect(reviewedPreview.status()).toBe(200);
    expect(await reviewedPreview.json()).toMatchObject({ changed: true });
    await move(15, 9);
    await expect.poll(() => pixelAt(12, 2)).toEqual([125, 160, 80, 255]);
    await historyButton(page, "Undo").click();
    await expect(save).toBeEnabled();
    await expect.poll(() => pixelAt(2, 6)).toEqual(draftCell);
    expect(await snapshot(page)).toEqual({
      project: external.project,
      revision: external.revision,
    });
  },
);

mcpTest(
  "filters artwork by the same pack and kind in the Scene pickers and MCP",
  { tag: "@platform-parity" },
  async ({ page, workspace, callTool, browserName }) => {
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
    });
    const path = join(workspace.folder, "threadvale");
    const atlas = (file) => new URL(`../fixtures/atlas/${file}`, import.meta.url);
    const png = await readFile(atlas("room.png"));
    for (const kind of ["tile", "sprite"]) {
      const folder = join(path, "assets", `${kind}s`);
      await mkdir(folder, { recursive: true });
      await cp(
        new URL(
          `../../web/static/starter/${kind === "tile" ? "floor" : "courier"}.png`,
          import.meta.url,
        ),
        join(folder, "loose.png"),
      );
    }
    const call = (name, args = {}) => callTool(name, { path, ...args });
    const list = (filters) => call("list_artwork", filters);
    let { revision: baseRevision } = await list();
    const packIds = [];
    const packFiles = [
      "Background Trees.png",
      "Background Trees.png",
      "Background Trees · Import 1.png",
      "All artwork.png",
      "room.png",
    ];
    for (const [i, pngName] of packFiles.entries()) {
      const importId = `import-${String(i + 1).repeat(32)}`;
      const kind = pngName === "room.png" ? "gbc-atlas" : "tiles";
      const imported = await call("import_artwork", {
        kind,
        baseRevision,
        importId,
        pngName,
        png: png.toString("base64"),
        ...(kind === "gbc-atlas" && {
          manifest: (await readFile(atlas("room.atlas.json"))).toString("base64"),
        }),
      });
      baseRevision = imported.revision;
      packIds.push(importId);
    }
    const all = await list();
    const [trees, duplicate, numbered, allArtworkPack, mixed] = packIds;
    const ids = (assets) => assets.map(({ id }) => id).sort();
    const checkCatalog = async (filters) => {
      const filtered = await list(filters);
      expect(filtered).toEqual({
        ...all,
        assets: all.assets.filter(
          ({ kind, packId }) =>
            (!filters.kind || kind === filters.kind) &&
            (!filters.packId || packId === filters.packId),
        ),
      });
      return ids(filtered.assets);
    };
    await expect(list({ packId: "missing-pack" })).rejects.toThrow(/unknown artwork pack ID/);
    await expect(list({ kind: "tiles" })).rejects.toThrow(/use tile or sprite/);
    expect(await checkCatalog({ packId: trees, kind: "sprite" })).toEqual([]);
    await checkCatalog({ packId: mixed });
    const looseSprites = join(path, "assets", "sprites");
    const parkedSprites = join(path, "assets", "parked-sprites");
    await rename(looseSprites, parkedSprites);
    try {
      await writeFile(looseSprites, "A regular file cannot be scanned as a directory.");
      await checkCatalog({ kind: "tile" });
      await checkCatalog({ packId: mixed });
      expect(await checkCatalog({ packId: trees, kind: "sprite" })).toEqual([]);
    } finally {
      await unlink(looseSprites);
      await rename(parkedSprites, looseSprites);
    }
    await page.reload();
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await chooseEditingMode(page, "Artwork");
    const tiles = page.getByRole("region", { name: "Tiles", exact: true });
    const tilePack = tiles.getByRole("button", { name: "Pack", exact: true });
    const tilePackMenu = tiles.getByRole("menu", { name: "Artwork packs" });
    const tileSearch = tiles.getByRole("searchbox");
    const tileIDs = () =>
      tiles
        .locator("[data-tile-id]")
        .evaluateAll((rows) => rows.map((row) => row.dataset.tileId).sort());
    const spritePicker = page.getByRole("region", { name: "Project sprites", exact: true });
    const spritePack = spritePicker.getByRole("button", { name: "Pack", exact: true });
    const spritePackMenu = spritePicker.getByRole("menu", { name: "Artwork packs" });
    const choosePack = async (trigger, menu, id) => {
      await trigger.click();
      await menu.locator(`[role=menuitemradio][data-choice-value="${id}"]`).click();
      await expect(menu).toBeHidden();
    };
    const chooseTilePack = (id) => choosePack(tilePack, tilePackMenu, id);
    const chooseSpritePack = (id) => choosePack(spritePack, spritePackMenu, id);
    const spriteIDs = () =>
      spritePicker
        .locator("[data-sprite-id]")
        .evaluateAll((rows) => rows.map((row) => row.dataset.spriteId).sort());
    const allTiles = await checkCatalog({ kind: "tile" });
    expect(allTiles).toEqual(expect.arrayContaining(["floor", "tile:loose.png"]));
    await expect.poll(tileIDs).toEqual(allTiles);
    const brush = tiles.locator(".artwork-current-brush > summary");
    await artworkTile(page, "floor").click();
    await expect(brush).toHaveAccessibleName("Current brush, Floor");
    const canvas = page.getByLabel("Artwork canvas", { exact: true });
    const cameraBounds = () => canvas.boundingBox();
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    const camera = await cameraBounds();
    const before = await snapshot(page);
    await tilePack.click();
    await expect(tilePackMenu.getByRole("menuitemradio")).toHaveText([
      "All artwork",
      "Background Trees · Import 2",
      "Background Trees · Import 3",
      "Background Trees · Import 1",
      "All artwork · Import 1",
      all.imports.at(-1).name,
    ]);
    const paintOne = async (openPicker = tilePackMenu) => {
      const { x, y } = await tilePoint(page, 10, 7);
      await page.mouse.click(x, y);
      await expect(openPicker).toBeHidden();
      const save = page.getByRole("button", { name: "Save artwork", exact: true });
      await expect(save).toBeEnabled();
      await historyButton(page, "Undo").click();
      await expect(save).toBeDisabled();
    };
    await paintOne();
    await chooseTilePack(trees);
    await paintOne();
    await expect.poll(tileIDs).toEqual(await checkCatalog({ packId: trees, kind: "tile" }));
    await chooseTilePack(duplicate);
    await expect.poll(tileIDs).toEqual(await checkCatalog({ packId: duplicate, kind: "tile" }));
    for (const packId of [numbered, allArtworkPack, mixed]) {
      await chooseTilePack(packId);
      await expect.poll(tileIDs).toEqual(await checkCatalog({ packId, kind: "tile" }));
    }
    const [match] = all.assets.filter(({ packId, kind }) => packId === mixed && kind === "tile");
    await tileSearch.fill(match.id);
    await expect.poll(tileIDs).toEqual([match.id]);
    await tileSearch.fill("no such artwork");
    await expect(tiles.getByText("No matching tiles.", { exact: true })).toBeVisible();
    await expect.poll(tileIDs).toEqual([]);
    await expect(brush).toHaveAccessibleName("Current brush, Floor");
    expect(await cameraBounds()).toEqual(camera);
    await tileSearch.clear();
    const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 840 });
      const imports = tileImportsTrigger(page);
      await imports.focus();
      await page.keyboard.press(tab);
      await expect(tilePack).toBeFocused();
      await page.keyboard.press("a");
      await expect(tilePack).toHaveAttribute("data-choice-value", "");
      await chooseTilePack(mixed);
      await page.keyboard.press(tab);
      await expect(tileSearch).toBeFocused();
      expect(
        await tilePack.evaluate((node) => {
          const field = node.getBoundingClientRect();
          const section = node.closest("section").getBoundingClientRect();
          return field.left >= section.left && field.right <= section.right;
        }),
      ).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(tilePack).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(tilePack).toHaveAttribute("data-choice-value", mixed);
    await chooseTilePack("");
    await expect.poll(tileIDs).toEqual(allTiles);
    const sheetPattern = page.getByText("Sheet pattern", { exact: true });
    await sheetPattern.click();
    const sourceSheetMenu = page.getByRole("menu", { name: "Source sheets" });
    await page.getByRole("button", { name: "Source sheet", exact: true }).click();
    await expect(sourceSheetMenu).toBeVisible();
    await paintOne(sourceSheetMenu);
    await chooseSourceSheet(page, trees);
    await paintOne(sourceSheetMenu);
    await sheetPattern.click();
    await page.setViewportSize({ width: 1024, height: 390 });
    const randomBrush = tiles.locator(".artwork-random-picker > summary");
    await randomBrush.click();
    await tilePack.click();
    await expect(tilePackMenu).toBeVisible();
    const inspector = page.getByRole("complementary", { name: "Scene inspector" });
    await inspector.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect
      .poll(() =>
        tilePack.evaluate(
          (button) =>
            button.getBoundingClientRect().bottom <=
            button.closest("aside").getBoundingClientRect().top,
        ),
      )
      .toBe(true);
    await expect(tilePackMenu).toBeHidden();
    await randomBrush.click();
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(await snapshot(page)).toEqual(before);
    await chooseTilePack(trees);

    await chooseEditingMode(page, "Sprites");
    const allSprites = await checkCatalog({ kind: "sprite" });
    expect(allSprites).toEqual(expect.arrayContaining(["starter:courier", "sprite:loose.png"]));
    await expect.poll(spriteIDs).toEqual(allSprites);
    await spritePack.click();
    await expect(spritePackMenu.getByRole("menuitemradio")).toHaveText([
      "All artwork",
      all.imports.at(-1).name,
    ]);
    await page.keyboard.press("Escape");
    await expect(spritePack).toBeFocused();
    await spritePicker.locator('[data-sprite-id="starter:courier"]').click();
    const spriteCell = await tilePoint(page, 5, 4);
    await stageSpriteAt(page, spriteCell);
    const preview = page.locator(".scene-sprite-preview");
    await expect(preview).toBeVisible();
    const position = await preview.boundingBox();
    await chooseSpritePack(mixed);
    await expect(preview).toBeVisible();
    expect(await preview.boundingBox()).toEqual(position);
    await page.getByLabel("Sprite canvas", { exact: true }).press("Escape");
    await expect(preview).toHaveCount(0);
    await expect.poll(spriteIDs).toEqual(await checkCatalog({ packId: mixed, kind: "sprite" }));
    const spriteSearch = spritePicker.getByRole("searchbox");
    await spriteSearch.fill("no such sprite");
    await expect(spritePicker.getByText("No matching sprites.", { exact: true })).toBeVisible();
    await spriteSearch.clear();
    await artworkImportsTrigger(page, "Project sprites").focus();
    await page.keyboard.press(tab);
    await expect(spritePack).toBeFocused();
    await page.keyboard.press(tab);
    await expect(spriteSearch).toBeFocused();

    await switchScene(page, "Loom Yard");
    await expect(editingMode(page)).toHaveAccessibleName("Blockout");
    await chooseEditingMode(page, "Sprites");
    await expect(spritePack).toHaveAttribute("data-choice-value", "");
    await chooseEditingMode(page, "Artwork");
    await expect(tilePack).toHaveAttribute("data-choice-value", "");
    await chooseTilePack(duplicate);
    await switchScene(page, "Willow Bank");
    await expect(editingMode(page)).toHaveAccessibleName("Sprites");
    await expect(spritePack).toHaveAttribute("data-choice-value", mixed);
    await chooseEditingMode(page, "Artwork");
    await expect(tilePack).toHaveAttribute("data-choice-value", trees);
    await chooseEditingMode(page, "Sprites");
    await expect(spritePack).toHaveAttribute("data-choice-value", mixed);
    expect(await list()).toEqual(all);
    expect(await snapshot(page)).toEqual(before);
  },
);

mcpTest(
  "previews and saves a weighted random artwork stroke in the editor and MCP",
  {
    tag: "@platform-parity",
  },
  async ({ page, workspace, callTool }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    let sceneId;
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      sceneId = scene.id;
      const tiles = [{ tile: "floor", x: 0, y: 0, width: 12, height: 8 }];
      scene.tileLayers = [
        { id: "comparison", name: "Comparison", tiles },
        { id: "ground", name: "Ground", tiles },
      ];
    });
    const path = join(workspace.folder, "threadvale");
    const call = (name, args) => callTool(name, { path, ...args });
    const colors = [
      [172, 101, 47, 255],
      [80, 131, 74, 255],
      [78, 119, 149, 255],
    ];
    const png = await page.evaluate((colors) => {
      const sheet = document.createElement("canvas");
      sheet.width = 16 * colors.length;
      sheet.height = 16;
      const context = sheet.getContext("2d");
      colors.forEach(([r, g, b], index) => {
        context.fillStyle = `rgb(${r}, ${g}, ${b})`;
        context.fillRect(index * 16, 0, 16, 16);
      });
      return sheet.toDataURL().split(",")[1];
    }, colors);
    const importSource = (baseRevision, key) =>
      call("import_artwork", {
        baseRevision,
        importId: `import-${key.repeat(32)}`,
        kind: "tiled",
        pngName: "variants.png",
        png,
        manifestName: "variants.tsx",
        manifest: Buffer.from(
          '<tileset name="Variants" tilewidth="16" tileheight="16" tilecount="3" columns="3"><image source="variants.png"/></tileset>',
        ).toString("base64"),
      });
    const source = await importSource((await snapshot(page)).revision, "a");
    const imported = await importSource(source.revision, "b");
    const stamps = source.project.artworkImports[0].assets.filter(({ tiled }) => tiled);
    const random = {
      choices: stamps.map(({ id }, index) => ({ tile: id, weight: [1, 3, 0][index] })),
    };
    const positions = Array.from({ length: 9 }, (_, index) => ({ x: 1 + index * 2, y: 1 }));
    const toolInput = {
      sceneId,
      layerId: "comparison",
      positions,
      random,
      baseRevision: imported.revision,
    };
    const preview = await call("preview_random_artwork", toolInput);
    expect(preview.baseRevision).toBe(imported.revision);
    expect(await call("preview_random_artwork", toolInput)).toEqual(preview);
    const paintedStamps = new Set(preview.layer.terrainPlacements.map(({ cells }) => cells[0]));
    expect(paintedStamps).toEqual(new Set(stamps.slice(0, 2).map(({ id }) => id)));

    await page.reload();
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await chooseEditingMode(page, "Artwork");
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Select layer Ground").click();
    await artworkTile(page, "rug").click();
    const palette = page.getByRole("group", { name: "Tile palette" });
    const picker = page.locator(".artwork-random-picker > summary");
    const expectPickerSpacing = async () => {
      await picker.hover();
      const pickerBounds = await picker.boundingBox();
      const paletteBounds = await palette.boundingBox();
      expect(pickerBounds.y - paletteBounds.y - paletteBounds.height).toBeGreaterThanOrEqual(8);
      await expect(picker).toHaveCSS("padding-inline-start", "8px");
      const cellInfo = page.getByRole("region", { name: "Cell info" });
      await expect(cellInfo.locator("summary")).toHaveCSS("padding-inline-start", "8px");
      await expect(cellInfo.locator(".ui-disclosure-body")).toHaveCSS(
        "padding-inline-start",
        "8px",
      );
    };
    await expectPickerSpacing();
    await picker.click();
    const tile = button("Random brush tile");
    const tileMenu = page.getByRole("menu", { name: "Random brush tiles" });
    const option = (name) => tileMenu.getByRole("menuitemradio", { name, exact: true });
    const chooseTile = async (name) => {
      await tile.click();
      await option(name).click();
      await expect(tileMenu).toBeHidden();
    };
    const canvas = page.getByLabel("Artwork canvas", { exact: true });
    const save = button("Save artwork");
    const paintOne = async () => {
      const { x, y } = await tilePoint(page, 14, 2);
      await page.mouse.click(x, y);
      await expect(tileMenu).toBeHidden();
      await expect(save).toBeEnabled();
      await historyButton(page, "Undo").click();
      await expect(save).toBeDisabled();
    };

    await tile.click();
    await expect(option("Tile 0 · Variants · Import 1")).toBeVisible();
    await expect(option("Tile 0 · Variants · Import 2")).toBeVisible();
    await paintOne();

    await tile.press("ArrowDown");
    await expect(tileMenu).toBeVisible();
    await page.keyboard.press("f");
    await expect(option("Floor")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(tile).toBeFocused();
    await paintOne();
    await button("Add to random brush").press("Enter");
    await expect(tile).toBeFocused();
    await chooseTile("Rug");
    await button("Add to random brush").click();
    await button("Use random brush").press("Enter");
    await expect(button("Random brush active")).toBeFocused();
    await canvas.press("ArrowRight");
    await canvas.press("Enter");
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await button("Remove Floor from random brush").press("Enter");
    await expect(tile).toBeFocused();
    await button("Remove Rug from random brush").click();

    await chooseTile("Tile 0 · Variants · Import 1");
    await button("Add to random brush").click();
    await tile.click();
    await expect(option("Floor")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(tile).toBeFocused();
    for (const index of [1, 2]) {
      await chooseTile(`Tile ${index} · Variants · Import 1`);
      await button("Add to random brush").click();
    }
    const weight = (index) =>
      page.getByRole("spinbutton", { name: `Weight for Tile ${index} · Variants · Import 1` });
    await expect(weight(0)).toHaveValue("1");
    const removeStamp = button("Remove Tile 0 · Variants · Import 1 from random brush");
    await expect(removeStamp.locator("svg")).toBeVisible();
    const expectCompactRow = async () => {
      const field = await weight(0).boundingBox();
      const remove = await removeStamp.boundingBox();
      expect(field).not.toBeNull();
      expect(remove).not.toBeNull();
      expect(field.y + field.height / 2).toBeCloseTo(remove.y + remove.height / 2, 0);
      expect(remove.x).toBeGreaterThan(field.x + field.width);
    };
    await expectCompactRow();
    await weight(1).fill("3");
    await weight(2).fill("0");
    await button("Use random brush").click();
    await expect(button("Random brush active")).toBeVisible();
    await button("Select / move").click();
    await canvas.press("r");
    await expect(button("Select / move")).toHaveAttribute("aria-pressed", "true");
    await expect(button("Rectangle")).toBeDisabled();
    await button("Eraser").click();
    await expect(button("Rectangle")).toBeEnabled();
    await button("Rectangle").click();
    await expect(button("Rectangle")).toHaveAttribute("aria-pressed", "true");
    await button("Brush").click();
    await expect(button("Freehand")).toHaveAttribute("aria-pressed", "true");
    await page.setViewportSize({ width: 1024, height: 768 });
    await expectPickerSpacing();
    await expectCompactRow();
    await canvas.press("ArrowRight");
    await canvas.press("Enter");
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(canvas).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 900 });

    const move = async (x, y) => {
      const p = await tilePoint(page, x, y);
      await page.mouse.move(p.x, p.y);
    };
    const pixelAt = (x, y) =>
      canvas.evaluate(
        (node, { x, y }) => {
          const rect = node.getBoundingClientRect();
          const plane = node.parentElement.getBoundingClientRect();
          const size = plane.width / 20;
          return [
            ...node
              .getContext("2d")
              .getImageData(
                (x + 0.5) * size + plane.x - rect.x,
                (y + 0.5) * size + plane.y - rect.y,
                1,
                1,
              ).data,
          ];
        },
        { x, y },
      );
    const moveAcross = async () => {
      await move(1, 1);
      await page.mouse.down();
      await move(19, 1);
    };
    const floor = await starterLayerPixel(page, "floor");
    await expect.poll(() => pixelAt(5, 1)).toEqual(floor);
    const expected = preview.layer.terrainPlacements.find(({ x }) => x === 5).cells[0];
    const expectedColor = colors[stamps.findIndex(({ id }) => id === expected)];
    await moveAcross();
    await expect.poll(() => pixelAt(5, 1)).toEqual(expectedColor);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(save).toBeDisabled();
    await expect.poll(() => pixelAt(5, 1)).toEqual(floor);

    await moveAcross();
    await expect.poll(() => pixelAt(5, 1)).toEqual(expectedColor);
    expect((await snapshot(page)).revision).toBe(imported.revision);
    await page.mouse.up();
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await historyButton(page, "Redo").click();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");

    const saved = await snapshot(page);
    const ground = saved.project.scenes[0].tileLayers[1];
    expect(ground.tiles).toEqual(preview.layer.tiles);
    expect(ground.terrainPlacements).toEqual(preview.layer.terrainPlacements);
    await expect(call("preview_random_artwork", toolInput)).rejects.toThrow(
      /project changed on disk/,
    );
    const paint = (args = {}, baseRevision = saved.revision) =>
      call("edit_scene", {
        sceneId,
        baseRevision,
        action: "artwork",
        artwork: { op: "paint-random", layerId: "comparison", positions, random, ...args },
      });
    await expect(paint({}, imported.revision)).rejects.toThrow(/project changed on disk/);
    await expect(paint({ positions: [...positions, { x: 19, y: 1 }] })).rejects.toThrow(
      /inside the scene/,
    );
    await expect(paint({ positions: [...positions, { x: 2, y: 1 }] })).rejects.toThrow(
      /must not overlap/,
    );
    await expect(
      paint({ random: { choices: [{ tile: stamps[0].id }, { tile: "floor" }] } }),
    ).rejects.toThrow(/same footprint/);
    expect(await snapshot(page)).toEqual(saved);
    const applied = await paint();
    expect(applied.project.scenes[0].tileLayers[0]).toEqual(preview.layer);
    await page.reload();
    expect((await snapshot(page)).project.scenes[0].tileLayers[1]).toEqual(ground);
  },
);

mcpTest(
  "sizes Artwork and Terrain strokes with clipped footprints in the editor and MCP",
  { tag: "@platform-parity" },
  async ({ page, workspace, callTool }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    let sceneId;
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      sceneId = scene.id;
      scene.actors = [];
      scene.tileLayers = [
        { id: "terrain", name: "Terrain", tiles: [] },
        { id: "stamps", name: "Stamps", tiles: [] },
        { id: "ground", name: "Ground", tiles: [] },
      ];
    });
    const editorPath = join(workspace.folder, "threadvale");
    const mcpPath = join(workspace.folder, "mcp-brush");
    const fixture = (extension) =>
      readFile(new URL(`../fixtures/tiled-terrain/trails.${extension}`, import.meta.url));
    const imported = await callTool("import_artwork", {
      path: editorPath,
      baseRevision: (await snapshot(page)).revision,
      importId: `import-${"4".repeat(32)}`,
      kind: "tiled",
      pngName: "trails.png",
      png: (await fixture("png")).toString("base64"),
      manifestName: "trails.tsj",
      manifest: (await fixture("tsj")).toString("base64"),
    });
    await cp(editorPath, mcpPath, { recursive: true });
    const [pack] = imported.project.artworkImports;
    const [{ id: setId }] = pack.terrainSets;
    const call = (name, args) => callTool(name, { path: mcpPath, sceneId, ...args });
    let baseRevision = imported.revision;
    const apply = async (artwork) => {
      const result = await call("edit_scene", { baseRevision, action: "artwork", artwork });
      baseRevision = result.revision;
      return sceneLayer(result, artwork.layerId);
    };
    const sceneLayer = ({ project }, layerId) =>
      project.scenes.find(({ id }) => id === sceneId).tileLayers.find(({ id }) => id === layerId);
    const layerCells = ({ tiles }) =>
      tiles
        .flatMap(({ x, y, width, height, tile }) =>
          Array.from({ length: width * height }, (_, i) =>
            [x + (i % width), y + Math.floor(i / width), tile].join(","),
          ),
        )
        .sort();
    const button = (name) => page.getByRole("button", { name, exact: true });
    const canvas = page.getByLabel("Artwork canvas", { exact: true });
    const save = button("Save artwork");
    const size = button("Brush size");
    const chooseSize = async (label) => {
      await size.press("ArrowDown");
      const option = page.getByRole("menuitemradio", { name: label, exact: true });
      await expect(option).toBeVisible();
      await option.click();
      await expect(size).toBeFocused();
      await expect(size).toHaveAccessibleDescription(label);
    };
    const click = async (x, y) => {
      const point = await tilePoint(page, x, y);
      await page.mouse.click(point.x, point.y);
    };
    const saveLayer = async (layerId) => {
      await expect(save).toBeEnabled();
      await save.click();
      await expect(sceneSaveState(page)).toHaveText("Saved");
      return sceneLayer(await snapshot(page), layerId);
    };
    const outlinePixel = (x, y) =>
      page
        .locator(".scene-selection-layer canvas")
        .first()
        .evaluate(
          (canvas, [x, y]) => {
            const plane = canvas.closest(".blockout-plane");
            const viewport = plane.parentElement;
            const tile = plane.offsetWidth / 20;
            return canvas
              .getContext("2d")
              .getImageData(
                (x + 0.5) * tile - viewport.scrollLeft,
                y * tile - viewport.scrollTop,
                1,
                1,
              ).data[3];
          },
          [x, y],
        );
    const roomPixel = (x, y) =>
      canvas.evaluate(
        (node, [x, y]) => {
          const plane = node.parentElement;
          const viewport = plane.parentElement;
          const tile = plane.offsetWidth / 20;
          return [
            ...node
              .getContext("2d")
              .getImageData(
                (x + 0.5) * tile - viewport.scrollLeft,
                (y + 0.5) * tile - viewport.scrollTop,
                1,
                1,
              ).data,
          ];
        },
        [x, y],
      );

    await page.reload();
    await button("Open scene").click();
    await chooseEditingMode(page, "Artwork");
    await setSceneReference(page, "Blockout", false);
    await artworkTile(page, "rug").click();
    const rug = await starterLayerPixel(page, "rug");
    await expect(size).toHaveAccessibleDescription("1 × 1 tile");
    await click(0, 0);
    await expect.poll(() => roomPixel(0, 0)).toEqual(rug);
    expect(await roomPixel(1, 0)).not.toEqual(rug);
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();

    await chooseSize("5 × 5 tiles");
    const edge = await tilePoint(page, 0, 0);
    await page.mouse.move(edge.x, edge.y);
    await expect.poll(() => outlinePixel(2, 0)).toBe(255);
    expect(await outlinePixel(3, 0)).toBe(0);
    await expect.poll(() => roomPixel(2, 2)).toEqual(rug);
    expect(await roomPixel(3, 2)).not.toEqual(rug);
    await expect(save).toBeDisabled();
    await expect(historyButton(page, "Redo")).toBeEnabled();
    await stroke(page, 0, 0, 4, 0);
    await expect.poll(() => roomPixel(6, 2)).toEqual(rug);
    expect(await roomPixel(7, 2)).not.toEqual(rug);
    await page.mouse.up();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await historyButton(page, "Redo").click();

    await click(4, 0);
    for (let y = 0; y < 3; y++) await canvas.press("ArrowDown");
    await canvas.press("Shift+Enter");
    await expect.poll(() => roomPixel(6, 5)).toEqual(rug);
    await historyButton(page, "Undo").click();
    await expect.poll(() => roomPixel(6, 5)).not.toEqual(rug);
    await historyButton(page, "Redo").click();
    const manual = await saveLayer("ground");
    const artwork = { layerId: "ground", brushSize: 5 };
    const painted = await apply({
      ...artwork,
      op: "paint",
      tile: "rug",
      positions: [
        ...Array.from({ length: 5 }, (_, x) => ({ x, y: 0 })),
        ...Array.from({ length: 3 }, (_, i) => ({ x: 4, y: i + 1 })),
      ],
    });
    expect(layerCells(manual)).toEqual(layerCells(painted));

    await button("Eraser").click();
    await click(4, 0);
    await expect.poll(() => roomPixel(6, 2)).not.toEqual(rug);
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await historyButton(page, "Redo").click();
    const erased = await saveLayer("ground");
    expect(layerCells(erased)).toEqual(
      layerCells(
        await apply({
          ...artwork,
          op: "erase",
          positions: [{ x: 4, y: 0 }],
        }),
      ),
    );

    await button("Select layer Stamps").click();
    const stamp = pack.assets.find(({ tiled }) => tiled?.id === 0);
    await artworkTile(page, stamp.id).click();
    await chooseSize("3 × 3 stamps");
    await stroke(page, 1, 1, 3, 1);
    await page.mouse.up();
    const stampLayer = await saveLayer("stamps");
    const stamps = await apply({
      op: "paint-stamp",
      layerId: "stamps",
      tile: stamp.id,
      positions: [
        { x: 1, y: 1 },
        { x: 3, y: 1 },
        { x: 5, y: 1 },
        { x: 1, y: 3 },
        { x: 3, y: 3 },
        { x: 5, y: 3 },
      ],
    });
    expect(layerCells(stampLayer)).toEqual(layerCells(stamps));
    const origins = (layer) => layer.terrainPlacements.map(({ x, y }) => [x, y].join(",")).sort();
    expect(origins(stampLayer)).toEqual(origins(stamps));

    await page.setViewportSize({ width: 1024, height: 768 });
    await button("Select layer Terrain").click();
    await page.getByRole("button", { name: /^Terrain brush / }).click();
    await page
      .getByRole("group", { name: "Terrain brush", exact: true })
      .getByRole("button", { name: "Trail", exact: true })
      .click();
    await expect(size).toHaveAccessibleDescription("3 × 3 stamps");
    const terrainLayer = "terrain";
    const terrainPreview = (terrain) =>
      call("preview_terrain", { baseRevision, layerId: terrainLayer, terrain });
    const applyTerrain = (terrain) =>
      apply({ op: "paint-terrain", layerId: terrainLayer, terrain });
    const firstTerrain = {
      setId,
      color: 1,
      brushSize: 3,
      cells: [
        { x: 0, y: 8 },
        { x: 2, y: 8 },
      ],
    };
    const terrainEdge = await tilePoint(page, 1, 9);
    await page.mouse.move(terrainEdge.x, terrainEdge.y);
    await expect.poll(() => outlinePixel(3, 6)).toBe(255);
    expect(await outlinePixel(4, 6)).toBe(0);
    await stroke(page, 1, 9, 3, 9);
    await page.mouse.up();
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await historyButton(page, "Redo").click();
    await applyTerrain(firstTerrain);
    await page.keyboard.down("Shift");
    await click(7, 9);
    await page.keyboard.up("Shift");
    const terrain = {
      ...firstTerrain,
      cells: [
        { x: 2, y: 8 },
        { x: 4, y: 8 },
        { x: 6, y: 8 },
      ],
    };
    const preview = await terrainPreview(terrain);
    expect(preview.layer.terrainPlacements).toHaveLength(15);
    expect(await saveLayer(terrainLayer)).toEqual(preview.layer);
    expect(await applyTerrain(terrain)).toEqual(preview.layer);

    await button("Eraser").click();
    await canvas.press("Enter");
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    await historyButton(page, "Redo").click();
    const erase = { ...terrain, color: 0, cells: [{ x: 6, y: 8 }] };
    const erasePreview = await terrainPreview(erase);
    expect(erasePreview.layer.terrainPlacements).toHaveLength(6);
    expect(await saveLayer(terrainLayer)).toEqual(erasePreview.layer);
    expect(await applyTerrain(erase)).toEqual(erasePreview.layer);
  },
);
