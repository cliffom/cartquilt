import { historyButton } from "./helpers/history.mjs";
import {
  chooseEditingMode,
  chooseCollisionBrush,
  openCellInfo,
  chooseWorkbenchOption,
  sceneTypeField,
  sceneCommands,
  sceneDraftState,
  sceneSaveState,
  showSceneInspector,
  switchScene,
} from "./helpers/scene-controls.mjs";
import { readFile } from "node:fs/promises";
import { expect, openWorld, test } from "./fixtures.mjs";
import {
  blockoutPixel,
  scenePixel,
  stroke,
  terrainPreviewAlpha,
  tilePoint,
} from "./helpers/canvas.mjs";
import { confirmAction, save } from "./helpers/dialogs.mjs";
import { projectURL, reopenWorld, snapshot } from "./helpers/project.mjs";

test("paints and undoes an entire real stroke, retains a failed save, and reopens the saved geometry", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace);
  const map = page.getByLabel("World map canvas");
  const willow = map.getByRole("button", { name: "Willow Bank" });
  await willow.press("ArrowRight");
  await page.getByRole("button", { name: "Zoom out" }).click();
  const transform = await map.locator(".world-plane").getAttribute("style");
  await page.getByRole("button", { name: "Open scene" }).click();
  await expect(page.locator(".scene-desk h2")).toBeFocused();
  const canvas = page.getByLabel("Blockout canvas");
  const saveBlockout = page.getByRole("button", { name: "Save blockout" });
  const before = await snapshot(page);

  await stroke(page, 1, 2, 6, 2);
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBeGreaterThan(0);
  await expect(saveBlockout).toBeDisabled();
  await page.mouse.up();
  await expect(saveBlockout).toBeEnabled();
  await canvas.press("Control+z");
  await expect(saveBlockout).toBeDisabled();
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBe(0);
  await expect.poll(() => blockoutPixel(page, 6, 2)).toBe(0);
  await historyButton(page, "Redo").click();
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBeGreaterThan(0);

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.locator(".blockout-viewport")).toBeInViewport();
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Water", exact: true }).click();
  await stroke(page, 2, 4, 2, 6);
  await page.mouse.up();

  await page.route(
    "**/api/project/scenes/willow-bank/blockout",
    (route) => route.fulfill({ status: 503, body: "Service temporarily unavailable" }),
    { times: 1 },
  );
  await saveBlockout.click();
  await expect(page.getByRole("alert")).toContainText("Service temporarily unavailable");
  await expect(sceneDraftState(page)).toBeVisible();
  await expect.poll(() => blockoutPixel(page, 2, 5)).toBeGreaterThan(0);
  expect(await snapshot(page)).toEqual(before);

  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(willow).toBeFocused();
  await expect(willow).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".world-plane")).toHaveAttribute("style", transform);
  await willow.dblclick();
  await expect(sceneDraftState(page)).toBeVisible();
  await saveBlockout.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const saved = await snapshot(page);
  const target = saved.project.scenes[0];
  expect(target).toMatchObject({
    ...before.project.scenes[0],
    blockout: {
      profile: "top-down",
      terrain: [
        { kind: "blocked", x: 1, y: 2, width: 6, height: 1 },
        { kind: "water", x: 2, y: 4, width: 1, height: 3 },
      ],
    },
  });
  expect(saved.project.scenes[1]).toEqual(before.project.scenes[1]);
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await expect.poll(() => blockoutPixel(page, 2, 5)).toBeGreaterThan(0);
  await expect(saveBlockout).toBeDisabled();
  await expect(canvas).toHaveCSS("image-rendering", "pixelated");
  expect(await snapshot(page)).toEqual(saved);

  await canvas.focus();
  await expect(canvas).toBeFocused();
  await canvas.press("ArrowRight");
  await canvas.press("Enter");
  await expect(saveBlockout).toBeEnabled();
  await expect.poll(() => blockoutPixel(page, 1, 0)).toBeGreaterThan(0);
  await canvas.press("Control+z");
  await expect(saveBlockout).toBeDisabled();
  await expect.poll(() => blockoutPixel(page, 1, 0)).toBe(0);

  await canvas.press("e");
  await stroke(page, 1, 2, 6, 2);
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBe(0);
  await canvas.press("Escape");
  await page.mouse.up();
  await expect(saveBlockout).toBeDisabled();
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBeGreaterThan(0);
  await stroke(page, 1, 2, 6, 2);
  await page.mouse.up();
  await expect(saveBlockout).toBeEnabled();
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBe(0);
  await canvas.press("Control+z");
  await expect(saveBlockout).toBeDisabled();
  await historyButton(page, "Redo").click();
  await saveBlockout.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await expect.poll(() => blockoutPixel(page, 2, 5)).toBeGreaterThan(0);
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBe(0);
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual([
    { kind: "water", x: 2, y: 4, width: 1, height: 3 },
  ]);
});

