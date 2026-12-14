# Validation record · editor and headless integration

## Candidate and collection

13 December 2026, America/Los_Angeles. Clean local main, origin/main and GitHub main pointed at `0918591b662bf4b99e83b92b1bfb91a6c8c7e4de`. The final GitHub read returned the same commit and tree, milestones and open-item set. Relative to `e4c3fd0bbf3c253e3ca3939d0d57862f39751cdd`, 51 commits touched 423 files including evidence. PR #290 archived the earlier review, its 77 screenshots and three proposals. The designs in SVG are proposals. PR #298 independently fixed #297, materially improving CQ-11 and CQ-22. The other 28 merged PRs each closed one in-scope issue. All 28 closing SHAs are ancestors of the candidate.

GitHub REST read all milestones and all pages of issues/PRs, issue conversations and inline PR comments. GraphQL supplied ClosedEvent, cross-references, formal reviews and threads. [Record index](github.csv) includes the full in-scope number range, other open work and related measurements. The PR query initially treated #297 as a PR. It is a separate issue closed by #298. That pairing was checked against the issue, timeline, PR body and history. There were no separate closure comments on the 28 issues, no formal reviews or inline threads returned for the 30 PRs, and three relevant PR conversation comments.

- [#291](https://github.com/cliffom/cartquilt/pull/291) reports a hidden success behind an earlier failure, a false placement receipt, duplicate picker names and a World position draft outside the switch guard. The current draft-targets, project-picker and world-map checks exercise these paths. The distinct deferred-conflict problem R1 still occurs.
- [#293](https://github.com/cliffom/cartquilt/pull/293) describes held Enter painting across a focus transition, a missing inspection outline and WebKit clicking before Fit settled. The final check waits for the actual scale, then checks remembered coordinates, pixels, history and saved tile. Its untagged empty-marquee Backspace observation is addressed by [#302](https://github.com/cliffom/cartquilt/pull/302).
- PR descriptions include self-reported review passes, earlier failed jobs, stacked branches and old “draft” instructions. The GitHub merge objects resolve actual disposition. For example, the [earlier Live job](https://github.com/cliffom/cartquilt/actions/runs/49046809627) was cancelled overall despite retained host results. [Final creator job](https://github.com/cliffom/cartquilt/actions/runs/49049777204) and [final Live job](https://github.com/cliffom/cartquilt/actions/runs/49047639788) succeeded separately. See [host attribution](desktop.md). No combined Windows evidence was located. No sign-off is inferred from missing comments.

The evaluation used the root README and AGENTS, vision, architecture, roadmap, UX, component guidelines, inventory, gallery, archived findings, milestone review folders, decision log, bundle and plugin contracts. In particular D01–D03, D05, D11–D15, D17–D22, D28, D33–D38 and the later named decisions on actor positioning, explicit sharing, room return, paired links, toolbars, review, receipts and Blockout resolution inform the scope. The proposed chrome reduction and resizable panels were design options. Acceptance is judged against the user task. An inventory stamped e4c3fd0 or an old roadmap entry describes that point in time.

## Execution

macOS 27.2.1 (26B131), Apple silicon arm64. Node 24.22.1, Go 1.27.5, Playwright 1.64.1 with headless Chromium 156.0.8078.4 and WebKit 27.2. Installed checkout dependencies, Vite 8.4.0. Browser comparison at default 100% page zoom and devicePixelRatio 1, CSS pixels. No OS preferences changed. Selected repository tests emulate touch, motion reduction and forced colors. Browser comparisons use fresh temporary fixtures, loopback release service and stdio helpers built at the same revision. Development gallery uses Vite. Each browser run used a separate temporary output directory. Some processes overlapped. [Native methods](desktop.md) have different rendering and input boundaries.

| Check | Result | What the result establishes |
|---|---|---|
| npm run check:ui | Passed independently and inside check | Baseline match. [29 separate probes](ui-policy.json) show its limits. |
| npm run check | Passed, 108 Node tests, Go editor/MCP/project/web green, snapshot median 15.3 ms and zero scene clones | The first restricted run failed binding a local Unix socket in TestDesktopPreservesActiveSocketAndReclaimsAbandonedSocket. Identical unrestricted rerun succeeded. Biome reported 137 informational notices. Existing Vite large-chunk warning remains. |
| go test -race -count=1 ./... | Passed | Root packages only. Separate Wails module results in desktop.md. |
| Default Playwright, 3 workers | 527 passed, one deliberate opt-in skip | Chromium by default, some per-file WebKit overrides. Includes real editor/stdio parity and simulated transport. |
| WebKit @platform-parity, 1 worker | 276 passed | Tagged subset. No claim that every default case ran in both engines. |
| Opt-in dense timing | One separate pass per engine | 8 rooms of 64 × 64, 1200 × 800. Short timing samples. |
| Additional audit walks | Ten current passes on repeat, two matched original passes | Test completion includes recording the R1 failure and then taking the recovery path. |

[Run excerpts](browser/runs.txt) · [Repeat including keyboard failure](browser/repeat.txt) · [Per-test ledger](browser/tests.csv) · [Layer and frame samples](browser/rendering.json) · [Baseline and current build sizes](ui-startup.json). Counts overlap across browsers. The default and tagged runs are independent of focused reruns. No threshold was lowered. No production source, check, fixture or policy baseline was patched.

### Reproduce browser checks

From the repository root on the candidate, with matching installed dependencies and Playwright browsers. This example uses a temporary executable and result directories. The audit used the equivalent default .local/cartquilt-e2e.exe. The Go socket checks and Playwright need local process and loopback access.

```sh
npm run check:ui
npm run check
go test -race -count=1 ./...
audit=$(mktemp -d)
export CARTQUILT_TEST_BINARY="$audit/cartquilt"
go build -tags release -o "$CARTQUILT_TEST_BINARY" ./cmd/cartquilt
npx playwright test --config tests/playwright.config.mjs --workers=3 --output="$audit/default"
npx playwright test --config tests/playwright.config.mjs --browser webkit --workers=1 --grep @platform-parity --output="$audit/webkit"
CARTQUILT_RENDER_BENCHMARK=1 npx playwright test --config tests/playwright.config.mjs --browser all --project chromium --project webkit --workers=1 -g 'measures World and Scene' --output="$audit/frames"
mkdir -p "$audit/screens"
cp docs/design/reviews/milestone-closure-audit/browser/walk.spec.mjs "$audit/"
ln -s "$PWD/node_modules" "$audit/node_modules"
ln -s "$PWD/tests/e2e" "$audit/app"
printf '%s\n' 'export default {testMatch:"walk.spec.mjs",workers:1,use:{actionTimeout:4000}}' > "$audit/config.mjs"
AUDIT_OUT="$audit/screens" npx playwright test --config "$audit/config.mjs" --browser all --project chromium --project webkit --output="$audit/walk" --reporter=list
```

For the matched historical pair, build an isolated e4c3fd0 archive with npm run build and go build -tags release. Supply that binary via CARTQUILT_TEST_BINARY only for the final command with `-g 'matched capture'` and a fresh AUDIT_OUT. The diagnostic uses the candidate checkout's test helpers. New project IDs and revision hashes vary. The script logs observations without asserting the unwanted absence of a review command. Diagnostic PNGs and hashes are evidence of a particular run.

## Workflow results

| Journey | Independent result and evidence | Boundaries |
|---|---|---|
| Blank project through Play | Created Spindle Ferry in the UI, added Millrace and Millrace East, moved the second card 16 units by keyboard, painted (2…9,3), triggered missing start, rejected (5,3), placed (5,4), entered at (40,32) px. Escape restored Play focus and unchanged plane. Saved and reopened. [World](browser/chromium-rooms.png) · [prompt](browser/webkit-start.png) · [Play](browser/chromium-playing.png) | Automated first attempt. Separate first-play tests cover arrows, Undo, obstructed footprint, Cancel, held Enter and panning. |
| Cross-mode Save | Threadvale wall, layer and copied Courier. Saved Sprites only. Named outstanding tabs and switch links. Artwork Undo reached saved actor, Redo restored it. Saved remaining targets separately. Reopened snapshot matched. HTTP 400 on Artwork left visible keyboard focus on Save in both engines and immediate Enter retry worked. [Failure](browser/webkit-failed.png) · [Undo](browser/history.png) | Injected error tests UI handling. The concurrent writer below is a real process. |
| Artwork | Imported PNG, missing swatch by Enter/click, held Enter, multiple switches and samples. First legitimate stroke created history. [Prompt](browser/brush.png) · [stack](browser/stack.png) · [import](browser/import.png). artwork-stack checks all ten marks, layer order, drag auto-scroll and keyboard moves. milestone-11 verifies single paired move, Undo/Redo, saved layer and traversal. | Four starter swatches in matched captures. Eight in the imported atlas regression. Explicit Terrain matching/erasures and fills also exercised against MCP. |
| Actors and scanline | Multiple same-name actors, selected ID, one-pixel adjustment, invalid-group rejection, cancel, removal, Undo/Redo, one save and twin readback. [Move](browser/move.png) · [peak](browser/peak.png) · [actor](browser/actor.png) · [limit](browser/limit.png). Towpath at X=96 matched six contributors. Moving Y 120→104 cut peak 12→10, Undo restored 12. | Controls show an estimate scoped to camera. No emulator or real hardware claim. |
| Search, resume, connect | [Independent 34-room journey](navigation.md), [picker](browser/picker.png), [review](browser/paired.png). Cancellation and invalid reverse left graph unchanged. Valid replay arrived at ticks 12 and 73. N1 affects the separate existing-entrance path. | A newly created destination persists independently as promised. |
| Play vs delivery | [Scene menu](browser/scene-export.png) and play-inputs test. Unsaved obstruction blocks Play, parsed Tiled map retains saved revision and original spawn. [Subset](browser/world-export.png) and partial-delivery check saved X=73, draft X=74 and only requested files. The independent filtered pair had identical archive hash to MCP. | Current draft and saved export are different sources. Replay across an art edit intentionally reuses inputs. |
| Two writers | [Blockout](browser/webkit-compare.png) and [Artwork](browser/art-conflict.png). Compared fixed camera, checked recovered JSON contents, deferred, tried a third write and resolved only disputed cells. Separate stdio/browsing walk reproduced R1. | Download is inspection/recovery data, without a whole-project restore. Only supported Blockout paint can be reconciled this way. |
| Human and agent | [21 checkpoints](native/trace.json) and [reversal](browser/reversal.png). Consent, invalidation, suggestion staging, refusal, changed underlying state, exact retry, dismissal, subsequent keyboard edit, lost-reply inverse and unrelated work tested. | Synthetic gestures, real Live socket and separate stdio readbacks. Dismiss is the negative decision. Opposite decision after acceptance was rejected. |

### R1 · Keep a deferred conflict reachable when returning through World

**Newly discovered product defect · P2 · M · high confidence · correct before 1.0.** CQ-01, CQ-02 and CQ-12. M19 #262/#267 and PRs #291/#296, M22 #277 / #308, M23 #280 / #314. No matching open issue. #134 governs narrow modal suspension. Recommended destination is the proposed release milestone.

1. At 1024 × 768 in Willow Bank add an Artwork layer, then paint Solid ground x=4…7 on row 1. Run a second process with -mcp against the same folder. Call apply_blockout with the inspected revision for Water x=4…8 on that row. A stale repeat is rejected.
2. In the editor try Save blockout. Choose Review blockout conflict, check the four disputes, then Defer. [Immediately after Defer](browser/chromium-deferred.png) the header says “Save failed · blockout” and the inspector offers review.
3. Choose World map then Open scene. [After return](browser/chromium-resume.png) the header says “Blockout, Artwork unsaved”. Both the alert and review launcher have gone. Same result on [WebKit before](browser/webkit-deferred.png) and [after](browser/webkit-resume.png). The editor still has the row, layer and the same camera. The other process's bytes are identical.
4. Try Save again. The rejected save restores review. Choose local at 4 and 6, saved at 5 and 7. The independent read shows water at 5,7,8 and ground at 4,6. Undo and Redo, then save Artwork separately. The subsequent read retained the mixed row. [Diagnostic](browser/walk.spec.mjs#L92) · [repeat](browser/repeat.txt).

**Impact and cause.** The author has to provoke a second failure to resume comparison or recover the draft through this control. No data loss observed. [SceneDesk](../../../../web/src/workbench/scene-desk.tsx#L519) holds the conflict snapshot locally, failure targets at line 268 and the alert at 515. Returning remounts the presentation. The working document survives. Lines 1724–1728 rebuild the conflict after another rejection. The action at 3198 depends on this temporary state. The historical desk already used local state for its thumbnail comparison. This audit cannot date the exact symptom to a regression.

**Acceptance for the proposed issue.** Keep a minimal unresolved-review reference keyed by project, stable scene and layer in document state. Revalidate the saved side on resume without writing. Preserve local history and camera. Test Defer → World → return, another room and draft-link entry in both engines with a real independent writer. Require a keyboard-reachable Review action before retry, no PUT or byte change from navigation, fresh resolution choices after a third write, an intact recovery download and removal of stale alerts after reconciliation. Exercise Artwork and paired saves as well as Blockout. Keep private drafts local. No new MCP command is required for presentation alone.
