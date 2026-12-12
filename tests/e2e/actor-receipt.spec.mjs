import { readFile, writeFile } from "node:fs/promises";
import { tilePoint } from "./helpers/canvas.mjs";
import { chooseEditingMode, modeTab, showSceneInspector } from "./helpers/scene-controls.mjs";
import { projectSprite } from "./helpers/sprites.mjs";
import { desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { snapshot } from "./helpers/project.mjs";
import { historyButton } from "./helpers/history.mjs";

test("review and reverse a committed actor batch @platform-parity", async ({
  page,
  workspace,
}, info) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.actors.push({
      ...scene.actors[0],
      id: "courier-two",
      x: 104,
      footprint: { x: 1, y: 8, width: 8, height: 8 },
    });
    scene.tileLayers = [
      { id: "floor", name: "Floor", tiles: [] },
      { id: "roof", name: "Roof", tiles: [] },
    ];
  });
  const before = await snapshot(page);
  const path = join(workspace.folder, "threadvale");
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const saved = await call("edit_scene", {
      path,
      sceneId: "willow-bank",
      baseRevision: before.revision,
      action: "artwork",
      artwork: {
        op: "edit-actors",
        historyWriteId: "move-courier",
        actorChanges: [{ op: "move", actorId: "courier-two", position: { x: 104, y: 50 } }],
      },
    });
    expect(saved.actorBatchUndo).toHaveLength(1);
    await page.reload();
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").click();
    await page.getByRole("tab", { name: "Sprites" }).click();
    await expect(historyButton(page, "Undo")).toBeDisabled();
    await expect(page.getByRole("status", { name: "Scene save state" })).toContainText("Saved");
    await page.screenshot({ path: info.outputPath("saved.png") });
    const [receipt] = saved.actorReceipts;
    expect(receipt).toMatchObject({
      origin: "MCP",
      sceneId: "willow-bank",
      baseRevision: before.revision,
      revision: saved.revision,
      operation: "edit-actors",
      effects: [{ actorId: "courier-two", before: { x: 104, y: 66 }, after: { x: 104, y: 50 } }],
    });
    expect((await snapshot(page)).actorReceipts).toEqual(saved.actorReceipts);
    const change = button("Agent change");
    const revert = button("Revert this change");
    const dialog = page.getByRole("dialog", { name: "Saved changes" });
    const manifest = () => readFile(join(path, "project.json"), "utf8");
    const committed = await manifest();
    expect(committed).not.toContain(receipt.id);
    await change.press("Enter");
    await expectKeyboardFocus(button("Close"));
    await expect(dialog).toContainText("Courier · courier-two");
    await expect(dialog).toContainText("(104, 66) px");
    await expect(dialog).toContainText("(104, 50) px");
    await expect(dialog).toContainText("footprint 8 × 8 px");
    await page.screenshot({ path: info.outputPath("review.png") });
    await dialog.locator("summary").press("Space");
    await expect(dialog).toContainText(saved.revision);
    for (const size of desktopSizes) {
      await page.setViewportSize(size);
      await expect(revert).toBeInViewport({ ratio: 1 });
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expectKeyboardFocus(change);
    expect(await manifest()).toBe(committed);
    await chooseEditingMode(page, "Blockout");
    const point = await tilePoint(page, 3, 2);
    await page.mouse.click(point.x, point.y);
    await expect(modeTab(page, "Blockout")).toHaveAccessibleDescription("Unsaved changes");
    await button("Save blockout").click();
    await expect(modeTab(page, "Blockout")).not.toHaveAccessibleDescription("Unsaved changes");
    await expect(button("Save blockout")).toBeDisabled();
    const intervening = await snapshot(page);
    expect(intervening.revision).not.toEqual(saved.revision);
    await chooseEditingMode(page, "Artwork");
    await button("Add artwork layer").click();
    await expect(modeTab(page, "Artwork")).toHaveAccessibleDescription("Unsaved changes");
    const undo = historyButton(page, "Undo");
    const undoName = await undo.getAttribute("aria-label");
    const requests = [];
    await page.route("**/api/project/revert-actor-change", async (route) => {
      requests.push(route.request().postDataJSON());
      if (requests.length === 1) {
        const response = await route.fetch();
        expect(response.ok()).toBe(true);
        await route.abort();
      } else await route.continue();
    });
    await change.click();
    await revert.press("Enter");
    const completed = button("Reverted change");
    await expect(completed).toBeFocused();
    expect(requests).toEqual(
      Array(2).fill({
        baseRevision: intervening.revision,
        sceneId: "willow-bank",
        receiptId: receipt.id,
      }),
    );
    await expect(modeTab(page, "Artwork")).toHaveAccessibleDescription("Unsaved changes");
    await expect(undo).toHaveAccessibleName(undoName);
    const reversed = await snapshot(page);
    expect(reversed.project.scenes[0].actors).toEqual(before.project.scenes[0].actors);
    expect(reversed.project.scenes[0].blockout).toEqual(intervening.project.scenes[0].blockout);
    expect(reversed.actorReceipts).toHaveLength(2);
    expect(reversed.actorReceipts[0]).toMatchObject({
      origin: "Editor",
      operation: "revert",
      reverts: receipt.id,
      baseRevision: intervening.revision,
      revision: reversed.revision,
    });
    await undo.click();
    await expect(modeTab(page, "Artwork")).not.toHaveAccessibleDescription("Unsaved changes");
    const duplicate = await call("revert_actor_change", { path, ...requests[0] });
    expect(duplicate.actorHistoryReplayed).toBe(true);
    expect(duplicate.actorReceipts).toEqual(reversed.actorReceipts);
    expect(duplicate.revision).toEqual(reversed.revision);
    await page.reload();
    await completed.click();
    await expect(dialog).toContainText("Editor · Reverted sprite edit");
    await page.keyboard.press("Escape");
    const redone = await call("revert_actor_change", {
      path,
      receiptId: reversed.actorReceipts[0].id,
      baseRevision: reversed.revision,
      sceneId: "willow-bank",
    });
    expect(redone.project).toEqual(intervening.project);
    expect(redone.revision).not.toEqual(intervening.revision);
    expect((await snapshot(page)).actorReceipts).toEqual(redone.actorReceipts);
    const reopened = await call("open_project", { path });
    expect(reopened.project).toEqual(redone.project);
    expect(reopened.actorReceipts).toEqual(redone.actorReceipts);
  });
});

