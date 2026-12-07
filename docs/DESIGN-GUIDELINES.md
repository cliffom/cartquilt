# Cartquilt design guidelines

Use these guidelines when adding or changing a workbench control. The [UX specification](design/UX.md) describes what authors can do in each desk. The [shared components](../web/src/workbench/ui) implement the interaction patterns below.

Use the workbench UI library for every authoring control. Ordinary labeled commands use `ActionButton`, which centers the icon and text as a group. Use `Button` for compound content such as scene thumbnails or controller pads. The library uses Headless UI for button and form primitives, and the browser’s native dialog and disclosure semantics for those surfaces. Put any new primitive in `web/src/workbench/ui/` so all desks can share its behavior and tests. If a platform difference appears, reproduce it on the same control in both rendering engines before changing its styles. Mark representative Playwright tests with `@platform-parity` to run the same assertions in Chromium and WebKit on every PR. Use the packaged desktop tests for behavior that depends on the Wails host.

## Put the action beside its subject

In World, project-wide commands stay available when selection clears. Place the **World settings** gear and **Play World** triangle together at the end of the World map toolbar. A divider separates them from zoom and fit. Group World view, Traversal checks and World connections under **World overview** in the inspector. Selecting a card opens **Scene details**. Switching inspector scope preserves the selection, camera and disclosure state. Clearing selection returns to World overview. Inside the selected scene’s region, show its name and **Open** action first, its type and size next, then **Scene gameplay settings**. Clearing the selection removes that entire region. In the Scene desk, put the **Scene settings** gear and **Play scene** triangle at the end of the command bar in the same order. When the scene has entrances, put its start-point picker beside Play. Keep Eyedropper in Canvas tools on both painting tabs.

In the Scene inspector, align expandable titles with fixed section headings and place disclosure chevrons at the right edge. Cell info starts collapsed. Put it above the scene-wide **Markers and guides** list in Blockout. Start the scene-wide list collapsed and show **Markers** with its total on one line. Put labeled Search and Add icon buttons before the right-edge chevron so both actions remain visible while the list is closed. Search expands the list and focuses the field. Match names and types using the same case-insensitive filtering as the artwork lists. Escape closes the search field, clears the filter, and returns focus to Search. Keep common tile actions at the top of the context menu in a consistent order. Put specialized Blockout actions under Terrain, Collision override, and Markers. The Markers submenu offers a named Edit action for each marker or guide that covers the tile. Use the same flyout menus in the desktop app and browser. Open a flyout on hover, click, or Right Arrow. Flip it at the window edge and return focus to its opener on Left Arrow or Escape. Use the shared tool feedback for rejected canvas moves and clear it on a new selection or Escape. **Cell info** in the tile context menu opens the full inspector disclosure at the invoked tile and focuses its summary. The inspected tile stays fixed as the pointer moves into the inspector. In Cell info, make each editable marker name a button with a pencil icon in the Markers and guides row.

Give each group a visible heading or an accessible name. A command that opens a dialog has a button surface and a label describing its destination. A disclosure has a rotating chevron and reveals content inline. Reserve the ellipsis for a collection of secondary commands.

In Play, use a compact graphite shell with equal shell spacing above and beside the thin screen bezel. Keep the cross D-pad on the left and stagger B below A on the right. Center **Playtest info** above Select and Start. The circled info button opens a modal with the current scene, elapsed time, frame rate, and latest arrival. Its circled info button and Escape close it and return focus to the launcher. Pause the run while the modal is open. Keep the playfield and gamepad fixed on arrival and while opening or closing the modal. Announce traversal through the playtest status region and preserve gameplay focus during traversal.

[Desktop inspector](design/reviews/world-options/scene-inspector-1440x900.png) · [Narrow inspector](design/reviews/world-options/scene-inspector-390x844.png)

## Choose a component

