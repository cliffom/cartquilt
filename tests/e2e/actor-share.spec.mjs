import { expect, openWorld, test } from "./fixtures.mjs";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { withMCP } from "./helpers/mcp.mjs";
import { chooseEditingMode, switchScene } from "./helpers/scene-controls.mjs";
import { desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { historyButton } from "./helpers/history.mjs";
import { projectSprite } from "./helpers/sprites.mjs";
import { stroke, tilePoint } from "./helpers/canvas.mjs";
import { snapshot } from "./helpers/project.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });

// Use the desktop origin and poll protocol, forwarding real project reads to Go.
async function livePair(page, workspace) {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    const [actor] = scene.actors;
    scene.actors = [
      { ...actor, x: 32, y: 48 },
      { ...actor, id: "courier-east", x: 56, y: 48 },
    ];
    scene.tileLayers = [
      { id: "base", name: "Base", tiles: [] },
      { id: "trim", name: "Trim", tiles: [] },
    ];
  });
  const saved = await snapshot(page);
  const project = new URL(page.url());
  const desktop = "http://wails.localhost";
  let pending;
  let count = 0;
  let resolve;
  await page.route(desktop + "/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/desktop/live")
      return route.fulfill({ json: { version: String(count), command: pending } });
    if (url.pathname.startsWith("/desktop/live/command/")) {
      if (pending && url.pathname.endsWith("/" + pending.id)) {
        pending = undefined;
        resolve(request.postDataJSON());
      }
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === "/wails/runtime.js")
      return route.fulfill({
        contentType: "text/javascript",
        body: "export const Events={On:()=>()=>{}},Create={Events:{}},Call={ByID:async()=>{}};",
      });
    if (url.pathname.endsWith("/actions"))
      return route.fulfill({
        response: await page.request.post(workspace.origin + url.pathname, {
          data: request.postDataJSON(),
        }),
      });
    expect(request.method()).toBe("GET");
    await route.fulfill({
      response: await page.request.get(workspace.origin + url.pathname + url.search),
    });
  });
  await page.goto(desktop + project.pathname);
  await button(page, "Open scene").press("Enter");
  await chooseEditingMode(page, "Sprites", "keyboard");
  const pair = async () => {
    await page.getByLabel("Sprite canvas", { exact: true }).press("m");
    // Extend beyond the east edge (68 px) so fractional CSS origins cannot clip a Courier.
    await stroke(page, 3, 5, 9, 8);
    await page.mouse.up();
    await expect(page.locator(".scene-actor-selection")).toHaveCount(2);
  };
  await pair();
  const send = (action = "status", actorMove) =>
    new Promise((done) => {
      resolve = done;
      pending = { action, actorMove, id: "cmd-" + ++count };
    });
  const disk = () => page.request.get(new URL("api/project", project).href).then((r) => r.json());
  async function share() {
    await button(page, "Share selection").click();
    const {
      state: { actorSelection },
    } = await send();
    const { generation, sceneId, revision: baseRevision } = actorSelection;
    return (action, args) =>
      send("review-actor-move", { action, generation, sceneId, baseRevision, ...args });
  }
  return { saved, send, pair, project, share, disk };
}

for (const size of desktopSizes) {
  test(
    "Live shares only the selected saved IDs at " + size.width + " @platform-parity",
    async ({ page, workspace }, testInfo) => {
      await page.setViewportSize(size);
      const { saved, send } = await livePair(page, workspace);
      const before = await send();
      expect(before.state.actorSelection).toBeUndefined();
      expect(before.state.dirty).toBe(false);
      await page.screenshot({ path: testInfo.outputPath("unshared.png") });
      const share = button(page, "Share selection");
      await expect(share).toBeVisible();
      await share.press("Enter");
      await expectKeyboardFocus(button(page, "Stop sharing"));
      await page.screenshot({ path: testInfo.outputPath("shared.png") });
      const { state } = await send();
      expect(state.actorSelection).toEqual({
        projectId: "threadvale",
        sceneId: "willow-bank",
        mode: "sprites",
        layer: "actors",
        revision: saved.revision,
        actorIds: ["courier", "courier-east"],
        units: "px",
        bounds: { x: 32, y: 48, width: 36, height: 16 },
        generation: expect.any(String),
        sceneDraft: false,
        actorDraft: false,
      });
      await expect(historyButton(page, "Undo")).toBeDisabled();
      await button(page, "Stop sharing").press("Space");
      await expectKeyboardFocus(share);
      expect((await send()).state.actorSelection).toBeUndefined();
    },
  );
}

