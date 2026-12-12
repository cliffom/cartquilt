import { desktopSizes, controlTab, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { tilePoint } from "./helpers/canvas.mjs";
import { historyButton } from "./helpers/history.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { snapshot, reopenWorld } from "./helpers/project.mjs";
import {
  chooseEditingMode,
  editingMode,
  sceneDraftState,
  sceneSaveState,
} from "./helpers/scene-controls.mjs";
import { projectSprite } from "./helpers/sprites.mjs";

const ids = Array.from({ length: 6 }, (_, i) => `dockhand-${i + 1}`);
const camera = { x: 96, y: 0 };
function controls(page) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  return {
    button,
    gbc: button("GBC diagnostics"),
    x: page.getByRole("slider", { name: "Camera X" }),
    peak: page.getByRole("button", { name: /Peak objects per scanline/ }),
    choices: page.getByRole("region", { name: "Peak contributors" }).getByRole("button"),
    rows: page.getByRole("region", { name: "Actors", exact: true }).locator(".scene-actor"),
    y: page.getByLabel("Y (px)", { exact: true }),
    undo: historyButton(page, "Undo"),
    redo: historyButton(page, "Redo"),
  };
}

for (const { width, height } of desktopSizes) {
  test(`Towpath peak leads to a working actor at ${width} @platform-parity`, async ({
    page,
    workspace,
    browserName,
  }, info) => {
    await page.setViewportSize({ width, height });
    await openWorld(page, workspace, undefined, "reedwater-quay");
    const { button, gbc, x, peak, choices, rows, y, undo, redo } = controls(page);
    await button("Open scene").click();
    const before = await snapshot(page);
    const plane = page.locator(".blockout-plane");
    await expect(plane.locator("canvas").first()).toHaveCSS("image-rendering", "pixelated");
    const bounds = await plane.boundingBox();
    await expect(plane.locator("[data-actor]")).toHaveCount(0);
    await expect(gbc).toHaveAccessibleDescription(
      "Estimated peak of 0 objects per scanline, limit 10",
    );
    await gbc.press("Enter");
    const slider = await x.boundingBox();
    await x.press("End");
    await expect(x).toHaveValue("96");
    await expect(gbc).toHaveText("GBC ≈12/10");
    await expect(gbc).toHaveAccessibleDescription(
      "Estimated peak of 12 objects per scanline, limit 10 · Over sprite budget",
    );
    expect((await x.boundingBox()).x).toBe(slider.x);
    await expect(page.locator(".scene-gbc-frame")).toHaveCount(0);
    await peak.press("Enter");
    await expect(choices).toHaveCount(6);
    await expect(choices).toHaveText(ids.map((id, i) => `Dockhand ${i + 1}${id}`));
    await expect(choices.last()).toBeInViewport({ ratio: 1 });
    const frame = page.locator(".scene-gbc-frame");
    const position = await frame.boundingBox();
    await page.screenshot({ path: info.outputPath("peak.png") });
    await peak.press(controlTab(browserName));
    await expect(choices.first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(editingMode(page)).toHaveAccessibleName("Sprites");
    await expectKeyboardFocus(rows.first());
    await expect(rows.first()).toHaveAttribute("aria-pressed", "true");
    expect(await rows.first().evaluate((el) => el.matches(":focus-visible"))).toBe(true);
    expect(await plane.boundingBox()).toEqual(bounds);
    expect(await frame.boundingBox()).toEqual(position);
    await expect(undo).toBeDisabled();
    await expect(redo).toBeDisabled();
    await expect(sceneDraftState(page)).toHaveCount(0);
    await expect(y).toHaveValue("120");
    await page.screenshot({ path: info.outputPath("reveal.png") });
    await y.fill("104");
    await y.press("Enter");
    await expect(gbc).toHaveText("GBC ≈10/10");
    await expect(gbc).toHaveAccessibleDescription(
      "Estimated peak of 10 objects per scanline, limit 10 · At scanline limit",
    );
    await gbc.click();
    await expect(x).toHaveValue("96");
    await expect(page.getByText("10 / 10 · At limit", { exact: true })).toBeVisible();
    await expect(choices).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("limit.png") });
    await page.keyboard.press("Escape");
    await expect(gbc).toBeFocused();
    await undo.click();
    await expect(gbc).toHaveText("GBC ≈12/10");
    await expect(undo).toBeDisabled();
    await redo.click();
    await expect(gbc).toHaveText("GBC ≈10/10");
    await chooseEditingMode(page, "Blockout");
    await expect(plane.locator("[data-actor]")).toHaveCount(0);
    expect(await snapshot(page)).toEqual(before);
    await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
      const result = await call("diagnostics", {
        path: join(workspace.folder, "reedwater-quay"),
        baseRevision: before.revision,
        sceneId: "towpath",
        camera,
      });
      expect(result.sprites).toMatchObject({ onscreen: 24, peak: 12, scanline: 120 });
      expect(result.sprites.contributors.map((actor) => actor.id)).toEqual(ids);
    });
  });
}

