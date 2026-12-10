import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { mockStandardGamepad, playtestPosition } from "./helpers/playtest.mjs";
import { snapshot } from "./helpers/project.mjs";
import {
  frameStats,
  playDialog,
  recordCrossing,
  sampleFrames,
} from "./helpers/rendering-performance.mjs";
import { chooseEditingMode } from "./helpers/scene-controls.mjs";
import { crossingInputs, denseCrossing } from "../fixtures/rendering-performance.mjs";

const benchmark = process.env.CARTQUILT_RENDER_BENCHMARK;
const baselining = benchmark === "baseline";
const fixture = "lockkeepers-crossing";

test("renders dense connected artwork and replays the same route as MCP", {
  tag: "@platform-parity",
}, async ({ page, workspace, browser }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1200, height: 800 });
  await mockStandardGamepad(page);
  await openWorld(
    page,
    workspace,
    (project) => {
      denseCrossing(project);
      project.scenes[2].world.x = 6000;
      if (!benchmark) {
        project.scenes[1].width = 129;
        // A second exit makes this offscreen room eligible for preloading from the start.
        project.scenes[0].exits.push({
          ...project.scenes[0].exits[0],
          id: "other",
          name: "Other gate",
          x: 90,
          destination: { sceneId: project.scenes[2].id, entranceId: "west" },
        });
        project.scenes[2].tileLayers[0].tiles[0].tile = "tile:remote.png";
      }
    },
    fixture,
  );
  const saved = await snapshot(page);
  const sceneId = saved.project.scenes[0].id;
  const map = page.getByRole("group", { name: "World map canvas" });
  const cards = map.locator("[data-scene]");
  await expect(cards).toHaveCount(3);
  const thumbnail = cards.first().locator("canvas.artwork-preview-surface");
  if (!baselining) {
    await expect(thumbnail).toBeVisible();
    await expect
      .poll(() =>
        thumbnail.evaluate((canvas) => canvas.getContext("2d").getImageData(4, 4, 1, 1).data[3]),
      )
      .toBe(255);
    if (!benchmark) {
      await map.focus();
      for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowLeft");
      await expect(cards.last().locator("canvas.artwork-preview-surface")).toHaveCount(0);
    }
    const otherThumbnail = cards.nth(1).locator("canvas.artwork-preview-surface");
    await expect(otherThumbnail).toBeVisible();
    expect(await otherThumbnail.evaluate(({ width, height }) => [width, height])).toEqual(
      benchmark ? [1024, 1024] : [1024, 1016],
    );
    await cards.first().focus();
    await expect(cards.first()).toBeFocused();
  }

  const path = join(workspace.folder, fixture);
  if (!benchmark) {
    const tileFolder = join(path, "assets", "tiles");
    await mkdir(tileFolder, { recursive: true });
    await copyFile(
      new URL("../../web/static/starter/wall.png", import.meta.url),
      join(tileFolder, "remote.png"),
    );
    const requested = page.waitForRequest(/artwork-assets\/tile\/remote\.png$/);
    await page.getByRole("button", { name: "Play World", exact: true }).click();
    await requested;
    await expect(playDialog(page).getByRole("heading", { name: "Sluice Walk" })).toBeVisible();
    await playDialog(page).getByRole("button", { name: "Close playtest", exact: true }).click();
  }
  const inputs = crossingInputs;
  let replay;
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const args = { path, sceneId, baseRevision: saved.revision };
    replay = await call("playtest", { ...args, inputs, replay: true });
    expect(replay.events.map(({ kind, tick }) => [kind, tick])).toEqual([
      ["arrival", 236],
      ["arrival", 472],
    ]);
    expect(replay.sceneId).toBe("dense-room-2");
  });

  await recordCrossing(page, inputs, replay.events);
  await playDialog(page).getByRole("button", { name: "Close playtest", exact: true }).click();
  await page.getByRole("button", { name: "Play World", exact: true }).click();
  const play = playDialog(page);
  const view = play.getByRole("region", { name: "Playtest view" });
  const artwork = view.locator("canvas.artwork-preview-surface");
  if (!baselining) {
    await expect(artwork).toBeVisible();
    await expect(artwork).toHaveCSS("image-rendering", "pixelated");
    expect(await artwork.evaluate((canvas) => [canvas.width, canvas.height])).toEqual([192, 176]);
    await expect
      .poll(() =>
        artwork.evaluate(async (canvas) => {
          const image = new Image();
          image.src = "/starter/rug.png";
          await image.decode();
          const copy = document.createElement("canvas").getContext("2d");
          copy.drawImage(image, 0, 0);
          return (
            [...canvas.getContext("2d").getImageData(4, 4, 1, 1).data].join() ===
            [...copy.getImageData(4, 4, 1, 1).data].join()
          );
        }),
      )
      .toBe(true);
  }
  const roomNodes = await view
    .locator(".world-image")
    .evaluate((room) => room.querySelectorAll("*").length);
  if (benchmark) await sampleFrames(page, 20_000);
  await play.getByRole("button", { name: "Replay", exact: true }).click();
  if (benchmark) {
    const all = (await page.evaluate(() => window.renderingSample)).filter(
      ({ mode }) => mode === "replaying" || mode === "complete",
    );
    const transitional = new Set();
    for (let i = 1; i < all.length; i++) {
      if (all[i].room !== all[i - 1].room) {
        transitional.add(i);
        if (i + 1 < all.length) transitional.add(i + 1);
      }
    }
    console.log(
      JSON.stringify({
        benchmark: "play",
        browser: browser.version(),
        devicePixelRatio: await page.evaluate(() => devicePixelRatio),
        roomNodes,
        inputs,
        arrivals: replay.events.map(({ tick }) => tick),
        ticks: all.at(-1)?.ticks,
        paused: all.at(-1)?.paused ?? false,
        complete: all.at(-1)?.mode === "complete",
        steady: frameStats(all.flatMap(({ ms }, index) => (transitional.has(index) ? [] : [ms]))),
        transitions: frameStats([...transitional].map((index) => all[index].ms)),
      }),
    );
  }

  if (baselining && (await play.getByRole("button", { name: "Resume", exact: true }).isVisible()))
    return;

  await expect(play.locator(".scene-playtest-run")).toHaveAttribute("data-mode", "complete", {
    timeout: 25_000,
  });
  await expect(play.getByRole("heading", { name: "Lock chamber 2" })).toBeVisible();
  await expect(play.getByRole("status")).toHaveText(replay.events.at(-1).message);
  const player = view.getByRole("img", { name: "Player" });
  expect(await playtestPosition(player, "x")).toBe(Math.round(replay.player.x));
  expect(await playtestPosition(player, "y")).toBe(Math.round(replay.player.y));
  await expect(play.getByRole("timer", { name: "Elapsed playtest time" })).toHaveAttribute(
    "data-ticks",
    String(replay.ticks),
  );

  if (!baselining) {
    await page.setViewportSize({ width: 390, height: 840 });
    await expect(artwork).toBeVisible();
    const menu = play.getByRole("button", { name: /^Playtest view:/ });
    await menu.click();
    await play.getByRole("menuitemradio", { name: "Blockout only" }).click();
    await expect(artwork).toHaveCount(0);
    await expect(view.locator(".blockout-terrain")).toBeVisible();
    await expect(view).toBeFocused();
    await play.getByRole("button", { name: "Close playtest" }).click();
    await expect(page.getByRole("button", { name: "Play World", exact: true })).toBeFocused();
  }
});

