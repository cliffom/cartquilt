import { controlTab } from "./helpers/workbench-layout.mjs";
import { choiceMenu } from "./helpers/scene-controls.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { confirmAction, save } from "./helpers/dialogs.mjs";
import { projectURL, snapshot } from "./helpers/project.mjs";
import { revealDelete } from "./helpers/world-map.mjs";

test("creates a destination and follows the first World connection", async ({
  page,
  workspace,
  browserName,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const map = page.getByLabel("World map canvas");
  const card = (name) => map.getByRole("button", { name, exact: true });
  const inspector = page.getByRole("complementary", { name: "World inspector" });
  const button = (name) => inspector.getByRole("button", { name, exact: true });
  await card("Sluice Walk").click();
  await expect(inspector.getByText("Top Down 2D", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const zoom = page.getByRole("group", { name: "Map view controls" }).locator(".zoom-level");
  const scale = await zoom.textContent();
  const create = button("Create destination scene…");
  await expect(button("Add exit")).toHaveCount(0);
  await create.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New destination scene" });
  const name = dialog.getByLabel("Scene name");
  await expect(name).toBeFocused();
  await expect(dialog).toHaveAccessibleDescription("From Sluice Walk");
  await name.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(create).toBeFocused();
  await create.press("Enter");
  await expect(name).toBeFocused();
  await expect(dialog.getByLabel("Scene size")).toHaveText("160 × 144 px · 1 Game Boy screen");
  await name.fill("Pump House");
  await name.press("Enter");
  await expect(dialog).toBeHidden();
  const pumpHouse = card("Pump House");
  await expect(pumpHouse).toHaveAttribute("aria-pressed", "true");
  await expect(zoom).toHaveText(scale);
  const [viewport, cardBounds] = await Promise.all([map.boundingBox(), pumpHouse.boundingBox()]);
  expect(cardBounds.x).toBeGreaterThanOrEqual(viewport.x - 1);
  expect(cardBounds.x + cardBounds.width).toBeLessThanOrEqual(viewport.x + viewport.width + 1);
  expect(cardBounds.y).toBeGreaterThanOrEqual(viewport.y - 1);
  expect(cardBounds.y + cardBounds.height).toBeLessThanOrEqual(viewport.y + viewport.height + 1);
  const entrances = inspector.getByRole("region", { name: "Entrances", exact: true });
  await expect(entrances.getByText("From Sluice Walk", { exact: true })).toBeVisible();
  await expect(button("Add entrance")).toBeEnabled();
  await expect(entrances.getByRole("status")).toHaveText("Room saved · link pending");
  const guided = entrances.getByRole("button", { name: "Resume · Connect rooms" });
  await expect(guided).toHaveCSS("color", "rgb(26, 37, 24)");
  await expect(guided).toHaveCSS("background-color", "rgb(196, 223, 160)");
  await expect(inspector.getByRole("region", { name: "Exits", exact: true })).toHaveCount(0);
  await expect(guided).toBeFocused();
  const pumpPreview = pumpHouse.locator(".world-image");
  await expect(pumpPreview).toHaveAttribute("data-empty-grid", "true");
  await expect(pumpPreview).toHaveCSS(
    "aspect-ratio",
    browserName === "webkit" ? "1.111111 / 1" : "1.11111 / 1",
  );
  await expect(card("Sluice Walk").locator(".world-image")).not.toHaveAttribute("data-empty-grid");
  await page.keyboard.press("Enter");
  const pair = page.getByRole("dialog", { name: "Connect rooms", exact: true });
  const entrance = pair.getByRole("region", { name: "Destination entrance" });
  await expect(page.locator("body")).toHaveAttribute("data-1p-ignore", "");
  await expectEditingFormAutofillDisabled(pair);
  await expect(pair).toHaveAccessibleDescription("Link pending · Sluice Walk → Pump House");
  const arrival = entrance.getByRole("button", { name: "Pump House tile grid" });
  await entrance.getByLabel("Entrance name", { exact: true }).fill("South door");
  await page.keyboard.press(controlTab(browserName));
  await expect(arrival).toBeFocused();
  await expect(arrival).toHaveCSS("outline-style", "solid");
  await clickConnectionTile(arrival, 3, 4);
  await expect(entrance.getByLabel("X (tiles)")).toHaveValue("3");
  await expect(entrance.getByLabel("Y (tiles)")).toHaveValue("4");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect(entrance.getByLabel("X (tiles)")).toHaveValue("4");
  await expect(entrance.getByLabel("Y (tiles)")).toHaveValue("5");
  await expect(entrance.getByLabel("Selected tile")).toHaveText("Tile 4, 5");
  await expectConnectionMarker(arrival, 4, 5);
  const exit = pair.getByRole("region", { name: "Source exit" });
  const sceneRecords = async () => {
    const { project } = await snapshot(page);
    return {
      sluice: project.scenes.find(({ name }) => name === "Sluice Walk"),
      pump: project.scenes.find(({ name }) => name === "Pump House"),
    };
  };
  const afterEntrance = await sceneRecords();
  expect(afterEntrance.pump.entrances ?? []).toEqual([]);
  await expect(pumpPreview).toHaveAttribute("data-empty-grid", "true");
  await expect(pumpPreview.locator(".scene-marker-entrance")).toHaveCount(0);
  await exit.getByLabel("Exit name", { exact: true }).fill("To Pump House");
  const departure = exit.getByRole("button", { name: "Sluice Walk tile grid" });
  await expect(departure.locator(".blockout-terrain").first()).toBeVisible();
  await clickConnectionTile(departure, 17, 16);
  await page.screenshot({ path: testInfo.outputPath("pair.png") });
  const exitX = exit.getByLabel("X (tiles)");
  const exitY = exit.getByLabel("Y (tiles)");
  const exitWidth = exit.getByLabel("Width (tiles)");
  const exitHeight = exit.getByLabel("Height (tiles)");
  const exitArea = exit.getByLabel("Selected exit area");
  await expect(exitWidth).toHaveValue("1");
  await expect(exitHeight).toHaveValue("1");
  await expect(exitArea).toHaveText("(17, 16) · 1 × 1");
  await exitWidth.fill("2");
  await exitHeight.fill("2");
  await expect(exitArea).toHaveText("(17, 16) · 2 × 2");
  await expectConnectionMarker(departure, 17, 16, 2, 2);
  await exitHeight.fill("1");
  await exitY.fill("17");
  await departure.press("ArrowRight");
  await expect(exitX).toHaveValue("18");
  await expect(exitY).toHaveValue("17");
  await expect(exitWidth).toHaveValue("2");
  await expect(exitHeight).toHaveValue("1");
  await expect(exitArea).toHaveText("(18, 17) · 2 × 1");
  await expectConnectionMarker(departure, 18, 17, 2, 1);
  await clickConnectionTile(departure, 19, 17);
  await expect(exitX).toHaveValue("19");
  await expect(exitArea).toHaveText("Exit area out of bounds");
  expect(await exitWidth.evaluate((input) => input.validity.rangeOverflow)).toBe(true);
  await expect(departure.locator(".connection-tile-marker")).toHaveAttribute(
    "data-invalid",
    "true",
  );
  await pair.getByRole("button", { name: "Preview connection" }).click();
  await expect(exit).toBeVisible();
  expect((await sceneRecords()).sluice.exits ?? []).toEqual([]);
  await exitX.fill("18");
  await expect(exitArea).toHaveText("(18, 17) · 2 × 1");
  await expectConnectionMarker(departure, 18, 17, 2, 1);
  await save(pair, "Preview connection");
  const review = page.getByRole("dialog", { name: "Review connection" });
  await expect(review).toContainText("South door · (4, 5)");
  await expect(review).toContainText("To Pump House · (18, 17) · 2 × 1");
  await expect(pumpPreview.locator(".scene-marker-entrance")).toBeVisible();
  expect(await sceneRecords()).toEqual(afterEntrance);
  await save(review, "Apply connection");
  const southDoor = (await sceneRecords()).pump.entrances[0];
  await expect(card("Sluice Walk")).toHaveAttribute("aria-pressed", "true");
  await expect(button("Add exit")).toBeEnabled();
  await pumpHouse.click();
  await expect(button("Set up return to Sluice Walk…")).toBeVisible();
  await page.reload();
  await card("Sluice Walk").click();
  await expect(map.locator(".map-line")).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath("two-room-world.png") });
  await button("Go to Pump House · South door").click();
  await expect(pumpHouse).toBeFocused();
  const transform = await map.locator(".world-plane").getAttribute("style");
  await button("Open scene").click();
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(pumpHouse).toBeFocused();
  await expect(pumpHouse).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".world-plane")).toHaveAttribute("style", transform);
  await expect(inspector.getByRole("button", { name: /^South door/ })).toBeVisible();
  const { sluice, pump } = await sceneRecords();
  expect(pump.entrances).toEqual([southDoor]);
  expect(southDoor).toMatchObject({ name: "South door", x: 4, y: 5 });
  expect(sluice.exits[0]).toMatchObject({
    x: 18,
    y: 17,
    width: 2,
    height: 1,
    destination: { sceneId: pump.id, entranceId: southDoor.id },
  });
});

