# Cartquilt UX specification

For control selection, appearance, keyboard behavior and review examples, follow the [design guidelines](../DESIGN-GUIDELINES.md).

## Workbench

A compact, restrained creative application with original Cartquilt branding. Prioritize game artwork and direct manipulation over decorative chrome. Use shared spacing, color, typography, focus, icon and state tokens; tooltips name actions and shortcuts. Start with resizable panels, not a full docking framework.

| Workspace | Primary job |
| --- | --- |
| World | Navigate, arrange and connect scenes; inspect progression and thumbnails |
| Scene | Compose tiles, geometry, actors and gameplay regions |
| Assets | Import, search and manage tilesets, sprites, palettes and reusable brushes |
| Playtest | Start, pause, restart and return to the same editing context |

The production editor opens World and Scene. Tile and sprite import and search live in the Scene inspector. The standalone Assets workspace is part of the fixture prototype. Play opens from the Scene header.

On the World map, click empty canvas to clear the scene selection, or press Escape while a scene card has focus. Middle-drag pans the map and keeps the selection. Right-click a scene card or its entry in the Scenes list for Open scene, Rename scene, Move on map, and Delete scene. On empty map space, right-click to create a scene at that position or fit all visible scenes. In Blockout and Artwork, right-click a tile for Copy, Cut, Paste here, Move, Erase and sampling. The coordinates in the menu identify the single tile these commands affect. Move selects it for dragging or Shift+arrow movement. Blockout also groups collision overrides and marker or guide placement at that tile. In Sprites, right-click a tile to stage the selected sprite. Right-click a viewport margin for grid visibility and Fit scene. Shift+F10 or the Menu key opens the relevant menu from keyboard focus. Right-clicking toolbars, panel backgrounds and other surfaces without actions leaves the interface as it is. Editable text fields retain the system editing menu.

With no project open, center the Cartquilt mark, **Open Project…**, and **New Project…** in the main window. Show Recent projects by name once a project has been opened. The desktop buttons open native sheets and return focus to their initiating button on cancellation. New Project… uses the native Save sheet with the project name selected at the top. On success the workbench takes over the same window. Getting Started links the Threadvale sample.

On macOS, choose **File → New Project…** (⌘N) or **Open Project…** (⌘O) to open the corresponding native sheet. **File → Open Recent** lists previously opened projects. In the browser, **Switch project** opens a cancellable dialog over the current workspace. It offers the same Open Project… and New Project… actions as the launcher. Confirming the native sheet or activating a recent project opens the destination in the same window. Cancelling the switch returns to the current workspace. Resolve unsaved edits and detached drafts in the current project before switching.

## Scene layout

The production Scene desk supports editing at widths of 1024 CSS px and above. At smaller widths it offers a return to World and retains the scene draft.

- The scene header provides the return to World, scene actions, Play, Undo, Redo and Save. Its save state covers drafts across all three editing tabs.
- Blockout, Artwork and Sprites share one tool row above the canvas. Blockout has Select and Marquee. Artwork has Move. Both painting tabs group Eyedropper, Brush and Eraser with the brush shapes and selection actions. Disabled actions explain their prerequisites.
- The right inspector extends from the scene header to the bottom of the workspace. It holds terrain and collision controls, artwork layers and tiles, or sprites and actors according to the active tab. Cell info starts collapsed, keeps its disclosure state across tool and tab changes, and sits above the full marker list in Blockout. Select opens Cell info when the tile contains a marker or guide. **Show cell info** in the Blockout tile menu opens it at any tile. Either action anchors the readout and provides a separate Edit button for each overlapping object.
- The canvas footer holds zoom, Fit scene and View. View toggles tile grid, scene references, collision in playable scenes, and the GBC viewport. The chevron beside View opens the camera controls and estimated sprite counts independently of frame visibility.

## Editing semantics

Separate editing target (tiles, geometry, actors, connections) from visualization (artwork, blockout, collision, guides). Each scene tab remembers its reference choices. Blockout opens with terrain alone. Artwork adds visible artwork layers, and Sprites adds actor placements. Each tab controls its collision overlay independently. Visibility changes never alter gameplay. Geometry brushes cover semantic terrain; collision inspection identifies the source of a blocker and permits explicit overrides. Actor movement uses pixel coordinates with optional grid snapping. Provide predictable selection, brush previews, cancel, sample and undo behavior. One gesture is one transaction. Preserve camera and selection when switching scenes and returning from play.

In Blockout, V selects a painted cell and M starts a marquee. In Artwork, V activates Move. In both painting tabs, B selects Brush, E selects Eraser, R chooses Rectangle, G chooses Contiguous fill, and I selects Eyedropper. H toggles pan. Avoid intercepting text inputs and leave keyboard equivalents for every essential pointer action.

New scene offers **Logo**, **Platformer**, and **Top Down 2D** below the scene name. Standalone scenes default to Top Down 2D. A destination starts with the source scene’s type, which the creator can override. Change an existing scene’s type in **Scene actions** and choose **Save scene settings** from any tab. This writes the scene type alone. **Save blockout** includes the type and working geometry. Use the **Scene settings** gear beside **Play scene**, or choose **Scene gameplay settings** in the World inspector, to see the effective movement profile, assign a shared profile or create one from the current settings. The scene type selects the simulator. **World settings** supplies shared walking and jumping parameters, player footprint and camera defaults. Play previews a Logo’s backdrop and visible tile layers.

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
