import { historyButton } from "./helpers/history.mjs";
import { checkControlLabel } from "./helpers/control-label.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { terrainPreviewAlpha, tilePoint } from "./helpers/canvas.mjs";
import {
  expectGbcControlsToFit,
  mockStandardGamepad,
  playtestPosition,
  playtestPositionsAcrossFrames,
} from "./helpers/playtest.mjs";
import { snapshot } from "./helpers/project.mjs";
import { chooseCollisionBrush, sceneCommands } from "./helpers/scene-controls.mjs";

// Advance play explicitly so slow browser actions cannot trigger the frame-gap pause.
async function controlPlayClock(page) {
  const setupTime = new Date();
  await page.clock.install({ time: setupTime });
  await page.clock.pauseAt(new Date(setupTime.getTime() + 1000));
}

test("plays Forest Path with solid ground, walls, and one-way landings", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openWorld(page, workspace, undefined, "forest-path");
  const saved = await snapshot(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await expect(page.getByRole("heading", { name: "Forest Entryway", exact: true })).toBeFocused();
  const editorURL = page.url();
  const play = sceneCommands(page).getByRole("button", { name: "Play scene", exact: true });
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const player = dialog.getByRole("img", { name: "Player" });
  const viewport = dialog.getByRole("region", { name: "Playtest view" });

  await controlPlayClock(page);
  await play.press("Enter");
  await expect(viewport).toBeFocused();
  await expect(viewport).toHaveCSS("outline-style", "none");
  await expectGbcControlsToFit(dialog, true);
  for (const name of ["Start (Pause)", "Select", "B", "A"]) {
    await checkControlLabel(dialog.getByRole("button", { name, exact: true }), {
      horizontal: true,
    });
  }
  await page.setViewportSize({ width: 1280, height: 820 });
  await expectGbcControlsToFit(dialog, true);
  const pause = dialog.getByRole("button", { name: "Pause", exact: true });
  const resume = dialog.getByRole("button", { name: "Resume", exact: true });
  const restart = dialog.getByRole("button", { name: "Restart", exact: true });
  await expect(pause).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await pause.hover();
  await expect(pause).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(dialog.getByRole("tooltip", { name: "Pause", exact: true })).toBeVisible();
  await viewport.hover();
  await button("Record").focus();
  await page.keyboard.press("Shift+Tab");
  await expect(restart).toBeFocused();
  await expect(dialog.getByRole("tooltip", { name: "Restart", exact: true })).toBeVisible();
  await expect(restart).toHaveCSS("outline-style", "solid");
  await viewport.focus();
  const terrain = dialog.locator(".blockout-terrain");
  expect(await terrainPreviewAlpha(terrain, 5.5, 11.5, 24, 18)).toBeGreaterThan(0);
  await expect(player).toHaveCSS("--player-x", "40");
  // The spawn starts below the branch. With no input the player falls to solid ground.
  await page.clock.runFor(250);
  await expect(player).toHaveCSS("--player-y", "104");
  await page.keyboard.press("Space");
  // Check that the player passes through the branch and stays on it after landing.
  await page.clock.runFor(500);
  await expect(player).toHaveCSS("--player-y", "80");
  await page.clock.runFor(150);
  await expect(player).toHaveCSS("--player-y", "80");

  await page.keyboard.down("ArrowRight");
  await page.clock.runFor(1000);
  await expect(player).toHaveCSS("--player-x", "88");
  await expect(player).toHaveCSS("--player-y", "104");
  await expect(dialog).toBeVisible();
  await page.keyboard.up("ArrowRight");
  await pause.press("Space");
  const startPaused = dialog.getByRole("button", { name: "Start (Resume)", exact: true });
  await startPaused.hover();
  await expect(startPaused).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(resume.locator("svg.lucide-play")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.clock.runFor(100);
  await expect(player).toHaveCSS("--player-x", "88");
  await startPaused.press("Space");
  await expect(dialog.getByRole("button", { name: "Start (Pause)", exact: true })).toBeVisible();
  await expect(pause.locator("svg.lucide-pause")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.clock.runFor(50);
  await expect
    .poll(() => player.evaluate((node) => Number(node.style.getPropertyValue("--player-x"))))
    .toBeLessThan(88);

  await restart.press("Enter");
  await page.clock.runFor(250);
  await expect(player).toHaveCSS("--player-x", "40");
  await expect(player).toHaveCSS("--player-y", "104");
  await expect(viewport).toBeFocused();
  await dialog.getByRole("button", { name: "Close playtest", exact: true }).press("Enter");
  await expect(play).toBeFocused();
  await expect(page).toHaveURL(editorURL);
  const draftWall = await tilePoint(page, 10, 13, 24);
  await page.mouse.click(draftWall.x, draftWall.y);
  const saveBlockout = button("Save blockout");
  await expect(saveBlockout).toBeEnabled();
  await play.press("Enter");
  await page.clock.runFor(250);
  await expect(player).toHaveCSS("--player-y", "104");
  await page.keyboard.down("ArrowRight");
  await page.clock.runFor(650);
  await expect(player).toHaveCSS("--player-x", "72");
  await page.keyboard.up("ArrowRight");
  await dialog.getByRole("button", { name: "Close playtest", exact: true }).click();
  await expect(saveBlockout).toBeEnabled();
  await historyButton(page, "Undo").click();
  await expect(saveBlockout).toBeDisabled();
  expect(await snapshot(page)).toEqual(saved);
});

test("plays a draft gap in a one-way platform and restores the landing when cleared", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(
    page,
    workspace,
    ({ scenes: [scene] }) => {
      scene.blockout.elements.find(({ kind }) => kind === "player-spawn").y = 8;
    },
    "forest-path",
  );
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const play = sceneCommands(page).getByRole("button", { name: "Play scene", exact: true });
  const branch = await tilePoint(page, 5, 11, 24);
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const initial = await snapshot(page);
  for (const [name, landingY] of [
    ["Force open", 104],
    ["Clear override", 80],
  ]) {
    await chooseCollisionBrush(page, name);
    await page.mouse.click(branch.x, branch.y);
    await play.click();
    const player = dialog.getByRole("img", { name: "Player" });
    await expect(player).toHaveCSS("--player-y", String(landingY));
    // A fall through the branch also passes y=80. Check that the player stays there.
    await expect.poll(() => playtestPositionsAcrossFrames(player, "y")).toEqual([landingY]);
    await dialog.getByRole("button", { name: "Close playtest" }).click();
  }
  expect(await snapshot(page)).toEqual(initial);
});

test.describe("Forest Path touch playtest", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("jumps onto a branch and walks through its exit at the minimum Scene size", async ({
    page,
    workspace,
  }) => {
    await mockStandardGamepad(page);
    await openWorld(
      page,
      workspace,
      ({ scenes }) => {
        scenes[0].exits = [
          {
            id: "exit-b",
            name: "Exit B",
            x: 6,
            y: 10,
            width: 1,
            height: 1,
            destination: { sceneId: "trail-end", entranceId: "entrance-a" },
          },
        ];
        scenes.push({
          id: "trail-end",
          name: "Trail End",
          width: 20,
          height: 18,
          world: { x: 200, y: 0 },
          art: "",
          actors: [],
          entrances: [{ id: "entrance-a", name: "Entrance A", x: 1, y: 1 }],
        });
      },
      "forest-path",
    );
    await page.getByRole("button", { name: "Open scene", exact: true }).tap();
    const play = sceneCommands(page).getByRole("button", { name: "Play scene", exact: true });
    await play.tap();
    const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
    const player = dialog.getByRole("img", { name: "Player" });
    const jump = dialog.getByRole("button", { name: "A", exact: true });
    await expect(dialog.locator(".scene-marker-exit")).toBeVisible();
    await expect(jump).toBeInViewport({ ratio: 1 });
    await expect(player).toHaveCSS("--player-y", "104");
    await jump.tap();
    await expect(player).toHaveCSS("--player-y", "80");
    await page.keyboard.down("ArrowRight");
    const destination = page.getByRole("dialog", { name: "Playtest Trail End" });
    await expect(destination).toBeVisible();
    await page.keyboard.up("ArrowRight");
    await destination.getByRole("button", { name: "Close playtest", exact: true }).tap();
    await expect(dialog).toBeHidden();
    await expect(play).toBeFocused();
  });
});

