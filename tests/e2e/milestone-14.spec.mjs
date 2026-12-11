import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { stroke } from "./helpers/canvas.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { projectURL, reopenWorld, snapshot } from "./helpers/project.mjs";
import { playDialog, recordCrossing } from "./helpers/rendering-performance.mjs";
import { chooseEditingMode } from "./helpers/scene-controls.mjs";
import { originalSheet, replacementSheet, wrongGrid } from "./helpers/tileset.mjs";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const fixture = "lockkeepers-crossing";
const destination = { sceneId: "pump-house", entranceId: "inside" };
const approach = [{ direction: "right", ticks: 20 }];

async function openSavedRoutes(page) {
  await button(page, "Playtest routes").press("Enter");
}

function connected(project) {
  const [start] = project.scenes;
  const ground = [
    { id: "ground", name: "Ground", tiles: [{ tile: "rug", x: 1, y: 1, width: 1, height: 1 }] },
  ];
  start.tileLayers = ground;
  start.exits = [
    {
      id: "gate",
      name: "East gate",
      x: 5,
      y: 8,
      width: 1,
      height: 1,
      destination,
    },
  ];
  const pump = {
    id: "pump-house",
    name: "Pump House",
    art: "",
    actors: [],
    world: { x: 32, y: -98 },
    width: 16,
    height: 16,
    tileLayers: ground,
    entrances: [{ id: "inside", name: "Inside", x: 2, y: 8 }],
    exits: [
      {
        id: "yard-gate",
        name: "Yard gate",
        x: 12,
        y: 8,
        width: 1,
        height: 1,
        destination: { sceneId: "yard", entranceId: "inside" },
      },
    ],
  };
  project.scenes.push(pump, {
    ...pump,
    id: "yard",
    name: "Yard",
    world: { x: 196, y: -98 },
    exits: [],
  });
}

test("exports selected saved rooms with shared Tiled images and excluded connections", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  const yardName = "Yard with a long scene name " + "ReclaimedStorageAndCanalEquipment".repeat(3);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(
    page,
    workspace,
    (project) => {
      connected(project);
      project.scenes.find(({ id }) => id === "yard").name = yardName;
    },
    fixture,
  );
  const start = (await snapshot(page)).project.scenes[0];
  await button(page, "Open scene").click();
  await stroke(page, 2, 2, 3, 2);
  await page.mouse.up();
  await expect(button(page, "Save blockout")).toBeEnabled();
  await button(page, "World map").click();

  const trigger = button(
    page.getByRole("group", { name: "World actions" }),
    "Export World to Tiled",
  );
  const dialogChunk = Promise.withResolvers();
  await page.route(
    "**/bundles/world-handoff-dialog-*.js",
    async (route) => {
      await dialogChunk.promise;
      await route.continue();
    },
    { times: 1 },
  );
  try {
    await trigger.press("Enter");
    const opening = page.getByRole("status").filter({ hasText: "Opening dialog…" });
    await expect(opening).toHaveCSS("clip-path", "inset(50%)");
  } finally {
    dialogChunk.resolve();
  }
  const dialog = page.getByRole("dialog", { name: "Export World to Tiled" });
  await expect(dialog).toBeVisible();
  expect((await dialog.boundingBox()).width).toBeLessThanOrEqual(344);
  await page.setViewportSize({ width: 320, height: 760 });
  await expect(dialog).toBeInViewport({ ratio: 1 });
  expect(await dialog.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(
    await dialog.evaluate((node) => node.clientWidth),
  );
  const cancel = button(dialog, "Cancel");
  const exportArchive = button(dialog, "Export Tiled archive");
  const [cancelBox, exportBox, formBox] = await Promise.all([
    cancel.boundingBox(),
    exportArchive.boundingBox(),
    dialog.locator("form").boundingBox(),
  ]);
  expect(cancelBox.height).toBe(exportBox.height);
  expect(cancelBox.y).toBe(exportBox.y);
  expect(cancelBox.x + cancelBox.width).toBeLessThan(exportBox.x);
  expect(exportBox.x + exportBox.width).toBeCloseTo(formBox.x + formBox.width);
  await cancel.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await dialog.getByLabel(yardName, { exact: true }).uncheck();
  const pending = page.waitForEvent("download");
  await exportArchive.press("Enter");
  const downloaded = await pending;
  const editorZip = await readFile(await downloaded.path());
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveCSS("outline-style", "solid");
  await expect(page.getByRole("status", { name: "World save state" })).toContainText(
    "Unsaved changes",
  );

  const { revision } = await snapshot(page);
  const sceneIds = [start.id, "pump-house"];
  const path = join(workspace.folder, fixture);
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const exported = await call("export_world", {
      path,
      baseRevision: revision,
      sceneIds: sceneIds.toReversed(),
    });
    expect(Buffer.from(exported.zip, "base64")).toEqual(editorZip);
    await expect(
      call("export_world", { path, baseRevision: revision, sceneIds: ["yard", "yard"] }),
    ).rejects.toThrow(/repeated scene ID/);
    await expect(call("export_world", { path, baseRevision: "stale", sceneIds })).rejects.toThrow(
      /project changed on disk/i,
    );
  });
  const files = unzipSync(editorZip);
  const json = (file) => JSON.parse(strFromU8(files[file]));
  const manifest = json("manifest.json");
  expect(manifest).toMatchObject({
    revision,
    scenes: [
      { id: start.id, map: start.id + ".tmj", world: start.world },
      { id: "pump-house", entrances: [{ id: "inside" }] },
    ],
    connections: [
      {
        sceneId: start.id,
        exitId: "gate",
        destination,
        sourceIncluded: true,
        destinationIncluded: true,
      },
      {
        sceneId: "pump-house",
        exitId: "yard-gate",
        sourceIncluded: true,
        destinationIncluded: false,
      },
    ],
  });
  expect(files["yard.tmj"]).toBeUndefined();
  const art = manifest.scenes.map(({ map }) => {
    const scene = json(map);
    const [tileset] = scene.tilesets;
    const [tile] = json(tileset.source).tiles;
    expect(scene.layers.find(({ type }) => type === "tilelayer").data[scene.width + 1]).toBe(
      tileset.firstgid + tile.id,
    );
    return tile.image;
  });
  expect(art[0]).toBe(art[1]);
  expect(files[art[0]]).toBeDefined();
  expect(Object.keys(files).filter((name) => name.endsWith(".png"))).toEqual([art[0]]);
  const staleResponse = await page.request.post(
    new URL("./api/project/export/tiled", projectURL(page)).href,
    {
      headers: { Origin: workspace.origin },
      data: { baseRevision: "stale", sceneIds },
    },
  );
  expect(staleResponse.status()).toBe(409);
});

