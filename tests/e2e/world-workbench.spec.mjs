import { cp } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "./fixtures.mjs";

async function openWorld(page, workspace) {
  const path = join(workspace.folder, "threadvale");
  await cp(fileURLToPath(new URL("../../examples/threadvale", import.meta.url)), path, {
    recursive: true,
  });
  await page.goto(`${workspace.origin}/workbench.html?world`);
  await page.getByLabel("Project folder or JSON file").fill(path);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  await expect(page.getByRole("heading", { name: "World map", exact: true })).toBeVisible();
}
function snapshot(page) {
  return page.request.get(new URL("./api/project", page.url()).href).then((r) => r.json());
}
async function save(dialog) {
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
}

test("creates a saved project and first scene from the workbench", async ({ page, workspace }) => {
  await page.goto(`${workspace.origin}/workbench.html?world`);
  await page.getByRole("button", { name: "Create new project" }).click();
  await page.getByLabel("Project name").fill("Forest Path");
  await page.getByLabel("New project folder").fill(join(workspace.folder, "forest"));
  await page.getByRole("button", { name: "Create project", exact: true }).click();
  await page.getByRole("button", { name: "New scene" }).click();
  const dialog = page.getByRole("dialog", { name: "New scene" });
  await dialog.getByLabel("Name", { exact: true }).fill("Forest entryway");
  await save(dialog);
  await page.reload();
  await expect(
    page.getByLabel("World map canvas").getByRole("button", { name: "Forest entryway" }),
  ).toBeVisible();
});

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
  await loom.press("ArrowLeft");
  await page.getByRole("button", { name: "Zoom out" }).click();
  const transform = await map.locator(".world-plane").getAttribute("style");
  await page.getByRole("button", { name: "Open scene" }).click();
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await expect(loom).toBeFocused();
  await expect(loom).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".world-plane")).toHaveAttribute("style", transform);
  await page.getByRole("button", { name: "Move scene" }).click();
  await dialog.getByLabel("X (world)").fill("-24");
  await save(dialog);
  await page.getByRole("button", { name: "Add entrance", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("West door");
  await save(dialog);
  await willow.click();
  await page.getByRole("button", { name: "Add exit", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("To the mill");
  await save(dialog);
  const before = await snapshot(page);
  const exit = before.project.scenes.find((s) => s.id === "willow-bank").exits[0];
  await page
    .getByRole("button", { name: "Willow Bank · To the mill → Loom Yard · West door" })
    .click();
  await dialog.getByLabel("Name", { exact: true }).fill("Mill gate");
  await save(dialog);
  await page.getByRole("button", { name: "World map", exact: true }).click();
  await loom.click();
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("Mill yard");
  await save(dialog);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Willow Bank · Mill gate → Mill yard · West door" }),
  ).toBeVisible();
  const after = (await snapshot(page)).project.scenes;
  expect(after.find((s) => s.id === "loom-yard").world.x).toBe(-24);
  expect(after.find((s) => s.id === "willow-bank").exits[0]).toEqual({
    ...exit,
    name: "Mill gate",
  });
});

test("two writers moving the same actor retain the losing draft for explicit reconciliation", async ({
  page,
  context,
  workspace,
}) => {
  await openWorld(page, workspace);
  const other = await context.newPage();
  await other.goto(page.url());
  for (const p of [page, other]) {
    await p.getByRole("button", { name: "Open scene" }).click();
    await p.getByRole("button", { name: /^Courier/ }).click();
  }
  const first = page.getByRole("dialog"),
    second = other.getByRole("dialog");
  await first.getByLabel("X (pixels)").fill("24");
  await second.getByLabel("X (pixels)").fill("48");
  await save(first);
  await second.getByRole("button", { name: "Save" }).click();
  await expect(second.getByRole("alert")).toContainText("Another writer saved");
  const actorX = async () => (await snapshot(page)).project.scenes[0].actors[0].x;
  expect(await actorX()).toBe(24);
  await second.getByRole("button", { name: "Review latest" }).click();
  await expect(second.getByText(/x 24/)).toBeVisible();
  await expect(second.getByLabel("X (pixels)")).toHaveValue("48");
  expect(await actorX()).toBe(24);
  await save(second);
  expect(await actorX()).toBe(48);
});
