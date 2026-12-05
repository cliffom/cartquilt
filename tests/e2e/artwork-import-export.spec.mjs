import { unzipSync } from "fflate";
import { readFile } from "node:fs/promises";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import {
  artworkLayerPixel,
  artworkTile,
  openWillowArtwork,
  starterLayerPixel,
} from "./helpers/artwork-layers.mjs";
import { saveWillowBlockoutStroke, stroke, tilePoint } from "./helpers/canvas.mjs";
import { projectURL, reopenWorld, snapshot } from "./helpers/project.mjs";
import { sceneCommands, setSceneReference } from "./helpers/scene-controls.mjs";
import { projectSprite } from "./helpers/sprites.mjs";

test("composes a layered room, reopens the bookmarked project, and exports through the promoted editor", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const bookmark = `${workspace.origin}/projects/threadvale/`;
  await expect(page).toHaveURL(bookmark);
  expect((await page.request.get(`${workspace.origin}/fixture.html`)).status()).toBe(404);
  const map = page.getByLabel("World map canvas");
  const willow = map.getByRole("button", { name: "Willow Bank", exact: true });
  const open = page.getByRole("button", { name: "Open scene", exact: true });
  await willow.click();
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const camera = await map.locator(".world-plane").getAttribute("style");
  const original = await snapshot(page);

  await open.click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await stroke(page, 2, 2, 5, 2);
  await page.mouse.up();
  await page.getByRole("button", { name: "Save blockout", exact: true }).click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  const geometry = (await snapshot(page)).project.scenes[0].blockout;
  expect(geometry.terrain).toEqual([{ kind: "blocked", x: 2, y: 2, width: 4, height: 1 }]);

  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await setSceneReference(page, "Blockout", false);
  const addLayer = page.getByRole("button", { name: "Add artwork layer", exact: true });
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  await addLayer.click();
  await artworkTile(page, "floor").click();
  await stroke(page, 2, 2, 5, 2);
  await page.mouse.up();
  await addLayer.click();
  await saveArtwork.click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  const floor = await starterLayerPixel(page, "floor");
  const rug = await starterLayerPixel(page, "rug");
  await expect.poll(() => artworkLayerPixel(page)).toEqual(floor);
  await artworkTile(page, "rug").click();
  await stroke(page, 2, 2, 5, 2);
  await page.mouse.up();
  await expect.poll(() => artworkLayerPixel(page)).toEqual(rug);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(saveArtwork).toBeDisabled();
  await expect.poll(() => artworkLayerPixel(page)).toEqual(floor);
  const decor = await tilePoint(page, 2, 2);
  await page.mouse.click(decor.x, decor.y);
  await saveArtwork.click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");

  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await projectSprite(page, "starter:courier").click();
  const sprite = await tilePoint(page, 6, 5);
  await page.mouse.click(sprite.x, sprite.y);
  await expect(
    page.getByRole("img", { name: "Sprite preview at (48, 40) px", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save placement", exact: true }).click();
  await expect(page.locator(".scene-save-state")).toHaveText("Saved");
  const saved = await snapshot(page);
  const [room] = saved.project.scenes;
  const [ground, upper] = room.tileLayers;
  expect(room.tileLayers).toHaveLength(2);
  expect(ground.tiles).toEqual([{ tile: "floor", x: 2, y: 2, width: 4, height: 1 }]);
  expect(upper.tiles).toEqual([{ tile: "rug", x: 2, y: 2, width: 1, height: 1 }]);
  expect(room.blockout).toEqual(geometry);
  expect(room.actors.slice(0, -1)).toEqual(original.project.scenes[0].actors);
  const placed = room.actors.at(-1);
  expect(placed).toMatchObject({ x: 48, y: 40, sprite: "starter:courier" });
  expect(room.actors.map(({ id }) => id).filter((id) => id === placed.id)).toHaveLength(1);
  expect(saved.project.scenes.slice(1)).toEqual(original.project.scenes.slice(1));

  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(willow).toBeFocused();
  await expect(willow).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".world-plane")).toHaveAttribute("style", camera);

  await page.goto(bookmark);
  await expect(willow).toBeVisible();
  await page.goto(`${bookmark}work%62ench.html?world`);
  await expect(page).toHaveURL(bookmark);
  await open.click();
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await setSceneReference(page, "Blockout", false);
  await expect.poll(() => artworkLayerPixel(page)).toEqual(rug);
  expect(await snapshot(page)).toEqual(saved);
  await sceneCommands(page).getByRole("button", { name: "Scene actions", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export to Tiled", exact: true }).click();
  const archive = unzipSync(await readFile(await (await downloading).path()));
  const readEntry = (path) => JSON.parse(Buffer.from(archive[path]).toString("utf8"));
  const tiled = readEntry("willow-bank.tmj");
  const property = (entry, name) => entry.properties?.find((item) => item.name === name)?.value;
  expect(property(tiled, "cartquiltRevision")).toBe(saved.revision);
  const cell = 2 * tiled.width + 2;
  const artwork = tiled.layers.filter((layer) => property(layer, "cartquiltLayerId"));
  expect(artwork.map((layer) => property(layer, "cartquiltLayerId"))).toEqual([
    ground.id,
    upper.id,
  ]);
  const assets = new Map();
  for (const { firstgid, source } of tiled.tilesets) {
    for (const asset of readEntry(source).tiles) {
      expect(archive[posix.join(posix.dirname(source), asset.image)]).toBeDefined();
      assets.set(firstgid + asset.id, property(asset, "cartquiltAssetId"));
    }
  }
  const exportedCells = ({ data }) =>
    data.flatMap((gid, index) => (gid ? [{ index, tile: assets.get(gid) }] : []));
  expect(exportedCells(artwork[0])).toEqual(
    Array.from({ length: 4 }, (_, offset) => ({ index: cell + offset, tile: "floor" })),
  );
  expect(exportedCells(artwork[1])).toEqual([{ index: cell, tile: "rug" }]);
  const actors = tiled.layers.find(({ name }) => name === "Actors").objects;
  expect(actors.map((actor) => property(actor, "cartquiltId"))).toEqual(
    room.actors.map(({ id }) => id),
  );
  expect(actors.at(-1)).toMatchObject({ x: 48, y: 40 });
  const blockout = tiled.layers.find(({ name }) => name === "Blockout").objects;
  expect(blockout).toEqual([
    expect.objectContaining({
      type: "terrain",
      name: "blocked",
      x: 16,
      y: 16,
      width: 32,
      height: 8,
    }),
  ]);
});

test("imports a tilesheet and sprite over an unsaved artwork stroke", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
  const blockout = {
    profile: "top-down",
    terrain: [{ kind: "blocked", x: 7, y: 5, width: 3, height: 2 }],
    elements: [{ id: "player-start", kind: "player-spawn", x: 1, y: 2, width: 1, height: 1 }],
  };
  const geometry = await page.request.put(`${endpoint}blockout`, {
    data: { baseRevision: (await snapshot(page)).revision, blockout },
  });
  await expect(geometry).toBeOK();
  await expect(
    await page.request.put(`${endpoint}artwork`, {
      data: {
        baseRevision: (await geometry.json()).revision,
        layers: [{ id: "ground", name: "Ground", tiles: [] }],
      },
    }),
  ).toBeOK();
  await reopenWorld(page);
  const sceneIn = ({ project }) => project.scenes.find(({ id }) => id === "willow-bank");
  const before = await snapshot(page);
  const original = sceneIn(before);
  expect(original.actors.length).toBeGreaterThan(0);
  await openWillowArtwork(page, "floor");
  await stroke(page, 2, 3, 5, 3);
  await page.mouse.up();
  const unsaved = page.getByTitle(/^Unsaved .*artwork/);
  await expect(unsaved).toBeVisible();

  const importButton = page.getByRole("button", { name: "Import PNG artwork", exact: true });
  const dialog = page.getByRole("dialog", { name: "Import PNG artwork" });
  const format = dialog.getByLabel("Import format");
  const png = dialog.getByLabel("PNG image");
  const submit = dialog.getByRole("button", { name: "Import", exact: true });
  const sheet = fileURLToPath(new URL("../fixtures/atlas/room.png", import.meta.url));
  const sprite = {
    name: "Test courier.png",
    mimeType: "image/png",
    buffer: await readFile(new URL("../../web/static/starter/courier.png", import.meta.url)),
  };
  await page.setViewportSize({ width: 1024, height: 768 });
  await importButton.press("Enter");
  await expect(format).toBeFocused();
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await format.press("Tab");
  await expect(png).toBeFocused();
  await png.press("Shift+Tab");
  await expect(format).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(importButton).toBeFocused();
  await importButton.press("Enter");
  await format.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(importButton).toBeFocused();
  await importButton.press("Enter");
  await expect(format).toHaveValue("tiles");
  await png.setInputFiles(sprite);
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("complete 8×8 tiles");
  expect(await snapshot(page)).toEqual(before);
  await png.setInputFiles(sheet);
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(importButton).toBeFocused();
  await expect(page.getByText("Imported 4 tiles.", { exact: true })).toBeVisible();
  await expect(unsaved).toBeVisible();
  const afterSheet = await snapshot(page);
  expect(afterSheet.revision).not.toBe(before.revision);
  expect(sceneIn(afterSheet)).toEqual(original);
  const tiles = afterSheet.project.artworkImports.at(-1).assets;
  expect(tiles).toHaveLength(4);
  const importedTile = tiles.find(({ name }) => name === "room (2, 1)");
  expect(importedTile).toMatchObject({ kind: "tile", width: 8, height: 8 });
  expect(importedTile.image).not.toBe(tiles[0].image);
  await expect(artworkTile(page, importedTile.id)).toHaveAccessibleName(
    `Use tile ${importedTile.name} (${importedTile.id})`,
  );

  await importButton.press("Enter");
  await format.selectOption("sprite");
  await png.setInputFiles(sprite);
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Imported 1 sprite.", { exact: true })).toBeVisible();
  await expect(unsaved).toBeVisible();
  const afterSprite = await snapshot(page);
  expect(afterSprite.revision).not.toBe(afterSheet.revision);
  expect(afterSprite.project.artworkImports).toHaveLength(
    afterSheet.project.artworkImports.length + 1,
  );
  expect(sceneIn(afterSprite)).toEqual(original);
  const [importedSprite] = afterSprite.project.artworkImports.at(-1).assets;
  expect(importedSprite).toMatchObject({ kind: "sprite", width: 12, height: 16 });

  await page.setViewportSize({ width: 1440, height: 900 });
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  const canvas = page.getByLabel("Artwork canvas");
  await canvas.press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await expect(unsaved).toBeVisible();
  await canvas.press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await artworkTile(page, importedTile.id).click();
  const swatch = artworkTile(page, importedTile.id).locator("img");
  await expect(swatch).toHaveCSS("image-rendering", "pixelated");
  await expect.poll(() => swatch.evaluate((image) => image.naturalWidth)).toBe(8);
  const paintPoint = await tilePoint(page, 4, 6);
  await page.mouse.click(paintPoint.x, paintPoint.y);
  await saveArtwork.click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");

  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  const spriteChoice = projectSprite(page, importedSprite.id);
  await expect(spriteChoice).toHaveAccessibleName("Test courier");
  await spriteChoice.click();
  const placement = await tilePoint(page, 6, 5);
  await page.mouse.click(placement.x, placement.y);
  await page.getByRole("button", { name: "Save placement", exact: true }).click();
  await expect(page.locator(".scene-save-state")).toHaveText("Saved");
  const saved = sceneIn(await snapshot(page));
  await page.reload();
  await expect(page.getByRole("button", { name: "Sprites", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const placedImage = page.locator(
    `.scene-desk .world-sprite[data-actor="${saved.actors.at(-1).id}"]`,
  );
  await expect(placedImage).toHaveAttribute(
    "src",
    new URL(
      `api/artwork-assets/sprite/${importedSprite.id.slice("sprite:".length)}`,
      projectURL(page),
    ).pathname,
  );
  expect(
    await placedImage.evaluate(async (image) => {
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }),
  ).toEqual([12, 16]);
  const reopened = sceneIn(await snapshot(page));
  expect(reopened).toEqual(saved);
  expect(reopened.tileLayers).toEqual([
    {
      ...original.tileLayers[0],
      tiles: [{ tile: importedTile.id, x: 4, y: 6, width: 1, height: 1 }],
    },
  ]);
  expect(reopened.blockout).toEqual(original.blockout);
  expect(reopened.actors.slice(0, -1)).toEqual(original.actors);
  expect(reopened.actors.at(-1)).toMatchObject({
    sprite: importedSprite.id,
    x: 48,
    y: 40,
    width: 12,
    height: 16,
  });
  expect(original.actors.map(({ id }) => id)).not.toContain(reopened.actors.at(-1).id);
});

test("imports a GBC Atlas over an unsaved stroke and reopens its placed tile and sprite", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
  const blockout = {
    profile: "top-down",
    terrain: [{ kind: "blocked", x: 7, y: 5, width: 3, height: 2 }],
    elements: [{ id: "player-start", kind: "player-spawn", x: 1, y: 2, width: 1, height: 1 }],
  };
  const geometry = await page.request.put(`${endpoint}blockout`, {
    data: { baseRevision: (await snapshot(page)).revision, blockout },
  });
  await expect(geometry).toBeOK();
  const layer = { id: "ground", name: "Ground", hidden: false, tiles: [] };
  await expect(
    await page.request.put(`${endpoint}artwork`, {
      data: { baseRevision: (await geometry.json()).revision, layers: [layer] },
    }),
  ).toBeOK();
  await reopenWorld(page);
  const before = await snapshot(page);
  const savedScene = ({ project }) => project.scenes.find(({ id }) => id === "willow-bank");
  const original = savedScene(before);
  await openWillowArtwork(page, "floor");
  await stroke(page, 2, 3, 5, 3);
  await page.mouse.up();
  const unsaved = page.getByTitle(/^Unsaved .*artwork/);
  await expect(unsaved).toBeVisible();

  const atlasPNG = new URL("../fixtures/atlas/room.png", import.meta.url);
  const atlasManifest = new URL("../fixtures/atlas/room.atlas.json", import.meta.url);
  const expectedManifest = JSON.parse(await readFile(atlasManifest, "utf8"));
  await page.setViewportSize({ width: 1024, height: 768 });
  const openImport = page.getByRole("button", { name: "Import PNG artwork", exact: true });
  await openImport.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Import PNG artwork" });
  const format = dialog.getByLabel("Import format");
  await expect(format).toBeFocused();
  await format.selectOption("gbc-atlas");
  const manifest = dialog.getByLabel("Atlas manifest");
  await expect(manifest).toHaveAttribute("required", "");
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  const png = dialog.getByLabel("PNG image");
  await png.setInputFiles({
    name: "mismatch.png",
    mimeType: "image/png",
    buffer: await readFile(atlasPNG),
  });
  await manifest.setInputFiles(fileURLToPath(atlasManifest));
  const submit = dialog.getByRole("button", { name: "Import", exact: true });
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText(
    "the PNG filename must match the atlas manifest",
  );
  expect(await snapshot(page)).toEqual(before);
  await png.setInputFiles(fileURLToPath(atlasPNG));
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(openImport).toBeFocused();
  await expect(page.getByText("Imported 2 tiles and 1 sprite.", { exact: true })).toBeVisible();
  const imported = await snapshot(page);
  expect(imported.revision).not.toBe(before.revision);
  expect(savedScene(imported)).toEqual(original);
  expect(imported.project.artworkImports).toHaveLength(
    (before.project.artworkImports?.length ?? 0) + 1,
  );
  const pack = imported.project.artworkImports.at(-1);
  expect(pack.gbcAtlas).toEqual(expectedManifest);
  const tile = pack.assets.find(
    ({ region, name }) => region === "checker_floor" && name === "checker floor (1, 1)",
  );
  const sprite = pack.assets.find(({ region }) => region === "courier_frame");
  expect(tile).toMatchObject({ kind: "tile", width: 8, height: 8 });
  expect(sprite).toMatchObject({ kind: "sprite", width: 8, height: 16 });

  await page.setViewportSize({ width: 1440, height: 900 });
  const canvas = page.getByLabel("Artwork canvas");
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  await expect(unsaved).toBeVisible();
  await canvas.press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await expect(unsaved).toBeVisible();
  await canvas.press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await artworkTile(page, tile.id).click();
  const paint = await tilePoint(page, 4, 6);
  await page.mouse.click(paint.x, paint.y);
  await saveArtwork.click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");

  const sprites = page.getByRole("button", { name: "Sprites", exact: true });
  await sprites.click();
  await projectSprite(page, sprite.id).click();
  // Keep fit zoom from changing while the sprite toolbar and viewport settle.
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const spriteCanvas = page.getByLabel("Sprite canvas");
  const position = await spriteCanvas.evaluate((node) => {
    const plane = node.parentElement;
    const view = plane.parentElement;
    const tileSize = plane.offsetWidth / 20;
    return { x: 6.5 * tileSize - view.scrollLeft, y: 5.5 * tileSize - view.scrollTop };
  });
  await spriteCanvas.click({ position });
  await expect(
    page.getByRole("img", { name: "Sprite preview at (48, 40) px", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save placement", exact: true }).click();
  await expect(page.locator(".scene-save-state")).toHaveText("Saved");
  const saved = savedScene(await snapshot(page));

  await reopenWorld(page);
  await openWillowArtwork(page, tile.id);
  await sprites.click();
  await projectSprite(page, sprite.id).click();
  const reloaded = await snapshot(page);
  const reopened = savedScene(reloaded);
  const placed = reopened.actors.at(-1);
  expect(reopened).toEqual(saved);
  expect(reopened.tileLayers).toEqual([
    { ...original.tileLayers[0], tiles: [{ tile: tile.id, x: 4, y: 6, width: 1, height: 1 }] },
  ]);
  expect(reopened.blockout).toEqual(original.blockout);
  expect(reopened.actors.slice(0, -1)).toEqual(original.actors);
  expect(placed).toMatchObject({ sprite: sprite.id, x: 48, y: 40, width: 8, height: 16 });
  expect(reloaded.project.artworkImports.at(-1)).toEqual(pack);
  await page
    .locator(`.scene-desk .world-sprite[data-actor="${placed.id}"]`)
    .evaluate((image) => image.decode());
});

for (const failedStatusCheck of [false, true]) {
  test(`recovers a committed import without reuploading${failedStatusCheck ? " after a failed status check" : ""}`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    const projectUrl = new URL("./api/project", projectURL(page)).href;
    const endpoint = new URL("./api/artwork-assets/import", projectURL(page)).href;
    const artworkUrl = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
    const before = await snapshot(page);
    await expect(
      await page.request.put(artworkUrl, {
        data: {
          baseRevision: before.revision,
          layers: [{ id: "ground", name: "Ground", tiles: [] }],
        },
      }),
    ).toBeOK();
    await reopenWorld(page);
    await openWillowArtwork(page, "floor");
    await stroke(page, 2, 3, 5, 3);
    await page.mouse.up();
    const unsaved = page.getByTitle(/^Unsaved .*artwork/);
    await expect(unsaved).toBeVisible();

    const sheet = fileURLToPath(new URL("../fixtures/atlas/room.png", import.meta.url));
    let releaseUpload;
    const pendingUpload = new Promise((resolve) => {
      releaseUpload = resolve;
    });
    let uploads = 0;
    let assetId;
    page.on("request", (request) => {
      if (request.url() === endpoint && request.method() === "POST") uploads++;
    });
    await page.route(
      endpoint,
      async (route) => {
        await pendingUpload;
        const request = route.request();
        // Chromium's intercepted multipart body can omit file bytes. Keep the submitted
        // fields and use the same fixture for the real Go write before dropping the response.
        const data = await new Response(request.postDataBuffer(), {
          headers: { "Content-Type": request.headers()["content-type"] },
        }).formData();
        const png = await readFile(sheet);
        const saved = await page.request.post(endpoint, {
          multipart: {
            baseRevision: data.get("baseRevision"),
            importId: data.get("importId"),
            kind: data.get("kind"),
            png: { name: "room.png", mimeType: "image/png", buffer: png },
          },
        });
        expect(saved.status(), await saved.text()).toBe(201);
        const result = await saved.json();
        assetId = result.project.artworkImports.at(-1).assets[0].id;
        const second = await page.request.post(endpoint, {
          multipart: {
            baseRevision: result.revision,
            kind: "tiles",
            png: { name: "Other sheet.png", mimeType: "image/png", buffer: png },
          },
        });
        expect(second.status()).toBe(201);
        if (failedStatusCheck) {
          await page.route(projectUrl, (check) => check.fulfill({ status: 503 }), { times: 1 });
        }
        await route.abort();
      },
      { times: 1 },
    );

    await page.getByRole("button", { name: "Import PNG artwork", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Import PNG artwork" });
    const submit = dialog.getByRole("button", { name: "Import", exact: true });
    await dialog.getByLabel("PNG image").setInputFiles(sheet);
    await submit.click();
    try {
      await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeVisible();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(
        page.locator("dialog").filter({ has: page.locator("#scene-import-title") }),
      ).not.toHaveAttribute("open", "");
    } finally {
      releaseUpload();
    }
    // A failed request keeps its form for retry. Success unmounts it even while suspended.
    const importTitle = page.locator("#scene-import-title");
    if (failedStatusCheck)
      await expect(page.locator("dialog [role=alert]")).toContainText("Try again");
    else await expect(importTitle).toHaveCount(0);
    await expect(page.getByRole("button", { name: "World map", exact: true })).toBeEnabled({
      enabled: !failedStatusCheck,
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    if (failedStatusCheck) {
      await expect(dialog.getByRole("alert")).toContainText("Try again to check its status");
      await submit.click();
    }
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Imported 4 tiles.", { exact: true })).toBeVisible();
    expect(uploads).toBe(1);
    await expect(artworkTile(page, assetId)).toHaveAccessibleName(
      `Use tile room (1, 1) (${assetId})`,
    );
    const after = await snapshot(page);
    expect(after.project.artworkImports).toHaveLength(
      (before.project.artworkImports?.length ?? 0) + 2,
    );
    await expect(unsaved).toBeVisible();
    const canvas = page.getByLabel("Artwork canvas");
    const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
    await canvas.press("Control+z");
    await expect(saveArtwork).toBeDisabled();
    await canvas.press("Control+Shift+z");
    await expect(unsaved).toBeVisible();
    const writing = page.waitForRequest(
      (request) => request.url() === artworkUrl && request.method() === "PUT",
    );
    await saveArtwork.click();
    expect((await writing).postDataJSON().baseRevision).toBe(after.revision);
    await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  });
}

test("retries a stale PNG import after another tab saves and preserves the artwork stroke", async ({
  page,
  context,
  workspace,
}) => {
  await openWorld(page, workspace);
  const artworkUrl = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
  const importUrl = new URL("./api/artwork-assets/import", projectURL(page)).href;
  const layer = { id: "ground", name: "Ground", tiles: [] };
  await expect(
    await page.request.put(artworkUrl, {
      data: { baseRevision: (await snapshot(page)).revision, layers: [layer] },
    }),
  ).toBeOK();
  await reopenWorld(page);
  const before = await snapshot(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await openWillowArtwork(page, "floor");
  await stroke(page, 2, 3, 5, 3);
  await page.mouse.up();
  const unsaved = page.getByTitle(/^Unsaved .*artwork/);
  await expect(unsaved).toBeVisible();

  await other.getByRole("button", { name: "Open scene", exact: true }).click();
  await saveWillowBlockoutStroke(other);
  const external = await snapshot(other);
  expect(external.revision).not.toBe(before.revision);
  expect(external.project.scenes[0].blockout).not.toEqual(before.project.scenes[0].blockout);

  await page.getByRole("button", { name: "Import PNG artwork", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Import PNG artwork" });
  const submit = dialog.getByRole("button", { name: "Import", exact: true });
  await dialog
    .getByLabel("PNG image")
    .setInputFiles(fileURLToPath(new URL("../fixtures/atlas/room.png", import.meta.url)));
  const rejected = page.waitForResponse((response) => response.url() === importUrl);
  await submit.click();
  expect((await rejected).status()).toBe(409);
  await expect(dialog.getByRole("alert")).toContainText("The project changed on disk");
  expect(await snapshot(page)).toEqual(external);

  const retried = page.waitForResponse((response) => response.url() === importUrl);
  await submit.click();
  const response = await retried;
  expect(response.status()).toBe(201);
  const committed = await response.json();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Imported 4 tiles.", { exact: true })).toBeVisible();
  expect(committed.project.artworkImports).toHaveLength(
    (external.project.artworkImports?.length ?? 0) + 1,
  );
  expect(committed.project.scenes).toEqual(external.project.scenes);
  const [tile] = committed.project.artworkImports.at(-1).assets;
  await artworkTile(page, tile.id).click();
  await expect(unsaved).toBeVisible();

  const canvas = page.getByLabel("Artwork canvas");
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  await canvas.press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await expect(unsaved).toBeVisible();
  const writing = page.waitForRequest(
    (request) => request.url() === artworkUrl && request.method() === "PUT",
  );
  await saveArtwork.click();
  expect((await writing).postDataJSON().baseRevision).toBe(committed.revision);
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  expect((await snapshot(page)).project.scenes[0]).toEqual({
    ...external.project.scenes[0],
    tileLayers: [
      {
        ...external.project.scenes[0].tileLayers[0],
        tiles: [{ tile: "floor", x: 2, y: 3, width: 4, height: 1 }],
      },
    ],
  });
});

test("exports the last saved workbench scene to a Tiled ZIP and keeps the current draft", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const sceneId = "willow-bank";
  const endpoint = new URL(`./api/project/scenes/${sceneId}/`, projectURL(page)).href;
  const blockout = {
    profile: "top-down",
    terrain: [{ kind: "blocked", x: 7, y: 5, width: 3, height: 2 }],
    elements: [{ id: "player-start", kind: "player-spawn", x: 1, y: 2, width: 1, height: 1 }],
  };
  await expect(
    await page.request.put(`${endpoint}blockout`, {
      data: { baseRevision: (await snapshot(page)).revision, blockout },
    }),
  ).toBeOK();
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const artwork = page.getByRole("button", { name: "Artwork", exact: true });
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  async function clickTile(x, y) {
    const point = await tilePoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  }
  await artwork.click();
  await page.getByRole("button", { name: "Add artwork layer", exact: true }).click();
  await artworkTile(page, "floor").click();
  await clickTile(2, 3);
  await saveArtwork.click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");

  await page.getByRole("button", { name: "Sprites", exact: true }).click();
  await projectSprite(page, "starter:courier").click();
  await clickTile(6, 5);
  await page.getByRole("button", { name: "Save placement", exact: true }).click();
  await expect(page.locator(".scene-save-state")).toHaveText("Saved");
  const saved = await snapshot(page);
  const scene = saved.project.scenes.find(({ id }) => id === sceneId);
  const [layer] = scene.tileLayers;
  const actor = scene.actors.find(({ sprite }) => sprite === "starter:courier");
  expect(layer.tiles).toEqual([{ tile: "floor", x: 2, y: 3, width: 1, height: 1 }]);
  expect(actor).toMatchObject({ x: 48, y: 40, width: 12, height: 16 });

  await artwork.click();
  await artworkTile(page, "rug").click();
  await clickTile(4, 3);
  const unsaved = page.getByTitle(/^Unsaved .*artwork/);
  await expect(unsaved).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 768 });
  await sceneCommands(page).getByRole("button", { name: "Scene actions", exact: true }).click();
  const exportButton = page.getByRole("button", { name: "Export to Tiled", exact: true });
  await expect(exportButton).toHaveAccessibleDescription("Exports the last saved scene");
  await expect(exportButton).toBeVisible();
  expect(
    await exportButton.evaluate((button) => {
      const { right, left } = button.getBoundingClientRect();
      const pane = button.closest(".scene-desk").getBoundingClientRect();
      return left >= pane.left && right <= pane.right;
    }),
  ).toBe(true);

  const sceneURL = page.url();
  await page.route(
    `${endpoint}tiled`,
    (route) => route.fulfill({ status: 503, body: "Export temporarily unavailable." }),
    { times: 1 },
  );
  await exportButton.press("Enter");
  await expect(page.getByRole("alert")).toHaveText(
    "Could not export to Tiled. Export temporarily unavailable.",
  );
  await expect(exportButton).toBeFocused();
  await expect(unsaved).toBeVisible();
  await expect(page).toHaveURL(sceneURL);

  const downloading = page.waitForEvent("download");
  await exportButton.press("Enter");
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("willow-bank-tiled.zip");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(exportButton).toBeHidden();
  await expect(sceneCommands(page).getByRole("button", { name: "Scene actions" })).toBeFocused();
  const archive = unzipSync(await readFile(await download.path()));
  const readEntry = (path) => {
    expect(archive[path], `${path} should exist in the export`).toBeDefined();
    return Buffer.from(archive[path]);
  };
  const readJSON = (path) => JSON.parse(readEntry(path).toString("utf8"));
  const checkImage = (path) => {
    expect(readEntry(path).subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  };
  const property = (record, name) => record.properties?.find((item) => item.name === name)?.value;
  const map = readJSON("willow-bank.tmj");
  expect(map).toMatchObject({ type: "map", width: 20, height: 14, tilewidth: 8, tileheight: 8 });
  expect(property(map, "cartquiltSceneId")).toBe(sceneId);
  expect(property(map, "cartquiltRevision")).toBe(saved.revision);
  const assetsByGid = new Map();
  expect(map.tilesets).toHaveLength(1);
  for (const { firstgid, source } of map.tilesets) {
    const tileset = readJSON(source);
    expect(tileset.type).toBe("tileset");
    for (const asset of tileset.tiles) {
      checkImage(posix.join(posix.dirname(source), asset.image));
      assetsByGid.set(firstgid + asset.id, property(asset, "cartquiltAssetId"));
    }
  }
  for (const layer of map.layers.filter(({ type }) => type === "imagelayer"))
    checkImage(layer.image);

  const painted = map.layers.find((item) => property(item, "cartquiltLayerId") === layer.id);
  expect(painted).toMatchObject({ name: "Artwork", type: "tilelayer", width: 20, height: 14 });
  expect(assetsByGid.get(painted.data[3 * map.width + 2])).toBe("floor");
  expect(painted.data.filter(Boolean)).toHaveLength(1);
  expect(painted.data[3 * map.width + 4]).toBe(0);
  const geometry = map.layers.find(({ name }) => name === "Blockout");
  expect(geometry.objects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: "terrain",
        name: "blocked",
        x: 56,
        y: 40,
        width: 24,
        height: 16,
      }),
      expect.objectContaining({ type: "blockout", x: 8, y: 16, width: 8, height: 8 }),
    ]),
  );
  expect(
    property(
      geometry.objects.find(({ type }) => type === "blockout"),
      "cartquiltId",
    ),
  ).toBe("player-start");
  const actors = map.layers.find(({ name }) => name === "Actors");
  const exportedActor = actors.objects.find((item) => property(item, "cartquiltId") === actor.id);
  expect(exportedActor).toMatchObject({ type: "actor", x: 48, y: 40, width: 12, height: 16 });
  expect(assetsByGid.get(exportedActor.gid)).toBe("starter:courier");
  expect(actors.objects.map((item) => property(item, "cartquiltId"))).toEqual(
    scene.actors.map(({ id }) => id),
  );

  await expect(page).toHaveURL(sceneURL);
  await expect(unsaved).toBeVisible();
  expect(await snapshot(page)).toEqual(saved);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(saveArtwork).toBeDisabled();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(unsaved).toBeVisible();
  await saveArtwork.click();
  await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
  const updated = (await snapshot(page)).project.scenes.find(({ id }) => id === sceneId);
  expect(updated.tileLayers).toEqual([
    { ...layer, tiles: [...layer.tiles, { tile: "rug", x: 4, y: 3, width: 1, height: 1 }] },
  ]);
});
