import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { snapshot } from "./helpers/project.mjs";
import { mockStandardGamepad } from "./helpers/playtest.mjs";
import { stroke } from "./helpers/canvas.mjs";

function spawn({ scenes: [source] }) {
  source.blockout = {
    profile: "top-down",
    elements: [{ id: "start", kind: "player-spawn", x: 2, y: 4, width: 1, height: 1 }],
    terrain: [],
  };
}

async function place(page, back) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog", { name: "Connect rooms" });
  await button("Connect rooms · Loom Yard").press("Enter");
  await expect(dialog.getByLabel("Exit name")).toBeFocused();
  for (const [key, value] of Object.entries({
    "connection-label": "Bridge",
    entranceName: "Landing",
    x: 4,
    y: 4,
    entryx: 19,
    entryy: 5,
  })) {
    await dialog.locator('input[name="' + key + '"]').fill(String(value));
  }
  if (back) {
    await dialog.getByLabel("Create return route").check();
    await dialog.getByLabel("Return arrival Y").fill("6");
    await dialog.getByLabel("Return exit X").fill("19");
    await dialog.getByLabel("Return exit Y").fill("5");
  }
  return dialog;
}

for (const back of [false, true]) {
  test(
    "checks " +
      (back ? "two-way" : "one-way") +
      " World, MCP and saved Play parity @platform-parity",
    async ({ page, workspace }, testInfo) => {
      await mockStandardGamepad(page);
      await openWorld(page, workspace, spawn);
      const path = join(workspace.folder, "threadvale");
      const copy = join(workspace.folder, "twin");
      await cp(path, copy, { recursive: true });
      const before = await snapshot(page);
      const button = (name) => page.getByRole("button", { name, exact: true });
      const dialog = await place(page, back);
      const input = {
        path: copy,
        baseRevision: before.revision,
        sourceSceneId: "willow-bank",
        destinationSceneId: "loom-yard",
        exitName: "Bridge",
        trigger: { x: 4, y: 4, width: 1, height: 1 },
        entranceName: "Landing",
        arrival: { x: 19, y: 5 },
        ...(back && {
          returnRoute: { trigger: { x: 19, y: 5 }, arrival: { x: 0, y: 6 }, entranceId: "" },
        }),
      };
      await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
        if (back) {
          await button("Preview connection").click();
          await expect(dialog.getByRole("alert")).toContainText("overlaps");
          await expect(call("apply_connection", input)).rejects.toThrow("overlaps");
          expect((await call("open_project", { path: copy })).revision).toBe(before.revision);
          expect(await snapshot(page)).toEqual(before);
          input.returnRoute.trigger.x = 17;
          await dialog.getByLabel("Return exit X").fill("17");
        }
        for (const [width, height] of [
          [1024, 768],
          [1280, 800],
          [1440, 900],
          [1920, 1080],
        ]) {
          await page.setViewportSize({ width, height });
          await expect(button("Preview connection")).toBeInViewport({ ratio: 1 });
          expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(
            1,
          );
        }
        await page.setViewportSize({ width: 1024, height: 768 });
        const plan = await call("preview_connection", input);
        await button("Preview connection").press("Enter");
        const review = page.getByRole("dialog", { name: "Review connection" });
        await expect(review.getByRole("heading")).toBeFocused();
        await expect(page.locator(".map-line[data-pending]")).toHaveCount(back ? 2 : 1);
        await expect(button("Apply connection")).toBeInViewport({ ratio: 1 });
        expect(await snapshot(page)).toEqual(before);
        await page.screenshot({ path: testInfo.outputPath("review.png") });
        if (back) {
          await button("Edit endpoints").click();
          await expect(dialog.getByLabel("Return exit X")).toHaveValue("17");
          await button("Preview connection").click();
          await page.route(
            "**/api/project/connections",
            async (route) => {
              expect((await route.fetch()).ok()).toBe(true);
              await route.abort();
            },
            { times: 1 },
          );
        }
        await button("Apply connection").click();
        if (back) {
          await expect(review.getByRole("alert")).toContainText("Save unconfirmed");
          await expect(button("Edit endpoints")).toBeDisabled();
          await button("Retry save").click();
        }
        await expect(review).toBeHidden();
        const saved = await snapshot(page);
        const applied = await call("apply_connection", input);
        expect(applied.revision).toBe(saved.revision);
        expect(await call("apply_connection", input)).toEqual(applied);
        expect(await readFile(join(copy, "project.json"), "utf8")).toBe(
          await readFile(join(path, "project.json"), "utf8"),
        );
        const [source, target] = saved.project.scenes;
        expect(source.exits).toEqual([plan.exit]);
        expect(target.entrances).toEqual([plan.entrance]);
        expect(target.exits ?? []).toEqual(back ? [plan.returnRoute.exit] : []);
        expect(source.entrances ?? []).toEqual(back ? [plan.returnRoute.entrance] : []);
        const run = await call("playtest", {
          path,
          baseRevision: saved.revision,
          replay: true,
          inputs: [
            { ticks: 60, direction: "right" },
            { ticks: 60, direction: "left" },
          ],
        });
        expect(run.events.filter((e) => e.kind === "arrival").map((e) => e.exitName)).toEqual(
          back ? ["Bridge", "Return to Willow Bank"] : ["Bridge"],
        );
        await page.reload();
        await button("Play World").click();
        await page.keyboard.down("ArrowRight");
        await expect(page.getByRole("dialog", { name: "Playtest Loom Yard" })).toBeVisible();
        await page.keyboard.up("ArrowRight");
        if (back) {
          await page.keyboard.down("ArrowLeft");
          await expect(page.getByRole("dialog", { name: "Playtest Willow Bank" })).toBeVisible();
          await page.keyboard.up("ArrowLeft");
        }
        await button("Close playtest").click();
        await page.getByRole("radio", { name: "World overview" }).check();
        await page.getByText("World connections", { exact: true }).click();
        await button("Willow Bank · Bridge → Loom Yard · Landing").click();
        await expect(page.getByLabel("Selected exit area")).toHaveText("(4, 4) · 1 × 1");
      });
    },
  );
}

