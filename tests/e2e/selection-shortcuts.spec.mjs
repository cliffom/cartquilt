import { expect, openWorld, test } from "./fixtures.mjs";
import { artworkTile } from "./helpers/artwork-layers.mjs";
import { stroke } from "./helpers/canvas.mjs";
import { historyButton } from "./helpers/history.mjs";
import { snapshot } from "./helpers/project.mjs";
import { chooseEditingMode, openCellInfo, sceneSaveState } from "./helpers/scene-controls.mjs";

test.use({ viewport: { width: 1024, height: 768 } });
const modes = ["Blockout", "Artwork", "Sprites"];
const button = (page, name) => page.getByRole("button", { name, exact: true });
const grid = (page, mode) =>
  page.getByLabel(`${mode === "Sprites" ? "Sprite" : mode} canvas`, { exact: true });

async function openRoom(page, workspace) {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    const area = { x: 2, y: 2, width: 2, height: 2 };
    room.blockout = { profile: "top-down", terrain: [{ kind: "water", ...area }] };
    room.tileLayers = [{ id: "ground", name: "Ground", tiles: [{ tile: "rug", ...area }] }];
    room.actors = [
      { ...room.actors[0], x: 18, y: 16 },
      { ...room.actors[0], id: "runner", x: 42, y: 24 },
    ];
  });
  await button(page, "Open scene").click();
}

for (const [width, height] of [
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
]) {
  test(`V and M keep their names, shortcuts and toolbar positions at ${width}×${height} @platform-parity`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize({ width, height });
    await openRoom(page, workspace);
    const tools = page.getByRole("group", { name: "Canvas tools" });
    const plane = page.locator(".blockout-plane");
    const view = await page.locator(".blockout-viewport").boundingBox();
    const fit = Math.floor(Math.min(8, view.width / 160, view.height / 112));
    await expect(page.locator(".scene-viewbar .zoom-level")).toHaveText(`${fit * 100}%`);
    const origin = await plane.boundingBox();
    const toolbar = page.locator(".scene-options");
    const original = await toolbar.boundingBox();
    const positions = [];
    for (const mode of modes) {
      await chooseEditingMode(page, mode, "keyboard");
      const canvas = grid(page, mode);
      await expect(canvas).toHaveCSS("image-rendering", "pixelated");
      for (const [key, name] of [
        ["V", "Select / move"],
        ["M", "Marquee"],
      ]) {
        const control = button(tools, name);
        await expect(control).toHaveAttribute("aria-keyshortcuts", key);
        await control.press("Enter");
        await expect(control).toHaveCSS("outline-style", "solid");
        await expect(control).toHaveAttribute("aria-pressed", "true");
        await expect(control).toBeInViewport({ ratio: 1 });
        await expect(tools.getByRole("tooltip")).toContainText(`${name} (${key})`);
        await expect(tools.getByRole("tooltip")).toBeInViewport({ ratio: 1 });
        await expect(canvas).toHaveAccessibleDescription(new RegExp(`^${name} \\(${key}\\)`));
        const bounds = await control.boundingBox();
        if (mode === "Blockout") positions.push(bounds);
        else expect(bounds).toEqual(positions[key === "V" ? 0 : 1]);
        expect(await toolbar.boundingBox()).toEqual(original);
        expect(await plane.boundingBox()).toEqual(origin);
      }
      expect(
        await toolbar.evaluate((node) => node.scrollWidth - node.clientWidth),
      ).toBeLessThanOrEqual(1);
    }
    await expect(historyButton(page, "Undo")).toBeDisabled();
  });
}

