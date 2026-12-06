import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { withMCP } from "./e2e/helpers/mcp.mjs";

// Use the production frontend, Wails runtime and desktop handler. The test entry
// supplies fixed keyboard/button gestures and reads their rendered outcomes.
const mac = process.platform === "darwin";
const folder = await mkdtemp(join(mac ? "/tmp" : tmpdir(), "cq-live-"));
const cli = join(folder, "cartquilt-cli.exe");
let app = join(folder, "desktop.exe");
let child;
try {
  if (mac) {
    const bundle = join(folder, "Cartquilt.app");
    await cp(".local/Cartquilt.app", bundle, { recursive: true });
    app = join(bundle, "Contents/MacOS/Cartquilt");
  }
  execFileSync("go", ["build", "-tags", "release", "-o", cli, "./cmd/cartquilt"], {
    stdio: "inherit",
  });
  execFileSync("go", ["build", "-tags", "production,release,livereviewtest", "-o", app, "."], {
    cwd: resolve("cmd/cartquilt/desktop"),
    stdio: "inherit",
  });
  if (mac) execFileSync("codesign", ["--force", "--sign", "-", join(folder, "Cartquilt.app")]);
  process.env.CARTQUILT_LIVE_SOCKET = join(folder, "live.sock");
  child = spawn(app, [], { cwd: folder, stdio: ["pipe", "pipe", "inherit"] });
  let last;
  createInterface({ input: child.stdout }).on("line", (line) => {
    if (line.startsWith("CARTQUILT_TEST ")) last = JSON.parse(line.slice(15));
  });
  const gesture = (name) => child.stdin.write(name + "\n");
  async function until(description, match) {
    for (let i = 0; i < 100; i++) {
      assert.equal(child.exitCode, null, "desktop exited");
      gesture("status");
      await delay(150);
      if (last && match(last)) return;
    }
    throw Error(`Timed out waiting for ${description}: ${JSON.stringify(last)}`);
  }
  await until("launcher", (s) => s.path === "/");
  await withMCP(cli, folder, ["-mcp", "-live"], async (tool) => {
    const path = join(folder, "River Market");
    const call = (name, args = {}) => tool(name, { path, ...args });
    const created = await call("create_project", { name: "River Market" });
    await until("created project", (s) => s.project === "River Market");
    const room = { width: 20, height: 18 };
    const west = await call("create_scene", {
      ...room,
      name: "West",
      baseRevision: created.revision,
    });
    const east = await call("create_scene", { ...room, name: "East", baseRevision: west.revision });
    await until("live rooms", (s) => s.scenes.join(",") === "West,East");
    gesture("select");
    await until("selection", (s) => s.selected);
    gesture("open");
    await until("scene desk", (s) => s.canvas);
    gesture("paint");
    await until("local draft and undo", (s) => s.draft === "true" && s.undo);
    const before = await readFile(created.path, "utf8");
    const preview = (kind) =>
      call("preview_blockout", {
        sceneId: west.sceneId,
        baseRevision: east.revision,
        edits: [{ op: "paint", kind, area: { x: 2, y: 2, width: 1, height: 1 } }],
      });
    await preview("blocked");
    await until("candidate terrain", (s) => s.terrain === "#df8077" && s.undo);
    await preview("water");
    await until("revised terrain", (s) => s.terrain === "#6da9c7");
    gesture("dismiss");
    await until("dismissed draft", (s) => !s.proposal && s.draft === "true" && s.undo);
    assert.equal(await readFile(created.path, "utf8"), before);
    const door = {
      baseRevision: east.revision,
      sourceSceneId: west.sceneId,
      destinationSceneId: east.sceneId,
      exitName: "East gate",
      trigger: { x: 5, y: 4, width: 1, height: 1 },
      entranceName: "Arrival",
      arrival: { x: 2, y: 2 },
    };
    await call("preview_connection", door);
    await until(
      "both endpoints",
      (s) => s.proposal?.includes("East gate") && s.proposal.includes("Arrival"),
    );
    gesture("save");
    await until("conflict after local save", (s) => s.stale && s.draft === "false");
    const local = await call("inspect_scene", { sceneId: west.sceneId });
    assert.notEqual(local.revision, east.revision);
    await assert.rejects(call("preview_connection", door));
    const reviewed = await call("preview_connection", { ...door, baseRevision: local.revision });
    await until("fresh review", (s) => s.proposal && !s.stale);
    gesture("paint");
    await until("second local draft", (s) => s.draft === "true" && s.undo);
    gesture("accept");
    await until("accepted with history", (s) => !s.proposal && s.draft === "true" && s.undo);
    assert.deepEqual((await call("inspect_scene", { sceneId: west.sceneId })).scene.exits, [
      reviewed.exit,
    ]);
    gesture("undo");
    await until("undo preserved", (s) => s.draft === "false");
    gesture("reload");
    await until("reopened scene", (s) => s.canvas && !s.proposal);
    const reopened = await call("open_project");
    assert.deepEqual(reopened.project.scenes[1].entrances, [reviewed.entrance]);
  });
  console.log("Packaged live review passed", process.platform);
} finally {
  if (child) {
    const closed = new Promise((resolve) => child.once("close", resolve));
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await closed;
    }
  }
  await rm(folder, { recursive: true, force: true });
}
