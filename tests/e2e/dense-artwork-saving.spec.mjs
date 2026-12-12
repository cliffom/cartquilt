import { historyButton } from "./helpers/history.mjs";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { denseArtworkSave } from "../fixtures/dense-artwork-save.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { artworkTile, selectArtworkLayer } from "./helpers/artwork-layers.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { projectURL, snapshot } from "./helpers/project.mjs";
import { chooseEditingMode, sceneSaveState, switchScene } from "./helpers/scene-controls.mjs";

test("retains dense artwork history across saves and switches rooms", {
  tag: "@platform-parity",
}, async ({ page, workspace }) => {
  test.setTimeout(60_000);
  const fixture = denseArtworkSave();
  await openWorld(page, workspace, (project) => Object.assign(project, fixture));
  const button = (name) =>
    name === "Undo" || name === "Redo"
      ? historyButton(page, name)
      : page.getByRole("button", { name, exact: true });
  await button("Open scene").click();
  await chooseEditingMode(page, "Artwork", "keyboard");
  await selectArtworkLayer(page, "ground");
  const canvas = page.getByLabel("Artwork canvas");
  await expect(canvas).toHaveCSS("image-rendering", "pixelated");
  const save = button("Save artwork");
  const originTile = async () => {
    const { project } = await snapshot(page);
    const tiles = project.scenes[0].tileLayers[0].tiles;
    expect(tiles).toHaveLength(16384);
    return tiles.find(({ x, y }) => x === 0 && y === 0).tile;
  };

  for (const tile of ["rug", "floor", "rug"]) {
    await artworkTile(page, tile).click();
    await canvas.press("ArrowRight");
    await canvas.press("ArrowLeft");
    await canvas.press("Enter");
    await expect(canvas).toBeFocused();
    await expect(sceneSaveState(page)).toHaveText("Artwork unsaved");
    await button("Undo").click();
    await expect(save).toBeDisabled();
    await button("Redo").click();
    await expect(save).toBeEnabled();
    await save.click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    expect(await originTile()).toBe(tile);

    for (const name of ["Room 1", "Room 2", "Room 3", "Room 0"]) {
      await switchScene(page, name);
      const zoom = button("Zoom in");
      if (await zoom.isEnabled()) await zoom.click();
    }
    await expect(button("Undo")).toBeEnabled();
  }
  await button("Undo").click();
  await save.click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect(await originTile()).toBe("floor");
});

test("validates the same dense bulk restore in the browser and MCP", async ({
  page,
  workspace,
}) => {
  test.setTimeout(60_000);
  const fixture = denseArtworkSave();
  const layers = fixture.scenes[0].tileLayers;
  fixture.scenes[0].tileLayers = [];
  await openWorld(page, workspace, (project) => Object.assign(project, fixture));
  const before = await snapshot(page);
  const url = new URL("./api/project/scenes/room-0/artwork", projectURL(page)).href;
  const mcpProject = join(workspace.folder, "mcp-bulk");
  await cp(join(workspace.folder, "threadvale"), mcpProject, { recursive: true });
  const args = { baseRevision: before.revision, layers };
  const httpStart = performance.now();
  const response = await page.request.put(url, { data: args });
  await expect(response).toBeOK();
  const http = await response.json();
  const httpMilliseconds = performance.now() - httpStart;
  expect(http.project.scenes[0].tileLayers).toEqual(layers);
  expect(http.project.scenes.slice(1)).toEqual(before.project.scenes.slice(1));

  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const target = { path: mcpProject, sceneId: "room-0" };
    const mcpStart = performance.now();
    const restored = await call("restore_scene_layer", { ...target, ...args });
    const mcpMilliseconds = performance.now() - mcpStart;
    if (process.env.CARTQUILT_ARTWORK_BULK_TIMINGS) {
      console.log(JSON.stringify({ httpMilliseconds, mcpMilliseconds }));
    }
    expect(restored).toEqual(http);
    await expect(call("restore_scene_layer", { ...target, ...args })).rejects.toThrow(
      "project changed on disk",
    );
    const stale = await page.request.put(url, { data: args });
    expect(stale.status()).toBe(409);
    expect(await snapshot(page)).toEqual({ revision: restored.revision, project: http.project });
  });
});
