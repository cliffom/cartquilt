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
| Create, edit and remove entrances and exits, pair rooms, create return routes | `edit_scene`, `preview_exit`, `preview_connection`, `apply_connection` or live review | [Connected-room playthrough](../tests/e2e/mcp-connections.spec.mjs), [endpoint validation](../internal/project/connections_test.go) |
| Blockout brush, rectangle, erase, collision overrides, markers, labels and movement profile | `preview_blockout`, `apply_blockout`, `restore_scene_layer` | [Revision and identity](../internal/mcpserver/server_test.go), [editor blockout](../tests/e2e/blockout-editing.spec.mjs) |
| Identify markers and guides from a Blockout tile or search the scene-wide list | `inspect_scene` for element IDs, labels, kinds and covering tile bounds, then `apply_blockout` by ID to save a change | [Shared editor/MCP inspection and search](../tests/e2e/mcp-connections.spec.mjs) |
| Inspect and import loose artwork, PNG tile sheets, sprites and GBC atlases | `list_artwork`, `import_artwork` | [Atlas round-trip and library parity](../tests/e2e/mcp-connections.spec.mjs), [import and recovery](../tests/e2e/artwork-import-export.spec.mjs), [asset validation](../internal/project/artwork_import_test.go) |
| Add, rename, reorder, show, lock or remove layers, paint, erase, copy, paste and move tiles | `edit_scene` artwork operations, `restore_scene_layer` for complete layer stacks | [Artwork transactions](../internal/project/artwork_test.go), [editor layers](../tests/e2e/artwork-layers.spec.mjs) |
| Place, move, remove or restore actors, edit geometry and footprints, recover an uncertain save | `edit_scene` artwork operations and `restore_scene_layer` | [Editor/MCP actor and footprint comparison](../tests/e2e/mcp-connections.spec.mjs), [actor receipts](../internal/project/artwork_test.go), [editor actor history](../tests/e2e/sprite-history.spec.mjs) |
| Start from World, a scene or an entrance, traverse, record inputs and replay | `playtest` on the chosen revision | [Shared simulation and recordings](../web/src/playtest.ts), [replay tests](../tests/playtest.test.mjs), [stdio parity](../tests/e2e/mcp-connections.spec.mjs) |
| World checks, GBC viewport sprite counts, peak scanline and contributing actors | `diagnostics` | [World checks](../web/src/world-checks.ts), [sprite estimates](../tests/gbc-diagnostics.test.mjs), [stdio parity](../tests/e2e/mcp-connections.spec.mjs) |
| Export a saved scene to Tiled or GBDK | `export_scene` | [Archive comparison](../tests/e2e/mcp-connections.spec.mjs) |
| Place a new World card automatically or arrange chosen cards | `create_scene`, `arrange_world`; use `open_project` to read saved positions | [Migration parity scenario](../tests/e2e/scene-migration.spec.mjs) |
| Import an ASCII blockout or a connected set of rooms | `import_blockout_grid`, `create_scene_batch` | [Migration parity scenario](../tests/e2e/scene-migration.spec.mjs) |
| Check platformer traversal from the spawn or an entrance | `diagnostics` returns `reachability` for platformer rooms | [Migration parity scenario](../tests/e2e/scene-migration.spec.mjs) |
| View the desktop session, navigate, start or stop the visible playtest, inspect the canvas as rendered | `desktop_session`, `navigate_desktop`, `desktop_playtest`, `capture_desktop` in live mode | [Packaged desktop scenario](../tests/desktop-live.mjs) |
| Review, revise, dismiss, accept, reconcile with a local draft and reopen | Live preview tools and `review_proposal` | [Packaged WKWebView and WebView2 scenario](../tests/desktop-live.mjs) |

Selection, free pan, zoom, keyboard focus, inspector disclosure, reference overlays, native file panels and recent-project menus control the view. MCP selects a path, scene, actor or camera explicitly. Local brush strokes, clipboard and undo history belong to the editor session. MCP can submit the resulting layer contents or inverse actor transaction against an inspected revision.

## Authoring and runtime tool inputs

