import { chooseEditingMode, sceneSaveState } from "./helpers/scene-controls.mjs";
import { artworkTile } from "./helpers/artwork-layers.mjs";
import { tilePoint, blockoutPixel } from "./helpers/canvas.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { join } from "node:path";
import { controlTab, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { snapshot } from "./helpers/project.mjs";

// Supply the desktop transport only. Serve the production workbench and project
// reads from the disposable loopback editor. Packaged tests use the actual host.
test("only the painted Live proposal is reviewable @platform-parity", async ({
  page,
  workspace,
  browserName,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const { revision } = await snapshot(page);
  const origin = "http://wails.localhost";
  const stage = (id, kind) => ({
    id,
    revision,
    kind: "Blockout",
    candidate: {
      sceneId: "willow-bank",
      blockout: {
        profile: "top-down",
        elements: [],
        terrain: [{ kind, x: 4, y: 1, width: 4, height: 1 }],
      },
    },
  });
  let proposal = stage("first", "water");
  let version = "1";
  const requests = [];
  await page.route(origin + "/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/desktop/live") {
      return url.searchParams.get("version") === version
        ? route.fulfill({ status: 204 })
        : route.fulfill({
            json: {
              version,
              openId: "",
              project: {
                proposal,
                change: version,
                lastDecision: proposal
                  ? undefined
                  : { proposalId: "second", decision: "dismiss", revision },
              },
            },
          });
    }
    if (url.pathname.startsWith("/desktop/live/")) {
      requests.push(url.pathname);
      if (url.pathname.endsWith("/dismiss")) {
        proposal = undefined;
        version = "3";
      }
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === "/wails/runtime.js")
      return route.fulfill({
        contentType: "text/javascript",
        body: "export const Events={On:()=>()=>{}};",
      });
    const response = await workspace.request.get(workspace.origin + url.pathname + url.search);
    await route.fulfill({ response });
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(page.url().replace(workspace.origin, origin));
  const painted = (id) => page.locator('canvas[data-live-proposal="' + id + '"]');
  await expect(painted("first")).toBeVisible();
  await expect.poll(() => requests.some((r) => r.endsWith("/first/seen"))).toBe(true);

  const status = page.getByRole("status", { name: "Scene save state" });
  await expect(status).toContainText("Saved");
  const review = page.getByRole("region", { name: "Agent proposal" });
  await expect(review).toContainText("Willow Bank");
  const accept = review.getByRole("button", { name: "Accept proposal" });
  await expect(accept).toBeEnabled();
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1280, 800],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(accept).toBeInViewport({ ratio: 1 });
    await expect(review).toBeInViewport({ ratio: 1 });
    await expect(painted("first")).toHaveCSS("image-rendering", "pixelated");
  }
  if (process.env.CQ_CAPTURE) await page.screenshot({ path: process.env.CQ_CAPTURE });
  await painted("first").press("Control+s");
  await expect(review).toContainText("Save");
  await review.getByRole("button", { name: "Compare" }).click();
  await expect(accept).toBeDisabled();
  await expect(painted("first")).toHaveCount(0);
  proposal = stage("second", "blocked");
  version = "2";
  await expect(painted("second")).toBeVisible();
  await expect.poll(() => requests.some((r) => r.endsWith("/second/seen"))).toBe(true);
  await expect(accept).toBeEnabled();
  const dismiss = review.getByRole("button", { name: "Dismiss" });
  await accept.focus();
  await page.keyboard.press("Shift+" + controlTab(browserName));
  await expectKeyboardFocus(dismiss);
  await page.keyboard.press("Escape");
  await expect(review).toHaveCount(0);
  expect(requests.filter((r) => !r.endsWith("/seen"))).toEqual([
    "/desktop/live/threadvale/second/dismiss",
  ]);
  await expect(page.getByLabel("World map canvas")).toBeVisible();
  expect(errors).toEqual([]);
});
const button = (page, name) => page.getByRole("button", { name, exact: true });
async function liveFixture(page, workspace, prepare) {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, prepare);
  const { revision } = await snapshot(page);
  const origin = "http://wails.localhost";
  let delivered, write, reply, pendingLoss, decision;
  const downloads = [];
  const downloadReply = Promise.withResolvers();
  const savedSnapshot = Promise.withResolvers();
  let snapshotReads = 0;
  let failedRead = false,
    recoveryPolled = false;
  let proposal,
    lastDecision,
    version = 0,
    polled = -1;
  const requests = [];
  await page.route(origin + "/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/desktop/live") {
      polled = version;
      if (reply && pendingLoss === "write") recoveryPolled = true;
      if (url.searchParams.get("version") === String(version)) delivered = version;
      return route.fulfill({
        json: {
          version: String(version),
          openId: "",
          project: { proposal, lastDecision, change: String(version), ...write },
          reviewDecision:
            decision && url.searchParams.get("presented") === decision.proposalId
              ? decision
              : undefined,
        },
      });
    }
    if (url.pathname.startsWith("/desktop/live/")) {
      requests.push(url.pathname);
      if (url.pathname.endsWith("/write")) {
        reply = {
          query: Object.fromEntries(url.searchParams),
          body: route.request().postData(),
          held: await page.locator("html").evaluate((el) => el.inert),
        };
        if (pendingLoss === "write") return route.abort("failed");
        write = undefined;
        version++;
      }
      if (url.pathname.endsWith("/accept"))
        return route.fulfill({ status: 409, body: "Unsaved local draft" });
      return route.fulfill({ status: 204 });
    }
    if (
      url.pathname.endsWith("/api/project") &&
      reply &&
      (pendingLoss === "unavailable" || pendingLoss === "stalled download") &&
      !decision
    ) {
      snapshotReads++;
      return route.fulfill({ status: 404 });
    }
    if (url.pathname.endsWith("/api/project") && reply && pendingLoss === "snapshot" && !decision) {
      if (!failedRead) {
        failedRead = true;
        return route.abort("failed");
      }
      // Go already settled. Hold the retry until the real saved revision exists.
      recoveryPolled = true;
      await savedSnapshot.promise;
    }
    if (url.pathname.startsWith("/desktop/drafts/")) {
      downloads.push(route.request().postDataJSON());
      if (pendingLoss === "stalled download") {
        await downloadReply.promise;
        return route.fulfill({ status: 503, body: "Save panel unavailable" });
      }
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === "/wails/runtime.js")
      return route.fulfill({
        contentType: "text/javascript",
        body: "export const Events={On:()=>()=>{}};",
      });
    return route.fulfill({
      response: await workspace.request.get(workspace.origin + url.pathname + url.search),
    });
  });
  await page.goto(page.url().replace(workspace.origin, origin));
  await expect(button(page, "Open scene")).toBeVisible();
  return {
    requests,
    revision,
    downloads,
    finishDownload: downloadReply.resolve,
    async complete(accepted, rapid) {
      savedSnapshot.resolve();
      decision = { proposalId: proposal.id, decision: "accept", revision: accepted };
      lastDecision = rapid
        ? { proposalId: "next", decision: "dismiss", revision: accepted }
        : decision;
      proposal = write = undefined;
      version++;
    },
    snapshotReads: () => snapshotReads,
    recoveryPolled: () => recoveryPolled,
    async guard(loss) {
      pendingLoss = loss;
      reply = undefined;
      write = { writeId: "write-" + ++version, reviewId: proposal.id };
      await expect.poll(() => reply).toBeTruthy();
      return reply;
    },
    async queue(kind, candidate) {
      const target = ++version;
      proposal = { kind, candidate, id: "review-" + version, revision };
      await expect.poll(() => delivered).toBe(target);
    },
    async show(kind, candidate, base = revision) {
      const id = "review-" + ++version;
      proposal = { kind, candidate, id, revision: base };
      if (kind === "Tileset") {
        await expect(page.locator("[data-live-tileset]")).toBeVisible();
        return;
      }
      await expect(page.locator('[data-review="' + id + '"]')).toBeVisible();
      await expect
        .poll(() => requests.includes("/desktop/live/threadvale/" + id + "/seen"))
        .toBe(true);
      await expect(button(page, "Accept proposal")).toBeEnabled();
    },
    async dismiss() {
      lastDecision = { proposalId: proposal.id, decision: "dismiss", revision };
      proposal = undefined;
      const target = ++version;
      await expect.poll(() => polled).toBe(target);
      await expect.poll(() => delivered).toBe(target);
    },
  };
}
const sceneId = "willow-bank";
const paintAt = (x, y) => ({
  sceneId,
  blockout: {
    profile: "top-down",
    elements: [],
    terrain: [{ x, y, kind: "water", width: 1, height: 1 }],
  },
});
const connection = {
  sourceSceneId: sceneId,
  destinationSceneId: "loom-yard",
  exit: {
    id: "gate",
    x: 4,
    y: 2,
    width: 1,
    height: 1,
    name: "Gate",
    destination: { sceneId: "loom-yard", entranceId: "bank" },
  },
  entrance: { id: "bank", name: "Bank", x: 5, y: 5 },
};
test("chat dismissal after leaving a connection keeps unfinished marker input @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace);
  await live.show("Connection", connection);
  await button(page, "Open scene").click();
  await button(page, "Add marker or guide").click();
  await button(page, "Place marker or guide on scene grid").press("Enter");
  const field = page.getByRole("dialog").getByLabel("Label", { exact: true });
  await field.fill("Work in progress");
  await live.dismiss();
  await expect(field).toHaveValue("Work in progress");
  await expect(field).toBeFocused();
});
test("a clipped route cannot be approved @platform-parity", async ({ page, workspace }) => {
  const live = await liveFixture(page, workspace);
  await live.show("Connection", connection);
  const label = page.locator("[data-live-route]");
  const area = await page.locator(".real-world-map").boundingBox();
  const box = await label.boundingBox();
  await page.mouse.move(area.x + 20, area.y + 30);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(area.x + 20 - (box.x + box.width - area.x + 2), area.y + 30, { steps: 4 });
  await page.mouse.up({ button: "middle" });
  await expect(label).not.toBeInViewport();
  await button(page, "Accept proposal").click();
  await expect(page.getByRole("alert")).toContainText("Show the proposed change");
});
test("a distant Blockout edit is framed and must stay visible @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace, ({ scenes: [room] }) => {
    delete room.art;
    room.width = 192;
    room.height = 120;
  });
  await live.show("Blockout", paintAt(161, 97));
  const view = page.locator(".blockout-viewport");
  await expect.poll(() => view.evaluate((el) => el.scrollLeft)).toBeGreaterThan(400);
  await view.evaluate((el) => el.scrollTo(0, 0));
  await expect(page.locator("canvas[data-live-proposal]")).not.toHaveAttribute(
    "data-blockout-painted",
    "review-1",
  );
  await button(page, "Accept proposal").click();
  await expect(page.getByRole("alert")).toContainText("Show the proposed change");
});
test("a replacement Terrain proposal updates the recorded route @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace, ({ scenes: [room] }) => {
    room.tileLayers = [
      { id: "base", name: "Base", tiles: [{ x: 2, y: 2, width: 1, height: 1, tile: "wall" }] },
    ];
  });
  await button(page, "Open scene").click();
  await page.getByRole("tab", { name: "Artwork" }).click();
  await live.show("Blockout", paintAt(2, 2));
  await expect(page).toHaveURL(/#blockout$/);
  await live.show("Terrain", {
    sceneId,
    layerId: "base",
    changed: true,
    patch: { tiles: [{ at: 0, delete: 1 }] },
    bounds: { x: 2, y: 2, width: 1, height: 1 },
    focus: { x: 2, y: 2 },
  });
  await expect(page).toHaveURL(/#artwork$/);
});
test("Compare uses the latest saved revision beside a conflicting local draft @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace);
  await button(page, "Open scene").click();
  const point = await tilePoint(page, 2, 3);
  await page.mouse.click(point.x, point.y);
  await expect(button(page, "Save blockout")).toBeEnabled();
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (tool) => {
    const path = join(workspace.folder, "threadvale");
    const { revision } = await tool("inspect_scene", { path, sceneId });
    const saved = await tool("apply_blockout", {
      path,
      sceneId,
      baseRevision: revision,
      edits: [{ op: "paint", kind: "water", area: { x: 6, y: 2, width: 1, height: 1 } }],
    });
    const candidate = await tool("preview_blockout", {
      path,
      sceneId,
      baseRevision: saved.revision,
      edits: [{ op: "paint", kind: "blocked", area: { x: 8, y: 2, width: 1, height: 1 } }],
    });
    await live.show("Blockout", candidate, saved.revision);
    await button(page, "Compare").click();
    await expect.poll(() => blockoutPixel(page, 6, 2)).toBeGreaterThan(0);
    expect(await blockoutPixel(page, 8, 2)).toBe(0);
    await live.dismiss();
    expect(await blockoutPixel(page, 2, 3)).toBeGreaterThan(0);
  });
});

