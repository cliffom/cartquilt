# Rendering performance

[Milestone 15](https://github.com/cliffom/cartquilt/milestone/15) covers Play, World, the Scene canvas and Browse Tiles. [Terrain matching and preview transport](terrain-preview-benchmark.md) and [startup and first Play](editor-bundles.md#cold-launch-project-open-and-first-play) have separate benchmarks. [Dense-project memory](dense-project-memory.md) measures what the desktop app allocates when World loads imported tile images, separately from frame pacing.

## Play and World

[Lockkeeper’s Crossing](../tests/fixtures/lockkeepers-crossing/project.json) supplies the starting scene, ID and spawn from the first-Play benchmark. The [performance fixture](../tests/fixtures/rendering-performance.mjs) expands it into three connected 128 × 128 rooms with 32,768 painted regions each. Three eastbound input spans total 592 ticks and cross entrances at ticks 236 and 472. Play and MCP replay the same spans on the same revision. Browser tests compare the final room, tick count, arrival and player position and check layer order, hidden layers, nearest-neighbor artwork, Blockout only and keyboard focus.

Play draws dense tile layers into a native-resolution canvas padded by four tiles around the camera. The room and camera can move without replacing the artwork canvas. The canvas repaints when the camera crosses its padding, the room changes or a tile image finishes loading. A bounded, low-priority preload warms tiles near destination entrances and the current camera ahead of scrolling or crossing an exit. Backdrops, blockout, sprites and markers retain their drawing order. Small previews keep their existing DOM renderer. [Play frame pacing #216](https://github.com/cliffom/cartquilt/issues/216)

World uses the same compositor for dense thumbnails. It mounts artwork near the viewport and releases it on departure. The room-sized thumbnail keeps a 1,024 × 1,024 pixel allocation cap and samples larger rooms into that space. Cards, connection overlays, selection and focus stay interactive at every position. [World map #217](https://github.com/cliffom/cartquilt/issues/217)

## Scene and Browse Tiles

The Scene canvas uses a spatial index for dense tile layers. Large regions live in a separate list so a scene-sized fill occupies one index entry. The index follows the tile array’s lifetime, which lets unchanged layers retain their index across edits and allows redo to reuse it. The viewport bypasses the index when the entire scene is visible. Cursor and selection paint on their own pass, so moving the pointer can leave the artwork and terrain intact. Local stroke, erase and collision previews continue to draw during input. [Scene redraw #218](https://github.com/cliffom/cartquilt/issues/218)

Browse Tiles mounts a window of rows and columns for sheets above 1,024 entries. The original sheet and grid retain their dimensions, even when most buttons are outside the scroll viewport. The current roving Tab stop stays mounted. Arrow keys, Home, End and search Enter can move focus into an unmounted row or column. [Large sheets #219](https://github.com/cliffom/cartquilt/issues/219)

## Reproduce

Build a release binary from the comparison revision and retain it at an absolute path. Run the commands below from the milestone checkout. Both builds use an ordinary project open and the production frontend.

```sh
npm run build
go build -tags release -o .local/cartquilt-e2e.exe ./cmd/cartquilt
CARTQUILT_TEST_BINARY=/absolute/path/to/baseline CARTQUILT_RENDER_BENCHMARK=baseline \
  npx playwright test --config tests/playwright.config.mjs --browser chromium --workers=1 --repeat-each=3 tests/e2e/rendering-performance.spec.mjs
CARTQUILT_RENDER_BENCHMARK=after \
  npx playwright test --config tests/playwright.config.mjs --browser chromium --workers=1 --repeat-each=3 tests/e2e/rendering-performance.spec.mjs
```

Repeat with `--browser webkit`. The Play test captures inputs using a controlled clock, then restores the native browser scheduler for timing. It records callback intervals in a 1200 × 800 CSS-pixel viewport at device scale 1 and includes the first two intervals around each room change in the transition sample. Missed intervals are estimated on a 60 Hz reference. The renderer’s frame intervals are measured separately from the simulator’s fixed ticks. The packaged desktop scenario runs the same replay in WKWebView and WebView2 and emits a JSON timing summary in the platform job logs. Baseline runs report a partial sample if the renderer trips the existing frame-gap pause. Frame measurements cover browser scheduling and compositing. Display scan-out is outside the measurement.

World generates eight dense 64 × 64 rooms and separately measures the World heading and the first visible artwork from the project-open request, then samples keyboard pan, zoom buttons and a card drag. Scene opens the first room, zooms, pans, moves the pointer and paints a stroke, and measures pointer-event-to-next-frame time. Browse Tiles imports a 64 × 64 sheet of 8 px tiles and measures opening, search and focus, scrolling and arrow-key navigation. These interaction timings include Playwright overhead where they measure end-to-end completion. There are no latency assertions on hosted CI runners.

## Local measurements

Release comparison against `3063548` on Apple M4 Max, macOS 27.2.1, with Chromium 156.0.8078.4 and Playwright WebKit 27.2. Values below come from matching before-and-after scenarios. Paused WebKit baseline values cover only the route up to the first arrival.

| Play metric | Chromium baseline → updated | WebKit baseline → updated |
| --- | ---: | ---: |
| Steady median frame interval | 33.3 → 16.7 ms | 55 → 17 ms |
| Steady p95 | 33.4 → 16.7 ms | 63 → 26 ms |
| Steady p99 | 50.0 → 16.8 ms | 125 → 28 ms |
| Worst steady interval | 100.0 → 16.8 ms | 125 → 30 ms |
| Worst transition interval | 200.0 → 16.7 ms | 4,792 → 28 ms |
| Estimated missed steady intervals | 217 → 0 | 156 → 43 |
| Estimated missed transition intervals | 22 → 0 | 289 → 1 |
| Simulation ticks completed | 592 → 592 | 236 → 592 |
| DOM descendants in a room preview | 32,780 → 10 | 32,780 → 10 |

Three additional Chromium baseline runs measured a median steady p95 of 66.7 ms and a median longest transition of 200 ms. Three corresponding optimized runs measured steady p95 of 16.7 ms, a longest transition of 16.7 ms, and zero missed intervals. Both optimized browser engines reached Lock chamber 2 at (136, 64), matching MCP replay.

| World and Scene metric (Chromium, 64 × 64) | Baseline | Updated |
| --- | ---: | ---: |
| World heading ready | 1,307 ms | 392 ms |
| First visible artwork ready | 1,604 ms | 409 ms |
| World map DOM descendants at open | 65,646 | 94 |
| World gestures p95 frame interval | 50.0 ms | 16.8 ms |
| Scene gestures p95 frame interval | 33.3 ms | 16.7 ms |
| Scene input-to-next-frame p99 | 37.3 ms | 10.0 ms |

The baseline timed out during card drag with eight 96 × 96 rooms. The 64 × 64 run completed on both builds. The World artwork-ready check includes a decoded image and two frame callbacks for the DOM path and waits for a nontransparent canvas pixel on the updated path. Scene input timing measures the next browser frame callback, before display scan-out.

| Browse Tiles metric (4,096 source tiles) | Chromium baseline → updated | WebKit baseline → updated |
| --- | ---: | ---: |
| Open and select the large source | 346 → 337 ms | 332 → 287 ms |
| Search and focus the first match | 297 → 113 ms | 269 → 109 ms |
| ArrowDown and End navigation | 274 → 97 ms | 283 → 95 ms |
| Scroll from the last row back to the start | 100 → 52 ms | 113 → 194 ms |
| Mounted controls at 8× after keyboard navigation | 4,096 → 135 | 4,096 → 135 |

Browse actions include Playwright and locator wait time. The single WebKit scroll sample was slower after the change, while search and keyboard navigation became faster. At Fit, much more of the sheet is visible and the window mounts more controls.

In a warm Chromium run of the four-tile starter source, both builds mounted four controls. Reopen and select took 198 → 114 ms, search and focus took 72 → 74 ms, and Home followed by ArrowRight took 58 → 58 ms.
