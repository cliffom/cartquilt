import { expect } from "../fixtures.mjs";

export async function confirmAction(page, name) {
  await page
    .getByRole("alertdialog", { name, exact: true })
    .getByRole("button", { name, exact: true })
    .click();
}

export async function save(dialog, name = /^(Save|Create scene)$/) {
  await dialog.getByRole("button", { name, exact: true }).click();
  await expect(dialog).toBeHidden();
}