test("marquee, cancel and move share one history step per mode with scoped saves @platform-parity", async ({
  page,
  workspace,
}) => {
  await openRoom(page, workspace);
  const baseline = await snapshot(page);
  const undo = historyButton(page, "Undo");
  const selection = page.getByRole("status", { name: "Selection", exact: true });
  const selectedActors = page.locator(".scene-actor-selection");
  let previous = "Undo";
  for (const mode of modes) {
    await chooseEditingMode(page, mode, "keyboard");
    if (mode === "Artwork") await artworkTile(page, "wall").click();
    if (mode !== "Sprites") await openCellInfo(page);
    const canvas = grid(page, mode);
    const url = page.url();
    await canvas.press("m");
    await expect(button(page, "Marquee")).toHaveAttribute("aria-pressed", "true");
    await stroke(page, 1, 1, 7, 5);
    await expect(page.locator(".scene-marquee")).toHaveCSS("border-top-style", "dashed");
    await page.mouse.up();
    if (mode === "Sprites") {
      await expect(selectedActors).toHaveCount(2);
      expect(
        await selectedActors.evaluateAll((nodes) => nodes.map((node) => node.dataset.actorId)),
      ).toEqual(["courier", "runner"]);
    } else {
      // Only painted Blockout cells, but the entire Artwork rectangle including gaps.
      await expect(selection).toHaveText(
        mode === "Artwork" ? "Selection 2, 2 · 5 × 3" : "Selection 2, 2 · 2 × 2",
      );
    }
    await canvas.press("v");
    await expect(button(page, "Select / move")).toHaveAttribute("aria-pressed", "true");
    await stroke(page, 2, 2, 4, 2);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(canvas).toBeFocused();
    await expect(undo).toHaveAccessibleName(previous);
    await stroke(page, 2, 2, 4, 2);
    await page.mouse.up();
    const move = "move · " + mode + (mode === "Artwork" ? " · Ground" : "");
    await expect(undo).toHaveAccessibleName("Undo " + move);
    await canvas.press("Control+z");
    await expect(undo).toHaveAccessibleName(previous);
    await expect(historyButton(page, "Redo")).toHaveAccessibleName("Redo " + move);
    await canvas.press("Control+Shift+z");
    previous = "Undo " + move;
    await expect(undo).toHaveAccessibleName(previous);
    await canvas.press("Escape");
    await canvas.press("Backspace");
    await canvas.press("Delete");
    await expect(page).toHaveURL(url);
    await expect(canvas).toBeFocused();
    await expect(undo).toHaveAccessibleName(previous);
  }
  await expect(sceneSaveState(page)).toHaveText("Blockout, Artwork, Sprites unsaved");
  expect(await snapshot(page)).toEqual(baseline);
  await button(page, "Save sprites").click();
  await expect(sceneSaveState(page)).toHaveText("Sprites saved · Blockout, Artwork unsaved");
  const [room] = baseline.project.scenes;
  const saved = (await snapshot(page)).project.scenes[0];
  expect(saved.actors).toEqual(room.actors.map((actor) => ({ ...actor, x: actor.x + 16 })));
  expect(saved.blockout).toEqual(room.blockout);
  expect(saved.tileLayers).toEqual(room.tileLayers);
  await chooseEditingMode(page, "Artwork");
  await button(page, "Save artwork").click();
  await expect(sceneSaveState(page)).toHaveText("Artwork saved · Blockout unsaved");
  await chooseEditingMode(page, "Blockout");
  await button(page, "Save blockout").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  const final = (await snapshot(page)).project.scenes[0];
  expect(final.tileLayers[0].tiles).toEqual([{ ...room.tileLayers[0].tiles[0], x: 4 }]);
  expect(final.blockout.terrain).toEqual([{ ...room.blockout.terrain[0], x: 4 }]);
});

test("keyboard rectangles, movement, deletion and cancellation stay on the scene @platform-parity", async ({
  page,
  workspace,
}) => {
  await openRoom(page, workspace);
  const baseline = await snapshot(page);
  const undo = historyButton(page, "Undo");
  for (const mode of modes) {
    await chooseEditingMode(page, mode);
    const canvas = grid(page, mode);
    const url = page.url();
    await button(page, "Marquee").click();
    await canvas.press("ArrowRight");
    await canvas.press("Enter");
    await canvas.press("ArrowDown");
    await canvas.press("Escape");
    await canvas.press("Backspace");
    await expect(page).toHaveURL(url);
    await expect(undo).toBeDisabled();
    await canvas.press("ArrowRight");
    await canvas.press("Enter");
    for (let step = 0; step < 6; step++) await canvas.press("ArrowRight");
    for (let step = 0; step < 5; step++) await canvas.press("ArrowDown");
    await canvas.press("Enter");
    await expect(undo).toBeDisabled();
    // Holding Escape after leaving Hand must not clear the previously selected group.
    await canvas.press("h");
    await page.keyboard.down("Escape");
    await page.keyboard.down("Escape");
    await page.keyboard.up("Escape");
    await canvas.press("Shift+ArrowRight");
    await expect(undo).toHaveAccessibleName(/^Undo move · /);
    await canvas.press(mode === "Artwork" ? "Delete" : "Backspace");
    await expect(undo).not.toHaveAccessibleName(/^Undo move · /);
    await canvas.press("Control+z");
    await expect(undo).toHaveAccessibleName(/^Undo move · /);
    await canvas.press("Control+z");
    await expect(undo).toBeDisabled();
    await expect(page).toHaveURL(url);
  }
  expect(await snapshot(page)).toEqual(baseline);
});

