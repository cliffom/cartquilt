import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { placeMarkerArea, tilePoint } from "./helpers/canvas.mjs";
import { historyButton } from "./helpers/history.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { reopenWorld, snapshot } from "./helpers/project.mjs";
import {
  chooseCollisionBrush,
  chooseEditingMode,
  openCellInfo,
  sceneSaveState,
  setSceneReference,
  toggleCollisionOverlay,
} from "./helpers/scene-controls.mjs";

function region(kind, x, y, width = 1) {
  return { kind, x, y, width, height: 1 };
}
function platformer({ scenes: [room] }) {
  room.blockout = {
    profile: "platformer",
    terrain: [
      region("blocked", 1, 6, 2),
      region("walkable", 3, 6),
      region("one-way", 4, 6, 2),
      region("climb", 6, 6),
      region("blocked", 7, 6, 12),
      region("blocked", 0, 8, 20),
    ],
    collisionOverrides: [region("open", 2, 6), region("blocked", 3, 6), region("open", 5, 6)],
    elements: [{ ...region("player-spawn", 4, 7), id: "spawn" }],
  };
}

function button(page, name) {
  return page.getByRole("button", { name, exact: true });
}
async function hover(page, x, y) {
  const p = await tilePoint(page, x, y);
  await page.mouse.move(p.x, p.y);
}
function maskAt(page, columns, row) {
  return page.locator(".scene-collision-layer canvas").evaluate(
    (node, { columns, row }) => {
      const tile = node.closest(".blockout-plane").offsetWidth / 20;
      const ctx = node.getContext("2d");
      return columns.map(
        (x) => ctx.getImageData((x + 0.5) * tile, (row + 0.5) * tile, 1, 1).data[3] > 0,
      );
    },
    { columns, row },
  );
}
async function compareSaved(workspace, revision, y, row, inputs, player) {
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const args = { path: join(workspace.folder, "threadvale"), sceneId: "willow-bank" };
    const inspected = await call("inspect_scene", { ...args, includeCollision: true });
    expect(inspected.revision).toBe(revision);
    expect(inspected.collisionGrid[y]).toBe(row);
    const play = await call("playtest", { ...args, baseRevision: revision, inputs, replay: true });
    expect(play.player).toMatchObject(player);
  });
}

