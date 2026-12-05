# World Map options · final design review

Reviewed the settings workflows in Lockkeeper’s Crossing and the platformer controls in Forest Path against the [workbench design guidelines](../../../../DESIGN-GUIDELINES.md). The [annotated tour](tour/README.md) shows the controls in context.

| Workflow | Finding and resolution |
| --- | --- |
| Desktop File menu | Tested New Project and Open Project in the packaged macOS app, cancelled both native sheets, opened a sample project and selected it from Open Recent. Verified ⌘N and ⌘O in the active workspace. |
| Context menus | Right-click or Shift+F10 opens commands for the [empty map](world-context-menu.png) or the [scene canvas](scene-context-menu.png). The tile menu groups clipboard and move commands, collision overrides, and marker or guide placement. Tested single-tile edits and undo inside multi-tile regions on both editable layers. Right-clicking a toolbar or dialog heading leaves it closed. Editable text fields keep the system editing commands. |
| World map feedback | The map extends to the bottom of the desktop window. Position saves appear briefly over the map. Failed saves and unsaved scene drafts remain visible. |
| World map toolbar | The World settings gear and Play World triangle share a group after zoom and fit. Each icon has a delayed tooltip, an accessible name and a keyboard focus target. |
| Inspector scope | World overview groups view filters, traversal checks and all World connections. Scene details opens on selection and groups the scene’s settings, entrances and exits. Arrow keys switch scopes while the map keeps its selection. |
| World settings and scene overrides | World defaults now group starting point, gameplay defaults, new scenes, footprint and transitions. The dialog heading identifies World settings when editing shared catalogs from a scene. |
| Profiles, presets, regions and floors | Selects, text inputs and multiline layer names now share a surface and keyboard ring. Creating or duplicating a catalog entry focuses and selects its name. Fixed cameras hide follow-only settings. Jump controls display readable initial values and retain the precision of typed edits. |
| New Scene, entrances and exits | Checkboxes and labels share one clickable row. Return coordinates identify their tile units. Long forms scroll above the action row, keeping Cancel, the primary action and the draft indicator in view. |
| Saving and conflict recovery | Draft text accompanies pending edits. A rejected save retains the fields. Discarding a conflicting settings draft opens a confirmation with Cancel focused. Escape returns to the recovery button. |
| Playtest | Movement and jump keys preserve the playfield’s resting appearance. Tab and Shift+Tab identify the active control. The header’s × button has a “Close playtest” tooltip and a 44 px target. Closing with the button or Escape returns focus to the launcher. WebKit can reach playback and directional buttons through native Tab navigation. |

## Browser evidence

Reviewed pointer and keyboard interaction at 1440 × 900, 1024 × 768 and 390 × 844. The service-backed suite covers 241 scenarios. Chromium and WebKit exercise tile edits, keyboard movement, collision overrides and guide placement, including menu navigation at the minimum scene-editing size of 1024 × 480. Both launchers show measured FPS beside the timer, including during a room change. Chromium and WebKit verified identical keyboard and gamepad highlights after a room change at 390 px in World Play and 1024 px in Scene Play. Two additional WebKit scenarios exercised platformer exits from World Play and from a jump onto a branch in Scene Play. The earlier six focused WebKit checks covered keyboard navigation to a filtered destination at desktop and narrow widths, entrance checks against unsaved terrain, competing edits to an exit, renaming a profile with a sub-0.001-tile jump, and separately readable labels on reciprocal routes. [World settings](../../../../tests/e2e/world-settings.spec.mjs) · [Playtest controls](../../../../tests/e2e/playtest-controls.spec.mjs)

[Desktop World settings](world-settings-1440x900.png) · [Narrow return-route form](return-route-390x844.png) · [Keyboard play at scene-editing width](keyboard-play-1024x768.png)
