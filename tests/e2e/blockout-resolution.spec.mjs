import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { stroke } from "./helpers/canvas.mjs";
import { snapshot, reopenWorld, projectURL } from "./helpers/project.mjs";
import {
  sceneSaveState,
  chooseSceneType,
  showSceneInspector,
  sceneTypeField,
  switchScene,
} from "./helpers/scene-controls.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const paint = async (page, x, end, y = 1) => {
  await stroke(page, x, y, end, y);
  await page.mouse.up();
};
async function save(page) {
  await button(page, "Save blockout").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
}

async function contest(page, context, workspace, strokes = [[4, 7]]) {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.actors.push({ ...room.actors[0], id: "courier-b", x: 92 });
    room.tileLayers = ["base", "overlay"].map((id) => ({ id, name: id, tiles: [] }));
  });
  const writer = await context.newPage();
  await writer.goto(page.url());
  for (const tab of [page, writer]) await button(tab, "Open scene").click();
  for (const [start, end] of strokes) await paint(page, start, end);
  await button(writer, "Water").click();
  await paint(writer, 4, 8);
  await save(writer);
  await button(page, "Save blockout").click();
  await expect(page.getByRole("alert")).toContainText("Another writer saved");
  await button(page, "Review blockout conflict").press("Enter");
  await expect(page.getByRole("dialog", { name: "Compare blockout" })).toBeVisible();
  return writer;
}

