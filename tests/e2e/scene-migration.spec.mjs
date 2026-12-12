import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import { tilePoint } from "./helpers/canvas.mjs";
import { save } from "./helpers/dialogs.mjs";
import { chooseWorkbenchOption, openCellInfo, switchScene } from "./helpers/scene-controls.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { reopenWorld, snapshot } from "./helpers/project.mjs";

test("renders a connected hub and tile grid saved through MCP", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await openWorld(page, workspace);
  const binary = fileURLToPath(new URL("../../.local/cartquilt-e2e.exe", import.meta.url));
  const path = join(workspace.folder, "threadvale");
  const before = await snapshot(page);
  const grid = {
    rows: ["S.....", "......", "..=#R.", "######"],
    legend: {
      S: { marker: "player-spawn" },
      ".": {},
      "#": { terrain: "blocked" },
      "=": { terrain: "one-way" },
      R: { terrain: "one-way", collision: "open", marker: "reward", label: "Courier reward" },
    },
  };
  const scenes = [
    {
      id: "hub",
      name: "Signal Hub",
      width: 6,
      height: 4,
      sceneType: "platformer",
      world: { x: 540, y: -20 },
      grid,
      entrances: [{ id: "return", name: "Return", x: 1, y: 2 }],
      exits: [
        {
          id: "to-yard",
          name: "To yard",
          x: 5,
          y: 2,
          width: 1,
          height: 1,
          destination: { sceneId: "yard", entranceId: "hub-gate" },
        },
      ],
    },
    {
      id: "yard",
      name: "Signal Yard",
      width: 10,
      height: 20,
      entrances: [{ id: "hub-gate", name: "Hub gate", x: 0, y: 3 }],
      exits: [
        {
          id: "to-hub",
          name: "To hub",
          x: 8,
          y: 3,
          width: 1,
          height: 1,
          destination: { sceneId: "hub", entranceId: "return" },
        },
      ],
    },
    { id: "tower", name: "Signal Tower", width: 4, height: 18, near: "yard", direction: "down" },
  ];
  const button = (name) => page.getByRole("button", { name, exact: true });
  const expectNoWorldMigrationButtons = async () => {
    await expect(button("Import scenes")).toHaveCount(0);
    await expect(button("Arrange World map")).toHaveCount(0);
    await expect(button("New scene")).toBeVisible();
  };
  await expectNoWorldMigrationButtons();
  await withMCP(binary, workspace.folder, ["-mcp"], async (tool) => {
    const call = (name, args) => tool(name, { path, ...args });
    const input = { baseRevision: before.revision, scenes };
    const invalid = structuredClone(input);
    invalid.scenes[0].exits[0].destination.entranceId = "missing";
    await expect(call("create_scene_batch", invalid)).rejects.toThrow(/needs an entrance/);
    expect(await snapshot(page)).toEqual(before);
    const batch = await call("create_scene_batch", input);
    expect(await snapshot(page)).toEqual({ project: batch.project, revision: batch.revision });
    expect(await call("create_scene_batch", input)).toEqual(batch);
    const byID = (id) => batch.project.scenes.find((scene) => scene.id === id);
    expect(byID("hub").exits[0].destination).toEqual({ sceneId: "yard", entranceId: "hub-gate" });
    expect(byID("hub").world).toEqual({ x: 540, y: -20 });
    expect(byID("yard").world.x).toBeGreaterThanOrEqual(540 + 208 + 24);
    expect(byID("tower").world.y).toBeGreaterThan(byID("yard").world.y);
    expect(await call("inspect_scene", { sceneId: "hub", includeCollision: true })).toMatchObject({
      revision: batch.revision,
      collisionGrid: ["......", "......", "..=#..", "######"],
    });
    await expect(
      call("create_scene_batch", {
        baseRevision: before.revision,
        scenes: [{ id: "late", name: "Late", width: 8, height: 8 }],
      }),
    ).rejects.toThrow(/changed on disk/);

    await expect(
      call("arrange_world", { baseRevision: before.revision, sceneIds: ["yard"] }),
    ).rejects.toThrow(/changed on disk/);
    const layout = await call("arrange_world", {
      baseRevision: batch.revision,
      sceneIds: ["yard"],
    });
    expect(await snapshot(page)).toEqual({ project: layout.project, revision: layout.revision });
    expect(layout.project.scenes.find((s) => s.id === "hub")).toEqual(byID("hub"));

    await expect(
      call("arrange_world", { baseRevision: layout.revision, sceneIds: ["missing"] }),
    ).rejects.toThrow("scene no longer exists: missing");
    expect((await snapshot(page)).revision).toBe(layout.revision);

    await reopenWorld(page);
    const map = page.getByRole("group", { name: "World map canvas" });
    await map.getByRole("button", { name: "Signal Hub", exact: true }).focus();
    await page.keyboard.press("Enter");
    const canvas = page.getByLabel("Blockout canvas", { exact: true });
    await expect(canvas).toBeVisible();
    await expect(button("Import grid")).toHaveCount(0);
    const editedGrid = { ...grid, rows: ["S.....", "......", "..R#..", "######"] };
    await expect(
      call("import_blockout_grid", {
        sceneId: "hub",
        baseRevision: layout.revision,
        grid: { ...editedGrid, rows: ["bad"] },
      }),
    ).rejects.toThrow(/requires 4 grid rows/);
    await expect(
      call("import_blockout_grid", {
        sceneId: "hub",
        baseRevision: before.revision,
        grid: editedGrid,
      }),
    ).rejects.toThrow(/changed on disk/);
    expect((await snapshot(page)).revision).toBe(layout.revision);
    const imported = await call("import_blockout_grid", {
      sceneId: "hub",
      baseRevision: layout.revision,
      grid: editedGrid,
    });
    expect(await snapshot(page)).toEqual({
      project: imported.project,
      revision: imported.revision,
    });
    const saved = imported.project.scenes.find(({ id }) => id === "hub");
    expect(saved.blockout.collisionOverrides).toContainEqual({
      kind: "open",
      x: 2,
      y: 2,
      width: 1,
      height: 1,
    });
    expect(saved.blockout.elements).toContainEqual({
      kind: "reward",
      label: "Courier reward",
      id: "grid-2-2",
      x: 2,
      y: 2,
      width: 1,
      height: 1,
    });
    await page.reload();
    await expect(canvas).toHaveCSS("image-rendering", "pixelated");
    const pixelAt = (x, y) =>
      canvas.evaluate(
        (element, [x, y]) => [
          ...element
            .getContext("2d")
            .getImageData(
              Math.floor(((x + 0.5) * element.width) / 6),
              Math.floor(((y + 0.5) * element.height) / 4),
              1,
              1,
            ).data,
        ],
        [x, y],
      );
    await expect.poll(() => pixelAt(0, 3)).not.toEqual(await pixelAt(0, 1));

    const result = await call("diagnostics", { sceneId: "hub", baseRevision: imported.revision });
    await page.setViewportSize({ width: 1024, height: 768 });
    const checks = page.locator("summary").filter({ hasText: /^Platformer reachability$/ });
    await expect(checks).toBeVisible();
    const rowLayout = await checks.evaluate((summary) => {
      const inspector = summary.closest(".scene-inspector");
      const row = (header) => ({
        labelLeft: header.querySelector(".ui-control-label").getBoundingClientRect().left,
        chevronRight: header.querySelector("svg").getBoundingClientRect().right,
        height: header.getBoundingClientRect().height,
      });
      const expected = row(inspector.querySelector(".scene-cell-info summary"));
      return { actual: row(summary), expected };
    });
    expect(rowLayout.actual).toEqual(rowLayout.expected);
    await checks.press("Enter");
    await expect(checks).toBeFocused();
    const startAt = button("Start at");
    await chooseWorkbenchOption(startAt, "return");
    await expect(startAt).toHaveText("Return");
    await chooseWorkbenchOption(startAt, "");
    await expect(startAt).toHaveText("Player spawn");
    await button("Check reachability").click();
    const reachability = page.getByText(
      `${result.reachability.reachedPlatforms} landing surfaces and ${result.reachability.reachedTargets.length} targets reached in sampled play.`,
    );
    await expect(reachability).toBeVisible();
    await chooseWorkbenchOption(startAt, "");
    await expect(reachability).toBeVisible();
    await page.setViewportSize({ width: 520, height: 740 });
    await expect(canvas).toBeHidden();
    await button("World map").click();
    await expectNoWorldMigrationButtons();
  });
});

