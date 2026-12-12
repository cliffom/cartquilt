# Keyboard travel on the World and Scene desks

[Issue #272](https://github.com/cliffom/cartquilt/issues/272) · [Original review CQ-20](../CARTQUILT_UI_UX_REVIEW.md#cq-20--shorten-keyboard-travel-without-hiding-prerequisites--p2--m) · [Regression scenarios](../../../../tests/e2e/toolbar-keys.spec.mjs)

## Traversal

In a disposable Threadvale, open Willow Bank with the inspector visible and no edits. Start on the selected tab and count each Tab through arrival on the canvas. Reverse with Shift+Tab until back on the selected tab. Both engines gave these counts on macOS. WebKit uses Option+Tab to include buttons. The original audit counted 11 in Blockout. Main at 07f21f0 has focusable Undo and Redo with reasons, bringing that count to 13.

| Mode | 1024 × 768 before, forward / reverse | 1280 × 800, 1440 × 900 and 1920 × 1080 before | All four after |
| --- | --- | --- | --- |
| Blockout | 13 / 13 | 17 / 17 | 3 / 3 |
| Artwork | 13 / 13 | 17 / 17 | 3 / 3 |
| Sprites | 9 / 9 | 13 / 13 | 3 / 3 |

The route is active tab → editing tools → history and save → canvas. Shift+Tab takes the same path in reverse. With no artwork layer the compact toolbar offers Selection options first. Home reaches Select / move and its prerequisite. The 48 px editing row and fitted artwork plane stayed at 640 × 448, 800 × 560, 960 × 672 and 1120 × 784 respectively. Zoom remained 400%, 500%, 600% and 700%.

| Chromium at 1024 × 768 | Main | Grouped commands |
| --- | --- | --- |
| Three Tabs from Blockout | [Eyedropper](before.png) | [Canvas](after.png) |
| Unavailable commands | [Copy](selection-before.png) | [Copy and pressed tools](selection-after.png) |
| History focus | [Undo](history-before.png) | [Undo](history-after.png) · [Forced colors](contrast-after.png) |
| World Fit, then one key | [Tab to Export](world-before.png) | [Right to Export](world-after.png) |

## Command and focus inventory

- **World** previously required individual stops for Zoom out, Zoom in, Fit, Export, Settings, Play and Routes. One horizontal toolbar preserves this order. Tab exits to the map. Backspace on a World command stays on the desk. Closing a connection dialog falls back to the inspector heading when WebKit leaves the document body active. Cards and the map keep their independent action menus and navigation.
- **Scene heading** keeps World and the scene switcher separate. Export, Settings, Play, optional Play from entrance, Routes and Inspector share one stop. Native command popovers keep their own Tab order. Escape returns to the launcher. Dialogs retain their own focus cycle, cancellation and return behavior.
- **Editing mode** remains a tablist. Left, Right, Home and End activate tabs. Inside a horizontal toolbar the same keys only move focus. Enter or Space invokes the focused command. Repeated Enter cannot repeat an action.
- **Editing tools** start with Select / move and Marquee, followed by Eyedropper, Brush and Eraser on the painting tabs, or Move, Eraser and Place sprite in Sprites. Freehand, Rectangle, Contiguous fill and Fill selection follow on the painting tabs. Artwork selection adds Include terrain. Copy, Cut, Duplicate, Paste and Clear follow, or open Selection options and use Up, Down, Home and End. Opening and leaving this popover restores keyboard access to the surrounding commands. Compacting the row transfers focus to the launcher. Expansion follows the focused selection command by ID. If that command disappears, focus falls back to the closest remaining position. A suspended Scene desk keeps expanded commands mounted and returns to the visible launcher when its popover closes, including Play from entrance.
- **History** groups Undo, Redo and scoped Save. Unavailable commands still explain themselves while focused. Disabled actions ignore pointer and keyboard activation. Sprite tools, selection actions and history ask the author to wait during a save and to confirm only after an unresolved write. Ctrl or Command with S, Z and Shift+Z still reach document commands from the selection popover. Fields keep their native editing keys. V, M, G, Backspace and line painting follow the [existing keyboard contract](../m20-271/).
- **After the canvas** the zoom group uses Left and Right. Reaching a limit moves focus to an adjacent command. View, GBC diagnostics and the inspector stay separate. Terrain choices, layer actions and placement targets remain ordinary named controls. This preserves direct access to values, disclosure summaries and independent dialogs. The tile browser already has a roving grid. Desktop File actions, native text editing and Play shortcut help retain their bindings. Three predictable stops avoid another global shortcut that could compete with text, Play and host commands.

## Verification boundary

The [gallery](../../CONTROL-GALLERY.md) demonstrates both an explained unavailable command and native removal from keyboard navigation. Browser tests cover both orientations, zoom limits, mode changes, removal of Include terrain, overflow while focused, menu dismissal and keyboard-only authoring and saves in all modes. [History](../../../../tests/e2e/scene-history.spec.mjs) and [selection](../../../../tests/e2e/selection-shortcuts.spec.mjs) cover undo, movement, pointer input, field ownership and held keys. Tests inspect rendered focus, accessibility names, descriptions and pressed states. Forced colors are emulated. No VoiceOver session or OS-wide Full Keyboard Access setting change was performed.

This is editor interaction only. Keyboard focus does not enter the project, document history, revisions, Live state or MCP. Existing [tool equivalents](../../../codex-plugin.md#workflow-inventory) perform the same authored operations. No dependency or exception was added.