test("inspects the same saved one-way route from either room", async ({ page, workspace }) => {
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const sidebar = page.locator(".world-sidebar");
  const inspector = page.getByRole("complementary", { name: "World inspector" });
  const entrances = inspector.getByRole("region", { name: "Entrances", exact: true });
  const exits = inspector.getByRole("region", { name: "Exits", exact: true });
  const addEntrance = page.getByRole("dialog", { name: "Add entrance", exact: true });
  const addExit = page.getByRole("dialog", { name: "Add exit", exact: true });
  const select = (name) => sidebar.getByRole("button", { name, exact: true }).click();
  const returnAction = exits.getByRole("button", { name: "Set up return to Sluice Walk…" });

  await sidebar.getByRole("button", { name: "New scene", exact: true }).click();
  const create = page.getByRole("dialog", { name: "New scene", exact: true });
  await create.getByLabel("Scene name").fill("Pump House");
  await save(create);
  for (const [name, y] of [
    ["Entrance A", "14"],
    ["Spare entrance", "15"],
  ]) {
    await entrances.getByRole("button", { name: "Add entrance", exact: true }).click();
    await addEntrance.getByLabel("Name", { exact: true }).fill(name);
    await addEntrance.getByLabel("Y (tiles)").fill(y);
    await save(addEntrance, "Add entrance");
  }
  await expect(returnAction).toHaveCount(0);
  await expect(exits.getByRole("button", { name: "Connect rooms · Sluice Walk" })).toBeVisible();

  async function createExit(name, x) {
    await exits.getByRole("button", { name: "Add exit", exact: true }).click();
    await addExit.getByLabel("Name", { exact: true }).fill(name);
    await addExit.getByLabel("X (tiles)").fill(x);
    await addExit
      .getByLabel("Destination entrance")
      .selectOption({ label: "Pump House · Entrance A" });
    await save(addExit, "Create exit");
  }

  await select("Sluice Walk");
  await createExit("Exit B", "3");
  await page.reload();
  await select("Sluice Walk");
  const line = page.getByLabel("World map canvas").locator(".map-line");
  await expect(line).toHaveCount(1);
  await expect(line).toHaveAttribute("title", "Sluice Walk · Exit B → Pump House · Entrance A");
  const lineStyle = await line.getAttribute("style");
  const outgoing = exits.locator(".world-connection-entry");
  const exitB = outgoing.getByRole("button", { name: "Exit B (3, 0)", exact: true });
  await expect(exitB).toBeVisible();
  const follow = outgoing.getByRole("button", { name: "Go to Pump House · Entrance A" });
  await expect(follow).toHaveText("Pump House · Entrance A");
  const routeIndent = (await follow.boundingBox()).x - (await exitB.boundingBox()).x;
  expect(routeIndent).toBeGreaterThan(0);
  expect((await follow.boundingBox()).y).toBeGreaterThan((await exitB.boundingBox()).y);
  const saved = await snapshot(page);
  await follow.click();
  await expect(inspector.getByRole("heading", { name: "Pump House", exact: true })).toBeVisible();
  const arrival = entrances.locator(".world-connection-entry").filter({ hasText: "Entrance A" });
  const spare = entrances.locator(".world-connection-entry").filter({ hasText: "Spare entrance" });
  const entranceA = arrival.getByRole("button", { name: "Entrance A (0, 14)" });
  await expect(entranceA).toBeVisible();
  const traceSource = arrival.getByRole("button", { name: "From Sluice Walk · Exit B" });
  await expect(traceSource).toBeVisible();
  expect((await traceSource.boundingBox()).y).toBeGreaterThan((await entranceA.boundingBox()).y);
  expect((await traceSource.boundingBox()).x - (await entranceA.boundingBox()).x).toBeCloseTo(
    routeIndent,
  );
  await expect(spare.getByRole("list")).toHaveCount(0);
  await expect(line).toHaveAttribute("style", lineStyle);
  await traceSource.click();
  await expect(inspector.getByRole("heading", { name: "Sluice Walk", exact: true })).toBeVisible();
  await expect(line).toHaveAttribute("style", lineStyle);
  await follow.click();

  await returnAction.click();
  const returnEntrance = page.getByRole("dialog", { name: "Connect rooms" });
  await expect(returnEntrance).toHaveAccessibleDescription(
    "Link pending · Pump House → Sluice Walk",
  );
  await returnEntrance.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(returnAction).toBeFocused();
  expect(await snapshot(page)).toEqual(saved);
  await expect(line).toHaveCount(1);

  // A second incoming exit appears under the same saved entrance only.
  await select("Sluice Walk");
  await createExit("Exit C", "4");
  await select("Pump House");
  await expect(arrival.getByRole("listitem")).toHaveText([
    "From Sluice Walk · Exit B",
    "From Sluice Walk · Exit C",
  ]);
  await expect(spare.getByRole("list")).toHaveCount(0);
  await expect(returnAction).toHaveCount(1);

  await select("Sluice Walk");
  await entrances.getByRole("button", { name: "Add entrance", exact: true }).click();
  await addEntrance.getByLabel("Name", { exact: true }).fill("Return dock");
  await save(addEntrance, "Add entrance");
  await page.setViewportSize({ width: 390, height: 844 });
  await select("Pump House");
  expect(
    await inspector.evaluate((panel) => panel.scrollWidth - panel.clientWidth),
  ).toBeLessThanOrEqual(1);
  const beforeReturn = await snapshot(page);
  await returnAction.press("Enter");
  await expect(addExit).toHaveAccessibleDescription("From Pump House");
  await expect(addExit.getByLabel("Destination entrance").locator("option:checked")).toHaveText(
    "Sluice Walk · Return dock",
  );
  await addExit.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(returnAction).toBeFocused();
  expect(await snapshot(page)).toEqual(beforeReturn);
});

