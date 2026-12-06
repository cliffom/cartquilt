import { checkCollisionPicker } from "./helpers/collision-picker.mjs";
import { openWorld, test } from "./fixtures.mjs";

test("collision override keyboard navigation at the minimum desk width", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await checkCollisionPicker(page);
});
