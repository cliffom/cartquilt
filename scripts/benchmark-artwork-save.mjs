import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { withMCP } from "../tests/e2e/helpers/mcp.mjs";
import { denseArtworkSave } from "../tests/fixtures/dense-artwork-save.mjs";

const [desktop, cli, cycles = "8", profile] = process.argv.slice(2);
assert(
  desktop && cli && process.platform === "darwin",
  "Pass the macOS probe and release CLI paths",
);
const folder = await mkdtemp("/tmp/cq-save-");
const manifest = join(folder, "project.json");
await writeFile(manifest, JSON.stringify(denseArtworkSave(), null, 2));
const socket = join(folder, "live.sock");
process.env.CARTQUILT_LIVE_SOCKET = socket;
const env = {
  ...process.env,
  ...(profile && { CARTQUILT_TEST_HEAP_PROFILE: resolve(profile) }),
};
const webKitPIDs = () =>
  spawnSync("ps", ["-axo", "pid=,comm="], { encoding: "utf8" })
    .stdout.split("\n")
    .filter((line) => /com\.apple\.WebKit\.(GPU|Networking|WebContent)/.test(line))
    .map((line) => Number(line.trim().split(/\s+/)[0]));
const existingWebKit = new Set(webKitPIDs());
const app = spawn(resolve(desktop), { env, cwd: folder, stdio: ["pipe", "pipe", "inherit"] });
const closed = new Promise((resolve) => app.once("close", resolve));
const sample = spawn(
  "python3",
  [
    "-u",
    "-c",
    `
import ctypes, json, subprocess, sys, time
libproc = ctypes.CDLL("/usr/lib/libproc.dylib")
app = int(sys.argv[1])
excluded = set(map(int, sys.argv[2:]))
while True:
    webkit = {}
    for line in subprocess.check_output(["ps", "-axo", "pid=,comm="], text=True).splitlines():
        pid, name = line.strip().split(maxsplit=1)
        if "com.apple.WebKit." in name and int(pid) not in excluded:
            webkit[int(pid)] = name
    def footprint(pid):
        # RUSAGE_INFO_V0: UUID followed by ten uint64 fields.
        info = (ctypes.c_uint64 * 12)()
        return info[9] if libproc.proc_pid_rusage(pid, 0, ctypes.byref(info)) == 0 else 0
    main = footprint(app)
    print(json.dumps({"main": main, "total": main + sum(map(footprint, webkit))}))
    time.sleep(.025)
`,
    String(app.pid),
    ...existingWebKit,
  ],
  { stdio: ["ignore", "pipe", "inherit"] },
);
let last, memory, current, peak;
let profileWritten = false;
createInterface({ input: app.stdout }).on("line", (line) => {
  if (line.startsWith("CARTQUILT_TEST ")) last = JSON.parse(line.slice(15));
  if (line.startsWith("CARTQUILT_MEMORY ")) memory = JSON.parse(line.slice(17));
  if (line === "CARTQUILT_PROFILE_WRITTEN") profileWritten = true;
});
createInterface({ input: sample.stdout }).on("line", (line) => {
  current = JSON.parse(line);
  if (peak) {
    peak.main = Math.max(peak.main, current.main);
    peak.total = Math.max(peak.total, current.total);
  }
});
const gesture = (name) => app.stdin.write(`${name}\n`);
async function until(description, match, interval = 100) {
  for (let i = 0; i < 450; i++) {
    assert.equal(app.exitCode, null, "desktop exited");
    gesture("status");
    await delay(interval);
    if (last && match(last)) return;
  }
  throw Error(`Timed out waiting for ${description}: ${JSON.stringify(last)}`);
}
async function footprint() {
  memory = undefined;
  gesture("dense-memory");
  for (let i = 0; i < 100; i++) {
    if (memory && current) return { ...current, ...memory };
    await delay(10);
  }
  throw Error("Timed out sampling desktop process memory");
}
try {
  await until("launcher", (s) => s.path === "/");
  await withMCP(resolve(cli), folder, ["-mcp", "-live"], async (call) => {
    await call("open_project", { path: manifest });
  });
  await until("world", (s) => s.scenes.length === 4);
  async function openRoom(index) {
    if (last.canvas) {
      gesture("world");
      await until("world map", (s) => !s.canvas && s.scenes.length === 4);
    }
    gesture(`dense-room-${index}`);
    await until("selected room", (s) => s.selectedCard === `room-${index}`);
    gesture("open");
    await until("scene canvas", (s) => s.canvas && s.path.endsWith(`room-${index}/`));
  }
  for (let cycle = 0; cycle < Number(cycles); cycle++) {
    await openRoom(1);
    gesture("zoom-scene");
    await openRoom(2);
    gesture("zoom-scene");
    await openRoom(0);
    gesture("artwork");
    await until("artwork palette", (s) => s.tilePickerIDs.includes("rug"));
    const tile = cycle % 2 ? "floor" : "rug";
    gesture(`dense-paint-${tile}`);
    await until("painted draft", (s) => s.draft && s.undo);
    gesture("undo");
    await until("undo restored the saved canvas", (s) => !s.draft);
    gesture("dense-redo");
    await until("redo restored the draft", (s) => s.draft);
    const before = await footprint();
    peak = { main: before.main, total: before.total };
    const start = performance.now();
    gesture("dense-save");
    await until("persisted artwork", (s) => s.saveState === "Saved" && !s.draft, 25);
    const milliseconds = performance.now() - start;
    const during = peak;
    peak = undefined;
    const saved = JSON.parse(await readFile(manifest, "utf8"));
    const ground = saved.scenes[0].tileLayers[0].tiles;
    assert.equal(ground.length, 16384);
    assert.equal(ground.find(({ x, y }) => x === 0 && y === 0).tile, tile);
    await openRoom(3);
    await delay(1500);
    const idle = await footprint();
    console.log(JSON.stringify({ cycle, milliseconds, before, peak: during, idle }));
  }
  if (profile) {
    gesture("dense-profile");
    for (let i = 0; i < 100 && !profileWritten; i++) await delay(50);
    assert(profileWritten, "Timed out writing the desktop heap profile");
  }
} finally {
  sample.kill();
  app.kill();
  await closed;
  await rm(folder, { recursive: true, force: true });
}
