# Milestone 25 integrated review

**Closed 2026-12-13.** The [closure decision](../CARTQUILT_AUDIT_PROGRESS.md#closure-decision) records the transfer of outstanding native checks to [#322](https://github.com/cliffom/cartquilt/issues/322) and [#323](https://github.com/cliffom/cartquilt/issues/323). [Milestone 25](https://github.com/cliffom/cartquilt/milestone/25) and #317–320 are closed. The original evidence supports 13 VERIFIED and 4 PARTIAL verdicts. The owner [approved the 15 remaining proposals](../CARTQUILT_AUDIT_PROGRESS.md#consolidated-retention-approval) after the earlier [082 approval](../CARTQUILT_AUDIT_PROGRESS.md#m25-082-approval). [PR #321](https://github.com/cliffom/cartquilt/pull/321) merged into [v0.13.0](https://github.com/cliffom/cartquilt/releases/tag/v0.13.0) with the [label correction](review.md#release-regression-for-001-and-023).

## Acceptance

Reassessment of the [17 original criteria](../milestone-closure-audit/acceptance.md#milestone-25). Evidence below applies to the integrated tree. The [component](review.md#batch-318), [interaction](review.md#batch-319) and [palette](review.md#batch-320) records give the prior failures, comparisons, decisions and tests.

| Criterion | Verdict | Evidence and remaining proof |
|---|---|---|
| 317.1 | VERIFIED | All 164 original keys, locations and caller groups reconciled. No additional allowance. |
| 317.2 | VERIFIED | Each removal has a verified change link. All 16 retentions have owners, limitations, tests, revisit conditions and linked owner approval. |
| 317.3 | VERIFIED | [Inventory](../../WORKBENCH.md#inventory), [register](exceptions.csv), [policy tests](../../../../tests/ui-policy.test.mjs) and [independent probes rerun](policy.json). Duplicate, changed and obsolete occurrences still fail. |
| 317.4 | VERIFIED | Counts published, zero pending decisions and 16 explained occurrences. The checker passed against the unchanged allowance file. |
| 318.1 | VERIFIED | Routine actions migrated, including Zoom, Add, Open, [PNG](081/README.md) and Export. Shared tabs and grouped terrain choices preserve keyboard and fallback behavior. |
| 318.2 | VERIFIED | The owner approved all specialized Button uses, including [082](082/README.md) and the [eleven remaining callers](#owner-approval-package). |
| 318.3 | PARTIAL | GBC and Play Info use WorkbenchDialog. View, Scene actions, Escape, focus, backdrop and menu handoff exercised. Both disclosure uses are approved. [Stock Mac](macos/README.md#stock-package) held Escape closed Info alone. Windows handoff remains open in [#322](https://github.com/cliffom/cartquilt/issues/322). |
| 318.4 | PARTIAL | Desktop and narrow World, suspension and return, pointer, keyboard, scrolling and cancellation passed in browsers. [Stock Mac](macos/README.md#stock-package) restored sheet and World focus. [Foreground host](macos/README.md#overlapping-gestures-and-captures) verified cancellation during capture. Windows [#322](https://github.com/cliffom/cartquilt/issues/322) and physical touch [#323](https://github.com/cliffom/cartquilt/issues/323) remain open. |
| 318.5 | VERIFIED | 27 matched removals including 081. Integrated checks and both browser runs passed. Package gaps recorded below. |
| 319.1 | VERIFIED | Shared menu surfaces, command states, disabled reasons, tab focus, swatches, previews and held inputs. Reversed destructive feedback and overlapping compact hint corrected. |
| 319.2 | PARTIAL | Both tile browser rings are approved. [N2](../../../../tests/e2e/workbench-maintenance.spec.mjs#L97) passed Chromium forced colors. [Mac foreground](macos/README.md#foreground-verification) verified motion and release by key and pointer, plus interruption by Info in the test host. Verify Windows inputs and contrast themes in [#322](https://github.com/cliffom/cartquilt/issues/322). |
| 319.3 | VERIFIED | [Gallery](../../../../tests/e2e/control-gallery.spec.mjs), inspectors, menus, tile search and sheet focus after scrolling and resizing passed across the four desktop sizes. |
| 319.4 | VERIFIED | 40 matched appearance removals. Seven overlapping literals counted only under #320. Checks, comparisons and presentation scope recorded. |
| 320.1 | VERIFIED | Theme roles cover repeated surfaces, borders, shadows, status and error ink. Retired unused modal defaults. |
| 320.2 | VERIFIED | [Rendering comparisons](review.md#batch-320) separate map and connection geometry, overlays, collision alpha and neutral Play materials. No raw literal required. |
| 320.3 | PARTIAL | [Pixel comparisons](pixels.csv), integer fits, keyboard focus, saved and draft states, [failure and retry](../../../../tests/e2e/artwork-saving.spec.mjs) passed in browsers. Stock Mac canvas and layer validation passed. [Foreground error capture](macos/foreground-error.png) shows both error and focus. Windows comparison outstanding in [#322](https://github.com/cliffom/cartquilt/issues/322). |
| 320.4 | VERIFIED | 81 exact literal removals across two changes. Integrated checks and comparison results recorded. |

## Reconciliation

| Category or issue | Original | Pending | Removed | Approved retained |
|---|---:|---:|---:|---:|
| Button | 37 | 0 | 25 | 12 |
| DialogSurface | 2 | 0 | 2 | 0 |
| DisclosureSurface | 2 | 0 | 0 | 2 |
| Control appearance | 42 | 0 | 40 | 2 |
| Literal color | 81 | 0 | 81 | 0 |
| #318 | 41 | 0 | 27 | 14 |
| #319 | 42 | 0 | 40 | 2 |
| #320 | 81 | 0 | 81 | 0 |
| **#317 aggregate** | **164** | **0** | **148** | **16** |

The issue rows regroup the same entries. Opening checker and source were read from a Git archive of `0918591`. Compared the multiset of full key and source line pairs from workbenchFindings with the CSV and the ordered keys with the original JSON array. Compared all seven identity fields with `3874175`. Verified each change against its parent by subtracting allowance multisets in both directions. Each removed key occurs in the linked deletion group and there are no additions. The current checker, allowance file and Retained rows match by full key and multiplicity. Sixteen distinct occurrences, zero surplus or missing. The historical script starts at 179, including 15 earlier retirements outside this milestone.

| Local implementation | Allowances removed | Evidence |
|---|---:|---|
| `2f915a8` · PNG launcher | 1 | [Owner decision](../CARTQUILT_AUDIT_PROGRESS.md#m25-081-approval) |
| `6dddb1f` · Sheet cell follow-up | 0 | [Owner decision](../CARTQUILT_AUDIT_PROGRESS.md#m25-082-approval) |
| `eab1a3f` · Shared commands, tabs, grouped choice and dialogs | 26 | `5cd2be4` · [#318](review.md#batch-318) |
| `a68a657` · Interaction states, focus, policy and overlapping colors | 47 | `688cbff` · [#319](review.md#batch-319) |
| `a196b52` · Semantic palette and overlay checks | 74 | `f7d57a2` · [#320](review.md#batch-320) |
| `24bd85f` · Scene and layer label correction | 0 | [Regression and captures](review.md#integration-correction-for-001-and-023) |
| `c05830a` · Final glyph overhang | 0 | [Release regression](review.md#release-regression-for-001-and-023) |

The original audit, matrix of 123 rows, screenshots, manifests, instructions and 081–082 evidence match the starting tree. All 140 entries in [SHA256SUMS](../milestone-closure-audit/SHA256SUMS) verified. The historical proposal table remains the opening estimate. The counts above are the measured outcomes.

## Owner approval package

The project owner [approved these 15 retentions](../CARTQUILT_AUDIT_PROGRESS.md#consolidated-retention-approval) on 2026-12-13. Links point to the integrated callers. [Component measurements and regression links](review.md#component-decisions-awaiting-owner-review) cover #318. [Art ring comparisons](review.md#batch-319) cover #319. The [register](exceptions.csv) preserves each exact key, accountable role and reassessment trigger. The [separate approval for 082](../CARTQUILT_AUDIT_PROGRESS.md#m25-082-approval) brings the total to 16.

| M25 ID | Maintainer and caller | Constraint and evidence |
|---|---|---|
| 002 | Artwork · [tile](../../../../web/src/workbench/artwork-inspector.tsx#L756) | Plain composition shifted the thumbnail 11px. Preserve [pointer and brush return](../../../../tests/e2e/artwork-stack.spec.mjs). |
| 003 | Asset picker · [sprite](../../../../web/src/workbench/artwork-inspector.tsx#L968) | A 44px row grew to 53–57px. Keep separate image, caption and check columns for [placement](../../../../tests/e2e/sprite-placement.spec.mjs). |
| 004 | Scene · [marker grid](../../../../web/src/workbench/blockout-elements.tsx#L209) | A label groups three positioned children. Keep direct [area selection and feedback](../../../../tests/e2e/scene-view-webkit.spec.mjs#L131). |
| 005 | Connections · [destination grid](../../../../web/src/workbench/connection-tile-picker.tsx#L78) | The preview lost its height. Preserve [coordinate conversion](../../../../tests/e2e/world-connections.spec.mjs#L70). |
| 006 | GBC diagnostics · [peak row](../../../../web/src/workbench/gbc-diagnostics-panel.tsx#L71) | Label layout moved the [crosshair](../../../../tests/e2e/gbc-contributors.spec.mjs) 72px and shortened the row. |
| 008 | GBC diagnostics · [grip](../../../../web/src/workbench/gbc-viewport-guide.tsx#L115) | Shifted glyph or taller target. Preserve [drag without painting](../../../../tests/e2e/gbc-viewport-drag.spec.mjs). |
| 012 | Scene · [actor position](../../../../web/src/workbench/object-position.tsx#L45) | Keep independent preview and footprint children for [drag and nudge](../../../../tests/e2e/scene-authoring.spec.mjs#L774). |
| 021 | Scene · [View](../../../../web/src/workbench/scene-desk.tsx#L2593) | Inline Disclosure cannot anchor this floating panel and support [GBC handoff](../../../../tests/e2e/scene-view-webkit.spec.mjs#L183). |
| 026 | Play · [held inputs](../../../../web/src/workbench/scene-playtest.tsx#L603) | Distinct face and system geometry, [simultaneous sources and release](../../../../tests/e2e/playtest-controls.spec.mjs#L824). |
| 085 | Asset picker · [selected edge](../../../../web/src/workbench/tile-browser.css#L109) | Keep the 4px two-tone [selection over hover](../../../../tests/e2e/mcp-connections.spec.mjs#L1406). |
| 086 | Asset picker · [hover edge](../../../../web/src/workbench/tile-browser.css#L105) | The 3px light and dark edge stays distinct on [dimmed tiles](../../../../tests/e2e/mcp-connections.spec.mjs#L1406). |
| 087 | Asset picker · [virtual tile](../../../../web/src/workbench/tile-browser.tsx#L530) | A zero-height label adds no content to the transparent [virtualized hit area](../../../../tests/e2e/rendering-performance.spec.mjs#L189). |
| 088 | Shared controls · [TooltipButton](../../../../web/src/workbench/tooltip-button.tsx#L19) | Direct icon, native ref and [focusable disabled reason](../../../../tests/e2e/toolbar-keys.spec.mjs) with guarded handlers. |
| 113 | World · [map card](../../../../web/src/workbench/world-map.tsx#L667) | Label composition collapsed the image. Keep [selection, movement and open gestures](../../../../tests/e2e/world-map.spec.mjs). |
| 164 | World · [scene actions](../../../../web/src/workbench/world.tsx#L1615) | Room-keyed icon summary needs [dismissal and focus transfer](../../../../tests/e2e/world-map.spec.mjs#L261) to card or dialog. |

## Integrated checks

Tested production source `24bd85fa5182ce234701b4d9a1a742d6dea45d25` on macOS 27.2.1 arm64, Node 24.22.1, npm 11.19.1, Go 1.27.5 and Playwright 1.64.1. Used disposable projects and the same release executable across the final browser runs. No change to project format, editor operations, undo, validation, filesystem, Go or MCP capabilities. This is presentation, policy and test work under the [parity rules](../../../codex-plugin.md#feature-parity-requirements). Existing editor, Live and stdio scenarios still exercise saved results. No tool contract change.

- `npm run format`, `npm run check:ui` (16), `node --test tests/ui-policy.test.mjs` (12/12) and `npm run check` (Go and 111 Node tests) passed. The [read-only audit script](../milestone-closure-audit/ui-audit.mjs) now rejects a changed nested caption, checked/current controls, summary hover and named red, and accepts quoted content. The intentional import restriction also flags a public re-export. Dynamic imports, nonliteral roles, other role-bearing elements, inline overrides and caller-specific selectors still need manual review. No new allowances or weaker assertions.
- First integration through `a196b52` passed 542 default tests with one opt-in skip and all 290 WebKit parity tests. After the label correction, 543 passed with the same skip using four workers. The skipped [timing scenario](../../../../tests/e2e/rendering-performance.spec.mjs#L333) passed separately with CARTQUILT_RENDER_BENCHMARK=1. All 291 WebKit @platform-parity tests passed with three workers. The default suite includes dedicated WebKit tests. The [repeated Escape](../../../../tests/e2e/playtest-replay.spec.mjs#L549) guard also passed. A separate Info probe on 3874175 and a196b52 held Escape through dismissal and sent a repeat at five widths in each engine. Play stayed open, focus returned to Info and nested scrim alpha remained 0.573.
- [Final pixel rerun](integrated-pixels.csv) against the pre-token build used the same 36 artwork, conflict and controller pairs as the browser regressions. Artwork and conflict metrics and pixels still matched. Only 41 pixels at the idle Chromium 1024 D-pad hub differed. Both PNGs already occurred on the token build (55348697 and 3d91fc6c). No visual tolerance or baseline change.

## Native hosts

- `npm run build:desktop` and `node tests/desktop-live.mjs` passed on the Mac before and after the label correction. The latter uses the production frontend and a locally signed **instrumented** copy. Live recovery, cancellation, export and a 592-tick replay completed. Earlier attempts timed out on visible-window, preview or recovery-start checks when the window lost visibility or focus. One stalled test copy needed forced termination after normal shutdown failed. Reran without changing timeouts or assertions.
- **Stock Mac** · Isolated copies of the built package and bundled helper with disposable home directories and separate Live sockets. The first launch could not expose the native window. The foreground retry with a Tiled pack confirmed Space → Escape and Return → Cancel restored Update from PNG focus. The visible ring returned, with no revision change. Zoom went 400% → 300% → fit 400%. Tested Scene actions, Add entrance, missing-spawn Play, World return and launcher restoration. This run exposed the [clipped layer name](review.md#integration-correction-for-001-and-023).
- Rebuilt and verified Upper Rigging and Rungs at 400%. Repeated PNG dismissal on a two-cell grid sheet. Enter, Tab and Escape canceled the first corner. Enter, Shift+Tab and Enter selected both cells. Drag returned the same 2 × 1 brush. Painting changed Saved to Artwork unsaved. Undo restored Saved. View handed off to GBC diagnostics and Escape restored the trigger. Selection options moved Copy → Cut → Escape → launcher. Play Info returned focus, switching to Blockout only focused the viewport, and Escape returned to Play scene. The saved revision stayed unchanged.
- [Stock Mac canvas](mac-selected.png) · The same four colors as the [browser fixture](../../../../tests/e2e/artwork-stack.spec.mjs#L297) fill four quadrants of a 20 × 18 room at 4× fit and 2× display scale. Disabled the grid and dragged a marquee across all four. The packaged capture shows 32-device-pixel runs for four source pixels and sharp light and dark edges over white and black. The initial background capture refused a hidden canvas. The foreground selection capture succeeded and the saved revision stayed unchanged.
- [**macOS follow-up**](macos/README.md) · The stock app reached the first cell of a sparse atlas before the Mac locked. A separate instrumented test verified scroll offsets, suspension, dialog focus, held inputs and validation feedback in a hidden webview. After unlock, the [stock foreground pass](macos/README.md#stock-package) covered navigation, scrolling, focus, validation and Play. The [instrumented foreground trials](macos/README.md#overlapping-gestures-and-captures) covered two overlapping gestures that the stock driver serialized.
- **Outstanding** · The [Windows CI run](https://github.com/cliffom/cartquilt/actions/runs/49211663009) exercised packaged builds and Live recovery. Attended verification remains open in [#322](https://github.com/cliffom/cartquilt/issues/322) and [#323](https://github.com/cliffom/cartquilt/issues/323). Repeat stock package navigation, sheet focus and cancellation, menus, nested dialogs, input release, saved/draft/error feedback and artwork comparisons on Windows. Verify N2 in Windows contrast themes after leaving each selected tab. Confirm touch cancellation through suspension and resize on hardware. These runs do not qualify a release.

## Separate follow-ups

- The broad pre-change WebKit run also exercised untagged cases. Repeating those four affected files with the parity tag excluded at a196b52 gave 28 passes and the same 12 failing cases as 3874175. Investigate seven actor recovery expectations, two GBC guide scenarios and three Play touch scenarios separately. Three failures across these groups request Chromium-only CDP sessions. Keep the current assertions. These failures are outside the supported WebKit parity set.
- Keep [D1–D5, N1, R1 and S3](../CARTQUILT_AUDIT_PROGRESS.md#audit-findings) separate. Prioritize complete proposal review, disjoint drafts, room identity, deferred conflict access and accurate release guidance. Follow through on creator trials, host qualification and the startup benchmark independently.

## Next checkpoint

The [Mac foreground checks](macos/README.md#foreground-verification) are recorded. Attach Windows results to [#322](https://github.com/cliffom/cartquilt/issues/322) and physical touch results to [#323](https://github.com/cliffom/cartquilt/issues/323). Update the [audit tracker](../CARTQUILT_AUDIT_PROGRESS.md#milestone-25) for 318.3, 318.4, 319.2 and 320.3 as evidence arrives. Keep 318.4 partial until both portions have been verified.