test("attaches an 18 by 13 hut in one save and replays both doorway crossings", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const hubId = "willow-bank";
  await openWorld(page, workspace, ({ scenes: [hub, yard] }) => {
    hub.entrances = [
      { id: "start", name: "South path", x: 5, y: 7 },
      { id: "dock", name: "Dock", x: 1, y: 1 },
    ];
    yard.entrances = [{ id: "yard-entry", name: "Yard entry", x: 1, y: 1 }];
    hub.exits = [
      {
        id: "to-yard",
        name: "To yard",
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        destination: { sceneId: yard.id, entranceId: "yard-entry" },
      },
    ];
    hub.entrances[1].sourceNote = "keep the existing endpoint metadata";
    hub.actors[0].footprint = { x: 0, y: 0, width: 8, height: 8 };
  });
  const path = join(workspace.folder, "threadvale");
  const binary = fileURLToPath(new URL("../../.local/cartquilt-e2e.exe", import.meta.url));
  const before = await snapshot(page);
  const hub = before.project.scenes[0];
  const toHut = {
    id: "to-hut",
    name: "Hut door",
    x: 5,
    y: 5,
    width: 1,
    height: 1,
    destination: { sceneId: "hut", entranceId: "inside" },
  };
  const outside = { id: "outside", name: "Outside hut", x: 5, y: 6, facing: "down" };
  const inside = { id: "inside", name: "Inside hut", x: 9, y: 11, facing: "up" };
  const input = {
    baseRevision: before.revision,
    scenes: [
      {
        id: "hut",
        name: "Willow Hut",
        width: 18,
        height: 13,
        grid: {
          rows: Array.from({ length: 13 }, (_, y) => {
            const row = Array(18).fill(".");
            if (y === 4) row[9] = "E";
            if (y === 12) row[9] = "D";
            return row.join("");
          }),
          legend: {
            ".": { terrain: "walkable" },
            E: { terrain: "walkable", collision: "blocked" },
            D: { terrain: "blocked", collision: "open" },
          },
        },
        entrances: [inside],
        exits: [
          {
            id: "to-hub",
            name: "Back to Willow Bank",
            x: 9,
            y: 12,
            width: 1,
            height: 1,
            destination: { sceneId: hubId, entranceId: outside.id },
          },
        ],
      },
    ],
    existingSceneConnections: [{ sceneId: hubId, entrances: [outside], exits: [toHut] }],
  };

  await withMCP(binary, workspace.folder, ["-mcp"], async (tool) => {
    const call = (name, args) => tool(name, { path, ...args });
    const batch = (args) => call("create_scene_batch", args);
    const manifest = join(path, "project.json");
    const original = await readFile(manifest, "utf8");
    for (const [amend, error] of [
      [(draft) => (draft.existingSceneConnections[0].sceneId = "missing"), /unknown saved scene/],
      [(draft) => (draft.existingSceneConnections[0].exits[0].y = 6), /overlaps entrance/],
      [(draft) => (draft.existingSceneConnections[0].entrances[0].id = "dock"), /invalid entrance/],
      [
        (draft) => (draft.scenes[0].exits[0].destination.entranceId = "missing"),
        /needs an entrance/,
      ],
      [(draft) => (draft.baseRevision = "stale"), /changed on disk/],
    ]) {
      const invalid = structuredClone(input);
      amend(invalid);
      await expect(batch(invalid)).rejects.toThrow(error);
      expect(await readFile(manifest, "utf8")).toBe(original);
    }
    const saved = await batch(input);
    expect(await batch(input)).toEqual(saved);
    expect(await snapshot(page)).toEqual({ project: saved.project, revision: saved.revision });
    expect(saved.project.scenes).toHaveLength(before.project.scenes.length + 1);
    expect(saved.project.scenes.slice(0, -1)).toEqual([
      { ...hub, entrances: [...hub.entrances, outside], exits: [...hub.exits, toHut] },
      ...before.project.scenes.slice(1),
    ]);
    expect(JSON.parse(await readFile(manifest, "utf8")).scenes[0].entrances[1].sourceNote).toBe(
      "keep the existing endpoint metadata",
    );
    const changedRetry = structuredClone(input);
    changedRetry.existingSceneConnections[0].entrances[0].name = "Different request";
    await expect(batch(changedRetry)).rejects.toThrow(/changed on disk/);

    const play = (inputs) =>
      call("playtest", {
        sceneId: hubId,
        entranceId: "start",
        baseRevision: saved.revision,
        inputs,
        replay: true,
      });
    const intoHut = [{ direction: "up", ticks: 13 }];
    expect(await play(intoHut)).toMatchObject({
      sceneId: "hut",
      player: { x: 9 * 8, y: 11 * 8 },
      events: [{ kind: "arrival", entranceName: inside.name }],
    });
    const roundTrip = [...intoHut, { direction: "down", ticks: 4 }];
    expect(await play(roundTrip)).toMatchObject({
      sceneId: hubId,
      player: { x: 5 * 8, y: 6 * 8 },
      events: [
        {
          kind: "arrival",
          tick: 13,
          sourceName: hub.name,
          exitName: toHut.name,
          entranceName: inside.name,
        },
        {
          kind: "arrival",
          tick: 17,
          sourceName: "Willow Hut",
          exitName: "Back to Willow Bank",
          entranceName: outside.name,
        },
      ],
      recording: { sceneId: hubId, entranceId: "start", inputs: roundTrip },
    });

    const compact = await call("inspect_scene", { sceneId: "hut" });
    expect(compact).not.toHaveProperty("collisionGrid");
    expect(await call("inspect_scene", { sceneId: "hut", includeCollision: false })).toEqual(
      compact,
    );
    const { collisionGrid, ...inspection } = await call("inspect_scene", {
      sceneId: "hut",
      includeCollision: true,
    });
    expect(inspection).toEqual(compact);
    expect(inspection.scene.entrances).toEqual([inside]);
    expect(collisionGrid).toHaveLength(13);
    expect(collisionGrid.every((row) => row.length === 18)).toBe(true);
    expect(collisionGrid[4]).toBe(".........#........");
    expect(collisionGrid[12]).toBe("..................");
    const hubInspection = await call("inspect_scene", { sceneId: hubId, includeCollision: true });
    expect(hubInspection.collisionGrid[8].slice(8, 12)).toBe(".##.");

    await reopenWorld(page);
    const map = page.getByRole("group", { name: "World map canvas" });
    await expect(map.locator(".map-line[title*='Hut door']")).toHaveCount(1);
    await expect(map.locator(".map-line[title*='Back to Willow Bank']")).toHaveCount(1);
    const card = map.getByRole("button", { name: "Willow Hut", exact: true });
    await card.focus();
    await expect(card).toBeFocused();
    await card.press("Enter");
    const canvas = page.getByLabel("Blockout canvas", { exact: true });
    await expect(canvas).toHaveCSS("image-rendering", "pixelated");
    await openCellInfo(page);
    const collision = page.getByLabel("Cell collision", { exact: true });
    const inspect = async (y) => {
      const { x, y: pixelY } = await tilePoint(page, 9, y, 18);
      await page.mouse.move(x, pixelY);
    };
    await inspect(4);
    await expect(collision).toHaveText("Blocked");
    await inspect(12);
    await expect(collision).toHaveText("Open");

    await switchScene(page, hub.name);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Play from entrance").click();
    // Live playtest pauses on frame gaps. Advance frames explicitly for the keyboard round trip.
    await page.clock.install();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await button("South path").click();
    const hutPlay = page.getByRole("dialog", { name: "Playtest Willow Hut" });
    const hubPlay = page.getByRole("dialog", { name: "Playtest Willow Bank" });
    await expect(hubPlay.getByRole("region", { name: "Playtest view" })).toBeFocused();
    await page.keyboard.down("ArrowUp");
    await page.clock.runFor(300);
    await expect(hutPlay.getByRole("status")).toHaveText("Hut door → Willow Hut · Inside hut");
    await page.keyboard.up("ArrowUp");
    await expect(hutPlay.getByRole("img", { name: "Player" })).toHaveAttribute(
      "title",
      "Facing up",
    );
    await page.keyboard.down("ArrowDown");
    await page.clock.runFor(300);
    await expect(hubPlay.getByRole("status")).toHaveText(
      "Back to Willow Bank → Willow Bank · Outside hut",
    );
    await page.keyboard.up("ArrowDown");
    await expect(hubPlay.getByRole("img", { name: "Player" })).toHaveAttribute(
      "title",
      "Facing down",
    );
    await button("Close playtest").click();
    await page.clock.resume();

    const oneWay = await batch({
      baseRevision: saved.revision,
      scenes: [
        { id: "shed", name: "Shed", width: 4, height: 4, entrances: [{ ...inside, x: 1, y: 1 }] },
      ],
      existingSceneConnections: [
        {
          sceneId: hubId,
          exits: [
            {
              ...toHut,
              id: "to-shed",
              x: 4,
              destination: { sceneId: "shed", entranceId: inside.id },
            },
          ],
        },
      ],
    });
    expect(oneWay.project.scenes.at(-1).exits ?? []).toEqual([]);
    expect(oneWay.project.scenes[0].exits.at(-1).destination.sceneId).toBe("shed");
    expect(await batch(input)).toEqual({ ...oneWay, sceneId: "hut" });

    const returnExit = input.scenes[0].exits[0];
    const changeReturn = (baseRevision, name) =>
      call("edit_scene", {
        sceneId: "hut",
        baseRevision,
        action: "exit",
        exit: { ...returnExit, name },
      });
    const renamed = await changeReturn(oneWay.revision, "Renamed return");
    await expect(batch(input)).rejects.toThrow(/changed on disk/);
    const restored = await changeReturn(renamed.revision, returnExit.name);
    expect(await batch(input)).toEqual(restored);

    const removed = await call("edit_scene", {
      sceneId: hubId,
      baseRevision: restored.revision,
      action: "remove-exit",
      exit: toHut,
    });
    await expect(batch(input)).rejects.toThrow(/changed on disk/);
    expect(await snapshot(page)).toEqual({ project: removed.project, revision: removed.revision });
  });
});

