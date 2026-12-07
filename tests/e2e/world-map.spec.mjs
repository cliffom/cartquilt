import { expect, openWorld, test } from "./fixtures.mjs";
import { save } from "./helpers/dialogs.mjs";
import { snapshot } from "./helpers/project.mjs";
import { expectCenteredInMap } from "./helpers/world-map.mjs";
import { stroke } from "./helpers/canvas.mjs";

test("New scene fits at 390 px, preserves a rejected draft, and restores focus", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const create = page.getByRole("button", { name: "New scene", exact: true });
  await create.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New scene" });
  const name = dialog.getByLabel("Scene name");
  const width = dialog.getByLabel("Width (tiles)");
  await expect(name).toBeFocused();
  await expect(dialog).toHaveAccessibleDescription("");
  const bounds = await dialog.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
    1,
  );
  const warnsOnUnload = () =>
    page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
  expect(await warnsOnUnload()).toBe(false);
  await name.fill("Spillway");
  expect(await warnsOnUnload()).toBe(true);
  await width.fill("64");
  await expect(dialog.getByLabel("Scene size")).toHaveText("512 × 144 px");
  const request = page.waitForRequest("**/api/project/scenes");
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/project/scenes",
    async (route) => {
      await pending;
      await route.fulfill({ status: 400, body: "Choose a unique name." });
    },
    { times: 1 },
  );
  await name.press("Enter");
  await request;
  try {
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
  } finally {
    release();
  }
  await expect(dialog.getByRole("alert")).toHaveText(
    "Could not create scene. Choose a unique name.",
  );
  await expect(name).toHaveValue("Spillway");
  await expect(width).toHaveValue("64");
  await name.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(create).toBeFocused();
});

