import { cp } from "node:fs/promises";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { chooseEditingMode, modeTab, sceneSaveState } from "./helpers/scene-controls.mjs";
import { controlTab, desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { historyButton } from "./helpers/history.mjs";
import { stroke, tilePoint } from "./helpers/canvas.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { snapshot, reopenWorld, projectURL } from "./helpers/project.mjs";
import { projectSprite, writeActorFromAnotherClient } from "./helpers/sprites.mjs";

async function placePair(page, workspace) {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Sprites", "keyboard");
  await projectSprite(page, "starter:courier").click();
  for (const x of [4, 7]) {
    const point = await tilePoint(page, x, 6);
    await page.mouse.click(point.x, point.y);
  }
  const rows = page.getByRole("region", { name: "Actors", exact: true }).locator(".scene-actor");
  await expect(rows).toHaveCount(3);
  return rows;
}

for (const { width, height } of desktopSizes) {
  test(`inspect provisional actors by ID at ${width} @platform-parity`, async ({
    page,
    workspace,
    browserName,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    const rows = await placePair(page, workspace);
    const first = rows.nth(1);
    const second = rows.nth(2);
    const highlight = page.locator(".scene-actor-selection");
    const plane = page.locator(".blockout-plane");
    const bounds = await plane.boundingBox();
    await expect(first).toBeEnabled();
    await expect(second).toHaveAttribute("aria-pressed", "true");
    await expect(highlight).toHaveAttribute(
      "data-actor-id",
      await second.getAttribute("data-actor-id"),
    );
    await expect(first.locator("img")).toHaveCSS("image-rendering", "pixelated");
    await first.press("Enter");
    await expectKeyboardFocus(first);
    await expect(highlight).toHaveAttribute(
      "data-actor-id",
      await first.getAttribute("data-actor-id"),
    );
    await expect(second).toHaveAttribute("aria-pressed", "false");
    await expect(projectSprite(page, "starter:courier")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Place sprite", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    const y = page.getByLabel("Y (px)", { exact: true });
    await expect(y).toBeInViewport({ ratio: 1 });
    await expect(y).toHaveValue("48");
    await expect(page.getByText("Save sprites to edit footprints.")).toBeVisible();
    const tab = controlTab(browserName);
    await first.press(tab);
    await expectKeyboardFocus(second);
    await page.keyboard.press(tab);
    await page.keyboard.press(tab);
    await expectKeyboardFocus(y);
    await y.press("ArrowUp");
    await expect(y).toHaveValue("49");
    await expect(first).toContainText("(32, 48) px");
    await y.press("Enter");
    await expect(first).toContainText("(32, 49) px");
    await expect(second).toContainText("(56, 48) px");
    await expectKeyboardFocus(y);
    await page.screenshot({ path: testInfo.outputPath("pair.png") });
    await second.click();
    await expect(y).toHaveValue("48");
    await expect(highlight).toHaveAttribute(
      "data-actor-id",
      await second.getAttribute("data-actor-id"),
    );
    const undo = historyButton(page, "Undo");
    const redo = historyButton(page, "Redo");
    await expect(undo).toHaveAccessibleName("Undo move · Sprites");
    await undo.click();
    await expect(first).toContainText("(32, 48) px");
    await expect(undo).toHaveAccessibleName("Undo place · Sprites");
    await expect(redo).toHaveAccessibleName("Redo move · Sprites");
    await redo.click();
    await expect(first).toContainText("(32, 49) px");
    expect(await plane.boundingBox()).toEqual(bounds);
  });
}

test("saves two placements and the pixel correction in one batch, matching stdio @platform-parity", async ({
  page,
  workspace,
}) => {
  const writes = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/actions") && r.method() === "POST") writes.push(r.postDataJSON());
  });
  const rows = await placePair(page, workspace);
  const before = await snapshot(page);
  const [scene] = before.project.scenes;
  const path = join(workspace.folder, "twin");
  await cp(join(workspace.folder, "threadvale"), path, { recursive: true });
  const ids = await rows.evaluateAll((nodes) => nodes.map((n) => n.dataset.actorId));
  expect(new Set(ids).size).toBe(3);
  await rows.last().click();
  await rows.nth(1).click();
  const y = page.getByLabel("Y (px)", { exact: true });
  await y.fill("");
  await y.pressSequentially("49");
  await y.press("Enter");
  await historyButton(page, "Undo").click();
  await expect(y).toHaveValue("48");
  await historyButton(page, "Redo").click();
  await expect(y).toHaveValue("49");
  expect(writes).toEqual([]);
  expect(await snapshot(page)).toEqual(before);
  const actor = { name: "Courier", sprite: "starter:courier", width: 12, height: 16 };
  const inserts = [
    { ...actor, id: ids[1], x: 32, y: 49 },
    { ...actor, id: ids[2], x: 56, y: 48 },
  ];
  const expected = [...scene.actors, ...inserts];
  const changes = inserts.map((actor) => ({ op: "insert", actorId: actor.id, actor }));
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/project/scenes/*/actions",
    async (route) => {
      await pending;
      await route.continue();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "Save sprites", exact: true }).click();
  try {
    await expect(y).toBeDisabled();
    await expect(rows.nth(1)).toBeDisabled();
  } finally {
    release();
  }
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({
    baseRevision: before.revision,
    artwork: { op: "edit-actors", actorChanges: changes },
  });
  expect((await snapshot(page)).project.scenes[0].actors).toEqual(expected);
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Sprites");
  await expect(rows).toHaveCount(3);
  for (const [i, item] of expected.entries()) {
    await expect(rows.nth(i)).toHaveAttribute("data-actor-id", item.id);
    await expect(rows.nth(i)).toContainText(`(${item.x}, ${item.y}) px`);
  }
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const input = { path, sceneId: scene.id };
    const inspect = () => call("inspect_scene", input);
    const batch = (baseRevision, actorChanges) =>
      call("edit_scene", {
        ...input,
        baseRevision,
        action: "artwork",
        artwork: { op: "edit-actors", actorChanges },
      });
    const initial = await inspect();
    expect(initial.scene.actors).toEqual(scene.actors);
    const saved = await batch(initial.revision, changes);
    expect(saved.project.scenes[0].actors).toEqual(expected);
    const moved = inserts.map(({ id, x, y }) => ({
      op: "move",
      actorId: id,
      position: { x: x - 1, y },
    }));
    await expect(batch(initial.revision, moved)).rejects.toThrow(/changed|stale/i);
    await expect(
      batch(saved.revision, [moved[0], { ...moved[1], position: { x: 149, y: 48 } }]),
    ).rejects.toThrow(/full sprite inside/);
    const unchanged = await inspect();
    expect(unchanged.revision).toBe(saved.revision);
    expect(unchanged.scene.actors).toEqual(expected);
    const shifted = await batch(saved.revision, moved);
    expect(shifted.project.scenes[0].actors).toEqual([
      ...scene.actors,
      ...inserts.map((a) => ({ ...a, x: a.x - 1 })),
    ]);
  });
});

test("rejects invalid group offsets, cancels edits and commits once on blur @platform-parity", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const rows = await placePair(page, workspace);
  await page.getByLabel("Sprite canvas", { exact: true }).press("m");
  await stroke(page, 3, 5, 8, 8);
  await page.mouse.up();
  await expect(page.locator(".scene-actor-selection")).toHaveCount(2);
  const x = page.getByLabel("Offset X (px)", { exact: true });
  const undo = historyButton(page, "Undo");
  await expect(x).toHaveAttribute("min", "-32");
  await expect(x).toHaveAttribute("max", "92");
  for (const value of ["", "-33", "93", "-1.5"]) {
    await x.fill(value);
    await x.press("Enter");
    await expect(x).toHaveAttribute("aria-invalid", "true");
    await expect(x).toHaveAccessibleDescription("Use whole pixels from -32 to 92.");
    await expect(undo).toHaveAccessibleName("Undo place · Sprites");
    await expect(rows).toHaveText([/73, 66/, /32, 48/, /56, 48/]);
  }
  await page.screenshot({ path: testInfo.outputPath("bounds.png") });
  await x.press("Escape");
  await expect(x).toBeFocused();
  await expect(x).toHaveValue("0");
  await x.fill("7");
  await x.press("Escape");
  await x.press("Tab");
  await expect(undo).toHaveAccessibleName("Undo place · Sprites");
  await x.fill("");
  await x.pressSequentially("-1");
  await x.press("Tab");
  await expect(x).toHaveValue("0");
  await expect(rows).toHaveText([/73, 66/, /31, 48/, /55, 48/]);
  await undo.click();
  await expect(rows).toHaveText([/73, 66/, /32, 48/, /56, 48/]);
  await historyButton(page, "Redo").click();
  await expect(rows).toHaveText([/73, 66/, /31, 48/, /55, 48/]);
  await x.fill("1");
  await x.press("Enter");
  await x.press("Enter");
  await rows.nth(1).click();
  await expect(rows).toHaveText([/73, 66/, /32, 48/, /56, 48/]);
  const y = page.getByLabel("Y (px)", { exact: true });
  await y.fill("47");
  await rows.last().click();
  await expect(y).toHaveValue("48");
  await expect(rows.nth(1)).toContainText("32, 47");
  await y.fill("-1");
  await rows.first().click();
  await expect(y).toHaveValue("66");
  await expect(rows.last()).toContainText("56, 48");
  await undo.click();
  await expect(rows.nth(1)).toContainText("32, 48");
});

test("retains selected actor and unsaved pixels on revision rejection @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    const [actor] = scene.actors;
    actor.footprint = { x: 1, y: 4, width: 8, height: 8 };
    actor.name = "Very long identical name for both couriers on the same tile";
    scene.actors.push({ ...actor, id: "other" });
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Sprites");
  const rows = page.locator(".scene-actor");
  const first = rows.first();
  await first.click();
  await expect(first).toHaveAccessibleDescription("Actor 1, courier");
  await expect(rows.last()).toHaveAccessibleDescription("Actor 2, other");
  await expect(page.locator(".scene-actor-selection")).toHaveAttribute("data-actor-id", "courier");
  await expect(historyButton(page, "Undo")).toBeDisabled();
  const x = page.getByLabel("X (px)", { exact: true });
  const properties = page.getByRole("button", { name: "Actor properties…", exact: true });
  await properties.press("Enter");
  await page.getByRole("dialog", { name: "Move actor" }).press("Escape");
  await expect(properties).toBeFocused();
  await x.fill("-2");
  await x.press("Enter");
  await expect(historyButton(page, "Undo")).toBeDisabled();
  await x.press("Escape");
  await expect(x).toHaveValue("73");
  await x.press("ArrowUp");
  await x.press("ArrowUp");
  await x.press("Enter");
  await expect(first).toContainText("75, 66");
  const actions = new URL("./api/project/scenes/willow-bank/actions", projectURL(page)).href;
  await writeActorFromAnotherClient(page, actions, {
    op: "move-actor",
    actorId: "courier",
    position: { x: 48, y: 66 },
  });
  const saved = await snapshot(page);
  const save = page.getByRole("button", { name: "Save sprites", exact: true });
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Sprites changed on disk");
  await expect(modeTab(page, "Sprites")).toHaveAccessibleDescription("Unsaved changes");
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(x).toHaveValue("75");
  await expect(page.getByText("Footprint 8 × 8 px at (1, 4)")).toBeVisible();
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Sprites changed on disk");
  expect(await snapshot(page)).toEqual(saved);
  await historyButton(page, "Undo").click();
  await expect(x).toHaveValue("48");
  await expect(save).toBeDisabled();
  await x.fill("49");
  await x.press("Enter");
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const [original, other] = saved.project.scenes[0].actors;
  expect((await snapshot(page)).project.scenes[0].actors).toEqual([{ ...original, x: 49 }, other]);
});

test("unfinished coordinates guard close and finish on browser navigation @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Sprites");
  const first = page.locator(".scene-actor").first();
  await first.click();
  const x = page.getByLabel("X (px)", { exact: true });
  const guarded = () =>
    page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
  const undo = historyButton(page, "Undo");
  await x.fill("74");
  await expect(first).toContainText("(73, 66) px");
  expect(await guarded()).toBe(true);
  await expect(sceneSaveState(page)).toHaveText("Editing position");
  await expect(undo).toBeDisabled();
  await page.goBack();
  await expect(modeTab(page, "Blockout")).toHaveAttribute("aria-selected", "true");
  await page.goForward();
  await expect(modeTab(page, "Sprites")).toHaveAttribute("aria-selected", "true");
  await expect(x).toHaveValue("74");
  await expect(first).toContainText("(74, 66) px");
  await expect(undo).toHaveAccessibleName("Undo move · Sprites");
  await undo.click();
  await expect(x).toHaveValue("73");
  await expect(undo).toBeDisabled();
  expect(await guarded()).toBe(false);
  await x.fill("-3");
  expect(await guarded()).toBe(true);
  await x.press("Escape");
  expect(await guarded()).toBe(false);
  await expect(sceneSaveState(page)).toHaveText("Saved");
  await x.fill("75");
  await chooseEditingMode(page, "Artwork");
  await chooseEditingMode(page, "Sprites");
  await expect(x).toHaveValue("75");
  expect((await snapshot(page)).project.scenes[0].actors[0].x).toBe(73);
});

test("a blur commit keeps a distant row under the pointer @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    const [first] = scene.actors;
    scene.actors = Array.from({ length: 20 }, (_, i) => ({ ...first, id: "actor-" + i }));
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Sprites");
  const rows = page.locator(".scene-actor");
  await rows.first().click();
  const x = page.getByLabel("X (px)", { exact: true });
  await x.fill("74");
  await rows.last().scrollIntoViewIfNeeded();
  await rows.last().click();
  await expect(rows.first()).toContainText("(74, 66) px");
  await expect(rows.last()).toHaveAttribute("aria-pressed", "true");
  await expect(rows.last()).toBeInViewport({ ratio: 1 });
  await expect(x).toHaveValue("73");
  await expect(page.locator(".scene-actor-selection")).toHaveAttribute("data-actor-id", "actor-19");
});

test("Save accepts a valid coordinate on the first click and keeps other drafts visible @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const save = page.getByRole("button", { name: "Save sprites", exact: true });
  const x = page.getByLabel("X (px)", { exact: true });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Sprites");
  await page.locator(".scene-actor").first().click();
  await x.fill("74");
  await expect(save).toBeEnabled();
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect((await snapshot(page)).project.scenes[0].actors[0].x).toBe(74);
  await chooseEditingMode(page, "Blockout");
  const tile = await tilePoint(page, 2, 2);
  await page.mouse.click(tile.x, tile.y);
  await chooseEditingMode(page, "Artwork");
  await page.getByRole("button", { name: "Add artwork layer" }).click();
  await chooseEditingMode(page, "Sprites");
  await page.locator(".scene-actor").first().click();
  await x.fill("75");
  await expect(sceneSaveState(page)).toHaveText("Blockout, Artwork unsaved");
  await x.press("Enter");
  await expect(sceneSaveState(page)).toHaveText("Blockout, Artwork, Sprites unsaved");
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Sprites saved · Blockout, Artwork unsaved");
  await x.fill("76");
  await expect(sceneSaveState(page)).toHaveText("Sprites saved · Blockout, Artwork unsaved");
  await x.press("Escape");
  expect((await snapshot(page)).project.scenes[0].actors[0].x).toBe(75);
});
