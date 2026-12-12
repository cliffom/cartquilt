import { controlTab } from "./helpers/workbench-layout.mjs";
import { historyButton } from "./helpers/history.mjs";
import {
  artworkImportsTrigger,
  chooseEditingMode,
  editingMode,
  sceneDraftState,
} from "./helpers/scene-controls.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";

for (const [width, height, hasTouch] of [
  [1024, 768, true],
  [1280, 720, false],
]) {
  test.describe(`GBC sprite diagnostics at ${width} × ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch });

    test("traces a scanline overage through an actor move and undo", async ({
      page,
      workspace,
      browserName,
    }, testInfo) => {
      await openWorld(page, workspace, undefined, "reedwater-quay");
      await page.getByRole("button", { name: "Open scene", exact: true }).click();
      const desk = page.locator(".scene-desk");
      await expect(desk.getByRole("heading", { name: "Towpath", exact: true })).toBeFocused();
      const guide = desk.getByRole("button", { name: "GBC viewport", exact: true });
      const diagnostics = desk.getByRole("button", { name: "GBC diagnostics", exact: true });
      const panel = desk.getByRole("dialog", { name: "GBC diagnostics", exact: true });
      const close = panel.getByRole("button", { name: "Close GBC diagnostics" });
      const usage = desk.getByRole("region", { name: "Estimated sprite usage", exact: true });
      const x = desk.getByRole("slider", { name: "Camera X" });
      const y = desk.getByRole("slider", { name: "Camera Y" });
      const undo = historyButton(desk, "Undo");
      const redo = historyButton(desk, "Redo");
      const frame = desk.locator(".scene-gbc-frame");
      const line = frame.locator(".scene-gbc-scanline");
      const contributors = desk.locator(".scene-gbc-contributor");
      const warning = usage.getByRole("button", { name: /Peak objects per scanline/ });
      const endpoint = new URL("../../api/project", page.url()).href;
      const snapshot = () => page.request.get(endpoint).then((response) => response.json());
      const before = await snapshot();
      const activate = async (button) => {
        if (hasTouch) await button.tap();
        else await button.click();
      };

      const view = desk.locator(".scene-view-menu > summary");
      const actors = desk.getByRole("button", { name: "Actors reference", exact: true });
      const plane = desk.locator(".blockout-plane");
      const dockhand = plane.locator('[data-actor="dockhand-1"]');
      const dockhandY = () =>
        plane.evaluate((surface) => {
          const actor = surface.querySelector('[data-actor="dockhand-1"]');
          if (actor) return (actor.offsetTop * 192) / surface.offsetHeight;
        });
      await expect(dockhand).toBeHidden();
      await view.press("Enter");
      await expect(actors).toHaveAttribute("aria-pressed", "false");
      await actors.press("Escape");
      await expect(view).toBeFocused();
      await expect(dockhand).toBeHidden();

      const chevron = await diagnostics.boundingBox();
      const viewBounds = await view.boundingBox();
      // The modal backdrop receives pointer events over the footer.
      const clickCenter = (bounds) => {
        const x = bounds.x + bounds.width / 2;
        const y = bounds.y + bounds.height / 2;
        return hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
      };
      await diagnostics.press("Enter");
      await expect(close).toBeFocused();
      await expect(panel).toBeInViewport();
      const bounds = await panel.boundingBox();
      expect(bounds.y + bounds.height).toBeCloseTo(chevron.y - 6, 0);
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      await close.press(controlTab(browserName));
      await expect(x).toBeFocused();
      await expect(x).toHaveValue("0");
      await expect(y).toHaveValue("0");
      await expect(usage.getByText("0 / 40", { exact: true })).toBeVisible();
      await expect(usage.getByText("0 / 10", { exact: true })).toBeVisible();
      await expect(frame).toHaveCount(0);

      await x.press("End");
      await expect(usage.getByText("24 / 40", { exact: true })).toBeVisible();
      await expect(frame).toHaveCount(0);
      await x.press("Home");
      await clickCenter(chevron);
      await expect(panel).toBeHidden();
      await expect(diagnostics).toBeFocused();
      await activate(diagnostics);
      await expect(panel).toBeVisible();
      await clickCenter(viewBounds);
      await expect(panel).toBeHidden();
      await expect(view).toBeFocused();
      await desk
        .getByRole("button", { name: "Collision overlay", exact: true })
        .press(controlTab(browserName));
      await expect(guide).toBeFocused();
      expect(await guide.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
      expect((await guide.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await activate(guide);
      await expect(guide).toHaveAttribute("aria-pressed", "true");
      await expect(frame.locator(".scene-gbc-corner")).toHaveCount(4);
      await guide.press("Escape");
      await activate(diagnostics);
      await x.press("End");
      await expect(x).toHaveValue("96");
      await expect(y).toHaveValue("0");
      await expect(usage.getByText("24 / 40", { exact: true })).toBeVisible();
      await expect(warning).toContainText("12 / 10 · 2 over");
      await expect(warning).toContainText("Scene Y 120 px");
      await expect(warning).toHaveAttribute("aria-pressed", "false");

      expect(await snapshot()).toEqual(before);

      await y.press(controlTab(browserName));
      await expect(warning).toBeFocused();
      expect(await warning.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
      expect((await warning.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await warning.press("Space");
      await expect(warning).toHaveAttribute("aria-pressed", "true");
      await expect(contributors).toHaveCount(6);
      await expect(line).toBeVisible();
      expect(
        await line.evaluate((element) => {
          const line = element.getBoundingClientRect();
          const frame = element.parentElement.getBoundingClientRect();
          const zoom = frame.width / 160;
          return [
            line.left === frame.left,
            line.right === frame.right,
            (line.top - frame.top) / zoom,
          ];
        }),
      ).toEqual([true, true, 120]);
      expect(
        await contributors.evaluateAll((elements) =>
          elements.map((element) => element.dataset.actorId),
        ),
      ).toEqual(Array.from({ length: 6 }, (_, index) => `dockhand-${index + 1}`));
      await activate(warning);
      await expect(line).toHaveCount(0);
      await activate(warning);
      await expect(line).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath("over-limit.png"),
        animations: "disabled",
      });

      await close.press("Escape");
      await expect(undo).toBeDisabled();
      await expect(redo).toBeDisabled();
      for (const [name, control] of [
        ["Artwork", desk.getByRole("button", { name: "Add artwork layer" })],
        ["Sprites", artworkImportsTrigger(page, "Project sprites")],
        ["Blockout", desk.getByRole("button", { name: "Solid ground", exact: true })],
      ]) {
        await chooseEditingMode(page, name, hasTouch ? "tap" : "click");
        await expect(control).toBeInViewport();
        await activate(view);
        await expect(guide).toHaveAttribute("aria-pressed", "true");
        await expect(panel).toHaveCount(0);
        await expect(diagnostics).toHaveAccessibleDescription(
          "Estimated peak of 12 objects per scanline, limit 10 · Over sprite budget",
        );
        await activate(diagnostics);
        await expect(x).toHaveValue("96");
        await expect(y).toHaveValue("0");
        await expect(contributors).toHaveCount(6);
        await warning.press("Escape");
      }
      await expect(panel).toHaveCount(0);
      await expect(diagnostics).toBeFocused();
      await expect(line).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("closed-warning.png") });
      const paintPoint = await frame.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const zoom = bounds.width / 160;
        return { x: bounds.left + 20 * zoom, y: bounds.top + 36 * zoom };
      });
      if (hasTouch) await page.touchscreen.tap(paintPoint.x, paintPoint.y);
      else await page.mouse.click(paintPoint.x, paintPoint.y);
      await expect(sceneDraftState(page)).toBeVisible();
      await expect(contributors).toHaveCount(6);
      await activate(diagnostics);
      await expect(x).toHaveValue("96");
      await expect(y).toHaveValue("0");
      await activate(close);
      await expect(panel).toHaveCount(0);
      await expect(sceneDraftState(page)).toBeVisible();
      await expect(diagnostics).toHaveAccessibleDescription(
        "Estimated peak of 12 objects per scanline, limit 10 · Over sprite budget",
      );
      await activate(undo);
      await expect(sceneDraftState(page)).toHaveCount(0);
      expect(await snapshot()).toEqual(before);
      const actor = desk.getByRole("button", { name: /^Dockhand 1 / });
      await expect(actor).toHaveCount(0);
      await chooseEditingMode(page, "Sprites", hasTouch ? "tap" : "click");
      await expect(dockhand).toBeVisible();
      await activate(actor);
      await activate(page.getByRole("button", { name: "Actor properties…", exact: true }));
      const dialog = page.getByRole("dialog", { name: "Move actor", exact: true });
      await expect(dialog.getByLabel("X (pixels)", { exact: true })).toHaveValue("168");
      const actorY = dialog.getByLabel("Y (pixels)", { exact: true });
      await expect(actorY).toHaveValue("120");
      await actorY.fill("104");
      await activate(dialog.getByRole("button", { name: "Save", exact: true }));
      await expect(dialog).toBeHidden();
      await expect(actor).toContainText("(168, 104)");
      await chooseEditingMode(page, "Blockout", hasTouch ? "tap" : "click");
      await expect(dockhand).toBeHidden();
      await activate(view);
      await expect(actors).toHaveAttribute("aria-pressed", "false");
      await activate(actors);
      await activate(view);
      await expect(dockhand).toHaveCSS("opacity", "0.4");
      await expect.poll(dockhandY).toBe(104);
      await expect(editingMode(page)).toHaveAccessibleName("Blockout");
      await expect(panel).toHaveCount(0);
      await expect(diagnostics).toHaveAccessibleDescription(
        "Estimated peak of 10 objects per scanline, limit 10 · At scanline limit",
      );
      await activate(diagnostics);
      await expect(x).toHaveValue("96");
      await expect(y).toHaveValue("0");
      await expect(usage.getByText("24 / 40", { exact: true })).toBeVisible();
      await expect(usage.getByText("10 / 10 · At limit", { exact: true })).toBeVisible();
      await expect(warning).toHaveCount(0);
      await expect(line).toHaveCount(0);
      await expect(contributors).toHaveCount(0);
      await close.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath("at-limit.png"), animations: "disabled" });

      await activate(close);
      await activate(view);
      await activate(guide);
      await expect(frame).toHaveCount(0);
      await activate(guide);
      await expect(frame).toBeVisible();
      await expect(undo).toBeEnabled();
      await activate(undo);
      await expect.poll(dockhandY).toBe(120);
      await expect(panel).toHaveCount(0);
      await expect(diagnostics).toHaveAccessibleDescription(
        "Estimated peak of 12 objects per scanline, limit 10 · Over sprite budget",
      );
      await activate(diagnostics);
      await expect(warning).toContainText("12 / 10 · 2 over");
      await expect(warning).toHaveAttribute("aria-pressed", "false");
      await expect(line).toHaveCount(0);
      await activate(warning);
      await expect(contributors).toHaveCount(6);
      await y.press("End");
      await expect(y).toHaveValue("48");
      await expect(warning).toContainText("Scene Y 120 px");
      await expect(line).toBeVisible();
      expect(
        await line.evaluate(
          (element) => element.offsetTop / (element.parentElement.offsetWidth / 160),
        ),
      ).toBe(72);
      await x.press("Home");
      await expect(usage.getByText("0 / 40", { exact: true })).toBeVisible();
      await expect(line).toHaveCount(0);
      await x.press("End");
      await expect(warning).toHaveAttribute("aria-pressed", "false");
      await close.press("Escape");
      await expect(undo).toBeDisabled();
      await expect(redo).toBeEnabled();
      expect((await snapshot()).project).toEqual(before.project);
    });
  });
}
