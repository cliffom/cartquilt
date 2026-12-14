import { expect, openWorld, test } from "./fixtures.mjs";
import { chooseEditingMode, editingMode, sceneSaveState } from "./helpers/scene-controls.mjs";
import { controlTab, desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { snapshot } from "./helpers/project.mjs";
import { historyButton } from "./helpers/history.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const canvas = (page, mode = "Blockout") =>
  page.getByLabel((mode === "Sprites" ? "Sprite" : mode) + " canvas", { exact: true });
const selection = ["Copy", "Cut", "Duplicate", "Paste", "Clear"];

async function start(page, workspace, size = desktopSizes[0]) {
  await page.setViewportSize(size);
  await openWorld(page, workspace);
  await button(page, "Open scene").press("Enter");
  await expect(editingMode(page)).toBeVisible();
}

for (const size of desktopSizes) {
  test(`three stops each way and all editing commands at ${size.width} @platform-parity`, async ({
    page,
    workspace,
    browserName,
  }) => {
    await start(page, workspace, size);
    const tab = controlTab(browserName);
    const original = await snapshot(page);
    const plane = page.locator(".blockout-plane");
    const bounds = await plane.boundingBox();
    const tools = page.getByRole("toolbar", { name: "Editing tools" });
    const history = page.getByRole("toolbar", { name: "Edit history and saving" });
    const compact = size.width === 1024;
    for (const mode of ["Blockout", "Artwork", "Sprites"]) {
      await chooseEditingMode(page, mode, "keyboard");
      const active = editingMode(page);
      await active.focus();
      const entry = tools.locator('button[tabindex="0"]:visible');
      await page.keyboard.press(tab);
      await expectKeyboardFocus(entry);
      await page.keyboard.press(tab);
      await expectKeyboardFocus(historyButton(page, "Undo"));
      await page.keyboard.press(tab);
      await expectKeyboardFocus(canvas(page, mode));
      for (const target of [historyButton(page, "Undo"), entry, active]) {
        await page.keyboard.press("Shift+" + tab);
        await expectKeyboardFocus(target);
      }
      await page.keyboard.press(tab);
      await page.keyboard.press("Home");
      const commands = [
        "Select / move",
        "Marquee",
        ...(mode === "Sprites"
          ? ["Move", "Eraser", "Place sprite"]
          : [
              "Eyedropper",
              "Brush",
              "Eraser",
              "Freehand",
              "Rectangle",
              "Contiguous fill",
              "Fill selection",
            ]),
        ...(compact ? ["Selection options"] : selection),
      ];
      for (const name of commands) {
        const action = button(tools, name);
        await expect(action).toBeFocused();
        if (await action.isDisabled()) await expect(action).toHaveAccessibleDescription(/.+/);
        await page.keyboard.press("ArrowRight");
      }
      await expect(button(tools, "Select / move")).toBeFocused();
      await page.keyboard.press("ArrowLeft");
      await expect(button(tools, commands.at(-1))).toBeFocused();
      await page.keyboard.press(tab);
      for (const name of ["Undo", "Redo", "Save " + mode.toLowerCase()]) {
        const action = button(history, name);
        await expect(action).toBeFocused();
        await expect(action).toBeDisabled();
        await expect(action).toHaveAccessibleDescription(/.+/);
        await page.keyboard.press("Enter");
        await page.keyboard.press("Space");
        await page.keyboard.press("ArrowRight");
      }
      await expect(historyButton(page, "Undo")).toBeFocused();
      expect((await page.locator(".scene-options").boundingBox()).height).toBe(48);
      expect(await plane.boundingBox()).toEqual(bounds);
    }
    expect(await snapshot(page)).toEqual(original);
  });
}

test("selection overflow, keyboard reasons, resize and removal preserve focus @platform-parity", async ({
  page,
  workspace,
  browserName,
}) => {
  await start(page, workspace);
  const key = controlTab(browserName);
  await editingMode(page).press(key);
  await page.keyboard.press("End");
  const options = button(page, "Selection options");
  await expectKeyboardFocus(options);
  await page.keyboard.press("Space");
  const menu = page.getByRole("toolbar", { name: "Selection commands" });
  await options.hover();
  await expect(options.locator("..").getByRole("tooltip", { includeHidden: true })).toHaveCSS(
    "display",
    "none",
  );
  for (const name of selection) {
    const action = button(menu, name);
    await expectKeyboardFocus(action);
    await expect(action).toBeDisabled();
    await expect(action).toHaveAccessibleDescription(/.+/);
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
  }
  await page.keyboard.press("ArrowUp");
  await expect(button(menu, "Clear")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(menu.getByRole("tooltip")).toContainText("Use Select / move");
  await expect(menu.getByRole("tooltip")).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expectKeyboardFocus(options);
  await page.keyboard.press("Enter");
  await expect(button(menu, "Copy")).toBeFocused();
  await page.setViewportSize(desktopSizes[2]);
  await expect(options).toHaveCount(0);
  await expectKeyboardFocus(button(page, "Copy"));
  await page.keyboard.press("End");
  await expect(button(page, "Clear")).toBeFocused();
  await page.setViewportSize(desktopSizes[0]);
  await expectKeyboardFocus(options);
  await page.keyboard.press("Enter");
  await page.keyboard.press("End");
  await expectKeyboardFocus(button(menu, "Clear"));
  await page.setViewportSize(desktopSizes[2]);
  await expect(options).toHaveCount(0);
  await expectKeyboardFocus(button(page, "Clear"));
  await page.setViewportSize(desktopSizes[0]);
  await expectKeyboardFocus(options);
  await page.keyboard.press(key);
  await expectKeyboardFocus(historyButton(page, "Undo"));
  await page.setViewportSize(desktopSizes[2]);
  await expectKeyboardFocus(historyButton(page, "Undo"));
});

test("keyboard-only terrain editing, history and save with an open popover @platform-parity", async ({
  page,
  workspace,
  browserName,
}) => {
  await start(page, workspace);
  const tab = controlTab(browserName);
  const url = page.url();
  const grid = canvas(page);
  const water = button(page, "Water");
  const press = (key) => page.keyboard.press(key);
  const travel = async (target, reverse = false) => {
    for (let i = 0; i < 30 && !(await target.evaluate((el) => el === document.activeElement)); i++)
      await press((reverse ? "Shift+" : "") + tab);
    await expectKeyboardFocus(target);
  };
  await travel(editingMode(page));
  for (let i = 0; i < 3; i++) await press(tab);
  await expectKeyboardFocus(grid);
  await travel(water);
  await press("Space");
  await expect(water).toHaveAttribute("aria-pressed", "true");
  await travel(grid, true);
  for (const key of ["ArrowRight", "ArrowDown", "Enter", "v", "Enter", "Shift+ArrowRight"])
    await press(key);
  const undo = historyButton(page, "Undo");
  await expect(undo).toHaveAccessibleName("Undo move · Blockout");
  await press("m");
  await expect(button(page, "Marquee")).toHaveAttribute("aria-pressed", "true");
  await press("Shift+" + tab);
  await expectKeyboardFocus(undo);
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(undo).toHaveAccessibleName("Undo paint terrain · Blockout");
  await press("Shift+" + tab);
  await press("End");
  await press("Enter");
  await expect(button(page, "Copy")).toBeFocused();
  await press("Control+Shift+z");
  await expect(undo).toHaveAccessibleName("Undo move · Blockout");
  await press("Control+z");
  await expect(undo).toHaveAccessibleName("Undo paint terrain · Blockout");
  await press("Control+y");
  await press("Control+s");
  await expect(sceneSaveState(page)).toHaveText("Saved");
  await press("Escape");
  await expectKeyboardFocus(button(page, "Selection options"));
  await press(tab);
  await press("End");
  const save = button(page, "Save blockout");
  await expectKeyboardFocus(save);
  await expect(save).toHaveAccessibleDescription("No changes to save.");
  await press("Backspace");
  await expect(page).toHaveURL(url);
  expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual([
    { kind: "water", x: 2, y: 1, width: 1, height: 1 },
  ]);
});

test("leaving compact selection releases canvas shortcuts @platform-parity", async ({
  page,
  workspace,
  browserName,
}) => {
  await start(page, workspace);
  const tab = controlTab(browserName);
  await button(page, "Selection options").press("Enter");
  await expect(button(page, "Copy")).toBeFocused();
  await page.keyboard.press(tab);
  await expectKeyboardFocus(historyButton(page, "Undo"));
  await expect(button(page, "Copy")).toBeHidden();
  await page.keyboard.press(tab);
  await expectKeyboardFocus(canvas(page));
  await page.keyboard.press("m");
  await expect(button(page, "Marquee")).toHaveAttribute("aria-pressed", "true");
});

test("World and Scene toolbars leave native popovers and zoom limits operable @platform-parity", async ({
  page,
  workspace,
  browserName,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace);
  const tab = controlTab(browserName);
  const press = (key) => page.keyboard.press(key);
  await button(page, "Fit all scenes in view").press("ArrowRight");
  await expectKeyboardFocus(button(page, "Export World to Tiled"));
  await press("ArrowRight");
  await expectKeyboardFocus(button(page, "World settings"));
  await press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await press("Escape");
  await expectKeyboardFocus(button(page, "World settings"));
  await press("End");
  await expectKeyboardFocus(button(page, "Playtest routes"));
  await press(tab);
  await expect(page.getByLabel("World map canvas")).toBeFocused();
  await button(page, "Open scene").press("Enter");
  await button(page, "Inspector").press("Home");
  await expectKeyboardFocus(button(page, "Export scene"));
  await press("Enter");
  await press(tab);
  const tiled = button(page, "Export to Tiled");
  await expectKeyboardFocus(tiled);
  await press("ArrowRight");
  await expect(tiled).toBeFocused();
  await press("Escape");
  await expectKeyboardFocus(button(page, "Export scene"));
  await press("ArrowRight");
  await expectKeyboardFocus(button(page, "Scene settings"));
  await press("ArrowRight");
  await expectKeyboardFocus(button(page, "Play scene"));
  const zoom = button(page, "Zoom out");
  await zoom.press("Home");
  for (let i = 0; i < 3; i++) await press("Enter");
  await expect(zoom).toBeDisabled();
  await expectKeyboardFocus(button(page, "Zoom in"));
  await press("End");
  await expectKeyboardFocus(button(page, "Fit scene"));
  await press("Space");
  await expect(zoom).toBeEnabled();
  await press("ArrowRight");
  await expectKeyboardFocus(zoom);
});

test("a command appearing and disappearing on Artwork keeps the toolbar entry @platform-parity", async ({
  page,
  workspace,
  browserName,
}) => {
  await page.setViewportSize(desktopSizes[2]);
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.tileLayers = [{ id: "base", name: "Base", tiles: [] }];
  });
  await button(page, "Open scene").press("Enter");
  await chooseEditingMode(page, "Artwork", "keyboard");
  await editingMode(page).press(controlTab(browserName));
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  const include = button(page, "Include terrain");
  await expect(include).toBeVisible();
  await button(page, "Fill selection").press("ArrowRight");
  await expectKeyboardFocus(include);
  await page.keyboard.press("Space");
  await expect(include).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("b");
  await expect(include).toHaveCount(0);
  await expectKeyboardFocus(button(page, "Copy"));
  await page.keyboard.press(controlTab(browserName));
  await expectKeyboardFocus(historyButton(page, "Undo"));
});

