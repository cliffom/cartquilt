import { historyButton } from "./history.mjs";
import { expect } from "@playwright/test";

export async function checkCollisionPicker(page) {
  const trigger = page.getByRole("button", { name: "Collision override", exact: true });
  const menu = page.getByRole("menu", { name: "Collision override brushes" });
  const open = menu.getByRole("menuitemradio", { name: "Force open" });
  const blocked = menu.getByRole("menuitemradio", { name: "Force blocked" });
  const clear = menu.getByRole("menuitemradio", { name: "Clear override" });
  const undo = historyButton(page, "Undo");
  await expect(undo).toBeDisabled();
  // Respect the host's keyboard navigation preference when leaving the picker.
  await trigger.press("Tab");
  await expect(trigger).not.toBeFocused();
  const nextTabStop = await page.evaluateHandle(() => document.activeElement);
  await trigger.press("c");
  await expect(trigger).toHaveText("Clear override");
  await trigger.press("ArrowDown");
  await expect(clear).toBeFocused();
  await expect(clear).toBeChecked();
  await expect(menu).toBeInViewport({ ratio: 1 });
  await clear.press("Home");
  await expect(open).toBeFocused();
  await open.press("ArrowDown");
  await expect(blocked).toBeFocused();
  await blocked.press("End");
  await expect(clear).toBeFocused();
  await clear.press("ArrowUp");
  await expect(blocked).toBeFocused();
  await blocked.press("Enter");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText("Force blocked");
  await trigger.press("ArrowUp");
  await expect(blocked).toBeChecked();
  await expect(blocked).toBeFocused();
  // Reopen before the browser delivers the queued popover toggle event.
  await blocked.evaluate((item) => {
    item.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    document.activeElement.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
  });
  await expect(blocked).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.press("ArrowDown");
  await expect(blocked).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(menu).toBeHidden();
  expect(await nextTabStop.evaluate((element) => element === document.activeElement)).toBe(true);
  await nextTabStop.dispose();
  await expect(undo).toBeDisabled();
}