test("resolves only disputed Blockout cells after a third save @platform-parity", async ({
  page,
  context,
  workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const requests = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/blockout-resolution") && request.method() === "PUT")
      requests.push(request.postDataJSON());
  });
  const writer = await contest(page, context, workspace);
  const dialog = page.getByRole("dialog", { name: "Compare blockout" });
  const summary = dialog.getByRole("status");
  const submit = button(dialog, "Save resolution");
  const launcher = button(page, "Review blockout conflict");
  const saved = await snapshot(page);
  const folder = join(workspace.folder, "threadvale");
  const manifest = () => readFile(join(folder, "project.json"), "utf8");
  const bytes = await manifest();
  await expect(submit).toBeDisabled();
  await expect(summary).toContainText("4 of 4 disputed tiles left");
  await expect(dialog.locator(".scene-disputed-cell")).toHaveCount(4);
  await expect(dialog.getByRole("radio", { name: "Saved", exact: true })).toBeFocused();
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1280, 800],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(submit).toBeInViewport();
    await expect
      .poll(() =>
        dialog.evaluate((d) => d.scrollWidth <= d.clientWidth && d.scrollHeight <= d.clientHeight),
      )
      .toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath("comparison.png") });
  const tile = (x, side) =>
    dialog
      .getByRole("group", { name: `Tile ${x}, 1 · Originally unpainted` })
      .getByRole("radio", { name: side === "draft" ? "Draft · Solid ground" : "Saved · Water" });
  await tile(4, "draft").press("Space");
  await expect(tile(4, "draft")).toBeChecked();
  await page.setViewportSize({ width: 390, height: 700 });
  await expect(dialog).toBeHidden();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(tile(4, "draft")).toBeFocused();
  await expect(tile(4, "draft")).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(launcher).toBeFocused();
  await launcher.press("Enter");
  await expect(tile(4, "draft")).not.toBeChecked();
  const pending = page.waitForEvent("download");
  await button(dialog, "Download draft").press("Enter");
  const copy = JSON.parse(await readFile(await (await pending).path(), "utf8"));
  expect(copy.blockout.terrain).toEqual([{ kind: "blocked", x: 4, y: 1, width: 4, height: 1 }]);
  await button(dialog, "Defer").click();
  await expect(launcher).toBeFocused();
  expect(await manifest()).toBe(bytes);
  expect(requests).toHaveLength(0);
  await launcher.press("Enter");
  for (let x = 4; x <= 7; x++) await tile(x, "draft").click();
  await expect(submit).toBeEnabled();
  await paint(writer, 9, 10, 3);
  await save(writer);
  const latest = await snapshot(writer);
  const updated = await manifest();
  expect(latest.revision).not.toBe(saved.revision);
  await submit.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("Another writer saved");
  await expect(summary).toContainText("4 of 4 disputed tiles left");
  await expect(summary).toContainText("3 saved only");
  await expect(dialog.getByRole("group", { name: "Comparison canvas" })).toBeFocused();
  await expect(submit).toBeDisabled();
  expect(await manifest()).toBe(updated);
  expect(requests.map((r) => r.baseRevision)).toEqual([saved.revision]);
  const twin = join(workspace.folder, "twin");
  await cp(folder, twin, { recursive: true });
  const choices = [];
  for (let x = 4; x <= 7; x++) {
    const side = x % 2 === 0 ? "draft" : "saved";
    choices.push({ x, y: 1, side });
    await tile(x, side).press("Space");
    await expect(tile(x, side)).toBeChecked();
  }
  await expect(submit).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath("mixed.png") });
  await submit.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("tab", { name: "Blockout" })).toBeFocused();
  await expect(sceneSaveState(page)).toHaveText("Saved");
  expect(requests.map((r) => r.baseRevision)).toEqual([saved.revision, latest.revision]);
  const resolved = await snapshot(page);
  expect(resolved.revision).not.toBe(latest.revision);
  const terrain = resolved.project.scenes[0].blockout.terrain;
  expect(terrain).toEqual([
    { kind: "blocked", x: 4, y: 1, width: 1, height: 1 },
    { kind: "water", x: 5, y: 1, width: 1, height: 1 },
    { kind: "blocked", x: 6, y: 1, width: 1, height: 1 },
    { kind: "water", x: 7, y: 1, width: 2, height: 1 },
    { kind: "water", x: 9, y: 3, width: 2, height: 1 },
  ]);
  const expected = structuredClone(latest.project);
  expected.scenes[0].blockout.terrain = terrain;
  expect(resolved.project).toEqual(expected);

  await withMCP(workspace.executable, workspace.folder, ["-mcp"], async (call) => {
    const input = {
      path: twin,
      sceneId: copy.sceneId,
      projectId: copy.projectId,
      width: copy.width,
      height: copy.height,
      baseRevision: latest.revision,
      baseline: { profile: "top-down" },
      draft: copy.blockout,
      layerIds: ["base", "overlay"],
    };
    const { comparison } = await call("resolve_blockout", input);
    expect(comparison).toMatchObject({
      revision: latest.revision,
      savedOnly: 3,
      draftOnly: 0,
      identical: 0,
      conflicts: choices.map(({ x, y }) => ({
        x,
        y,
        saved: "water",
        draft: "blocked",
        baseline: "",
      })),
    });
    const commit = { ...input, choices, commit: true };
    await expect(
      call("resolve_blockout", { ...commit, baseRevision: saved.revision }),
    ).rejects.toThrow("changed on disk");
    await expect(
      call("resolve_blockout", { ...commit, choices: choices.slice(1) }),
    ).rejects.toThrow("choose saved or draft");
    expect(await readFile(join(twin, "project.json"), "utf8")).toBe(updated);
    const result = await call("resolve_blockout", commit);
    await expect(call("resolve_blockout", commit)).rejects.toThrow("changed on disk");
    const reopened = await call("open_project", { path: twin });
    expect(reopened.project).toEqual(resolved.project);
    expect(reopened.revision).toBe(result.saved.revision);
  });

  await button(page, "Undo resolve cells · Blockout").click();
  await save(page);
  expect((await snapshot(page)).project).toEqual(latest.project);
  await button(page, "Redo resolve cells · Blockout").click();
  await save(page);
  await reopenWorld(page);
  expect((await snapshot(page)).project).toEqual(resolved.project);
});

