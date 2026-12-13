import { pumpHouseEntry } from "../fixtures/pump-house-entry.mjs";
import { historyButton } from "./helpers/history.mjs";
import { controlTab } from "./helpers/workbench-layout.mjs";
import { chooseEditingMode, sceneCommands, switchScene } from "./helpers/scene-controls.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { artworkTile } from "./helpers/artwork-layers.mjs";
import { tilePoint } from "./helpers/canvas.mjs";
import {
  expectGbcControlsToFit,
  expectPlaytestToFit,
  mockStandardGamepad,
  playtestPosition,
  playtestPositionsAcrossFrames,
} from "./helpers/playtest.mjs";
import { snapshot } from "./helpers/project.mjs";

async function paintReplayArtwork(page, width, x, y) {
  await page.getByRole("button", { name: "Close playtest", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  await artworkTile(page, "rug").click();
  const tile = await tilePoint(page, x, y, width);
  await page.mouse.click(tile.x, tile.y);
  await expect(sceneCommands(page).getByRole("button", { name: "Save artwork" })).toBeEnabled();
}

test.describe("Pump House playtest entry selection", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("starts, restarts and replays from Entrance A across an artwork edit", async ({
    page,
    browserName,
    workspace,
  }) => {
    await page.clock.install();
    await openWorld(page, workspace, pumpHouseEntry, "lockkeepers-crossing");
    const saved = await snapshot(page);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").click();
    const picker = button("Play from entrance");
    await expect(picker).toHaveCount(0);
    await switchScene(page, "Pump House");
    const entry = button("Entrance A");
    const dialog = page.getByRole("dialog", { name: "Playtest Pump House" });
    const player = dialog.getByRole("img", { name: "Player" });
    const timer = dialog.getByRole("timer", { name: "Elapsed playtest time" });
    const expectPosition = async (x, y) => {
      await expect(player).toHaveCSS("--player-x", String(x));
      await expect(player).toHaveCSS("--player-y", String(y));
    };

    // Block the entrance on the working copy and launch it by touch.
    const tile = await tilePoint(page, 4, 5, 16);
    await page.touchscreen.tap(tile.x, tile.y);
    await picker.tap();
    await expect(entry).toBeInViewport();
    const triggerBounds = await picker.boundingBox();
    const menuBounds = await page.getByRole("group", { name: "Play from entrance" }).boundingBox();
    expect(menuBounds.y).toBeCloseTo(triggerBounds.y + triggerBounds.height + 4, 0);
    expect(menuBounds.x + menuBounds.width).toBeCloseTo(triggerBounds.x + triggerBounds.width, 0);
    await entry.tap();
    await expect(dialog.getByRole("alert")).toContainText("Entrance A is on a blocked tile.");
    await button("Close playtest").tap();
    await expect(picker).toBeFocused();
    await expect(button("Save blockout")).toBeEnabled();
    await button("Play scene").tap();
    await expectPosition(16, 16);
    await button("Close playtest").tap();
    await historyButton(sceneCommands(page), "Undo").tap();
    await expect(button("Save blockout")).toBeDisabled();

    await picker.press("Enter");
    await page.keyboard.press(controlTab(browserName));
    await expect(button("Side door")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(entry).toBeHidden();
    await expect(picker).toBeFocused();
    await picker.press("Space");
    await page.keyboard.press(controlTab(browserName));
    await page.keyboard.press(controlTab(browserName));
    await expect(entry).toBeFocused();
    await expect(entry).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Enter");
    await expectPosition(32, 40);
    await expect(timer).toHaveAttribute("data-ticks", "0");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => playtestPosition(player, "x")).toBeGreaterThan(32);
    await button("Restart").click();
    await expectPosition(32, 40);
    await expect(timer).toHaveAttribute("data-ticks", "0");

    await button("Record").click();
    await expectPosition(32, 40);
    await page.keyboard.down("ArrowDown");
    await expect.poll(() => playtestPosition(player, "y")).toBeGreaterThan(44);
    await page.keyboard.up("ArrowDown");
    await button("Stop recording").click();
    const endY = await playtestPosition(player, "y");
    const duration = Number(await timer.getAttribute("data-ticks"));
    await paintReplayArtwork(page, 16, 4, 5);
    // Hold animation frames to inspect the recorded origin at tick zero.
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await button("Play scene").press("Enter");
    await expectPosition(16, 16);
    await expect(dialog.locator('[data-tile="rug"]')).toBeVisible();

    await button("Replay").press("Enter");
    await expectPosition(32, 40);
    await expect(timer).toHaveAttribute("data-ticks", "0");
    await page.clock.runFor(Math.ceil((duration * 1000) / 60) + 64);
    await expect(dialog.getByText("Replay complete", { exact: true })).toBeVisible();
    await expect(timer).toHaveAttribute("data-ticks", String(duration));
    await expectPosition(32, endY);
    await button("Close playtest").press("Enter");
    await expect(button("Play scene")).toBeFocused();
    await expect(button("Save artwork")).toBeEnabled();
    await historyButton(sceneCommands(page), "Undo").press("Enter");
    await expect(button("Save artwork")).toBeDisabled();
    expect(await snapshot(page)).toEqual(saved);
  });
});

for (const spawn of ["missing", "blocked"]) {
  test(`replays an entrance recording after repainting with a ${spawn} live spawn`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize(
      spawn === "missing" ? { width: 1024, height: 768 } : { width: 1440, height: 900 },
    );
    await page.clock.install();
    await openWorld(
      page,
      workspace,
      ({ scenes: [scene] }) => {
        scene.entrances = [{ id: "entrance-a", name: "Entrance A", x: 4, y: 5 }];
        scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
        if (spawn === "missing") scene.blockout.elements = [];
        else
          scene.blockout.collisionOverrides = [
            { kind: "blocked", x: 2, y: 8, width: 1, height: 1 },
          ];
      },
      "lockkeepers-crossing",
    );
    const saved = await snapshot(page);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").click();
    await button("Play from entrance").click();
    await button("Entrance A").click();
    const dialog = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
    const timer = dialog.getByRole("timer", { name: "Elapsed playtest time" });
    const player = dialog.getByRole("img", { name: "Player" });
    await button("Record").click();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => playtestPosition(player, "x")).toBeGreaterThan(32);
    await button("Stop recording").click();
    const endX = await playtestPosition(player, "x");
    const duration = Number(await timer.getAttribute("data-ticks"));
    await paintReplayArtwork(page, 20, 4, 5);
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await button("Play scene").press("Enter");
    const spawnError = spawn === "missing" ? /add a Player spawn/ : /spawn is on a blocked tile/;
    await expect(dialog.getByRole("alert")).toContainText(spawnError);
    await button("Replay").press("Enter");
    await expect(dialog.getByRole("region", { name: "Playtest view" })).toBeFocused();
    await expect(dialog.locator('[data-tile="rug"]')).toBeVisible();
    await expect(timer).toHaveAttribute("data-ticks", "0");
    await expect(player).toHaveCSS("--player-x", "32");
    await expect(player).toHaveCSS("--player-y", "40");
    await expect(button("Restart")).toBeDisabled();
    for (let pass = 0; pass < 2; pass++) {
      if (pass) await button("Replay again").press("Enter");
      await page.clock.runFor(Math.ceil((duration * 1000) / 60) + 64);
      await expect(button("Replay again")).toBeFocused();
      await expect(button("Play live")).toBeDisabled();
      await expect(timer).toHaveAttribute("data-ticks", String(duration));
      await expect(player).toHaveCSS("--player-x", String(endX));
      await expect(player).toHaveCSS("--player-y", "40");
    }
    await button("Close playtest").press("Enter");
    await expect(button("Play scene")).toBeFocused();
    await expect(button("Save artwork")).toBeEnabled();
    expect(await snapshot(page)).toEqual(saved);
  });
}

