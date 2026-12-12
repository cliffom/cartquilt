# Resolve disputed Blockout tiles

[Issue #280](https://github.com/cliffom/cartquilt/issues/280) · [Regression and parity](../../../../tests/e2e/blockout-resolution.spec.mjs) · [Tool inputs](../../../codex-plugin.md#resolve-blockout-terrain)

## Reproduction

The [earlier comparison](../release-review/compare.png) used inspector thumbnails. On [main at 7b53052](https://github.com/cliffom/cartquilt/commit/7b530524896034aa324bea717cdcf8b200238cf7), the comparison already opened a full dialog with one camera, Saved and Draft, Defer and Download draft. The regression stopped at the missing **Save resolution** action.

Both 1024 × 768 Chromium captures use disposable copies of Threadvale with two rooms, two layers and two same-name Couriers sharing one sprite. The local stroke painted Solid ground at x=4…7, y=1. A second editor saved Water at x=4…8 on the same row.

| Before | After |
| --- | --- |
| [![Comparison without cell choices](before.png)](before.png) | [![Four outlined cells and a separate row for each decision](after.png)](after.png) |

[Mixed resolution after a third write](mixed.png) shows the second saved stroke and the refreshed revision. The outlined cells have independent choices. The fifth tile of Water has no dispute.

## Observations

- A keyboard launch focuses the Saved radio. Each labeled tile group includes its original value. The current row has a solid outline on the canvas. A status region announces outstanding choices. Shared WorkbenchDialog, SegmentedChoice, Fieldset, ActionButton and DialogActions handle keyboard and focus behavior.
- Escape and Defer return focus to the launcher. The download contains the four original cells. These paths issue no resolution PUT and leave the manifest byte-identical.
- A third save adds Water at (9, 3) and (10, 3). The first PUT against the old revision fails, leaving the latest file byte-identical. The comparison focuses the canvas and clears all choices. The new PUT keeps Draft at x=4 and x=6, Saved at x=5 and x=7, plus the independent Water at x=8 and on row 3. Success returns focus to the editing tab.
- One Undo and Save restores the complete project state from the third write. Redo, Save and reopen restore the resolved project. The test compares actors, layer order and both rooms. A separate history test retains an Artwork draft and earlier saved paint.
- Stdio uses a copy of the exact pre-commit project and supplies its own baseline and draft. Stale, incomplete and repeated requests preserve the saved state. The successful result matches the editor project. The [packaged test](../../../../tests/desktop-live.mjs) also exercises a direct Live resolution and checks rendered terrain and local Undo.

## Measurements and limits

The focused release runs passed 27 Chromium and 27 WebKit scenarios, including the comparison at 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080 and suspension at 390 px. The suite checks pointer input, keyboard focus and native roles. Physical touch and assistive technology were not exercised. The feature uses the existing controls with 164 UI exceptions.

The release kept 24 files and grew from 1,006,901 to 1,012,894 raw bytes and from 459,911 to 461,645 summed gzip bytes. Three cold Chromium 156 launches at 1200 × 800 used 22 requests each on both builds. The temporary startup benchmark used the Threadvale fixture, current Artwork tab and first Play spawn prompt in both runs. It replaced the older Lockkeeper’s Crossing route and editing-mode menu in the benchmark harness. No new asset request precedes ordinary editing.

Resolution covers paints with up to 128 disputed tiles. Deletion, move, profile, marker, override, layer identity and linked geometry conflicts require separate review. No file format migration is needed.