test("follows duplicate draft contributors through one save and an equivalent MCP batch @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(
    page,
    workspace,
    ({ scenes: [scene] }) => {
      scene.actors.length = 4;
      scene.actors[0].name = "Dockhand".repeat(12);
    },
    "reedwater-quay",
  );
  const path = join(workspace.folder, "agent");
  await cp(join(workspace.folder, "reedwater-quay"), path, { recursive: true });
  const { button, gbc, x, peak, choices, rows, y, undo, redo } = controls(page);
  await button("Open scene").click();
  const before = await snapshot(page);
  const writes = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/actions"))
      writes.push(request.postDataJSON());
  });
  await chooseEditingMode(page, "Sprites");
  await projectSprite(page, "starter:courier").click();
  for (const col of [28, 30]) {
    const point = await tilePoint(page, col, 15, 32);
    await page.mouse.click(point.x, point.y);
  }
  await expect(rows).toHaveCount(6);
  const first = rows.nth(4);
  const last = rows.nth(5);
  const a = await first.getAttribute("data-actor-id");
  const b = await last.getAttribute("data-actor-id");
  expect(a).not.toBe(b);
  await first.click();
  const actorX = page.getByLabel("X (px)", { exact: true });
  await expect(actorX).toHaveValue("224");
  await actorX.press("ArrowUp");
  await actorX.press("Enter");
  await expect(actorX).toHaveValue("225");
  await gbc.click();
  await x.press("End");
  await peak.click();
  await expect(choices).toHaveCount(6);
  await expect(choices.nth(4)).toContainText(a);
  await expect(choices.last()).toContainText(b);
  const panel = page.getByRole("dialog", { name: "GBC diagnostics" });
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await choices.last().click();
  await expect(last).toBeFocused();
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect(actorX).toHaveValue("240");
  await gbc.click();
  await button("Restore previous actor selection").click();
  await expect(first).toBeFocused();
  await expect(actorX).toHaveValue("225");
  await gbc.click();
  await choices.last().click();
  await y.fill("104");
  await y.press("Enter");
  await expect(gbc).toHaveText("GBC ≈10/10");
  await undo.click();
  await expect(gbc).toHaveText("GBC ≈12/10");
  await redo.click();
  await expect(gbc).toHaveText("GBC ≈10/10");
  expect(writes).toHaveLength(0);
  expect(await snapshot(page)).toEqual(before);
  await button("Save sprites").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  await expect(sceneDraftState(page)).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0].artwork.op).toBe("edit-actors");
  const expected = [
    ...before.project.scenes[0].actors,
    ...[
      [a, 225, 120],
      [b, 240, 104],
    ].map(([id, x, y]) => ({
      id,
      x,
      y,
      name: "Courier",
      sprite: "starter:courier",
      width: 12,
      height: 16,
    })),
  ];
  await reopenWorld(page);
  await button("Open scene").click();
  const saved = await snapshot(page);
  expect(saved.project.scenes[0].actors).toEqual(expected);
  await gbc.click();
  await x.press("End");
  await expect(page.getByText("10 / 10 · At limit", { exact: true })).toBeVisible();
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const sceneId = "towpath";
    const agent = await call("edit_scene", {
      path,
      sceneId,
      baseRevision: before.revision,
      action: "artwork",
      artwork: {
        op: "edit-actors",
        actorChanges: expected
          .slice(-2)
          .map((actor) => ({ op: "insert", actorId: actor.id, actor })),
      },
    });
    expect(agent.project.scenes[0].actors).toEqual(expected);
    for (const [dir, baseRevision] of [
      [path, agent.revision],
      [join(workspace.folder, "reedwater-quay"), saved.revision],
    ]) {
      const { sprites } = await call("diagnostics", { path: dir, sceneId, baseRevision, camera });
      expect(sprites).toMatchObject({ onscreen: 24, peak: 10, scanline: 120 });
      expect(sprites.contributors.map((actor) => actor.id)).toEqual([...ids.slice(0, 4), a]);
    }
  });
});

test("holding Enter during a contributor jump or return preserves the group @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, undefined, "reedwater-quay");
  const { button, gbc, x, peak, choices, rows, undo } = controls(page);
  await button("Open scene").click();
  await gbc.press("Enter");
  await x.press("End");
  await peak.press("Enter");
  await choices.first().press("Enter");
  const second = await tilePoint(page, 23, 15, 32);
  await page.keyboard.down("Shift");
  await page.mouse.click(second.x, second.y);
  await page.keyboard.up("Shift");
  const selected = rows.and(page.locator('[aria-pressed="true"]'));
  await expect(selected).toHaveCount(2);
  async function holdEnter(command, target) {
    await command.focus();
    await page.keyboard.down("Enter");
    await expect(target).toBeFocused();
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
  }
  await gbc.press("Enter");
  await holdEnter(choices.last(), rows.last());
  await expect(selected).toHaveCount(1);
  await gbc.press("Enter");
  await holdEnter(button("Restore previous actor selection"), rows.first());
  await expect(selected).toHaveCount(2);
  await expect(rows.first()).toHaveAttribute("aria-pressed", "true");
  await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(undo).toBeDisabled();
});
