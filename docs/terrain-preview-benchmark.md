# Terrain preview benchmark

The editor sends a revision, a layer ID, the stroke and any changes to the working layer relative to that revision's saved layer. This keeps previews based on the visible draft when reviewing another writer's save. The saved revision owns scene bounds and the Terrain catalog. Go validates the draft before matching and reuses one immutable prepared layer per open project while the revision, scene, layer and draft stay the same. An older revision receives HTTP 409 even if its draft was previously prepared.

A no-op returns only `{"changed":false}`. A changing preview returns list splices against the working layer for affected regions and placement records. The browser keeps the untouched records and cancels superseded requests. The server stops searching and matching when the request is canceled. Draft preparation still reads the working layer when those inputs change. An unsaved fill can produce a large draft request. The Artwork save and Terrain preview endpoints allow up to 320 MiB for dense tile and placement records.

MCP `preview_terrain` continues to return its proposed saved layer and `changed`. The HTTP preview, MCP preview and applied Terrain edits use the same Go matcher. [Editor and MCP parity](../tests/e2e/mcp-connections.spec.mjs) · [HTTP contract and dense-layer regression](../internal/editor/terrain_preview_test.go) · [TypeScript contract](../tests/model.test.mjs)

## Fixture and method

The benchmark fills 16×16 and 512×512 scene-cell layers with 16×16-pixel road stamps using the checked-in [Tiled fixture](../tests/fixtures/tiled-terrain/roads.tsj). It leaves six stamp origins vacant. The no-op repaints the matching isolated road at (0, 0), and the changing stroke adds an isolated road at (4, 0). Both submit one scene cell against the same saved inputs on every iteration. The largest layer has 262,120 painted cells and 65,530 placement records.

Measurements use a warm saved snapshot and, for the compact endpoint, a warm prepared layer. Go timings and allocations include request decoding, validation and matching on a warm input, response encoding, and `httptest` overhead. They exclude request construction, network transfer, browser decoding and rendering, and cold draft preparation. The old benchmark raises its request cap to 64 MiB solely to measure the old dense path. At the former 32 MiB limit, the old 41,799,400-byte request would have been rejected. The dense HTTP regression exercises a one-cell preview with an unsaved change and an Artwork save larger than 32 MiB.

## Results

Median of three runs on Apple M4 Max, macOS 27.2.1 (26B131), Go 1.27.4 darwin/arm64.

| Scene cells | Stroke | Revision | Request bytes | Response bytes | Time per operation | Allocated bytes/op | Allocations/op |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 16×16 | No-op | Before | 37,080 | 36,910 | 452.6 µs | 264,598 | 266 |
| 16×16 | No-op | Compact | 207 | 18 | 7.0 µs | 13,389 | 65 |
| 16×16 | Paint | Before | 37,080 | 37,529 | 644.9 µs | 318,464 | 345 |
| 16×16 | Paint | Compact | 207 | 715 | 180.6 µs | 21,549 | 148 |
| 512×512 | No-op | Before | 41,799,400 | 41,799,230 | 477.1 ms | 544,153,576 | 197,069 |
| 512×512 | No-op | Compact | 207 | 18 | 6.1 µs | 13,317 | 65 |
| 512×512 | Paint | Before | 41,799,400 | 41,799,849 | 473.2 ms | 580,346,432 | 197,147 |
| 512×512 | Paint | Compact | 207 | 721 | 190.4 µs | 21,428 | 148 |

## Reproduce

Run from the Cartquilt repository root. The legacy benchmark file is copied into the baseline so the benchmark uses the same fixture generator with the original matcher and layer response. The compact benchmark exercises the HTTP endpoint at the implementation revision.

```sh
terrain_baseline=c15dcb73720477dde5257cf60417b7da640c9647
terrain_compact=c55bb84321247dc9d268c7c11dc393c00b2ab425
terrain_before_dir=$(mktemp -d)
terrain_after_dir=$(mktemp -d)

git archive "$terrain_baseline" | tar -x -C "$terrain_before_dir"
git archive "$terrain_compact" | tar -x -C "$terrain_after_dir"
cp "$terrain_after_dir/internal/editor/terrain_preview_benchmark_test.go" "$terrain_before_dir/internal/editor/"

(cd "$terrain_before_dir" && go test -run '^$' -bench '^BenchmarkTerrainPreviewLegacy$' -benchmem -benchtime=300ms -count=3 ./internal/editor)
(cd "$terrain_after_dir" && go test -run '^$' -bench '^BenchmarkTerrainPreviewCompact$' -benchmem -benchtime=300ms -count=3 ./internal/editor)
```

## Large contiguous erase

In the 512×512 dense fixture, a seed at (20, 20) erases 65,529 connected 16×16 stamps and leaves the isolated stamp at (0, 0). The preview groups adjacent removals into a single splice per list. Median of three runs on an Apple M4 Max using Go 1.27.4.

| Preview path | Time per operation | Allocated bytes/op | HTTP request | HTTP response |
| --- | ---: | ---: | ---: | ---: |
| Editor HTTP with a warm prepared layer | 77.8 ms | 56,353,978 | 215 bytes | 101 bytes |
| Headless project preview | 51.1 ms | 42,153,360 | — | — |
| Live MCP proposal preparation | 86.8 ms | 78,877,760 | — | — |

The editor timing includes HTTP encoding. MCP timings include matching and construction of the resulting layer or proposal. The benchmarks exclude browser and desktop rendering, stdio encoding and applying the preview to disk. The browser and packaged desktop scenarios separately compare their results with headless MCP.

```sh
go test ./internal/editor -run '^$' -bench '^BenchmarkLargeTerrainFill$' -benchmem -benchtime=500ms -count=3
```