async function clickConnectionTile(grid, x, y) {
  const bounds = await grid.boundingBox();
  await grid.click({
    position: { x: ((x + 0.5) * bounds.width) / 20, y: ((y + 0.5) * bounds.height) / 18 },
  });
}

async function expectConnectionMarker(grid, x, y, width = 1, height = 1) {
  const [bounds, marker] = await Promise.all([
    grid.boundingBox(),
    grid.locator(".connection-tile-marker").boundingBox(),
  ]);
  expect(marker.x - bounds.x).toBeCloseTo((x * bounds.width) / 20, 1);
  expect(marker.y - bounds.y).toBeCloseTo((y * bounds.height) / 18, 1);
  expect(marker.width).toBeCloseTo((width * bounds.width) / 20, 1);
  expect(marker.height).toBeCloseTo((height * bounds.height) / 18, 1);
}

for (const cancelAt of ["entrance", "exit", "preview"]) {
  test(`leaves the World inspector in its normal state after canceling the guided ${cancelAt} @platform-parity`, async ({
    page,
    workspace,
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    if (cancelAt === "exit") await page.setViewportSize({ width: 390, height: 844 });
    await openWorld(page, workspace, undefined, "lockkeepers-crossing");
    const sidebar = page.locator(".world-sidebar");
    const inspector = page.getByRole("complementary", { name: "World inspector" });
    const entrances = inspector.getByRole("region", { name: "Entrances", exact: true });
    const select = (name) => sidebar.getByRole("button", { name, exact: true }).click();
    await select("Sluice Walk");
    await inspector.getByRole("button", { name: "Create destination scene…" }).click();
    const create = page.getByRole("dialog", { name: "New destination scene" });
    await create.getByLabel("Scene name").fill("Pump House");
    await save(create);
    await entrances.getByRole("button", { name: "Resume · Connect rooms" }).click();
    const pair = page.getByRole("dialog", { name: "Connect rooms", exact: true });
    const entrance = pair.getByRole("region", { name: "Destination entrance" });
    await entrance.getByLabel("Entrance name", { exact: true }).fill("South door");
    const before = await snapshot(page);
    const camera = page.locator(".world-plane");
    const prior = await camera.getAttribute("style");
    if (cancelAt !== "entrance") {
      const grid = entrance.getByRole("button", { name: "Pump House tile grid" });
      await grid.scrollIntoViewIfNeeded();
      await expect(grid).toBeInViewport();
      expect(await pair.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
      await clickConnectionTile(grid, 2, 9);
      await expect(pair).toHaveAccessibleDescription("Link pending · Sluice Walk → Pump House");
      await pair.getByLabel("Exit name").fill("Canceled exit");
      await clickConnectionTile(pair.getByRole("button", { name: "Sluice Walk tile grid" }), 8, 11);
    }
    if (cancelAt === "preview") {
      await save(pair, "Preview connection");
      const review = page.getByRole("dialog", { name: "Review connection" });
      await expect(page.locator(".map-line[data-pending]")).toHaveCount(1);
      await review.press("Escape");
    } else await pair.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(pair).toBeHidden();
    await expect(camera).toHaveAttribute("style", prior);
    await expect(inspector.getByRole("heading", { name: "Pump House" })).toBeVisible();
    await expect(entrances.getByRole("button", { name: "Resume · Connect rooms" })).toBeFocused();
    await expect(
      entrances.getByRole("button", { name: "Add entrance", exact: true }),
    ).toBeVisible();
    expect(await snapshot(page)).toEqual(before);
    await page.reload();
    await select("Pump House");
    await expect(
      inspector.getByRole("button", { name: "Connect rooms · Sluice Walk" }),
    ).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("reopened.png") });
    const reopened = await snapshot(page);
    expect(reopened).toEqual(before);
    const [sluice, pump] = reopened.project.scenes;
    expect(sluice.exits ?? []).toEqual([]);
    expect(pump.entrances ?? []).toEqual([]);
  });
}

