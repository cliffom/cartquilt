# D1 · Review the full scope of a Live proposal

**Tested implementation** · `14ef8394ad1c3cd900eab3606001b664c5df1320` on `codex/m26-d1-live-proposal-review`. SHA-256 of `git diff --binary d86a6ef 14ef839` was `acb2dedd6f2de703500ff1ed09c8c278018158e2335906f44dbb45472f6dce77`. Started from fetched main at `d86a6ef85618dbc2b3037fb29224b969058637e7`. The outstanding working copy held the M26 opening instructions, baseline evidence, tracker and roadmap edits. No D1 branch or open PR was found. These materials accompany this checkpoint. [Opening criteria](../START.md) · [Original D1](../../milestone-closure-audit/desktop.md#d1--disclose-all-changed-regions-before-live-approval)

## Failure and correction

At 1024 × 768 the 192 × 120 room exposed (2,2) while (189,117) was outside its 774 × 579 viewport. Both new browser regressions failed on main. Accept reached the simulated handler on Blockout paint and Terrain erase, which returned a conflict. An isolated instrumented macOS run on the opening frontend also accepted the sparse Blockout decision. A later run of the archived opening revision connected Chromium to its real Go handler and committed all four sparse kind/entry combinations on the untouched camera. Each matched an independent headless apply. [Opening and corrected file revisions](revisions.txt)

The old frame's visibility predicate returned on the first visible changed cell. Both the desktop acknowledgement and the fresh write check used that predicate. [Before screenshots and probe](../baseline/README.md#d1-sparse-proposals)

On the candidate canvas the outline follows changed rectangles. The panel names the scene and layer, counts distinct changed cells and reports how many still need inspection. Expand the area list for coordinates and dimensions. Locate visits any listed area. Inspect records the fully painted, unobscured changed cells in the current view and jumps to the next outstanding cell. The last page must remain visible during acceptance. Save, Compare, Dismiss and the independent editing camera retain their existing roles. [Interaction decision](../../../../decisions/README.md#inspect-all-changed-cells-before-a-live-decision)

| Acceptance | Verdict | Evidence |
|---|---|---|
| D1.1 · Complete scope | VERIFIED | [Frame tests](../../../../../tests/proposal-frame.test.mjs) cover both move endpoints, overlap, erasure, overrides, Terrain neighbors and placement metadata, storage splits, unchanged layers and dense multipage coverage. Browser tests confirm the saved-to-candidate count and distant location for both baseline cases. |
| D1.2 · Accessible inspection | VERIFIED | Keyboard and pointer Inspect, disclosure navigation, focus on the completed scope, pixelated canvas, full panel and Accept at 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080. Changed rectangles exclude gaps. The existing fully visible case remains immediately eligible. [Browser suite](../../../../../tests/e2e/live-proposal.spec.mjs) |
| D1.3 · Shared approval guard | VERIFIED | Both real decision paths refused incomplete review and saved comparison, with unchanged bytes and revision. Go tests check an old ID, prior acknowledgement with empty display, dismissal during the handshake, contention and retry for both kinds. Existing recovery checks cover minimization, stale revision and independent drafts. [Go guard](../../../../../internal/mcpserver/live_review_test.go) · [Native recovery](../../../../../tests/desktop-recovery.mjs) |
| D1.4 · Transaction and recovery | VERIFIED | Each real decision matched an independently applied manifest byte for byte. A fresh headless process read the committed revision. The same decision recovered its receipt and the opposite decision failed. Save during sparse review preserved the bytes. Native recovery exercises replacement, dismissal, camera, focus, unrelated work, keyboard editing, Undo and Redo. [Four-case matrix](../../../../../tests/desktop-proposal-scope.mjs) |
| D1.5 · Parity and qualification | PARTIAL | Both proposal kinds and entry points passed browser/Go integration and the instrumented macOS matrix. Stock macOS passed the single-region test and the four sparse cases through the native accessibility interface. Windows WebView2 passed the same automated matrix. Attended trials and sparse inspection on a stock Windows installation remain open. [Tool guidance](../../../../codex-plugin.md) · [Editor guide](../../../../editor-guide.md#review-an-agent-proposal) |

## Verification on macOS arm64

| Run | Blockout editor / MCP | Terrain editor / MCP | What was measured |
|---|---|---|---|
| Release frontend with simulated desktop transport · Chromium and WebKit | UI pass / simulated | UI pass / simulated | 18/18 cases per engine. The sparse test's final accept receives the fixture's deliberate HTTP 409. |
| Release frontend with real Go Live handler and private MCP socket · Chromium and WebKit | Pass / pass | Pass / pass | The browser routed its private origin to a temporary loopback host using `editor.New`, `Live.Handler` and `ListenDesktop`. Only Wails event delivery was stubbed. Each run used four disposable projects, real files, an independent project copy and the same four-case matrix as the packaged host. |
| Instrumented macOS package · system WebKit | Pass / pass | Pass / pass | `livereviewtest` sent button and key gestures to the actual host. The two separated 16 × 16 Terrain stamps cover eight scene cells. Earlier attempts were interrupted by screen lock and by creating a scene before the new project opened. The matrix now waits for the named workbench. |
| Signed stock macOS package, bundled CLI | Pass / pass | Pass / pass | The stock test used macOS AXPress on Inspect and, for editor approvals, Accept. The bundled CLI handled chat decisions. All four initially refused, then matched an independent headless apply and read. [Base and committed revisions](revisions.txt). The single-region `tests/shipped-live.mjs` also passed. |
| Hosted Windows x64 · WebView2 | Pass / pass | Pass / pass | [Windows CI](https://github.com/cliffom/cartquilt/actions/runs/49225261413/job/151436088173) passed the instrumented matrix, recovery suite and stock single-region smoke check on `486e628`. Sparse stock Windows input and attended stock-host trials remain open. |

After captures on the untouched initial camera: [Chromium Blockout](chromiumBlockout.png) · [Chromium Terrain](chromiumTerrain.png) · [WebKit Blockout](webkitBlockout.png) · [WebKit Terrain](webkitTerrain.png).

- `npm run format`, `npm run check:ui`, `npm run check` passed, including Go and 114 Node tests. All 140 original audit checksums verified.
- The real browser/Go dense probe filled 23,040 cells in both engines. The eight views left 16,128, 13,008, 11,520, 7,656, 6,168, 3,048, 1,488 and zero cells outstanding. Every intermediate approval was refused. An open modal still blocked the final write until closed.
- Release-backed `live-proposal.spec.mjs` passed with `--browser chromium` and `--browser webkit`. An extra all-engine invocation could not launch Firefox because its Playwright binary was absent.
- `npm run build:desktop`, `codesign --verify --deep --strict .local/Cartquilt.app` and `node tests/shipped-live.mjs` passed. Stock executable SHA-256 was `c3b556f0e050c298f33005440f81ab838f5b2787e51d3bae8da22c2771995a90`.
- `node tests/desktop-live.mjs` passed the sparse matrix and the complete existing recovery and desktop suite. The recovery trace recorded refusal while minimized and successful return, exact commit, dismissal, keyboard paint and history.

[All three PR checks](https://github.com/cliffom/cartquilt/actions/runs/49225261413) passed at `486e628`. Linux reported 545 Chromium and 293 WebKit passes. The macOS arm64 and Windows x64 jobs exercised their packaged hosts. The subsequent audit-only commit records these results.

## PR review corrections

Reproduced all three findings on `51d85b3` and tested the corrections at [`4c81a84`](https://github.com/cliffom/cartquilt/commit/4c81a84de4b4d01b742c6d145ec043987ccb2896).

| Finding | Before | Verified correction |
|---|---|---|
| Profile-only Blockout proposal | The frame reported zero changed cells when distant one-way terrain acquired platformer collision. | Scope now compares effective movement, including landing surfaces, climbing, actor footprints and overrides. In the real editor and chat matrix, switching profiles required inspecting the second cell before acceptance. |
| Terrain obscured by an actor | A sprite remained over an erased artwork tile while approval was available. | Both browser engines exercised the enabled Actors reference, the candidate, Compare and dismissal. The sprite disappeared for both review views and returned on dismissal. |
| Fragmented outline redraw | Changing 512 horizontal stripes to 512 vertical stripes drew 1,048,576 strokes on a 64 × 64-pixel canvas. | The same canvas draws 64 strokes. The frame retains all 524,288 changed cells and indexes rectangles by row for painting. |

On macOS arm64, formatting, UI policy, the full check (Go and 116 Node tests) and 140 original audit checksums passed. Chromium and WebKit each passed 19 release-backed proposal scenarios and six real editor/MCP approvals against the Go handler. Every approved file matched a separate headless apply. The 23,040-cell probe again required eight views in each engine and refused approval while a modal covered the final view.

### Connection markers during Blockout comparison

At `c25c2b1`, Chromium showed the saved entrance again after Compare on a terrain-only Blockout proposal. The viewport now keeps entrance and exit markers hidden for the entire review. The regression starts with both markers visible, checks both the candidate and saved views, clicks Dismiss, delivers the dismissal through the Live fixture and verifies that both markers return. Chromium and WebKit each passed all 20 proposal scenarios and six real editor/MCP decisions. The full repository check passed, including Go and 116 Node tests.

All three hosted jobs passed at `9ab7563`: **Format, lint, and test**, **Build and test macOS arm64**, and **Build and test Windows x64**. D1.1–D1.4 remain VERIFIED. D1.5 remains PARTIAL pending sparse proposal input on stock Windows and attended review on stock macOS and Windows. [GitHub Actions run 49332708875](https://github.com/cliffom/cartquilt/actions/runs/49332708875)
