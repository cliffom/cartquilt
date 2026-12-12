import { stageSpriteAt } from "./helpers/sprites.mjs";
import {
  chooseCollisionBrush,
  chooseEditingMode,
  editingMode,
  openCellInfo,
  sceneCommands,
  switchScene,
  toggleCollisionOverlay,
} from "./helpers/scene-controls.mjs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import { artworkTile } from "./helpers/artwork-layers.mjs";
import { placeMarkerArea, stroke, tilePoint } from "./helpers/canvas.mjs";
import { save } from "./helpers/dialogs.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import {
  expectGbcControlsToFit,
  expectPlaytestToFit,
  mockStandardGamepad,
  playtestPosition,
  playtestPositionsAcrossFrames,
} from "./helpers/playtest.mjs";
import { snapshot } from "./helpers/project.mjs";
import { projectSprite } from "./helpers/sprites.mjs";

test("plays an unsaved Sluice Walk wall, returns to the same editing context, and undoes it", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(
    page,
    workspace,
    ({ scenes: [scene] }) => {
      scene.tileLayers = [
        {
          id: "ground",
          name: "Ground",
          tiles: [{ tile: "floor", x: 1, y: 7, width: 3, height: 3 }],
        },
      ];
      scene.actors = [
        {
          id: "crate",
          name: "Crate",
          sprite: "starter:courier",
          x: 40,
          y: 64,
          width: 8,
          height: 8,
          footprint: { x: 0, y: 0, width: 8, height: 8 },
        },
      ];
    },
    "lockkeepers-crossing",
  );
  const before = await snapshot(page);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await openCellInfo(page);
  const editorURL = page.url();
  const play = sceneCommands(page).getByRole("button", { name: "Play scene", exact: true });
  const dialog = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  const player = dialog.getByRole("img", { name: "Player" });
  const view = page.locator(".blockout-viewport");
  const playView = dialog.getByRole("region", { name: "Playtest view" });
  const zoom = page.getByRole("group", { name: "Scene view controls" }).locator(".zoom-level");
  const camera = () => view.evaluate((node) => [node.scrollLeft, node.scrollTop]);
  const collision = page.getByLabel("Cell collision");
  const undo = sceneCommands(page).getByRole("button", { name: "Undo", exact: true });
  const pause = dialog.getByRole("button", { name: "Start (Pause)", exact: true });
  const resume = dialog.getByRole("button", { name: "Start (Resume)", exact: true });
  const restart = dialog.getByRole("button", { name: "Restart", exact: true });
  const exit = dialog.getByRole("button", { name: "Close playtest", exact: true });
  const inspect = async (x, y) => {
    const point = await tilePoint(page, x, y);
    await page.mouse.move(point.x, point.y);
    return point;
  };
  const moveRightTo = async (x, key) => {
    await page.keyboard.down(key);
    await expect(player).toHaveCSS("--player-x", String(x));
    // Wait for more simulation frames at the edge.
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          let frames = 6;
          function next() {
            if (--frames === 0) resolve();
            else requestAnimationFrame(next);
          }
          requestAnimationFrame(next);
        }),
    );
    await page.keyboard.up(key);
    await expect(player).toHaveCSS("--player-x", String(x));
  };

  await toggleCollisionOverlay(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const viewportBounds = await view.boundingBox();
  const panStart = { x: viewportBounds.x + 200, y: viewportBounds.y + 200 };
  await page.mouse.move(panStart.x, panStart.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(panStart.x - 45, panStart.y - 64, { steps: 3 });
  await page.mouse.up({ button: "middle" });
  const cameraBefore = await camera();
  expect(cameraBefore[0]).toBeGreaterThan(0);
  expect(cameraBefore[1]).toBeGreaterThan(0);
  const scale = await zoom.textContent();
  await stroke(page, 4, 7, 4, 9);
  await page.mouse.up();
  await inspect(4, 8);
  await expect(page.locator(".scene-cell-info .scene-coordinates")).toHaveText("Tile 4, 8");
  await expect(collision).toHaveText("Blocked");
  await expect(undo).toBeEnabled();

  await play.press("Enter");
  await expect(playView).toBeFocused();
  await expect(player).toHaveCSS("--player-x", "16");
  await expect(player).toHaveCSS("--player-y", "64");
  await expect(dialog.locator('[data-tile="floor"]')).toHaveCSS("image-rendering", "pixelated");
  await expect(dialog.locator('[data-actor="crate"]')).toHaveCSS("image-rendering", "pixelated");
  await moveRightTo(24, "ArrowRight");
  await pause.press("Enter");
  await expect(resume).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(player).toHaveCSS("--player-y", "64");
  await resume.press("Enter");
  await page.keyboard.press("s");
  await expect
    .poll(() => player.evaluate((element) => Number(element.style.getPropertyValue("--player-y"))))
    .toBeGreaterThan(64);
  await restart.press("Enter");
  await expect(playView).toBeFocused();
  await expect(player).toHaveCSS("--player-x", "16");
  await expect(player).toHaveCSS("--player-y", "64");
  await moveRightTo(24, "d");
  expect(await snapshot(page)).toEqual(before);

  await exit.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(play).toBeFocused();
  await expect(page).toHaveURL(editorURL);
  await expect(editingMode(page)).toHaveAccessibleName("Blockout");
  await expect(zoom).toHaveText(scale);
  expect(await camera()).toEqual(cameraBefore);
  await expect(page.getByRole("button", { name: "Brush", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Solid ground", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Control+z");
  await expect(undo).toBeDisabled();
  for (const y of [7, 8, 9]) {
    await inspect(4, y);
    await expect(page.locator(".scene-cell-info .scene-coordinates")).toHaveText(`Tile 4, ${y}`);
    await expect(collision).toHaveText("Open");
  }

  await sceneCommands(page).getByRole("button", { name: "Redo", exact: true }).click();
  await chooseCollisionBrush(page, "Force open");
  const point = await inspect(4, 8);
  await page.mouse.click(point.x, point.y);
  await expect(
    page.getByRole("region", { name: "Cell info" }).getByText("Force open", { exact: true }),
  ).toBeVisible();
  await inspect(5, 8);
  await expect(collision).toHaveText("Blocked");
  await expect(collision).toHaveAttribute("title", /Actor · Crate$/);

  await chooseEditingMode(page, "Artwork");
  await artworkTile(page, "rug").click();
  const rug = await tilePoint(page, 2, 10);
  await page.mouse.click(rug.x, rug.y);
  await expect(page.getByTitle(/unsaved .*Artwork/)).toBeVisible();
  await play.press("Enter");
  await expect(dialog.locator('[data-tile="rug"]')).toBeVisible();
  await moveRightTo(32, "ArrowRight");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(play).toBeFocused();
  await expect(editingMode(page)).toHaveAccessibleName("Artwork");

  await chooseEditingMode(page, "Sprites");
  await projectSprite(page, "starter:courier").click();
  const staged = await tilePoint(page, 3, 8);
  await stageSpriteAt(page, staged);
  const savePlacement = sceneCommands(page).getByRole("button", { name: "Save placement" });
  await expect(savePlacement).toBeEnabled();
  await play.click();
  await expect(dialog.locator("[data-actor]")).toHaveCount(1);
  await moveRightTo(32, "ArrowRight");
  await exit.click();
  await expect(play).toBeFocused();
  await expect(savePlacement).toBeEnabled();
  await expect(
    page.getByRole("img", { name: "Sprite preview at (24, 64) px", exact: true }),
  ).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
});

test.describe("touch playtest", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("plays and returns from Sluice Walk at the minimum Scene size", async ({
    page,
    workspace,
  }) => {
    await mockStandardGamepad(page);
    await openWorld(page, workspace, undefined, "lockkeepers-crossing");
    const before = await snapshot(page);
    await page.getByRole("button", { name: "Open scene", exact: true }).tap();
    const play = sceneCommands(page).getByRole("button", { name: "Play scene", exact: true });
    const dialog = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
    const player = dialog.getByRole("img", { name: "Player" });
    const exit = dialog.getByRole("button", { name: "Close playtest", exact: true });
    const point = await tilePoint(page, 4, 8);
    await page.touchscreen.tap(point.x, point.y);
    await play.tap();
    await expect(player).toHaveCSS("--player-x", "16");
    await expectGbcControlsToFit(dialog, false);
    const controls = dialog.getByRole("button", { name: "Keyboard shortcuts", exact: true });
    await controls.tap();
    const help = dialog.getByRole("region", { name: "Keyboard shortcuts" });
    await expect(help.locator("dd").first().locator("kbd")).toHaveText([
      "↑",
      "↓",
      "←",
      "→",
      "W",
      "S",
      "A",
      "D",
    ]);
    await expect(help.getByText("Jump", { exact: true })).toHaveCount(0);
    await help.getByText("Move", { exact: true }).tap();
    await expect(help).toBeHidden();
    await controls.tap();
    await exit.tap();
    await expect(help).toBeHidden();
    await expect(dialog).toBeVisible();
    await controls.tap();
    await page.touchscreen.tap(2, 2);
    await expect(help).toBeHidden();
    await expect(controls).toBeFocused();
    const move = await dialog.getByRole("button", { name: "Move right" }).boundingBox();
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: move.x + move.width / 2, y: move.y + move.height / 2 }],
    });
    await expect(player).toHaveCSS("--player-x", "24");
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await client.detach();
    await dialog.getByRole("button", { name: "Start (Pause)", exact: true }).tap();
    await expect(dialog.getByRole("button", { name: "Start (Resume)", exact: true })).toBeVisible();
    const restart = dialog.getByRole("button", { name: "Restart", exact: true });
    for (const [direction, axis, sign, origin] of [
      ["left", "x", -1, 16],
      ["right", "x", 1, 16],
      ["up", "y", -1, 64],
      ["down", "y", 1, 64],
    ]) {
      await restart.tap();
      await dialog.getByRole("button", { name: `Move ${direction}`, exact: true }).tap();
      await expect
        .poll(async () => sign * ((await playtestPosition(player, axis)) - origin))
        .toBeGreaterThan(0);
      const perpendicular = axis === "x" ? "y" : "x";
      await expect(player).toHaveCSS(`--player-${perpendicular}`, axis === "x" ? "64" : "16");
      expect(await playtestPositionsAcrossFrames(player, axis)).toHaveLength(1);
    }
    await exit.tap();
    await expect(dialog).toBeHidden();
    await expect(play).toBeFocused();
    await sceneCommands(page).getByRole("button", { name: "Undo", exact: true }).tap();
    await expect(
      sceneCommands(page).getByRole("button", { name: "Redo", exact: true }),
    ).toBeEnabled();
    expect(await snapshot(page)).toEqual(before);
  });
});

