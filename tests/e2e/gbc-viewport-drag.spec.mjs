import { controlTab } from "./helpers/workbench-layout.mjs";
import { historyButton } from "./helpers/history.mjs";
import { stageSpriteAt } from "./helpers/sprites.mjs";
import {
  chooseEditingMode,
  editingMode,
  sceneDraftState,
  toggleSceneViewOption,
} from "./helpers/scene-controls.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";

async function openTowpath(page, workspace) {
  await openWorld(page, workspace, undefined, "reedwater-quay");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const desk = page.locator(".scene-desk");
  await expect(desk.getByRole("heading", { name: "Towpath", exact: true })).toBeFocused();
  await toggleSceneViewOption(page, "GBC viewport");
  return desk;
}

function framePosition(frame) {
  return frame.evaluate((element) => {
    const zoom = element.offsetWidth / 160;
    return { x: element.offsetLeft / zoom, y: element.offsetTop / zoom };
  });
}

function clippedCanvasPixels(element) {
  const canvas = element
    .closest(".scene-editor")
    .querySelector(".blockout-viewport")
    .getBoundingClientRect();
  return new Promise((resolve) => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect();
      const box = entry.boundingClientRect;
      const visible = entry.intersectionRect;
      resolve(
        Math.max(
          Math.max(visible.left, canvas.left) - box.left,
          Math.max(visible.top, canvas.top) - box.top,
          box.right - Math.min(visible.right, canvas.right),
          box.bottom - Math.min(visible.bottom, canvas.bottom),
        ),
      );
    });
    observer.observe(element);
  });
}

async function expectVisibleOnCanvas(locator) {
  await expect(locator).toBeVisible();
  // Scrolling to a fractional boundary can leave a subpixel outside the scrollport.
  await expect.poll(() => locator.evaluate(clippedCanvasPixels)).toBeLessThanOrEqual(1);
}

