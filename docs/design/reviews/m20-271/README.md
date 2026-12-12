# Scene selection across three modes

[Issue #271](https://github.com/cliffom/cartquilt/issues/271) · [CQ-13](../CARTQUILT_UI_UX_REVIEW.md#cq-13--give-selection-one-meaning-across-modes--p2--m) · [Editor shortcuts](../../../editor-guide.md#scene-selection-shortcuts)

## What changed

In a disposable Willow Bank on 880afa0, pressing M with Wall selected and dragging from tile (2, 1) to (6, 4) painted a stroke in both Chromium and WebKit. The same two actions now select a 3 × 2 area without adding history. V still includes both endpoints on an Artwork drag. M shares the free dashed enclosure used for Blockout. The first two tool positions, fitted zoom and canvas geometry stay fixed across tabs.

| Mode | Before | After | Chromium at 1024 × 768 |
| --- | --- | --- | --- |
| Blockout | V Select, M Marquee, G Contiguous fill | V Select / move, M Marquee, G Contiguous fill | [Before](blockout-before.png) · [After](blockout-after.png) |
| Artwork | V Move, M leaves the active tool unchanged, G Contiguous fill | V Select / move, M Marquee, G Contiguous fill | [Before](artwork-before.png) · [After](artwork-after.png) |
| Sprites | V Select, M Marquee, G Move | V Select / move, M Marquee, G Move for compatibility | [Before](sprites-before.png) · [After](sprites-after.png) |

The second Artwork button occupies space already reserved for five tools. The existing Move tool in Sprites retains its group behavior. V also drags groups, so a creator can use one move shortcut across modes without invoking a painting tool.

## Keyboard ownership

- **Canvas.** Arrows move the cursor. Enter targets a cell or actor, or marks each corner for M and the Artwork V rectangle. Shift + arrows moves a selection one tile. Shift-click toggles an actor. Shift-marquee adds enclosed actors. H toggles pan. Escape cancels the innermost gesture. Selection alone adds no document history.
- **Painting.** B chooses Brush, E Eraser, I Eyedropper, R Rectangle and G Contiguous fill. Shift-click and Shift+Enter extend a freehand line. Terrain sets retain their existing stroke, rectangle and fill constraints. Stamps, random brushes and sheet patterns retain their own placement rules. Fill selection and Include terrain stay explicit actions.
- **Sprites.** B chooses Place, E Eraser and G Move. A fresh Enter places one copy. A held key cannot place another, and Escape while pressing on empty canvas prevents placement on release.
- **Selection actions.** Ctrl/⌘ with C, X, D or V maps to Copy, Cut, Duplicate or Paste. Delete and Backspace clear eligible selections and consume the key on empty ones. Ctrl/⌘+Z, Shift+Ctrl/⌘+Z, Ctrl/⌘+Y and Ctrl/⌘+S retain history and scoped Save.
- **Other surfaces.** Tab enters the active editing tab. Left, Right, Home and End select modes there. Shift+F10 or Menu opens tile actions at the captured target. Dialogs, popovers, menus, marker placement, text, search, numeric input and input composition retain their own keys. Playtest shortcut help describes the running game. Desktop File commands use Ctrl/⌘+N and Ctrl/⌘+O. Windows menu history delegates to the focused editor or field, and F5 and Ctrl+F5 retain reload handling.

## Verification and tool boundary

[Cross-mode regressions](../../../../tests/e2e/selection-shortcuts.spec.mjs) check keyboard focus, tooltips, toolbar geometry, fitted zoom and pixelated sampling at 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080. They exercise drag cancellation, one-step history, duplicate actor names, group movement, pending drafts after scoped Save, numeric and search input, menus and held keys. [Scene authoring](../../../../tests/e2e/scene-authoring.spec.mjs) reproduced Backspace returning to World after an empty Blockout marquee on WebKit. It now asserts the URL and canvas focus after each unavailable command.

The change affects editor interaction. The existing Workspace selections and SceneDocument transactions still own the same rectangles, actor IDs, validation, history and authored results. The [MCP inventory](../../../codex-plugin.md#workflow-inventory) identifies the corresponding revision-checked operations. No saved schema, Live draft access or headless API changes are required.
