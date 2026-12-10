import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { withMCP } from "../tests/e2e/helpers/mcp.mjs";
import { denseArtworkSave } from "../tests/fixtures/dense-artwork-save.mjs";

const [desktop, cli, cycles = "8", profile] = process.argv.slice(2);
assert(
  desktop && cli && process.platform === "darwin",
  "Pass the macOS probe and release CLI paths",
);
const cycleCount = Number(cycles);
assert(Number.isInteger(cycleCount) && cycleCount >= 0, "Cycle count must be nonnegative");
const folder = await mkdtemp("/tmp/cq-save-");
const source = process.env.CARTQUILT_BENCH_MANIFEST;
const connected = process.env.CARTQUILT_BENCH_MCP !== "0";
const openWithMCP = connected && (!source || process.env.CARTQUILT_BENCH_OPEN === "live");
const heavy = Number(process.env.CARTQUILT_BENCH_HEAVY ?? "4");
assert(Number.isInteger(heavy) && heavy >= 1 && heavy <= 4);
const manifest = join(folder, source ? "sandbox/cartquilt.json" : "project.json");
if (source) {
  assert.equal((await stat(source)).isFile(), true, "Pass the Sandbox manifest, not its directory");
  const original = JSON.parse(await readFile(source, "utf8"));
  assert.deepEqual(
    original.scenes.map(({ name }) => name),
    ["Test", "Benchmark", "Benchmark Dense", "Benchmark Wide", "Benchmark Tall"],
  );
  await cp(dirname(resolve(source)), dirname(manifest), { recursive: true, dereference: true });
  if (heavy < 4) {
    // Keep all scene identities, layout and imported assets; clear off-scope heavy scenes.
    for (const scene of original.scenes.slice(heavy + 1)) {
      delete scene.tileLayers;
      delete scene.blockout;
    }
    await writeFile(manifest, JSON.stringify(original, null, 2) + "\n");
  }
} else {
  await writeFile(manifest, JSON.stringify(denseArtworkSave(), null, 2));
}
const fixture = JSON.parse(await readFile(manifest, "utf8"));
const sceneCount = fixture.scenes.length;
const control = source ? fixture.scenes[0] : fixture.scenes[3];
const edited = source ? fixture.scenes[1] : fixture.scenes[0];
const visits = source ? fixture.scenes.slice(2, heavy + 1) : fixture.scenes.slice(1, 3);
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
    assert(app.exitCode === null && app.signalCode === null, "desktop exited");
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
async function captureProfile() {
  if (!profile) return;
  profileWritten = false;
  gesture("dense-profile");
  for (let i = 0; i < 100 && !profileWritten; i++) await delay(50);
  assert(profileWritten, "Timed out writing the desktop heap profile");
}
async function openRoom(scene) {
  if (last.canvas) {
    gesture("world");
    await until("world map", (s) => !s.canvas && s.scenes.length === sceneCount);
  }
  gesture(`benchmark-room ${scene.name}`);
  await until("selected room", (s) => s.selectedCard === scene.id);
  gesture("open");
  await until("scene canvas", (s) => s.canvas && s.path.endsWith(`/${scene.id}/`));
}
async function zoomTo(target) {
  for (let attempts = 0; Number.parseInt(last.benchmarkZoom, 10) !== target; attempts++) {
    assert(attempts < 10, `Could not reach ${target}% zoom: ${last.benchmarkZoom}`);
    const from = Number.parseInt(last.benchmarkZoom, 10);
    assert(Number.isFinite(from), "Scene zoom level not visible");
    gesture(from < target ? "benchmark-zoom-in" : "benchmark-zoom-out");
    await until(`zoom from ${from}%`, (s) => Number.parseInt(s.benchmarkZoom, 10) !== from, 25);
  }
}
async function run(call) {
  const launcher = await footprint();
  peak = { main: launcher.main, total: launcher.total };
  const start = performance.now();
  if (openWithMCP) await call("open_project", { path: manifest });
  else gesture(`benchmark-recent ${manifest}`);
  await until("world", (s) => s.scenes.length === sceneCount, 25);
  const milliseconds = performance.now() - start;
  const world = await footprint();
  await delay(8000);
  const idleWorld = await footprint();
  console.log(
    JSON.stringify({
      checkpoint: "open",
      connected,
      openWithMCP,
      heavy,
      milliseconds,
      launcher,
      world,
      idleWorld,
      peak,
    }),
  );
  peak = undefined;
  if (cycleCount === 0) await captureProfile();
  for (let cycle = 0; cycle < cycleCount; cycle++) {
    for (const scene of visits) {
      await openRoom(scene);
      if (source) {
        await zoomTo(100);
        await zoomTo(500);
        await zoomTo(100);
      } else gesture("zoom-scene");
    }
    await openRoom(edited);
    if (source) await zoomTo(100);
    gesture("artwork");
    await until("artwork palette", (s) => s.tilePickerIDs.includes("rug"));
    const tile = cycle % 2 ? "floor" : source ? "wall" : "rug";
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
    const ground = saved.scenes.find(({ id }) => id === edited.id).tileLayers[0].tiles;
    assert.equal(ground.length, edited.tileLayers[0].tiles.length);
    assert.equal(ground.find(({ x, y }) => x === 0 && y === 0).tile, tile);
    await openRoom(control);
    await delay(1500);
    const idle = await footprint();
    console.log(JSON.stringify({ cycle, milliseconds, before, peak: during, idle }));
  }
  if (cycleCount > 0) {
    await delay(10000);
    console.log(JSON.stringify({ checkpoint: "final-idle", ...(await footprint()) }));
    await captureProfile();
  }
}
try {
  gesture("foreground");
  await until("launcher", (s) => s.path === "/" && s.benchmarkLauncher);
  await delay(350);
  if (connected) await withMCP(resolve(cli), folder, ["-mcp", "-live"], run);
  else await run();
} finally {
  sample.kill();
  app.kill();
  // A stuck WebView can prevent the disposable test host from quitting normally.
  const forceQuit = setTimeout(() => app.kill("SIGKILL"), 2000);
  await closed;
  clearTimeout(forceQuit);
  await rm(folder, { recursive: true, force: true });
}
