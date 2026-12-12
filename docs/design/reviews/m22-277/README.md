# Resume the last Scene tab · #277

[Issue #277](https://github.com/cliffom/cartquilt/issues/277) · [CQ-12](../CARTQUILT_UI_UX_REVIEW.md#cq-12--resume-the-last-task-when-reopening-a-room--p2--m) · [Release-backed regression](../../../../tests/e2e/room-context.spec.mjs)

## What changed

At 1024 × 768 in Chromium, the same two returns previously required two extra tab activations. The new route opens directly in the requested room's tab. The Scene heading receives focus. No additional toolbar controls or Tab stops are involved.

| Return | Main at dc51352 | With #277 |
| --- | --- | --- |
| World → Pump House 32 | [Blockout at 500%](before-return.png) | [Sprites at 500%, Courier selected, Artwork draft retained](after-return.png) |
| Scene title → Pump House 2 | [Blockout at 400%](before-picker.png) | [Artwork at 400%, Layer 5 visible in context](after-picker.png) |

## Reproduce the comparison

Use a disposable Threadvale copy with the 34-room fixture from [#276](https://github.com/cliffom/cartquilt/issues/276). Add twelve empty tile layers to Pump House 2 in order, named Layer 0 through Layer 11 with IDs `layer-0` through `layer-11`. Leave the rest untouched.

1. Press Enter on Pump House 32 in World. In Artwork, add a layer. Leave the draft unsaved. Switch to Sprites, select Courier and zoom in once.
2. Use World map, press Enter on Pump House 2 and choose Artwork. Select Layer 5 and scroll the stack to 180 CSS pixels.
3. Use World map, then Enter on Pump House 32. Check the selected tab, focus, zoom, actor row and draft indicator. Use the title picker to open Pump House 2 and check its tab and layer stack.

The saved revision stayed `efa8e47e24a2cd241daa239265d2e8a4774eb36a793bfbbbbb3ff97f6dfe6817` on both builds. The corresponding two-room control used Willow Bank and Loom Yard with the same extra layers and retained revision `80c1cfe22c1f459ee86e801b21dc41723b93ea2b15abc43d690649100da4b45b`. Neither flow sent a write. On both builds the World return advanced browser history by two entries and the picker by one. The two resumed illustrated tabs each fetched their normal artwork catalog. Blockout did not need these reads. In a separate Artwork-to-Artwork round trip, the old layer list reset from 180 px to 108 px, the minimum needed to show the row. The new list returned to 180 px.

## Coverage and limits

- Chromium and WebKit exercise the two-room control at 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080, with a 390 px suspension. Assertions cover keyboard focus and outline, mouse pan and zoom, actor selection, layer selection and scroll, pixelated rendering, history length, undo and exact saved data. A touch case opens a room below the editing minimum and widens the desk.
- A long actor list with 18 rows resumed at 244 px instead of the selected range at 369 px in Chromium. Remember the range in Workspace and reveal the selected actor if the list changes. Removing a selected actor or layer and returning through World or refreshing previously lost the selection on Undo. The room now remembers selections while local history can restore the target, without exposing a missing target for editing.
- A deleted layer falls back to a remaining locked layer with painting disabled. Undo restores the original selection. The [Workspace checks](../../../../tests/model.test.mjs) exercise renames, removed actors, working layers and room ID reuse. The browser opens a second project with identical room IDs.
- Explicit exit navigation checks the source coordinates and URL fragments override mode. The [packaged Live check](../../../../tests/desktop-live.mjs) exercises requested and omitted modes using the same room ID and revision. Navigation does not author any data.
- Accessibility checks use browser focus, names, state and geometry. They do not include a screen reader session or physical touch hardware.
