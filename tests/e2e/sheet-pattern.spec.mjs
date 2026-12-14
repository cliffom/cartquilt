import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { scenePixel, tilePoint } from "./helpers/canvas.mjs";
import { historyButton } from "./helpers/history.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { snapshot } from "./helpers/project.mjs";
import { chooseEditingMode, chooseSourceSheet, sceneSaveState } from "./helpers/scene-controls.mjs";
import { controlTab, desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";

// A sprite occupies column 13 in rows 10 and 11. The sheet must keep that gap.
async function openSheet(page, workspace) {
  await openWorld(page, workspace, (project) => {
    project.scenes[0].tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
  });
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 112;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#00ffff";
    ctx.fillRect(0, 0, 128, canvas.height);
    ctx.fillStyle = "#0000ff";
    for (let x = 0; x < 128; x += 8) ctx.fillRect(x, 0, 4, canvas.height);
    return canvas.toDataURL().split(",")[1];
  });
  const atlas = {
    version: 1,
    id: "sluice",
    png: "sluice.png",
    palettes: [
      [
        [0, 0, 0],
        [0, 0, 31],
        [0, 31, 31],
        [31, 31, 31],
      ],
    ],
    cell_palettes: Array(16 * 14).fill(0),
    regions: [
      { name: "water", kind: "tile", x: 0, y: 0, width: 128, height: 80 },
      { name: "left", kind: "tile", x: 0, y: 80, width: 104, height: 16 },
      { name: "gate", kind: "sprite", x: 104, y: 80, width: 8, height: 16 },
      { name: "right", kind: "tile", x: 112, y: 80, width: 16, height: 16 },
      { name: "bank", kind: "tile", x: 0, y: 96, width: 128, height: 16 },
    ],
  };
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    await call("import_artwork", {
      path: join(workspace.folder, "threadvale"),
      baseRevision: (await snapshot(page)).revision,
      importId: `import-${"a".repeat(32)}`,
      kind: "gbc-atlas",
      pngName: atlas.png,
      png,
      manifest: Buffer.from(JSON.stringify(atlas)).toString("base64"),
    });
  });
  await page.reload();
  const imported = await snapshot(page);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  await page.getByText("Sheet pattern", { exact: true }).click();
  await chooseSourceSheet(page, imported.project.artworkImports[0].id);
  return imported;
}

const cell = (page, x, y) => page.locator(`[data-sheet-x="${x}"][data-sheet-y="${y}"]`);

test(
  "sheet patterns preserve tile bounds and gaps after scrolling",
  { tag: "@platform-parity" },
  async ({ page, workspace, browserName }, testInfo) => {
    const { revision } = await openSheet(page, workspace);
    const scroll = page.locator(".sheet-scroll");
    const left = cell(page, 12, 11);
    const right = cell(page, 14, 10);
    await expect(cell(page, 13, 10)).toHaveCount(0);
    for (const size of desktopSizes) {
      await page.setViewportSize(size);
      await left.scrollIntoViewIfNeeded();
      await left.press(controlTab(browserName));
      await expectKeyboardFocus(right);
      await expect(right).toHaveAccessibleName("right (1, 1) at 14, 10");
      await right.locator("img").evaluate((image) => image.decode());
      const bounds = await right.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        const image = button.querySelector("img").getBoundingClientRect();
        const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
        const scroller = button.closest(".sheet-scroll");
        return {
          scrolled: scroller.scrollLeft > 0 && scroller.scrollTop > 0,
          cell: [rect.width / rem, rect.height / rem],
          image: [image.x - rect.x, image.y - rect.y, image.width, image.height],
          inner: [button.clientLeft, button.clientTop, button.clientWidth, button.clientHeight],
          padding: getComputedStyle(button).padding,
          hit: document.elementFromPoint(rect.x + 2, rect.y + 2)?.closest("button") === button,
        };
      });
      expect(bounds.scrolled).toBe(true);
      expect(bounds.cell).toEqual([2, 2]);
      expect(bounds.image).toEqual(bounds.inner);
      expect(bounds.padding).toBe("0px");
      expect(bounds.hit).toBe(true);
      await expect(right.locator("img")).toHaveCSS("image-rendering", "pixelated");
      // Sample the two pixels on either side of the source stripe boundary.
      const box = await right.boundingBox();
      const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      expect(await scenePixel(page, { ...middle, x: middle.x - 1 })).toEqual([0, 0, 255, 255]);
      expect(await scenePixel(page, middle)).toEqual([0, 255, 255, 255]);
      await scroll.screenshot({ path: testInfo.outputPath(`sheet-${size.width}.png`) });
    }
    const gate = page.locator(".scene-width-gate");
    await page.setViewportSize({ width: 1023, height: 768 });
    await expect(gate.locator("h2")).toBeFocused();
    await expect(right).toBeHidden();
    // Re-entry is covered separately. Return directly to World from the width gate.
    await page.setViewportSize({ width: 390, height: 844 });
    await gate.getByRole("button", { name: "World map" }).press("Enter");
    await expect(
      page.getByLabel("World map canvas").getByRole("button", { name: "Willow Bank", exact: true }),
    ).toBeFocused();
    expect((await snapshot(page)).revision).toBe(revision);
  },
);

