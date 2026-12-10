import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { stroke } from "./helpers/canvas.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { projectURL, reopenWorld, snapshot } from "./helpers/project.mjs";
import { recordCrossing } from "./helpers/rendering-performance.mjs";
import { chooseEditingMode } from "./helpers/scene-controls.mjs";
import { originalSheet, replacementSheet, wrongGrid } from "./helpers/tileset.mjs";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const fixture = "lockkeepers-crossing";
const destination = { sceneId: "pump-house", entranceId: "inside" };
const approach = [{ direction: "right", ticks: 20 }];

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
  await openWorld(page, workspace, connected, fixture);
  const start = (await snapshot(page)).project.scenes[0];
  await button(page, "Open scene").click();
  await stroke(page, 2, 2, 3, 2);
  await page.mouse.up();
  await expect(button(page, "Save blockout")).toBeEnabled();
  await button(page, "World map").click();

  await page.setViewportSize({ width: 390, height: 844 });
  const trigger = button(page, "Export World");
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Export World to Tiled" });
  await dialog.getByLabel("Yard", { exact: true }).uncheck();
  const pending = page.waitForEvent("download");
  await button(dialog, "Export Tiled archive").click();
  const downloaded = await pending;
  const editorZip = await readFile(await downloaded.path());
  await expect(trigger).toBeFocused();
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
    await button(page, "Playtest routes").press("Enter");
    const dialog = page.getByRole("dialog", { name: "Playtest routes" });
    await dialog.getByLabel("Route name").fill("Eastbound");
    await dialog.getByLabel("Expected result").selectOption("transitions");
    await dialog.getByLabel("Transition 1").selectOption(start.id + "/gate");
    await button(dialog, "Save route").click();
    await expect(dialog.getByRole("status")).toHaveText("Playtest route saved.");
    await button(dialog, "Close").click();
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
    await button(page, "Playtest routes").click();
    const passed = await call("run_playtest_route", {
      baseRevision: saved.revision,
      routeId: route.id,
    });
    expect(passed).toMatchObject({ passed: true, sceneId: "pump-house", ticks: 20 });
    await button(dialog, "Run saved route").click();
    await expect(dialog.getByRole("status")).toHaveText(passed.message);
    await button(dialog, "Close").click();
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
    await button(page, "Playtest routes").click();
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
    await button(page, "Playtest routes").click();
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
