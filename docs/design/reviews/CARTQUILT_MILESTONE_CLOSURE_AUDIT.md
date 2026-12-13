# Cartquilt milestone closure audit

**Independent release assessment · 13 December 2026 · macOS arm64 · main [0918591](https://github.com/cliffom/cartquilt/commit/0918591b662bf4b99e83b92b1bfb91a6c8c7e4de)**

[Acceptance ledger](milestone-closure-audit/acceptance.md) · [Traceability CSV](milestone-closure-audit/traceability.csv) · [GitHub index](milestone-closure-audit/github.csv) · [Visual comparisons](milestone-closure-audit/visual.md) · [Test results](milestone-closure-audit/browser/tests.csv) · [Release gates](milestone-closure-audit/desktop.md#release-gate-ledger) · [Evidence checksums](milestone-closure-audit/SHA256SUMS)

## A. Executive assessment

**Continue controlled creator trials. Hold broader distribution, public beta and production 1.0.** Cartquilt has become a substantially better creative tool. It now gives a creator a credible way to go from a blank room to Play, refine it across three editing modes, diagnose a hardware estimate, deliver a saved subset and recover from a second writer. The remaining release risk concentrates in decisions that affect work beyond the creator’s immediate view.

The strongest counterexample came from a **two-cell agent proposal**. In a large room the editor showed water near the origin. One approval also added a solid wall near the opposite corner. The review named the correct room and proposal type, with no count or location for the distant change. I reproduced the resulting file through the instrumented Mac editor and independently through the uninstrumented package’s Live interface. The exact proposal ID committed once in both cases. [Window](milestone-closure-audit/native/sparse.png) · [Editor readback](milestone-closure-audit/native/sparse.json) · [Live readback](milestone-closure-audit/native/split.json)

A second problem affects anyone following today's installation steps. The README directs creators to v0.12.0 and describes the newer review controls. The [tagged code](https://github.com/cliffom/cartquilt/blob/v0.12.0/web/src/workbench/scene-desk.tsx#L1203-L1206) can send a pending Blockout proposal to approval on Save. Main reserves Save for human work. Until the version guidance is corrected, **avoid Ctrl/⌘+S while a Blockout proposal is pending on v0.12.0**. This conclusion comes from tagged source inspection.

| Decision | Recommendation and evidence needed to change it |
|---|---|
| Controlled creator research | Proceed with clearly identified builds, disposable copies, informed participants and bounded tasks. Keep Live review supervised. Use the [facilitator protocol](m24-284/facilitator.md). |
| Broader creator preview | Hold the combined offering until published instructions match the package, separated changes have complete review coverage, and the intended package pair has a foreground smoke test. A supervised manual-authoring trial can proceed now. |
| Public beta | Hold for reliable Live scope, unambiguous room identity, safe independent-draft handling, first observed creator outcomes and an attended accessibility and return-to-editing pass on both target hosts. |
| Production 1.0 | Hold until the full checklist in H is satisfied on one candidate. Require repeatable recovery after leaving a room and disposition of material accessibility and frame-pacing failures. No requirement to reduce specialized UI exceptions to zero. |

**18 of 22 original acceptance statements verified, three partial, one failed.** At issue level, 78 of 84 checkboxes verified, five partial, one failed. The latter count includes separate documentation and evidence bullets. It would be misleading to turn it into a readiness percentage. The unmet direct-use requirements matter more than their number. No uncommanded write or irrecoverable loss was established. D1 is a P1 approval problem because the exact transaction was authorized but its extent was inadequately disclosed.

## B. Milestone closure scorecard

GitHub and local main agreed at the beginning and on recheck. **No changes since 0918591.** Tree `fd30a377c6749045f48798fd81a94d5f5a7f4e06` matches the integration tree reported by PRs #315 and #316. All 28 implementation issues are closed as completed. All four maintenance issues are open. The [latest published release](https://github.com/cliffom/cartquilt/releases/tag/v0.12.0) points to an earlier source revision, `264e0c8`. See [collection and revision notes](milestone-closure-audit/validation.md).

Each count is a GitHub checkbox. V = VERIFIED, P = PARTIAL, F = FAILED, U = UNVERIFIED. No criterion required SUPERSEDED. Alternatives that met the need earned credit directly. The [ledger](milestone-closure-audit/acceptance.md) gives the individual reasons, including unverified subparts of composite criteria.

| Milestone · GitHub state | Issues | AC | V | P | F | U | Independent recommendation and basis |
|---|---|---:|---:|---:|---:|---:|---|
| [18 · Workbench foundations](https://github.com/cliffom/cartquilt/milestone/18) · closed | #258–261 | 12 | 11 | 1 | 0 | 0 | **Closure justified with tracked follow-up.** Actual controls, gallery and anchored menus deliver. Checker identity and state coverage remain partial. Extend #317/#319. |
| [19 · Editing trust](https://github.com/cliffom/cartquilt/milestone/19) · closed | #262–267 | 18 | 17 | 1 | 0 | 0 | **Closure premature.** Save, history, Play, brush and same-desk recovery work. R1 loses the deferred review path after navigation. No open owner. |
| [20 · Canvas authoring](https://github.com/cliffom/cartquilt/milestone/20) · closed | #268–271 | 12 | 12 | 0 | 0 | 0 | **Closure justified.** Layer reach, actor precision, scanline repair and selection verified. Human effort still belongs to qualification. |
| [21 · Inspectors and commands](https://github.com/cliffom/cartquilt/milestone/21) · closed | #272–275 | 12 | 12 | 0 | 0 | 0 | **Closure justified with tracked follow-up.** Keyboard travel, ordinary states, collision and feedback work. #319 owns selected-tab styling. Add N2 explicitly. N1 extends beyond import feedback. |
| [22 · Large projects and links](https://github.com/cliffom/cartquilt/milestone/22) · closed | #276–279 | 12 | 12 | 0 | 0 | 0 | **Closure justified.** Finder, resume, subset and paired route all meet their tests. N1 concerns an older, separate existing-entrance flow and usage lists. It needs new coverage. |
| [23 · Change review](https://github.com/cliffom/cartquilt/milestone/23) · closed | #280–283 | 12 | 10 | 2 | 0 | 0 | **Closure premature.** Resolution, sharing and actor inverse are strong. #282 cannot guarantee full review or correct released guidance. #236/#237 concern other capabilities. |
| [24 · Desktop qualification](https://github.com/cliffom/cartquilt/milestone/24) · closed, explicit hold | #284–285 | 6 | 4 | 1 | 1 | 0 | **Closure premature.** Reporting and test infrastructure delivered. Missing participant, combined Windows and attended evidence. Acceptance alongside an unrelated draft fails. No active gate owner. |
| [25 · UI maintenance](https://github.com/cliffom/cartquilt/milestone/25) · open | #317–320 | 17 | 0 | 2 | 0 | 15 | **Insufficient evidence to establish closure.** Appropriate to keep open. Inventory and existing checks only partially address #317. No migration sign-off yet. |

For #267 the immediate same-camera Defer trial passes. I rated the composite partial because returning to the work removes its recovery path. For #282 the ID and retry contract works, but “displayed” is only partially true. For #285 the closed milestone explicitly requires acceptance **while the unrelated draft remains open**. Its failure is distinct from the unverified attended repeat. The absence of stand-alone U rows among the 84 bullets does not imply any participant, reader or combined Windows pass.

## C. Requirements traceability

The [complete human-readable matrix](milestone-closure-audit/acceptance.md) and [machine-readable ledger](milestone-closure-audit/traceability.csv) are part of this report. They contain the 22 original “Accept when” statements with severity and intent, 84 implementation criteria, and 17 prospective maintenance criteria. They connect each to issue, milestone, closing PR, source, tests, historical evidence, observed result, remaining gap and existing coverage. CSV rows of different kinds are separate denominators. For cross-cutting work the CQ column lists the outcomes it supports.

| Original | Issue → closing PR | Result | Decisive observation |
|---|---|---|---|
| CQ-01 P1 | #262 → #291 | VERIFIED | One scoped save, two named drafts, non-color marks and keyboard links. Keyboard retry kept focus. |
| CQ-02 P1 | #267 → #296, #280 → #314 | VERIFIED | Exact four-cell, independent fifth-cell and newest-baseline Undo trial passes. R1 is a gap in the longer journey. |
| CQ-03 P1 | #261 → #289, #263 → #294 | VERIFIED | Both engines place menus 4 px below their launchers. Actual archive and focus checked. |
| CQ-04 P1 | #265 → #295 | VERIFIED | Keyboard and pointer reach Play, reject a wall, cancel and undo. |
| CQ-05 P1 | #269 → #299 | VERIFIED | Distinct provisional IDs, one-pixel move, one batch. Atomic bounds rejection. |
| CQ-06 P1 | #279 → #309 | VERIFIED | New room boundary explicit, endpoints atomic, cancel and reverse rejection preserve bytes. |
| CQ-07 P1 | #268 → #300 | VERIFIED | Selected layer plus eight swatches, keyboard moves and edge drag at 1024. |
| CQ-08 P1 | #270 → #301 | VERIFIED | Same six IDs as MCP. Camera X=96, estimate 12 → 10 → 12. |
| CQ-09 P1 | #276 → #310 | VERIFIED | Both finders reveal the right ID without losing filters. N1 elsewhere. |
| CQ-10 P2 | #264 → #292 | VERIFIED | History predicts hidden target, placement, resize and paired edit. |
| CQ-11 P2 | #266 → #293 | VERIFIED | Missing brush guidance before a real stroke. #297 → #298 also added the manual preview. |
| CQ-12 P2 | #277 → #308 | VERIFIED | Camera, scroll, mode and fallback survive. #315 improved final pan capture. |
| CQ-13 P2 | #271 → #302 | VERIFIED | V and M transfer. G stays documented for compatibility. |
| CQ-14 P2 | #273 → #304 | VERIFIED | Causal cell and monochrome marks agree with movement. |
| CQ-15 P2 | #263 → #294 | VERIFIED | Draft obstruction, saved ZIP, cleared qualifier and fixed replay layout. |
| CQ-16 P3 | #274 → #303 | PARTIAL | Feedback expires. Replacement scope can still read as two identical names. |
| CQ-17 P1 | #281 → #312 | VERIFIED | Explicit actor generation and stable IDs. Stale or revoked suggestions refused. |
| CQ-18 P1 | #282 → #311, #285 → #316 | FAILED | One authorized proposal committed a second undisclosed offscreen region. |
| CQ-19 P2 | #283 → #313 | VERIFIED | Guarded inverse preserved order, intervening work and history. External changes have a limited summary. |
| CQ-20 P2 | #272 → #305, #284 → #315 | PARTIAL | Three stops. Full Keyboard Access and speech unverified. Forced-color mode cue fails. |
| CQ-21 P2 | #278 → #307 | VERIFIED | Clear and two selections. Exact saved subset across filters. |
| CQ-22 P3 | #275 → #306, #272 → #305 | PARTIAL | Shared disclosures and measured gaps. N2 disproves universal state distinction. |

**What changed in translation.** No finding was wholly orphaned. The sharpest narrowing was from reviewing everything that will change to acknowledging the right ID with any changed cell visible. #274 primarily addressed stale counts, leaving replacement in Sheet pattern. #272 specified travel and focus but passed the human accessibility burden to #284. #275 samples normal light/dark states. The original asked for distinguishable states everywhere. Closing #284/#285 recorded the outstanding work without assigning an active successor.

The original sketches deserve selective adoption. A bounded list already preserves brush access without a splitter. Three reliable Tab stops reduce the need for a global canvas shortcut. A paired modal can validate and preview both ends without replacing the whole inspector. Moving a blocked spawn directly helps more than merely revealing its blocker. Retaining the current canvas height preserved integer fit. Conversely, the proposed link from dirty Export back to Save, history Reveal, in-panel import replacement shortcut and explicit recording revision were not delivered. The current scope labels and history names address most of the stated acceptance. These optional affordances have less evidence of need than the errors in E.

## D. Original versus current design scorecard

The [original scale](CARTQUILT_UI_UX_REVIEW.md#b-design-scorecard) rates 1–2 routine failure, 3–4 substantial workarounds, 5–6 workable with recurring friction, 7–8 strong ordinary work with identifiable stress points, 9–10 exceptional first use, repetition and recovery. Overall polish weights repeated work and trust separately. These are expert judgments about exercised surfaces. No scores for speech, physical device quality, unaided success, Windows package usability or cartridge execution.

| Dimension | Original | Current | Δ | Confidence | Evidence and remaining constraint |
|---|---:|---:|---:|---|---|
| Visual design | 8 | 8 | 0 | High | Strong canvas hierarchy and quiet theme preserved. Small header metadata and dense outline groups persist. |
| Visual consistency | 7 | 8 | +1 | High | Shared trailing chevrons, measured gaps and menu alignment. Zoom and compact popovers still differ. |
| Information architecture | 7 | 7 | 0 | Medium | Search and room memory improve orientation. Two connection paths and two pack-management entry points split related decisions. |
| Discoverability | 5 | 7 | +2 | Medium | Focused spawn remedy, named GBC estimate and tile prompt. First unaided paths and hardware interpretation remain unknown. |
| Canvas ergonomics | 8 | 8 | 0 | High | Distant layers reachable with fit intact. Pointer travel rises on large screens. Integer scale and cancellation work. |
| Workflow efficiency | 6 | 8 | +2 | High | Single actor batch, three keyboard stops, bulk export, paired endpoints. Deferred review and independent drafts still interrupt. |
| Interaction consistency | 6 | 7 | +1 | High | Cross-mode selection and named history. G varies. Scope labels disappear on some transitions. |
| Accessibility on tested surfaces | 6 | 6 | 0 | Medium | Keyboard gains substantial. Forced-color active tab disappears. Reader speech and OS text settings unverified. |
| Error prevention and recovery | 7 | 8 | +1 | High | Real overlap choices, third-write refusal, exact readback, recovery copy. Structural conflicts remain manual. R1. |
| Human and agent collaboration | 6 | 6 | 0 | High | Explicit handoff and inverse are valuable. D1 and D2 limit trust in approval during real work. |
| Design system maturity | 7 | 8 | +1 | High | Real gallery, measured drift rejection, fewer exceptions. Structural checker blind spots and unrecorded rationales. |
| Overall product polish | 7 | 8 | +1 | Medium | A much more coherent daily edit loop. Inconsistent identity and release evidence prevent an exceptional score. |

The biggest practical gains are the **visible scope of Save and Undo**, correction directly from a scanline warning and a playable path from an empty room. The actor inspector connects a modeled limit to a specific, reversible edit. That is a distinctive creative workflow. The least convincing gain is raw speed from the bounded list. It removes scroll reversals, but the [prior matched measurement](m20-268/README.md) found 2.5% more pointer travel. Neither measurement establishes creator speed.

A practiced Tiled or GB Studio author could still lose confidence choosing between identical door destinations, reviewing the impact of a shared asset, repeatedly crossing the screen to sample, or learning when a room has already saved. A newcomer can reach the spawn action but must still understand working versus saved delivery and a camera sample versus a whole-game guarantee. Those are adoption hypotheses. There are no participant results. A professional's strongest reason to hesitate is that a reviewed change may be larger than it looks. The remaining complexity is remembering which state belongs to an input field, a draft, a saved actor receipt or a proposal. Consistently showing identity, extent and the next safe action matters more than adding another panel.

## E. Detailed findings and engineering assessment

The eleven findings below link to detailed evidence and proposed issue text. Each detail page gives reproduction steps, locations, expected outcomes and acceptance checks. Confidence is high for the stated observation within the named environment. For evidence gaps, confidence concerns the absence of qualifying evidence in the record. No participant outcome or physical failure has been inferred.

| ID and detail | Classification | Severity / effort | Observed behavior, impact and required outcome | Coverage |
|---|---|---|---|---|
| [D1 · Disclose the full Live change](milestone-closure-audit/desktop.md#d1--disclose-all-changed-regions-before-live-approval) | Newly discovered product defect | P1 / M | Near cell visible, distant wall also committed. Show the complete scope and require review from either decision path. | New. #237 addresses a different, connected edit. |
| [D2 · Keep independent drafts open](milestone-closure-audit/desktop.md#d2--accept-a-disjoint-proposal-without-forcing-an-unrelated-draft-to-disk) | Incomplete original requirement | P1 / L | Any draft blocks approval. Accept a proven independent edit without writing or losing private work. Keep overlap refusal. | Closed M24 hold only. |
| [D3 · Observe unaided creators](milestone-closure-audit/desktop.md#d3--observe-the-first-unaided-creator-attempt) | Release qualification gap | P1 / M | No consented first attempts. Measure success, errors, comprehension and assistance before general release. | #284 closed, no successor. |
| [D4 · Qualify matching packages](milestone-closure-audit/desktop.md#d4--qualify-the-same-build-on-attended-macos-and-windows-hosts) | Release qualification gap | P1 / L | Separate PR hosts and inactive synthetic gestures leave foreground behavior, accessibility and perceived timing unresolved. Require attended results. | #114 covers only part of Windows recovery. |
| [D5 · Correct released Save guidance](milestone-closure-audit/desktop.md#d5--separate-released-installation-instructions-from-mains-approval-semantics) | Design inconsistency | P1 / XS | New instructions with an older download risk mistaken approval. Name the applicable version and verify the published pairing. | New, M23 #282 / #311. |
| [N1 · Identify existing destinations and shared assets](milestone-closure-audit/navigation.md#n1--identify-same-name-rooms-when-choosing-an-existing-exit-destination-or-reviewing-a-tileset) | Newly discovered product defect | P1 / M | Two different doors and two affected rooms can have identical labels. Reuse project-wide labels on every decision surface. | New, adjacent to #274/#276/#279. |
| [N2 · Preserve selected tab in forced colors](milestone-closure-audit/navigation.md#n2--keep-the-active-editing-tab-visible-when-forced-colors-remove-shadows) | Design inconsistency | P2 / S | Three clean modes have identical tab pixels after focus leaves. Add a persistent selection cue and Windows contrast check. | Extend #319. |
| [R1 · Resume deferred conflicts](milestone-closure-audit/validation.md#r1--keep-a-deferred-conflict-reachable-when-returning-through-world) | Newly discovered product defect | P2 / M | Changing desks loses the warning and Review action. Keep a revalidated route back without another failed Save. | New, #134 concerns suspension. |
| [S1 · Catch policy misses](milestone-closure-audit/system.md#s1--the-checker-misses-real-control-states-and-can-reuse-a-changed-control-identity) | Architectural or maintenance debt | P2 / M | Unchanged keys can mask changed controls. Current and checked styles escape. Test identity and actual states. | Extend #317 and #319. |
| [S2 · Explain retained exceptions](milestone-closure-audit/system.md#s2--maintenance-needs-a-review-record-and-shared-ownership-of-recurring-appearance) | Already documented follow-up | P2 / L | Repeated menu and interaction styling lacks complete per-key rationale. Retire or explicitly review each instance. | Existing #317–320. |
| [S3 · Restore startup measurement](milestone-closure-audit/system.md#s3--the-published-startup-procedure-no-longer-reaches-artwork) | Test or evidence gap | P3 / XS | Retired selector stops the published procedure on both commits. Exercise the current mode tab in the measurement script. | #211 closed. Include in D4 evidence work. |

S1 and S2 form one maintenance priority in J. N1 affects more than one caller. There is insufficient evidence to label these adjacent defects regressions from the initiative.

### Ownership and failure boundaries

- **Document and workspace.** [SceneDocument](../../../web/src/model.ts#L721) derives draft targets at 1155 and history descriptions at 1758. [Workspace](../../../web/src/model.ts#L2000) holds camera, room context, selection and sharing generation. Shared operation order survived modes, paired movement and rollback. No competing Zustand store was found. The important exception is [R1](milestone-closure-audit/validation.md#r1--keep-a-deferred-conflict-reachable-when-returning-through-world). The view holds conflict and failure state after its lifetime has become shorter than the creator’s task.
- **Go and adapters.** [Blockout resolution](../../../internal/project/blockout_resolution.go) rechecks a common baseline, with a documented 128-dispute boundary. Rejection of erasures and structural ambiguity is preferable to guessing intent. [Connection pairing](../../../internal/project/connection_pair.go) and [actor receipts](../../../internal/project/actor_receipts.go) survived invalid returns, lost replies and conflicting intervening edits. HTTP and stdio twin results establish more than a command listing. [Live decisions](../../../internal/mcpserver/live.go#L81) recheck identity and revision while input is held. Both interfaces trust the same incomplete [visibility test](../../../web/src/proposal-frame.ts#L105). Consistent behavior across adapters can replicate a defect.
- **Presentation and asynchronous work.** [SceneDesk](../../../web/src/workbench/scene-desk.tsx) now spans 3,373 lines, including transient feedback, target failure filtering, placement, command eligibility and review. Size by itself is weak evidence. The lost recovery context and duplicated room labels identify specific boundaries worth changing. [Actor suggestion review](../../../web/src/workbench/actor-inspector.tsx#L210) rechecks selection, gesture and current revision after the read. The wait-for-gesture and lost-response tests are valuable. The DOM-wide pending-position lookup and CSS-class suspension exception assume a single desk. No additional write defect was reproduced there. Keep [#134](https://github.com/cliffom/cartquilt/issues/134) for suspension.
- **Limits of reversal.** Up to eight recent actor changes outside gameplay data and 32 recent Live decisions per project/session are bounded evidence. Arbitrary unknown writes have a revision and scope summary. Neither history promises general recovery across restarts. Staging, accepting a proposal and applying an inverse are distinct operations. [Detailed architecture evidence](milestone-closure-audit/desktop.md#boundary-and-regression-review).

### Regression quality and performance

[Run record and reproduction](milestone-closure-audit/validation.md) · [Per-test CSV](milestone-closure-audit/browser/tests.csv) · [Original browser outputs](milestone-closure-audit/browser/runs.txt) · [Repeated diagnostic](milestone-closure-audit/browser/repeat.txt)

`npm run check`, `npm run check:ui`, all 108 Node tests, uncached root Go race checks and separate macOS desktop vet/race checks passed. Default Playwright passed **527** with one opt-in timing skip. Additional tagged WebKit passed **276**. Both engines then ran the opt-in timing case. These counts include overlapping workflows. The initial Unix-socket bind refusal and sandboxed native reload failures cleared on equivalent retries with required host access. The obsolete benchmark selector failed independently on both revisions. Deliberately changing the gallery’s primary color in an isolated test caused both intended assertion failures.

The strongest regressions compare parsed ZIPs, saved actor arrays, digests, exact geometry and fresh stdio reads. I inspected changes from the baseline. Moved disabled-hint assertions survive in the split [scene-authoring tests](../../../tests/e2e/scene-authoring.spec.mjs#L52). Replacing a thumbnail check with camera, dialog, downloaded bytes and focus tests improves conflict coverage. WebKit aspect-ratio serialization, Option+Tab and comparing the candidate pixel to an independent same-host sample have technical explanations. None establishes absolute color fidelity, speech or ordinary Tab behavior on a differently configured Mac.

Weak spots remain. An overlapping menu can pass with minimal horizontal contact, although the actual current edges align. A 4 px painted-label tolerance accommodates glyph metrics without testing enlarged text. Forced-color assertions sample Brush and Undo, missing the mode tab. In-page proposal tests simulate transport. A synthetic action can occur while the host lacks focus. Tests that reopen the comparison without leaving Scene miss R1. The [PR workflow](../../../.github/workflows/pr-checks.yml) exercises separate PR builds. The [publication workflow](../../../.github/workflows/publish.yml) does not supply the missing participant or foreground evidence.

| Measurement | Result | Interpretation |
|---|---|---|
| [Production bundle](milestone-closure-audit/system.md#s3--the-published-startup-procedure-no-longer-reaches-artwork) | 24 files both builds. Entry JS 636,048 → 700,254 bytes. All files gzip 445,883 → 468,510. | JS +10.1%, total gzip +5.1%. No gallery code or new first-Play JS request detected. |
| [Adapted benchmark](milestone-closure-audit/ui-startup.json) | Five runs per revision. Median launcher 42.3 → 62.0 ms, first Play 54 → 54 ms. | Overlapping ranges and competing load. No firm slowdown attribution or case for speculative code splitting. |
| [Dense browser sample](milestone-closure-audit/browser/rendering.json) | Scene frame p95 16.8 ms Chromium and 23 ms WebKit. Input-to-next-frame p95 0.2 and 20 ms. | Short samples in headless browsers. Scheduling a frame differs from physical display latency. |
| [Mac automated replay](milestone-closure-audit/native/timing.json) and [#316 host logs](milestone-closure-audit/native/ci316-jobs.json) | 592 ticks locally, p95 18 ms and zero steady misses. Prior CI Mac 43 ms and 207 misses, Windows 15.7 ms and zero. | Completion alone does not qualify responsiveness. Different builds, hardware and workloads. Investigate variance on reference hosts. [#229](https://github.com/cliffom/cartquilt/issues/229) separately covers dense memory/save costs. |

## F. Visual comparison

[Open the full comparison plates](milestone-closure-audit/visual.md) for matched rebuilds, archived → milestone → current workflows, and the remaining problematic states. Click through for original pixels. Both headless engines agreed at DPR 1, 100% zoom. The table compares Willow Bank with the original client-box measurements. The Mac package used a separate 20 × 18 Dock and measured web area at 2×.

| CSS size | Usable Scene viewport, both revisions | Fitted 20 × 14 plane | Current list travel over ten switches | Current images |
|---|---|---|---:|---|
| 1024 × 768 | 774 × 579 | 640 × 448 at 4× | 2,880 px | [Chromium](milestone-closure-audit/browser/chromium-art-1024.png) · [WebKit](milestone-closure-audit/browser/webkit-art-1024.png) |
| 1280 × 800 | 1011 × 611 | 800 × 560 at 5× | 2,720 px | [Chromium](milestone-closure-audit/browser/chromium-art-1280.png) · [WebKit](milestone-closure-audit/browser/webkit-art-1280.png) |
| 1440 × 900 | 1138 × 711 | 960 × 672 at 6× | 2,220 px | [Chromium](milestone-closure-audit/browser/chromium-art-1440.png) · [WebKit](milestone-closure-audit/browser/webkit-art-1440.png) |
| 1920 × 1080 | 1618 × 891 | 1120 × 784 at 7× | 1,320 px | [Chromium](milestone-closure-audit/browser/chromium-art-1920.png) · [WebKit](milestone-closure-audit/browser/webkit-art-1920.png) |

| Same 1024 × 768 sequence · e4c3fd0 | 0918591 |
|---|---|
| ![Twelve layers push all tiles below window](milestone-closure-audit/matched/before/chromium-layers.png) | ![Four visible layers and reachable palette](milestone-closure-audit/matched/after/chromium-layers.png) |
| ![Both headers still say unsaved](milestone-closure-audit/matched/before/chromium-partial.png) | ![Receipt, starred targets and active actor fields](milestone-closure-audit/matched/after/chromium-partial.png) |

The matched four-swatch trial moved the first swatch from y=830 to y=497 in **both engines**. The separate eight-swatch regression retained two visible rows and zero outer-inspector scroll. Monochrome selection samples over matching art showed outer/inner values 27/228 Chromium and 27/227 WebKit. Ordinary focus survived pale paving and dark foliage. [Forced colors](milestone-closure-audit/navigation/chromium-contrast-art.png) exposed a different failure. All three tab strips had identical rendered pixels after focus moved away.

| R1 · Immediately after Defer | Same room after World → Open scene |
|---|---|
| ![Conflict warning and Review button](milestone-closure-audit/browser/chromium-deferred.png) | ![Draft remains but warning and Review disappear](milestone-closure-audit/browser/chromium-resume.png) |

The row, camera and two starred tabs survive. The missing warning changes the meaning of the next Save. A screenshot of the returned room by itself would look entirely plausible.

## G. Milestone 25 assessment

**Keep [M25](https://github.com/cliffom/cartquilt/milestone/25).** The independent source inventory and checker agree on 164 occurrences. Compared with 179 at #287, 15 keys retired and none were added. Counts measure tracked patterns. They cannot establish review, correct meaning or complete styling coverage. [Source and fixture analysis](milestone-closure-audit/system.md) · [Probe responses](milestone-closure-audit/ui-policy.json).

| Sequence | Existing issue and starting scope | Closure evidence to require |
|---|---|---|
| Start first, finish last | [#317](https://github.com/cliffom/cartquilt/issues/317) · all 164 | Assign group owners. For every key record removal PR or retained rationale, test, reviewing role, approval and revisit condition. Include S1's changed nested label and quoted content cases. |
| Migrate routine commands | [#318](https://github.com/cliffom/cartquilt/issues/318) · 37 Button, two DialogSurface, two DisclosureSurface | Review ordinary commands first. Keep specialized grids, palette, controller and native disclosure behavior where justified. Verify held input, focus, Escape, backdrop and suspension. |
| Consolidate states | [#319](https://github.com/cliffom/cartquilt/issues/319) · 42 appearance declarations | Add N2 and S1 checked/current/summary fixtures. Compare real controls, gallery and contrast mode. Include compact selection tooltip suppression. |
| Map tokens | [#320](https://github.com/cliffom/cartquilt/issues/320) · 81 literal declarations | Separate recurring semantic colors from rendering values. Verify bright, dark, monochrome and native pixels. Count one declaration once even when it contains several colors. |

The checker caught aliases, nested hover and stale or expanded allowances. It missed checked/current states and a change from Inspect to Remove behind the same keyed wrapper. It flagged quoted “#123” as color. Keep layout-only successes as negative controls. Do not regenerate the baseline to make stricter probes pass. Reconcile the original 164 separately from newly found rules. **Zero unexplained exceptions** is the right exit condition. N1, R1, Live policy, participant research and package behavior require separate ownership.

## H. Release readiness checklist

The [release gate ledger](milestone-closure-audit/desktop.md#release-gate-ledger) defines tasks, numerical expectations, failure cases and evidence by role. Use the [facilitator sheet](m24-284/facilitator.md) and [attended operator sheet](m24-285/attended.md) with it. The following decisions apply to the audited revision. Rerun affected checks on a changed candidate. A release owner should review failures and retests before closing any gate.

### Verified within the stated scope

- [x] **Engineering checks.** Root and desktop tests, UI policy on the existing baseline, Chromium and tagged WebKit checks completed. [Execution record](milestone-closure-audit/validation.md#execution).
- [x] **Authoring and delivery.** The automated walks reach Play, recover from a blocked start, switch and save targets, repair the scanline estimate, verify the exported subset and resume editing. Saved IDs and independent reads agree in the tested cases. [Journey results](milestone-closure-audit/validation.md#workflow-results).
- [x] **Transaction safeguards.** Real concurrent Blockout recovery, connection rollback, stale refusal, explicit decision replay, actor attribution and supported reversal exercised. [Native and adapter results](milestone-closure-audit/desktop.md#direct-rechecks).
- [x] **Mac automated package prerequisites.** Current ad hoc app and bundled CLI completed a clean proposal lifecycle. Window size and below-minimum checks completed. Separate instrumented evidence exercises recovery. These checks have a narrower scope than the pending physical trials.

### Known blockers and corrections

- [ ] **Before broader preview · release engineering and technical writing, D5.** Publish version-specific Save behavior and retain proof from the actual documented package and helper.
- [ ] **Before broader preview · editor and Live maintainers, D1.** Demonstrate a sparse two-region review, an initial write refusal, accessible inspection and an exact, repeatable decision from either path.
- [ ] **Before beta · navigation and asset owners, N1.** Verify the intended same-name destination and affected rooms by ID, accessible label, persisted graph and readback.
- [ ] **Before beta · editor and Go owners, D2.** Prove a disjoint acceptance while the private layer stays open and unsaved. Demonstrate continued refusal on overlap and stale state. Saving the layer first does not satisfy this gate.
- [ ] **Before host sign-off · design system and accessibility owners, N2.** Retain visible and semantic active mode after focus leaves, in Chromium forced colors and Windows contrast themes. Only the Chromium failure was observed.
- [ ] **Before 1.0 · document and workspace owners, R1.** Return to a deferred conflict through World with a usable Review action, a fresh comparison and unchanged disk bytes before resolution.

### Required human observations · unverified

- [ ] **Research lead, D3.** Collect a new creator’s and a practiced tile author’s first attempts. Include a keyboard-first participant. On fresh fixtures record unaided outcomes, mistakes, predictions, assistance and recovery for [all five tasks](milestone-closure-audit/desktop.md#creator-sessions--d3). Compare exported and reopened content. Preserve approved anonymous observations and retest material blockers. No participant gate has passed.

### Required packaged-host checks · incomplete on both hosts

Each item requires a separate entry for macOS arm64 and Windows x64. [Host procedures and current status](milestone-closure-audit/desktop.md#host-qualification--d4) specify where automated evidence already exists. D4 should own completion. Do the identity and foreground smoke checks before broadening preview, then the attended matrix before beta.

- [ ] **Release engineering.** Record one source tree, package and helper digests, signing, runtime versions, display settings, active project and clean-account smoke results. Obtain a Windows run containing both final PRs.
- [ ] **Desktop QA.** Observe physical keyboard and pointer use, first input after inactivity, minimize and return, focus recovery and draft preservation through all four sizes and the minimum boundary.
- [ ] **Accessibility specialist.** Record VoiceOver and Narrator or NVDA speech, including silence, errors and returned focus. Test OS reduced motion and 125% system text separately. Retain scale, logical area and control reachability.
- [ ] **Rendering and performance engineers.** Retain full-window pixels, hit targets, tile edges and selection over varied artwork. Record focused frame distributions, transition stalls, reference budget and variance disposition on both hosts.
- [ ] **Desktop QA and Live maintainers.** Observe foreground compare, accept, dismiss, retry, sharing, revocation, inverse, D1 and D2 and immediate manual editing. Capture exact IDs, physical focus, camera, draft, history and before/after hashes at each checkpoint.

### Acceptable after release

- [ ] **Design system maintainers.** Continue routine M25 migrations and checker improvements with the inventory and tests in G. Resolve any actual inaccessible or misleading controls found during sign-off first.
- [ ] **Product and engineering.** Keep area handoff and connected batches in [#236](https://github.com/cliffom/cartquilt/issues/236) and [#237](https://github.com/cliffom/cartquilt/issues/237). Neither is needed to verify the present single-room contract. Further panel rearrangement or shortcuts should follow observed friction.

## I. Proposed follow-up roadmap

### One new milestone · Release candidate · trustworthy review and desktop qualification

**Objective.** A creator can identify the full target of a decision, keep unrelated work private and resume safely. The team can demonstrate that outcome on the same candidate on both supported desktop platforms.

**Why one milestone.** The approval contract, documentation, usability observations and package checks depend on one another. The closed implementation issues preserve useful history. They leave no active owner for a release decision. Assign the release lead to the final decision, with the roles in H responsible for evidence. Overall effort **L**, release-critical. The links below are the proposed GitHub issue bodies with reproduction, source references and acceptance criteria. No issue or milestone has been published.

| Suggested order and draft | Effort | Dependencies and definition of done |
|---|---|---|
| 1 · [D5 · Separate release and development instructions](milestone-closure-audit/desktop.md#d5--separate-released-installation-instructions-from-mains-approval-semantics) | XS | Start immediately. Verify install directions, controls and shortcut effects on both versions. |
| 2 · [D1 · Disclose all changed regions before Live approval](milestone-closure-audit/desktop.md#d1--disclose-all-changed-regions-before-live-approval) | M | Keep exact-ID guards. Pass sparse, missing, replaced and retry cases through editor and Live before extending eligibility. |
| 3 · [N1 · Identify same-name rooms in exit and tileset decisions](milestone-closure-audit/navigation.md#n1--identify-same-name-rooms-when-choosing-an-existing-exit-destination-or-reviewing-a-tileset) | M | Independent of D1. Reuse the existing label convention. Prove correct target, persisted result and keyboard use. |
| 4 · [R1 · Keep a deferred conflict reachable through World](milestone-closure-audit/validation.md#r1--keep-a-deferred-conflict-reachable-when-returning-through-world) | M | Can run alongside N1. Revalidate on return, preserve local history and test another competing write. |
| 5 · [D2 · Accept an independent proposal with an unrelated draft open](milestone-closure-audit/desktop.md#d2--accept-a-disjoint-proposal-without-forcing-an-unrelated-draft-to-disk) | L | Use D1 review and explicitly account for unresolved R1 state. Prove one scoped write, intact private history and safe rejection otherwise. |
| 6 · [D3 · Observe the first unaided creator attempt](milestone-closure-audit/desktop.md#d3--observe-the-first-unaided-creator-attempt) | M | Recruit now. Use stable candidate workflows and the facilitator fixtures. Review each predicted and actual outcome, disposition and retest. |
| 7 · [D4 · Qualify the same build on both attended hosts](milestone-closure-audit/desktop.md#d4--qualify-the-same-build-on-attended-macos-and-windows-hosts) | L | Reserve hosts now. Include [S3](milestone-closure-audit/system.md#s3--the-published-startup-procedure-no-longer-reaches-artwork) as a small tooling task. Run against the final corrections including N2. Record both host ledgers and repeat affected steps after changes. |

**Exit criteria.** All applicable gates in H have results on the candidate. No unexplained file change, invisible approval scope, inaccessible core route or unresolved material participant or timing failure remains. Require regression coverage for fixes, equivalent editor and MCP semantics for shared changes, and version-matched tool documentation. Reconcile the two attended reports with participant observations before recording a release decision. A completed test plan alone cannot close this milestone.

**Excluded.** General styling migration, new proposal types, a universal undo log, new split panes and unrelated feature work. Preserve [#114](https://github.com/cliffom/cartquilt/issues/114), [#134](https://github.com/cliffom/cartquilt/issues/134) and [#229](https://github.com/cliffom/cartquilt/issues/229) for their specific tasks. Link relevant results into D4.

### Existing M25 · Workbench maintenance

Use the order and closure tests in G. S1 and S2 fit the four open issues. Move the N2 selected-state case in #319 ahead of D4. The rest can proceed independently. Effort **L** across the inventory. Close when all keys have a defensible disposition and the enforcement probes and real-control checks pass. Keep proposal policy, recipient identity, recovery behavior and research outside this milestone.

## J. Top 10 remaining priorities

Ordered by expected value. The easiest immediate protection is the version warning. Start recruiting participants and reserving test hosts early because their availability determines when qualification can finish.

| Rank | Work | Expected benefit |
|---:|---|---|
| 1 | D1 · Full proposal scope | Prevent a small visible edit from concealing a gameplay change elsewhere. Give the two approval paths a common, testable meaning. |
| 2 | D5 · Version-specific guidance | Protect current download users from confusing Save with consent. Make the published workflow reproducible. |
| 3 | D2 · Independent drafts | Let creators collaborate without publishing private work. Force precise transaction boundaries and preserve overlap safeguards. |
| 4 | D4 · Matching attended builds | Establish whether core tasks work with real focus, speech, display settings and frame delivery. Resolve a major source of release uncertainty. |
| 5 | N1 · Unambiguous room identity | Prevent a valid link to an unintended room or a misunderstood shared replacement. Extend one naming convention across the product. |
| 6 | D3 · Creator observation | Learn where first Play, hardware interpretation and delivery predictions actually fail. Guide further design work with observed effort. |
| 7 | R1 · Durable conflict review | Let a creator switch tasks without provoking another failed save. Give unresolved conflict state an appropriate lifetime. |
| 8 | N2 · Selected-mode visibility | Preserve orientation for contrast users during painting and keyboard travel. Add a reusable state regression. |
| 9 | S1 and S2 · Effective enforcement and accountable exceptions | Reduce repeated styling work and catch real drift while preserving specialized interactions. |
| 10 | S3 · Repeatable startup measurement | Restore comparable bundle and interaction evidence at low cost and avoid acting on noisy timings. |

## K. Audit limitations

- **Scope and time.** Findings apply to the source and GitHub state identified in B. The audit used accessible repository history, public project records and the named test runs. Private research, offline sign-offs and unpublished builds could exist. No such evidence was counted.
- **People and hosts.** No genuine participant sessions, attended physical input, speech transcripts, OS text or motion trials or current combined Windows package were available. The local Mac used isolated application identities within an existing account. Its ad hoc packages and instrumented WebView differ from a signed distribution. D5 compares published instructions with tagged source. The v0.12.0 download itself was not executed.
- **Coverage.** The four-size measurements sample representative states. Some journeys run only at specific sizes. Browser defaults and a tagged WebKit subset do not exhaust every platform, locale, keyboard configuration or display. Forced-color results are Chromium emulation. The sparse approval failure was observed in Blockout. Terrain shares code and needs its own reproduction.
- **Integrity and performance.** The checks cover named fixtures, revisions, interruption points and supported inverses. They cannot establish recovery from every crash, arbitrary external edit or storage failure. The hardware diagnostic is a camera-based estimate. No cartridge, emulator fidelity or sustained workstation performance claim follows. Short timings and hosted CI have different loads and clocks.
- **Interpretation.** Scores reflect expert judgments on tested surfaces. “Verified” applies to the stated criterion within the recorded scope. A task completed through automation can still be hard to discover. Missing evidence keeps a qualification gate open without establishing a product failure. All proposed priorities, owners and gate sequencing are recommendations. The audit changed no application code, enforcement baseline or GitHub state.