test("keeps a blockout draft when another writer saves a different stroke @platform-parity", async ({
  page,
  context,
  workspace,
}) => {
  await openWorld(page, workspace);
  const other = await context.newPage();
  await other.goto(page.url());
  for (const tab of [page, other]) {
    await tab.getByRole("button", { name: "Open scene" }).click();
  }
  await stroke(page, 1, 2, 3, 2);
  await page.mouse.up();
  await other.setViewportSize({ width: 1024, height: 768 });
  for (let i = 0; i < 3; i++) await other.getByRole("button", { name: "Zoom in" }).click();
  const viewport = other.locator(".blockout-viewport");
  const offset = (locator) => locator.evaluate((v) => [v.scrollLeft, v.scrollTop]);
  await viewport.evaluate((v) => {
    const p = v.querySelector(".blockout-plane");
    v.scrollBy(
      p.getBoundingClientRect().x - v.getBoundingClientRect().x + 20,
      p.getBoundingClientRect().y - v.getBoundingClientRect().y + 40,
    );
  });
  await stroke(other, 1, 4, 3, 4);
  await other.mouse.up();
  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  await other.getByRole("button", { name: "Save blockout" }).click();
  await expect(other.getByRole("alert")).toContainText("Another writer saved");
  await expect(sceneDraftState(other)).toBeVisible();
  await expect.poll(() => blockoutPixel(other, 2, 4)).toBeGreaterThan(0);
  const camera = await offset(viewport);
  const launcher = other.getByRole("button", { name: "Review blockout conflict" });
  await launcher.click();
  const comparison = (caption) =>
    other.locator("figure").filter({ hasText: caption }).locator(".blockout-terrain");
  const latest = comparison("Saved blockout at conflict");
  const draft = comparison("Your blockout draft");
  // A visible preview canvas can still be waiting for its first resize-driven paint.
  await expect.poll(() => terrainPreviewAlpha(latest, 2.5, 2.5)).toBeGreaterThan(0);
  expect(await terrainPreviewAlpha(latest, 2.5, 4.5)).toBe(0);
  const shared = other.getByRole("group", { name: "Comparison canvas" });
  await shared.evaluate((v) => v.scrollTo(70, 90));
  expect(await offset(shared)).toEqual([70, 90]);
  await other.getByRole("radio", { name: "Draft" }).click();
  expect(await offset(shared)).toEqual([70, 90]);
  await expect.poll(() => terrainPreviewAlpha(draft, 2.5, 4.5)).toBeGreaterThan(0);
  expect(await terrainPreviewAlpha(draft, 2.5, 2.5)).toBe(0);
  const pending = other.waitForEvent("download");
  await other.getByRole("button", { name: "Download draft" }).press("Enter");
  const copy = JSON.parse(await readFile(await (await pending).path(), "utf8"));
  expect(copy.blockout.terrain).toEqual([{ kind: "blocked", x: 1, y: 4, width: 3, height: 1 }]);
  await other.getByRole("button", { name: "Defer" }).click();
  await expect(launcher).toBeFocused();
  expect(await offset(viewport)).toEqual(camera);
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 1, y: 2, width: 3, height: 1 },
  ]);
});

