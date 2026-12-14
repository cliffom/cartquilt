# Post-M25 review · 13 December 2026

[Tracker](../../CARTQUILT_AUDIT_PROGRESS.md) · [D1 opening prompt](../START.md) · [Tested source d86a6ef](https://github.com/cliffom/cartquilt/commit/d86a6ef85618dbc2b3037fb29224b969058637e7)

Only documentation changed between v0.13.0 (`061a11b`) and the tested revision. The [PR checks](https://github.com/cliffom/cartquilt/actions/runs/49211663009) ran on `af3b204`, which has the same Git tree as the release. This checkpoint used a local release build on macOS arm64, Node 24.22.1 and Go 1.27.5. Browser captures used headless Chromium 156.0.8078.4 and WebKit 27.2, DPR 1 and default zoom.

## D1 sparse proposals

**FAILED · complete disclosure before approval.** The scene measured 192 × 120 cells. At 100% canvas zoom the near cell was visible in the 774 × 579 viewport. The second cell began at (1512,936) on a 1536 × 960 plane. Neither panel identified the distant location. Clicking Accept sent a request for the entire candidate in all four browser trials.

| Candidate | Chromium | WebKit |
|---|---|---|
| Blockout · water at (2,2), blocked at (189,117) | [Before Accept](chromiumBlockout.png) | [Before Accept](webkitBlockout.png) |
| Terrain · erase both wall tiles on Base | [Before Accept](chromiumTerrain.png) | [Before Accept](webkitTerrain.png) |

[Probe output](scope.txt) lists scroll offsets, viewport width and height, then scroll width and height. The production frontend ran against the [browser fixture](https://github.com/cliffom/cartquilt/blob/d86a6ef85618dbc2b3037fb29224b969058637e7/tests/e2e/live-proposal.spec.mjs#L116-L185). Its simulated desktop handler deliberately returns HTTP 409 “Unsaved local draft” on every accept request. That response confirms the request reached the handler. These probes did not write to disk or exercise a real Live MCP approval. The [older packaged Blockout reproduction](../../milestone-closure-audit/desktop.md#d1--disclose-all-changed-regions-before-live-approval) established actual writes at `0918591`. Native Terrain commitment remains unverified.

### Reproduce on the opening revision

In an isolated copy of the browser fixture, use `liveFixture` at 1024 × 768 with fresh Threadvale for each case. Delete the first room’s art, set width 192 and height 120, and start with empty top-down Blockout terrain and elements. Add a layer named Base, ID `base`, with two 1 × 1 `wall` tiles at (2,2) and (189,117).

- For Blockout, use `paintAt(2,2)` and append a 1 × 1 `blocked` rectangle at (189,117) to the candidate terrain.
- For Terrain, set `sceneId` to `willow-bank`, `layerId` to `base`, `changed` to true, `patch` to `{"tiles":[{"at":0,"delete":2}]}`, bounds to (2,2) with width 188 and height 116 and focus to (2,2).
- Deliver with `live.show`, record the untouched viewport and click Accept. Check for the stub’s rejection. This describes the old behavior. A regression for the fix must assert that incomplete review prevents approval and that a fully reviewed edit can succeed.

## Workbench and recovery

The original [diagnostic](../../milestone-closure-audit/browser/walk.spec.mjs) completed five workflows per engine. Both retained pixelated rendering and the same fitted plane sizes at all four desktop sizes. Two observations matter to the open findings.

- **R1 · FAILED.** A real second process submitted competing Blockout paint. Defer retained Review. World → Open scene removed both the warning and Review. Another rejected Save restored the action. Saved bytes remained unchanged through navigation and the independent draft survived. The diagnostic records this failure and continues through recovery. Compare [Chromium before](chromium-deferred.png) and [after](chromium-resume.png), [WebKit before](webkit-deferred.png) and [after](webkit-resume.png).
- **N2 · PARTIAL.** The selected edge follows [Blockout](Blockout.png), [Artwork](Artwork.png) and [Sprites](Sprites.png) after keyboard focus leaves the tabs in Chromium forced colors. Windows contrast themes remain open under [#322](https://github.com/cliffom/cartquilt/issues/322).

## D5 version guidance

**PARTIAL.** The [versioned README](https://github.com/cliffom/cartquilt/blob/v0.13.0/README.md#work-live-in-the-editor) and [release notes](https://github.com/cliffom/cartquilt/releases/tag/v0.13.0) explain the v0.12.0 Save behavior and instruct users to upgrade both packages. In both browsers Ctrl+S left the pending proposal unapproved. Actual downloaded pairings and native shortcuts were not retested.

## Verification limits

`npm run check` passed, including 111 Node tests. The 164 historical entries reconciled to 148 removals and 16 approved retentions. The policy probe matched [M25 results](../../m25/policy.json). All 140 original evidence checksums passed.

The expanded focused browser run covered workbench maintenance, sheet patterns, Play controls, toolbar keys, gallery, inspector layout, artwork stack and Scene command menus. Chromium passed 62 cases. WebKit passed 59, skipped the Chromium forced-color case and failed two additional [multitouch cases](../../../../../tests/e2e/playtest-controls.spec.mjs#L700) at the Chromium-only CDP setup step. Both passed in Chromium. Physical touch remains unverified under [#323](https://github.com/cliffom/cartquilt/issues/323). No new packaged-host or participant trials were conducted.