test("decline overlapping drafts, stale reversals and conflicting actor batches @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const initial = await snapshot(page);
  const path = join(workspace.folder, "threadvale");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const change = button("Agent change");
  const revert = button("Revert this change");
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const move = (baseRevision, x) =>
      call("edit_scene", {
        path,
        sceneId: "willow-bank",
        baseRevision,
        action: "artwork",
        artwork: {
          op: "edit-actors",
          actorChanges: [{ op: "move", actorId: "courier", position: { x, y: 66 } }],
        },
      });
    const first = await move(initial.revision, 57);
    const request = {
      path,
      sceneId: "willow-bank",
      baseRevision: first.revision,
      receiptId: first.actorReceipts[0].id,
    };
    await change.click();
    await expect(revert).toBeEnabled();
    await page.keyboard.press("Escape");
    await button("Open scene").click();
    await chooseEditingMode(page, "Sprites");
    await projectSprite(page, "starter:courier").click();
    const p = await tilePoint(page, 3, 2);
    await page.mouse.click(p.x, p.y);
    await change.click();
    await expect(revert).toBeEnabled();
    await page.keyboard.press("Escape");
    await page.locator('.scene-actor[data-actor-id="courier"]').click();
    const x = page.getByLabel("X (px)", { exact: true });
    await x.press("ArrowUp");
    await x.press("Enter");
    await change.click();
    await expect(page.getByRole("dialog")).toContainText("Save or resolve the Sprites draft");
    await expect(revert).toHaveCount(0);
    await page.keyboard.press("Escape");
    await historyButton(page, "Undo").click();
    await change.click();
    const second = await move(first.revision, 41);
    await revert.click();
    await expect(page.getByRole("alert")).toContainText("Another writer");
    await expect(call("revert_actor_change", request)).rejects.toThrow(/changed on disk/);
    await expect(
      call("revert_actor_change", { ...request, baseRevision: second.revision }),
    ).rejects.toThrow(/sprite changed/);
    expect((await snapshot(page)).revision).toBe(second.revision);
    await page.keyboard.press("Escape");
    await page.reload();
    await change.click();
    await page.getByRole("combobox", { name: "Compare change" }).selectOption(request.receiptId);
    await expect(page.getByRole("dialog")).toContainText("A sprite changed");
    await expect(revert).toHaveCount(0);
  });
});

test("unidentified saves offer comparison without agent attribution @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const file = join(workspace.folder, "threadvale", "project.json");
  const project = JSON.parse(await readFile(file, "utf8"));
  project.scenes[0].actors[0].x = 41;
  project.actorReceipts = [{ origin: "MCP", sceneId: "willow-bank" }];
  const changed = JSON.stringify(project);
  await writeFile(file, changed);
  const external = page.getByRole("button", { name: "External save" });
  await external.click();
  await expect(page.getByRole("dialog")).toContainText("Willow Bank · sprites");
  await expect(page.getByRole("button", { name: "Revert this change" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(external).toBeFocused();
  expect(await readFile(file, "utf8")).toBe(changed);
});

test("compare unsupported sprite properties on a narrow World @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorld(page, workspace);
  const { revision } = await snapshot(page);
  const path = join(workspace.folder, "threadvale");
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const saved = await call("edit_scene", {
      path,
      sceneId: "willow-bank",
      baseRevision: revision,
      action: "artwork",
      artwork: {
        op: "edit-actor",
        actorId: "courier",
        position: { x: 73, y: 66 },
        footprint: { x: 2, y: 8, width: 6, height: 8 },
      },
    });
    const change = page.getByRole("button", { name: "Agent change" });
    await expect(change).toBeInViewport({ ratio: 1 });
    await change.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("no footprint → footprint 6 × 8 px");
    await expect(dialog).toContainText("Only sprite batches have a guarded inverse.");
    await expect(dialog.getByRole("button", { name: "Revert this change" })).toHaveCount(0);
    await dialog.locator("summary").click();
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(change).toBeFocused();
    expect((await snapshot(page)).revision).toEqual(saved.revision);
  });
});