test("paints a scrolled tile and recovers when the successful save response is lost", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  const viewport = page.locator(".blockout-viewport");
  const zoom = page.getByRole("button", { name: "Zoom in" });
  await zoom.click();
  await zoom.click();
  await zoom.click();
  const cameraOffset = () => viewport.evaluate((el) => ({ x: el.scrollLeft, y: el.scrollTop }));
  await viewport.evaluate((el) => el.scrollTo(180, 125));
  const scrolled = await cameraOffset();
  expect(scrolled.x).toBeGreaterThan(0);
  expect(scrolled.y).toBeGreaterThan(0);
  await stroke(page, 12, 7, 14, 7);
  await page.mouse.up();
  await expect.poll(() => blockoutPixel(page, 13, 7)).toBeGreaterThan(0);
  await page.route(
    "**/api/project/scenes/willow-bank/blockout",
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  const save = page.getByRole("button", { name: "Save blockout" });
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save blockout");
  const committed = await snapshot(page);
  expect(committed.project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 12, y: 7, width: 3, height: 1 },
  ]);
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect(await snapshot(page)).toEqual(committed);
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await page.getByRole("button", { name: "Open scene" }).click();
  await expect.poll(cameraOffset).toEqual(scrolled);
  await expect.poll(() => blockoutPixel(page, 13, 7)).toBeGreaterThan(0);
});

test("saves an undo after a committed save loses its response", async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  const canvas = page.getByLabel("Blockout canvas");
  const save = page.getByRole("button", { name: "Save blockout" });
  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  await page.route(
    "**/api/project/scenes/willow-bank/blockout",
    async (route) => {
      await expect(await route.fetch()).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Could not save blockout");
  const committed = await snapshot(page);
  expect(committed.project.scenes[0].blockout.terrain).toHaveLength(1);

  await canvas.press("Control+z");
  await expect.poll(() => blockoutPixel(page, 3, 2)).toBe(0);
  await expect(page.getByText("Save outcome unconfirmed")).toBeVisible();
  await expect(save).toBeEnabled();
  expect(
    await page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }),
  ).toBe(true);
  expect(await snapshot(page)).toEqual(committed);

  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect((await snapshot(page)).project.scenes[0].blockout.terrain ?? []).toEqual([]);
  await expect(save).toBeDisabled();
  await canvas.press("Control+Shift+z");
  await expect.poll(() => blockoutPixel(page, 3, 2)).toBeGreaterThan(0);
  await expect(save).toBeEnabled();
});

test("refreshes the revision after another scene is saved without losing the draft or undo", async ({
  page,
  context,
  workspace,
}) => {
  await openWorld(page, workspace);
  const other = await context.newPage();
  await other.goto(page.url());
  await page.getByRole("button", { name: "Open scene" }).click();
  await other.getByRole("button", { name: "Loom Yard", exact: true }).last().dblclick();
  await expect(other.locator(".scene-desk h2")).toHaveText("Loom Yard");

  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  await stroke(other, 2, 4, 5, 4);
  await other.mouse.up();
  await other.getByRole("button", { name: "Save blockout" }).click();
  await expect(sceneSaveState(other)).toHaveText("Saved");
  const latest = await snapshot(other);

  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const saved = await snapshot(page);
  expect(saved.project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 1, y: 2, width: 4, height: 1 },
  ]);
  expect(saved.project.scenes[1]).toEqual(latest.project.scenes[1]);
  const canvas = page.getByLabel("Blockout canvas");
  await canvas.press("Control+z");
  await expect.poll(() => blockoutPixel(page, 3, 2)).toBe(0);
  await expect(sceneDraftState(page)).toBeVisible();
  expect(await snapshot(page)).toEqual(saved);
  await canvas.press("Control+Shift+z");
  await expect(sceneSaveState(page)).toHaveText("Saved");
});

test("defers the save shortcut until the active stroke commits", async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  await stroke(page, 1, 4, 4, 4);
  const canvas = page.getByLabel("Blockout canvas");
  const save = page.getByRole("button", { name: "Save blockout" });
  const requests = [];
  page.on("request", (req) => {
    if (req.method() === "PUT" && req.url().endsWith("/willow-bank/blockout"))
      requests.push(req.postDataJSON());
  });
  await canvas.press("Control+s");
  await expect(save).toBeEnabled();
  expect(requests).toHaveLength(0);
  await page.mouse.up();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect(requests).toHaveLength(1);
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 1, y: 2, width: 4, height: 1 },
    { kind: "blocked", x: 1, y: 4, width: 4, height: 1 },
  ]);
  await canvas.press("Control+z");
  await expect.poll(() => blockoutPixel(page, 2, 4)).toBe(0);
  await expect.poll(() => blockoutPixel(page, 2, 2)).toBeGreaterThan(0);
});

