import { expect, openWorld, test } from "./fixtures.mjs";
import { checkControlLabel } from "./helpers/control-label.mjs";
import {
  chooseEditingMode,
  sceneInspector,
  showSceneInspector,
} from "./helpers/scene-controls.mjs";
import { controlTab, desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { snapshot } from "./helpers/project.mjs";

async function disclosureEdge(summary) {
  const box = await summary.boundingBox();
  const label = await summary.locator(".ui-control-label").boundingBox();
  const arrow = await summary.locator("> svg").boundingBox();
  expect(label.x - box.x).toBeCloseTo(8);
  expect(box.x + box.width - arrow.x - arrow.width).toBeCloseTo(8);
  expect(label.x + label.width).toBeLessThanOrEqual(arrow.x);
  expect(box.height).toBe(32);
  await expect(summary).toHaveCSS("font-weight", "600");
  return arrow.x + arrow.width;
}

async function fieldGap(above, below) {
  const first = await above.boundingBox();
  const second = await below.boundingBox();
  expect(second.y - first.y - first.height).toBeGreaterThanOrEqual(8);
}

const fieldEdge = "rgb(116, 137, 131)";

for (const [index, size] of desktopSizes.entries()) {
  test(`World and Scene keep inspector boundaries aligned at ${size.width} @platform-parity`, async ({
    page,
    workspace,
    browserName,
  }) => {
    await page.setViewportSize(size);
    await openWorld(page, workspace);
    const before = await snapshot(page);
    const button = (name) => page.getByRole("button", { name, exact: true });
    const world = page.getByRole("complementary", { name: "World inspector" });
    const overview = world.getByRole("radio", { name: "World overview" });
    const view = world.locator("summary").filter({ hasText: "World view" });
    await overview.check();
    await page.evaluate(() => document.fonts.ready);
    await expect(overview.locator("+ span")).not.toHaveCSS("box-shadow", "none");
    await expect(overview.locator("+ span")).toHaveCSS("height", "30px");
    await overview.press(controlTab(browserName));
    await expectKeyboardFocus(view);
    await checkControlLabel(view);
    const edge = await disclosureEdge(view);
    await view.press("Space");
    await expectKeyboardFocus(view);
    expect(await disclosureEdge(view)).toBeCloseTo(edge);
    await expect(view.locator("> svg")).not.toHaveCSS("transform", "none");
    const region = button("Filter by region");
    await expect(region).toHaveCSS("border-top-color", fieldEdge);
    await fieldGap(region, button("Filter by floor").locator(".."));
    const checks = world.locator("summary").filter({ hasText: "Traversal checks" });
    await checks.hover();
    await expect(checks).toHaveCSS("background-color", "rgb(38, 47, 48)");
    await checks.click();
    expect(await disclosureEdge(checks)).toBeCloseTo(edge);
    const details = world.getByRole("radio", { name: "Scene details" });
    await details.check();
    await overview.check();
    await expect(region).toBeVisible();
    await view.press("Enter");
    await expect(region).toBeHidden();
    await expect(view.locator("> svg")).toHaveCSS("transform", "none");
    await details.check();
    await button("Open scene").click();
    const scene = sceneInspector(page);
    const plane = page.locator(".blockout-plane");
    const viewport = page.locator(".blockout-viewport");
    const zoom = page.locator(".scene-viewbar .zoom-level");
    const fitted = `${[400, 500, 600, 700][index]}%`;
    await expect(zoom).toHaveText(fitted);
    const camera = await plane.boundingBox();
    const bounds = await viewport.boundingBox();
    const cell = scene.locator(".scene-cell-info summary");
    await cell.press("Enter");
    await expectKeyboardFocus(cell);
    expect(await disclosureEdge(cell)).toBeCloseTo(edge);
    await checkControlLabel(cell);
    await expect(button("Collision override")).toHaveCSS("border-top-color", fieldEdge);
    await showSceneInspector(page, "Details");
    await expect(button("Scene type")).toHaveCSS("border-top-color", fieldEdge);
    await showSceneInspector(page, "Editing");
    await expect(scene.locator(".scene-cell-info details")).toHaveJSProperty("open", true);
    await cell.press("Space");
    await chooseEditingMode(page, "Artwork", "keyboard");
    const pack = button("Pack");
    const search = scene.getByRole("searchbox", { name: "Search tiles by name or pack" });
    // Pack mounts before the asynchronous catalog adds Search to the focus order.
    await expect(search).toBeVisible();
    await pack.press(controlTab(browserName));
    await expectKeyboardFocus(search);
    await expect(search).toHaveCSS("height", "32px");
    await expect(search).toHaveCSS("border-top-color", fieldEdge);
    await fieldGap(pack, search);
    const sizePicker = button("Brush size");
    await fieldGap(search, sizePicker.locator(".."));
    await expect(sizePicker).toBeDisabled();
    await expect(sizePicker).toHaveCSS("border-top-style", "dashed");
    await expect(scene.locator(".scene-palette img").first()).toHaveCSS(
      "image-rendering",
      "pixelated",
    );
    await chooseEditingMode(page, "Sprites", "keyboard");
    const sprites = scene.getByRole("searchbox", { name: "Search sprites by name or pack" });
    await fieldGap(sprites, scene.getByRole("group", { name: "Sprite palette" }));
    const actor = scene.locator(".scene-actor").first();
    await actor.press("Enter");
    await expect(actor).toHaveAttribute("aria-pressed", "true");
    await expect(actor).not.toHaveCSS("box-shadow", "none");
    const x = scene.getByRole("spinbutton", { name: "X (px)" });
    await expect(x).toHaveCSS("border-top-color", fieldEdge);
    await x.fill("999");
    await expect(x).toHaveCSS("border-top-color", "rgb(255, 185, 173)");
    await expect(x).toHaveAccessibleDescription(/Use whole pixels/);
    await x.press("Escape");
    await expectKeyboardFocus(x);
    await expect(x).toHaveCSS("border-top-color", fieldEdge);
    expect(await scene.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await expect(page.locator(".scene-options")).toHaveCSS("height", "48px");
    expect(await viewport.boundingBox()).toEqual(bounds);
    expect(await plane.boundingBox()).toEqual(camera);
    await expect(zoom).toHaveText(fitted);
    if (browserName === "chromium") {
      await page.emulateMedia({ forcedColors: "active" });
      await expect(actor).toHaveCSS("border-inline-start-width", "3px");
      await expect(scene.locator(".ui-segmented-choice input:checked + span")).toHaveCSS(
        "border-block-end-width",
        "2px",
      );
      await expectKeyboardFocus(x);
    }
    expect((await snapshot(page)).revision).toBe(before.revision);
  });
}
