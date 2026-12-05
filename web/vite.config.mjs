import react from "@vitejs/plugin-react";
import { defineConfig, normalizePath } from "vite";

const servicePort = process.env.CARTQUILT_SERVICE_PORT ?? "4173";
const service = `http://127.0.0.1:${servicePort}`;

const desktopPort = 5174;

export default defineConfig(({ mode }) => ({
  cacheDir: mode === "desktop" ? "../node_modules/.vite-desktop" : undefined,
  optimizeDeps: { rolldownOptions: { external: ["/wails/runtime.js"] } },
  plugins: [
    react(),
    mode === "desktop" && {
      name: "desktop-runtime",
      // The generated bindings import the runtime served by the native WebView.
      resolveId(id) {
        if (id === "/wails/runtime.js")
          return { id: "//localhost/wails/runtime.js", external: true };
      },
    },
    {
      name: "project-workbench-entry",
      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          request.url = request.url?.replace(
            /^\/(?:projects\/[a-z0-9-]+\/)?(?:scenes\/[^/?]+\/)?(?=\?|$)/,
            "/",
          );
          next();
        });
      },
    },
  ],
  publicDir: "static",
  build: {
    // The Go editor already uses /assets for project artwork.
    assetsDir: "bundles",
    rolldownOptions: {
      // The native WebView serves the runtime imported by lazy-loaded Wails bindings.
      external: ["/wails/runtime.js"],
      onwarn(warning, warn) {
        // The whole editor runs in the browser, including Lucide's client components.
        if (
          warning.code === "MODULE_LEVEL_DIRECTIVE" &&
          normalizePath(warning.id ?? "").includes("/node_modules/lucide-react/") &&
          warning.message.includes('directive "use client"')
        )
          return;
        warn(warning);
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: mode === "desktop" ? desktopPort : 5173,
    ws:
      mode === "desktop"
        ? { host: "127.0.0.1", protocol: "ws", clientPort: desktopPort }
        : undefined,
    strictPort: true,
    proxy:
      mode === "desktop"
        ? undefined
        : {
            "^/(?:projects/[^/]+/)?(?:api|assets)(?:/|$)": {
              target: service,
              // Preserve the browser's Host and Origin for the Go service's local request checks.
              changeOrigin: false,
            },
          },
  },
}));
