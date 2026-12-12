import { historyButton } from "./helpers/history.mjs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import { scenePixel, tilePoint } from "./helpers/canvas.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { projectURL, snapshot } from "./helpers/project.mjs";
import { chooseEditingMode, modeTab } from "./helpers/scene-controls.mjs";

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

test("copies scaled sprites and rejects missing assets in batch restores @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(
    page,
    workspace,
    ({
      scenes: [
        {
          actors: [actor],
        },
      ],
    }) => {
      actor.width = 24;
      actor.height = 32;
      actor.footprint = { x: 3, y: 4, width: 4, height: 6 };
    },
  );
  const button = (name) => page.getByRole("button", { name, exact: true });
  const savedActors = async () => (await snapshot(page)).project.scenes[0].actors;
  const [original] = await savedActors();
  await button("Open scene").click();
  await chooseEditingMode(page, "Sprites");

  const canvas = page.getByLabel("Sprite canvas", { exact: true });
  const source = await tilePoint(page, 10, 9);
  await page.mouse.click(source.x, source.y);
  await canvas.press("Control+c");
  await canvas.press("Control+v");
  const destination = await tilePoint(page, 4, 3);
  await page.mouse.click(destination.x, destination.y);
  const rows = page.getByRole("region", { name: "Actors" }).locator(".scene-actor");
  await expect(rows).toHaveCount(2);
  await historyButton(page, "Undo").click();
  await expect(rows).toHaveCount(1);
  await historyButton(page, "Redo").click();
  await expect(rows).toHaveCount(2);
  await button("Save sprites").click();
  await expect.poll(async () => (await savedActors()).length).toBe(2);
  const [, copy] = await savedActors();
  expect(copy).toEqual({ ...original, id: copy.id, x: 32, y: 24 });
  expect(copy.id).not.toBe(original.id);

  await historyButton(page, "Undo").click();
  await button("Save sprites").click();
  await expect.poll(savedActors).toEqual([original]);
  await historyButton(page, "Redo").click();
  await button("Save sprites").click();
  await expect.poll(savedActors).toEqual([original, copy]);

  const before = await snapshot(page);
  const sceneId = before.project.scenes[0].id;
  const path = join(workspace.folder, "threadvale");
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (callTool) => {
    const missing = { ...copy, id: "missing", sprite: "sprite:missing.png" };
    await expect(
      callTool("edit_scene", {
        path,
        sceneId,
        baseRevision: before.revision,
        action: "artwork",
        artwork: {
          op: "edit-actors",
          actorChanges: [
            { op: "restore", actorId: missing.id, index: 2, record: JSON.stringify(missing) },
          ],
        },
      }),
    ).rejects.toThrow("artwork file is unavailable");
    expect(await snapshot(page)).toEqual(before);
    const tiled = new URL(`./api/project/scenes/${sceneId}/tiled`, projectURL(page));
    await expect(await page.request.get(tiled.href)).toBeOK();

    const actor = { ...copy, id: "mcp-copy" };
    const applied = await callTool("edit_scene", {
      path,
      sceneId,
      baseRevision: before.revision,
      action: "artwork",
      artwork: {
        op: "edit-actors",
        actorChanges: [{ op: "insert", actorId: actor.id, actor, preserveSize: true }],
      },
    });
    expect(applied.project.scenes[0].actors).toEqual([original, copy, actor]);
  });
});

test("keeps a legacy sprite through Erase, Save, Undo, Move, and Save @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    const [actor] = scene.actors;
    scene.actors = [{ ...actor, sprite: "sprite:missing.png", Sprite: actor.sprite }];
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const savedActors = async () => (await snapshot(page)).project.scenes[0].actors;
  const [original] = await savedActors();
  const tiled = new URL("./api/project/scenes/willow-bank/tiled", projectURL(page));
  expect(original.sprite).toBe("courier.png");
  await expect(await page.request.get(tiled.href)).toBeOK();

  await button("Open scene").click();
  await chooseEditingMode(page, "Sprites");
  const from = await tilePoint(page, 9, 8);
  const to = await tilePoint(page, 11, 8);
  await button("Eraser").click();
  await page.mouse.click(from.x, from.y);
  await button("Save sprites").click();
  await expect.poll(savedActors).toEqual([]);
  await historyButton(page, "Undo").click();
  await button("Move").click();
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await button("Save sprites").click();

  await expect.poll(savedActors).toEqual([{ ...original, x: original.x + 16 }]);
  await expect(await page.request.get(tiled.href)).toBeOK();
});