test("Live rejects an old generation and keeps dismissal outside local history @platform-parity", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const { saved, send, pair, share, disk } = await livePair(page, workspace);
  const offset = { x: 2, y: -1 };
  const source = await share();
  const preview = await source("preview", { offset });
  expect(preview.error).toBeUndefined();
  const reviewId = preview.state.actorReviewId;
  expect(reviewId).toBeTruthy();
  await expect(page.getByRole("status").filter({ hasText: "Live suggests moving" })).toHaveText(
    "Live suggests moving 2 actors by (2, -1) px",
  );
  await page.screenshot({ path: testInfo.outputPath("review.png") });
  await page.locator(".scene-actor").first().click();
  await pair();
  expect((await send()).state.actorSelection).toBeUndefined();
  const replacement = await share();
  expect((await source("preview", { offset })).error).toMatch(/selection changed/);
  const second = await replacement("preview", { offset });
  expect(second.state.actorReviewId).not.toBe(reviewId);
  expect((await source("stage", { reviewId })).error).toBeTruthy();
  expect((await replacement("stage", { reviewId })).error).toBeTruthy();
  await button(page, "Dismiss").press("Escape");
  await expectKeyboardFocus(button(page, "Stop sharing"));
  await expect(historyButton(page, "Undo")).toBeDisabled();
  await expect(page.locator(".scene-actor-selection")).toHaveCount(2);
  expect(await disk()).toEqual(saved);
  await chooseEditingMode(page, "Artwork");
  await chooseEditingMode(page, "Sprites");
  expect((await replacement("preview", { offset })).error).toMatch(/selection changed/);
  const other = await share();
  await switchScene(page, "Loom Yard");
  await switchScene(page, "Willow Bank");
  expect((await other("preview", { offset })).error).toMatch(/selection changed/);
});

test("a displayed suggestion stages one draft and matches a saved actor batch @platform-parity", async ({
  page,
  workspace,
}) => {
  const { saved, send, share, disk } = await livePair(page, workspace);
  const path = join(workspace.folder, "twin");
  await cp(join(workspace.folder, "threadvale"), path, { recursive: true });
  const command = await share();
  const offset = { x: 1, y: 2 };
  const {
    state: { actorReviewId: reviewId },
  } = await command("preview", { offset });
  await page.setViewportSize({ width: 480, height: 760 });
  expect((await command("stage", { reviewId })).error).toBeTruthy();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(button(page, "Stage in sprite draft")).toBeVisible();
  const result = await command("stage", { reviewId });
  expect(result.error).toBeUndefined();
  expect(result.state.dirtySceneIds).toEqual(["willow-bank"]);
  expect(result.state.actorSelection).toBeUndefined();
  expect((await command("stage", { reviewId })).error).toBeTruthy();
  expect((await send()).state.actorReviewId).toBeUndefined();
  expect(await disk()).toEqual(saved);
  const rows = page.locator(".scene-actor");
  await expect(rows).toHaveText([/33, 50/, /57, 50/]);
  await historyButton(page, "Undo").click();
  await expect(rows).toHaveText([/32, 48/, /56, 48/]);
  await expect(historyButton(page, "Undo")).toBeDisabled();
  await historyButton(page, "Redo").click();
  const write = page.waitForRequest((request) => request.url().endsWith("/actions"));
  await button(page, "Save sprites").click();
  const { historyWriteId } = (await write).postDataJSON().artwork;
  expect(historyWriteId).toBeTruthy();
  await expect(button(page, "Save sprites")).toBeDisabled();
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call, list) => {
    expect((await list()).tools.map((tool) => tool.name)).not.toContain("review_actor_move");
    const scene = saved.project.scenes[0];
    const edit = await call("edit_scene", {
      path,
      sceneId: scene.id,
      baseRevision: saved.revision,
      action: "artwork",
      artwork: {
        op: "edit-actors",
        historyWriteId,
        actorChanges: scene.actors.map(({ id, x, y }) => ({
          op: "move",
          actorId: id,
          position: { x: x + 1, y: y + 2 },
        })),
      },
    });
    const committed = await disk();
    expect(committed.project).toEqual(edit.project);
    expect(committed.revision).toBe(edit.revision);
  });
});

