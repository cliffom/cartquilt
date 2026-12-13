import { chooseEditingMode } from "./helpers/scene-controls.mjs";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { save } from "./helpers/dialogs.mjs";
import { controlTab } from "./helpers/workbench-layout.mjs";
import { snapshot } from "./helpers/project.mjs";
import { expectCenteredInMap, revealDelete } from "./helpers/world-map.mjs";

test("the main window launches projects and restores keyboard focus on cancel @platform-parity", async ({
  browserName,
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto(workspace.origin);
  const open = page.getByRole("button", { name: "Open Project…", exact: true });
  const create = page.getByRole("button", { name: "New Project…", exact: true });
  const recents = page.getByRole("region", { name: "Recent projects" });
  await expect(open).toBeFocused();
  await expect(page.getByRole("button")).toHaveCount(2);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(recents).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".launcher-brand img")).toHaveCSS("image-rendering", "pixelated");
  await page.screenshot({ path: testInfo.outputPath("first-launch.png") });
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Project folder or JSON file")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await page.keyboard.press(controlTab(browserName));
  await expect(create).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByLabel("Project name")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(create).toBeFocused();

  await openWorld(page, workspace);
  await page.goto(workspace.origin);
  await page.setViewportSize({ width: 390, height: 480 });
  const project = recents.getByRole("button", { name: "Threadvale", exact: true });
  await expect(project).toBeInViewport();
  await expect(create).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: testInfo.outputPath("recent-narrow.png") });
  await open.press(controlTab(browserName));
  await page.keyboard.press(controlTab(browserName));
  await expect(project).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("World map canvas")).toBeVisible();
});

test("a slow create keeps the picker in place through workspace startup @platform-parity", async ({
  page,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto(workspace.origin);
  const create = workspace.origin + "/api/projects";
  const target = workspace.origin + "/projects/willow-landing/";
  let finishCreate;
  let finishLoad;
  const createGate = new Promise((resolve) => {
    finishCreate = resolve;
  });
  const loadGate = new Promise((resolve) => {
    finishLoad = resolve;
  });
  await page.route(create, async (route) => {
    await createGate;
    await route.continue();
  });
  await page.route(target + "api/project", async (route) => {
    await loadGate;
    await route.continue();
  });

  const status = page.getByRole("status").filter({ hasText: /Willow Landing/ });
  const brand = page.locator(".launcher-brand");
  try {
    await page.getByRole("button", { name: "New Project…" }).press("Enter");
    await page.getByLabel("Project name").fill("Willow Landing");
    await page.getByLabel("New project folder").fill(join(workspace.folder, "willow"));
    const before = await brand.boundingBox();
    await page.getByRole("button", { name: "Create project", exact: true }).press("Enter");
    await expect(status).toHaveText("Creating Willow Landing…");
    expect(await brand.boundingBox()).toEqual(before);
    await expect(page.getByRole("button", { name: "Create project", exact: true })).toBeDisabled();
    await page.screenshot({ path: testInfo.outputPath("creating-project.png") });

    finishCreate();
    await expect(page).toHaveURL(target);
    await expect(status).toHaveText("Opening Willow Landing…");
    await expect(brand).toBeVisible();
    await expect(brand.locator("img")).toHaveCSS("image-rendering", "pixelated");
    await page.setViewportSize({ width: 390, height: 480 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const card = status.locator(".project-opening-card");
    await expect(card).toBeInViewport({ ratio: 1 });
    await expect(card.locator(".project-opening-track span")).toHaveCSS("animation-name", "none");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({ path: testInfo.outputPath("opening-workspace-narrow.png") });
  } finally {
    finishCreate();
    finishLoad();
  }
  await expect(page.getByRole("button", { name: "Create first scene" })).toBeFocused();
  await expect(status).toHaveCount(0);
});

test("a failed workspace load returns to the picker and lets a recent project reopen", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.goto(workspace.origin);
  const recent = page.getByRole("button", { name: "Threadvale", exact: true });
  const snapshotURL = workspace.origin + "/projects/threadvale/api/project";
  let failLoad;
  const failedSnapshot = new Promise((resolve) => {
    failLoad = resolve;
  });
  await page.route(
    snapshotURL,
    async (route) => {
      await failedSnapshot;
      await route.fulfill({ status: 500, body: "Could not read this project." });
    },
    { times: 1 },
  );
  try {
    await recent.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: /Opening Threadvale/ })).toBeVisible();
  } finally {
    failLoad();
  }
  await expect(page.getByRole("alert")).toHaveText("Could not read this project.");
  await expect(page.getByRole("button", { name: "Open Project…" })).toBeFocused();
  await recent.press("Enter");
  await expect(
    page.getByLabel("World map canvas").getByRole("button", { name: "Willow Bank", exact: true }),
  ).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("browser Browse preserves the field on cancel and selects a parent for Create", async ({
  page,
  workspace,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "platform", { value: "MacIntel" }),
  );
  const picker = "/api/project-folder-picker";
  let selected = "";
  await page.route(`**${picker}`, (route) => {
    expect(route.request().method()).toBe("POST");
    return selected ? route.fulfill({ json: { path: selected } }) : route.fulfill({ status: 204 });
  });
  await page.goto(workspace.origin);
  const browse = page.getByRole("button", { name: "Browse", exact: true });
  const choose = async (folder) => {
    selected = folder;
    const response = page.waitForResponse((r) => new URL(r.url()).pathname === picker);
    await browse.press("Enter");
    await response;
    await expect(browse).toBeFocused();
  };
  await page.getByRole("button", { name: "Open Project…" }).press("Enter");
  const open = page.getByLabel("Project folder or JSON file");
  await open.fill("/typed-path");
  await choose("");
  await expect(open).toHaveValue("/typed-path");
  await choose("/Projects");
  await expect(open).toHaveValue("/Projects");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "New Project…" }).press("Enter");
  await page.getByLabel("Project name").fill("Willow Landing");
  await choose("/Projects");
  const destination = page.getByLabel("New project folder");
  await expect(destination).toHaveValue("/Projects/Willow Landing");
  await choose("");
  await expect(destination).toHaveValue("/Projects/Willow Landing");
});