- `edit_scene` takes `path`, `sceneId`, `baseRevision` and the editor action fields. To move a room, pass `"action":"position","world":{"x":80,"y":56}`. To paint a tile, pass `"action":"artwork","artwork":{"op":"paint","layerId":"floor","tile":"rug","area":{"x":2,"y":3,"width":1,"height":1}}`. Use stable IDs from inspection.
- Use `edit_scene` to save an exit directly. For an explicit live preview, use `preview_exit` for a new or edited exit to an existing entrance. Supply the same `path`, `sceneId`, `baseRevision`, `exit` and optional `returnRoute` as the editor action. The desktop shows both directions when a return route is included. For an existing exit, its preview shows the saved and proposed values of any changed arrival facing or velocity override. Accept or dismiss with `review_proposal`.
- `restore_scene_layer` takes the same revision and scene selection plus a complete `blockout`, `layers` array, or removed `actor` record and history parameters. For an explicit preview of a live blockout restore, pass the complete blockout to `preview_blockout_restore` and accept its displayed proposal with `review_proposal`. Read the current stack before replacing it. Preserve write IDs across retries.
- `import_artwork` takes `path`, `baseRevision`, `kind` (`tiles`, `sprite` or `gbc-atlas`), `pngName`, base64 `png` and an `importId` of `import-` plus 32 lowercase hex digits. For an atlas include its base64 JSON in `manifest`. Inspect `list_artwork` for placement IDs. After a lost import response, check for its `packId` before retrying.
- `playtest` takes `path`, `baseRevision` and optional `sceneId` and `entranceId`. Omit the scene for the World start. For a recorded walk, pass `"inputs":[{"direction":"right","ticks":30}],"replay":true`. Platformer spans accept `jump`. The result includes the recording, traversal events, final room, player and camera.
- `diagnostics` takes the same saved revision and optional scene and pixel `camera`, such as `{"x":0,"y":0}`. It returns World findings with object references and GBC sprite counts with contributing actors.
- `export_scene` takes `path`, `sceneId`, `baseRevision` and `format` (`tiled` or `gbdk`). Decode the returned base64 `zip` as a ZIP file. Target constraints and archive contents come from the editor exporters.

## Migrate a blockout or a connected world

- `import_blockout_grid` takes `path`, `sceneId`, `baseRevision` and `grid`. In the scene desk, **Import grid** accepts the grid object. The operation replaces the saved terrain, collision overrides and markers while retaining the scene type. Save any local blockout draft first.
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

- `create_scene_batch` takes `path`, `baseRevision` and a `scenes` array containing up to 100 new definitions. The editor's **Import scenes** accepts an object with that same array. Each scene needs `id`, `name`, `width` and `height`. Supply optional `sceneType`, `blockout` or `grid`, `entrances` and `exits` using the same fields returned by `inspect_scene`. An exit's `destination` contains `sceneId` and `entranceId`. It can reference another scene in the batch or a saved scene. Validation failures save none of the batch. Retry an uncertain save with the exact original request and revision.
- When omitting `world` for `create_scene` or a batch definition, Cartquilt chooses free space with full-size cards and a 24-pixel gap. Positions are integer World layout pixels from each card's top-left corner, independent of canvas zoom. Pass `near` with a scene ID and optional `direction` (`left`, `right`, `up`, `down`) to influence placement. Batch placement also considers existing connections. Explicit `world` coordinates are used as supplied. Use `arrange_world` with `path`, `baseRevision` and optional `sceneIds` to arrange a selection or the entire map. Unselected cards stay fixed.
- `diagnostics` returns platformer `reachability` for the chosen scene and optional `entranceId`. It samples the playtest physics using the effective movement, footprint and collision overrides. Coordinates are zero-based tiles. Markers inside solid terrain are definite failures. A missed surface, marker or exit is uncertain. Exits use the playtest’s swept center-tile trigger, and an exit crossing ends a room sample. Gap estimates include the configured fall-speed cap. Gap and rise entries describe direct transfers and allow for alternate routes.

## Control and inspect the live desktop

- `desktop_session` takes no arguments and reports the project path and revision, desk, selected scene, editing mode, draft state, active playtest, pending proposal and reasons normal edits may be blocked.
- `navigate_desktop` accepts `action: "world"` with optional `sceneId`, or `action: "scene"` with a stable `sceneId` and optional `mode` (`blockout`, `tileLayers` or `sprites`). An optional `path` guards against acting on a different open project. Save or resolve existing drafts before agent navigation.
- `desktop_playtest` takes `action: "start"`, `"status"` or `"stop"` and an optional project `path`. Start uses the current desk or an explicit `sceneId` and optional `entranceId`. The playtest captures the workbench's current scene data and returns to the same desk on stop. The saved-revision `playtest` tool can still run recorded inputs without opening this desktop view.
- `capture_desktop` returns the visible World map or Scene viewport as MCP PNG image content and includes the active project, revision, mode, dirty state and image dimensions in pixels. Pass `path` to require a matching open project. The image includes visible previews and drafts. Close any modal and make the desktop window visible before capture. If the project, scene, revision or viewport changes during capture, the tool asks you to retry.

## Feature parity requirements

