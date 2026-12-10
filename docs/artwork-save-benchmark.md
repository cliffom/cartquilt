# Dense artwork saves

## Workload

The fixture has a 128 × 128 scene with 16,384 ground, 8,192 detail and 4,096 overlay tile placements. It has 1,155 blockout regions in each heavy scene, including the 192 × 96 and 96 × 192 navigation rooms. The control scene is 20 × 18. The desktop probe zooms in the navigation rooms, paints the same ground cell with alternating tiles, undoes, redoes, saves, verifies the saved cell on disk and switches to the control room. It repeats eight times in the same process with a 1.5-second idle checkpoint each time.

The Go benchmark times the shared `RestoreArtwork` transaction. Single-cell saves submit the full layer stack and advance the revision. Bulk saves populate an empty artwork stack, with the original manifest restored between iterations outside the benchmark timer. The browser parity test applies the same stack through HTTP and headless MCP, checks the saved result and rejects a stale revision. The desktop probe uses the production frontend, Go routes and WKWebView with only a test entry point for gestures and memory observation.

## Diagnosis

The baseline Go profiles attribute most save allocation to complete JSON values copied into `RawMessage`, rebuilding the scene array, indenting the entire manifest and decoding the saved project again for the last revision check. In the first production desktop run, `RestoreArtwork` accounted for about 65% of sampled bytes allocated from startup through eight edit cycles. Go allocated about 145 MB on the median baseline cycle from just before Save to the control-scene checkpoint. The end-of-run in-use Go profile was about 31 MB. CPU profiling also showed allocation and page reuse overhead in the Go runtime.

The write now borrows raw values while building the candidate, encodes changed artwork once and preserves unrelated raw values. It validates the resulting project and streams the final on-disk hash before renaming the temporary file. Artwork validation skips the common unchanged prefix and suffix of a layer and builds a cell lookup only if an unavailable asset needs the saved-coverage check. Legacy duplicate scene arrays still use the inherited-connection handling. The working-copy and undo/redo code remains the same.

The compact Terrain preview from #224 reduces preview traffic while painting connected Terrain. The profiles here point to the persistence transaction itself. Layer normalization and editor history do consume WebView memory, but neither accounts for the measured Go allocation stack. The final profiles show the Go heap and physical footprint are different quantities. The app retains some committed idle spans for reuse and still has a cached saved snapshot. The desktop run uses the default GC settings and does not force a collection.

## Results

Apple M4 Max, macOS 27.2.1, Go 1.27.5, baseline `ad474b2`. Go timings are the median of three 15-iteration runs with release tags. Memory units below are decimal MB unless otherwise specified.

| Go transaction | Time before → after | Allocated bytes/op before → after | Allocations/op before → after |
| --- | ---: | ---: | ---: |
| Single-cell restore | 91.2 → 53.5 ms | 114,954,261 → 42,710,869 | 86,133 → 57,365 |
| Bulk restore | 41.6 → 30.4 ms | 61,093,286 → 34,666,961 | 28,948 → 28,846 |

The desktop run samples the main process and new WebKit auxiliary processes with macOS `proc_pid_rusage` approximately every 25 ms plus enumeration time. Close other WebKit workloads that may start helpers during the run. The summed footprint is an estimate across those processes. Save latency runs from the Save gesture to the first observation of a clean Saved state, with approximately 25 ms polling granularity. The allocation delta includes save, subsequent navigation to the control scene and the short idle interval. The in-use profile estimates live allocations at the last completed GC.

| Production desktop observation | Before | After |
| --- | ---: | ---: |
| First save | 153 ms | 130 ms |
| Median save | 156 ms | 130 ms |
| Median Go allocation delta per cycle | 145 MB | 64 MB |
| Go allocation from startup through last checkpoint | 1,487 MB | 879 MB |
| End-of-run sampled in-use Go heap | 31 MB | 26 MB |
| Peak main process during Save | 127 MB | 110 MB |
| Peak total footprint during Save, including first cycle | 824 MB | 762 MB |
| Peak total footprint during Save, warm cycles | 801 MB | 646 MB |
| Main process on idle control scene | 103–120 MB | 87–109 MB |
| Total footprint on idle control scene | 363–447 MB | 284–355 MB |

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
