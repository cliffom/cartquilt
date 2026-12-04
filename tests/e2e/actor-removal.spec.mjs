import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { saveWillowBlockoutStroke } from "./helpers/canvas.mjs";
import { confirmAction } from "./helpers/dialogs.mjs";
import { projectURL, reopenWorld, snapshot } from "./helpers/project.mjs";

for (const loseResponse of [false, true]) {
  test(`removes a saved actor and restores its original record and draw order${loseResponse ? " after a lost response" : ""}`, async ({
    page,
    workspace,
  }) => {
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
          layers: [
            {
              id: "ground",
              name: "Ground",
              tiles: [{ tile: "floor", x: 2, y: 3, width: 2, height: 1 }],
            },
          ],
        },
      }),
    ).toBeOK();

    const manifestPath = join(workspace.folder, "threadvale", "project.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    const scene = manifest.scenes.find(({ id }) => id === "willow-bank");
    const [courier] = scene.actors;
    const ordinal = "9007199254740993";
    const custom = { notes: "Keep the original properties", flags: ["visible", "courier"] };
    scene.actors = [
      { ...courier, id: "behind", name: "Behind", x: courier.x - 8 },
      { ...courier, custom, customOrdinal: ordinal },
      { ...courier, id: "front", name: "Front", x: courier.x + 8 },
    ];
    await writeFile(manifestPath, JSON.stringify(manifest).replace(`"${ordinal}"`, ordinal));
    const sceneIn = ({ project }) => project.scenes.find(({ id }) => id === "willow-bank");
    await reopenWorld(page);
    const before = sceneIn(await snapshot(page));
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    const heading = page
      .locator(".scene-desk")
      .getByRole("heading", { name: "Willow Bank", exact: true });
    const inspector = page.getByRole("complementary", { name: "Scene inspector" });
    const actorButton = inspector.getByRole("button", { name: /^Courier \(/ });
    const sprites = page.locator(".scene-desk .world-sprite");
    const actorImage = sprites.and(page.locator('[data-actor="courier"]'));
    const order = () => sprites.evaluateAll((images) => images.map((image) => image.dataset.actor));
    await expect(actorImage).toBeVisible();
    expect(await order()).toEqual(["behind", "courier", "front"]);

    const writeIds = [];
    if (loseResponse) {
      await page.route(
        `${endpoint}actions`,
        async (route) => {
          const { artwork } = route.request().postDataJSON();
          expect(artwork.op).toBe("remove-actor");
          writeIds.push(artwork.historyWriteId);
          if (writeIds.length === 2) return route.continue();
          await expect(await route.fetch()).toBeOK();
          await route.abort("connectionreset");
        },
        { times: 2 },
      );
    } else await page.setViewportSize({ width: 1024, height: 768 });

    await actorButton.click();
    const dialog = page.getByRole("dialog", { name: "Move actor" });
    const remove = dialog.getByRole("button", { name: "Remove actor", exact: true });
    await expect(remove).toBeVisible();
    await remove.press("Enter");
    await confirmAction(page, "Remove actor");
    await expect(dialog).toBeHidden();
    await expect(heading).toBeFocused();
    await expect(actorButton).toHaveCount(0);
    await expect(actorImage).toHaveCount(0);
    expect(await order()).toEqual(["behind", "front"]);
    if (loseResponse) {
      expect(writeIds).toHaveLength(2);
      expect(writeIds[0]).toBeTruthy();
      expect(writeIds[1]).toBe(writeIds[0]);
    }
    const without = { ...before, actors: before.actors.filter(({ id }) => id !== "courier") };
    expect(sceneIn(await snapshot(page))).toEqual(without);

    const undo = page.getByRole("button", { name: "Undo", exact: true });
    await undo.click();
    await expect(actorButton).toBeVisible();
    await expect(actorImage).toBeVisible();
    await actorImage.evaluate((image) => image.decode());
    expect(await order()).toEqual(["behind", "courier", "front"]);
    await expect(undo).toBeDisabled();
    expect(sceneIn(await snapshot(page))).toEqual(before);
    const restored = await readFile(manifestPath, "utf8");
    const restoredActor = JSON.parse(restored).scenes[0].actors[1];
    expect(restoredActor).toMatchObject({ ...courier, custom });
    expect(restored).toMatch(/"customOrdinal":\s*9007199254740993/);

    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(actorButton).toHaveCount(0);
    await expect(actorImage).toHaveCount(0);
    expect(sceneIn(await snapshot(page))).toEqual(without);
    await reopenWorld(page);
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    await expect(actorButton).toHaveCount(0);
    await expect(actorImage).toHaveCount(0);
    expect(await order()).toEqual(["behind", "front"]);
    expect(sceneIn(await snapshot(page))).toEqual(without);
  });
}