test("scene context menus target the clicked card or list entry @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const map = page.getByLabel("World map canvas");
  const card = map.getByRole("button", { name: "Loom Yard" });
  const menu = page.getByRole("menu", { name: "Scene actions" });
  const item = (name) => menu.getByRole("menuitem", { name });
  await card.click({ button: "right" });
  await expect(card).toHaveAttribute("aria-pressed", "true");
  await expect(item("Open scene")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(item("Rename scene")).toBeFocused();
  await page.keyboard.press("Enter");
  const rename = page.getByRole("dialog", { name: "Rename scene" });
  await expect(rename.getByRole("textbox")).toBeFocused();
  await expect(rename.getByRole("textbox")).toHaveValue("Loom Yard");
  await rename.getByRole("textbox").fill("East Yard");
  await save(rename);
  const renamed = map.getByRole("button", { name: "East Yard" });
  await expect(renamed).toBeFocused();

  await renamed.press("Shift+F10");
  await item("Move on map").click();
  await expect(renamed).toBeFocused();
  await expect(page.getByText("Arrow keys to move · Enter to apply · Esc to cancel")).toBeVisible();
  await renamed.press("Escape");

  await page.setViewportSize({ width: 390, height: 600 });
  const list = page.locator(".world-sidebar").getByRole("button", { name: "Willow Bank" });
  await list.click({ button: "right" });
  await expect(item("Delete scene")).toBeInViewport();
  await page.keyboard.press("End");
  await expect(item("Delete scene")).toBeFocused();
  await page.keyboard.press("Enter");
  const deletion = page.getByRole("dialog", { name: "Delete scene" });
  await expect(deletion.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(deletion).toContainText("Willow Bank");
  await page.keyboard.press("Escape");
  await expect(list).toBeFocused();
  await list.press("Shift+F10");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(list).toBeFocused();
  await list.click({ button: "right" });
  await page.getByRole("heading", { name: "World map" }).click();
  await expect(menu).toBeHidden();
  await list.press("Shift+F10");
  await item("Open scene").click();
  await expect(page).toHaveURL(/scenes\/willow-bank\//);
});

test("places new scenes beside a visible selection and at the center of an empty view", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorld(page, workspace, undefined, "lockkeepers-crossing");
  const map = page.getByLabel("World map canvas");
  const plane = map.locator(".world-plane");
  const card = (name) => map.getByRole("button", { name, exact: true });
  const create = async (label) => {
    await page.getByRole("button", { name: "New scene", exact: true }).click();
    const name = page.getByRole("dialog", { name: "New scene" }).getByLabel("Scene name");
    await name.fill(label);
    await name.press("Enter");
    await expect(card(label)).toBeFocused();
    await expect(card(label)).toHaveAttribute("aria-pressed", "true");
  };
  await card("Sluice Walk").click();
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const transform = await plane.getAttribute("style");
  const start = (await snapshot(page)).project.scenes[0];
  await create("Pump House");
  await expect(plane).toHaveAttribute("style", transform);
  const joined = (await snapshot(page)).project.scenes;
  expect(joined[0]).toEqual(start);
  expect(joined[1].world).toEqual({ x: start.world.x + 232, y: start.world.y });

  const bounds = await map.boundingBox();
  await page.mouse.move(bounds.x + 40, bounds.y + 40);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(bounds.x + 670, bounds.y + 40);
  await page.mouse.up({ button: "middle" });
  const panned = await plane.getAttribute("style");
  expect(panned).not.toEqual(transform);
  await create("Spillway");
  await expect(plane).toHaveAttribute("style", panned);
  await expectCenteredInMap(card("Spillway"), map);
  const finished = await snapshot(page);
  expect(finished.project.scenes.slice(0, 2)).toEqual(joined);
  await page.reload();
  expect(await snapshot(page)).toEqual(finished);
});

test("persists pointer and keyboard card moves without changing connections", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [willow, loom] }) => {
    loom.entrances = [{ id: "west-door", name: "West door", x: 0, y: 0 }];
    willow.exits = [
      {
        id: "mill-gate",
        name: "Mill gate",
        x: 1,
        y: 1,
        width: 1,
        height: 1,
        destination: { sceneId: loom.id, entranceId: "west-door" },
      },
    ];
  });
  const map = page.getByLabel("World map canvas");
  const plane = map.locator(".world-plane");
  const willow = map.getByRole("button", { name: "Willow Bank", exact: true });
  const loom = map.getByRole("button", { name: "Loom Yard", exact: true });
  await willow.click();
  const before = await snapshot(page);
  const transform = await plane.getAttribute("style");
  const empty = await map.evaluate((element) => {
    const { left, top } = element.getBoundingClientRect();
    return { x: left + 12, y: top + 12 };
  });
  await page.mouse.move(empty.x, empty.y);
  const cursorAt = (point) =>
    page.evaluate(({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)).cursor, point);
  expect(await cursorAt(empty)).toBe("default");
  await page.mouse.down();
  await page.mouse.move(empty.x + 20, empty.y + 20);
  await expect(plane).toHaveAttribute("style", transform);
  expect(await cursorAt({ x: empty.x + 20, y: empty.y + 20 })).toBe("default");
  await page.mouse.up();
  await expect(willow).toHaveAttribute("aria-pressed", "true");

  await page.mouse.click(empty.x, empty.y);
  const inspector = page.getByRole("complementary", { name: "World inspector" });
  await expect(map.locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(page.locator('.world-sidebar [aria-pressed="true"]')).toHaveCount(0);
  await expect(inspector.getByRole("radio", { name: "World overview" })).toBeChecked();
  await expect(inspector.getByRole("radio", { name: "Scene details" })).toBeDisabled();
  expect(new URL(page.url()).hash).toBe("");
  await expect(plane).toHaveAttribute("style", transform);
  await loom.click();
  await expect(inspector.getByRole("heading", { name: "Loom Yard" })).toBeVisible();
  await loom.press("Escape");
  await expect(loom).toHaveAttribute("aria-pressed", "false");
  await willow.click();
  expect(await snapshot(page)).toEqual(before);

  await page.mouse.move(empty.x, empty.y);
  await page.mouse.down({ button: "middle" });
  expect(await cursorAt(empty)).toBe("grabbing");
  await page.mouse.up({ button: "middle" });
  expect(await cursorAt(empty)).toBe("default");
  await expect(plane).toHaveAttribute("style", transform);

  const card = await loom.boundingBox();
  expect(await cursorAt({ x: card.x + card.width / 2, y: card.y + card.height / 2 })).toBe("grab");
  await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(card.x + card.width / 2 - 30, card.y + card.height / 2 + 40);
  await page.mouse.up({ button: "middle" });
  await expect(plane).not.toHaveAttribute("style", transform);
  await expect(willow).toHaveAttribute("aria-pressed", "true");
  expect(await snapshot(page)).toEqual(before);
  const zoom = await plane.evaluate(
    (element) => new DOMMatrix(getComputedStyle(element).transform).a,
  );
  const original = before.project.scenes[0].world;
  const expected = {
    x: original.x + Math.round(48 / zoom),
    y: original.y + Math.round(24 / zoom),
  };
  await expect(page.getByText("Map position", { exact: true })).toHaveCount(0);
  await beginCardDrag(page, willow);
  await expectCardPosition(willow, expected);
  expect(await snapshot(page)).toEqual(before);
  await page.keyboard.press("Escape");
  await expectCardPosition(willow, original);
  await page.mouse.up();
  expect(await snapshot(page)).toEqual(before);

  await dragCard(page, willow);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Scene position saved" })).toBeVisible();
  await expectCardPosition(willow, expected);
  const after = await snapshot(page);
  expect(after.project.scenes).toEqual([
    { ...before.project.scenes[0], world: expected },
    ...before.project.scenes.slice(1),
  ]);
  await page.reload();
  await expectCardPosition(willow, expected);
  await willow.click();
  const actions = page.getByLabel("Scene actions", { exact: true });
  await actions.press("Enter");
  const move = page.getByRole("button", { name: "Move on map", exact: true });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Rename scene", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(move).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(actions).toBeFocused();
  await expect(move).toBeHidden();
  const hint = page.getByText("Arrow keys to move · Enter to apply · Esc to cancel");
  const writes = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/scenes/willow-bank/actions")) {
      writes.push(request.postDataJSON());
    }
  });
  const moved = { x: expected.x + 32, y: expected.y - 16 };
  const nudge = async () => {
    await moveOnMap(page);
    await expect(move).toBeHidden();
    await expect(willow).toBeFocused();
    await expect(hint).toBeVisible();
    await expect(willow).toHaveAccessibleDescription(`${await hint.textContent()} Saved`);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowUp");
    await expectCardPosition(willow, moved);
    expect(writes).toHaveLength(0);
  };
  await nudge();
  await page.keyboard.press("Escape");
  await expect(hint).toBeHidden();
  await expectCardPosition(willow, expected);
  expect(await snapshot(page)).toEqual(after);

  await nudge();
  await page.keyboard.press("Enter");
  await expect(hint).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Scene position saved" })).toBeVisible();
  expect(writes).toEqual([{ action: "position", baseRevision: after.revision, world: moved }]);
  await page.reload();
  await expectCardPosition(willow, moved);
  expect((await snapshot(page)).project.scenes).toEqual([
    { ...after.project.scenes[0], world: moved },
    ...after.project.scenes.slice(1),
  ]);
});

