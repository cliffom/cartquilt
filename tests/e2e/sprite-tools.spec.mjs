import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import { scenePixel, tilePoint } from "./helpers/canvas.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { snapshot } from "./helpers/project.mjs";
import { chooseEditingMode } from "./helpers/scene-controls.mjs";

const starterActors = [
  {
    id: "lookout",
    name: "Lookout",
    sprite: "starter:courier",
    x: 18,
    y: 16,
    width: 12,
    height: 16,
  },
  {
    id: "runner",
    name: "Runner",
    sprite: "starter:courier",
    x: 42,
    y: 24,
    width: 12,
    height: 16,
    footprint: { x: 2, y: 9, width: 6, height: 5 },
  },
];

test("edits sprite selections on Sluice Walk and matches MCP batch edits @platform-parity", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  let sceneId;
  await openWorld(
    page,
    workspace,
    ({ scenes: [scene] }) => {
      sceneId = scene.id;
      scene.actors = starterActors;
    },
    "lockkeepers-crossing",
  );
  const path = join(workspace.folder, "lockkeepers-crossing");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const savedActors = async () => (await snapshot(page)).project.scenes[0].actors;
  const selection = page.locator(".scene-actor-selection");
  await button("Open scene").click();
  await chooseEditingMode(page, "Sprites", "keyboard");
  const canvas = page.getByLabel("Sprite canvas", { exact: true });
  const toolbar = page.locator(".scene-options");
  await expect(canvas).toBeVisible();
  expect((await toolbar.boundingBox()).height).toBe(48);
  for (const tool of [
    "Select sprite",
    "Marquee sprites",
    "Move sprites",
    "Erase sprites",
    "Copy sprites",
    "Paste sprites",
  ])
    await expect(toolbar.getByRole("button", { name: tool, exact: true })).toBeInViewport({
      ratio: 1,
    });
  expect(await toolbar.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
    1,
  );

  const mouseAt = async (x, y) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.move(point.x, point.y);
  };
  const clickAt = async (x, y) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  const drag = async (x, y, toX, toY) => {
    await mouseAt(x, y);
    await page.mouse.down();
    await mouseAt(toX, toY);
  };
  await clickAt(2, 2);
  await expect(selection).toHaveCount(1);
  await expect(selection.first()).toHaveAttribute("data-actor-id", "lookout");
  await expect(canvas).toBeFocused();
  await button("Marquee sprites").click();
  await drag(1, 1, 7, 5);
  await expect(page.locator(".scene-marquee")).toBeVisible();
  await page.mouse.up();
  await expect(selection).toHaveCount(2);
  await page.screenshot({ path: testInfo.outputPath("sprite-marquee-1024.png") });

  await button("Move sprites").click();
  const sample = await tilePoint(page, 4, 2);
  const originalPixel = await scenePixel(page, sample);
  await drag(2, 2, 4, 2);
  const firstPreview = await selection.first().boundingBox();
  expect(firstPreview.x).toBeLessThanOrEqual(sample.x);
  expect(firstPreview.x + firstPreview.width).toBeGreaterThan(sample.x);
  expect(await scenePixel(page, sample)).not.toEqual(originalPixel);
  expect(await savedActors()).toEqual(starterActors);
  await page.mouse.up();
  const moved = starterActors.map((actor) => ({ ...actor, x: actor.x + 16 }));
  await expect.poll(savedActors).toEqual(moved);
  await button("Undo").click();
  await expect.poll(savedActors).toEqual(starterActors);

  const binary = fileURLToPath(new URL("../../.local/cartquilt-e2e.exe", import.meta.url));
  await withMCP(binary, workspace.folder, ["-mcp"], async (callTool) => {
    const before = await callTool("inspect_scene", { path, sceneId });
    const applied = await callTool("edit_scene", {
      path,
      sceneId,
      baseRevision: before.revision,
      action: "artwork",
      artwork: {
        op: "edit-actors",
        actorChanges: moved.map(({ id, x, y }) => ({
          op: "move",
          actorId: id,
          position: { x, y },
        })),
      },
    });
    expect(applied.project.scenes[0].actors).toEqual(moved);
    const restored = await callTool("edit_scene", {
      path,
      sceneId,
      baseRevision: applied.revision,
      action: "artwork",
      artwork: { op: "edit-actors", actorChanges: applied.actorBatchUndo },
    });
    expect(restored.project.scenes[0].actors).toEqual(starterActors);
  });

  await button("Redo").click();
  await expect.poll(savedActors).toEqual(moved);
  await button("Copy sprites").click();
  await button("Paste sprites").click();
  await mouseAt(9, 6);
  await expect(page.locator(".scene-sprite-candidate")).toHaveCount(2);
  await page.route(
    "**/api/project/scenes/*/actions",
    async (route) => {
      const committed = await route.fetch();
      expect(committed.ok()).toBe(true);
      await route.abort();
    },
    { times: 1 },
  );
  await clickAt(9, 6);
  await expect.poll(async () => (await savedActors()).length).toBe(4);
  await expect(selection).toHaveCount(2);
  const copies = (await savedActors()).slice(2);
  expect(copies.map(({ id, ...actor }) => actor)).toEqual(
    moved.map(({ id, ...actor }) => ({ ...actor, x: actor.x + 38, y: actor.y + 32 })),
  );
  expect(new Set([...copies, ...moved].map(({ id }) => id)).size).toBe(4);
  await canvas.press("Delete");
  await expect.poll(savedActors).toEqual(moved);
  await button("Undo").click();
  await expect.poll(savedActors).toEqual([...moved, ...copies]);
  await button("Redo").click();
  await expect.poll(savedActors).toEqual(moved);
  await button("Erase sprites").click();
  await clickAt(4, 2);
  await expect.poll(savedActors).toEqual(moved.slice(1));
  await button("Undo").click();
  await expect.poll(savedActors).toEqual(moved);

  await button("Select sprite").press("Enter");
  await canvas.press("ArrowLeft");
  await canvas.press("ArrowUp");
  await canvas.press("ArrowRight");
  await canvas.press("ArrowDown");
  await canvas.press("Enter");
  await expect(selection).toHaveCount(1);
  await canvas.press("Shift+ArrowRight");
  await expect.poll(savedActors).toEqual([{ ...moved[0], x: moved[0].x + 1 }, moved[1]]);
  await page.setViewportSize({ width: 1280, height: 768 });
  await expect(toolbar.getByRole("button", { name: "Move sprites" })).toBeVisible();
});