test("saves recorded transitions and reruns at the same revision as MCP", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, connected, fixture);
  const path = join(workspace.folder, fixture);
  const first = await snapshot(page);
  const [start] = first.project.scenes;
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (callTool) => {
    const call = (name, options) => callTool(name, { path, ...options });
    const simulation = await call("playtest", { baseRevision: first.revision, inputs: approach });
    expect(simulation.sceneId).toBe("pump-house");
    await recordCrossing(page, approach, simulation.events);
    const save = button(playDialog(page), "Save as route");
    await save.press("Enter");
    const saveDialog = page.getByRole("dialog", { name: "Save as route" });
    await saveDialog.getByLabel("Route name").fill("Eastbound");
    await saveDialog.getByLabel("Expected result").selectOption("transitions");
    await saveDialog.getByLabel("Transition 1").selectOption(start.id + "/gate");
    await button(saveDialog, "Save route").click();
    await expect(saveDialog.getByRole("status")).toHaveText("Playtest route saved.");
    await page.keyboard.press("Escape");
    await expect(save).toBeFocused();
    await button(playDialog(page), "Close playtest").click();
    const saved = await snapshot(page);
    const [route] = saved.project.playtestRoutes;
    expect(route).toMatchObject({
      name: "Eastbound",
      sceneId: start.id,
      inputs: approach,
      expect: { transitions: [{ sceneId: start.id, exitId: "gate", destination }] },
    });
    await expect(
      call("run_playtest_route", { baseRevision: first.revision, routeId: route.id }),
    ).rejects.toThrow(/project changed on disk/i);
    await reopenWorld(page);
    await openSavedRoutes(page);
    const dialog = page.getByRole("dialog", { name: "Playtest routes" });
    const passed = await call("run_playtest_route", {
      baseRevision: saved.revision,
      routeId: route.id,
    });
    expect(passed).toMatchObject({ passed: true, sceneId: "pump-house", ticks: 20 });
    await button(dialog, "Run saved route").click();
    await expect(dialog.getByRole("status")).toHaveText(passed.message);
    await button(dialog, "Close").click();
    await expect(button(page, "Playtest routes")).toBeFocused();
    await page.setViewportSize({ width: 1024, height: 768 });
    await button(page.getByLabel("World map canvas"), "Pump House").dblclick();
    const sceneRoutes = button(
      page.getByRole("group", { name: "Scene actions" }),
      "Playtest routes",
    );
    await expect(sceneRoutes).toBeInViewport({ ratio: 1 });
    await sceneRoutes.press("Enter");
    await expect(dialog.getByLabel("Saved route")).toHaveValue(route.id);
    await button(dialog, "Run saved route").click();
    await expect(dialog.getByRole("status")).toHaveText(passed.message);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(dialog).toBeHidden();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(dialog.getByRole("status")).toHaveText(passed.message);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(sceneRoutes).toBeFocused();
    await expect(page.getByRole("heading", { name: "Pump House", exact: true })).toBeVisible();
    const failedRevision = await call("apply_blockout", {
      baseRevision: saved.revision,
      sceneId: start.id,
      edits: [{ op: "paint", kind: "blocked", area: { x: 4, y: 8, width: 1, height: 1 } }],
    });
    const failed = await call("run_playtest_route", {
      baseRevision: failedRevision.revision,
      routeId: route.id,
    });
    expect(failed).toMatchObject({
      passed: false,
      transition: { index: 0, expected: route.expect.transitions[0] },
    });
    await reopenWorld(page);
    await button(page, "Open scene").click();
    await openSavedRoutes(page);
    await button(dialog, "Run saved route").click();
    await expect(dialog.getByRole("alert")).toHaveText(failed.message);
    const newRoute = {
      ...route,
      id: "destination-check",
      expect: { destinationSceneId: "pump-house" },
    };
    const fromMCP = await call("save_playtest_route", {
      baseRevision: failedRevision.revision,
      route: newRoute,
    });
    const destinationFailure = await call("run_playtest_route", {
      baseRevision: fromMCP.revision,
      routeId: newRoute.id,
    });
    expect(destinationFailure).toMatchObject({
      passed: false,
      sceneId: start.id,
      expectedSceneId: "pump-house",
    });
    await reopenWorld(page);
    await openSavedRoutes(page);
    await dialog.getByLabel("Saved route").selectOption(newRoute.id);
    await button(dialog, "Run saved route").click();
    await expect(dialog.getByRole("alert")).toHaveText(destinationFailure.message);
    const unlinked = await call("edit_scene", {
      sceneId: start.id,
      baseRevision: fromMCP.revision,
      action: "remove-exit",
      exit: start.exits[0],
    });
    const deleted = await call("edit_scene", {
      sceneId: "pump-house",
      baseRevision: unlinked.revision,
      action: "delete",
    });
    const missing = await call("run_playtest_route", {
      baseRevision: deleted.revision,
      routeId: newRoute.id,
    });
    expect(missing).toMatchObject({
      passed: false,
      message: 'Missing expected destination "pump-house".',
    });
  });
});

