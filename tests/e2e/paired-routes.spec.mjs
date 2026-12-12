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
  await button("Review latest").click();
  await expect(dialog).toContainText("Loom Garden");
  await expect(dialog.getByLabel("Exit name")).toHaveValue("Bridge");
  await button("Preview connection").click();
  await button("Apply connection").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const [source, target] = (await snapshot(page)).project.scenes;
  expect(source.exits).toHaveLength(1);
  expect(target.name).toBe("Loom Garden");
  expect(target.entrances).toHaveLength(1);
});