test("chooses a room when multiple World destinations need entrances", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  for (const name of ["Pump House", "Spillway"]) {
    await page.getByRole("button", { name: "New scene", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "New scene" });
    await dialog.getByLabel("Scene name").fill(name);
    await save(dialog);
    await expect(
      page.getByLabel("World map canvas").getByRole("button", { name, exact: true }),
    ).toBeFocused();
    const inspector = page.getByRole("complementary", { name: "World inspector" });
    const entrances = inspector.getByRole("region", { name: "Entrances", exact: true });
    await expect(inspector.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(
      entrances.getByRole("button", { name: "Add entrance", exact: true }),
    ).toBeVisible();
    await expect(entrances.getByText(/^From /)).toHaveCount(0);
  }
  await page
    .locator(".world-sidebar")
    .getByRole("button", { name: "Sluice Walk", exact: true })
    .click();
  const exits = page.getByRole("region", { name: "Exits", exact: true });
  const picker = exits.getByRole("button", { name: "Destination scene", exact: true });
  const add = exits.getByRole("button", { name: "Connect rooms" });
  await expect(add).toBeDisabled();
  await expect(picker.locator("svg")).toBeVisible();
  await picker.click();
  const menu = await choiceMenu(picker);
  await expect(menu.getByRole("menuitemradio")).toHaveText([
    "Choose a scene",
    "Pump House",
    "Spillway",
  ]);
  await menu.getByRole("menuitemradio", { name: "Spillway" }).click();
  await add.click();
  await expect(page.getByRole("dialog", { name: "Connect rooms" })).toContainText(
    "Entrance · Spillway",
  );
});