for (const launcher of ["World", "Scene"]) {
  test(`${launcher} Play shows held keyboard and controller inputs after crossing an exit`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize(
      launcher === "World" ? { width: 390, height: 844 } : { width: 1024, height: 768 },
    );
    const setGamepad = await mockStandardGamepad(page);
    await openWorld(
      page,
      workspace,
      (p) => {
        p.scenes[1].blockout.profile = "platformer";
      },
      "world-options",
    );
    if (launcher === "Scene")
      await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await page
      .getByRole("button", {
        name: launcher === "Scene" ? "Play scene" : "Play World",
        exact: true,
      })
      .click();
    await page.keyboard.down("ArrowRight");
    const dialog = page.getByRole("dialog", { name: "Playtest Pump House" });
    await expect(dialog).toBeVisible();
    const pressedColor = "rgb(196, 223, 160)";
    const right = dialog.getByRole("button", { name: "Move right" });
    await expect(right).toHaveCSS("background-color", pressedColor);
    await page.keyboard.up("ArrowRight");
    await expect(right).not.toHaveCSS("background-color", pressedColor);

    const left = dialog.getByRole("button", { name: "Move left" });
    const jump = dialog.getByRole("button", { name: "A", exact: true });
    await page.keyboard.down("a");
    await expect(left).toHaveCSS("background-color", pressedColor);
    await setGamepad({ held: [14, 0] });
    await expect(jump).toHaveCSS("background-color", pressedColor);
    await page.keyboard.up("a");
    await expect(left).toHaveCSS("background-color", pressedColor);
    await page.keyboard.down("Space");
    await setGamepad({ connected: false });
    await expect(left).not.toHaveCSS("background-color", pressedColor);
    await expect(jump).toHaveCSS("background-color", pressedColor);
    await page.keyboard.up("Space");
    await expect(jump).not.toHaveCSS("background-color", pressedColor);

    const room = dialog.locator(".scene-playtest-room");
    await expect(room).toHaveCSS("--camera-x", "-8");
    await expect(room.locator(".world-image")).toHaveCSS("--camera-x", "0");

    const infoTrigger = dialog.getByRole("button", { name: "Open playtest info" });
    await infoTrigger.focus();
    await page.keyboard.down("Space");
    await expect(jump).not.toHaveAttribute("data-input-pressed");
    await page.keyboard.up("Space");
    const info = page.getByRole("dialog", { name: "Playtest info" });
    await expect(info.getByText("Entrance", { exact: true })).toBeVisible();
    await info.getByRole("button", { name: "Close playtest info" }).press("Enter");
    await expect(info).toBeHidden();

    const close = dialog.getByRole("button", { name: "Close playtest", exact: true });
    // Focus starts the 350 ms reveal. Keep browser round trips out of the timing check.
    const tooltip = close.locator("..").locator('[role="tooltip"]');
    await tooltip.evaluate((node) => {
      node.style.animationPlayState = "paused";
    });
    await dialog.getByRole("button", { name: "Move left", exact: true }).focus();
    await page.keyboard.press("Shift+Tab");
    await expect(close).toBeFocused();
    await expect(close).toHaveCSS("outline-offset", "-3px");
    await expect(close.locator("svg.lucide-x")).toBeVisible();
    await close.hover();
    await expect(close).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    expect(await close.evaluate((button) => getComputedStyle(button, "::before").inset)).toBe(
      "4px",
    );
    const reveal = await tooltip.evaluateHandle((node) => node.getAnimations()[0]);
    await reveal.evaluate((animation) => {
      animation.currentTime = 349;
    });
    await expect(dialog.getByRole("tooltip", { name: "Close playtest" })).toHaveCount(0);
    await reveal.evaluate((animation) => {
      animation.currentTime = 350;
    });
    await expect(dialog.getByRole("tooltip", { name: "Close playtest" })).toBeVisible();
    await close.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("button", {
        name: launcher === "World" ? "Play World" : "Play scene",
        exact: true,
      }),
    ).toBeFocused();
  });
}