test("a second writer invalidates the displayed move before either staging action @platform-parity", async ({
  page,
  workspace,
}) => {
  const { saved, share, disk, project } = await livePair(page, workspace);
  const command = await share();
  const {
    state: { actorReviewId: reviewId },
  } = await command("preview", { offset: { x: 2, y: -1 } });
  const endpoint = new URL("./api/project/scenes/willow-bank/actions", project).href;
  await expect(
    await page.request.post(endpoint, {
      data: {
        baseRevision: saved.revision,
        action: "artwork",
        artwork: { op: "remove-actor", actorId: "courier-east" },
      },
    }),
  ).toBeOK();
  const other = await disk();
  await button(page, "Stage in sprite draft").press("Enter");
  await expect(page.getByRole("alert")).toContainText("saved revision changed");
  expect((await command("stage", { reviewId })).error).toMatch(/revision changed/);
  await expect(historyButton(page, "Undo")).toBeDisabled();
  expect(await disk()).toEqual(other);
  await button(page, "Dismiss").click();
  await expect(button(page, "Stage in sprite draft")).toHaveCount(0);
});

test("a retained Blockout draft survives staging, while provisional and edited actors stay private @platform-parity", async ({
  page,
  workspace,
}) => {
  const { saved, send, share, disk } = await livePair(page, workspace);
  const target = button(page, "Share selection");
  const point = await tilePoint(page, 2, 2);
  await projectSprite(page, "starter:courier").click();
  await page.mouse.click(point.x, point.y);
  await expect(target).toBeDisabled();
  await expect(target).toHaveAccessibleDescription(/Save new actors/);
  expect((await send()).state.actorSelection).toBeUndefined();
  await historyButton(page, "Undo").click();
  await page.locator(".scene-actor").first().click();
  await chooseEditingMode(page, "Blockout");
  await page.mouse.click(point.x, point.y);
  await chooseEditingMode(page, "Sprites");
  const command = await share();
  const preview = await command("preview", { offset: { x: -1, y: 2 } });
  expect(preview.state.actorSelection.sceneDraft).toBe(true);
  expect(preview.state.actorSelection.actorDraft).toBe(false);
  const original = page.locator(".scene-actor").first();
  await button(page, "Stage in sprite draft").press("Enter");
  await expect(original).toContainText("31, 50");
  await expect(original).toBeFocused();
  await expect(target).toBeDisabled();
  expect((await send()).state.actorSelection).toBeUndefined();
  await historyButton(page, "Undo").click();
  await expect(original).toContainText("32, 48");
  await expect(historyButton(page, "Undo")).toHaveAccessibleName(/Blockout/);
  expect(await disk()).toEqual(saved);
});

test("actor review rejects the retained baseline when the saved Couriers exchanged positions @platform-parity", async ({
  page,
  workspace,
}) => {
  const { saved, send, disk, project } = await livePair(page, workspace);
  const x = page.getByLabel("Offset X (px)", { exact: true });
  await x.fill("1");
  await x.press("Enter");
  const endpoint = new URL("./api/project/scenes/willow-bank/actions", project).href;
  await expect(
    await page.request.post(endpoint, {
      data: {
        baseRevision: saved.revision,
        action: "artwork",
        artwork: {
          op: "edit-actors",
          actorChanges: [
            { op: "move", actorId: "courier", position: { x: 56, y: 48 } },
            { op: "move", actorId: "courier-east", position: { x: 32, y: 48 } },
          ],
        },
      },
    }),
  ).toBeOK();
  const newest = await disk();
  await button(page, "Save sprites").click();
  await expect(page.getByRole("alert")).toContainText("Sprites changed on disk");
  await x.fill("-1");
  await x.press("Enter");
  await expect(page.locator(".scene-actor")).toHaveText([/32, 48/, /56, 48/]);
  await expect(button(page, "Save sprites")).toBeDisabled();
  const share = button(page, "Share selection");
  await expect(share).toBeDisabled();
  await expect(share).toHaveAccessibleDescription(/changed on disk/);
  const { state } = await send();
  expect(state.revision).toBe(newest.revision);
  expect(state.actorSelection).toBeUndefined();
  expect(await disk()).toEqual(newest);
});

