import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { pumpHouses } from "../fixtures/pump-houses.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { stroke } from "./helpers/canvas.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { snapshot } from "./helpers/project.mjs";
import { desktopSizes, controlTab, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const checkbox = (scope, name) => scope.getByRole("checkbox", { name, exact: true });

test("export two saved rooms across searches with a retained draft @platform-parity", async ({
  page,
  workspace,
  browserName,
}, info) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, pumpHouses);
  const revision = (await snapshot(page)).revision;
  const current = page.locator('[data-scene="pump-32"].map-card');
  await current.dblclick();
  await expect(page.getByLabel("Blockout canvas")).toBeVisible();
  await stroke(page, 2, 2, 3, 2);
  await page.mouse.up();
  await expect(button(page, "Save blockout")).toBeEnabled();
  await button(page, "World map").click();
  await expect(current).toHaveAttribute("aria-pressed", "true");
  const trigger = button(page, "Export World to Tiled");
  const plane = page.locator(".world-plane");
  const camera = await plane.getAttribute("style");
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Export World to Tiled" });
  const cancel = button(dialog, "Cancel");
  const submit = button(dialog, "Export Tiled archive");
  await expect(dialog).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const status = dialog.getByRole("status");
  const search = dialog.getByRole("textbox", { name: "Search saved scenes" });
  const clear = button(dialog, "Clear all");
  const tab = controlTab(browserName);
  const projectRequests = [];
  page.on("request", (request) => {
    const { pathname, searchParams } = new URL(request.url());
    // The watch poll runs independently while the dialog is open.
    if (
      !pathname.includes("/api/project") ||
      (request.method() === "GET" && searchParams.has("since"))
    )
      return;
    projectRequests.push([request.method(), pathname, request.postDataJSON()]);
  });
  await expect(submit).toBeInViewport({ ratio: 1 });
  await expectKeyboardFocus(search);
  await expect(status).toHaveText("34 of 34 selected");
  await page.screenshot({ path: info.outputPath("after.png") });
  await page.keyboard.press(tab);
  await expectKeyboardFocus(checkbox(dialog, "All scenes"));
  await page.keyboard.press(tab);
  await expectKeyboardFocus(clear);
  await page.keyboard.press("Enter");
  await expectKeyboardFocus(search);
  await expect(status).toHaveText("0 of 34 selected");
  await expect(submit).toBeDisabled();
  await page.keyboard.type("pump 32");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  const pump = checkbox(dialog, "Pump House 32");
  await expectKeyboardFocus(pump);
  await page.keyboard.press("Space");
  await expect(pump).toBeChecked();
  await page.keyboard.press(`Shift+${tab}`);
  await expectKeyboardFocus(clear);
  await search.fill("annex");
  await expect(status).toHaveText("1 of 34 selected (1 hidden) · 2 shown");
  const annex = checkbox(dialog, "Pump House Annex · pump-34");
  await annex.check();
  await expect(checkbox(dialog, "Pump House Annex · pump-33")).not.toBeChecked();
  await expect(checkbox(dialog, "All matches (2)")).toBeChecked({ indeterminate: true });
  await expect(status).toHaveText("2 of 34 selected (1 hidden) · 2 shown");
  await page.screenshot({ path: info.outputPath("two.png") });
  await page.keyboard.press("Escape");
  await expectKeyboardFocus(trigger);
  await expect(plane).toHaveAttribute("style", camera);
  await expect(current).toHaveAttribute("aria-pressed", "true");
  await trigger.press("Enter");
  await expect(status).toHaveText("34 of 34 selected");
  await clear.click();
  await search.fill("pump 32");
  await pump.check();
  await search.fill("annex");
  await annex.check();
  await annex.press(tab);
  await expectKeyboardFocus(cancel);
  await page.keyboard.press(tab);
  await expectKeyboardFocus(submit);
  expect(projectRequests).toEqual([]);
  const download = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  const zip = await readFile(await (await download).path());
  await expectKeyboardFocus(trigger);
  await expect(plane).toHaveAttribute("style", camera);
  await expect(current).toHaveAttribute("aria-pressed", "true");
  const sceneIds = ["pump-32", "pump-34"];
  expect(projectRequests).toEqual([
    [
      "POST",
      expect.stringMatching(/\/api\/project\/export\/tiled$/),
      { baseRevision: revision, sceneIds },
    ],
  ]);
  const files = unzipSync(zip);
  const manifest = JSON.parse(strFromU8(files["manifest.json"]));
  expect(manifest.revision).toBe(revision);
  expect(manifest.scenes.map(({ id }) => id)).toEqual(sceneIds);
  expect(
    Object.keys(files)
      .filter((name) => name.endsWith(".tmj"))
      .sort(),
  ).toEqual(["pump-32.tmj", "pump-34.tmj"]);
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const archive = await call("export_world", {
      path: join(workspace.folder, "threadvale"),
      baseRevision: revision,
      sceneIds,
    });
    expect(archive.revision).toBe(revision);
    expect(Buffer.from(archive.zip, "base64")).toEqual(zip);
  });
  expect((await snapshot(page)).revision).toBe(revision);
  await button(page, "Open scene").click();
  await expect(button(page, "Save blockout")).toBeEnabled();
});

