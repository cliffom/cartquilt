import { withMCP } from "./helpers/mcp.mjs";
import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";

import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import { stroke, tilePoint } from "./helpers/canvas.mjs";
import { mockStandardGamepad } from "./helpers/playtest.mjs";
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
    await button("Select").click();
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
          markerLeft: label.left,
          cellInfoLeft: bounds(".scene-cell-info summary .ui-control-label").left,
          terrainLeft: bounds(".scene-terrain-heading h3").left,
          markerChevronRight: markerChevron.right,
          cellChevronRight: bounds(".scene-cell-info summary > svg").right,
          addBeforeChevron: add.right <= markerChevron.left,
        };
      });
      expect(layout.labelFits).toBe(true);
      expect(layout.markerLeft).toBeCloseTo(layout.terrainLeft);
      expect(layout.cellInfoLeft).toBeCloseTo(layout.terrainLeft);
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
      await expect(page.locator(".scene-selected-tile")).toBeVisible();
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
    await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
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
    await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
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

    await expect(
      page.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
    ).toBeVisible();
    await button("Save blockout").click();
    await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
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
      saved = await call("edit_scene", { sceneId, ...input });
      expect(saved).toEqual(expected);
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