| Need | Use | Behavior |
| --- | --- | --- |
| Open settings or play from a desk | `SettingsPlayActions` | Use the desk’s settings and play launchers as a pair. Both have named icons, delayed tooltips and keyboard focus restoration. |
| Run a command or open a dialog | `ActionButton` | An outlined secondary button by default. Use `fullWidth` for a left-aligned inspector action. Set `aria-haspopup="dialog"` on a dialog launcher. |
| Add an item | `AddActionButton` | Centers the visible plus and label together. Pass the action name as its label. |
| Commit the main action | `ActionButton variant="primary"` | Use the leaf fill for the main commitment in a group, such as Save settings. Within a form, set `type="submit"` explicitly. |
| Confirm a destructive change | `ConfirmationDialog` | Name the affected object and the consequence. The confirm button uses the danger variant and a specific verb. Cancel keeps the current state. |
| Expand controls or read details inline | `Disclosure` | Supply a short label. The native summary supports Enter and Space and exposes its expanded state. Keep interactive children in the body. |
| Select a catalog entry | `Choice` | Supply a visible label, a meaningful empty option and entries with stable IDs. Persist the ID so renaming an entry preserves the selection. |
| Label a native text input, select or textarea | `Field` | Keep the visible label with the control. Use the same type, surface and focus ring for single-line and multiline fields. |
| Switch between mutually exclusive inspector views | `SegmentedChoice` | Label the group and both options. Tab reaches the selected option and arrow keys switch views. Disable Scene details until a scene is selected. |
| Toggle a setting | `CheckField` | Keep the native checkbox and label on one clickable row. Space toggles the focused checkbox. |
| Edit a numeric value | `NumberField` | Put units in the label and pass the supported min, max and step. Allow the intermediate empty input while the author types. Validate the completed draft before saving. |
| Place an icon-only tool on a dense toolbar | `TooltipButton` | Supply an accessible label. The shared tooltip appears after 350 ms of hover or visible keyboard focus. Leaving the control dismisses it immediately once neither trigger is active. Keep focus rings immediate. Use its disabled reason when a prerequisite needs explaining. |
| Offer actions at a canvas location | `ContextMenu` with `ContextMenuGroup` and `ContextMenuItem` | Handle right-click and Shift+F10 on the surface. Capture the map position or tile when opening. Label tile commands with their coordinates and group related operations. Disable commands that cannot act on that tile. Arrow keys move through available commands and Escape returns focus. Outside an action surface, suppress the browser menu. Editable text fields keep their native editing commands. |
| Open a modal from a persistent button | `useDialogTrigger(open)` | Attach the returned ref to the launcher. The dialog chooses its initial focus and the hook restores focus on close for both pointer and keyboard entry. |

Import actions and disclosures from [controls.tsx](../web/src/workbench/ui/controls.tsx), fields from [fields.tsx](../web/src/workbench/ui/fields.tsx), and the focus hook from [use-dialog-trigger.ts](../web/src/workbench/ui/use-dialog-trigger.ts). See the [settings launcher](../web/src/workbench/settings-action.tsx), [confirmation dialog](../web/src/workbench/confirmation-dialog.tsx) and [toolbar button](../web/src/workbench/tooltip-button.tsx) for complete examples.

## Compose and extend

Use library components for new work. When changing an existing control, migrate its peers in the same workflow so the same gesture has the same result. The library owns each control’s surface, text alignment, hit area, hover, focus and disabled appearance. Containers own placement, wrapping and the space between controls. A button must remain recognizable when moved out of an action row.

Keep shared components independent of Workspace, project data and save operations. Pass native attributes, refs and events through to the interactive element. Add a variant when an existing control needs a distinct semantic role across callers. For a new pattern, document its purpose, keyboard behavior and a real use here.

Apply `.editor-theme` to the desk root and import the shared controls stylesheet when using a standalone control. Fields inherit typography from their container. Pass a ref, native constraints and `aria-describedby` to the interactive element. Movement settings associate the horizontal speed with its conversion to tiles per second.

Mount modal forms while open and spread `useNativeDialog`’s `dialogProps` on the native dialog. The form supplies its accessible name and description. Pass a ref for explicit initial focus, such as Cancel on a destructive confirmation. Connect Cancel to `cancel` and successful completion to `close`. Pass the pending flag to keep Escape and Cancel from dismissing an upload in progress. Use `useDialogTrigger` on a persistent launcher, or choose a surviving focus target when an action removes its launcher.

## Visual and interaction rules

