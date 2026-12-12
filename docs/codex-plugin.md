# Cartquilt in Codex

Cartquilt provides two local stdio servers with the same project format and revision-checked editor transactions.

| Server | Invocation | Session |
| --- | --- | --- |
| `cartquilt` | `cartquilt -mcp` | Headless. Create, inspect, edit, run checks, playtest and export with the desktop closed. |
| `cartquilt-live` | `cartquilt -mcp -live` | Start the desktop app first. Create or open a project in chat to display it in the running app. Continue editing in either surface. |

For ordinary edits, inspect the scene immediately before writing and use its returned revision with `apply_blockout`, `apply_connection`, or the appropriate edit tool. “Add water along the south edge” saves the change. The live desktop checks the open project for unsaved edits before each write, including acceptance of a preview. Finish or save pending desktop work and inspect again before retrying. A concurrent save requires a fresh inspection and reconciliation.

For an explicit preview, ask **“Use Cartquilt live to create River Market in /absolute/path/to/river-market, add a room called Ferry Landing, and preview a river along its south edge.”** The room appears in World. The workbench opens the room’s Blockout canvas and shows the proposed terrain in context. In chat, ask to revise it, say “accept that proposal” to save it, or say “dismiss it” to return to the working scene. An explicit connection preview opens the World map and draws the candidate link and endpoint markers on the ordinary scene cards.

For a displayed blockout you can also click **Save blockout** or press **⌘S / Ctrl+S** in the scene desk. This saves the exact candidate against its original revision.

Each live preview returns a `proposalId`. Use `review_proposal` with `path`, that ID and `decision` set to `accept` or `dismiss`. Chat acceptance requires the matching window to have displayed that proposal. Repeating the latest decision returns its receipt. A replacement preview gets a new ID. A save from another process invalidates the displayed preview. The desktop refreshes the project, and accepting the old proposal returns a revision conflict. Inspect the current revision before requesting another preview. Unsaved scene work and active dialogs defer project switches. Normal saves and accepted proposals refresh the open project in place.

Live mode connects to the first desktop host through a Unix-domain socket in the user's Cartquilt cache directory on macOS or Windows. To select an isolated session, give both processes the same absolute `CARTQUILT_LIVE_SOCKET` inside a private directory. If the app is closed, start it and reconnect the live server. Headless operation is available independently.

## Workflow inventory

