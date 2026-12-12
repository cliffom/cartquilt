import { historyButton } from "./helpers/history.mjs";
import {
  chooseEditingMode,
  sceneDraftState,
  sceneSaveState,
  setSceneReference,
} from "./helpers/scene-controls.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { artworkLayerPixel, artworkTile, starterLayerPixel } from "./helpers/artwork-layers.mjs";
import { blockoutPixel, tilePoint } from "./helpers/canvas.mjs";
import { snapshot } from "./helpers/project.mjs";

test.describe("scene references on a landscape touch screen", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("paints through an actor against faded artwork and preserves authored layers", async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace, ({ scenes: [scene] }) => {
      scene.blockout = { profile: "top-down", terrain: [] };
      scene.actors[0].x = 16;
      scene.actors[0].y = 16;
      const tile = { x: 2, y: 2, width: 1, height: 1 };
      scene.tileLayers = [
        { id: "floor", name: "Floor", tiles: [{ ...tile, tile: "floor" }] },
        { id: "rug", name: "Rug", hidden: true, tiles: [{ ...tile, tile: "rug" }] },
      ];
    });
    const before = await snapshot(page);
    await page.getByRole("button", { name: "Open scene", exact: true }).tap();
    const desk = page.locator(".scene-desk");
    const button = (name) => desk.getByRole("button", { name, exact: true });
    const view = desk.locator(".scene-view-menu > summary");
    const art = desk.getByRole("button", { name: "Artwork reference", exact: true });
    const actors = desk.getByRole("button", { name: "Actors reference", exact: true });
    const courier = desk.locator('.blockout-plane [data-actor="courier"]');
    const background = desk.locator(".blockout-plane .background");
    await expect(background).toBeHidden();
    expect(await blockoutPixel(page, 2, 2)).toBe(0);
    await view.tap();
    await expect(art).toHaveAttribute("aria-pressed", "false");
    await expect(actors).toHaveAttribute("aria-pressed", "false");
    await expect(courier).toBeHidden();
    await actors.tap();
    await art.tap();
    await view.tap();
    await expect(background).toBeVisible();
    await expect.poll(() => blockoutPixel(page, 2, 2)).toBe(102);
    expect(await blockoutPixel(page, 3, 2)).toBe(0);
    await expect(historyButton(page, "Undo")).toBeDisabled();
    await expect(button("Save blockout")).toBeDisabled();
    expect(await snapshot(page)).toEqual(before);

    const point = await tilePoint(page, 2, 2);
    const actorBounds = await courier.boundingBox();
    expect(point.x).toBeGreaterThan(actorBounds.x);
    expect(point.x).toBeLessThan(actorBounds.x + actorBounds.width);
    await page.touchscreen.tap(point.x, point.y);
    await expect(sceneDraftState(page)).toBeVisible();
    await button("Eraser").tap();
    await page.touchscreen.tap(point.x, point.y);
    await expect(button("Save blockout")).toBeDisabled();
    await historyButton(page, "Undo").tap();
    await button("Save blockout").tap();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    const after = await snapshot(page);
    const original = before.project.scenes[0];
    expect(after.project.scenes[0]).toEqual({
      ...original,
      blockout: {
        ...original.blockout,
        terrain: [{ x: 2, y: 2, width: 1, height: 1, kind: "blocked" }],
      },
    });

    await chooseEditingMode(page, "Artwork", "tap");
    await expect(courier).toBeHidden();
    await setSceneReference(page, "Blockout", false);
    await expect
      .poll(() => artworkLayerPixel(page))
      .toEqual(await starterLayerPixel(page, "floor"));
    await view.tap();
    await expect(art).toHaveCount(0);
    await expect(actors).toHaveAttribute("aria-pressed", "false");
    await actors.tap();
    await expect(courier).toBeVisible();
    await chooseEditingMode(page, "Sprites", "tap");
    await expect(courier).toBeVisible();
    await view.tap();
    await expect(actors).toHaveCount(0);
    await expect(
      desk.getByRole("button", { name: "Blockout reference", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(art).toHaveAttribute("aria-pressed", "true");
    await art.tap();
    await expect(background).toBeHidden();
    await chooseEditingMode(page, "Blockout", "tap");
    await expect(background).toBeVisible();
    await expect(courier).toBeVisible();
    await expect(historyButton(page, "Undo")).toBeEnabled();
    await chooseEditingMode(page, "Artwork", "tap");
    await expect(courier).toBeVisible();
    await chooseEditingMode(page, "Sprites", "tap");
    await expect(background).toBeHidden();
    expect(await snapshot(page)).toEqual(after);
  });
});

for (const [width, height, hasTouch] of [
  [1024, 768, true],
  [1440, 900, false],
]) {
  test.describe(`Artwork blockout reference at ${width} × ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch });
    test("paints artwork over draft terrain with collision inspection off", async ({
      page,
      workspace,
    }) => {
      await openWorld(page, workspace, ({ scenes: [scene] }) => {
        scene.tileLayers = [
          {
            id: "ground",
            name: "Ground",
            tiles: [{ x: 2, y: 2, width: 1, height: 1, tile: "floor" }],
          },
        ];
      });
      const before = await snapshot(page);
      const button = (name) => page.getByRole("button", { name, exact: true });
      await button("Open scene").click();
      await button("Walkable").click();
      const point = await tilePoint(page, 2, 2);
      const paint = () =>
        hasTouch ? page.touchscreen.tap(point.x, point.y) : page.mouse.click(point.x, point.y);
      await paint();
      await chooseEditingMode(page, "Artwork");
      const floor = await starterLayerPixel(page, "floor");
      const view = page.locator(".scene-view-menu > summary");
      const blockout = page.getByRole("button", { name: "Blockout reference", exact: true });
      await view.press("Enter");
      await expect(blockout).toHaveAttribute("aria-pressed", "true");
      await expect(button("Collision overlay")).toHaveAttribute("aria-pressed", "false");
      await blockout.press("Escape");
      await expect(view).toBeFocused();
      await expect.poll(() => artworkLayerPixel(page)).not.toEqual(floor);
      await expect(button("Save artwork")).toBeDisabled();

      await artworkTile(page, "rug").click();
      await paint();
      await expect(page.getByTitle(/unsaved .*Artwork/)).toBeVisible();
      await chooseEditingMode(page, "Blockout");
      await expect(sceneDraftState(page)).toBeVisible();
      await chooseEditingMode(page, "Artwork");
      await view.click();
      await expect(blockout).toHaveAttribute("aria-pressed", "true");
      const rug = await starterLayerPixel(page, "rug");
      await expect.poll(() => artworkLayerPixel(page)).not.toEqual(rug);
      if (hasTouch) await blockout.tap();
      else await blockout.click();
      await view.click();
      await expect.poll(() => artworkLayerPixel(page)).toEqual(rug);
      await historyButton(page, "Undo").click();
      await expect.poll(() => artworkLayerPixel(page)).toEqual(floor);
      await expect(button("Save artwork")).toBeDisabled();
      expect(await snapshot(page)).toEqual(before);
    });
  });
}