test("creates a saved project and first scene from the workbench", async ({ page, workspace }) => {
  const folder = join(workspace.folder, "forest");
  const unrelated = '{ "tool": "forest atlas" }\n';
  await mkdir(folder);
  await writeFile(join(folder, "project.json"), unrelated);
  await page.goto(`${workspace.origin}/`);
  await page.getByRole("button", { name: "New Project…" }).press("Enter");
  await page.getByLabel("Project name").fill("Forest Path");
  await page.getByLabel("New project folder").fill(folder);
  await page.getByRole("button", { name: "Create project", exact: true }).click();
  await expect(page).toHaveURL(`${workspace.origin}/projects/forest-path/`);
  const map = page.getByLabel("World map canvas");
  const first = map.getByRole("button", { name: "Create first scene", exact: true });
  const sidebarCreate = page.getByRole("button", { name: "New scene", exact: true });
  const tools = page.getByRole("group", { name: "Map view controls" });
  const playWorld = page.getByRole("button", { name: "Play World", exact: true });
  await expect(first).toBeVisible();
  await expect(sidebarCreate).toBeVisible();
  await expect(tools).toHaveCount(0);
  await expect(playWorld).toBeDisabled();
  await expect(playWorld).toHaveAccessibleDescription("Create a scene to play the World");
  await expectCenteredInMap(first, map);
  const dialog = page.getByRole("dialog", { name: "New scene" });
  const name = dialog.getByLabel("Scene name", { exact: true });
  for (const opener of [sidebarCreate, first]) {
    await opener.press("Enter");
    await expect(name).toBeFocused();
    await name.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  }
  await first.press("Enter");
  await expect(name).toHaveAttribute("name", "scene-name");
  await expect(name).toHaveAttribute("autocomplete", "off");
  await expect(dialog.locator("form")).toHaveAttribute("autocomplete", "off");
  await expect(dialog.locator("input[data-1p-ignore]")).toHaveCount(3);
  await name.fill("Forest entryway");
  await save(dialog);
  const card = map.getByRole("button", { name: "Forest entryway", exact: true });
  await expect(card).toBeFocused();
  await expect(card).toHaveAttribute("aria-pressed", "true");
  await expect(tools).toBeVisible();
  await expect(
    page
      .getByRole("complementary", { name: "World inspector" })
      .getByRole("heading", { name: "Forest entryway" }),
  ).toBeVisible();
  await expect(playWorld).toBeEnabled();
  await expectCenteredInMap(card, map);
  await page.reload();
  await expect(
    page.getByLabel("World map canvas").getByRole("button", { name: "Forest entryway" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Switch project", exact: true }).click();
  const recent = page.getByRole("region", { name: "Recent projects" });
  const switcher = page.getByRole("dialog", { name: "Switch project" });
  const reopen = page.waitForRequest(
    (request) => new URL(request.url()).pathname === "/api/project-open",
  );
  await recent.getByRole("button", { name: "Forest Path", exact: true }).press("Enter");
  expect((await reopen).postDataJSON().path).toBe(await realpath(join(folder, "cartquilt.json")));
  await expect(switcher).toBeHidden();
  await expect(page).toHaveURL(`${workspace.origin}/projects/forest-path/`);
  await expect(
    page.getByRole("button", { name: "Forest entryway", exact: true }).first(),
  ).toBeVisible();
  expect(await readFile(join(folder, "project.json"), "utf8")).toBe(unrelated);
  const inspector = page.getByRole("complementary", { name: "World inspector" });
  await revealDelete(inspector);
  await inspector.getByRole("button", { name: "Delete scene", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Delete scene" })
    .getByRole("button", { name: "Delete scene", exact: true })
    .click();
  await expect(first).toBeFocused();
  await expect(tools).toHaveCount(0);
  await expect(playWorld).toBeDisabled();
  await expect(playWorld).toHaveAccessibleDescription("Create a scene to play the World");
  await expectCenteredInMap(first, map);
  expect((await snapshot(page)).project.scenes).toHaveLength(0);
  await page.getByRole("button", { name: "Switch project", exact: true }).click();
  await recent
    .getByRole("button", { name: "Remove Forest Path from recent projects" })
    .press("Enter");
  await expect(recent).toHaveCount(0);
  await expect(switcher.getByRole("button", { name: "Open Project…", exact: true })).toBeFocused();
});

test("confirms a project switch and returns to the current scene after cancel or failure @platform-parity", async ({
  browserName,
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  await page.getByRole("button", { name: "Open scene", exact: true }).click();
  await chooseEditingMode(page, "Artwork");
  const url = page.url();
  const trigger = page.getByRole("button", { name: "Switch project", exact: true });
  const switcher = page.getByRole("dialog", { name: "Switch project" });
  const path = switcher.getByLabel("Project folder or JSON file");
  await trigger.press("Enter");
  const open = switcher.getByRole("button", { name: "Open Project…", exact: true });
  const create = switcher.getByRole("button", { name: "New Project…", exact: true });
  await expect(open).toBeFocused();
  await expect(switcher.getByRole("textbox")).toHaveCount(0);
  await page.keyboard.press(controlTab(browserName));
  await expect(create).toBeFocused();
  await page.setViewportSize({ width: 390, height: 480 });
  await expect(open).toBeInViewport();
  await expect(create).toBeInViewport();
  await expect(switcher.getByRole("button", { name: "Cancel" })).toBeInViewport();
  expect(await switcher.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true,
  );
  await open.press("Enter");
  await expect(path).toBeFocused();
  await expect(switcher).toHaveAccessibleDescription(/will close Threadvale/);
  await path.fill(join(workspace.folder, "missing"));
  await switcher.getByRole("button", { name: "Open project", exact: true }).click();
  await expect(switcher.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(url);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(path).toHaveValue(join(workspace.folder, "missing"));
  await expect(switcher.getByRole("button", { name: "Cancel" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(switcher).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.getByLabel("Artwork canvas", { exact: true })).toBeVisible();
  await trigger.click();
  await switcher.getByRole("button", { name: "New Project…" }).click();
  const destination = join(workspace.folder, "canal");
  await switcher.getByLabel("Project name").fill("Canal");
  await switcher.getByLabel("New project folder").fill(destination);
  await switcher.getByRole("button", { name: "Cancel" }).click();
  await expect(page).toHaveURL(url);
  await expect(switcher).toBeHidden();
  await trigger.click();
  await switcher.getByRole("button", { name: "New Project…" }).click();
  await switcher.getByLabel("Project name").fill("Canal");
  await switcher.getByLabel("New project folder").fill(destination);
  await switcher.getByRole("button", { name: "Create and switch" }).click();
  await expect(page).toHaveURL(workspace.origin + "/projects/canal/");
  await expect(page.locator(".project-name")).toHaveText("Canal");
});

test("canceling a pending project open keeps the original workspace", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const url = page.url();
  const trigger = page.getByRole("button", { name: "Switch project", exact: true });
  await trigger.click();
  const switcher = page.getByRole("dialog", { name: "Switch project" });
  const endpoint = workspace.origin + "/api/project-open";
  let release;
  const responseGate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(endpoint, async (route) => {
    await responseGate;
    await route.continue();
  });
  const started = page.waitForRequest(endpoint);
  await switcher.getByRole("button", { name: "Threadvale", exact: true }).click();
  await started;
  const canceled = page.waitForEvent("requestfailed", {
    predicate: (request) => request.url() === endpoint,
  });
  try {
    await switcher.getByRole("button", { name: "Cancel", exact: true }).click();
  } finally {
    release();
  }
  await canceled;
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(url);
  await expect(page.getByLabel("World map canvas")).toBeVisible();
});

for (const create of [false, true]) {
  test(`stays in the workspace while a ${create ? "new" : "recent"} project's page is loading`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    await page.getByRole("button", { name: "Open scene", exact: true }).click();
    const originalURL = page.url();
    const trigger = page.getByRole("button", { name: "Switch project", exact: true });
    await trigger.click();
    const switcher = page.getByRole("dialog", { name: "Switch project" });
    const cancel = switcher.getByRole("button", { name: "Cancel", exact: true });
    const folder = join(workspace.folder, "canal");
    if (create) {
      await switcher.getByRole("button", { name: "New Project…" }).click();
      await switcher.getByLabel("Project name").fill("Canal");
      await switcher.getByLabel("New project folder").fill(folder);
    }

    const endpoint = workspace.origin + (create ? "/api/projects" : "/api/project-open");
    let releaseResponse;
    const responseGate = new Promise((resolve) => {
      releaseResponse = resolve;
    });
    await page.route(endpoint, async (route) => {
      const response = await route.fetch();
      await responseGate;
      await route.fulfill({ response });
    });
    const destination = workspace.origin + (create ? "/projects/canal/" : "/projects/threadvale/");
    let releasePage;
    const pageGate = new Promise((resolve) => {
      releasePage = resolve;
    });
    await page.route(destination, async (route) => {
      await pageGate;
      await route.continue();
    });

    try {
      const bounds = await cancel.boundingBox();
      const submit = switcher.getByRole("button", {
        name: create ? "Create and switch" : "Threadvale",
        exact: true,
      });
      await submit.click();
      await expect(submit).toBeDisabled();
      await expect(switcher.getByRole("status")).toHaveCount(0);
      expect(await cancel.boundingBox()).toEqual(bounds);
      if (create) {
        // The server has already written the project, but the picker still has no receipt.
        await expect
          .poll(
            async () =>
              JSON.parse(await readFile(join(folder, "cartquilt.json"), "utf8").catch(() => "null"))
                ?.name,
          )
          .toBe("Canal");
        await expect(cancel).toBeDisabled();
        await page.keyboard.press("Escape");
        await expect(switcher).toBeVisible();
      }
      // Locator actions wait for an in-progress navigation. Use the button's screen
      // coordinates to click the still-visible picker while the HTML is delayed.
      const loading = page.waitForRequest(destination);
      releaseResponse();
      await loading;
      const stopped = page.waitForEvent("requestfailed", {
        predicate: (req) => req.isNavigationRequest() && req.url() === destination,
      });
      await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      releasePage();
      await stopped;
    } finally {
      releaseResponse();
      releasePage();
    }
    await expect(switcher).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(page).toHaveURL(originalURL);
    if (create) {
      await trigger.click();
      await expect(switcher.getByRole("button", { name: "Canal", exact: true })).toBeVisible();
    }
  });
}

test("File commands open the requested workflow, respect active dialogs and restore focus", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const command = (detail) =>
    page.evaluate(
      (detail) => window.dispatchEvent(new CustomEvent("cartquilt:file-project", { detail })),
      detail,
    );
  const card = page.getByLabel("World map canvas").getByRole("button", { name: "Willow Bank" });
  await card.focus();
  for (const [action, name, field] of [
    ["open", "Open project", "Project folder or JSON file"],
    ["new", "New project", "Project name"],
  ]) {
    await command({ action });
    const dialog = page.getByRole("dialog", { name, exact: true });
    await expect(dialog.getByLabel(field, { exact: true })).toBeFocused();
    await command({ action: "recent", path: "/missing" });
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await expect(dialog.getByLabel(field, { exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(card).toBeFocused();
  }
  await page.getByRole("button", { name: "World settings", exact: true }).click();
  await command({ action: "new" });
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await expect(page.getByRole("dialog", { name: "World settings" })).toBeVisible();
  await page.keyboard.press("Escape");
  await command({ action: "recent", path: join(workspace.folder, "missing") });
  await expect(page.getByRole("dialog", { name: "Open project" }).getByRole("alert")).toBeVisible();
});