for (const committed of [true, false]) {
  test(`undo resolves a removal after both responses are lost and a later save refreshes the scene (${committed ? "committed" : "delayed"})`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    const actions = new URL("./api/project/scenes/willow-bank/actions", projectURL(page)).href;
    const original = (await snapshot(page)).project.scenes[0];
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const actor = page
      .getByRole("complementary", { name: "Scene inspector" })
      .getByRole("button", { name: /^Courier \(/ });
    const image = page.locator('.scene-desk .world-sprite[data-actor="courier"]');
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    const submissions = [];
    await page.route(
      actions,
      async (route) => {
        const body = route.request().postDataJSON();
        expect(body.artwork.op).toBe("remove-actor");
        submissions.push(body);
        if (committed && submissions.length === 1) await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 2 },
    );
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    await actor.click();
    const dialog = page.getByRole("dialog", { name: "Move actor" });
    await dialog.getByRole("button", { name: "Remove actor", exact: true }).press("Enter");
    await confirmAction(page, "Remove actor");
    await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
    expect(submissions).toHaveLength(2);
    expect(submissions[1]).toEqual(submissions[0]);
    expect((await snapshot(page)).project.scenes[0].actors).toEqual(
      committed ? [] : original.actors,
    );
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

    await page.getByRole("button", { name: "Switch project", exact: true }).click();
    const switcher = page.getByRole("dialog", { name: "Switch project" });
    await expect(switcher.getByText("Willow Bank", { exact: true })).toBeVisible();
    await switcher.getByRole("button", { name: "Return to project" }).click();

    await saveWillowBlockoutStroke(page);
    const afterStroke = (await snapshot(page)).project.scenes[0];
    if (committed) await expect(image).toHaveCount(0);
    await undo.click();
    await expect(
      page.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
    ).toBeVisible();
    await expect(undo).toBeEnabled();
    const settling = page.waitForResponse(
      (response) =>
        response.url() === actions &&
        response.request().postDataJSON().cancelPendingRemoval === true,
    );
    await undo.click();
    const receipt = await settling;
    expect(receipt.request().postDataJSON().artwork.historyWriteId).toBe(
      submissions[0].artwork.historyWriteId,
    );
    await expect(receipt.ok()).toBe(true);
    expect(await receipt.json()).toMatchObject(
      committed ? { actorHistoryReplayed: true } : { actorHistoryCanceled: true },
    );
    await expect(image).toBeVisible();
    await expect(undo).toBeDisabled();
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...afterStroke,
      actors: original.actors,
    });

    await expect(redo).toBeEnabled();
    if (committed) {
      await redo.click();
      await expect(actor).toHaveCount(0);
      await expect(image).toHaveCount(0);
      expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
    } else {
      const late = await page.request.post(actions, { data: submissions[0] });
      await expect(late).toBeOK();
      expect(await late.json()).toMatchObject({ actorHistoryCanceled: true });
      await redo.click();
      await expect(page.getByRole("button", { name: "Save blockout", exact: true })).toBeDisabled();
      expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
    }
  });
}

for (const scenario of ["committed", "delayed", "receipt rollover"]) {
  test(`a new stroke keeps a removal redo undoable after its response is lost (${scenario})`, async ({
    page,
    workspace,
  }) => {
    const committed = scenario !== "delayed";
    await openWorld(page, workspace);
    const actions = new URL("./api/project/scenes/willow-bank/actions", projectURL(page)).href;
    const original = (await snapshot(page)).project.scenes[0];
    const [courier] = original.actors;
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const actor = page
      .getByRole("complementary", { name: "Scene inspector" })
      .getByRole("button", { name: `Courier (${courier.x}, ${courier.y}) px`, exact: true });
    const image = page.locator('.scene-desk .world-sprite[data-actor="courier"]');
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    await actor.click();
    await page.getByRole("button", { name: "Remove actor", exact: true }).press("Enter");
    await confirmAction(page, "Remove actor");
    await expect(actor).toHaveCount(0);
    await undo.click();
    await expect(actor).toBeVisible();

    let submission;
    await page.route(
      actions,
      async (route) => {
        submission = route.request().postDataJSON();
        expect(submission.artwork.op).toBe("remove-actor");
        if (committed) await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    await redo.click();
    await expect(page.getByRole("alert")).toContainText("Could not redo");
    expect((await snapshot(page)).project.scenes[0].actors).toEqual(
      committed ? [] : original.actors,
    );

    if (scenario === "receipt rollover") {
      let latest = await snapshot(page);
      for (let index = 0; index < 32; index++) {
        const response = await page.request.post(actions, {
          data: {
            baseRevision: latest.revision,
            action: "artwork",
            artwork: {
              op: "place-sprite",
              actorId: `actor-removal-rollover-${index}`,
              historyWriteId: `history-removal-rollover-${index}`,
              sprite: "starter:courier",
              area: { x: 4, y: 4, width: 1, height: 1 },
            },
          },
        });
        await expect(response).toBeOK();
        latest = await response.json();
      }
      const manifest = JSON.parse(
        await readFile(join(workspace.folder, "threadvale", "project.json"), "utf8"),
      );
      const recent = manifest.scenes[0].actorHistoryReceipts;
      expect(recent).toHaveLength(32);
      expect(recent.map(({ id }) => id)).not.toContain(submission.artwork.historyWriteId);
    }

    await saveWillowBlockoutStroke(page);
    const afterStroke = (await snapshot(page)).project.scenes[0];
    if (committed) await expect(image).toHaveCount(0);
    await undo.click();
    await expect(
      page.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
    ).toBeVisible();
    expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
    await expect(undo).toBeEnabled();

    const resolving = page.waitForResponse(
      (response) =>
        response.url() === actions &&
        response.request().postDataJSON().cancelPendingRemoval === true,
    );
    await undo.click();
    const receipt = await resolving;
    expect(receipt.request().postDataJSON().artwork.historyWriteId).toBe(
      submission.artwork.historyWriteId,
    );
    expect(receipt.ok()).toBe(true);
    expect(await receipt.json()).toMatchObject(
      committed ? { actorHistoryReplayed: true } : { actorHistoryCanceled: true },
    );
    await expect(image).toBeVisible();
    await expect(undo).toBeDisabled();
    await expect(
      page.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
    ).toBeVisible();
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...afterStroke,
      actors: committed ? [...original.actors, ...afterStroke.actors] : original.actors,
    });
    if (scenario === "receipt rollover") {
      const restored = JSON.parse(
        await readFile(join(workspace.folder, "threadvale", "project.json"), "utf8"),
      );
      expect(restored.scenes[0].actorRemovalReceipts?.courier).toBeUndefined();
    }

    if (!committed) {
      const late = await page.request.post(actions, { data: submission });
      await expect(late).toBeOK();
      expect(await late.json()).toMatchObject({ actorHistoryCanceled: true });
      expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
    }
    await redo.click();
    if (committed) {
      await expect(actor).toHaveCount(0);
      await expect(image).toHaveCount(0);
    } else
      await expect(page.getByRole("button", { name: "Save blockout", exact: true })).toBeDisabled();
    expect((await snapshot(page)).project.scenes[0]).toEqual(afterStroke);
  });
}

