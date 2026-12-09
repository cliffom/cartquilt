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
- The right inspector extends from the scene header to the bottom of the workspace. It holds terrain and collision controls, artwork layers and tiles, or sprites and actors according to the active tab. Cell info starts collapsed, keeps its disclosure state across tool and tab changes, and sits above the full marker list in Blockout. The Blockout tile context menu lists a named Edit action for each marker or guide that covers the tile. Choose **Cell info** in the Blockout tile menu to open the full readout at any tile.
- The canvas footer holds zoom, Fit scene and View. View toggles tile grid, scene references, collision in playable scenes, and the GBC viewport. The chevron beside View opens the camera controls and estimated sprite counts independently of frame visibility.

## Editing semantics

Separate editing target (tiles, geometry, actors, connections) from visualization (artwork, blockout, collision, guides). Each scene tab remembers its reference choices. Blockout opens with terrain alone. Artwork adds visible artwork layers, and Sprites adds actor placements. Each tab controls its collision overlay independently. Visibility changes never alter gameplay. Geometry brushes cover semantic terrain; collision inspection identifies the source of a blocker and permits explicit overrides. Actor movement uses pixel coordinates with optional grid snapping. Provide predictable selection, brush previews, cancel, sample and undo behavior. One gesture is one transaction. Preserve camera and selection when switching scenes and returning from play.

In Blockout, V selects a painted cell and M starts a marquee. In Artwork, V activates Move. In both painting tabs, B selects Brush, E selects Eraser, R chooses Rectangle, G chooses Contiguous fill, and I selects Eyedropper. H toggles pan. Avoid intercepting text inputs and leave keyboard equivalents for every essential pointer action.

### Browse source sheets

Open **Artwork → Tiles → Browse** to see a pack in its original sheet layout. Switch sources or zoom in to distinguish similar variants. Search by tile name or original Tiled ID. Matches stay in their original positions, and Enter in the search field moves focus to the first match. Click or activate a tile to use it as the brush. Close or Escape keeps the current brush. Use the **Imports** menu in **Tiles** to add or manage packs.

Drag a manual Tiled stamp to repeat it from the first cell you press, spaced by the stamp dimensions. The canvas previews the whole stroke before release and skips stamps that would extend off the scene. One Undo removes the stroke. Press Escape during the drag to cancel it. Click or use the keyboard to place one stamp on the normal scene grid.

### Paint connected artwork

Import a single-sheet Tiled tileset and its PNG from **Artwork → Tiles → Import**. If the tileset defines a Terrain Set, choose a terrain in **Terrain brush**. Drag or click with **Brush** to connect it to matching artwork on the active layer. Switch to **Eraser** to remove terrain and reconnect its neighbors. With the canvas focused, use the arrow keys to preview and Enter to apply. One stroke is one undo step. Use **Save artwork** to keep the result. Choose **Manual tiles** or click a tile in the palette to return to manual painting. Imports without terrain rules, including the Verdant sample, are available in the manual palette.

The brush uses explicit edge, corner and mixed Tiled variants. Unset Wang slots have index zero. Edge connections use the selected terrain where two recognized or newly painted tiles meet. Corner sets mark the vertices touched by the stroke. Mixed sets also use shared corners where all four participating tiles are present. Erasing clears the incident connections. A recognized neighbor keeps its untouched Wang slots. Empty space, scene edges, artwork from other sets and unrecognized artwork form boundaries. To replace or erase unrelated artwork directly, switch to manual tiles.

Automatic 16×16 terrain snaps to a 2×2-cell grid anchored at the scene origin. The whole stamp must fit. Manually placed stamps still use the 8×8 grid, and aligned stamps can join terrain when their four cells retain the original placement identity. Changing a constituent cell breaks that identity. Terrain strokes can only change the active artwork layer. If any affected location has no exact eligible variant, the editor identifies the location and leaves the stroke unapplied. For new and changed variants, the lowest original Tiled tile ID wins. A variant with explicit zero tile probability or an explicit zero-probability terrain in its Wang slots remains available for manual painting and recognition. Tilesets with pre-1.5 Wang metadata are available for manual painting. [Tiled Terrain Sets](https://doc.mapeditor.org/en/stable/manual/terrain/)

New scene offers **Logo**, **Platformer**, and **Top Down 2D** below the scene name. Standalone scenes default to Top Down 2D. A destination starts with the source scene’s type, which the creator can override. Choose an existing scene’s type under **Details**. The editor saves the type immediately and keeps other drafts pending. **Save blockout** includes the type and working geometry. Use the **Scene settings** gear beside **Play scene**, or choose **Scene gameplay settings** in the World inspector, to see the effective movement profile, assign a shared profile or create one from the current settings. The scene type selects the simulator. **World settings** supplies shared walking and jumping parameters, player footprint and camera defaults. Play previews a Logo’s backdrop and visible tile layers.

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