test("actor review requires the whole offset even with its midpoint visible @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 520 });
  const { share } = await livePair(page, workspace);
  const command = await share();
  const {
    state: { actorReviewId: reviewId },
  } = await command("preview", { offset: { x: -1, y: 2 } });
  const suggestion = page.locator("[data-actor-review]");
  const clipped = await suggestion.evaluate((el) => {
    const inspector = el.closest(".scene-inspector");
    inspector.scrollTop +=
      el.getBoundingClientRect().bottom - inspector.getBoundingClientRect().bottom - 8;
    const box = el.getBoundingClientRect();
    return (
      box.bottom > inspector.getBoundingClientRect().bottom &&
      el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
    );
  });
  expect(clipped).toBe(true);
  expect((await command("stage", { reviewId })).error).toMatch(/Show the actor suggestion/);
  await expect(historyButton(page, "Undo")).toBeDisabled();
  await suggestion.scrollIntoViewIfNeeded();
  expect((await command("stage", { reviewId })).error).toBeUndefined();
  await expect(page.locator(".scene-actor")).toHaveText([/31, 50/, /55, 50/]);
});

test("actor review waits for a canvas gesture started during the revision read @platform-parity", async ({
  page,
  workspace,
}) => {
  const { share } = await livePair(page, workspace);
  const command = await share();
  await command("preview", { offset: { x: -1, y: 2 } });
  let release;
  const pending = new Promise((done) => {
    release = done;
  });
  await page.route(
    "**/api/project",
    async (route) => {
      await pending;
      await route.fallback();
    },
    { times: 1 },
  );
  const stage = button(page, "Stage in sprite draft");
  await stage.press("Enter");
  await expect(stage).toBeDisabled();
  try {
    await stroke(page, 1, 1, 3, 3);
    await expect(page.locator(".scene-sprite-selection-layer .scene-marquee")).toBeVisible();
    release();
    await expect(stage).toBeEnabled();
    await expect(page.getByLabel("Sprite canvas", { exact: true })).toBeFocused();
    await expect(page.locator(".scene-actor")).toHaveText([/32, 48/, /56, 48/]);
  } finally {
    release();
    await page.mouse.up();
  }
  await expect(historyButton(page, "Undo")).toBeDisabled();
});

for (const pending of [false, true]) {
  test(`a replacement actor suggestion never inherits a ${pending ? "pending" : "failed"} staging check @platform-parity`, async ({
    page,
    workspace,
  }) => {
    const { share, saved, disk, send } = await livePair(page, workspace);
    const command = await share();
    const {
      state: { actorReviewId: reviewId },
    } = await command("preview", { offset: { x: 2, y: -1 } });
    let release;
    const hold = new Promise((done) => {
      release = done;
    });
    const failed = page.waitForResponse(
      (response) => response.url().endsWith("/api/project") && response.status() === 409,
    );
    await page.route(
      "**/api/project",
      async (route) => {
        if (pending) await hold;
        await route.fulfill({
          status: 409,
          body: "Original suggestion could not load the saved revision.",
        });
      },
      { times: 1 },
    );
    const stage = button(page, "Stage in sprite draft");
    const alert = page.getByRole("alert");
    await stage.press("Enter");
    try {
      if (pending) await expect(stage).toBeDisabled();
      else await expect(alert).toContainText("Original suggestion");
      expect((await command("dismiss", { reviewId })).error).toBeUndefined();
      const next = await command("preview", { offset: { x: 1, y: 0 } });
      expect(next.state.actorReviewId).not.toBe(reviewId);
      await expect(page.locator("[data-actor-review]")).toContainText("(1, 0) px");
      await expect(stage).toBeEnabled();
      release();
      await (await failed).finished();
      expect((await send()).state.actorReviewId).toBe(next.state.actorReviewId);
      await expect(alert).toHaveCount(0);
      await expect(historyButton(page, "Undo")).toBeDisabled();
      await stage.press("Enter");
      await expect(page.locator(".scene-actor")).toHaveText([/33, 48/, /57, 48/]);
      expect(await disk()).toEqual(saved);
    } finally {
      release();
    }
  });
}
