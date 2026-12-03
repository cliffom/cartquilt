import { defineConfig, normalizePath } from "vite";

const servicePort = process.env.CARTQUILT_SERVICE_PORT ?? "4173";
const service = `http://127.0.0.1:${servicePort}`;

export default defineConfig({
  plugins: [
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
    port: 5173,
    strictPort: true,
    proxy: {
      "^/(?:projects/[^/]+/)?(?:api|assets)(?:/|$)": {
        target: service,
        // Preserve the browser's Host and Origin for the Go service's local request checks.
        changeOrigin: false,
      },
    },
  },
});
