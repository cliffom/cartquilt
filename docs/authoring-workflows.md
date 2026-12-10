# Cartquilt authoring workflows

## Replace a Tiled source sheet

In Artwork, open **Sheet pattern**, choose the imported source, and use **Update from PNG**. Review the changed source tiles and the scenes that use them. Apply uses the saved revision from the review. Source pixels are cut using the imported cell size, columns, margins and spacing. The import retains its pack, tile and stamp IDs, terrain rules, and placements. A source tile containing four 8×8 cells still has one entry in the review.

New color-keyed imports retain the original Tiled key in `tiledTransparentColor` alongside the existing keyed sheet preview. For older records with saved layout, Cartquilt can infer the key when it changed a pixel in that preview. If the layout is missing or the key cannot be inferred, select the original TSX or TSJ definition in the update dialog. Cartquilt verifies its geometry and color handling against the saved source and tile images before storing the recovered metadata. A change confined to a margin, gap or other unused part of the source is listed separately and can still be applied.

## Review a Terrain stroke

Live `preview_terrain` opens the target scene in Artwork. The canvas frames the affected area and draws the selected layer with the proposed paint or erase stroke, including neighboring variants. The desktop acknowledges the proposal after its artwork has been painted. **Show saved artwork** compares the saved layer, and **Show artwork layers above** restores any upper layers that would cover the stroke. The preview itself changes neither the draft nor the saved project. Accept or dismiss with `review_proposal`. A local draft blocks acceptance and a newer saved revision invalidates the proposal.

## Tiled World archive

In World, open **Export World**, choose rooms, and download the Tiled ZIP. Extract the entire archive and open a `.tmj` file in Tiled so its relative tileset and image references resolve. Export reads the saved project revision and preserves working drafts.

- Each selected room provides one finite orthogonal `<sceneId>.tmj` map. If the map uses tiles or actors, it references its own `<sceneId>-artwork.tsj` image-collection tileset. Background layers reference images directly.
- PNGs are stored once per distinct byte sequence under `images/`. Keep this folder alongside the maps and tilesets. Tile GIDs are local to each map.
- `manifest.json` has `version: 1`, `projectId`, `revision`, `scenes` and `connections`. A scene entry contains its `id`, `name`, `map`, World card position, and saved `entrances` and `exits`. Positions in `world` are Cartquilt's layout coordinates.
- A connection supplies `sceneId`, `exitId`, `destination: {sceneId, entranceId}`, `sourceIncluded` and `destinationIncluded`. The manifest includes connections with at least one selected end. A false endpoint flag means that room's map is outside the archive. Maps also carry the Cartquilt identifiers as custom properties.

## Saved playtest routes

Record in Play from World or a Scene, then open **Playtest routes** from World. Name the recording and set a final scene or an ordered sequence of expected exits. Use **Save as** to choose a new route or replace one by its existing ID. Rerun a saved route from the same dialog. The editor requests the current saved snapshot and requires it to match the selected revision. MCP callers supply the revision explicitly.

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
