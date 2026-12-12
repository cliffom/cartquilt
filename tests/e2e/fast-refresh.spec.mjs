import { historyButton } from "./helpers/history.mjs";
import { chooseEditingMode } from "./helpers/scene-controls.mjs";
import { join, resolve } from "node:path";
import { createServer, normalizePath } from "vite";
import { expect, openWorld, test } from "./fixtures.mjs";

test("refreshing WorldWorkbench preserves the active Scene document and undo history", async ({
  page,
  workspace,
}) => {
  const modulePath = normalizePath(resolve("web/src/workbench/world.tsx"));
  let refresh = false;
  const vite = await createServer({
    root: "web",
    configFile: "web/vite.config.mjs",
    cacheDir: join(workspace.folder, "vite-cache"),
    server: {
      port: 0,
      proxy: { "^/(?:projects/[^/]+/)?(?:api|assets)(?:/|$)": { target: workspace.origin } },
    },
    plugins: [
      {
        // Make a presentation edit in memory, so parallel runs never write to the checkout.
        name: "test-workbench-refresh",
        enforce: "pre",
        transform(source, id) {
          if (refresh && id === modulePath)
            return source.replace(
              "className={`workbench editor-theme",
              'data-refreshed="" className={`workbench editor-theme',
            );
        },
      },
    ],
  });
  try {
    await vite.listen();
    await openWorld(page, { ...workspace, origin: vite.resolvedUrls.local[0].replace(/\/$/, "") });
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Open scene").click();
    await chooseEditingMode(page, "Artwork");
    await button("Add artwork layer").click();
    const save = button("Save artwork");
    await expect(save).toBeEnabled();
    const url = page.url();
    let snapshotReads = 0;
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.endsWith("/api/project")) snapshotReads++;
    });
    refresh = true;
    vite.watcher.emit("change", modulePath);
    await expect(page.locator(".workbench[data-refreshed]")).toBeVisible();
    await expect(page).toHaveURL(url);
    await expect(button("Select layer Artwork")).toHaveAttribute("aria-pressed", "true");
    await expect(save).toBeEnabled();
    await historyButton(page, "Undo").click();
    await expect(save).toBeDisabled();
    expect(snapshotReads).toBe(0);
  } finally {
    await vite.close();
  }
});
