import { historyButton } from "./helpers/history.mjs";
import { choiceMenu, chooseWorkbenchOption, sceneSaveState } from "./helpers/scene-controls.mjs";
import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import {
  activeArtworkLayer,
  artworkLayerMenu,
  artworkLayerRow,
  artworkTile,
  openWillowArtwork,
  seedArtworkLayerControls,
  selectArtworkLayer,
} from "./helpers/artwork-layers.mjs";
import { stroke } from "./helpers/canvas.mjs";
import { confirmAction } from "./helpers/dialogs.mjs";
import { projectURL, reopenWorld, snapshot } from "./helpers/project.mjs";

test("saves undo of a deleted layer with a missing PNG without accepting new missing cells", async ({
  page,
  workspace,
}) => {
  const ground = {
    id: "ground",
    name: "Ground",
    tiles: [{ tile: "wall", x: 2, y: 2, width: 1, height: 1 }],
  };
  const missingCell = { tile: "tile:missing.png", x: 2, y: 2, width: 1, height: 1 };
  const decor = { id: "decor", name: "Decor", hidden: true, tiles: [missingCell] };
  // Older projects can retain a tile reference after its PNG disappears.
  const starting = await seedArtworkLayerControls(page, workspace, [ground, decor]);
  const original = starting.project.scenes[0];
  const pick = activeArtworkLayer(page);
  const saveArtwork = page.getByRole("button", { name: "Save artwork", exact: true });
  const savedStatus = sceneSaveState(page);

  await selectArtworkLayer(page, decor.id);
  await artworkLayerMenu(page, decor.id).press("Enter");
  await artworkLayerRow(page, decor.id)
    .getByRole("button", { name: "Delete layer", exact: true })
    .click();
  await confirmAction(page, "Delete layer");
  await saveArtwork.click();
  await expect(savedStatus).toHaveText("Saved");
  const deleted = await snapshot(page);
  expect(deleted.project.scenes[0]).toEqual({ ...original, tileLayers: [ground] });

  // The deleted layer only authorizes the saved cell, even if a request expands its region.
  const rejected = await page.request.put(
    new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href,
    {
      data: {
        baseRevision: deleted.revision,
        advanceRevision: true,
        layers: [ground, { ...decor, tiles: [{ ...missingCell, width: 2 }] }],
      },
    },
  );
  expect(rejected.status()).toBe(400);
  expect(await rejected.text()).toContain("the artwork file is unavailable");
  expect(await snapshot(page)).toEqual(deleted);

  await historyButton(page, "Undo").click();
  await expect(pick).toHaveAttribute("data-layer-id", decor.id);
  await expect(artworkLayerRow(page, decor.id)).toHaveAttribute("data-hidden", "true");
  await saveArtwork.click();
  await expect(savedStatus).toHaveText("Saved");
  await reopenWorld(page);
  await openWillowArtwork(page, "wall");
  await expect(artworkLayerRow(page, decor.id)).toHaveAttribute("data-hidden", "true");
  expect((await snapshot(page)).project.scenes).toEqual(starting.project.scenes);
});

test("rejects new cells for a removed tile and retains the existing references", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const tiles = join(workspace.folder, "threadvale", "assets", "tiles");
  await mkdir(tiles, { recursive: true });
  const path = join(tiles, "mosaic.png");
  await cp(fileURLToPath(new URL("../../web/static/starter/floor.png", import.meta.url)), path);

  const endpoint = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
  const oldTile = { tile: "tile:mosaic.png", x: 2, y: 3, width: 1, height: 1 };
  const layer = { id: "ground", name: "Ground", tiles: [oldTile] };
  await expect(
    await page.request.put(endpoint, {
      data: { baseRevision: (await snapshot(page)).revision, layers: [layer] },
    }),
  ).toBeOK();
  const before = await snapshot(page);
  await reopenWorld(page);
  await openWillowArtwork(page, oldTile.tile);
  await rm(path);

  await stroke(page, 3, 3, 5, 3);
  await page.mouse.up();
  const saveArtwork = page.getByRole("button", { name: "Save artwork" });
  await saveArtwork.click();
  await expect(page.getByRole("alert")).toContainText("the artwork file is unavailable");
  await expect(page.getByTitle(/unsaved .*Artwork/)).toBeVisible();
  await expect(saveArtwork).toBeEnabled();
  expect(await snapshot(page)).toEqual(before);

  await page.getByLabel("Artwork canvas").press("Control+z");
  await expect(saveArtwork).toBeDisabled();
  await artworkTile(page, "wall").click();
  await stroke(page, 3, 3, 5, 3);
  await page.mouse.up();
  await saveArtwork.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect((await snapshot(page)).project.scenes[0].tileLayers).toEqual([
    { ...layer, tiles: [oldTile, { tile: "wall", x: 3, y: 3, width: 3, height: 1 }] },
  ]);
});

