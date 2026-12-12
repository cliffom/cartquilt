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

The production editor opens World and Scene. Tile and sprite import and search live in the Scene inspector. Play opens from the Scene header.

On the World map, click empty canvas to clear the scene selection, or press Escape while a scene card has focus. Middle-drag pans the map and keeps the selection. Right-click a scene card or its entry in the Scenes list for Open scene, Rename scene, Move on map, and Delete scene. On empty map space, right-click to create a scene at that position or fit all visible scenes. In Blockout and Artwork, right-click a tile for Copy, Cut, Paste here, Move, Erase and sampling. The coordinates in the menu identify the single tile these commands affect. Move selects it for dragging or Shift+arrow movement. Blockout also groups collision overrides and marker or guide placement at that tile. In Sprites, right-click a tile to stage the selected sprite. Right-click a viewport margin for grid visibility and Fit scene. Shift+F10 or the Menu key opens the relevant menu from keyboard focus. Right-clicking toolbars, panel backgrounds and other surfaces without actions leaves the interface as it is. Editable text fields retain the system editing menu.

With no project open, center the Cartquilt mark, **Open Project…**, and **New Project…** in the main window. Show Recent projects by name once a project has been opened. The desktop buttons open native sheets and return focus to their initiating button on cancellation. New Project… uses the native Save sheet with the project name selected at the top. On success the workbench takes over the same window. Getting Started links the Threadvale sample.

On macOS, choose **File → New Project…** (⌘N) or **Open Project…** (⌘O) to open the corresponding native sheet. **File → Open Recent** lists previously opened projects. In the browser, **Switch project** opens a cancellable dialog over the current workspace. It offers the same Open Project… and New Project… actions as the launcher. Confirming the native sheet or activating a recent project opens the destination in the same window. Cancelling the switch returns to the current workspace. Resolve unsaved edits and detached drafts in the current project before switching.

## Scene layout

The production Scene desk supports editing at widths of 1024 CSS px and above. At smaller widths it offers a return to World and retains the scene draft.

- The scene header provides the return to World, the scene name, Export, Scene settings, Play and the Inspector toggle. The project header reports drafts across all three editing tabs.
- Persistent Blockout, Artwork and Sprites tabs precede the canvas tools in the editing toolbar. When space is tight, **Selection options** holds secondary selection commands and the Artwork move option. Undo, Redo and scoped Save sit at its trailing edge. Each tab indicates its own draft. All three modes start with Select / move and Marquee. Both painting tabs group Eyedropper, Brush and Eraser with the brush shapes and selection actions. Disabled actions explain their prerequisites.
- The right inspector extends from the scene header to the bottom of the workspace. It holds terrain and collision controls, artwork layers and tiles, or sprites and actors according to the active tab. Collapse the inspector to widen the canvas and reopen it with the same scope. Cell info starts collapsed, keeps its disclosure state across tool and tab changes, and sits above the full marker list in Blockout. The Blockout tile context menu lists a named Edit action for each marker or guide that covers the tile. Choose **Cell info** in the Blockout tile menu to open the full readout at any tile.
- The canvas footer holds the current editing tool and target, zoom, Fit scene and View. View toggles tile grid, scene references, collision in playable scenes, and the GBC viewport. The **GBC** button beside View reports the estimated scanline peak and opens camera controls independently of frame visibility. Highlight an over-limit peak and select a contributor to focus its instance in Sprites. Reopen GBC to restore a previous actor selection.

## Editing semantics

Separate editing target (tiles, geometry, actors, connections) from visualization (artwork, blockout, collision, guides). Each scene tab remembers its reference choices. Blockout opens with terrain alone. Artwork adds visible artwork layers, and Sprites adds actor placements. Each tab controls its collision overlay independently. Visibility changes never alter gameplay. Geometry brushes cover semantic terrain; collision inspection identifies the source of a blocker and permits explicit overrides. Actor movement uses pixel coordinates with optional grid snapping. Provide predictable selection, brush previews, cancel, sample and undo behavior. One gesture is one transaction. Preserve camera and selection when switching scenes and returning from play.

