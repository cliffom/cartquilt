import {
  chooseEditingMode,
  editingMode,
  sceneDraftState,
  sceneSaveState,
  switchScene,
} from "./helpers/scene-controls.mjs";
import { cp, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import { saveWillowBlockoutStroke, stroke, tilePoint } from "./helpers/canvas.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { projectURL, reopenWorld, snapshot } from "./helpers/project.mjs";
import {
  previewWillowSprite,
  stageSpriteAt,
  projectSprite,
  writeActorFromAnotherClient,
} from "./helpers/sprites.mjs";

test("downloads a staged sprite when another writer deletes its scene", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page
    .locator(".world-sidebar")
    .getByRole("button", { name: "Loom Yard", exact: true })
    .click();
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Sprites");
  await projectSprite(page, "starter:courier").click();
  const shortcut =
    "Click empty canvas or use arrows and Enter to add sprites. Drag a sprite to move it. Save sprites writes the draft.";
  await expect(page.getByText(shortcut, { exact: true })).toBeHidden();
  await expect(page.getByLabel("Sprite canvas", { exact: true })).toHaveAccessibleDescription(
    shortcut,
  );
  const tile = await tilePoint(page, 3, 4);
  await stageSpriteAt(page, tile);
  await expect(
    page.getByRole("img", { name: "Sprite preview at (24, 32) px", exact: true }),
  ).toBeVisible();
  await switchScene(page, "Willow Bank");
  await chooseEditingMode(page, "Blockout");
  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  const before = await snapshot(page);
  await expect(
    await page.request.post(
      new URL("./api/project/scenes/loom-yard/actions", projectURL(page)).href,
      { data: { action: "delete", baseRevision: before.revision } },
    ),
  ).toBeOK();
  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const disk = await snapshot(page);
  expect(disk.project.scenes).toHaveLength(1);
  expect(disk.project.scenes[0].actors).toEqual(
    before.project.scenes.find(({ id }) => id === "willow-bank").actors,
  );
  const drafts = page.getByRole("region", { name: "Detached scene drafts" });
  const download = page.waitForEvent("download");
  await drafts.getByRole("button", { name: "Download Loom Yard scene draft" }).click();
  const file = await download;
  expect(JSON.parse(await readFile(await file.path(), "utf8"))).toMatchObject({
    projectId: "threadvale",
    sceneId: "loom-yard",
    stagedSprite: {
      spriteId: "starter:courier",
      point: { x: 3, y: 4 },
      actorId: expect.stringMatching(/^actor-/),
    },
  });
});

