# Packaged Live handoff and recovery

[Issue #285](https://github.com/cliffom/cartquilt/issues/285) · [Attended run sheet](attended.md) · [Live tools and safeguards](../../../codex-plugin.md#control-and-inspect-the-live-desktop) · [Original CQ-17 through CQ-19](../CARTQUILT_UI_UX_REVIEW.md#cq-17--make-these-actors-an-explicit-inspectable-reference--p1--l)

**Release gate open.** The app refuses acceptance while *any* local draft exists. An unrelated Artwork draft survived a rejected Blockout decision and could be saved separately. Acceptance while keeping that draft open is blocked by the [existing write policy](../../../codex-plugin.md). Finish the human edit, inspect the new revision, then review a fresh candidate. Do not loosen the guard to pass this trial.

## Proposed criteria and owners

| Gate | Method and expected outcome | Evidence |
| --- | --- | --- |
| Exact foreground review | Desktop QA compares a single water cell in Brook at (2,2) against the saved view. Check source, scene ID and scope, disabled Save, the rendered ID and its inspected base. Accept once. Recover the same receipt by ID and match the reopened scene. | `compare`, `candidate`, `accepted` and independent MCP readback |
| Hidden, replaced, stale or dirty | Desktop QA minimizes the real window, requests and replaces the proposal, then restores it. Refuse early decisions, the replaced ID, an unrelated draft, a conflicting local edit and a revision invalidated by a second process. Check saved bytes and local edits separately. | `minimised`, `draft-blocked`, `stale`, `scoped-save` and the existing River Market overlap test |
| Dismiss and resume | Desktop QA checks camera, scene, mode, canvas focus and Undo name. A key sent to the restored focus paints at (7,2). Undo, Redo and Save preserve the approved water cell. | `dismissed`, `keyboard` and final Tiled map |
| Explicit actor handoff | Desktop QA selects two Couriers with different IDs. Require opt-in, refuse the revoked suggestion, stage a fresh move and undo once. No file changes. | `shared`, `staged` and the [handoff checks](../../../../tests/e2e/actor-share.spec.mjs) |
| Committed reversal | Desktop QA moves both actors through Live, saves unrelated Blockout work, adds an Artwork draft and uses **Revert this change**. Require one inverse against the latest revision despite a lost response. Preserve actor order, footprint, unrelated work and next Undo. Refuse reversal after a conflicting edit. | `direct`, `receipt`, `reversed`, `conflicting`, `final`, `reopened-export` |
| Attended qualification | A facilitator and author repeat each row on each shipping package with physical input. Record what is visible, how the author gets back to work, and where the desired sequence stops. | [Host procedure and gaps](attended.md) |

## Actual observations

A development run on macOS 27.2.1 arm64, system WebKit 22625.2.8.11.9, used the [af15062 production workbench](https://github.com/cliffom/cartquilt/commit/af1506216b8821ec22a16fd9e334c04d5cc4d5be) with an in-progress test probe. The 1200 × 800 CSS viewport reported devicePixelRatio 2, 400% scene zoom and a focused visible native window. No participant attended. This [partial trace](macos-partial.json) records Darwin's kernel version under `os`.

The independent writer saved water at x=4…8 on row 1. Choosing the local four solid cells kept the fifth water cell and the Artwork draft. The minimized window reported no focus or visibility. Both new IDs failed to commit. On return, the replaced ID failed and the displayed replacement hit the draft guard. The manifest digest stayed `e1e359c3…`. An independent water mark at (12,4) invalidated the proposal. The draft survived and its separate save retained the external mark.

[Full WKWebView client after draft refusal](macos-draft-blocked.png) shows the proposed water cell, **Artwork unsaved**, scene ID, Save scope and review controls. The refusal itself came through Live MCP. The proposal ID and full base are protocol and instrumented state, distinct from the scene ID printed on screen.

That run stopped at a pixel assertion before acceptance. WKWebView returned blue 198 for a nominal 199. The regression now compares the candidate pixel exactly with the independently saved water cell on the same host and checks it differs from the previous pixel. The locked local desktop prevented a fresh foreground run. Use the CI artifacts for the complete revision sequences on the current test build. A partial trace cannot establish those results.

### First CI observations

[Run 49046809627](https://github.com/cliffom/cartquilt/actions/runs/49046809627) exercised [7ac258d](https://github.com/cliffom/cartquilt/commit/7ac258d76e752f4d9e7025034817799c2df40620) on main af15062. Both instrumented hosts reported merge build `96715fdf01ba655572717bc282d8fd65c182628d`, scale 1 and focused, visible clients during comparison and acceptance. The captures show the candidate cell at (2,2), the saved comparison, return to the canvas, two staged actors, the attributed receipt and the retained Artwork draft after reversal. These are automated window observations. Physical monitor scale and human perception are unknown.

| Host and full revision trace | Review | Recovery |
| --- | --- | --- |
| [macOS 26.7.3 arm64, WKWebView 21624.5.1.11.3, 1025 × 646](darwin/trace.json) | [Saved](darwin/compare.png) · [Water](darwin/candidate.png) · [Dismissed](darwin/dismissed.png) | [Staged](darwin/staged.png) · [Receipt](darwin/receipt.png) · [Reversed](darwin/reversed.png) · [Final](darwin/final.png) |
| [Windows 10.0.26100 x64, WebView2 reporting Edg/158, 1028 × 729](win32/trace.json) | [Saved](win32/compare.png) · [Water](win32/candidate.png) · [Dismissed](win32/dismissed.png) | [Staged](win32/staged.png) · [Receipt](win32/receipt.png) · [Reversed](win32/reversed.png) · [Final](win32/final.png) |

On Mac, acceptance advanced a4a232a9 → 7ad0dd53. The direct batch, unrelated save, reversal and final readback were bb75ac85 → a2f92b64 → f4d708e0 → 0a6bc64d. Windows recorded bb3c4e4f → 9ad46a9b and f73eb8b9 → 7e9b25e9 → d47b3ac3 → 753e0c2b respectively. On both, dismissal retained the accepted revision and staging retained the shared revision. Full digests, intermediate writes and IDs are in each trace.

This first run tested refusal before display and a conflict on a one-actor batch. It predates the extra minimization after acknowledgement, the two-actor conflict, temporary profile requests and the creator PR. Use the current run’s artifacts for those revised test steps. Test both PRs together before drawing conclusions about the revised selection frame.

## Automated assertions and reproduction

Use a disposable OS account with no personal projects or recents for every local run, including automation. The private socket isolates writers. The launchers request temporary profile locations, but OS-managed webview data may outlive them. Run from a clean checkout and keep the app unobscured on an unlocked display. Install dependencies with `npm ci`. The [shipping check](../../../../tests/shipped-live.mjs) starts the packaged executable and its bundled CLI. Look for `shipped-live` in the package test log. It checks the Canal manifest, Live acknowledgement, acceptance, retry, dismissal and independent readback. It has no visual observer.

| Host | Shipping package path | Instrumented test |
| --- | --- | --- |
| macOS arm64 | [Release build checks](../../../../tests/macos-release.sh) use the local app and helper. For a local rebuild run `npm run build:desktop`, then `node tests/shipped-live.mjs`. | `node tests/desktop-live.mjs` after building the bundle. PR artifact `live-recovery-darwin`. |
| Windows x64 | Follow the [Windows action](../../../../.github/actions/desktop/windows/action.yml) and [archive checks](../../../../tests/windows-preview.mjs). For a local smoke test pass the extracted directory containing Cartquilt.exe to `node tests/shipped-live.mjs`. | `node tests/desktop-live.mjs` after the Windows build. PR artifact `live-recovery-win32`. |

[Desktop Live](../../../../tests/desktop-live.mjs) builds a separate release CLI and a Wails executable with the `livereviewtest` tag, replacing the executable in a temporary bundle copy on macOS. The [probe](../../../../cmd/cartquilt/desktop/live_probe.go) invokes fixed synthetic [gestures](../../../../cmd/cartquilt/desktop/testdata/live-review.js). The [Brook sequence](../../../../tests/desktop-recovery.mjs) creates a disposable project, uses a private Live endpoint and opens the same manifest with a second stdio writer. Existing Terrain, paired routes, resolution and 592-tick replay checks continue in the same run.

Read `.local/live-recovery/trace.json` and the matching step PNGs together. Each run has new identifiers. `build` identifies the tested checkout, which may be GitHub's PR merge commit. `sha256` identifies the saved manifest at each checkpoint. Repeated digests show unchanged contents. The trace records host, webview user agent, logical size, reported scale, native and document focus, selection and camera where available. The Mac uses a full WKWebView snapshot. Windows uses PrintWindow on the full client. Neither captures desktop occlusion or OS chrome. A capture cannot establish what a person saw.

## Boundary and untested paths

This change adds tests and evidence only. Production controls remain [ProposalReview](../../../../web/src/workbench/proposal-review.tsx) with ActionButton and ToastRegion, [ActorInspector](../../../../web/src/workbench/actor-inspector.tsx), and [ActorReceipts](../../../../web/src/workbench/actor-receipts.tsx) with WorkbenchDialog and Disclosure. [LiveProject](../../../../web/src/workbench/live-project.tsx) checks the painted candidate. Go serializes [decisions](../../../../internal/mcpserver/live.go) and [receipt inverses](../../../../internal/project/actor_receipts.go). No changes to authored outcomes, generated bindings, controls, assets or editor bundle. Proposal acceptance, local staging and a committed actor inverse have separate contracts. Only the supported actor batch uses the receipt reversal here.

On **both** hosts the attended review, physical keyboard and pointer return, actual desktop occlusion, speech, and the requested acceptance with an unsaved unrelated draft remain unqualified. The shipping smoke test does not cover minimized windows, stale or overlapping drafts, human Save, dismissal focus restoration, actor sharing or reversal. The instrumented test checks minimization before first display and again after a clean candidate has been acknowledged. Repeat both cases, a stale actor generation after another save and interrupted acceptance on the shipping app. The [Go retry test](../../../../internal/mcpserver/live_review_test.go) covers a lost acceptance reply. The native fault injection drops a successful **reversal** reply. Use the [attended run sheet](attended.md) on each host and retain sanitized evidence before recommending release.