test("replays the same timed Sluice Walk exit after an artwork edit", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(
    page,
    workspace,
    ({ scenes }) => {
      scenes[0].tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
      scenes[0].exits = [
        {
          id: "exit-b",
          name: "Exit B",
          x: 5,
          y: 8,
          width: 1,
          height: 1,
          destination: { sceneId: "pump-house", entranceId: "entrance-a" },
        },
      ];
      scenes.push({
        id: "pump-house",
        name: "Pump House",
        width: 16,
        height: 12,
        world: { x: 30, y: -98 },
        art: "",
        actors: [],
        entrances: [{ id: "entrance-a", name: "Entrance A", x: 4, y: 5 }],
      });
    },
    "lockkeepers-crossing",
  );
  const saved = await snapshot(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await button("Play scene").click();
  const sluice = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  const pump = page.getByRole("dialog", { name: "Playtest Pump House" });
  const timer = page.getByRole("timer", { name: "Elapsed playtest time" });
  const info = page.getByRole("dialog", { name: "Playtest info" });
  const arrival = info.getByRole("timer", { name: "Arrival time" });
  const expectArrival = async () => {
    await expect(pump.getByRole("status")).toHaveText("Exit B → Pump House · Entrance A");
    await pump.getByRole("button", { name: "Open playtest info" }).press("Enter");
    await expect(arrival).toHaveAttribute("data-ticks", "20");
    await expect(arrival).toHaveText("0.33 s");
    await info.getByRole("button", { name: "Close playtest info" }).press("Enter");
    const player = pump.getByRole("img", { name: "Player" });
    await expect(player).toHaveCSS("--player-x", "32");
    await expect(player).toHaveCSS("--player-y", "40");
  };

  await expect(button("Replay")).toBeDisabled();
  await button("Record").click();
  await expect(timer).toHaveAttribute("data-ticks", "0");
  await page.keyboard.down("ArrowRight");
  await expectArrival();
  await page.keyboard.up("ArrowRight");
  await button("Stop recording").click();
  const duration = await timer.getAttribute("data-ticks");
  expect(Number(duration)).toBeGreaterThanOrEqual(20);
  expect(await timer.textContent()).toBe(`${(Number(duration) / 60).toFixed(2)} s`);

  await button("Replay").click();
  await expectArrival();
  await expect(pump.getByText("Replay complete", { exact: true })).toBeVisible();
  await expect(timer).toHaveAttribute("data-ticks", duration);

  await paintReplayArtwork(page, 20, 3, 8);
  await button("Play scene").click();
  await expect(sluice.locator('[data-tile="rug"]')).toBeVisible();
  await button("Replay").click();
  await expectArrival();
  await expect(pump.getByText("Replay complete", { exact: true })).toBeVisible();
  await expect(timer).toHaveAttribute("data-ticks", duration);
  await button("Close playtest").click();
  await expect(button("Play scene")).toBeFocused();
  await expect(button("Save artwork")).toBeEnabled();
  expect(await snapshot(page)).toEqual(saved);
});

