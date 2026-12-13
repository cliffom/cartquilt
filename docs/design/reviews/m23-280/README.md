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

## Review regressions

At [221b85a](https://github.com/cliffom/cartquilt/commit/221b85a6f8945157cfda4b7047ee541c8170a141), five additional cases reproduced on disposable Threadvale copies. The same tests now check the following outcomes.

- Dropping a resolution request before delivery, deferring and undoing the original stroke previously left no pending save. The editor now keeps the unload guard active and shows **Save outcome unconfirmed**. Save advances the reviewed revision without changing the project and a delayed PUT gets 409. Dropping a response after commit allows the user to download the choices and review the newest saved state. The original draft never overwrites the independent Water cell.
- Another writer can reorder layers while painting. Saving Loom Yard before returning to Willow Bank used to hide the reorder. The original layer and connection identities stay with the draft, so comparison now explains the refusal.
- A saved scene type change made after painting used to disappear from Undo. Undoing the resolution and then the type change now retains the saved Water stroke, including x=8. The history patch uses the decoder’s field order so Save recognizes the response.
- Another write between reading the room and submitting the comparison used to leave review unavailable. The comparison retries with a fresh revision and includes the additional saved tile.
- Missing and null choice coordinates previously selected zero. They now return 400 without changing the project. An explicit (0, 0) remains valid.

The [second review](https://github.com/cliffom/cartquilt/commit/5776fc44501abd3e81ef7cc6b59e887245292dec) exposed three more cases. The focused browser suite now covers each one and a second Save after Undo.

- A successful resolution with a dropped reply followed by Defer, Undo and Save previously reported Saved and reinstated the undone paint. The editor now presents the reviewed Water as the Undo draft against the committed Solid ground. Choosing Water restores the entire pre-commit project. Undoing that decision and saving restores the committed project.
- After an ordinary save lost its reply, a writer painted over those cells before Retry. The superseded request used to block comparison indefinitely. The editor now requires fresh review once the revision has advanced. Repeated Save leaves bytes unchanged, both with the original paint and after Undo.
- Retrying a scene type save after another paint stroke used to lose the scene type history step. The history tracks the profile operation. Undo after resolution and Undo of the profile preserve the other writer’s Water even after this retry.

The [third review](https://github.com/cliffom/cartquilt/commit/ee3aae221d3e2b5361356cfd02d463e4073caefc) and combined review found two cases involving Undo during an interrupted resolution.

- A writer erased x=8 after the resolution committed but its reply was lost. Previously the old Water stroke restored x=8 even when all disputed cells kept Saved. Recovery now offers only the four decisions at x=4…7. Keeping Saved leaves x=8 empty.
- With separate strokes at x=4…5 and x=6…7, a partial Undo previously dropped the second stroke from review. The comparison now offers Water at just x=6…7. Choosing it preserves Solid at x=4…5 and Water at x=8. Undo restores the exact project from before the second decision.
- If a disputed cell was erased, or an independent local paint makes recovery ambiguous, comparison explains the limit. The project stays unchanged. Download preserves the working copy and the attempted choices separately.

A [further review](https://github.com/cliffom/cartquilt/commit/ea8e55b7f8d4a2cccc6ea95318de76f6d1d341fc) extended the draft to x=3…7. Dropping the request before delivery and advancing the revision with the exact saved terrain used to block review of the independent x=3 paint. The confirmed revision advance now retires the old request, which receives 409 on delayed delivery. Fresh comparison counts x=3 as draft only, including after partial Undo and another Defer. Choosing Saved for the disputed cells preserves x=3 Solid and x=4…8 Water. Undo restores the earlier project. If the original request wins the race, the editor retains the interrupted choices and reports five matching cells.

## Measurements and limits

The focused release runs passed 47 Chromium and 47 WebKit scenarios, including the comparison at 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080 and suspension at 390 px. The suite checks pointer input, keyboard focus and native roles. Physical touch and assistive technology were not exercised. The feature uses the existing controls with 164 UI exceptions.

The release kept 24 files and grew from 1,006,901 to 1,016,780 raw bytes and from 459,911 to 462,731 summed gzip bytes. Three cold Chromium 156 launches at 1200 × 800 used 22 requests each on both builds. The temporary startup benchmark used the Threadvale fixture, current Artwork tab and first Play spawn prompt in both runs. It replaced the older Lockkeeper’s Crossing route and editing-mode menu in the benchmark harness. No new asset request precedes ordinary editing.

Resolution covers paints with up to 128 disputed tiles. Deletion, move, profile, marker, override, layer identity and linked geometry conflicts require separate review. No file format migration is needed.
