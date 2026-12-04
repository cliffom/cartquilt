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
    }, testInfo) => {
      await openWorld(page, workspace, undefined, "reedwater-quay");
      await page.getByRole("button", { name: "Open scene", exact: true }).click();
      const desk = page.locator(".scene-desk");
      await expect(desk.getByRole("heading", { name: "Towpath", exact: true })).toBeFocused();
      const guide = desk.getByRole("button", { name: "GBC viewport", exact: true });
      const collision = desk.getByRole("button", { name: "Collision overlay", exact: true });
      const diagnostics = desk.getByRole("button", { name: "GBC diagnostics", exact: true });
      const panel = desk.getByRole("region", { name: "GBC diagnostics", exact: true });
      const inspector = desk.getByRole("complementary", { name: "Scene inspector" });
      const usage = desk.getByRole("region", { name: "Estimated sprite usage", exact: true });
      const x = desk.getByRole("slider", { name: "Camera X" });
      const y = desk.getByRole("slider", { name: "Camera Y" });
      const undo = desk.getByRole("button", { name: "Undo", exact: true });
      const redo = desk.getByRole("button", { name: "Redo", exact: true });
      const frame = desk.locator(".scene-gbc-frame");
      const line = frame.locator(".scene-gbc-scanline");
      const contributors = desk.locator(".scene-gbc-contributor");
      const warning = usage.getByRole("button", { name: /Peak objects per scanline/ });
      const tabs = desk.getByRole("group", { name: "Editing target" });
      const endpoint = new URL("../../api/project", page.url()).href;
      const snapshot = () => page.request.get(endpoint).then((response) => response.json());
      const before = await snapshot();
      const activate = async (button) => {
        if (hasTouch) await button.tap();
        else await button.click();
      };

      const view = desk.getByText("View", { exact: true });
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

      await diagnostics.press("Enter");
      await expect(diagnostics).toHaveAttribute("aria-expanded", "true");
      await expect(panel).toBeInViewport();
      expect(
        await panel.evaluate((element) => {
          const panelBounds = element.getBoundingClientRect();
          const control = element.parentElement.getBoundingClientRect();
          return panelBounds.bottom < control.top && panelBounds.right === control.right;
        }),
      ).toBe(true);
      await expect(inspector.getByRole("region", { name: "GBC diagnostics" })).toHaveCount(0);
      await diagnostics.press("Tab");
      await expect(x).toBeFocused();
      await expect(x).toHaveValue("0");
      await expect(y).toHaveValue("0");
      await expect(usage.getByText("0 / 40", { exact: true })).toBeVisible();
      await expect(usage.getByText("0 / 10", { exact: true })).toBeVisible();
      await expect(frame).toHaveCount(0);

      await y.press("Tab");
      await expect(panel).toHaveCount(0);
      await collision.press("Tab");
      await expect(guide).toBeFocused();
      expect(await guide.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
      expect((await guide.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await activate(guide);
      await expect(guide).toHaveAttribute("aria-pressed", "true");
      await expect(frame.locator(".scene-gbc-corner")).toHaveCount(4);
      await activate(diagnostics);
      await x.press("End");
      await expect(x).toHaveValue("96");
      await expect(y).toHaveValue("0");
      await expect(usage.getByText("24 / 40", { exact: true })).toBeVisible();
      await expect(diagnostics).toHaveAccessibleDescription("Over sprite budget");
      await expect(warning).toContainText("12 / 10 · 2 over");
      await expect(warning).toContainText("Scene Y 120 px");
      await expect(warning).toHaveAttribute("aria-pressed", "false");
      await expect(undo).toBeDisabled();
      await expect(redo).toBeDisabled();
      expect(await snapshot()).toEqual(before);

      await y.press("Tab");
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

      for (const [name, control] of [
        ["Artwork", desk.getByRole("button", { name: "Add artwork layer" })],
        ["Sprites", desk.getByRole("button", { name: "Import sprite", exact: true })],
        ["Blockout", desk.getByRole("button", { name: "Blocked / solid ground", exact: true })],
      ]) {
        const tab = tabs.getByRole("button", { name, exact: true });
        await activate(tab);
        await expect(tab).toHaveAttribute("aria-pressed", "true");
        await expect(control).toBeInViewport();
        await expect(guide).toHaveAttribute("aria-pressed", "true");
        await expect(panel).toHaveCount(0);
        await expect(diagnostics).toHaveAccessibleDescription("Over sprite budget");
        await activate(diagnostics);
        await expect(x).toHaveValue("96");
        await expect(y).toHaveValue("0");
        await expect(contributors).toHaveCount(6);
      }
      await warning.press("Escape");
      await expect(panel).toHaveCount(0);
      await expect(diagnostics).toBeFocused();
      await expect(guide).toHaveAttribute("aria-pressed", "true");
      await expect(line).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("closed-warning.png") });
      const paintPoint = await frame.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const zoom = bounds.width / 160;
        return { x: bounds.left + 20 * zoom, y: bounds.top + 36 * zoom };
      });
      if (hasTouch) await page.touchscreen.tap(paintPoint.x, paintPoint.y);
      else await page.mouse.click(paintPoint.x, paintPoint.y);
      await expect(
        desk.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
      ).toBeVisible();
      await expect(contributors).toHaveCount(6);
      await activate(diagnostics);
      await expect(x).toHaveValue("96");
      await expect(y).toHaveValue("0");
      await activate(diagnostics);
      await expect(panel).toHaveCount(0);
      await expect(
        desk.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
      ).toBeVisible();
      await expect(diagnostics).toHaveAccessibleDescription("Over sprite budget");
      await activate(undo);
      await expect(
        desk.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
      ).toHaveCount(0);
      expect(await snapshot()).toEqual(before);
      const actor = desk.getByRole("button", { name: /^Dockhand 1 / });
      await expect(actor).toHaveCount(0);
      await activate(tabs.getByRole("button", { name: "Sprites", exact: true }));
      await expect(dockhand).toBeVisible();
      await activate(actor);
      const dialog = page.getByRole("dialog", { name: "Move actor", exact: true });
      await expect(dialog.getByLabel("X (pixels)", { exact: true })).toHaveValue("168");
      const actorY = dialog.getByLabel("Y (pixels)", { exact: true });
      await expect(actorY).toHaveValue("120");
      await actorY.fill("104");
      await activate(dialog.getByRole("button", { name: "Save", exact: true }));
      await expect(dialog).toBeHidden();
      await expect(actor).toContainText("(168, 104)");
      await activate(tabs.getByRole("button", { name: "Blockout", exact: true }));
      await expect(dockhand).toBeHidden();
      await activate(view);
      await expect(actors).toHaveAttribute("aria-pressed", "false");
      await activate(actors);
      await activate(view);
      await expect(dockhand).toHaveCSS("opacity", "0.4");
      await expect.poll(dockhandY).toBe(104);
      await expect(tabs.getByRole("button", { name: "Blockout", exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(panel).toHaveCount(0);
      await expect(diagnostics).not.toHaveAccessibleDescription("Over sprite budget");
      await activate(diagnostics);
      await expect(x).toHaveValue("96");
      await expect(y).toHaveValue("0");
      await expect(usage.getByText("24 / 40", { exact: true })).toBeVisible();
      await expect(usage.getByText("10 / 10 · At limit", { exact: true })).toBeVisible();
      await expect(warning).toHaveCount(0);
      await expect(line).toHaveCount(0);
      await expect(contributors).toHaveCount(0);
      await diagnostics.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath("at-limit.png"), animations: "disabled" });

      await activate(guide);
      await expect(frame).toHaveCount(0);
      await activate(guide);
      await expect(frame).toBeVisible();
      await expect(undo).toBeEnabled();
      await activate(undo);
      await expect.poll(dockhandY).toBe(120);
      await expect(panel).toHaveCount(0);
      await expect(diagnostics).toHaveAccessibleDescription("Over sprite budget");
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
      await expect(undo).toBeDisabled();
      await expect(redo).toBeEnabled();
      expect((await snapshot()).project).toEqual(before.project);
    });
  });
}