test("a scene metadata save keeps the original baseline for a conflicting blockout draft", async ({
  page,
  context,
  workspace,
}) => {
  await openWorld(page, workspace);
  const other = await context.newPage();
  await other.goto(page.url());
  await page.getByRole("button", { name: "Open scene" }).click();
  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  await switchScene(page, "Loom Yard");
  await stroke(page, 1, 3, 4, 3);
  await page.mouse.up();

  await other
    .locator(".world-sidebar")
    .getByRole("button", { name: "Loom Yard", exact: true })
    .click();
  await other.getByRole("button", { name: "Open scene" }).click();
  await other.getByRole("button", { name: "Water", exact: true }).click();
  await stroke(other, 1, 5, 4, 5);
  await other.mouse.up();
  await other.getByRole("button", { name: "Save blockout" }).click();
  await expect(sceneSaveState(other)).toHaveText("Saved");
  const external = (await snapshot(other)).project.scenes[1].blockout;

  await switchScene(page, "Willow Bank");
  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  await switchScene(page, "Loom Yard");
  await showSceneInspector(page, "Details");
  await sceneCommands(page).getByRole("button", { name: "Rename scene…", exact: true }).click();
  const rename = page.getByRole("dialog", { name: "Rename scene" });
  await rename.getByLabel("Name", { exact: true }).fill("Loom Court");
  await save(rename);
  await expect(page.locator(".scene-desk h2")).toHaveText("Loom Court");

  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved this blockout.");
  await expect(sceneDraftState(page)).toBeVisible();
  await expect.poll(() => blockoutPixel(page, 3, 3)).toBeGreaterThan(0);
  expect((await snapshot(other)).project.scenes[1]).toMatchObject({
    name: "Loom Court",
    blockout: external,
  });
});

