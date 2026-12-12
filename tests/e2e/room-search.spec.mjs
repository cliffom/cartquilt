import { join } from "node:path";
import { withMCP } from "./helpers/mcp.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { pumpHouses } from "../fixtures/pump-houses.mjs";
import { controlTab, desktopSizes, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { chooseWorkbenchOption } from "./helpers/scene-controls.mjs";
import { snapshot } from "./helpers/project.mjs";

const search = (page) => page.getByRole("searchbox", { name: "Search scenes" });
const picker = (page) => page.getByRole("button", { name: /^Switch scene/ });
const map = (page) => page.getByLabel("World map canvas");
const result = (page, name) =>
  page
    .getByRole("group", { name: "Scenes", exact: true })
    .getByRole("button", { name, exact: true });
const back = (page) => page.getByRole("button", { name: "World map", exact: true }).press("Enter");

// Transformed cards have fractional CSS bounds. Check all four edges directly.
async function expectCardFocus(card) {
  await expect(card).toBeFocused();
  await expect(card).toHaveCSS("outline-style", "solid");
  await expect(card).toHaveCSS("outline-width", "2px");
  const rect = await card.boundingBox();
  const viewport = await map(card.page()).boundingBox();
  expect(rect.x).toBeGreaterThanOrEqual(viewport.x);
  expect(rect.y).toBeGreaterThanOrEqual(viewport.y);
  expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.x + viewport.width);
  expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.y + viewport.height);
}

async function findPump(page) {
  const field = search(page);
  const requests = [];
  function record(request) {
    const url = new URL(request.url());
    if (
      request.method() === "GET" &&
      url.pathname.endsWith("/api/project") &&
      url.searchParams.has("since")
    )
      return;
    requests.push(request.url());
  }
  page.on("request", record);
  await field.pressSequentially("pump 32");
  await expect(result(page, "Pump House 32")).toBeInViewport({ ratio: 1 });
  await expect(field).toHaveAccessibleDescription("1 found · Enter opens first");
  page.off("request", record);
  expect(requests).toEqual([]);
}

for (const size of desktopSizes) {
  test(`World and Scene open by separated name words at ${size.width}px @platform-parity`, async ({
    page,
    workspace,
    browserName,
  }, info) => {
    await page.setViewportSize(size);
    await openWorld(page, workspace, pumpHouses);
    const revision = (await snapshot(page)).revision;
    const first = map(page).locator("[data-scene=pump-1]");
    const camera = await first.boundingBox();
    await expect(first).toBeFocused();
    await expect(map(page).locator(".map-focus-name")).toHaveText(
      "Reservoir District Maintenance Building 1",
    );
    await expect(first.locator(".background")).toHaveCSS("image-rendering", "pixelated");
    const field = search(page);
    await field.focus();
    await findPump(page);
    const pump = result(page, "Pump House 32");
    await field.press(controlTab(browserName));
    await expectKeyboardFocus(pump);
    await page.keyboard.press("Shift+" + controlTab(browserName));
    await expectKeyboardFocus(field);
    await page.screenshot({ path: info.outputPath("world-after.png") });
    await field.press("Escape");
    await expectCardFocus(first);
    await expect(field).toHaveValue("");
    expect(await first.boundingBox()).toEqual(camera);
    await first.press("Enter");
    const canvas = page.getByLabel("Blockout canvas");
    await expect(canvas).toBeVisible();
    const sceneCamera = await canvas.boundingBox();
    await picker(page).press("Enter");
    await expectKeyboardFocus(field);
    await expect(result(page, "Reservoir District Maintenance Building 1")).toHaveAttribute(
      "aria-current",
      "true",
    );
    await field.fill("no such scene");
    await field.press("Enter");
    await expect(field).toHaveAccessibleDescription("No matches. Try a name or ID.");
    await field.press("Escape");
    await expectKeyboardFocus(picker(page));
    expect(await canvas.boundingBox()).toEqual(sceneCamera);
    await picker(page).press("Enter");
    await findPump(page);
    await page.screenshot({ path: info.outputPath("picker-after.png") });
    await field.press("Enter");
    await expect(page).toHaveURL(/\/scenes\/pump-32\/#blockout$/);
    await expect(page.getByRole("heading", { name: "Pump House 32", exact: true })).toBeFocused();
    await back(page);
    const card = map(page).locator("[data-scene=pump-32]");
    await expect(card).toBeFocused();
    await expect(result(page, "Pump House 32")).toHaveAttribute("aria-pressed", "true");
    await field.fill("annex");
    await field.press("ArrowDown");
    await expectKeyboardFocus(result(page, "Pump House Annex · pump-33"));
    await page.keyboard.press("ArrowDown");
    await expectKeyboardFocus(result(page, "Pump House Annex · pump-34"));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/scenes\/pump-34\/#blockout$/);
    await back(page);
    await findPump(page);
    await field.press("Enter");
    await expect(page).toHaveURL(/\/scenes\/pump-32\/#blockout$/);
    expect((await snapshot(page)).revision).toBe(revision);
  });
}

test("Search includes hidden rooms without replacing region or floor @platform-parity", async ({
  page,
  workspace,
}, info) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, pumpHouses);
  const overview = page.getByRole("radio", { name: "World overview" });
  await overview.check();
  await page.getByText("World view", { exact: true }).click();
  const region = page.getByRole("button", { name: "Filter by region" });
  const floor = page.getByRole("button", { name: "Filter by floor" });
  await chooseWorkbenchOption(region, "canal");
  await chooseWorkbenchOption(floor, "ground");
  const card = map(page).locator("[data-scene=pump-32]");
  await expect(card).toHaveCount(0);
  const field = search(page);
  await field.fill("PUMP   32");
  const match = result(page, "Pump House 32 Outside filters");
  await match.click();
  await expect(card).toBeFocused();
  await expect(card).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath("outside.png") });
  await card.press("Enter");
  await picker(page).click();
  await field.fill("annex");
  await result(page, "Pump House Annex · pump-34").click();
  await expect(page).toHaveURL(/\/scenes\/pump-34\/#blockout$/);
  await expect(page.getByRole("heading", { name: "Pump House Annex · pump-34" })).toBeFocused();
  const path = join(workspace.folder, "threadvale");
  const revision = (await snapshot(page)).revision;
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const saved = await call("open_project", { path });
    expect(saved.revision).toBe(revision);
    expect(
      saved.project.scenes
        .filter((room) => room.name === "Pump House Annex")
        .map((room) => room.id),
    ).toEqual(["pump-33", "pump-34"]);
    const inspected = await call("inspect_scene", { path, sceneId: "pump-34" });
    expect(inspected.revision).toBe(revision);
    expect(inspected.scene.name).toBe("Pump House Annex");
  });
  await back(page);
  await expect(map(page).locator("[data-scene=pump-34]")).toBeFocused();
  await expect(card).toHaveCount(0);
  await overview.check();
  await page.getByText("World view", { exact: true }).click();
  await expect(region).toHaveAttribute("data-choice-value", "canal");
  await expect(floor).toHaveAttribute("data-choice-value", "ground");
  await map(page).locator("[data-scene=pump-1]").click();
  await expect(map(page).locator("[data-scene=pump-34]")).toHaveCount(0);
});

