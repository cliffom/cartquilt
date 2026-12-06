import { expect, openWorld, test } from "./fixtures.mjs";
import { scenePixel } from "./helpers/canvas.mjs";
import { snapshot } from "./helpers/project.mjs";
import {
  sceneCommands,
  toggleCollisionOverlay,
  toggleSceneViewOption,
} from "./helpers/scene-controls.mjs";

function pixel(canvas, x, y, dx = 0, dy = 0) {
  return canvas.evaluate(
    (node, [x, y, dx, dy]) => {
      const plane = node.closest(".blockout-plane");
      const bounds = node.getBoundingClientRect();
      const origin = plane?.getBoundingClientRect() ?? bounds;
      const px =
        (origin.left - bounds.left + (x * origin.width) / 20) * (node.width / bounds.width);
      const py =
        (origin.top - bounds.top + (y * origin.height) / 14) * (node.height / bounds.height);
      const data = node
        .getContext("2d")
        .getImageData(Math.round(px) + dx, Math.round(py) + dy, 1, 1).data;
      return Array.from(data);
    },
    [x, y, dx, dy],
  );
}

for (const width of [1440, 1024, 390]) {
  test(`renders tapered terrain from coverage at ${width}px @platform-parity`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const area = (kind, x, y, width, height = 1) => ({ kind, x, y, width, height });
    const shared = [area("walkable", 2, 2, 3), area("water", 4, 3, 1)];
    const rows = [
      area("walkable", 1, 0, 5),
      area("walkable", 1, 1, 5),
      area("blocked", 6, 0, 1),
      area("blocked", 6, 1, 1),
      ...shared,
    ];
    const columns = [
      ...shared,
      area("blocked", 6, 0, 1, 2),
      area("walkable", 4, 0, 2, 2),
      area("walkable", 1, 0, 3, 2),
    ];
    await openWorld(page, workspace, ({ scenes: [first, second] }) => {
      for (const [scene, terrain] of [
        [first, rows],
        [second, columns],
      ]) {
        delete scene.art;
        scene.actors = [];
        scene.blockout = {
          profile: "top-down",
          terrain,
          collisionOverrides: [area("open", 6, 1, 1)],
          elements: [{ id: "spawn", ...area("player-spawn", 1, 1, 1) }],
        };
      }
    });
    const before = await snapshot(page);
    const map = page.getByLabel("World map canvas");
    const card = (name) => map.getByRole("button", { name, exact: true });
    const thumb = (name) => card(name).locator(".blockout-terrain");
    const first = thumb("Willow Bank");
    await expect(first).toBeVisible();
    await expect(card("Willow Bank").locator(".blockout-marker")).toBeVisible();
    const raster = (node) => node.evaluate((canvas) => canvas.toDataURL());
    expect(await raster(first)).toBe(await raster(thumb("Loom Yard")));

    async function checkEdges(canvas) {
      const interior = await pixel(canvas, 2.5, 0.5);
      expect(interior[3]).toBeGreaterThan(0);
      expect(await pixel(canvas, 2.5, 1)).toEqual(interior);
      expect(await pixel(canvas, 4, 0.5)).toEqual(interior);
      expect((await pixel(canvas, 2.5, 0))[3]).toBeGreaterThan(interior[3]);
      expect((await pixel(canvas, 5.5, 2, 0, -1))[3]).toBeGreaterThan(interior[3]);
      const terrainChange = await pixel(canvas, 6, 0.5, -1);
      expect(terrainChange[3]).toBeGreaterThan(interior[3]);
      expect(await pixel(canvas, 6, 0.5)).not.toEqual(terrainChange);
    }
    await checkEdges(first);

    await card("Willow Bank").press("Enter");
    await expect(page.getByRole("heading", { name: "Willow Bank", exact: true })).toBeFocused();
    if (width === 390) {
      await page.getByRole("button", { name: "World map", exact: true }).press("Enter");
      await expect(card("Willow Bank")).toBeFocused();
      await checkEdges(first);
      return;
    }
    await page.getByRole("button", { name: "Blockout", exact: true }).click();
    await toggleSceneViewOption(page, "Tile grid");
    const canvas = page.getByLabel("Blockout canvas", { exact: true });
    await checkEdges(canvas);
    await toggleCollisionOverlay(page);
    const override = await pixel(page.locator(".scene-collision-layer canvas"), 6.5, 1.5);
    expect(override[1]).toBeGreaterThan(override[0]);
    expect(override[3]).toBe(96);
    expect(await snapshot(page)).toEqual(before);
  });
}