test("replays the timed Forest Entryway jump with an artwork draft", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(
    page,
    workspace,
    ({ scenes: [scene] }) => {
      scene.tileLayers = [{ id: "ground", name: "Ground", tiles: [] }];
    },
    "forest-path",
  );
  const saved = await snapshot(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await button("Play scene").click();
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const player = dialog.getByRole("img", { name: "Player" });
  const timer = dialog.getByRole("timer", { name: "Elapsed playtest time" });
  await expectGbcControlsToFit(dialog, true);
  await button("Record").click();
  await expect(player).toHaveCSS("--player-y", "104");
  await page.keyboard.press("Space");
  await expect.poll(() => playtestPositionsAcrossFrames(player, "y")).toEqual([80]);
  await button("Pause").click();
  const duration = await timer.getAttribute("data-ticks");
  const finishTime = await timer.textContent();
  const pausedTicks = await timer.evaluate(async (node) => {
    for (let frame = 0; frame < 8; frame++) await new Promise(requestAnimationFrame);
    return node.dataset.ticks;
  });
  expect(pausedTicks).toBe(duration);
  await button("Stop recording").click();

  const expectReplay = async () => {
    await button("Replay").click();
    await expect(button("Move right")).toBeDisabled();
    await expect(dialog.getByText("Replay complete", { exact: true })).toBeVisible();
    await expect(timer).toHaveAttribute("data-ticks", duration);
    await expect(timer).toHaveText(finishTime);
    await expect(player).toHaveCSS("--player-x", "40");
    await expect(player).toHaveCSS("--player-y", "80");
  };
  await expectReplay();

  await paintReplayArtwork(page, 24, 5, 11);
  await button("Play scene").click();
  await expect(dialog.locator('[data-tile="rug"]')).toBeVisible();
  await expectReplay();
  await button("Close playtest").click();
  await expect(button("Save artwork")).toBeEnabled();
  expect(await snapshot(page)).toEqual(saved);
});