for (const launcher of ["World", "Scene"]) {
  test(`${launcher} Play measures animation frames independently of simulation ticks`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize(
      launcher === "World" ? { width: 390, height: 844 } : { width: 1024, height: 768 },
    );
    await openWorld(page, workspace, undefined, "world-options");
    if (launcher === "Scene")
      await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await page.clock.install();
    // Deliver 20 animation frames per second while Play continues simulating at 60 Hz.
    await page.evaluate(() => {
      window.requestAnimationFrame = (callback) =>
        window.setTimeout(() => callback(performance.now()), 50);
      window.cancelAnimationFrame = (id) => window.clearTimeout(id);
    });
    await page
      .getByRole("button", {
        name: launcher === "World" ? "Play World" : "Play scene",
        exact: true,
      })
      .click();
    const dialog = page.getByRole("dialog");
    const fps = dialog.getByTitle("Frames per second");
    await page.clock.runFor(650);
    await expect(fps).toHaveText("20 FPS");
    await expect(fps).toBeInViewport({ ratio: 1 });
    await page.keyboard.down("ArrowRight");
    await page.clock.runFor(350);
    await page.keyboard.up("ArrowRight");
    await expect(dialog).toHaveAccessibleName("Playtest Pump House");
    await expect(fps).toHaveText("20 FPS");
    await dialog.getByRole("button", { name: "Pause", exact: true }).click();
    await page.clock.runFor(1500);
    await expect(fps).toHaveText("— FPS");
    await dialog.getByRole("button", { name: "Resume", exact: true }).click();
    await page.clock.runFor(650);
    await expect(fps).toHaveText("20 FPS");
    await dialog.getByRole("button", { name: "Open playtest info" }).press("Enter");
    const info = page.getByRole("dialog", { name: "Playtest info" });
    await expect(info.getByText("20 FPS", { exact: true })).toBeInViewport({ ratio: 1 });
  });
}