test("offers Blockout recovery when a top-down scene lacks a spawn", async ({
  page,
  workspace,
}) => {
  await openWorld(
    page,
    workspace,
    ({ scenes: [scene] }) => {
      scene.blockout.elements = [];
    },
    "lockkeepers-crossing",
  );
  const before = await snapshot(page);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  const play = sceneCommands(page).getByRole("button", { name: "Play scene", exact: true });
  await play.click();
  const dialog = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  await expect(dialog.getByRole("alert")).toHaveText(
    "To play, add a Player spawn on an open tile.",
  );
  await expect(
    dialog.getByRole("button", { name: "Place player spawn", exact: true }),
  ).toBeFocused();
  await dialog.getByRole("button", { name: "Open Blockout", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(play).toBeFocused();
  await expect(editingMode(page)).toHaveAccessibleName("Blockout");
  const markers = page.getByRole("region", { name: "Markers and guides" });
  await markers.getByRole("button", { name: "Add marker or guide" }).click();
  const marker = page.getByRole("dialog", { name: "Add marker or guide" });
  await placeMarkerArea(page, 2, 8);
  await expect(marker.getByLabel("Marker or guide type")).toHaveValue("player-spawn");
  await marker.getByRole("button", { name: "Add to blockout" }).click();
  await play.click();
  await expect(dialog.getByRole("img", { name: "Player", exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
});

test("walks through Sluice Walk Exit B and arrives at Pump House Entrance A", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const sidebar = page.locator(".world-sidebar");
  const select = (name) => sidebar.getByRole("button", { name, exact: true }).click();
  const addEntrance = page.getByRole("dialog", { name: "Add entrance", exact: true });

  await sidebar.getByRole("button", { name: "New scene", exact: true }).click();
  const create = page.getByRole("dialog", { name: "New scene", exact: true });
  await create.getByLabel("Scene name").fill("Pump House");
  await create.getByLabel("Width (tiles)").fill("16");
  await create.getByLabel("Height (tiles)").fill("12");
  await save(create);
  for (const [name, x, y] of [
    ["Spare entrance", "2", "2"],
    ["Entrance A", "4", "5"],
  ]) {
    await button("Add entrance").click();
    await addEntrance.getByLabel("Name", { exact: true }).fill(name);
    await addEntrance.getByLabel("X (tiles)").fill(x);
    await addEntrance.getByLabel("Y (tiles)").fill(y);
    await save(addEntrance, "Add entrance");
  }
  await select("Sluice Walk");
  await button("Add exit").click();
  const addExit = page.getByRole("dialog", { name: "Add exit", exact: true });
  await addExit.getByLabel("Name", { exact: true }).fill("Exit B");
  await addExit.getByLabel("X (tiles)").fill("5");
  await addExit.getByLabel("Y (tiles)").fill("8");
  await addExit
    .getByLabel("Destination entrance")
    .selectOption({ label: "Pump House · Entrance A" });
  await save(addExit, "Create exit");
  const before = await snapshot(page);
  const pump = before.project.scenes.find(({ name }) => name === "Pump House");

  await select("Pump House");
  await button("Open scene").click();
  const entranceTile = await tilePoint(page, 4, 5, pump.width);
  await page.mouse.click(entranceTile.x, entranceTile.y);
  await expect(button("Save blockout")).toBeEnabled();
  await switchScene(page, "Sluice Walk");
  await expect(sceneCommands(page).getByRole("heading", { name: "Sluice Walk" })).toBeVisible();
  const editorURL = page.url();
  const play = sceneCommands(page).getByRole("button", { name: "Play scene", exact: true });
  const sluice = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  const pumpHouse = page.getByRole("dialog", { name: "Playtest Pump House" });
  const returnToEditor = () => button("Close playtest").click();
  await play.click();
  await expect(sluice.locator(".scene-marker-exit")).toHaveCount(1);
  await page.keyboard.down("ArrowRight");
  await expect(sluice.getByRole("status")).toHaveText(
    "Cannot enter Pump House. Entrance A is on a blocked tile.",
  );
  await page.keyboard.up("ArrowRight");
  await returnToEditor();
  expect(await snapshot(page)).toEqual(before);

  await switchScene(page, "Pump House");
  await sceneCommands(page).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(button("Save blockout")).toBeDisabled();
  await switchScene(page, "Sluice Walk");
  await play.press("Enter");

  const arrive = async () => {
    await page.keyboard.down("ArrowRight");
    await expect(pumpHouse.getByRole("status")).toHaveText("Exit B → Pump House · Entrance A");
    const player = pumpHouse.getByRole("img", { name: "Player" });
    await expect(player).toHaveCSS("--player-x", "32");
    await expect(player).toHaveCSS("--player-y", "40");
    await expect(pumpHouse.locator(".scene-playtest-room")).toHaveCSS("width", "256px");
    await expect(pumpHouse.locator(".scene-marker-entrance")).toHaveCount(2);
    await expect(pumpHouse.locator(".scene-marker-exit")).toHaveCount(0);
    await expect(pumpHouse.getByRole("region", { name: "Playtest view" })).toBeFocused();
    await page.keyboard.up("ArrowRight");
  };
  await arrive();
  await page.keyboard.press("ArrowDown");
  await expect
    .poll(() =>
      pumpHouse
        .getByRole("img", { name: "Player" })
        .evaluate((node) => Number(node.style.getPropertyValue("--player-y"))),
    )
    .toBeGreaterThan(40);
  await pumpHouse.getByRole("button", { name: "Restart" }).click();
  await expect(sluice.getByRole("img", { name: "Player" })).toHaveCSS("--player-x", "16");
  await expect(sluice.getByRole("img", { name: "Player" })).toHaveCSS("--player-y", "64");
  await expect(sluice.getByRole("status")).toBeEmpty();
  await arrive();
  await returnToEditor();
  await expect(pumpHouse).toBeHidden();
  await expect(play).toBeFocused();
  await expect(page).toHaveURL(editorURL);
  await expect(editingMode(page)).toHaveAccessibleName("Blockout");
  expect(await snapshot(page)).toEqual(before);
});

test("opens Playtest info without moving the screen or centered gamepad", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await mockStandardGamepad(page);
  const source =
    "Sluice Walk on the East Towpath from the Old Lockkeeper’s Crossing to the Upper Canal";
  const destination = "Pump House Maintenance Chamber";
  const exit = "East Towpath Exit to the Pump House";
  const entrance = "West Gallery Maintenance Entrance";
  const message = `${exit} → ${destination} · ${entrance}`;
  await openWorld(
    page,
    workspace,
    ({ scenes }) => {
      scenes[0].name = source;
      scenes[0].exits = [
        {
          id: "exit-b",
          name: exit,
          x: 5,
          y: 8,
          width: 1,
          height: 1,
          destination: { sceneId: "pump-house", entranceId: "entrance-a" },
        },
      ];
      scenes.push({
        id: "pump-house",
        name: destination,
        width: 20,
        height: 18,
        world: { x: 30, y: -98 },
        art: "",
        actors: [],
        entrances: [{ id: "entrance-a", name: entrance, x: 2, y: 16 }],
      });
    },
    "lockkeepers-crossing",
  );
  const { revision } = await snapshot(page);
  const binary = fileURLToPath(new URL("../../.local/cartquilt-e2e.exe", import.meta.url));
  await withMCP(binary, workspace.folder, ["-mcp"], async (call) => {
    const result = await call("playtest", {
      path: join(workspace.folder, "lockkeepers-crossing"),
      baseRevision: revision,
      inputs: [{ direction: "right", ticks: 20 }],
    });
    expect(result.events).toEqual([
      {
        kind: "arrival",
        tick: 20,
        message,
        sourceName: source,
        exitName: exit,
        entranceName: entrance,
      },
    ]);
  });
  const play = page.getByRole("button", { name: "Play World", exact: true });
  const initial = page.getByRole("dialog", { name: `Playtest ${source}` });
  const dialog = page.getByRole("dialog", { name: `Playtest ${destination}` });
  const info = page.getByRole("dialog", { name: "Playtest info" });
  const exitName = info.getByText(exit, { exact: true });
  const entranceName = info.getByText(entrance, { exact: true });
  const view = dialog.getByRole("region", { name: "Playtest view" });
  const player = dialog.getByRole("img", { name: "Player" });
  const playtest = page.locator("dialog.scene-playtest");
  const layout = () =>
    Promise.all(
      [
        playtest,
        ...[
          ".scene-playtest-shell",
          ".scene-playtest-device-face",
          ".scene-playtest-bezel",
          ".scene-playtest-viewport",
          ".scene-playtest-directions",
          ".scene-playtest-system",
          ".scene-playtest-face",
          ".scene-playtest-close",
          ".scene-playtest-run",
        ].map((selector) => playtest.locator(selector)),
      ].map((item) => item.boundingBox()),
    );

  const setupTime = new Date();
  await page.clock.install({ time: setupTime });
  await page.clock.pauseAt(new Date(setupTime.getTime() + 1000));
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [1280, 720],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height });
    await play.press("Enter");
    expect(
      await playtest.evaluate((dialog) => getComputedStyle(dialog, "::backdrop").backgroundColor),
    ).toBe("rgba(12, 18, 19, 0.8)");
    const initialLayout = await layout();
    const [, shell, deviceFace, bezel, screen, pad, system, face, close, toolbar] = initialLayout;
    expect(bezel.y - shell.y).toBeCloseTo(44);
    expect(close.y - shell.y - 1).toBeCloseTo(bezel.y - close.y - close.height);
    const title = await initial.getByRole("heading", { name: source }).boundingBox();
    const closeIcon = await initial
      .getByRole("button", { name: "Close playtest" })
      .locator("svg")
      .boundingBox();
    expect(title.x - shell.x).toBeCloseTo(16);
    // The X's stroke stops 3.75px short of the SVG's right edge.
    expect(shell.x + shell.width - (closeIcon.x + closeIcon.width - 3.75)).toBeCloseTo(16, 0);
    expect(bezel.x - deviceFace.x).toBeCloseTo(
      deviceFace.x + deviceFace.width - bezel.x - bezel.width,
    );
    expect(screen.width / screen.height).toBeCloseTo(10 / 9);
    expect(screen.width / shell.width).toBeGreaterThan(0.8);
    expect(system.x + system.width / 2).toBeCloseTo(shell.x + shell.width / 2, 1);
    expect(pad.y + pad.height / 2).toBeCloseTo(system.y + system.height / 2, 1);
    expect(pad.y - bezel.y - bezel.height).toBeCloseTo(
      deviceFace.y + deviceFace.height - pad.y - pad.height,
    );
    expect(pad.x + pad.width).toBeLessThanOrEqual(system.x);
    expect(system.x + system.width).toBeLessThanOrEqual(face.x);
    expect(toolbar.x).toBeGreaterThan(shell.x + shell.width);
    expect(toolbar.height).toBeGreaterThan(toolbar.width);
    expect(close.height).toBe(32);

    await initial.getByRole("button", { name: "Open playtest info" }).press("Enter");
    await expect(info.getByText("No arrivals yet.")).toBeVisible();
    expect(await layout()).toEqual(initialLayout);
    await page.keyboard.press("Escape");
    await expect(info).toBeHidden();
    await expect(initial.getByRole("button", { name: "Open playtest info" })).toBeFocused();
    await initial.getByRole("region", { name: "Playtest view" }).focus();

    await page.keyboard.down("ArrowRight");
    await page.clock.runFor(400);
    await expect(dialog.getByRole("status")).toHaveText(message);
    await page.keyboard.up("ArrowRight");
    await expect(view).toBeFocused();
    await expect(player).toHaveCSS("--player-x", "16");
    await expect(player).toHaveCSS("--player-y", "128");
    expect(await layout()).toEqual(initialLayout);
    await expectPlaytestToFit(dialog);

    const trigger = dialog.getByRole("button", { name: "Open playtest info" });
    await trigger.press("Space");
    const closeInfo = info.getByRole("button", { name: "Close playtest info" });
    await expect(closeInfo).toBeFocused();
    await expect(exitName).toBeInViewport({ ratio: 1 });
    await expect(entranceName).toBeInViewport({ ratio: 1 });
    await expect(info.getByRole("timer", { name: "Arrival time" })).toHaveText("0.33 s");
    expect(await layout()).toEqual(initialLayout);
    await closeInfo.click();
    await expect(info).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await layout()).toEqual(initialLayout);
    await dialog.getByRole("button", { name: "Close playtest", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(play).toBeFocused();
  }
});

test("follows a chained playtest route using the final room's unsaved collision edit", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await openWorld(
    page,
    workspace,
    ({ scenes }) => {
      const exit = (x, y, sceneId) => ({
        id: "exit-b",
        name: "Exit B",
        x,
        y,
        width: 1,
        height: 1,
        destination: { sceneId, entranceId: "entrance-a" },
      });
      scenes[0].exits = [exit(5, 8, "pump-house")];
      scenes.push(
        {
          id: "pump-house",
          name: "Pump House",
          width: 16,
          height: 12,
          world: { x: 30, y: -98 },
          art: "",
          actors: [],
          entrances: [{ id: "entrance-a", name: "Entrance A", x: 1, y: 2 }],
          exits: [exit(3, 2, "spillway")],
        },
        {
          id: "spillway",
          name: "Spillway",
          width: 16,
          height: 12,
          world: { x: 220, y: -98 },
          art: "",
          actors: [],
          entrances: [{ id: "entrance-a", name: "Entrance A", x: 2, y: 3 }],
          blockout: {
            profile: "top-down",
            terrain: [{ kind: "blocked", x: 2, y: 3, width: 1, height: 1 }],
          },
        },
      );
    },
    "lockkeepers-crossing",
  );

  const saved = await snapshot(page);
  await page
    .locator(".world-sidebar")
    .getByRole("button", { name: "Spillway", exact: true })
    .click();
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseCollisionBrush(page, "Force open");
  const entrance = await tilePoint(page, 2, 3, 16);
  await page.mouse.click(entrance.x, entrance.y);
  const saveBlockout = sceneCommands(page).getByRole("button", { name: "Save blockout" });
  await expect(saveBlockout).toBeEnabled();

  await switchScene(page, "Sluice Walk");
  const editorURL = page.url();
  const play = sceneCommands(page).getByRole("button", { name: "Play scene", exact: true });
  await play.press("Enter");
  for (const [name, x, y] of [
    ["Pump House", "8", "16"],
    ["Spillway", "16", "24"],
  ]) {
    await page.keyboard.down("ArrowRight");
    const dialog = page.getByRole("dialog", { name: `Playtest ${name}` });
    await expect(dialog.getByRole("status")).toHaveText(`Exit B → ${name} · Entrance A`);
    const player = dialog.getByRole("img", { name: "Player" });
    await expect(player).toHaveCSS("--player-x", x);
    await expect(player).toHaveCSS("--player-y", y);
    await page.keyboard.up("ArrowRight");
  }

  await page.getByRole("button", { name: "Close playtest", exact: true }).click();
  await expect(page).toHaveURL(editorURL);
  await expect(play).toBeFocused();
  await switchScene(page, "Spillway");
  await expect(saveBlockout).toBeEnabled();
  await sceneCommands(page).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(saveBlockout).toBeDisabled();
  expect(await snapshot(page)).toEqual(saved);
});