- Use the editor theme tokens for surfaces, ink, borders, muted text and accent states. Secondary actions use a raised surface and control border. Primary and danger actions use the paired foreground and background tokens. Control styling lives in [controls.css](../web/src/workbench/ui/controls.css) alongside the shared theme values.
- In compact inspectors, use a 4px corner radius, a 32px minimum height for labeled actions, 4–8px gaps within a group and a divider between scopes. Inherit the bundled Inter variable font for workbench text and form controls across platforms. Reserve monospace for values such as dimensions and coordinates. Center single-line button labels using the visible letters’ cap height and baseline with the shared `ControlLabel`. Pass decorative icons separately to `ActionButton`. Use the same painted-label check for representative controls in browser and packaged Windows tests. Preserve the horizontal alignment appropriate to the action. Pair a 14px decorative icon with a visible label and hide it from assistive technology.
- Keep a visible keyboard focus ring. Follow document order through each group. A modal moves focus to its first meaningful field, keeps Tab inside, and supports Cancel and Escape. After Save or Cancel, return focus to the launcher. If a command removes that launcher, focus the next meaningful item or its group heading.
- In Play, the viewport receives movement and jump keys directly. Keep the playfield free of focus outlines. Tab and Shift+Tab show focus on the control reached, and Escape restores it to the launcher. Preserve the current focus treatment while typing in a field or playing. World and Scene Play use the same pressed treatment for keyboard, controller and on-screen inputs. Keep a button highlighted until the last input holding it is released. With Keyboard shortcuts open, a click or tap anywhere dismisses the panel and returns focus to its trigger. The next gesture operates the playtest.
- Keep labels visible while editing. Indicate drafts in text, identify the field and unit when reporting an invalid value, and retain the author’s input after a failed save. Disable repeat submissions while a save is pending.
- Give the World map the full available height. Show save confirmations briefly in a click-through corner of the map. Use ToastRegion for nonblocking notifications, including live transport errors. Toasts preserve layout and focus, and retry errors clear on recovery. Reserve modal dialogs for decisions that need user input. Report stale conversational writes in chat. Keep save errors and unsaved draft indicators visible while they apply.
- Let action rows wrap and long labels flow. At phone widths the World inspector follows the map and can scroll into view. Scene editing requires 1024 CSS pixels. Keep the return to World available below that width. Preserve nearest-neighbor sampling for scene artwork at every zoom.

## Verify in the workbench

Open a real project and try the control with both pointer and keyboard. Inspect its resting appearance before opening it. Check the selected and empty states, visible focus, Escape, Cancel, Save and the focus destination. Resize to 1440 × 900, 1024 × 768 and 390 × 844. Check wrapping, scroll access, pixel edges and reachable dialog actions at each size.

Run `npm run format`, `npm run check` and the browser spec for the affected workflow. The [settings regression](../tests/e2e/world-settings.spec.mjs) checks placement, visible button surfaces and focus in the running editor and captures the inspector screenshots. Run it with `npm run test:e2e -- world-settings.spec`.

### Workbench form cancellation

Use the same `useNativeDialog` lifecycle for World and Scene settings, artwork layer rename and the project switcher. Settings start on the section selector and hold the dialog open during Save. Layer rename selects the current name and returns focus to the layer’s Actions summary, including after the Scene desk has been suspended below 1024 px.

The project switcher delegates Escape to its visible Cancel action through `requestCancel`. Opening another project can be cancelled during the request or subsequent navigation. Creating a project keeps Cancel disabled until the service acknowledges creation. Cancelling an OS picker restores the launching control or, for a File menu command, the control that had focus before the switcher opened.

Blockout proposals open the target scene and use its ordinary canvas, grid, camera and scene references. Show the displayed movement profile beside scene dimensions for saved scenes and previews. Keep the ordinary scene toolbar visible. Use the same Draft and Saved indicator for human and chat edits while preserving local drafts and undo history. Connection previews use the ordinary World map links and endpoint markers on scene cards. Accept, revise and dismiss proposals in chat. The scene desk’s standard Save button and keyboard shortcut can also save the displayed blockout.

### Scene migration and World arrangement

Open bulk imports in a native form with the JSON field focused. State the scope of replacement beside the grid instructions. Show validation beside the form, keep the input on failure, and offer Review latest for revision conflicts. Cancel and successful submission return focus to the launching action. In Arrange World map, use labeled checkboxes for the cards to move and describe the empty selection before the author submits.

Show platformer reachability in a Scene inspector disclosure. Offer a spawn or entrance selection, report results in tile coordinates, and distinguish a solid target from one that sampled play did not reach.
