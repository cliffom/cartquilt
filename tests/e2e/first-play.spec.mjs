import { cp } from "node:fs/promises";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { snapshot } from "./helpers/project.mjs";
import { placeMarkerArea } from "./helpers/canvas.mjs";
import { chooseEditingMode, editingMode } from "./helpers/scene-controls.mjs";
import { withMCP } from "./helpers/mcp.mjs";

for (const [width, height] of [
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
]) {
  test(
    `first Play at ${width} places one undoable spawn only on a valid tile`,
    { tag: "@platform-parity" },
    async ({ page, workspace }, testInfo) => {
      await page.setViewportSize({ width, height });
      await openWorld(page, workspace, ({ scenes: [scene] }) => {
        scene.blockout = {
          profile: "top-down",
          elements: [],
          terrain: [{ kind: "blocked", x: 1, y: 0, width: 1, height: 1 }],
        };
        scene.actors = [];
      });
      const saved = await snapshot(page);
      const button = (name) => page.getByRole("button", { name, exact: true });
      const place = button("Place player spawn");
      const play = button("Play scene");
      const grid = button("Place marker or guide on scene grid");
      const undo = page.getByRole("button", { name: /^Undo\b/ });
      await button("Open scene").press("Enter");
      await play.press("Enter");
      await expect(page.getByRole("dialog").getByRole("alert")).toContainText("add a Player spawn");
      await expect(place).toBeFocused();
      await expect(place).toBeInViewport({ ratio: 1 });
      await expect(place).toHaveCSS("outline-style", "solid");
      await page.screenshot({ path: testInfo.outputPath("after.png") });
      await page.keyboard.press("Escape");
      await expect(play).toBeFocused();
      await expect(page.getByLabel("Blockout canvas", { exact: true })).toHaveCSS(
        "image-rendering",
        "pixelated",
      );
      const plane = page.locator(".blockout-plane");
      const bounds = await plane.boundingBox();
      await chooseEditingMode(page, "Artwork", "keyboard");
      await play.click();
      await place.click();
      await expect(grid).toBeFocused();
      await expect(editingMode(page)).toHaveAccessibleName("Blockout");
      expect(await plane.boundingBox()).toEqual(bounds);
      await expect(grid).toBeInViewport({ ratio: 1 });
      await placeMarkerArea(page, 1, 0);
      await expect(
        page.getByRole("status").filter({ hasText: "Blocked at (1, 0) · Solid ground" }),
      ).toBeVisible();
      await expect(undo).toBeDisabled();
      await expect(grid).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(play).toBeFocused();
      await expect(editingMode(page)).toHaveAccessibleName("Artwork");
      expect(await snapshot(page)).toEqual(saved);

      await page.keyboard.press("Enter");
      await expect(place).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(grid).toBeFocused();
      await expect(grid).toHaveCSS("outline-style", "solid");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
      await expect(
        page.getByRole("status").filter({ hasText: "Blocked at (1, 0) · Solid ground" }),
      ).toBeVisible();
      await expect(undo).toBeDisabled();
      await expect(page.locator(".scene-tool-context")).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: testInfo.outputPath("rejected.png") });
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
      await expect(play).toBeFocused();
      await expect(undo).toBeEnabled();
      await page.keyboard.press("Enter");
      const player = page.getByRole("img", { name: "Player", exact: true });
      await expect(player).toHaveCSS("--player-x", "16");
      await expect(player).toHaveCSS("--player-y", "0");
      await page.keyboard.press("Escape");
      await expect(play).toBeFocused();
      expect(await snapshot(page)).toEqual(saved);
      await undo.click();
      await expect(undo).toBeDisabled();
      await expect(button("Save blockout")).toBeDisabled();
      await play.click();
      await expect(place).toBeVisible();
      await place.click();
      await placeMarkerArea(page, 3, 2);
      await expect(play).toBeFocused();
      await play.click();
      await expect(player).toHaveCSS("--player-x", "24");
      await expect(player).toHaveCSS("--player-y", "16");
      await page.keyboard.press("Escape");
      await button("Save blockout").click();
      await expect(editingMode(page)).not.toHaveAccessibleDescription("Unsaved changes");
      await expect(button("Save blockout")).toBeDisabled();
      const [spawn] = (await snapshot(page)).project.scenes[0].blockout.elements;
      expect(spawn).toMatchObject({ kind: "player-spawn", x: 3, y: 2, width: 1, height: 1 });
    },
  );
}
test("World Play cancellation restores World and the Play launcher", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.blockout = { profile: "top-down", elements: [], terrain: [] };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const play = button("Play World");
  const overview = page.getByRole("radio", { name: "World overview" });
  await overview.check();
  const length = await page.evaluate(() => history.length);
  await play.press("Enter");
  await expect(button("Place player spawn")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button("Place marker or guide on scene grid")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(play).toBeFocused();
  await expect(overview).toBeChecked();
  expect(await page.evaluate(() => history.length)).toEqual(length);
  const map = page.getByLabel("World map canvas");
  await map.getByRole("button", { name: "Willow Bank", exact: true }).press("Escape");
  await play.press("Enter");
  await button("Place player spawn").click();
  await button("Cancel placement").click();
  await expect(play).toBeFocused();
  await expect(map.locator('[aria-pressed="true"]')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await play.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Markers and guides");
  await expect(button("Place player spawn")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(play).toBeFocused();
});

test("moving a blocked spawn preserves identity and matches an MCP move", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await openWorld(page, workspace, (project) => {
    project.settings = { ...project.settings, footprint: { x: 0, y: 0, width: 12, height: 8 } };
    const [scene] = project.scenes;
    scene.actors = [];
    scene.blockout = {
      profile: "platformer",
      terrain: [],
      elements: [
        { id: "start", kind: "player-spawn", x: 2, y: 2, width: 1, height: 1, label: "Door" },
      ],
      collisionOverrides: [{ kind: "blocked", x: 3, y: 2, width: 1, height: 1 }],
    };
    scene.entrances = [{ id: "edge", name: "Edge", x: 19, y: 2 }];
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const saved = await snapshot(page);
  const sceneId = saved.project.scenes[0].id;
  const before = join(workspace.folder, "threadvale");
  const path = join(workspace.folder, "mcp-twin");
  await cp(before, path, { recursive: true });
  await button("Open scene").click();
  await button("Play from entrance").click();
  await button("Edge").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Keep the whole player footprint inside the room.",
  );
  await expect(button("Move player spawn")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(button("Play from entrance")).toBeFocused();
  const play = button("Play scene");
  await play.click();
  await expect(button("Move player spawn")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: "Blocked at (3, 2) · Collision override" }),
  ).toBeVisible();
  await placeMarkerArea(page, 19, 2);
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Keep the whole player footprint inside the room." }),
  ).toBeVisible();
  await expect(button("Save blockout")).toBeDisabled();
  await placeMarkerArea(page, 4, 2);
  await expect(play).toBeFocused();
  await play.click();
  await expect(page.getByRole("img", { name: "Player", exact: true })).toHaveCSS(
    "--player-x",
    "32",
  );
  await page.keyboard.press("Escape");
  await button("Save blockout").click();
  await expect(editingMode(page)).not.toHaveAccessibleDescription("Unsaved changes");
  await expect(button("Save blockout")).toBeDisabled();
  const result = await snapshot(page);
  const [spawn] = result.project.scenes[0].blockout.elements;
  expect(spawn).toEqual({ ...saved.project.scenes[0].blockout.elements[0], x: 4 });
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const initial = { path, sceneId, baseRevision: saved.revision };
    await expect(call("playtest", initial)).rejects.toThrow(/spawn is on a blocked tile/);
    const edit = {
      ...initial,
      edits: [{ op: "place", kind: "player-spawn", area: { x: 4, y: 2, width: 1, height: 1 } }],
    };
    const moved = await call("apply_blockout", edit);
    await expect(call("apply_blockout", edit)).rejects.toThrow();
    const actual = await call("inspect_scene", { path, sceneId });
    expect(actual.scene.blockout.elements).toEqual([spawn]);
    const start = await call("playtest", { path, sceneId, baseRevision: moved.revision });
    expect(start.player).toMatchObject({ x: 32, y: 16 });
  });
});