test("saves an intact scene and retains a deleted scene's draft for download", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  await stroke(page, 1, 2, 4, 2);
  await page.mouse.up();
  await switchScene(page, "Loom Yard");
  await stroke(page, 2, 4, 5, 4);
  await page.mouse.up();
  await switchScene(page, "Willow Bank");

  const before = await snapshot(page);
  await expect(
    await page.request.post(
      new URL("./api/project/scenes/loom-yard/actions", projectURL(page)).href,
      {
        data: { action: "delete", baseRevision: before.revision },
      },
    ),
  ).toBeOK();

  await page.getByRole("button", { name: "Save blockout" }).click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const disk = await snapshot(page);
  expect(disk.project.scenes).toHaveLength(1);
  expect(disk.project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 1, y: 2, width: 4, height: 1 },
  ]);
  const drafts = page.getByRole("region", { name: "Detached blockout drafts" });
  await expect(drafts.getByText("Loom Yard", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Switch project", exact: true }).click();
  const switcher = page.getByRole("dialog", { name: "Switch project" });
  await expect(switcher).toContainText("Review Detached drafts");
  await expect(switcher.getByRole("button", { name: "Switch project" })).toHaveCount(0);
  await switcher.getByRole("button", { name: "Return to project" }).click();
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("cartquilt:file-project", {
        detail: { action: "recent", path: "/unavailable-project" },
      }),
    ),
  );
  const recent = page.getByRole("dialog", { name: "Open project", exact: true });
  await expect(recent).toContainText("Review Detached drafts");
  await expect(recent.getByRole("alert")).toHaveCount(0);
  await recent.getByRole("button", { name: "Return to project" }).click();
  const downloaded = page.waitForEvent("download");
  await drafts.getByRole("button", { name: "Download Loom Yard blockout draft" }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe("loom-yard-blockout-draft.json");
  const restored = JSON.parse(await readFile(await file.path(), "utf8"));
  expect(restored).toMatchObject({
    projectId: "threadvale",
    sceneId: "loom-yard",
    width: 20,
    height: 14,
    blockout: { terrain: [{ kind: "blocked", x: 2, y: 4, width: 4, height: 1 }] },
  });
  expect(
    await page.evaluate(
      () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(
    page.getByLabel("World map canvas").getByRole("button", { name: "Loom Yard" }),
  ).toHaveCount(0);
});

test("saving a deleted scene exposes the active draft for download", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  await stroke(page, 2, 4, 5, 4);
  await page.mouse.up();

  const before = await snapshot(page);
  const deletion = await page.request.post(
    new URL("./api/project/scenes/willow-bank/actions", projectURL(page)).href,
    {
      data: { action: "delete", baseRevision: before.revision },
    },
  );
  await expect(deletion).toBeOK();
  const saved = await deletion.json();

  await page.getByRole("button", { name: "Save blockout" }).click();
  const drafts = page.getByRole("region", { name: "Detached blockout drafts" });
  await expect(drafts.getByRole("heading", { name: "Detached drafts" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "World map", exact: true })).toBeVisible();
  await expect(
    page.getByLabel("World map canvas").getByRole("button", { name: "Willow Bank" }),
  ).toHaveCount(0);
  const downloaded = page.waitForEvent("download");
  await drafts.getByRole("button", { name: "Download Willow Bank blockout draft" }).click();
  const draft = JSON.parse(await readFile(await (await downloaded).path(), "utf8"));
  expect(draft).toMatchObject({
    sceneId: "willow-bank",
    blockout: { terrain: [{ kind: "blocked", x: 2, y: 4, width: 4, height: 1 }] },
  });
  expect((await snapshot(page)).revision).toBe(saved.revision);
  const discard = drafts.getByRole("button", { name: "Discard Willow Bank blockout draft" });
  await discard.press("Enter");
  const confirmation = page.getByRole("alertdialog", { name: "Discard draft" });
  await expect(confirmation).toHaveAccessibleDescription(/Willow Bank/);
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(discard).toBeFocused();
  await expect(drafts).toBeVisible();
  await discard.press("Enter");
  await confirmAction(page, "Discard draft");
  await expect(drafts).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "World map", exact: true })).toBeFocused();
  expect((await snapshot(page)).revision).toBe(saved.revision);
});

