# Cartquilt product roadmap

## Baseline

The proof of concept ends at [1aafe99](https://github.com/cliffom/cartquilt/commit/1aafe995fe98bb599f5c50ab2f0d6f1028f23a0a). It demonstrates local project services, world/scene editing, artwork and blockout painting, sprite placement, asset imports, connections, undo, MCP blockout proposals, Tiled export and a single-scene top-down preview. These are migration baselines, not claims of production readiness. Preserve prior milestones and acceptance evidence in the [archived roadmap](docs/archive/ROADMAP-poc.md).

See [vision](VISION.md), [architecture](ARCHITECTURE.md), [UX specification](docs/design/UX.md) and [decision log](docs/decisions/README.md).

## Incremental milestones

| Milestone | Deliverable | Exit evidence |
| --- | --- | --- |
| R0 Product definition | Vision, architecture, UX direction and migration plan | Review and accept this documentation |
| R1 React workbench | React + Vite shell, tokens, accessible components, UI subscriptions, interactive fixture-based prototype | World/Scene/Assets navigation, selectable tools/layers, inspector, overlays and resize; browser review at two sizes |
| R2 World workspace | Connect real Go project lifecycle, scene cards and named connections | Existing projects open, world edits persist, transitions retain stable IDs, camera/selection survive navigation |
| R3 Scene workbench | Shared viewport, Canvas 2D renderer, selection, tools and transaction path | Zoom-aligned painting/selection, local previews, one gesture/undo, failed save retains draft; benchmark DOM baseline and Canvas on same fixture |
| R4 Artwork and assets | Restore imports, tile painting, sprites, sampling, erase, move and layer ordering; add stamps and stable replacement incrementally | Compose and reopen a layered room, preserve actor IDs and unrelated edits; export to Tiled |
| R5 Geometry and collision | Semantic geometry, shared collision resolver, object footprints, overrides and diagnostics | Inspect and identify blockers, paint override, move object, revise terrain; art changes preserve effective collision |
| R6 Playable scenes | Restore top-down preview and add platformer preview, replay and entry selection | Lockkeeper’s Crossing and original platformer fixture pass traversal, timing and replay checks; no changes to saved data during preview |
| R7 Hardware and integration | GBC viewport and resource diagnostics, engine adapters and optional ROM build/playtest | Diagnose scrolling scene limits and export a playable fixture to a selected engine; distinguish preview and target behavior |

## Milestone evidence

- R0 product definition was accepted in [PR #3](https://github.com/cliffom/cartquilt/pull/3).
- R1 fixture workbench was accepted in [PR #4](https://github.com/cliffom/cartquilt/pull/4). [Go, TypeScript and browser checks](https://github.com/cliffom/cartquilt/actions/runs/46240175459)
- R2 implementation evidence is in `tests/e2e/world-workbench.spec.mjs`. It exercises project creation and reopening, retained world navigation, saved connections and a two-writer actor conflict through the Go service.
- R3 first-slice evidence is in `tests/e2e/world-workbench.spec.mjs`. Threadvale covers blockout strokes at desktop and narrow sizes, painting after scrolling, whole-stroke undo and redo, save failure and retry, undo after a lost response and rejection of a delayed write, unrelated revision changes, metadata saves with a conflicting draft, recovery when saving a deleted scene’s draft, editing dense terrain and lossless compaction at the region limit, saving during a stroke and canceling a queued save when the stroke is rejected, reopening saved geometry, and retained World navigation. The DOM and Canvas benchmark remains an R3 exit criterion.

## R1 implementation boundary

Expose the React workbench through an opt-in preview entry point while the existing editor remains the default. Use fixture data through a replaceable project-service interface; no project writes, parallel persisted schema or duplicated production API. Demonstrate working selection, navigation, overlays and resizing; clearly identify simulated or unavailable actions. Use the existing project sample assets or original fixtures. Keep all existing behavioral checks running. Promote migrated workflows only after their real-service acceptance checks pass.

## Cross-cutting work

Introduce unified operations, history and persistence across R2–R5, beginning in R2 with a two-writer actor edit conflict test. Reuse project validation and existing revision checks. Preserve working drafts and operation ordering. Maintain legacy project decoding and update Go, TypeScript and contract tests together. MCP remains usable during the migration; extend its proposals only through shared operation semantics. R2–R6 retain the connected-world proposal and conflict/reconciliation acceptance scenario in the [plugin delivery plan](docs/codex-plugin.md).

Keep the proof-of-concept application available until migrated slices meet behavioral acceptance. Maintain Go, model and browser checks; update test selectors without losing coverage. Link implementing PRs and test evidence before marking milestones complete. Review actual browser interactions, keyboard workflows and visuals alongside tests.

## Release acceptance

Design and play a top-down river crossing and an original GBC platformer forest scene using placeholder geometry; compose final artwork from imported assets, verify identical collision and traversal, connect scenes, inspect hardware constraints and export to a developer-owned engine.

## Deferred

Full visual scripting, native tracker/audio production, full pixel-art application, general-purpose runtime/debugger, broad GB Studio parity and cloud collaboration. Reconsider only when the core authoring loop proves valuable and a concrete workflow warrants expansion.