for (const side of ["saved", "draft"]) {
  test(`keeps all ${side} choices without losing the independent cell @platform-parity`, async ({
    page,
    context,
    workspace,
  }) => {
    await contest(page, context, workspace);
    const radios = page.getByRole("radio", {
      name: side === "draft" ? "Draft · Solid ground" : "Saved · Water",
    });
    await expect(radios).toHaveCount(4);
    for (const radio of await radios.all()) await radio.click();
    await button(page, "Save resolution").click();
    await expect(sceneSaveState(page)).toHaveText("Saved");
    expect((await snapshot(page)).project.scenes[0].blockout.terrain).toEqual(
      side === "saved"
        ? [{ kind: "water", x: 4, y: 1, width: 5, height: 1 }]
        : [
            { kind: "blocked", x: 4, y: 1, width: 4, height: 1 },
            { kind: "water", x: 8, y: 1, width: 1, height: 1 },
          ],
    );
  });
}

test("refreshes a structural third write for comparison but refuses to resolve it @platform-parity", async ({
  page,
  context,
  workspace,
}) => {
  await contest(page, context, workspace);
  const dialog = page.getByRole("dialog", { name: "Compare blockout" });
  const inputs = dialog.getByRole("radio", { name: "Draft · Solid ground" });
  await expect(inputs).toHaveCount(4);
  for (const input of await inputs.all()) await input.click();
  const before = await snapshot(page);
  const room = before.project.scenes[0];
  const route = new URL(`./api/project/scenes/${room.id}/blockout`, projectURL(page));
  await expect(
    await page.request.put(route.href, {
      data: {
        baseRevision: before.revision,
        blockout: { ...room.blockout, profile: "platformer" },
      },
    }),
  ).toBeOK();
  const updated = await snapshot(page);
  await button(dialog, "Save resolution").click();
  await expect(dialog.getByRole("status")).toContainText("Compare only");
  await expect(dialog.locator("figcaption")).toContainText("Platformer");
  await expect(button(dialog, "Save resolution")).toHaveCount(0);
  await dialog.getByRole("radio", { name: "Draft", exact: true }).click();
  await expect(dialog.locator("figcaption")).toContainText("Top Down 2D");
  await button(dialog, "Defer").click();
  expect(await snapshot(page)).toEqual(updated);
});

test("pending resolution survives Undo and fences delayed writes @platform-parity", async ({
  page,
  context,
  workspace,
}) => {
  await contest(page, context, workspace);
  const before = await snapshot(page);
  const route = new URL("./api/project/scenes/willow-bank/blockout-resolution", projectURL(page))
    .href;
  const inputs = page.getByRole("radio", { name: "Draft · Solid ground" });
  await expect(inputs).toHaveCount(4);
  for (const input of await inputs.all()) await input.click();
  let delayed;
  await page.route(
    route,
    async (request) => {
      delayed = request.request().postDataJSON();
      await request.abort("connectionreset");
    },
    { times: 1 },
  );
  await button(page, "Save resolution").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await button(page, "Defer").click();
  await page.getByLabel("Blockout canvas", { exact: true }).press("Control+z");
  await expect(page.getByText("Save outcome unconfirmed")).toBeVisible();
  await expect(button(page, "Save blockout")).toBeEnabled();
  expect(
    await page.evaluate(
      () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ),
  ).toBe(true);
  await save(page);
  const fenced = await snapshot(page);
  expect(fenced.revision).not.toBe(before.revision);
  expect(fenced.project).toEqual(before.project);
  const late = await page.request.put(route, { data: delayed });
  expect(late.status()).toBe(409);
  expect(await snapshot(page)).toEqual(fenced);
});