for (const action of ["World map", "Scene settings"]) {
  test(`cancels a pending Scene routes dialog when opening ${action}`, {
    tag: "@platform-parity",
  }, async ({ page, workspace }) => {
    await openWorld(page, workspace, connected, fixture);
    await button(page, "Open scene").click();
    const routesChunk = "**/bundles/world-handoff-dialog-*.js";
    let releaseChunk;
    const pending = new Promise((resolve) => {
      releaseChunk = resolve;
    });
    await page.route(
      routesChunk,
      async (route) => {
        await pending;
        await route.continue();
      },
      { times: 1 },
    );
    const response = page.waitForResponse((result) =>
      result.url().includes("/world-handoff-dialog-"),
    );
    const dialog = page.getByRole("dialog", { name: "Playtest routes" });
    try {
      await openSavedRoutes(page);
      await expect(page.getByRole("status").filter({ hasText: "Opening dialog…" })).toBeVisible();
      await button(page, action).click();
      if (action === "World map") {
        await expect(page.getByRole("heading", { name: "World map", exact: true })).toBeVisible();
        await expect(page.getByRole("status").filter({ hasText: "Opening dialog…" })).toBeHidden();
      } else {
        await expect(page.getByRole("dialog", { name: "Scene gameplay settings" })).toBeVisible();
      }
    } finally {
      releaseChunk();
    }
    await (await response).finished();
    await expect(page.getByRole("status").filter({ hasText: "Opening dialog…" })).toBeHidden();
    await expect(dialog).toBeHidden();
    if (action === "Scene settings") {
      const settings = page.getByRole("dialog", { name: "Scene gameplay settings" });
      await expect(settings.getByLabel("Settings section")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(settings).toBeHidden();
    }
    const launcher = button(page, "Playtest routes");
    await launcher.press("Enter");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(launcher).toBeFocused();
  });
}

test("saves a Scene Play recording after resizing the workbench", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  const desktop = { width: 1440, height: 900 };
  await page.setViewportSize(desktop);
  await openWorld(page, workspace, connected, fixture);
  const { project } = await snapshot(page);
  await button(page, "Open scene").click();
  await recordCrossing(page, approach, [], "Play scene");
  const save = button(playDialog(page), "Save as route");
  const routeChunk = "**/bundles/world-handoff-dialog-*.js";
  let releaseChunk;
  const requested = new Promise((resolve) => {
    releaseChunk = resolve;
  });
  let allowChunk;
  const waitForWidthChange = new Promise((resolve) => {
    allowChunk = resolve;
  });
  await page.route(
    routeChunk,
    async (route) => {
      releaseChunk();
      await waitForWidthChange;
      await route.continue();
    },
    { times: 1 },
  );
  const chunk = page.waitForResponse((response) =>
    response.url().includes("/world-handoff-dialog-"),
  );
  await save.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Save as route" });
  try {
    await requested;
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(playDialog(page)).toBeHidden();
  } finally {
    allowChunk();
  }
  await (await chunk).finished();
  await expect(dialog).toBeHidden();
  await page.setViewportSize(desktop);
  const name = dialog.getByLabel("Route name");
  await name.fill("Scene route");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toBeHidden();
  await page.setViewportSize(desktop);
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("Scene route");
  await button(dialog, "Save route").press("Enter");
  await expect(dialog.getByRole("status")).toHaveText("Playtest route saved.");
  await expect
    .poll(async () => (await snapshot(page)).project.playtestRoutes)
    .toMatchObject([
      {
        name: "Scene route",
        sceneId: project.scenes[0].id,
        inputs: approach,
        expect: { destinationSceneId: "pump-house" },
      },
    ]);
  await page.keyboard.press("Escape");
  await expect(save).toBeFocused();
});

