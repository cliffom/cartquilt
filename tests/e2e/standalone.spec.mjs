import { chooseEditingMode, showSceneInspector } from "./helpers/scene-controls.mjs";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "./fixtures.mjs";

test.use({ standalone: true });

test("a copied executable serves the editor and edits its bundled starter", async ({
  page,
  workspace,
}) => {
  await page.goto(workspace.origin);
  await expect(page.getByRole("heading", { name: "World map", exact: true })).toBeVisible();
  expect(
    await page.evaluate(() =>
      [...document.styleSheets].some(
        (sheet) => sheet.href?.includes("/bundles/") && sheet.cssRules.length > 0,
      ),
    ),
  ).toBe(true);

  await page.locator(".world-sidebar").getByRole("button", { name: "Willow Bank" }).click();
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await expect(page).toHaveURL(/\/scenes\/willow-bank\/#blockout$/);
  // Decode both project-local artwork and the built-in palette from this server.
  await page.evaluate(async () => {
    for (const src of ["/assets/willow.png", "/assets/courier.png", "/starter/floor.png"]) {
      const image = new Image();
      image.src = src;
      await image.decode();
    }
  });
  await chooseEditingMode(page, "Sprites");
  await page.locator(".scene-actor img").evaluate((image) => image.decode());
  await showSceneInspector(page, "Details");
  await page.getByRole("button", { name: "Rename scene…", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Rename scene" });
  await dialog.getByLabel("Name", { exact: true }).fill("Willow Landing");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Willow Landing", exact: true })).toBeVisible();
  const manifest = JSON.parse(
    await readFile(join(workspace.folder, "Threadvale", "cartquilt.json"), "utf8"),
  );
  expect(manifest.scenes.find(({ id }) => id === "willow-bank").name).toBe("Willow Landing");
  expect(await readdir(join(workspace.folder, "bin"))).toEqual(["cartquilt.exe"]);
});
