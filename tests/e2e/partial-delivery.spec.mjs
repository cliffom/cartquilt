import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { pumpHouses } from "../fixtures/pump-houses.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { tilePoint } from "./helpers/canvas.mjs";
import { historyButton } from "./helpers/history.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { snapshot } from "./helpers/project.mjs";
import { chooseEditingMode, modeTab } from "./helpers/scene-controls.mjs";
import { expectKeyboardFocus } from "./helpers/workbench-layout.mjs";

test("partial delivery preserves sprite history and exports only the saved wall @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, pumpHouses);
  const path = join(workspace.folder, "threadvale");
  const bytes = () => readFile(join(path, "project.json"), "utf8");
  const original = await bytes();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const current = page.locator('[data-scene="pump-32"].map-card');
  await current.dblclick();
  await expect(page.getByLabel("Blockout canvas")).toBeVisible();
  const point = await tilePoint(page, 2, 2);
  await page.mouse.click(point.x, point.y);
  await chooseEditingMode(page, "Sprites", "keyboard");
  const actor = page.locator(".scene-actor");
  await actor.press("Enter");
  const x = page.getByLabel("X (px)", { exact: true });
  await expect(x).toHaveValue("73");
  await x.press("ArrowUp");
  await x.press("Enter");
  await expect(actor).toContainText("74, 66");
  for (const mode of ["Blockout", "Sprites"])
    await expect(modeTab(page, mode)).toHaveAccessibleDescription("Unsaved changes");
  expect(await bytes()).toBe(original);
  await chooseEditingMode(page, "Blockout", "keyboard");
  await button("Save blockout").press("Enter");
  await expect(modeTab(page, "Blockout")).not.toHaveAccessibleDescription("Unsaved changes");
  await expect(modeTab(page, "Sprites")).toHaveAccessibleDescription("Unsaved changes");
  const saved = await bytes();
  const scene = JSON.parse(saved).scenes.find((s) => s.id === "pump-32");
  expect(scene.actors[0].x).toBe(73);
  expect(scene.blockout.terrain).toEqual([{ kind: "blocked", x: 2, y: 2, width: 1, height: 1 }]);
  const { revision } = await snapshot(page);
  await button("World map").press("Enter");
  const trigger = button("Export World to Tiled");
  await trigger.press("Enter");
  await button("Clear all").press("Enter");
  for (const name of ["Pump House 32", "Pump House Annex · pump-34"]) {
    await page.getByRole("checkbox", { name, exact: true }).press("Space");
  }
  const download = page.waitForEvent("download");
  await button("Export Tiled archive").press("Enter");
  const zip = await readFile(await (await download).path());
  await expectKeyboardFocus(trigger);
  const entries = unzipSync(zip);
  const json = (name) => JSON.parse(strFromU8(entries[name]));
  const sceneIds = ["pump-32", "pump-34"];
  expect(json("manifest.json").revision).toBe(revision);
  expect(
    Object.keys(entries)
      .filter((name) => name.endsWith(".tmj"))
      .sort(),
  ).toEqual(sceneIds.map((id) => id + ".tmj"));
  for (const id of sceneIds) {
    const objects = json(id + ".tmj").layers.flatMap((layer) => layer.objects ?? []);
    expect(objects.filter((o) => o.type === "actor").map((o) => o.x)).toEqual([73]);
    expect(objects.filter((o) => o.type === "terrain")).toEqual(
      id === "pump-32"
        ? [expect.objectContaining({ name: "blocked", x: 16, y: 16, width: 8, height: 8 })]
        : [],
    );
  }
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const result = await call("export_world", { path, baseRevision: revision, sceneIds });
    expect(Buffer.from(result.zip, "base64")).toEqual(zip);
  });
  await button("Open scene").press("Enter");
  await chooseEditingMode(page, "Sprites", "keyboard");
  await expect(actor).toContainText("74, 66");
  await historyButton(page, "Undo").press("Enter");
  await expect(actor).toContainText("73, 66");
  await expect(button("Save sprites")).toBeDisabled();
  await historyButton(page, "Redo").press("Enter");
  await expect(actor).toContainText("74, 66");
  await expect(button("Save sprites")).toBeEnabled();
  expect(await bytes()).toBe(saved);
  expect((await snapshot(page)).revision).toBe(revision);
});
