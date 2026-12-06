import { cp } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, openWorld, test } from "./fixtures.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { snapshot } from "./helpers/project.mjs";

test("imports a connected hub and exact tile grid through the editor and MCP", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  await openWorld(page, workspace);
  const binary = fileURLToPath(new URL("../../.local/cartquilt-e2e.exe", import.meta.url));
  const path = join(workspace.folder, "mcp-copy");
  await cp(join(workspace.folder, "threadvale"), path, { recursive: true });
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
  const dialog = page.getByRole("dialog");
  await withMCP(binary, workspace.folder, ["-mcp"], async (tool) => {
    const call = (name, args) => tool(name, { path, ...args });
    const input = { baseRevision: before.revision, scenes };
    const invalid = structuredClone(input);
    invalid.scenes[0].exits[0].destination.entranceId = "missing";
    await expect(call("create_scene_batch", invalid)).rejects.toThrow(/needs an entrance/);
    await button("Import scenes").focus();
    await page.keyboard.press("Enter");
    await expect(dialog.getByLabel("Scene batch JSON")).toBeFocused();
    await dialog.getByLabel("Scene batch JSON").fill(JSON.stringify({ scenes: invalid.scenes }));
    await dialog.getByRole("button", { name: "Import", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("needs an entrance");
    expect((await snapshot(page)).revision).toBe(before.revision);
    await dialog.getByLabel("Scene batch JSON").fill(JSON.stringify({ scenes }));
    await dialog.getByRole("button", { name: "Import", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(button("Import scenes")).toBeFocused();
    const batch = await call("create_scene_batch", input);
    expect(await snapshot(page)).toEqual({ project: batch.project, revision: batch.revision });
    expect((await call("create_scene_batch", input)).revision).toBe(batch.revision);
    const byID = (id) => batch.project.scenes.find((scene) => scene.id === id);
    expect(byID("hub").world).toEqual({ x: 540, y: -20 });
    expect(byID("yard").world.x).toBeGreaterThanOrEqual(540 + 208 + 24);
    expect(byID("tower").world.y).toBeGreaterThan(byID("yard").world.y);
    await expect(
      call("create_scene_batch", {
        baseRevision: before.revision,
        scenes: [{ id: "late", name: "Late", width: 8, height: 8 }],
      }),
    ).rejects.toThrow(/changed on disk/);

    // Use the selected-layout dialog on both identical projects.
    await button("Arrange World map").click();
    await dialog.getByLabel("Signal Yard", { exact: true }).check();
    await dialog.getByRole("button", { name: "Arrange cards" }).click();
    await expect(dialog).toHaveCount(0);
    const layout = await call("arrange_world", {
      baseRevision: batch.revision,
      sceneIds: ["yard"],
    });
    expect(await snapshot(page)).toEqual({ project: layout.project, revision: layout.revision });
    expect(layout.project.scenes.find((s) => s.id === "hub")).toEqual(byID("hub"));

    const map = page.getByRole("group", { name: "World map canvas" });
    await map.getByRole("button", { name: "Signal Hub", exact: true }).focus();
    await page.keyboard.press("Enter");
    const canvas = page.getByLabel("Blockout canvas", { exact: true });
    await expect(canvas).toBeVisible();
    const editedGrid = { ...grid, rows: ["S.....", "......", "..R#..", "######"] };
    await button("Import grid").click();
    await dialog.getByLabel("Grid JSON").fill(JSON.stringify({ ...editedGrid, rows: ["bad"] }));
    await dialog.getByRole("button", { name: "Import", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("requires 4 grid rows");
    await dialog.getByLabel("Grid JSON").fill(JSON.stringify(editedGrid));
    await dialog.getByRole("button", { name: "Import", exact: true }).click();
    await expect(dialog).toHaveCount(0);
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
    const checks = page.getByText("Platformer reachability", { exact: true });
    await checks.click();
    await button("Check reachability").click();
    await expect(
      page.getByText(
        `${result.reachability.reachedPlatforms} landing surfaces and ${result.reachability.reachedTargets.length} targets reached in sampled play.`,
      ),
    ).toBeVisible();
    await page.setViewportSize({ width: 520, height: 740 });
    await expect(canvas).toBeHidden();
    await button("World map").click();
    await button("Import scenes").click();
    await expect(dialog.getByLabel("Scene batch JSON")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(button("Import scenes")).toBeFocused();
  });
});

for (const preserveSelection of [false, true]) {
  test(`reconciles a deleted card after a layout conflict with ${preserveSelection ? "a remaining selection" : "no remaining selection"}`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace, (project) => {
      project.scenes.push({
        id: "temporary-card",
        name: "Temporary card",
        width: 4,
        height: 4,
        world: { x: 1200, y: 300 },
        art: "",
        actors: [],
      });
    });
    const dialog = page.getByRole("dialog", { name: "Arrange World map" });
    const arrange = dialog.getByRole("button", { name: "Arrange cards", exact: true });
    const before = await snapshot(page);
    const [fixed, survivor] = before.project.scenes;
    await page.getByRole("button", { name: "Arrange World map", exact: true }).click();
    await dialog.getByRole("checkbox", { name: "Temporary card" }).check();
    if (preserveSelection) await dialog.getByRole("checkbox", { name: survivor.name }).check();

    const path = join(workspace.folder, "threadvale");
    const binary = fileURLToPath(new URL("../../.local/cartquilt-e2e.exe", import.meta.url));
    await withMCP(binary, workspace.folder, ["-mcp"], (tool) =>
      tool("edit_scene", {
        path,
        baseRevision: before.revision,
        sceneId: "temporary-card",
        action: "delete",
      }),
    );

    await arrange.click();
    await expect(dialog.getByRole("alert")).toContainText("Another writer");
    await dialog.getByRole("button", { name: "Review latest" }).click();
    await expect(dialog.getByRole("checkbox", { name: "Temporary card" })).toHaveCount(0);
    if (preserveSelection) {
      await expect(dialog.getByRole("checkbox", { name: survivor.name })).toBeChecked();
    } else {
      await expect(arrange).toHaveCount(0);
      await expect(dialog.getByRole("status")).toContainText("selected cards were removed");
      await dialog.getByRole("checkbox", { name: survivor.name }).check();
    }
    await arrange.click();
    await expect(dialog).toHaveCount(0);
    expect((await snapshot(page)).project.scenes.find(({ id }) => id === fixed.id)).toEqual(fixed);
  });
}
