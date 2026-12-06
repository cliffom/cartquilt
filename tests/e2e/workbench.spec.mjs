import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test as base } from "@playwright/test";
import { createServer } from "vite";

const test = base.extend({
  fixtureURL: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright requires a destructured fixture parameter.
    async ({}, use) => {
      const cacheDir = await mkdtemp(join(tmpdir(), "cartquilt-fixture-vite-"));
      const root = fileURLToPath(new URL("../../web/", import.meta.url));
      const server = await createServer({
        root,
        configFile: join(root, "vite.config.mjs"),
        cacheDir,
        server: { port: 0 },
      });
      try {
        await server.listen();
        await use(new URL("fixture.html", server.resolvedUrls.local[0]).href);
      } finally {
        await server.close();
        await rm(cacheDir, { recursive: true, force: true });
      }
    },
    { scope: "worker" },
  ],
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
]) {
  test(`opt-in workbench supports authoring at ${viewport.width}×${viewport.height}`, async ({
    page,
    fixtureURL,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(fixtureURL);
    await expect(page.getByText("Fixture-only · no project writes")).toBeVisible();
    const canvas = page.getByLabel("Scene canvas");
    await expect(canvas).toBeVisible();
    await page.getByRole("button", { name: "Tile stone" }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await expect(
      page
        .locator("dt")
        .filter({ hasText: /^Artwork$/ })
        .locator("+ dd")
        .filter({ hasText: /^stone$/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Undo (Ctrl+Z)" }).click();
    await expect(
      page
        .locator("dt")
        .filter({ hasText: /^Artwork$/ })
        .locator("+ dd")
        .filter({ hasText: /^empty$/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Toggle collision" }).click();
    await expect(page.getByRole("button", { name: "Toggle collision" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const splitter = page.getByRole("separator", { name: "Resize left panel" });
    const previous = Number(await splitter.getAttribute("aria-valuenow"));
    await splitter.focus();
    await page.keyboard.press("ArrowRight");
    await expect(splitter).toHaveAttribute("aria-valuenow", String(previous + 12));
    await page.getByRole("button", { name: "World", exact: true }).click();
    await expect(page.getByRole("heading", { name: "World map" })).toBeVisible();
    await page
      .locator(".world-cards")
      .getByRole("button", { name: /Sluice Walk/ })
      .click();
    await expect(canvas).toBeVisible();
    await page.getByRole("button", { name: "Assets", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Asset library" })).toBeVisible();
    await page.getByRole("button", { name: "Scene", exact: true }).click();
    const play = page.getByRole("button", { name: "Play scene" });
    const preview = page.getByRole("dialog", { name: "Playtest preview" });
    for (const action of ["Escape", "Close preview", "Back to workbench"]) {
      await play.press("Enter");
      await expect(preview).toBeVisible();
      if (action === "Escape") await page.keyboard.press("Escape");
      else await preview.getByRole("button", { name: action }).click();
      await expect(preview).toHaveCount(0);
      await expect(play).toBeFocused();
    }
    await expect(canvas).toBeVisible();
  });
}

test("geometry editing, sampling and canceled gestures preserve independent artwork", async ({
  page,
  fixtureURL,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(fixtureURL);
  const canvas = page.getByLabel("Scene canvas");
  await expect(canvas).toBeVisible();
  const field = (name) =>
    page
      .locator("dt")
      .filter({ hasText: new RegExp(`^${name}$`) })
      .locator("+ dd");
  await page.getByRole("button", { name: "Tile stone" }).click();
  await canvas.focus();
  await page.keyboard.press("Enter");
  await expect(field("Artwork")).toHaveText("stone");
  await page.getByRole("button", { name: "Geometry", exact: true }).click();
  await canvas.focus();
  await page.keyboard.press("Enter");
  await expect(field("Collision")).toHaveText("Solid");
  await expect(field("Artwork")).toHaveText("stone");
  await page.getByRole("button", { name: "Passable", exact: true }).click();
  await canvas.focus();
  await page.keyboard.press("Enter");
  await expect(field("Collision")).toHaveText("Passable");
  await page.getByRole("button", { name: "Artwork", exact: true }).click();
  await page.getByRole("button", { name: "Sample", exact: true }).click();
  await canvas.focus();
  await page.keyboard.press("Enter");
  await expect(field("Brush")).toHaveText("stone");
  await page.getByRole("button", { name: "Fit scene (F)" }).click();
  await page.getByRole("button", { name: "GBC viewport (160 × 144)" }).click();
  await expect(page.getByRole("button", { name: "GBC viewport (160 × 144)" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + 4, bounds.y + 4);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 48, bounds.y + 4);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await canvas.focus();
  await page.keyboard.press("ArrowRight");
  await expect(field("Artwork")).toHaveText("empty");
});
