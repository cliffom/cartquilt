import { expect } from "../fixtures.mjs";

export async function openCellInfo(page) {
  const details = page.getByRole("region", { name: "Cell info" }).locator("details");
  if (!(await details.evaluate((node) => node.open))) await details.locator("summary").click();
}

export function sceneCommands(page) {
  return page.locator(".scene-command-bar");
}

export function sceneActionsMenu(page) {
  return sceneCommands(page).getByRole("button", { name: "Scene actions", exact: true });
}

export function sceneTypeField(page) {
  return sceneCommands(page).getByRole("combobox", { name: "Scene type", exact: true });
}

export async function chooseSceneType(page, name) {
  await sceneActionsMenu(page).press("Enter");
  const profile = sceneTypeField(page);
  await profile.selectOption({ label: name });
  await expect(profile.locator("option:checked")).toHaveText(name);
  await profile.press("Escape");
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
