import { controlTab } from "./helpers/workbench-layout.mjs";
import { historyButton } from "./helpers/history.mjs";
import { sceneDraftState, toggleSceneViewOption } from "./helpers/scene-controls.mjs";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { expect, openWorld, test } from "./fixtures.mjs";

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
]) {
  test(`inspects and exports the scrolling GBC fixture at ${viewport.width}px`, async ({
    page,
    workspace,
    browserName,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await openWorld(page, workspace, undefined, "reedwater-quay");
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const desk = page.locator(".scene-desk");
    await expect(desk.getByRole("heading", { name: "Towpath", exact: true })).toBeFocused();
    const diagnostics = desk.getByRole("button", { name: "GBC diagnostics", exact: true });
    await toggleSceneViewOption(page, "GBC viewport");
    await diagnostics.press("Enter");
    const frame = desk.locator(".scene-gbc-frame");
    await expect(frame).toBeVisible();
    await expect(desk.getByText("0 / 10", { exact: true })).toBeVisible();
    const x = desk.getByRole("slider", { name: "Camera X" });
    await desk
      .getByRole("button", { name: "Close GBC diagnostics" })
      .press(controlTab(browserName));
    await expect(x).toBeFocused();
    expect(await x.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
    await x.press("End");
    await expect(x).toHaveValue("96");
    const y = desk.getByRole("slider", { name: "Camera Y" });
    await x.press(controlTab(browserName));
    await expect(y).toBeFocused();
    await y.press("End");
    await expect(y).toHaveValue("48");
    await expect(desk.getByText("24 / 40", { exact: true })).toBeVisible();
    await expect(desk.getByText("12 / 10 · 2 over", { exact: true })).toBeVisible();
    await expect(desk.getByText("Scene Y 120 px", { exact: true })).toBeVisible();
    expect(
      await frame.evaluate((element) => {
        const plane = element.closest(".blockout-plane").getBoundingClientRect();
        const bounds = element.getBoundingClientRect();
        const zoom = plane.width / 256;
        return [
          (bounds.left - plane.left) / zoom,
          (bounds.top - plane.top) / zoom,
          bounds.width / zoom,
          bounds.height / zoom,
          getComputedStyle(element).pointerEvents,
          getComputedStyle(element.closest(".blockout-plane").querySelector("canvas"))
            .imageRendering,
        ];
      }),
    ).toEqual([96, 48, 160, 144, "none", "pixelated"]);
    await page.screenshot({ path: testInfo.outputPath("gbc-diagnostics.png") });

    await y.press("Escape");
    const endpoint = new URL("../../api/project", page.url()).href;
    const saved = await page.request.get(endpoint).then((response) => response.json());
    const canvas = desk.locator("canvas[aria-label='Blockout canvas']");
    const spawn = await canvas.evaluate((element) => {
      const plane = element.closest(".blockout-plane").getBoundingClientRect();
      const zoom = plane.width / 256;
      return { x: plane.left + 20 * zoom, y: plane.top + 68 * zoom };
    });
    await page.mouse.click(spawn.x, spawn.y);
    await expect(sceneDraftState(page)).toBeVisible();

    const actions = desk.getByRole("button", { name: "Export scene", exact: true });
    await actions.press("Enter");
    const exportButton = desk.getByRole("button", { name: "Export to GBDK blockout", exact: true });
    await expect(exportButton).toHaveAccessibleDescription(
      "Exports the last saved scene. Excludes unsaved Blockout.",
    );
    const downloading = page.waitForEvent("download");
    await exportButton.press("Enter");
    const download = await downloading;
    expect(download.suggestedFilename()).toBe("towpath-gbdk.zip");
    const archive = unzipSync(await readFile(await download.path()));
    expect(Buffer.from(archive["README.md"]).toString()).toContain(saved.revision);
    expect(Buffer.from(archive["scene.h"]).toString()).toContain("#define SPAWN_X 16");
    expect(Buffer.from(archive["main.c"]).toString()).toContain("move_bkg(camera_x, camera_y)");
    await download.saveAs(testInfo.outputPath("towpath-gbdk.zip"));
    await expect(actions).toBeFocused();
    await expect(sceneDraftState(page)).toBeVisible();
    await expect(historyButton(desk, "Undo")).toBeEnabled();
    expect(await page.request.get(endpoint).then((response) => response.json())).toEqual(saved);
    await desk.getByRole("button", { name: "World map", exact: true }).click();
    await expect(page.getByRole("heading", { name: "World map", exact: true })).toBeVisible();
  });
}