test("free pan clips the only change in a fitted scene @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace);
  await live.show("Blockout", paintAt(1, 2));
  const canvas = page.locator("canvas[data-live-proposal]");
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + 350, box.y + 120);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(box.x + 100, box.y + 120, { steps: 6 });
  await page.mouse.up({ button: "middle" });
  await expect.poll(async () => (await canvas.boundingBox()).x).toBeLessThan(-64);
  await expect(canvas).toBeInViewport();
  await button(page, "Accept proposal").click();
  await expect(page.getByRole("alert")).toContainText("Show the proposed change");
});
test("sparse Terrain erasures cannot be approved between stamps @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace, ({ scenes: [room] }) => {
    delete room.art;
    room.width = 240;
    room.tileLayers = [
      {
        id: "base",
        name: "Base",
        tiles: [2, 210].map((x) => ({ x, y: 2, width: 1, height: 1, tile: "wall" })),
      },
    ];
  });
  await live.queue("Terrain", {
    sceneId,
    layerId: "base",
    changed: true,
    patch: { tiles: [{ at: 0, delete: 2 }] },
    bounds: { x: 2, y: 2, width: 209, height: 1 },
    focus: { x: 2, y: 2 },
  });
  const inspect = page.getByRole("button", { name: /Inspect.*210, 2/ });
  await inspect.click();
  await expect(button(page, "Accept proposal")).toBeEnabled();
  const view = page.locator(".blockout-viewport");
  await view.evaluate((el) => el.scrollTo((el.scrollWidth - el.clientWidth) / 2, 0));
  await expect.poll(() => view.evaluate((el) => el.scrollLeft)).toBeGreaterThan(400);
  await button(page, "Accept proposal").click();
  await expect(page.getByRole("alert")).toContainText("Show the proposed change");
});
test("a Tileset replacement restores the original scene URL @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace);
  await button(page, "Open scene").click();
  await page.getByRole("tab", { name: "Artwork" }).click();
  await live.show("Blockout", paintAt(2, 2));
  await expect(page).toHaveURL(/#blockout$/);
  await live.show("Tileset", { packName: "Water", changes: [] });
  await expect(page.getByRole("tab", { name: "Artwork" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/#artwork$/);
});
test("a rejected decision retains keyboard focus @platform-parity", async ({ page, workspace }) => {
  const live = await liveFixture(page, workspace);
  await live.show("Blockout", paintAt(2, 2));
  const accept = button(page, "Accept proposal");
  await accept.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Unsaved local draft");
  await expectKeyboardFocus(accept);
});

test("the panel leaves the map edge visible for route review @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace);
  await live.show("Connection", {
    ...connection,
    exit: { ...connection.exit, name: "G" },
    entrance: { ...connection.entrance, name: "B" },
  });
  const label = page.locator("[data-live-route]");
  const panel = page.locator("[data-review]");
  const map = page.locator(".real-world-map");
  const area = await map.boundingBox(),
    box = await label.boundingBox(),
    toast = await panel.boundingBox();
  const x = area.x + area.width - box.width - 6,
    y = toast.y + 10;
  await page.mouse.move(area.x + 20, area.y + 20);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(area.x + 20 + x - box.x, area.y + 20 + y - box.y, { steps: 6 });
  await page.mouse.up({ button: "middle" });
  await expect(label).toBeInViewport({ ratio: 1 });
  await expect
    .poll(async () => {
      const route = await label.boundingBox(),
        panelBox = await panel.boundingBox();
      return route.x + route.width <= panelBox.x || route.y + route.height <= panelBox.y;
    })
    .toBe(true);
});
test("a fully visible cell beside the panel remains reviewable @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace, ({ scenes: [room] }) => {
    delete room.art;
    room.height = 18;
  });
  await live.show("Blockout", paintAt(2, 16));
  await expect(button(page, "Accept proposal")).toBeEnabled();
  const panel = await page.locator("[data-review]").boundingBox();
  const view = await page.locator(".blockout-viewport").boundingBox();
  expect(panel.x).toBeGreaterThanOrEqual(view.x + view.width);
});

