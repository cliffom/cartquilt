# Dense artwork saves

For the original multi-scene Sandbox workload and the cold-open memory fix, see [dense multi-scene project memory](dense-project-memory.md).

## Workload

The fixture has a 128 × 128 scene with 16,384 ground, 8,192 detail and 4,096 overlay tile placements. It has 1,155 blockout regions in each heavy scene, including the 192 × 96 and 96 × 192 navigation rooms. The control scene is 20 × 18. The desktop probe zooms in the navigation rooms, paints the same ground cell with alternating tiles, undoes, redoes, saves, verifies the saved cell on disk and switches to the control room. It repeats eight times in the same process with a 1.5-second idle checkpoint each time.

The Go benchmark times the shared `RestoreArtwork` transaction. Single-cell saves submit the full layer stack and advance the revision. The shifted imported case uses 4,096 distinct asset IDs backed by one PNG and appends a replacement for the first ground cell, as the editor does. Bulk saves populate an empty artwork stack. Both the shifted and bulk cases restore the original manifest outside the benchmark timer. The browser parity test copies the pristine fixture before saving, then compares the saved state and revision through HTTP and headless MCP. It checks stale revisions separately. The desktop probe uses the production frontend, Go routes and WKWebView with only a test entry point for gestures and memory observation.

## Diagnosis

The baseline Go profiles attribute most save allocation to complete JSON values copied into `RawMessage`, rebuilding the scene array, indenting the entire manifest and decoding the saved project again for the last revision check. In the first production desktop run, `RestoreArtwork` accounted for about 65% of sampled bytes allocated from startup through eight edit cycles. Go allocated about 145 MB on the median baseline cycle from just before Save to the control-scene checkpoint. The in-use Go heap profile was much smaller than the cumulative allocation. CPU profiling also showed allocation and page reuse overhead in the Go runtime.

The write now borrows raw values while building the candidate, encodes changed artwork once and preserves unrelated raw values. It validates the resulting project and streams the final on-disk hash before renaming the temporary file. Artwork validation skips the common unchanged prefix and suffix of a layer, then matches unchanged regions by value in the remaining span. That keeps shifted records out of the asset resolver. It builds a cell lookup only if an unavailable asset needs the saved-coverage check. Legacy duplicate scene arrays still use the inherited-connection handling. The working-copy and undo/redo code remains the same.

The compact Terrain preview from #224 reduces preview traffic while painting connected Terrain. The profiles here point to the persistence transaction itself. Layer normalization and editor history do consume WebView memory, but neither accounts for the measured Go allocation stack. The final profiles show the Go heap and physical footprint are different quantities. The app retains some committed idle spans for reuse and still has a cached saved snapshot. The desktop run uses the default GC settings and does not force a collection.

## Results

Apple M4 Max, macOS 27.2.1, Go 1.27.5, baseline `ad474b2`. Go timings are the median of three 15-iteration runs with release tags. Memory units below are decimal MB unless otherwise specified.

| Go transaction | Time before → after | Allocated bytes/op before → after | Allocations/op before → after |
| --- | ---: | ---: | ---: |
| Single-cell restore | 92.0 → 53.7 ms | 114,954,166 → 42,710,523 | 86,130 → 57,374 |
| Shifted imported restore | 161.4 → 100.4 ms | 151,440,032 → 61,613,648 | 111,596 → 74,415 |
| Bulk restore | 43.9 → 31.3 ms | 55,231,813 → 34,669,644 | 28,939 → 28,863 |

At the pre-review PR revision `a641430`, the shifted imported case took 305.2 ms, allocated 66,853,643 bytes and made 148,123 allocations per save. Matching the shifted records by value reduced it to the final numbers above.

From identical pristine manifests, HTTP bulk save took 74.2 → 61.3 ms and headless MCP took 243.3 → 232.6 ms. These are medians of three end-to-end runs, including transfer and decoding.