test("gameplay keys leave the device scroll and pinned playback bar alone during replay", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 510 });
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Forest Entryway", exact: true })).toBeFocused();
  await sceneCommands(page).getByRole("button", { name: "Play scene", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const timer = dialog.getByRole("timer", { name: "Elapsed playtest time" });
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  await button("Record").click();
  await expect.poll(async () => Number(await timer.getAttribute("data-ticks"))).toBeGreaterThan(90);
  await button("Stop recording").click();
  await button("Replay").click();
  await expect(dialog.getByRole("region", { name: "Playtest view" })).toBeFocused();
  const device = dialog.locator(".scene-playtest-device-scroll");
  const toolbar = dialog.getByRole("region", { name: "Run", exact: true });
  const bar = await toolbar.boundingBox();
  const bottom = await device.evaluate((node) => node.scrollHeight - node.clientHeight);
  expect(bottom).toBeGreaterThan(0);

  for (const [key, top] of [
    ["Space", 0],
    ["ArrowUp", bottom],
  ]) {
    await device.evaluate((node, top) => {
      node.scrollTop = top;
    }, top);
    await page.keyboard.press(key);
    const offsets = await device.evaluate(async (node) => {
      const offsets = new Set();
      for (let frame = 0; frame < 12; frame++) {
        await new Promise(requestAnimationFrame);
        offsets.add(node.scrollTop);
      }
      return [...offsets];
    });
    expect(offsets).toEqual([top]);
    expect(await toolbar.boundingBox()).toEqual(bar);
  }
  await expect(dialog.getByText("Replaying", { exact: true })).toBeVisible();
});

test("focuses Play live and scrolls it into view when replay completes", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 300 });
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play scene", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  await button("Record").press("Enter");
  await expect
    .poll(async () => Number(await dialog.getByRole("timer").getAttribute("data-ticks")))
    .toBeGreaterThan(60);
  await button("Stop recording").press("Enter");
  const saveRoute = button("Save as route");
  await expect(saveRoute).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1024, height: 260 });
  await button("Replay").press("Tab");
  await expect(saveRoute).toBeFocused();
  await expect(saveRoute).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("tooltip", { name: "Save as route" })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1024, height: 300 });

  for (const [replay, pause, resume] of [
    ["Replay", "Pause", "Resume"],
    ["Replay again", "Start (Pause)", "Start (Resume)"],
  ]) {
    await button(replay).press("Enter");
    await button(pause).press("Enter");
    await expect(button(resume)).toBeFocused();
    await button(resume).press("Enter");
    await expect(button(pause)).toBeFocused();
    await expect(button("Restart")).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByText("Replay complete", { exact: true })).toBeVisible();
    await expect(button("Play live")).toBeFocused();
    await expect(button("Play live")).toBeInViewport({ ratio: 1 });
  }
});