test("refreshing another room cannot replace the original layer order @platform-parity", async ({
  page,
  workspace,
}) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.tileLayers = ["base", "overlay"].map((id) => ({ id, name: id, tiles: [] }));
  });
  await button(page, "Open scene").click();
  await paint(page, 4, 7);
  await switchScene(page, "Loom Yard");
  await paint(page, 1, 3);
  const before = await snapshot(page);
  const room = before.project.scenes[0];
  const endpoint = new URL("./api/project/scenes/willow-bank/layers", projectURL(page));
  await expect(
    await page.request.put(endpoint.href, {
      data: {
        baseRevision: before.revision,
        blockout: {
          profile: "top-down",
          terrain: [{ kind: "water", x: 4, y: 1, width: 5, height: 1 }],
        },
        tileLayers: [...room.tileLayers].reverse(),
      },
    }),
  ).toBeOK();
  await save(page);
  await switchScene(page, "Willow Bank");
  await button(page, "Save blockout").click();
  await button(page, "Review blockout conflict").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("status")).toContainText("layer order");
  await expect(button(dialog, "Save resolution")).toHaveCount(0);
});

for (const retry of [false, true])
  test(`keeps the saved scene-type step below a terrain resolution ${retry ? "after retry" : "on first save"} @platform-parity`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    await button(page, "Open scene").click();
    await paint(page, 4, 7);
    if (retry)
      await page.route("**/scenes/willow-bank/blockout", (route) => route.abort(), { times: 1 });
    await chooseSceneType(page, "Platformer");
    if (retry) {
      await paint(page, 10, 11);
      await showSceneInspector(page, "Details");
      await button(page, "Retry scene type").click();
      await expect(sceneTypeField(page)).toBeEnabled();
      await showSceneInspector(page, "Editing");
    }
    const before = await snapshot(page);
    expect(before.project.scenes[0].blockout.profile).toBe("platformer");
    const endpoint = new URL("./api/project/scenes/willow-bank/blockout", projectURL(page));
    await expect(
      await page.request.put(endpoint.href, {
        data: {
          baseRevision: before.revision,
          blockout: {
            profile: "platformer",
            terrain: [{ kind: "water", x: 4, y: 1, width: 5, height: 1 }],
          },
        },
      }),
    ).toBeOK();
    const saved = await snapshot(page);
    await button(page, "Save blockout").click();
    await button(page, "Review blockout conflict").click();
    const inputs = page.getByRole("radio", { name: "Draft · Solid ground" });
    await expect(inputs).toHaveCount(4);
    for (const input of await inputs.all()) await input.click();
    await button(page, "Save resolution").click();
    await button(page, "Undo resolve cells · Blockout").click();
    await expect(button(page, "Undo change scene type · Blockout")).toBeEnabled();
    await button(page, "Undo change scene type · Blockout").click();
    await save(page);
    const expected = structuredClone(saved.project);
    expected.scenes[0].blockout.profile = "top-down";
    expect((await snapshot(page)).project).toEqual(expected);
  });

test("refreshes an intervening write between comparison read and validation @platform-parity", async ({
  page,
  context,
  workspace,
}) => {
  await page.route(
    "**/scenes/willow-bank/blockout-resolution",
    async (route) => {
      const latest = await snapshot(page);
      const endpoint = new URL("./api/project/scenes/willow-bank/blockout", projectURL(page));
      const blockout = latest.project.scenes[0].blockout;
      blockout.terrain[0].width++;
      await expect(
        await page.request.put(endpoint.href, {
          data: { baseRevision: latest.revision, blockout },
        }),
      ).toBeOK();
      await route.continue();
    },
    { times: 1 },
  );
  await contest(page, context, workspace);
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("2 saved only");
  await expect(button(page, "Save resolution")).toBeDisabled();
});

