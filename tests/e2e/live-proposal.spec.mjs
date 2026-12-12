import { controlTab, expectKeyboardFocus } from "./helpers/workbench-layout.mjs";
import { expect, openWorld, test } from "./fixtures.mjs";
import { snapshot } from "./helpers/project.mjs";

// Supply the desktop transport only. Serve the production workbench and project
// reads from the disposable loopback editor. Packaged tests use the actual host.
test("only the painted Live proposal is reviewable @platform-parity", async ({
  page,
  workspace,
  browserName,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorld(page, workspace);
  const { revision } = await snapshot(page);
  const origin = "http://wails.localhost";
  const stage = (id, kind) => ({
    id,
    revision,
    kind: "Blockout",
    candidate: {
      sceneId: "willow-bank",
      blockout: {
        profile: "top-down",
        elements: [],
        terrain: [{ kind, x: 4, y: 1, width: 4, height: 1 }],
      },
    },
  });
  let proposal = stage("first", "water");
  let version = "1";
  const requests = [];
  await page.route(origin + "/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/desktop/live") {
      return url.searchParams.get("version") === version
        ? route.fulfill({ status: 204 })
        : route.fulfill({
            json: {
              version,
              openId: "",
              project: {
                proposal,
                change: version,
                lastDecision: proposal
                  ? undefined
                  : { proposalId: "second", decision: "dismiss", revision },
              },
            },
          });
    }
    if (url.pathname.startsWith("/desktop/live/")) {
      requests.push(url.pathname);
      if (url.pathname.endsWith("/dismiss")) {
        proposal = undefined;
        version = "3";
      }
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === "/wails/runtime.js")
      return route.fulfill({
        contentType: "text/javascript",
        body: "export const Events={On:()=>()=>{}};",
      });
    const response = await workspace.request.get(workspace.origin + url.pathname + url.search);
    await route.fulfill({ response });
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(page.url().replace(workspace.origin, origin));
  const painted = (id) => page.locator('canvas[data-live-proposal="' + id + '"]');
  await expect(painted("first")).toBeVisible();
  await expect.poll(() => requests.some((r) => r.endsWith("/first/seen"))).toBe(true);

  const status = page.getByRole("status", { name: "Scene save state" });
  await expect(status).toContainText("Saved");
  const review = page.getByRole("region", { name: "Agent proposal" });
  await expect(review).toContainText("Willow Bank");
  const accept = review.getByRole("button", { name: "Accept proposal" });
  await expect(accept).toBeEnabled();
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1280, 800],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(accept).toBeInViewport({ ratio: 1 });
    await expect(review).toBeInViewport({ ratio: 1 });
    await expect(painted("first")).toHaveCSS("image-rendering", "pixelated");
  }
  if (process.env.CQ_CAPTURE) await page.screenshot({ path: process.env.CQ_CAPTURE });
  await painted("first").press("Control+s");
  await expect(review).toContainText("Save");
  await review.getByRole("button", { name: "Compare" }).click();
  await expect(accept).toBeDisabled();
  await expect(painted("first")).toHaveCount(0);
  proposal = stage("second", "blocked");
  version = "2";
  await expect(painted("second")).toBeVisible();
  await expect.poll(() => requests.some((r) => r.endsWith("/second/seen"))).toBe(true);
  await expect(accept).toBeEnabled();
  const dismiss = review.getByRole("button", { name: "Dismiss" });
  await accept.focus();
  await page.keyboard.press("Shift+" + controlTab(browserName));
  await expectKeyboardFocus(dismiss);
  await page.keyboard.press("Escape");
  await expect(review).toHaveCount(0);
  expect(requests.filter((r) => !r.endsWith("/seen"))).toEqual([
    "/desktop/live/threadvale/second/dismiss",
  ]);
  await expect(page.getByLabel("World map canvas")).toBeVisible();
  expect(errors).toEqual([]);
});