test("keeps platformer scrolling evenly paced through consecutive exits", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  const names = ["Forest Entryway", "Fern Path", "Oak Walk"];
  await openWorld(
    page,
    workspace,
    (project) => {
      const first = project.scenes[0];
      const ids = [first.id, "fern-path", "oak-walk"];
      project.scenes = names.map((name, index) => ({
        ...first,
        id: ids[index],
        name,
        world: { x: index * 32, y: 0 },
        width: 32,
        blockout: {
          profile: "platformer",
          terrain: [{ kind: "blocked", x: 0, y: 14, width: 32, height: 4 }],
          elements: [{ kind: "player-spawn", id: "spawn", x: 11, y: 13, width: 1, height: 1 }],
        },
        entrances: [{ id: "arrival", name: "Arrival", x: 11, y: 13 }],
        exits:
          index === names.length - 1
            ? []
            : [
                {
                  id: "exit",
                  name: "Continue",
                  x: 15,
                  y: 13,
                  width: 1,
                  height: 1,
                  destination: { sceneId: ids[index + 1], entranceId: "arrival" },
                },
              ],
      }));
    },
    "forest-path",
  );
  await page.evaluate(() => {
    let now = 0;
    let nextId = 0;
    const callbacks = new Map();
    performance.now = () => now;
    window.requestAnimationFrame = (callback) => {
      callbacks.set(++nextId, callback);
      return nextId;
    };
    window.cancelAnimationFrame = (id) => callbacks.delete(id);
    window.advancePlaytestFrame = (delta) => {
      now += delta;
      const frame = [...callbacks.values()];
      callbacks.clear();
      for (const callback of frame) callback(now);
      const player = document.querySelector(".scene-playtest-player");
      const room = document.querySelector(".scene-playtest-room");
      return [
        Number(player.style.getPropertyValue("--player-x")),
        -Number(room.style.getPropertyValue("--camera-x")),
      ];
    };
  });
  const advance = (deltas) =>
    page.evaluate((deltas) => deltas.map(window.advancePlaytestFrame), deltas);
  const tick = 1000 / 60;
  const exitX = 116;
  const walkToExit = (x) => advance([...Array(exitX - x - 1).fill(tick), 3 * tick]);
  await page.getByRole("button", { name: "Play World", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Playtest Forest Entryway" })).toBeVisible();

  // Establish a half-millisecond remainder before entering the first destination.
  await advance([0.5]);
  await page.keyboard.down("ArrowRight");
  // The crossing frame also has two queued ticks, which must not run in the new room.
  await walkToExit(88);

  for (const name of names.slice(1)) {
    const room = page.getByRole("dialog", { name: `Playtest ${name}`, exact: true });
    await expect(room).toBeVisible();
    await page.keyboard.up("ArrowRight");
    await page.keyboard.down("ArrowRight");

    // The average is 60 FPS, with individual frames slightly shorter and longer than a tick.
    const deltas = Array.from({ length: 12 }, (_, index) => (index % 2 ? 2 * tick - 16.5 : 16.5));
    const positions = await advance(deltas);
    expect.soft(positions, name).toEqual(deltas.map((_, index) => [89 + index, 13 + index]));

    if (name === names[1]) await walkToExit(positions.at(-1)[0]);
  }
  await page.keyboard.up("ArrowRight");
});

test("uses a standard gamepad to move and jump in Forest Entryway and stops on disconnect", async ({
  page,
  workspace,
}) => {
  const setGamepad = await mockStandardGamepad(page);
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play scene", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const player = dialog.getByRole("img", { name: "Player" });
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  const left = button("Move left");
  const right = button("Move right");
  const jump = button("A");
  const active = dialog.locator("[data-input-pressed]");
  const pollOptions = { intervals: [16, 32, 50] };
  await expect(player).toHaveCSS("--player-y", "104");

  await setGamepad({ x: 0.2 });
  await expect(active).toHaveCount(0);
  await expect(player).toHaveCSS("--player-x", "40");
  await setGamepad({ x: 0.8 });
  await expect(right).toHaveAttribute("data-input-pressed", "true");
  await expect(right).toHaveCSS("background-color", "rgb(196, 223, 160)");
  await expect.poll(() => playtestPosition(player, "x"), pollOptions).toBeGreaterThan(43);
  await setGamepad({ connected: false });
  await expect(active).toHaveCount(0);
  const stopped = await playtestPosition(player, "x");
  expect(stopped).toBeLessThan(88);
  expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([stopped]);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => playtestPosition(player, "x")).toBeLessThan(stopped);

  await button("Restart").press("Enter");
  await expect(player).toHaveCSS("--player-y", "104");
  await setGamepad({ held: [14, 0], x: 0.8 });
  await expect(left).toHaveAttribute("data-input-pressed", "true");
  await expect(jump).toHaveAttribute("data-input-pressed", "true");
  await expect(jump).toHaveCSS("background-color", "rgb(196, 223, 160)");
  await expect(right).not.toHaveAttribute("data-input-pressed");
  await expect.poll(() => playtestPosition(player, "x"), pollOptions).toBeLessThan(38);
  await expect.poll(() => playtestPosition(player, "y"), pollOptions).toBeLessThan(104);
  await setGamepad({ held: [14] });
  await expect(jump).not.toHaveAttribute("data-input-pressed");
  await expect(left).toHaveAttribute("data-input-pressed", "true");
  await setGamepad({});
  await expect(active).toHaveCount(0);

  const startPillColor = () =>
    dialog
      .locator(".scene-playtest-system .ui-action")
      .evaluate((node) => getComputedStyle(node, "::before").backgroundColor);
  const idlePillColor = await startPillColor();
  const startLabelColor = await button("Start (Pause)").evaluate(
    (node) => getComputedStyle(node).color,
  );
  await setGamepad({ held: [9] });
  await expect(button("Resume")).toBeVisible();
  const startPaused = button("Start (Resume)");
  await expect(startPaused).toHaveAttribute("data-input-pressed", "true");
  await expect(startPaused).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(startPaused).toHaveCSS("color", startLabelColor);
  await expect.poll(startPillColor).toBe("rgb(196, 223, 160)");
  const pausedX = await playtestPosition(player, "x");
  expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([pausedX]);
  await setGamepad({});
  await expect(active).toHaveCount(0);
  await expect.poll(startPillColor).toBe("rgb(196, 223, 160)");
  await setGamepad({ held: [9] });
  await expect(button("Pause")).toBeVisible();
  const startRunning = button("Start (Pause)");
  await expect(startRunning).toHaveAttribute("data-input-pressed", "true");
  await expect(startRunning).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect.poll(startPillColor).toBe("rgb(196, 223, 160)");
  await setGamepad({});
  await expect(startRunning).not.toHaveAttribute("data-input-pressed");
  await expect.poll(startPillColor).toBe(idlePillColor);
});

