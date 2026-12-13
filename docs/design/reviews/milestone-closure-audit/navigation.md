# Inspector, navigation and connected rooms

## Independent assessment

The strongest evidence for #272–279 is a reproducible sequence across two editing desks, two browser engines and an independent stdio client. Editing survived a room change, export, rejected return route, cancellation and a separate connection commit. The principal weakness is identifying an existing destination after finding it in a crowded project.

[Milestone 21](https://github.com/cliffom/cartquilt/milestone/21) merits **closure justified with tracked follow-up**. Its 12 issue criteria are verified in their specified scope. N2 belongs to [#319](https://github.com/cliffom/cartquilt/issues/319). The original CQ-20 also requires attended checks. [Milestone 22](https://github.com/cliffom/cartquilt/milestone/22) merits **closure justified** for its 12 criteria. Its search and paired-creation requirements end before the existing-entrance workflow in N1. That distinction matters to release readiness.

The GitHub timelines identify PRs #305, #304, #303, #306 and #310, #308, #307, #309 respectively as the closers. No issue discussion, inline review thread or formal review was returned for this group. The PR descriptions include accounts of independent review. Those are author reports. Archived measurements often concern different trees, including #276's initial draft and #279's two-room example. Results below use the combined revision.

## Method and evidence

On 2026-12-13 I used the Go release build at `0918591b662bf4b99e83b92b1bfb91a6c8c7e4de` from the repository root on macOS 27.2.1 (26B131), arm64, Node 24.22.1 and Go 1.27.5. Playwright Chromium 156.0.8078.4 and WebKit 27.2 ran headless with a CSS device pixel ratio of 1, normal page zoom and fresh contexts. WebKit used Option+Tab on macOS to include buttons. I used an isolated loopback port per run, temporary copies of Threadvale, the repository's pump-house generator, and a separate process running the built executable with `-mcp`. The launch, project-open, canvas gesture and MCP transport helpers come from the test suite. The sequence and observations are specific to this audit. No attended use, physical scaling, native assistive technology or packaged app behavior is inferred here.

* [Chromium journey](navigation/chromium-trace.json) and [WebKit journey](navigation/webkit-trace.json) include focus order, toolbar and plane geometry, exported filenames, full manifest and archive SHA-256 values, destination labels and values, saved endpoints and replay events.
* [Chromium inspector](navigation/chromium-inspector.json) and [WebKit inspector](navigation/webkit-inspector.json) record disclosure dimensions, field gaps, selection, replacement review and MCP results. [Pixel comparisons](navigation/pixels.txt) use decoded RGB with exclusive right and bottom bounds.
* [Chromium collision](navigation/chromium-mono.json) and [WebKit collision](navigation/webkit-mono.json) record the captions and file hashes. The grayscale check applied a CSS filter to the diagnostic page. The forced colors check used Chromium media emulation alone.

The [combined reproducer](navigation/reproduce.mjs.txt) reran successfully on six more disposable copies. The first iterations of the diagnostic script had an ambiguous test locator, assumed every scene serialized empty exits and read a disabled Save button as proof of completion. The rerun scoped the locator to the sidebar, handled omitted fields and waited for the file hash to advance. The application and repository tests were unchanged. To repeat from the repository root after installing the repository dependencies, browser builds and building the release-backed E2E executable, use the following commands. The script leaves the temporary fixtures in the OS temporary directory.

```sh
evidence=docs/design/reviews/milestone-closure-audit/navigation
OUT=$(mktemp -d)
export OUT
node --input-type=module < "$evidence/reproduce.mjs.txt"
cp "$evidence/compare.py" "$OUT/"
(cd "$OUT" && python3 compare.py)
```

The comparison script uses Pillow (12.3.0 here). The contained PNGs represent a subset of the captured screens. Compare the two option crops and the three tab strips **within** a run. Full PNG compression, fonts, random IDs and temporary projects can vary between runs.

## Results across workflows

| Check | Result and consequence |
| --- | --- |
| Toolbar and fit, clean scene | Forward and reverse required three stops on both engines at every size. From Blockout, Select / move → Undo → canvas. Escape from unavailable Cut returned the 2 px outline to Selection options. The 48 px toolbar held at 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080. The 20 × 14 plane measured 640 × 448, 800 × 560, 960 × 672 and 1120 × 784 respectively. |
| Collision | [Before](../m21-273/before-mono.png), [milestone](../m21-273/after-mono.png), [current Chromium](navigation/chromium-mono.png), [current WebKit](navigation/webkit-mono.png). A square, ring, cross and top bar distinguish solid, forced open, forced blocked and landing-only cells. Leaving tile (2,6) through the margin retained its causal readout in Cell info. The manifest SHA-256 stayed at `2b7e88c4…`. The release-backed effective-collision tests also compare wall crossing and one-way landing against stdio Play. |
| Inspector | World view and Cell info both passed the painted Inter label check. Both had 32 px summaries, an 8 px trailing icon inset and 2 px keyboard outline. Measured gaps were 8 px from region to floor, artwork pack to search, search to Brush size, sprite search to results and X to Y. These are representative field groups. They do not establish universal spacing across all dialogs. |
| Selection | At 400% I positioned the Courier at (70,21) and (18,21) pixels. The selected row, two-tone 48 × 64 frame and 2 px focus on Y were distinguishable over pale paving and darker foliage. [Chromium light](navigation/chromium-bright.png) · [Chromium dark](navigation/chromium-dark.png) · [WebKit light](navigation/webkit-bright.png) · [WebKit dark](navigation/webkit-dark.png). N2 concerns an independent mode indicator under forced colors. |
| Import | The four-tile regression asserts immediate retirement before the idle timeout can mask failure, brush and camera retention, field ownership, Undo, Redo, scoped save and reopen. Loss of an Artwork save reply and subsequent import leave persistent recovery feedback. The used pack's change list appears via **Sheet pattern → Update from PNG**, a separate path from Manage imports. The original direct-link suggestion did not ship. The ordinary review works and duplicate room names still present N1. |
| World and Scene lookup | [Original](../release-review/many.png) · [milestone](../m22-276/world-after.png) · [current](navigation/chromium-found.png). At 40% fit the map alone remains poor for long labels. Search provides an effective alternative. Escape returned focus and original card bounds. Typing `pump 32` and pressing Enter opened `pump-32`. Two Down presses on `annex` and Enter opened `pump-34`. The room-search tests also confirm temporary reveals across preserved region and floor filters. |
| Resume | [Original return](../release-review/return-scene.png) · [milestone](../m22-277/after-return.png) · [current](navigation/chromium-resumed.png). A five-cell unsaved paint in room 32 survived switching to Sprites, zooming to 500%, opening room 34 in Artwork and returning through the title picker. The Sprites plane returned to the same position and size. The two-camera and locked-layer fallback cases in room-context additionally compare scroll, specific selection, Undo and snapshot. Browser navigation history intentionally advances. Document history stays untouched. |
| Partial delivery | [Original](../release-review/world-export.png) · [milestone](../m22-278/two-chromium.png) · [current](navigation/chromium-two.png). Clear all disabled export. Enter then Space selected room 22. Filtering for the Annex left one hidden choice. Checking room 34 showed two selected. Only `pump-22.tmj` and `pump-34.tmj` were in the archive alongside corresponding sheets, shared images and the saved manifest. Both browsers and MCP produced archive SHA-256 `40184cea…`. The room 32 draft stayed available. The visible saved-scene search label and hidden count help, but confirming which hidden ID was chosen requires changing the filter. |
| Atomic pair | [Old flow](../m22-279/before.png) · [milestone](../m22-279/review.png) · [current](navigation/chromium-pair.png). From room 22 to 34, return trigger (19,5) overlapped the new entrance. Rejection, a corrected preview and Escape left the original `54a2533c…` manifest unchanged. A new review with trigger (17,5) and Apply wrote both directions at `b82abd3a…`. MCP replay of 60 ticks right and 60 left arrived at ticks 12 and 73. Saving the unrelated draft next wrote `b2c84efc…`, a 5 × 1 blocked span at (4,5), and preserved both links exactly. The new-room scenario separately checks that cancellation leaves the saved room without endpoints. Resume is session-local. |

## Architecture and test interpretation

The full release-backed runs included the following passing cases in the eight primary files. This is a subset of the audit's browser totals. The WebKit run includes only tagged parity cases.

| File under `tests/e2e` | Default | WebKit |
| --- | ---: | ---: |
| toolbar-keys.spec.mjs | 16 | 15 |
| effective-collision.spec.mjs | 10 | 10 |
| import-feedback.spec.mjs | 9 | 9 |
| inspector-layout.spec.mjs | 4 | 4 |
| room-search.spec.mjs | 16 | 15 |
| room-context.spec.mjs | 11 | 11 |
| world-export.spec.mjs | 4 | 4 |
| paired-routes.spec.mjs | 11 | 10 |
| **Total** | **81** | **78** |

* [Workspace](../../../../web/src/model.ts#L2000) keys modes, scroll offsets, selections and retained cameras by room. [SceneDocument](../../../../web/src/model.ts#L721) retains draft and history authority. The session maps require coordinated cleanup on removal, refresh and project switch. The model and room-context regressions exercise ID reuse and Undo after removal. This is a justified cost of restoring work in place.
* [CommandSearch](../../../../web/src/workbench/ui/command-search.tsx) owns text input, entry and cancellation. [The room matcher](../../../../web/src/workbench/room-search.ts) handles whitespace and collisions with generated labels. [World export](../../../../web/src/workbench/world-handoff-dialog.tsx#L43) shares matching but has its own ID set. This preserves checkbox semantics. State stays local until export. The actual duplicate failures are sites that format a name independently, as N1 details.
* The [editor service](../../../../web/src/workbench/world-service.ts#L488) checks dirty endpoints and the reviewed revision. [HTTP](../../../../internal/editor/project_routes.go#L235) and [stdio](../../../../internal/mcpserver/server.go#L196) converge on the [Go pair operation](../../../../internal/project/connection_pair.go#L170). It stages both directions before commit and checks endpoint identity on retry. An unrelated local draft survived the human operation. The Live write policy is stricter. [#237](https://github.com/cliffom/cartquilt/issues/237) covers a broader proposal involving three rooms and geometry. It does not require N1.
* Preview extraction in [world-service.ts](../../../../web/src/workbench/world-service.ts#L509) relies on the new exit being appended last. Current Go staging preserves that order. This is a dependency to retain if the wire format ever reorders endpoints. No wrong preview surfaced. The dense map can obscure part of a dashed route beneath an intervening room, as seen in the current capture. Explicit direction, coordinates and IDs in review still identify both endpoints.
* In the reviewed test diffs, adapting the exact CSS aspect-ratio string for WebKit addresses serialization. The replacement of the old partial entrance expectation with empty endpoint arrays, exact snapshot comparison, focus return and reload strengthens the test. The gallery retains its original checked-state assertion. The painted-label helper allows up to 4 px top/bottom imbalance for glyph metrics. It cannot prove text remains readable at OS text scaling. The collision mask test samples alpha rather than the final image. The grayscale captures and Play checks add complementary evidence.
* A disabled button can mean a request is still pending. File digest polling and full endpoint readback materially improved this audit's own check. The repository's [paired-routes](../../../../tests/e2e/paired-routes.spec.mjs) adds dropped-response retry and byte comparison against an independently operated MCP twin. The [World export test](../../../../tests/e2e/world-export.spec.mjs) checks the archive rather than treating a successful download as sufficient. [Import feedback](../../../../tests/e2e/import-feedback.spec.mjs) checks DOM announcements. Speech remains unverified.

## N1 · Identify same-name rooms when choosing an existing exit destination or reviewing a tileset

**Newly discovered product defect · P1 · M · high confidence · address before public beta.** Related to CQ-06, CQ-09 and CQ-16, [#276](https://github.com/cliffom/cartquilt/issues/276) and [#279](https://github.com/cliffom/cartquilt/issues/279) in milestone 22 (PRs #310 and #309), plus [#274](https://github.com/cliffom/cartquilt/issues/274) in milestone 21 (PR #303). These references identify the adjacent work. The existing-entrance label already used bare names before the initiative. Evidence supports an integration gap, without establishing a new regression.

**Problem and reproduction**

1. In the 34-room fixture give both Pump House Annex rooms a North door with local ID `north`. Select Pump House 22 and use Add exit. Change the Destination entrance between the first two valid choices. Both display “Pump House Annex · North door”. Their values are `pump-33/north` and `pump-34/north`. The displayed text region was identical within each engine. [First](navigation/chromium-first.png) · [second](navigation/chromium-second.png) · [WebKit first](navigation/webkit-first.png) · [WebKit second](navigation/webkit-second.png).
2. Create two exits, North 1 and North 2, at (1,0) and (2,0), choosing one option each. [Saved inspector](navigation/webkit-saved.png) shows the same destination label twice. The trace's `destinations` records different saved room IDs. The software stored the option values correctly. A creator must guess which one to choose.
3. On a fresh fixture, import the two-cell Rungs sheet and paint its first tile in both Annexes. [Manage imports](navigation/chromium-manager.png) offers two identical room names with the same usage count and action. In Sheet pattern, choose Rungs → Update from PNG, replace one pixel in the first cell and Review changes. [The review](navigation/webkit-review-tiles.png) says “Pump House Annex, Pump House Annex”. The inspector traces show both IDs from MCP and identical manifest hashes before preview, after preview and after Cancel. The scope of a shared asset change is harder to verify in the workbench than in stdio.

**Source and expected correction**

Use the full project's shared room labels for existing destinations, saved links and pack usage. Keep IDs available to assistive technology. See [destination options](../../../../web/src/workbench/world-edit.tsx#L71), [incoming and outgoing actions](../../../../web/src/workbench/world.tsx#L1703), [connection captions](../../../../web/src/connections.ts#L16), [pack usage](../../../../web/src/workbench/manage-imports.tsx#L157) and [tileset change rows](../../../../web/src/workbench/tileset-update.tsx#L8). Reuse [connectionRoomLabels](../../../../web/src/workbench/connection-room-labels.ts) or its underlying matcher. Unique names should stay concise. Affected rows can be a subset, so disambiguate against the entire project.

**Acceptance for one proposed issue**

- [ ] With duplicate room and door names, visible and accessible options, incoming and outgoing links, and saved connection summaries identify the right room. Save both choices and reopen. Verify stable destination IDs by inspection and traversal.
- [ ] Pack usage, Open scene actions and the pre-apply review distinguish both namesakes, including a change affecting only one. Match the affected ID set from `preview_tileset_update`.
- [ ] Cover long labels, duplicate names and a name matching a generated label at 1024 × 768 in both engines. Preserve unchanged unique-name behavior, cancellation without writes, saved bytes, endpoint semantics and MCP parity.

**Destination** · New issue under the release follow-up. None of #317–320 or #237 covers semantic room identity. The observed risk is a wrong destination or mistaken approval. No random misrouting, unexpected commit or file corruption was observed.

## N2 · Keep the active editing tab visible when forced colors remove shadows

**Design inconsistency · P2 · S · high confidence in Chromium emulation · verify before desktop sign-off.** CQ-20 and CQ-22, milestone 21, [#272](https://github.com/cliffom/cartquilt/issues/272) and [#275](https://github.com/cliffom/cartquilt/issues/275), PRs #305 and #306.

1. At 1024 × 768 enable Chromium forced colors. Open a clean scene, select Blockout and move focus to Undo. Then activate Artwork and Sprites in turn and Tab into the editing tools.
2. Compare [Blockout](navigation/chromium-contrast-blockout.png), [Artwork](navigation/chromium-contrast-art.png) and [Sprites](navigation/chromium-contrast-sprites.png). The tablist correctly changes `aria-selected`. All three captures have the same RGB bytes for x=0…227, y=85…132, hash `104cc39d…`. Each active tab lost the inset shadow and has zero border. The toolbar still shows a pressed edge and the inspector scope retains its underline. A sighted keyboard user has to infer the active mode from other controls after focus leaves the tablist.
3. [Scene mode styling](../../../../web/src/workbench/scene.css#L114) relies on shadow and fill. The [shared forced-color adjustment](../../../../web/src/workbench/ui/controls.css#L285) targets pressed buttons, while these are selected tabs. The [existing regression](../../../../tests/e2e/toolbar-keys.spec.mjs#L298) checks Brush and Undo alone.

**Correction and acceptance** · Extend [#319](https://github.com/cliffom/cartquilt/issues/319), whose inventory already includes the three selected-tab declarations in [ui-exceptions.json](../../../../scripts/ui-exceptions.json#L36). Give the selected tab a persistent non-color cue owned by the shared interaction styling. After moving focus out, require the rendered indicator to move across the three tabs with selection and remain separate from the keyboard ring and dirty asterisk. Preserve row height and fit. Add an emulated forced-colors regression and repeat on Windows in a contrast theme. Windows behavior is unverified. This needs no additional maintenance milestone.