for (const originalArrivesFirst of [false, true]) {
  test(`saves corrected artwork after a rejected retry when the delayed write ${originalArrivesFirst ? "wins the race" : "arrives after the save"}`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    const tiles = join(workspace.folder, "threadvale", "assets", "tiles");
    await mkdir(tiles, { recursive: true });
    const path = join(tiles, "mosaic.png");
    const source = fileURLToPath(new URL("../../web/static/starter/floor.png", import.meta.url));
    await cp(source, path);

    const endpoint = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
    const layer = { id: "ground", name: "Ground", tiles: [] };
    await expect(
      await page.request.put(endpoint, {
        data: { baseRevision: (await snapshot(page)).revision, layers: [layer] },
      }),
    ).toBeOK();
    const before = await snapshot(page);
    await reopenWorld(page);
    await openWillowArtwork(page, "tile:mosaic.png");
    await stroke(page, 3, 3, 5, 3);
    await page.mouse.up();

    let delayed;
    await page.route(
      endpoint,
      async (route) => {
        delayed = route.request().postDataJSON();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    const saveArtwork = page.getByRole("button", { name: "Save artwork" });
    await saveArtwork.click();
    await expect(page.getByRole("alert")).toContainText("Could not save artwork");
    expect(delayed.baseRevision).toBe(before.revision);
    expect(await snapshot(page)).toEqual(before);

    await rm(path);
    await page.getByLabel("Artwork canvas").press("Control+z");
    await expect(page.getByText("Save outcome unconfirmed")).toBeVisible();
    await artworkTile(page, "wall").click();
    await stroke(page, 3, 3, 5, 3);
    await page.mouse.up();

    if (originalArrivesFirst) {
      await page.route(endpoint, async (route) => {
        const submission = route.request().postDataJSON();
        if (submission.layers[0].tiles[0].tile !== "wall") {
          await route.fallback();
          return;
        }
        // The old request becomes valid again and wins before the corrected request arrives.
        await cp(source, path);
        await expect(await page.request.put(endpoint, { data: delayed })).toBeOK();
        await route.abort("connectionreset");
      });
    }

    const rejected = page.waitForResponse(
      (response) => response.url() === endpoint && response.status() === 400,
    );
    await saveArtwork.click();
    expect(await (await rejected).text()).toContain("the artwork file is unavailable");
    if (originalArrivesFirst) {
      await expect(page.getByRole("alert")).toContainText("Could not save artwork");
      expect((await snapshot(page)).project.scenes[0].tileLayers).toEqual([
        { ...layer, tiles: [{ tile: "tile:mosaic.png", x: 3, y: 3, width: 3, height: 1 }] },
      ]);
      await page.unroute(endpoint);
      await saveArtwork.click();
    }
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const saved = await snapshot(page);
    expect(saved.revision).not.toBe(before.revision);
    expect(saved.project.scenes[0].tileLayers).toEqual([
      { ...layer, tiles: [{ tile: "wall", x: 3, y: 3, width: 3, height: 1 }] },
    ]);

    if (!originalArrivesFirst) await cp(source, path);
    const late = await page.request.put(endpoint, { data: delayed });
    expect(late.status()).toBe(409);
    expect(late.headers()["cartquilt-conflict"]).toBe("stale-revision");
    expect(await snapshot(page)).toEqual(saved);
  });
}

test("shows saved and draft artwork separately after a conflict without writing either", async ({
  page,
  context,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
  const layer = { id: "ground", name: "Ground", tiles: [] };
  await expect(
    await page.request.put(endpoint, {
      data: { baseRevision: (await snapshot(page)).revision, layers: [layer] },
    }),
  ).toBeOK();
  await reopenWorld(page);
  const other = await context.newPage();
  await other.goto(page.url());

  await openWillowArtwork(page, "floor");
  await stroke(page, 2, 3, 4, 3);
  await page.mouse.up();
  await openWillowArtwork(other, "wall");
  await stroke(other, 6, 3, 8, 3);
  await other.mouse.up();
  await other.getByRole("button", { name: "Save artwork" }).click();
  await expect(sceneSaveState(other)).toHaveText("Saved");
  const external = await snapshot(other);

  const saveArtwork = page.getByRole("button", { name: "Save artwork" });
  await saveArtwork.click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved this artwork.");
  const compare = page
    .locator(".scene-comparison > summary")
    .filter({ hasText: "Review latest artwork" });
  await compare.focus();
  await expect(compare).toBeFocused();
  await compare.press("Enter");
  const latest = page.locator("figure").filter({ hasText: "Latest saved artwork" });
  const draft = page.locator("figure").filter({ hasText: "Your artwork draft" });
  await expect(latest.locator("[data-tile=wall]")).toHaveAttribute("style", /left: 30%/);
  await expect(draft.locator("[data-tile=floor]")).toHaveAttribute("style", /left: 10%/);
  await expect(latest.locator("[data-tile=floor]")).toHaveCount(0);
  await expect(draft.locator("[data-tile=wall]")).toHaveCount(0);
  await expect(latest.getByRole("listitem")).toHaveText("Ground");
  await expect(draft.getByRole("listitem")).toHaveText("Ground");
  await expect(page.getByTitle(/unsaved .*Artwork/)).toBeVisible();
  expect(await snapshot(page)).toEqual(external);
});

test("isolates a conflicted lower artwork layer in both previews under an opaque upper layer", async ({
  page,
  context,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
  const layer = { id: "ground", name: "Ground", tiles: [] };
  const cover = {
    id: "cover",
    name: "Cover",
    tiles: [{ tile: "floor", x: 2, y: 3, width: 3, height: 1 }],
  };
  await expect(
    await page.request.put(endpoint, {
      data: { baseRevision: (await snapshot(page)).revision, layers: [layer, cover] },
    }),
  ).toBeOK();
  const opaque = await page.evaluate(async () => {
    const tile = new Image();
    tile.src = "/starter/floor.png";
    await tile.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(tile, 0, 0);
    return ctx
      .getImageData(0, 0, 8, 8)
      .data.every((value, index) => index % 4 !== 3 || value === 255);
  });
  expect(opaque).toBe(true);

  await reopenWorld(page);
  const other = await context.newPage();
  await other.goto(page.url());
  for (const [tab, tile] of [
    [page, "rug"],
    [other, "wall"],
  ]) {
    await openWillowArtwork(tab, tile);
    await selectArtworkLayer(tab, "ground");
    await stroke(tab, 2, 3, 4, 3);
    await tab.mouse.up();
  }
  await other.getByRole("button", { name: "Save artwork" }).click();
  await expect(sceneSaveState(other)).toHaveText("Saved");
  const external = await snapshot(other);

  await page.getByRole("button", { name: "Save artwork" }).click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved this artwork.");
  await page
    .locator(".scene-comparison > summary")
    .filter({ hasText: "Review latest artwork" })
    .press("Enter");
  const latest = page.locator("figure").filter({ hasText: "Latest saved artwork" });
  const draft = page.locator("figure").filter({ hasText: "Your artwork draft" });
  const selector = page.getByRole("button", { name: "Compare artwork layer" });
  await expect(selector).toHaveAttribute("data-choice-value", "");
  await expect(latest.locator("[data-tile=floor]")).toBeVisible();
  await expect(draft.locator("[data-tile=floor]")).toBeVisible();

  await chooseWorkbenchOption(selector, "ground");
  await expect(latest.locator("[data-tile=floor]")).toHaveCount(0);
  await expect(draft.locator("[data-tile=floor]")).toHaveCount(0);
  await expect(latest.locator("[data-tile=wall]")).toBeVisible();
  await expect(draft.locator("[data-tile=rug]")).toBeVisible();
  await expect(latest.getByRole("listitem")).toHaveText("Ground");
  await expect(draft.getByRole("listitem")).toHaveText("Ground");

  await chooseWorkbenchOption(selector, "cover");
  await expect(latest.locator("[data-tile=floor]")).toBeVisible();
  await expect(draft.locator("[data-tile=floor]")).toBeVisible();
  await expect(latest.locator("[data-tile=wall]")).toHaveCount(0);
  await expect(draft.locator("[data-tile=rug]")).toHaveCount(0);
  await expect(page.getByTitle(/unsaved .*Artwork/)).toBeVisible();
  expect(await snapshot(page)).toEqual(external);
});

test("keeps artwork comparison inside the scene pane at 1024 px with duplicate layer names", async ({
  page,
  context,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const endpoint = new URL("./api/project/scenes/willow-bank/artwork", projectURL(page)).href;
  const ground = "layer-2b159fc9-65a4-45f4-bbe7-9a59daa03d6b";
  const upper = "layer-2d80daca-5912-4df2-babf-d3c6778cd733";
  const layers = [ground, upper].map((id) => ({ id, name: "Artwork", tiles: [] }));
  await expect(
    await page.request.put(endpoint, {
      data: { baseRevision: (await snapshot(page)).revision, layers },
    }),
  ).toBeOK();

  await reopenWorld(page);
  const other = await context.newPage();
  await other.goto(page.url());
  for (const [tab, tile] of [
    [page, "rug"],
    [other, "wall"],
  ]) {
    await openWillowArtwork(tab, tile);
    await selectArtworkLayer(tab, ground);
    await stroke(tab, 2, 3, 4, 3);
    await tab.mouse.up();
  }
  await other.getByRole("button", { name: "Save artwork" }).click();
  await expect(sceneSaveState(other)).toHaveText("Saved");
  const external = await snapshot(other);
  await page.getByRole("button", { name: "Save artwork" }).click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved this artwork.");

  await page.setViewportSize({ width: 1024, height: 768 });
  await page
    .locator(".scene-comparison > summary")
    .filter({ hasText: "Review latest artwork" })
    .press("Enter");
  const selector = page.getByRole("button", { name: "Compare artwork layer" });
  await selector.click();
  const layerMenu = await choiceMenu(selector);
  await expect(
    layerMenu.getByRole("menuitemradio", { name: `Artwork (${ground})`, exact: true }),
  ).toHaveCount(1);
  await expect(
    layerMenu.getByRole("menuitemradio", { name: `Artwork (${upper})`, exact: true }),
  ).toHaveCount(1);
  await layerMenu.getByRole("menuitemradio", { name: `Artwork (${ground})`, exact: true }).click();
  await expect(
    page.locator("figure").filter({ hasText: "Latest saved artwork" }).locator("[data-tile=wall]"),
  ).toBeVisible();
  await expect(
    page.locator("figure").filter({ hasText: "Your artwork draft" }).locator("[data-tile=rug]"),
  ).toBeVisible();

  const bounds = await page.locator(".world-center").evaluate((pane) => {
    const { left, right } = pane.getBoundingClientRect();
    return [
      ...pane.querySelectorAll(
        ".scene-comparison, .scene-comparison-controls, .scene-comparison-controls button[aria-haspopup=menu], .scene-comparison figure",
      ),
    ].map((node) => {
      const rect = node.getBoundingClientRect();
      return {
        node: node.id || node.className || node.tagName,
        fits: rect.left >= left && rect.right <= right,
      };
    });
  });
  expect(bounds).toHaveLength(5);
  for (const { node, fits } of bounds)
    expect(fits, `${node} should fit inside the scene pane`).toBe(true);
  expect(await snapshot(page)).toEqual(external);
});