test("keeps a causal tile readout across the margin and distinguishes masks without hue @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, platformer);
  const before = await snapshot(page);
  await button(page, "Open scene").click();
  await openCellInfo(page);
  const caption = page.locator(".scene-collision-context");
  const info = page.getByRole("region", { name: "Cell info" });
  const collision = info.getByLabel("Cell collision");
  await expect(page.getByLabel("Blockout canvas", { exact: true })).toHaveCSS(
    "image-rendering",
    "pixelated",
  );
  const mask = page.locator(".scene-collision-layer canvas");
  const plane = page.locator(".blockout-plane");
  const writes = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") writes.push(request.url());
  });
  for (const [width, height] of [
    [1024, 768],
    [1280, 800],
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await button(page, "Fit scene").click();
    const fit = await plane.boundingBox();
    await hover(page, 2, 6);
    await expect(collision).toHaveText("Open");
    await expect(caption).toHaveCount(0);
    await toggleCollisionOverlay(page);
    await expect(mask).toBeVisible();
    await hover(page, 2, 6);
    await expect(caption).toHaveText("Tile 2, 6 · Open · overrides Solid ground");
    expect(await caption.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    expect(await plane.boundingBox()).toEqual(fit);
    await page.mouse.move(fit.x + fit.width + 1, fit.y + fit.height / 2);
    await info.locator("summary").hover();
    await expect(info.locator(".scene-coordinates")).toHaveText("Tile 2, 6");
    await expect(collision).toHaveAccessibleDescription(/Override · Force open/);
    await expect(info).toContainText("Open · by override");
    await page.mouse.move(1, 1);
    await expect(info.locator(".scene-coordinates")).toHaveText("Tile -");
    await hover(page, 3, 6);
    await expect(caption).toHaveText("Tile 3, 6 · Blocked · overrides open terrain");
    await hover(page, 4, 6);
    await expect(caption).toHaveText("Tile 4, 6 · Landing only · from above");
    await hover(page, 6, 6);
    await expect(collision).toHaveAccessibleDescription(
      "Tile 6, 6 · Open · Terrain · Climb region",
    );
    await toggleCollisionOverlay(page);
    await expect(mask).toHaveCount(0);
    expect(await plane.boundingBox()).toEqual(fit);
  }
  await chooseEditingMode(page, "Artwork");
  await toggleCollisionOverlay(page);
  await expect(page.getByLabel("Artwork canvas", { exact: true })).toHaveCSS(
    "image-rendering",
    "pixelated",
  );
  // Sample only opacity. A square rim, ring, cross and landing stripe have
  // different geometry even on a monochrome display.
  for (const size of [7, 1]) {
    if (size === 1) for (let i = 0; i < 6; i++) await button(page, "Zoom out").click();
    await expect(plane).toHaveCSS("width", 160 * size + "px");
    const marks = await mask.evaluate((node, z) => {
      const ctx = node.getContext("2d");
      return [1, 2, 3, 4].map((x) => {
        const opaque = (dx, dy) =>
          ctx.getImageData((8 * x + dx) * z, (48 + dy) * z, 1, 1).data[3] > 180;
        // Compare a top corner, the center, and each mark's bottom edge.
        return [opaque(1, 1), opaque(4, 4), opaque(4, z === 1 ? 6 : 7), opaque(4, 6)];
      });
    }, size);
    expect(marks).toEqual([
      [true, false, true, size === 1],
      [false, false, size === 1, true],
      [false, true, false, false],
      [true, false, false, false],
    ]);
    await hover(page, 5, 6);
    await expect(caption).toHaveText("Tile 5, 6 · Open · overrides One-way platform");
  }
  await expect(historyButton(page, "Undo")).toBeDisabled();
  await expect(historyButton(page, "Redo")).toBeDisabled();
  expect(writes).toEqual([]);
  expect(await snapshot(page)).toEqual(before);
});

test("diagnoses a wall, crosses its draft opening with a wide player and compares the saved MCP grid @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, (project) => {
    project.settings = { footprint: { x: 0, y: 0, width: 12, height: 8 } };
    const [room] = project.scenes;
    room.actors[0].footprint = { x: -9, y: 0, width: 8, height: 4 };
    room.blockout = {
      profile: "top-down",
      terrain: [region("blocked", 4, 8)],
      collisionOverrides: [region("blocked", 6, 8)],
      elements: [{ ...region("player-spawn", 1, 8), id: "start" }],
    };
  });
  const original = await snapshot(page);
  const open = button(page, "Open scene");
  await open.click();
  await openCellInfo(page);
  await toggleCollisionOverlay(page);
  const caption = page.locator(".scene-collision-context");
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const collision = page.getByLabel("Cell collision");
  await hover(page, 8, 8);
  await expect(caption).toHaveText("Tile 8, 8 · Blocked · actor footprint");
  await expect(collision).toHaveAccessibleDescription(/Actor · Courier/);
  const play = button(page, "Play scene");
  const player = page.getByRole("dialog").getByRole("img", { name: "Player" });
  await page.clock.install();
  async function walkTo(x) {
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await play.press("Enter");
    await expect(page.getByRole("region", { name: "Playtest view" })).toBeFocused();
    await page.keyboard.down("ArrowRight");
    await page.clock.runFor(800);
    await page.keyboard.up("ArrowRight");
    await expect(player).toHaveCSS("--player-x", String(x));
    await page.keyboard.press("Escape");
    await expect(play).toBeFocused();
    await page.clock.resume();
  }
  await hover(page, 4, 8);
  await expect(caption).toHaveText("Tile 4, 8 · Blocked · Solid ground");
  await walkTo(4 * 8 - 12);
  await chooseCollisionBrush(page, "Force open");
  for (let i = 0; i < 8; i++) await canvas.press("ArrowDown");
  for (let i = 0; i < 4; i++) await canvas.press("ArrowRight");
  await expect(caption).toHaveText("Tile 4, 8 · Blocked · Solid ground");
  await expect(caption).toHaveAttribute("aria-live", "polite");
  await canvas.press("Enter");
  const opened = "Tile 4, 8 · Open · overrides Solid ground";
  await expect(caption).toHaveText(opened);
  await canvas.press("Control+z");
  await expect(collision).toHaveText("Blocked");
  await canvas.press("Control+Shift+z");
  await expect(caption).toHaveText(opened);
  await expect(canvas).toBeFocused();
  await walkTo(6 * 8 - 12);
  const right = [{ direction: "right", ticks: 60 }];
  await compareSaved(workspace, original.revision, 8, "....#.#.#...........", right, { x: 20 });
  await button(page, "Save blockout").press("Enter");
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const saved = await snapshot(page);
  await reopenWorld(page);
  await open.click();
  await openCellInfo(page);
  await hover(page, 4, 8);
  await expect(collision).toHaveText("Open");
  await compareSaved(workspace, saved.revision, 8, "......#.#...........", right, { x: 36 });
});

