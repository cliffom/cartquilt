import { expect } from "../fixtures.mjs";

export async function expectCenteredInMap(item, map) {
  const [bounds, viewport] = await Promise.all([item.boundingBox(), map.boundingBox()]);
  expect(
    Math.abs(bounds.x + bounds.width / 2 - viewport.x - viewport.width / 2),
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(bounds.y + bounds.height / 2 - viewport.y - viewport.height / 2),
  ).toBeLessThanOrEqual(1);
}

export async function revealDelete(inspector) {
  const action = inspector.getByRole("button", { name: "Delete scene", exact: true });
  if (!(await action.isVisible()))
    await inspector.getByLabel("Scene actions", { exact: true }).press("Enter");
}
