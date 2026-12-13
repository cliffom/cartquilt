// Smoke-test the two shipped entry points outside the checkout on the Windows runner.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";
import { placeMarkerArea, stroke } from "./e2e/helpers/canvas.mjs";
import { checkCollisionPicker } from "./e2e/helpers/collision-picker.mjs";
import { checkControlLabel, checkWorldControlLabels } from "./e2e/helpers/control-label.mjs";
import { historyButton } from "./e2e/helpers/history.mjs";
import { checkPackagedMCP } from "./e2e/helpers/packaged-mcp.mjs";
import { chooseEditingMode, editingMode } from "./e2e/helpers/scene-controls.mjs";

const cwd = await mkdtemp(join(process.env.RUNNER_TEMP, "Cartquilt preview "));
const project = join(cwd, "Threadvale – 雪");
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
  const archive = resolve(".local", "Cartquilt-" + process.env.RELEASE_TAG + "-windows-x64.zip");
  const digest = createHash("sha256")
    .update(await readFile(archive))
    .digest("hex");
  assert.equal(
    await readFile(archive + ".sha256", "utf8"),
    digest + "  " + archive.split("\\").pop() + "\n",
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
  const cli = join(cwd, "bin", "cartquilt.exe");
  await checkPackagedMCP(cli, cwd);
  const server = start(cli, ["-starter", project, "-port", "0"]);
  const message = await firstLine(server.stderr, /Cartquilt at/);
  const origin = message.match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  const html = await (await fetch(origin)).text();
  const bundle = html.match(/src="(\/bundles\/[^"]+\.js)"/)[1];
  assert.equal((await fetch(origin + bundle)).status, 200);
  assert.equal((await (await fetch(origin + "/api/project")).json()).project.name, "Threadvale");

  const exe = join(cwd, "Cartquilt.exe");
  const productVersion = execFileSync(
    "pwsh",
    ["-NoProfile", "-Command", "(Get-Item -LiteralPath $env:CQ_EXE).VersionInfo.ProductVersion"],
    { encoding: "utf8", env: { ...process.env, CQ_EXE: exe } },
  ).trim();
  assert.equal(productVersion, process.env.RELEASE_TAG);
  // First launch the exact extracted GUI and close it through the native window.
  const shipped = start(exe, []);
  shipped.stderr.pipe(process.stderr);
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-File",
      resolve("tests/windows-window.ps1"),
      "-ProcessId",
      String(shipped.pid),
      "-CloseLauncher",
    ],
    { stdio: "inherit" },
  );
  assert.equal(
    await new Promise((resolve) =>
      shipped.exitCode !== null ? resolve(shipped.exitCode) : shipped.once("exit", resolve),
    ),
    0,
  );
  console.log("Packaged launcher opened and closed", digest);
  execFileSync(process.execPath, [resolve("tests/shipped-live.mjs"), cwd], { stdio: "inherit" });

  const desktop = start(join(process.env.RUNNER_TEMP, "cartquilt-webview-test.exe"), [], {
    CARTQUILT_WEBVIEW_TEST_PROFILE: join(cwd, "test-profile"),
  });
  desktop.stderr.pipe(process.stderr);
  const endpoint = "http://127.0.0.1:9222";
  while (!(await fetch(endpoint + "/json/version").catch(() => null))?.ok) {
    assert.equal(desktop.exitCode, null, "desktop exited during launch");
    await delay(250);
  }
  const browser = await chromium.connectOverCDP(endpoint);
  console.log("Connected to test WebView2", browser.version());
  const context = browser.contexts()[0];
  context.setDefaultTimeout(15000);
  const page = context.pages()[0] ?? (await context.waitForEvent("page"));
  page.on("pageerror", (error) => console.error("WebView2 error", error.message));
  console.log("WebView2 initial URL", page.url());
  await page.waitForURL("http://wails.localhost/**");
  await page.getByRole("button", { name: "Open Project", exact: false }).first().waitFor();
  await page.waitForFunction(() =>
    performance
      .getEntriesByType("resource")
      .some((entry) => entry.name.includes("/bundles/projectdialogservice-")),
  );
  await page.evaluate(async () => {
    const entry = performance
      .getEntriesByType("resource")
      .find((entry) => entry.name.includes("/bundles/projectdialogservice-"));
    const { SetRecentProjects } = await import(entry.name);
    await SetRecentProjects([]);
  });
  console.log("Verified generated project binding");
  const native = (option, value) =>
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-File",
        resolve("tests/windows-window.ps1"),
        "-ProcessId",
        String(desktop.pid),
        option,
        value,
      ],
      { stdio: "inherit" },
    );
  const action = (value) => native("-Action", value);
  const button = (name) => native("-Button", name);

  const create = page.getByRole("button", { name: "New Project…" });
  await checkControlLabel(create);
  await create.press("Enter");
  button("Cancel");
  await page.waitForFunction(
    () =>
      document.activeElement instanceof HTMLButtonElement &&
      document.activeElement.textContent.includes("New Project") &&
      !document.activeElement.disabled,
  );
  const empty = join(process.env.CARTQUILT_TEST_PROJECT_ROOT ?? cwd, "Moon Orchard – 雪");
  await mkdir(empty);
  await create.click();
  native("-SelectFolder", empty);
  try {
    await page.getByRole("button", { name: "Create first scene", exact: true }).waitFor();
  } catch (error) {
    console.error(
      "New project result",
      page.url(),
      await page.locator("body").textContent(),
      await readdir(empty),
    );
    throw error;
  }
  assert.equal(
    JSON.parse(await readFile(join(empty, "cartquilt.json"), "utf8")).name,
    "Moon Orchard – 雪",
  );
  console.log("Created and opened a project from the native folder picker");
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
  await checkWorldControlLabels(page);
  // Native menu commands enter the switcher through this event. Cancel its
  // folder panel and verify focus returns to the control active before the menu.
  const settingsLauncher = page.getByRole("button", { name: "World settings", exact: true });
  await settingsLauncher.focus();
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("cartquilt:file-project", { detail: { action: "new" } })),
  );
  button("Cancel");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(settingsLauncher).toBeFocused();
  const rows = page.locator(".world-sidebar .world-list-item");
  const sceneRow = rows.nth(1);
  const sceneName = await sceneRow.textContent();
  await sceneRow.click({ button: "right" });
  assert.equal(
    await sceneRow.evaluate((row) =>
      getComputedStyle(row).getPropertyValue("--custom-contextmenu").trim(),
    ),
    "scene-list",
  );
  assert.equal(await page.getByRole("menu", { name: "Scene actions" }).count(), 0);
  native("-PopupItem", "Open scene");
  await page
    .locator(".scene-desk")
    .getByRole("heading", { name: sceneName, exact: true })
    .waitFor();
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await sceneRow.press("Shift+F10");
  const keyboardMenu = page.getByRole("menu", { name: "Scene actions" });
  await keyboardMenu.waitFor();
  await page.keyboard.press("End");
  assert.equal(await page.locator(":focus").getAttribute("aria-label"), "Delete scene");
  await page.keyboard.press("Escape");
  assert.ok(await sceneRow.evaluate((row) => document.activeElement === row));
  await rows.first().click();
  console.log("Verified native scene-list action and keyboard menu focus");
  await page.getByRole("button", { name: "World settings", exact: true }).press("Enter");
  await page.getByLabel("Default scene width (tiles)").fill("31");
  const saved = page.waitForResponse(
    (r) => r.request().method() === "PUT" && r.url().endsWith("/api/project/settings"),
  );
  const saveSettings = page.getByRole("button", { name: "Save settings", exact: true });
  await checkControlLabel(saveSettings, { horizontal: true });
  await saveSettings.press("Enter");
  const response = await saved;
  assert.equal(response.status(), 200, await response.text());
  const headers = await response.request().allHeaders();
  const documentOrigin = await page.evaluate(() => location.origin);
  assert.equal(documentOrigin, "http://wails.localhost");
  if (headers.origin !== undefined) assert.equal(headers.origin, documentOrigin);
  assert.equal(headers["x-cartquilt-desktop"], "1");
  assert.equal(
    JSON.parse(await readFile(JSON.parse(open.body).path, "utf8")).settings.sceneSize.width,
    31,
  );
  console.log("Verified WebView2 save", response.url(), {
    documentOrigin,
    originHeader: headers.origin ?? "(omitted)",
    desktopHeader: headers["x-cartquilt-desktop"],
  });
  const worldSettings = page.getByRole("button", { name: "World settings", exact: true });
  await worldSettings.press("Enter");
  const width = page.getByLabel("Default scene width (tiles)");
  await width.fill("32");
  await page.waitForFunction(
    () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
  );
  action("Close");
  button("Keep editing");
  assert.equal(await width.inputValue(), "32");
  assert.ok(
    await width.evaluate((field) => document.activeElement === field),
    "Focus returned to the edited field",
  );
  const reloaded = page.waitForEvent("load", { timeout: 15000 });
  action("F5");
  button("Discard and reload");
  await reloaded;
  await page.getByRole("button", { name: "World settings", exact: true }).waitFor();
  // Hold one save before it reaches the host, then remove the scene through
  // the CLI's ordinary editor API. Both processes share the same saved project.
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await expect(editingMode(page)).toHaveAccessibleName("Blockout");
  await checkControlLabel(page.getByRole("button", { name: "Walkable", exact: true }));
  await checkCollisionPicker(page);
  await chooseEditingMode(page, "Artwork", "keyboard");
  await page.getByRole("button", { name: "Add artwork layer", exact: true }).click();
  const layer = page
    .locator(".artwork-layers li")
    .filter({ has: page.locator('[aria-pressed="true"].artwork-layer-select') });
  // Adding a layer focuses its row on the next animation frame.
  await expect(layer.locator(".artwork-layer-select")).toBeFocused();
  const layerActions = layer.getByRole("button", { name: /^Actions for / });
  await layerActions.press("Enter");
  await expect(layer.locator(".ui-command-popover:popover-open")).toBeInViewport({ ratio: 1 });
  await layer.getByRole("button", { name: "Rename layer" }).press("Enter");
  const nameField = page.getByRole("textbox", { name: "Layer name" });
  await expect(nameField).toBeFocused();
  await nameField.fill("   ");
  await nameField.press("Enter");
  await expect(page.getByRole("alert")).toHaveText("Enter a layer name.");
  await nameField.press("Escape");
  await expect(layerActions).toBeFocused();
  await historyButton(page, "Undo").click();
  await chooseEditingMode(page, "Blockout", "keyboard");
  await page.getByRole("button", { name: "Walkable", exact: true }).click();
  // The starter has no spawn. Place one through the editor to exercise a playable room.
  await page.getByRole("button", { name: "Add marker or guide", exact: true }).click();
  await placeMarkerArea(page, 2, 4);
  await page.getByRole("button", { name: "Add to blockout", exact: true }).click();
  await page.getByRole("button", { name: "Play scene", exact: true }).click();
  const player = page.getByRole("dialog");
  for (const name of ["Select", "Start (Pause)", "A", "B"]) {
    await checkControlLabel(player.getByRole("button", { name, exact: true }), {
      horizontal: true,
    });
  }
  await player.getByRole("button", { name: "Close playtest" }).click();
  await historyButton(page, "Undo").click();
  await stroke(page, 2, 4, 5, 4);
  await page.mouse.up();
  action("Undo");
  await expect(historyButton(page, "Undo")).toBeDisabled();
  await expect(historyButton(page, "Redo")).toBeEnabled();
  action("Redo");
  await expect(historyButton(page, "Undo")).toBeEnabled();
  await expect(historyButton(page, "Redo")).toBeDisabled();
  await page.evaluate(() => {
    const fetchNow = window.fetch;
    window.fetch = async (url, options) => {
      if (options?.method === "PUT" && String(url).endsWith("/blockout")) {
        window.fetch = fetchNow;
        await new Promise((resolve) => {
          window.resumeBlockoutSave = resolve;
        });
      }
      return fetchNow(url, options);
    };
  });
  await page.getByRole("button", { name: "Save blockout" }).click();
  await page.waitForFunction(() => typeof window.resumeBlockoutSave === "function");
  await expect(page.getByRole("button", { name: "Collision override" })).toBeDisabled();
  await page.waitForFunction(
    () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
  );
  action("Close");
  button("Keep editing");
  const { revision } = await (await fetch(origin + "/api/project")).json();
  const deletion = await fetch(origin + "/api/project/scenes/willow-bank/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "delete", baseRevision: revision }),
  });
  assert.equal(deletion.status, 200, await deletion.text());
  await page.evaluate(() => window.resumeBlockoutSave());
  const drafts = page.getByRole("region", { name: "Detached blockout drafts" });
  await drafts.waitFor();
  action("F5");
  button("Keep editing");
  assert.ok(await drafts.isVisible(), "Detached draft survived reload cancellation");
  const closed = new Promise((resolve, reject) =>
    desktop.once("exit", (code) =>
      code === 0 ? resolve() : reject(Error("Desktop exit " + code)),
    ),
  );
  action("Close");
  button("Discard and quit");
  await closed;
  await browser.close();
} finally {
  clearTimeout(timeout);
  for (const child of children) child.kill();
}