for (const [width, height] of [
  [1024, 768],
  [1280, 720],
]) {
  test(`records, repeats, and resumes live play with keyboard shortcuts at ${width}×${height}`, async ({
    page,
    workspace,
  }) => {
    await mockStandardGamepad(page);
    await page.setViewportSize({ width, height });
    await openWorld(page, workspace, undefined, "forest-path");
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Forest Entryway", exact: true })).toBeFocused();
    const play = sceneCommands(page).getByRole("button", { name: "Play scene", exact: true });
    await play.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
    const view = dialog.getByRole("region", { name: "Playtest view" });
    const run = dialog.getByRole("region", { name: "Run", exact: true });
    const readout = dialog.getByRole("region", { name: "Run readout" });
    const time = readout.getByRole("timer");
    const player = dialog.getByRole("img", { name: "Player" });
    const button = (name) => dialog.getByRole("button", { name, exact: true });
    await expectGbcControlsToFit(dialog, true);
    await expect(readout.getByText("Ready", { exact: true })).toBeVisible();
    const layout = async () =>
      Promise.all([
        view.boundingBox(),
        dialog.getByRole("group", { name: "D-pad" }).boundingBox(),
        button("A").boundingBox(),
        button("Keyboard shortcuts").boundingBox(),
        run.boundingBox(),
      ]);
    const initialLayout = await layout();

    await expect(button("Record").locator("svg.lucide-circle")).toBeVisible();
    await button("Record").hover();
    await expect(dialog.getByRole("tooltip", { name: "Record", exact: true })).toBeVisible();
    await button("Record").click();
    await expect(readout.getByText("Recording", { exact: true })).toBeVisible();
    const stop = button("Stop recording");
    const stopIcon = stop.locator("svg.lucide-square");
    await stop.hover();
    await expect(
      dialog.getByRole("tooltip", { name: "Stop recording", exact: true }),
    ).toBeVisible();
    await expect(stop).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const stopBounds = await stop.boundingBox();
    const iconBounds = await stopIcon.boundingBox();
    expect(iconBounds.x - stopBounds.x).toBeGreaterThanOrEqual(12);
    expect(iconBounds.y - stopBounds.y).toBeGreaterThanOrEqual(12);
    expect(
      stopBounds.x + stopBounds.width - iconBounds.x - iconBounds.width,
    ).toBeGreaterThanOrEqual(12);
    expect(
      stopBounds.y + stopBounds.height - iconBounds.y - iconBounds.height,
    ).toBeGreaterThanOrEqual(12);
    await expectPlaytestToFit(dialog);
    expect(await layout()).toEqual(initialLayout);
    await expect(player).toHaveCSS("--player-y", "104");
    await page.keyboard.press("Space");
    await expect.poll(() => playtestPositionsAcrossFrames(player, "y")).toEqual([80]);
    await expect
      .poll(async () => Number(await time.getAttribute("data-ticks")))
      .toBeGreaterThan(60);
    await stop.click();
    const duration = await time.getAttribute("data-ticks");
    await expect(readout.getByText("Live · Paused", { exact: true })).toBeVisible();
    await expect(button("Save as route")).toBeInViewport({ ratio: 1 });
    expect(await layout()).toEqual(initialLayout);
    await view.hover();
    await button("Record").focus();
    await page.keyboard.press("Tab");
    await expect(button("Replay")).toBeFocused();
    await expect(button("Replay").locator("svg.lucide-rotate-cw polygon")).toBeVisible();
    await expect(dialog.getByRole("tooltip", { name: "Replay", exact: true })).toBeVisible();
    const progress = run.getByRole("progressbar", { name: "Replay progress" });
    for (const action of ["Replay", "Replay again"]) {
      await button(action).click();
      await expect(readout.getByText("Replaying", { exact: true })).toBeVisible();
      await expect(progress).toHaveAttribute("max", duration);
      await expect
        .poll(() => progress.evaluate((bar) => bar.value > 0 && bar.value < bar.max))
        .toBe(true);
      expect(await layout()).toEqual(initialLayout);
      await expect(readout.getByText("Replay complete", { exact: true })).toBeVisible();
      await expect(progress).toHaveAttribute("value", duration);
      await expect(time).toHaveAttribute("data-ticks", duration);
      await expect(player).toHaveCSS("--player-y", "80");
      await expect(button("Play live")).toBeFocused();
      await expectPlaytestToFit(dialog);
      expect(await layout()).toEqual(initialLayout);
    }
    await page.keyboard.press("Enter");
    await expect(readout.getByText("Ready", { exact: true })).toBeVisible();
    await expect(view).toBeFocused();
    await expect(progress).toHaveCount(0);
    await expect(button("Move right")).toBeEnabled();
    const controls = button("Keyboard shortcuts");
    await page.keyboard.down("ArrowRight");
    await expect.poll(() => playtestPosition(player, "x")).toBeGreaterThan(42);
    for (const name of ["Move left", "Move right", "Keyboard shortcuts"]) {
      await page.keyboard.press("Tab");
      await expect(button(name)).toBeFocused();
    }
    await page.keyboard.press("Enter");
    const help = dialog.getByRole("region", { name: "Keyboard shortcuts" });
    await expect(help).toBeFocused();
    await expect(help).toBeInViewport({ ratio: 1 });
    await expectPlaytestToFit(dialog);
    expect(await layout()).toEqual(initialLayout);
    await expect(controls).toHaveAttribute("aria-expanded", "true");
    await expect(help.locator("dd").first().locator("kbd")).toHaveText(["←", "→", "A", "D"]);
    await expect(help.locator("dd").nth(1).locator("kbd")).toHaveText("Space");
    await expect(help.locator("kbd")).toHaveText([
      "←",
      "→",
      "A",
      "D",
      "Space",
      "Tab",
      "Shift",
      "Tab",
      "Enter",
      "Space",
      "Esc",
    ]);
    const stoppedX = await playtestPosition(player, "x");
    const stoppedY = await playtestPosition(player, "y");
    const stoppedTime = await time.getAttribute("data-ticks");
    expect(stoppedX).toBeLessThan(88);
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Space");
    expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([stoppedX]);
    expect(await playtestPositionsAcrossFrames(player, "y")).toEqual([stoppedY]);
    await expect(time).toHaveAttribute("data-ticks", stoppedTime);
    await page.keyboard.down("Escape");
    await expect(help).toBeHidden();
    await expect(controls).toBeFocused();
    await expect(dialog.getByRole("tooltip", { name: "Keyboard shortcuts" })).toBeVisible();
    await page.keyboard.down("Escape");
    await page.keyboard.up("Escape");
    await expect(dialog).toBeVisible();
    await expect(controls).toBeFocused();
    expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([stoppedX]);
    await page.keyboard.up("ArrowRight");

    await controls.click();
    await expect(help).toBeVisible();
    await controls.click();
    await expect(help).toBeHidden();
    expect(
      await dialog.evaluate((node) => [
        node.scrollWidth - node.clientWidth,
        node.scrollHeight - node.clientHeight,
      ]),
    ).toEqual([0, 0]);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(play).toBeFocused();
  });
}

