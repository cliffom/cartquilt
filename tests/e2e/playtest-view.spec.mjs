import { expect, openWorld, test } from "./fixtures.mjs";
import { mockStandardGamepad, playtestPosition } from "./helpers/playtest.mjs";
import { snapshot } from "./helpers/project.mjs";

for (const width of [1024, 390]) {
  test(`switches Playtest views in place and retains the choice on arrival at ${width}px @platform-parity`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize({ width, height: 840 });
    await openWorld(page, workspace, ({ scenes: [willow, loom] }) => {
      for (const scene of [willow, loom]) {
        scene.blockout = {
          profile: "top-down",
          terrain: [{ kind: "blocked", x: 0, y: 0, width: 20, height: 2 }],
          elements: [{ id: "spawn", kind: "player-spawn", x: 2, y: 8, width: 1, height: 1 }],
        };
        scene.tileLayers = [
          {
            id: "ground",
            name: "Ground",
            tiles: [{ tile: "floor", x: 1, y: 7, width: 3, height: 3 }],
          },
          {
            id: "hidden",
            name: "Hidden paint",
            hidden: true,
            tiles: [{ tile: "floor", x: 9, y: 7, width: 2, height: 2 }],
          },
        ];
      }
      loom.actors = [{ ...willow.actors[0], x: 120 }];
      loom.entrances = [{ id: "west", name: "West gate", facing: "right", x: 4, y: 5 }];
      willow.exits = [
        {
          id: "east",
          name: "East gate",
          facing: "right",
          x: 5,
          y: 8,
          width: 1,
          height: 1,
          destination: { sceneId: loom.id, entranceId: "west" },
        },
      ];
    });
    const before = await snapshot(page);
    const play = page.getByRole("button", { name: "Play World", exact: true });
    // Keep the arrival test independent of runner frame gaps that pause live playtest.
    await page.clock.install();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await play.click();

    const dialog = page.getByRole("dialog", { name: /^Playtest (Willow Bank|Loom Yard)$/ });
    const trigger = dialog.getByRole("button", { name: /^Playtest view:/ });
    const close = dialog.getByRole("button", { name: "Close playtest" });
    const view = dialog.getByRole("region", { name: "Playtest view" });
    const menu = dialog.getByRole("menu", { name: "Playtest view" });
    const artwork = menu.getByRole("menuitemradio", { name: "Artwork" });
    const blockout = menu.getByRole("menuitemradio", { name: "Blockout only" });
    const player = view.getByRole("img", { name: "Player" });
    const terrain = view.locator(".blockout-terrain");
    const art = view.locator(".background, .artwork-tiles, .world-sprite");
    await expect(trigger).toHaveAccessibleName("Playtest view: Artwork");
    await expect(art).toHaveCount(3);
    await expect(view.locator("[data-layer=hidden]")).toHaveCount(0);
    await expect
      .poll(() => view.locator(".background").evaluate((image) => image.naturalWidth))
      .toBeGreaterThan(0);
    await expect(terrain).toBeVisible();
    await expect(player).toHaveCSS("--player-x", "16");
    const closeBounds = await close.boundingBox();
    const triggerBounds = await trigger.boundingBox();
    expect(triggerBounds.x + triggerBounds.width).toBeLessThan(closeBounds.x);
    const highlightColor = () =>
      trigger.evaluate((button) => getComputedStyle(button, "::before").backgroundColor);
    await trigger.hover();
    const transparent = "rgba(0, 0, 0, 0)";
    await expect(trigger).toHaveCSS("background-color", transparent);
    expect(await highlightColor()).toBe(transparent);

    await trigger.press("ArrowDown");
    await expect(artwork).toBeFocused();
    await expect(artwork).toHaveAttribute("aria-checked", "true");
    await expect.poll(highlightColor).not.toBe(transparent);
    await expect(trigger).toHaveCSS("background-color", transparent);
    const bounds = await menu.boundingBox();
    expect(bounds.y).toBeGreaterThanOrEqual(triggerBounds.y + triggerBounds.height);
    expect(bounds.x).toBeCloseTo(triggerBounds.x, 0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("End");
    await expect(blockout).toBeFocused();
    await page.keyboard.press("Home");
    await expect(artwork).toBeFocused();
    await artwork.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveCSS("outline-style", "solid");
    await expect(trigger).toHaveCSS("outline-offset", "-3px");
    await expect(dialog).toBeVisible();

    await trigger.press("ArrowDown");
    await artwork.press("ArrowDown");
    await expect(blockout).toBeFocused();
    await blockout.press("Space");
    await expect(trigger).toHaveAccessibleName("Playtest view: Blockout only");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toHaveCSS("background-color", transparent);
    expect(await highlightColor()).toBe(transparent);
    await expect(view).toBeFocused();
    await expect(art).toHaveCount(0);
    await expect(terrain).toBeVisible();
    await expect
      .poll(() =>
        terrain.evaluate((canvas) => canvas.getContext("2d").getImageData(2, 2, 1, 1).data[3]),
      )
      .toBeGreaterThan(0);
    await expect(view.locator(".scene-marker-exit")).toHaveCount(1);
    await expect(player).toHaveCSS("--player-x", "16");
    await expect(dialog.getByRole("timer", { name: "Elapsed playtest time" })).toHaveText("0.00 s");
    expect(await close.boundingBox()).toEqual(closeBounds);

    await page.keyboard.down("ArrowRight");
    await page.clock.runFor(600);
    await expect(dialog.getByRole("heading", { name: "Loom Yard" })).toBeVisible();
    await page.keyboard.up("ArrowRight");
    await expect(dialog.getByRole("status")).toHaveText("East gate → Loom Yard · West gate");
    await expect(trigger).toHaveAccessibleName("Playtest view: Blockout only");
    await expect(art).toHaveCount(0);
    await expect(view.locator(".scene-marker-entrance")).toHaveCount(1);
    await expect(player).toHaveCSS("--player-x", "32");
    await expect(player).toHaveCSS("--player-y", "40");

    await trigger.click();
    await expect(blockout).toHaveAttribute("aria-checked", "true");
    await artwork.click();
    await expect(view).toBeFocused();
    await expect(art).toHaveCount(3);
    await trigger.click();
    await blockout.click();
    await dialog.getByRole("button", { name: "Restart", exact: true }).click();
    await expect(dialog.getByRole("heading", { name: "Willow Bank" })).toBeVisible();
    await expect(art).toHaveCount(0);

    await close.click();
    await expect(play).toBeFocused();
    await play.click();
    await expect(trigger).toHaveAccessibleName("Playtest view: Artwork");
    await expect(art).toHaveCount(3);
    await close.click();
    expect(await snapshot(page)).toEqual(before);
  });
}

test("jumps immediately after choosing a Playtest view with the keyboard @platform-parity", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Play World", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const view = dialog.getByRole("region", { name: "Playtest view" });
  const trigger = dialog.getByRole("button", { name: "Playtest view: Artwork" });
  const menu = dialog.getByRole("menu", { name: "Playtest view" });
  const player = view.getByRole("img", { name: "Player" });
  await expect(player).toHaveCSS("--player-y", "104");

  await trigger.press("Enter");
  await expect(menu.getByRole("menuitemradio", { name: "Artwork" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitemradio", { name: "Blockout only" })).toBeFocused();
  await page.keyboard.press("Enter");

  await page.keyboard.press("Space");
  await expect.poll(() => playtestPosition(player, "y")).toBeLessThan(104);
  await expect(view).toBeFocused();
  await expect(menu).toBeHidden();
  await expect(dialog.getByRole("button", { name: "Playtest view: Blockout only" })).toBeVisible();
});