test("a zoomed room keeps a visible keyboard target when placing the first spawn", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.actors = [];
    scene.blockout = { profile: "top-down", elements: [], terrain: [] };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").press("Enter");
  for (let i = 0; i < 3; i++) await button("Zoom in").press("Enter");
  const viewport = page.locator(".blockout-viewport");
  const camera = () => viewport.evaluate((node) => [node.scrollLeft, node.scrollTop]);
  const rect = await viewport.boundingBox();
  await page.mouse.move(rect.x + 340, rect.y + 240);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(rect.x + 120, rect.y + 100, { steps: 3 });
  await page.mouse.up({ button: "middle" });
  const before = await camera();
  expect(before[0]).toBeGreaterThan(0);
  await button("Play scene").press("Enter");
  await page.keyboard.press("Enter");
  const grid = button("Place marker or guide on scene grid");
  await expect(grid).toBeFocused();
  await expect(grid.locator(".scene-marquee")).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(button("Play scene")).toBeFocused();
  expect(await camera()).toEqual(before);
});

test("holding Enter cannot authorize placement or confirm a tile", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    scene.actors = [];
    scene.blockout = { profile: "top-down", elements: [], terrain: [] };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").press("Enter");
  const holdEnter = async () => {
    for (let i = 0; i < 4; i++) await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
  };
  await button("Play scene").focus();
  await holdEnter();
  await expect(button("Place player spawn")).toBeFocused();
  await holdEnter();
  await expect(button("Place marker or guide on scene grid")).toBeFocused();
  await expect(button("Save blockout")).toBeDisabled();
  await holdEnter();
  await expect(button("Play scene")).toBeFocused();
  await expect(button("Save blockout")).toBeEnabled();
});