test("keeps thin outlines and single-tile terrain across preview sizes @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [small, large] }) => {
    for (const scene of [small, large]) {
      delete scene.art;
      scene.actors = [];
      scene.height = 1;
      scene.width = scene === small ? 1 : 1024;
      scene.blockout = {
        profile: "platformer",
        terrain: [{ kind: "one-way", x: scene === small ? 0 : 1, y: 0, width: 1, height: 1 }],
        elements: [],
      };
    }
  });
  const map = page.getByLabel("World map canvas");
  const preview = (name) =>
    map.getByRole("button", { name, exact: true }).locator(".blockout-terrain");
  const small = preview("Willow Bank");
  const dimensions = () =>
    small.evaluate((canvas) => ({ width: canvas.width, display: canvas.clientWidth }));
  await expect(small).toBeInViewport();
  const initial = await dimensions();
  expect(initial.display).toBeGreaterThan(8);
  expect(initial.width).toBe(initial.display);
  await page.getByRole("radio", { name: "World overview", exact: true }).check();
  await page.locator("summary").filter({ hasText: "World view" }).press("Enter");
  await page.getByLabel("Compact thumbnails").check();
  await expect.poll(async () => (await dimensions()).width).toBeLessThan(initial.width);
  const compact = await dimensions();
  expect(compact.width).toBe(compact.display);
  const band = await small.evaluate((canvas) => {
    const ctx = canvas.getContext("2d");
    const center = Math.floor(canvas.width / 2);
    return [0, 2, 3, Math.floor(canvas.height / 2)].map(
      (y) => ctx.getImageData(center, y, 1, 1).data[3],
    );
  });
  expect(band[0]).toBeGreaterThan(band[2]);
  expect(band[0]).toBe(band[1]);
  expect(band[2]).toBe(band[3]);

  const isolatedTile = await preview("Loom Yard").evaluate((canvas) => {
    const ctx = canvas.getContext("2d");
    return [0, 1, 2].map((x) => ctx.getImageData(x, 0, 1, 1).data[3]);
  });
  expect(isolatedTile[0]).toBe(0);
  expect(isolatedTile[1]).toBeGreaterThan(0);
  expect(isolatedTile[2]).toBe(0);
});

test("keeps terrain borders one display pixel wide in a large playtest @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openWorld(page, workspace, ({ scenes: [scene] }) => {
    delete scene.art;
    scene.actors = [];
    scene.width = 1024;
    scene.blockout = {
      profile: "top-down",
      terrain: [
        { kind: "walkable", x: 0, y: 0, width: 5, height: 14 },
        { kind: "water", x: 5, y: 0, width: 1019, height: 14 },
      ],
      elements: [{ kind: "player-spawn", id: "spawn", x: 2, y: 3, width: 1, height: 1 }],
    };
  });
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await sceneCommands(page).getByRole("button", { name: "Play scene", exact: true }).press("Enter");
  const playfield = page.getByRole("region", { name: "Playtest view" });
  await expect(playfield).toBeFocused();
  await expect(playfield.locator(".blockout-terrain-edges")).toBeVisible();
  const { x, y, width, height } = await playfield.locator(".world-image").boundingBox();
  const boundary = Math.round(x + (width * 5) / 1024);
  const row = Math.round(y + (height * 6.5) / 14);
  const sample = (offset) => scenePixel(page, { x: boundary + offset, y: row });
  const walkable = await sample(-6);
  const water = await sample(6);
  expect(walkable).not.toEqual(water);
  expect(await sample(-3)).toEqual(walkable);
  expect(await sample(3)).toEqual(water);
  expect(await sample(-1)).not.toEqual(walkable);
  expect(await sample(0)).not.toEqual(water);
});