test("passes up through a platform and lands on its top in Play and MCP @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, platformer);
  await button(page, "Open scene").click();
  await openCellInfo(page);
  await hover(page, 4, 6);
  await expect(page.getByLabel("Cell collision")).toHaveText("Landing only");
  const { revision } = await snapshot(page);
  await compareSaved(
    workspace,
    revision,
    6,
    ".#.#=..############.",
    [{ jump: true, ticks: 1 }, { ticks: 59 }],
    { x: 32, y: 40 },
  );
  await page.clock.install();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  await button(page, "Play scene").press("Enter");
  const player = page.getByRole("dialog").getByRole("img", { name: "Player" });
  await expect(player).toHaveCSS("--player-y", "56");
  await page.keyboard.down("Space");
  await page.clock.runFor(200);
  await page.keyboard.up("Space");
  expect(
    await player.evaluate((node) => Number(node.style.getPropertyValue("--player-y"))),
  ).toBeLessThan(40);
  await page.clock.runFor(800);
  await expect(player).toHaveCSS("--player-y", "40");
});

test("undoing a focused Cell info marker releases pointer inspection @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = { profile: "top-down", terrain: [], elements: [] };
  });
  await button(page, "Open scene").press("Enter");
  await button(page, "Add marker or guide").press("Enter");
  await placeMarkerArea(page, 0, 0);
  await button(page, "Add to blockout").click();
  await openCellInfo(page);
  await toggleCollisionOverlay(page);
  const info = page.getByRole("region", { name: "Cell info" });
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  await canvas.press("ArrowRight");
  await canvas.press("ArrowLeft");
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile 0, 0");
  const edit = info.getByRole("button", { name: /^Edit / });
  await edit.focus();
  await expect(edit).toBeFocused();
  await page.keyboard.press("Control+z");
  await expect(edit).toHaveCount(0);
  await expect(info.locator("summary")).toBeFocused();
  await hover(page, 5, 2);
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile 5, 2");
  await expect(info.locator("summary")).toBeFocused();
  await expect(page.locator(".scene-collision-context")).toContainText("Tile 5, 2");
  await page.keyboard.press("Control+Shift+z");
  await hover(page, 0, 0);
  await expect(edit).toBeVisible();
  await expect(historyButton(page, "Undo")).toBeEnabled();
});

