import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, openWorld, test } from "./fixtures.mjs";
import { withMCP } from "./helpers/mcp.mjs";
import { stroke } from "./helpers/canvas.mjs";
import { snapshot, reopenWorld, projectURL } from "./helpers/project.mjs";
import { sceneSaveState } from "./helpers/scene-controls.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const paint = async (page, x, end, y = 1) => {
  await stroke(page, x, y, end, y);
  await page.mouse.up();
};
async function save(page) {
  await button(page, "Save blockout").click();
  await expect(sceneSaveState(page)).toHaveText("Saved");
}

async function contest(page, context, workspace) {
  await openWorld(page, workspace, ({ scenes: [room] }) => {
    room.actors.push({ ...room.actors[0], id: "courier-b", x: 92 });
    room.tileLayers = ["base", "overlay"].map((id) => ({ id, name: id, tiles: [] }));
  });
  const writer = await context.newPage();
  await writer.goto(page.url());
  for (const tab of [page, writer]) await button(tab, "Open scene").click();
  await paint(page, 4, 7);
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