async function moveOnMap(page) {
  await page.getByLabel("Scene actions", { exact: true }).press("Enter");
  await page.getByRole("button", { name: "Move on map", exact: true }).press("Enter");
}

async function expectCardPosition(card, { x, y }) {
  await expect(card).toHaveCSS("left", `${x}px`);
  await expect(card).toHaveCSS("top", `${y}px`);
}

async function dragCard(page, card) {
  await beginCardDrag(page, card);
  await page.mouse.up();
}

async function beginCardDrag(page, card) {
  const position = await card.boundingBox();
  const x = position.x + position.width / 2;
  const y = position.y + position.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 48, y + 24, { steps: 4 });
}

test("a failed map move gives way to a later scene draft and save", async ({ page, workspace }) => {
  await openWorld(page, workspace);
  const card = page.getByLabel("World map canvas").getByRole("button", { name: "Willow Bank" });
  const status = page.getByRole("status", { name: "World save state" });
  await page.route(
    "**/api/project/scenes/willow-bank/actions",
    (route) => route.fulfill({ status: 500 }),
    {
      times: 1,
    },
  );
  await dragCard(page, card);
  await expect(status).toContainText("Save failed");
  await card.press("Enter");
  await stroke(page, 1, 1, 2, 1);
  await page.mouse.up();
  await expect(status).toContainText("Unsaved changes");
  await page.getByRole("button", { name: "Save blockout", exact: true }).click();
  await expect(status).toContainText("Saved");
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a rejected card drop returns to the saved position and can be retried", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace);
  const before = await snapshot(page);
  const card = page
    .getByLabel("World map canvas")
    .getByRole("button", { name: "Willow Bank", exact: true });
  const route = "**/api/project/scenes/willow-bank/actions";
  await page.route(route, (request) => request.fulfill({ status: 500 }), { times: 1 });
  await dragCard(page, card);
  await expect(page.getByRole("alert")).toHaveText(
    "Could not save the scene position. Showing the latest saved position.",
  );
  await expectCardPosition(card, before.project.scenes[0].world);
  expect(await snapshot(page)).toEqual(before);
  await dragCard(page, card);
  await expect(page.getByRole("status").filter({ hasText: "Scene position saved" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.locator(".world-workspace > footer")).toHaveCount(0);
  const map = page.getByLabel("World map canvas");
  expect(await map.evaluate((el) => el.getBoundingClientRect().bottom)).toBe(
    await page.evaluate(() => innerHeight),
  );
  const feedback = page.getByRole("status").filter({ hasText: "Scene position saved" });
  await expect(feedback).toHaveCSS("pointer-events", "none");
  await expect(feedback).toBeHidden({ timeout: 7000 });
  expect((await snapshot(page)).project.scenes[0].world).not.toEqual(
    before.project.scenes[0].world,
  );
});

async function loseCreateResponse(page) {
  await page.route(
    "**/api/project/scenes",
    async (route) => {
      const saved = await route.fetch();
      await expect(saved).toBeOK();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
}

test("recovers a committed create after a lost response and reveals the saved card at the same zoom", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const zoom = page.getByRole("group", { name: "Map view controls" }).locator(".zoom-level");
  const scale = await zoom.textContent();
  const before = await snapshot(page);
  await loseCreateResponse(page);
  await page.getByRole("button", { name: "New scene" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Scene name", { exact: true }).fill("Forest gate");
  await dialog.getByRole("button", { name: "Create scene" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  const committed = await snapshot(page);
  expect(committed.project.scenes).toHaveLength(before.project.scenes.length + 1);
  await save(dialog);
  const map = page.getByLabel("World map canvas");
  const card = map.getByRole("button", { name: "Forest gate" });
  await expect(card).toBeFocused();
  await expect(card).toHaveAttribute("aria-pressed", "true");
  await expect(zoom).toHaveText(scale);
  const bounds = await map.boundingBox(),
    tile = await card.boundingBox();
  expect(tile.x).toBeGreaterThanOrEqual(bounds.x - 1);
  expect(tile.y).toBeGreaterThanOrEqual(bounds.y - 1);
  expect(tile.x + tile.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
  expect(tile.y + tile.height).toBeLessThanOrEqual(bounds.y + bounds.height + 1);
  expect(await snapshot(page)).toEqual(committed);
});

test("retries a lost create at its original position after the World viewport resizes", async ({
  page,
  workspace,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace, (project) => {
    project.scenes = [];
  });
  await loseCreateResponse(page);
  await page.getByRole("button", { name: "Create first scene", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New scene" });
  await dialog.getByLabel("Scene name", { exact: true }).fill("Gate");
  await dialog.getByRole("button", { name: "Create scene", exact: true }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  const committed = await snapshot(page);
  expect(committed.project.scenes).toHaveLength(1);

  await page.setViewportSize({ width: 1440, height: 900 });
  const retry = page.waitForRequest(
    (request) => request.method() === "POST" && request.url().endsWith("/api/project/scenes"),
  );
  await save(dialog);
  expect((await retry).postDataJSON().world).toEqual(committed.project.scenes[0].world);
  expect(await snapshot(page)).toEqual(committed);
});

for (const field of ["name", "type"]) {
  test(`compares a revised ${field} with the scene saved before its response was lost`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    await loseCreateResponse(page);
    await page.getByRole("button", { name: "New scene" }).click();
    const dialog = page.getByRole("dialog"),
      name = dialog.getByLabel("Scene name", { exact: true });
    const type = dialog.getByLabel("Scene type");
    await type.selectOption("logo");
    await name.fill("Forest gate");
    await dialog.getByRole("button", { name: "Create scene" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    const committed = await snapshot(page);
    if (field === "type") await type.selectOption("platformer");
    else await name.fill("Revised gate");
    await dialog.getByRole("button", { name: "Create scene" }).click();
    await dialog.getByRole("button", { name: "Review latest" }).click();
    await expect(dialog.getByText("Scene already saved")).toBeVisible();
    await expect(dialog.locator(".world-comparison")).toContainText("Forest gate");
    await expect(dialog.locator(".world-comparison")).toContainText("Scene type · Logo");
    await expect(name).toHaveValue(field === "name" ? "Revised gate" : "Forest gate");
    await expect(type).toHaveValue(field === "type" ? "platformer" : "logo");
    await expect(dialog.getByRole("button", { name: "Create scene", exact: true })).toBeDisabled();
    await dialog.getByRole("button", { name: "Show saved scene" }).click();
    await expect(
      page.getByLabel("World map canvas").getByRole("button", { name: "Forest gate" }),
    ).toBeFocused();
    expect(await snapshot(page)).toEqual(committed);
  });
}