GitHub milestone 8 establishes the parity baseline for shipped features. For each subsequent feature, describe the author’s workflow and its MCP equivalent during planning. Keep the workflow inventory, tool descriptions, examples and regression coverage current in the PR that delivers or changes the capability.

- For project edits, exercise both entry points against the same starting project. Compare the resulting saved state, stable references, validation errors and revision handling. Cover retry and conflict behavior when a write can be repeated or race with another writer.
- For inspection, playtest, diagnostics and export, compare observable results from the same inputs and project revision. An existing tool can satisfy a feature when tests demonstrate the new behavior through that tool.
- For proposal-producing features, verify that the matching open desktop project displays the candidate before apply. Dismissal must preserve the saved revision. Acceptance must commit the reviewed change and require fresh review after a conflicting save. Verify that local drafts and undo history survive review.
- For presentation-only changes such as focus styling or native window placement, record the reason in PR review. A new authoring action behind a button, menu or shortcut still requires MCP coverage.

Feature PRs require a link to the updated inventory and parity evidence, or a concrete presentation-only rationale. A follow-up ticket for missing MCP behavior leaves the feature incomplete.

## Install from GitHub

Download the archive for your platform from a [Cartquilt release](https://github.com/cliffom/cartquilt/releases) at v0.5.0 or newer. Each archive includes the editor and the MCP executable. The Codex plugin launches the executable named `cartquilt` from its local `PATH`.

On Apple silicon, move the extracted Cartquilt app to Applications and open it once in Finder. Add the bundled executable to a directory on Codex’s `PATH`. If `~/.local/bin` is on that path, run the following commands. If an older Cartquilt executable already occupies that location, move it aside first.

```sh
mkdir -p "$HOME/.local/bin"
ln -s /Applications/Cartquilt.app/Contents/Helpers/cartquilt "$HOME/.local/bin/cartquilt"
```

On Windows x64, extract the ZIP to a permanent folder and add its `bin` directory to your user `Path`. Restart Codex after changing the path. Start `Cartquilt.exe` from the extracted folder when using live tools.

Register the GitHub marketplace and install the matching plugin in Terminal or PowerShell. This example pins the marketplace to the v0.5.0 release.

```sh
codex plugin marketplace add cliffom/cartquilt --ref v0.5.0
codex plugin add cartquilt@cartquilt
```

Restart Codex and open a new local chat. Use `@cartquilt` for headless project tools. For live tools, open the Cartquilt desktop app from the same release. Ask `@cartquilt` to use the live server and report the current desktop session.

To install from a source checkout, run `go install ./cmd/cartquilt` and put the resulting executable on Codex’s `PATH`. From the checkout, register the local marketplace with `codex plugin marketplace add .` and install `cartquilt@cartquilt`.

## Create a project

In a local Codex chat, ask **“Use @cartquilt to create a project named Threadvale Draft at /absolute/path/to/threadvale-draft.”** The `create_project` tool takes `name` and `path`. Choose a new or existing project folder inside an existing parent directory. The tool returns the saved `cartquilt.json` path, project ID, and revision. Use the returned path in the editor's [Open dialog](../README.md#open-your-own-project).

In a new chat, ask **“Use @cartquilt to open /absolute/path/to/threadvale-draft.”** The read-only `open_project` tool accepts the same project folder or saved JSON path as the editor's **Open** dialog and reports its current saved revision.

## Author a headless blockout

Try **“Use @cartquilt-blockout to lay out Willow Bank as a top-down scene. Put a wall along the north edge, a walkable path through the center, and a player spawn near the west gate. Show me the proposed layout before saving.”** Use the updated local `cartquilt` binary with the bundled skill.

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

The catalog at `.agents/plugins/marketplace.json` points to `./plugins/cartquilt`. The plugin ships its manifest and icon, and its `mcp.json` launches the installed executable in headless and live stdio modes. Bundle skills as the matching workflows ship. [Codex plugin packaging and marketplace reference](https://developers.openai.com/plugins/build/plugins)

Verify these installation paths for the GitHub-backed release:

- **CLI:** register the GitHub marketplace with `codex plugin marketplace add cliffom/cartquilt`, then install its entry with `codex plugin add cartquilt@cartquilt`. Start a fresh chat and invoke `@cartquilt`.
- **Desktop:** from the plugin directory, add the repository marketplace source, choose Cartquilt, and install it. In a new local chat, verify the mention resolves and run the same demonstration. Record the tested client version and actual UI steps at release.

Before publishing, validate the catalog, manifest, relative paths, skill discovery, and MCP startup from the installed package. Test on a clean host for every advertised platform. Cover upgrade from the preceding release, an unavailable service, and a protocol mismatch. Return an actionable diagnostic and preserve the selected project in each failure case.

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