test("rechecks stale endpoints and guards the local draft @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, spawn);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await stroke(page, 1, 1, 3, 1);
  await page.mouse.up();
  await button("World map").click();
  const dialog = await place(page, false);
  await button("Preview connection").click();
  await expect(dialog.getByRole("alert")).toContainText("resolve drafts");
  await dialog.press("Escape");
  await button("Open scene").click();
  await button("Save blockout").click();
  await expect(button("Save blockout")).toBeDisabled();
  await button("World map").click();
  const before = await snapshot(page);
  expect(before.project.scenes[0].blockout.terrain).toHaveLength(1);
  await place(page, false);
  await button("Preview connection").click();
  await expect(button("Apply connection")).toBeVisible();
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    await call("edit_scene", {
      path: join(workspace.folder, "threadvale"),
      sceneId: "loom-yard",
      baseRevision: before.revision,
      action: "rename",
      name: "Loom Garden",
    });
  });
  const changed = await snapshot(page);
  await button("Apply connection").click();
  await expect(dialog.getByRole("alert")).toContainText("Another writer");
  expect(await snapshot(page)).toEqual(changed);
  await button("Review latest").press("Enter");
  await expect(dialog).toContainText("Loom Garden");
  await expect(dialog.getByRole("heading", { name: "Connect rooms" })).toBeFocused();
  await expect(dialog.getByLabel("Exit name")).toHaveValue("Bridge");
  await button("Preview connection").click();
  await button("Apply connection").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const [source, target] = (await snapshot(page)).project.scenes;
  expect(source.exits).toHaveLength(1);
  expect(target.name).toBe("Loom Garden");
  expect(target.entrances).toHaveLength(1);
});

test("review distinguishes entrance facing from the exit and World overrides @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, (p) => {
    spawn(p);
    p.settings = { facing: "right", velocity: "carry" };
  });
  const dialog = await place(page, false);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await dialog.getByLabel("Entrance facing").selectOption("left");
  await button("Preview connection").click();
  const review = page.getByRole("dialog", { name: "Review connection" });
  await expect(review).toContainText("Entrance facing · left");
  await expect(review).toContainText("Exit facing · World default (right)");
  await expect(review).toContainText("Velocity · World default (carry)");
  await button("Edit endpoints").click();
  await dialog.getByLabel("Override arrival facing").selectOption("up");
  await button("Preview connection").click();
  await expect(review).toContainText("Entrance facing · left");
  await expect(review).toContainText("Exit facing · up");
  await button("Apply connection").click();
  await expect(review).toBeHidden();
  const [source, destination] = (await snapshot(page)).project.scenes;
  expect(source.exits[0].facing).toBe("up");
  expect(destination.entrances[0].facing).toBe("left");
});

test("reconcile the return arrival when its existing ID is removed @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, (p) => {
    spawn(p);
    p.scenes[0].entrances = [{ id: "old", name: "Dock", x: 10, y: 8 }];
  });
  const dialog = await place(page, false);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await dialog.getByLabel("Create return route").check();
  await dialog.getByLabel("Return exit X").fill("17");
  await dialog.getByLabel("Return exit Y").fill("5");
  const result = page.waitForRequest("**/api/project/connections/preview");
  await button("Preview connection").click();
  const request = (await result).postDataJSON();
  await expect(button("Apply connection")).toBeVisible();
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const path = join(workspace.folder, "threadvale");
    const reviewed = await call("preview_connection", {
      path,
      ...request,
      returnRoute: { ...request.returnRoute, arrival: { x: 10, y: 8 } },
    });
    await call("edit_scene", {
      path,
      baseRevision: request.baseRevision,
      sceneId: "willow-bank",
      action: "remove-entrance",
      entrance: { id: "old", name: "Dock", x: 10, y: 8 },
    });
    await button("Apply connection").click();
    await button("Review latest").click();
    await expect(dialog.getByLabel("Return arrival X")).toBeVisible();
    expect(request.returnRoute.arrival).toEqual({ x: 10, y: 8 });
    expect(reviewed.returnRoute.entrance.id).toBe("old");
    await dialog.getByLabel("Return arrival X").fill("6");
    await button("Preview connection").click();
    await button("Apply connection").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect((await snapshot(page)).project.scenes[0].entrances).toMatchObject([{ x: 6, y: 0 }]);
  });
});