test("places a project sprite on a zoomed and scrolled scene and undoes just that actor", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const sprites = join(workspace.folder, "threadvale", "assets", "sprites");
  await mkdir(sprites, { recursive: true });
  await cp(
    fileURLToPath(new URL("../../web/static/starter/courier.png", import.meta.url)),
    join(sprites, "scout.png"),
  );
  const sceneURL = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
  const blockout = {
    profile: "top-down",
    terrain: [{ kind: "blocked", x: 1, y: 2, width: 10, height: 2 }],
  };
  const geometry = await page.request.put(`${sceneURL}blockout`, {
    data: { baseRevision: (await snapshot(page)).revision, blockout },
  });
  await expect(geometry).toBeOK();
  const layers = [
    { id: "ground", name: "Ground", tiles: [{ tile: "floor", x: 1, y: 2, width: 10, height: 2 }] },
    { id: "details", name: "Details", tiles: [{ tile: "rug", x: 2, y: 3, width: 2, height: 1 }] },
  ];
  await expect(
    await page.request.put(`${sceneURL}artwork`, {
      data: { baseRevision: (await geometry.json()).revision, layers },
    }),
  ).toBeOK();
  const readScene = async () =>
    (await snapshot(page)).project.scenes.find(({ id }) => id === "willow-bank");
  const before = await readScene();
  expect(before.actors.map(({ id }) => id)).toEqual(["courier"]);

  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  await chooseEditingMode(page, "Sprites", "keyboard");
  await expect(editingMode(page)).toHaveAccessibleName("Sprites");
  await projectSprite(page, "sprite:scout.png").click();
  const viewport = page.locator(".blockout-viewport");
  const zoom = page.getByRole("button", { name: "Zoom in" });
  await zoom.click();
  await zoom.click();
  await zoom.click();
  await viewport.evaluate((node) => node.scrollTo(180, 125));
  await expect
    .poll(() => viewport.evaluate((node) => [node.scrollLeft, node.scrollTop]))
    .toEqual([180, 125]);

  const canvas = page.getByLabel("Sprite canvas");
  const save = page.getByRole("button", { name: "Save placement" });
  const preview = viewport.locator(".scene-sprite-preview");
  const actorImage = (id) => viewport.locator(`[data-actor="${id}"]`);
  const place = async (x, y) => {
    const point = await tilePoint(page, x, y);
    await stageSpriteAt(page, point);
  };
  await place(12, 7);
  await expect(canvas).toBeFocused();
  await expect(preview).toBeVisible();
  await expect(preview).toHaveCSS("image-rendering", "pixelated");
  expect(await preview.evaluate((image) => image.decode().then(() => image.naturalWidth))).toBe(12);
  await expect(
    page.getByRole("img", { name: "Sprite preview at (96, 56) px", exact: true }),
  ).toBeVisible();
  expect(await readScene()).toEqual(before);
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  await expect(page.getByText("Sprite edits saved", { exact: true })).toHaveCount(0);
  const first = (await readScene()).actors[1];
  expect(first).toMatchObject({ sprite: "sprite:scout.png", x: 96, y: 56 });
  expect(first.id).toBeTruthy();
  expect(first.id).not.toBe(before.actors[0].id);
  await expect(actorImage(first.id)).toBeVisible();

  await canvas.press("Control+z");
  await expect(actorImage(first.id)).toHaveCount(0);
  await expect(actorImage("courier")).toBeVisible();
  expect(await readScene()).toEqual(before);
  await canvas.press("Control+Shift+z");
  await expect(actorImage(first.id)).toBeVisible();
  expect((await readScene()).actors).toEqual([...before.actors, first]);
  await canvas.press("Control+z");
  await expect(actorImage(first.id)).toHaveCount(0);

  await stageSpriteAt(page, await tilePoint(page, 13, 7));
  await expect(
    page.getByRole("img", { name: "Sprite preview at (104, 56) px", exact: true }),
  ).toBeVisible();
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const second = (await readScene()).actors[1];
  expect(second).toMatchObject({ sprite: "sprite:scout.png", x: 104, y: 56 });
  expect(second.id).toBeTruthy();
  expect(second.id).not.toBe(first.id);
  expect(second.id).not.toBe(before.actors[0].id);

  await page.setViewportSize({ width: 1024, height: 768 });
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await chooseEditingMode(page, "Sprites");
  await expect(actorImage(second.id)).toBeVisible();
  await expect(actorImage(second.id)).toHaveCSS("image-rendering", "pixelated");
  await expect(page.getByRole("button", { name: /scout.*\(104, 56\) px/i })).toBeVisible();
  expect(await readScene()).toEqual({ ...before, actors: [...before.actors, second] });
});