test("Cell info explains why actor properties are locked during sprite edits @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(
    page,
    workspace,
    ({ scenes: [scene] }) => {
      scene.actors = [starterActors[0]];
    },
    "lockkeepers-crossing",
  );
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await chooseEditingMode(page, "Sprites");
  const from = await tilePoint(page, 2, 2);
  const to = await tilePoint(page, 4, 2);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();

  const info = page.getByRole("region", { name: "Cell info", exact: true });
  const inspectActor = async () => {
    await chooseEditingMode(page, "Blockout");
    const point = await tilePoint(page, 4, 2);
    await page.mouse.click(point.x, point.y, { button: "right" });
    await page.getByRole("menuitem", { name: "Cell info", exact: true }).click();
  };
  await inspectActor();
  const edit = info.getByRole("button", { name: "Edit Lookout", exact: true });
  const reason = "Save sprite edits before editing actor properties.";
  await expect(edit).toBeDisabled();
  await expect(edit).toHaveAccessibleDescription(reason);
  await expect(info.getByText(reason)).toBeVisible();

  await chooseEditingMode(page, "Sprites");
  await button("Save sprites").click();
  await expect(modeTab(page, "Sprites")).not.toHaveAccessibleDescription("Unsaved changes");
  await inspectActor();
  await expect(info.getByText(reason)).toHaveCount(0);
  await edit.click();
  await expect(page.getByRole("dialog").getByLabel("X (pixels)")).toHaveValue("34");
});