The desktop run samples the main process and new WebKit auxiliary processes with macOS `proc_pid_rusage` approximately every 25 ms plus enumeration time. Close other WebKit workloads that may start helpers during the run. The summed footprint is an estimate across those processes. Save latency runs from the Save gesture to the first observation of a clean Saved state, with approximately 25 ms polling granularity. The allocation delta includes save, subsequent navigation to the control scene and the short idle interval. The in-use profile estimates live allocations at the last completed GC.

| Production desktop observation | Before | After |
| --- | ---: | ---: |
| First save | 158 ms | 130 ms |
| Median save | 156 ms | 129 ms |
| Median Go allocation delta per cycle | 145 MB | 64 MB |
| Go allocation from startup through last checkpoint | 1,507 MB | 869 MB |
| End-of-run sampled in-use Go heap | 29.5 MB | 17.7 MB |
| Peak main process during Save | 123 MB | 112 MB |
| Peak total footprint during Save, including first cycle | 827 MB | 726 MB |
| Peak total footprint during Save, warm cycles | 827 MB | 659 MB |
| Main process on idle control scene | 103–117 MB | 104–112 MB |
| Total footprint on idle control scene | 395–458 MB | 279–327 MB |

The control-scene and save-latency targets held after the change. The dense-scene peak remains over 600 MB, with most of the sampled footprint in WebKit helpers. The original multi-GB main-process spike did not reproduce on this fixture, so its exact cause remains unverified. The eight sampled cycles show a stable main-process footprint and a drop in total footprint on the control scene. SceneDocument still retains undoable artwork layers for the open project, and these runs only cover eight cycles. The bulk workflow exercises the same allocation-heavy path, but the reported 300-second timeout did not reproduce in the browser or MCP run. Current payloads still carry the complete layer stack and the project snapshot, so their cost scales with the input and project size.

## Reproduce

Run from the repository root and repeat against a checkout of the parent baseline with the benchmark fixture and desktop probe files copied in. Place the baseline checkout outside the repository so Biome does not see a nested configuration.

```sh
go test -tags release -run '^$' -bench '^BenchmarkDenseArtworkSave$' \
  -benchmem -benchtime=15x -count=3 ./internal/project

mkdir -p .local/artwork-profile
go test -tags release -run '^$' -bench '^BenchmarkDenseArtworkSave/SingleCell$' \
  -benchtime=30x -memprofile .local/artwork-profile/heap.pb.gz \
  -cpuprofile .local/artwork-profile/cpu.pb.gz \
  -o .local/artwork-profile/project.test ./internal/project
pprof -top -sample_index alloc_space .local/artwork-profile/heap.pb.gz
pprof -top -sample_index inuse_space .local/artwork-profile/heap.pb.gz
pprof -top .local/artwork-profile/cpu.pb.gz
```

On macOS, build with production assets, then replace the app executable with the existing desktop test host. The test host adds fixed gestures and optional pprof capture. It is built only with `livereviewtest`.

```sh
npm run build:desktop
MACOSX_DEPLOYMENT_TARGET=13.0 go -C cmd/cartquilt/desktop build \
  -tags production,release,livereviewtest \
  -o "$PWD/.local/Cartquilt.app/Contents/MacOS/Cartquilt" .
codesign --force --sign - .local/Cartquilt.app

node scripts/benchmark-artwork-save.mjs \
  .local/Cartquilt.app/Contents/MacOS/Cartquilt \
  .local/Cartquilt.app/Contents/Helpers/cartquilt \
  8 .local/artwork-profile/desktop.pb.gz
```

Use a release binary for the browser and MCP comparison.

```sh
go build -tags release -o .local/cartquilt-e2e.exe ./cmd/cartquilt
CARTQUILT_ARTWORK_BULK_TIMINGS=1 npx playwright test --config tests/playwright.config.mjs \
  --workers=1 --repeat-each=3 dense-artwork-saving -g 'validates the same dense bulk'
```
