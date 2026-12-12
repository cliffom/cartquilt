import { tilePoint } from "./helpers/canvas.mjs";
import {
  chooseEditingMode,
  editingMode,
  sceneDraftState,
  sceneSaveState,
} from "./helpers/scene-controls.mjs";
import { expect, test } from "./fixtures.mjs";
import { saveWillowBlockoutStroke, stroke } from "./helpers/canvas.mjs";
import { save } from "./helpers/dialogs.mjs";
import { snapshot } from "./helpers/project.mjs";
import {
  previewWillowSprite,
  stageSpriteAt,
  writeActorFromAnotherClient,
} from "./helpers/sprites.mjs";

for (const direction of ["undo", "redo"]) {
  test(`recovers sprite ${direction} after Go commits and the response is lost`, async ({
    page,
    workspace,
  }) => {
    const { actions, save } = await previewWillowSprite(page, workspace);
    const initial = (await snapshot(page)).project.scenes[0];
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const placed = (await snapshot(page)).project.scenes[0].actors[1];
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    const actor = page.locator(`.blockout-viewport [data-actor="${placed.id}"]`);
    const isUndo = direction === "undo";
    if (!isUndo) {
      await undo.click();
      await expect(redo).toBeEnabled();
    }
    const endpoint = isUndo ? actions : actions.replace(/actions$/, "artwork");
    let firstWrite;
    await page.route(
      endpoint,
      async (route) => {
        firstWrite = route.request().postDataJSON();
        await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    const retry = isUndo ? undo : redo;
    const opposite = isUndo ? redo : undo;
    await retry.click();
    await expect(page.getByRole("alert")).toContainText(`Could not ${direction}`);
    const written = await snapshot(page);
    expect(written.project.scenes[0]).toEqual({
      ...initial,
      actors: isUndo ? initial.actors : [...initial.actors, placed],
    });
    await expect(
      await page.request.post(actions, {
        data: { baseRevision: written.revision, action: "rename", name: "River Bank" },
      }),
    ).toBeOK();
    const newer = await snapshot(page);
    await page.getByRole("button", { name: "Review latest", exact: true }).click();
    await expect(
      page.locator(".scene-desk").getByRole("heading", { name: "River Bank" }),
    ).toBeVisible();
    const resent = page.waitForRequest((request) => request.url() === endpoint);
    await retry.click();
    expect((await resent).postDataJSON()).toEqual(firstWrite);
    await expect(opposite).toBeEnabled();
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await snapshot(page)).toEqual(newer);

    await opposite.click();
    await expect(actor).toHaveCount(isUndo ? 1 : 0);
    const final = (await snapshot(page)).project.scenes[0];
    expect(final).toEqual({
      ...initial,
      name: "River Bank",
      actors: isUndo ? [...initial.actors, placed] : initial.actors,
    });
  });
}

for (const committed of [true, false]) {
  test(`keeps sprite history after a new stroke when the lost redo ${committed ? "committed" : "arrives late"}`, async ({
    page,
    workspace,
  }) => {
    const { actions, save } = await previewWillowSprite(page, workspace);
    const starting = (await snapshot(page)).project.scenes[0];
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const placed = (await snapshot(page)).project.scenes[0].actors[1];
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    await undo.click();
    await expect(redo).toBeEnabled();

    const endpoint = actions.replace(/actions$/, "artwork");
    let delayed;
    await page.route(
      endpoint,
      async (route) => {
        delayed = route.request().postDataJSON();
        if (committed) await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    await redo.click();
    await expect(page.getByRole("alert")).toContainText("Could not redo");
    expect((await snapshot(page)).project.scenes[0].actors).toEqual(
      committed ? [...starting.actors, placed] : starting.actors,
    );

    const saveBlockout = page.getByRole("button", { name: "Save blockout" });
    await chooseEditingMode(page, "Blockout");
    await stroke(page, 1, 1, 2, 1);
    await page.mouse.up();
    await expect(sceneDraftState(page)).toBeVisible();
    if (committed) {
      await saveBlockout.click();
      await expect(editingMode(page)).not.toHaveAccessibleDescription("Unsaved changes");
      await expect(sceneSaveState(page)).toHaveText("Blockout saved · Sprites unsaved");
    }
    const afterStroke = await snapshot(page);

    await undo.click();
    if (committed) await expect(sceneDraftState(page)).toBeVisible();
    else await expect(saveBlockout).toBeDisabled();
    expect(await snapshot(page)).toEqual(afterStroke);
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(undo).toBeDisabled();
    await expect(redo).toBeEnabled();
    await expect(page.getByRole("alert")).toHaveCount(0);
    const saved = await snapshot(page);
    expect(saved.project.scenes[0]).toEqual({
      ...afterStroke.project.scenes[0],
      actors: starting.actors,
    });

    if (!committed) {
      expect(saved.revision).not.toBe(delayed.baseRevision);
      const late = await page.request.put(endpoint, { data: delayed });
      await expect(late).toBeOK();
      expect(await late.json()).toMatchObject({
        actorHistoryReplayed: true,
        actorHistoryCanceled: true,
      });
      expect(await snapshot(page)).toEqual(saved);
    } else {
      await redo.click();
      await expect(undo).toBeEnabled();
      expect((await snapshot(page)).project.scenes[0].actors).toEqual([...starting.actors, placed]);
    }
  });
}

async function loseSpriteRedoResponse(page, actions) {
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  await expect(redo).toBeEnabled();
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
  return redo;
}

for (const scenario of [
  "both responses lost",
  "later response confirmed",
  "earlier response recovered last",
]) {
  test(`preserves sprite redo commit order with ${scenario}`, async ({ page, workspace }) => {
    const { actions, save } = await previewWillowSprite(page, workspace);
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    await stageSpriteAt(page, await tilePoint(page, 3, 3));
    await expect(
      page.getByRole("img", { name: "Sprite preview at (24, 24) px", exact: true }),
    ).toBeVisible();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const [original, first, second] = (await snapshot(page)).project.scenes[0].actors;

    await loseSpriteRedoResponse(page, actions);
    await page.getByRole("button", { name: "Review latest", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    if (scenario === "both responses lost") {
      await loseSpriteRedoResponse(page, actions);
    } else {
      await undo.click();
      const redo = page.getByRole("button", { name: "Redo", exact: true });
      await expect(redo).toBeEnabled();
      await redo.click();
      await expect(undo).toBeEnabled();
      if (scenario === "earlier response recovered last") {
        await redo.click();
        await expect(undo).toBeEnabled();
        await expect(redo).toBeDisabled();
      }
    }
    expect((await snapshot(page)).project.scenes[0].actors).toEqual([original, first, second]);
    await saveWillowBlockoutStroke(page);
    const afterStroke = (await snapshot(page)).project.scenes[0];
    await undo.click();
    await expect(sceneDraftState(page)).toBeVisible();
    const actor = (id) => page.locator(`.blockout-viewport [data-actor="${id}"]`);
    await undo.click();
    await expect(actor(first.id)).toHaveCount(0);
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...afterStroke,
      actors: [original, second],
    });
    await undo.click();
    await expect(actor(second.id)).toHaveCount(0);
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...afterStroke,
      actors: [original],
    });
  });
}

for (const branched of [true, false]) {
  test(`keeps a same-tab inspector move undoable before recovering a ${branched ? "branched redo" : "pending redo"}`, async ({
    page,
    workspace,
  }) => {
    const { actions, save: saveSprite } = await previewWillowSprite(page, workspace);
    await saveSprite.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const [original, placed] = (await snapshot(page)).project.scenes[0].actors;
    const redo = await loseSpriteRedoResponse(page, actions);
    if (branched) {
      await saveWillowBlockoutStroke(page);
      await chooseEditingMode(page, "Sprites");
    } else {
      await page.getByRole("button", { name: "Review latest", exact: true }).click();
      await expect(page.getByRole("alert")).toHaveCount(0);
    }
    await page.getByRole("button", { name: /Courier.*16, 24/ }).click();
    const inspector = page.getByRole("dialog");
    await inspector.getByLabel("X (pixels)").fill("32");
    await save(inspector);
    const moved = (await snapshot(page)).project.scenes[0];
    expect(moved.actors).toEqual([original, { ...placed, x: 32 }]);

    const undo = page.getByRole("button", { name: "Undo", exact: true });
    await expect(redo).toBeDisabled();
    await undo.click();
    await expect(page.getByRole("button", { name: /Courier.*16, 24/ })).toBeVisible();
    const beforeMove = { ...moved, actors: [original, placed] };
    expect((await snapshot(page)).project.scenes[0]).toEqual(beforeMove);

    if (branched) {
      await chooseEditingMode(page, "Blockout");
      await undo.click();
      await expect(sceneDraftState(page)).toBeVisible();
    }
    const actor = page.locator(`.blockout-viewport [data-actor="${placed.id}"]`);
    await undo.click();
    await expect(actor).toHaveCount(0);
    expect((await snapshot(page)).project.scenes[0]).toEqual({ ...moved, actors: [original] });

    await redo.click();
    await expect(actor).toBeVisible();
    expect((await snapshot(page)).project.scenes[0]).toEqual(beforeMove);
    if (branched) {
      await redo.click();
      await expect(sceneDraftState(page)).toHaveCount(0);
    }
    await redo.click();
    await chooseEditingMode(page, "Sprites");
    await expect(page.getByRole("button", { name: /Courier.*32, 24/ })).toBeVisible();
    expect((await snapshot(page)).project.scenes[0]).toEqual(moved);
  });
}

for (const survivingNeighbor of [true, false]) {
  test(`sprite redo ${survivingNeighbor ? "preserves draw order beside a surviving neighbor" : "surfaces a conflict when its draw-order neighbors are gone"}`, async ({
    page,
    workspace,
  }) => {
    const { actions, save } = await previewWillowSprite(page, workspace);
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    const alert = page.getByRole("alert");
    const actorIds = async () =>
      (await snapshot(page)).project.scenes[0].actors.map(({ id }) => id);
    const reviewLatest = async () => {
      await expect(alert).toContainText("Another writer saved");
      await page.getByRole("button", { name: "Review latest", exact: true }).click();
      await expect(alert).toHaveCount(0);
    };
    const placeFromAnotherClient = (actorId) =>
      writeActorFromAnotherClient(page, actions, {
        op: "place-sprite",
        sprite: "starter:courier",
        actorId,
        area: { x: 2, y: 3, width: 1, height: 1 },
      });
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const placed = (await actorIds())[1];
    await placeFromAnotherClient("actor-next");
    await undo.click();
    await reviewLatest();
    await undo.click();
    await expect(redo).toBeEnabled();
    expect(await actorIds()).toEqual(["courier", "actor-next"]);

    await writeActorFromAnotherClient(page, actions, { op: "remove-actor", actorId: "courier" });
    if (!survivingNeighbor)
      await writeActorFromAnotherClient(page, actions, {
        op: "remove-actor",
        actorId: "actor-next",
      });
    await placeFromAnotherClient("actor-new");
    const latest = await snapshot(page);
    await redo.click();
    await reviewLatest();
    await redo.click();
    if (survivingNeighbor) {
      await expect.poll(actorIds).toEqual([placed, "actor-next", "actor-new"]);
      await expect(alert).toHaveCount(0);
    } else {
      await expect(alert).toContainText("original position in the draw order is unavailable");
      await page.getByRole("button", { name: "Skip history entry" }).click();
      await expect(redo).toBeDisabled();
      expect(await snapshot(page)).toEqual(latest);
    }
  });
}

test("undo after a recovered redo removes the restored actor by ID when actor order changes", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const placed = (await snapshot(page)).project.scenes[0].actors[1];
  const redo = await loseSpriteRedoResponse(page, actions);
  await writeActorFromAnotherClient(page, actions, { op: "remove-actor", actorId: "courier" });
  await writeActorFromAnotherClient(page, actions, {
    op: "place-sprite",
    sprite: "starter:courier",
    actorId: "actor-replacement",
    area: { x: 3, y: 4, width: 1, height: 1 },
  });
  const latest = await snapshot(page);
  const scene = latest.project.scenes[0];
  expect(scene.actors.map(({ id }) => id)).toEqual([placed.id, "actor-replacement"]);
  await page.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await redo.click();
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeEnabled();
  expect(await snapshot(page)).toEqual(latest);

  await undo.click();
  const actor = (id) => page.locator(`.blockout-viewport [data-actor="${id}"]`);
  await expect(actor(placed.id)).toHaveCount(0);
  await expect(actor("actor-replacement")).toBeVisible();
  expect((await snapshot(page)).project.scenes[0]).toEqual({
    ...scene,
    actors: [scene.actors[1]],
  });
});

