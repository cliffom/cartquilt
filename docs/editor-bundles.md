# Production editor bundles

The release embeds `web/dist` in both the Go editor and the Wails desktop app. The MCP JavaScript runtime is built separately. This review covers [issue #168](https://github.com/cliffom/cartquilt/issues/168).

## Repeat the measurement

1. In each checkout, record `git rev-parse HEAD`, `node --version`, and the browser and platform versions. From the repository root, run `npm ci` and `npm run build:release`. Use the same toolchain for both builds.
2. Run `node scripts/measure-editor-bundle.mjs --modules`. The report lists exact file sizes and sums each file's Node gzip size independently. Module lengths estimate composition before final minification. Use the sizes of the emitted files for savings. For a baseline that predates the script, run it by absolute path from the baseline checkout to inspect that checkout's graph and files.
3. Run `./cartquilt -port 0 -project ''` and open the printed loopback URL in a fresh Chromium context with the Network log open. Record requests through an idle launcher. Keep the log across navigation, open a disposable copy of `internal/project/threadvale`, open a scene, switch to Artwork, and launch Play Scene. Compare request paths and look for a new request or waterfall before a common action becomes usable. Use the same viewport, fixture, and browser for both builds. Keep the first navigation cold and keep normal caching for subsequent actions.
4. Run `npm run check` and the relevant release-backed Playwright scenarios. On macOS run `npm run build:desktop` and `node tests/desktop-live.mjs`. For changes to chunking or desktop bindings, check Wails runtime resolution in the packaged app as well as any action that uses the lazy binding. Use the Windows workflow for WebView2 coverage.

## Review guidelines

- Measure startup JavaScript and CSS, new deferred requests, and total embedded bytes when changing dependencies, imports, or assets. Prefer removing unused work on the startup path before introducing a new loading boundary.
- Keep shared controls on native HTML and CSS where they cover the required behavior. For a proposed dependency, show which interaction it serves, compare the production bundle, and exercise keyboard focus, disabled states, and visible rendering across hosts.
- Put web-served assets in `web/static` only when the frontend needs them. Vite copies that whole directory into the embedded release. Keep desktop packaging artwork and branding sources in `web/branding`. Retain supported font coverage and its license.
- Split an optional workflow only after measuring both its cold first use and the startup savings. Inspect static imports and preload behavior, and check native bindings in the packaged app. Keep the Wails runtime external to the browser bundle.

PR CI prints the size report from the existing production build. Use that report to spot growth and compare it against the base when reviewing a bundle-affecting change. Keep it informational while we establish a budget by workflow. Vite's per-chunk warning alone cannot distinguish cold startup cost from deferred or embedded assets.

## Baseline and result

Baseline commit `aa01d212b3366c4334ed1cd6bd2f229d493e888b`. Measured on macOS arm64 with Node 24.22.1, Vite 8.4.0, and Playwright Chromium 156.0.8078.4 at 1200 × 800. Sizes are bytes. Gzip values are a compression comparison. The network trace identifies requests independently.

| Asset | Before raw | Before gzip | After raw | After gzip |
| --- | ---: | ---: | ---: | ---: |
| Startup JavaScript | 550,122 | 170,727 | 527,999 | 163,426 |
| Startup CSS | 78,754 | 16,048 | 78,754 | 16,048 |
| Startup Inter Latin font | 48,256 | 48,254 | 48,256 | 48,254 |
| Startup launcher icon | 4,291 | 4,314 | 4,291 | 4,314 |
| Inter Latin Extended, largest unrequested font | 85,068 | 85,116 | 85,068 | 85,116 |
| Inter Cyrillic Extended, next largest unrequested font | 25,960 | 25,988 | 25,960 | 25,988 |
| 256 px branding image | 23,603 | 23,119 | — | — |
| 512 px desktop icon PNG source | 14,423 | 13,278 | — | — |
| 512 px branding SVG source | 2,484 | 1,028 | — | — |
| Desktop project dialog chunk | 279 | 188 | 279 | 188 |
| Desktop scene menu chunk | 196 | 173 | 196 | 173 |
| Desktop scene export chunk | 116 | 124 | 116 | 124 |
| Total `web/dist` | 900,191 | 452,585 | 837,558 | 407,859 |

Startup JavaScript fell by 22,123 raw bytes (4.0%) and 7,301 gzip bytes (4.3%). The embedded directory fell by 62,633 raw bytes (7.0%). The build still emits Vite's 500 kB chunk warning.

### Cold browser requests

The launcher requested the same six resources before and after. These were `GET /`, the hashed entry JavaScript, the hashed entry CSS, `GET /api/project`, the Inter Latin WOFF2, and `GET /cartquilt-64.png`. The JavaScript filename changed. The CSS, font, and icon stayed byte-identical.

Both project opens posted to `/api/project-open` and navigated to `/projects/threadvale/`. Each trace showed the same JavaScript, CSS, and Latin font paths for its build, the project API, the 32 px mark, and Threadvale's willow, courier, and loom art. Opening a scene and switching to Artwork requested the artwork-assets API. First Play Scene requested four starter tiles. These flows loaded no additional JavaScript or CSS after project navigation, and the change introduces no deferred loading step. Wall-clock latency was outside this measurement.

### Candidate ranking

The baseline entry had no static chunk imports and three dynamic imports for desktop bindings. All three reference the external `/wails/runtime.js`. React DOM dominated the module view at roughly 529 kB of rendered source before minification. Scene Desk (65 kB), World (54 kB), the model (45 kB), Scene Viewport (38 kB), and Scene Playtest (33 kB) were the largest first-party modules by the same measure. No duplicate React renderer or shared chunk appeared in that graph.

| Rank | Candidate | Expected savings and impact | Decision |
| --- | --- | --- | --- |
| 1 | Use native shared control primitives | Removes Headless UI and its React Aria interaction machinery from the startup chunk. The CSS already derives interaction states from native selectors. The measured savings require no new requests. | Implemented |
| 2 | Move packaging and source artwork out of the public directory | Removes 40,510 raw shipped bytes. Neither the cold launcher nor the project path requests these three files. The desktop packaging scripts still use the 512 px PNG. | Implemented |
| 3 | Split Scene Playtest | Its 33 kB rendered module and gamepad code make it a candidate for moving startup work to first Play. Shared simulation and rendering imports limit the savings. First use would need a chunk request. | Deferred pending a measured first-Play prototype |
| 4 | Reduce the font inventory | Inter ships 218,512 raw bytes across seven subsets. The cold English launcher uses only the 48,256-byte Latin font. Removing the other subsets would reduce the release at the cost of consistent rendering for supported project names and text. | Retained |
| 5 | Split launcher and project desks or replace the renderer | Desk entry separation could move substantial first-party code past project open. It would put a load on a common path, and React DOM would still be needed for both. The graph provides no evidence of duplicate renderer code to eliminate. | Deferred |
