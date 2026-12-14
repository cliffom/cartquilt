# Cartquilt product roadmap

## Workbench quality for 1.0

Start with the [control inventory and review contracts](design/WORKBENCH.md). Verify the shared approach on Scene Export before expanding it to draft status, recovery and handoff. Keep existing project milestones in place. The Live work extends [area sharing](https://github.com/cliffom/cartquilt/issues/236) and [connected review](https://github.com/cliffom/cartquilt/issues/237).

| Milestone | Work and acceptance evidence |
| --- | --- |
| [1 · Workbench foundations and component enforcement](https://github.com/cliffom/cartquilt/milestone/18) | [#258](https://github.com/cliffom/cartquilt/issues/258), [#259](https://github.com/cliffom/cartquilt/issues/259), [#260](https://github.com/cliffom/cartquilt/issues/260), [#261](https://github.com/cliffom/cartquilt/issues/261) |
| [2 · Editing trust and draft recovery](https://github.com/cliffom/cartquilt/milestone/19) | [#262](https://github.com/cliffom/cartquilt/issues/262), [#263](https://github.com/cliffom/cartquilt/issues/263), [#264](https://github.com/cliffom/cartquilt/issues/264), [#265](https://github.com/cliffom/cartquilt/issues/265), [#266](https://github.com/cliffom/cartquilt/issues/266), [#267](https://github.com/cliffom/cartquilt/issues/267) |
| [3 · Canvas ergonomics and authoring efficiency](https://github.com/cliffom/cartquilt/milestone/20) | [#268](https://github.com/cliffom/cartquilt/issues/268), [#269](https://github.com/cliffom/cartquilt/issues/269), [#270](https://github.com/cliffom/cartquilt/issues/270), [#271](https://github.com/cliffom/cartquilt/issues/271) |
| [4 · Inspector and toolbar consistency](https://github.com/cliffom/cartquilt/milestone/21) | [#272](https://github.com/cliffom/cartquilt/issues/272), [#273](https://github.com/cliffom/cartquilt/issues/273), [#274](https://github.com/cliffom/cartquilt/issues/274), [#275](https://github.com/cliffom/cartquilt/issues/275) |
| [5 · Large projects and connected rooms](https://github.com/cliffom/cartquilt/milestone/22) | [#276](https://github.com/cliffom/cartquilt/issues/276), [#277](https://github.com/cliffom/cartquilt/issues/277), [#278](https://github.com/cliffom/cartquilt/issues/278), [#279](https://github.com/cliffom/cartquilt/issues/279) |
| [6 · Human and agent change review](https://github.com/cliffom/cartquilt/milestone/23) | [#280](https://github.com/cliffom/cartquilt/issues/280), [#281](https://github.com/cliffom/cartquilt/issues/281), [#282](https://github.com/cliffom/cartquilt/issues/282), [#283](https://github.com/cliffom/cartquilt/issues/283) |
| [7 · Desktop release qualification](https://github.com/cliffom/cartquilt/milestone/24) | [#284](https://github.com/cliffom/cartquilt/issues/284), [#285](https://github.com/cliffom/cartquilt/issues/285) |

[Milestone 25 · Workbench maintenance](https://github.com/cliffom/cartquilt/milestone/25) opened its [#317 inventory review](design/reviews/CARTQUILT_AUDIT_PROGRESS.md#opening-review) on 2026-12-13 at `0918591`. All 164 [original exceptions](design/reviews/m25/exceptions.csv) matched at opening. The [owner approved](design/reviews/CARTQUILT_AUDIT_PROGRESS.md#m25-081-approval) the #318 migration of [Update from PNG · M25-081](design/reviews/m25/081/README.md) to ActionButton (`2f915a8`) and the separate [Node 24 LTS standard](development.md#nodejs-version) (`3013765`). The launcher comparisons passed. The owner [approved retaining the M25-082 sheet cell Button](design/reviews/CARTQUILT_AUDIT_PROGRESS.md#m25-082-approval) because ActionButton changed tile bounds. Chromium and WebKit passed the [focus and cancellation checks](design/reviews/m25/082/README.md#approval-checks) for `6dddb1f`. The [integrated assessment](design/reviews/m25/integrated.md) through `24bd85f` records 148 removals, 16 approved retentions and zero pending after [consolidated owner approval](design/reviews/CARTQUILT_AUDIT_PROGRESS.md#consolidated-retention-approval). Thirteen criteria are verified and four partial. The [macOS test host](design/reviews/m25/macos/README.md) verified the large sheet at all four desktop sizes. The [foreground Mac pass](design/reviews/m25/macos/README.md#foreground-verification) verified focus, cancellation, Play and layer feedback using the stock app and an instrumented copy. [PR #321](https://github.com/cliffom/cartquilt/pull/321) shipped in [v0.13.0](https://github.com/cliffom/cartquilt/releases/tag/v0.13.0) with the [final glyph correction](design/reviews/m25/review.md#release-regression-for-001-and-023) in `c05830a`.

**Milestone 25 closed on 2026-12-13.** The [approved scope change](design/reviews/CARTQUILT_AUDIT_PROGRESS.md#closure-decision) closed #317–320 and transferred the four partial criteria to [Windows WebView2 #322](https://github.com/cliffom/cartquilt/issues/322) and [physical touch #323](https://github.com/cliffom/cartquilt/issues/323). Release qualification remains separate.

**Proposed Milestone 26 · Editing trust and creator workflow refinement.** Start with [D1 · Complete Live proposal review](design/reviews/m26/START.md). The [opening evidence](design/reviews/m26/baseline/README.md) covers separated Blockout and Terrain changes. The [D1 result](design/reviews/m26/d1/README.md) records real editor and chat writes plus stock and instrumented host coverage. The [review corrections](design/reviews/m26/d1/README.md#pr-review-corrections) cover profile-only collision changes, obscuring references and fragmented outlines. Track [individual outcomes](design/reviews/CARTQUILT_AUDIT_PROGRESS.md#milestone-26-proposal) separately from desktop qualification.

[Packaged Live recovery · #285](design/reviews/m24-285/) separates the shipped CLI and application check from instrumented native review. Follow the [attended protocol](design/reviews/m24-285/attended.md) to verify foreground decisions and return to manual editing on both hosts.

[Live proposal review · #282](design/reviews/live-proposal/) covers [render and keyboard checks](../tests/e2e/live-proposal.spec.mjs), [serialized decisions](../internal/mcpserver/live_review_test.go) and [packaged Scene and World review](../tests/desktop-live.mjs).

[Room search · #276](design/reviews/m22-276/) compares a 34-room World list and Scene title picker at fitted zoom. [Keyboard, touch and MCP checks](../tests/e2e/room-search.spec.mjs) cover duplicate names, temporary reveals across filters, focus and revision identity.

[Toolbar evidence · #272](design/reviews/m21-272/) compares travel across three editing modes, both directions and four desktop sizes. [Keyboard checks](../tests/e2e/toolbar-keys.spec.mjs) cover compact and expanded commands, recovery after resizing and keyboard-only saves.

[Scene selection evidence](design/reviews/m20-271/README.md) for [#271](https://github.com/cliffom/cartquilt/issues/271) compares V and M, including Artwork bounds and the WebKit Backspace regression. [Cross-mode scenarios](../tests/e2e/selection-shortcuts.spec.mjs) verify gesture cancellation, group moves, history, scoped saves and keyboard ownership.

[Draft target evidence](../tests/e2e/draft-targets.spec.mjs) covers scoped saves, keyboard return to each outstanding target and history after failure. [Partial save](design/reviews/m2-262/partial-after.png) · [Picker](design/reviews/m2-262/targets-after.png)

[Room context · #277](design/reviews/m22-277/) compares World and title-picker returns with 34 rooms. [Browser checks](../tests/e2e/room-context.spec.mjs) exercise per-room selection, zoom, scroll, layer deletion, explicit targets and project switching.

[Guarded actor reversal · #283](design/reviews/m23-283/) covers an attributed actor batch, an unrelated save, preserved local history and one reversal after a lost response. [Shared editor and MCP checks](../tests/e2e/actor-receipt.spec.mjs) also exercise same-actor conflicts and unidentified saves.

[Artwork layer trial · #268](design/reviews/m20-268/) covers ten first-to-last alternations at 1024 × 768, keyboard and drag reordering beyond the visible rows, and one save with the painted layers verified after reopening. [Browser checks](../tests/e2e/artwork-stack.spec.mjs) also cover a 40-layer room at all four desktop sizes.

[Desktop creator qualification · #284](design/reviews/m24-284/) records fitted pixels, keyboard travel and export checks. Use the [facilitator sheet](design/reviews/m24-284/facilitator.md) to collect missing first attempts, system scaling and screen reader speech before release.

Release review requires hands-on first Play, alternating between distant artwork layers, correcting a scanline peak, predicting a partial export and recovering concurrent edits. Record the exercised hosts and outstanding gaps with the linked issues.

[Inspector consistency · #275](design/reviews/m21-275/) compares World and Scene on both engines. [Layout checks](../tests/e2e/inspector-layout.spec.mjs) cover field spacing, trailing chevrons, focus, selected states and fitted zoom at four desktop sizes.

[Paired routes · #279](design/reviews/m22-279/) documents cancellation, stale review and retry. [Browser and MCP parity](../tests/e2e/paired-routes.spec.mjs) compares one-way and return journeys using the same saved endpoints.

### Draft actor positioning

[#269](https://github.com/cliffom/cartquilt/issues/269) covers per-instance selection, whole-pixel adjustments, atomic group bounds, one actor batch and stale revision recovery. [Inspector and MCP parity](../tests/e2e/actor-inspector.spec.mjs) · [Live](../tests/desktop-live.mjs) · [Before](design/reviews/m20-269/before.png) · [After](design/reviews/m20-269/after.png) · [Group validation](design/reviews/m20-269/bounds.png)

[Live actor handoff · #281](design/reviews/m23-281/) extends the same Sprites inspector with explicit selection sharing. [Desktop and stdio comparison](../tests/e2e/actor-share.spec.mjs) checks same-name instances, revocation, review, local history and one scoped save. [Packaged host checks](../tests/desktop-live.mjs) exercise the Live commands through the CLI.

### World export selection

[#278](https://github.com/cliffom/cartquilt/issues/278) reduces two-room export in a 34-room project from 32 deselections to **Clear all** and two checks. [Matched captures and measurements](design/reviews/m22-278/) · [Editor and MCP archive comparison](../tests/e2e/world-export.spec.mjs)

### Editing trust and recovery verification

Track the independently reviewed changes through [Milestone 2](https://github.com/cliffom/cartquilt/milestone/19). [#291](https://github.com/cliffom/cartquilt/pull/291) exercises scoped save and draft links. [#294](https://github.com/cliffom/cartquilt/pull/294) compares working Play with a downloaded Tiled archive. [#292](https://github.com/cliffom/cartquilt/pull/292) checks history across tabs and paired moves. [#295](https://github.com/cliffom/cartquilt/pull/295) covers first Play and spawn recovery. [#293](https://github.com/cliffom/cartquilt/pull/293) tests brush prerequisites and return to the canvas.

[Blockout resolution · #280](design/reviews/m23-280/) compares four contested tiles against the common baseline. [Editor and MCP parity](../tests/e2e/blockout-resolution.spec.mjs) covers a third write, reviewed choices, deferral, draft recovery and history after reopening.

[Artwork conflict checks](../tests/e2e/artwork-saving.spec.mjs) compare saved bytes after deferral and retry, inspect the recovery JSON and isolate overlapping layers. [Blockout checks](../tests/e2e/blockout-saving.spec.mjs) cover shared framing, camera preservation and scene types. [Comparison before](design/reviews/m2-267/before.png) · [after](design/reviews/m2-267/after.png)

## Upcoming baseline milestones

1. **Artwork reliability** preserves terrain identity when moving intact stamps and keeps Terrain previews responsive on dense layers. Acceptance includes browser editor and MCP parity tests and a repeatable dense-layer benchmark. [Stamp move parity](../tests/e2e/mcp-connections.spec.mjs) covers intact and partial moves, save and reopen, Terrain erase, and editor undo and redo. [Dense Terrain preview benchmark](terrain-preview-benchmark.md) records request and response sizes, elapsed time, and Go allocations. [GitHub milestone 12](https://github.com/cliffom/cartquilt/milestone/12)
2. **Editor foundation cleanup** covers Terrain cancellation, revision checks and deferred Save in the [lifecycle tests](../tests/scene-edit-lifecycle.test.mjs). The [production editor scenarios](../tests/e2e/editor-foundation.spec.mjs) replace the retired fixture workbench, and the [editor/MCP parity scenarios](../tests/e2e/mcp-connections.spec.mjs) continue to exercise Terrain previews and saves on real projects. The [production timing report](editor-bundles.md#cold-launch-project-open-and-first-play) records launch, project open and first Play. [GitHub milestone 13](https://github.com/cliffom/cartquilt/milestone/13)

### Follow-up milestones

- **Authoring workflow follow-ups** adds in-place Tiled replacement, review of live Terrain proposals, connected-world Tiled export and saved playtest routes. [Milestone 14](https://github.com/cliffom/cartquilt/milestone/14) · [Workflows and formats](authoring-workflows.md) · [Browser and stdio parity](../tests/e2e/milestone-14.spec.mjs) · [Packaged Live review](../tests/desktop-live.mjs)
- **Rendering performance** prioritizes consistent Play frame times in large scenes and across room transitions, then World previews and map responsiveness. Scene canvas redraws and large source-sheet browsing follow. The [rendering performance report](rendering-performance.md) records the implementation, benchmark commands and editor/MCP replay evidence. [GitHub milestone 15](https://github.com/cliffom/cartquilt/milestone/15) · [Terrain preview #208](https://github.com/cliffom/cartquilt/issues/208) · [Cold launch and first Play #211](https://github.com/cliffom/cartquilt/issues/211) · [Dense-project allocation and footprint #227](dense-project-memory.md)

World export now starts from the map toolbar, the project-wide Playtest routes dialog opens directly beside Play in World and Scene, and routes can be saved directly from a recording. Traversal findings offer actions to reveal a room or edit an entrance. [Issue #232](https://github.com/cliffom/cartquilt/issues/232) · [Browser and MCP checks](../tests/e2e/milestone-14.spec.mjs) · [Inspector navigation checks](../tests/e2e/world-settings.spec.mjs)

## GitHub milestone 11 · MCP improvements

- [#181](https://github.com/cliffom/cartquilt/issues/181) preserves imported tilesheet IDs and placements through reviewed PNG replacement.
- [#182](https://github.com/cliffom/cartquilt/issues/182) moves an artwork rectangle and its terrain together with one history step and one save. Platformer Play and recorded MCP input climb the terrain at its new location.
- [#183](https://github.com/cliffom/cartquilt/issues/183) refreshes the open World after a second writer saves and lets the creator reconcile overlapping card positions.

The [browser regressions](../tests/e2e/milestone-11.spec.mjs) exercise keyboard and pointer editing, canvas pixels, Play and second-session writes. The [packaged desktop scenario](../tests/desktop-live.mjs) exercises matching Live MCP tools and verifies the displayed results.

## Desktop updates

The signed desktop updater remains under review. PR #186 reverted the initial implementation before v0.6.3 was tagged. [Draft PR #187](https://github.com/cliffom/cartquilt/pull/187) · [Merged revert](https://github.com/cliffom/cartquilt/pull/186)

## Production editor bundle

[#168](https://github.com/cliffom/cartquilt/issues/168) measured the cold release launcher and reduced its startup JavaScript and embedded assets. The [bundle report](editor-bundles.md) records the baseline, request trace, and review procedure. The PR checks report the production asset sizes.

## MCP parity and live desktop review

**Complete.** GitHub milestone 8 closed on December 6, 2026, with all five issues complete. The historical R8 World Map work is listed separately below. [Closed milestone](https://github.com/cliffom/cartquilt/milestone/8)

The Scene desk now shares the World inspector layout and project-header save status. The [browser regression](../tests/e2e/scene-toolbar.spec.mjs) checks the 1024 px toolbar, keyboard navigation, save failure and retry, and the World header at 390 px. [Issue #167](https://github.com/cliffom/cartquilt/issues/167)

The [Scene desk layout prototype](decisions/README.md#scene-desk-layout-prototype) exercises persistent mode tabs, labeled scene commands and a collapsible inspector in Sluice Walk at 1024 × 768. The [browser scenario](../tests/e2e/scene-toolbar.spec.mjs) covers keyboard mode switching, painting while collapsed, Cell info reopening the inspector, and return from Play.

1. Cataloged shipped workflows with their editor entry points, MCP operations and test evidence. [#135](https://github.com/cliffom/cartquilt/issues/135)
2. Closed authoring gaps across World, Scene, artwork and actors. [#136](https://github.com/cliffom/cartquilt/issues/136)
3. Delivered equivalent playtest, diagnostic and export results through MCP. [#137](https://github.com/cliffom/cartquilt/issues/137)
4. Added live review of proposed edits in the open desktop project, starting with blockouts and connections. [#138](https://github.com/cliffom/cartquilt/issues/138)
5. Recorded parity evidence and verified proposal review, conflicts and draft preservation in packaged macOS and Windows apps. [#139](https://github.com/cliffom/cartquilt/issues/139)

The [workflow inventory](codex-plugin.md#workflow-inventory) maps these issues to the shipped tools and regression fixtures. The packaged desktop scenario creates a project over real stdio, checks proposed terrain pixels on the target scene canvas, revises and dismisses a blockout in chat, rejects a stale connection, refuses writes over unsaved drafts, applies a direct chat edit, verifies scene-type previews and preserves marker labels during grid placement, exercises undo and reopens the project. It also checks that modal dialogs defer review, blockout restores support explicit previews, live opens update recent projects, artwork imports refresh the asset catalog, and the ordinary World map shows both directions of a proposed return route without a separate proposal pane. The packaged test also verifies transition-only previews and recovery from a failed live poll while the project is idle, and acknowledgement alerts clearing after a successful retry or when an external save invalidates the preview during a retry. The packaged test exercises saving a displayed blockout by button and keyboard, keeping an identical preview clean, and protecting a local draft. It verifies keyboard focus on the canvas after a live save and uses a separate headless process to invalidate an open preview. SceneDocument tests exercise undo and redo across independent live marker and layer additions. The macOS WKWebView and Windows WebView2 jobs run it against the packaged frontend. [Milestone PR and platform checks](https://github.com/cliffom/cartquilt/pull/140/checks)

New or changed project capabilities must meet the [feature parity requirements](codex-plugin.md#feature-parity-requirements).

[Blockout tile inspection](https://github.com/cliffom/cartquilt/issues/151) uses the tile context menu for marker edits, Cell info for the full readout, and saved element bounds from `inspect_scene` for MCP lookup. The [shared browser and stdio test](../tests/e2e/mcp-connections.spec.mjs) checks both paths on one revision, including repeated marker symbols and an overlapping area guide.

[World map draft indicators](https://github.com/cliffom/cartquilt/issues/162) identify unsaved scenes on their cards and through `desktop_session.dirtySceneIds`. [Browser coverage](../tests/e2e/scene-navigation.spec.mjs) checks concurrent drafts, failed saves, save, undo, discard, and keyboard access at desktop and narrow map sizes. The [packaged live scenario](../tests/desktop-live.mjs) compares the marked cards with the MCP response.

## Plugin distribution for v0.5.1

For [#155](https://github.com/cliffom/cartquilt/issues/155), the [native installation check](../tests/plugin-install.py) exercises headless project creation and reopening through Codex, then checks the same project ID, manifest path and revision through the visible desktop session. PR jobs exercise staged packages. The [tagged release workflow](../.github/workflows/publish.yml) runs the check against both GitHub marketplace refs before publishing the desktop downloads.

## Agent-driven scene authoring and migration

**Complete.** All eight issues in milestone 9 closed when PR #153 merged. The milestone extends the editor and MCP paths for migrating and verifying connected scenes. All three PR checks passed, covering formatting, linting and tests, plus the packaged macOS and Windows builds. [Closed milestone](https://github.com/cliffom/cartquilt/milestone/9) · [Merged PR #153](https://github.com/cliffom/cartquilt/pull/153) · [Passing checks](https://github.com/cliffom/cartquilt/actions/runs/47694372729)

| Issues | Evidence |
| --- | --- |
| [#142](https://github.com/cliffom/cartquilt/issues/142), World map placement and arrangement | Connected, explicitly placed and mixed-size cards in the [scene migration checks](../tests/e2e/scene-migration.spec.mjs) and boundary positions in the [editor contract test](../internal/editor/project_routes_test.go) |
| [#143](https://github.com/cliffom/cartquilt/issues/143), [#144](https://github.com/cliffom/cartquilt/issues/144), [#146](https://github.com/cliffom/cartquilt/issues/146) and [#147](https://github.com/cliffom/cartquilt/issues/147), desktop playtest, navigation, status and capture | The [packaged desktop scenario](../tests/desktop-live.mjs) checks draft protection, visible canvas PNGs, and resuming authoring after stopping a playtest |
| [#145](https://github.com/cliffom/cartquilt/issues/145) and [#149](https://github.com/cliffom/cartquilt/issues/149), grid and connected batch imports | [Scene migration checks](../tests/e2e/scene-migration.spec.mjs) cover stdio writes, browser rendering, rejected references, revision conflicts and exact batch retries |
| [#148](https://github.com/cliffom/cartquilt/issues/148), platformer reachability | [Scene migration checks](../tests/e2e/scene-migration.spec.mjs) compare the Scene inspector with MCP diagnostics using the same grid and movement settings. [Platformer tests](../tests/platformer.test.mjs) cover large footprints and prune unreachable marker clusters on dense maps. |

[#176](https://github.com/cliffom/cartquilt/issues/176) adds a Blockout only view to Playtest. [Browser coverage](../tests/e2e/playtest-view.spec.mjs) exercises artwork, terrain, and linked room arrivals. The [packaged desktop scenario](../tests/desktop-live.mjs) checks the live MCP launch option and menu changes in status.

[#164](https://github.com/cliffom/cartquilt/issues/164) makes grid import, connected batch creation, and bulk arrangement [MCP-only exceptions](codex-plugin.md#mcp-only-exceptions). The [packaged desktop scenario](../tests/desktop-live.mjs) verifies that live MCP results appear on the open World and Scene desks.

## MCP room connections and collision inspection

**Complete.** All three issues in milestone 10 closed when PR #173 merged. The milestone follows up on the Settlement 2x86 blockout migration. The Linux, macOS arm64, and Windows x64 CI jobs all passed. [Closed milestone](https://github.com/cliffom/cartquilt/milestone/10) · [Merged PR #173](https://github.com/cliffom/cartquilt/pull/173) · [Passing checks](https://github.com/cliffom/cartquilt/actions/runs/47908442238)

| Issue | Evidence |
| --- | --- |
| [#158](https://github.com/cliffom/cartquilt/issues/158) | [Published tool example and browser parity](../tests/e2e/scene-migration.spec.mjs) cover generated IDs, legacy empty IDs, updates and unknown IDs. |
| [#159](https://github.com/cliffom/cartquilt/issues/159) | [Stdio and recorded replay](../tests/e2e/scene-migration.spec.mjs) cover the hub-to-hut round trip at the Settlement doorway coordinates, one-way routes, byte-for-byte preservation on rejection and exact retries. The [packaged desktop scenario](../tests/desktop-live.mjs) checks that the room and route appear on the open map. |
| [#160](https://github.com/cliffom/cartquilt/issues/160) | [Cell info and collision grid parity](../tests/e2e/scene-migration.spec.mjs) covers the 18 × 13 hut, both override directions and platformer landing surfaces. |

[Milestone 21 · #273](design/reviews/m21-273/) adds shape cues and a draft collision explanation to this workflow. [Browser and MCP checks](../tests/e2e/effective-collision.spec.mjs) compare a wide player crossing an overridden wall and a platformer jumping through a landing surface.

## v0.7.0 release candidate

The project picker now gives slow opens and creates a centered status with the project name. The [browser handoff regressions](../tests/e2e/project-picker.spec.mjs) cover the transition into World, reduced motion, and retry after a failed workspace load. [Issue #230](https://github.com/cliffom/cartquilt/issues/230)

Artwork imports can be inspected and deleted when unused through the editor and MCP. The parity scenario exercises saved usage across scenes, revision conflicts, and matching catalogs after reopening. The packaged desktop scenario exercises draft protection and live picker refresh. [Issue #190](https://github.com/cliffom/cartquilt/issues/190)

## v0.6.3 release

Published December 8, 2026, from commit `9a032b4` with the milestone 11 MCP improvements. [Published release](https://github.com/cliffom/cartquilt/releases/tag/v0.6.3) · [MCP improvements PR](https://github.com/cliffom/cartquilt/pull/184)

The tagged workflow signed, notarized and verified the macOS arm64 archive and tested the packaged Windows x64 app and CLI. Clean installs from both GitHub marketplace refs passed headless and live Codex plugin checks. The publisher checked the Windows ZIP against its SHA-256 checksum and compared both downloadable archives and the checksum file with the workflow artifacts before publication. [Passing release workflow](https://github.com/cliffom/cartquilt/actions/runs/48108770567)

## v0.6.0 release

Published December 7, 2026. The tagged workflow signed and notarized the macOS arm64 archive, tested the Windows x64 archive, and verified clean Codex plugin installs from both platform marketplace refs. The publisher verified both downloadable archives and the Windows SHA-256 checksum. [Published release](https://github.com/cliffom/cartquilt/releases/tag/v0.6.0) · [Passing release workflow](https://github.com/cliffom/cartquilt/actions/runs/47912772249)

## Baseline

The proof of concept ends at [1aafe99](https://github.com/cliffom/cartquilt/commit/1aafe995fe98bb599f5c50ab2f0d6f1028f23a0a). It demonstrates local project services, world/scene editing, artwork and blockout painting, sprite placement, asset imports, connections, undo, MCP blockout proposals, Tiled export and a single-scene top-down preview. These are migration baselines, not claims of production readiness. Preserve prior milestones and acceptance evidence in the [archived roadmap](archive/ROADMAP-poc.md).

See [vision](VISION.md), [architecture](ARCHITECTURE.md), [UX specification](design/UX.md) and [decision log](decisions/README.md).

The standalone browser release includes the editor and an editable Threadvale starter. The [release smoke test](../tests/e2e/standalone.spec.mjs) launches a copied executable outside the checkout, loads project and palette artwork, saves a scene rename, and reloads its deep link. [Starter creation tests](../internal/project/starter_test.go) check that two copies reject each other’s edits and that competing creators preserve the winning project.

New blank projects and Threadvale starters use a top-level `cartquilt.json`. The workbench exercises creating and editing a project alongside an unrelated `project.json`; project tests cover concurrent creation, conflicts, and reopening a legacy edit in place. [Manifest tests](../internal/project/manifest_test.go) · [Issue #53](https://github.com/cliffom/cartquilt/issues/53)

Scene creation and Scene actions support Logo, Platformer, and Top Down 2D. Browser coverage checks [editing and preview](../tests/e2e/scene-navigation.spec.mjs) and [destination inheritance](../tests/e2e/world-connections.spec.mjs).

The native macOS development window supports Vite updates and Air rebuilds. On macOS 27.2.1, a CSS edit appeared in the launcher and a TypeScript edit reloaded the open Willow Bank scene. The native picker opened a disposable Threadvale copy, and its Tiled export contained the saved water tile at (10, 7). With an older floor PNG in `web/dist`, the native export service wrote the same PNG bytes Vite served after a source edit. A forced Go compiler error closed the development app and correcting it relaunched the app automatically. [Issue #89](https://github.com/cliffom/cartquilt/issues/89)

## Milestone 4 verification

Scene selection shortcuts, toolbar buttons and tile menus share a typed dispatcher. Cutting a selection creates one undo step. Tile menus apply to the captured tile and explain unavailable commands, including a paste into occupied cells. [Selection scenarios](../tests/e2e/scene-authoring.spec.mjs) · [Tile menu scenarios](../tests/e2e/canvas-context-menu.spec.mjs)

Confirmation, artwork import and room resize use the same native HTML dialog lifecycle. Import retains its request identity on retry and stays open during a pending upload. The browser checks exercise keyboard cancellation, launcher focus and recovery after a lost response. Shared fields use the editor theme in World, Scene and a standalone fixture at 390, 1024 and 1440 CSS pixels. [Artwork import](../tests/e2e/artwork-import-export.spec.mjs) · [Settings fields](../tests/e2e/world-settings.spec.mjs)

On macOS 27.2.1, open Willow Bank in a disposable Threadvale project, switch to Artwork, add a layer and leave it selected and unsaved. Edit the Selection actions label in `scene-desk.tsx`. At `bea301a`, Chromium and the Wails 3.1.0 development window both reloaded the scene URL and lost the layer and its selection. With React Fast Refresh enabled, the updated label appeared in both windows with the same scene route, Artwork layer selected and Save artwork enabled. The native run used the private `wails://localhost` origin and an isolated loopback Vite port. [Development workflow and reload boundaries](development.md)

The [Fast Refresh regression](../tests/e2e/fast-refresh.spec.mjs) edits the workspace root in memory and checks the active layer, route and undo history. The import regression narrows the desk while a request is pending and checks both successful completion and retry. The field fixture loads only the shared stylesheet in a separate document.

## Incremental milestones

| Milestone | Deliverable | Exit evidence |
| --- | --- | --- |
| R0 Product definition | Vision, architecture, UX direction and migration plan | Review and accept this documentation |
| R1 React workbench | React + Vite shell, tokens, accessible components, UI subscriptions, interactive fixture-based prototype | World/Scene/Assets navigation, selectable tools/layers, inspector, overlays and resize; browser review at two sizes |
| R2 World workspace | Connect real Go project lifecycle, scene cards and named connections | Existing projects open, world edits persist, transitions retain stable IDs, camera/selection survive navigation |
| R3 Scene workbench | Shared viewport, Canvas 2D renderer, selection, tools and transaction path | Zoom-aligned painting/selection, local previews, one gesture/undo, failed save retains draft; benchmark DOM baseline and Canvas on same fixture |
| R4 Artwork and assets | Restore imports, tile painting, sprites, sampling, erase, move, layer ordering, visibility and deletion; add stamps and stable replacement incrementally | Compose and reopen a layered room, preserve actor IDs and unrelated edits; export to Tiled |
| R5 Geometry and collision | Semantic geometry, shared collision resolver, object footprints, overrides and diagnostics | Inspect and identify blockers, paint override, move object, revise terrain; art changes preserve effective collision |
| R6 Playable scenes | Top-down and platformer preview, replay and entry selection | Complete. [R6 exit audit](#r6-exit-audit) |
| R7 Hardware and integration | GBC viewport and resource diagnostics, engine adapters and optional ROM build/playtest | Complete. [R7 test evidence](#r7-hardware-and-integration) · [PR #33](https://github.com/cliffom/cartquilt/pull/33) |
| [R8 World Map options](#r8-world-map-options) | World start, reusable movement and camera profiles, scene creation defaults, transitions and World checks | Implemented. [Verification scenarios](#r8-verification) · [GitHub milestone](https://github.com/cliffom/cartquilt/milestone/2). |

[Issue #192](https://github.com/cliffom/cartquilt/issues/192) adds single-sheet Tiled import on the artwork desk and in MCP. [Parity coverage](../tests/e2e/mcp-connections.spec.mjs) exercises file validation, stamp painting, undo, save and reopen. [The rectangular stamp regression](../tests/scene-area.test.mjs) covers a 2×3 placement through SceneDocument.

[Issue #193](https://github.com/cliffom/cartquilt/issues/193) adds connected artwork strokes from imported Tiled terrain rules. The [browser and MCP scenario](../tests/e2e/mcp-connections.spec.mjs) exercises equivalent TSX and TSJ imports, pixel previews, keyboard erasing, save and reopen, whole-stroke undo, and preservation of other layers. [Project tests](../internal/project/terrain_paint_test.go) cover edge, corner and mixed matching, variant probabilities, and invalidated stamp identity.

[Issue #239](https://github.com/cliffom/cartquilt/issues/239) adds weighted Tiled variants. The [weighted meadow fixtures](../tests/fixtures/tiled-terrain) and [project tests](../internal/project/terrain_paint_test.go) check selection frequencies, stable neighbors, save/reopen, and dense strokes. The [browser and stdio scenario](../tests/e2e/mcp-connections.spec.mjs) and [desktop live scenario](../tests/desktop-live.mjs) check the selected pixels and the saved weighted stamp.

[Issue #240](https://github.com/cliffom/cartquilt/issues/240) adds Terrain rectangles. The [browser and stdio scenario](../tests/e2e/mcp-connections.spec.mjs) checks snapped previews, neighbor changes, keyboard erasing, Undo, and saved-layer parity. [Project tests](../internal/project/terrain_paint_test.go) cover corner and mixed rules and atomic rejection. The [desktop live scenario](../tests/desktop-live.mjs) checks previewed pixels, draft protection and stale rectangle proposals.

[Issue #241](https://github.com/cliffom/cartquilt/issues/241) adds Terrain-aware contiguous and selection fill. [Browser and stdio tests](../tests/e2e/mcp-connections.spec.mjs) cover bounded pixel previews, perimeter changes, keyboard erase, Undo and saved-layer parity. [Desktop live tests](../tests/desktop-live.mjs) compare fill proposals with headless results. [Matcher tests](../internal/project/terrain_fill_test.go) cover partial stamps and atomic rejection. [Large-fill measurements](terrain-preview-benchmark.md#large-contiguous-erase) cover each preview path.

[Issue #244](https://github.com/cliffom/cartquilt/issues/244) adds 1×1, 3×3 and 5×5 Artwork brush footprints. [Browser and MCP checks](../tests/e2e/mcp-connections.spec.mjs) cover clipped strokes, lines, erasing, and Undo. [Project benchmarks](../internal/project/brush_test.go) measure long, overlapping 5×5 tile and terrain strokes on a 512-cell-wide scene.

[Issue #242](https://github.com/cliffom/cartquilt/issues/242) adds weighted strokes of ordinary tiles and compatible Tiled stamps in [milestone 17](https://github.com/cliffom/cartquilt/milestone/17). [Browser and stdio parity](../tests/e2e/mcp-connections.spec.mjs) covers pixel previews, keyboard placement, cancellation, undo/redo, stamp identity and saved results. [Project tests](../internal/project/artwork_random_test.go) check relative weights, zero exclusions and order-independent strokes.

For v0.9.1, [issue #195](https://github.com/cliffom/cartquilt/issues/195) adds session-local pack filters and matching saved-catalog queries for both MCP connections. [Browser parity](../tests/e2e/mcp-connections.spec.mjs) checks duplicate pack names, stable tile and sprite IDs, search, focus and scene/mode navigation. The [desktop scenario](../tests/desktop-live.mjs) checks live deletion of the selected pack and fallback to All artwork. [Issue #202](https://github.com/cliffom/cartquilt/issues/202) keeps the retraced Terrain preview stable until its next response arrives; the [Terrain parity scenario](../tests/e2e/mcp-connections.spec.mjs) checks delayed pixels, cancellation and one-step undo.

[Issue #198](https://github.com/cliffom/cartquilt/issues/198) groups tile import actions in the Imports menu and keeps the brush name and source visible while browsing. The [Tiled import scenario](../tests/e2e/mcp-connections.spec.mjs) covers long pack names, narrow layouts, import dialog focus and a brush hidden by search. The [Artwork editing scenario](../tests/e2e/artwork-layers.spec.mjs) covers brush selection during hover and keyboard focus.

[Issue #274](https://github.com/cliffom/cartquilt/issues/274) returns the inspector to the current edit after an import. [Before and after](design/reviews/m21-274/) · [Import, paint, adjust two actors and save](../tests/e2e/import-feedback.spec.mjs). The checks also cover duplicate imports, focus after deletion and recovery from an unconfirmed save.

**Browse tiles** opens the source sheet at integer zoom and preserves the brush during search and navigation. The [browser and MCP scenario](../tests/e2e/mcp-connections.spec.mjs) checks the same source geometry in both catalogs, preserves gaps during search, exercises focus and narrow-window suspension, and paints equivalent 16×16 stamps.

[Issue #200](https://github.com/cliffom/cartquilt/issues/200) adds continuous manual stamp painting with footprint spacing, an immediate local preview, and one undo for the drag. The [browser and MCP scenario](../tests/e2e/mcp-connections.spec.mjs) verifies turns, scene edges, cancellation, undo and equivalent stamp placement in one saved edit.

## Pre-R8 Scene editing tools and correctness

Shipped in v0.3.0. The design audit traces the original findings to the released tools and records the remaining follow-ups. [Scene editing audit](design/reviews/scene-workspace/pre-r8-audit.md#outcome-in-v030) · [PR #106](https://github.com/cliffom/cartquilt/pull/106)

The canvas tools and brush shapes share a 6 px icon gap on desktop, with 9 px between a tool icon and an adjacent divider. Blockout, Artwork and Sprites share the same horizontal padding. The first divider has equal gaps between the Sprites tab and the visible border of Select in Blockout, Move in Artwork, or Select in Sprites. Place uses the Brush icon in Sprites. Escape dismisses a staged sprite preview. Touch devices use 44 px wide tool targets. [Toolbar layout checks](../tests/e2e/scene-navigation.spec.mjs)

Blockout and Artwork keep their selection actions in place across tool changes. Copy, Cut, Duplicate and Clear require painted cells in the current selection. Paste requires a matching clipboard and an editable target. Hovering or focusing a disabled selection action explains how to enable it. In Artwork, Move, Brush, Eraser and the brush shapes explain when the active layer needs to be shown or unlocked. The eyedropper prompts the user to show a layer when all layers are hidden, and can sample a visible locked layer. Blockout offers Select for a single painted cell and Marquee for painted cells fully enclosed by a free-drag rectangle. Both move a selection in one undo step. Marquee selections leave empty gaps untouched. Contiguous fill keeps its shape when the palette changes. Escape clears a selection that limits the fill. [Selection action checks](../tests/e2e/scene-authoring.spec.mjs)

Blockout groups marker creation under Markers and guides, where Add at selection uses the selected area. Without a selection, click or drag directly on the scene grid to place a point or rectangle, including on unpainted terrain. Editing an existing item uses the same grid picker and commits the new geometry with Apply changes. Cell info shows values for the hovered tile and keeps Edit buttons anchored to the tile selected by pointer or keyboard. A gold outline marks that tile while the pointer inspects another tile or moves into the sidebar. Escape clears the selection and its outline. The Collision override heading labels the brush picker, and its dropdown opens the menu.

Each Cell info row sizes its label independently. “Solid ground” fits on one line at 1024 and 1200 px with space reserved for the inspector scrollbar. Tile details show a hyphen until a tile is inspected, and Selection shows a hyphen until an area is selected. Actors, Markers and guides, Entrances, and Artwork also show a hyphen when the inspected tile contains none. Browser tests cover hovering and leaving the canvas in all three tabs at 1024 and 1200 px, and returning to a keyboard-selected tile after hovering elsewhere. [Inspector checks](../tests/e2e/blockout-editing.spec.mjs) · [Keyboard and pointer checks](../tests/e2e/scene-touch-editing.spec.mjs)

Reloading or opening a scene URL leaves initial focus to the browser. Opening or switching scenes moves focus to the scene heading. Returning to the World map restores focus to the selected card, which keeps its selection border for both mouse and keyboard users. Across the workbench, keyboard navigation shows focus outlines and pointer navigation suppresses them. Browser Back and Forward restore focus to the card or heading. The ring appears when the editor receives the history shortcut. [History navigation checks](../tests/e2e/scene-navigation.spec.mjs)

The project header reports save progress across Blockout, Artwork, and Sprites. Saving one mode leaves the scene status on Unsaved changes when another mode has pending edits. Browser tests cover that transition in both painting tabs and verify that an interrupted save still reports an unconfirmed outcome. [Mixed draft checks](../tests/e2e/scene-collision.spec.mjs) · [Save recovery checks](../tests/e2e/blockout-saving.spec.mjs)

The World map thumbnail and Scene canvas outline terrain by tile coverage. Browser checks compare two rectangle layouts for the same tapered footprint in desktop and narrow World maps, verify the Scene canvas edges and collision override, and exercise outline width in thumbnails and Playtest at the scene size limits. [Rendering checks](../tests/e2e/terrain-rendering.spec.mjs) · [Issue #141](https://github.com/cliffom/cartquilt/issues/141)

On disposable copies of Threadvale, the production Go service and Chromium exercised a six-tile doorway across Willow Bank and Loom Yard. The author imported two sheets, selected a 2 × 3 brush by keyboard, placed it by touch, sampled the upper artwork with the ground layer locked, and pasted the motif in the other room. Reopening preserved tile and actor IDs, the ground layer lock and the saved scene type. Saving the type from Artwork retained the terrain and artwork drafts. A competing blockout save retained all three tab drafts.

Five Playwright scenarios also cover anchored resizing with an incoming link, canceled clipping, resize undo and redo, object edits at an overlapping cell, pan with a staged sprite, and zoomed keyboard rectangle paint, erase and fill. All five passed at 1024 × 768 with touch emulation. The existing Sluice Walk regressions cover desktop editing, pixel rendering and the narrow-screen boundary. The project checks passed with 52 TypeScript tests and the Go package suites. Repeatable jump tuning continues in R8. [Authoring exercise](../tests/e2e/scene-authoring.spec.mjs) · [Area and decoder tests](../tests/scene-area.test.mjs) · [Milestone 3](https://github.com/cliffom/cartquilt/milestone/3) · [R8 tuning exercise](https://github.com/cliffom/cartquilt/issues/80)

The Sluice Walk checks cover keyboard navigation from Eraser to Freehand and the single-row placement of brush shapes. The selected brush and Terrain palette show the active terrain paint settings. The checks verify that opening Terrain help and showing the selection commands preserve the inspector and canvas positions at 1024, 1280 and 1440 px. A WebKit regression verifies the terrain palette keeps the same bounds when a 14 px scrollbar becomes necessary. [Scene layout checks](../tests/e2e/scene-navigation.spec.mjs) · [WebKit scrollbar check](../tests/e2e/scene-view-webkit.spec.mjs)

Browser checks cover the Move cursor at selection edges, during a drag, and after an invalid artwork drop. A Blockout canvas pixel check distinguishes the pointer and keyboard cell outlines inside a selection. Marker placement checks cover the selected origin, rectangular guide dimensions, saved defaults for single tiles, rows and columns, and keyboard focus on cancellation. Selection command checks cover empty and partially painted selections, Cut, Clear, Undo, and selections over paint on a different artwork layer. [Selection and clipboard checks](../tests/e2e/scene-authoring.spec.mjs) · [Artwork move checks](../tests/e2e/artwork-painting.spec.mjs)

Escape clears the editable selection from the canvas and toolbar in both painting tabs. Erasing the last selected terrain disables Fill selection for pointer and keyboard input. An interrupted anchored resize can recover its saved result and one Undo step, including after a manual retry. [Browser regressions](../tests/e2e/scene-authoring.spec.mjs) · [Resize replay checks](../internal/project/resize_test.go)

## R8 World Map options

The [R8 GitHub milestone](https://github.com/cliffom/cartquilt/milestone/2) tracks the World settings below. The [shared settings contract](https://github.com/cliffom/cartquilt/issues/78) defines persistence and profile inheritance. The Scene inspector shows the effective settings and where they come from. [Ownership decision](decisions/README.md#world-defaults-and-scene-overrides)

| Option | Authored in World | Scene or connection control | Issues |
| --- | --- | --- | --- |
| World entry | Choose the starting scene and its spawn or named entrance for **Play World**. | Scenes own spawn and entrance positions and initial facing. Scene Play can start at a selected entrance. | [#81](https://github.com/cliffom/cartquilt/issues/81) |
| Scene creation | Set width and height in tiles. Offer named presets for dimensions, movement profile choice and starting artwork layers. | Review the preset in New Scene. Dimensions and layers are copied at creation and become editable scene data. | [#84](https://github.com/cliffom/cartquilt/issues/84) |
| Movement | Define named profiles and select the World default. Top-down profiles set walk speed, acceleration, braking, four- or eight-direction movement and diagonal speed normalization. Platformer profiles set horizontal speed, acceleration, braking, air control, maximum fall speed and jump trajectory. Show speed in pixels and tiles per second. Let authors tune the same jump through height in tiles and time to apex, or gravity and launch speed. | Select **Use World default**, select a named profile, or create a named profile from the current one. Tune a room-specific jump by assigning a separate profile. | [#79](https://github.com/cliffom/cartquilt/issues/79), [#80](https://github.com/cliffom/cartquilt/issues/80) |
| Player collision | Set player footprint width, height and offset from the sprite across all scenes. | Scenes own the terrain, placed object footprints and collision overrides around the player. | [#82](https://github.com/cliffom/cartquilt/issues/82) |
| Gameplay camera | Define camera profiles with fixed-room or scrolling follow, a follow dead zone and scene-edge clamping. Choose the World default. | Inherit or select a camera profile independently of movement. A scene can set its own camera bounds. | [#83](https://github.com/cliffom/cartquilt/issues/83) |
| Transitions | Set default arrival facing and velocity carryover. Choose whether the connection editor initially offers a return route as selected. | Each directed exit names its destination entrance and can override facing or velocity. Creating a return route adds a separate directed connection. | [#85](https://github.com/cliffom/cartquilt/issues/85) |
| Organization | Define regions and floors for grouping and filtering the World map. | Assign each scene its region and floor. Arranging a scene card edits its map position only. | [#86](https://github.com/cliffom/cartquilt/issues/86) |
| World checks | Follow directed exits from the World start to find unreachable scenes. Check arrivals against the player footprint and destination collision. | Mark a deliberately isolated scene to acknowledge its reachability warning. A blocked arrival still identifies the affected entrance. | [#87](https://github.com/cliffom/cartquilt/issues/87) |

World View owns editor zoom, thumbnail size and connection-label visibility. Changing these preferences leaves the project revision intact.

### R8 exit criteria

Record the results in the [R8 verification issue](https://github.com/cliffom/cartquilt/issues/88).

- In Lockkeeper’s Crossing, set a World start, launch at the named entrance facing the chosen direction, and use Scene Play from a different room. Follow a one-way exit with a facing or velocity override. Verify an unreachable room, an acknowledged isolated room and a blocked entrance each produce the expected finding.
- In Forest Path, compare the same jump from the same spot before and after tuning gravity. Verify that both jump controls describe the same trajectory. Edit a shared profile and observe the change in two scenes using it. Switch the World default and verify that an explicitly assigned low-gravity room keeps its profile. Repeat the inheritance check with walking speed in a top-down scene.
- Change the creation preset and create a room. Reopen both rooms and verify the earlier room retains its size and artwork. Give the rooms different cameras and a common player footprint, then test doorway clearance, scrolling bounds and region/floor filters.
- Reopen existing projects through the ordinary loader and reproduce their current movement, spawn and collision behavior. Cover saved references and invalid settings in Go and TypeScript contract tests, and exercise the World controls by keyboard on desktop and narrow layouts.

### R8 verification

On December 4, 2026, `npm run check` passed the Go suites and 63 TypeScript tests. The service-backed Playwright suite covers 241 tests, including single-tile clipboard edits and guide placement, renaming a movement profile with a jump height below 0.001 tiles and walking through a newly connected platformer exit with inherited arrival settings. Reproduce the milestone workflows and inspector regressions with `npm run test:e2e -- world-settings.spec`. [Final design review](design/reviews/world-options/README.md) · [Desktop settings](design/reviews/world-options/world-settings-1440x900.png) · [Narrow Play World controls](design/reviews/world-options/play-world-390x844.png)

- **Lockkeeper’s Crossing.** The three-room World options fixture extends Sluice Walk with Pump House and Gauge Tower. Launch at a named entrance facing left, cross the pump door, arrive facing up and carry velocity. Reverse the World start to find the one-way gap. Acknowledging the isolated tower leaves its blocked sill visible. A one-pixel width change clears offset footprints in two rooms. [Fixture](../tests/fixtures/world-options/project.json) · [Simulation and traversal checks](../tests/world-settings.test.mjs)
- **Forest Path.** Retry from the fern bed after editing the jump to four tiles over 0.32 seconds. The measured apex matches the sampled parabola within half a tick of its peak, and the player lands on the branch. An explicit low-gravity room retains its trajectory when the default changes. The tests also replay a directed platformer drop with carried and reset velocity. [Fixed-step checks](../tests/world-settings.test.mjs) · [Service-backed profile editor](../tests/e2e/world-settings.spec.mjs)
- **Persistence and editing.** Go and TypeScript read the same valid manifest and invalid settings cases. Go reopens both legacy fixtures after a scene edit. The MCP adapter rejects a dangling profile and saves valid settings. Reviewing a competing exit edit keeps untouched transition overrides and shows the saved facing and velocity. Clearing World or scene settings survives reopening manifests with repeated, mixed-case keys. New Scene copies preset dimensions and layers. A later preset edit changes the next cabin and preserves the first. [Domain contract](../internal/project/world_settings_test.go) · [MCP adapter](../internal/mcpserver/server_test.go)
- **Play controls and scrolling.** World and Scene Play both show held keyboard and gamepad controls across a room transition. The browser regression overlaps inputs, releases the key and disconnects the controller independently. In a local Chromium run, scrolling for 1.5 seconds after entering a 128 × 32 room with 4,096 terrain regions took 8 ms of style recalculation from either launcher, down from 1,235 ms in World Play and 1,280 ms in Scene Play. Camera offsets now apply to the room alone. Both launchers show measured FPS beside the timer. A browser regression runs animation at 20 FPS, crosses an exit, pauses and resumes while the simulation uses its fixed 60 Hz step. [Play controls](../tests/e2e/playtest-controls.spec.mjs)
- **Keyboard and layout.** At 1440 × 900 and 390 × 844, set an entry by keyboard, reopen and play, return focus to the launcher, filter by region and floor, and navigate to a blocked entrance. View changes preserve the saved revision. At 1024 × 768, duplicate the effective Forest Path profile, tune and retry a jump. Scene Play also exercises Pump House’s fixed camera and pixelated artwork. At all three widths, Chromium and WebKit verify that the map toolbar exposes World settings and Play, that the inspector switches scopes by keyboard while retaining the selected scene, and that the scene settings button belongs to the selected room, keeps its visible border and surface, and restores keyboard focus. [Desktop inspector](design/reviews/world-options/scene-inspector-1440x900.png) · [Narrow inspector](design/reviews/world-options/scene-inspector-390x844.png). [Browser scenarios](../tests/e2e/world-settings.spec.mjs)

## Milestone evidence

- R0 product definition was accepted in [PR #3](https://github.com/cliffom/cartquilt/pull/3).
- R1 fixture workbench was accepted in [PR #4](https://github.com/cliffom/cartquilt/pull/4). [Go, TypeScript and browser checks](https://github.com/cliffom/cartquilt/actions/runs/46240175459)
- R2 browser tests exercise [project creation and reopening](../tests/e2e/project-picker.spec.mjs), [retained navigation](../tests/e2e/scene-navigation.spec.mjs), [World connections](../tests/e2e/world-connections.spec.mjs), and [two writers editing the same actor](../tests/e2e/actor-geometry.spec.mjs) through the Go service.
- R3 browser evidence spans [blockout editing](../tests/e2e/blockout-editing.spec.mjs), [saving and recovery](../tests/e2e/blockout-saving.spec.mjs), and [scene navigation](../tests/e2e/scene-navigation.spec.mjs). Threadvale covers blockout strokes at desktop and narrow sizes, painting after scrolling, whole-stroke undo and redo, save failure and retry, undo after a lost response and rejection of a delayed write, unrelated revision changes, metadata saves with a conflicting draft, recovery when saving a deleted scene’s draft, editing dense terrain and lossless compaction at the region limit, saving during a stroke and canceling a queued save when the stroke is rejected, reopening saved geometry, and retained World navigation. The scrolling benchmark below records the renderer comparison.

- R4 browser evidence spans [tile painting](../tests/e2e/artwork-painting.spec.mjs) and [artwork save recovery](../tests/e2e/artwork-saving.spec.mjs). The real-project Canvas workbench selects a project-local PNG and an existing artwork layer, previews a five-cell stroke at desktop and narrow sizes, undoes it in one step, and saves and reopens it through Go. The tests check the selected layer, the saved blockout, and the existing actor IDs. They also cover saving a corrected draft when a tile asset disappears after an unconfirmed write, including both arrival orders for the delayed write. Conflict tests cover isolating a covered artwork layer in both previews and keeping the comparison inside the scene pane at 390 px with duplicate layer names.

- The R4 sprite-placement slice uses the existing project asset library and Go actor operation. Service-backed browser tests cover zoomed and scrolled placement, saved coordinates and actor IDs, and preservation of existing scene data after reopening. They also cover lost placement, undo, and redo responses, stale saves with a retained preview, and placement undo after local and concurrent inspector moves.

- The R4 Tiled export slice downloads the last saved scene from the real-project workbench and leaves working drafts in place. The service-backed browser test opens the ZIP and checks the map revision, artwork tile, blockout coordinates, actor ID and position, and referenced tileset and PNG entries.

- The R4 PNG import slice makes 8×8 tilesheets and single-sprite PNGs available from the real-project Scene desk. The service-backed browser test imports both over an unsaved stroke, checks undo and redo, then uses the imported assets and reopens the scene.

- The R4 GBC Atlas slice accepts a PNG and its matching v1 `.atlas.json` from the same form. The service-backed browser test verifies validation in the form, undo and redo across import, and reopening a painted atlas tile and placed sprite frame with the original blockout and animation metadata intact.

- The R4 artwork correction slice samples tiles from the selected layer and erases from that layer in a single undoable stroke. A service-backed browser test checks the revealed lower-layer pixels during erasing, whole-stroke undo and redo, and persistence with the original lower layer, blockout, and actors intact.

- The R4 tile movement slice moves the painted cells inside a rectangular selection on the active layer. A service-backed browser test checks an overlapping move, rejection of a drop onto unrelated same-layer artwork, whole-move undo and redo, and reopening with the other layers, blockout, and actors intact.

- The R4 layer ordering slice raises or lowers the active artwork layer and keeps it selected by ID. A service-backed browser test checks the visible tile and selected layer through undo and redo, then reopens the saved stack with both layers’ artwork, blockout, and actors intact.

- The R4 actor removal slice removes a saved actor from the Scene inspector through the existing Go operation. Service-backed browser tests check canvas and inspector removal, whole-operation undo and redo, restoration of the original record and draw order, and reopening with other actors, artwork, and blockout intact. They also cover a lost removal response.

- The R4 layer controls slice lets the workbench reveal saved hidden artwork and delete a layer. Service-backed browser tests cover Canvas pixels at 390 px, one-step undo and redo, save retry, and reopening with the original blockout, actors, and unrelated layers intact.

- The R4 exit audit at `849afe2` passed all 87 browser tests. Service-backed coverage spans project opening and creation, layered tile editing and import, actor placement and removal, draft recovery and a saved Tiled export. It verifies that blockout, actor IDs, and other authored data survive saving and reopening.
- The cutover serves the real-project workbench at `/` and existing `/projects/{slug}/` URLs. The promoted-route browser test opens Threadvale, saves a blockout, paints two artwork layers, undoes a complete stroke, places a sprite, returns to the same World camera and selection, reopens the bookmark, and validates the Tiled map and referenced assets. Fixture preview remains available in Vite development. Interactive playtest returns in R6.
- Cutover regressions cover removing scenes and connections through the World inspector, including protection for destinations with incoming exits. The Blockout inspector lists existing markers and guides below its add button. It creates, edits, and removes them through the same undo and save path as terrain.

- The first R5 slice shares top-down terrain collision between the simulator and the real-project Canvas. The Collision overlay identifies blocked cells from the current blockout draft. Service-backed browser coverage checks the terrain source before and after artwork painting, terrain erasing, Undo, and reopening.

- The second R5 slice adds optional blocking footprints to placed actors. The simulator and overlay use the same cell coverage, and the overlay can show an actor and terrain on the same cell. Browser coverage moves a crate across open and blocked terrain, checks undo and redo, and reopens the saved footprint. The simulator test checks a footprint that straddles two cells.

- The Blockout inspector offers per-cell collision overrides for Top Down 2D and Platformer scenes. The toolbar Brush and Eraser switch back to editing terrain. Force open and Force blocked take precedence over terrain in both profiles, including one-way platform faces, and over actor footprints in Top Down 2D, and the overlay identifies both the override and its underlying sources. Browser coverage verifies whole-stroke undo, clearing, failed-save recovery, reopening with unrelated scene content intact, and exporting saved overrides to Tiled. The simulator verifies the same precedence.

- The fourth R5 slice classifies platformer terrain as solid, one-way landing, or open. The axis sweep stops at solid faces and catches downward crossings of one-way top edges. Service-backed browser coverage checks directional classification during painting, Undo, Redo, and reopening.

- The R5 exit audit on `b65d7b7` passed `npm run check` and all 95 browser tests. The merged coverage exercises terrain diagnostics, actor footprints, override painting and clearing, and platformer terrain classification. The shared resolver tests verify movement rules and the browser tests check that artwork and collision edits remain independent across undo, save, and reopen.

- The [post-R5 Scene design review](design/reviews/scene-workspace/README.md) compares the production Sluice Walk workspace at 1440 × 900 and 1024 × 768. Service-backed coverage exercises the same authoring flow at those sizes and 1280 × 720 before interactive playtest returns in R6.

- The service-backed Sluice Walk Artwork test renames an inactive layer, drags it above another layer, verifies the resulting tile composition through Undo and Redo, and reopens the saved layer stack. At 1024 × 768, Escape cancels renaming and returns focus to the layer menu.

- Workbench removal and draft-discard confirmations use the editor’s dialog style. Browser coverage checks Escape and focus return, a tablet-width layer confirmation, connection validation after confirmation, and draft discard without a project revision change.

- Scene switching, Rename, Movement profile, and Tiled export share a header across Blockout, Artwork, and Sprites. Browser coverage switches from Sluice Walk to Pump House, checks keyboard focus and the tablet layout, and verifies that the export note appears with a draft and the ZIP uses the last saved scene. It also changes Movement profile from Artwork and saves it with Blockout.

- Blockout, Artwork, and Sprites share a mode picker and toolbar above the canvas. The Sluice Walk workflow checks keyboard switching, stable tab and canvas bounds, the canvas footer, and the inspector’s Terrain and Layers sections at desktop and tablet widths.

- Scene editing starts at 1024 CSS px of viewport width. Tests cover touch painting at 1024 × 768, retaining an unsaved stroke and camera at 1023 → 1024 px, Fit scene and dialog actions at 1280 × 720, and returning to World at 390 px.

- The tablet Sprites workflow displays Courier over Willow Bank’s artwork, chooses a position by touch, and adjusts it with the keyboard. Tests verify that pointer preview highlights the sprite anchor, the tile cursor appears for keyboard input, and the staged anchor stays put as the pointer moves. They distinguish staging, saving a scene actor, and importing a project asset, and verify undo and redo, draft and camera continuity, and reopening.
- The Sprites toolbar edits individual actors and marquee selections in Sluice Walk at 1024 × 768. Select and Marquee drag in tile steps and preserve each actor’s pixel offsets. Move, erase, paste, and placement each add an undoable draft edit. Place stays active for repeated copies, and Save writes the draft in one revision through the same scene action as MCP. [Browser and MCP parity](../tests/e2e/sprite-tools.spec.mjs)


- The [World workflow design review](design/reviews/world-connections/README.md) covers recognizable square and wide previews, creating and following the first connection, and the responsive New scene dialog on a temporary copy of Lockkeeper’s Crossing.

- World map browser checks cover opening scene actions from a card or sidebar entry, keyboard navigation, and delete confirmation at 390 px. In the packaged macOS app, right-clicking an unselected card opened its menu, Rename targeted that scene, and cancelling restored focus to the card. [World map regression](../tests/e2e/world-map.spec.mjs)
- Service-backed navigation coverage opens a scene bookmark in a fresh browser context, refreshes Sprites, follows browser history between scenes and tabs, and verifies that scene renames preserve links and drafts remain undoable during in-app navigation. Regression cases cover native fragment history, the first visible World map after a Scene bookmark, and the selected URL after scene deletion. Tablet checks exercise canceled touches, a single saved Courier in Sluice Walk with Pump House unchanged, and a suspended rename at narrow widths. A second writer can remove a scene while its staged sprite remains downloadable. Browser tests also cover canceling a refresh during a layer rename and retrying a scene creation after a viewport resize. Go tests check replayed World coordinates, and CI compiles the test packages for 32-bit Linux on x86 and ARM.

### R6 single-room top-down playtest

- The Scene header opens a playtest from the current working scene in Blockout, Artwork, or Sprites. The Go-served Sluice Walk checks cover unsaved terrain and artwork, Force open and actor footprints, staged Courier placement, keyboard and tablet movement, and return to the same camera and tool. One Undo removes the original wall stroke, and the saved revision matches throughout. [Browser capture](design/reviews/scene-workspace/sluice-walk-playtest.gif)

### R6 connected top-down traversal

- The Go-served browser test authors Exit B in Sluice Walk and links it to Entrance A in Pump House. It checks blocked arrival against a destination draft, exact entrance coordinates, movement in the destination, Restart to Sluice Walk, and Return to editor with the saved revision intact. A second test continues through Pump House into Spillway using an unsaved Force open override in Spillway, then returns to the desk and undoes the override.

### R6 platformer playtest

- Play uses the working scene's movement profile. The original [Forest Path](../examples/forest-path/project.json) blockout exercises gravity, solid walls and floors, and jumping through a one-way platform to land on it. The Go-served browser coverage checks keyboard movement, touch jumping at 1024 × 768, Pause, Restart, return with the saved revision intact, and collision against an unsaved wall that remains undoable after play.

- At 1024 × 768 and 1280 × 720, the whole platformer preview and its Game Boy Color controls fit without scrolling. Chromium touch emulation checks that holding either D-pad direction continues after a second finger releases A, and that movement stops on release or cancellation. At 1024 × 768, Sluice Walk fits the same control layout and responds to all four D-pad directions. [Forest Entryway at 1024 × 768](design/reviews/scene-workspace/forest-entryway-playtest-1024x768.png)

- The Go-served browser tests simulate standard gamepad input in Forest Entryway and Sluice Walk. They verify D-pad and left-stick movement, simultaneous movement and jumping, matching on-screen button highlights, and clearing held movement on disconnect. Forest Entryway also verifies that pressing Space jumps with A focused, and that Start and the header playback icon share the same pause state. Playback tooltips appear on hover and keyboard focus.

### R6 replay and timing

- The Go-served Sluice Walk test records Exit B to Pump House’s Entrance A. It replays the recorded inputs before and after painting a tile and verifies that arrival is at tick 20 in both runs with the same final position and duration.
- The Go-served Forest Entryway test records a jump through a one-way branch and its landing. It checks that Pause freezes the clock and that replay ends at the same position and tick on the repainted scene. Both browser tests verify that the draft remains editable and the saved project revision stays the same. The simulator test compares every recorded platformer position through idle time, the jump, both landings, and contact with the wall.
- Forest Entryway browser coverage exercises the live clock, keyboard shortcuts, Record, Replay, Replay again, and Play live at 1024 × 768 and 1280 × 720. It checks that live timing begins with keyboard, emulated touch, or simulated controller input, that pause and restart work, and that the playfield and controller stay in place. [Forest Entryway ready to play](design/reviews/scene-workspace/forest-entryway-ready-1024x768.png) · [Forest Entryway at replay completion](design/reviews/scene-workspace/forest-entryway-replay-complete-1024x768.png)

### R6 exit audit

- **Entry selection.** In a disposable Lockkeeper’s Crossing, keyboard and touch at 1024 × 768 launch Pump House at Entrance A (tile 4, 5). Restart and Record use pixel (32, 40). After repainting a tile, ordinary Play uses the authored spawn and Replay reproduces the entrance, final position and tick. Blocking Entrance A with an unsaved wall produces a named error. One Undo removes the wall after returning to the editor. [Pump House browser test](../tests/e2e/playtest-replay.spec.mjs#L26) · [Recording compatibility tests](../tests/playtest.test.mjs)
- **Movement and timing.** Connected top-down traversal checks destination collision and multi-room arrival. Forest Entryway covers gravity, walls, jumps and one-way landings. Both profiles have first-input live timing and fixed-step replay coverage. [Connected traversal](https://github.com/cliffom/cartquilt/pull/28) · [Platformer movement](https://github.com/cliffom/cartquilt/pull/29) · [First-input timing](https://github.com/cliffom/cartquilt/pull/31)
- **Draft and saved data.** Sluice Walk and Forest Entryway replay after artwork edits with the original endpoint and tick. Returning to the desk preserves the draft and its undo history, and the saved project snapshot and revision match the pre-play values. [Replay after repainting](https://github.com/cliffom/cartquilt/pull/30) · [Draft and revision preservation](https://github.com/cliffom/cartquilt/pull/27)

### R7 hardware and integration

- **Milestone 20 · [#270](https://github.com/cliffom/cartquilt/issues/270).** [Towpath contributor tests](../tests/e2e/gbc-contributors.spec.mjs) match all six IDs with MCP at X 96, correct a contributor from the peak in Sprites, and verify 12 → 10 → 12 → 10 with Undo and Redo. A second run places two Couriers and compares one saved actor batch with MCP on the same starting room. [Before](design/reviews/m20-270/before.png) · [Peak](design/reviews/m20-270/peak.png) · [Selected instance](design/reviews/m20-270/reveal.png) · [At limit](design/reviews/m20-270/limit.png)

- **Viewport and resource diagnostics.** Towpath’s footer split control toggles the 160 × 144 px guide and opens diagnostics above the canvas footer. The chevron shows an over-budget warning while the guide is on, even with the panel closed. At camera (0, 0), the inspector estimates zero objects. At (96, 0), it estimates 24 objects and a peak of 12 on scene scanline 120. Activating the warning marks that line and outlines the six contributors. Moving Dockhand 1 from Y 120 to Y 104 leaves 24 objects and reduces the peak to 10. Undo restores the overage. Browser coverage checks keyboard focus, touch and mouse activation, painting through the overlay, and moving a contributing actor in Sprites while Blockout actor references are hidden at 1024 × 768 and 1280 × 720. [Scrolling fixture](../examples/reedwater-quay/project.json) · [Browser test](../tests/e2e/gbc-sprite-diagnostics.spec.mjs)
- **Direct viewport control.** At 1024 × 768, drag Towpath’s guide from (0, 0) to (96, 0) with diagnostics closed. The footer flags the overage and reopening diagnostics shows 24 objects and a peak of 12. In Sprites, moving Dockhand 1 to Y 104 clears the warning without moving the camera. Browser checks cover the handle at 300%, the mouse border at 200%, touch cancellation and release, arrow steps, editing just inside the frame, and a staged sprite through camera movement. At 800% zoom the focused grip stays in view during keyboard movement. The coordinates appear above the footer during drags and keyboard nudges, including at 100% zoom in a four-tile-wide room. A 1 × 1 room accepts paint across its fixed guide. In Chromium, a one-pixel nudge in a 40-room Towpath project reduced blockout serializations from 88 to 8. [Browser test](../tests/e2e/gbc-viewport-drag.spec.mjs)
- **Engine export.** Scene actions downloads the saved revision’s standalone GBDK source ZIP, including the resolved top-down collision grid and player spawn. The browser test verifies the revision, keeps an unsaved paint stroke undoable, and checks that the saved project is unchanged. The adapter covers one top-down blockout up to 32 × 32 tiles. [Go collision checks](../internal/project/gbdk_test.go) · [Build steps](editor-guide.md#export-a-playable-gbdk-blockout)
- **Compiled target.** Built the browser download with GBDK-2020 4.6.0 and ran the 32 KiB CGB ROM in PyBoy 2.9.0. It reached the same checkpoints as the browser simulator with the same directional input counts. From spawn (16, 64), Right 220 stops at (192, 64). A frame-by-frame check confirms one pixel of movement per frame as the camera starts and stops scrolling. Down 8 and Right 100 pass through the Force open gap to (248, 72). Down 100 stops at (248, 112). Left 100 and Down 100 end at (148, 168). The camera reaches X 96 and Y 48, the two scroll limits. From spawn, 16 ticks of Up + Right reach (32, 64), and 16 ticks of Down + Left return to spawn. Holding Left + Right + Down for 8 ticks reaches (16, 72). A 1 × 1 export displays wall tiles beyond its playable floor. The cartridge renders placeholder tiles and one player sprite. The inspector’s counts describe the authored dockhands. [Runtime source](../internal/project/gbdk/main.c) · [PyBoy movement checkpoints](../tests/gbdk/towpath.py)

### R3 scrolling renderer benchmark

Measured the legacy DOM scene and Canvas workbench from `1f9aab1` using the same generated **Scrolling Yard** project and the production Go loader. The scene is 384 × 192 tiles (3,072 × 1,536 px) with 3,072 terrain rectangles. It contains terrain and the tile grid only. To reproduce the archived comparison, run `npm run benchmark:renderers` at [6021913](https://github.com/cliffom/cartquilt/commit/6021913) with Playwright Chromium installed.

The run used headless Chromium 156.0.8078.4 (Playwright 1.64.1) on an Apple M4 Max running macOS 27.2.1. Both editors used a 640 × 480 scene viewport at 1× (device pixel ratio 1) in a 1440 × 900 browser window. After 45 warm-up updates, each measured run requested 180 camera updates from (96, 64) to (2,256, 784), advancing 12 px horizontally and 4 px vertically per animation frame. The harness alternated renderer order and opened a fresh page for each of five runs per renderer. It updates the legacy plane transform directly and uses the workbench's native scrolling and redraw path. The final camera position and Canvas terrain pixels are checked each run. The harness counts synchronous Canvas redraws at requested offsets within the frame-sampling interval and reports how many distinct requested offsets were redrawn.

The comparison uses both editors’ styling at the benchmark revision. The legacy DOM uses CSS borders and hatching for blocked and hazard terrain. Canvas renders those regions with flat fills. The timings capture both the rendering paths and these styling differences.

| Metric (median of five runs) | Legacy DOM | Canvas workbench |
| --- | ---: | ---: |
| Requested camera updates per run | 180 | 180 |
| Completed Canvas redraws at requested offsets | — | 179 |
| Distinct requested offsets redrawn by Canvas | — | 179 |
| Scene DOM descendants | 3,076 | 3 |
| Frame callback interval p50 | 16.7 ms | 16.7 ms |
| Frame callback interval p95 | 16.7 ms | 16.8 ms |
| Callback intervals over 25 ms | 0 | 0 |
| Main-thread task time per run | 352.06 ms | 217.02 ms |
| JavaScript time per run | 0.64 ms | 104.74 ms |
| Layout and style recalculation time per run | 9.89 ms | 0.00 ms |

Canvas redrew 179 of 180 requested offsets in each of the five runs. On this path, Canvas used 38% less median main-thread task time and spent more time in JavaScript. Main-thread task time ranged from 334.35–372.13 ms for DOM and 196.42–222.35 ms for Canvas. All ten runs had zero callback intervals over 25 ms. The Chromium task-time counter includes script and layout/style time. Callback intervals measure browser scheduling cadence. The benchmark covers steady-state geometry scrolling. GPU and compositor work, input-to-display latency, startup, editing, and artwork-heavy scenes are outside its scope.

## R1 implementation boundary (historical)

Expose the React workbench through an opt-in preview entry point while the existing editor remains the default. Use fixture data through a replaceable project-service interface; no project writes, parallel persisted schema or duplicated production API. Demonstrate working selection, navigation, overlays and resizing; clearly identify simulated or unavailable actions. Use the existing project sample assets or original fixtures. Keep all existing behavioral checks running. Promote migrated workflows only after their real-service acceptance checks pass.

## Cross-cutting work

Introduce unified operations, history and persistence across R2–R5, beginning in R2 with a two-writer actor edit conflict test. Reuse project validation and existing revision checks. Preserve working drafts and operation ordering. Maintain legacy project decoding and update Go, TypeScript and contract tests together. MCP remains usable during the migration; extend its proposals only through shared operation semantics. R2–R6 retain the connected-world proposal and conflict/reconciliation acceptance scenario in the [plugin delivery plan](codex-plugin.md).

The proof-of-concept editor remained available until the R4 exit audit passed. Maintain Go, model, and browser checks for the supported workflows. Link implementing PRs and test evidence before marking milestones complete. Review actual browser interactions, keyboard workflows and visuals alongside tests.

The two-room MCP workflow previews both endpoints at a saved revision and commits them together. The browser regression creates both rooms over stdio, rejects a proposal after an editor save, saves an outstanding blockout draft across a successful apply, then reopens the scene and walks to the reviewed entrance. [Issue #49](https://github.com/cliffom/cartquilt/issues/49) · [Plugin workflow](codex-plugin.md#connect-two-rooms) · [Regression](../tests/e2e/mcp-connections.spec.mjs)

## macOS desktop prototype

The Wails prototype packages the existing editor and Threadvale for Finder launch. On Apple silicon, the packaged window created a writable starter, saved Willow Bank terrain, reopened it from Recents, imported PNG artwork, and exported a Tiled ZIP. Native quit and reload share draft protection. Detached drafts can be recovered through a native JSON save panel. A tester reported that their 8BitDo controller worked perfectly during native playtesting. [Native acceptance procedure](macos-prototype.md) · [Issue #44](https://github.com/cliffom/cartquilt/issues/44)

The native scene export pilot uses a generated Wails binding. The desktop race suite compares Tiled and GBDK ZIP entries and contents with browser downloads from two same-named projects with different saved scenes. It covers cancellation, a busy panel, unknown projects and scenes, and preservation of an existing export on failure. Chromium exercised browser downloads at 1440 and 1024 px, and both formats exported through Air/Vite without loading the Wails runtime. The macOS bundle built and passed signature verification. On macOS 27.2.1, the signed app exported Towpath from two same-named Reedwater Quay projects with different terrain. Both native formats matched the corresponding browser ZIP entries and contents, and the exported tilemaps and collision headers differed between projects. Cancel wrote no file, Escape dismissed a fresh sheet, and a missing player spawn produced a visible error while the existing GBDK ZIP retained its SHA-256 digest. [Adapter tests](../cmd/cartquilt/desktop/export_test.go) · [Packaged export check](macos-prototype.md#native-scene-export-pilot) · [Issue #46](https://github.com/cliffom/cartquilt/issues/46)

In the signed macOS 27.2.1 app, Browse selected a folder for Open and combined a selected parent with the name in Create. Escape preserved each draft path and returned focus to Browse. Cancelling starter creation returned focus to its button. A new Threadvale opened Willow Bank with its artwork and reopened from Recents after relaunch. Choosing the same parent again produced a visible error and preserved the manifest digest. The desktop race suite covers quit and reload during creation, creation during a pending window action, and cancellation during folder selection. [Desktop workflow tests](../cmd/cartquilt/desktop/handler_test.go) · [Window guard tests](../cmd/cartquilt/desktop/leave_test.go)

The full-window launcher was exercised in the packaged macOS app. Open and New presented native sheets, Escape restored button focus, creation opened an empty World, and selecting a legacy JSON manifest opened its World directly. A packaged follow-up opened an extensionless manifest and created a project after correcting a name occupied by a regular file. The native sheet retained the parent and name on retry and the original file retained its contents. With keyboard activation, typing a single letter replaced the selected default name on first open and the conflicting name on retry. Escape returned focus to New Project. The launcher regression checks the two-button first launch at 1200 × 800, cancellation and focus, and reopening a recent project at 390 × 480. The desktop race suite covers occupied destinations, cancellation, and quit/reload during creation. [Issue #74](https://github.com/cliffom/cartquilt/issues/74) · [Launcher regression](../tests/e2e/project-picker.spec.mjs) · [Desktop tests](../cmd/cartquilt/desktop/handler_test.go)

In the packaged macOS switcher, both project actions opened their native sheets. Escape returned focus to the initiating action, then to Switch project when the dialog closed. The native Save sheet selected the default project name in both compact and expanded layouts. An occupied file and an occupied folder each prompted for a different name, and a new name opened an empty World. Browser tests cover opening a recent project directly, cancelling a pending switch, and reaching the actions at 390 px. [Switcher regression](../tests/e2e/project-picker.spec.mjs)

### Apple silicon preview distribution

The first published preview passed the desktop tests and Gatekeeper assessment on macOS 26.7.2. A separate download matched GitHub’s SHA-256 digest. Its extracted arm64 app passed strict signature verification and ticket validation, and Gatekeeper accepted it as Notarized Developer ID. A tester confirmed the Finder launch and saved edit on a second Mac. [Release run](https://github.com/cliffom/cartquilt/actions/runs/47030543092) · [Release procedure](macos-preview.md) · [Issue #50](https://github.com/cliffom/cartquilt/issues/50)

| Tag | Prerelease ZIP link | Second Mac model and chip | macOS version | Finder launch | Willow Bank edit after relaunch from Recents |
| --- | --- | --- | --- | --- | --- |
| `v0.1.0-preview.2` | [Apple silicon ZIP](https://github.com/cliffom/cartquilt/releases/download/v0.1.0-preview.2/Cartquilt-v0.1.0-preview.2-macos-arm64.zip) | MacBook Pro (M1 Max) | 27.2.1 | Passed | Passed. The Willow Bank edit persisted after quitting Cartquilt and reopening Threadvale from Recents. |

The macOS release regression builds both a preview and the configured final app, checks their bundle versions and signatures, and exercises the GitHub publication flags. The v0.3.0 release workflow signed and notarized build 8, verified the extracted app with Gatekeeper, and published the Apple silicon ZIP. [Published release](https://github.com/cliffom/cartquilt/releases/tag/v0.3.0) · [Release run](https://github.com/cliffom/cartquilt/actions/runs/47439853472) · [Release regression](../tests/macos-release.sh) · [Release procedure](macos-preview.md)

## Release acceptance

Design and play a top-down river crossing and an original GBC platformer forest scene using placeholder geometry; compose final artwork from imported assets, verify identical collision and traversal, connect scenes, inspect hardware constraints and export to a developer-owned engine.

## Deferred

Full visual scripting, native tracker/audio production, full pixel-art application, general-purpose runtime/debugger, broad GB Studio parity and cloud collaboration. Reconsider only when the core authoring loop proves valuable and a concrete workflow warrants expansion.

## Foundation cleanup

- [Actor draft recovery (#55)](https://github.com/cliffom/cartquilt/issues/55). The [browser regressions](../tests/e2e/actor-geometry.spec.mjs) lose a footprint save response, then delete or resize Willow Bank on disk. They inspect and download the original actor edit with its write ID and base revision, cancel discard, and explicitly discard it. A stale Save followed by resize retains the current actor form entries, including corrections typed after rejection. When Save and Undo both lose their responses, inspection and download preserve each submission’s intent and revision, including the cancellation flag. The browser checks cover both arrival orders at the service. The [model tests](../tests/model.test.mjs) exercise pending and confirmed removals across both kinds of scene replacement.

- [Snapshot refresh (#61)](https://github.com/cliffom/cartquilt/issues/61). Layer retries, actor review, and World position recovery read a decoded snapshot into the open workspace. The [refresh benchmark](../scripts/benchmark-snapshot-refresh.mjs) exercises Review latest with 40 rooms of 32 × 32 cells and 1,024 single-cell terrain regions per room. On Node 26.13.1, macOS arm64, the median of seven runs after three warmups fell from 47.1 ms to 14.6 ms. Full-scene clones per refresh fell from 80 to zero, and all 40 live documents retained their identity. Timing includes parsing an in-memory JSON response, decoding, and reconciliation. The TypeScript test suite runs the benchmark and checks the saved revision, document identity, and zero full-scene clones on every refresh. Run `npx tsc` and `node scripts/benchmark-snapshot-refresh.mjs` to repeat the measurement.

- [Artwork import metadata (#56)](https://github.com/cliffom/cartquilt/issues/56). The [catalog regression](../internal/project/artwork_import_test.go) reopens a project after a second PNG import and reads both tile images. It checks that the original pack retains its artist credit and its asset retains the exact integer 9007199254740993. The same checks cover legacy catalog key casing and manifests containing two spellings, where the loader uses the last entry. Duplicate and stale imports leave the manifest byte-for-byte intact.

- [Loose tile coverage on restore (#57)](https://github.com/cliffom/cartquilt/issues/57). The [HTTP regression](../internal/editor/project_routes_test.go) tries the same one-cell placement with the revision flag true, false and omitted. Each request preserves the revision while the PNG is missing and succeeds once the file exists. The [project test](../internal/project/artwork_test.go) checks edits within saved coverage, and the [browser test](../tests/e2e/artwork-saving.spec.mjs) deletes, undoes and reopens a layer whose PNG is missing.

- [Project directory and manifest aliases (#58)](https://github.com/cliffom/cartquilt/issues/58). The [HTTP regression](../internal/editor/project_alias_test.go) opens Threadvale through its folder, a directory symlink, and a manifest-file symlink. All three share one project URL and revision, and serve the same loose sprite, legacy sprite, and backdrop bytes as the Tiled archive. [Project tests](../internal/project/artwork_test.go) check relative and absolute legacy image links inside and outside the project. [Manifest tests](../internal/project/manifest_test.go) verify the edit and export destination after a directory link followed by `..` and early rejection of binary files. [Concurrent writers](../internal/project/scene_test.go) exercise the lock through both a shared path and a manifest alias.

- [World coordinate bounds (#59)](https://github.com/cliffom/cartquilt/issues/59). The [service contract test](../internal/editor/project_routes_test.go) duplicates a scene into the last available position, rejects another add or duplicate, and reopens the same revision before saving an explicit position. The [browser decoder test](../tests/model.test.mjs) reads the boundary coordinates from that HTTP snapshot. [Project tests](../internal/project/scene_test.go) identify the scene that contains the original coordinate error, including manifests with duplicate World or scenes fields. CI runs the Go boundary cases on 32-bit Linux as well.

- [Blockout marker identity (#60)](https://github.com/cliffom/cartquilt/issues/60). The [MCP regression](../internal/mcpserver/server_test.go) previews a batch with two identical notes twice, checks the manifest bytes, and compares the complete previewed and saved layers. Retrying the original apply and submitting a competing stale proposal preserve the saved revision. A follow-up edit moves one note by its previewed ID.

- [Editable examples and regression fixtures (#62)](https://github.com/cliffom/cartquilt/issues/62). The [example smoke test](../internal/project/manifest_test.go) opens each shipped project through the ordinary loader and decodes the backdrops, actor sprites, and tiles referenced by its scenes. A regression removes a backdrop or sprite from a temporary Threadvale copy and checks that the smoke test identifies the missing PNG. Scenario tests use the [bundled Threadvale template](../internal/project/threadvale) and [shared test fixtures](../tests/fixtures). In a scratch checkout, adding a third Threadvale scene and lowering the Forest Path ground by one tile preserved the HTTP contract, platformer simulation, and browser scenarios. [PR checks](../.github/workflows/pr-checks.yml) also run the regression suites with the editable examples moved aside.

- [Browser specs by workflow (#63)](https://github.com/cliffom/cartquilt/issues/63). The 161 workbench scenarios now live in 20 [workflow specs](../tests/e2e). Playwright discovery before and after the move produced the same 177 suite-qualified titles across the full browser suite. All 177 passed locally with four workers using the [CI configuration](../tests/playwright.config.mjs).

## Windows x64 desktop preview

[PR #123](https://github.com/cliffom/cartquilt/pull/123) shares the editor and Wails services across WKWebView and WebView2. Windows CI exercises the release CLI, MCP initialization and launch and close of the extracted executable. A separate instrumented WebView2 host exercises editor saves. The [Windows acceptance procedure](windows-preview.md) covers the Explorer launch, native controls, exports and save after relaunch. Published-tag verification and clean Windows 11 observations are pending in [#117](https://github.com/cliffom/cartquilt/issues/117) and [#118](https://github.com/cliffom/cartquilt/issues/118).

## Milestone 6 verification

The Scene selection toolbar receives command availability and dispatches against the active selection. The [authoring scenarios](../tests/e2e/scene-authoring.spec.mjs) exercise locked layers, mismatched clipboard contents and undo. The [canvas menu scenarios](../tests/e2e/canvas-context-menu.spec.mjs) continue to exercise commands at the captured tile.

Project switching, artwork layer rename and settings share the native HTML dialog lifecycle. At 390 px, an unfinished rename survives suspension and a pending settings save can finish while its dialog is hidden. At 1024 px, Cancel returns focus to the layer Actions summary. [Layer workflows](../tests/e2e/artwork-layers.spec.mjs) · [Settings workflows](../tests/e2e/world-settings.spec.mjs) · [Project switching](../tests/e2e/project-picker.spec.mjs)

The [menu pilot](decisions/README.md#collision-override-menu-primitive) compares the shipped picker with Radix in WKWebView and WebView2. On macOS, cancelling the Wails New Project sheet restored the World settings launcher. Opening settings focused the section selector, and Escape returned to the launcher. Layer rename selected the current name and Escape restored the layer Actions summary. The [Windows native workflow](../tests/windows-preview.mjs) covers file-panel cancellation, settings saves, rename validation and picker navigation in the Wails host.

## GitHub milestone 7 · Workbench dialog lifecycle

| Dialog | Outcome and browser evidence |
| --- | --- |
| Blockout markers and guides | Adopted the shared hook. A duplicate player spawn keeps the selected type, label and validation feedback through a 390 → 1024 px suspension. Escape and Cancel return focus to the marker. Applying an edit produces one undo step. [Blockout editing](../tests/e2e/blockout-editing.spec.mjs) |
| World edits | Adopted the shared hook for scenes, actors, entrances and exits. Editing focuses the initial field and deletion focuses Cancel. Checks cover dirty tracking, Escape during a pending save, rejected drafts, lost responses and multi-step connections. [World forms](../tests/e2e/world-map.spec.mjs) · [Connections](../tests/e2e/world-connections.spec.mjs) · [Actor recovery](../tests/e2e/actor-geometry.spec.mjs) |
| Scene playtest | Retained its run-specific lifecycle. Checks cover focus on launch, Escape in shortcut help, return to the editor, focus on Play live at replay completion and keyboard movement after resuming. [Playtest and replay](../tests/e2e/playtest-replay.spec.mjs) |
| GBC diagnostics | Retained the persistent dialog. The footer trigger, Escape, Close and backdrop clicks are exercised in WebKit, including opening View with its summary focused. [Diagnostics](../tests/e2e/scene-view-webkit.spec.mjs) |
| Scene Play focus | Escape and Close playtest return keyboard focus to Play scene at 1024 and 1440 px in the production editor. [Editor foundation scenarios](../tests/e2e/editor-foundation.spec.mjs) |

[Lifecycle decisions](decisions/README.md#workbench-dialog-lifecycles) · [Milestone issues](https://github.com/cliffom/cartquilt/milestone/7)

## Dense artwork persistence

The release editor and MCP share a whole-stack artwork save. The [dense fixture and profiles](artwork-save-benchmark.md) track save latency, Go allocation and desktop footprint across repeated edits and scene switches. The [browser and MCP regressions](../tests/e2e/dense-artwork-saving.spec.mjs) cover paint, undo, redo, revision guards and bulk restore parity.