async function expectEditingFormAutofillDisabled(dialog) {
  await expect(dialog.locator("form")).toHaveAttribute("autocomplete", "off");
  for (const name of ["Exit name", "Entrance name"])
    await expect(dialog.getByLabel(name, { exact: true })).toHaveAttribute("autocomplete", "off");
  await expect(dialog.locator(":is(input, select):not([data-1p-ignore])")).toHaveCount(0);
}

test("arranges real scenes and reopens named connections by stable ID", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const map = page.getByLabel("World map canvas");
  const willow = map.getByRole("button", { name: "Willow Bank" });
  const loom = map.getByRole("button", { name: "Loom Yard" });
  const dialog = page.getByRole("dialog");
  await loom.click();
  await expect(loom).toHaveAttribute("aria-pressed", "true");
  await expect(
    page
      .getByRole("complementary", { name: "World inspector" })
      .getByRole("heading", { name: "Loom Yard" }),
  ).toBeVisible();
  await loom.press("ArrowLeft");
  await page.getByRole("button", { name: "Zoom out" }).click();
  const transform = await map.locator(".world-plane").getAttribute("style");
  await loom.dblclick();
  await expect(
    page.locator(".scene-desk").getByRole("heading", { name: "Loom Yard" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(loom).toBeFocused();
  await expect(loom).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".world-plane")).toHaveAttribute("style", transform);
  const fit = page.getByRole("button", { name: "Fit all scenes in view", exact: true });
  const tooltip = page.getByRole("tooltip");
  const zoomIn = page.getByRole("button", { name: "Zoom in", exact: true });
  const clipped = () =>
    map.evaluate((node) => {
      const view = node.getBoundingClientRect();
      return Array.from(node.querySelectorAll(".map-card")).filter((card) => {
        const bounds = card.getBoundingClientRect();
        return (
          bounds.left < view.left ||
          bounds.right > view.right ||
          bounds.top < view.top ||
          bounds.bottom > view.bottom
        );
      }).length;
    });
  await fit.hover();
  expect(await tooltip.isVisible()).toBe(false);
  await zoomIn.hover();
  await expect(tooltip).toBeHidden();
  await fit.hover();
  expect(await tooltip.isVisible()).toBe(false);
  await expect(tooltip).toHaveText("Fit all scenes in view");
  await expect(tooltip).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(tooltip).toBeHidden();
  for (let i = 0; i < 6; i++) await loom.press("ArrowLeft");
  await expect.poll(clipped).toBeGreaterThan(0);
  await zoomIn.focus();
  await page.keyboard.press("ArrowRight");
  await expect(fit).toBeFocused();
  expect(await tooltip.isVisible()).toBe(false);
  await expect(tooltip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect.poll(clipped).toBe(0);
  await zoomIn.click();
  await expect.poll(clipped).toBeGreaterThan(0);
  await fit.click();
  await expect.poll(clipped).toBe(0);

  const fitted = await map.locator(".world-plane").getAttribute("style");
  await loom.press("Enter");
  await expect(
    page.locator(".scene-desk").getByRole("heading", { name: "Loom Yard" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(loom).toBeFocused();
  await expect(loom).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".world-plane")).toHaveAttribute("style", fitted);
  await page.getByRole("button", { name: "Add entrance", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("West door");
  await expect(dialog.getByRole("button", { name: "Loom Yard tile grid" })).toBeVisible();
  await save(dialog, "Add entrance");
  await expect(
    page
      .getByRole("complementary", { name: "World inspector" })
      .getByRole("button", { name: /^West door/ }),
  ).toBeVisible();
  await willow.click();
  await page.getByRole("button", { name: "Add exit", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("To the mill");
  await dialog.getByLabel("Width (tiles)", { exact: true }).fill("2");
  await dialog.getByLabel("Height (tiles)", { exact: true }).fill("2");
  await save(dialog, "Create exit");
  const before = await snapshot(page);
  const exit = before.project.scenes.find((s) => s.id === "willow-bank").exits[0];
  expect(exit).toMatchObject({ width: 2, height: 2 });
  await page.getByRole("radio", { name: "World overview" }).check();
  await page.getByText("World connections", { exact: true }).click();
  await page
    .getByRole("button", { name: "Willow Bank · To the mill → Loom Yard · West door" })
    .click();
  await dialog.getByLabel("Name", { exact: true }).fill("Mill gate");
  await save(dialog);
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await loom.click();
  await page.getByLabel("Scene actions", { exact: true }).press("Enter");
  await page.getByRole("button", { name: "Rename scene", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("Mill yard");
  await save(dialog);
  await page.reload();
  await page.getByRole("radio", { name: "World overview" }).check();
  await page.getByText("World connections", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Willow Bank · Mill gate → Mill yard · West door" }),
  ).toBeVisible();
  const after = (await snapshot(page)).project.scenes;
  expect(after.find((s) => s.id === "loom-yard").world).toEqual(
    before.project.scenes.find((s) => s.id === "loom-yard").world,
  );
  expect(after.find((s) => s.id === "willow-bank").exits[0]).toEqual({
    ...exit,
    name: "Mill gate",
  });
});

test("removes saved connections and scenes without breaking incoming links @platform-parity", async ({
  page,
  workspace,
}) => {
  await page.clock.install();
  await openWorld(page, workspace);
  const map = page.getByLabel("World map canvas");
  const willow = map.getByRole("button", { name: "Willow Bank", exact: true });
  const loom = map.getByRole("button", { name: "Loom Yard", exact: true });
  const inspector = page.getByRole("complementary", { name: "World inspector" });
  const dialog = page.getByRole("dialog");
  const createConnection = async (kind, name) => {
    await inspector.getByRole("button", { name: kind, exact: true }).click();
    await dialog.getByLabel("Name", { exact: true }).fill(name);
    await save(dialog, kind === "Add exit" ? "Create exit" : "Add entrance");
  };
  await loom.click();
  await createConnection("Add entrance", "West gate");
  await willow.click();
  await createConnection("Add exit", "Old gate");
  const connected = await snapshot(page);
  const removeConnection = async (name) => {
    await dialog.getByRole("button", { name, exact: true }).click();
    await confirmAction(page, name);
  };
  await loom.click();
  const entrance = inspector.getByRole("button", { name: /^West gate/ });
  await entrance.press("Enter");
  const removeEntrance = dialog.getByRole("button", { name: "Remove entrance", exact: true });
  await removeEntrance.press("Enter");
  const removal = page.getByRole("alertdialog", { name: "Remove entrance" });
  await removal.getByRole("button", { name: "Cancel" }).press("Escape");
  await expect(removal).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(removeEntrance).toBeFocused();
  expect(await snapshot(page)).toEqual(connected);
  await removeConnection("Remove entrance");
  await expect(dialog.getByRole("alert")).toContainText("Relink or remove this exit");
  // Close and focus the next control before the browser paints another frame.
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  await dialog.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(entrance).toBeFocused();
  const actions = inspector.getByLabel("Scene actions", { exact: true });
  await actions.focus();
  await page.clock.runFor(32);
  await expect(actions).toBeFocused();
  await page.keyboard.press("Enter");
  await page.clock.resume();
  await inspector.getByRole("button", { name: "Delete scene", exact: true }).click();
  await dialog.getByRole("button", { name: "Delete scene", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Relink or remove this exit");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(await snapshot(page)).toEqual(connected);

  await willow.click();
  await inspector.getByRole("button", { name: /^Old gate/ }).click();
  await removeConnection("Remove exit");
  await expect(dialog).toBeHidden();
  await expect(inspector.getByRole("heading", { name: "Willow Bank", exact: true })).toBeFocused();
  await loom.click();
  await inspector.getByRole("button", { name: /^West gate/ }).click();
  await removeConnection("Remove entrance");
  await expect(dialog).toBeHidden();
  await page.reload();
  await loom.click();
  await expect(inspector.getByRole("button", { name: /^West gate/ })).toHaveCount(0);
  await revealDelete(inspector);
  await inspector.getByRole("button", { name: "Delete scene", exact: true }).click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(loom).toBeVisible();
  await revealDelete(inspector);
  await inspector.getByRole("button", { name: "Delete scene", exact: true }).click();
  await dialog.getByRole("button", { name: "Delete scene", exact: true }).click();
  await expect(loom).toHaveCount(0);
  await expect(willow).toHaveAttribute("aria-pressed", "true");
  await expect(inspector.getByRole("heading", { name: "Willow Bank", exact: true })).toBeFocused();
  const survivingURL = projectURL(page).href + "#scene=willow-bank";
  await expect(page).toHaveURL(survivingURL);
  await page.reload();
  await expect(page).toHaveURL(survivingURL);
  await expect(willow).toHaveAttribute("aria-pressed", "true");
  await expect(loom).toHaveCount(0);
  const [remaining] = (await snapshot(page)).project.scenes;
  const { exits, ...expected } = connected.project.scenes[0];
  expect(remaining).toMatchObject(expected);
  expect(remaining.exits ?? []).toEqual([]);
});

for (const [sourceType, destinationType] of [
  ["platformer", "platformer"],
  ["logo", "platformer"],
]) {
  test(`creates a ${sourceType} scene and defaults its destination to the same type`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace, (project) => {
      project.scenes = [];
    });
    await page.getByRole("button", { name: "New scene", exact: true }).click();
    const create = page.getByRole("dialog", { name: "New scene", exact: true });
    await expect(create.getByLabel("Scene type")).toHaveValue("top-down");
    await create.getByLabel("Scene type").selectOption(sourceType);
    await create.getByLabel("Scene name").fill("Cliff");
    await save(create);
    const inspector = page.getByRole("complementary", { name: "World inspector" });
    await expect(inspector.getByText("Scene type", { exact: true })).toBeVisible();
    await expect(
      inspector.getByText(sourceType === "logo" ? "Logo" : "Platformer", { exact: true }),
    ).toBeVisible();
    await inspector.getByRole("button", { name: "Create destination scene…" }).click();
    const destination = page.getByRole("dialog", { name: "New destination scene" });
    await expect(destination.getByLabel("Scene type")).toHaveValue(sourceType);
    if (sourceType !== destinationType)
      await destination.getByLabel("Scene type").selectOption(destinationType);
    await destination.getByLabel("Scene name").fill("Ledge");
    await save(destination);
    await expect(inspector.getByText("Platformer", { exact: true })).toBeVisible();
    const { scenes } = (await snapshot(page)).project;
    expect(scenes.map((scene) => scene.blockout.profile)).toEqual([sourceType, destinationType]);
  });
}
