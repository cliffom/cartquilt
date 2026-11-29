import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { arch, cpus, release, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { chromium } from "@playwright/test";

const viewport = { width: 640, height: 480 };
const desktop = { width: 1440, height: 900 };
const scene = { id: "scrolling-yard", name: "Scrolling Yard", width: 384, height: 192 };
const scenePixels = { width: scene.width * 8, height: scene.height * 8 };
const kinds = ["walkable", "blocked", "water", "hazard"];
const terrain = [];
for (let y = 0; y < scene.height; y += 4) {
  for (let x = 0; x < scene.width; x += 6) {
    const kind = kinds[(x / 6 + y / 4) % kinds.length];
    terrain.push({ kind, x, y, width: 3, height: 2 });
  }
}
const repetitions = 5;
const path = Array.from({ length: 181 }, (_, i) => ({ x: 96 + i * 12, y: 64 + i * 4 }));
const engines = ["DOM", "Canvas"];

async function waitForService(child) {
  const lines = createInterface({ input: child.stderr });
  let diagnostics = "";
  try {
    return await new Promise((resolve, reject) => {
      child.once("error", reject);
      lines.once("close", () => reject(Error(`Cartquilt exited before startup.\n${diagnostics}`)));
      lines.on("line", (line) => {
        diagnostics += `${line}\n`;
        const address = line.match(/Cartquilt at (http:\/\/127\.0\.0\.1:\d+)/);
        if (address) resolve(address[1]);
      });
    });
  } finally {
    lines.close();
  }
}

async function prepare(page, origin, engine) {
  const legacy = engine === "DOM";
  await page.goto(legacy ? origin : `${origin}/workbench.html?world`);
  if (legacy) {
    await page.locator(`.card[data-id="${scene.id}"]`).dblclick();
    await page.locator("#canvas.scene .blockout-terrain").first().waitFor({ state: "attached" });
  } else {
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    await page.getByLabel("Blockout canvas").waitFor();
  }
  // Match the aperture and the scene's native pixel scale. No editor code is replaced.
  await page.addStyleTag({
    content: `
      #canvas.scene, .blockout-viewport {
        flex: none; width: ${viewport.width}px; height: ${viewport.height}px;
        scrollbar-width: none;
      }
      #canvas.scene { display: block; }
      #canvas.scene #plane { width: ${scenePixels.width}px; }
    `,
  });
  await page.waitForFunction(
    ({ legacy, viewport, scenePixels, regions }) => {
      const surface = document.querySelector(legacy ? "#canvas.scene" : ".blockout-viewport");
      const plane = surface?.querySelector(legacy ? "#plane" : ".blockout-plane");
      if (
        surface?.clientWidth !== viewport.width ||
        surface.clientHeight !== viewport.height ||
        plane?.offsetWidth !== scenePixels.width ||
        plane.offsetHeight !== scenePixels.height
      ) {
        return false;
      }
      return legacy
        ? plane.querySelectorAll(".blockout-terrain").length === regions
        : plane.querySelector("canvas")?.width === viewport.width;
    },
    { legacy, viewport, scenePixels, regions: terrain.length },
  );
}

async function move(page, engine, offsets, countRedraws = false) {
  return page.evaluate(
    async ({ legacy, offsets, countRedraws }) => {
      const surface = document.querySelector(legacy ? "#canvas.scene" : ".blockout-viewport");
      const plane = surface.querySelector(legacy ? "#plane" : ".blockout-plane");
      const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const frames = [];
      const redrawOffsets = [];
      const ctx = countRedraws ? plane.querySelector("canvas").getContext("2d") : null;
      const clearRect = ctx?.clearRect;
      if (ctx) {
        ctx.clearRect = function (x, y, width, height) {
          clearRect.call(this, x, y, width, height);
          if (x === 0 && y === 0 && width === this.canvas.width && height === this.canvas.height) {
            const offset = [surface.scrollLeft, surface.scrollTop];
            // The renderer draws synchronously after its full clear.
            queueMicrotask(() => redrawOffsets.push(offset));
          }
        };
      }
      try {
        for (const { x, y } of offsets) {
          frames.push(await nextFrame());
          // The legacy camera pans by changing the plane's transform. The workbench handles
          // scroll changes through its regular scroll listener and Canvas 2D redraw.
          if (legacy) plane.style.transform = `translate(${-x}px, ${-y}px) scale(1)`;
          else surface.scrollTo(x, y);
        }
        frames.push(await nextFrame());
        const transform = new DOMMatrix(getComputedStyle(plane).transform);
        const last = offsets.at(-1);
        if (
          (legacy && (transform.e !== -last.x || transform.f !== -last.y)) ||
          (!legacy && (surface.scrollLeft !== last.x || surface.scrollTop !== last.y))
        ) {
          throw Error("The scene did not reach the benchmark's target camera offset.");
        }
        return { frames: frames.slice(1).map((time, i) => time - frames[i]), redrawOffsets };
      } finally {
        if (ctx) delete ctx.clearRect;
      }
    },
    { legacy: engine === "DOM", offsets, countRedraws },
  );
}

async function measure(browser, origin, engine) {
  const page = await browser.newPage({ viewport: desktop, deviceScaleFactor: 1 });
  try {
    await prepare(page, origin, engine);
    const session = await page.context().newCDPSession(page);
    await session.send("Performance.enable");
    const read = async () => {
      const { metrics } = await session.send("Performance.getMetrics");
      return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
    };
    await move(page, engine, path.slice(1, 46));
    await move(page, engine, [path[0], path[0], path[0]]);
    const before = await read();
    const requestedOffsets = path.slice(1);
    const { frames, redrawOffsets } = await move(
      page,
      engine,
      requestedOffsets,
      engine === "Canvas",
    );
    const after = await read();
    const requested = new Set(requestedOffsets.map(({ x, y }) => `${x}/${y}`));
    const matchedRedraws = redrawOffsets
      .map(([x, y]) => `${x}/${y}`)
      .filter((key) => requested.has(key));
    if (engine === "Canvas") {
      if (!matchedRedraws.length)
        throw Error("No Canvas redraws at the requested offsets were observed.");
      const drawn = await page.getByLabel("Blockout canvas").evaluate((canvas) => {
        // At the final offset these pixel centers land in the gap and start of the next region.
        const ctx = canvas.getContext("2d");
        return (
          ctx.getImageData(4, 4, 1, 1).data[3] === 0 && ctx.getImageData(4, 20, 1, 1).data[3] > 0
        );
      });
      if (!drawn) throw Error("Canvas did not redraw the expected terrain at the final offset.");
    }
    const sceneElements = await page
      .locator(engine === "DOM" ? "#plane" : ".blockout-plane")
      .locator("*")
      .count();
    const time = (key) => {
      const milliseconds = (after[key] - before[key]) * 1000;
      if (!Number.isFinite(milliseconds) || milliseconds < 0)
        throw Error(`Chromium did not report a valid ${key} sample.`);
      return milliseconds;
    };
    return {
      sceneElements,
      frames,
      canvasRedraws: engine === "Canvas" ? matchedRedraws.length : null,
      canvasOffsetsRedrawn: engine === "Canvas" ? new Set(matchedRedraws).size : null,
      taskMs: time("TaskDuration"),
      scriptMs: time("ScriptDuration"),
      layoutStyleMs: time("LayoutDuration") + time("RecalcStyleDuration"),
    };
  } finally {
    await page.close();
  }
}

function percentile(values, fraction) {
  return values.toSorted((a, b) => a - b)[Math.ceil(values.length * fraction) - 1];
}

const folder = await mkdtemp(join(tmpdir(), "cartquilt-renderers-"));
let child;
let closed;
let browser;
try {
  const project = join(folder, "project.json");
  await writeFile(
    project,
    JSON.stringify({
      version: 1,
      id: "renderer-benchmark",
      name: "Renderer benchmark",
      scenes: [
        {
          ...scene,
          world: { x: 0, y: 0 },
          actors: [],
          blockout: { profile: "top-down", terrain },
        },
      ],
    }),
  );
  const binary = join(folder, process.platform === "win32" ? "cartquilt.exe" : "cartquilt");
  await promisify(execFile)("go", ["build", "-o", binary, "./cmd/cartquilt"]);
  child = spawn(binary, ["-project", project, "-port", "0"], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  closed = once(child, "close");
  // Handle spawn errors through waitForService even if the close promise also rejects.
  void closed.catch(() => {});
  const origin = await waitForService(child);
  browser = await chromium.launch();
  const samples = Object.fromEntries(engines.map((engine) => [engine, []]));
  for (let run = 0; run < repetitions; run++) {
    for (const engine of run % 2 ? [...engines].reverse() : engines) {
      samples[engine].push(await measure(browser, origin, engine));
    }
  }
  const round = (value) => Number(value.toFixed(2));
  console.log(
    JSON.stringify(
      {
        environment: {
          chromium: browser.version(),
          osRelease: release(),
          arch: arch(),
          cpu: cpus()[0]?.model,
        },
        desktop,
        viewport,
        scene: { ...scene, regions: terrain.length },
        repetitions,
        requestedUpdatesPerRun: path.length - 1,
        results: Object.fromEntries(
          engines.map((engine) => {
            const runs = samples[engine].map(
              ({
                sceneElements,
                frames,
                canvasRedraws,
                canvasOffsetsRedrawn,
                taskMs,
                scriptMs,
                layoutStyleMs,
              }) => ({
                sceneElements,
                canvasRedraws,
                canvasOffsetsRedrawn,
                frameP50Ms: round(percentile(frames, 0.5)),
                frameP95Ms: round(percentile(frames, 0.95)),
                framesOver25Ms: frames.filter((ms) => ms > 25).length,
                taskMs: round(taskMs),
                scriptMs: round(scriptMs),
                layoutStyleMs: round(layoutStyleMs),
              }),
            );
            return [
              engine,
              {
                median: Object.fromEntries(
                  Object.keys(runs[0]).map((key) => [
                    key,
                    percentile(
                      runs.map((run) => run[key]),
                      0.5,
                    ),
                  ]),
                ),
                runs,
              },
            ];
          }),
        ),
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  child?.kill();
  await closed?.catch(() => {});
  await rm(folder, { recursive: true, force: true });
}