test("skips a conflicted actor undo and keeps the older blockout stroke undoable", async ({
  page,
  workspace,
}) => {
  const { actions, preview, save } = await previewWillowSprite(page, workspace);
  await saveWillowBlockoutStroke(page);
  await chooseEditingMode(page, "Sprites");
  await expect(preview).toBeVisible();
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const actor = (await snapshot(page)).project.scenes[0].actors[1];
  await writeActorFromAnotherClient(page, actions, {
    op: "move-actor",
    actorId: actor.id,
    position: { x: 44, y: 54 },
  });
  const latest = await snapshot(page);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const skip = page.getByRole("button", { name: "Skip history entry", exact: true });
  expect(latest.project.scenes[0].blockout.terrain).toHaveLength(1);
  await undo.click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved");
  await expect(skip).toHaveCount(0);
  await page.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await undo.click();
  await expect(page.getByRole("alert")).toContainText("This actor changed since placement");
  await skip.press("Enter");
  await expect(skip).toHaveCount(0);
  await expect(undo).toBeFocused();
  expect(await snapshot(page)).toEqual(latest);

  await chooseEditingMode(page, "Blockout");
  await undo.click();
  await expect(sceneDraftState(page)).toBeVisible();
  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const saved = (await snapshot(page)).project.scenes[0];
  expect(saved.blockout.terrain ?? []).toEqual([]);
  expect(saved.actors).toEqual(latest.project.scenes[0].actors);
});

