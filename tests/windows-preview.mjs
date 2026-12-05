// Smoke-test the two shipped entry points outside the checkout on the Windows runner.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, mkdtemp } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";

const cwd = await mkdtemp(join(process.env.RUNNER_TEMP, "Cartquilt preview "));
const project = join(cwd, "Threadvale – 雪");
const cli = join(process.env.RUNNER_TEMP, "cartquilt-cli.exe");
const children = [];
function start(file, args, extraEnv = {}) {
  const child = spawn(file, args, { cwd, env: { ...process.env, ...extraEnv } });
  children.push(child);
  return child;
}
async function firstLine(stream, pattern) {
  for await (const line of createInterface({ input: stream })) {
    if (pattern.test(line)) return line;
  }
  throw Error("Process exited before " + pattern);
}
const timeout = setTimeout(() => {
  for (const child of children) child.kill();
  console.error("Windows smoke test timed out");
  process.exit(1);
}, 120000);
try {
  const server = start(cli, ["-starter", project, "-port", "0"]);
  const message = await firstLine(server.stderr, /Cartquilt at/);
  const origin = message.match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  const html = await (await fetch(origin)).text();
  const bundle = html.match(/src="(\/bundles\/[^"]+\.js)"/)[1];
  assert.equal((await fetch(origin + bundle)).status, 200);
  assert.equal((await (await fetch(origin + "/api/project")).json()).project.name, "Threadvale");

  const mcp = start(cli, ["-mcp"]);
  mcp.stdin.write(
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "preview-ci", version: "1" },
      },
    }) + "\n",
  );
  const reply = JSON.parse(await firstLine(mcp.stdout, /./));
  assert.equal(reply.id, 1);
  assert.ok(reply.result.serverInfo.name);

  const archive = resolve(".local", "Cartquilt-" + process.env.RELEASE_TAG + "-windows-x64.zip");
  const digest = createHash("sha256")
    .update(await readFile(archive))
    .digest("hex");
  assert.equal(
    (await readFile(archive + ".sha256", "utf8")).trim(),
    digest + "  " + archive.split("\\").pop(),
  );
  execFileSync(
    "pwsh",
    [
      "-NoProfile",
      "-Command",
      "Expand-Archive -LiteralPath $env:CQ_ARCHIVE -DestinationPath $env:CQ_EXTRACT",
    ],
    {
      env: { ...process.env, CQ_ARCHIVE: archive, CQ_EXTRACT: cwd },
    },
  );
  const exe = join(cwd, "Cartquilt.exe");
  const productVersion = execFileSync(
    "pwsh",
    ["-NoProfile", "-Command", "(Get-Item -LiteralPath $env:CQ_EXE).VersionInfo.ProductVersion"],
    { encoding: "utf8", env: { ...process.env, CQ_EXE: exe } },
  ).trim();
  assert.equal(productVersion, process.env.RELEASE_TAG);
  const desktop = start(exe, [], {
    WEBVIEW2_USER_DATA_FOLDER: join(cwd, "webview-profile"),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9222",
  });
  desktop.stderr.pipe(process.stderr);
  const endpoint = "http://127.0.0.1:9222";
  while (!(await fetch(endpoint + "/json/version").catch(() => null))?.ok) {
    assert.equal(desktop.exitCode, null, "desktop exited during launch");
    await delay(250);
  }
  const browser = await chromium.connectOverCDP(endpoint);
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? (await context.waitForEvent("page"));
  await page.waitForURL("http://wails.localhost/**");
  await page.getByRole("button", { name: "Open Project", exact: false }).first().waitFor();
  const open = await page.evaluate(async (path) => {
    const body = JSON.stringify({ path });
    const headers = { "Content-Type": "application/json" };
    const unmarked = await fetch("/api/project-open", { method: "POST", headers, body });
    const response = await fetch("/api/project-open", {
      method: "POST",
      headers: { ...headers, "X-Cartquilt-Desktop": "1" },
      body,
    });
    return {
      unmarked: unmarked.status,
      status: response.status,
      url: response.headers.get("Location"),
      body: await response.text(),
    };
  }, project);
  assert.equal(open.unmarked, 403);
  assert.equal(open.status, 200, open.body);
  await page.goto(new URL(open.url, page.url()).href);
  await page.getByRole("button", { name: "World settings", exact: true }).press("Enter");
  const saved = page.waitForResponse(
    (r) => r.request().method() === "PUT" && r.url().endsWith("/api/project/settings"),
  );
  await page.getByRole("button", { name: "Save settings", exact: true }).press("Enter");
  const response = await saved;
  assert.equal(response.status(), 200, await response.text());
  const headers = await response.request().allHeaders();
  assert.equal(headers.origin, "http://wails.localhost");
  assert.equal(headers["x-cartquilt-desktop"], "1");
  console.log("Verified WebView2 save", response.url(), headers.origin, digest);
  await browser.close();
} finally {
  clearTimeout(timeout);
  for (const child of children) child.kill();
}