test("undo and save fence out a PUT that arrives after its response was lost", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const url = new URL("./api/project/scenes/willow-bank/blockout", projectURL(page)).href;
  const base = await snapshot(page);
  // An explicit saved layer makes restoring the starting terrain a byte-identical legacy write.
  const blockout = {
    profile: "top-down",
    terrain: [{ kind: "water", x: 1, y: 1, width: 2, height: 1 }],
  };
  const seed = await page.request.put(url, { data: { baseRevision: base.revision, blockout } });
  await expect(seed).toBeOK();
  const original = await snapshot(page);
  await reopenWorld(page);
  await page.getByRole("button", { name: "Open scene" }).click();
  await stroke(page, 1, 4, 4, 4);
  await page.mouse.up();
  let delayed;
  await page.route(
    url,
    async (route) => {
      delayed = route.request().postDataJSON();
      // Hold the request at the transport boundary and replay it on the server after Undo and Save.
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  const saveBlockout = page.getByRole("button", { name: "Save blockout" });
  await saveBlockout.click();
  await expect(page.getByRole("alert")).toContainText("Could not save blockout");
  expect(delayed.baseRevision).toBe(original.revision);
  expect(await snapshot(page)).toEqual(original);

  await page.getByLabel("Blockout canvas").press("Control+z");
  await expect(page.getByText("Save outcome unconfirmed")).toBeVisible();
  await saveBlockout.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const undone = await snapshot(page);
  expect(undone.revision).not.toBe(original.revision);
  expect(undone.project).toEqual(original.project);

  const late = await page.request.put(url, { data: delayed });
  expect(late.status()).toBe(409);
  expect(late.headers()["cartquilt-conflict"]).toBe("stale-revision");
  expect(await snapshot(page)).toEqual(undone);
});

test("chains freehand brush lines from the last stroke endpoint", async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const clickTile = async (x, y) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  await stroke(page, 1, 2, 3, 2);
  await page.mouse.up();
  const saveBlockout = page.getByRole("button", { name: "Save blockout" });
  await saveBlockout.click();
  await expect(saveBlockout).toBeDisabled();
  const end = await tilePoint(page, 6, 5);
  await page.mouse.move(end.x, end.y);
  expect(await blockoutPixel(page, 4, 3)).toBe(0);
  await page.keyboard.down("Shift");
  await expect.poll(() => blockoutPixel(page, 4, 3)).toBeGreaterThan(0);
  const previewAlpha = await blockoutPixel(page, 4, 3);
  expect(previewAlpha).toBeCloseTo((await blockoutPixel(page, 1, 2)) * 0.4, 0);
  const horizontal = await tilePoint(page, 6, 2);
  await page.mouse.move(horizontal.x, horizontal.y);
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBeGreaterThan(0);
  expect(await blockoutPixel(page, 4, 3)).toBe(0);
  await expect(saveBlockout).toBeDisabled();
  await page.keyboard.up("Shift");
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBe(0);
  await page.keyboard.down("Shift");
  await clickTile(6, 5);
  await clickTile(9, 5);
  await page.keyboard.up("Shift");
  for (const [x, y] of [
    [4, 3],
    [5, 4],
    [6, 5],
    [7, 5],
    [8, 5],
    [9, 5],
  ]) {
    expect(await blockoutPixel(page, x, y)).toBeGreaterThan(0);
  }
  expect(await blockoutPixel(page, 4, 2)).toBe(0);
  await canvas.press("Control+z");
  expect(await blockoutPixel(page, 8, 5)).toBe(0);
  expect(await blockoutPixel(page, 5, 4)).toBeGreaterThan(0);
  await clickTile(2, 8);
  expect(await blockoutPixel(page, 4, 7)).toBe(0);
  await canvas.press("ArrowRight");
  await canvas.press("ArrowRight");
  await page.keyboard.down("Shift");
  await expect.poll(() => blockoutPixel(page, 3, 8)).toBeGreaterThan(0);
  await page.keyboard.up("Shift");
  await expect.poll(() => blockoutPixel(page, 3, 8)).toBe(0);
  await canvas.press("Shift+Enter");
  expect(await blockoutPixel(page, 3, 8)).toBeGreaterThan(0);
  expect(await blockoutPixel(page, 4, 8)).toBeGreaterThan(0);
});

test("previews and undoes a freehand Eraser line", async ({ page, workspace }) => {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.blockout = {
      profile: "top-down",
      terrain: [{ kind: "blocked", x: 2, y: 2, width: 5, height: 1 }],
    };
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await page.getByRole("button", { name: "Eraser", exact: true }).click();
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const save = page.getByRole("button", { name: "Save blockout", exact: true });
  const start = await tilePoint(page, 1, 2);
  const end = await tilePoint(page, 5, 2);
  const original = await blockoutPixel(page, 4, 2);
  expect(original).toBeGreaterThan(0);
  await page.mouse.click(start.x, start.y);
  await page.mouse.move(end.x, end.y);
  await page.keyboard.down("Shift");
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBeCloseTo(original * 0.4, 0);
  expect(await blockoutPixel(page, 6, 2)).toBe(original);
  await expect(save).toBeDisabled();
  await page.keyboard.up("Shift");
  await expect.poll(() => blockoutPixel(page, 4, 2)).toBe(original);
  await page.keyboard.down("Shift");
  await page.mouse.click(end.x, end.y);
  await page.keyboard.up("Shift");
  for (const x of [2, 3, 4, 5]) expect(await blockoutPixel(page, x, 2)).toBe(0);
  expect(await blockoutPixel(page, 6, 2)).toBe(original);
  await canvas.press("Control+z");
  for (const x of [2, 3, 4, 5]) expect(await blockoutPixel(page, x, 2)).toBe(original);
  await expect(save).toBeDisabled();
});