test("uses the left stick and D-pad for top-down gamepad movement in Sluice Walk", async ({
  page,
  workspace,
}) => {
  const setGamepad = await mockStandardGamepad(page);
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play scene", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Playtest Sluice Walk" });
  const player = dialog.getByRole("img", { name: "Player" });
  const up = dialog.getByRole("button", { name: "Move up", exact: true });
  const down = dialog.getByRole("button", { name: "Move down", exact: true });
  await expect(player).toHaveCSS("--player-y", "64");
  await setGamepad({ x: 0.5, y: -0.9 });
  await expect(up).toHaveAttribute("data-input-pressed", "true");
  await expect.poll(() => playtestPosition(player, "y")).toBeLessThan(64);
  await expect(player).toHaveCSS("--player-x", "16");

  const aboveSpawn = await playtestPosition(player, "y");
  await setGamepad({ held: [13] });
  await expect(down).toHaveAttribute("data-input-pressed", "true");
  await expect(up).not.toHaveAttribute("data-input-pressed");
  await expect.poll(() => playtestPosition(player, "y")).toBeGreaterThan(aboveSpawn);
});

test("crossing into a platformer clears the held gamepad direction until the next input", async ({
  page,
  workspace,
}) => {
  const setGamepad = await mockStandardGamepad(page);
  await openWorld(
    page,
    workspace,
    (p) => {
      p.scenes[0].exits[0].velocity = "reset";
      p.scenes[1].blockout.profile = "platformer";
    },
    "world-options",
  );
  await page.getByRole("button", { name: "Play World", exact: true }).click();
  await setGamepad({ held: [15] });
  const room = page.getByRole("dialog", { name: "Playtest Pump House" });
  await expect(room).toBeVisible();
  const player = room.getByRole("img", { name: "Player", exact: true });
  await expect.poll(() => playtestPosition(player, "y")).toBeGreaterThan(40);
  await expect(player).toHaveCSS("--player-x", "16");
  await setGamepad({});
  await expect(room.getByRole("button", { name: "Move right" })).not.toHaveAttribute(
    "data-input-pressed",
  );
  await setGamepad({ held: [15] });
  await expect.poll(() => playtestPosition(player, "x")).toBeGreaterThan(16);
});

