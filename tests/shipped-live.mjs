// Exercise the actual package and its bundled CLI. No probe, CDP or injected DOM input.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir, release } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { withMCP } from "./e2e/helpers/mcp.mjs";

const mac = process.platform === "darwin";
const root = resolve(process.argv[2] ?? ".local/Cartquilt.app/Contents");
const app = join(root, mac ? "MacOS/Cartquilt" : "Cartquilt.exe");
const cli = join(root, mac ? "Helpers/cartquilt" : "bin/cartquilt.exe");
const sha = async (file) =>
  createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
const build = {
  os: release(),
  platform: process.platform,
  app: await sha(app),
  cli: await sha(cli),
};
const folder = await mkdtemp(join(mac ? "/tmp" : tmpdir(), "cq-ship-"));
const socket = join(folder, "live.sock");
process.env.CARTQUILT_LIVE_SOCKET = socket;
const path = join(folder, "Canal");
// Launch from a disposable test account. The OS can manage additional persistent
// WebKit data outside HOME. Keep WebView2 and application preferences temporary.
const profile = mac
  ? { HOME: folder, CFFIXED_USER_HOME: folder }
  : { WEBVIEW2_USER_DATA_FOLDER: join(folder, "profile") };
const child = spawn(app, [], {
  cwd: folder,
  stdio: "inherit",
  env: { ...process.env, ...profile },
});
const closed = new Promise((resolve) => child.once("close", resolve));
async function waitFor(description, ready) {
  for (let i = 0; i < 100; i++) {
    assert.equal(child.exitCode, null, "package exited before " + description);
    if (await ready()) return;
    await delay(150);
  }
  throw Error("Timed out waiting for " + description);
}
try {
  // The lock precedes net.Listen. On Windows enumerate the directory because
  // opening an AF_UNIX pathname as a normal file can fail.
  await waitFor("private socket", async () => (await readdir(folder)).includes("live.sock"));
  const deadline = Date.now() + 60000;
  let started = false;
  while (!started) {
    try {
      await withMCP(cli, folder, ["-mcp", "-live"], async (tool) => {
        await tool("desktop_session", {});
        started = true;
        await verify(tool);
      });
    } catch (error) {
      // Never repeat a mutation after a transport error.
      if (
        started ||
        child.exitCode !== null ||
        child.signalCode !== null ||
        Date.now() >= deadline ||
        !/MCP server closed before replying to initialize|desktop did not respond/.test(
          error.message,
        )
      )
        throw error;
      await delay(150);
    }
  }
} finally {
  if (child.exitCode === null && child.signalCode === null) child.kill();
  await closed;
  // WebView2 child processes can briefly retain profile files after the host exits.
  await rm(folder, { recursive: true, force: true, maxRetries: 10 });
}
async function verify(tool) {
  const call = (name, args = {}) => tool(name, { path, ...args });
  const status = () => tool("desktop_session", {});
  const start = await call("create_project", { name: "Canal" });
  const current = async (revision) =>
    waitFor("workbench revision " + revision, async () => (await status()).revision === revision);
  await current(start.revision);
  const room = await call("create_scene", {
    name: "Dock",
    width: 20,
    height: 18,
    baseRevision: start.revision,
  });
  await current(room.revision);
  const sceneId = room.sceneId;
  const propose = (baseRevision, kind) =>
    call("preview_blockout", {
      sceneId,
      baseRevision,
      edits: [{ op: "paint", kind, area: { x: 4, y: 1, width: 4, height: 1 } }],
    });
  const before = await sha(start.path);
  const water = await propose(room.revision, "water");
  const decision = { proposalId: water.proposalId, decision: "accept" };
  await waitFor("proposal target", async () => {
    const state = await status();
    return state.sceneId === sceneId && state.proposalId === water.proposalId;
  });
  assert.equal(await sha(start.path), before);
  let accepted;
  await waitFor("desktop acknowledgement", async () => {
    try {
      accepted = await call("review_proposal", decision);
      return true;
    } catch (error) {
      if (!/desktop preview/.test(error.message)) throw error;
      return false;
    }
  });
  assert.notEqual(accepted.revision, room.revision);
  const committed = await sha(start.path);
  assert.notEqual(committed, before);
  assert.deepEqual(await call("review_proposal", decision), accepted);
  assert.equal(await sha(start.path), committed);
  await current(accepted.revision);
  const other = await propose(accepted.revision, "blocked");
  await waitFor("second proposal", async () => (await status()).proposalId === other.proposalId);
  await call("review_proposal", { proposalId: other.proposalId, decision: "dismiss" });
  await waitFor("dismissal", async () => !(await status()).proposalId);
  assert.equal(await sha(start.path), committed);
  const inspected = await call("inspect_scene", { sceneId });
  assert.equal(inspected.revision, accepted.revision);
  assert.deepEqual(inspected.scene.blockout, water.blockout);
  await withMCP(cli, folder, ["-mcp"], async (read) => {
    const disk = await read("inspect_scene", { path, sceneId });
    assert.equal(disk.revision, accepted.revision);
    assert.deepEqual(disk.scene, inspected.scene);
  });
  console.log(
    JSON.stringify({
      test: "shipped-live",
      ...build,
      sceneId,
      base: room.revision,
      accepted: water.proposalId,
      revision: accepted.revision,
      dismissed: other.proposalId,
      before,
      committed,
    }),
  );
}