| Editor workflow | MCP operation | Evidence |
| --- | --- | --- |
| New, Open, project snapshot and scene references | `create_project`, `open_project`, `inspect_scene` | [MCP project and revision tests](../internal/mcpserver/server_test.go), [packaged project creation](../tests/desktop-live.mjs) |
| World settings, start room and entrance, region and floor assignments, movement, footprints, camera, scene overrides | `save_world_settings`, `inspect_scene` | [Settings contract](../internal/project/world_settings_test.go), [editor settings](../tests/e2e/world-settings.spec.mjs), [MCP settings](../internal/mcpserver/server_test.go) |
| Create, duplicate, delete, rename, color, position and resize rooms | `create_scene`, `edit_scene` | [Shared editor/MCP fixture](../tests/e2e/mcp-connections.spec.mjs), [room actions](../internal/project/scene_test.go), [anchored resize and retry](../internal/project/resize_test.go) |
| Create, edit and remove entrances and exits, pair rooms, create return routes | `edit_scene`, `preview_exit`, `preview_connection`, `apply_connection` or live review | [Entrance creation parity](../tests/e2e/scene-migration.spec.mjs), [connected-room playthrough](../tests/e2e/mcp-connections.spec.mjs), [endpoint validation](../internal/project/connections_test.go) |
| Blockout brush, rectangle, erase, collision overrides, markers, labels and movement profile | `preview_blockout`, `apply_blockout`, `restore_scene_layer` | [Revision and identity](../internal/mcpserver/server_test.go), [editor blockout](../tests/e2e/blockout-editing.spec.mjs), [isolated scene type save](../tests/e2e/scene-authoring.spec.mjs) |
| Identify markers and guides from a Blockout tile or search the scene-wide list | `inspect_scene` for element IDs, labels, kinds and covering tile bounds, then `apply_blockout` by ID to save a change | [Shared editor/MCP inspection and search](../tests/e2e/mcp-connections.spec.mjs) |
| Read effective collision in Blockout Cell info | `inspect_scene` with `includeCollision: true` for the saved room | [Collision and Play parity](../tests/e2e/scene-migration.spec.mjs) |
| Inspect and import loose artwork, PNG tile sheets, sprites, GBC atlases and Tiled tilesets | `list_artwork`, `import_artwork` | [Atlas round-trip and library parity](../tests/e2e/mcp-connections.spec.mjs), [Tiled import and stamp parity](../tests/e2e/mcp-connections.spec.mjs), [import and recovery](../tests/e2e/artwork-import-export.spec.mjs), [asset validation](../internal/project/artwork_import_test.go) |
| Filter both Scene artwork pickers by import pack and search | `list_artwork` with optional `packId` and `kind` | [Browser and headless parity](../tests/e2e/mcp-connections.spec.mjs), [live parity and selected-pack deletion](../tests/desktop-live.mjs) |
| Browse source tile positions and choose a tile or stamp to paint | `list_artwork`, then `edit_scene` with `paint` or `paint-stamp` | [Source sheet browser and MCP placement parity](../tests/e2e/mcp-connections.spec.mjs) |
| Paint a stroke of repeated Tiled stamps | `edit_scene` with `paint-stamp` and `positions` | [Browser preview, cancellation, undo and MCP placement parity](../tests/e2e/mcp-connections.spec.mjs) |
| Select, position by pixel, erase and copy placed sprites | `inspect_scene` for actor records, then `edit_scene` with `edit-actors` | [Pixel positions and actor IDs](../tests/e2e/actor-inspector.spec.mjs), [Live draft guard](../tests/desktop-live.mjs), [canvas and MCP behavior](../tests/e2e/sprite-tools.spec.mjs), [atomic edits and history replay](../internal/project/actor_batch_test.go) |
| Move intact terrain stamps and retain their Terrain identity after reopening | Editor **Move** and `edit_scene` with `move-tiles`; erase with `paint-terrain` | [Aligned and partial moves, save/reopen, erase and editor undo/redo](../tests/e2e/mcp-connections.spec.mjs) |
| Configure, preview and paint a weighted random stroke of equally sized artwork tiles or Tiled stamps | `list_artwork`, `preview_random_artwork`, `edit_scene` with `paint-random` | [Artwork editor and stdio preview, validation and save parity](../tests/e2e/mcp-connections.spec.mjs), [variation distribution and order](../internal/project/artwork_random_test.go) |
| Preview, paint and erase Tiled terrain by stroke, rectangle, contiguous fill or selection on the active artwork layer | `list_artwork`, `preview_terrain`, `edit_scene` with `paint-terrain` | [Browser and stdio stroke, rectangle and fill parity, atomic matching, stale revisions and queued Save retry](../tests/e2e/mcp-connections.spec.mjs), [HTTP and dense-layer contract](../internal/editor/terrain_preview_test.go), [TypeScript decoder contract](../tests/model.test.mjs) |
| Paint or erase with a 1×1, 3×3, or 5×5 freehand footprint in Artwork | `edit_scene` with `paint` or `erase`, `positions` and `brushSize`; `preview_terrain` and `paint-terrain` with `terrain.cells` and `terrain.brushSize` | [Browser and stdio paint, line, erase and undo parity](../tests/e2e/mcp-connections.spec.mjs), [edge cases and large-stroke benchmark](../internal/project/brush_test.go) |
| Compare a live Terrain stroke or fill and its neighbors with saved Artwork, then accept or dismiss | Live `preview_terrain` and `review_proposal` | [Packaged canvas, dismiss, draft and revision checks](../tests/desktop-live.mjs), [browser and headless matcher parity](../tests/e2e/mcp-connections.spec.mjs) |
| Inspect saved usage and delete one unused artwork import | `list_artwork`, `delete_artwork_import` | [Editor and MCP deletion parity](../tests/e2e/mcp-connections.spec.mjs), [live draft protection and catalog refresh](../tests/desktop-live.mjs) |
| Add, rename, reorder, show, lock or remove layers, paint, erase, copy, paste and move tiles | `edit_scene` artwork operations, `restore_scene_layer` for complete layer stacks | [Artwork transactions](../internal/project/artwork_test.go), [editor layers](../tests/e2e/artwork-layers.spec.mjs), [dense restore parity](../tests/e2e/dense-artwork-saving.spec.mjs) |
| Place, move, remove or restore actors, edit geometry and footprints, recover an uncertain save | `edit_scene` artwork operations and `restore_scene_layer` | [Editor/MCP actor and footprint comparison](../tests/e2e/mcp-connections.spec.mjs), [actor receipts](../internal/project/artwork_test.go), [editor actor history](../tests/e2e/sprite-history.spec.mjs) |
| Review and update an imported PNG grid or single-sheet Tiled pack in place | `preview_tileset_update` and Live `review_proposal` | [PNG grid](../tests/e2e/milestone-11.spec.mjs), [Tiled editor and headless parity](../tests/e2e/milestone-14.spec.mjs), [packaged Live](../tests/desktop-live.mjs) |
| Move an artwork selection with terrain and undo both together | Live `move_artwork_and_terrain` stages the same SceneDocument edit as **Select / move** or **Marquee** with **Include terrain** (under **Selection options** on a narrow canvas) | [Browser move, save and climb](../tests/e2e/milestone-11.spec.mjs), [packaged Live move and Undo](../tests/desktop-live.mjs) |
| Load external World saves and resolve overlapping card positions | Live `desktop_session` reports the pending revision and overlapping changes. `review_world_changes` applies the chosen resolution | [Browser and headless fixture](../tests/e2e/milestone-11.spec.mjs), [packaged Live and headless fixture](../tests/desktop-live.mjs) |
| Place or move a player spawn after Play reports a missing or blocked start | Inspect the room with `inspect_scene`, then use `apply_blockout` with `op: "place"`, `kind: "player-spawn"` and a one-tile `area`. Retry `playtest` at the returned revision. | [Browser draft, stable marker identity, stdio move and Play](../tests/e2e/first-play.spec.mjs) |
| Start from World, a scene or an entrance, traverse, record inputs and replay | `playtest` on the chosen revision | [Shared simulation and recordings](../web/src/playtest.ts), [replay tests](../tests/playtest.test.mjs), [stdio parity](../tests/e2e/mcp-connections.spec.mjs), [dense-room replay parity](rendering-performance.md#play-and-world) |
| Traversal checks in World overview, GBC viewport sprite counts, peak scanline and contributing actors | `diagnostics` | [World checks and navigation](../tests/e2e/world-settings.spec.mjs), [sprite estimates](../tests/gbc-diagnostics.test.mjs), [Towpath contributor identity and correction](../tests/e2e/gbc-contributors.spec.mjs), [stdio parity](../tests/e2e/mcp-connections.spec.mjs) |
| Save a recording from Play and rerun it from Playtest routes in World or Scene with expected transitions or a final scene | `save_playtest_route`, `open_project`, `run_playtest_route` | [Connected route passes, then fails after a layout edit](../tests/e2e/milestone-14.spec.mjs) |
| Export selected saved rooms as a shared Tiled archive from the World map toolbar | `export_world` | [Archive parity and draft preservation](../tests/e2e/milestone-14.spec.mjs), [native save panel parity](../cmd/cartquilt/desktop/export_test.go) |
| Export a saved scene to Tiled or GBDK | `export_scene` | [Archive comparison](../tests/e2e/mcp-connections.spec.mjs) |
| Place a new World card automatically | `create_scene`; use `open_project` to read saved positions | [Placement tests](../internal/project/scene_test.go) |
| Check platformer traversal from the spawn or an entrance | `diagnostics` returns `reachability` for platformer rooms | [Scene migration and diagnostics checks](../tests/e2e/scene-migration.spec.mjs) |
| View the desktop session, navigate, start or stop the visible playtest, choose Artwork or Blockout only, inspect the canvas as rendered | `desktop_session`, `navigate_desktop`, `desktop_playtest`, `capture_desktop` in live mode | [Packaged desktop scenario](../tests/desktop-live.mjs), [browser view and traversal](../tests/e2e/playtest-view.spec.mjs) |
| Identify scenes with unsaved edits on the World map | `desktop_session` returns `dirtySceneIds` in live mode | [World card behavior](../tests/e2e/scene-navigation.spec.mjs) · [Packaged editor and MCP parity](../tests/desktop-live.mjs) |
| Review, revise, dismiss, accept, reconcile with a local draft and reopen | Live preview tools and `review_proposal` | [Packaged WKWebView and WebView2 scenario](../tests/desktop-live.mjs) |

In the editor, **Select / move (V)** and **Marquee (M)** both support the Move workflows above. Selection, free pan, zoom, keyboard focus, inspector disclosure, reference overlays, native file panels and recent-project menus control the view. MCP selects a path, scene, actor or camera explicitly. Local brush strokes, clipboard and undo history belong to the editor session. MCP can submit the resulting layer contents or inverse actor transaction against an inspected revision.

## Authoring and runtime tool inputs

- `edit_scene` takes `path`, `sceneId`, `baseRevision` and the editor action fields. To move a room, pass `"action":"position","world":{"x":80,"y":56}`. To paint a tile, pass `"action":"artwork","artwork":{"op":"paint","layerId":"floor","tile":"rug","area":{"x":2,"y":3,"width":1,"height":1}}`. Use stable IDs from inspection.
- The Actors list and canvas use instance IDs. To match an inspector adjustment of +1 px in Y from (32, 48), use `{"op":"move","actorId":"courier","position":{"x":32,"y":49}}` in `actorChanges`. Read the actual ID and coordinates from `inspect_scene`. For an unsaved placement, send one insert at its final position. Apply a group offset to each origin, then include all final positions once in the same batch. A stale revision or one image outside the room rejects the entire edit. Headless tools read saved actors only. Live writes must wait for pending human input and sprite drafts.
- Use `inspect_scene` to select actors by ID and read the fields needed to copy them. Submit `edit_scene` with `action: "artwork"` and `artwork: {op: "edit-actors", actorChanges}` to apply a group as one revision. Each change includes its distinct `actorId` and an `op`. Use `move` with `position: {x, y}` in scene pixels, `remove` to erase, or `insert` with a complete `actor` record and a matching fresh ID. Send multiple `insert` changes with the same sprite reference and a fresh ID for each instance to match repeated Place followed by Save in the editor. Offset each copied actor by the same amount to keep the group’s layout and footprint offsets. Omit an insertion’s zero-based `index` to append it. An undo `restore` can also take a pixel `position` if the restored actor was repositioned before saving. New placements must match the sprite image dimensions. Set `preserveSize: true` on an `insert` to keep a copied actor’s display dimensions even if they differ from the image. Inserts and restores both require an available sprite image. The full image must fit for every actor. The result includes `actorBatchUndo` for reversing the edit. Submit those changes against the returned revision to restore positions, draw order, and footprints. Supply a unique `historyWriteId` in `artwork` and reuse the original body and revision if the outcome is unconfirmed.
- Use `edit_scene` with `action: "artwork"` and `artwork: {op: "move-tiles", layerId, area: {x, y, width, height}, position: {x, y}}` to move painted cells from the source area to a new top-left cell. A complete stamp keeps its terrain set and constituent tile references at an aligned destination. For 16×16 terrain, both destination coordinates of the stamp must be even. A partial selection or an off-grid destination removes the placement record.
- To create an entrance with `edit_scene`, pass `"action":"entrance","entrance":{"name":"Hut return","x":5,"y":6,"facing":"down"}` along with the path, scene ID and inspected revision. The result includes `entranceId`. An empty `entrance.id` also creates an entrance. Supply a saved `entrance.id` to update that entrance.
- `inspect_scene` returns a compact scene and its revision by default. Set `includeCollision: true` to add `collisionGrid`, one string per row from top to bottom. Tile `(0,0)` is the first character of the first row. Each row runs left to right and has one character per tile. `.` is open, `#` is blocked and `=` is a platformer surface that stops descent through its top edge. The grid includes top-down actor footprints and applies collision overrides over terrain and footprints, just as Play does. Logo scenes have no Play collision grid.
- Use `edit_scene` to save an exit directly. For an explicit live preview, use `preview_exit` for a new or edited exit to an existing entrance. Supply the same `path`, `sceneId`, `baseRevision`, `exit` and optional `returnRoute` as the editor action. The desktop shows both directions when a return route is included. For an existing exit, its preview shows the saved and proposed values of any changed arrival facing or velocity override. Accept or dismiss with `review_proposal`.
- `restore_scene_layer` takes the same revision and scene selection plus a complete `blockout`, `layers` array, or removed `actor` record and history parameters. For an explicit preview of a live blockout restore, pass the complete blockout to `preview_blockout_restore` and accept its displayed proposal with `review_proposal`. Read the current stack before replacing it. Preserve write IDs across retries. Artwork restores preserve unrelated manifest values and use the same save path as the editor. The request still carries the complete layer stack and returns the updated project snapshot. See the [dense artwork save benchmark](artwork-save-benchmark.md).
- `import_artwork` takes `path`, `baseRevision`, `kind` (`tiles`, `sprite`, `gbc-atlas` or `tiled`), `pngName`, base64 `png` and an `importId` of `import-` plus 32 lowercase hex digits. For an atlas include its base64 JSON in `manifest`. For Tiled use the single PNG referenced by an 8×8 or 16×16 `.tsj` or `.tsx` tileset and pass its definition in base64 `manifest` and filename in `manifestName`. Both entry points apply Tiled’s optional transparent color to the painted tiles. Inspect `list_artwork` for placement IDs. A Tiled entry has `tiled.id` (the original tile ID within the pack), cell dimensions and ordered cell references. Use `edit_scene` with `action: "artwork"` and `artwork: {op: "paint-stamp", layerId, tile, position}` to paint the complete stamp. Pass the catalog entry ID as `tile` and the top-left grid cell as `position`. For a stroke, pass `positions` instead of `position`. This array contains the top-left cells of the complete stamps. The operation rejects out-of-bounds or overlapping placements and saves the entire stroke in one revision. After a lost import response, check for its `packId` before retrying.
- For manual tile strokes, pass `edit_scene` with `action: "artwork"` and `artwork: {op: "paint", layerId, tile, positions: [{x, y}], brushSize: 5}`. For erasing use `op: "erase"` and omit `tile`. Supply each center in scene cells, including the intermediate cells of a line. Width defaults to 1 and accepts 1, 3 or 5. The footprint is centered on each position, clips to the scene and applies overlaps once. For multi-cell Tiled stamps and weighted artwork, pass the final deduplicated, complete stamp origins to `paint-stamp` or `paint-random`.
- Preview weighted artwork with `preview_random_artwork`, passing `path`, `sceneId`, `baseRevision`, `layerId`, `positions: [{x, y}]` and `random: {choices: [{tile: "floor", weight: 3}, {tile: "rug"}]}`. Choose 2–64 distinct tiles or Tiled stamps of the same footprint from `list_artwork`. The relative weights are integers from 0 to 1000 and default to 1. Zero excludes an entry and at least one weight must be positive. The preview returns `layer` and `baseRevision`. Apply with `edit_scene` and `action: "artwork"`, `artwork: {op: "paint-random", layerId, positions, random}` using the preview revision. Positions are top-left origins in 8×8 scene cells. Overlapping and partial placements reject the entire stroke. The ordered choices and scene coordinate fix each draw. Apply stores the selected tile cells and stamp identity in one revision. When a write makes the preview stale, fetch a fresh revision and preview again.
- `list_artwork` reports `terrainSets` on each source import. Use the set’s `id` and a one-based index into `colors`. Preview with `preview_terrain`, passing `path`, `sceneId`, `layerId`, `baseRevision` and `terrain: {setId, color, cells: [{x, y}]}`. For a rectangle, supply `terrain: {setId, color, area: {x, y, width, height}}`. Use color zero to erase. For a contiguous fill, supply `terrain: {setId, color, fill: {seed: {x, y}, bounds: {x, y, width, height}}}`. Omit `bounds` to use the whole scene. For fill selection, supply `terrain: {setId, color, selection: {x, y, width, height}}`. Supply one target form per edit. All coordinates use 8×8 scene cells. For freehand `cells`, `terrain.brushSize` accepts 1, 3 or 5 stamps and defaults to 1. The matcher snaps centers to the terrain grid, deduplicates overlaps and clips the footprint to complete stamps. A center on a partial stamp or unrelated artwork inside the footprint rejects the whole stroke. A rectangle includes each aligned 16×16 stamp it touches, and every included stamp must fit inside the scene. Fills include only complete stamps inside their bounds. Contiguous fill follows the seed’s empty or recognized terrain region through shared sides. Selection fill paints both kinds of eligible cells. Erasing targets only recognized terrain. Both fills preserve unrelated artwork. Targets and affected neighbors resolve in one match. The MCP preview returns the proposed layer and `changed`, including the unchanged saved layer when `changed` is false. The editor sends revision-relative draft changes and receives changed regions and placements only. Both use the same Go matcher. Live MCP opens the Artwork canvas with the proposed layer and provides a **Show saved artwork** toggle. Review and commit the exact displayed layer with `review_proposal`. In headless MCP, apply with `edit_scene` and `action: "artwork"`, `artwork: {op: "paint-terrain", layerId, terrain}` using the preview’s base revision. A missing match identifies its location and rejects the entire edit. A stale revision requires a new preview. Tiled weights are preserved as optional `tiled.probability` on source assets and `colorProbabilities` alongside `colors` in terrain sets. An omitted probability or a null color entry means 1. The shared matcher selects weighted exact matches reproducibly by scene coordinate and preserves existing variants on unchanged neighbors. See the [Terrain brush workflow and matching rules](design/UX.md#paint-connected-artwork).

- `list_artwork` returns the saved `revision`, individual `assets` and `imports`. Omit filters to list all artwork, including starter and loose assets. Use a stable `packId` from `imports`, `kind` (`tile` or `sprite`), or both to narrow only `assets`; the saved revision and import summaries remain unchanged. A known pack with no assets of the requested kind returns `assets: []`; an unknown pack ID returns an error. These filters work in headless and live MCP and do not change the editor’s browsing selection. Each import includes `packId`, `name`, `assetCount` and `usedBy`. Each usage entry has `sceneId`, `name`, `paintedCells` and `actors`. An empty `usedBy` means the import is unused in that saved revision.
- An import with a known source sheet also includes `tileSheet` with `width`, `height`, `tileSize`, `columns`, `margin` and `spacing`. Dimensions and gaps are in pixels. For a Tiled asset, column is `tiled.id % columns` and row is `floor(tiled.id / columns)`. For PNG grids and GBC atlas tiles use the zero-based `sourceCell`. Convert a grid coordinate to pixels by multiplying it by `tileSize + spacing` and adding `margin`.
- `delete_artwork_import` takes `path`, `packId` and `baseRevision` from inspection. Success returns `packId` and the new `revision`. An in-use tool error includes structured `packId`, `code: "import_in_use"` and `usedBy`. Inspect again after a stale revision or a lost response. The live tool waits for the desktop draft check and refreshes the open picker after deletion.
- `playtest` takes `path`, `baseRevision` and optional `sceneId` and `entranceId`. Omit the scene for the World start. For a recorded walk, pass `"inputs":[{"direction":"right","ticks":30}],"replay":true`. Platformer spans accept `jump`. Use `up` or `down` to climb an authored Climb region. The result includes the recording, traversal events, final room, player and camera. Arrival events include `sourceName`, `exitName` and `entranceName` alongside the traversal tick and message.
- `diagnostics` takes the same saved revision and optional scene and pixel `camera`, such as `{"x":0,"y":0}`. It returns World findings with object references and GBC sprite counts with contributing actors. For Towpath, pass `sceneId: "towpath"` and `camera: {"x":96,"y":0}`. The first peak is `sprites.peak` 12 on viewport line `sprites.scanline` 120. Add the camera Y coordinate for scene Y. Match `sprites.contributors[].id` to the actor ID in `edit-actors` to move a contributor. Moving `dockhand-1` to (168, 104) reduces the peak to 10. Both interfaces use the same 8 × 8 object estimate. MCP reads the requested saved revision. The editor also evaluates local drafts and owns focus, selection, overlays and Undo.
- `save_playtest_route` takes `path`, `baseRevision` and `route`. `open_project` lists saved routes under `project.playtestRoutes`. Call `run_playtest_route` with `path`, `baseRevision` and a saved `routeId`. Results include `passed`, `message` and any first transition mismatch or final-scene mismatch. See [route records and examples](authoring-workflows.md#saved-playtest-routes).
- `export_world` takes `path`, `baseRevision` and a nonempty `sceneIds` array of distinct saved IDs. It returns a base64 `zip` and the exported `revision`. See the [archive layout](authoring-workflows.md#tiled-world-archive).
- `export_scene` takes `path`, `sceneId`, `baseRevision` and `format` (`tiled` or `gbdk`). Decode the returned base64 `zip` as a ZIP file. Target constraints and archive contents come from the editor exporters.

## Migrate a blockout or a connected world

Grid import, connected batch creation, and bulk World arrangement are [MCP-only workflows](#mcp-only-exceptions). They run in headless and live sessions.

- `import_blockout_grid` takes `path`, `sceneId`, `baseRevision` and `grid`. The operation replaces the saved terrain, collision overrides and markers while retaining the scene type. Save any local blockout draft first.
- A grid's `rows` must match the scene's width and height. Each Unicode character occupies one tile and must have an entry in `legend`. Each entry can combine `terrain`, `collision` (`open` or `blocked`), `marker` and an optional marker `label`. Use an empty object for empty cells. Markers occupy one tile and receive stable coordinate IDs such as `grid-2-3`.

```json
{
  "rows": ["S..", "..R", "###"],
  "legend": {
    ".": {},
    "S": { "marker": "player-spawn" },
    "R": { "terrain": "one-way", "collision": "open", "marker": "reward", "label": "Courier reward" },
    "#": { "terrain": "blocked" }
  }
}
```

- `create_scene_batch` takes `path`, `baseRevision` and a `scenes` array containing 1 to 100 new definitions. Each scene needs `id`, `name`, `width` and `height`. Supply optional `sceneType`, `blockout` or `grid`, `entrances` and `exits` using the same fields returned by `inspect_scene`.
- To attach the new rooms to saved rooms in the same save, include `existingSceneConnections` with one entry per saved `sceneId` and the `entrances` and/or `exits` to append. Every added endpoint needs a new stable ID in its scene and unused tiles. An exit's `destination` contains `sceneId` and `entranceId`, which can identify an existing entrance or one added anywhere in the batch. Supply one exit for a one-way route and a second exit for the return. Validation failures save none of the batch. Retry an uncertain save with the exact original request and revision. If a later edit changed an endpoint submitted with an attachment batch, inspect the latest revision before reconciling the route.
- When omitting `world` for `create_scene` or a batch definition, Cartquilt chooses free space with full-size cards and a 24-pixel gap. Positions are integer World layout pixels from each card's top-left corner, independent of canvas zoom. Pass `near` with a scene ID and optional `direction` (`left`, `right`, `up`, `down`) to influence placement. Batch placement also considers existing connections. Explicit `world` coordinates are used as supplied. Use `arrange_world` with `path`, `baseRevision` and optional `sceneIds` to arrange a selection or the entire map. Unselected cards stay fixed.
- `diagnostics` returns platformer `reachability` for the chosen scene and optional `entranceId`. It samples the playtest physics using the effective movement, footprint and collision overrides. Coordinates are zero-based tiles. Markers inside solid terrain are definite failures. A missed surface, marker or exit is uncertain. Exits use the playtest’s swept center-tile trigger, and an exit crossing ends a room sample. Gap estimates include the configured fall-speed cap. Gap and rise entries describe direct transfers and allow for alternate routes.

## Control and inspect the live desktop

- `desktop_session` takes no arguments and reports the project path and revision, desk, selected scene, editing mode, draft state, active playtest, pending proposal and reasons normal edits may be blocked. `dirtySceneIds` lists the stable IDs of scenes with unresolved local edits, including filtered cards and recoverable drafts for resized scenes. It is empty when no current scene has drafts. `dirty` also covers World layout edits and detached drafts from deleted scenes.
- `preview_tileset_update` takes `path`, `baseRevision`, the imported `packId` from `list_artwork`, and a base64 replacement `png` with the original dimensions. The result lists changed source tiles by zero-based column and row, their stable tile IDs and saved scenes using changed artwork. A 16×16 source stamp reports one entry even when several constituent cells change. In Live MCP, accept or dismiss the visible `proposalId` with `review_proposal`. In headless MCP, repeat the request with the original revision and bytes, adding the preview's `reviewToken`. The apply response includes `appliedRevision`. A replacement limited to sheet margins, spacing or unused pixels returns `sourceOnly: true` with an empty change list. For a legacy import with missing layout or unrecoverable transparency metadata, include the base64 original Tiled definition in `manifest` and its filename in `manifestName`. Repeat the same definition on apply.
- `move_artwork_and_terrain` takes `path`, `sceneId`, `baseRevision`, `layerId`, a zero-based `area` with `x`, `y`, `width` and `height`, and a tile `offset`, for example `{"x":1,"y":0}`. It stages both layers as one edit in the open workbench. The artwork layer must be visible and unlocked, and the selection must contain painted artwork and terrain. The desktop Save action writes both layers in one revision, and one Undo restores both. Artwork stamps follow the same alignment and placement rules as `move-tiles`. A blocked destination rejects the whole move.
- On World, `desktop_session` reports `externalRevision` and `externalChanges` while an external save is waiting for review. Each change lists the affected scene or project fields and its overlap with local drafts. Call `review_world_changes` with `path`, `externalRevision` and `decision` of `keep-local-positions` or `use-saved-positions`. Kept positions remain local until saved in World. Unrelated scene drafts remain available after loading the external revision.
- `navigate_desktop` accepts `action: "world"` with optional `sceneId`, or `action: "scene"` with a stable `sceneId` and optional `mode` (`blockout`, `tileLayers` or `sprites`). An optional `path` guards against acting on a different open project. Save or resolve existing drafts before agent navigation.
- `desktop_playtest` takes `action: "start"`, `"status"` or `"stop"` and an optional project `path`. Start uses the current desk or an explicit `sceneId` and optional `entranceId`. Set `blockoutOnly: true` on start to show terrain without scene artwork. Start and status report `playtestBlockoutOnly` for the active playtest, including changes made in the desktop view menu. The playtest captures the workbench's current scene data and opens the same dimmed gameplay dialog as the editor controls. Stopping returns to the same desk and restores focus to its play control or entrance picker. The saved-revision `playtest` tool can still run recorded inputs without opening this desktop view.
- `capture_desktop` returns the visible World map or Scene viewport as MCP PNG image content and includes the active project, revision, mode, dirty state and image dimensions in pixels. Pass `path` to require a matching open project. The image includes visible previews and drafts. Close any modal and make the desktop window visible before capture. If the project, scene, revision or viewport changes during capture, the tool asks you to retry.

## Feature parity requirements

GitHub milestone 8 establishes the parity baseline for shipped features. For each subsequent feature, describe the author’s workflow and its MCP equivalent during planning, or document a qualifying MCP-only exception. Keep the workflow inventory, tool descriptions, examples and regression coverage current in the PR that delivers or changes the capability.

- For project edits, exercise both entry points against the same starting project. Compare the resulting saved state, stable references, validation errors and revision handling. Cover retry and conflict behavior when a write can be repeated or race with another writer.
- For inspection, playtest, diagnostics and export, compare observable results from the same inputs and project revision. An existing tool can satisfy a feature when tests demonstrate the new behavior through that tool.
- For proposal-producing features, verify that the matching open desktop project displays the candidate before apply. Dismissal must preserve the saved revision. Acceptance must commit the reviewed change and require fresh review after a conflicting save. Verify that local drafts and undo history survive review.
- For presentation-only changes such as focus styling or native window placement, record the reason in PR review. A new authoring action behind a button, menu or shortcut still requires MCP coverage.

Feature PRs require a link to the updated inventory and parity evidence, evidence for a documented MCP-only exception, or a concrete presentation-only rationale. A follow-up ticket for missing MCP behavior leaves the feature incomplete.

### MCP-only exceptions

Use an exception for a specific automation or migration operation when its primary inputs and users are programs or agents, a dedicated editor action would add little to ordinary authoring, and authors can inspect and continue editing the result in the workbench. Record each approved operation, rationale and evidence in the table below. The exception applies to the listed operation. Normal scene creation, positioning, and Blockout editing retain editor and MCP entry points.

Exercise the tool through stdio. For writes, verify saved state, stable references, validation, revision conflicts, and the documented retry behavior. For tools available in live MCP, verify that the open workbench renders the committed changes without reopening the project.

| MCP operation | Reason for the exception | Evidence |
| --- | --- | --- |
| `create_scene_batch` | Atomically imports machine-authored rooms and appends any endpoints needed to connect them to saved rooms. Authors can inspect and edit the imported rooms and both ends of each connection in the World inspector. | [Stdio, recorded traversal and browser checks](../tests/e2e/scene-migration.spec.mjs), [live room and route refresh](../tests/desktop-live.mjs) |
| `import_blockout_grid` | Converts structured symbol grids and legends during migration. | [Stdio and browser checks](../tests/e2e/scene-migration.spec.mjs), [live refresh](../tests/desktop-live.mjs) |
| `arrange_world` | Repositions groups of cards after agent-driven scene creation. | [Stdio and browser checks](../tests/e2e/scene-migration.spec.mjs), [live refresh](../tests/desktop-live.mjs) |

## Install from GitHub

The v0.12.0 marketplace has a separate ref for each supported platform. Run the matching command:

```sh
# Apple silicon Mac
codex plugin marketplace add cliffom/cartquilt --ref plugin-v0.12.0-macos-arm64
```

```powershell
# Windows x64
codex plugin marketplace add cliffom/cartquilt --ref plugin-v0.12.0-windows-x64
```

Then run `codex plugin add cartquilt@cartquilt` and start a fresh local chat. Both servers launch the executable inside the installed plugin. For headless work, the plugin is the only Cartquilt download. Create a project in a writable folder and reopen it by its saved path.

If you registered an earlier Cartquilt marketplace, remove that registration with `codex plugin marketplace remove cartquilt`, then run the installation commands above.

For live work, extract and launch the matching desktop app before starting your local chat. Ask **“Use @cartquilt live to open my project at its saved path and report the current desktop session.”** The live server discovers the running app automatically. [Desktop release](https://github.com/cliffom/cartquilt/releases/tag/v0.12.0) · [Live tools](#control-and-inspect-the-live-desktop)

## Install from a source checkout

For plugin development, the source marketplace launches `cartquilt` from Codex's `PATH`. Run `go install ./cmd/cartquilt`, make the Go install directory available to Codex, then run `codex plugin marketplace add .` from the repository root and `codex plugin add cartquilt@cartquilt`.

## Create a project

In a local Codex chat, ask **“Use @cartquilt to create a project named Threadvale Draft at /absolute/path/to/threadvale-draft.”** The `create_project` tool takes `name` and `path`. Choose a new or existing project folder inside an existing parent directory. The tool returns the saved `cartquilt.json` path, project ID, and revision. Use the returned path in the editor's [Open dialog](editor-guide.md#run-the-standalone-executable).

In a new chat, ask **“Use @cartquilt to open /absolute/path/to/threadvale-draft.”** The read-only `open_project` tool accepts the same project folder or saved JSON path as the editor's **Open** dialog and reports its current saved revision. It still returns a complete saved snapshot; see the [dense project benchmark](dense-project-memory.md) for the distinction between a connected client and the cost of a full MCP open response.

## Author a headless blockout

Try **“Use @cartquilt-blockout to lay out Willow Bank as a top-down scene. Put a wall along the north edge, a walkable path through the center, and a player spawn near the west gate. Show me the proposed layout before saving.”**

`create_scene` adds a scene when needed. `preview_blockout` checks an ordered edit batch against the saved revision and returns candidate terrain and elements. `apply_blockout` saves that batch atomically if the revision still matches. Open the project in Cartquilt to inspect the saved result. [Bundled skill](../plugins/cartquilt/skills/cartquilt-blockout/SKILL.md)

To identify markers at a saved tile, call `inspect_scene` and read `scene.blockout.elements`. Include every element whose tile rectangle contains the point, using `x <= tileX < x + width` and `y <= tileY < y + height`. A point marker has a one-tile rectangle. Use the element's `label` when present or its `kind` to identify it. To save an edit, pass the selected element ID in a `place` edit to `apply_blockout` with the inspected revision.

## World settings

Use `open_project` to read the revision and catalogs. `inspect_scene` returns the effective movement, camera, footprint and selection sources under `gameplay`. To change shared settings, send `save_world_settings` the project path, `baseRevision` and the complete edited `settings` object. To change only a room, send `sceneId` and its complete `options` instead. Supplying both saves the catalogs and assignment together. An empty movement or camera selection follows the World default.

## Connect two rooms headlessly

Ask **“Connect Willow Bank to Dye Garden. Show me where I leave the first room and where I arrive before you save.”** Use `open_project` to find the two scene IDs. Call `inspect_scene` with `path` and `sceneId` to read a room’s saved revision, its geometry and connection points, and the incoming exits that reference it.

Call `preview_connection` with the source exit rectangle and the new destination entrance, both in tiles. For example, with the IDs and revision from inspection:

```json
{
  "path": "/absolute/path/to/threadvale-draft",
  "baseRevision": "<saved revision>",
  "sourceSceneId": "willow-bank",
  "exitName": "Garden gate",
  "trigger": { "x": 8, "y": 4, "width": 1, "height": 2 },
  "destinationSceneId": "dye-garden",
  "entranceName": "West landing",
  "arrival": { "x": 2, "y": 3 }
}
```

Review the returned coordinates and endpoint IDs with the creator. Revising or discarding a preview leaves the manifest untouched. On approval, pass the same arguments to `apply_connection`. The save returns both endpoints and the new project revision. An exact retry recognizes the saved pair. After a conflicting edit, inspect the latest revision and preview again. Open the saved rooms in World to follow the reference, or walk through the trigger in a top-down playtest.

## Future connected-world authoring demonstration

> Use @cartquilt to build a world and 4 scenes for a game about a courier bringing a lost pattern home.

1. Select a new project location or inspect the explicitly selected project and revision. Establish whether the request adds four scenes or revises existing ones. Keep the creative brief in the Codex conversation.
2. Propose four named scenes: Willow Bank, Dye Garden, Loom Yard, and Weaver’s Loft. Give each a purpose, a distinct silhouette, an entrance, and a reachable destination. Allocate stable IDs once for the batch so doors can refer to scenes created in the same proposal.
3. Return a world-map preview and a playable placeholder blockout for each scene in its chosen movement profile. Walk the riverbank and jump across the loft. Report marker-to-marker traversal times before proposing finished tiles. Offer the collision view alongside the artwork. Show a summary of additions, changed objects, and validation errors. The creator can move a gate or widen a path before accepting.
4. On acceptance, validate and apply the reviewed batch to its base revision. Reject an unresolved entrance or obstructed required route with its scene and coordinates. A failed commit leaves the prior project intact. Retrying the accepted proposal must not duplicate scenes.
5. Reopen the saved project in the browser. Confirm four scenes, their entrances, and the same collision masks. Click a world connection to open its source trigger. Repeat with an unsaved Courier move in a browser tab and confirm it remains recoverable. Play through their entrances in browser preview. If a target build adapter is delivered in R7, repeat on the compiled target.

## Package and installation target

The release workflow copies the marketplace catalog and plugin into each platform ref and adds the CLI from that platform's desktop archive. The plugin manifest, skills, icon and MCP configuration install together. On each native runner the installation check registers the GitHub ref in a fresh Codex home, creates and reopens a project headlessly, then opens the desktop app and checks the visible project and revision with `desktop_session`. [Distribution decision](decisions/README.md#platform-specific-plugin-marketplaces) · [Installation check](../tests/plugin-install.py)

## MCP responsibilities

| Increment | Tools must let the creator… | Verification |
| --- | --- | --- |
| Create | Name a project and choose a local folder. | Open the returned snapshot in the editor and verify a duplicate request preserves the saved project. |
| Inspect | Select a project, inspect capabilities, read its revision, enumerate scenes/assets, resolve an ID and its references. | Read-only inspection of Threadvale returns the same Courier and coordinates as the Inspector. |
| Propose and preview | Submit a typed batch, validate bounds and references, render candidate world/scene/collision views, revise or discard it. | Browser and MCP render the same candidate geometry. Discard leaves the saved revision intact. |
| Apply and reconcile | Accept a specific proposal, recheck its revision, commit atomically, and report affected IDs and the new revision. | A stale proposal fails with a comparison. A dirty browser tab retains its local copy and history until the creator reconciles it. |
| Build and diagnose | Build an explicit revision and map limits, build errors, and runtime traces to authorable objects. | The same saved project yields the same diagnostics through either surface. Expand with R7 as capabilities become available. |

## Skills to bundle

Each skill should describe when to use it, which project inputs it needs, what to preview, and how to recognize success. Ship it with the first release that passes its example. Keep validation and writes in the service. [Skill authoring reference](https://developers.openai.com/plugins/build/skills)

| Skill | First usable workflow |
| --- | --- |
| Start or inspect a project | Find the intended project, check capabilities and revision, and open the Courier in context. Bundle with the inspect-only increment. |
| Build a connected world | Translate a game brief into scene purposes, placement, entrances, and exits. Coordinate the four-scene proposal and check all references. |
| Generate and revise a blockout | Convert a scene description into terrain, landmarks, routes, and footprints. Return a playable rough scene and a labeled map. Revise one region, then compare a recorded walk or jump. |
| Review collision and traversal | Trace a required route, identify the object blocking it, preview an overlay, and propose a scoped repair. |
| Author assets and animation | Generate tiles for accepted terrain, preview collision over the rendered scene, then generate sprites and a frame atlas. Inspect frame bounds, scrub animation timing, and preview a walk or jump on its actor. Asset authoring belongs to R4–R6; broader media production is deferred. |
| Script and debug interactions | Attach dialogue and a variable condition to a gate, exercise both branches, and report the source event. Deferred; reconsider only for a demonstrated engine integration need. |
| Build and playtest | Run the selected revision, capture the failing scene and hardware budget, and return a reproducible playthrough. Grow with the runtime milestones. |