test("matches the SN30 Pro's printed face buttons in Forest Entryway", async ({
  page,
  workspace,
}) => {
  const setGamepad = await mockStandardGamepad(page, "SN30 Pro (STANDARD GAMEPAD)");
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play scene", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const player = dialog.getByRole("img", { name: "Player" });
  const a = dialog.getByRole("button", { name: "A", exact: true });
  const b = dialog.getByRole("button", { name: "B", exact: true });
  await expect(player).toHaveCSS("--player-y", "104");

  await setGamepad({ held: [0] });
  await expect(b).toHaveAttribute("data-input-pressed", "true");
  await expect(b).toBeDisabled();
  await expect(a).not.toHaveAttribute("data-input-pressed");
  expect(await playtestPositionsAcrossFrames(player, "y")).toEqual([104]);

  await setGamepad({ held: [1] });
  await expect(a).toHaveAttribute("data-input-pressed", "true");
  await expect(b).not.toHaveAttribute("data-input-pressed");
  await expect.poll(() => playtestPosition(player, "y")).toBeLessThan(104);
});

test("jumps on Space press with a gameplay button focused", async ({ page, workspace }) => {
  await mockStandardGamepad(page);
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Forest Entryway", exact: true })).toBeFocused();
  await sceneCommands(page).getByRole("button", { name: "Play scene", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const player = dialog.getByRole("img", { name: "Player" });
  await expect(player).toHaveCSS("--player-y", "104");

  await dialog.getByRole("button", { name: "A", exact: true }).focus();
  await page.keyboard.down("Space");
  await expect.poll(() => playtestPosition(player, "y")).toBeLessThan(104);
  await expect.poll(() => playtestPositionsAcrossFrames(player, "y")).toEqual([80]);
  await page.keyboard.up("Space");
  expect(await playtestPositionsAcrossFrames(player, "y")).toEqual([80]);
  const startX = await playtestPosition(player, "x");
  await page.keyboard.press("a");
  await expect.poll(() => playtestPosition(player, "x")).toBeLessThan(startX);
  const leftX = await playtestPosition(player, "x");
  await page.keyboard.press("d");
  await expect.poll(() => playtestPosition(player, "x")).toBeGreaterThan(leftX);
});

test("gameplay keys keep pointer focus quiet and Tab still identifies the active control", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  const launch = sceneCommands(page).getByRole("button", { name: "Play scene", exact: true });
  await launch.click();
  const play = page.getByRole("dialog");
  const view = play.getByRole("region", { name: "Playtest view" });
  await expect(view).toBeFocused();
  for (const key of ["ArrowRight", "a", "Space"]) {
    await page.keyboard.press(key);
    await expect(view).toHaveCSS("outline-style", "none");
  }
  const left = play.getByRole("button", { name: "Move left", exact: true });
  await left.click();
  await page.keyboard.press("d");
  await expect(left).toHaveCSS("outline-style", "none");
  await expect(view).toHaveCSS("outline-style", "none");
  await page.keyboard.press("Tab");
  await expect(play.locator("button:focus")).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Escape");
  await expect(launch).toBeFocused();
  await expect(launch).toHaveCSS("outline-style", "solid");
});

test("clicking either resume control returns focus for a Space jump", async ({
  page,
  workspace,
}) => {
  await mockStandardGamepad(page);
  await openWorld(page, workspace, undefined, "forest-path");
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Forest Entryway", exact: true })).toBeFocused();
  await sceneCommands(page).getByRole("button", { name: "Play scene", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
  const view = dialog.getByRole("region", { name: "Playtest view" });
  const player = dialog.getByRole("img", { name: "Player" });
  const button = (name) => dialog.getByRole("button", { name, exact: true });

  for (const [pause, resume] of [
    ["Pause", "Resume"],
    ["Start (Pause)", "Start (Resume)"],
  ]) {
    await button("Restart").click();
    await expect(player).toHaveCSS("--player-y", "104");
    await button(pause).click();
    await button(resume).click();
    await expect(view).toBeFocused();
    await page.keyboard.down("Space");
    await expect.poll(() => playtestPosition(player, "y")).toBeLessThan(104);
    await page.keyboard.up("Space");

    await button(pause).press("Space");
    await expect(button(resume)).toBeFocused();
    await button(resume).press("Space");
    await expect(button(pause)).toBeFocused();
  }
});

async function playtestTouches(page, dialog) {
  const client = await page.context().newCDPSession(page);
  return {
    touch: (type, touchPoints) => client.send("Input.dispatchTouchEvent", { type, touchPoints }),
    center: async (name, id) => {
      const { x, y, width, height } = await dialog
        .getByRole("button", { name, exact: true })
        .boundingBox();
      return { id, x: x + width / 2, y: y + height / 2 };
    },
    detach: () => client.detach(),
  };
}

test.describe("simultaneous platformer touch controls", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("a second finger stops and saves a recording while Right is held", async ({
    page,
    workspace,
  }) => {
    await mockStandardGamepad(page);
    await openWorld(page, workspace, undefined, "forest-path");
    await page.getByRole("button", { name: "Open scene", exact: true }).tap();
    await sceneCommands(page).getByRole("button", { name: "Play scene", exact: true }).tap();
    const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
    const player = dialog.getByRole("img", { name: "Player" });
    const timer = dialog.getByRole("timer", { name: "Elapsed playtest time" });
    const button = (name) => dialog.getByRole("button", { name, exact: true });
    await button("Record").tap();
    const { touch, center, detach } = await playtestTouches(page, dialog);
    const right = await center("Move right", 1);
    const stop = await center("Stop recording", 2);
    await touch("touchStart", [right]);
    await expect
      .poll(() => playtestPosition(player, "x"), { intervals: [16, 32, 50] })
      .toBeGreaterThan(42);
    await touch("touchStart", [right, stop]);
    await expect(button("Replay")).toBeDisabled();
    await touch("touchEnd", [stop]);
    await expect(button("Replay")).toBeEnabled();
    const stoppedX = await playtestPosition(player, "x");
    const duration = await timer.getAttribute("data-ticks");
    expect(stoppedX).toBeLessThan(88);
    expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([stoppedX]);
    await expect(timer).toHaveAttribute("data-ticks", duration);
    await touch("touchEnd", [right]);
    await detach();

    await button("Replay").press("Enter");
    await expect(dialog.getByText("Replay complete", { exact: true })).toBeVisible();
    await expect(timer).toHaveAttribute("data-ticks", duration);
    expect(await playtestPosition(player, "x")).toBe(stoppedX);

    await button("Play live").click();
    await button("Record").click();
    await expect
      .poll(async () => Number(await timer.getAttribute("data-ticks")))
      .toBeGreaterThan(0);
    await button("Stop recording").press("Space");
    await expect(button("Replay")).toBeEnabled();
  });

  test("holds either D-pad direction across a second-finger A press and stops on release or cancellation", async ({
    page,
    workspace,
  }) => {
    await mockStandardGamepad(page);
    await openWorld(page, workspace, undefined, "forest-path");
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").tap();
    await button("Play scene").tap();
    const dialog = page.getByRole("dialog", { name: "Playtest Forest Entryway" });
    const player = dialog.getByRole("img", { name: "Player" });
    await expectGbcControlsToFit(dialog, true);

    await button("Start (Pause)").tap();
    await expect(button("Move right")).toBeDisabled();
    await expect(button("A")).toBeDisabled();
    await button("Resume").tap();
    await expect(button("Start (Pause)")).toBeVisible();
    await expect(button("Move right")).toBeEnabled();
    const { touch, center, detach } = await playtestTouches(page, dialog);
    const position = (axis) => playtestPosition(player, axis);
    const pollOptions = { intervals: [16, 32, 50] };
    for (const [direction, sign, release, viewport] of [
      ["right", 1, "touchEnd", { width: 1024, height: 768 }],
      ["left", -1, "touchEnd", { width: 1024, height: 768 }],
      ["left", -1, "touchCancel", { width: 1024, height: 768 }],
      ["right", 1, "touchEnd", { width: 1280, height: 720 }],
    ]) {
      await page.setViewportSize(viewport);
      await button("Restart").tap();
      await expect(player).toHaveCSS("--player-x", "40");
      await expect(player).toHaveCSS("--player-y", "104");

      const movement = await center(`Move ${direction}`, 1);
      const a = await center("A", 2);
      await touch("touchStart", [movement]);
      await expect
        .poll(async () => sign * ((await position("x")) - 40), pollOptions)
        .toBeGreaterThan(2);
      await touch("touchStart", [movement, a]);
      // Release only A. The other finger is still on the D-pad.
      await touch("touchEnd", [a]);
      const afterJumpRelease = await position("x");
      await expect.poll(() => position("y"), pollOptions).toBeLessThan(104);
      await expect
        .poll(async () => sign * ((await position("x")) - afterJumpRelease), pollOptions)
        .toBeGreaterThan(2);

      await touch(release, release === "touchEnd" ? [movement] : []);
      const afterMovementRelease = await position("x");
      expect(afterMovementRelease).toBeGreaterThan(0);
      expect(afterMovementRelease).toBeLessThan(88);
      expect(await playtestPositionsAcrossFrames(player, "x")).toEqual([afterMovementRelease]);
    }
    await detach();

    await button("Close playtest").tap();
    await expect(dialog).toBeHidden();
    await expect(button("Play scene")).toBeFocused();
  });
});

test("held face and system keys keep distinct feedback across device sizes @platform-parity", async ({
  page,
  workspace,
}, info) => {
  const gamepad = await mockStandardGamepad(page);
  await openWorld(page, workspace, undefined, "forest-path");
  await controlPlayClock(page);
  await page.getByRole("button", { name: "Play World", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: /Playtest Forest/ });
  const key = (id) => dialog.locator('[data-gameplay-input="' + id + '"]');
  const a = key("a"),
    b = key("b"),
    select = key("select");
  await expect(b).toBeDisabled();
  await expect(select).toBeDisabled();
  const cap = () => select.evaluate((node) => getComputedStyle(node, "::before").backgroundColor);
  const idle = await cap();
  const resting = await b.evaluate((node) => [
    getComputedStyle(node).backgroundColor,
    getComputedStyle(node).borderColor,
  ]);
  for (const [width, arm, diameter] of [
    [1024, 32, 46],
    [390, 28, 38],
    [350, 24, 31],
  ]) {
    await page.setViewportSize({ width, height: 768 });
    await expect(a).toHaveCSS("width", diameter + "px");
    await expect(key("up")).toHaveCSS("width", arm + "px");
    await gamepad({ held: [0, 1, 8] });
    await page.clock.runFor(50);
    await expect(a).toBeEnabled();
    for (const target of [a, b, select])
      await expect(target).toHaveAttribute("data-input-pressed", "true");
    await expect(a).toHaveCSS("background-color", "rgb(196, 223, 160)");
    await expect(a).toHaveCSS("color", "rgb(20, 26, 27)");
    await expect(b).toHaveCSS("border-color", "rgb(196, 223, 160)");
    await expect(b).toHaveCSS("background-color", resting[0]);
    await expect.poll(cap).toBe("rgb(196, 223, 160)");
    await expect(dialog.getByRole("button", { name: "Start (Pause)", exact: true })).toBeVisible();
    const controls = dialog.locator(".scene-playtest-controls");
    await controls.screenshot({ path: info.outputPath("held-" + width + ".png") });
    await gamepad({});
    await page.clock.runFor(50);
    await expect(a).toBeEnabled();
    for (const target of [a, b, select])
      await expect(target).not.toHaveAttribute("data-input-pressed");
    await expect(b).toHaveCSS("border-color", resting[1]);
    await expect.poll(cap).toBe(idle);
    await controls.screenshot({ path: info.outputPath("idle-" + width + ".png") });
  }
});