test("one pixel of route padding cannot approve a transition @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace);
  await live.show("Connection", {
    ...connection,
    exit: { ...connection.exit, facing: "left", velocity: "carry" },
  });
  const label = page.locator("[data-live-route]");
  const area = await page.locator(".real-world-map").boundingBox(),
    box = await label.boundingBox();
  await page.mouse.move(area.x + 20, area.y + 30);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(area.x + 20 - (box.x + box.width - area.x - 1), area.y + 30, { steps: 6 });
  await page.mouse.up({ button: "middle" });
  await expect(label).toBeInViewport();
  await expect(label).not.toBeInViewport({ ratio: 0.05 });
  await button(page, "Accept proposal").click();
  await expect(page.getByRole("alert")).toContainText("Show the proposed change");
});
test("a connection waits for an active keyboard move @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace);
  const card = button(page.locator(".real-world-map"), "Willow Bank");
  await page.getByLabel("Scene actions", { exact: true }).press("Enter");
  await button(page, "Move on map").press("Enter");
  await expect(card).toBeFocused();
  await page.keyboard.press("ArrowRight");
  const moved = await card.boundingBox();
  await live.queue("Connection", connection);
  await expect(card).toBeFocused();
  expect(await card.boundingBox()).toEqual(moved);
  await expect(page.locator("[data-review]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(button(page, "Accept proposal")).toBeEnabled();
});
test("compare an override-only Logo restore @platform-parity", async ({ page, workspace }) => {
  const logo = { profile: "logo", terrain: [], elements: [] };
  const live = await liveFixture(page, workspace, ({ scenes: [room] }) => {
    room.blockout = logo;
  });
  await live.show("Blockout", {
    sceneId,
    blockout: {
      ...logo,
      collisionOverrides: [{ kind: "blocked", x: 2, y: 3, width: 1, height: 1 }],
    },
  });
  const mask = page.locator(".scene-collision-layer canvas");
  await expect(mask).toBeVisible();
  const alpha = () => mask.evaluate((c) => c.getContext("2d").getImageData(80, 112, 1, 1).data[3]);
  expect(await alpha()).toBeGreaterThan(0);
  await button(page, "Compare").click();
  await expect(mask).toHaveCount(0);
});

test("wide transition names wrap without hiding arrival settings @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace);
  await live.show("Connection", {
    ...connection,
    exit: { ...connection.exit, name: "Waterworks".repeat(6), facing: "left", velocity: "carry" },
    entrance: { ...connection.entrance, name: "Market entrance beside the eastern landing" },
  });
  const label = page.locator("[data-live-route]");
  // IntersectionObserver ratios lose precision on transformed rectangles.
  // Require every edge of the text inside the actual clipped map.
  const map = await page.locator(".real-world-map").boundingBox();
  for (const content of [
    label,
    label.getByText(/Arrival facing/),
    label.getByText(/Arrival velocity/),
  ]) {
    await expect(content).toBeVisible();
    const box = await content.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(map.x);
    expect(box.y).toBeGreaterThanOrEqual(map.y);
    expect(box.x + box.width).toBeLessThanOrEqual(map.x + map.width);
    expect(box.y + box.height).toBeLessThanOrEqual(map.y + map.height);
  }
  const selected = page.locator(".map-card[aria-pressed=true]");
  const order = (el) => Number(getComputedStyle(el).zIndex);
  expect(await label.evaluate(order)).toBeGreaterThan(await selected.evaluate(order));
  expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

for (const kind of ["Blockout", "Terrain"]) {
  test(`sparse ${kind} requires inspection of the distant change @platform-parity`, async ({
    page,
    workspace,
    browserName,
  }) => {
    const live = await liveFixture(page, workspace, ({ scenes: [room] }) => {
      delete room.art;
      room.width = 192;
      room.height = 120;
      room.blockout = { profile: "top-down", elements: [], terrain: [] };
      room.tileLayers = [
        {
          id: "base",
          name: "Base",
          tiles: [
            { x: 2, y: 2 },
            { x: 189, y: 117 },
          ].map((point) => ({ ...point, width: 1, height: 1, tile: "wall" })),
        },
      ];
    });
    const blockout = paintAt(2, 2);
    blockout.blockout.terrain.push({ x: 189, y: 117, width: 1, height: 1, kind: "blocked" });
    await live.queue(
      kind,
      kind === "Blockout"
        ? blockout
        : {
            sceneId,
            layerId: "base",
            changed: true,
            patch: { tiles: [{ at: 0, delete: 2 }] },
            bounds: { x: 2, y: 2, width: 188, height: 116 },
            focus: { x: 2, y: 2 },
          },
    );
    const panel = page.getByRole("region", { name: "Agent proposal" });
    await expect(panel).toBeVisible();
    const accept = button(page, "Accept proposal");
    await expect(page.locator("canvas[data-live-proposal]")).toHaveAttribute(
      kind === "Terrain" ? "data-terrain-painted" : "data-blockout-painted",
      "review-1",
    );
    await accept.evaluate((el) => el.click());
    expect(live.requests.filter((r) => r.endsWith("/accept"))).toEqual([]);
    await expect(accept).toBeDisabled();
    await expect(panel).toContainText("2 changed cells");
    const next = panel.getByRole("button", { name: /Inspect.*189, 117/ });
    await expect(next).toBeVisible();
    const areas = panel.getByText("2 changed areas");
    await areas.click();
    await panel.getByRole("button", { name: "Next", exact: true }).click();
    await expect(panel).toContainText("Area 2 of 2 · (189, 117)");
    await areas.click();
    for (const [width, height] of [
      [1440, 900],
      [1280, 800],
      [1920, 1080],
      [1024, 768],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(accept).toBeInViewport({ ratio: 1 });
      await expect(panel).toBeInViewport({ ratio: 1 });
    }
    await expect(next).toBeVisible();
    if (process.env.CQ_SCOPE_CAPTURES)
      await page.screenshot({
        path: join(process.env.CQ_SCOPE_CAPTURES, browserName + kind + ".png"),
      });
    await next.focus();
    if (kind === "Terrain") await next.click();
    else await next.press("Enter");
    await expect(panel.getByText(/0 still to inspect/)).toBeFocused();
    await expect(accept).toBeEnabled();
    await accept.click();
    await expect(page.getByRole("alert")).toContainText("Unsaved local draft");
    expect(
      (
        await (
          await workspace.request.get(workspace.origin + "/projects/threadvale/api/project")
        ).json()
      ).revision,
    ).toBe(live.revision);
  });
}

test("Terrain review isolates artwork from the Sprites reference @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace, ({ scenes: [room] }) => {
    room.actors[0].x = 16;
    room.actors[0].y = 16;
    room.tileLayers = [
      { id: "base", name: "Base", tiles: [{ tile: "wall", x: 2, y: 2, width: 1, height: 1 }] },
    ];
  });
  await button(page, "Open scene").click();
  await page.getByRole("tab", { name: "Artwork" }).click();
  const view = page.locator(".scene-view-menu summary");
  await view.click();
  await page.getByLabel("Actors reference").click();
  await view.click();
  const sprite = page.locator(".blockout-overlays .world-sprite");
  await expect(sprite).toBeVisible();
  await live.show("Terrain", {
    sceneId,
    layerId: "base",
    changed: true,
    patch: { tiles: [{ at: 0, delete: 1 }] },
    bounds: { x: 2, y: 2, width: 1, height: 1 },
    focus: { x: 2, y: 2 },
  });
  await expect(sprite).toHaveCount(0);
  await button(page, "Compare").click();
  await expect(sprite).toHaveCount(0);
  await live.dismiss();
  await expect(sprite).toBeVisible();
});