test("forced colors retain the pressed edge and unavailable focus", async ({ page, workspace }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await start(page, workspace);
  const brush = button(page, "Brush");
  await expect(brush).toHaveAttribute("aria-pressed", "true");
  await expect(brush).toHaveCSS("border-bottom-width", "3px");
  await historyButton(page, "Undo").press("Home");
  await expectKeyboardFocus(historyButton(page, "Undo"));
  await expect(historyButton(page, "Undo")).toHaveCSS("opacity", "1");
});

for (const mode of ["Artwork", "Sprites"]) {
  test(`keyboard authoring and scoped save in ${mode} @platform-parity`, async ({
    page,
    workspace,
    browserName,
  }) => {
    await page.setViewportSize(desktopSizes[0]);
    await openWorld(page, workspace, ({ scenes: [room] }) => {
      room.tileLayers = [{ id: "base", name: "Base", tiles: [] }];
    });
    await button(page, "Open scene").press("Enter");
    await chooseEditingMode(page, mode, "keyboard");
    const tab = controlTab(browserName);
    const press = (key) => page.keyboard.press(key);
    for (let i = 0; i < 3; i++) await press(tab);
    const grid = canvas(page, mode);
    await expectKeyboardFocus(grid);
    const sprite = mode === "Sprites";
    const choice = page.locator(
      sprite ? '[data-sprite-id="starter:courier"]' : '[data-tile-id="rug"]',
    );
    await expect(choice).toBeVisible();
    for (let i = 0; i < 30 && !(await choice.evaluate((el) => el === document.activeElement)); i++)
      await press(tab);
    await expectKeyboardFocus(choice);
    await press("Enter");
    for (let i = 0; i < 30 && !(await grid.evaluate((el) => el === document.activeElement)); i++)
      await press("Shift+" + tab);
    await expectKeyboardFocus(grid);
    for (const key of ["ArrowRight", "ArrowDown", "Enter", "Control+z", "Control+Shift+z"])
      await press(key);
    const undo = historyButton(page, "Undo");
    await expect(undo).toBeEnabled();
    for (const key of ["v", "m", "Shift+" + tab, "End"]) await press(key);
    const save = button(page, "Save " + mode.toLowerCase());
    await expectKeyboardFocus(save);
    await press("Space");
    await expect(sceneSaveState(page)).toHaveText("Saved");
    await expectKeyboardFocus(save);
    const room = (await snapshot(page)).project.scenes[0];
    if (sprite) expect(room.actors).toHaveLength(2);
    else
      expect(room.tileLayers[0].tiles).toEqual([{ x: 1, y: 1, width: 1, height: 1, tile: "rug" }]);
  });
}