test("the inspector edge carries the readout without exposing another tile’s actions @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    const courier = { ...room.actors[0], x: 8, y: 0 };
    room.actors = [courier, { ...courier, id: "porter", name: "Porter", x: 40, y: 16 }];
  });
  await button(page, "Open scene").click();
  await openCellInfo(page);
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const info = page.getByRole("region", { name: "Cell info" });
  const coords = info.locator(".scene-coordinates");
  const edit = info.getByRole("button", { name: "Edit Courier" });
  await canvas.press("ArrowRight");
  await expect(edit).toBeVisible();
  await edit.focus();
  await expect(edit).toBeFocused();
  await hover(page, 5, 2);
  await expect(edit).toBeFocused();
  await expect(coords).toHaveText("Tile 1, 0");
  const dialog = page.getByRole("dialog", { name: "Move actor" });
  await edit.press("Enter");
  await expect(dialog).toBeVisible();
  await dialog.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(edit).toBeFocused();
  await expect(coords).toHaveText("Tile 1, 0");
  await hover(page, 5, 2);
  await edit.press("Shift+Tab");
  await expect(info.locator("summary")).toBeFocused();
  await expect(coords).toHaveText("Tile 5, 2");
  await expect(edit).toHaveCount(0);
  await page.mouse.move(1, 1);
  await expect(edit).toBeVisible();
  await hover(page, 5, 2);
  await info.locator("summary").hover();
  await expect(coords).toHaveText("Tile 5, 2");
  await expect(info.getByText("Porter", { exact: true })).toBeVisible();
  await expect(edit).toHaveCount(0);
  await page.mouse.move(1, 1);
  await expect(edit).toBeVisible();
  await hover(page, 5, 2);
  const edge = await page.locator(".scene-inspector").boundingBox();
  const heading = await info.locator("summary").boundingBox();
  const y = heading.y + heading.height / 2;
  await page.mouse.move(edge.x - 4, y);
  await page.mouse.move(edge.x, y);
  await page.mouse.move(heading.x + 4, y);
  await expect(coords).toHaveText("Tile 5, 2");
  await expect(edit).toHaveCount(0);
  await canvas.press("ArrowDown");
  await expect(coords).toHaveText("Tile 1, 1");
  await expect(edit).toBeVisible();
  await edit.click();
  await expect(dialog).toBeVisible();
  await dialog.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(edit).toBeFocused();
  await expect(coords).toHaveText("Tile 1, 1");
  await expect(historyButton(page, "Undo")).toBeDisabled();
});

test("force open preserves platformer climbing @platform-parity", async ({ page, workspace }) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = {
      profile: "platformer",
      terrain: [{ ...region("climb", 2, 2), height: 3 }, region("blocked", 0, 5, 20)],
      collisionOverrides: [region("open", 2, 4)],
      elements: [{ ...region("player-spawn", 2, 4), id: "start" }],
    };
  });
  await button(page, "Open scene").click();
  await openCellInfo(page);
  await toggleCollisionOverlay(page);
  await hover(page, 2, 4);
  await expect(page.getByLabel("Cell collision")).toHaveText("Open");
  await expect(page.locator(".scene-collision-context")).toHaveText("Tile 2, 4 · Open · climbable");
  await compareSaved(
    workspace,
    (await snapshot(page)).revision,
    4,
    "....................",
    [{ direction: "up", ticks: 8 }],
    { y: 24 },
  );
});

test("a moving or pasted wall previews the same terrain and collision @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = { profile: "top-down", terrain: [region("blocked", 2, 2)] };
  });
  await button(page, "Open scene").click();
  await openCellInfo(page);
  await toggleCollisionOverlay(page);
  await button(page, "Select / move").click();
  const info = page.getByRole("region", { name: "Cell info" });
  const collision = page.getByLabel("Cell collision");
  const canvas = page.getByLabel("Blockout canvas", { exact: true });
  const mask = () => maskAt(page, [2, 4, 6], 2);
  await hover(page, 2, 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.down();
  await hover(page, 4, 2);
  await expect(info.locator(".scene-coordinates")).toHaveText("Tile 4, 2");
  await expect(info.getByText("Solid ground", { exact: true })).toBeVisible();
  await expect(collision).toHaveText("Blocked");
  expect(await mask()).toEqual([false, true, false]);
  await page.mouse.up();
  await expect(collision).toHaveText("Blocked");
  await canvas.press("Control+c");
  await canvas.press("Control+v");
  await hover(page, 6, 2);
  await expect(info.getByText("Solid ground", { exact: true })).toBeVisible();
  await expect(collision).toHaveText("Blocked");
  expect(await mask()).toEqual([false, true, true]);
  await canvas.press("Escape");
  await hover(page, 6, 2);
  await expect(collision).toHaveText("Open");
  expect(await mask()).toEqual([false, true, false]);
});

