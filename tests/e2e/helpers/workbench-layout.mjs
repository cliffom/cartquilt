import { expect } from "@playwright/test";

export const desktopSizes = [
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

export async function expectKeyboardFocus(control) {
  await expect(control).toBeFocused();
  await expect(control).toBeInViewport({ ratio: 1 });
  await expect(control).toHaveCSS("outline-style", "solid");
  await expect(control).toHaveCSS("outline-width", "2px");
}

// macOS WebKit includes buttons in sequential navigation with Option+Tab.
export function controlTab(browserName) {
  return browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
}
