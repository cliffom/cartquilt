# Cartquilt audit progress

**Status** · Hold M25 acceptance for [native checks](m25/integrated.md#native-hosts). Implementation through `24bd85f` · 148 removed, 16 approved retentions and zero pending. [All 17 verdicts](m25/integrated.md#acceptance) · 13 VERIFIED, 4 PARTIAL. [Consolidated approval](#consolidated-retention-approval) · [081](#m25-081-approval) · [082](#m25-082-approval).

**macOS checkpoint** · [Foreground verification](m25/macos/README.md#foreground-verification) passed after unlock. Stock checks covered sheet focus, World return, Play release and field errors. Two overlapping gestures used the instrumented host. Windows and physical touch are deferred.

**Release decision** · Hold broader preview, public beta and 1.0. Controlled creator trials can proceed. Milestone 25 covers reusable components and styling. Release qualification has [separate gates](milestone-closure-audit/desktop.md#release-gate-ledger).

## Baseline and update rules

The [independent audit](CARTQUILT_MILESTONE_CLOSURE_AUDIT.md) and [123-row matrix](milestone-closure-audit/traceability.csv) record the assessment at [0918591](https://github.com/cliffom/cartquilt/commit/0918591b662bf4b99e83b92b1bfb91a6c8c7e4de) on 13 December 2026. Preserve them and the checksummed evidence. Record subsequent results here, including contradictory findings and regressions.

After each reviewed change, update the affected rows and append a dated entry below. Include the exact tested revision, issue and PR if any, finding and criterion IDs, evidence links, environments, remaining gaps and next action. Retain previous entries. Record GitHub closure separately from the verdict. Use VERIFIED, PARTIAL, FAILED, UNVERIFIED or SUPERSEDED for reassessments. Require a linked decision for SUPERSEDED and new evidence for VERIFIED.

## Milestone 25

[GitHub milestone](https://github.com/cliffom/cartquilt/milestone/25) · [17 original criteria and observations](milestone-closure-audit/acceptance.md#milestone-25) · [Exception register](m25/exceptions.csv) · [Design system evidence](milestone-closure-audit/system.md)

| Issue | GitHub at last check | Latest evidence by criterion | Next proof |
|---|---|---|---|
| [#317](https://github.com/cliffom/cartquilt/issues/317) · Inventory | Open | 317.1–317.4 VERIFIED | [Reconciled](m25/integrated.md#reconciliation). Repeat the checker at closure. |
| [#318](https://github.com/cliffom/cartquilt/issues/318) · Components | Open | 318.1–318.2 and 318.5 VERIFIED, 318.3–318.4 PARTIAL | Verify Windows handoff, sheet input and physical touch cancellation. |
| [#319](https://github.com/cliffom/cartquilt/issues/319) · Interaction styles | Open | 319.1 and 319.3–319.4 VERIFIED, 319.2 PARTIAL | Verify Windows input and contrast themes. |
| [#320](https://github.com/cliffom/cartquilt/issues/320) · Tokens | Open | 320.1–320.2 and 320.4 VERIFIED, 320.3 PARTIAL | Compare Windows rendering and feedback. See [palette evidence](m25/review.md#batch-320). |

### Exception accounting

| Original category | Starting | Pending | Removed | Retained with approval |
|---|---:|---:|---:|---:|
| Button | 37 | 0 | 25 | 12 |
| DialogSurface | 2 | 0 | 2 | 0 |
| DisclosureSurface | 2 | 0 | 0 | 2 |
| Control appearance | 42 | 0 | 40 | 2 |
| Literal color | 81 | 0 | 81 | 0 |
| **Total** | **164** | **0** | **148** | **16** |

In [exceptions.csv](m25/exceptions.csv), each ID follows the original one-based array position. Preserve IDs, keys, original categories and source locations. Group related rows by file and caller or selector. For shared decisions, link each applicable row to the same supporting record. Blank fields mean evidence has yet to be recorded.

- **Pending** includes unreviewed, proposed or disputed decisions. Record the proposed action in the rationale. A matching key, a passing check or a merge alone cannot establish approval.
- **Removed** requires a linked change, regression evidence and verification that the old occurrence and matching allowance are gone.
- **Retained** requires an accountable owner, a specific limitation of the shared control, regression coverage, a reassessment condition and explicit review evidence.

Reconcile starting = pending + removed + retained in each category. Report newly discovered cases separately. Closing #317 requires zero pending rows, all 17 criteria reassessed, and a passing checker on the integrated tree. List any unmet criteria explicitly before recommending milestone closure.

### Consolidated retention approval

**2026-12-13 · Project owner · #317–319 · S2** — The owner replied “approved” to the consolidated request for all 15 retentions in the [review package](m25/integrated.md#owner-approval-package) at `17d4fc1`. This covers the following original occurrences and their documented reassessment conditions.

- #318 · Eleven Buttons (M25-002–006, 008, 012, 026, 087–088 and 113) and two DisclosureSurface uses (021 and 164). See the [component comparisons](m25/review.md#component-decisions-awaiting-owner-review).
- #319 · Both tile browser appearance rules (M25-085–086). See the [selection and hover evidence](m25/review.md#batch-319).

Together with [082](#m25-082-approval), all 16 live occurrences have explicit approval. The [register](m25/exceptions.csv) records each decision. The approval covers these occurrences only. Windows and physical touch verification remain open.

### Sheet pattern cells

**2026-12-13 · #318 · S2 · M25-082 only** — [Comparison and screenshots](m25/082/README.md#comparison) · [Regression results](m25/082/README.md#regression-results) · [Original failures](m25/082/README.md#interaction-failures) · [First retest](m25/082/README.md#interaction-retest) · [Follow-up and tested files](m25/082/README.md#focus-and-cancellation-follow-up)

The Artwork maintainer owns the [approved retention](#m25-082-approval) of [SheetPalette’s Button](../../../web/src/workbench/sheet-palette.tsx#L150) for the source cells. All three ActionButton compositions preserved ordinary selection but lost image size or alignment. Reassess when a shared spatial picker meets the [recorded constraints](m25/082/README.md). The [register](m25/exceptions.csv) records M25-082 as Retained. All 163 live keys match the checker and allowances by multiplicity, including this retention and 162 pending entries. Of the 41 #318 entries, 39 remain pending. The register preserves original lines. M25-001–003 now occur at 311, 752 and 964. M25-016–021 shifted six lines and M25-022 seven. Those callers are unchanged. M25-082 moved from 119 to 150 and uses the revised interaction handling. No allowance changed.

| Criterion | Verdict | Evidence and next action |
|---|---|---|
| 317.2 and 318.2 | PARTIAL | [Measured bounds](m25/082/geometry.csv), owner, tests and reassessment condition recorded. The owner approved this retention. Other specialized callers still need review. |
| 318.4 | PARTIAL | Chromium and WebKit kept focus visible [on resume](../../../tests/e2e/sheet-pattern.spec.mjs#L262) and [through continued or direct resizing](../../../tests/e2e/sheet-pattern.spec.mjs#L367). Escape canceled both gestures [in the grid](../../../tests/e2e/sheet-pattern.spec.mjs#L300) and [after Tab to Current brush](../../../tests/e2e/sheet-pattern.spec.mjs#L396) without losing the brush. Check native focus, pointer and keyboard input in stock macOS and Windows packages. Physical touch cancellation remains unverified. |
| 318.5 | PARTIAL | [31 scenarios per engine](m25/082/README.md#approval-checks) and the full check passed. Focus, scrolling and gesture cancellation are editor-only. Project behavior, MCP, assertions, tolerances and checker rules are unchanged. Verify packaged hosts and the integrated tree. |

### M25-082 approval

**2026-12-13 · Project owner approval · #318 · S2** — The owner approved the M25-082 implementation and retention conditional on addressing both minor observations and passing the reruns. The [final evidence](m25/082/README.md#approval-checks) confirms the settled WebKit capture, three corrected source links and passing checks. Local commit `6dddb1f18fd505d88c2a8e282a7583c4c2c99df3` implements the fixes and tests. Approval covers only the sheet cell Button. Reassess when a shared spatial picker preserves image bounds, gaps, drag capture and keyboard corners. Packaged input and the integrated audit remain open.

### Update from PNG

**2026-12-13 · #318 · S2 · M25-081 only** — [Commits and tested file identities](m25/081/README.md#tested-change) · [Before and after](m25/081/README.md#focused-sheet-palette) · [Desktop focus](m25/081/README.md#desktop-focus)

The [register](m25/exceptions.csv) records the [approved removal](#m25-081-approval) in `2f915a8`. The primitive Button use and matching allowance are gone. At that checkpoint all 163 remaining original keys matched by multiplicity and location, including M25-082. Of the 41 #318 entries, 40 were Pending. The [current counts](#exception-accounting) include the later M25-082 approval.

| Criterion | Verdict at M25-081 | Scope and limits |
|---|---|---|
| 318.1 | PARTIAL | The approved routine command uses the default secondary ActionButton. Other commands await separate review. |
| 318.2–318.3 | UNVERIFIED | No specialized controls, low-level dialog surfaces or disclosure callers migrated. |
| 318.4 | PARTIAL | Chromium and WebKit covered pointer, keyboard, suspension, return to World and focus recovery. Instrumented macOS focus returned. Stock Mac and Windows keyboard checks remain open. |
| 318.5 | PARTIAL | The [browser comparisons](m25/081/README.md#browser-evidence) passed on Node 20 and 24. The checker is unchanged and only the matching allowance was removed. The [supported Node 24 LTS checks](m25/081/README.md#node-24-lts-review) passed. The [seven pre-existing Node 20 failures](m25/081/README.md#node-20-compatibility) are historical. Existing Tiled coverage compares the editor and MCP. Other changes and integrated verification remain open. |

### M25-081 approval

**2026-12-13 · Project owner approval · #318 · S2** — The owner approved the revised [Update from PNG change](m25/081/README.md#tested-change) and the [Node 24 LTS standard](../../development.md#nodejs-version) in this review. The local commits are `2f915a82036838055a36f2ab3721e240c2ac71ce` for M25-081 and `3013765fb24a09847b28571b2992a8f58a77c133` for tooling. The [register](m25/exceptions.csv) links the launcher commit. Use the local IDs until publication.

The approval covers this removal and the tooling change only. M25-082 was Pending and unstarted at that approval. See the [subsequent evaluation](#sheet-pattern-cells). The [stock macOS and Windows checks](m25/081/README.md#desktop-focus) and integrated audit remain open. No issue verdict changed.

### Inventory approval

**2026-12-13 · #317 · S2** — The project owner approved the [revised inventory and proposed dispositions](#revised-proposals) in this review after the [coverage clarifications](#coverage-review) and authorized only M25-081 for the first #318 change. Approval covers the plan. All 25 proposed retentions still require individual evidence and sign-off. Apply the [disposition rules](#exception-accounting) to each change. Keep #317 open through the integrated audit.

### Revised proposals

**2026-12-13 · #317 · Approved proposal mix before implementation.** The review covered the opening 35 retention proposals and 21 entries without a linked scenario. Four entries belonged to both groups (M25-057, 064, 066 and 067). This revision updated 43 rows in the [register](m25/exceptions.csv). It preserves every original ID, key, category, source location, issue and proposed owner. At review all approval and change fields were blank and implementation had yet to start.

| Issue | Migrate or consolidate | Compare composition | Verify reachability | Investigate behavior | Propose retaining | Pending at approval |
|---|---:|---:|---:|---:|---:|---:|
| #318 | 25 | 2 | 0 | 0 | 14 | 41 |
| #319 | 38 | 0 | 1 | 1 | 2 | 42 |
| #320 | 70 | 0 | 1 | 1 | 9 | 81 |
| **Total** | **133** | **2** | **2** | **2** | **25** | **164** |

These are proposed actions. The [exception accounting](#exception-accounting) records actual dispositions. Six proposals await composition, reachability or behavior checks across rows 007, 011, 102, 137, 148 and 150. The last two refer to one behavior. IDs below omit the M25 prefix.

#### Retention review

- **Compare shared controls first.** [WorkbenchDialog](../../../web/src/workbench/ui/controls.tsx#L80) forwards native props and refs. For 007 compare the [shared dialog defaults](../../../web/src/workbench/ui/controls.css#L52) and [Scene modal height limit](../../../web/src/workbench/scene.css#L25) with [GBC anchoring](../../../web/src/workbench/scene.css#L1267), backdrop dismissal and View handoff. For 011 try the [ActionButton](../../../web/src/workbench/ui/controls.tsx#L19) icon and children with the [pack preview and wrapping counts](../../../web/src/workbench/manage-imports.tsx#L125). Record a specific failed constraint before reconsidering either primitive.
- **Keep specialized controls under review.** The 14 candidates for #318 are 002–006, 008, 012, 021, 026, 082, 087–088, 113 and 164. Native event forwarding is available. For 004, 005, 012, 026, 082 and 087 compare actual image bounds, direct children, hit targets, held input and focus contracts. For 088 assess [TooltipButton](../../../web/src/workbench/tooltip-button.tsx#L5) as a library control, including its forwarded ref, focusable disabled reason, guarded handlers and tooltip suppression. Relocating a file cannot establish compliance. The two #319 candidates (085–086) still need distinct selection and hover ring checks.
- **Separate geometry from color.** Move 032, 056–058, 064, 066–067 and 074 to token proposals. Preserve local offsets, gradients, silhouettes and rim dimensions. Check actual edge pixels, alpha and contrast before choosing colors. Require a specific rendering failure before reconsidering any literal. The nine #320 candidates are 114–117, 140–143 and 146. Each still needs evidence for the literal itself and review of an equivalent shared palette.

#### Coverage review

Of the 21 opening entries without a scenario, 20 now cite an existing assertion or a related workflow to extend. **163 rows cite a scenario. Only M25-102 lacks a scenario link. All 164 identified missing proof at approval.** A linked workflow can establish setup or geometry while leaving the pixels untested. These references come from reading the tests. No new end-to-end run is claimed.

| IDs | Existing evidence and remaining work |
|---|---|
| 114–117 | The [Blockout conflict comparison](../../../web/src/workbench/conflict-review.tsx#L204) clears artwork, actors and tile layers. It renders [override spans](../../../web/src/blockout.ts#L103) with [these four declarations](../../../web/src/workbench/world.css#L175). Extend the [terrain and scroll test](../../../tests/e2e/blockout-saving.spec.mjs#L162) with adjacent open and blocked overrides in different Saved and Draft positions. Launch at fitted and enlarged zoom, switch both ways, scroll and check computed fills, composited terrain and one-pixel edges. Separately compare the [canvas renderer](../../../web/src/workbench/blockout-renderer.ts#L237) for matching hues and alpha. Its glyph tests cannot verify these CSS rules. |
| 011, 087, 164 | Preserve [surviving-pack focus](../../../tests/e2e/import-feedback.spec.mjs#L132), [large-sheet focus through virtualization](../../../tests/e2e/rendering-performance.spec.mjs#L247), [Escape with unchanged brush](../../../tests/e2e/mcp-connections.spec.mjs#L1390) and [Scene actions focus return](../../../tests/e2e/world-map.spec.mjs#L261). Gaps include final-pack deletion, dimmed and selected pixels across zoom, repeated Escape and packaged dialog handoff. |
| 052, 068, 072 | Use [disabled B](../../../tests/e2e/playtest-controls.spec.mjs#L585) to check border-only feedback and release. Vertical input is filtered in this platformer fixture. Preserve [Start keycap color through pause and resume](../../../tests/e2e/playtest-controls.spec.mjs#L486) and the [exact outer Play backdrop](../../../tests/e2e/playtest-traversal.spec.mjs#L529). Compare gamepad Select feedback during live Play with Start’s persistent pause indication. Check nested Info separately. |
| 054–058, 063–067 | [Existing geometry](../../../tests/e2e/playtest-traversal.spec.mjs#L498) spans five viewport sizes. Sample bezel, shadow, hub, keycap, gradient and rim pixels at desktop and [both compact breakpoints](../../../web/src/workbench/scene.css#L1062). The four former gap-only retention candidates still need targeted visual checks. |
| 058, 067–068 | The [current bindings](../../../web/src/workbench/scene-playtest.tsx#L152) leave B and Select disabled on screen. [Gamepad input](../../../web/src/workbench/scene-playtest.tsx#L598) can still show a hold during live Play. For 058 hold A and B together on a gamepad in a platformer, then release. The [touch test](../../../tests/e2e/playtest-controls.spec.mjs#L745) pairs a direction with A. For 067–068 hold and release gamepad Select while running, then test Start separately through pause, release and resume. Compare keycap shadows and verify Select clears on release without pausing. |
| 074 | The [only identified caller](../../../web/src/workbench/scene-desk.tsx#L3033) uses the [15 px rule](../../../web/src/workbench/scene.css#L307). Check selected and resting swatches there. Verify a second caller before treating the [20 px base](../../../web/src/workbench/scene.css#L177) as a second production size. |
| 092 | Use the [World map card](../../../web/src/workbench/world-map.tsx#L699) and [Scene overlay](../../../web/src/workbench/scene-viewport.tsx#L2067) with [Blockout visible](../../../web/src/workbench/scene-viewport.tsx#L446). Both use [drawBlockout](../../../web/src/blockout.ts#L109). The [World test](../../../tests/e2e/terrain-rendering.spec.mjs#L72) checks marker visibility and the [Scene test](../../../tests/e2e/scene-authoring.spec.mjs#L992) verifies saved elements. Compare the same Player spawn glyph and border against a [dashed Patrol range guide](../../../web/src/blockout-preview.css#L25) in both views before and after token mapping. |
| 034, 096–098, 100, 104, 108 | The register links scrolled artwork, picker startup and failure, nested Info and transparent tile hover. Check thumb travel and contrast, initial page colors, which fallback border and backdrop rules take effect, and hover across enabled, disabled and pixel targets. |
| 102, 137 | [Info](../../../web/src/workbench/scene-playtest.tsx#L93) nests its close button in the header. No direct button match was identified. [Add entrance](../../../web/src/workbench/world.tsx#L1655) and [conditional Add exit](../../../web/src/workbench/world.tsx#L1722) lack disabled props. Check rendered branches, pending forms and inherited disabled states before proposing removal or consolidation. |
| 148, 150 | [Destructive hover](#destructive-hover) needs real workflow reproduction and a separate decision on intended behavior. |

#### Checker interaction

A read-only probe ran each of the 81 literal declarations through [inspect](../../../scripts/check-ui.mjs#L206) after replacing its hex colors in memory with `var(--editor-active)` as a diagnostic value. The pressed border (039), keyboard outline (106) and global hover (108) then produced control appearance findings. Coordinate those #320 rows with #319 shared toggle, focus and enabled-hover ownership. Verify the old occurrence and allowance disappear together and no replacement finding appears. Keep the original categories and baseline intact during review.

#### Destructive hover

**Separate behavioral finding · 148 and 150 · actual workflow UNVERIFIED.** The review tested compiled CSS in an isolated fixture at 1024 × 768 in Chromium and WebKit. The fixture used plain action buttons inside an editor-themed `.world-title-menu-items` container, with `.world-danger` on the destructive items. Both showed `#344634` on ordinary enabled and destructive enabled actions, and `#3a3031` on a disabled destructive action. The [enabled hover selector](../../../web/src/workbench/world.css#L535) has specificity `(0,3,1)` and outranks the [destructive selector](../../../web/src/workbench/world.css#L540) at `(0,3,0)`. The disabled action matches only the latter of these two rules.

Under #319, reproduce hover and pointer leave over ordinary, enabled destructive and disabled destructive items where available in Scene layer actions, World scene actions and context menus. Use [locked Delete layer](../../../web/src/workbench/artwork-inspector.tsx#L394) for the disabled case. Compare focus elsewhere, keyboard navigation, tooltip suppression and gallery behavior. Record intended states and review any correction separately before #320 maps colors. Giving enabled destructive actions the tint would change the observed behavior.

### Opening review

**Historical checkpoint.** The counts and proposal mix below describe the opening register. Use the [revised proposals](#revised-proposals) for current review. The opening verdicts for 317.1–317.4 still apply.

**2026-12-13 · #317 · S1, S2 and N2 · CQ-22.** Branch `main`, HEAD `0918591b662bf4b99e83b92b1bfb91a6c8c7e4de`, matching local `origin/main`. No intervening commits or staged or unstaged tracked changes at entry. The report, progress tracker, `m25/` (prompt and register) and `milestone-closure-audit/` (manifest and 140 files) were already untracked. Only the tracker, register, [inventory](../WORKBENCH.md#inventory) and [roadmap](../../ROADMAP.md#workbench-quality-for-10) changed in this pass. The report and [checksum manifest](milestone-closure-audit/SHA256SUMS) are unchanged. All 140 manifest entries passed SHA-256 verification, including the matrix and captures. Opening-pass links and all 144 register test references resolved.

Read-only GitHub check on the same date found milestone 25 open with four open and zero closed issues. #317–320 each had an empty closing PR list, zero comments and only milestone and label events in the timeline. No linked change or approval surfaced. No PR for this pass. The original [acceptance ledger](milestone-closure-audit/acceptance.md#milestone-25) remains the historical assessment.

| Criterion | Opening verdict | Evidence and limit |
|---|---|---|
| 317.1 | VERIFIED | All 164 original positions map to a caller or selector, exact key, category and source line in the register. Each has an individual proposal or the same rationale and evidence as its linked peers. |
| 317.2 | PARTIAL | All rows have a proposed responsible role, rationale, test or specific gap and revisit condition. No change links or approvals exist. The 35 opening retention proposals required review and demonstrated coverage. |
| 317.3 | VERIFIED | The control inventory links the register. The unchanged [checker](../../../scripts/check-ui.mjs#L231) still consumes one allowance per occurrence. [Policy tests](../../../tests/ui-policy.test.mjs) reject new, repeated, changed-key and stale uses. S1 limits what the current key and selector rules detect. |
| 317.4 | UNVERIFIED | All 164 were pending at opening. See the [current counts](#exception-accounting). Final counts, evidence for each survivor, reassessment of all 17 criteria and a fresh integrated check await the other changes. |

#### Reconciliation

Read the original array with `git show 0918591:scripts/ui-exceptions.json`, parse the [current array](../../../scripts/ui-exceptions.json), and call [workbenchFindings()](../../../scripts/check-ui.mjs#L245) from the repository root. Count the complete strings in each input and the CSV’s `baseline_key` column, preserving embedded newlines and repeated keys. Compare frequencies in both directions, then compare the register’s ordered IDs and keys to the original array and its (key, source line) pairs to the live findings. Count each CSS declaration once. A literal wins over an appearance match, including M25-039, 106 and 108.

| Comparison | Opening result |
|---|---|
| Original / current / live / register | 164 occurrences and 164 distinct keys in each. All location pairs matched. |
| Missing | 0 original occurrences absent from either current list. No unused allowance. |
| Duplicate | 0 repeated keys in any input and 0 multiplicity differences. Multiple properties on one selector have separate IDs. |
| Changed | 0 replaced keys or moved lines. No source delta under `web/src`, `scripts` or `tests` against 0918591. Reviewed nested content, handlers, refs and CSS context, including the key-only sprite row (003), pack row (011) and terrain swatch (020). No changed production meaning found. |
| New | 0 additional allowances or live keys. The S1 misses below sit outside this count. The 15 earlier retirements since #287 predate this inventory. |

Rerunning the original [read-only probe](milestone-closure-audit/ui-audit.mjs) reproduced the [recorded result](milestone-closure-audit/ui-policy.json), including all 29 cases. Its independent tag and declaration walk matched 164 source positions with no unmatched occurrences in either direction. The [baseline](../../../scripts/ui-exceptions.json) stayed byte-identical to 0918591.

#### Review queue

Filter the [register](m25/exceptions.csv) by issue, file and caller or selector. The owner is the proposed implementing role. Review roles below are proposed too. The rationale names the action and control or token. A token marked proposed does not exist in the [current theme](../../../web/src/workbench/ui/controls.css#L1). Test paths are relative to the register and identify existing scenarios to inspect. “Gap” names proof still needed. At opening, 143 rows pointed to a scenario and 21 described a gap alone. All 164 approval fields are blank, meaning **approval missing**. All 164 change links are blank.

| Issue and proposed reviewing role | Migrate, consolidate or clean up | Propose retaining | Review focus |
|---|---:|---:|---|
| #318 · Design system and accessibility reviewers | 25 | 16 | Begin with 081, then compare zoom 089–090, connection actions 162–163, Open 161 and format commands 017. Preserve native disabled versus focusable disabled reasons. The 16 candidates comprise 13 Buttons, GBC diagnostics 007 and native menus 021 and 164. Review Info 024 separately for migration. |
| #319 · Interaction and accessibility reviewers | 40 | 2 | Scene 24, World 12, workbench 2, imports 2 and browser 2. Compare shared keyboard, hover, selection and disabled states. Keep distinct browser hover and selection overlays 085–086 under review. |
| #320 · Theme and rendering reviewers | 64 | 17 | World 32, Scene 30 and workbench 19. Compare token roles and cascade before deleting fallbacks. Inspect plane, controller, swatch, collision, endpoint and empty-grid rendering individually. |

The opening split was 129 cleanup proposals and 35 retention proposals. See the [current split](#revised-proposals) before acting on this queue. Reviewers should check proposed shared roles against actual callers before adding tokens. For example, [replay](../../../web/src/workbench/scene.css#L799) overrides the root track and value colors (109–111), while [Destination scene](../../../web/src/workbench/world.tsx#L1940) can still render a native select via [PopoverChoice](../../../web/src/workbench/ui/popover-choice.tsx) (155–156). Recheck hidden states and fallbacks before removing any matching occurrence and allowance together.

#### Follow-ups for review

- **S1 · #317 proposal.** Add [policy fixtures](../../../tests/ui-policy.test.mjs) for changing nested Inspect to Remove while retaining `key={id}` and for quoted CSS content `'#123'`. The former escapes review and the latter raises a false color finding. Compare actual literals, unchanged formatting, URL fragments, duplicate and stale cases. Preserve manual review of dynamic labels, callbacks and baseline diffs. [Probe details](milestone-closure-audit/system.md#s1--the-checker-misses-real-control-states-and-can-reuse-a-changed-control-identity)
- **S1 and S2 · #319 proposals.** Test `aria-current`, `aria-checked`, `input:checked` and summary hover against layout-only and `:has()` controls. Review [room results](../../../web/src/workbench/scene.css#L84), [Play view](../../../web/src/workbench/scene.css#L677), [World summary](../../../web/src/workbench/world.css#L485) and [class-only card focus](../../../web/src/workbench/world.css#L374) separately before tightening checks. Move repeated menu styling to its shared owner. Check [compact Selection options](../../../web/src/workbench/scene-selection-toolbar.tsx#L66) at 1024 × 768 for opener tooltip suppression, vertical arrows, Escape and focus across resize. Compare [gallery](../CONTROL-GALLERY.md), World and Scene workflows. No baseline expansion.
- **N2 · #319 proposal.** Reproduce the [Chromium failure](milestone-closure-audit/navigation.md#n2--keep-the-active-editing-tab-visible-when-forced-colors-remove-shadows) before editing 035–037 and 077. At 1024 × 768 switch through all three clean modes and move focus to the tools. Assert the rendered selection edge follows `aria-selected` independently of focus and dirty marks without changing fit. [Existing coverage](../../../tests/e2e/toolbar-keys.spec.mjs#L298) checks Brush and Undo. Windows contrast themes still need attended verification.
- **#320 proposal.** Compare bright, dark and monochrome scenes at fitted integer zoom before and after each token change. Inspect unsmoothed edges, overlays, focused and held controls, saved, draft and error cues in both engines and affected packages. Keep the original [pixel evidence](milestone-closure-audit/visual.md) intact.

D1–D5, N1, R1 and S3 remain separate product, qualification and measurement work. This inventory changes no release verdict, checker behavior or project capability.

#### First proposed change for 318

After approval of the revised inventory and proposed dispositions, migrate **M25-081 only** in [SheetPalette](../../../web/src/workbench/sheet-palette.tsx#L120) to the existing [ActionButton](../../../web/src/workbench/ui/controls.tsx#L19) with its default secondary presentation. This is a labeled dialog launcher with a direct regression path. Keep M25-082’s drag and two-corner sheet selection intact. Preserve the selected updatable pack, visible **Update from PNG** label, native disabled state, `type="button"`, `aria-haspopup="dialog"` and the actual button passed as the return target. Preserve review before Apply, validation, cancel without writes and focus return. This is a presentation-only proposal.

Use disposable grid and Tiled projects in Chromium and WebKit. Compare [grid replacement](../../../tests/e2e/milestone-11.spec.mjs#L257) and [Tiled replacement and lost response](../../../tests/e2e/milestone-14.spec.mjs#L480) before and after. Check click, Enter, Space, visible focus, ineligible and disabled states, wrong-size recovery, Escape and Cancel with unchanged revision, and successful Apply with stable IDs, placements, camera, reopened pixels and MCP agreement. Compare label fit and reachable sheet controls at 1024 × 768 and 1440 × 900, plus 1280 × 800 and 1920 × 1080 for layout. Verify narrow suspension, return to World and affected native focus on packaged hosts. Follow [merge evidence](../WORKBENCH.md#merge-evidence), retain tolerances, remove only the matching allowance with its caller migration and rerun all three opening checks.

## Audit findings

| Finding | Current disposition | Next evidence or destination |
|---|---|---|
| [S1](milestone-closure-audit/system.md#s1--the-checker-misses-real-control-states-and-can-reuse-a-changed-control-identity) · Checker gaps | [Regression checks passed](m25/review.md#batch-319) | Inspect mixed dynamic labels manually. |
| [S2](milestone-closure-audit/system.md#s2--maintenance-needs-a-review-record-and-shared-ownership-of-recurring-appearance) · Reuse and ownership | [M25-081 removed](#m25-081-approval), [M25-082 retained](#m25-082-approval), [Integrated review](m25/integrated.md) | All retentions approved. Complete native verification. |
| [N2](milestone-closure-audit/navigation.md#n2--keep-the-active-editing-tab-visible-when-forced-colors-remove-shadows) · Active tab | Corrected in [Chromium emulation](m25/review.md#batch-319) | Windows remains unverified. |
| [D1](milestone-closure-audit/desktop.md#d1--disclose-all-changed-regions-before-live-approval) · Offscreen proposal scope | Reproduced | Require complete review on both approval paths. |
| [D2](milestone-closure-audit/desktop.md#d2--accept-a-disjoint-proposal-without-forcing-an-unrelated-draft-to-disk) · Independent drafts | Reproduced refusal | Prove scoped acceptance and continued overlap protection. |
| [D3](milestone-closure-audit/desktop.md#creator-sessions--d3) · Creator trials | Unverified | Obtain unaided first attempts and retests. |
| [D4](milestone-closure-audit/desktop.md#host-qualification--d4) · Desktop qualification | Partial automated evidence | Obtain attended results on both matching packages. |
| [D5](milestone-closure-audit/desktop.md#d5--separate-released-installation-instructions-from-mains-approval-semantics) · Save guidance | Tagged source mismatch | Correct before broader invitations. Verify the published binary and candidate. |
| [N1](milestone-closure-audit/navigation.md#n1--identify-same-name-rooms-when-choosing-an-existing-exit-destination-or-reviewing-a-tileset) · Room identity | Reproduced | Check same-name rooms in exit and asset decisions. |
| [R1](milestone-closure-audit/validation.md#r1--keep-a-deferred-conflict-reachable-when-returning-through-world) · Deferred conflict | Reproduced | Verify recovery after navigation without retrying Save. |
| [S3](milestone-closure-audit/system.md#s3--the-published-startup-procedure-no-longer-reaches-artwork) · Startup procedure | Reproduced | Include the benchmark repair in proposed D4 work. |

The release work outside M25 remains proposed. No new GitHub milestone or issue is assumed.

## Evidence log

| Date and revision | Scope | Result and next action |
|---|---|---|
| 2026-12-13 · 0918591 | #317 opening inventory · S2 · 317.1 and 317.3 | All four issues open. Matched 164 unique original keys against the production checker and recorded source locations in the register. `npm run check:ui` passed and `node --test tests/ui-policy.test.mjs` passed 9/9. No UI changes or new host trials. Review the 164 pending entries next. |
| 2026-12-13 · `0918591b662bf4b99e83b92b1bfb91a6c8c7e4de` plus local documentation | [#317 opening review](#opening-review) · no PR · S1, S2, N2 · 317.1–317.4 | macOS 27.2.1 arm64, Node 24.22.1, npm 11.19.1, Go 1.27.5. `npm run check:ui` passed at 164, `node --test tests/ui-policy.test.mjs` passed 9/9 and `npm run check` passed including Go and 108 Node tests. Biome informational diagnostics and the Vite chunk-size warning remain. [Probe](milestone-closure-audit/ui-policy.json) matched. No new browser or packaged-host runs. Review all [pending proposals](m25/exceptions.csv) before #318 and collect approval or removal evidence through closeout. |
| 2026-12-13 · `0918591b662bf4b99e83b92b1bfb91a6c8c7e4de` plus local documentation | [#317 revision](#revised-proposals) · no PR · S1, S2, N2 · 317.1–317.4 | macOS 27.2.1 arm64, Node 24.22.1, npm 11.19.1, Go 1.27.5. 317.1 and 317.3 VERIFIED for the unchanged inventory and policy. 317.2 PARTIAL pending decisions and evidence. 317.4 UNVERIFIED pending integrated audit. All 164 keys and locations matched. [Register](m25/exceptions.csv) links and 140 [checksums](milestone-closure-audit/SHA256SUMS) verified. `npm run check:ui` passed at 164, `node --test tests/ui-policy.test.mjs` passed 9/9 and `npm run check` passed including Go and 108 Node tests. Biome informational diagnostics and Vite chunk-size warning remain. [Checker probe](#checker-interaction) and [isolated hover evidence](#destructive-hover) leave real workflows, N2 and packaged-host checks outstanding. Review revisions before #318. GitHub status remains as last checked at opening. |
| 2026-12-13 · `0918591b662bf4b99e83b92b1bfb91a6c8c7e4de` plus local documentation | [#317 coverage clarifications](#coverage-review) · no PR · S2 · 317.1–317.4 | macOS 27.2.1 arm64, Node 24.22.1, npm 11.19.1, Go 1.27.5. Clarified gamepad holds for M25-058, 067 and 068 and confirmed World and Scene callers for 092 in the [register](m25/exceptions.csv). No new visual or host tests. All 164 dispositions remain Pending and verdicts are unchanged. Verified original keys, locations, links in both documents and all 140 [audit checksums](milestone-closure-audit/SHA256SUMS). `npm run check:ui`, `node --test tests/ui-policy.test.mjs` (9/9) and `npm run check` (Go and 108 Node tests) passed. Biome informational diagnostics and the Vite chunk-size warning remain. Await inventory approval before #318. |
| 2026-12-13 · `0918591b662bf4b99e83b92b1bfb91a6c8c7e4de` plus local documentation | [#317 inventory approval](#inventory-approval) · no PR · S2 · 317.1–317.4 | Project owner approved the plan after review. On macOS arm64 all 140 [audit files](milestone-closure-audit/SHA256SUMS) verified. The 164 [rows](m25/exceptions.csv) remain Pending and the four verdicts are unchanged. Compare M25-081 before and after in both browser engines. Individual decisions and integrated verification remain outstanding. |
| 2026-12-13 · `c3f26dfafda9f680a8d834963ee385cf6861661e` plus [tested changes](m25/081/README.md#tested-change) | [#318](https://github.com/cliffom/cartquilt/issues/318) · M25-081 · no PR · S2 · 317.1–317.4, 318.1–318.5 | macOS 27.2.1 arm64, Node 24.22.1, npm 11.19.1, Go 1.27.5. [Grid, launcher and Tiled](m25/081/README.md#browser-evidence) passed before and after in Chromium and WebKit. UI check passed at 163, policy 9/9 and full check passed. [Mac probe](m25/081/mac-focus.json) recorded focus return. #317 verdicts unchanged. Review this [single removal](#update-from-png) and verify foreground input on stock macOS and Windows packages. GitHub status remains as last checked at opening. |
| 2026-12-13 · `c3f26dfafda9f680a8d834963ee385cf6861661e` plus [tested changes](m25/081/README.md#tested-change) · test blob `a85df1693a7cdd2f8205009a4f3ebd6f59f06d9b` | [#318](https://github.com/cliffom/cartquilt/issues/318) · M25-081 · no PR · S2 · 318.4–318.5 PARTIAL | macOS 27.2.1 arm64, Node 20.19.0 and 24.22.1, npm 11.19.1, Go 1.27.5. [Reproduced and fixed the launcher test failure](m25/081/README.md#node-20-compatibility). All 24 before/after Chromium and WebKit cases passed. UI checks passed at 163 and policy tests passed 9/9 on both runtimes. Full check passed on Node 24. Node 20 failed the same seven scene edit lifecycle tests at the checkpoint and with the change. Track those separately. One removal, 163 pending and no verdict changes. Review M25-081 and verify stock Mac and Windows keyboard focus. |
| 2026-12-13 · `c3f26dfafda9f680a8d834963ee385cf6861661e` plus [tested changes](m25/081/README.md#tested-change) · manifest blob `88124aeb27d50843c419efb28e021a02e7435d42` | [#318](https://github.com/cliffom/cartquilt/issues/318) · M25-081 review · no PR · S2 · 318.4–318.5 PARTIAL | macOS 27.2.1 arm64, npm 11.19.1, Go 1.27.5. [Launcher compatibility verified](m25/081/README.md#node-24-lts-review) on 20.19.0 and 24.22.1. The separate [Node 24 LTS standard](../../development.md#nodejs-version) passed full checks on 24.11.0 and 24.22.1. All 163 pending entries and the single removal reconcile. Await owner approval and stock macOS and Windows keyboard checks. |
| 2026-12-13 · M25-081 `2f915a82036838055a36f2ab3721e240c2ac71ce` · Node 24 LTS `3013765fb24a09847b28571b2992a8f58a77c133` | [Owner approval](#m25-081-approval) · [#318](https://github.com/cliffom/cartquilt/issues/318) · no PR · S2 · 317.2, 318.1, 318.4 and 318.5 PARTIAL | macOS arm64, Node 24.22.1, npm 11.19.1, Go 1.27.5. The committed files match the [tested blobs](m25/081/README.md#tested-change). UI check passed at 163, policy tests passed 9/9 and the full check at `3013765` passed including Go and 108 Node tests. All 140 [audit checksums](milestone-closure-audit/SHA256SUMS) verified. Verify stock packaged keyboard focus and reconcile at integration. Further #318 work is on hold. |
| 2026-12-13 · `6f68d312106fe11c4000f6329606adcd936d4962` plus [test](../../../tests/e2e/sheet-pattern.spec.mjs) blob `d6cf61d1862f42698fb8da8f5c6f39ec4cea281c` | [#318](https://github.com/cliffom/cartquilt/issues/318) · M25-082 · no PR · S2 · 317.2, 318.2 and 318.5 PARTIAL, 318.4 FAILED for sheet cells | macOS 27.2.1 arm64, Node 24.22.1, npm 11.19.1, Go 1.27.5. [Seven workflows per engine](m25/082/README.md#regression-results) passed in Chromium and WebKit. Three isolated ActionButton alternatives failed geometry in both. [Separate probes](m25/082/README.md#interaction-failures) failed focus restoration visibility in both and held-drag Escape in WebKit. UI check passed at 163, policy 9/9, full check passed. Review the proposed retention, track both failures and verify packaged hosts. No new approval or GitHub status change recorded. |
| 2026-12-13 · `6f68d312106fe11c4000f6329606adcd936d4962` plus [tested source and test blobs](m25/082/README.md#interaction-retest) | [#318](https://github.com/cliffom/cartquilt/issues/318) · M25-082 interaction fixes · no PR · S2 · 317.2, 318.2, 318.4 and 318.5 PARTIAL | macOS 27.2.1 arm64, Node 24.22.1, npm 11.19.1, Go 1.27.5. Reproduced [both failures](m25/082/README.md#interaction-failures) and prior brush loss. Chromium and WebKit each passed 24/24 and two extra runs of all four sheet tests. UI check passed at 163, policy 9/9, full check passed including Go and 108 Node tests. All 140 [checksums](milestone-closure-audit/SHA256SUMS) verified. Review the pending retention and fixes, then verify packaged input and focus. No new approval or GitHub status change. |
| 2026-12-13 · `6f68d312106fe11c4000f6329606adcd936d4962` plus [tested files](m25/082/README.md#tested-revision) | [#318](https://github.com/cliffom/cartquilt/issues/318) · M25-082 follow-up · no PR · S2 · 317.2, 318.2, 318.4 and 318.5 PARTIAL | macOS 27.2.1 arm64, Node 24.22.1, npm 11.19.1, Go 1.27.5. Four additional tests reproduced [Escape outside the grid](m25/082/README.md#escape-after-leaving-the-grid) and [focus loss from view during resize](m25/082/README.md#resizing-with-focus-already-on-the-cell) on the first fix in both engines. Chromium and WebKit each passed 31/31 after the follow-up and two extra runs of all eight sheet tests. UI check passed at 163, policy 9/9, full check passed including Go and 108 Node tests. All 140 [audit checksums](milestone-closure-audit/SHA256SUMS) verified. Review M25-082 before recording a disposition. Packaged input, physical touch cancellation and integration remain open. No new approval or GitHub status change. |
| 2026-12-13 · `6dddb1f18fd505d88c2a8e282a7583c4c2c99df3` | [M25-082 approval](#m25-082-approval) · [#318](https://github.com/cliffom/cartquilt/issues/318) · no PR · S2 · 317.2, 318.2, 318.4 and 318.5 PARTIAL | macOS 27.2.1 arm64, Node 24.22.1, npm 11.19.1, Go 1.27.5. [Final reruns](m25/082/README.md#approval-checks) passed 31/31 plus 16/16 repeated cases per engine. WebKit captured the fitted scene consistently. Three historical source links corrected. UI check passed at 163, policy 9/9, full check passed including Go and 108 Node tests. All 140 [audit checksums](milestone-closure-audit/SHA256SUMS) verified. One removal, one approved retention, 162 pending. Verify stock macOS and Windows input, physical touch cancellation and integration. GitHub status unchanged. |
| 2026-12-13 · `eab1a3fdab6100800cc18c599bec7d24f07d9f43` | #318 at `eab1a3f` · 27 removed, 1 approved retention and 136 pending. [Batch evidence](m25/review.md#batch-318). No PR. | Next review S1, S2, N2 and interaction styles. Stock Mac and Windows input remain open. |
| 2026-12-13 · `a68a65785fcf175fbf0428669f0157c9217d4fe9` | #319 at `a68a657` · 74 removed, 1 approved retention and 89 pending. [Batch evidence](m25/review.md#batch-319). No PR. | Next verify semantic tokens and rendering. Stock Mac and Windows input remain open. |
| 2026-12-13 · `a196b52b970f95af66b0a1ce7e3e07548f6212f3` | #320 at `a196b52` · 148 removed, 1 approved retention and 15 pending. [Batch evidence](m25/review.md#batch-320). No PR. | Next reconcile the integrated audit. Stock Mac and Windows input remain open. |
| 2026-12-13 · `24bd85fa5182ce234701b4d9a1a742d6dea45d25` | #318 · 318.1 and 318.4–318.5 · S2 · [001 and 023 label correction](m25/review.md#integration-correction-for-001-and-023). No PR or allowance change. | Both engines passed the pixel regression. Verified both names in stock macOS. |
| 2026-12-13 · `24bd85fa5182ce234701b4d9a1a742d6dea45d25` | #317–320 · S1, S2, N2 · [17 verdicts](m25/integrated.md#acceptance) and [integrated checks](m25/integrated.md#integrated-checks). No PR. | 164 reconciled, 148 removed, 1 approved retention, 15 pending. Hold for owner and host evidence. |
| 2026-12-13 · `17d4fc1b162f11ee2f4e7ccf467a6e26aa9e5b8b` plus approval records | #317–319 · S2 · [Owner approval](#consolidated-retention-approval) · 317.2, 317.4 and 318.2 now VERIFIED. No PR. | macOS arm64, Node 24.22.1. UI check passed with 16 exact matches, policy 12/12 and full check passed with Go and 111 Node tests. 148 removed, 16 retained, zero pending. [318.3, 318.4, 319.2 and 320.3](m25/integrated.md#acceptance) still need native evidence. |
| 2026-12-13 · `5638e9ab151a9fc336a0726e44d4964f792b1e78` | #317–320 · S1, S2 · 318.3, 318.4, 319.2 and 320.3 PARTIAL · [macOS evidence](m25/macos/README.md). No PR. | macOS 27.2.1 arm64. Four desktop sizes and two suspensions passed in the instrumented host. Stock input interrupted by screen lock. Chromium and WebKit each passed 14/14. UI check matched 16, policy 12/12 and full check passed. All 140 audit checksums verified. No disposition changes. 148 removed, 16 approved retentions, zero pending. Resume foreground Mac checks. Windows and touch deferred. |
| 2026-12-13 · `9edc8f3fa0213603aa4b44cb81628f93b4d390e5` | #317–320 · S1, S2 · [macOS foreground](m25/macos/README.md#foreground-verification) · 318.3, 318.4, 319.2 and 320.3 remain PARTIAL. No PR. | macOS 27.2.1 arm64. Stock navigation, focus, movement, release and validation passed. [Test host](m25/macos/foreground.csv) verified cancellation before release and Info during a hold. Chromium and WebKit each passed 14/14. UI check matched 16, policy 12/12, full check passed and all 140 checksums verified. No changes to the 148 removals, 16 approved retentions or zero pending. Hold for Windows and physical touch evidence. |