test("a sprite footprint follows move, paste and erase previews even before release @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = { profile: "top-down", terrain: [] };
    Object.assign(room.actors[0], {
      x: 16,
      y: 16,
      width: 8,
      height: 8,
      footprint: { x: 0, y: 0, width: 8, height: 8 },
    });
  });
  await button(page, "Open scene").click();
  await chooseEditingMode(page, "Sprites");
  await openCellInfo(page);
  await toggleCollisionOverlay(page);
  await button(page, "Select / move").click();
  const info = page.getByRole("region", { name: "Cell info" });
  const caption = page.locator(".scene-collision-context");
  const collision = info.getByLabel("Cell collision");
  const actor = info.getByText("Courier", { exact: true });
  const mask = () => maskAt(page, [2, 5], 2);
  await hover(page, 2, 2);
  await expect(caption).toHaveText("Tile 2, 2 · Blocked · actor footprint");
  expect(await mask()).toEqual([true, false]);
  await page.mouse.down();
  await hover(page, 5, 2);
  await expect(caption).toHaveText("Tile 5, 2 · Blocked · actor footprint");
  await expect(collision).toHaveAccessibleDescription(/Actor · Courier/);
  await expect(actor).toBeVisible();
  expect(await mask()).toEqual([false, true]);
  await page.mouse.up();
  await expect(caption).toHaveText("Tile 5, 2 · Blocked · actor footprint");
  const canvas = page.getByLabel("Sprite canvas", { exact: true });
  await canvas.press("Control+c");
  await canvas.press("Control+v");
  await hover(page, 2, 2);
  await expect(page.locator(".scene-sprite-candidate")).toHaveCount(1);
  await expect(caption).toHaveText("Tile 2, 2 · Blocked · actor footprint");
  expect(await mask()).toEqual([true, true]);
  await canvas.press("Escape");
  await hover(page, 2, 2);
  await expect(caption).toHaveText("Tile 2, 2 · Open");
  expect(await mask()).toEqual([false, true]);
  await button(page, "Eraser").click();
  await hover(page, 5, 2);
  await page.mouse.down();
  await expect(caption).toHaveText("Tile 5, 2 · Open");
  await expect(collision).toHaveText("Open");
  await expect(actor).toHaveCount(0);
  await expect(info.getByRole("button", { name: "Edit Courier" })).toHaveCount(0);
  expect(await mask()).toEqual([false, false]);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await hover(page, 5, 2);
  await expect(caption).toHaveText("Tile 5, 2 · Blocked · actor footprint");
  expect(await mask()).toEqual([false, true]);
  await historyButton(page, "Undo").click();
  await chooseEditingMode(page, "Blockout");
  await setSceneReference(page, "Actors", false);
  await toggleCollisionOverlay(page);
  await hover(page, 2, 2);
  await expect(caption).toHaveText("Tile 2, 2 · Blocked · actor footprint");
  expect(await mask()).toEqual([true, false]);
});

test("the collision caption leaves room for the Artwork brush target at 1024 × 768 @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.tileLayers = [{ id: "artwork", name: "Artwork", tiles: [] }];
    room.blockout = {
      profile: "platformer",
      terrain: [region("one-way", 15, 6)],
      collisionOverrides: [region("open", 15, 6)],
    };
  });
  await button(page, "Open scene").click();
  await chooseEditingMode(page, "Artwork");
  const tool = page.locator(".scene-tool-context");
  const caption = page.locator(".scene-collision-context");
  const view = page.locator(".scene-viewbar");
  await expect(tool).toHaveText("Choose a tile to paint on Artwork");
  const fit = await view.boundingBox();
  await toggleCollisionOverlay(page);
  await hover(page, 15, 6);
  await expect(caption).toHaveText("Tile 15, 6 · Open · overrides One-way platform");
  for (const label of [tool, caption]) {
    await expect(label).toBeInViewport({ ratio: 1 });
    expect(
      await label.evaluate(
        (e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight,
      ),
    ).toBe(true);
  }
  expect(await view.boundingBox()).toEqual(fit);
});

