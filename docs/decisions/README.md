# Cartquilt decisions

Use this log for choices that change project compatibility, state ownership, creator interactions, runtime behavior, or distribution. **Accepted** records an established direction. **Proposed** identifies a choice awaiting evidence. A milestone tracks implementation separately. Add a dated entry or a linked record with context, alternatives, choice, consequences, and a verification or revisit condition. When replacing a decision, mark it superseded and link its successor.

### D01 · Local project and browser state

**Accepted · Architecture · 2026-11-26 · M0.** The loopback service owns the saved snapshot and revision. Each scene document owns its baseline, editable copy, and history. The workspace owns camera and selection. Putting all of this into one persisted document would cause viewing the map to look like editing it. Keep camera movement out of save conflicts and make both authored layout and content changes visible. The world → scene → world regression is the check.

### Room search across World filters

**Proposed for review · Interaction · 2026-12-12 · [#276](https://github.com/cliffom/cartquilt/issues/276).** Restricting lookup to visible cards hides rooms the creator needs. Clearing both filters discards their working view. Keep the query in the open control and track one revealed ID in the Workspace view. A new selection or filter change ends that exception. Revisit the eight-room cutoff if more short lists need scrolling. [Browser evidence](../design/reviews/m22-276/)

### D02 · Shared operations and explicit saves

**Proposed · Architecture · 2026-11-26 · M1.** Direct plugin writes to project JSON would bypass browser validation and race an open draft. Route browser saves and MCP applies through one local project service. Keep UI controls and MCP arguments as adapters over the same typed operations. Go validates and commits against the base revision. The browser can apply operations provisionally for immediate feedback and undo. Shared fixtures catch semantic drift between the two languages.

An apply identifies the exact reviewed proposal. A stale revision requires a fresh comparison. An open dirty tab keeps its draft and original base when another client saves, receives notice of the new revision, and can reconcile explicitly. Test this with two processes and a restarted service before accepting the design. Decide session discovery and draft notification transport during M1/M4.

### Receipts for saved sprite changes

**Proposed for review · Architecture and interaction · 2026-12-12 · [#283](https://github.com/cliffom/cartquilt/issues/283).** An agent can commit while no editor is open. Its inverse belongs to the saved change. Putting it on a browser Undo stack would change the meaning of the creator’s next keystroke. Cache the eight most recent actor receipts for this user, canonical path and project ID. Publish them under the manifest lock, using the file identity and revision to select the current generation. Never read attribution from gameplay JSON. Surface unknown writers as external saves.

Use the existing batch validator with a cached inverse and the latest inspected revision. A reversal is itself a saved change. Its source receipt and base revision identify an identical retry. Cache eviction, an untracked manifest replacement or working on another computer loses the local chain. The saved project remains usable. Revisit retention and identity if cross-device history becomes a requirement. [Evidence](../design/reviews/m23-283/)

### D03 · Editable blockouts and collision

**Proposed · Interaction design · 2026-11-26 · M3.** Store a blockout as editable grid regions, placements, and references. A generated bitmap alone would lose the intent behind a bridge or gate. Render art, collisions, triggers, and selections separately. Store authored collision cells and object footprints, then derive effective occupancy with a source reference per blocker. A red overlay is the initial visual treatment. Patterns, labels, and keyboard inspection must also distinguish blocked space.

Prototype one river crossing with a collidable crate. Test moving the crate, changing the artwork, hiding collisions, and navigating the route. Decide directional collisions, actor groups, and tile-level exceptions against movement fixtures before extending the format.

**Accepted direction · Interaction design · 2026-11-26 · M3/M6.** Use the blockout as the base authoring layer for top-down and platformer scenes. Terrain and platforms supply playable geometry. Visual layers supply background, terrain art, and foreground detail. Objects and connections have their own editing controls. Draw order and layer visibility control presentation. Gameplay changes come from edits to geometry, object footprints, or explicit collision overrides.

**Proposed implementation.** Bind platform artwork to the stable ID of its blockout shape, so one move updates both the rendered placement and the collision footprint. Keep derived collision and authored overrides distinguishable in the editor. Use the [scene-layer checks](../archive/ROADMAP-poc.md#scene-layers) to verify these behaviors before settling the layer schema and Tiled mappings.

### D04 · Repo-backed plugin delivery

**Accepted direction · Distribution · 2026-11-26 · M4.** Publish the marketplace catalog, plugin package, bundled skills, and MCP contract from this repository so the editor and plugin can be tested against the same revision. A separate marketplace repository would require coordinating two releases for this single plugin. Keep plugin version, service protocol version, and project schema version identifiable independently. Clean-install and upgrade tests on both surfaces are the release evidence. [Delivery plan](../codex-plugin.md)

### D05 · Play the layout before producing art

**Accepted direction · Product · 2026-11-26 · M3/M6.** A generated scene must be playable with placeholders. Designers need to discover that a jump is too wide or a walk takes too long while changing the layout is cheap. Treat terrain, object bounds, entrances, movement settings, and collision overrides as authored scene data. Tile bindings and sprite frames supply appearance. Changes to gameplay made during an art pass should appear as explicit edits in the proposal.

**Accepted direction · Architecture · 2026-11-26 · M2/M3/M6.** A world contains one or more scenes and derives its connections from scene exits that reference destination scenes and entrances by stable ID. Each scene owns the layout and gameplay data needed to play its blockout. The project owns a shared asset catalog. Scenes reference tilesets, sprites, and animations by stable ID and own their individual placements and bindings. Verify this by following an exit between two playable blockouts, then binding the same asset in both scenes and previewing a shared asset update in each.

**Proposed implementation.** Use a common scene document and select movement behavior per scene. Top-down movement needs planar speed and footprint tests. The platformer also needs gravity, jump impulse, grounded state, and directional contact handling. Keep shared world references, art bindings, and timing capture independent of these profiles. Exercise both profiles before designing an extension API for additional modes. The first proof is the paired [playable slice](../archive/ROADMAP-poc.md#the-first-playable-slice).

### D06 · Tiled scene interchange

**Accepted direction · Architecture · 2026-11-26 · M3 and follow-up.** Ship editable Tiled export with the first playable blockouts. Use Tiled JSON as an interchange format over Cartquilt's saved scene model. Native Tiled project storage would require a convention for every Cartquilt runtime and authoring concept before the first playtest. Cartquilt owns scene and object IDs, movement profiles, traversal recordings, actor animation bindings, and entrance-to-exit links. A later Tiled world export can carry map placement while Cartquilt retains the transition graph.

**Proposed implementation.** Use finite orthogonal maps with tile layers for appearance and editable objects or layers for blockout geometry, entrances, exits, and authored collision overrides. Carry stable Cartquilt IDs in custom properties and retain the source scene revision for reimport. Derive effective collision from imported geometry and authored overrides through the same validation path used by native edits. Document the supported mappings before shipping export.

**Implemented export subset.** Export the saved scene as a ZIP with a `.tmj`, an external image-collection `.tsj` when artwork needs it, and relative PNG dependencies. Export the backdrop as an image layer, actors as tile objects, and blockout and connections as object layers. Store Cartquilt IDs, movement profile, destination references, and source revision as custom properties. Native project saves remain authoritative for the catalog, world graph, and revision checks.

Bring supported reimport changes through the proposal and revision checks in D02. Verify reimport without edits, an art-only edit, and a geometry edit across the top-down and platformer fixtures before releasing import. Use the [roadmap checks](../archive/ROADMAP-poc.md#tiled-compatibility) to verify replay timing, collision, and reference integrity. Expand the format subset when representative external maps establish what creators need.

**Accepted · 2026-12-09 · Tiled terrain painting.** Keep the terrain matcher in the Go project service. The editor asks it to resolve a stroke against the current working artwork layer and applies the result as one draft edit. MCP previews and applies against a saved revision. Store source rules in the import and record stamp identity beside painted regions. Inferring 16×16 placements from four tile IDs would make manually reconstructed cells eligible for implicit edits. Revisit the matching semantics when introducing terrain fills. [Terrain brush workflow](../design/UX.md#paint-connected-artwork)

**Accepted · 2026-12-10 · Weighted Tiled variants.** Persist Tiled tile and terrain probabilities with the imported stamp and terrain set. Sample eligible exact matches in source tile ID order using the aligned scene coordinates and preserve already compatible eligible artwork on repaint. Retain legacy exclusions and keep manually chosen variants on unchanged neighbors. Browser and MCP previews use the same Go matcher, and saved layers retain the chosen artwork IDs. [Terrain brush workflow](../design/UX.md#paint-connected-artwork)

**Accepted · 2026-12-09 · Source sheet browsing.** Store original sheet geometry with the import and expose it in both artwork catalogs. Draw the original sheet as one image with tile controls at the saved positions. When a Tiled import has a color key, store a color-keyed preview alongside the original PNG so transparent pixels match painting and export retains the source. Keep inspection and search local to the picker, and use the existing brush command when the author chooses a tile. [Browse source sheets](../design/UX.md#browse-source-sheets)

**Proposed · 2026-12-12 · World export selection.** Keep checks local to the open dialog and keyed by saved scene ID. Share name and ID matching with room navigation, with native checkbox semantics for multiple selection. Restrict the group checkbox to matches so narrowing the list can never silently clear earlier picks. Reserve **Clear all** for the full project. The editor and MCP keep the same saved-revision archive request. [Review evidence](../design/reviews/m22-278/)

**Accepted · 2026-12-09 · Connected authoring handoff.** Export selected saved scenes as ordinary Tiled maps with relative tileset references, shared PNGs and a versioned Cartquilt manifest for cross-map IDs. Keep saved routes in the project manifest and evaluate them with the same deterministic simulator in the browser and MCP. Retain references in route records when rooms or entrances are removed so subsequent runs can report the missing start or target. [Archive and route formats](../authoring-workflows.md)


**Accepted · 2026-12-09 · Manual stamp strokes.** Anchor repeat placements at the pressed scene cell and step by the stamp footprint. Preview the stroke in the editor and commit the complete stamps in one artwork edit with their source cell identities. MCP takes the same top-left placement cells in one operation. [Issue #200](https://github.com/cliffom/cartquilt/issues/200)

### D07 · Create an empty local project

**Accepted · Architecture · 2026-11-26 · M0.** Create a blank project at an explicit absolute folder path and persist a versioned `project.json` with a stable project ID and an empty scene list. The browser and MCP tool use one creation function. Requiring a new folder gives the creator a clear destination and prevents existing files from being replaced. Use the normal project loader for empty projects and examples alike. Exercise both creation paths, reopening the saved file and checking that an existing folder survives a second request.

**Accepted · 2026-11-27.** Use the saved project folder or JSON path to locate a project in the browser and MCP. The saved ID identifies the project and the revision identifies its current content. Readable browser routes belong to one running server. Verify that an independent server and MCP session can load the same saved project by path.

### D08 · Project services and frontend build

**Accepted · Architecture · 2026-11-27 · M0.** Keep saved project data and filesystem operations in `internal/project`. HTTP and MCP packages adapt those operations to their respective transports. The executable wires them together. Vite serves frontend source during development and proxies project requests to the loopback Go service. The production build is served alongside the API by Go. Verify the same project workflow through both frontend entry points and the MCP transport.

`npm run dev` starts Vite and a pinned Air watcher. Air rebuilds the Go service on source changes and retains the same backend port throughout the development session. Vite keeps the browser open during Go restarts so in-tab edits remain available.

### D09 · Save a blank scene from the world map

**Accepted · Architecture · 2026-11-27 · M1/M2.** Give each blank scene a stable ID, tile dimensions, and an initial world position. An empty artwork field displays a tile grid. Scene creation appends to the submitted project revision under a per-manifest file lock and publishes the updated manifest by rename. A stale tab can refresh additions while retaining its scene drafts. Verify that another tab and a fresh service can read the same saved scene.

Rename, duplicate, border color, and delete use the same manifest write path. A duplicate has a new scene ID and position and copies the saved scene, including its asset references. Rename and border color preserve the active scene's actor draft and undo history. Delete requires confirmation in the editor. Border color is optional scene metadata for the world map.

### D10 · Scene card counts and sprite budgets

**Accepted · Interaction design · 2026-11-27 · M2/M5.** Show scene dimensions in tiles and counts for actors, sprite tiles, and triggers on each world-map card. Estimate sprite tiles from actor dimensions in 8×8 cells and count each referenced sprite once. For a single-screen scene, also estimate the number of 8×8 hardware sprites across all placed actors and the peak on any scanline. Flag estimates above 40 total or 10 on a scanline. These checks cover static placements. Scrolling scenes need a camera-aware check. Set engine budgets for actors, sprite tiles, and triggers using the compiled runtime's allocation and behavior. [Game Boy object attribute memory](https://github.com/gbdev/pandocs/blob/master/src/OAM.md)

### D11 · Persist world-map positions

**Accepted · Architecture · 2026-11-27 · M2.** Save each scene card's integer `world.x` and `world.y` in the versioned project manifest when a drag completes or the creator moves it by keyboard. These are unzoomed editor layout units. Keep the view's pan and zoom local. Save positions through the revision-checked scene operation so other drafts can stay open.

Tiled's `.world` format associates each exported map file with a global pixel position. Define how editor layout units map to those pixels when whole-world export is implemented. [Tiled worlds](https://doc.mapeditor.org/en/stable/manual/worlds/)

### D12 · Scene entrances and exit triggers

**Accepted · Architecture · 2026-11-27 · M2.** Save entrances as named tile positions and exits as named rectangles in scene-local tiles. An exit references its destination scene ID and an entrance ID scoped to that scene. Derive world-map arrows from those exits. The project loader checks bounds and references, and scene writes reject removing a destination with incoming exits. The diagnostic identifies the source exit to relink or remove. Verify that renaming the destination preserves the connection and that opening an arrow selects its exact trigger.

**Accepted · Interaction design · 2026-11-27 · M2.** Open the scene grid’s context menu to place an entrance or exit at the clicked tile. Drag across the grid or click one corner and Shift-click the opposite corner to select a rectangle for an exit. Use the Exit tool or the context menu inside the selection to assign it. You can also drag with the Exit tool or enter tile coordinates and dimensions with the keyboard. An entrance sets one precise spawn tile for both movement profiles. The player’s collision footprint and arrival rules belong to the movement profile.

The editor and world map previews share tile hover, rectangle selection, and the grid context menu. The menu lists individual removal actions for connections that overlap the clicked tile or its active selection. Each action confirms the named connection before saving the removal. The entrance action appears only for single-tile contexts and requires an empty tile. Adding an exit from the menu requires an empty trigger area.

**Accepted · Architecture · 2026-12-07 · GitHub milestone 10.** Append endpoints to saved rooms in the same revision-checked scene batch that creates the rooms. Separate saves expose incomplete routes during migration. Validate all endpoints against the combined project, preserve saved scene data, and use the batch receipt for an exact retry. Expose effective collision for source-map comparison through the same resolvers used by Play. Deriving a second grid from the raw manifest would duplicate collision rules. The [scene migration regression](../../tests/e2e/scene-migration.spec.mjs) checks the recorded doorway round trip and compares the collision grid with Cell info.

### D13 · Persist the blockout authoring layer

**Accepted · Architecture · 2026-11-27 · M3.** Store optional scene blockouts as non-overlapping terrain rectangles and independently placed, scene-scoped markers and guides. Unpainted tiles carry no terrain assignment. A brush replaces or erases the intersecting terrain portion and preserves geometry outside the brush. This lets creators paint over an existing plan while keeping points such as a spawn or checkpoint and guides such as a patrol range or camera frame. Stage exit markers carry planning intent. Scene connections continue to own the linked exits.

The browser and MCP apply the same ordered edit batch through the project revision and atomic write path. MCP can validate and inspect a candidate without saving. The movement profile records design intent for the runtime and Tiled mapping work. Terrain visibility stays an editor setting. Browser history includes actor drafts and blockout changes. Restoring a blockout checks the current project revision and updates only the saved blockout layer.

**Implemented for review · 2026-12-03.** For a new blockout element, derive its ID from the base revision, scene ID, index in the ordered edit batch, and normalized placement. This lets preview and apply agree across processes. Existing elements keep their IDs on update. Repeating an apply with its original revision uses the existing stale-write check. [Issue #60](https://github.com/cliffom/cartquilt/issues/60)

**Accepted · Interaction design · 2026-12-06.** Show named marker and guide edit actions in the tile context menu. Include all items that cover the invoked tile so repeated symbols and overlapping items can be identified at the canvas. Open Cell info from the context menu for the full readout. Explicit tile inspection stays fixed while the author moves from the canvas to the inspector. The inspected tile and terrain selection are independent, so opening Cell info from a menu leaves the terrain move target intact. The shared browser and MCP fixture verifies the names and the saved revision. [Issue #151](https://github.com/cliffom/cartquilt/issues/151)

### D14 · Scene artwork layers

**Accepted · Architecture · M3/M6.** Save scene tile layers in bottom-to-top order with stable IDs, names, and visibility. Each layer stores non-overlapping rectangles referencing reusable 8×8 tiles. A brush replaces the selected layer inside its rectangle. The player spawn, terrain, and scene connections keep their own saved geometry.

The asset library lists bundled artwork and standalone PNGs in project-local `assets/tiles/` and `assets/sprites/` folders. A loose PNG reference incorporates its kind and filename. Each sprite placement creates a scene actor with its own ID, dimensions, and pixel position. The scene editor saves actor placements, position updates, removals, and layer changes through revision-checked scene writes. **Show artwork** hides the visual layers and actor sprites to reveal the blockout.

**Accepted · Architecture · M6.** PNG tilesheets, PNG sprites, and `gbc-atlas` v1 packs enter the same project-owned catalog. Imports copy the source and display images into content-addressed project storage and assign stable IDs to the placeable assets. Atlas imports retain the source manifest, validate cell palettes and sprite pairs, and expose tile cells and named sprite regions for placement. Animation editing and explicit replacement build on the retained metadata and IDs.

**Accepted · Interaction design · M6.** Make the library reachable from the project menu before a scene exists, and from Artwork when placing assets. Browse by type or name, preview a selection at pixel scale, then choose to use it. The import view shows format-specific file fields and validates uploads in place. Successful imports return to the library with the new assets visible.

**Accepted · Architecture · v0.7.0.** Remove an unused import as one revision-checked catalog edit shared by the editor and MCP. Count references across every saved scene, including hidden layers and sprite actors. Keep content-addressed images on disk because other imports or manifests in the same directory can share them. [Issue #190](https://github.com/cliffom/cartquilt/issues/190)

Move selects cells on the active tile layer. A rectangular selection can cut through a paint stroke or span several assets. Moving the selection preserves their spacing and takes one undo step.

Paint remembers the last tile brush during an editor session. Sampling reads the clicked cell on the active visible tile layer, even when another layer or a sprite covers it. Placement previews use the asset’s pixel dimensions and outline every grid cell it occupies.

Artwork and blockout edits share the scene's undo order. Reserve history entries when the editor submits a gesture and retain them after the save succeeds. Tile painting, erasing, and layer changes restore the previous layer data through a revision-checked service operation. Undoing sprite removal restores its original ID, metadata, and draw order.

### D15 · Scene editing on a shared grid

**Accepted · Interaction design · 2026-11-28 · M3/M6.** The Inspector selects one editing layer at a time. Artwork groups the backdrop, ordered tile layers, and sprites. Blockout is an optional base for terrain, spawn markers, and guides. List Artwork directly above Blockout. Group Connections under Overlays for editing named entrances and exit triggers. Use the active editing target as the switcher above its tools. Show the tile stack in Artwork with the topmost layer first. Each row selects a layer and provides visibility and delete controls. Dragging a row saves its new position in one undo step. Keep scene metrics collapsed until requested. Show the scene thumbnail on the world map Inspector and keep actor properties directly accessible when an actor is selected. Connection markers are editor overlays so their bounds remain legible over finished art. The scene header holds scene-wide history.

All layers share the scene origin, 8×8-pixel cells, camera, and tile selection. A sprite can span several cells and retains its pixel dimensions. A doorway, a walkable tile, and an exit can occupy the same cell and each can be edited independently. Selecting Blockout dims visible artwork as a tracing reference. The eyes in the layer list affect only the current view. Play reads the saved spawn and gameplay geometry even when their layers are hidden.

**Implemented · Top-down preview.** Run one scene in a modal so play input stays separate from editing and undo history. The placeholder player has an 8×8-pixel footprint and moves one pixel per simulation tick at 60 ticks per second, along the most recently pressed direction still held. The full footprint must stay within scene bounds and clear of blocked cells. Unpainted and other terrain are passable for this first profile. Require a passable authored player spawn. Start elapsed simulation time on the first movement input and pause on focus loss or an interrupted frame loop. Restart resets position and time.

### D16 · Product evolution checkpoint

**Accepted direction · 2026-11-28 · R0.** The playable top-down preview at `1aafe99` closes the proof-of-concept phase. Focus on engine-independent, geometry-first GBC scene authoring rather than broad competitor parity. Preserve the existing service, schema, tests and preview; the former roadmap remains historical evidence. See [vision](../VISION.md).

### D17 · React workbench and independent editor core

**Accepted direction · 2026-11-28 · R0/R1.** Adopt React with TypeScript and Vite for the workbench, and Canvas 2D as the initial dedicated renderer, subject to benchmark validation. Preserve Go authority and framework-independent document, commands and simulation. Migrate vertical slices rather than mechanically porting DOM code. D15 describes the legacy layout; the [UX specification](../design/UX.md) supersedes its inspector-first presentation while retaining shared-grid and visibility semantics. D02 remains proposed; unified operations will be delivered incrementally. Verify with existing behavioral tests, visual review and renderer benchmarks.

### D18 · Geometry and effective collision

**Accepted direction · 2026-11-28 · R5.** Evolve the existing blockout as authored geometry; derive collision from terrain, physical footprints and sparse overrides. No second independent full map. Establish movement-profile rules and shared fixtures before extending simulation. Preserve v1 compatibility and artwork independence. See [architecture](../ARCHITECTURE.md).

### D19 · Explicit saves for workbench blockout drafts

**Implemented for review · Architecture and interaction · 2026-11-29 · R3 first slice.** The workbench draws provisional brush cells immediately in a viewport-sized Canvas 2D layer over the scene artwork. Pointer release commits one local terrain transaction to SceneDocument. Undo and redo operate on complete strokes, including after save. Workspace keeps World and Scene camera state independently.

Save blockout submits the current layer and project revision to the existing blockout restore route. Go validates the layer and commits it with the same revision and manifest write path used by legacy and MCP blockout edits. SceneDocument advances its baseline after a validated response. Failed saves retain the draft and undo history. An unconfirmed submission stays pending through Undo. If its original revision is still current, the workbench replays the original write before saving the latest draft. Workbench saves request a fresh revision even when the restored terrain matches earlier bytes, so a delayed request cannot reuse that earlier revision. A revision change can be retried against the latest project when the target's saved blockout matches the draft's baseline or its unconfirmed submission. A changed target blockout is shown alongside the draft for comparison. Metadata saves preserve the baseline used to compare a pending blockout. A draft whose scene was removed or resized remains available as a JSON download, including when Save first discovers the scene change. Compatible scenes continue to save. Save shortcuts during a drag wait for the gesture to commit. A rejected or canceled stroke cancels the queued save, and any rejection stays visible. A stroke splits only the terrain rectangles it touches and can merge full-edge neighbors of the changed rectangles. If this exceeds the region cap, full-edge compaction can also join untouched rectangles without changing their tiles.

**Implemented for review · Blockout selection.** Select (V) picks or drags one painted terrain cell. Clicking an empty cell clears the selection. Marquee (M) selects the painted cells fully enclosed by a free-drag dashed rectangle. Hovering in Marquee leaves the cell highlight off. Dragging a selected painted cell with either tool moves the selected terrain together and preserves its gaps. The eyedropper sits beside the Terrain palette and returns to the brush after sampling. Marker and guide placement can target any tile on the grid, independently of terrain selection. A click defaults to a player spawn and a drag across tiles defaults to a named section. Existing markers and guides reuse the grid picker. Their type, label and geometry stay in the edit dialog’s draft until Apply changes.

### D20 · Paint existing project tiles in the workbench

**Implemented for review · Architecture and interaction · 2026-11-29 · R4 first slice.** The Scene desk can switch between Blockout and Artwork. In Artwork, choose a tile from the project catalog and a visible layer. The viewport previews the stroke in layer order at integer zoom, with transparent tile pixels showing the underlying scene. One completed stroke adds one entry to the shared SceneDocument history.

Artwork saves write the existing tile layer representation through the revision-checked artwork restore endpoint. Blockout and artwork have independent draft baselines, and saving one preserves the other's working draft. Workbench artwork saves request a fresh revision so a delayed write cannot revive after Undo and Save. The saved blockout and actor records are outside the artwork write. An unavailable tile can retain its existing cells on the same layer. New cells require an available asset. An artwork save conflict keeps the working draft and displays it alongside the latest saved artwork. A shared layer selector isolates the same layer in both previews so an opaque upper layer cannot hide the changes under review.

**Implemented for review · R4 artwork correction slice.** Sampling reads the active layer's working copy and makes the sampled tile the current brush. An erase gesture suppresses only its cells on the active layer in the Canvas preview and commits through the same SceneDocument history and revision-checked save as painting.

**Implemented for review · R4 tile movement slice.** Select a rectangle on the active layer, then drag inside it to move the painted cells together. The Canvas preview and SceneDocument commit use the same move rules. A destination can overlap the source, and unrelated artwork on that layer blocks the drop. A successful move adds one history entry and persists through the existing artwork save. Undo and redo translate the selection with the moved tiles when it still covers the affected area on that layer.

**Implemented for review · R4 layer ordering slice.** Raise and Lower apply the existing `reorder-layer` command to the current artwork draft using adjacent layer IDs. Each reorder creates one SceneDocument history entry and persists through the existing revision-checked artwork save. The workspace keeps the active layer selected by ID as the stack changes.

**Implemented for review · R4 layer controls slice.** Hidden layers stay selectable for layer controls. Show and Hide apply `toggle-layer`, and confirmed deletion applies `remove-layer`. Each changes the current SceneDocument artwork draft in one undo step and uses the same Go artwork restore on Save. Painting, erasing, sampling, and moving tiles require a visible layer. Undo restores a deleted layer's ID, visibility, tile contents, and stack position.

Go retains the last saved tile coverage of deleted layers alongside the scene. Undo can save those cells even when their PNGs are missing. The allowance ends when the layer ID is restored and does not carry over to a duplicated scene. Cells outside that saved coverage still require a live asset.

### D21 · Recover saved sprite history in the workbench

**Implemented for review · Architecture and interaction · 2026-11-29 · R4.** Assign a stable write ID to each sprite history write. Go stores the most recent 32 receipts per scene in the same manifest write as the actor change. A live actor also retains the receipt for its current insertion so its placement or redo remains recoverable after the recent log rolls over. Duplicating a scene clears this history metadata from the copy. A retry uses the original revision and write ID. If Go already applied it, the receipt returns the exact removed actor record and the latest scene without another write. Otherwise the revision check still applies. The workbench advances the specific history entry that issued the write after checking that the recorded effect is still present. A recovered redo records its inverse using the restored actor’s ID. Users can skip a conflicting actor history entry to continue undoing or redoing other edits. Skipping affects local history only. Confirmed inspector moves in the same workbench update the matching placement undo entry, and redo restores the actor at its last saved position.

A new edit normally clears redo history. A submitted sprite redo keeps its chronological place in undo history until Go can confirm its outcome, even when a later redo has already been confirmed. Submitted placements enter the same history before the save response arrives and stay reachable when the preview is dismissed or moved. A placement invalidates older redo entries once its commit is confirmed. When Undo reaches an unconfirmed placement or redo, Go returns its receipt if it committed. If the write is still outstanding, Go records its cancellation under the same write ID so a delayed request cannot place the sprite after Undo. Saving a preview whose earlier write was canceled starts a new revision-checked write. A confirmed inspector move updates the expected position while keeping the original request available for receipt lookup.

Redo uses the original neighboring actor IDs to restore relative draw order after a scene refresh. When neither neighbor is available and the scene has other actors, or when both neighbors survive in reverse order, the workbench leaves the saved scene in place and surfaces a history conflict. Retries of an already-submitted Redo reuse its original numeric insertion index.

**Implemented for review · R4 actor removal slice.** Confirm **Remove actor** in the Scene inspector to save a removal through the existing Go actor operation. One Undo restores the serialized actor record between its original neighbors, and Redo saves the removal again. An unconfirmed removal stays in its original history position after the inspector closes or a new edit branches a pending Redo. Undo reuses the write ID to recover a committed removal or records a cancellation so a delayed request leaves the actor in place.

Go keeps the last tracked removal and its opaque actor record for each absent actor, alongside the bounded recent receipt log. Reinserting that actor ID retires the removal receipt. Scene duplication starts without removal receipts. If a removal cannot be verified and the actor is absent, the workbench keeps the history entry and reports a conflict.

The workbench includes the removal’s write ID when restoring an actor. Go checks the ID and opaque record against the active removal under the revision lock. A retry can still read a historical receipt, while Undo preserves a later writer’s removal of the same actor ID.

### D22 · Import PNG artwork without saving the scene

**Implemented for review · Architecture and interaction · R4.** Import 8×8 PNG tilesheets and single-sprite PNGs from the Scene desk through the existing revision-checked catalog endpoint. Adopt the returned revision once the saved scene data matches the workspace baseline. Insert the returned asset metadata into the current pickers immediately. Import leaves the scene's working copy and history in place.

The workbench assigns the catalog entry ID before upload. If the result is uncertain, it reads the saved project and checks for that ID before uploading again. The catalog enforces unique IDs, so overlapping requests for the same import can commit at most once. If no receipt exists, retry uses the latest revision with the same ID. The workspace applies a confirmed import or recovery through its draft-preserving refresh when another writer has advanced the project.

**Implemented for review · R4 atlas slice.** The same form accepts a GBC Atlas PNG and matching v1 manifest. Go validates and saves the pack as one catalog entry. The workbench exposes its tile cuts and sprite frames through the existing pickers and retains the submitted animation metadata for later playback work.

### Historical decisions due before dependent work (POC milestone references)

| Before | Decide | Evidence needed |
| --- | --- | --- |
| M1 writes | Snapshot/asset revision scope, migration policy, atomic write boundary | Reload v1, simulate an interrupted save and two writers, inspect the recovered project. |
| M3 generation | Blockout vocabulary, region replacement rules, collision precedence | A creator revises one generated area without disturbing a neighboring authored area. |
| M3 Tiled export | Layer and object mappings, coordinate conventions, stable ID and revision metadata | Both blockout exports open in Tiled and match the authored geometry. |
| M4 release | Local runtime discovery, supported hosts, binary packaging and update policy | Install into a fresh profile without a source checkout and diagnose a missing or incompatible runtime. |
| M5 runtime | Compiler/backend, runtime license, build inputs, emulator integration | Build a minimal original two-room ROM, compare collision and transitions, measure output size and frame time. |
| M8 scope | Additional target profiles and extension API stability | Run a representative game per proposed profile and upgrade one original extension. |

### D23 · Promote the Canvas workbench

**Implemented for review · R4 exit.** The real-project workbench serves the launcher and project editor at the existing project routes. Recent projects retain the browser storage used by the previous launcher. The Go service still owns project opening, scoped asset and API routes, and Tiled export. Earlier workbench bookmarks redirect to the corresponding editor routes.

The Vite-only fixture app was retired after its regression scenarios moved to the production editor. The old DOM UI and its browser-specific orchestration retire after the R4 exit audit. Shared thumbnail drawing, editing operations, and the top-down simulator remain available in the codebase. R6 restores interactive playtest in the workbench.

Scene and connection removal use the existing revision-checked Go actions and its incoming-link validation. Blockout profiles, point markers, and rectangular guides use SceneDocument history and the existing blockout draft save.

### D24 · Inspect top-down terrain collision

**Implemented for review · R5 first slice.** The simulator and real-project Canvas use the same terrain resolver. Blocked terrain stops top-down movement. Other terrain stays passable under the existing rule. The simulator still checks the scene edges and every tile touched by its player footprint.

The Canvas overlay is a read-only view of the blockout draft. Hover or use the arrow keys to inspect a tile and see the terrain responsible for a block. Brush previews use the same terrain rule while the gesture is active. Artwork remains independent of collision and the overlay does not persist any data. Later R5 slices add object footprints, overrides, and platformer rules.

### D25 · Blocking footprints for placed actors

**Implemented for review · R5 second slice.** An optional rectangle stores signed pixel offsets from the actor origin and positive pixel dimensions independent of the sprite. Existing actors without a footprint remain passable. Moving an actor translates its footprint. The top-down resolver blocks every intersected tile inside the scene. Terrain and actors both contribute, and the inspector reports the foremost actor where footprints overlap.

The inspector saves footprint edits and moves through the revision-checked actor operation. Each geometry edit is one SceneDocument undo step. The footprint lives on the actor record and survives removal Undo and project reopening.

Geometry writes use the actor history receipt protocol. The scene keeps committed geometry receipts beyond log rollover until the workbench acknowledges them in a later geometry write, so changing or restoring the actor cannot discard an unconfirmed receipt. Undo settles an unconfirmed Save or a Redo followed by a new edit before reversing it. If the write is still pending, cancellation prevents it from landing later.

### D26 · Explicit collision overrides

**Implemented for review · R5 third slice.** An optional blockout region layer stores Force open and Force blocked overrides. An override takes precedence over terrain and actor footprints inside the scene. Clearing it restores the derived result. The top-down overlay reports the effective state and the underlying sources with live brush feedback, and the simulator consumes the same resolver.

Override strokes use the existing blockout draft, whole-stroke history, and revision-checked Go save. Overrides stay in the project when switching movement profiles. Platformer collision rules remain a separate slice.

Hiding the collision overlay returns the editor to the terrain tool. Tiled export includes saved override rectangles in the Blockout object layer with their mode in `cartquiltKind`.

The collision overlay uses a viewport-sized canvas above actor artwork so opaque sprites leave collision marks visible. The editing canvas still receives pointer and keyboard input.

**Implemented for review · Interaction · 2026-12-12 · [#273](https://github.com/cliffom/cartquilt/issues/273).** Show the same resolved draft cell in Cell info and the existing canvas footer. Keep the pointer readout across the margin into Cell info without holding a brush preview or moving the selection. Distinguish ordinary blockers, overrides and landing surfaces by outline shape on the mask. Reuse the mask across cursor moves while the resolver, viewport and zoom are unchanged. Repaint throughout a Blockout stroke and on release, including cancellation. [Evidence](../design/reviews/m21-273/)

### D27 · Platformer terrain contacts

**Implemented for review · R5 fourth slice.** Solid terrain blocks a swept pixel rectangle at the first crossed face. A one-way platform blocks only a downward crossing of its top edge. An actor can touch the edge without intersecting the cell. The Canvas overlay uses the same terrain classification and draws one-way contacts as top-edge marks.

Actor footprints and explicit overrides remain top-down rules for this slice. The project retains that data when switching profiles. Interactive controls, gravity, timing, and replay belong to R6.

### D28 · Give Scene tools a stable canvas and inspection layout

**Proposed · Interaction design · Post-R5.** Give Scene a dedicated layout with the scene title, history, and save state in a compact command bar. Use a tool rail for editing targets and brushes, one contextual strip for brush options, and a separate inspector for the active target. World owns scene placement and connections. Stacking every control above the canvas consumed drawing space and let changing readout content move the pointer target.

Reserve the view bar for zoom and inspection so the readout can change without moving the drawing surface. Center fitted scenes and calculate pointer coordinates from that surface. At narrow sizes, put the tools above the same canvas and the inspector below it. Revisit this layout after testing keyboard focus, art selection, and World-to-Scene navigation in the [Sluice Walk design review](../design/reviews/scene-workspace/README.md).

**Accepted · Interaction design · 2026-12-01 · Post-R5.** Use the Scene title to switch rooms and place Rename, Movement profile, and saved-scene export beside it. Inspector disclosures made scene-wide commands depend on scrolling past the active editing tools. Profile selection stages a Blockout edit from any editing target. Keep Save, Undo, and Redo in view across editing targets, and keep the back arrow dedicated to World. Browser coverage checks the picker, keyboard focus, narrow layout, profile persistence, and export with unsaved edits.

**Accepted · Interaction design · 2026-12-01 · Post-R5.** Give the canvas the width previously occupied by the mode rail. Keep Blockout, Artwork, and Sprites labeled at the start of a toolbar spanning the canvas and inspector, separated from their tools by a short divider. The tabs and canvas stay in place as the tools and inspector change. The inspector opens directly with the mode’s controls, and the view controls stay beneath the canvas.

**Accepted · Interaction design · 2026-12-01 · Post-R5.** Scene editing requires a viewport at least 1024 CSS px wide. Below that width, the scene shows guidance and a way back to World. Retain the mounted editor, draft, history, selection, and camera across resizing. World remains usable at narrow widths. Verify touch authoring at 1024 × 768, preservation at 1023 → 1024 px, and Fit scene and dialog access at 1280 × 720.

**Accepted · Interaction design · 2026-12-01 · Post-R5.** Choose a sprite in the Project sprites inspector. Show a translucent candidate at the current tile and a separately outlined preview once the author chooses a position. Only Save placement starts the scene actor write. Import adds a project asset and the existing actor history handles saved placements. Verify the separation with a pending artwork draft and a sprite placement in the same scene.

### D29 · Save a scene card on drop

**Proposed · Interaction design · Post-R5.** Persist a World card’s position when a primary-button drag ends. Reserve pointer panning for the middle button. Keep the card at its new position while saving and show the result in the World status bar. If the save is unconfirmed, read back the saved position before reporting the outcome. Scene actions opens Move on map. In that mode, arrow keys preview placement in 16-unit steps, Enter saves once, and Escape restores the starting position. Outside move mode, arrow keys pan the map.

### D30 · Give the World map a clear primary action

**Proposed · Interaction design · Post-R5.** Keep project identity in the shared header and map controls above the map. Make Open scene the primary action for a selected card and support Enter on the card. Put rename and delete icons beside the scene title. Give entrance and exit groups matching add buttons, with Add exit disabled when no destination is available. Place the inspector below the map on narrow screens so each can use the available width.

### D31 · Guide the first World connection

**Proposed · Interaction design · Post-R5.** Start a connection from the source scene’s Exits section. Offer scene creation when the source is alone. Name each scene that can receive a new entrance, then open the source’s exit form with the new entrance selected. Give each saved exit a separate action to reveal its destination card at the current zoom. Keep scene deletion and keyboard placement in the title menu.

Choose a card’s preview height from its scene proportions within a fixed range. A square room can use more height, and a wide room uses the card width. Fit and connection lines use the same card bounds as the rendered previews.

### D32 · Place new cards in the current World view

**Proposed · Interaction design · Post-R5.** Prefer a visible, unobstructed position near the selected or source scene. Start from the viewport center when there is no visible anchor. Persist the placement with the creation write through Go. In an empty world, put Create first scene in the center of the map and reveal the selected card when it is saved.

### D33 · Route World and Scene views by stable IDs

**Accepted · Navigation.** Keep the existing project root and bookmark convention. A World selection uses `#scene=<scene-id>`. Scene editing uses `scenes/<scene-id>/` under the project root with `#blockout`, `#artwork`, or `#sprites`. The service serves the same editor entry at each scene path. The client resolves the route against the loaded project before showing a view.

Opening a scene, changing modes, and returning to World add browser history entries. Selecting cards replaces the current World entry. Scene IDs survive renames. The URL identifies the view, while the workspace and its scene documents hold drafts, cameras, and tools.

### D34 · Playtest the current working scene

**Accepted · Interaction and architecture · 2026-12-01 · R6.** Play captures a read-only copy of the working scene from SceneDocument, including draft terrain, overrides, and artwork. Sprite placement stays a tool preview until Save placement. The single-room session uses the existing top-down simulator and the R5 collision resolver. Restart uses the captured spawn and geometry. The playtest modal leaves the Scene desk mounted, and returning restores focus to Play with the current tool, camera, draft, and undo history.

### Paired World connections

**Implemented for review · 2026-12-12 · [#279](https://github.com/cliffom/cartquilt/issues/279).** Revise D31 for new links. One dialog owns provisional placement and submits the reviewed request to the same revision-checked Go transaction as MCP. The separate room creation remains an immediate save. The route has no persistent pending state. Reuse the existing Live return preview shape and derive endpoint IDs from the request, including any resolved return entrance, to recognize exact retries. This scope excludes geometry changes.

### D35 · Follow authored connections in top-down playtest

**Accepted · Interaction and architecture · 2026-12-01 · R6.** Capture the working starting scene and destinations reachable through top-down rooms when Play starts. Keep unsupported destinations for the blocked-entry message and stop following links there. After a successful movement step, follow an exit when the player's center enters its area. Place the player on the linked entrance using the destination's collision rules, then clear held input so the player can see where they arrived. Report a blocked entrance or unsupported movement profile in the source room. Restart returns to the original spawn and Return to editor restores the original Scene desk.

### D36 · Play a platformer blockout

**Accepted · Interaction and architecture · 2026-12-01 · R6.** Use the shared playtest dialog and a read-only working scene snapshot for platformer movement. Advance gravity and jumping at 60 ticks per second with an 8×8-pixel player and one pixel of horizontal movement per tick. Resolve both axes against R5 terrain. One-way platforms catch the player only on downward crossings. Keyboard and touch controls issue a jump on press. Pause freezes the run, Restart restores the authored spawn and clears velocity, and Return restores the Scene desk. The platformer preview runs within one scene.

For landscape touch play, use the Game Boy Color layout below the viewport. Place the D-pad on the left, Select and Start in the middle, and B followed by A on the right. Keep both face buttons and Select visible across profiles and dim unbound controls. Track each contact independently so releasing A leaves movement held until the direction contact ends or is canceled. Group the icon-only Pause/Resume and Restart above the viewport, with Return to editor at the far right. Start and the header playback button share the same pause state.

Both playtest profiles accept the D-pad and left stick from a standard-mapped browser gamepad. Platformer A fires one jump on press. Touch, Space on keydown, and the controller's mapped A button feed the same binding. A controller identified as an SN30 Pro follows its printed labels. Other standard gamepads map the bottom face button to A. The dialog highlights controller input and keeps unbound controls dim. Disconnecting clears only controller input.

### D37 · Record and replay playtest inputs

**Accepted · Interaction and architecture · 2026-12-01 · R6.** Record starts from the authored spawn and stores the inputs consumed at 60 simulation ticks per second. Group consecutive ticks with identical inputs. Start counting on the first movement input in top-down play or at spawn in platformer play, where idle ticks can include a fall. Pause freezes the clock. Top-down arrival shows the run time at the entrance and keeps the clock continuous across rooms.

Keep the most recent completed recording in the current Scene desk. Replay uses the working scene snapshot captured when the dialog opened, so reopening after an edit applies the same inputs to the new snapshot. Use the same simulation and collision rules, ignore live movement during playback, and stop at the final recorded tick. Playtest timing and recordings stay in browser memory and leave the saved project revision unchanged.

Show run actions, mode, time, and replay progress above the playfield. Live play has its own elapsed clock. It waits for the first bound gameplay input while the simulation can settle, then runs continuously whenever play is active. Restart and Play live reset it. Record and Replay use their original simulation timeline. At replay completion, show Play live and Replay again.

The playtest toolbar puts the run status and time on the left and groups Pause, Restart, Record, and Replay as icon buttons with tooltips on the right. Replay completion shows labeled actions. The circled question mark between Select and Start opens Keyboard shortcuts over the playfield, clears held input, and suspends play. Escape closes the shortcuts and restores focus to the trigger while preserving the prior pause state.

### D38 · Choose a playtest entrance for one session

**Accepted · Interaction · 2026-12-01 · R6.** Play starts at the authored spawn. Choosing a named entrance beside Play launches that session there and returns focus to the picker on exit. Restart, Play live and Record use the session’s starting point. Recordings carry the optional entrance ID so Replay can resolve it against the current working snapshot after an edit. An absent ID selects the authored spawn. Both profiles check their usual collision rules before placing the player.


### Inspect the GBC sprite budget at a selected camera position

**Accepted · Interaction and architecture · 2026-12-01 · R7.** The Scene inspector marks a 160 × 144 px frame at an integer pixel origin. Estimate 8 × 8 objects from the current actor rectangles and count objects intersecting the viewport and each of its scanlines. Apply the 40-object and 10-per-line limits to those estimates. The model assumes that the engine culls individual objects outside the viewport. Transparent pixels, runtime actors and engine-specific reservations require target evidence. [Game Boy object attribute memory](https://github.com/gbdev/pandocs/blob/master/src/OAM.md)

**Refined · Interaction · 2026-12-01 · R7.** A split control in the canvas footer toggles the viewport and opens diagnostics across scene tabs. The panel links an over-budget scanline to its contributing actors. While the guide is on, the chevron shows an over-budget indicator even with the panel closed. Camera and highlight changes are read-only editor state. Actor position edits use the same revision-checked undo path as footprint edits, so moving an actor creates its own history entry.

**Refined · Interaction · 2026-12-01 · R7.** The top handle and desktop frame border move the diagnostic camera in scene pixels with pointer capture. The handle also supports pixel and tile nudges. The guide shares its camera with the diagnostic sliders, and the active tool continues to receive interactions in the frame interior.

**Proposed for review · Interaction · [#270](https://github.com/cliffom/cartquilt/issues/270).** Keep the GBC estimate visible independently of the frame. Reveal contributor IDs within the existing peak disclosure. A deliberate choice hands focus to the same working actor row as direct inspection. Retain the previous actor IDs as a return destination until another ordinary selection, filtering out removed instances. Escape before choosing leaves the selection untouched. Reference visibility, camera, saved state and history remain independent of inspection.

### Export a saved top-down blockout to a standalone GBDK runtime

**Accepted · Architecture and distribution · 2026-12-01 · R7.** Ship a source ZIP with the saved revision and generated tile and effective collision grids. The bundled runtime uses one 32 × 32 tile background map, four placeholder terrain tiles and one 8 × 8 player sprite. It runs one top-down scene from its saved spawn and clamps the following camera to scene bounds. Authoring retains browser artwork, actor rendering, transitions, entrance selection, timing and replay. Keep compilation outside the Go service. Record compiled behavior separately from the Scene inspector estimates. [GBDK toolchain](https://gbdk.org/docs/api/docs_toolchain.html)

### Keep scene reference visibility per editing tab

**Accepted · Interaction.** The canvas footer’s View menu controls references for the active tab. Blockout authors can paint through actor references or reveal faded artwork while preserving authored layer visibility. Artwork and Sprites can overlay the current blockout terrain on opaque tiles for alignment. The default view builds up across tabs. Blockout shows terrain alone, Artwork adds artwork, and Sprites adds actors. Each tab remembers its setting independently of the other tab and collision inspection. Actor placement and the actor list live in Sprites. Each tab remembers its collision overlay independently. The GBC inspector always counts the scene’s actors and can outline scanline contributors even when their images are hidden. [Issue #34](https://github.com/cliffom/cartquilt/issues/34)

### Keep the current workspace open during a project switch

**Accepted · Interaction.** Switching projects uses an in-place dialog. The switcher shares the launcher’s Open Project… and New Project… actions. Confirming the native sheet or activating a recent project authorizes the switch. Browser users confirm in the corresponding project form. The editor navigates after the service accepts the destination. Cancel and Escape stop a pending open, including the destination page load. Creation must finish before dismissal becomes available again. Staying in the workspace then leaves the created project in Recents. Unsaved scene edits, unconfirmed actor writes, and detached drafts require resolution before switching.

### Package the browser editor as one executable

**Accepted · Distribution · 2026-12-02.** The release build embeds Vite’s production output and the Threadvale starter in the Go executable. The loopback server serves the browser UI directly. The release template lives under `internal/project/threadvale/` so edits to the checkout example stay local. The `-starter` option assigns a fresh project ID to each copy, prepares it in a private staging folder, and opens the published project through the ordinary loader. The development build keeps Vite and Air live reload. Revisit a native launcher if a desktop window becomes a product requirement. [Issue #37](https://github.com/cliffom/cartquilt/issues/37)

### Host the macOS prototype in one Wails window

**Accepted for the prototype · Architecture and distribution · 2026-12-02.** Wails v3.1.0 serves the embedded React editor and its existing Go routes in process at `wails://localhost`. The desktop module under `cmd/cartquilt/desktop` owns the native dialogs, window and app lifecycle. Both Go modules use Go 1.27.4. The browser executable, MCP stdio service and Air/Vite workflow build from the root module.

WKWebView sent host `localhost` and omitted the Origin header on same-origin JSON POST, JSON PUT and multipart POST requests on the test Mac. Require a desktop-specific header on writes, reject foreign origins and preflights, then forward the request to the editor with its canonical loopback origin. Keep Recents in the stable webview origin and reopen paths through the loader on every launch. Read the editor’s draft and pending-write state on each native quit attempt. The prototype uses an ad-hoc-signed bundle for local macOS builds. Public distribution needs Developer ID signing, notarization and a clean-machine check. Windows and Linux desktop packaging and native input validation remain open. [Issue #44](https://github.com/cliffom/cartquilt/issues/44)

**Refined · Development · 2026-12-04.** The native development window keeps `wails://localhost` while Wails forwards the workspace’s frontend handler to Vite. Project routes, artwork and bound services share the in-process editor. The WebView connects directly to Vite’s loopback WebSocket for updates. Air rebuilds a separate development bundle on Go or native source changes. The development bundle uses `io.github.cliffom.cartquilt.dev` so developers can run it alongside the release with separate Recent projects. [Issue #89](https://github.com/cliffom/cartquilt/issues/89)

### Use a Wails service for native scene export

**Pilot · Architecture · 2026-12-02.** The packaged editor calls `SceneExportService.ExportScene` with the open project's session slug, scene ID and format. The HTTP adapter and the service resolve the same registered project and use the same Tiled and GBDK exporters. Go keeps the archive bytes, obtains a destination through the window's save panel and replaces the chosen file atomically. The generated binding reports a saved or cancelled outcome. A failure reaches the scene's export error message.

The desktop TypeScript adapter loads the generated service on demand. The macOS build regenerates it with the desktop module's Wails version. Browser export uses the download route. The packaged save-panel check passed on macOS 27.2.1 for Tiled and GBDK. Folder selection is the next candidate for a binding, with keyboard focus after cancellation as its acceptance check. Starter creation needs a separate review of registration, Recents and the quit/reload guard. [Issue #46](https://github.com/cliffom/cartquilt/issues/46)

### Use Wails for native project dialogs

**Accepted for the macOS prototype · Architecture · 2026-12-02.** Browse uses a Wails folder-selection binding in the packaged app and the HTTP picker in the browser. Both feed the same Open and Create forms. A cancelled selection preserves the draft path and returns keyboard focus to Browse.

The desktop starter command holds the creation guard from the folder prompt through project registration. It checks for cancellation before publishing the starter. The project package validates the staged Threadvale copy with the ordinary loader, publishes it at the chosen destination, and returns the saved project with its final path. Desktop and HTTP share the registration function that assigns a session URL. The command returns that URL, project name and manifest path to the same Recents and navigation logic used by browser project opening. [Issue #46](https://github.com/cliffom/cartquilt/issues/46)

### Distribute Apple silicon previews as notarized ZIPs

**Proposed for the first public preview · Distribution · 2026-12-02.** A preview tag identifies one app version, build number and GitHub prerelease asset. A ZIP preserves the Finder drag-to-Applications workflow and avoids a separate installer identity. Sign the self-contained app with Developer ID and hardened runtime, staple Apple's ticket to the bundle, then verify the extracted download. Accept the distribution path once a second Mac opens that browser download under normal Gatekeeper settings and retains a saved Willow Bank edit after relaunch. [Release procedure and credentials](../macos-preview.md) · [Issue #50](https://github.com/cliffom/cartquilt/issues/50)

### Name new project manifests cartquilt.json

**Accepted · Project compatibility · 2026-12-02.** Create projects with a visible, top-level `cartquilt.json`. Opening a folder prefers that filename. Existing Cartquilt projects keep their original `project.json` path for edits and Recents. An existing folder can hold another tool’s `project.json` alongside Cartquilt’s manifest. Creation recognizes a legacy manifest by its version, project ID, name, and scenes array, so a scene validation error still reserves the folder. Opening the manifest performs full validation. Creation publishes the new manifest without replacing an existing entry. [Issue #53](https://github.com/cliffom/cartquilt/issues/53)

### Identify final macOS builds by their release tag

**Implemented in v0.1.0 · Distribution · 2026-12-03.** Final tags use the version and build number committed in the desktop plist. For v0.1.0 the build is 5, following preview build 4. Preview tags continue to supply their own build number. The app records the exact tag so signing can distinguish a final from a preview even when their numeric bundle versions coincide. Both use the same Developer ID and notarization checks. [Release procedure](../macos-preview.md)

### Scope inspector actions to their subject

**Accepted · Interaction · 2026-12-04.** The World map header groups the settings and play icons beside the viewport controls so both commands stay available across selection changes. The inspector has two scopes. World overview groups filters, traversal and the route list. Selecting a scene shows its details and local connections. Authors can return to World overview without clearing the selection. Labeled commands, inline disclosures and settings fields use shared workbench components that carry their own styling and native keyboard behavior. This keeps an action recognizable when a feature moves it between panels. [Design guidelines](../DESIGN-GUIDELINES.md)

### Align inspector sections across desks

**Implemented for review · Interaction · 2026-12-12 · [#275](https://github.com/cliffom/cartquilt/issues/275).** Share the section label between fixed headings and native disclosures. InspectorHeading separates commands from the heading text. Disclosure owns the summary insets and rotating trailing chevron. Let the browser keep expansion, keyboard and focus behavior. Reserve the same scrollbar space in both inspectors and size the segments from their text so the wider World label fits. Keep the rail, editing toolbar and canvas unchanged. [Comparison](../design/reviews/m21-275/)

### World defaults and scene overrides

**Accepted · Project ownership and playtest · 2026-12-04 · R8.** Authors need to retune a walk or jump across connected scenes and still give a particular room its own behavior. Copying physics values into every scene would turn one tuning change into many edits. Store named movement and camera profiles in the World. A scene either follows the current World default or references a profile by stable ID. Editing that profile affects every scene using it. Keep the player collision footprint consistent across rooms and copy scene dimensions and starting layers only when creating a scene. Directed exits own exceptions to the World’s transition defaults.

The optional v1 `settings` object holds the catalogs. Scene `options` stores explicit IDs and local camera bounds in tiles. The settings operation can create a profile and assign it in one revision. Each movement profile supplies shared horizontal controls and jump constants for the scene’s existing movement type. Jump height and time to apex are two views of the same fixed-step trajectory. Camera dead zones, player footprints and offsets use pixels. World view filters and thumbnail choices live in the workspace. [R8 verification](../ROADMAP.md#r8-verification)

### Launch projects in the main window

**Accepted · Interaction · 2026-12-03.** The start screen gives Open Project and New Project equal weight. The native Open sheet accepts a folder or JSON manifest and proceeds directly to World. The native Create sheet takes the project name and save location together, reserves a new directory, and offers another choice if the name is taken. Both sheets return focus on cancellation. Recents opens a project in one action and displays its location for duplicate names. The browser exposes path entry after the creator chooses an action. Switching away from an active project retains its confirmation and draft checks. Getting Started links to Threadvale. [Issue #74](https://github.com/cliffom/cartquilt/issues/74)

### Scene types at creation and in the editor

**Accepted · Interaction and project format · 2026-12-03.** Use the existing blockout profile as the saved scene type. Existing top-down and platformer scenes keep their behavior, and scenes without a blockout default to Top Down 2D. Logo adds a static artwork preview. Changing the type is an undoable blockout edit that preserves scene contents. Creating a destination copies the source’s working type once, so each scene can subsequently change independently.

### Platformer collision overrides

**Accepted · Playtest and authoring · 2026-12-03.** Platformer uses the same per-tile override records as Top Down 2D. Force open allows passage through every face of the tile. Force blocked makes every face solid. Clearing the override restores the painted terrain, including landing only on downward crossings of a one-way platform. The collision overlay previews these rules during a brush stroke and the playtest uses the working blockout. This extends the terrain-only platformer rules from R5. Actor footprints still apply only to Top Down 2D.

### Edit and reuse areas in the production Scene desk

**Accepted · Interaction and project format · 2026-12-04.** A canvas marquee belongs to one room and editing target. The project workspace owns the clipboard so a motif can cross rooms. Each placement, move, rectangle or fill uses one document history entry. Pasting requires an empty destination rectangle for rectangular selections. A painted Blockout marquee checks only the cells it places. A sheet brush paints its populated source cells and preserves sparse gaps. Imported tiles carry optional source coordinates. Older imports with unknown coordinates stay individually selectable.

Artwork saves include layer locks. A locked, visible layer remains available to the eyedropper. Room resizing fixes one corner and translates authored objects, including pixel-positioned actors. A shrink that would clip an object is rejected, preserving its ID and incoming links. Authors can reposition objects and review the preview again. The resize action uses the saved project revision. The service records a receipt with each editor resize. A retry recovers its Undo step only when the write ID, original revision, requested bounds and anchor, and resulting room still match. [Milestone 3](https://github.com/cliffom/cartquilt/milestone/3)

### Transfer selection gestures across Scene modes

**Implemented for review · Interaction · 2026-12-12.** Keep **Select / move (V)** and **Marquee (M)** in the same two toolbar positions. M encloses whole subjects. Artwork keeps empty cells in that rectangle for bounded fills. V preserves snapped Artwork selection, including tiles touched at either endpoint. Keep the Sprites Move tool and G binding for existing workflows, with a tooltip directing group moves to V. The editor consumes removal keys on an empty canvas selection to prevent WebKit history navigation. [Shortcut inventory and evidence](../design/reviews/m20-271/README.md)

### Platformer exits in connected play

**Accepted · Playtest and authoring · 2026-12-04.** A linked exit works between any two platformer or top-down scenes, including in projects with no saved World settings. Entering the trigger places the player at the destination entrance. Facing and velocity settings customize arrival. With inherited defaults, the player takes the destination facing and starts with zero velocity. Logo scenes remain artwork previews. This extends the R6 single-room platformer preview.

### Desktop project navigation

**Accepted · Interaction · 2026-12-04.** The macOS File menu provides New Project (⌘N), Open Project (⌘O) and an Open Recent submenu populated from the launcher’s project history. The browser keeps Switch project in its header. Both entry points check for unsaved scenes and detached drafts before changing projects. The World map uses temporary save confirmations and persistent error and draft feedback within the canvas area.

### Resume a room by stable ID

**Implemented for review · Interaction · 2026-12-12 · [#277](https://github.com/cliffom/cartquilt/issues/277).** Workspace owns the last editing tab and layer-list scroll alongside each room's camera and selection. Resolve the requested destination once before recording its URL. World and the title picker resume the destination room, starting at Blockout on a first visit. A URL, draft link, diagnostic, exit or explicit Live mode supplies its own target. Temporary spawn placement borrows Blockout until confirmed. Renaming a room preserves its context. Deletion and opening a new project discard it.

Reconcile IDs against the working copy so unsaved actors and layers remain selectable. Keep a locally deleted layer's ID available to Undo while the inspector uses its ordinary fallback. Hidden and locked layers retain their editing restrictions. The layer list restores its range once visible and keeps the active row in view. [Comparison and regression](../design/reviews/m22-277/)

### Shared workbench commands and dialogs

**Accepted · Interaction · 2026-12-05.** Scene selection commands take an explicit target. A tile menu supplies its captured tile, and a shortcut or toolbar button uses the active selection. Workspace owns the clipboard and SceneDocument records committed edits. The webview owns placement previews and HTML dialog focus. Browser and desktop share these components so future WebView2 integration can exercise the same interactions through its native host. [Milestone 4](https://github.com/cliffom/cartquilt/milestone/4)

### Windows desktop preview distribution

**Accepted · Distribution · 2026-12-05.** Ship a portable unsigned Windows x64 executable with a SHA-256 checksum for the preview. It uses the system Evergreen WebView2 runtime. Record any publisher or SmartScreen prompts during Windows 11 acceptance. The checksum allows testers to check the downloaded bytes; Authenticode signing requires a separate signing identity. macOS continues to use Developer ID signing and notarization.

### Cross-platform workbench typography

**Accepted · Interaction · 2026-12-05.** Consistent workbench appearance and interaction across the browser, macOS and Windows is a product requirement. Ship Inter with the editor so labels use the same font metrics offline. Share control components, alignment styles and painted-label assertions across hosts. Native window chrome and menus follow the host platform.

### Sprite canvas editing and group history

**Accepted · Interaction design · 2026-12-11.** Keep actor selections and the sprite clipboard in Workspace. Stage canvas placements, moves, erasures, and pastes in SceneDocument with one undo step per gesture, as in Blockout. Keep Place active for successive copies so they can share one save. Save the current sprite draft in one revision-checked transaction through the shared scene action. Applying each actor separately would allow a group to move or erase only in part. Go returns the records needed to recover draw order and opaque saved fields when undoing a removal. [Canvas and MCP parity](../../tests/e2e/sprite-tools.spec.mjs)

### Position actor instances in the sprite draft

**Proposed for review · [#269](https://github.com/cliffom/cartquilt/issues/269).** An actor row selects the instance ID held by Workspace, including the ID allocated at placement. A draw-order number disambiguates overlapping names and coordinates. Project sprites still identifies the placement asset. Neither a display name nor an array index identifies an edit.

The inspector reads SceneDocument’s working actors. A single origin is the top-left pixel in scene coordinates. A group uses one signed delta on an axis, constrained by the full image bounds of every selected actor. An unfinished field owns only a transient numeric value. Enter or leaving a valid field stages one move in the canvas history. Escape, invalid values and zero movement leave the document unchanged. Moving keeps draw order, sprite references, dimensions and relative footprint offsets. The saved geometry dialog remains available for footprint changes and removal when the sprite batch is clean.

Save sprites diffs the same working copy against its baseline. Provisional actors become inserts at their final coordinates, saved actors become moves, and a single revision-checked edit-actors request covers the batch. Preserve the submission ID on uncertain retries and the working draft after conflicting writes. MCP uses the same Go transaction with explicit IDs and final pixel positions. Live writes respect the editor draft guard. Neither selection nor field input is part of a saved revision.

### Explicit actor sharing

**Proposed for review · Interaction and architecture · [#281](https://github.com/cliffom/cartquilt/issues/281).** Keep the active share in Workspace and identify each share by a fresh opaque generation. Live can read saved IDs and their combined image bounds after a creator chooses **Share selection**. Clear the share on selection changes, leaving Sprites, a sprite edit or a revision change. Require a clean Sprites target because the workbench saves its sprite batch together. Other scene drafts can remain open.

An offset suggestion names a generation and has its own review ID. Both the editor and Live can stage the displayed move as one ordinary SceneDocument draft gesture. The separate **Save sprites** action runs the established revision-checked actor transaction. Selection and suggestion review add no fields to the manifest. [Verification](../design/reviews/m23-281/)

### Desktop scene-list menus

**Accepted · Interaction · 2026-12-05.** A secondary click on a desktop scene-list row opens a Wails context menu. Its typed event identifies the menu invocation, so React runs the same command on the captured scene as the browser. Keyboard invocation uses the shared menu anchored to the focused row. Wails 3.1 positions Windows context menus at the mouse cursor, which may be far from keyboard focus.

### Shared workbench controls

**Accepted · Interaction · 2026-12-05.** The browser and both desktop hosts use one React control library. Headless UI supplies unstyled button and form primitives. Cartquilt supplies the shared appearance, native dialog and disclosure surfaces, and editor-specific compositions. A Biome rule rejects direct control markup in feature components. Painted-label tests measure both the icon and text together for centered actions.

**Accepted · Interaction · 2026-12-07.** The shared library now uses native buttons and form controls. Cartquilt styles their native interaction states and keeps each control's name, validation, and focus behavior in the shared library. This supersedes the choice of Headless UI for these primitives and reduces startup JavaScript by 22,123 raw bytes. New dependencies for control behavior require a specific interaction need and measured production cost. [Bundle measurements and review guidelines](../editor-bundles.md)

### Collision override menu primitive

**Accepted · Interaction · 2026-12-05.** Retain the native popover for the three collision brushes. We tested Radix Dropdown Menu 2.2.2 behind the existing picker API using a non-modal Root, a shared Button trigger, a RadioGroup and three RadioItems. Both trials used the Wails 3.1.0 host. The Mac ran macOS 27.2.1 with WebKit 22625.2.8.11.9. The Windows Server 2025 runner used WebView2 158.0.4370.45. [Prototype source](https://github.com/cliffom/cartquilt/commit/8129ead) · [Windows prototype run](https://github.com/cliffom/cartquilt/actions/runs/47589640236/job/145892730467)

| Keyboard action | Native popover | Radix pilot |
| --- | --- | --- |
| Press C on the closed trigger | Selects Clear override and stays closed | Leaves the brush unchanged |
| Open with the down arrow after choosing Clear override | Focuses the checked brush | Focuses Force open while Clear override remains checked |
| Use arrows, Home and End while open | Moves focus between brushes | Moves focus between brushes |
| Press Enter or Escape | Enter selects, Escape cancels, focus returns to the trigger | Same |
| Press Tab while open | Closes and continues in the host’s tab order | Keeps the menu open and focus on the item |

Both menus fit inside the tested windows and navigating either left Undo disabled. In the 1024 px Mac window the bottom item also received a hit test, and the trigger stayed disabled during a pending save. Vite’s minified production editor entry measured 515.86 kB (160.50 kB gzip) with the popover and 599.98 kB (189.34 kB gzip) with Radix, a difference of 84.12 kB (28.84 kB gzip).

The retained picker handles arrow and endpoint navigation, timed prefix matching, Tab and Escape, selection, and focusing the checked item on open. The popover supplies top-layer placement and light dismissal. Radix supplied open-menu navigation but would still require custom behavior for the three differences above. The placement checks give us no reason to add Floating UI. Keep canvas context menus on their existing captured-target command path. Revisit a menu migration if a specific interaction or positioning defect warrants one.

### Navigate button toolbars with a single Tab stop

**Implemented for review · Interaction · 2026-12-12 · [#272](https://github.com/cliffom/cartquilt/issues/272).** Use the [ARIA toolbar pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/) on related button commands in World and Scene. A local roving tab index remembers focus. Keep explained unavailable buttons reachable and skip native disabled buttons. Recover the nearest position after removal only when the group owned focus. Preserve [visible keyboard focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html) independently of pressed state. Keep native popovers, tablists, fields and the canvas in charge of their own keys. The [three-stop route](../design/reviews/m21-272/) leaves global shortcuts unchanged.

### Workbench dialog lifecycles

**Accepted · Interaction · 2026-12-05.** Use `useNativeDialog` for the Blockout marker and guide form and the World edit form. Both mount when opened. Blockout can temporarily hide its surface while the Scene desk is narrow. World owns the result of a successful save, including the entrance ID needed to open the next exit form.

Keep Scene playtest’s lifecycle with the run controls. Escape first dismisses shortcut help and returns focus to its trigger. Exiting the run retains its recording and can return directly to Blockout. Launch, shortcut help, and replay completion each have their own focus target. [Playtest scenarios](../../tests/e2e/playtest-replay.spec.mjs)

Keep GBC diagnostics mounted with its footer trigger. Opening is a user action, and the native toggle event synchronizes the trigger’s expanded state. A backdrop press and release over View closes diagnostics, opens the adjacent menu and focuses its summary. [WebKit backdrop and keyboard checks](../../tests/e2e/scene-view-webkit.spec.mjs)

### Editor and MCP feature parity

**Accepted direction · 2026-12-05.** Complete the MCP parity baseline and live desktop proposal review before starting future product features. Equivalent editor and MCP outcomes are the default for subsequent project capabilities. See [MCP-only authoring workflows](#mcp-only-authoring-workflows) for approved exceptions. Reviewers use the workflow inventory and parity tests to verify coverage. Presentation-only behavior is documented at review. [Milestone 8](https://github.com/cliffom/cartquilt/milestone/8) · [Feature parity requirements](../codex-plugin.md#feature-parity-requirements)


### Headless and live MCP sessions

**Accepted · Architecture · 2026-12-05.** The CLI serves headless stdio directly. In live mode it forwards the same protocol to the desktop host over a user-local socket. The desktop renders blockout candidates in the target scene viewport and connection candidates on World map cards and links. It acknowledges the displayed candidate before chat can accept it. Ordinary chat authoring saves directly against the inspected revision. Explicit previews support chat acceptance and dismissal. The scene’s Save action also commits the displayed blockout by proposal ID. A live write waits for the matching editor to check for drafts and suspend input during the transaction. The desktop owns pending proposals, keyed by canonical manifest path and proposal ID. The project package remains responsible for validation, revision checks and writes. The workbench refreshes through the existing SceneDocument reconciliation path. Headless playtest and diagnostics execute a bundled copy of the editor’s framework-independent TypeScript in an embedded Go JavaScript interpreter. [Workflow inventory](../codex-plugin.md#workflow-inventory)

**Implemented for review · [#282](https://github.com/cliffom/cartquilt/issues/282).** Retire the Blockout Save shortcut for agent approval. Bind the review actions to one immutable candidate ID and canonical project path. After the first display acknowledgement, require the same painted ID during the desktop write check. Compare, hidden views and replacement therefore cannot reuse a prior acknowledgement. The Go host serializes both decision paths, checks the saved revision through the original transaction and retains a bounded session history of decisions for retries. Dismissal returns to the previous working context. Selection-relative edits require their own target validation.

### Scene migration and live verification

**Accepted · Architecture · 2026-12-06.** The browser and MCP adapters send grid, connected batch and World layout requests to shared Go transactions. New scenes resolve stable IDs before a single manifest save. Retries can recognize the original committed batch. World layout scores free positions against full-size card bounds, nearby connections and crossings. Browser creation can supply its viewport placement as an explicit position. Live navigation and playtest use the existing workbench state and controls. Desktop capture reads the native rendered view over the visible map or scene bounds. Platformer diagnostics use the same simulation as playtest and retain uncertainty when the search misses a route. [Milestone 9](https://github.com/cliffom/cartquilt/milestone/9) · [Workflow inventory](../codex-plugin.md#workflow-inventory)

### MCP-only authoring workflows

**Accepted · Interaction · 2026-12-06.** Issue #164 removes the dedicated editor entry points for ASCII grid import, atomic scene batch creation, and bulk World arrangement. Their primary workflows use structured inputs from an agent or migration script. Authors continue to inspect and edit the resulting scenes and layout on the ordinary desks. Keep the operations in MCP and verify revision handling, documented retry behavior, and live refresh. Review exceptions individually and record the rationale in the [MCP-only inventory](../codex-plugin.md#mcp-only-exceptions). Revisit an exception when a direct authoring workflow makes an editor action useful.

### MCP executable in desktop releases

**Accepted · Distribution · 2026-12-06.** The v0.5.0 desktop archives include the same-version Cartquilt CLI. macOS signs the executable in the app’s Helpers directory before signing and notarizing the app. Windows exposes the CLI in the archive’s bin directory. Codex installs the plugin from the release tag on GitHub and launches the bundled executable from its local PATH. The release jobs exercise MCP from the extracted archives. [Install from GitHub](../codex-plugin.md#install-from-github)

### Platform-specific plugin marketplaces

**Accepted · Distribution · 2026-12-06.** Starting with v0.5.1, the release job publishes two immutable Git tags, `plugin-<release-tag>-macos-arm64` and `plugin-<release-tag>-windows-x64`. Each contains a marketplace, the versioned plugin and the CLI extracted byte-for-byte from the matching desktop archive. Selecting the platform at install time gives Codex a direct, plugin-relative executable path for both servers and preserves the macOS Developer ID signature. The source tag identifies the build inputs. The desktop app remains an optional download for live editing. [Installation](../codex-plugin.md#install-from-github) · [Release workflow](../../.github/workflows/publish.yml)

### Scene desk toolbar and save status

**Accepted · Interaction design · 2026-12-07.** Use the World inspector’s width, full-height layout, and scope selector in Scene, with tabs for Editing and Details. Keep editing controls and scene details distinct, and put authoring commands in one row at the 1024 px editing minimum. Save scene type on selection through the type-only write, and use in-place pencil controls to open Rename and Resize. A mode dropdown saves space for tools and makes draft indicators available in the same control. Put scoped save status in the common project header so it stays predictable when moving between desks. Verify tool bounds, keyboard focus, per-mode draft visibility, and save recovery. [Issue #167](https://github.com/cliffom/cartquilt/issues/167)


### Compare a rejected scene save

**Proposed for review · 2026-12-12 · [#267](https://github.com/cliffom/cartquilt/issues/267).** Two inspector thumbnails lose spatial detail. Frame one read-only comparison from the editing viewport and keep its scrolling local to the dialog. Keep the saved scene captured on rejection separate from SceneDocument’s current working copy. Download through the existing detached draft path. Never advance the baseline on comparison, download or deferral. A subsequent rejected save supplies a fresh comparison. Preserve uncertain submissions when a later request receives an explicit revision rejection. Revisit this boundary before adding any merge operation.

### Resolve disputed Blockout terrain

**Implemented for review · 2026-12-12 · [#280](https://github.com/cliffom/cartquilt/issues/280).** Compare the two sets of paints by tile value against a caller-owned common ancestor. Revisions identify the complete saved project, so even an unrelated intervening write requires another explicit review. Keep the comparison read-only until the creator chooses **Save resolution**. Go recomputes the overlap before a revision-checked Blockout restore. SceneDocument replaces the disputed draft gestures with a single local history step whose inverse is the saved terrain immediately before the resolution. Choosing the saved values everywhere adds no Undo step when the layer stays unchanged.

Existing projects have no persistent terrain stroke identities. Keep resolution to small paint conflicts, excluding moves, erasures, changed markers, overrides, profile or layer order and edits touching stamps or connections. These remain available through comparison and recovery. MCP supplies the baseline and draft explicitly. The server keeps no copy of browser drafts.

### External World review and paired artwork edits

**Accepted · Architecture and interaction · 2026-12-08.** World observes revision changes through a conditional local project read. Apply a clean update in place. Keep a dirty World on its current revision until the creator can compare changes and choose how to handle overlapping positions. This also detects a separate headless write without the Live host's notification token.

An artwork selection can carry the terrain in the same area as an explicit operation. Keep both layers in one SceneDocument history entry and one revision-checked save, without a new persistent link between their cells. Reimport plain PNG tilesheets by matching sheet coordinates, preserve the pack and tile records, and publish new content-addressed images under the existing references after review. [Milestone evidence](../ROADMAP.md#github-milestone-11--mcp-improvements)


### Retire the fixture workbench and isolate the Terrain edit lifecycle

**Accepted · Architecture · 2026-12-09.** Run authoring regressions against projects opened by the production editor. Keep Terrain matching, gesture cancellation, and deferred Save behind a framework-independent lifecycle. SceneDocument applies matched changes as one history entry. React owns pointer and keyboard input, preview rendering, and feedback. [Fixture migration #209](https://github.com/cliffom/cartquilt/issues/209) · [Terrain edit lifecycle #210](https://github.com/cliffom/cartquilt/issues/210)


### Keep Artwork layers beside the tile picker

**Implemented for review · Interaction · 2026-12-12 · [#268](https://github.com/cliffom/cartquilt/issues/268).** Cap the list at four rows at 768 px and share extra height between layers and tile controls. This preserves the inspector width and fitted canvas. A local scroll range lets the creator change layers while the swatches stay put. The total count makes additional rows discoverable on hosts with hidden scrollbars. Use the existing command popover for layer actions. Keep the selection in Workspace and reuse the existing layer operations. Revisit a manual split only if [the painting trial](../design/reviews/m20-268/) shows that authors need a different allocation.

### Dense artwork rendering

**Accepted · Architecture · 2026-12-09.** Keep camera, collision and replay in the shared simulation. Draw dense Play artwork in a viewport-sized canvas with a tile margin. World defers dense card artwork near its viewport and caps thumbnail allocations. Scene indexes regions by the tile array identity and paints cursor and selection separately from scene content. Browse Tiles keeps one roving Tab stop while mounting only the relevant portion of a large source sheet. [Performance evidence](../rendering-performance.md)

### Preserve raw manifest values during artwork saves

**Implemented for review · Architecture · 2026-12-09.** Reuse the manifest’s unchanged JSON values and format new artwork values during encoding. Keep the revision-checked lock, complete candidate validation and atomic rename. The final revision check hashes the saved bytes with bounded read buffering. Both editor and MCP retain the existing whole-stack request and snapshot response. [Profiles and reproduction](../artwork-save-benchmark.md)

### Terrain rectangle input

**Implemented for review · Interaction and architecture · [#240](https://github.com/cliffom/cartquilt/issues/240).** Use the existing Rectangle tool with imported Terrain brushes. Send one scene-cell rectangle to the shared matcher, which includes complete stamps on the terrain grid and resolves the targets and their neighbors together. The editor applies the result as one Artwork draft edit. Headless MCP can save the same match against its preview revision, and Live MCP uses its existing proposal review.

### Terrain fill boundaries

**Implemented for review · Interaction and architecture · [#241](https://github.com/cliffom/cartquilt/issues/241).** A contiguous fill walks through sides shared by cells of the seed's class. Empty cells and aligned placements recognized by the current Terrain Set form separate classes. Selection fill paints either class inside its rectangle. Erase targets recognized terrain. Fill bounds include complete stamps, and unrelated artwork blocks traversal. The shared matcher resolves the targets and compatible perimeter neighbors before publishing any change. The editor stages one draft edit, and both MCP modes retain revision-checked apply.


### Scene desk layout prototype

**Proposed · Interaction · 2026-12-10.** Use persistent mode tabs with per-mode draft markers, put export, settings, play and Inspector beside the scene name, and group history and scoped Save as icons in the editing toolbar. Keep the inspector full height. Group secondary selection commands in a popover when the editing toolbar is narrow. Let the canvas take the inspector’s width on demand. Show current painting context beside the view controls. Keep the existing mode-specific Save actions, 1024 px editing minimum, and shared editor and MCP project semantics. Validate the prototype with Sluice Walk on both browser engines. [Scene toolbar scenario](../../tests/e2e/scene-toolbar.spec.mjs)

### Workbench control ownership

**Accepted direction · Interaction design · 2026-12-11 · [#258](https://github.com/cliffom/cartquilt/issues/258).** Restricting raw HTML alone still lets a feature recreate button states and menu geometry with a wrapper and local CSS. Use the [component catalog](../DESIGN-GUIDELINES.md#choose-a-component) as the public vocabulary. Compose controls before extending them. Features own domain commands and outer layout. Shared controls own internal appearance and interaction. Keep specialized pixel surfaces local and review exceptions individually.

Migrate touched workflows incrementally to keep unrelated behavior stable. Verify both production callers and shared behavior using the [workbench contracts](../design/WORKBENCH.md). Revisit a low-level exception when the same requirement appears in another caller. Automated checks cover mechanical violations. Reviewers still assess whether a new abstraction duplicates an existing one.

### Identify outstanding scene targets

**Proposed for review · Interaction · [#262](https://github.com/cliffom/cartquilt/issues/262).** Derive editing targets from SceneDocument layer and actor checks, including pending submissions. Use the same IDs for navigation, indicators and switch guards. A partial save receipt describes the completed write only while the working version matches. World layout, detached drafts and Live previews retain their separate protections. Project switching opens the existing scene route and leaves the document and camera intact.

### Inspect all changed cells before a Live decision

**Proposed for review · Interaction · 2026-12-13 · M26 D1.** The first visible edit in a large room can be far from the last. Use the saved-to-candidate difference for the outline, area list, count and approval check. A fully visible proposal retains one-step approval. For a larger proposal, Inspect records the unobscured changed cells on the current painted view and moves the independent preview camera. Locate lets creators revisit an area without recording progress. Coverage lives with the candidate in the editor. The existing Go write handshake samples the final view under the input hold for both editor and chat decisions. Revisit this interaction if attended trials find dense changes hard to inspect. [Decision matrix and evidence](../design/reviews/m26/d1/README.md)

### Approve disjoint Blockout terrain with private Artwork

**Proposed for review · Architecture and interaction · 2026-12-14 · [#328](https://github.com/cliffom/cartquilt/issues/328).** Bind the displayed Blockout review to the open workspace, saved project and revision, target document and immutable working scene. During the existing display and input check, compare actual changed cells using the same difference functions as full-scope review. Allow one existing Artwork layer only when its cells are disjoint and the scene has no uncertain collision, linked or structural dependencies. A changed working copy requires a fresh preview.

The desktop sends only an eligibility signal. Go restricts that signal to the displayed Blockout review and applies the original revision-checked operation. Reuse the ordinary external refresh so SceneDocument advances the saved Blockout while retaining the Artwork baseline, working layer and history. Workspace restores the previous editing view when still in review. The separate Artwork save uses the refreshed revision. Direct writes keep their existing guard. Before acknowledging the preview, preflight both history stacks with the same patch used on refresh. Check layer structure across the full stack, skip identical tile rectangles and resolve coverage for differing layers before acknowledgement. Verify imported paint in the same pass. At authorization, recheck the immutable working scene, baseline, catalog and ordered history references alongside live blockers and display coverage. This keeps scene-sized comparisons outside the timed write without extending the deadline. Keep fragment reuse local to one patch and visit each fragment in subtraction order so crossing cuts preserve the saved rectangle order. Index both active rectangles and their starting rows. Check active cuts on the first row and only new cuts on subsequent rows, preserving subtraction order without repeatedly scanning tall strips. Record imported tile hashes by ID in each working stack and refuse ambiguous versions across catalog changes. After an interrupted authorization, poll for settlement and refresh under the input hold without repeating the write. After settlement and three failed reads, transfer the input hold to a recovery dialog. Keep it accessible at narrow widths for read-only retries and an explicit local draft download. Track the pending download across dialog remounts so reload can proceed independently without duplicating a native save request. Look up the displayed ID in the project's bounded receipt cache so a later decision cannot mask its result.