test("menus and fields own keystrokes and held keys cannot rearm Fill or duplicate Place @platform-parity", async ({
  page,
  workspace,
}) => {
  await openRoom(page, workspace);
  const undo = historyButton(page, "Undo");
  const marquee = button(page, "Marquee");
  const blockout = grid(page, "Blockout");
  await blockout.press("m");
  const options = button(page, "Selection options");
  await options.press("Enter");
  await page.keyboard.press("g");
  await expect(marquee).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(options).toBeFocused();
  await blockout.focus();
  await page.keyboard.down("g");
  await expect(button(page, "Contiguous fill")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("v");
  await page.keyboard.down("g");
  await page.keyboard.up("g");
  await expect(button(page, "Select / move")).toHaveAttribute("aria-pressed", "true");
  await chooseEditingMode(page, "Artwork");
  await grid(page, "Artwork").press("m");
  const search = page.getByRole("searchbox", { name: "Search tiles by name or pack" });
  await search.pressSequentially("vmgbire");
  await search.press("Backspace");
  await expect(search).toHaveValue("vmgbir");
  await expect(marquee).toHaveAttribute("aria-pressed", "true");
  await search.fill("");
  await page.getByText("Random brush", { exact: true }).click();
  await button(page, "Random brush tile").click();
  await page.getByRole("menuitemradio", { name: "Floor", exact: true }).click();
  await button(page, "Add to random brush").click();
  const weight = page.getByRole("spinbutton", { name: "Weight for Floor" });
  await weight.fill("1001");
  await expect(weight).toHaveAttribute("aria-invalid", "true");
  await weight.press("ArrowRight");
  await weight.press("Backspace");
  await expect(weight).toHaveValue("100");
  await expect(weight).toHaveAttribute("aria-invalid", "false");
  await weight.fill("24");
  for (const key of ["v", "g", "b", "r", "m"]) await weight.press(key);
  await weight.press("ArrowUp");
  await expect(weight).toHaveValue("25");
  await expect(weight).toBeFocused();
  await expect(marquee).toHaveAttribute("aria-pressed", "true");
  const browse = button(page, "Browse tiles");
  await browse.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Browse tiles" });
  await expect(dialog).toBeVisible();
  const find = dialog.getByRole("searchbox", { name: "Find tile" });
  await find.press("v");
  await expect(find).toHaveValue("v");
  // A nonempty search field may consume Escape to clear its value.
  await button(dialog, "Close").press("v");
  await page.keyboard.press("Escape");
  await expect(browse).toBeFocused();
  await expect(marquee).toHaveAttribute("aria-pressed", "true");
  await chooseEditingMode(page, "Sprites");
  const canvas = grid(page, "Sprites");
  await canvas.press("g");
  await expect(button(page, "Move")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Move")).toHaveAccessibleDescription(/Compatibility shortcut/);
  await page.locator('[data-sprite-id="starter:courier"]').click();
  await stroke(page, 8, 6, 8, 6);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(undo).toBeDisabled();
  await canvas.press("ArrowRight");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(page.locator(".scene-actor")).toHaveCount(3);
  await canvas.press("Control+z");
  await expect(undo).toBeDisabled();
  await expect(page.locator(".scene-actor")).toHaveCount(2);
});
