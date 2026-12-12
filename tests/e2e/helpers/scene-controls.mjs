import { expect } from "../fixtures.mjs";

export async function openCellInfo(page) {
  await showSceneInspector(page, "Editing");
  const details = page.getByRole("region", { name: "Cell info" }).locator("details");
  if (!(await details.evaluate((node) => node.open))) await details.locator("summary").click();
}

export function sceneCommands(page) {
  return page.locator(".scene-desk");
}

export async function choiceMenu(trigger) {
  const id = await trigger.getAttribute("aria-controls");
  return trigger.page().locator(`[id=${JSON.stringify(id)}]`);
}

export async function chooseWorkbenchOption(trigger, id) {
  const menu = await choiceMenu(trigger);
  await trigger.click();
  await menu.locator(`[role=menuitemradio][data-choice-value=${JSON.stringify(id)}]`).click();
  await expect(menu).toBeHidden();
}

export function sceneTypeField(page) {
  return sceneInspector(page).getByRole("button", { name: "Scene type", exact: true });
}

export async function chooseSceneType(page, name) {
  await showSceneInspector(page, "Details");
  const profile = sceneTypeField(page);
  await profile.click();
  await (await choiceMenu(profile)).getByRole("menuitemradio", { name, exact: true }).click();
  await expect(profile).toHaveText(name);
  await expect(profile).toBeEnabled();
  await showSceneInspector(page, "Editing");
}

export async function switchScene(page, name) {
  const header = sceneCommands(page);
  await header.getByRole("button", { name: /^Switch scene, current scene/ }).click();
  await header.getByRole("button", { name, exact: true }).click();
}

export async function openSceneView(page) {
  const menu = page.locator(".scene-view-menu");
  await menu.locator("summary").click();
  return menu;
}

export async function toggleSceneViewOption(page, name) {
  const menu = await openSceneView(page);
  await menu.getByRole("button", { name, exact: true }).click();
  await menu.locator("summary").click();
}

export function toggleCollisionOverlay(page) {
  return toggleSceneViewOption(page, "Collision overlay");
}

export async function setSceneReference(page, name, visible) {
  const menu = await openSceneView(page);
  const toggle = menu.getByRole("button", { name: `${name} reference`, exact: true });
  if ((await toggle.getAttribute("aria-pressed")) !== String(visible)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", String(visible));
  await menu.locator("summary").click();
}

export async function chooseCollisionBrush(page, name) {
  await page.getByRole("button", { name: "Collision override", exact: true }).click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
}

export function editingMode(page) {
  return page.getByRole("tab", { selected: true });
}

export function modeTab(page, name) {
  return page
    .getByRole("tablist", { name: "Editing mode" })
    .getByRole("tab", { name, exact: true });
}

export async function chooseEditingMode(page, name, input = "click") {
  const choice = modeTab(page, name);
  if ((await choice.getAttribute("aria-selected")) !== "true") {
    if (input === "keyboard") {
      const modes = ["Blockout", "Artwork", "Sprites"];
      const from = modes.indexOf(await editingMode(page).textContent());
      const to = modes.indexOf(name);
      await editingMode(page).press((from + 1) % modes.length === to ? "ArrowRight" : "ArrowLeft");
      await expect(choice).toBeFocused();
    } else if (input === "tap") {
      await choice.tap();
    } else {
      await choice.click();
    }
  }
  await expect(choice).toHaveAttribute("aria-selected", "true");
}

export function sceneInspector(page) {
  return page.getByRole("complementary", { name: "Scene inspector" });
}

export async function chooseSourceSheet(page, id) {
  await page.getByRole("button", { name: "Source sheet", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Source sheets" });
  await menu.locator(`[role=menuitemradio][data-choice-value="${id}"]`).click();
  await expect(menu).toBeHidden();
}

export function tileImportsTrigger(page) {
  return artworkImportsTrigger(page, "Tiles");
}

export function artworkImportsTrigger(page, picker) {
  return page.getByRole("region", { name: picker, exact: true }).getByRole("button", {
    name: "Imports",
    exact: true,
  });
}

export async function openArtworkImportAction(page, picker, action, input = "click") {
  const trigger = artworkImportsTrigger(page, picker);
  const command = page.getByRole("region", { name: picker, exact: true }).getByRole("button", {
    name: action,
    exact: true,
  });
  if (input === "keyboard") {
    await trigger.press("Enter");
    await command.press("Enter");
  } else {
    await trigger[input]();
    await command[input]();
  }
}

export async function openTileImportAction(page, action = "Import artwork", input = "click") {
  await openArtworkImportAction(page, "Tiles", action, input);
}

export async function showSceneInspector(page, scope) {
  const option = sceneInspector(page).getByRole("radio", { name: scope, exact: true });
  if (!(await option.isChecked())) await option.check();
}

export function sceneSaveState(page) {
  return page.getByRole("status", { name: "Scene save state" }).locator(".project-save-value");
}

export function sceneDraftState(page) {
  return sceneSaveState(page).and(
    page.locator('[data-state="Unsaved changes"], [data-state="Save failed"]'),
  );
}
