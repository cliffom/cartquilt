import { expect } from "../fixtures.mjs";

export function sceneCommands(page) {
  return page.locator(".scene-command-bar");
}

export function sceneActionsMenu(page) {
  return sceneCommands(page).getByRole("button", { name: "Scene actions", exact: true });
}

export function movementProfile(page) {
  return sceneCommands(page).getByRole("button", { name: "Movement profile", exact: true });
}

export async function chooseMovementProfile(page, name) {
  await sceneActionsMenu(page).press("Enter");
  const profile = movementProfile(page);
  await profile.press("Enter");
  await sceneCommands(page).getByRole("button", { name, exact: true }).press("Enter");
  await expect(profile).toHaveAccessibleDescription(name);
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
