# Artwork with a long layer stack

[Issue #268](https://github.com/cliffom/cartquilt/issues/268) · [Original CQ-07 trial](../CARTQUILT_UI_UX_REVIEW.md#cq-07--keep-layers-and-brushes-reachable-together--p1--m) · [Regression](../../../../tests/e2e/artwork-stack.spec.mjs)

In a disposable copy of Threadvale, open Willow Bank with twelve empty layers. Import the four cells of [room.png](../../../../tests/fixtures/atlas/room.png) alongside the four starter swatches. Reopen the project and switch to Artwork at 1024 × 768.

| State | Main at 880afa0 | Bounded stack |
| --- | --- | --- |
| Opening Artwork | [The picker extends below the window](before.png) | [Four layers, eight swatches](after.png) |
| After painting on the bottom and top layers | [The active layer is offscreen](paint-before.png) | [The active row and brush stay visible](paint-after.png) |

[Keyboard focus on Lower layer](menu.png) · [Insertion marker after dragging beyond the first four rows](drag.png)

## Measured travel

Starting at layer 12, alternate ten times between layers 1 and 12. Each time, click a layer name, choose the fifth or sixth swatch respectively, then paint in row 5 at columns 5 through 14. Playwright Chromium 156 on macOS scrolls each target into view before the click. Sum the absolute changes in each scroll position and the straight-line distances between consecutive pointer presses. These measurements are in CSS pixels and describe the same 30 presses on each build.

| Measurement | Main | Bounded stack |
| --- | ---: | ---: |
| First swatch top | 838 | 494 |
| Second row bottom | 930 | 586 |
| Inspector scroll distance | 3,883 | 0 |
| Layer list scroll distance | 0 | 2,880 |
| Layer to swatch pointer travel | 3,361 | 3,657 |
| Total pointer travel | 13,063 | 13,391 |
| Fitted scene at 400% | 640 × 448 | 640 × 448 |

Total scrolling fell 26%. Pointer travel grew 2.5% because the palette stays below the entire four-row list. The creator can keep the selected row and brush in view through the whole sequence. Actual wheel input and completion time depend on the author.

## Checks

Chromium and WebKit cover the ten switches, five keyboard moves, a drag to the far end, Undo, Redo, one Artwork save and reopening. The regression compares the order and tile placements on every layer. Keyboard reordering keeps focus on the moved row, even when another layer is active. Confirming deletion brings the active row into view before restoring focus. The 40-layer trial checks keyboard brush recovery, focus, overflow, unavailable deletion, and a long hidden and locked name. It exercises 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080.

The layer list and its scroll offset belong to the workbench. This change leaves the [editor and MCP operations](../../../codex-plugin.md#workflow-inventory), validation, revision checks and Live draft protection unchanged. The [dense restore comparison](../../../../tests/e2e/dense-artwork-saving.spec.mjs) exercises the shared whole-stack save path.
