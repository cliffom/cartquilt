import { pumpHouseEntry } from "./fixtures/pump-house-entry.mjs";
// Prepare a new, independent set for one facilitator run. Never open the originals.
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { withMCP } from "./e2e/helpers/mcp.mjs";
import { pumpHouses } from "./fixtures/pump-houses.mjs";

const folder = await mkdtemp(join(tmpdir(), "cq-study-"));
const binary = resolve(
  process.argv[2] ?? (process.platform === "win32" ? "cartquilt.exe" : "cartquilt"),
);
console.log(folder);
await withMCP(binary, folder, ["-mcp"], async (call) => {
  const blank = await call("create_project", { path: join(folder, "Start"), name: "Start" });
  console.log("Start", blank.revision);
  for (const name of ["Entrance", "Paint", "Diagnose", "Deliver", "Recover"]) {
    const path = join(folder, name);
    const source =
      {
        Diagnose: "tests/fixtures/reedwater-quay",
        Entrance: "tests/fixtures/lockkeepers-crossing",
      }[name] ?? "internal/project/threadvale";
    await cp(source, path, { recursive: true });
    const manifest = join(path, "project.json");
    const project = JSON.parse(await readFile(manifest, "utf8"));
    const [room] = project.scenes;
    if (name === "Paint") {
      room.tileLayers = Array.from({ length: 12 }, (_, i) => ({
        id: `layer-${i + 1}`,
        name: `Artwork ${i + 1}`,
        tiles: [],
      }));
    }
    if (name === "Entrance") pumpHouseEntry(project);
    if (name === "Deliver") pumpHouses(project);
    if (name === "Recover") {
      room.actors.push({ ...room.actors[0], id: "courier-two", x: 104 });
      room.tileLayers = ["floor", "roof"].map((id) => ({ id, name: id, tiles: [] }));
    }
    if (name !== "Diagnose") {
      project.name = name;
      await writeFile(manifest, JSON.stringify(project));
    }
    if (name === "Paint") {
      const { revision } = await call("open_project", { path });
      await call("import_artwork", {
        path,
        baseRevision: revision,
        kind: "tiles",
        importId: "import-" + "1".repeat(32),
        pngName: "room.png",
        png: await readFile("tests/fixtures/atlas/room.png", "base64"),
      });
    }
    const { revision, project: saved } = await call("open_project", { path });
    console.log(name, revision, saved.scenes.length, "scenes");
  }
});