test.describe("Touch and narrow windows", () => {
  test.use({ hasTouch: true });
  test("tap to reveal, suspend Scene and return to search @platform-parity", async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openWorld(page, workspace, pumpHouses);
    const field = search(page);
    await field.tap();
    await field.fill("pump 32");
    await expect(result(page, "Pump House 32")).toBeInViewport({ ratio: 1 });
    await expect(map(page).locator("[data-scene=pump-1] .background")).toBeVisible();
    const previews = map(page).locator(".map-card .background");
    await expect(previews).toHaveCount(34);
    for (const { width, height } of await previews.evaluateAll((images) =>
      images.map((img) => img.getBoundingClientRect()),
    )) {
      expect(height).toBeGreaterThan(0);
      expect(width / height).toBeCloseTo(20 / 14, 2);
    }
    await result(page, "Pump House 32").tap();
    await expect(map(page).locator("[data-scene=pump-32]")).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Open scene", exact: true }).tap();
    await expect(page.locator(".scene-width-gate")).toBeVisible();
    await page.setViewportSize(desktopSizes[0]);
    await picker(page).tap();
    await field.fill("annex");
    await result(page, "Pump House Annex · pump-33").tap();
    await expect(page).toHaveURL(/\/scenes\/pump-33\/#blockout$/);
    await picker(page).tap();
    await field.fill("pump 32");
    await page.setViewportSize({ width: 1023, height: 768 });
    await expect(field).toBeHidden();
    await page.setViewportSize(desktopSizes[0]);
    await expect(picker(page)).toBeVisible();
    await back(page);
    await expect(field).toHaveValue("");
  });
});

test("two-room projects keep direct commands", async ({ page, workspace }) => {
  await openWorld(page, workspace);
  await expect(search(page)).toHaveCount(0);
  await result(page, "Loom Yard").dblclick();
  await picker(page).press("Enter");
  await expect(search(page)).toHaveCount(0);
  await result(page, "Willow Bank").click();
  await expect(page).toHaveURL(/\/scenes\/willow-bank\/#blockout$/);
});

test("search preserves text input, held Enter and the zoomed map @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, pumpHouses);
  const zoom = page.getByRole("button", { name: "Zoom in", exact: true });
  for (let i = 0; i < 4; i++) await zoom.press("Enter");
  const target = map(page).locator("[data-scene=pump-32]");
  await expect(target).not.toBeInViewport();
  const cardWidth = (await target.boundingBox()).width;
  const field = search(page);
  await field.fill("pump 32");
  await field.press("Escape");
  await expectKeyboardFocus(zoom);
  await expect(target).not.toBeInViewport();
  await field.fill("pump 32");
  await field.press("Enter");
  await picker(page).focus();
  await page.keyboard.down("Enter");
  await expectKeyboardFocus(field);
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expectKeyboardFocus(field);
  await field.pressSequentially("vm");
  await field.press("ArrowLeft");
  await field.press("Backspace");
  await expect(field).toHaveValue("m");
  await field.press("Escape");
  await back(page);
  await expectCardFocus(target);
  expect((await target.boundingBox()).width).toBeCloseTo(cardWidth);
});