test("creates an entrance from the published MCP example and matches the editor", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await openWorld(page, workspace);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const binary = fileURLToPath(new URL("../../.local/cartquilt-e2e.exe", import.meta.url));
  await withMCP(binary, workspace.folder, ["-mcp"], async (tool, list) => {
    const { tools } = await list();
    const { description } = tools.find(({ name }) => name === "edit_scene");
    const example = JSON.parse(description.split("\n").at(-1));
    expect(example.entrance).not.toHaveProperty("id");
    await button("Add entrance").click();
    const dialog = page.getByRole("dialog", { name: "Add entrance" });
    await dialog.getByLabel("Name", { exact: true }).fill(example.entrance.name);
    await dialog.getByLabel("X (tiles)").fill(String(example.entrance.x));
    await dialog.getByLabel("Y (tiles)").fill(String(example.entrance.y));
    await dialog.getByLabel("Entrance facing").selectOption(example.entrance.facing);
    await save(dialog, "Add entrance");

    const afterEditor = await snapshot(page);
    const [willow, yard] = afterEditor.project.scenes;
    const args = {
      ...example,
      path: join(workspace.folder, "threadvale"),
      sceneId: yard.id,
      baseRevision: afterEditor.revision,
    };
    const call = (input) => tool("edit_scene", input);
    const created = await call(args);
    expect(created.entranceId).toMatch(/^entrance-/);
    expect(created.project.scenes[1].entrances).toEqual([
      { ...willow.entrances[0], id: created.entranceId },
    ]);
    await expect(call(args)).rejects.toThrow(/changed on disk/);

    const entrance = { ...args.entrance, id: created.entranceId, name: "Renamed entrance" };
    const updated = await call({ ...args, baseRevision: created.revision, entrance });
    expect(updated.entranceId).toBe(created.entranceId);
    expect(updated.project.scenes[1].entrances).toEqual([entrance]);

    const legacy = {
      ...args,
      baseRevision: updated.revision,
      entrance: { ...entrance, x: 7, id: "" },
    };
    await expect(
      call({ ...legacy, entrance: { ...legacy.entrance, id: "missing" } }),
    ).rejects.toThrow(/Omit the entrance ID or use an empty ID/);
    expect((await snapshot(page)).revision).toBe(updated.revision);
    const added = await call(legacy);
    expect(added.project.scenes[1].entrances).toEqual([
      entrance,
      { ...legacy.entrance, id: added.entranceId },
    ]);
  });
});
