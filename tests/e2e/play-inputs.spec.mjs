import { unzipSync } from "fflate";
import { readFile } from "node:fs/promises";
import { test, expect, openWorld } from "./fixtures.mjs";
import { tilePoint } from "./helpers/canvas.mjs";
import { snapshot } from "./helpers/project.mjs";
import { desktopSizes } from "./helpers/workbench-layout.mjs";
import { sceneSaveState } from "./helpers/scene-controls.mjs";

test("Play sees the blocked spawn while Tiled receives saved geometry @platform-parity", async ({
  page,
  workspace,
}, info) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = {
      profile: "top-down",
      elements: [{ id: "start", kind: "player-spawn", x: 2, y: 2, width: 1, height: 1 }],
    };
  });
  const saved = await snapshot(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  const point = await tilePoint(page, 2, 2);
  await page.mouse.click(point.x, point.y);
  const play = button("Play scene");
  const trigger = button("Export scene");
  await play.press("Enter");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    /spawn is on a blocked tile/,
  );
  await page.keyboard.press("Escape");
  await expect(play).toBeFocused();
  await trigger.click();
  const tiled = button("Export to Tiled");
  await expect(tiled).toBeVisible();
  await page.screenshot({ path: info.outputPath("export.png") });
  const downloading = page.waitForEvent("download");
  await tiled.press("Enter");
  const archive = unzipSync(await readFile(await (await downloading).path()));
  const map = JSON.parse(Buffer.from(archive["willow-bank.tmj"]).toString("utf8"));
  expect(map.properties.find((p) => p.name === "cartquiltRevision").value).toBe(saved.revision);
  expect(map.layers.find((l) => l.name === "Blockout").objects).toEqual([
    expect.objectContaining({ type: "blockout", x: 16, y: 16 }),
  ]);
  expect(await snapshot(page)).toEqual(saved);
  await expect(trigger).toBeFocused();
  await expect(button("Save blockout")).toBeEnabled();
  await expect(play).toHaveAccessibleDescription("Uses working changes");
  const qualifier = page.getByText("Play uses draft", { exact: true });
  for (const size of desktopSizes) {
    await page.setViewportSize(size);
    await expect(qualifier).toBeInViewport({ ratio: 1 });
    await trigger.press("Enter");
    await expect(tiled).toHaveAccessibleDescription(
      "Exports the last saved scene. Excludes unsaved Blockout.",
    );
    await expect(page.getByRole("group", { name: "Export scene" })).toBeInViewport({ ratio: 1 });
    await tiled.press("Escape");
    await expect(trigger).toBeFocused();
  }
  await button("Save blockout").press("Enter");
  await expect(sceneSaveState(page)).toHaveText("Saved");
  await expect(qualifier).toHaveCount(0);
  await expect(play).toHaveAccessibleDescription("");
  await trigger.click();
  await expect(tiled).toHaveAccessibleDescription("Exports the last saved scene");
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual([
    { kind: "blocked", x: 2, y: 2, width: 1, height: 1 },
  ]);
});