test("sprite previews reuse full-room collision indexes and preserve unchanged masks @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    delete room.art;
    room.width = room.height = 1024;
    room.blockout = {
      profile: "top-down",
      terrain: [],
      collisionOverrides: [region("open", 10, 2)],
    };
    const courier = { ...room.actors[0], x: 16, y: 16, width: 8, height: 8 };
    room.actors = [
      courier,
      {
        ...courier,
        id: "porter",
        name: "Porter",
        x: 64,
        footprint: { x: 0, y: 0, width: 8, height: 8 },
      },
    ];
  });
  await button(page, "Open scene").click();
  await chooseEditingMode(page, "Sprites");
  await openCellInfo(page);
  await button(page, "Select / move").click();
  const canvas = page.getByLabel("Sprite canvas", { exact: true });
  const collision = page.getByLabel("Cell collision");
  const move = async (x) => {
    const tile = await tilePoint(page, x, 2, 1024);
    await page.mouse.move(tile.x, tile.y);
  };
  await move(2);
  await expect(page.locator(".scene-coordinates")).toHaveText("Tile 2, 2");
  // Count just the three room-sized collision buffers. Camera and document remain fixed during each sample.
  const work = await page.evaluateHandle(() => {
    const counts = { bytes: 0, clears: 0 };
    for (const name of ["Uint8Array", "Uint32Array"]) {
      window[name] = new Proxy(window[name], {
        construct(type, args) {
          const array = Reflect.construct(type, args);
          if (args[0] === 1024 * 1024) counts.bytes += array.byteLength;
          return array;
        },
      });
    }
    return counts;
  });
  const resetCounts = () =>
    work.evaluate((counts) => {
      counts.bytes = 0;
      counts.clears = 0;
    });
  await page.mouse.down();
  await move(3);
  await move(4);
  await expect(page.locator(".scene-coordinates")).toHaveText("Tile 4, 2");
  await expect(collision).toHaveText("Open");
  expect(await work.jsonValue()).toEqual({ bytes: 0, clears: 0 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await toggleCollisionOverlay(page);
  await move(2);
  await page.locator(".scene-collision-layer canvas").evaluate((node, counts) => {
    counts.bytes = 0;
    const ctx = node.getContext("2d");
    const clear = ctx.clearRect.bind(ctx);
    ctx.clearRect = (...args) => {
      counts.clears++;
      clear(...args);
    };
  }, work);
  await page.mouse.down();
  await move(3);
  await move(4);
  await expect(page.locator(".scene-coordinates")).toHaveText("Tile 4, 2");
  expect(await work.jsonValue()).toEqual({ bytes: 0, clears: 0 });
  await page.mouse.up();
  await canvas.press("Control+c");
  await canvas.press("Control+v");
  await move(5);
  await expect(page.locator(".scene-sprite-candidate")).toHaveCount(1);
  await resetCounts();
  await move(6);
  await move(7);
  await expect(page.locator(".scene-coordinates")).toHaveText("Tile 7, 2");
  expect(await work.jsonValue()).toEqual({ bytes: 0, clears: 0 });
  await canvas.press("Escape");
  await move(8);
  await page.mouse.down();
  await resetCounts();
  await move(9);
  await expect(collision).toHaveAccessibleDescription(/Actor · Porter/);
  await move(10);
  await expect(collision).toHaveText("Open");
  await expect(collision).toHaveAccessibleDescription(
    /Override · Force open Underlying · Actor · Porter/,
  );
  expect((await work.jsonValue()).bytes).toBe(0);
  expect((await work.jsonValue()).clears).toBeGreaterThan(0);
  await page.mouse.up();
  await canvas.press("Control+c");
  await canvas.press("Control+v");
  await move(11);
  await resetCounts();
  await move(12);
  await expect(collision).toHaveAccessibleDescription(/Actor · Porter/);
  expect((await work.jsonValue()).bytes).toBe(0);
  expect((await work.jsonValue()).clears).toBeGreaterThan(0);
});