test("Blockout review hides connection markers through Compare and restores them on dismissal @platform-parity", async ({
  page,
  workspace,
}) => {
  const live = await liveFixture(page, workspace, ({ scenes: [room, other] }) => {
    room.entrances = [{ id: "entry", name: "Entry", x: 1, y: 1 }];
    room.exits = [connection.exit];
    other.entrances = [connection.entrance];
  });
  await button(page, "Open scene").click();
  const overlay = page.locator(".blockout-overlays");
  const entrance = overlay.locator(".scene-marker-entrance");
  const exit = overlay.locator(".scene-marker-exit");
  await expect(entrance).toBeVisible();
  await expect(exit).toBeVisible();

  await live.show("Blockout", paintAt(2, 2));
  await expect(entrance).toHaveCount(0);
  await expect(exit).toHaveCount(0);
  await button(page, "Compare").click();
  await expect(page.getByText("Showing saved version", { exact: false })).toBeVisible();
  await expect(entrance).toHaveCount(0);
  await expect(exit).toHaveCount(0);

  await button(page, "Dismiss").click();
  await expect.poll(() => live.requests.some((path) => path.endsWith("/dismiss"))).toBe(true);
  await live.dismiss();
  await expect(entrance).toBeVisible();
  await expect(exit).toBeVisible();
});