test("requires explicit zero coordinates in resolution choices", async ({ page, workspace }) => {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.blockout = {
      profile: "top-down",
      terrain: [{ kind: "water", x: 0, y: 0, width: 1, height: 1 }],
    };
  });
  const snapshotBefore = await snapshot(page);
  const input = {
    projectId: "threadvale",
    baseRevision: snapshotBefore.revision,
    width: 20,
    height: 14,
    baseline: { profile: "top-down" },
    draft: { profile: "top-down", terrain: [{ kind: "blocked", x: 0, y: 0, width: 1, height: 1 }] },
  };
  const url = new URL("./api/project/scenes/willow-bank/blockout-resolution", projectURL(page))
    .href;
  for (const point of [{ x: 0 }, { y: 0 }, { x: null, y: 0 }, { x: 0, y: null }]) {
    const response = await page.request.put(url, {
      data: { ...input, choices: [{ side: "draft", ...point }] },
    });
    expect(response.status()).toBe(400);
  }
  expect(await snapshot(page)).toEqual(snapshotBefore);
  await expect(
    await page.request.put(url, { data: { ...input, choices: [{ side: "draft", x: 0, y: 0 }] } }),
  ).toBeOK();
});

for (const undo of [false, true])
  test(`a lost reply never replays the raw draft over a committed resolution ${undo ? "after Undo" : "after Defer"} @platform-parity`, async ({
    page,
    context,
    workspace,
  }) => {
    await contest(page, context, workspace);
    const inputs = page.getByRole("radio", { name: "Draft · Solid ground" });
    await expect(inputs).toHaveCount(4);
    for (const input of await inputs.all()) await input.click();
    const before = await snapshot(page);
    const route = new URL("./api/project/scenes/willow-bank/blockout-resolution", projectURL(page))
      .href;
    await page.route(
      route,
      async (request) => {
        const reply = await request.fetch();
        await expect(reply).toBeOK();
        await request.abort("connectionreset");
      },
      { times: 1 },
    );
    await button(page, "Save resolution").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("alert")).toContainText("check the saved revision");
    const committed = await snapshot(page);
    expect(committed.revision).not.toBe(before.revision);
    const pending = page.waitForEvent("download");
    await button(dialog, "Download draft").click();
    const copy = JSON.parse(await readFile(await (await pending).path(), "utf8"));
    expect(copy.unconfirmedResolution.choices).toEqual(
      [4, 5, 6, 7].map((x) => ({ x, y: 1, side: "draft" })),
    );
    expect(copy.unconfirmedResolution.previous.terrain).toEqual(
      before.project.scenes[0].blockout.terrain,
    );
    await button(page, "Defer").click();
    if (undo) await button(page, "Undo paint terrain · Blockout").click();
    await button(page, "Save blockout").click();
    await expect(page.getByRole("alert")).toContainText("Another writer saved");
    await button(page, "Review blockout conflict").click();
    await expect(dialog.getByRole("status")).toContainText(
      undo ? "4 of 4 disputed tiles left" : "1 saved only",
    );
    expect(await snapshot(page)).toEqual(committed);
    if (undo) {
      const water = dialog.getByRole("radio", { name: "Draft · Water" });
      await expect(water).toHaveCount(4);
      for (const input of await water.all()) await input.click();
      await button(page, "Save resolution").click();
      await expect(dialog).toHaveCount(0);
      expect((await snapshot(page)).project).toEqual(before.project);
      await button(page, "Undo resolve cells · Blockout").click();
      await save(page);
      expect((await snapshot(page)).project).toEqual(committed.project);
    }
  });