test(
  "sheet drag and two keyboard corners paint the same sparse pattern",
  { tag: "@platform-parity" },
  async ({ page, workspace }, testInfo) => {
    await page.setViewportSize(desktopSizes[0]);
    const imported = await openSheet(page, workspace);
    const pack = imported.project.artworkImports[0];
    const start = cell(page, 12, 10);
    const end = cell(page, 14, 11);
    const scroll = page.locator(".sheet-scroll");
    const pressed = scroll.locator('[aria-pressed="true"]');
    const preview = page.locator(".sheet-palette output");
    const brush = page.locator(".artwork-current-brush > summary");
    const initialBrush = await brush.getAttribute("aria-label");
    const move = async (tile, dx = 0) => {
      const r = await tile.boundingBox();
      await page.mouse.move(r.x + r.width * (0.5 + dx), r.y + r.height / 2);
    };
    await scroll.scrollIntoViewIfNeeded();
    const scrollToEnd = () => scroll.evaluate((s) => s.scrollTo(s.scrollWidth, s.scrollHeight));
    await scrollToEnd();
    await start.press("Enter");
    await expect(pressed).toHaveCount(1);
    await expect(preview).toHaveText("1 × 1");
    await page.keyboard.press("Escape");
    await expectKeyboardFocus(start);
    await expect(pressed).toHaveCount(0);
    await expect(preview).toHaveCount(0);
    await expect(brush).toHaveAttribute("aria-label", initialBrush);

    // Dropping in the sprite gap cancels instead of snapping to a neighboring tile.
    await move(start);
    await page.mouse.down();
    await expect(start).toHaveAttribute("aria-pressed", "true");
    await move(start, 1);
    await expect(pressed).toHaveCount(0);
    await page.mouse.up();
    await expect(brush).toHaveAttribute("aria-label", initialBrush);

    // The browser owns capture. Inject cancellation using the active pointer ID.
    const pointer = await start.evaluateHandle((button) => {
      const state = {};
      button.addEventListener(
        "pointerdown",
        (e) => {
          state.id = e.pointerId;
        },
        { once: true },
      );
      return state;
    });
    await move(start);
    await page.mouse.down();
    await move(end);
    const { id } = await pointer.jsonValue();
    await pointer.dispose();
    expect(await start.evaluate((button, id) => button.hasPointerCapture(id), id)).toBe(true);
    await expect(pressed).toHaveCount(4);
    await start.dispatchEvent("pointercancel", { pointerId: id });
    await expect(pressed).toHaveCount(0);
    await page.mouse.up();
    await expect(brush).toHaveAttribute("aria-label", initialBrush);

    // Scroll while the first cell holds pointer capture. End coordinates are viewport-relative.
    const cellSize = (await start.boundingBox()).width;
    await scroll.evaluate((s, step) => s.scrollBy(-step, -step), cellSize);
    await move(start);
    const beforeScroll = await start.boundingBox();
    await page.mouse.down();
    await expect(start).toHaveAttribute("aria-pressed", "true");
    await scrollToEnd();
    const afterScroll = await start.boundingBox();
    expect(afterScroll.x).toBeLessThan(beforeScroll.x);
    expect(afterScroll.y).toBeLessThan(beforeScroll.y);
    await move(end);
    await expect(preview).toHaveText("3 × 2");
    await expect(pressed).toHaveCount(4);
    await scroll.screenshot({ path: testInfo.outputPath("held.png") });
    await page.mouse.up();
    await expect(pressed).toHaveCount(0);
    await expect(preview).toHaveCount(0);
    await expect(brush).toHaveAttribute("aria-label", "Current brush, Sheet pattern");
    await expect(historyButton(page, "Undo")).toBeDisabled();
    expect((await snapshot(page)).revision).toBe(imported.revision);
    const paint = async (x) => {
      const point = await tilePoint(page, x, 2);
      await page.mouse.click(point.x, point.y);
    };
    await paint(2);
    await historyButton(page, "Undo").click();
    await expect(historyButton(page, "Undo")).toBeDisabled();
    await historyButton(page, "Redo").click();

    // Replace the brush first so a failed keyboard selection cannot reuse the drag.
    await start.press("Enter");
    await start.press("Enter");
    await brush.click();
    const current = page.getByRole("status", { name: "Current brush" });
    await expect(current).toContainText("1 × 1 tiles");
    await scroll.scrollIntoViewIfNeeded();
    await scrollToEnd();
    await end.press("Enter");
    await expect(end).toHaveAttribute("aria-pressed", "true");
    // Keep the far corner while scrolling it out of view, then activate the near one.
    await scroll.evaluate((s, step) => s.scrollBy(-2 * step, 0), cellSize);
    await expect(end).not.toBeInViewport();
    await start.press("Enter");
    await expectKeyboardFocus(start);
    await expect(current).toContainText("3 × 2 tiles");
    await expect(pressed).toHaveCount(0);
    await paint(8);
    await page.getByRole("button", { name: "Save artwork", exact: true }).click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const expected = [2, 8].flatMap((offset) =>
      pack.assets
        .filter(
          (a) =>
            a.sourceCell && [12, 14].includes(a.sourceCell.x) && [10, 11].includes(a.sourceCell.y),
        )
        .map((a) => ({
          tile: a.id,
          x: offset + a.sourceCell.x - 12,
          y: 2 + a.sourceCell.y - 10,
          width: 1,
          height: 1,
        })),
    );
    expect(expected).toHaveLength(8);
    await page.reload();
    const saved = await snapshot(page);
    const tiles = saved.project.scenes[0].tileLayers[0].tiles;
    expect(tiles).toHaveLength(8);
    expect(tiles).toEqual(expect.arrayContaining(expected));
  },
);