for (const operation of ["Sprites draft", "room resize"]) {
  test(`retain an agent receipt when retrying a saved ${operation} @platform-parity`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    const initial = await snapshot(page);
    const path = join(workspace.folder, "threadvale");
    const button = (name) => page.getByRole("button", { name, exact: true });
    await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
      const edited = await call("edit_scene", {
        path,
        sceneId: "willow-bank",
        baseRevision: initial.revision,
        action: "artwork",
        artwork: {
          op: "edit-actors",
          actorChanges: [{ op: "move", actorId: "courier", position: { x: 57, y: 66 } }],
        },
      });
      const change = button("Agent change");
      await expect(change).toBeVisible();
      await button("Open scene").click();
      const requests = [];
      await page.route("**/api/project/scenes/*/actions", async (route) => {
        requests.push(route.request().postDataJSON());
        if (requests.length === 1) {
          const response = await route.fetch();
          expect(response.ok()).toBe(true);
          await route.abort();
        } else await route.continue();
      });
      if (operation === "room resize") {
        await showSceneInspector(page, "Details");
        await button("Resize room…").click();
        const dialog = page.getByRole("dialog", { name: "Resize room" });
        await dialog.getByLabel("Width (tiles)").fill("23");
        await dialog.getByLabel("Keep corner fixed").selectOption("top-left");
        await dialog.getByRole("button", { name: "Resize room" }).click();
        await expect(dialog).toBeHidden();
        await expect(historyButton(page, "Undo")).toHaveAccessibleName("Undo resize · Scene");
      } else {
        await chooseEditingMode(page, "Sprites");
        await projectSprite(page, "starter:courier").click();
        const p = await tilePoint(page, 3, 2);
        await page.mouse.click(p.x, p.y);
        await expect(modeTab(page, "Sprites")).toHaveAccessibleDescription("Unsaved changes");
        await button("Save sprites").click();
        await expect(modeTab(page, "Sprites")).not.toHaveAccessibleDescription("Unsaved changes");
      }
      expect(requests).toHaveLength(2);
      expect(requests[1]).toEqual(requests[0]);
      const saved = await snapshot(page);
      expect(saved.actorReceipts).toEqual(edited.actorReceipts);
      const room = saved.project.scenes[0];
      if (operation === "room resize") {
        expect(room.width).toBe(23);
        expect(room.actors).toEqual(edited.project.scenes[0].actors);
      } else expect(room.actors).toHaveLength(2);
      await expect(change).toBeVisible();
      await change.click();
      await button("Revert this change").click();
      await expect(button("Reverted change")).toBeFocused();
      const reversed = await snapshot(page);
      expect(reversed.project.scenes[0].actors).toEqual([
        initial.project.scenes[0].actors[0],
        ...room.actors.slice(1),
      ]);
      expect(reversed.project.scenes[0].width).toBe(room.width);
      expect(reversed.actorReceipts[0].reverts).toEqual(edited.actorReceipts[0].id);
    });
  });
}

for (const op of ["move", "remove"]) {
  test(`guard a sprite ${op} inverse against room shrinkage @platform-parity`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    const before = await snapshot(page);
    const path = join(workspace.folder, "threadvale");
    await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
      const target = { path, sceneId: "willow-bank" };
      const moved = await call("edit_scene", {
        ...target,
        baseRevision: before.revision,
        action: "artwork",
        artwork: {
          op: "edit-actors",
          actorChanges: [
            { op, actorId: "courier", ...(op === "move" && { position: { x: 17, y: 66 } }) },
          ],
        },
      });
      const [receipt] = moved.actorReceipts;
      const resize = (baseRevision, width) =>
        call("edit_scene", {
          ...target,
          action: "resize",
          baseRevision,
          size: { width, height: 14, anchor: "top-left" },
        });
      const small = await resize(moved.revision, 8);
      const problem = "The original sprite would not fit in this room.";
      expect(small.actorReceipts).toEqual([{ ...receipt, blocked: problem }]);
      await page.reload();
      const button = (name) => page.getByRole("button", { name, exact: true });
      await button("Agent change").click();
      await expect(page.getByRole("dialog")).toContainText(problem);
      await expect(button("Revert this change")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(
        call("revert_actor_change", {
          ...target,
          receiptId: receipt.id,
          baseRevision: small.revision,
        }),
      ).rejects.toThrow(/would not fit/);
      expect((await snapshot(page)).revision).toBe(small.revision);
      const roomy = await resize(small.revision, 22);
      expect(roomy.actorReceipts).toEqual([receipt]);
      await page.reload();
      await button("Agent change").click();
      await button("Revert this change").click();
      await expect(button("Reverted change")).toBeFocused();
      const restored = await snapshot(page);
      expect(restored.project.scenes[0].width).toBe(22);
      expect(restored.project.scenes[0].actors).toEqual(before.project.scenes[0].actors);
    });
  });
}