test("offers the last World recording through routes after changing the starting scene", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, connected, fixture);
  await recordCrossing(page, approach, []);
  await button(playDialog(page), "Close playtest").click();
  await button(page, "World settings").click();
  const settings = page.getByRole("dialog", { name: "World settings" });
  await settings.getByLabel("Starting scene").selectOption("pump-house");
  await button(settings, "Save settings").click();
  await expect(settings).toBeHidden();
  await button(page, "Play World").click();
  const play = page.getByRole("dialog", { name: "Playtest Pump House" });
  await expect(play).toBeVisible();
  await expect(button(play, "Save as route")).toHaveCount(0);
  await button(play, "Close playtest").click();
  await openSavedRoutes(page);
  await expect(
    page.getByRole("dialog", { name: "Playtest routes" }).getByLabel("Route name"),
  ).toBeVisible();
});

test("reviews and replaces an imported Tiled sheet in place through the editor and headless MCP", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, connected, fixture);
  const path = join(workspace.folder, fixture);
  const comparison = join(workspace.folder, "comparison");
  const base = await snapshot(page);
  const [start] = base.project.scenes;
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (callTool) => {
    const call = (name, options, target = path) => callTool(name, { path: target, ...options });
    const manifestName = "floors.tsx";
    const manifest = Buffer.from(
      '<tileset name="Floors" tilewidth="8" tileheight="8" tilecount="2" columns="2"><image source="floors.png"/></tileset>',
    );
    const imported = await call("import_artwork", {
      baseRevision: base.revision,
      importId: "import-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      kind: "tiled",
      pngName: "floors.png",
      png: originalSheet,
      manifestName,
      manifest: manifest.toString("base64"),
    });
    const [pack] = imported.project.artworkImports;
    const placed = await call("edit_scene", {
      sceneId: start.id,
      baseRevision: imported.revision,
      action: "artwork",
      artwork: {
        op: "paint-stamp",
        layerId: "ground",
        tile: pack.assets[0].id,
        position: { x: 2, y: 2 },
      },
    });
    const legacy = placed.project;
    delete legacy.artworkImports[0].tileSheet;
    await writeFile(join(path, "project.json"), JSON.stringify(legacy));
    const { revision } = await call("open_project", {});
    await cp(path, comparison, { recursive: true });
    const args = {
      baseRevision: revision,
      packId: pack.id,
      png: replacementSheet,
      manifestName,
      manifest: manifest.toString("base64"),
    };
    await expect(
      call(
        "preview_tileset_update",
        { baseRevision: revision, packId: pack.id, png: replacementSheet },
        comparison,
      ),
    ).rejects.toThrow(/original Tiled definition/);
    await expect(
      call("preview_tileset_update", { ...args, png: wrongGrid }, comparison),
    ).rejects.toThrow(/existing source sheet/);
    const report = await call("preview_tileset_update", args, comparison);
    expect(report.changes).toEqual([
      {
        tileId: pack.assets[0].id,
        cell: { x: 0, y: 0 },
        scenes: [{ id: start.id, name: start.name }],
      },
    ]);
    expect((await call("open_project", {}, comparison)).revision).toBe(revision);
    await expect(
      call("preview_tileset_update", { ...args, reviewToken: "different" }, comparison),
    ).rejects.toThrow(/differs from the reviewed update/);
    const applied = await call(
      "preview_tileset_update",
      { ...args, reviewToken: report.reviewToken },
      comparison,
    );
    await expect(call("preview_tileset_update", args, comparison)).rejects.toThrow(
      /project changed on disk/i,
    );

    await reopenWorld(page);
    await button(page, "Open scene").click();
    await chooseEditingMode(page, "Artwork");
    await page.getByText("Sheet pattern", { exact: true }).click();
    await page.getByLabel("Source sheet").selectOption(pack.id);
    await button(page, "Update from PNG").press("Enter");
    const dialog = page.getByRole("dialog", { name: "Update Floors from PNG" });
    const file = dialog.getByLabel("Replacement PNG");
    const select = (png) =>
      file.setInputFiles({
        name: "floors.png",
        mimeType: "image/png",
        buffer: Buffer.from(png, "base64"),
      });
    await select(wrongGrid);
    await button(dialog, "Review changes").click();
    await expect(dialog.getByRole("alert")).toHaveText(/existing source sheet/);
    await select(replacementSheet);
    await button(dialog, "Review changes").click();
    await expect(dialog.getByRole("alert")).toHaveText(/original Tiled definition/);
    await dialog.getByLabel("Original Tiled definition", { exact: false }).setInputFiles({
      name: manifestName,
      mimeType: "application/xml",
      buffer: manifest,
    });
    await button(dialog, "Review changes").click();
    await expect(dialog.getByText("Cell 1, 1 · Sluice Walk")).toBeVisible();
    expect((await snapshot(page)).revision).toBe(revision);
    await page.route(
      (url) => url.pathname.endsWith("/update") && url.searchParams.get("apply") === "true",
      async (route) => {
        const committed = await page.request.post(route.request().url(), {
          headers: { Origin: workspace.origin },
          multipart: {
            png: {
              name: "floors.png",
              mimeType: "image/png",
              buffer: Buffer.from(replacementSheet, "base64"),
            },
            manifest: { name: manifestName, mimeType: "application/xml", buffer: manifest },
          },
        });
        if (!committed.ok()) {
          await route.fulfill({ response: committed });
          return;
        }
        await route.fulfill({ status: 502, body: "The apply response was lost." });
      },
      { times: 1 },
    );
    await button(dialog, "Apply update").click();
    await expect(button(page, "Update from PNG")).toBeFocused();
    const updated = await snapshot(page);
    const other = await call("open_project", {}, comparison);
    expect(other.revision).toBe(applied.appliedRevision);
    expect(updated.project).toEqual(other.project);
    expect(updated.project.scenes).toEqual(placed.project.scenes);
    const [updatedPack] = updated.project.artworkImports;
    expect(updatedPack.assets.map(({ id, tiled }) => ({ id, tiled }))).toEqual(
      pack.assets.map(({ id, tiled }) => ({ id, tiled })),
    );
    await page.reload();
    expect((await snapshot(page)).project.artworkImports[0]).toEqual(updatedPack);
  });
});