test("reveals Keyboard shortcuts when Escape restores focus in a short dialog", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 390 });
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play scene", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const shortcuts = dialog.getByRole("button", { name: "Keyboard shortcuts", exact: true });
  const help = dialog.getByRole("region", { name: "Keyboard shortcuts" });

  await shortcuts.press("Enter");
  await expect(help).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  const infoTrigger = dialog.getByRole("button", { name: "Open playtest info" });
  await expect(infoTrigger).toBeFocused();
  await page.keyboard.press("Enter");
  const info = page.getByRole("dialog", { name: "Playtest info" });
  await info.getByRole("button", { name: "Close playtest info" }).click();
  await expect(info).toBeHidden();
  await expect(infoTrigger).toBeFocused();
  await expect(help).toBeVisible();
  await dialog
    .locator(".scene-playtest-device-scroll")
    .evaluate((node) => node.scrollTo({ top: 0, behavior: "instant" }));
  await expect(shortcuts).not.toBeInViewport();

  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  await expect(shortcuts).toBeFocused();
  await expect(shortcuts).toBeInViewport({ ratio: 1 });
});

test.describe("live playtest clock", () => {
  test.use({ hasTouch: true });

  for (const [width, height] of [
    [1024, 768],
    [1280, 720],
  ]) {
    test(`starts on gameplay input and stays ready through setup at ${width}×${height}`, async ({
      page,
      workspace,
    }) => {
      const setGamepad = await mockStandardGamepad(page);
      await page.setViewportSize({ width, height });
      await openWorld(page, workspace, undefined, "forest-path");
      await page.getByRole("button", { name: "Open scene", exact: true }).click();
      await expect(
        sceneCommands(page).getByRole("heading", { name: "Forest Entryway" }),
      ).toBeFocused();
      await sceneCommands(page)
        .getByRole("button", { name: "Play scene", exact: true })
        .press("Enter");
      const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
      const timer = dialog.getByRole("timer");
      const player = dialog.getByRole("img", { name: "Player" });
      const button = (name) => dialog.getByRole("button", { name, exact: true });
      const ticks = async () => Number(await timer.getAttribute("data-ticks"));
      const expectReady = async () => {
        await expect(dialog.getByText("Ready", { exact: true })).toBeVisible();
        await expect(timer).toHaveText("0.00 s");
      };
      const shortcuts = button("Keyboard shortcuts");
      const help = dialog.getByRole("region", { name: "Keyboard shortcuts" });
      await expectReady();
      await setGamepad({});
      expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([40]);
      for (const name of ["Move left", "Move right", "Keyboard shortcuts"]) {
        await page.keyboard.press("Tab");
        await expect(button(name)).toBeFocused();
      }
      await page.keyboard.press("Space");
      await expect(help).toBeFocused();
      await expect(help.getByText("Close shortcuts", { exact: true })).toBeVisible();
      await expectReady();
      await page.keyboard.press("Escape");
      await expect(shortcuts).toBeFocused();
      await expect(help).toBeHidden();

      await button("Pause").click();
      await shortcuts.press("Space");
      await expect(help).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(shortcuts).toBeFocused();
      await expect(button("Resume")).toBeEnabled();
      await button("Resume").click();
      await expect(player).toHaveCSS("--player-y", "104");
      await expectReady();

      await page.keyboard.press("Space");
      await expect.poll(() => playtestPosition(player, "y")).toBeLessThan(104);
      await expect(dialog.getByText("Live", { exact: true })).toBeVisible();
      const afterJump = await ticks();
      expect(afterJump).toBeGreaterThan(0);
      await expect.poll(ticks).toBeGreaterThan(afterJump);
      await button("Pause").click();
      const pausedTime = await ticks();
      await playtestPositionsAcrossFrames(player, "y");
      expect(await ticks()).toBe(pausedTime);
      await button("Resume").click();
      await expect.poll(ticks).toBeGreaterThan(pausedTime);
      await button("Restart").click();
      await expectReady();

      await button("Move right").tap();
      await expect.poll(ticks).toBeGreaterThan(0);
      await expect.poll(() => playtestPosition(player, "x")).toBeGreaterThan(40);
      await button("Restart").click();
      await expectReady();

      await setGamepad({ held: [14] });
      await expect(button("Move left")).toHaveAttribute("data-input-pressed", "true");
      await expect.poll(ticks).toBeGreaterThan(0);
      await expect.poll(() => playtestPosition(player, "x")).toBeLessThan(40);
      await setGamepad({});
      await expect(button("Move left")).not.toHaveAttribute("data-input-pressed");
      await button("Restart").click();
      await playtestPositionsAcrossFrames(player, "x");
      await expectReady();
    });
  }
});

test("repair a blocked named entrance with keyboard Undo and return to Play @platform-parity", async ({
  page,
  browserName,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, pumpHouseEntry, "lockkeepers-crossing");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").press("Enter");
  await switchScene(page, "Pump House");
  const original = await snapshot(page);
  const grid = page.getByLabel("Blockout canvas", { exact: true });
  await grid.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(button("Save blockout")).toBeEnabled();
  const picker = button("Play from entrance");
  async function launch() {
    await picker.press("Enter");
    await page.keyboard.press(controlTab(browserName));
    await page.keyboard.press(controlTab(browserName));
    await expect(button("Entrance A")).toBeFocused();
    await page.keyboard.press("Enter");
  }
  await launch();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Entrance A is on a blocked tile.",
  );
  await page.keyboard.press("Escape");
  await expect(picker).toBeFocused();
  await page.keyboard.press("Control+z");
  await expect(button("Save blockout")).toBeDisabled();
  await launch();
  const player = page.getByRole("img", { name: "Player", exact: true });
  await expect(player).toHaveCSS("--player-x", "32");
  await expect(player).toHaveCSS("--player-y", "40");
  await page.keyboard.press("Escape");
  await expect(picker).toBeFocused();
  expect(await snapshot(page)).toEqual(original);
});
