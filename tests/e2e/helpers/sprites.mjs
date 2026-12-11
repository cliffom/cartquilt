import { chooseEditingMode } from "./scene-controls.mjs";
import { expect, openWorld } from "../fixtures.mjs";
import { tilePoint } from "./canvas.mjs";
import { projectURL, snapshot } from "./project.mjs";

export function projectSprite(page, id) {
  return page
    .getByRole("region", { name: "Project sprites", exact: true })
    .locator(`[data-sprite-id="${id}"]`);
}

export async function stageSpriteAt(page, { x, y }) {
  await page.mouse.click(x, y, { button: "right" });
  await page.getByRole("menuitem", { name: "Stage sprite here", exact: true }).click();
}

export async function previewWillowSprite(page, workspace) {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene" }).click();
  await chooseEditingMode(page, "Sprites");
  await projectSprite(page, "starter:courier").click();
  const point = await tilePoint(page, 2, 3);
  await stageSpriteAt(page, point);
  const preview = page.getByRole("img", { name: "Sprite preview at (16, 24) px", exact: true });
  await expect(preview).toBeVisible();
  return {
    preview,
    actions: new URL("./api/project/scenes/willow-bank/actions", projectURL(page)).href,
    save: page.getByRole("button", { name: "Save placement" }),
  };
}

export async function writeActorFromAnotherClient(page, actions, artwork) {
  const baseRevision = (await snapshot(page)).revision;
  await expect(
    await page.request.post(actions, { data: { baseRevision, action: "artwork", artwork } }),
  ).toBeOK();
}