test.describe("GBC viewport movement at 1024 × 768", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("drags at two zoom levels and keeps camera movement separate from editing", async ({
    page,
    workspace,
    browserName,
  }) => {
    const desk = await openTowpath(page, workspace);
    const diagnostics = desk.getByRole("button", { name: "GBC diagnostics", exact: true });
    const handle = desk.getByRole("button", { name: "Move GBC viewport", exact: true });
    const frame = desk.locator(".scene-gbc-frame");
    const readout = desk.locator(".scene-gbc-position");
    const x = desk.getByRole("slider", { name: "Camera X" });
    const y = desk.getByRole("slider", { name: "Camera Y" });
    const undo = historyButton(desk, "Undo");
    const endpoint = new URL("../../api/project", page.url()).href;
    const snapshot = () => page.request.get(endpoint).then((response) => response.json());
    const before = await snapshot();

    await expect(diagnostics).toHaveAttribute("aria-expanded", "false");
    await expect(frame).toHaveCSS("width", "480px");
    await expect(handle).toBeInViewport({ ratio: 1 });
    await expect(handle).toHaveCSS("cursor", "grab");
    const grip = await handle.boundingBox();
    const start = { x: grip.x + grip.width - 4, y: grip.y + grip.height - 4 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await expect(frame).toHaveAttribute("data-dragging", "true");
    await expect(handle).toHaveCSS("cursor", "grabbing");
    await expect(readout).toHaveText("X 0, Y 0 px");
    await page.mouse.move(start.x + 6, start.y + 9);
    await expect(readout).toHaveText("X 2, Y 3 px");
    // Release in the inspector, outside the canvas.
    await page.mouse.move(940, start.y);
    await expect(readout).toHaveText("X 96, Y 0 px");
    await expect(diagnostics).toHaveAccessibleDescription(
      "Estimated peak of 12 objects per scanline, limit 10 · Over sprite budget",
    );
    await page.mouse.up();
    await expect(readout).toBeHidden();
    await expect(frame).not.toHaveAttribute("data-dragging", "true");
    await page.mouse.move(260, 308);
    expect(await framePosition(frame)).toEqual({ x: 96, y: 0 });
    await expect(undo).toBeDisabled();
    expect(await snapshot()).toEqual(before);

    await diagnostics.click();
    await expect(x).toHaveValue("96");
    await expect(y).toHaveValue("0");
    await expect(desk.getByText("24 / 40", { exact: true })).toBeVisible();
    await expect(desk.getByText("12 / 10 · 2 over", { exact: true })).toBeVisible();
    await desk.getByRole("button", { name: "Close GBC diagnostics" }).click();

    const outline = await frame.boundingBox();
    const justInside = { x: outline.x + 2, y: outline.y + 10 };
    await page.mouse.click(justInside.x, justInside.y);
    await expect(sceneDraftState(page)).toBeVisible();
    const canvas = desk.getByLabel("Blockout canvas", { exact: true });
    await canvas.press("ArrowRight");
    await canvas.press("Enter");
    expect(await framePosition(frame)).toEqual({ x: 96, y: 0 });
    await undo.click();
    await expect(sceneDraftState(page)).toBeVisible();
    await undo.click();
    await expect(sceneDraftState(page)).toHaveCount(0);

    await chooseEditingMode(page, "Artwork");
    expect(await framePosition(frame)).toEqual({ x: 96, y: 0 });
    await chooseEditingMode(page, "Sprites");
    expect(await framePosition(frame)).toEqual({ x: 96, y: 0 });
    await desk.getByRole("button", { name: "Courier", exact: true }).click();
    await stageSpriteAt(page, justInside);
    const staged = desk.getByRole("img", { name: "Sprite preview at (96, 0) px", exact: true });
    await expect(staged).toBeVisible();

    await desk.getByRole("button", { name: "Zoom out", exact: true }).click();
    await expect(frame).toHaveCSS("width", "320px");
    const border = await frame.locator(".scene-gbc-edge-top").boundingBox();
    await page.mouse.move(border.x + 28, border.y + 0.5);
    await page.mouse.down();
    await page.mouse.move(border.x + 28 - 21, border.y + 0.5 + 12);
    await page.mouse.up();
    expect(await framePosition(frame)).toEqual({ x: 86, y: 6 });
    await expect(staged).toBeVisible();
    expect(await snapshot()).toEqual(before);

    await desk.getByLabel("Sprite canvas", { exact: true }).press(controlTab(browserName));
    await expect(handle).toBeFocused();
    expect(await handle.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
    await handle.press("ArrowRight");
    await expect(readout).toHaveText("X 87, Y 6 px");
    await handle.press("Shift+ArrowRight");
    await expect(readout).toHaveText("X 95, Y 6 px");
    await handle.press("ArrowRight");
    await handle.press("Shift+ArrowUp");
    await expect(readout).toHaveText("X 96, Y 0 px");
    await expect(staged).toBeVisible();
    await desk.getByLabel("Sprite canvas", { exact: true }).press("Escape");
    await expect(staged).toHaveCount(0);
    await expect(undo).toBeDisabled();
    expect(await snapshot()).toEqual(before);

    const actor = desk.getByRole("button", { name: /^Dockhand 1 / });
    await actor.click();
    await page.getByRole("button", { name: "Actor properties…", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Move actor", exact: true });
    await dialog.getByLabel("Y (pixels)", { exact: true }).fill("104");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(actor).toContainText("(168, 104)");
    await expect(editingMode(page)).toHaveAccessibleName("Sprites");
    await expect(diagnostics).toHaveAttribute("aria-expanded", "false");
    await expect(diagnostics).toHaveAccessibleDescription(
      "Estimated peak of 10 objects per scanline, limit 10 · At scanline limit",
    );
    await diagnostics.click();
    await expect(x).toHaveValue("96");
    await expect(y).toHaveValue("0");
    await expect(desk.getByText("24 / 40", { exact: true })).toBeVisible();
    await expect(desk.getByText("10 / 10 · At limit", { exact: true })).toBeVisible();
  });

  test("keeps the keyboard grip and coordinates visible at 800% zoom", async ({
    page,
    workspace,
  }) => {
    const desk = await openTowpath(page, workspace);
    const zoom = desk.getByRole("button", { name: "Zoom in", exact: true });
    for (let level = 3; level < 8; level++) await zoom.click();
    const handle = desk.getByRole("button", { name: "Move GBC viewport" });
    const diagnostics = desk.getByRole("button", { name: "GBC diagnostics" });
    await diagnostics.click();
    await page.keyboard.press("Escape");
    await handle.click();
    await expect(diagnostics).toHaveAttribute("aria-expanded", "false");
    await expect(handle).toBeFocused();

    for (let i = 0; i < 12; i++) await page.keyboard.press("Shift+ArrowRight");
    for (let i = 0; i < 6; i++) await page.keyboard.press("Shift+ArrowDown");
    const readout = desk.locator(".scene-gbc-position");
    await expect(readout).toHaveText("X 96, Y 48 px");
    await expectVisibleOnCanvas(handle);
    await expectVisibleOnCanvas(readout);
    await expect(handle).toBeFocused();
  });

  for (const width of [32, 4]) {
    test(`shows full coordinates at 100% zoom in a ${width}-tile-wide room`, async ({
      page,
      workspace,
    }) => {
      await openWorld(
        page,
        workspace,
        (project) => {
          Object.assign(project.scenes[0], {
            width,
            height: 32,
            actors: [],
            blockout: { profile: "top-down" },
          });
        },
        "reedwater-quay",
      );
      const button = (name) => page.getByRole("button", { name, exact: true });
      await button("Open scene").click();
      const zoom = button("Zoom out");
      while (await zoom.isEnabled()) await zoom.click();
      await toggleSceneViewOption(page, "GBC viewport");
      const handle = button("Move GBC viewport");
      const readout = page.locator(".scene-gbc-position");
      await handle.hover();
      await page.mouse.down();
      await expect(readout).toHaveText("X 0, Y 0 px");
      await expectVisibleOnCanvas(readout);
      await page.mouse.up();
      await handle.press("Shift+ArrowDown");
      await expect(readout).toHaveText("X 0, Y 8 px");
      await expectVisibleOnCanvas(readout);
      await expect(handle).toBeFocused();
    });
  }

  test("paints through the fixed guide in a one-tile room", async ({ page, workspace }) => {
    await openWorld(
      page,
      workspace,
      (project) => {
        Object.assign(project.scenes[0], {
          width: 1,
          height: 1,
          actors: [],
          blockout: { profile: "top-down" },
        });
      },
      "reedwater-quay",
    );
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const desk = page.locator(".scene-desk");
    const zoom = desk.getByRole("button", { name: "Zoom out", exact: true });
    for (let level = 8; level > 1; level--) await zoom.click();
    await toggleSceneViewOption(page, "GBC viewport");
    await expect(desk.locator(".scene-gbc-frame")).toHaveCSS("width", "8px");
    await expect(desk.getByRole("button", { name: "Move GBC viewport" })).toHaveCount(0);
    await desk.getByLabel("Blockout canvas", { exact: true }).click({ position: { x: 0, y: 0 } });
    await expect(sceneDraftState(page)).toBeVisible();
  });

  test.describe("touch", () => {
    test.use({ hasTouch: true });

    test("moves from the enlarged handle and releases or cancels without a paint stroke", async ({
      page,
      workspace,
    }) => {
      const desk = await openTowpath(page, workspace);
      const handle = desk.getByRole("button", { name: "Move GBC viewport", exact: true });
      const frame = desk.locator(".scene-gbc-frame");
      const readout = desk.locator(".scene-gbc-position");
      const touch = await page.context().newCDPSession(page);
      const send = (type, point) =>
        touch.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] });

      const grip = await handle.boundingBox();
      const scale = await frame.evaluate((node) => node.getBoundingClientRect().width / 160);
      expect(grip.height).toBeGreaterThanOrEqual(44);
      const first = { x: grip.x + grip.width / 2, y: grip.y + grip.height - 3 };
      await send("touchStart", first);
      await send("touchMove", { x: first.x + 20 * scale, y: first.y + 24 * scale });
      await expect(readout).toHaveText("X 20, Y 24 px");
      await send("touchCancel");
      await expect(readout).toBeHidden();
      await expect(frame).not.toHaveAttribute("data-dragging", "true");
      expect(await framePosition(frame)).toEqual({ x: 20, y: 24 });

      const newGrip = await handle.boundingBox();
      const second = { x: newGrip.x + newGrip.width / 2, y: newGrip.y + 22 };
      await send("touchStart", second);
      await send("touchMove", { x: second.x + 75 * scale, y: second.y - 26 * scale });
      await expect(readout).toHaveText("X 95, Y 0 px");
      await send("touchEnd");
      await expect(readout).toBeHidden();
      expect(await framePosition(frame)).toEqual({ x: 95, y: 0 });
      await expect(historyButton(desk, "Undo")).toBeDisabled();
      await expect(sceneDraftState(page)).toHaveCount(0);
      await touch.detach();
    });
  });
});
