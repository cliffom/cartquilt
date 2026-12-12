import { expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { historyButton } from "./helpers/history.mjs";
import { chooseEditingMode, sceneDraftState } from "./helpers/scene-controls.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { stroke } from "./helpers/canvas.mjs";
import { confirmAction, save } from "./helpers/dialogs.mjs";
import { projectURL, snapshot } from "./helpers/project.mjs";

test("two writers moving the same actor retain the losing draft for explicit reconciliation", async ({
  page,
  context,
  workspace,
}) => {
  await openWorld(page, workspace);
  const other = await context.newPage();
  await other.goto(page.url());
  for (const p of [page, other]) {
    await p.getByRole("button", { name: "Open scene" }).click();
    await chooseEditingMode(p, "Sprites");
    await p.getByRole("button", { name: /^Courier \(/ }).click();
    await p.getByRole("button", { name: "Actor properties…", exact: true }).click();
  }
  const first = page.getByRole("dialog"),
    second = other.getByRole("dialog");
  await first.getByLabel("X (pixels)").fill("24");
  await second.getByLabel("X (pixels)").fill("48");
  await save(first);
  await second.getByRole("button", { name: "Save" }).click();
  await expect(second.getByRole("alert")).toContainText("Another writer saved");
  const navigation = other.waitForEvent("dialog");
  await other.evaluate(() => {
    window.setTimeout(() => location.reload(), 0);
  });
  const warning = await navigation;
  expect(warning.type()).toBe("beforeunload");
  await warning.dismiss();
  await expect(second.getByLabel("X (pixels)")).toHaveValue("48");
  const actorX = async () => (await snapshot(page)).project.scenes[0].actors[0].x;
  expect(await actorX()).toBe(24);
  await second.getByRole("button", { name: "Review latest" }).click();
  await expect(second.getByText(/x 24/)).toBeVisible();
  await expect(second.getByLabel("X (pixels)")).toHaveValue("48");
  expect(await actorX()).toBe(24);
  await save(second);
  expect(await actorX()).toBe(48);
});

async function openFootprintEditor(page, workspace) {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const original = (await snapshot(page)).project.scenes[0];
  await chooseEditingMode(page, "Sprites");
  await page.getByRole("button", { name: /^Courier \(/ }).click();
  await page.getByRole("button", { name: "Actor properties…", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Move actor" });
  await dialog.getByRole("checkbox", { name: "Blocking footprint" }).check();
  await dialog.getByLabel("Footprint width (px)").fill("5");
  return {
    original,
    dialog,
    actions: new URL("./api/project/scenes/willow-bank/actions", projectURL(page)).href,
    undo: historyButton(page, "Undo"),
    redo: historyButton(page, "Redo"),
  };
}

async function dropGeometryResponse(page, actions, commit = true) {
  let submission;
  await page.route(
    actions,
    async (route) => {
      submission = route.request().postDataJSON();
      expect(submission.artwork.op).toBe("edit-actor");
      if (commit) await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  return () => submission;
}

async function replaceWillowScene(workspace, replacement) {
  const path = join(workspace.folder, "threadvale", "project.json");
  const project = JSON.parse(await readFile(path, "utf8"));
  if (replacement === "delete") project.scenes.shift();
  else project.scenes[0].width++;
  await writeFile(path, JSON.stringify(project));
}

async function downloadWillowDraft(page, drafts) {
  const download = page.waitForEvent("download");
  await drafts.getByRole("button", { name: "Download Willow Bank scene draft" }).click();
  return JSON.parse(await readFile(await (await download).path(), "utf8"));
}

for (const replacement of ["delete", "resize"]) {
  test(`recovers an unconfirmed footprint after an external scene ${replacement}`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize(
      replacement === "resize" ? { width: 1024, height: 768 } : { width: 1440, height: 900 },
    );
    const { original, dialog, actions } = await openFootprintEditor(page, workspace);
    const lost = await dropGeometryResponse(page, actions);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
    await replaceWillowScene(workspace, replacement);
    const saved = await snapshot(page);
    await dialog.getByRole("button", { name: "Review latest" }).click();
    await expect(dialog).toBeHidden();
    const drafts = page.getByRole("region", { name: "Detached scene drafts" });
    await expect(drafts.getByRole("heading", { name: "Detached drafts" })).toBeFocused();
    await page.keyboard.press("Tab");
    const write = drafts
      .locator("details")
      .filter({ has: page.getByText("Unconfirmed actor geometry", { exact: true }) });
    await expect(write.locator("summary")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(write.locator("pre")).toContainText("courier");
    const data = await downloadWillowDraft(page, drafts);
    expect(data).toMatchObject({
      sceneId: original.id,
      width: original.width,
      unconfirmedActorWrites: [
        {
          historyWriteId: lost().artwork.historyWriteId,
          baseRevision: lost().baseRevision,
          edit: { op: "edit-actor", actorId: original.actors[0].id, footprint: { width: 5 } },
        },
      ],
    });
    await drafts.getByRole("button", { name: "Discard Willow Bank scene draft" }).click();
    await page.keyboard.press("Escape");
    await expect(
      drafts.getByRole("button", { name: "Discard Willow Bank scene draft" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await confirmAction(page, "Discard draft");
    await expect(drafts).toHaveCount(0);
    expect(await snapshot(page)).toEqual(saved);
  });
}

test("keeps the actor form after a rejected Save when the scene was resized", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const { dialog, original } = await openFootprintEditor(page, workspace);
  await dialog.getByLabel("X (pixels)").fill("48");
  await replaceWillowScene(workspace, "resize");
  const saved = await snapshot(page);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Another writer saved");
  await dialog.getByLabel("Footprint width (px)").fill("7");
  await dialog.getByRole("button", { name: "Review latest" }).click();
  const drafts = page.getByRole("region", { name: "Detached scene drafts" });
  await expect(drafts.getByRole("heading", { name: "Detached drafts" })).toBeFocused();
  const summary = drafts.locator("summary").filter({ hasText: /^Actor form entries$/ });
  await summary.press("Enter");
  await expectKeyboardFocus(summary);
  const form = {
    actorId: original.actors[0].id,
    fields: {
      x: "48",
      y: String(original.actors[0].y),
      blocksMovement: "on",
      footprintX: "0",
      footprintY: "0",
      footprintWidth: "7",
      footprintHeight: "8",
    },
  };
  await expect(drafts.locator("pre")).toBeVisible();
  expect(JSON.parse(await drafts.locator("pre").textContent())).toEqual(form);
  const data = await downloadWillowDraft(page, drafts);
  expect(data).toMatchObject({
    sceneId: original.id,
    width: original.width,
    actorFormDraft: form,
    unconfirmedActorWrites: [],
  });
  expect(await snapshot(page)).toEqual(saved);
});

for (const committed of [true, false]) {
  test(`exports the cancellation revision after lost actor Save and Undo responses (${committed ? "committed" : "delayed"} Save)`, async ({
    page,
    workspace,
  }) => {
    const { dialog, actions, undo, original } = await openFootprintEditor(page, workspace);
    const first = await dropGeometryResponse(page, actions, committed);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
    if (!committed) {
      const rename = await page.request.post(
        new URL("./api/project/scenes/loom-yard/actions", projectURL(page)).href,
        {
          data: { baseRevision: first().baseRevision, action: "rename", name: "Loom Court" },
        },
      );
      await expect(rename).toBeOK();
    }
    await dialog.getByRole("button", { name: "Review latest" }).click();
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

    const cancel = await dropGeometryResponse(page, actions);
    await undo.click();
    await expect(page.getByRole("alert")).toContainText("Could not undo");
    expect(cancel().cancelPendingGeometry).toBe(true);
    expect(cancel().baseRevision).not.toEqual(first().baseRevision);
    expect(cancel().artwork.historyWriteId).toEqual(first().artwork.historyWriteId);
    const replay = await page.request.post(actions, { data: first() });
    await expect(replay).toBeOK();
    expect(await replay.json()).toMatchObject(
      committed ? { actorHistoryReplayed: true } : { actorHistoryCanceled: true },
    );
    await replaceWillowScene(workspace, "delete");
    const saved = await snapshot(page);
    await page.getByRole("button", { name: "Review latest", exact: true }).click();
    const drafts = page.getByRole("region", { name: "Detached scene drafts" });
    const summary = drafts
      .locator("summary")
      .filter({ hasText: /^Unconfirmed undo of actor geometry$/ });
    await summary.press("Enter");
    await expectKeyboardFocus(summary);
    await expect(drafts.locator("pre")).toBeVisible();
    const record = JSON.parse(await drafts.locator("pre").textContent());
    expect(record).toMatchObject({
      edit: { op: "edit-actor", actorId: original.actors[0].id, footprint: { width: 5 } },
      historyWriteId: first().artwork.historyWriteId,
      baseRevision: first().baseRevision,
      submissions: [
        { intent: "save", baseRevision: first().baseRevision },
        { intent: "undo", baseRevision: cancel().baseRevision, cancelPendingGeometry: true },
      ],
    });
    const data = await downloadWillowDraft(page, drafts);
    expect(data.unconfirmedActorWrites).toEqual([record]);
    expect(await snapshot(page)).toEqual(saved);
  });
}

test("recovers an initial footprint Save and records one Undo after a lost response", async ({
  page,
  workspace,
}) => {
  const { original, dialog, actions, undo, redo } = await openFootprintEditor(page, workspace);
  const lostWrite = await dropGeometryResponse(page, actions);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
  const committed = await snapshot(page);
  expect(committed.project.scenes[0].actors[0].footprint.width).toBe(5);
  await dialog.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByLabel("Footprint width (px)")).toHaveValue("5");

  const replay = page.waitForResponse((response) => response.url() === actions);
  await save(dialog);
  const response = await replay;
  expect(response.request().postDataJSON()).toEqual(lostWrite());
  expect((await response.json()).actorHistoryReplayed).toBe(true);
  expect(await snapshot(page)).toEqual(committed);
  await undo.click();
  await expect(redo).toBeEnabled();
  await expect(undo).toBeDisabled();
  expect((await snapshot(page)).project.scenes[0]).toEqual(original);
});

test("a corrected footprint Save fences out its delayed first write", async ({
  page,
  workspace,
}) => {
  const { original, dialog, actions, undo, redo } = await openFootprintEditor(page, workspace);
  const firstWrite = await dropGeometryResponse(page, actions, false);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
  await dialog.getByRole("button", { name: "Review latest", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByLabel("Footprint width (px)").fill("6");
  await save(dialog);
  const corrected = await snapshot(page);
  expect(corrected.project.scenes[0].actors[0].footprint.width).toBe(6);
  const delayed = await page.request.post(actions, { data: firstWrite() });
  await expect(delayed).toBeOK();
  expect(await delayed.json()).toMatchObject({ actorHistoryCanceled: true });
  expect(await snapshot(page)).toEqual(corrected);
  await undo.click();
  await expect(redo).toBeEnabled();
  await expect(undo).toBeDisabled();
  expect((await snapshot(page)).project.scenes[0]).toEqual(original);
});

for (const committed of [true, false]) {
  test(`a new stroke retains the outcome of a footprint Redo with a lost response (${committed ? "committed" : "delayed"})`, async ({
    page,
    workspace,
  }) => {
    const { original, dialog, actions, undo, redo } = await openFootprintEditor(page, workspace);
    await save(dialog);
    const withFootprint = (await snapshot(page)).project.scenes[0];
    await undo.click();
    await expect(redo).toBeEnabled();
    const lostWrite = await dropGeometryResponse(page, actions, committed);
    await redo.click();
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("Could not redo.");
    expect((await snapshot(page)).project.scenes[0]).toEqual(committed ? withFootprint : original);

    await chooseEditingMode(page, "Blockout");
    await stroke(page, 1, 1, 2, 1);
    await page.mouse.up();
    await expect(sceneDraftState(page)).toBeVisible();
    const beforeUndo = await snapshot(page);
    await undo.click();
    await expect(page.getByRole("button", { name: "Save blockout" })).toBeDisabled();
    expect(await snapshot(page)).toEqual(beforeUndo);

    const settling = page.waitForResponse(
      (response) =>
        response.url() === actions &&
        response.request().postDataJSON().cancelPendingGeometry === true,
    );
    await undo.click();
    const receipt = await settling;
    expect(receipt.ok()).toBe(true);
    expect(receipt.request().postDataJSON().artwork.historyWriteId).toBe(
      lostWrite().artwork.historyWriteId,
    );
    expect(await receipt.json()).toMatchObject(
      committed ? { actorHistoryReplayed: true } : { actorHistoryCanceled: true },
    );
    await expect(redo).toBeEnabled();
    await expect(undo).toBeDisabled();
    expect((await snapshot(page)).project.scenes[0]).toEqual(original);
    if (!committed) {
      const delayed = await page.request.post(actions, { data: lostWrite() });
      await expect(delayed).toBeOK();
      expect(await delayed.json()).toMatchObject({ actorHistoryCanceled: true });
      expect((await snapshot(page)).project.scenes[0]).toEqual(original);
    }
  });
}

async function rollFootprintReceiptLog(page, workspace, actions, lostWrite) {
  let latest = await snapshot(page);
  for (let index = 0; index < 32; index++) {
    const response = await page.request.post(actions, {
      data: {
        baseRevision: latest.revision,
        action: "artwork",
        artwork: {
          op: "place-sprite",
          actorId: `footprint-rollover-${index}`,
          historyWriteId: `history-footprint-rollover-${index}`,
          area: { x: 4, y: 4, width: 1, height: 1 },
          sprite: "starter:courier",
        },
      },
    });
    await expect(response).toBeOK();
    latest = await response.json();
  }
  const manifest = JSON.parse(
    await readFile(join(workspace.folder, "threadvale", "project.json"), "utf8"),
  );
  const scene = manifest.scenes[0];
  const writeId = lostWrite.artwork.historyWriteId;
  expect(scene.actorHistoryReceipts).toHaveLength(32);
  expect(scene.actorHistoryReceipts.map(({ id }) => id)).not.toContain(writeId);
  expect(scene.actorGeometryReceipts[writeId]).toBeTruthy();
  return latest;
}

for (const restoreActor of [false, true]) {
  test(`recovers pending footprint history after ${restoreActor ? "removing and restoring" : "editing and undoing"} the same actor and rolling over the log`, async ({
    page,
    workspace,
  }) => {
    const { original, dialog, actions, undo, redo } = await openFootprintEditor(page, workspace);
    const saveFootprint = dialog.getByRole("button", { name: "Save", exact: true });
    const courier = page.getByRole("button", { name: /^Courier \(/ });
    const width = dialog.getByLabel("Footprint width (px)");
    let lostWrite;
    if (restoreActor) {
      lostWrite = await dropGeometryResponse(page, actions);
      await saveFootprint.click();
      await expect(dialog.getByRole("alert")).toContainText("Failed to fetch");
      await dialog.getByRole("button", { name: "Review latest", exact: true }).click();
      await expect(dialog.getByRole("alert")).toHaveCount(0);
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await courier.click();
      await page.getByRole("button", { name: "Actor properties…", exact: true }).click();
      await dialog.getByRole("button", { name: "Remove actor", exact: true }).click();
      await confirmAction(page, "Remove actor");
      await expect(courier).toHaveCount(0);
      await undo.click();
      await expect(courier).toBeVisible();
    } else {
      await save(dialog);
      await undo.click();
      await expect(redo).toBeEnabled();
      lostWrite = await dropGeometryResponse(page, actions);
      await redo.click();
      await expect(page.getByRole("alert")).toContainText("Could not redo.");
      await page.getByRole("button", { name: "Review latest", exact: true }).click();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await courier.click();
      await page.getByRole("button", { name: "Actor properties…", exact: true }).click();
      await expect(width).toHaveValue("5");
      await width.fill("6");
      await save(dialog);
      expect((await snapshot(page)).project.scenes[0].actors[0].footprint.width).toBe(6);
      await undo.click();
      await expect(redo).toBeEnabled();
    }
    expect((await snapshot(page)).project.scenes[0].actors[0].footprint.width).toBe(5);
    const latest = await rollFootprintReceiptLog(page, workspace, actions, lostWrite());

    const recovery = page.waitForResponse(
      (response) =>
        response.url() === actions &&
        response.request().postDataJSON().artwork.historyWriteId ===
          lostWrite().artwork.historyWriteId,
    );
    await undo.click();
    const receipt = await recovery;
    expect(receipt.ok()).toBe(true);
    expect(await receipt.json()).toMatchObject({ actorHistoryReplayed: true });
    await expect(redo).toBeEnabled();
    await expect(undo).toBeDisabled();
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...original,
      actors: [...original.actors, ...latest.project.scenes[0].actors.slice(1)],
    });
    const saved = JSON.parse(
      await readFile(join(workspace.folder, "threadvale", "project.json"), "utf8"),
    );
    // The compensating Undo acknowledges both the recovered write and any later confirmed write.
    expect(Object.keys(saved.scenes[0].actorGeometryReceipts)).toHaveLength(1);
  });
}

for (const rollover of [false, true]) {
  test(`recovers footprint Undo after Go commits and the response is lost${rollover ? " and its receipt rolls over" : ""}`, async ({
    page,
    workspace,
  }) => {
    const { original, dialog, actions, undo, redo } = await openFootprintEditor(page, workspace);
    await save(dialog);
    const withFootprint = (await snapshot(page)).project.scenes[0];
    const alert = page.getByRole("alert");
    const lostWrite = await dropGeometryResponse(page, actions);
    await undo.click();
    await expect(alert).toContainText("Could not undo.");
    let committed = await snapshot(page);
    expect(committed.project.scenes[0]).toEqual(original);
    await expect(redo).toBeDisabled();
    if (rollover) committed = await rollFootprintReceiptLog(page, workspace, actions, lostWrite());
    await page.getByRole("button", { name: "Review latest", exact: true }).click();
    await expect(alert).toHaveCount(0);

    const replay = page.waitForResponse((response) => response.url() === actions);
    await undo.click();
    const response = await replay;
    expect(response.ok()).toBe(true);
    expect(response.request().postDataJSON()).toEqual(lostWrite());
    expect((await response.json()).actorHistoryReplayed).toBe(true);
    await expect(redo).toBeEnabled();
    await expect(undo).toBeDisabled();
    const latest = await snapshot(page);
    expect(latest.revision).toBe(committed.revision);
    expect(latest.project).toEqual(committed.project);

    await redo.click();
    await expect(undo).toBeEnabled();
    await expect(redo).toBeDisabled();
    expect((await snapshot(page)).project.scenes[0]).toEqual({
      ...withFootprint,
      actors: [...withFootprint.actors, ...committed.project.scenes[0].actors.slice(1)],
    });
  });
}
