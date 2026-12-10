import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test as base } from "@playwright/test";

const root = fileURLToPath(new URL("../../", import.meta.url));
const binary = process.env.CARTQUILT_TEST_BINARY ?? join(root, ".local", "cartquilt-e2e.exe");

export const test = base.extend({
  standalone: [false, { option: true }],
  workspace: async ({ request, standalone }, use) => {
    const folder = await mkdtemp(join(tmpdir(), "cartquilt-e2e-"));
    let executable = binary;
    let cwd = root;
    const args = ["-port", "0", "-project", ""];
    if (standalone) {
      cwd = join(folder, "bin");
      await mkdir(cwd);
      executable = join(cwd, "cartquilt.exe");
      await cp(binary, executable);
      args.push("-starter", join(folder, "Threadvale"));
    }
    const child = spawn(executable, args, {
      cwd,
      env: standalone ? { ...process.env, PATH: cwd } : process.env,
      stdio: ["ignore", "ignore", "pipe"],
    });
    const closed = new Promise((resolve) => child.once("close", resolve));
    let logs = "";
    try {
      const origin = await new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("exit", (code, signal) => {
          reject(Error(`Cartquilt exited (${code ?? signal}).\n${logs}`));
        });
        child.stderr.on("data", (chunk) => {
          logs += chunk;
          const address = logs.match(/Cartquilt at (http:\/\/127\.0\.0\.1:\d+)\r?\n/);
          if (address) resolve(address[1]);
        });
      });
      await use({ origin, folder, request, executable });
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await closed;
      await rm(folder, { recursive: true, force: true });
    }
  },
});

export async function openWorld(
  page,
  workspace,
  prepareProject,
  fixture = "threadvale",
  openTimeout = 5000,
) {
  const source = fixture === "threadvale" ? "internal/project" : "tests/fixtures";
  const path = join(workspace.folder, fixture);
  await cp(join(root, source, fixture), path, { recursive: true });
  if (prepareProject) {
    const manifest = join(path, "project.json");
    const project = JSON.parse(await readFile(manifest, "utf8"));
    prepareProject(project);
    await writeFile(manifest, JSON.stringify(project));
  }
  await page.goto(`${workspace.origin}/`);
  await page.getByRole("button", { name: "Open Project…", exact: true }).click();
  await page.getByLabel("Project folder or JSON file").fill(path);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  await expect(page.getByRole("heading", { name: "World map", exact: true })).toBeVisible({
    timeout: openTimeout,
  });
}

export { expect };