test("stages sprite edits like Blockout and matches MCP batch edits on Save @platform-parity", async ({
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
  for (const tool of ["Select / move", "Marquee", "Move", "Eraser", "Selection options"])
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
  const mode = modeTab(page, "Sprites");
  const dirty = () => expect(mode).toHaveAccessibleDescription("Unsaved changes");
  const clean = () => expect(mode).not.toHaveAccessibleDescription("Unsaved changes");
  const actorRows = page.getByRole("region", { name: "Actors" }).locator(".scene-actor");
  const save = () => button("Save sprites").click();

  await drag(2, 2, 3, 2);
  await page.mouse.up();
  await expect(actorRows.first()).toContainText("(26, 16) px");
  await dirty();
  expect(await savedActors()).toEqual(starterActors);
  await historyButton(page, "Undo").click();
  await expect(actorRows.first()).toContainText("(18, 16) px");
  await clean();

  await button("Marquee").click();
  await mouseAt(8, 6);
  await expect(canvas).toHaveCSS("cursor", "crosshair");
  const guides = page.locator(".scene-selection-layer canvas");
  const hasTileHighlight = await guides.evaluate((node) =>
    node
      .getContext("2d")
      .getImageData(0, 0, node.width, node.height)
      .data.some((channel, index) => index % 4 === 3 && channel > 0),
  );
  expect(hasTileHighlight).toBe(false);
  await canvas.press("ArrowRight");
  await expect(page.locator(".scene-cell-outline.keyboard")).toBeVisible();

  const highlighted = () =>
    selection.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-actor-id")));
  await canvas.press("Escape");
  await expect(selection).toHaveCount(0);
  await drag(1, 1, 5, 4);
  await expect(page.locator(".scene-marquee")).toBeVisible();
  await expect.poll(highlighted).toEqual(["lookout"]);
  await mouseAt(7, 5);
  await expect.poll(highlighted).toEqual(["lookout", "runner"]);
  await mouseAt(5, 4);
  await expect.poll(highlighted).toEqual(["lookout"]);
  await page.mouse.up();
  await expect.poll(highlighted).toEqual(["lookout"]);

  await drag(1, 1, 7, 5);
  await page.mouse.up();
  await expect.poll(highlighted).toEqual(["lookout", "runner"]);
  await page.screenshot({ path: testInfo.outputPath("sprite-marquee-1024.png") });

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
  await expect(actorRows.first()).toContainText("(34, 16) px");
  expect(await savedActors()).toEqual(starterActors);
  await dirty();
  await chooseEditingMode(page, "Blockout", "keyboard");
  await dirty();
  await chooseEditingMode(page, "Sprites", "keyboard");
  await expect(selection).toHaveCount(2);
  await save();
  await expect.poll(savedActors).toEqual(moved);
  await clean();
  await historyButton(page, "Undo").click();
  await expect(actorRows.first()).toContainText("(18, 16) px");
  expect(await savedActors()).toEqual(moved);
  await dirty();
  await save();
  await expect.poll(savedActors).toEqual(starterActors);
  await clean();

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

  await historyButton(page, "Redo").click();
  await expect(actorRows.first()).toContainText("(34, 16) px");
  await save();
  await expect.poll(savedActors).toEqual(moved);

  await button("Selection options").click();
  await button("Copy").click();
  await expect(button("Selection options")).toBeFocused();
  await button("Selection options").click();
  await button("Paste").click();
  await mouseAt(9, 6);
  await expect(page.locator(".scene-sprite-candidate")).toHaveCount(2);
  await clickAt(9, 6);
  await expect(actorRows).toHaveCount(4);
  expect(await savedActors()).toEqual(moved);
  await dirty();
  await page.route(
    "**/api/project/scenes/*/actions",
    async (route) => {
      const committed = await route.fetch();
      expect(committed.ok()).toBe(true);
      await route.abort();
    },
    { times: 1 },
  );
  await save();
  await expect.poll(async () => (await savedActors()).length).toBe(4);
  await clean();
  const copies = (await savedActors()).slice(2);
  expect(copies.map(({ id, ...actor }) => actor)).toEqual(
    moved.map(({ id, ...actor }) => ({ ...actor, x: actor.x + 38, y: actor.y + 32 })),
  );
  expect(new Set([...copies, ...moved].map(({ id }) => id)).size).toBe(4);

  await canvas.press("Delete");
  await expect(actorRows).toHaveCount(2);
  expect(await savedActors()).toEqual([...moved, ...copies]);
  await historyButton(page, "Undo").click();
  await expect(actorRows).toHaveCount(4);
  await clean();
  await historyButton(page, "Redo").click();
  await save();
  await expect.poll(savedActors).toEqual(moved);

  await button("Eraser").click();
  await drag(4, 2, 7, 4);
  await page.mouse.up();
  await expect(actorRows).toHaveCount(0);
  expect(await savedActors()).toEqual(moved);
  await save();
  await expect.poll(savedActors).toEqual([]);
  await historyButton(page, "Undo").click();
  await expect(actorRows).toHaveCount(2);

  await button("Select / move").press("Enter");
  await clickAt(4, 2);
  await expect(selection).toHaveCount(1);
  await canvas.press("Shift+ArrowRight");
  await expect(actorRows.first()).toContainText("(42, 16) px");
  await save();
  await expect.poll(savedActors).toEqual([{ ...moved[0], x: moved[0].x + 8 }, moved[1]]);
  await page.setViewportSize({ width: 1280, height: 768 });
  await expect(toolbar.getByRole("button", { name: "Move", exact: true })).toBeVisible();
});

for (const overlap of [false, true]) {
  test(`keeps a Sprite draft when another writer moves ${overlap ? "the same sprite" : "a different sprite"}`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await openWorld(
      page,
      workspace,
      ({ scenes: [scene] }) => {
        scene.actors = starterActors;
      },
      "lockkeepers-crossing",
    );
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").click();
    await chooseEditingMode(page, "Sprites");
    const canvas = page.getByLabel("Sprite canvas", { exact: true });
    const actorRows = page.getByRole("region", { name: "Actors" }).locator(".scene-actor");
    const savedActors = async () => (await snapshot(page)).project.scenes[0].actors;
    const point = await tilePoint(page, 2, 2);
    await page.mouse.click(point.x, point.y);
    await canvas.press("Shift+ArrowRight");
    await expect(actorRows.first()).toContainText("(26, 16) px");

    const before = await snapshot(page);
    const actorId = starterActors[overlap ? 0 : 1].id;
    await page.route(
      "**/api/project/scenes/*/actions",
      async (route) => {
        const moved = await route.fetch({
          postData: {
            action: "artwork",
            baseRevision: before.revision,
            artwork: { op: "move-actor", actorId, position: { x: 56, y: 24 } },
          },
        });
        expect(moved.ok()).toBe(true);
        await route.continue();
      },
      { times: 1 },
    );
    await button("Save sprites").click();
    await expect(page.getByRole("alert")).toContainText("Could not save sprites");
    await expect(actorRows.first()).toContainText("(26, 16) px");
    await expect(modeTab(page, "Sprites")).toHaveAccessibleDescription("Unsaved changes");

    if (overlap) {
      await historyButton(page, "Undo").click();
      await expect(actorRows.first()).toContainText("(56, 24) px");
      await expect(modeTab(page, "Sprites")).not.toHaveAccessibleDescription("Unsaved changes");
      expect(await savedActors()).toEqual([
        { ...starterActors[0], x: 56, y: 24 },
        starterActors[1],
      ]);
    } else {
      await expect(actorRows.last()).toContainText("(56, 24) px");
      await button("Save sprites").click();
      await expect.poll(savedActors).toEqual([
        { ...starterActors[0], x: 26 },
        { ...starterActors[1], x: 56, y: 24 },
      ]);
    }
  });
}
