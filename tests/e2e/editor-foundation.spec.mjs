import { historyButton } from "./helpers/history.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { artworkLayerPixel, artworkTile, starterLayerPixel } from "./helpers/artwork-layers.mjs";
import { stroke } from "./helpers/canvas.mjs";
import { snapshot } from "./helpers/project.mjs";
import {
  chooseCollisionBrush,
  chooseEditingMode,
  openCellInfo,
  openSceneView,
  sceneSaveState,
  setSceneReference,
} from "./helpers/scene-controls.mjs";

function prepare({ scenes: [scene] }) {
  scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
  scene.blockout = {
    profile: "top-down",
    terrain: [],
    elements: [
      { id: "spawn", kind: "player-spawn", label: "Landing", x: 1, y: 1, width: 1, height: 1 },
    ],
  };
}

async function keyboardCell(canvas) {
  await canvas.focus();
  for (const key of ["ArrowRight", "ArrowRight", "ArrowDown", "ArrowDown"]) {
    await canvas.press(key);
  }
  await expect(canvas).toBeFocused();
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
]) {
  test(`authors artwork and returns from Play at ${viewport.width}×${viewport.height} @platform-parity`, async ({
    page,
    workspace,
  }) => {
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.setViewportSize(viewport);
    await openWorld(page, workspace, prepare);
    await button("Open scene").click();
    await chooseEditingMode(page, "Artwork", "keyboard");
    await setSceneReference(page, "Blockout", false);
    const canvas = page.getByLabel("Artwork canvas");
    await expect(canvas).toBeVisible();
    const empty = await artworkLayerPixel(page);
    await artworkTile(page, "floor").click();
    await keyboardCell(canvas);
    await canvas.press("Enter");
    const floor = await starterLayerPixel(page, "floor");
    await expect.poll(() => artworkLayerPixel(page)).toEqual(floor);
    await historyButton(page, "Undo").press("Enter");
    await expect.poll(() => artworkLayerPixel(page)).toEqual(empty);
    await expect(historyButton(page, "Undo")).toBeDisabled();

    const view = await openSceneView(page);
    const collision = view.getByRole("button", { name: "Collision overlay", exact: true });
    await collision.press("Enter");
    await expect(collision).toHaveAttribute("aria-pressed", "true");
    await collision.press("Escape");
    await button("World map").press("Enter");
    await expect(page.getByRole("heading", { name: "World map", exact: true })).toBeVisible();
    const card = page
      .getByRole("group", { name: "World map canvas" })
      .getByRole("button", { name: "Willow Bank" });
    await expect(card).toBeFocused();
    await card.press("Enter");
    await expect(page.locator(".scene-desk h2")).toBeFocused();
    await chooseEditingMode(page, "Artwork");
    await button("Browse tiles").press("Enter");
    const library = page.getByRole("dialog", { name: /tiles/i });
    await expect(library).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(button("Browse tiles")).toBeFocused();

    const play = button("Play scene");
    const dialog = page.getByRole("dialog", { name: "Playtest Willow Bank" });
    const playView = dialog.getByRole("region", { name: "Playtest view" });
    for (const dismissal of ["keyboard", "pointer"]) {
      await play.press("Enter");
      await expect(playView).toBeFocused();
      if (dismissal === "keyboard") await page.keyboard.press("Escape");
      else await dialog.getByRole("button", { name: "Close playtest" }).click();
      await expect(dialog).toBeHidden();
      await expect(play).toBeFocused();
    }
    await expect(canvas).toBeVisible();
  });
}

test("canceled geometry and collision overrides preserve independently sampled artwork", async ({
  page,
  workspace,
}) => {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, prepare);
  await button("Open scene").click();
  await chooseEditingMode(page, "Artwork");
  await artworkTile(page, "floor").click();
  const artwork = page.getByLabel("Artwork canvas");
  await keyboardCell(artwork);
  await artwork.press("Enter");
  await button("Save artwork").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const withArtwork = await snapshot(page);
  expect(withArtwork.project.scenes[0].tileLayers[0].tiles).toEqual([
    { tile: "floor", x: 2, y: 2, width: 1, height: 1 },
  ]);

  await chooseEditingMode(page, "Blockout");
  await button("Fit scene").click();
  await openCellInfo(page);
  const info = page.getByRole("region", { name: "Cell info" });
  const view = await openSceneView(page);
  const gbc = view.getByRole("button", { name: "GBC viewport", exact: true });
  await gbc.press("Enter");
  await expect(gbc).toHaveAttribute("aria-pressed", "true");
  await gbc.press("Escape");
  await button("Brush").click();
  await stroke(page, 2, 2, 2, 2);
  await page.mouse.up();
  await expect(info.getByRole("status", { name: "Cell collision" })).toHaveText("Blocked");
  await expect(info.getByText("Solid ground", { exact: true })).toBeVisible();
  await chooseCollisionBrush(page, "Force open");
  await stroke(page, 2, 2, 2, 2);
  await page.mouse.up();
  await expect(info.getByText("Force open", { exact: true })).toBeVisible();
  await button("Save blockout").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const beforeCancel = await snapshot(page);
  expect(beforeCancel.project.scenes[0].tileLayers).toEqual(
    withArtwork.project.scenes[0].tileLayers,
  );

  await chooseCollisionBrush(page, "Force blocked");
  await stroke(page, 3, 2, 5, 2);
  await expect(info.getByText("Force blocked", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(button("Save blockout")).toBeDisabled();
  expect(await snapshot(page)).toEqual(beforeCancel);

  await chooseEditingMode(page, "Artwork");
  await setSceneReference(page, "Blockout", false);
  await artworkTile(page, "wall").click();
  await button("Eyedropper").click();
  await openCellInfo(page);
  await stroke(page, 2, 2, 2, 2);
  await page.mouse.up();
  await expect(page.locator(".artwork-brush-preview")).toHaveText("Floor");
  await expect.poll(() => artworkLayerPixel(page)).toEqual(await starterLayerPixel(page, "floor"));
});
