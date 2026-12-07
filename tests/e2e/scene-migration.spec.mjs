import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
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
    rows: ["S.....", "......", "...#R.", "######"],
    legend: {
      S: { marker: "player-spawn" },
      ".": {},
      "#": { terrain: "blocked" },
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
    await button("Check reachability").click();
    await expect(
      page.getByText(
        `${result.reachability.reachedPlatforms} landing surfaces and ${result.reachability.reachedTargets.length} targets reached in sampled play.`,
      ),
    ).toBeVisible();
    await page.setViewportSize({ width: 520, height: 740 });
    await expect(canvas).toBeHidden();
    await button("World map").click();
    await expectNoWorldMigrationButtons();
  });
});