test("suspended command popovers return to their visible launcher @platform-parity", async ({
  page,
  workspace,
  browserName,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.entrances = [{ id: "arrival", name: "Arrival", x: 0, y: 0 }];
  });
  await button(page, "Open scene").press("Enter");
  for (const [label, action] of [
    ["Selection options", "Copy"],
    ["Export scene", "Export to Tiled"],
    ["Play from entrance", "Arrival"],
  ]) {
    const trigger = button(page, label);
    await trigger.press("Enter");
    if (label !== "Selection options") await page.keyboard.press(controlTab(browserName));
    const inside = button(page, action);
    await expectKeyboardFocus(inside);
    await page.setViewportSize({ width: 1023, height: 768 });
    await expect(page.locator(".scene-width-gate h2")).toBeFocused();
    await page.setViewportSize(desktopSizes[0]);
    await expect(inside).toBeHidden();
    await expectKeyboardFocus(trigger);
    await page.keyboard.press("m");
    await expect(button(page, "Marquee")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("v");

    // Clicking the padding can blur a button without light-dismissing the popover.
    await trigger.press("Enter");
    const popup = page.locator('[role="toolbar"] [popover]:popover-open');
    await popup.click({ position: { x: 3, y: 6 } });
    await expect(inside).toBeVisible();
    await page.setViewportSize({ width: 1023, height: 768 });
    await expect(page.locator(".scene-width-gate h2")).toBeFocused();
    await expect(popup).toHaveCount(0);
    await page.setViewportSize(desktopSizes[0]);
    await expect(inside).toBeHidden();
    await expect(trigger).toBeFocused();
    await page.keyboard.press("m");
    await expect(button(page, "Marquee")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("v");
  }
});

test("World toolbar Backspace stays in the current desk @platform-parity", async ({
  page,
  workspace,
}) => {
  await start(page, workspace);
  await button(page, "World map").press("Enter");
  await button(page, "Fit all scenes in view").press("ArrowRight");
  const command = button(page, "Export World to Tiled");
  await expectKeyboardFocus(command);
  const path = page.url();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("ArrowRight");
  await expectKeyboardFocus(button(page, "World settings"));
  await expect(page).toHaveURL(path);
});

test("expanded commands retain focus across a direct suspension @platform-parity", async ({
  page,
  workspace,
}) => {
  await start(page, workspace, desktopSizes[2]);
  const clear = button(page, "Clear");
  const options = button(page, "Selection options");
  await button(page, "Marquee").press("End");
  await expectKeyboardFocus(clear);
  for (const size of [desktopSizes[2], desktopSizes[0]]) {
    await page.setViewportSize({ width: 1023, height: 768 });
    await expect(page.locator(".scene-width-gate h2")).toBeFocused();
    await page.setViewportSize(size);
    await expectKeyboardFocus(size === desktopSizes[2] ? clear : options);
  }
});

test("sprite commands distinguish saving from an unconfirmed write @platform-parity", async ({
  page,
  workspace,
}) => {
  await start(page, workspace, desktopSizes[2]);
  await chooseEditingMode(page, "Sprites", "keyboard");
  await page.locator(".scene-actor").first().press("Enter");
  const x = page.getByLabel("X (px)", { exact: true });
  await x.fill("74");
  await x.press("Enter");
  const save = button(page, "Save sprites");
  const commands = [button(page, "Marquee"), button(page, "Copy"), historyButton(page, "Undo")];
  let requests = 0;
  const blocked = Promise.withResolvers();
  await page.route("**/scenes/willow-bank/actions", async (route) => {
    if (++requests <= 2) {
      await blocked.promise;
      return route.abort();
    }
    await route.continue();
  });
  await save.press("Enter");
  await expect.poll(() => requests).toBe(1);
  await expect(save).toBeDisabled();
  for (const command of commands) {
    await expect(command).toBeDisabled();
    await expect(command).toHaveAccessibleDescription("Wait for the save to finish.");
  }
  blocked.resolve();
  await expect.poll(() => requests).toBe(2);
  await expect(save).toBeEnabled();
  for (const command of commands) {
    await expect(command).toBeDisabled();
    await expect(command).toHaveAccessibleDescription("Confirm the pending sprite save first.");
  }
  await save.press("Enter");
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect(requests).toBe(3);
  expect((await snapshot(page)).project.scenes[0].actors[0].x).toBe(74);
});