for (const [width, height] of [
  [1024, 768],
  [1440, 900],
]) {
  test(
    "Live input hold excludes private tile data at " + width + " @platform-parity",
    async ({ page, workspace }) => {
      const live = await liveFixture(page, workspace, ({ scenes: [scene] }) => {
        scene.blockout = { profile: "top-down", terrain: [], elements: [] };
        scene.actors = [];
        scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
      });
      await page.setViewportSize({ width, height });
      await button(page, "Open scene").click();
      await chooseEditingMode(page, "Artwork", "keyboard");
      await artworkTile(page, "rug").click();
      const point = await tilePoint(page, 2, 3);
      await page.mouse.click(point.x, point.y);
      await expect(sceneSaveState(page)).toContainText("Artwork unsaved");
      await live.show("Blockout", paintAt(2, 3));
      expect((await live.guard()).query.state).toContain("unsaved changes");
      await live.dismiss();
      await live.show("Blockout", paintAt(6, 3));
      const canvas = page.locator("canvas[data-live-proposal]");
      await expect(canvas).toHaveCSS("image-rendering", "pixelated");
      const accept = button(page, "Accept proposal");
      await expect(accept).toBeInViewport({ ratio: 1 });
      await accept.focus();
      const displayed = await canvas.getAttribute("data-live-proposal");
      expect(await live.guard()).toEqual({
        query: { displayed, state: "independent" },
        body: null,
        held: true,
      });
      await expect(accept).toBeFocused();
      await accept.press("Escape");
      await expect.poll(() => live.requests.some((path) => path.endsWith("/dismiss"))).toBe(true);
      await live.dismiss();
      await expect(sceneSaveState(page)).toContainText("Artwork unsaved");
      await expect(button(page, "Save artwork")).toBeEnabled();
    },
  );
}

