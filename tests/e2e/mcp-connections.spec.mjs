import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { expect, test } from "./fixtures.mjs";
import { stroke } from "./helpers/canvas.mjs";
import { mockStandardGamepad } from "./helpers/playtest.mjs";
import { snapshot } from "./helpers/project.mjs";

// Exercise the same newline-delimited stdio transport as the installed plugin.
const mcpTest = test.extend({
  callTool: async ({ workspace }, use) => {
    const binary = fileURLToPath(new URL("../../.local/cartquilt-e2e.exe", import.meta.url));
    const child = spawn(binary, ["-mcp"], {
      cwd: workspace.folder,
      stdio: ["pipe", "pipe", "inherit"],
    });
    const closed = new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    let id = 0;
    const send = (message) =>
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
    const request = async (method, params) => {
      send({ id: ++id, method, params });
      for (;;) {
        const line = await lines.next();
        if (line.done) throw Error("MCP server closed before replying to " + method);
        const reply = JSON.parse(line.value);
        if (reply.id !== id) continue;
        if (reply.error) throw Error(reply.error.message);
        return reply.result;
      }
    };
    try {
      await request("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "browser-test", version: "1" },
      });
      send({ method: "notifications/initialized" });
      await use(async (name, args) => {
        const result = await request("tools/call", { name, arguments: args });
        if (result.isError) throw Error(result.content[0].text);
        return result.structuredContent;
      });
    } finally {
      child.stdin.end();
      await closed;
    }
  },
});

mcpTest(
  "previews a door, preserves concurrent browser edits, and walks to the reviewed entrance",
  async ({ page, workspace, callTool }) => {
    await mockStandardGamepad(page);
    const path = join(workspace.folder, "Two rooms");
    const call = (name, args) => callTool(name, { path, ...args });
    const created = await call("create_project", { name: "Two rooms" });
    const room = { width: 20, height: 18 };
    const west = await call("create_scene", {
      ...room,
      baseRevision: created.revision,
      name: "West",
    });
    const east = await call("create_scene", { ...room, baseRevision: west.revision, name: "East" });
    const ready = await call("apply_blockout", {
      sceneId: west.sceneId,
      baseRevision: east.revision,
      edits: [{ op: "place", kind: "player-spawn", area: { x: 2, y: 4, width: 1, height: 1 } }],
    });
    const args = {
      baseRevision: ready.revision,
      sourceSceneId: west.sceneId,
      destinationSceneId: east.sceneId,
      exitName: "East gate",
      trigger: { x: 4, y: 4, width: 1, height: 2 },
      entranceName: "Landing",
      arrival: { x: 19, y: 5 },
    };
    const manifest = () => readFile(created.path, "utf8");
    const before = await manifest();
    const preview = await call("preview_connection", args);
    expect(await call("preview_connection", args)).toEqual(preview);
    expect(preview.exit.destination).toEqual({
      sceneId: east.sceneId,
      entranceId: preview.entrance.id,
    });
    expect(preview.exit).toMatchObject(args.trigger);
    expect(preview.entrance).toMatchObject(args.arrival);
    expect(await manifest()).toBe(before);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(workspace.origin);
    await page.getByRole("button", { name: "Open Project…", exact: true }).click();
    await page.getByLabel("Project folder or JSON file").fill(path);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open project").click();
    const map = page.getByLabel("World map canvas");
    await map.getByRole("button", { name: "West", exact: true }).dblclick();
    const paint = async (y) => {
      await stroke(page, 1, y, 3, y);
      await page.mouse.up();
    };
    await paint(1);
    await button("Save blockout").click();
    await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
    const afterSave = await manifest();
    await expect(call("apply_connection", args)).rejects.toThrow("project changed on disk");
    expect(await manifest()).toBe(afterSave);

    await paint(2);
    const inspected = await call("inspect_scene", { sceneId: west.sceneId });
    expect(inspected.scene.blockout.terrain).toEqual([
      { kind: "blocked", x: 1, y: 1, width: 3, height: 1 },
    ]);
    args.baseRevision = inspected.revision;
    const accepted = await call("preview_connection", args);
    const applied = await call("apply_connection", args);
    expect(applied.revision).not.toBe(accepted.revision);
    expect(applied).toEqual({ ...accepted, revision: applied.revision });
    const committed = await manifest();
    expect(await call("apply_connection", args)).toEqual(applied);
    expect(await manifest()).toBe(committed);
    const destination = await call("inspect_scene", { sceneId: east.sceneId });
    expect(destination.scene.entrances).toEqual([accepted.entrance]);
    expect(destination.incoming).toEqual([{ sourceSceneId: west.sceneId, exit: accepted.exit }]);

    await expect(
      page.locator('.scene-save-state[data-draft="true"][title*="blockout"]'),
    ).toBeVisible();
    await button("Save blockout").click();
    await expect(page.getByRole("status", { name: "Scene save state" })).toHaveText("Saved");
    const saved = (await snapshot(page)).project.scenes;
    expect(saved[0].blockout.terrain).toEqual([
      {
        kind: "blocked",
        x: 1,
        y: 1,
        width: 3,
        height: 2,
      },
    ]);
    expect(saved[0].exits).toEqual([accepted.exit]);
    expect(saved[1].entrances).toEqual([accepted.entrance]);
    await page.reload();
    await button("Play scene").click();
    await page.keyboard.down("ArrowRight");
    const arrival = page.getByRole("dialog", { name: "Playtest East" });
    await expect(arrival.getByRole("status")).toHaveText("East gate → East · Landing");
    await page.keyboard.up("ArrowRight");
    const player = arrival.getByRole("img", { name: "Player" });
    await expect(player).toHaveCSS("--player-x", String(accepted.entrance.x * 8));
    await expect(player).toHaveCSS("--player-y", String(accepted.entrance.y * 8));
  },
);
