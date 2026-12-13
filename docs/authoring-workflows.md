# Cartquilt authoring workflows

## Connect rooms

Start from the source room in World. **Connect rooms** places a new exit and destination entrance together, with an optional return. Review the dashed line, room names, trigger rectangle and arrival tiles. Cancel discards all proposed endpoints. Save or resolve drafts in either room before previewing. Other rooms keep their drafts. A room created separately remains saved even if you cancel. [Editor steps](editor-guide.md#arrange-and-connect-scenes) · [Tool contract](codex-plugin.md#workflow-inventory)

## Resolve a Blockout paint conflict

Open **Review blockout conflict**. Compare Saved and Draft in the same frame. Keep either paint for each outlined cell, then choose **Save resolution**. For four cells in dispute at (4, 1) through (7, 1), another writer’s adjacent paint at (8, 1) survives every choice. A newer save clears the choices. Review it again before committing. **Undo** restores the saved Blockout immediately before resolution. Use **Save blockout** to persist the undo. [Review captures](design/reviews/m23-280/) · [Tool contract](codex-plugin.md#resolve-blockout-terrain)

## Replace a Tiled source sheet

In Artwork, open **Sheet pattern**, choose the imported source, and use **Update from PNG**. Review the changed source tiles and the scenes that use them. Apply uses the saved revision from the review. Source pixels are cut using the imported cell size, columns, margins and spacing. The import retains its pack, tile and stamp IDs, terrain rules, and placements. A source tile containing four 8×8 cells still has one entry in the review.

New color-keyed imports retain the original Tiled key in `tiledTransparentColor` alongside the existing keyed sheet preview. For older records with saved layout, Cartquilt can infer the key when it changed a pixel in that preview. If the layout is missing or the key cannot be inferred, select the original TSX or TSJ definition in the update dialog. Cartquilt verifies its geometry and color handling against the saved source and tile images before storing the recovered metadata. A change confined to a margin, gap or other unused part of the source is listed separately and can still be applied.

## Share actors with Live

In the desktop Sprites tab, select two saved Couriers and choose **Share selection**. The inspector lists their individual IDs and the bounds of their images in scene pixels. Ask Live to suggest moving both two pixels right and one pixel up. Review the **(2, -1) px** offset in Actors. **Stage in sprite draft** keeps both placements selected and adds a single Undo step. **Dismiss** leaves both positions unchanged. To stop sharing, choose **Stop sharing** or change the selection.

Use [`desktop_session` and `review_actor_move`](codex-plugin.md#control-and-inspect-the-live-desktop) for the corresponding Live steps. The shared reference ends on a revision change. Reopen the saved version or review external changes in World and share again.

## Scatter artwork with the Random brush

In Artwork, expand **Random brush** and add at least two tiles or Tiled stamps. All choices must have the same footprint. Set relative weights from 0 to 1000 and select **Use random brush**. Choices start at weight 1. Set a choice to zero to leave it in the picker and exclude it from painting.

Hover to preview a choice, drag for a stroke, or use the arrow keys and Enter for one placement. A stroke anchors to the first scene cell and skips partial stamps at the edges. Repeating a stroke with the same ordered choices and weights produces the same artwork at each coordinate. Escape cancels the preview. Undo removes the whole stroke, and Save stores the selected artwork. Use the ordinary Eraser to remove artwork. Rectangle and fill tools use the ordinary tile or Terrain brush.

The random palette uses project tiles and imported Tiled stamps. Reusable stamps captured from a room are tracked separately in [#234](https://github.com/cliffom/cartquilt/issues/234). See [MCP tooling](codex-plugin.md) for the saved-revision preview and apply calls.

## Review a Terrain stroke

Live `preview_terrain` opens the target scene in Artwork. The canvas frames the affected area and draws the selected layer with the proposed paint or erase stroke, including neighboring variants. The desktop acknowledges the proposal after its artwork has been painted. **Compare** shows the saved layer, and **Show artwork layers above** restores any upper layers that would cover the stroke. The preview itself changes neither the draft nor the saved project. Return to the candidate and choose **Accept** or **Dismiss**, or request the same decision through `review_proposal`. Blockout and World connections use the same controls. A local draft blocks acceptance and a newer saved revision invalidates the proposal.

## Tiled World archive

From the World map toolbar, open **Export World to Tiled**, [choose rooms by name or ID](editor-guide.md#export-rooms-from-world), and download the Tiled ZIP. The editor sends the complete set of checked IDs, including hidden selections. In MCP pass the same IDs to `export_world` with the saved `baseRevision`. Extract the entire archive and open a `.tmj` file in Tiled so its relative tileset and image references resolve. Export reads the saved project revision and preserves working drafts.

- Each selected room provides one finite orthogonal `<sceneId>.tmj` map. If the map uses tiles or actors, it references its own `<sceneId>-artwork.tsj` image-collection tileset. Background layers reference images directly.
- PNGs are stored once per distinct byte sequence under `images/`. Keep this folder alongside the maps and tilesets. Tile GIDs are local to each map.
- `manifest.json` has `version: 1`, `projectId`, `revision`, `scenes` and `connections`. A scene entry contains its `id`, `name`, `map`, World card position, and saved `entrances` and `exits`. Positions in `world` are Cartquilt's layout coordinates.
- A connection supplies `sceneId`, `exitId`, `destination: {sceneId, entranceId}`, `sourceIncluded` and `destinationIncluded`. The manifest includes connections with at least one selected end. A false endpoint flag means that room's map is outside the archive. Maps also carry the Cartquilt identifiers as custom properties.

## Reverse a saved sprite change

Open **Agent change** in World or Scene after a known sprite edit. In a separate browser, return to World to refresh the saved project. With pending drafts, review any external changes first. Compare actor IDs even when the names and sprites match. Reverting an eligible batch after an unrelated save retains that save. A change to any target stops the entire reversal. If a smaller room would clip a restored sprite, the comparison explains why reversal is unavailable. You can check again after enlarging the room. Resolve an overlapping draft before retrying. The comparison explains when a single-actor property operation has no batch inverse.

The header identifies an observed change without a verified receipt as **External save**. Its comparison lists changed fields. The eight most recent sprite receipts live in the user cache for the current project path. A copy, external replacement or cleared cache can lose that history. [MCP equivalent](codex-plugin.md#workflow-inventory) · [Before and after](design/reviews/m23-283/)

## Saved playtest routes

Record in Play from World or a Scene. Stop recording and choose **Save as route** beside the playback controls. Name the recording and set a final scene or an ordered sequence of expected exits. Use **Save as** to choose a new route or replace one by its existing ID. To rerun a saved route or save the last recording after closing Play, choose **Playtest routes** beside Play in either the World or Scene toolbar. Routes are available across the project from any scene. The editor requests the current saved snapshot and requires it to match the selected revision. MCP callers supply the revision explicitly.

Version 1 projects can include an optional top-level `playtestRoutes` array. Each route has a stable `id`, display `name`, starting `sceneId`, optional `entranceId`, and `inputs` totaling at most 36,000 ticks. Omit the entrance to start at the room's normal spawn. Input spans use the existing Play directions and optional jump. `expect` contains either a `destinationSceneId` or a nonempty ordered `transitions` array.

```json
{
  "id": "eastbound",
  "name": "Eastbound",
  "sceneId": "sluice-walk",
  "entranceId": "west",
  "inputs": [{"direction": "right", "ticks": 20}],
  "expect": {
    "transitions": [
      {
        "sceneId": "sluice-walk",
        "exitId": "east-gate",
        "destination": {"sceneId": "pump-house", "entranceId": "loading"}
      }
    ]
  }
}
```

A transition expectation checks the full sequence and reports the first missing, different or extra traversal. A destination expectation checks the final scene. Missing referenced rooms or entrances produce an explicit failed run, which leaves the saved route available for inspection.

## Performance verification

The [rendering benchmark](rendering-performance.md#reproduce) ran three times per release build against `2efa178` on macOS arm64 with Chromium 156.0.8078.4. Every dense Play run completed 592 ticks, crossed at ticks 236 and 472, and recorded zero missed frames. Median values are shown across runs.

| Scenario | Main | Milestone 14 |
| --- | ---: | ---: |
| Dense Play steady p95 frame interval | 16.7 ms | 16.8 ms |
| Longest room-transition interval | 16.7 ms | 16.7 ms |
| Dense World gesture p95 frame interval | 16.7 ms | 16.7 ms |
| Dense Scene gesture p95 frame interval | 16.8 ms | 16.7 ms |
| Dense Scene input-to-frame p99 | 10.8 ms | 13.2 ms |
| World heading ready on the eight-room fixture | 429.8 ms | 439.3 ms |
| Browse Tiles open on 4,096 source tiles | 350.5 ms | 337.1 ms |
| Browse Tiles arrow and End navigation | 128.3 ms | 124.5 ms |
| Dense 512×512 Terrain HTTP paint preview | 184.8 µs | 184.2 µs |

Dense Terrain preview request and response stayed at 207 and 721 bytes and 148 allocations per paint. Live proposal transport carries the changed layer splices. Export and saved route dialogs load on demand. The startup entry grew from 183,092 to 185,015 bytes gzip, and the optional World dialog added about 2,802 bytes gzip.