test("keeps keyboard focus across a large Browse Tiles sheet", {
  tag: "@platform-parity",
}, async ({ page, workspace, browser }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1024, height: 800 });
  await openWorld(page, workspace);
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const path = join(workspace.folder, "threadvale");
    const saved = await call("open_project", { path });
    const png = await page.evaluate(() => {
      const sheet = document.createElement("canvas");
      sheet.width = 512;
      sheet.height = 512;
      const ctx = sheet.getContext("2d");
      for (let row = 0; row < 64; row++) {
        for (let column = 0; column < 64; column++) {
          ctx.fillStyle = (row + column) % 2 ? "#9ea44e" : "#304038";
          ctx.fillRect(column * 8, row * 8, 8, 8);
        }
      }
      return sheet.toDataURL().split(",")[1];
    });
    await call("import_artwork", {
      path,
      baseRevision: saved.revision,
      importId: `import-${"4".repeat(32)}`,
      kind: "tiled",
      pngName: "Large sheet.png",
      png,
      manifestName: "sheet.tsj",
      manifest: Buffer.from(
        JSON.stringify({
          type: "tileset",
          name: "Large sheet",
          image: "Large sheet.png",
          tilecount: 4096,
          columns: 64,
          tilewidth: 8,
          tileheight: 8,
        }),
      ).toString("base64"),
    });
  });
  await page.reload();
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  const launcher = page.getByRole("button", { name: "Browse tiles", exact: true });
  await expect(launcher).toBeVisible();
  const start = performance.now();
  await launcher.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Browse tiles" });
  const search = dialog.getByRole("searchbox", { name: "Find tile" });
  const zoom = dialog.getByRole("combobox", { name: "Zoom" });
  const grid = dialog.getByRole("grid", { name: "Original sheet tile positions" });
  const tile = (id) => grid.getByRole("button", { name: `Tile ${id}`, exact: true });
  await dialog.getByRole("combobox", { name: "Source" }).selectOption({ label: "Large sheet" });
  await expect(tile(0)).toBeVisible();
  const openMs = performance.now() - start;
  const openNodes = await grid.getByRole("button").count();
  await zoom.selectOption("8");
  const measure = async (action) => {
    const begin = performance.now();
    await action();
    return performance.now() - begin;
  };
  const searchMs = await measure(async () => {
    await search.fill("4030");
    await expect(dialog.getByRole("status")).toHaveText("1 of 4096 tiles match");
    await search.press("Enter");
    await expect(tile(4030)).toBeFocused();
  });
  const arrowMs = await measure(async () => {
    await tile(4030).press("ArrowDown");
    await expect(tile(4094)).toBeFocused();
    await tile(4094).press("End");
    await expect(tile(4095)).toBeFocused();
  });
  const mounted = await grid.getByRole("button").count();
  const scroller = dialog.locator(".tile-browser-viewport");
  const scrollMs = await measure(async () => {
    await scroller.evaluate((element) => element.scrollTo(0, 0));
    await expect(tile(0)).toBeInViewport();
  });
  await expect(tile(4095)).toBeFocused();
  await tile(4095).press("Home");
  await expect(tile(4032)).toBeFocused();
  await tile(4032).press("End");
  if (!baselining) {
    expect(mounted).toBeLessThan(300);
    await expect(tile(4095)).toBeInViewport();
    await expect(grid).toHaveAttribute("aria-rowcount", "64");
    await expect(grid).toHaveAttribute("aria-colcount", "64");
    await expect(grid.locator('button[tabindex="0"]')).toHaveCount(1);
  }
  if (benchmark)
    console.log(
      JSON.stringify({
        benchmark: "browse",
        browser: browser.version(),
        openMs,
        searchMs,
        arrowMs,
        scrollMs,
        openNodes,
        mounted,
      }),
    );
  await tile(4095).press("Enter");
  await expect(dialog).toBeHidden();
  await expect(launcher).toBeFocused();

  if (benchmark) {
    const smallOpenMs = await measure(async () => {
      await launcher.press("Enter");
      await dialog
        .getByRole("combobox", { name: "Source" })
        .selectOption({ label: "Starter and loose tiles" });
      await expect(dialog.getByRole("grid", { name: "Tile positions" })).toBeVisible();
    });
    const smallGrid = dialog.getByRole("grid", { name: "Tile positions" });
    const smallSearchMs = await measure(async () => {
      await search.fill("Floor");
      await search.press("Enter");
      await expect(smallGrid.getByRole("button", { name: "Floor", exact: true })).toBeFocused();
    });
    const smallArrowMs = await measure(async () => {
      await page.keyboard.press("Home");
      await expect(smallGrid.getByRole("button").first()).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await expect(smallGrid.getByRole("button").nth(1)).toBeFocused();
    });
    console.log(
      JSON.stringify({
        benchmark: "browse-small",
        browser: browser.version(),
        openMs: smallOpenMs,
        searchMs: smallSearchMs,
        arrowMs: smallArrowMs,
        mounted: await smallGrid.getByRole("button").count(),
      }),
    );
  }
});