test("cancel allows independent setup and a completed link retires Resume", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Create destination scene…").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Scene name").fill("Pump House");
  await button("Create scene").click();
  await button("Resume · Connect rooms").click();
  await button("Cancel").click();
  await expect(button("Connect rooms · Sluice Walk")).toBeVisible();
  await button("Add entrance").click();
  await dialog.getByLabel("Name", { exact: true }).fill("Gate");
  await dialog.getByRole("button", { name: "Add entrance", exact: true }).click();
  const select = (name) =>
    page.locator(".world-sidebar").getByRole("button", { name, exact: true }).click();
  await select("Sluice Walk");
  await button("Add exit").click();
  await dialog.getByLabel("Name", { exact: true }).fill("Bridge");
  await button("Create exit").click();
  await select("Pump House");
  await expect(button("Resume · Connect rooms")).toHaveCount(0);
  await expect(button("Set up return to Sluice Walk…")).toBeVisible();
});

test("review refits on resize without changing the previous camera @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openWorld(page, workspace, spawn);
  const camera = page.locator(".world-plane");
  const prior = await camera.getAttribute("style");
  const dialog = await place(page, false);
  await dialog.getByRole("button", { name: "Preview connection" }).click();
  const review = page.getByRole("dialog", { name: "Review connection" });
  await expect(review).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect
    .poll(async () => {
      const box = await review.boundingBox();
      const card = await page.locator(".map-card[data-scene=loom-yard]").boundingBox();
      return card.x + card.width <= box.x;
    })
    .toBe(true);
  await review.press("Escape");
  await expect(camera).toHaveAttribute("style", prior);
});

test("route destinations distinguish authored names from generated labels @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, (p) => {
    const [source, room] = p.scenes;
    p.scenes = [
      source,
      ...["a", "b", "c"].map((id, i) => ({
        ...structuredClone(room),
        id,
        name: i === 2 ? "Pump House · b" : "Pump House",
        world: { x: 260 * (i + 1), y: 0 },
      })),
    ];
  });
  const picker = page.getByRole("button", { name: "Destination scene", exact: true });
  for (const [id, label] of [
    ["b", "Pump House · b"],
    ["c", "Pump House · b · c"],
  ]) {
    await picker.click();
    const menu = page.getByRole("menu", { name: "Destination scenes" });
    await expect(menu).toBeVisible();
    const option = menu.getByRole("menuitemradio", { name: label, exact: true });
    await expect(option).toHaveCount(1);
    await expect(option).toHaveAttribute("data-choice-value", id);
    await option.click();
    await page.getByRole("button", { name: "Connect rooms", exact: true }).click();
    await expect(page.getByText("Entrance · " + label, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
  }
});

test("failed preview returns focus to Preview connection @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, spawn);
  const dialog = await place(page, true);
  const preview = dialog.getByRole("button", { name: "Preview connection" });
  await preview.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("overlaps");
  await expect(preview).toBeFocused();
});

for (const dropped of [false, true]) {
  test(
    "busy project after " +
      (dropped ? "uncertain" : "first") +
      " apply retains the right retry and focus @platform-parity",
    async ({ page, workspace }) => {
      await openWorld(page, workspace, spawn);
      const before = await snapshot(page);
      await place(page, false);
      const b = (name) => page.getByRole("button", { name, exact: true });
      await b("Preview connection").press("Enter");
      const api = "**/api/project/connections";
      if (dropped) {
        await page.route(api, (r) => r.abort(), { times: 1 });
        await b("Apply connection").press("Enter");
        await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Save unconfirmed");
        await expect(b("Retry save")).toBeFocused();
      }
      await page.route(api, (r) => r.fulfill({ status: 409, body: "Project busy" }), { times: 1 });
      const action = b(dropped ? "Retry save" : "Apply connection");
      await action.focus();
      await page.keyboard.down("Enter");
      await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Project busy");
      await expect(b("Edit endpoints")).toBeEnabled({ enabled: !dropped });
      await expect(action).toBeFocused();
      await page.evaluate(() => {
        window.addEventListener(
          "keydown",
          (event) => {
            window.repeatBlocked = event.repeat && event.defaultPrevented;
          },
          { once: true },
        );
      });
      await page.keyboard.down("Enter");
      await page.keyboard.up("Enter");
      expect(await page.evaluate(() => window.repeatBlocked)).toBe(true);
      expect(await snapshot(page)).toEqual(before);
      await action.focus();
      await page.keyboard.down("Enter");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect((await snapshot(page)).revision).not.toBe(before.revision);
    },
  );
}
