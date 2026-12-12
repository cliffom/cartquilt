import { controlTab, desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { tilePoint } from "./helpers/canvas.mjs";
import { chooseEditingMode, modeTab, sceneSaveState } from "./helpers/scene-controls.mjs";
import { previewWillowSprite, writeActorFromAnotherClient } from "./helpers/sprites.mjs";
import { snapshot } from "./helpers/project.mjs";

test("save Sprites and return to outstanding targets by keyboard @platform-parity", async ({
  page,
  workspace,
  browserName,
}, info) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = async (x, y) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  const original = (await snapshot(page)).project.scenes[0];
  await button("Open scene").click();
  await click(2, 2);
  await chooseEditingMode(page, "Artwork");
  await button("Add artwork layer").click();
  await chooseEditingMode(page, "Sprites");
  await click(10, 9);
  const canvas = page.getByLabel("Sprite canvas", { exact: true });
  await canvas.press("Control+c");
  await canvas.press("Control+v");
  await click(4, 3);
  await button("Save sprites").click();
  await expect(button("Save sprites")).toBeDisabled();
  await expect(modeTab(page, "Sprites")).not.toHaveAccessibleDescription("Unsaved changes");
  const saved = (await snapshot(page)).project.scenes[0];
  expect(saved.actors.length).toBe(original.actors.length + 1);
  expect(saved.blockout).toEqual(original.blockout);
  expect(saved.tileLayers).toEqual(original.tileLayers);
  await page.screenshot({ path: info.outputPath("partial.png") });
  await button("Switch project").press("Enter");
  await page.screenshot({ path: info.outputPath("targets.png") });
  await page.keyboard.press("Escape");
  await expect(button("Switch project")).toBeFocused();
  await expect(sceneSaveState(page)).toHaveText("Sprites saved · Blockout, Artwork unsaved");

  for (const size of desktopSizes) {
    await page.setViewportSize(size);
    await expect(sceneSaveState(page)).toBeInViewport({ ratio: 1 });
    for (const name of ["Blockout", "Artwork"]) {
      await expect(modeTab(page, name).locator(".scene-draft-mark")).toBeVisible();
      await expect(modeTab(page, name)).toHaveAccessibleDescription("Unsaved changes");
    }
  }
  await button("World map").click();
  for (const mode of ["Blockout", "Artwork"]) {
    await button("Switch project").press("Enter");
    const link = button("Willow Bank · " + mode);
    if (mode === "Artwork") await page.keyboard.press(controlTab(browserName));
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expectKeyboardFocus(modeTab(page, mode));
    await expect(modeTab(page, mode)).toHaveAttribute("aria-selected", "true");
  }
  await page.route("**/api/project/scenes/*/artwork", (route) => route.fulfill({ status: 400 }), {
    times: 1,
  });
  await button("Save artwork").press("Enter");
  await expect(sceneSaveState(page)).toHaveText("Save failed · artwork");
  const art = page.getByLabel("Artwork canvas", { exact: true });
  await art.press("Control+z");
  await expect(modeTab(page, "Sprites")).toHaveAccessibleDescription("Unsaved changes");
  await art.press("Control+z");
  await expect(sceneSaveState(page)).toHaveText("Blockout, Sprites unsaved");
  await art.press("Control+Shift+z");
  await expect(sceneSaveState(page)).toHaveText("Blockout, Artwork, Sprites unsaved");
  await art.press("Control+Shift+z");
  await expect(sceneSaveState(page)).toHaveText("Blockout, Artwork unsaved");
  expect((await snapshot(page)).project.scenes[0]).toEqual(saved);
});

test("reports a successful save beside the other target's failure @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const before = (await snapshot(page)).project.scenes[0];
  await button("Open scene").click();
  const point = await tilePoint(page, 2, 2);
  await page.mouse.click(point.x, point.y);
  await expect(modeTab(page, "Blockout")).toHaveAccessibleDescription("Unsaved changes");
  await page.route("**/api/project/scenes/*/blockout", (route) => route.fulfill({ status: 400 }), {
    times: 1,
  });
  await button("Save blockout").click();
  await expect(sceneSaveState(page)).toHaveText("Save failed · blockout");
  await chooseEditingMode(page, "Artwork");
  await button("Add artwork layer").click();
  await button("Save artwork").click();
  await expect(sceneSaveState(page)).toHaveText("Artwork saved · Blockout save failed");
  await expect(sceneSaveState(page)).toBeInViewport({ ratio: 1 });
  const saved = (await snapshot(page)).project.scenes[0];
  expect(saved.tileLayers).toHaveLength((before.tileLayers?.length ?? 0) + 1);
  expect(saved.blockout).toEqual(before.blockout);
  await chooseEditingMode(page, "Blockout", "keyboard");
  await button("Save blockout").press("Enter");
  await expect(sceneSaveState(page)).toHaveText("Saved");
});

test("distinguishes equal scene names when opening drafts @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes }) => {
    for (const scene of scenes) scene.name = "Bank";
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  for (const id of ["willow-bank", "loom-yard"]) {
    await page
      .locator(".world-sidebar")
      .getByRole("button", { name: `Bank · ${id}`, exact: true })
      .dblclick();
    expect(new URL(page.url()).pathname.endsWith(`/scenes/${id}/`)).toBe(true);
    const point = await tilePoint(page, 2, 2);
    await page.mouse.click(point.x, point.y);
    await expect(modeTab(page, "Blockout")).toHaveAccessibleDescription("Unsaved changes");
    await button("World map").click();
  }
  for (const id of ["willow-bank", "loom-yard"]) {
    await button("Switch project").press("Enter");
    const target = "Bank (" + id + ")";
    await expect(page.getByRole("dialog").getByText(target, { exact: true })).toBeVisible();
    await button(target + " · Blockout").press("Enter");
    await expectKeyboardFocus(modeTab(page, "Blockout"));
    expect(new URL(page.url()).pathname.endsWith("/scenes/" + id + "/")).toBe(true);
  }
});

test("a changed placement does not generate a success receipt", async ({ page, workspace }) => {
  const { actions, save } = await previewWillowSprite(page, workspace);
  await chooseEditingMode(page, "Blockout");
  const point = await tilePoint(page, 2, 2);
  await page.mouse.click(point.x, point.y);
  await expect(modeTab(page, "Blockout")).toHaveAccessibleDescription("Unsaved changes");
  await chooseEditingMode(page, "Sprites");
  await page.route(
    actions,
    async (route) => {
      const { artwork } = route.request().postDataJSON();
      await writeActorFromAnotherClient(page, actions, {
        op: "place-sprite",
        actorId: artwork.actorId,
        sprite: artwork.sprite,
        area: { ...artwork.area, x: 4 },
      });
      await route.continue();
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved");
  await page.getByRole("button", { name: "Review latest" }).click();
  const changed = await snapshot(page);
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Its saved actor was kept");
  await expect(sceneSaveState(page)).toHaveText("Blockout unsaved");
  expect(await snapshot(page)).toEqual(changed);
});
