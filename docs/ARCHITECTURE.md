# Target architecture

This is the target for the incremental migration, not a claim about current implementation. The proof-of-concept baseline is commit 1aafe995fe98bb599f5c50ab2f0d6f1028f23a0a.

## Technology decisions

Retain Go, TypeScript, Vite, filesystem-native JSON/PNG projects, MCP and Tiled interchange. Adopt React for presentation, shared CSS tokens and an initial Canvas 2D scene renderer. Evaluate PixiJS and full docking only when measured needs justify them.

## Wails desktop integration

Start with the application managers in the pinned Wails version for windows, menus, dialogs and native events. Put the shared implementation in the desktop package. Keep OS-specific adapters small and record the behavior that requires them. [Wails Application API](https://wails.io/reference/application/)

For a desktop-only request that returns a value, register a Go service and call its generated TypeScript binding. Project dialogs and scene export already use this path. For notifications from Go to the workbench, prefer a typed Wails event scoped to the intended window and unsubscribe when the React listener unmounts. Browser and desktop editing continue to use the same Go project operations. [Wails Go–Frontend Bridge](https://wails.io/concepts/bridge/)

Two existing integrations warrant a bridge review when they change. File-menu commands currently dispatch JavaScript into the workbench and guard delivery of recent-project paths by origin. The close/reload guard uses a request and reply tied to the current document so a stale reply cannot discard a draft. Preserve those properties when moving either interaction to Wails events or service methods.

## Responsibilities

- Go project domain: authoritative schema validation, operations, asset references, revisions and persistence. HTTP and MCP are adapters over the same operations. Keep existing package boundaries.
- React workbench: application shell, workspace navigation, panels, toolbars, forms, accessible lists and dialogs. No document mutation or gameplay rules embedded in components.
- SceneDocument: working document, saved baseline, pending operation batches and history. Workspace: navigation, selection and camera. SceneEditLifecycle owns Terrain request cancellation and Save deferral while a canvas gesture or Terrain match is pending. React presents focus and status feedback.
- Editor core: tools, commands, selection, viewport transforms and transactions. A tool begins, updates a provisional preview, commits or cancels. A completed gesture is one undoable transaction.
- Renderer: independent from React reconciliation; receives scene snapshots, viewport and overlay state. Use nearest-neighbor sampling, pixel-aligned transforms, culling and invalidation. Preserve accessible DOM alternatives for object editing.
- Simulation: independent fixed-step state and input; consumes resolved collision, spawn and movement profile. Read-only during a run. Preserve current top-down behavior as a regression fixture.
- Export adapters: consume canonical project data and resolved geometry; do not dictate the native schema. Keep Tiled export and add engine adapters incrementally.

## Editing and persistence

Use a typed, versioned operation envelope with project identity, base revision, stable target IDs and ordered edits. Apply provisional edits locally for immediate feedback; Go validates the candidate and commits atomically using the existing manifest lock and revision checks. Autosave and explicit save are policies over this same path. Failed or conflicting saves preserve the working draft and offer retry or comparison; advance the baseline only on success. Keep camera and panel state out of project revisions. Agent proposals use the same validation and commit semantics. Define asset revision coverage, idempotent retry and migration compatibility before broadening writes. Artwork writes reuse raw JSON values for unchanged manifest members and encode the edited scene and its layer stack once. Validate the candidate snapshot before committing and recheck the saved byte hash just before the atomic rename. [Dense artwork save profiles](artwork-save-benchmark.md)

## Geometry

Existing blockout terrain is the basis of authored geometry; keep v1 readable. Distinguish semantic terrain from planning guides, actor artwork from physical footprint, and dynamic objects from static terrain. Effective collision is a deterministic derived representation consumed by overlay, simulation and export. Define defaults per movement profile, precedence of explicit overrides and object footprints, directional surfaces and spawn validity in shared fixtures. Do not silently reinterpret existing top-down behavior. Keep visual tile layers independent and allow non-destructive terrain-to-art bindings. Go and browser implementations of shared rules must agree through contract fixtures.

## Migration

Keep the current application usable until replacement workflows pass their behavioral checks. Extract domain logic and service calls rather than translating DOM orchestration line for line. Introduce the React shell with representative real fixture data, then migrate complete vertical slices. Preserve stable IDs, existing project files and Go/model/Playwright coverage. Use a renderer adapter and benchmark representative long scenes before retiring the old renderer. Avoid a second persistent document model or a parallel production API.

## Verification

Contract tests exercise Go responses and TypeScript decoding; domain tests cover operation batches and collision invariants; Playwright checks complete workflows, focus and keyboard equivalents. Record renderer measurements on a named fixture and browser rather than claiming performance without evidence. Validate artwork independence with identical traversal inputs. Hardware estimates must clearly distinguish modeled allocation from actual compiled output.