Use V for **Select / move** and M for **Marquee** across all three modes. Keep Artwork’s grid-snapped V drag and use M for whole-tile enclosure. Blockout selects enclosed paint and Sprites selects enclosed images. Preserve G as a compatibility shortcut for Move in Sprites. See [Selection shortcuts](../editor-guide.md#scene-selection-shortcuts).

In both painting tabs, B selects Brush, E selects Eraser, R chooses Rectangle, G chooses Contiguous fill, and I selects Eyedropper. H toggles pan. Avoid intercepting text inputs and leave keyboard equivalents for every essential pointer action.

If the Artwork brush needs a tile, the canvas footer names the target layer. Click the canvas or press Enter to reveal **Tiles** and focus the first matching tile. If the search has no matches, focus moves to the search field. Choose a tile to return to the canvas, or press Escape to return without a choice. Painting takes a separate click or Enter. The footer also identifies when you need to add, show or unlock a layer.

### Browse source sheets

Open **Artwork → Tiles → Browse** to see a pack in its original sheet layout. Switch sources or zoom in to distinguish similar variants. Search by tile name or original Tiled ID. Matches stay in their original positions, and Enter in the search field moves focus to the first match. Click or activate a tile to use it as the brush. Close or Escape keeps the current brush. Use the **Imports** menu in **Tiles** to add or manage packs.

Drag a manual Tiled stamp to repeat it from the first cell you press, spaced by the stamp dimensions. The canvas previews the whole stroke before release and skips stamps that would extend off the scene. One Undo removes the stroke. Press Escape during the drag to cancel it. Click or use the keyboard to place one stamp on the normal scene grid.

### Paint connected artwork

Import a single-sheet Tiled tileset and its PNG from **Artwork → Tiles → Import**. If the tileset defines a Terrain Set, choose a terrain in **Terrain brush**. Drag or click with **Brush** to connect it to matching artwork on the active layer. Switch to **Eraser** to remove terrain and reconnect its neighbors. Choose **Rectangle (R)** to paint or erase an area and reconnect its neighbors in one match. Drag across the area, or focus the canvas and use the arrow keys and Enter to mark each corner. In **Freehand**, use the arrow keys to preview and Enter to apply. Either gesture takes one undo step. Use **Save artwork** to keep the result. Choose **Manual tiles** or click a tile in the palette to return to manual painting. Imports without terrain rules, including the Verdant sample, are available in the manual palette.

Choose **Contiguous fill (G)** and hover over a cell to preview its region. A fill from an empty cell follows side-connected empty cells. A fill from recognized terrain follows side-connected tiles of the current Terrain Set, including its visual variants. Unrelated artwork blocks either region. Use **Marquee** to select a rectangle before filling to bound the search. Choose **Fill selection** to preview all empty and recognized cells within that rectangle, including separate regions. For 16×16 terrain, both fill tools act on aligned stamps fully inside the selection and the scene. **Eraser** fills only recognized terrain. Click to apply, or focus the canvas and use the arrow keys and Enter twice. The preview includes compatible perimeter changes. Escape cancels, and an applied fill takes one undo step.

The brush uses explicit edge, corner and mixed Tiled variants. Unset Wang slots have index zero. Edge connections use the selected terrain where two recognized or newly painted tiles meet. Corner sets mark the vertices touched by the stroke. Mixed sets also use shared corners where all four participating tiles are present. Erasing clears the incident connections. A recognized neighbor keeps its untouched Wang slots. Empty space, scene edges, artwork from other sets and unrecognized artwork form boundaries. To replace or erase unrelated artwork directly, switch to manual tiles.

Automatic 16×16 terrain snaps to a 2×2-cell grid anchored at the scene origin. A rectangle includes every aligned stamp it touches. The whole stamp must fit, including at the scene edges. Manually placed stamps still use the 8×8 grid, and aligned stamps can join terrain when their four cells retain the original placement identity. Changing a constituent cell breaks that identity. Terrain strokes can only change the active artwork layer. If any affected location has no exact eligible variant, the editor identifies the location and leaves the edit unapplied. Tilesets with pre-1.5 Wang metadata are available for manual painting.

To add variation, mark several tiles with the same edges and corners in Tiled. Exit Terrain Sets mode, select each tile and set **Probability** in its properties. For example, use 10 for plain grass, 6 for small tufts, 3 for dense tufts and 1 for flowers. To set a terrain's **Probability**, select that terrain in Terrain Sets mode and edit its properties. Save the tileset as TSJ or TSX and import it with its referenced PNG. Omitted probabilities default to 1. Existing Cartquilt imports without numeric weights keep their saved exclusions and use the default for other weights. [Tiled tile and terrain probability](https://doc.mapeditor.org/en/stable/manual/terrain/#tile-and-terrain-probability)

Cartquilt uses Tiled's relative weight rule, which multiplies the tile probability by the terrain probability at every marked slot. Exact matches share the same terrain factors, so positive terrain probabilities cancel when choosing among them. Zero tile or terrain probabilities exclude a variant from automatic selection while keeping it available for manual painting and recognition. Weights must be finite and non-negative.

For a new or changed Wang mask, Cartquilt samples the eligible variants in original Tiled tile ID order using a SplitMix64 draw from the scene coordinates at the stamp's top-left. The same coordinates and matching rules give the same selection across preview and apply, regardless of stroke order, project revision or import ID. Neighbors whose mask stays the same keep their tile, and ordinary repainting keeps an existing eligible match. Undo, redo and reopening use the selected tile IDs.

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

## Workbench verification

Exercise World and Scene navigation, layer visibility, brush and tile selection, scene camera controls, collision overlays, and Play in the Go-served editor. Review keyboard focus and panel overflow at 1440 × 900 and 1024 × 768 using a disposable copy of a real project. Hardware values are explicitly labeled estimates. [Editor foundation scenarios](../../tests/e2e/editor-foundation.spec.mjs)
