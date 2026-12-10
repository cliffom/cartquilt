import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { arch, release, tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const runs = Number(process.argv[2] ?? 9);
if (!Number.isInteger(runs) || runs < 3) throw Error("Specify at least three runs.");
const executable = process.platform === "win32" ? "./cartquilt.exe" : "./cartquilt";
const fixture = "tests/fixtures/lockkeepers-crossing";
const viewport = { width: 1200, height: 800 };

function startService() {
  const child = spawn(executable, ["-port", "0", "-project", ""], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  const closed = once(child, "close");
  const origin = new Promise((resolve, reject) => {
    let logs = "";
    child.stderr.on("data", (chunk) => {
      logs += chunk;
      const address = logs.match(/Cartquilt at (http:\/\/127\.0\.0\.1:\d+)\r?\n/);
      if (address) resolve(address[1]);
    });
    child.once("error", reject);
    child.once("exit", () => reject(Error(`Cartquilt stopped. ${logs}`)));
  });
  return { child, closed, origin };
}

async function measure(browser) {
  const folder = await mkdtemp(join(tmpdir(), "cartquilt-startup-"));
  const path = join(folder, "lockkeepers-crossing");
  await cp(fixture, path, { recursive: true });
  const { child, closed, origin } = startService();
  let context;
  try {
    const url = await origin;
    context = await browser.newContext({ viewport });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const requests = [];
    const timings = {};
    let stage;
    let start;
    page.on("request", (request) => {
      requests.push({ request, stage, offset: performance.now() - start });
    });
    const begin = (name) => {
      stage = name;
      start = performance.now();
    };
    const ready = () => {
      timings[stage] = performance.now() - start;
    };
    const button = (name) => page.getByRole("button", { name, exact: true });

    begin("launcher");
    await page.goto(url, { waitUntil: "commit" });
    await button("Open Project…").waitFor();
    ready();
    await button("Open Project…").click();
    await page.getByLabel("Project folder or JSON file").fill(path);

    begin("project");
    await button("Open project").click();
    await page.getByRole("heading", { name: "World map", exact: true }).waitFor();
    await button("Open scene").waitFor();
    ready();

    begin("scene");
    await button("Open scene").click();
    await page.getByRole("button", { name: /^Editing mode: Blockout/ }).click();
    await page
      .getByRole("group", { name: "Editing target" })
      .getByRole("button", { name: "Artwork", exact: true })
      .click();
    await page
      .getByRole("group", { name: "Tile palette" })
      .locator("[data-tile-id]")
      .first()
      .waitFor();

    begin("play");
    await button("Play scene").click();
    const play = page.getByRole("region", { name: "Playtest view" });
    await play.getByRole("img", { name: "Player" }).waitFor();
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("aria-label") === "Playtest view",
    );
    ready();

    // Capture requests that start before readiness but finish after it.
    await page.waitForLoadState("networkidle");
    return {
      timings,
      requests: await Promise.all(
        requests.map(async ({ request, stage, offset }) => {
          const response = await request.response();
          const { responseEnd } = request.timing();
          return {
            stage,
            method: request.method(),
            path: request.url().replace(url, ""),
            offsetMs: Math.round(offset),
            durationMs: Math.round(responseEnd),
            status: response?.status(),
          };
        }),
      ),
    };
  } finally {
    await context?.close();
    child.kill();
    await closed.catch(() => {});
    await rm(folder, { recursive: true, force: true });
  }
}

const browser = await chromium.launch();
try {
  const results = [];
  for (let i = 0; i < runs; i++) results.push(await measure(browser));
  const summary = {};
  for (const stage of ["launcher", "project", "play"]) {
    const values = results.map(({ timings }) => timings[stage]).sort((a, b) => a - b);
    const low = values[Math.floor((runs - 1) / 2)];
    const high = values[Math.floor(runs / 2)];
    summary[stage] = { median: (low + high) / 2, min: values[0], max: values.at(-1) };
  }
  console.log(
    JSON.stringify(
      {
        fixture,
        viewport,
        browser: browser.version(),
        node: process.version,
        platform: `${process.platform} ${arch()} ${release()}`,
        summary,
        results,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