test("skips a recovered redo whose actor was moved after the write", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const actor = (await snapshot(page)).project.scenes[0].actors[1];
  const redo = await loseSpriteRedoResponse(page, actions);
  await writeActorFromAnotherClient(page, actions, {
    op: "move-actor",
    actorId: actor.id,
    position: { x: 44, y: 54 },
  });
  const latest = await snapshot(page);
  await page.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await redo.click();
  await expect(page.getByRole("alert")).toContainText(
    "The saved actor changed after the history write",
  );
  await page.getByRole("button", { name: "Skip history entry", exact: true }).click();
  await expect(redo).toBeDisabled();
  await expect(page.getByRole("button", { name: /Courier.*44, 54/ })).toBeVisible();
  expect(await snapshot(page)).toEqual(latest);
});

test("undo and redo treat an inspector move and sprite placement as separate edits", async ({
  page,
  workspace,
}) => {
  const { save: saveSprite } = await previewWillowSprite(page, workspace);
  const initial = (await snapshot(page)).project.scenes[0];
  await saveSprite.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const placed = (await snapshot(page)).project.scenes[0].actors[1];
  await page.getByRole("button", { name: /Courier.*16, 24/ }).click();
  const inspector = page.getByRole("dialog");
  await inspector.getByLabel("X (pixels)").fill("32");
  await save(inspector);

  const actor = page.locator(`.blockout-viewport [data-actor="${placed.id}"]`);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const placedScene = { ...initial, actors: [...initial.actors, placed] };

  await undo.click();
  await expect(page.getByRole("button", { name: /Courier.*16, 24/ })).toBeVisible();
  expect((await snapshot(page)).project.scenes[0]).toEqual(placedScene);
  await undo.click();
  await expect(actor).toHaveCount(0);
  expect((await snapshot(page)).project.scenes[0]).toEqual(initial);

  await redo.click();
  await expect(actor).toHaveCount(1);
  expect((await snapshot(page)).project.scenes[0]).toEqual(placedScene);
  await redo.click();
  await expect(page.getByRole("button", { name: /Courier.*32, 24/ })).toBeVisible();
  expect((await snapshot(page)).project.scenes[0]).toEqual({
    ...initial,
    actors: [...initial.actors, { ...placed, x: 32 }],
  });
});