test(
  "sheet cell focus stays visible when Scene resumes",
  { tag: "@platform-parity" },
  async ({ page, workspace, browserName }, testInfo) => {
    const { revision } = await openSheet(page, workspace);
    const left = cell(page, 12, 11);
    const right = cell(page, 14, 10);
    const focusTile = async () => {
      await left.scrollIntoViewIfNeeded();
      await left.press(controlTab(browserName));
      await expectKeyboardFocus(right);
    };
    for (const size of desktopSizes) {
      await page.setViewportSize(size);
      await focusTile();
    }
    const resume = async (name) => {
      await page.setViewportSize({ width: 1023, height: 768 });
      await expect(page.locator(".scene-width-gate h2")).toBeFocused();
      await expect(right).toBeHidden();
      await page.setViewportSize(desktopSizes[0]);
      await expect(right).toBeFocused();
      await page.screenshot({ path: testInfo.outputPath(name) });
      await expectKeyboardFocus(right);
    };
    await resume("resume.png");

    // A second round at minimum size exercises both nested scroll containers.
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await focusTile();
    const camera = () => page.locator(".blockout-plane").boundingBox();
    const before = await camera();
    await resume("minimum.png");
    await expect.poll(camera).toEqual(before);
    expect((await snapshot(page)).revision).toBe(revision);
  },
);

test(
  "Escape cancels a held sheet drag before mouse release",
  { tag: "@platform-parity" },
  async ({ page, workspace }, testInfo) => {
    await page.setViewportSize(desktopSizes[0]);
    const { revision } = await openSheet(page, workspace);
    const scroll = page.locator(".sheet-scroll");
    const start = cell(page, 12, 10);
    const end = cell(page, 14, 11);
    const brush = page.locator(".artwork-current-brush > summary");
    const selected = scroll.locator('[aria-pressed="true"]');
    const preview = page.locator(".sheet-palette output");
    const drag = async () => {
      await scroll.scrollIntoViewIfNeeded();
      await scroll.evaluate((s) => s.scrollTo(s.scrollWidth, s.scrollHeight));
      await start.hover();
      await page.mouse.down();
      const r = await end.boundingBox();
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await expect(selected).toHaveCount(4);
      await expect(preview).toHaveText("3 × 2");
    };
    const cancel = async (moveAfterEscape) => {
      const initial = await brush.getAttribute("aria-label");
      await drag();
      await page.keyboard.press("Escape");
      await expect(selected).toHaveCount(0);
      await expect(preview).toHaveCount(0);
      await expect(start).toBeFocused();
      // More motion before release must not restart the canceled selection.
      if (moveAfterEscape) {
        const r = await start.boundingBox();
        await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      }
      await page.mouse.up();
      await expect(selected).toHaveCount(0);
      await expect(brush).toHaveAttribute("aria-label", initial);
      await expect(historyButton(page, "Undo")).toBeDisabled();
      expect((await snapshot(page)).revision).toBe(revision);
    };
    await cancel(false);
    await page.screenshot({ path: testInfo.outputPath("escape.png") });

    // The desk's own Escape command clears a pattern. Cancel only the inner gesture.
    await start.press("Enter");
    await start.press("Enter");
    await brush.click();
    const current = page.getByRole("status", { name: "Current brush" });
    await expect(current).toContainText("1 × 1 tiles");
    await cancel(true);
    await expect(current).toContainText("1 × 1 tiles");
    await end.press("Enter");
    await end.press("Escape");
    await expect(selected).toHaveCount(0);
    await expect(current).toContainText("1 × 1 tiles");

    await drag();
    await page.mouse.up();
    await expect(current).toContainText("3 × 2 tiles");
    // With no selection in progress the desk still owns Escape.
    await page.keyboard.press("Escape");
    await expect(brush).toHaveAttribute("aria-label", "Current brush, No tile selected");
    await expect(historyButton(page, "Undo")).toBeDisabled();
    expect((await snapshot(page)).revision).toBe(revision);
  },
);