for (const undo of [false, true])
  test(`a superseded Blockout submission can be reviewed after a lost reply ${undo ? "with Undo" : "with paint"} @platform-parity`, async ({
    page,
    workspace,
  }) => {
    await openWorld(page, workspace);
    await button(page, "Open scene").click();
    await paint(page, 4, 7);
    const endpoint = new URL("./api/project/scenes/willow-bank/blockout", projectURL(page)).href;
    await page.route(
      endpoint,
      async (route) => {
        await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    await button(page, "Save blockout").click();
    await expect(page.getByText("Save outcome unconfirmed")).toBeVisible();
    const current = await snapshot(page);
    const blockout = {
      profile: "top-down",
      terrain: [{ kind: "water", x: 4, y: 1, width: 5, height: 1 }],
    };
    await expect(
      await page.request.put(endpoint, { data: { baseRevision: current.revision, blockout } }),
    ).toBeOK();
    const saved = await snapshot(page);
    if (undo) await button(page, "Undo paint terrain · Blockout").click();
    await button(page, "Save blockout").click();
    await expect(button(page, "Review blockout conflict")).toBeEnabled();
    await button(page, "Save blockout").click();
    await button(page, "Review blockout conflict").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("status")).toContainText(
      undo ? "5 saved only" : "4 of 4 disputed tiles left",
    );
    expect(await snapshot(page)).toEqual(saved);
    for (const option of await dialog.getByRole("radio", { name: "Draft · Solid ground" }).all())
      await option.click();
    await button(page, "Save resolution").click();
    await expect(dialog).toHaveCount(0);
    if (!undo) {
      await button(page, "Undo resolve cells · Blockout").click();
      await save(page);
    }
    await expect(sceneSaveState(page)).toHaveText("Saved");
    expect((await snapshot(page)).project).toEqual(saved.project);
  });

for (const scenario of [
  "independent erasure",
  "partial Undo",
  "disputed erasure",
  "independent local paint",
])
  test(`recovers only reviewed cells after lost resolution and ${scenario} @platform-parity`, async ({
    page,
    context,
    workspace,
  }) => {
    const partial = scenario === "partial Undo";
    const local = scenario === "independent local paint";
    await contest(
      page,
      context,
      workspace,
      partial
        ? [
            [4, 5],
            [6, 7],
          ]
        : local
          ? [[3, 7]]
          : [[4, 7]],
    );
    const dialog = page.getByRole("dialog");
    const inputs = dialog.getByRole("radio", { name: "Draft · Solid ground" });
    await expect(inputs).toHaveCount(4);
    for (const input of await inputs.all()) await input.click();
    await page.route(
      "**/scenes/willow-bank/blockout-resolution",
      async (route) => {
        await expect(await route.fetch()).toBeOK();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    await button(page, "Save resolution").click();
    await expect(dialog.getByRole("alert")).toContainText("check the saved revision");
    await button(page, "Defer").click();
    await button(page, "Undo paint terrain · Blockout").click();
    if (!partial && !local) {
      const current = await snapshot(page);
      const endpoint = new URL("./api/project/scenes/willow-bank/blockout", projectURL(page)).href;
      const terrain = [
        {
          kind: "blocked",
          x: 4,
          y: 1,
          width: scenario === "independent erasure" ? 4 : 3,
          height: 1,
        },
      ];
      await expect(
        await page.request.put(endpoint, {
          data: { baseRevision: current.revision, blockout: { profile: "top-down", terrain } },
        }),
      ).toBeOK();
    }
    const latest = await snapshot(page);
    await button(page, "Save blockout").click();
    await button(page, "Review blockout conflict").click();
    const status = dialog.getByRole("status");
    if (local || scenario === "disputed erasure") {
      await expect(status).toContainText("Compare only");
      await expect(status).toContainText(local ? "independent paint" : "unconfirmed cells");
      await expect(button(page, "Save resolution")).toHaveCount(0);
      const pending = page.waitForEvent("download");
      await button(dialog, "Download draft").click();
      const copy = JSON.parse(await readFile(await (await pending).path(), "utf8"));
      expect(copy.interruptedResolution.resolution.choices).toHaveLength(4);
      expect(copy.blockout.terrain).toEqual([]);
      expect(await snapshot(page)).toEqual(latest);
      return;
    }
    await expect(status).toContainText(
      partial ? "2 of 2 disputed tiles left" : "4 of 4 disputed tiles left",
    );
    const options = dialog.getByRole("radio", {
      name: partial ? "Draft · Water" : "Saved · Solid ground",
    });
    await expect(options).toHaveCount(partial ? 2 : 4);
    for (const option of await options.all()) await option.click();
    await button(page, "Save resolution").click();
    await expect(dialog).toHaveCount(0);
    const expected = structuredClone(latest.project);
    if (partial)
      expected.scenes[0].blockout.terrain = [
        { kind: "blocked", x: 4, y: 1, width: 2, height: 1 },
        { kind: "water", x: 6, y: 1, width: 3, height: 1 },
      ];
    expect((await snapshot(page)).project).toEqual(expected);
    if (partial) {
      await button(page, "Undo resolve cells · Blockout").click();
      await save(page);
      expect((await snapshot(page)).project).toEqual(latest.project);
    }
  });

for (const outcome of ["fenced", "fenced after partial Undo", "resolution won"])
  test(`fresh comparison keeps independent paint after delayed resolution · ${outcome} @platform-parity`, async ({
    page,
    context,
    workspace,
  }) => {
    const partial = outcome === "fenced after partial Undo";
    const won = outcome === "resolution won";
    await contest(
      page,
      context,
      workspace,
      partial
        ? [
            [3, 5],
            [6, 7],
          ]
        : [[3, 7]],
    );
    const before = await snapshot(page);
    const dialog = page.getByRole("dialog");
    const route = new URL("./api/project/scenes/willow-bank/blockout-resolution", projectURL(page))
      .href;
    const inputs = dialog.getByRole("radio", { name: "Draft · Solid ground" });
    await expect(inputs).toHaveCount(4);
    for (const input of await inputs.all()) await input.click();
    let delayed;
    await page.route(
      route,
      async (request) => {
        delayed = request.request().postDataJSON();
        await request.abort("connectionreset");
      },
      { times: 1 },
    );
    await button(page, "Save resolution").click();
    await expect(dialog.getByRole("alert")).toContainText("check the saved revision");
    await button(page, "Defer").click();
    if (partial) await button(page, "Undo paint terrain · Blockout").click();
    if (won)
      await page.route(
        "**/scenes/willow-bank/blockout",
        async (request) => {
          await expect(await page.request.put(route, { data: delayed })).toBeOK();
          await request.continue();
        },
        { times: 1 },
      );
    await button(page, "Save blockout").click();
    await button(page, "Review blockout conflict").click();
    const status = dialog.getByRole("status");
    if (won) {
      await expect(status).toContainText("5 matching");
      await expect(status).toContainText("0 draft only");
      const download = page.waitForEvent("download");
      await button(dialog, "Download draft").click();
      const copy = JSON.parse(await readFile(await (await download).path(), "utf8"));
      expect(copy.interruptedResolution.resolution.choices).toEqual(delayed.choices);
      return;
    }
    const fenced = await snapshot(page);
    expect(fenced.revision).not.toBe(before.revision);
    expect(fenced.project).toEqual(before.project);
    expect((await page.request.put(route, { data: delayed })).status()).toBe(409);
    await expect(status).toContainText("1 draft only");
    await expect(status).toContainText(
      partial ? "2 of 2 disputed tiles left" : "4 of 4 disputed tiles left",
    );
    const pending = page.waitForEvent("download");
    await button(dialog, "Download draft").click();
    const copy = JSON.parse(await readFile(await (await pending).path(), "utf8"));
    expect(copy.interruptedResolution).toBeUndefined();
    await button(page, "Defer").click();
    await button(page, "Review blockout conflict").click();
    await expect(status).toContainText("1 draft only");
    expect(copy.blockout.terrain).toEqual([
      { kind: "blocked", x: 3, y: 1, width: partial ? 3 : 5, height: 1 },
    ]);
    for (const input of await dialog.getByRole("radio", { name: "Saved · Water" }).all())
      await input.click();
    await button(page, "Save resolution").click();
    await expect(dialog).toHaveCount(0);
    const expected = structuredClone(before.project);
    expected.scenes[0].blockout.terrain.unshift({
      kind: "blocked",
      x: 3,
      y: 1,
      width: 1,
      height: 1,
    });
    expect((await snapshot(page)).project).toEqual(expected);
    await button(page, "Undo resolve cells · Blockout").click();
    await save(page);
    expect((await snapshot(page)).project).toEqual(before.project);
  });