for (const committed of [true, false]) {
  test(`undo resolves an unconfirmed placement when the save ${committed ? "committed" : "arrives late"}`, async ({
    page,
    workspace,
  }) => {
    const { actions, preview, save } = await previewWillowSprite(page, workspace);
    const original = await snapshot(page);
    let delayed;
    await page.route(
      actions,
      async (route) => {
        delayed = route.request().postDataJSON();
        if (committed) await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    await save.click();
    await expect(page.getByRole("alert")).toContainText("Could not save placement");
    await expect(preview).toBeVisible();
    const placed = (await snapshot(page)).project.scenes[0].actors[1];
    if (committed) expect(placed.id).toBe(delayed.artwork.actorId);
    else expect(placed).toBeUndefined();

    const response = page.waitForResponse(
      (reply) =>
        reply.url() === actions && reply.request().postDataJSON()?.cancelPendingPlacement === true,
      { timeout: 5000 },
    );
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    expect((await response).ok()).toBe(true);
    await expect(page.locator(".scene-sprite-preview")).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    const undone = await snapshot(page);
    expect(undone.project).toEqual(original.project);
    const redo = page.getByRole("button", { name: "Redo", exact: true });

    if (committed) {
      await redo.click();
      await expect(page.locator(`.blockout-viewport [data-actor="${placed.id}"]`)).toBeVisible();
      expect((await snapshot(page)).project.scenes[0].actors[1]).toEqual(placed);
    } else {
      await expect(redo).toBeDisabled();
      expect(undone.revision).not.toBe(delayed.baseRevision);
      const late = await page.request.post(actions, { data: delayed });
      await expect(late).toBeOK();
      expect(await late.json()).toMatchObject({
        actorHistoryReplayed: true,
        actorHistoryCanceled: true,
      });
      expect(await snapshot(page)).toEqual(undone);
    }
  });
}

test("undo resolves a live sprite placement after its recent receipt rolls out of the scene log", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await page.route(
    actions,
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  let latest = await snapshot(page);
  const placed = latest.project.scenes[0].actors[1];
  for (let index = 0; index < 32; index++) {
    const result = await page.request.post(actions, {
      data: {
        baseRevision: latest.revision,
        action: "artwork",
        artwork: {
          op: "place-sprite",
          actorId: `actor-rollover-${index}`,
          historyWriteId: `history-rollover-${index}`,
          sprite: "starter:courier",
          area: { x: 4, y: 4, width: 1, height: 1 },
        },
      },
    });
    await expect(result).toBeOK();
    latest = await result.json();
  }
  const scene = latest.project.scenes[0];
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Redo", exact: true })).toBeEnabled();
  expect((await snapshot(page)).project.scenes[0]).toEqual({
    ...scene,
    actors: scene.actors.filter(({ id }) => id !== placed.id),
  });
});

test("settling a placement undo does not consume a later redo that also lost its response", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const canvas = page.getByLabel("Sprite canvas");
  const actors = async () => (await snapshot(page)).project.scenes[0].actors;
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const [original, first] = await actors();
  await undo.click();
  await expect(redo).toBeEnabled();
  await stageSpriteAt(page, await tilePoint(page, 3, 3));
  await expect(
    page.getByRole("img", { name: "Sprite preview at (24, 24) px", exact: true }),
  ).toBeVisible();
  await page.route(
    actions,
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  const second = (await actors())[1];
  await page.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await canvas.press("Escape");
  await page.route(
    actions.replace(/actions$/, "artwork"),
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await redo.click();
  await expect(page.getByRole("alert")).toContainText("Could not redo");
  expect(await actors()).toEqual([original, first, second]);

  await undo.click();
  await expect.poll(actors).toEqual([original, first]);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect.poll(actors).toEqual([original]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("canceling a placement that never reached Go preserves an older redo", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const [original, first] = (await snapshot(page)).project.scenes[0].actors;
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  await undo.click();
  await expect(redo).toBeEnabled();

  await stageSpriteAt(page, await tilePoint(page, 3, 3));
  await expect(
    page.getByRole("img", { name: "Sprite preview at (24, 24) px", exact: true }),
  ).toBeVisible();
  await page.route(actions, (route) => route.abort("connectionreset"), { times: 1 });
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  await undo.click();
  await expect(page.locator(".scene-sprite-preview")).toHaveCount(0);
  await expect(redo).toBeEnabled();
  expect((await snapshot(page)).project.scenes[0].actors).toEqual([original]);

  await redo.click();
  await expect(page.locator(`.blockout-viewport [data-actor="${first.id}"]`)).toBeVisible();
  expect((await snapshot(page)).project.scenes[0].actors).toEqual([original, first]);
});

test("Save placement places the actor after Go cancels its earlier write and loses the response", async ({
  page,
  workspace,
}) => {
  const { actions, preview, save } = await previewWillowSprite(page, workspace);
  const original = (await snapshot(page)).project.scenes[0];
  let firstWrite;
  await page.route(
    actions,
    async (route) => {
      firstWrite = route.request().postDataJSON();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  await page.route(
    actions,
    async (route) => {
      expect(route.request().postDataJSON()?.cancelPendingPlacement).toBe(true);
      const canceled = await route.fetch();
      await expect(canceled).toBeOK();
      expect(await canceled.json()).toMatchObject({ actorHistoryCanceled: true });
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Could not undo");
  await expect(preview).toBeVisible();
  expect((await snapshot(page)).project.scenes[0]).toEqual(original);

  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const saved = await snapshot(page);
  const placed = saved.project.scenes[0].actors[1];
  expect(placed).toMatchObject({ id: firstWrite.artwork.actorId, x: 16, y: 24 });
  expect(saved.project.scenes[0]).toEqual({ ...original, actors: [...original.actors, placed] });
  const delayed = await page.request.post(actions, { data: firstWrite });
  await expect(delayed).toBeOK();
  expect(await delayed.json()).toMatchObject({ actorHistoryCanceled: true });
  expect(await snapshot(page)).toEqual(saved);
});

test("places a retried sprite after the intervening stroke in undo history if the first write never landed", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  const original = (await snapshot(page)).project.scenes[0];
  await page.route(actions, (route) => route.abort("connectionreset"), { times: 1 });
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  await saveWillowBlockoutStroke(page);
  const afterStroke = (await snapshot(page)).project.scenes[0];
  expect(afterStroke.actors).toEqual(original.actors);

  await chooseEditingMode(page, "Sprites");
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const placed = (await snapshot(page)).project.scenes[0].actors[1];
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await undo.click();
  await expect(page.locator(`.blockout-viewport [data-actor="${placed.id}"]`)).toHaveCount(0);
  expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
  await chooseEditingMode(page, "Blockout");
  await undo.click();
  await expect(sceneDraftState(page)).toBeVisible();
});

test("discarding a rejected sprite preview clears the scene save failure", async ({
  page,
  workspace,
}) => {
  const { actions, preview, save } = await previewWillowSprite(page, workspace);
  await page.route(actions, (route) => route.fulfill({ status: 400, body: "Placement rejected" }), {
    times: 1,
  });
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Save failed · placement");
  await page.getByLabel("Sprite canvas", { exact: true }).press("Escape");
  await expect(preview).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save sprites", exact: true })).toBeDisabled();
  await expect(sceneSaveState(page)).toHaveText("Saved");
});

test("retains placement undo after dismissing and replacing an unconfirmed sprite preview", async ({
  page,
  workspace,
}) => {
  const { actions, preview, save } = await previewWillowSprite(page, workspace);
  const original = (await snapshot(page)).project.scenes[0];
  await page.route(
    actions,
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  const first = (await snapshot(page)).project.scenes[0].actors[1];
  const canvas = page.getByLabel("Sprite canvas");
  await canvas.press("Escape");
  await expect(preview).toHaveCount(0);
  await expect(page.locator(".scene-coordinates")).toHaveText("Tile -");
  const sprites = editingMode(page);
  await expect(sprites).toHaveAccessibleName("Sprites");
  await expect(sprites).toHaveAccessibleDescription("Unsaved changes");
  await expect(sceneSaveState(page)).toHaveText("Save failed · placement");
  const replacement = await tilePoint(page, 3, 3);
  await stageSpriteAt(page, replacement);
  await expect(
    page.getByRole("img", { name: "Sprite preview at (24, 24) px", exact: true }),
  ).toBeVisible();
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved");
  await page.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Sprites unsaved");
  const second = (await snapshot(page)).project.scenes[0].actors[2];
  expect(second).toMatchObject({ x: 24, y: 24 });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const actor = (id) => page.locator(`.blockout-viewport [data-actor="${id}"]`);
  await undo.click();
  await expect(actor(second.id)).toHaveCount(0);
  await expect(actor(first.id)).toBeVisible();
  await undo.click();
  await expect(actor(first.id)).toHaveCount(0);
  expect((await snapshot(page)).project.scenes[0]).toEqual(original);
});

test("recovers a saved sprite without duplicating it after the response is lost", async ({
  page,
  workspace,
}) => {
  const { actions, preview, save } = await previewWillowSprite(page, workspace);
  await page.route(
    actions,
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save placement");
  await expect(preview).toBeVisible();
  const actors = (await snapshot(page)).project.scenes[0].actors;
  expect(actors).toHaveLength(2);

  await saveWillowBlockoutStroke(page);
  const afterBlockout = await snapshot(page);
  await page.getByLabel("Blockout canvas").press("Control+z");
  await expect(sceneDraftState(page)).toBeVisible();
  await chooseEditingMode(page, "Sprites");
  await expect(preview).toBeVisible();
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Sprites saved · Blockout unsaved");
  expect(await snapshot(page)).toEqual(afterBlockout);

  await chooseEditingMode(page, "Blockout");
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  await expect(redo).toBeEnabled();
  await redo.click();
  await expect(page.getByRole("button", { name: "Save blockout" })).toBeDisabled();
  await page.getByLabel("Blockout canvas").press("Control+z");
  await expect(sceneDraftState(page)).toBeVisible();
  expect(await snapshot(page)).toEqual(afterBlockout);
  await chooseEditingMode(page, "Sprites");
  await page.getByLabel("Sprite canvas").press("Control+z");
  await expect(page.locator(`.blockout-viewport [data-actor="${actors[1].id}"]`)).toHaveCount(0);
  const undone = (await snapshot(page)).project.scenes[0];
  expect(undone).toEqual({ ...afterBlockout.project.scenes[0], actors: [actors[0]] });
});

test("a footprint added by another writer prevents undoing an unconfirmed sprite placement", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await page.route(
    actions,
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Could not save placement");
  const placed = (await snapshot(page)).project.scenes[0].actors[1];
  const footprint = { x: 2, y: 4, width: 5, height: 3 };
  await writeActorFromAnotherClient(page, actions, {
    op: "edit-actor",
    actorId: placed.id,
    position: { x: placed.x, y: placed.y },
    footprint,
  });
  const external = await snapshot(page);
  expect(external.project.scenes[0].actors[1]).toEqual({ ...placed, footprint });

  await save.click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(alert).toContainText("Could not undo.");
  await expect(alert).toContainText("Its saved record was kept.");
  await expect(page.locator(`.blockout-viewport [data-actor="${placed.id}"]`)).toBeVisible();
  expect(await snapshot(page)).toEqual(external);
});

test("reviews latest after a stale sprite save and keeps the preview available to save", async ({
  page,
  workspace,
}) => {
  const { actions, preview, save } = await previewWillowSprite(page, workspace);
  const original = await snapshot(page);
  await expect(
    await page.request.post(actions, {
      data: { baseRevision: original.revision, action: "rename", name: "River Bank" },
    }),
  ).toBeOK();
  const renamed = await snapshot(page);

  await save.click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved");
  await expect(preview).toBeVisible();
  await page.getByRole("button", { name: "Review latest" }).click();
  await expect(
    page.locator(".scene-desk").getByRole("heading", { name: "River Bank" }),
  ).toBeVisible();
  await expect(preview).toBeVisible();
  expect(await snapshot(page)).toEqual(renamed);

  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const scene = (await snapshot(page)).project.scenes[0];
  const actor = scene.actors[1];
  expect(actor).toMatchObject({ sprite: "starter:courier", x: 16, y: 24 });
  expect(scene).toEqual({
    ...renamed.project.scenes[0],
    actors: [...renamed.project.scenes[0].actors, actor],
  });
});

test("drags a newly saved sprite and its placement preview without leaving Place @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await chooseEditingMode(page, "Sprites");
  await projectSprite(page, "starter:courier").click();
  const savedActors = async () => (await snapshot(page)).project.scenes[0].actors;
  const preview = page.locator(".scene-sprite-preview");
  const dragBetween = async (x, y, toX, toY) => {
    const from = await tilePoint(page, x, y);
    const to = await tilePoint(page, toX, toY);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 4 });
  };

  const start = await tilePoint(page, 3, 3);
  await page.mouse.click(start.x, start.y);
  await button("Save sprites").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const [actor] = await savedActors();
  expect(actor).toMatchObject({ x: 24, y: 24 });
  await expect(button("Place sprite")).toHaveAttribute("aria-pressed", "true");

  await page.mouse.move(start.x + 1, start.y + 1);
  const canvas = page.getByLabel("Sprite canvas");
  await expect(canvas).toHaveCSS("cursor", "grab");
  await dragBetween(3, 3, 6, 4);
  await expect(page.locator(".scene-actor-selection")).toHaveAttribute("data-actor-id", actor.id);
  await page.mouse.up();
  await expect(preview).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Actors" })).toContainText("(48, 32) px");
  expect(await savedActors()).toEqual([actor]);
  await button("Save sprites").click();
  await expect.poll(savedActors).toEqual([{ ...actor, x: 48, y: 32 }]);

  const next = await tilePoint(page, 3, 5);
  await stageSpriteAt(page, next);
  await expect(preview).toHaveAttribute("alt", "Sprite preview at (24, 40) px");
  await button("Move").click();
  await dragBetween(3, 5, 5, 6);
  await expect(preview).toHaveAttribute("alt", "Sprite preview at (40, 48) px");
  await page.mouse.up();
  await expect(preview).toHaveAttribute("alt", "Sprite preview at (40, 48) px");
  await button("Save placement").click();
  await expect
    .poll(async () => (await savedActors()).map(({ x, y }) => [x, y]))
    .toEqual([
      [48, 32],
      [40, 48],
    ]);
});

test("erases a placement preview and a freshly saved sprite on Sluice Walk @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const preview = page.locator(".scene-sprite-preview");
  const actorRows = page.locator(".scene-inspector .scene-actor");
  const savedActors = async () => (await snapshot(page)).project.scenes[0].actors;
  await button("Open scene").click();
  await chooseEditingMode(page, "Sprites");
  const canvas = page.getByLabel("Sprite canvas");
  const point = await tilePoint(page, 3, 3);
  const place = async () => {
    await projectSprite(page, "starter:courier").click();
    await stageSpriteAt(page, point);
    await expect(preview).toBeVisible();
  };

  await place();
  await button("Eraser").click();
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await expect(preview).toHaveCount(0);
  await canvas.press("Escape");
  await page.mouse.up();
  await expect(preview).toBeVisible();
  await page.mouse.click(point.x, point.y);
  await expect(preview).toHaveCount(0);
  await expect(button("Save sprites")).toBeDisabled();
  expect(await savedActors()).toEqual([]);

  await place();
  await button("Eraser").click();
  await canvas.press("Enter");
  await expect(preview).toHaveCount(0);

  await place();
  await page.mouse.click(point.x, point.y, { button: "right" });
  await page.getByRole("menuitem", { name: "Erase", exact: true }).click();
  await expect(preview).toHaveCount(0);
  await expect(canvas).toBeFocused();

  await place();
  await canvas.press("Delete");
  await expect(preview).toHaveCount(0);

  await place();
  await button("Save placement").click();
  await expect(actorRows).toHaveCount(1);
  const [actor] = await savedActors();
  await button("Eraser").click();
  await page.mouse.click(point.x, point.y);
  await expect(actorRows).toHaveCount(0);
  expect(await savedActors()).toEqual([actor]);
  await button("Undo").click();
  await expect(actorRows).toHaveCount(1);
  await button("Redo").click();
  await button("Save sprites").click();
  await expect.poll(savedActors).toEqual([]);
});

test("Place ignores drags that start on empty canvas @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Sprites");
  await projectSprite(page, "starter:courier").click();
  const actorRows = page.getByRole("region", { name: "Actors" }).locator(".scene-actor");
  const from = await tilePoint(page, 3, 3);
  const to = await tilePoint(page, 7, 5);
  const dragFromEmpty = async (returnToStart = false) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 4 });
    if (returnToStart) await page.mouse.move(from.x, from.y, { steps: 4 });
    await page.mouse.up();
  };
  await dragFromEmpty();
  await dragFromEmpty(true);
  await expect(actorRows).toHaveCount(0);
  await page.mouse.click(to.x, to.y);
  await expect(actorRows).toHaveCount(1);
  await dragFromEmpty();
  await expect(actorRows).toHaveCount(1);
});

test("keeps Place active and saves repeated copies together @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await chooseEditingMode(page, "Sprites");
  const courier = projectSprite(page, "starter:courier");
  await courier.click();
  const actorRows = page.getByRole("region", { name: "Actors" }).locator(".scene-actor");
  const initial = await snapshot(page);
  const from = await tilePoint(page, 3, 3);
  const second = await tilePoint(page, 7, 5);
  const destination = await tilePoint(page, 4, 4);
  await page.mouse.click(from.x, from.y);
  await page.mouse.click(second.x, second.y);
  await expect(actorRows).toHaveText([/\(24, 24\) px/, /\(56, 40\) px/]);
  await expect(button("Place sprite")).toHaveAttribute("aria-pressed", "true");
  await expect(courier).toHaveAttribute("aria-pressed", "true");
  expect(await snapshot(page)).toEqual(initial);

  await button("Undo").click();
  await expect(actorRows).toHaveCount(1);
  await button("Redo").click();
  await expect(actorRows).toHaveCount(2);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(destination.x, destination.y, { steps: 4 });
  await page.mouse.up();
  await expect(actorRows).toHaveText([/\(32, 32\) px/, /\(56, 40\) px/]);
  expect(await snapshot(page)).toEqual(initial);

  const saves = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/actions"))
      saves.push(request.postDataJSON());
  });
  await button("Save sprites").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const [room] = (await snapshot(page)).project.scenes;
  expect(room.actors.map(({ x, y, sprite }) => ({ x, y, sprite }))).toEqual([
    { x: 32, y: 32, sprite: "starter:courier" },
    { x: 56, y: 40, sprite: "starter:courier" },
  ]);
  expect(new Set(room.actors.map(({ id }) => id)).size).toBe(2);
  expect(saves).toHaveLength(1);
  expect(saves[0].artwork).toMatchObject({
    op: "edit-actors",
    actorChanges: room.actors.map((actor) => ({ op: "insert", actorId: actor.id, actor })),
  });
  await expect(button("Place sprite")).toHaveAttribute("aria-pressed", "true");
  const third = await tilePoint(page, 11, 7);
  await page.mouse.click(third.x, third.y);
  await expect(actorRows).toHaveCount(3);
  const canvas = page.getByLabel("Sprite canvas");
  await canvas.press("ArrowRight");
  await canvas.press("ArrowRight");
  await canvas.press("Enter");
  await expect(actorRows).toHaveCount(4);
  expect((await snapshot(page)).project.scenes[0].actors).toEqual(room.actors);

  const parityPath = join(workspace.folder, "placement-parity");
  await cp(join(workspace.folder, "lockkeepers-crossing"), parityPath, { recursive: true });
  const binary = fileURLToPath(new URL("../../.local/cartquilt-e2e.exe", import.meta.url));
  await withMCP(binary, workspace.folder, ["-mcp"], async (callTool) => {
    const scene = await callTool("inspect_scene", { path: parityPath, sceneId: room.id });
    const cleared = await callTool("edit_scene", {
      path: parityPath,
      sceneId: room.id,
      baseRevision: scene.revision,
      action: "artwork",
      artwork: {
        op: "edit-actors",
        actorChanges: room.actors.map(({ id }) => ({ op: "remove", actorId: id })),
      },
    });
    const placed = await callTool("edit_scene", {
      path: parityPath,
      sceneId: room.id,
      baseRevision: cleared.revision,
      action: "artwork",
      artwork: { op: "edit-actors", actorChanges: saves[0].artwork.actorChanges },
    });
    expect(placed.project.scenes[0].actors).toEqual(room.actors);
  });
});