for (const desk of ["World", "Scene"]) {
  test(`A new query reveals its first result after scrolling in ${desk} @platform-parity`, async ({
    page,
    workspace,
  }) => {
    await page.setViewportSize(desktopSizes[0]);
    await openWorld(page, workspace, pumpHouses);
    if (desk === "Scene") {
      await map(page).locator("[data-scene=pump-2]").press("Enter");
      await picker(page).press("Enter");
    }
    const field = search(page);
    await field.focus();
    const scroll = page.locator(
      desk === "World" ? ".world-sidebar" : ".scene-header-picker .ui-command-results",
    );
    await scroll.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    const first = result(page, "Reservoir District Maintenance Building 1");
    await expect(first).not.toBeInViewport();
    await field.pressSequentially("building");
    await expect(first).toBeInViewport({ ratio: 1 });
    const box = await first.boundingBox();
    const filter = await page.locator(".ui-command-filter").boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(filter.y + filter.height);
    await field.press("Enter");
    await expect(page).toHaveURL(/\/scenes\/pump-1\/#blockout$/);
  });
}

test("direct scene return fits before revealing the target @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, pumpHouses);
  await page.goto(new URL("scenes/pump-30/#blockout", page.url()).href);
  await back(page);
  await expectCardFocus(map(page).locator("[data-scene=pump-30]"));
  await expect(map(page).locator("[data-scene=pump-1]")).toBeInViewport();
});

test("Escape returns visibly to New scene after the last result @platform-parity", async ({
  page,
  workspace,
  browserName,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, pumpHouses);
  const create = page.getByRole("button", { name: "New scene", exact: true });
  const camera = await map(page).locator(".world-plane").getAttribute("style");
  await create.press(controlTab(browserName));
  await expect(search(page)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expectKeyboardFocus(result(page, "Pump House Annex · pump-34"));
  await page.keyboard.press("Escape");
  await expectKeyboardFocus(create);
  await expect(map(page).locator(".world-plane")).toHaveAttribute("style", camera);
});

test("held Escape leaves the selected map card and URL intact @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, pumpHouses);
  const card = map(page).locator("[data-scene=pump-2]");
  await card.click();
  await card.focus();
  const url = page.url();
  await search(page).fill("pump 32");
  await page.keyboard.down("Escape");
  await expect(card).toBeFocused();
  await page.keyboard.down("Escape");
  await page.keyboard.up("Escape");
  await expect(card).toHaveAttribute("aria-pressed", "true");
  expect(page.url()).toBe(url);
});

test("filter exception ends when a second writer changes the selected room's region @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, pumpHouses);
  await page.getByRole("radio", { name: "World overview" }).check();
  await page.getByText("World view", { exact: true }).click();
  await chooseWorkbenchOption(page.getByRole("button", { name: "Filter by region" }), "canal");
  await search(page).fill("pump 32");
  await result(page, "Pump House 32 Outside filters").click();
  const label = map(page).locator(".map-focus-name");
  await expect(label).toHaveText("Pump House 32 · Outside filters");
  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    await call("save_world_settings", {
      path: join(workspace.folder, "threadvale"),
      baseRevision: (await snapshot(page)).revision,
      sceneId: "pump-32",
      options: { region: "canal", floor: "upper" },
    });
  });
  await expect(result(page, "Pump House 32")).toHaveAttribute("aria-pressed", "true");
  await expect(label).toHaveText("Pump House 32");
});

test("Escape preserves actual panned card bounds in World @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace, pumpHouses);
  const last = map(page).locator("[data-scene=pump-6]");
  const first = map(page).locator("[data-scene=pump-1]");
  await last.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
  await expect(last).not.toBeInViewport();
  const bounds = await first.boundingBox();
  await search(page).click();
  await search(page).fill("pump 32");
  await search(page).press("Escape");
  await expect(last).toBeFocused();
  expect(await first.boundingBox()).toEqual(bounds);
});

test("Tab reveals cards beyond either edge of a panned map @platform-parity", async ({
  page,
  workspace,
  browserName,
}) => {
  await page.setViewportSize(desktopSizes[0]);
  await openWorld(page, workspace);
  const first = map(page).locator("[data-scene=willow-bank]");
  const second = map(page).locator("[data-scene=loom-yard]");
  await first.focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowLeft");
  await expect(second).not.toBeInViewport();
  await page.keyboard.press(controlTab(browserName));
  await expectCardFocus(second);
  for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowRight");
  await expect(first).not.toBeInViewport();
  await page.keyboard.press("Shift+" + controlTab(browserName));
  await expectCardFocus(first);
});