test("measures World and Scene interactions on artwork-heavy projects", async ({
  page,
  workspace,
  browser,
}) => {
  test.skip(!benchmark, "Opt-in timing run");
  test.setTimeout(90_000);
  const rooms = Number(process.env.CARTQUILT_RENDER_ROOMS ?? 8);
  const size = Number(process.env.CARTQUILT_RENDER_ROOM_SIZE ?? 64);
  await page.setViewportSize({ width: 1200, height: 800 });
  let projectOpenStart;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/project-open"))
      projectOpenStart = performance.now();
  });
  await openWorld(
    page,
    workspace,
    (project) => denseCrossing(project, rooms, size),
    fixture,
    25000,
  );
  const worldOpenMs = performance.now() - projectOpenStart;
  const map = page.locator(".real-world-map");
  const cards = map.locator("[data-scene]");
  await expect(cards).toHaveCount(rooms);
  const paintSelector = baselining ? ".artwork-tile" : ".artwork-preview-surface";
  const firstArtwork = cards.first().locator(paintSelector).first();
  await expect(firstArtwork).toBeAttached();
  if (baselining) {
    await firstArtwork.evaluate(async (element) => {
      const img = new Image();
      img.src = getComputedStyle(element).backgroundImage.slice(5, -2);
      await img.decode();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  } else {
    await expect
      .poll(() =>
        firstArtwork.evaluate((canvas) => canvas.getContext("2d").getImageData(4, 4, 1, 1).data[3]),
      )
      .toBe(255);
  }
  const firstArtworkMs = performance.now() - projectOpenStart;
  const countNodes = () => map.evaluate((node) => node.querySelectorAll("*").length);
  const nodesAtOpen = await countNodes();
  const playfield = await map.boundingBox();
  const first = cards.first();
  await sampleFrames(page, 5000);
  await map.focus();
  for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowRight");
  for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowLeft");
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const card = await first.boundingBox();
  const x = Math.min(card.x + card.width / 2, playfield.x + playfield.width - 12);
  const y = Math.min(card.y + card.height / 2, playfield.y + playfield.height - 12);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y + 20, { steps: 12 });
  await page.mouse.up();
  const worldFrames = await page.evaluate(() => {
    window.stopRenderingSample = true;
    return window.renderingSample;
  });
  console.log(
    JSON.stringify({
      benchmark: "world",
      browser: browser.version(),
      rooms,
      size,
      worldOpenMs,
      firstArtworkMs,
      nodesAtOpen,
      nodesAfterGestures: await countNodes(),
      frames: frameStats(worldFrames.map(({ ms }) => ms)),
    }),
  );

  await first.click();
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  const canvas = page.getByLabel("Artwork canvas");
  await expect(canvas).toBeVisible();
  const viewport = page.locator(".blockout-viewport");
  const zoom = page.getByRole("button", { name: "Zoom in", exact: true });
  await zoom.click();
  await zoom.click();
  await zoom.click();
  const bounds = await canvas.boundingBox();
  const from = { x: bounds.x + bounds.width * 0.4, y: bounds.y + bounds.height * 0.5 };
  const to = { x: bounds.x + bounds.width * 0.6, y: from.y };

  // Count input-to-next-frame time, including redraw scheduled by the input handler.
  await page.evaluate(() => {
    window.sceneInputFrames = [];
    const canvas = document.querySelector('canvas[aria-label="Artwork canvas"]');
    for (const event of ["pointermove", "pointerdown", "pointerup"]) {
      canvas.addEventListener(
        event,
        () => {
          const begin = performance.now();
          requestAnimationFrame(() =>
            window.sceneInputFrames.push([event, performance.now() - begin]),
          );
        },
        { capture: true },
      );
    }
  });
  await sampleFrames(page, 5000);
  await viewport.evaluate((node) => node.scrollBy(180, 160));
  await viewport.evaluate((node) => node.scrollBy(-180, -160));
  await page.mouse.move(from.x, from.y);
  await page.mouse.move(to.x, to.y, { steps: 35 });
  await page.mouse.down();
  await page.mouse.move(from.x, from.y, { steps: 35 });
  await page.mouse.up();
  const { frames, inputs } = await page.evaluate(async () => {
    window.stopRenderingSample = true;
    return { frames: await window.renderingSample, inputs: window.sceneInputFrames };
  });
  console.log(
    JSON.stringify({
      benchmark: "scene",
      browser: browser.version(),
      size,
      frames: frameStats(frames.map(({ ms }) => ms)),
      inputToFrame: frameStats(inputs.map(([, ms]) => ms)),
    }),
  );
});