test("identifies a scene type conflict on an empty grid @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  await showSceneInspector(page, "Details");
  const endpoint = new URL("./api/project/scenes/willow-bank/blockout", projectURL(page));
  await expect(
    await page.request.put(endpoint.href, {
      data: { baseRevision: (await snapshot(page)).revision, blockout: { profile: "platformer" } },
    }),
  ).toBeOK();
  const saved = await snapshot(page);
  await chooseWorkbenchOption(sceneTypeField(page), "logo");
  await page.getByRole("button", { name: "Review blockout conflict" }).press("Enter");
  const caption = page.getByRole("dialog").locator("figcaption");
  await expect(caption).toContainText("Platformer");
  await page.getByRole("radio", { name: "Draft" }).click();
  await expect(caption).toContainText("Logo");
  await page.keyboard.press("Escape");
  expect(await snapshot(page)).toEqual(saved);
});

for (const enlarged of [false, true]) {
  test(`conflict override edges and translucent fills at ${enlarged ? "enlarged" : "fitted"} zoom @platform-parity`, async ({
    page,
    context,
    workspace,
  }, info) => {
    await openWorld(page, workspace, ({ scenes: [room] }) => {
      room.blockout = {
        profile: "top-down",
        terrain: [{ kind: "blocked", x: 8, y: 6, width: 1, height: 2 }],
      };
    });
    const other = await context.newPage();
    await other.goto(page.url());
    for (const [tab, y] of [
      [page, 6],
      [other, 7],
    ]) {
      await tab.setViewportSize({ width: 1024, height: 768 });
      await tab.getByRole("button", { name: "Open scene", exact: true }).click();
      await openCellInfo(tab);
      for (const [x, kind] of [
        [8, "open"],
        [9, "blocked"],
      ]) {
        await chooseCollisionBrush(tab, "Force " + kind);
        const point = await tilePoint(tab, x, y);
        await tab.mouse.click(point.x, point.y);
      }
    }
    if (enlarged)
      for (let i = 0; i < 4; i++)
        await other.getByRole("button", { name: "Zoom in", exact: true }).click();
    const tile = (await other.locator(".blockout-plane").boundingBox()).width / 20;
    const save = (tab) => tab.getByRole("button", { name: "Save blockout", exact: true }).click();
    await save(page);
    await expect(sceneSaveState(page)).toHaveText("Saved");
    await save(other);
    await other.getByRole("button", { name: "Review blockout conflict" }).click();
    const view = other.getByRole("group", { name: "Comparison canvas" });
    await expect(view).toBeVisible();
    if (enlarged) await view.evaluate((node) => node.scrollBy(18, 12));
    const offset = await view.evaluate((node) => [node.scrollLeft, node.scrollTop]);
    if (enlarged) expect(offset[0] + offset[1]).toBeGreaterThan(0);
    for (const [name, y] of [
      ["Saved", 6],
      ["Draft", 7],
      ["Saved", 6],
    ]) {
      await other.getByRole("radio", { name, exact: true }).click();
      const plane = view.locator(".scene-comparison-plane");
      await expect(plane.locator(".blockout-override")).toHaveCount(2);
      expect(await view.evaluate((node) => [node.scrollLeft, node.scrollTop])).toEqual(offset);
      const origin = await plane.boundingBox();
      for (const [kind, x, rgb] of [
        ["open", 8, [99, 218, 197]],
        ["blocked", 9, [255, 145, 105]],
      ]) {
        const cell = plane.locator('[data-override="' + kind + '"]');
        await expect(cell).toHaveCSS("border-top-width", "1px");
        await expect(cell).toHaveCSS("border-top-color", "rgb(" + rgb.join(", ") + ")");
        await expect(cell).toHaveCSS("background-color", "rgba(" + rgb.join(", ") + ", 0.376)");
        const box = await cell.boundingBox();
        expect([box.x - origin.x, box.y - origin.y, box.width, box.height]).toEqual([
          x * tile,
          y * tile,
          tile,
          tile,
        ]);
        const middle = box.x + tile / 2;
        expect(await scenePixel(other, { x: middle, y: Math.round(box.y) })).toEqual([...rgb, 255]);
        const inside = await scenePixel(other, { x: middle, y: box.y + tile / 2 });
        expect(inside).not.toEqual([...rgb, 255]);
      }
      await view.screenshot({ path: info.outputPath(name + ".png") });
    }
  });
}