for (const lostResponses of [false, true]) {
  test(`undo leaves a newer writer's removal of the same actor ID intact (${lostResponses ? "unconfirmed" : "confirmed"})`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    const endpoint = new URL("./api/project/scenes/willow-bank/", projectURL(page)).href;
    const actions = `${endpoint}actions`;
    const artwork = `${endpoint}artwork`;
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const actor = page
      .getByRole("complementary", { name: "Scene inspector" })
      .getByRole("button", { name: /^Courier \(/ });
    const image = page.locator('.scene-desk .world-sprite[data-actor="courier"]');
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    let removed;
    let removalId;
    if (lostResponses) {
      await page.route(
        actions,
        async (route) => {
          if (!removed) {
            removalId = route.request().postDataJSON().artwork.historyWriteId;
            const response = await route.fetch();
            await expect(response).toBeOK();
            removed = await response.json();
          }
          await route.abort("connectionreset");
        },
        { times: 2 },
      );
    }
    await page.getByRole("button", { name: "Sprites", exact: true }).click();
    await actor.click();
    const dialog = page.getByRole("dialog", { name: "Move actor" });
    const removing = lostResponses
      ? undefined
      : page.waitForResponse((response) => response.url() === actions);
    await dialog.getByRole("button", { name: "Remove actor", exact: true }).press("Enter");
    await confirmAction(page, "Remove actor");
    if (!removing) {
      await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    } else {
      const response = await removing;
      expect(response.ok()).toBe(true);
      removalId = response.request().postDataJSON().artwork.historyWriteId;
      removed = await response.json();
      await expect(dialog).toBeHidden();
    }

    // A second writer restores and removes the same ID without changing its public actor fields.
    const restored = await page.request.put(artwork, {
      data: {
        baseRevision: removed.revision,
        actor: {
          op: "restore-actor",
          actorRecord: removed.removedActor,
          actorIndex: 0,
          historyWriteId: "another-writer-restore",
        },
      },
    });
    await expect(restored).toBeOK();
    await expect(
      await page.request.post(actions, {
        data: {
          baseRevision: (await restored.json()).revision,
          action: "artwork",
          artwork: {
            op: "remove-actor",
            actorId: "courier",
            historyWriteId: "another-writer-remove",
          },
        },
      }),
    ).toBeOK();

    await saveWillowBlockoutStroke(page);
    const beforeUndo = await snapshot(page);
    await expect(actor).toHaveCount(0);
    await undo.click();
    await expect(
      page.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
    ).toBeVisible();
    const reversing = page.waitForResponse(
      (response) => response.url() === artwork && response.request().method() === "PUT",
    );
    await undo.click();
    const rejected = await reversing;
    expect(rejected.status()).toBe(409);
    expect(rejected.request().postDataJSON().actor.removalWriteId).toBe(removalId);
    expect(rejected.headers()["cartquilt-conflict"]).toBe("actor-removal-changed");
    await expect(page.getByRole("alert")).toContainText("A different removal is in effect");
    await page.getByRole("button", { name: "Skip history entry" }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(actor).toHaveCount(0);
    await expect(image).toHaveCount(0);
    await expect(
      page.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
    ).toBeVisible();
    expect(await snapshot(page)).toEqual(beforeUndo);
  });
}
