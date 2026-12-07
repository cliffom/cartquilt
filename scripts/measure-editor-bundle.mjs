import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const showModules = args.includes("--modules");
const dist = resolve(args.find((arg) => arg !== "--modules") ?? "web/dist");

async function measure(directory) {
  const files = await readdir(directory, { withFileTypes: true });
  const rows = await Promise.all(
    files.map(async (file) => {
      const path = join(directory, file.name);
      if (file.isDirectory()) return measure(path);
      const contents = await readFile(path);
      return { file: relative(dist, path), raw: contents.length, gzip: gzipSync(contents).length };
    }),
  );
  return rows.flat();
}

const rows = await measure(dist);
rows.sort((a, b) => b.raw - a.raw || a.file.localeCompare(b.file));
console.log("Per-file sizes in bytes");
console.table(rows);
const totals = rows.reduce(
  (total, row) => ({ raw: total.raw + row.raw, gzip: total.gzip + row.gzip }),
  { raw: 0, gzip: 0 },
);
console.log(`${rows.length} files: ${totals.raw} raw bytes, ${totals.gzip} gzip bytes (sum)`);

if (showModules) {
  const { build } = await import("vite");
  await build({
    root: "web",
    configFile: "web/vite.config.mjs",
    logLevel: "silent",
    build: { write: false },
    plugins: [
      {
        name: "editor-bundle-composition",
        generateBundle(_options, bundle) {
          for (const chunk of Object.values(bundle)) {
            if (chunk.type !== "chunk") continue;
            console.log(`\n${chunk.fileName}`);
            console.log("Static imports:", chunk.imports.join(", ") || "(none)");
            console.log("Dynamic imports:", chunk.dynamicImports.join(", ") || "(none)");
            const modules = Object.entries(chunk.modules)
              .map(([id, module]) => ({
                module: id.startsWith("\0") ? id.slice(1) : relative(process.cwd(), id),
                renderedLength: module.renderedLength,
              }))
              .sort((a, b) => b.renderedLength - a.renderedLength);
            console.log(
              `Top rendered modules (${modules.length} total, before final minification)`,
            );
            console.table(modules.slice(0, 12));
          }
        },
      },
    ],
  });
}
