import { expect } from "../fixtures.mjs";

export async function openCellInfo(page) {
  await showSceneInspector(page, "Editing");
  const details = page.getByRole("region", { name: "Cell info" }).locator("details");
  if (!(await details.evaluate((node) => node.open))) await details.locator("summary").click();
}

export function sceneCommands(page) {
  return page.locator(".scene-desk");
}

export function sceneTypeField(page) {
  return sceneInspector(page).getByRole("combobox", { name: "Scene type", exact: true });
}

export async function chooseSceneType(page, name) {
  await showSceneInspector(page, "Details");
  const profile = sceneTypeField(page);
  await profile.selectOption({ label: name });
  await expect(profile.locator("option:checked")).toHaveText(name);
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
  return page.getByRole("button", { name: /^Editing mode:/ });
}

export async function chooseEditingMode(page, name, input = "click") {
  const picker = editingMode(page);
  const choice = page.getByRole("group", { name: "Editing target" }).getByRole("button", {
    name,
    exact: true,
  });
  if (input === "keyboard") {
    await picker.press("Enter");
    await choice.press("Enter");
  } else if (input === "tap") {
    await picker.tap();
    await choice.tap();
  } else {
    await picker.click();
    await choice.click();
  }
  await expect(picker).toHaveAccessibleName(new RegExp(`^Editing mode: ${name}(?:\\.|$)`));
}

export function sceneInspector(page) {
  return page.getByRole("complementary", { name: "Scene inspector" });
}

export function tileImportsTrigger(page) {
  return page.getByRole("region", { name: "Tiles", exact: true }).getByRole("button", {
    name: "Imports",
    exact: true,
  });
}

export async function openTileImportAction(page, action = "Import artwork", input = "click") {
  const trigger = tileImportsTrigger(page);
  const command = page.getByRole("group", { name: "Tile imports" }).getByRole("button", {
    name: action,
    exact: true,
  });
  if (input === "keyboard") {
    await trigger.press("Enter");
    await command.press("Enter");
  } else {
    await trigger.click();
    await command.click();
  }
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
