import { expect } from "../fixtures.mjs";

export async function expectPlaytestToFit(dialog) {
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("region", { name: "Playtest view" })).toBeInViewport({ ratio: 1 });
  expect(
    await dialog.evaluate((node) => [
      node.scrollWidth - node.clientWidth,
      node.scrollHeight - node.clientHeight,
    ]),
  ).toEqual([0, 0]);
  const device = dialog.locator(".scene-playtest-device-scroll");
  const [modalBounds, deviceBounds] = await Promise.all([
    dialog.boundingBox(),
    device.boundingBox(),
  ]);
  // WebKit can round the modal's overflow clip by a fraction of a CSS pixel.
  expect(deviceBounds.y).toBeGreaterThanOrEqual(modalBounds.y - 1);
  expect(deviceBounds.y + deviceBounds.height).toBeLessThanOrEqual(
    modalBounds.y + modalBounds.height + 1,
  );
  expect(await device.evaluate((node) => node.scrollHeight - node.clientHeight)).toBe(0);
}

export async function expectGbcControlsToFit(dialog, platformer) {
  const view = dialog.getByRole("region", { name: "Playtest view" });
  const header = dialog.locator("header");
  const pad = dialog.getByRole("group", { name: "D-pad" });
  const faces = dialog.getByRole("group", { name: "Face buttons" });
  const up = pad.getByRole("button", { name: "Move up", exact: true });
  const left = dialog.getByRole("button", { name: "Move left", exact: true });
  const right = dialog.getByRole("button", { name: "Move right", exact: true });
  const down = pad.getByRole("button", { name: "Move down", exact: true });
  const a = faces.getByRole("button", { name: "A", exact: true });
  const b = faces.getByRole("button", { name: "B", exact: true });
  const select = dialog.getByRole("button", { name: "Select", exact: true });
  const start = dialog.getByRole("button", { name: "Start (Pause)", exact: true });
  const controls = dialog.getByRole("button", { name: "Keyboard shortcuts", exact: true });
  const info = dialog.getByRole("button", { name: "Open playtest info", exact: true });
  const run = dialog.getByRole("region", { name: "Run", exact: true });
  const runActions = run.locator(".scene-playtest-run-actions").getByRole("button");
  await expectPlaytestToFit(dialog);
  const playback = run.getByRole("group", { name: "Playback" });
  await expect(playback.getByRole("button")).toHaveText(["", ""]);
  await expect(playback.getByRole("button").first()).toHaveAccessibleName("Pause");
  await expect(playback.getByRole("button").last()).toHaveAccessibleName("Restart");
  const closeButton = header.getByRole("button", { name: "Close playtest", exact: true });
  const viewButton = header.getByRole("button", { name: /^Playtest view:/ });
  await expect(header.getByRole("button")).toHaveText(["", ""]);
  await expect(viewButton.locator("svg.lucide-chevron-down")).toBeVisible();
  await expect(viewButton).toHaveAttribute("aria-haspopup", "menu");
  await expect(header.getByRole("button").last()).toHaveAccessibleName("Close playtest");
  await expect(closeButton.locator("svg.lucide-x")).toBeVisible();
  await expect(closeButton).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const playbackBounds = await playback.boundingBox();
  const headerBounds = await header.boundingBox();
  expect(playbackBounds.y).toBeGreaterThanOrEqual(headerBounds.y + headerBounds.height);
  await expect(controls).toHaveAttribute("aria-expanded", "false");
  await expect(runActions).toHaveText(["", ""]);
  await expect(runActions.nth(0)).toHaveAccessibleName("Record");
  await expect(runActions.nth(1)).toHaveAccessibleName("Replay");
  await expect(faces.getByRole("button")).toHaveText(["B", "A"]);
  await expect(b).toBeDisabled();
  await expect(select).toBeDisabled();
  const [selectBounds, infoBounds, startBounds] = await Promise.all(
    [select, info, start].map((button) => button.boundingBox()),
  );
  await expect(controls.locator("svg.lucide-circle-question-mark")).toBeVisible();
  expect(selectBounds.x + selectBounds.width).toBeLessThan(startBounds.x);
  expect(infoBounds.x + infoBounds.width / 2).toBeCloseTo(
    (selectBounds.x + startBounds.x + startBounds.width) / 2,
  );
  expect(infoBounds.y + infoBounds.height).toBeLessThanOrEqual(selectBounds.y);
  for (const [button, disabled] of [
    [up, platformer],
    [down, platformer],
    [a, !platformer],
  ]) {
    if (disabled) await expect(button).toBeDisabled();
    else await expect(button).toBeEnabled();
  }
  for (const button of [
    closeButton,
    viewButton,
    ...(await playback.getByRole("button").all()),
    up,
    left,
    right,
    down,
    b,
    a,
    select,
    start,
    controls,
    info,
    ...(await runActions.all()),
  ]) {
    await expect(button).toBeInViewport({ ratio: 1 });
    const bounds = await button.boundingBox();
    const minimum = [closeButton, viewButton, up, left, right, down].includes(button) ? 32 : 44;
    expect(bounds.height).toBeGreaterThanOrEqual(minimum);
    expect(bounds.width).toBeGreaterThanOrEqual(minimum);
  }

  const stage = await view.boundingBox();
  const leftBounds = await left.boundingBox();
  const rightBounds = await right.boundingBox();
  const aBounds = await a.boundingBox();
  const bBounds = await b.boundingBox();
  const recordBounds = await runActions.first().boundingBox();
  expect(playbackBounds.y + playbackBounds.height).toBeLessThan(recordBounds.y);
  expect(playbackBounds.x).toBe(recordBounds.x);
  const shellBounds = await dialog.locator(".scene-playtest-shell").boundingBox();
  expect(recordBounds.x).toBeGreaterThan(shellBounds.x + shellBounds.width);
  const readout = dialog.getByRole("region", { name: "Run readout" });
  await expect(readout.getByRole("timer")).toHaveCSS("font-variant-numeric", "tabular-nums");
  expect((await readout.boundingBox()).y).toBeGreaterThanOrEqual(stage.y + stage.height);
  expect(bBounds.y).toBeGreaterThan(aBounds.y);
  expect(leftBounds.x).toBeLessThan(stage.x);
  expect(leftBounds.x + leftBounds.width).toBeLessThan(rightBounds.x);
  expect(rightBounds.x + rightBounds.width).toBeLessThan(stage.x + stage.width / 2);
  expect((await up.boundingBox()).x).toBe(leftBounds.x + leftBounds.width);
  expect((await down.boundingBox()).x).toBe(leftBounds.x + leftBounds.width);
  expect(bBounds.x + bBounds.width).toBeLessThan(aBounds.x);
  expect(bBounds.x).toBeGreaterThan(stage.x + stage.width / 2);
  expect(aBounds.x + aBounds.width).toBeGreaterThan(stage.x + stage.width);
  expect(aBounds.y).toBeGreaterThan(stage.y + stage.height);
}

export async function mockStandardGamepad(page, id = "Test controller") {
  await page.addInitScript((id) => {
    // Keep live controllers on the host out of automated keyboard and touch input.
    let gamepad = null;
    navigator.getGamepads = () => [gamepad];
    window.setPlaytestGamepad = ({ x = 0, y = 0, held = [], connected = true }) => {
      gamepad = connected
        ? {
            index: 0,
            id,
            connected,
            mapping: "standard",
            axes: [x, y, 0, 0],
            buttons: Array.from({ length: 17 }, (_, index) => ({
              pressed: held.includes(index),
              value: Number(held.includes(index)),
              touched: held.includes(index),
            })),
          }
        : null;
    };
  }, id);
  return (input) => page.evaluate((input) => window.setPlaytestGamepad(input), input);
}

export function playtestPosition(player, axis) {
  return player.evaluate(
    (node, property) => Number(node.style.getPropertyValue(property)),
    `--player-${axis}`,
  );
}

export function playtestPositionsAcrossFrames(player, axis) {
  return player.evaluate(async (node, property) => {
    const positions = new Set();
    for (let frame = 0; frame < 8; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      positions.add(Number(node.style.getPropertyValue(property)));
    }
    return [...positions];
  }, `--player-${axis}`);
}