test.describe("World export on touch screens", () => {
  test.use({ hasTouch: true });
  test("bulk selection is scoped to matches while the footer stays visible @platform-parity", async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace, pumpHouses);
    const trigger = button(page, "Export World to Tiled");
    await trigger.tap();
    const dialog = page.getByRole("dialog", { name: "Export World to Tiled" });
    const list = dialog.getByRole("group", { name: "Scenes from the saved project" });
    const search = dialog.getByRole("textbox");
    const status = dialog.getByRole("status");
    const submit = button(dialog, "Export Tiled archive");
    const cancel = button(dialog, "Cancel");
    for (const size of [...desktopSizes, { width: 320, height: 760 }, desktopSizes[0]]) {
      await page.setViewportSize(size);
      await expect(dialog).toBeInViewport({ ratio: 1 });
      await expect(cancel).toBeInViewport({ ratio: 1 });
      await expect(submit).toBeInViewport({ ratio: 1 });
      await expect(status).toBeInViewport({ ratio: 1 });
      expect(
        await dialog.evaluate(
          (node) => node.scrollHeight <= node.clientHeight && node.scrollWidth <= node.clientWidth,
        ),
      ).toBe(true);
      expect(
        await list.evaluate(
          (node) => node.scrollHeight > node.clientHeight && node.scrollWidth <= node.clientWidth,
        ),
      ).toBe(true);
    }
    await list.getByRole("checkbox").last().focus();
    await expect.poll(() => list.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
    await expect(submit).toBeInViewport({ ratio: 1 });
    await search.fill("building");
    await expect.poll(() => list.evaluate((node) => node.scrollTop)).toBe(0);
    await search.fill("annex");
    const master = checkbox(dialog, "All matches (2)");
    await master.tap();
    await expect(status).toHaveText("32 of 34 selected (32 hidden) · 2 shown");
    await list.getByRole("checkbox").first().tap();
    await expect(master).toBeChecked({ indeterminate: true });
    await master.tap();
    await expect(master).toBeChecked();
    await expect(status).toHaveText("34 of 34 selected (32 hidden) · 2 shown");
    await search.fill("No such room");
    await expect(list).toContainText("No matching scenes");
    await expect(checkbox(dialog, "All matches (0)")).toBeDisabled();
    await expect(submit).toBeEnabled();
    await button(dialog, "Clear all").tap();
    await expect(submit).toBeDisabled();
    await cancel.tap();
    await expect(trigger).toBeFocused();
  });
});

test("two saved scenes keep the direct checklist @platform-parity", async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await button(page, "Export World to Tiled").click();
  const dialog = page.getByRole("dialog", { name: "Export World to Tiled" });
  await expect(dialog.getByRole("checkbox")).toHaveCount(2);
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await expect(dialog.getByRole("status")).toHaveText("2 of 2 selected");
  await checkbox(dialog, "Willow Bank").uncheck();
  await checkbox(dialog, "Loom Yard").uncheck();
  await expect(button(dialog, "Export Tiled archive")).toBeDisabled();
});

test("a stale export keeps the subset, error and keyboard focus in the dialog @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, pumpHouses);
  const trigger = button(page, "Export World to Tiled");
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Export World to Tiled" });
  await button(dialog, "Clear all").press("Enter");
  const search = dialog.getByRole("textbox");
  await search.fill("pump 32");
  await checkbox(dialog, "Pump House 32").press("Space");
  const file = join(workspace.folder, "threadvale", "project.json");
  const project = JSON.parse(await readFile(file, "utf8"));
  project.name = "Edited outside Cartquilt";
  const newer = JSON.stringify(project);
  await writeFile(file, newer);
  const submit = button(dialog, "Export Tiled archive");
  const response = page.waitForResponse("**/api/project/export/tiled");
  await submit.press("Enter");
  expect((await response).status()).toBe(409);
  await expect(dialog.getByRole("alert")).toContainText("project changed on disk");
  await expect(search).toHaveValue("pump 32");
  await expect(checkbox(dialog, "Pump House 32")).toBeChecked();
  await expectKeyboardFocus(submit);
  await expect(button(dialog, "Cancel")).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expectKeyboardFocus(trigger);
  expect(await readFile(file, "utf8")).toBe(newer);
});