for (const resume of [false, true]) {
  test(
    `sheet cell focus follows resize ${resume ? "after resuming" : "without suspension"}`,
    { tag: "@platform-parity" },
    async ({ page, workspace, browserName }, testInfo) => {
      await page.setViewportSize(desktopSizes[3]);
      const { revision } = await openSheet(page, workspace);
      const left = cell(page, 12, 11);
      const right = cell(page, 14, 10);
      await left.scrollIntoViewIfNeeded();
      await left.press(controlTab(browserName));
      await expectKeyboardFocus(right);
      if (resume) {
        await page.setViewportSize({ width: 1023, height: 1080 });
        await expect(page.locator(".scene-width-gate h2")).toBeFocused();
        await page.setViewportSize({ width: 1024, height: 1080 });
        await expectKeyboardFocus(right);
      }
      // No new focus event occurs when the inspector loses height.
      await page.setViewportSize(desktopSizes[0]);
      // WebKit can paint the resized inspector before the scene refits to 1024 × 768.
      await expect(page.locator(".scene-viewbar .zoom-level")).toHaveText("400%");
      await page.screenshot({ path: testInfo.outputPath(resume ? "continued.png" : "direct.png") });
      await expectKeyboardFocus(right);
      expect((await snapshot(page)).revision).toBe(revision);
    },
  );
}

for (const drag of [false, true]) {
  test(`Escape outside the sheet cancels a ${drag ? "held drag" : "keyboard corner"}`, {
    tag: "@platform-parity",
  }, async ({ page, workspace, browserName }) => {
    await page.setViewportSize(desktopSizes[0]);
    const { revision } = await openSheet(page, workspace);
    const last = cell(page, 15, 13);
    const end = cell(page, 14, 11);
    const scroll = page.locator(".sheet-scroll");
    const pressed = scroll.locator('[aria-pressed="true"]');
    const preview = page.locator(".sheet-palette output");
    const brush = page.locator(".artwork-current-brush > summary");
    const moveToEnd = async () => {
      const rect = await end.boundingBox();
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
    };
    if (drag) {
      await expect(brush).toHaveAttribute("aria-label", "Current brush, No tile selected");
      await scroll.scrollIntoViewIfNeeded();
      await scroll.evaluate((s) => s.scrollTo(s.scrollWidth, s.scrollHeight));
      await last.hover();
      await page.mouse.down();
      await moveToEnd();
      await expect(pressed).toHaveCount(6);
      await expect(preview).toHaveText("2 × 3");
    } else {
      await end.press("Enter");
      await end.press("Enter");
      await expect(brush).toHaveAttribute("aria-label", "Current brush, Sheet pattern");
      await last.press("Enter");
      await expect(pressed).toHaveCount(1);
      await expect(preview).toHaveText("1 × 1");
    }
    const initial = await brush.getAttribute("aria-label");
    await page.keyboard.press(controlTab(browserName));
    await expect(brush).toBeFocused();
    await expect(pressed).toHaveCount(drag ? 6 : 1);
    await page.keyboard.press("Escape");
    await expect(pressed).toHaveCount(0);
    await expect(preview).toHaveCount(0);
    await expect(brush).toBeFocused();
    if (drag) {
      // Release over a real tile, even if tabbing scrolled the inspector.
      await end.scrollIntoViewIfNeeded();
      await moveToEnd();
      await page.mouse.up();
    }
    await expect(brush).toHaveAttribute("aria-label", initial);
    await expect(pressed).toHaveCount(0);
    await expect(historyButton(page, "Undo")).toBeDisabled();
    expect((await snapshot(page)).revision).toBe(revision);
    // The next activation starts a new selection with no stale anchor.
    await end.press("Enter");
    await expect(pressed).toHaveCount(1);
    await expect(end).toHaveAttribute("aria-pressed", "true");
    // A nested menu owns Escape before the desk cancels the sheet selection.
    const source = page.getByRole("button", { name: "Source sheet", exact: true });
    const menu = page.getByRole("menu", { name: "Source sheets" });
    await source.press("Enter");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(source).toBeFocused();
    await expect(pressed).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(pressed).toHaveCount(0);
    await expect(brush).toHaveAttribute("aria-label", initial);
  });
}
