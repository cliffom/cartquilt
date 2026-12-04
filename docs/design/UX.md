# Cartquilt UX specification

## Workbench

A compact, restrained creative application with original Cartquilt branding. Prioritize game artwork and direct manipulation over decorative chrome. Use shared spacing, color, typography, focus, icon and state tokens; tooltips name actions and shortcuts. Start with resizable panels, not a full docking framework.

| Workspace | Primary job |
| --- | --- |
| World | Navigate, arrange and connect scenes; inspect progression and thumbnails |
| Scene | Compose tiles, geometry, actors and gameplay regions |
| Assets | Import, search and manage tilesets, sprites, palettes and reusable brushes |
| Playtest | Start, pause, restart and return to the same editing context |

Playtest is directly accessible from Scene; it may be modal initially.

On the World map, click empty canvas to clear the scene selection, or press Escape while a scene card has focus. Middle-drag pans the map and keeps the selection. Right-click a scene card or its entry in the Scenes list for Open scene, Rename scene, Move on map, and Delete scene. Shift+F10 opens the same menu from the keyboard.

With no project open, center the Cartquilt mark, **Open Project…**, and **New Project…** in the main window. Show Recent projects by name once a project has been opened. The desktop buttons open native sheets and return focus to their initiating button on cancellation. New Project… uses the native Save sheet with the project name selected at the top. On success the workbench takes over the same window. Getting Started links the Threadvale sample.

Switch project opens a cancellable dialog over the current workspace. It offers the same Open Project… and New Project… actions as the launcher. Confirming the native sheet or activating a recent project opens the destination in the same window. Cancelling the switch returns to the current workspace. Resolve unsaved edits and detached drafts in the current project before switching.

## Scene layout

- Global shell: project menu, World/Scene/Assets navigation, scene identity, Play action.
- Left: project navigator and persistent layer list with selection, visibility, locking and reorder where applicable.
- Viewport toolbar: select/move, paint, erase, rectangle, fill, sample, stamp, pan and zoom. Expose only supported actions; unimplemented tools must not masquerade as functional.
- Context bar: active target, brush, size, snapping, grid and applicable transforms.
- Central viewport: pixel-crisp scene, hover preview, selection, optional grid, collision and GBC viewport overlays.
- Asset palette: persistent, searchable tiles/sprites/materials/stamps with selection feedback.
- The right inspector holds contextual controls and collapsible hardware diagnostics. It starts directly below the scene header and extends to the bottom of the workspace. The tool row, canvas, and view controls share the column beside it.
- The scene header shows saving, saved, and draft states for all editing tabs. The inspector explains conflicts and unconfirmed saves. Cell info and the view controls show cursor coordinates and zoom.

## Editing semantics

Separate editing target (tiles, geometry, actors, connections) from visualization (artwork, blockout, collision, guides). Each scene tab remembers its reference choices. Blockout opens with terrain alone. Artwork adds visible artwork layers, and Sprites adds actor placements. Each tab controls its collision overlay independently. Visibility changes never alter gameplay. Geometry brushes cover semantic terrain; collision inspection identifies the source of a blocker and permits explicit overrides. Actor movement uses pixel coordinates with optional grid snapping. Provide predictable selection, brush previews, cancel, sample and undo behavior. One gesture is one transaction. Preserve camera and selection when switching scenes and returning from play.

Suggested shortcuts: V select, B brush, E erase, R rectangle, G fill, I sample, H pan, F fit; standard undo/redo. Avoid intercepting text inputs and leave keyboard equivalents for every essential pointer action.

New scene offers **Logo**, **Platformer**, and **Top Down 2D** below the scene name. Standalone scenes default to Top Down 2D. A destination starts with the source scene’s type, which the creator can override. Change an existing scene’s type in **Scene actions** and choose **Save scene settings** from any tab. This writes the scene type alone. **Save blockout** includes the type and working geometry. The R8 movement profile will supply tuning for the chosen type. Play previews a Logo’s backdrop and visible tile layers.

## Quality and acceptance

- Immediate local brush feedback without waiting for HTTP.
- Crisp unsmoothed artwork at integer zoom; pointer-to-tile mapping stays consistent.
- Save failures and conflicts visibly retain drafts; no silent data loss.
- Common tools are discoverable with a visible active target/brush; labeled icons and shortcuts.
- Maintain meaningful focus, keyboard navigation, accessible object lists and readable contrast.
- Panels adapt to smaller screens without obscuring the only way to edit.
- Benchmark large scrolling scenes and verify interaction, not just static screenshots.
- GBC diagnostics are contextual, actionable and honest about estimation assumptions.

## First interactive prototype

Build the actual React shell with local fixture data and reusable components. Demonstrate World/Scene/Assets navigation, layer visibility, brush selection, tile and actor selection, inspector changes, panel resizing, collision overlay and play entry. Use original or existing authorized fixture art. Clearly label simulated actions and illustrative metrics. Review screenshots and real interactions at a representative desktop viewport (1440 × 900) and a narrower viewport (1024 × 768); verify keyboard focus and panel overflow. Use an opt-in preview entry point with fixture-only changes, leaving the existing editor as default. Hardware values are explicitly labeled estimates or illustrative; unavailable tools are disabled or omitted. Migrate each approved workflow to the Go service as a vertical slice; do not build a throwaway second application.
