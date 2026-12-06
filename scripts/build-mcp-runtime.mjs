import { build } from "vite";

await build({
  configFile: false,
  publicDir: false,
  build: {
    target: "es2018",
    minify: false,
    emptyOutDir: false,
    outDir: "internal/mcpserver/runtimejs",
    lib: {
      entry: "web/src/mcp-runtime.ts",
      name: "CartquiltRuntime",
      formats: ["iife"],
      fileName: () => "runtime.js",
    },
  },
});
