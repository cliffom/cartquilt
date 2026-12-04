import { expect } from "../fixtures.mjs";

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

export async function setSceneReference(page, name, visible) {
  const view = page.locator(".scene-viewbar").getByText("View", { exact: true });
  await view.click();
  const toggle = page.getByRole("button", { name: `${name} reference`, exact: true });
  if ((await toggle.getAttribute("aria-pressed")) !== String(visible)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", String(visible));
  await view.click();
}

export async function chooseCollisionBrush(page, name) {
  await page.getByRole("button", { name: "Collision override", exact: true }).click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
}