for (const loss of ["write", "snapshot", "superseded receipt", "unavailable", "stalled download"]) {
  test(
    "independent approval recovers " + loss + " @platform-parity",
    async ({ page, workspace }) => {
      const live = await liveFixture(page, workspace, ({ scenes: [scene] }) => {
        scene.blockout = { profile: "top-down", terrain: [], elements: [] };
        scene.actors = [];
        scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
      });
      await button(page, "Open scene").click();
      await chooseEditingMode(page, "Artwork");
      await artworkTile(page, "rug").click();
      const point = await tilePoint(page, 2, 3);
      await page.mouse.click(point.x, point.y);
      await expect(sceneSaveState(page)).toContainText("Artwork unsaved");
      await live.show("Blockout", paintAt(6, 3));
      const answer = await live.guard(loss);
      expect(answer.query.state).toBe("independent");
      if (loss === "unavailable") {
        const recovery = page.getByRole("alertdialog", { name: "Reload the saved project" });
        await expect(recovery).toBeVisible();
        await expect(page.locator("html")).toHaveJSProperty("inert", false);
        await expect(button(page, "Retry reload")).toBeFocused();
        await expect(button(page, "Download draft")).toBeEnabled();
        expect(live.snapshotReads()).toBe(3);
        expect(live.downloads).toEqual([]);
        await page.keyboard.press("Enter");
        await expect.poll(live.snapshotReads).toBe(6);
        await expect(button(page, "Retry reload")).toBeFocused();
        await expect(recovery).toBeVisible();
        await page.setViewportSize({ width: 400, height: 650 });
        await expect(button(page, "Retry reload")).toBeInViewport();
        await expect(button(page, "Download draft")).toBeInViewport();
        await button(page, "Download draft").click();
        await expect.poll(() => live.downloads.length).toBe(1);
        expect(live.downloads[0].tileLayers[0].tiles).toEqual([
          { x: 2, y: 3, width: 1, height: 1, tile: "rug" },
        ]);
        await page.setViewportSize({ width: 1024, height: 768 });
        await expect(button(page, "Retry reload")).toBeEnabled();
        await expect(button(page, "Retry reload")).toBeFocused();
      } else if (loss === "stalled download") {
        const download = button(page, "Download draft");
        const retry = button(page, "Retry reload");
        await expect(retry).toBeFocused();
        expect(live.downloads).toEqual([]);
        await download.click();
        await expect.poll(() => live.downloads.length).toBe(1);
        await expect(download).toBeDisabled();
        await expect(retry).toBeEnabled();
        // A second outage must not allow a second native save dialog.
        await retry.click();
        await expect.poll(live.snapshotReads).toBe(6);
        await expect(download).toBeDisabled();
        await expect(retry).toBeFocused();
      } else if (loss !== "superseded receipt") {
        await expect.poll(live.recoveryPolled).toBe(true);
        expect(await page.locator("html").evaluate((el) => el.inert)).toBe(true);
      }
      await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
        const path = join(workspace.folder, "threadvale");
        const saved = await call("apply_blockout", {
          path,
          sceneId,
          baseRevision: live.revision,
          edits: [{ op: "paint", kind: "water", area: { x: 6, y: 3, width: 1, height: 1 } }],
        });
        await live.complete(saved.revision, loss === "superseded receipt");
      });
      if (loss === "unavailable") await button(page, "Retry reload").click();
      if (loss === "stalled download") await page.keyboard.press("Escape");
      await expect(page.locator("[data-review]")).toHaveCount(0);
      await expect(button(page, "Save artwork")).toBeEnabled();
      await expect(sceneSaveState(page)).toContainText("Artwork unsaved");
      await expect(page.locator("html")).toHaveJSProperty("inert", false);
      if (loss === "stalled download") {
        expect(live.downloads).toHaveLength(1);
        const delivered = page.waitForResponse((response) =>
          response.url().includes("/desktop/drafts/"),
        );
        live.finishDownload();
        await delivered;
        await expect(
          page.getByText("Could not download the draft. Save panel unavailable"),
        ).toBeVisible();
        await expect(page.getByRole("alertdialog")).toHaveCount(0);
        await expect(sceneSaveState(page)).toContainText("Artwork unsaved");
      }
      expect(live.requests.filter((path) => path.endsWith("/write"))).toHaveLength(1);
      await chooseEditingMode(page, "Blockout");
      await expect.poll(() => blockoutPixel(page, 6, 3)).toBeGreaterThan(0);
    },
  );
}
