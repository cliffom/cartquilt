# Change review and desktop qualification

Independent audit of milestones [23](https://github.com/cliffom/cartquilt/milestone/23) and [24](https://github.com/cliffom/cartquilt/milestone/24), 13 December 2026. All six issues closed through the PRs below. GitHub returned no formal review threads or issue closure comments for these six. PR bodies contain the authors’ review summaries. The latter are useful leads, not independent sign-off. The [original evaluation](../CARTQUILT_UI_UX_REVIEW.md) sets the intended outcome.

**Recommendation — keep the release hold.** Three-way paint recovery, deliberate actor sharing, scoped review commands and guarded reversal work together. A candidate can include a distant unreported change that the operator never saw. A separate policy still makes the author save unrelated work before accepting a proposal. Closing the testing work also left no active issue responsible for the actual release decision.

## Evidence boundaries

- **Build.** Main `0918591b662bf4b99e83b92b1bfb91a6c8c7e4de`, tree `fd30a377c6749045f48798fd81a94d5f5a7f4e06`. The tree matches the combined tree recorded on [#315](https://github.com/cliffom/cartquilt/pull/315) and [#316](https://github.com/cliffom/cartquilt/pull/316). No later commit or current-SHA Actions run surfaced. The PR workflow runs on pull requests. Separate green builds do not establish the combined Windows result.
- **Host.** macOS 27.2.1 (26B131), arm64, WKWebView 22625.2.8.11.9, Node 24.22.1, Go 1.27.5, Wails 3.1.0. Darwin 27.2.0 in the stock launcher log is the kernel version. No system text or motion settings were altered. No physical screen dimensions or human interaction inferred.
- **Isolation.** Used a clean Git archive, checkout dependencies and `npm run build:desktop`. Wails binding generation needed network outside the command sandbox. Before launching, gave each temporary app a unique reverse-DNS bundle identifier, ad hoc signed the uninstrumented copies, and used launcher-supplied private sockets, HOME and CFFIXED_USER_HOME. These extra isolation steps were taken in the existing account. This does not satisfy the attended clean-account protocol. Mac signatures and app hashes differ across runs. The original build’s executable SHA-256 was `566afd2c389a592a33df90caf721e6b195af8f80d27b2ca680dfb8f6feb802a1`. The bundled helper stayed `3438063caf0f707d2e724f7638663ab3be58911e43e8f3bba678f0d09a481954`. No distribution signature, notarization or published binary was tested here.
- **Desktop unit tests.** `go -C cmd/cartquilt/desktop test -race ./...` initially failed all eight SupersededWebKitReload cases with “initial request never started” under sandbox restrictions. The same command outside passed in 17.452 s. CI-style desktop vet and `test -race -count=1 -tags production,release -v ./...` passed in 17.914 s for the tests. Linker deployment-version warnings occurred. Classified as host restriction given the matched retry. Desktop test and helper methods came from the archive, with no changes to the repository tests.
- **Native automation.** The stock test uses the uninstrumented ad hoc package plus its bundled helper. The probe test separately compiles a production frontend with a test-tagged host and fixed synthetic DOM gestures. Its trace reads HEAD from the source checkout via Git environment variables. The 17 captured windows are WKWebView snapshots, with a selection retained here. Neither method establishes OS occlusion, speech, a user decision or perceived performance.

## Direct rechecks

| Method | Observed result | Limits |
| --- | --- | --- |
| Bundled stdio helper | `node tests/packaged-mcp.mjs` verified five named tools. `node tests/creator-fixtures.mjs` generated [all six disposable copies](native/fixtures.txt), including 34 rooms for Deliver. | Discovery alone establishes no transaction. Actual readbacks below did exercise transactions. |
| Uninstrumented package | [Shipped Live](native/shipped.json) created Canal and Dock, previewed a four-tile water stroke without a write, accepted through Live once, repeated the response, dismissed another ID, then matched bytes, scene and revision via a separate headless session. `3ae4f49c → 9fa85bc3`. | No UI observer on this run. |
| Uninstrumented package with OS window sizing | [Recorded sizes and digests](native/sizes.json) below. At 1023 px the capture and Live acceptance both refused. Returning to 1024 restored an identical PNG hash. Then acceptance, retry, dismissal and readback succeeded, `4845926e → 139c96a3`. | Automated resize through existing Accessibility access to the launched PID only. NSRunningApplication reported inactive at all six sampled sizes. No focus sample inside the commit. The previous widening timeout did not recur in this trial. |
| Instrumented Mac | [Current 21-checkpoint trace](native/trace.json) at 1200 × 800 and 2×. Native and document focus were true for comparison, candidate, acceptance, dismissal and keyboard continuation. Both were false from shared through conflicting inclusive. The final save and readback were focused. | `tests/desktop-recovery.mjs:73–96` records focus but checks only visibility and minimization. The harness can drive synthetic gestures while inactive. These passes do not certify foreground input. |
| Browser and stdio | 20 Blockout resolution, 13 actor share, 16 proposal and 8 actor receipt cases passed per engine in the current audit. Chromium also passed the explicit-zero HTTP validation at `blockout-resolution.spec.mjs:409`. | `tests/e2e/actor-share.spec.mjs:14–86` and the proposal fixture simulate Wails transport. Real Go and stdio checks validate disk state independently. The native runs use actual Live. |
| Previous CI | Downloaded [Mac](https://github.com/cliffom/cartquilt/actions/runs/49047639788/artifacts/16648292131) and [Windows](https://github.com/cliffom/cartquilt/actions/runs/49047639788/artifacts/16648336359) artifacts and checked the job logs. Both report PR merge `aad21ae9d50ceaaf88f2ded526333bd5ab7839d6`. | This predates the combined camera and selection changes. The [checked-in earlier run](../m24-285/README.md) at `96715fd` predates the second minimization and two-actor conflict checks. |

### Four measured Mac web areas

The native frame on this host needed a one-point width adjustment and 31 points of title-bar allowance. Initial calibration used outer dimensions and missed target sizes. The following captures use **measured AXWebArea** bounds. The main display reported 3008 × 1692 logical points at backing scale 2. Live `capture_desktop` captures only the Scene viewport. The package was displaying the same four-tile water preview in a 20 × 18 Dock throughout. This exercise checks geometry, app response and a Blockout selection sample. It cannot establish native text legibility, full-window fit or pixel art quality across every workflow.

| Web area in logical points | Captured viewport in backing pixels | Measured grid pitch | Visible water sample |
| --- | --- | --- | --- |
| 1024 × 768 | [1548 × 1158](native/native-1024.png) | 64 px | 62 px fill, 2 px line |
| 1280 × 800 | [2022 × 1222](native/native-1280.png) | 64 px | 62 px fill, 2 px line |
| 1440 × 900 | [2276 × 1422](native/native-1440.png) | 64 px | 62 px fill, 2 px line |
| 1920 × 1080 | [3236 × 1782](native/native-1920.png) | 96 px | 94 px fill, 2 px line |

[Pixel runs](native/pixels.txt) show a two-backing-pixel dark edge and a two-pixel gold edge before the water. No interpolation between sampled fill and grid runs. The same Dock was resized in sequence, so this is distinct from opening Willow Bank at fitted zoom in four independent browser contexts.

### Cross-feature replay

1. **Recovery.** In Brook the editor made an Artwork draft and painted Solid x=4…7 on row 1. A separate stdio writer saved Water x=4…8. The [conflict](native/conflict.png) at `f3f8034b` resolved to four solid and one water, `4056254e`. The separate [browser sequence](../../../../tests/e2e/blockout-resolution.spec.mjs) downloaded the original draft, deferred without sending a PUT, invalidated the first choices with a third write, mixed saved and draft, undid to the third writer’s project and redid. It compared the stdio result on a twin file. The Mac run chose all four local cells.
2. **Guarded decision.** Minimizing before display blocked acceptance. Replacing the ID retired the first. A visible replacement hit the [draft guard](native/draft-blocked.png), retaining the same digest. A second writer at (12,4) advanced to `6fee764a` and invalidated it. A separate human-layer save retained the external mark and advanced to `f975ddcd`. Another minimization after acknowledgement, the Save shortcut and Compare made no commit. The [candidate](native/candidate.png) accepted from the editor at `fef51448`. Two Live retries returned the same decision. A fresh headless read matched the file.
3. **Return to editing.** Dismissing another proposal left that digest unchanged, preserving the mode, camera and “Undo resolve cells · Blockout”. The restored canvas accepted synthetic keyboard paint at (7,2), Undo, Redo and Save, advancing to `2d9acc99`.
4. **Actors.** Two Couriers shared by ID, then revoked. The obsolete suggestion failed. A fresh [staged move](native/staged.png) and Undo made no file change at `b2365162`. A direct Live move created an attributed [receipt](native/receipt.png) at `2e1326a2`. An unrelated save advanced to `3b239e0d`. The editor’s inverse survived a dropped response at `21e1a9e3` with one result, the original actor order and footprints, the independent paint, an Artwork 2 draft and its Undo target. Another write to one of two affected actors prevented the entire next reversal. The final export and reopened scene agreed at `5ca2a5fb`, including actor X positions 41 and 61.
5. **Other candidate types.** The rest of [desktop-live](../../../../tests/desktop-live.mjs) also passed the real socket path for Terrain, paired routes, actor dismissal, stale guard and direct Blockout resolution. Dismiss is the negative decision. An unsupported third decision called Reject was not assumed.
6. **Performance.** [Local timed replay](native/timing.json) finished 592 ticks, two transitions, final position (136,64), steady median 17 ms and p95 18 ms, zero reported misses or pauses. [CI job records](native/ci316-jobs.json) show a hosted Mac at p95 43 ms with 207 steady misses and Windows at 15.7 ms with zero. The test compares completed simulation and player outcome, with no p95 or missed-frame gate. Misses are estimated against 60 Hz in `cmd/cartquilt/desktop/testdata/rendering.js:106–109`. Different hardware, workloads, scale and software builds preclude a regression claim.

### Independent check of final PR artifacts

| #316 test host | Bundled acceptance | Instrumented clean base → accepted | Direct → unrelated save → inverse → final |
| --- | --- | --- | --- |
| [macOS 26.7.3 arm64](native/ci316-darwin.json), WKWebView 21624.5.1.11.3, 1025 × 646 at DPR 1 | 9be02ef1 → 142dec7e | 755c2248 → 298e4450 | 1b609534 → 360d8005 → 4fbc612b → 4d10f9a4 |
| [Windows 10.0.26100 x64](native/ci316-win32.json), WebView2 Edg/158, 1028 × 729 at DPR 1 | 51139022 → 40c2559d | e9c349dd → 57c83f82 | 6dec45ad → ca90465b → 794e7164 → cebc71a8 |

Both 21-step traces agree with the published sequences. The first and second minimized states lost focus. The acknowledged ID matched the accepted ID. Dismissal and staging retained their respective digests. The Artwork draft was present at draft refusal and reversal, **absent at acceptance**. No Windows candidate execution took place locally.

## Boundary and regression review

The six closing PRs have different responsibilities. [#314](https://github.com/cliffom/cartquilt/pull/314) puts overlap validation and the 128-cell ceiling in Go. It recomputes differences against the caller's ancestor, refuses erasures and identity-sensitive structures and rechecks revision on commit. SceneDocument retains the local history. [#312](https://github.com/cliffom/cartquilt/pull/312) uses Workspace selection generations, a clean Sprites target and a distinct review ID for each suggestion. Polling an actor reference does not confer permission to save. These decisions keep headless MCP independent of a browser's private working copy. The narrower scope is justified for CQ-02 and CQ-17.

[#311](https://github.com/cliffom/cartquilt/pull/311) ties an immutable candidate to a canonical project and a fresh input hold, with the most recent 32 Live decisions replayable per project in that session. [#313](https://github.com/cliffom/cartquilt/pull/313) records up to eight recent actor commits outside gameplay data, with revision and file-identity checks. The latter can cease to apply on cache eviction or an independent file replacement. A direct saved edit, a staged suggestion and a reversal therefore have distinct lifetimes and histories. The distinction protects work, though it demands precise wording. D1 comes from the presentation side of the acknowledgement contract. Adding persistence to React would not solve it.

The [decision log](../../../decisions/README.md) labels actor sharing as proposed and displayed review as implemented for review. Neither constitutes host qualification. #315 changed selection strokes, cursor focus and final pan persistence. #316 added test and evidence infrastructure. Comparing candidate water to a known saved water pixel and requiring it to differ from the old cell avoids a hard-coded WebKit channel mismatch. That is useful same-host evidence with no guarantee of absolute color fidelity.

## Actionable findings and draft issue text

Each subsection can be used as a draft issue. All five lack an open owner in the reviewed GitHub inventory. The appropriate destination is the release follow-up in the main report. None belongs to the UI exception ledger.

### D1 · Disclose all changed regions before Live approval

**P1 · M · high confidence · newly discovered product defect · blocks general Live preview.** CQ-18, M23 [#282](https://github.com/cliffom/cartquilt/issues/282), [#311](https://github.com/cliffom/cartquilt/pull/311), M24 #285. Human and agent review.

**Reproduce.** On 0918591 create a 192 × 120 room, issue a single `preview_blockout` with Water at (2,2) and Solid at (189,117). Leave the initial view untouched and accept. Repeat using the other adapter. Retry, then ask for the opposite decision. Reopen using stdio.

**Observed.** The [instrumented window](native/sparse.png) at 100% shows the near mark and a bounding outline continuing outside the viewport. The decision text identifies the scene and operation without a change count or distant target. The 931 × 594 bitmap starts at (0,0). The second mark begins at (1512,936) CSS px. [Editor acceptance](native/sparse.json) committed both marks at `6f1d7525`. The [uninstrumented package](native/split.png) also committed both through [Live MCP](native/split.json) at `7d7248e5`. Matching repeats were idempotent and opposite decisions failed. The instrumented native focus and earlier document focus samples differ, so no foreground inference is made. The defect concerns scope disclosure. The ID was correct and approval was explicit.

**Cause and impact.** `web/src/proposal-frame.ts:105–123` succeeds on the first complete unoccluded changed cell. `web/src/workbench/proposal-review.tsx:28–103` and `live-project.tsx:254–280` depend on that test. The distant wall can change gameplay without the creator knowing where else to inspect. `tests/e2e/live-proposal.spec.mjs:239–258,332–360` protects an entirely absent edit and an empty gap. Neither establishes complete scope. Terrain shares the predicate, but only Blockout was independently reproduced.

**Expected and acceptance.** Keep the ID guard. Show affected count and navigable bounds for separated groups, including moves and erasures. Require either a complete overview or an explicit review of remaining offscreen scope before approval from either path. A remote region must be discoverable by keyboard. Verify initial refusal without a write, review, one commit, retry, replacement invalidation and no implicit approval after panning into a gap on both packages. Include Terrain. [#237](https://github.com/cliffom/cartquilt/issues/237) concerns connected edits and does not cover this single-room case.

### D2 · Accept a disjoint proposal without forcing an unrelated draft to disk

**P1 · L · high confidence · incomplete original requirement · blocks release.** CQ-18, M23 #282 / #311, M24 [#285](https://github.com/cliffom/cartquilt/issues/285) / #316. Live approval and scope of Save.

**Reproduce and observe.** Follow Brook steps 1–2 above. With Artwork unsaved, try accepting the Blockout proposal. The [UI](native/draft-blocked.png) offers a decision. The measured Live refusal left `4056254e` and the layer untouched. The test proceeded only after a separate layer save and fresh review. This protects work but forces a publication choice unrelated to the wall or water edit. `web/src/workbench/world.tsx:1008–1031`, `live-project.tsx:254–280`, `scene-desk.tsx:2544–2556`, `internal/mcpserver/live.go:81–114` and `tests/desktop-recovery.mjs:186–212` show why. The blanket guard is documented in [tool guidance](../../../codex-plugin.md). The closed [milestone](https://github.com/cliffom/cartquilt/milestone/24) explicitly retains this release requirement.

**Expected and acceptance.** Begin with provably independent Blockout and Artwork targets. Bind approval to scope, revision and stable IDs, and retain draft baseline, canvas, Undo and draft contents without serializing private edits. Continue to refuse overlapping, unresolved, structurally ambiguous and stale cases with actionable feedback. Exercise both decision paths, competing writes, duplicate and interrupted responses on both packages. Assert the exact file diff, one revision advance and a later separate draft Save. Update tool docs. Keep the conservative guard until this is demonstrated. No active issue covers it.

### D3 · Observe the first unaided creator attempt

**P1 · M · high confidence in the evidence gap · release qualification gap · blocks general release.** Original formative gates including CQ-01, CQ-02, CQ-04, CQ-17 and CQ-18, M24 [#284](https://github.com/cliffom/cartquilt/issues/284) / #315.

**Reproduce the evidence check.** Compare [creator results](../m24-284/README.md), the issue timeline and #315 against the [facilitator form](../m24-284/facilitator.md). Six starting copies generated successfully here, but no first-time, practiced or keyboard-first participant rows were supplied. This establishes neither success nor failure of unaided discovery.

**Expected and acceptance.** Research lead recruits a new creator and a practiced tile-editor author, including a keyboard-first author among them or as a third participant. Use a fresh matching package and fixtures per session. Obtain permission for anonymous notes. Run first Play first and vary the order of the other tasks. Record predictions before decisions and separate assistance from the unaided attempt. Apply all five criteria below. Retain anonymous rows, file comparisons, failure disposition and a retest for release-critical blockers. No open issue owns recruitment or sign-off.

### D4 · Qualify the same build on attended macOS and Windows hosts

**P1 · L · high confidence in missing evidence · release qualification gap · blocks release on both platforms.** M24 #284–285 / #315–316, especially CQ-17–19. Accessibility, physical interaction, performance and return to work.

**Reproduce the evidence check.** Inspect the three native traces and logs above, [attended protocol](../m24-285/attended.md), `tests/desktop-recovery.mjs:73–96`, `tests/desktop-live.mjs` final replay assertions, `.github/workflows/pr-checks.yml` and `.github/actions/desktop/windows/action.yml`. PR tests record completion even with 207 hosted Mac misses. Six sampled local actor and inverse steps ran without focus. These observations show why an automated pass does not establish input quality. Actual speech, physical focus and combined Windows interaction remain unknown.

**Expected and acceptance.** Release QA owns the matrix below. Record exact package and helper hashes, build, tag, OS, WebView, inputs and display configuration. Separate focused and inactive traces. Fail or label interrupted foreground checks. Review frame distributions on reference hardware against a predeclared target and disposition outliers before approval. A result requires logs and actual observed behavior, including failures, for each outstanding row. [#114](https://github.com/cliffom/cartquilt/issues/114) partly covers Windows dialogs, exports and draft recovery. #117 and #118 are closed legacy distribution checks. #229 targets dense-project memory and save latency. None covers these release gates.

### D5 · Separate released installation instructions from main’s approval semantics

**P1 · XS · high confidence · design inconsistency in documentation · correct before inviting users.** CQ-18, M23 #282 / #311. Live onboarding and Save.

**Reproduce.** Read [README lines 39–43](../../../../README.md#work-live-in-the-editor). The instructions pair the v0.12.0 download with the editor’s Compare, Accept and Dismiss group. [Main’s tool guide](../../../codex-plugin.md) reserves Save for manual edits. Inspect the [tagged desk](https://github.com/cliffom/cartquilt/blob/v0.12.0/web/src/workbench/scene-desk.tsx#L1203-L1206) and [shortcut](https://github.com/cliffom/cartquilt/blob/v0.12.0/web/src/workbench/scene-desk.tsx#L1465-L1469). Tag `264e0c8` predates `16f811b`. It dispatches Save to the pending Blockout proposal. This is a tagged-source comparison, without a downloaded-binary run. A user following current advice on that release may approve work while intending an ordinary save.

**Expected and acceptance.** Tie published install steps to matching tagged documentation, flag changed Save semantics prominently and label development behavior. Release engineering should run the exact published pairing in a disposable project, verify the actual controls and record the manifest effect of Ctrl/⌘+S. Repeat with the candidate and its bundled helper. Keep the version check with the packaging checklist. No active follow-up covers this mismatch.

## Release gate ledger

**Verified automation-only prerequisites.** Browser workflows, Mac ad hoc package smoke and readback, synthetic native recovery with two writers, Mac resizing including a refusal below minimum, and the two historical #316 CI traces are available. They lower the cost of the remaining trials. No attended host or participant gate can be marked complete on that evidence.

### Creator sessions · D3

For every row, the research lead records build, approved anonymous role and experience, keyboard-first status, effort, errors, any hints, recovery and predicted versus actual result per person on a clean matching desktop package. These are all **UNVERIFIED**, with zero participant observations in this record. Keep creator preview controlled until the team has reviewed the outcomes. Do not convert trial counts to population estimates.

| Goal | Task and evidence needed before signing off |
| --- | --- |
| Create and Play | Start with a blank copy. Observe unaided room, start and wall, blocked spawn and keyboard repair. Repeat blocked Entrance A in Pump House, verify (32,40) px, movement stop, Escape and Undo. |
| Paint | Alternate ten marks between Willow Bank layers 1 and 12. Sample each, count trips and wrong layers, compare exact saved IDs and untouched middle layers after reopening. |
| Diagnose | At Towpath camera (96,0), identify six contributors and explain the estimate. Check scanline 120, peak 12 → 10 → 12 after correction and Undo. |
| Deliver | Save only a wall in pump-32, leaving actor X=74 in draft. Before export elicit the expected contents of pump-32 and pump-34. Inspect both Tiled maps and manifest for wall and X=73. Confirm resumed editing. |
| Recover | Keep ground at x=4 and 6, water at 5,7,8, then dismiss an agent suggestion and continue by keyboard. Compare history, retained layer, actors and full saved row after reopening. |

### Host qualification · D4

Each row applies separately to Apple silicon macOS WKWebView and Windows x64 WebView2 on the **same candidate revision**, with uninstrumented distribution packages and a disposable test account. Use the [facilitator accessibility sheet](../m24-284/facilitator.md) and [eight attended checkpoints](../m24-285/attended.md). Every unverified row blocks desktop qualification. Owners should retain sanitized evidence per action. Confirm the foreground project before attaching its bundled CLI.

| Requirement and accountable role | State | Procedure and required evidence |
| --- | --- | --- |
| Candidate identity, release engineer | PARTIAL | Verify source tree, executable and helper digests, OS, CPU, webview, signing and package source. Run the stock and instrumented checks separately, record actual foreground status. Repeat Windows on the combined tree. |
| Physical input and focus, desktop QA | UNVERIFIED | Keyboard and pointer across all four sizes. Scroll then Tab/Shift+Tab, hold arrows and Enter, Escape and cancel, save and retry. Narrow to 1023, restore, switch away, minimize before and after acknowledgement, obscure, resume and type. Capture actual focus, first received input, retained draft and no stray write. Repeat inactive widening. |
| Speech, accessibility specialist | UNVERIFIED | Run VoiceOver on Mac and Narrator or NVDA on Windows. Capture reader version, navigation mode, permission failures and exact speech or silence at blocked start, coordinates, layer/tab selection, draft, save scope, errors, remedy, status and focus restoration. Resolve inaccessible routes and repeat. |
| Display and motion, accessibility specialist | UNVERIFIED | Record physical resolution, backing scale, logical web area and zoom independently. Repeat the four viewports at default, OS reduced motion, then 125% system text at ≥1024 logical width. Record absent settings separately. Verify still loading indicator, no hidden controls, one toolbar row, focus and reachable palette. Browser emulation stays separate. |
| Pixel fit, rendering QA | PARTIAL | Repeat macOS and Windows samples at physical scales, bright, dark and grayscale artwork. Inspect unsmoothed tile edges, outline and selection, palette reach and pointer coordinates. Retain unscaled package screenshots including chrome. Only specific Blockout and browser samples established here. |
| Frame pacing, graphics engineer | PARTIAL | Record hardware, refresh rate, power state and workload. Repeat the 592-tick route with both transitions in focused sessions, inspect actual presentation, p95, worst and misses. Compare against the same-host reference and investigate repeated stalls. The single Mac sample and hosted logs do not settle this. |
| Foreground decision and manual return, desktop QA | PARTIAL | Reproduce hidden, off-frame, sparse, replaced, compared, stale and dismissed IDs with both adapters. Verify one reviewed acceptance, a retry after interruption, opposite decision refusal, complete scope, returned camera, selection, focus and manual stroke. Retain visible controls, proposal ID, base and before/after bytes separately. |
| Disjoint draft, editor and Go owners | FAILED | Run D2 with unsaved unrelated Artwork, then overlapping paint. Require the first to survive successful approval and the second to block. Keep all old guards until scoped independence can be proved. |
| Actor handoff and inverse, desktop QA | PARTIAL | Share the two same-name actors. Revoke, change revision, then stage and Undo a fresh offset. Check direct attribution, unrelated save, unsaved layer, interrupted inverse, stale and conflicting actor, exact order, footprint, export and independent reopen. Current combined Mac automation covers much of this, with no attended repeat. |

**After release.** Extending selection handoff to areas belongs to existing #236. The broader connected-edit proposal belongs to #237. Neither should be used as a substitute for these single-room approval and qualification checks.

## Reproduction notes

Run only in a temporary matching checkout with its own `.local` and test account. From the repository root run `npm ci`, `npm run build:desktop`, `node tests/shipped-live.mjs`, then `node tests/desktop-live.mjs`. Keep the test window visible. For each independent copy, use a fresh isolated profile and bundle identity. Do not substitute a general Live session or a personal project.

- To reproduce D1 with the tagged probe, construct a temporary sibling script under the disposable checkout’s tests folder from the preamble in `tests/desktop-live.mjs` before the first `await withMCP(cli,`, the [diagnostic body](native/sparse-body.txt), and the original final outer `finally` from `} finally {` onward. The script saves the client capture and readback record one directory above the disposable checkout. For the uninstrumented run, the [diagnostic diff](native/split.diff.txt) shows exactly how a temporary copy of `tests/shipped-live.mjs` differed. Opposite-decision refusal, repeated acceptance and fresh readback are checked.
- For the four-size check, compile [the Swift sizing probe](native/size-probe.swift.txt) as `../ax` relative to the temporary repository. A separate copy of the stock launcher imports `execFileSync` and `writeFile`, and replaces its single `let accepted;` with the [sizing body](native/size-body.txt). The one-point correction is specific to this host. Confirm `webAfter` per sample and recalibrate against the measured web area elsewhere. [The PNG reader](native/pixel-probe.go.txt) takes the four PNGs in ascending order as arguments.
- For CI, use `gh run download 49047639788 -n live-recovery-win32 -n live-recovery-darwin` and compare the stored trace JSON with the `shipped-live` and `packaged-play` records in `gh run view 49047639788 --log`. The evidence directory retains these records because Actions artifacts can expire.