test("undo and redo cross a saved canvas move and an inspector edit @platform-parity", async ({
  page,
  workspace,
}) => {
  const { save: savePlacement } = await previewWillowSprite(page, workspace);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const savedX = async () => (await snapshot(page)).project.scenes[0].actors[1]?.x;
  await savePlacement.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  await page.getByRole("button", { name: /Courier.*16, 24/ }).click();
  const inspector = page.getByRole("dialog");
  await inspector.getByLabel("X (pixels)").fill("32");
  await save(inspector);

  const from = await tilePoint(page, 4, 3);
  const to = await tilePoint(page, 6, 3);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await button("Save sprites").click();
  await expect.poll(savedX).toBe(48);

  await button("Undo").click();
  await expect(page.getByRole("button", { name: /Courier.*32, 24/ })).toBeVisible();
  expect(await savedX()).toBe(48);
  await button("Undo").click();
  await expect.poll(savedX).toBe(16);
  await expect(page.getByRole("button", { name: /Courier.*16, 24/ })).toBeVisible();

  await button("Redo").click();
  await expect.poll(savedX).toBe(32);
  await button("Redo").click();
  await expect(page.getByRole("button", { name: /Courier.*48, 24/ })).toBeVisible();
  expect(await savedX()).toBe(32);
});

test("sprite undo preserves an actor moved by another writer after a blockout refresh", async ({
  page,
  workspace,
}) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const placed = await snapshot(page);
  const actor = placed.project.scenes[0].actors[1];
  await expect(
    await page.request.post(actions, {
      data: {
        baseRevision: placed.revision,
        action: "artwork",
        artwork: { op: "move-actor", actorId: actor.id, position: { x: 44, y: 54 } },
      },
    }),
  ).toBeOK();
  await saveWillowBlockoutStroke(page);
  await chooseEditingMode(page, "Sprites");
  await expect(page.getByRole("button", { name: /Courier.*44, 54/ })).toBeVisible();
  await chooseEditingMode(page, "Blockout");
  const latest = await snapshot(page);
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await undo.click();
  await expect(sceneDraftState(page)).toBeVisible();
  await undo.click();
  await expect(page.getByRole("alert")).toContainText("This actor changed since placement");
  expect(await snapshot(page)).toEqual(latest);
});
