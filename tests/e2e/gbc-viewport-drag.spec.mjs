import { expect, openWorld, test } from "./fixtures.mjs";

async function openTowpath(page, workspace) {
  await openWorld(page, workspace, undefined, "reedwater-quay");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const desk = page.locator(".scene-desk");
  await expect(desk.getByRole("heading", { name: "Towpath", exact: true })).toBeFocused();
  await desk.getByRole("button", { name: "GBC viewport", exact: true }).click();
  return desk;
}

function framePosition(frame) {
  return frame.evaluate((element) => {
    const zoom = element.offsetWidth / 160;
    return { x: element.offsetLeft / zoom, y: element.offsetTop / zoom };
  });
}

test.describe("GBC viewport movement at 1024 × 768", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("drags at two zoom levels and keeps camera movement separate from editing", async ({
    page,
    workspace,
  }) => {
    const desk = await openTowpath(page, workspace);
    const diagnostics = desk.getByRole("button", { name: "GBC diagnostics", exact: true });
    const handle = desk.getByRole("button", { name: "Move GBC viewport", exact: true });
    const frame = desk.locator(".scene-gbc-frame");
    const readout = desk.locator(".scene-gbc-position");
    const x = desk.getByRole("slider", { name: "Camera X" });
    const y = desk.getByRole("slider", { name: "Camera Y" });
    const undo = desk.getByRole("button", { name: "Undo", exact: true });
    const tabs = desk.getByRole("group", { name: "Editing target" });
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
    await expect(diagnostics).toHaveAccessibleDescription("Over sprite budget");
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
    await diagnostics.click();

    const outline = await frame.boundingBox();
    const justInside = { x: outline.x + 2, y: outline.y + 10 };
    await page.mouse.click(justInside.x, justInside.y);
    await expect(desk.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    const canvas = desk.getByLabel("Blockout canvas", { exact: true });
    await canvas.press("ArrowRight");
    await canvas.press("Enter");
    expect(await framePosition(frame)).toEqual({ x: 96, y: 0 });
    await undo.click();
    await expect(desk.getByText("Unsaved blockout", { exact: true })).toBeVisible();
    await undo.click();
    await expect(desk.getByText("Unsaved blockout", { exact: true })).toHaveCount(0);

    await tabs.getByRole("button", { name: "Artwork", exact: true }).click();
    expect(await framePosition(frame)).toEqual({ x: 96, y: 0 });
    const sprites = tabs.getByRole("button", { name: "Sprites", exact: true });
    await sprites.click();
    expect(await framePosition(frame)).toEqual({ x: 96, y: 0 });
    await desk.getByRole("button", { name: "Courier", exact: true }).click();
    await page.mouse.click(justInside.x, justInside.y);
    const staged = desk.getByText("Sprite preview at (96, 0) px", { exact: true });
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

    await desk.getByLabel("Sprite canvas", { exact: true }).press("Tab");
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
    await desk.getByRole("button", { name: "Cancel preview", exact: true }).click();
    await expect(undo).toBeDisabled();
    expect(await snapshot()).toEqual(before);

    const actor = desk.getByRole("button", { name: /^Dockhand 1 / });
    await actor.click();
    const dialog = page.getByRole("dialog", { name: "Move actor", exact: true });
    await dialog.getByLabel("Y (pixels)", { exact: true }).fill("104");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(actor).toContainText("(168, 104)");
    await expect(sprites).toHaveAttribute("aria-pressed", "true");
    await expect(diagnostics).toHaveAttribute("aria-expanded", "false");
    await expect(diagnostics).not.toHaveAccessibleDescription("Over sprite budget");
    await diagnostics.click();
    await expect(x).toHaveValue("96");
    await expect(y).toHaveValue("0");
    await expect(desk.getByText("24 / 40", { exact: true })).toBeVisible();
    await expect(desk.getByText("10 / 10 · At limit", { exact: true })).toBeVisible();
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
      expect(grip.height).toBeGreaterThanOrEqual(44);
      const first = { x: grip.x + grip.width / 2, y: grip.y + grip.height - 3 };
      await send("touchStart", first);
      await send("touchMove", { x: first.x + 60, y: first.y + 72 });
      await expect(readout).toHaveText("X 20, Y 24 px");
      await send("touchCancel");
      await expect(readout).toBeHidden();
      await expect(frame).not.toHaveAttribute("data-dragging", "true");
      expect(await framePosition(frame)).toEqual({ x: 20, y: 24 });

      const newGrip = await handle.boundingBox();
      const second = { x: newGrip.x + newGrip.width / 2, y: newGrip.y + 22 };
      await send("touchStart", second);
      await send("touchMove", { x: second.x + 225, y: second.y - 76 });
      await expect(readout).toHaveText("X 95, Y 0 px");
      await send("touchEnd");
      await expect(readout).toBeHidden();
      expect(await framePosition(frame)).toEqual({ x: 95, y: 0 });
      await expect(desk.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
      await expect(desk.getByText("Unsaved blockout", { exact: true })).toHaveCount(0);
      await touch.detach();
    });
  });
});
