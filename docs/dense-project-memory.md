# Dense multi-scene project memory

This is the cold-open and repeated editing follow-up to [#227](https://github.com/cliffom/cartquilt/issues/227). The earlier [artwork save investigation](artwork-save-benchmark.md) used a different workload and addressed the cost of persisting an artwork edit, not the multi-GB cold-open footprint.

## Workload and diagnosis

The original Sandbox manifest is 24,707,277 bytes and includes one imported tilesheet with 64 Cartquilt tiles. The benchmark makes a disposable copy of the whole project folder, including the content-addressed PNGs. The four-scene run does not rewrite a byte before opening it. In the smaller runs the same five scene cards, dimensions, and assets remain; the runner removes artwork and blockout only from the heavy scenes beyond the requested count.

| Scene | Dimensions (tiles) | Tile placements | Blockout regions |
| --- | ---: | ---: | ---: |
| Test | 20 × 18 | 60 | 0 |
| Benchmark | 128 × 128 | 28,673 | 1,155 |
| Benchmark Dense | 128 × 128 | 28,672 | 1,202 |
| Benchmark Wide | 192 × 96 | 32,256 | 1,341 |
| Benchmark Tall | 96 × 192 | 32,256 | 1,348 |
| Total | | 121,917 | 5,046 |

The installed 0.10.1 got to 2,985 MiB in the main process from a 51 MiB launcher (`footprint` labels both “MB”). No edits had run. `vmmap -summary` reported 2.9 GiB dirty untagged memory. A production desktop test host reproduced the spike without an MCP client. The cold live-open Go profile attributed 68% of sampled cumulative allocation and 98% of sampled in-use space to the imported artwork image route. The in-use profile describes allocations alive as of a GC cycle, including in-flight work at that checkpoint, not an indefinitely retained object graph. The same run had already allocated 4.28 GB by the runtime counter; `HeapAlloc`, sampled in-use space, and the OS footprint measure different things.

The World thumbnails expose the underlying problem by requesting visible tile images together. Each imported tile URL used to bypass the project snapshot cache: it read, decoded and validated the entire manifest, then looked up one asset and returned a small PNG. These requests ran in parallel. With the exact project a single request allocated 52.8 MB; the route had no bound tying those full parses to the number of manifest revisions instead of images. The asset catalog and legacy image routes also loaded the manifest separately. The native WebView request machinery is an ancestor of the allocation stack, not where those multi-GB allocations originate. A connected MCP `open_project` also marshals a full tool result; its separate JSON-RPC stack accounted for 26% of sampled cumulative allocations in the live-open profile, but is not needed to reproduce the spike.

The macOS process sample and VM summaries provide independent native checkpoints. An Instruments Allocations attach to the installed release did not finish initializing and did not produce a usable trace. The allocation attribution above comes from the Go profiles and route benchmark, not from interpreting untagged VM regions as Go call stacks.

The editor read-only asset routes now share the existing per-project validated snapshot with polling. The cache lock coalesces concurrent reads of a new revision. The cache checks the resolved manifest path, file identity, size, modification time, and filesystem metadata change time. The resolved path keeps artwork rooted at the manifest when a link redirects it. Metadata change time catches in-place edits that preserve modification time. Windows queries metadata by path. Two in-place writes can share a change time in the same system clock tick. Through the first cache hit in a later tick, Windows also checks the SHA-256 revision with a handle that permits replacement. Stable hits then use only metadata. If the filesystem cannot supply the cache key, the reader reloads the manifest. Blob contents are not cached by this change: the existing path restrictions and content digest checks still apply to every imported image. Loose image URLs still do not require a manifest lookup. Edits and MCP tools continue to load and validate through the normal project code; the snapshot used by asset serving never authorizes a write. No manifest, editor JSON, or MCP schema changed, and the #226 write path and draft/undo/revision checks are unchanged.

## Isolated allocation measurements

Apple M4 Max, macOS 27.2.1, Go 1.27.5. The release-tagged Go harness uses the exact Sandbox data and runs these stages serially, eight iterations per stage. Route stages use a warmed snapshot and an HTTP writer that discards response bytes (no extra response-body copy; no WebKit). `OpenReadDecodeValidate` includes reading the candidate, decoding, artwork/geometry validation, and revision hashing. `WorkspaceRegister` includes workspace and route registration; it does not traverse the scenes.

| Stage | Time, before → after | Allocated bytes/op, before → after |
| --- | ---: | ---: |
| Manifest read alone | 1.63 → 1.54 ms | 24,716,974 → 24,716,309 |
| Open, read/decode/validate | 174 → 176 ms | 81,910,826 → 81,910,145 |
| Workspace registration | 82 → 65 µs | 65,425 → 65,871 |
| Snapshot response (JSON encode) | 20.7 → 20.1 ms | 8,191,350 → 8,191,350 |
| Unchanged revision poll | 8.8 → 8.7 µs | 6,849 → 6,849 |
| Asset catalog | 171 → 0.082 ms | 52,868,191 → 51,093 |
| One imported tile image | 170 → 0.056 ms | 52,759,829 → 8,959 |

The follow-up for timestamp-preserving edits and relocated manifests measured 12,347 allocated bytes per warm imported tile request on the same fixture. The additional filesystem checks still avoid decoding the manifest for each image.

## Desktop results

Unless labeled otherwise, footprint and Go memory in this section are decimal MB, and timings are single-host observations. The cold-open comparison uses the Recent Project path without an MCP client, on baseline `57d049c` and the fixed release build. A separate check of the normal signed bundles (without the test tag) using the full live MCP open measured 2,985 → 211 MiB in the main process after open. Launcher footprint for those bundles was 51 → 44 MiB.

| Exact Sandbox checkpoint | Before | After |
| --- | ---: | ---: |
| Main / combined launcher | 49 / 382 MB | 50 / 386 MB |
| World scene list ready | 624 ms | 593 ms |
| Peak main / combined during open | 3,303 / 3,788 MB | 144 / 664 MB |
| Main / combined after 8 seconds on World | 3,302 / 3,421 MB | 110 / 243 MB |
| Go heap allocated at that instant | 2,334 MB | 55 MB |
| Idle Go heap not returned to the OS at that instant | 913 MB | 11 MB |
| Cumulative Go allocation through that checkpoint | 3,667 MB | 290 MB |

The baseline finished and verified four saves, then timed out with the UI still reporting Saving on the fifth attempt. The app remained alive; a native process sample and `vmmap` were collected before terminating the test host. This is not evidence of a crash or that the bulk restore timeout in #225 has the same cause. Among the four completed cycles, peak main/combined during Save was 4,624/5,337 MB before vs. 187/873 MB after. Baseline main footprint at the 1.5-second Test checkpoints was 3,275–4,621 MB, vs. 155–186 MB across the fixed run. The median for the first four completed saves was 561 → 571 ms. Median Go allocation from one Test checkpoint to the next, including navigation and save, dropped from 3,697 MB (three intervals) to 270 MB (19 intervals).

The fixed build completed all 20 cycles, including a read-back verification of every saved tile. During Save the main process peaked at 210 MB across that run; after each 1.5-second Test checkpoint it was 155–186 MB, and after a further 10 seconds it was 171 MB (375 MB combined). The end profile samples about 39 MB in use, while `HeapAlloc` was 59 MB; 42 MB of idle Go heap had not been returned to the OS. The runtime had allocated 5.65 GB cumulatively by then. That is not a 5.65 GB footprint. The final cumulative profile was dominated by the unchanged restore and response paths (`RestoreArtwork` 46%, `writeSceneResult` 23%), not by loading tile images.

The settled World and final Test checkpoints met the 400 MB target in this run; brief Test checkpoints and active dense scenes did not always fit within it. The highest sampled combined footprint during Save was 1,235 MB, dominated by WebKit helpers; the active-scene footprint was already above 600 MB in many cycles before Save. UI-observed save latency was 556–3,836 ms (median 1,534 ms, first four median 571 ms). The browser suite overlapped part of that run, but slower later cycles also occurred with an idle MCP client and no browser suite running. These are end-to-end observations, not a measurement of the write transaction alone or proof of a save-speed improvement. The 500 ms latency target was not met. Saves still submit the complete edited artwork stack, validate a candidate manifest, and apply a full project response in the WebView. Reducing these costs or the WebKit active footprint is separate from removing the native cold-open amplification.

### Scene count and MCP

Recent Project open with no MCP client and the same 64 imported tiles throughout. Peaks measure the main process during the open interval. Values vary with the overlap between requests and Go collection; the cumulative counter is a more stable indicator of scaling than one footprint sample.

| Populated heavy scenes | World ready, before → after | Main peak, before → after | Cumulative Go allocation, before → after |
| ---: | ---: | ---: | ---: |
| 1 | 242 → 185 ms | 667 → 72 MB | 886 → 85 MB |
| 2 | 372 → 297 ms | 1,293 → 90 MB | 1,765 → 141 MB |
| 3 | 483 → 430 ms | 2,261 → 114 MB | 2,706 → 205 MB |
| 4 | 624 → 593 ms | 3,303 → 144 MB | 3,667 → 290 MB |

With an idle live MCP client connected but using the same Recent Project path, four-scene cumulative allocation was 3,666 → 291 MB (vs. 3,667 → 290 MB disconnected). Main/combined after eight seconds was 2,614/2,735 → 133/267 MB. The sampled in-use heap was roughly 1,244 → 42 MB. The cold-start amplification does not require an MCP client. A separate, deliberately different fixed run that issued the full live `open_project` tool call instead took 829 ms to World ready, allocated 842 MB cumulatively, and settled at 263/396 MB after eight seconds. The tool returns a full snapshot and still has measurable serialization overhead distinct from the asset fan-out.

A second fixed 20-cycle run with the idle live client attached verified every save. It peaked at 207/853 MB main/combined during Save and finished at 181/379 MB after the extra Test idle. Its first four saves took 507–532 ms; the median across 20 was 2,308 ms. That reproduces the late-cycle latency increase without the browser suite and does not show a native multi-GB return.

## Reproduce

Use a pristine Sandbox project with the five scenes above. Do not point the runner at a folder containing additional unrelated data; it copies the whole project directory. The source is never edited. The benchmark alternates Wall and Floor at the origin of Benchmark's Ground layer. It verifies the saved tile and unchanged placement count from disk on every cycle. Each cycle visits Benchmark Dense, Wide, and Tall, zooms from 100% to 500% and back, then paints, undoes, redoes and saves in Benchmark. It returns to Test, waits 1.5 seconds between cycles, and samples again after a final 10 seconds. With zero cycles it captures the cold-open checkpoint only.

Build the before (`57d049c`) and after apps in separate checkouts; copy the current benchmark script, native probe gesture file and Go benchmark into the baseline checkout. The test host uses the production frontend, Wails/Go routes and WebView; the extra test build tag adds only the scripted gestures and memory observation.

```sh
export CARTQUILT_BENCH_MANIFEST=/absolute/path/to/Sandbox/cartquilt.json
npm run build:desktop
MACOSX_DEPLOYMENT_TARGET=13.0 go -C cmd/cartquilt/desktop build \
  -tags production,release,livereviewtest \
  -o "$PWD/.local/Cartquilt.app/Contents/MacOS/Cartquilt" .
codesign --force --sign - .local/Cartquilt.app
app="$PWD/.local/Cartquilt.app/Contents"
mkdir -p .local/sandbox-profile

CARTQUILT_BENCH_MCP=0 node scripts/benchmark-artwork-save.mjs \
  "$app/MacOS/Cartquilt" "$app/Helpers/cartquilt" 20 .local/sandbox-profile/cycles.heap

for heavy in 1 2 3 4; do
  CARTQUILT_BENCH_HEAVY="$heavy" CARTQUILT_BENCH_MCP=0 \
    node scripts/benchmark-artwork-save.mjs "$app/MacOS/Cartquilt" "$app/Helpers/cartquilt" \
    0 ".local/sandbox-profile/open-$heavy.heap"
done
# Same Recent Project path, with a live MCP client connected throughout:
CARTQUILT_BENCH_MCP=1 node scripts/benchmark-artwork-save.mjs \
  "$app/MacOS/Cartquilt" "$app/Helpers/cartquilt" 20 .local/sandbox-profile/connected.heap
# To measure the full MCP tool response as well, add CARTQUILT_BENCH_OPEN=live.

go test -tags release -run '^$' -bench BenchmarkSandboxProjectOpen -benchtime=8x ./internal/editor
pprof -top -cum -sample_index alloc_space .local/sandbox-profile/open-4.heap
pprof -top -cum -sample_index inuse_space .local/sandbox-profile/open-4.heap
```

The native sampler polls macOS physical footprint (main PID plus new WebKit auxiliary PIDs) approximately every 25 ms plus enumeration. Close unrelated WKWebView workloads first; combined numbers are estimates, not an OS attribution of each helper to this app. The launcher sample is before any project-open gesture. “World ready” means the scene list is visible; artwork requests can still be completing. The open peak includes the next eight seconds. Save time is the first observed clean Saved state after the Save gesture; it includes bridge, front-end application of the snapshot, and polling delay. Go `TotalAlloc` measures cumulative allocation, `HeapAlloc` includes objects awaiting collection, and `HeapIdle − HeapReleased` approximates idle Go heap not returned to the OS. No workload run forced a GC.

## Regression coverage

A project test verifies that concurrent reads share one decoded snapshot. The editor route tests exercise concurrent tile, catalog, legacy backdrop, and revision poll requests, reject damaged blobs, and verify atomic replacement, timestamp-preserving rewrites, and relocation through a manifest symlink. Existing editor/MCP parity tests cover dense shared save semantics, stale revisions, imported-tile rendering, navigation and undo/redo. The exact Sandbox data is local and is not included in the repository.

On this host, all nine focused Chromium tests and eight of nine focused WebKit tests passed, including dense artwork history and browser/MCP parity. The WebKit import dialog file-input Tab-focus assertion also failed on unchanged main in an isolated rerun. It was not changed as part of this work.
