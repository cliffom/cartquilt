# Cartquilt editor guide

## Run the standalone executable

Run `cartquilt` (`cartquilt.exe` on Windows) from any directory and open the loopback URL it prints. To start with Threadvale, give `-starter` a new folder inside an existing writable directory. Cartquilt copies the project and its artwork there and opens it. On later runs, use `-project` to reopen the saved copy.

```sh
./cartquilt -starter "$HOME/Threadvale"
# After stopping Cartquilt with Ctrl+C
./cartquilt -project "$HOME/Threadvale/cartquilt.json"
```

## Build from source

Install Go 1.27.4 or later and the [supported Node.js LTS version](development.md#nodejs-version) with npm. Start Cartquilt from the repository root.

```sh
npm ci
npm run build:release
./cartquilt
```

The release build compiles the frontend and embeds it in the executable at the repository root. You can copy that one file to another location on the same OS and architecture. The browser and executable handle the entire editing session.

Open [Cartquilt on your computer](http://127.0.0.1:4173). Choose **Open Project…**, then enter the path to the included `examples/threadvale` folder or its `project.json`. On macOS, **Browse** opens the system folder picker. Choose **New Project…** on the start screen to start an empty world. **Browse** in that form picks the parent folder and suggests a path based on the project name. New projects store their manifest in `cartquilt.json`. You can use an existing folder containing artwork, notes, or another tool’s `project.json`. Existing Cartquilt projects continue to open and save in their original `project.json`.

On macOS, choose **File → New Project…** (⌘N) or **Open Project…** (⌘O) to open the corresponding native sheet. **File → Open Recent** lists previously opened projects. In the browser, **Switch project** opens a dialog over the current workspace. Choose a recent project to open it directly, or choose **Open Project…** and confirm the folder or manifest. **Cancel** or **Escape** returns to the current workspace. **Create and switch** commits the new folder before opening it. Once creation succeeds, **Stay in current project** can cancel the switch while the new project loads. Resolve any unsaved changes before switching. Choose a target under a scene name in the switch dialog to return to its draft. Matching scene names include their IDs. Choose **Map position** to return to World and review or save a retained card position. An asterisk marks each unsaved tab. After a partial save, the header identifies what was saved and what is still pending. A move with **Include terrain** saves Artwork and Terrain together. **Recent projects** remembers saved projects in the same browser, including after a service restart. Bookmarks such as `/projects/threadvale/` open the project during the server session that registered it. After a restart, select the project from Recents or enter its path again. Keep referenced PNGs beside the project manifest and give the plugin the same path to work on the saved project.

You can start the service with a specific saved file.

```sh
npm run build
go run ./cmd/cartquilt -project examples/threadvale/project.json
```

## Build the macOS desktop prototype

For Apple silicon, download the signed and notarized ZIP and follow the Finder instructions on the release page. [Latest Apple silicon release](https://github.com/cliffom/cartquilt/releases/latest) · [Release and test procedure](macos-preview.md)

On a Mac with Xcode Command Line Tools, Go 1.27.4 and the Node dependencies installed, run `npm run build:desktop` from the repository root. Open `.local/Cartquilt.app` in Finder. You can copy the whole app elsewhere and run it without Node, Go, a terminal or a separate asset folder.

Choose **New Project…**, name your project, choose its location, and click **Create**. Cartquilt opens the empty world in the same window. **Open Project…** accepts a project folder or its JSON manifest. On your next launch, choose the project by name under **Recent projects**.

To try the [Threadvale sample](../examples/threadvale), download and extract the repository’s source ZIP from the release page or use a local checkout. Copy the entire `examples/threadvale` folder to a writable location and choose that copy with **Open Project…**. The sample includes Willow Bank and its artwork. [Native smoke test](macos-prototype.md)

## Arrange and connect scenes

1. Choose **New scene**, enter a name and its dimensions in tiles, then save.
2. Drag a scene card or choose **Move on map** from its context menu to set its world coordinates, then save. Drag the map background or middle-drag over a card to pan. Use the zoom buttons to adjust the view.
3. Select the destination scene and choose **Add entrance** in the Inspector. Select the source scene and choose **Add exit** to set its trigger rectangle and destination entrance. In top-down and platformer Play, crossing into that trigger takes you to the linked entrance. Arrival facing and velocity overrides are optional. Choose a named connection in the Inspector to edit its source trigger.
4. Double-click a card or choose **Open scene**. **World map** returns to the same camera and selected scene.

To make both ends together, choose **Connect rooms** in the source room’s Exits section. If you first use **Create destination scene**, that room is saved separately. **Room saved · link pending** offers **Resume** in its inspector. Cancel keeps the new room and discards the pending link. After reopening, start again from the source room.

Choose both tiles with the grids, arrow keys or coordinates. Name the exit and entrance and optionally choose **Create return route**. Use separate tiles for departures and arrivals. Choose **Preview connection**, check both directions and **Apply connection** to save. **Edit endpoints** returns to placement. After a conflict choose **Review latest** and preview again. If a response is lost, **Retry save** checks the same endpoints.

To remove a connection, open its entrance or exit in the Inspector and choose **Remove**. Use **Delete scene** to remove the selected scene. Relink or remove incoming exits before removing an entrance or scene they reference.

**World settings** lets you choose the starting room and entrance for **Play World**, tune shared movement and cameras, and define presets for new rooms. Use **Scene gameplay settings** to assign a room its own profile, camera bounds, region or floor. Walk speed is shown in pixels and tiles per second. For a platformer jump, edit the height and time to apex or switch to **Advanced jump physics** for gravity and launch speed.

Open **Traversal checks** in **World overview** for lists of **Unreachable scenes** and **Blocked entrances**. Select the **Starting scene** row or use a **Show scene** arrow to reveal a room on the map. Choose **Edit entrance** to open a blocked entrance. **World view** filters the map and controls thumbnail size and connection labels for the current workspace.

## Find a room

With nine or more scenes, type in **Find scenes** above the World list or open the current scene title and start typing. For example, `pump 32` finds Pump House 32. Search matches words in any order across names and IDs. If two rooms share a name, use the ID beside it to tell them apart. Up and Down move focus. Enter opens the first match or focused result. Escape cancels the search and returns focus.

In World, click a result or press Space on it to reveal its card. Double-click to open. While typing, results include rooms outside your region and floor. Choosing one shows that room alongside the filtered cards until you change the selection or filters. When zoomed out, focus a card to see its full name.

## Block out and dress a room

1. Choose **Blockout**, select a terrain type, and drag across the grid. Choose **Save blockout** to write the geometry.
2. Choose **Artwork** and **Add artwork layer**. Choose a swatch under **Tiles** and paint on the grid. Select a layer by name to change the painting target. For a long stack, scroll inside **Layers**. Drag a layer by its grip and pause near either edge to scroll. For keyboard reordering, open that row’s **Actions** and Tab to **Raise layer** or **Lower layer**. Escape closes the menu. Hiding, locking or reordering a different layer keeps the painting target.
3. Choose **Eyedropper** to sample the active layer or the top visible tile. Use **Eraser** to remove tiles from the active layer. With **Move**, drag a selection rectangle, then drag inside it to move the tiles. Painted cells on that layer block an overlapping drop unless they are part of the selection. To keep a 16×16 stamp editable with the Terrain brush, move all four cells together and drop the stamp with its top-left cell at even X and Y coordinates. Choose **Save artwork**.
4. Choose **Sprites**, select **Courier**, and click empty canvas to add an instance. Keep clicking to add copies, then choose **Save sprites** once for the group. Drag a sprite to move it even while Place is active, or use **Marquee** to drag a group. Shift + arrows moves the selection by a tile. Use **Eraser** or the shared selection commands to remove, cut, copy, or paste sprites. The tab marks these edits as unsaved until you choose **Save sprites**, and Undo and Redo work on the draft like they do in Blockout. Choose a row in **Actors** to select that instance and leave Place. **Project sprites** keeps the asset for your next placement.

After a direct agent sprite edit, open **Agent change** beside the project save state. Check the room, actor IDs, before and after positions and footprints. Expand the revision numbers to see the full receipt. **Compare change** selects an earlier entry when several are available. **Revert this change** saves a new inverse of a supported batch. It preserves unrelated edits. Open **Reverted change** to inspect or reverse that result. Local Undo still follows your own gestures. Close or Escape leaves the file alone. [Receipt limits](authoring-workflows.md#reverse-a-saved-sprite-change)

Use **X (px)** or **Y (px)** to set the top-left corner of a selected actor. The number beside the coordinates identifies its position in draw order, including when several actors share a name and location. For a group, use **Offset X** or **Offset Y** to shift all selected images together. Negative offsets move left or up. Arrow keys step by one pixel. An asterisk marks unfinished input. Press Enter or leave the field to apply a valid adjustment, including when switching modes or using browser history. Escape restores the previous value. Each applied field takes one Undo step. **Save sprites** writes the final positions and placements together. For footprint changes or removal through the saved actor dialog, select one saved actor and choose **Actor properties…** after saving sprite edits, or use **Cell info**.

In the desktop app, choose a saved actor in **Sprites** or enclose a group with **Marquee**. Choose **Share selection** in **Actors**. Check the IDs and pixel bounds before asking Live to suggest a move. Save new or edited sprites first. Blockout and Artwork drafts can stay open. Choose **Stop sharing** to revoke the reference. Selecting again or leaving Sprites also ends sharing.

The inspector shows the suggested group offset in pixels. Choose **Dismiss** or press Escape on a review action to keep your selection unchanged. **Stage in sprite draft** makes one undoable adjustment. Choose **Save sprites** to write it. [Live actor example](authoring-workflows.md#share-actors-with-live)

Hover or keyboard-focus **Undo** and **Redo** to see the next action and its target. The scene has one history across all three tabs. For example, **Undo paint · Artwork · Floor** reverses the stroke on Floor even while Sprites is open. **Undo move · Artwork + Blockout** restores the tiles and terrain together. **Undo placement preview · Sprites** cancels the staged sprite without consuming a previous edit.

When you open a room from World or the Scene title picker, you return to its last tab, zoom, camera position and valid selection. The first visit starts in **Blockout**. In **Artwork**, the layer list returns to the selected layer. If it was removed, check the new target in the footer before painting. Renaming the room preserves your place. Reloading or switching projects starts a new session. A direct link to a tab or an exit opens that target.

**Blockout** opens with terrain alone. **Artwork** shows terrain and artwork. **Sprites** shows terrain, artwork, and actors. Use **View** in the canvas footer to change references for the active tab. Each tab remembers its visibility settings, including **View → Collision overlay** in playable scenes.

### Read collision at a tile

Open **Cell info** and hover a tile or move the canvas cursor with the arrow keys. In a playable room, turn on **View → Collision overlay** for the result beside the view controls. Coordinates count tiles from (0, 0) at the upper left. Move into Cell info to read the last tile. To inspect a particular tile while crossing others, choose **Cell info** from its Blockout context menu.

A square marks a blocker, a ring marks **Force open**, a cross marks **Force blocked**, and a top bar catches a platformer descending through its top edge. A player can jump up through the bar. Clearing an override restores the terrain and, in Top Down 2D, any blocking actor footprint. Play checks every tile touched by the player footprint, so an open tile can still be too narrow for the player.

**Terrain** in Cell info comes from Blockout. Artwork terrain brushes choose matching visual tiles. A wall can remain visible in Play even when an override opens it. Hiding the overlay changes only the view.

### Place the player and markers

When **Play scene** or **Play World** needs a start, choose **Place player spawn**. Use **Move player spawn** if the existing marker is blocked. Click an open tile or move with the arrow keys and press Enter. A blocked tile leaves placement active and identifies the obstacle below the canvas. Escape cancels and returns to the original Play button. A valid tile creates one Blockout edit and focuses **Play scene**. Press Enter to try it, Undo to revert it, or **Save blockout** to keep it.

Use **Details → Scene type** to choose how the room plays. The type saves when selected and leaves any other drafts pending. Use the pencils next to the scene name and size to rename or resize the room. In **Blockout**, use **Markers and guides** to place player spawns, checkpoints, and rectangular guides. **Add at selection** defaults to a **Named section** covering a multi-tile selection or a **Player spawn** on a single tile. You can change the type in the dialog. Without a selection, choose **Add marker or guide**, then click a tile on the scene grid or drag across tiles for a guide. Empty tiles work too. With the keyboard, use arrows to pick a tile, Shift + arrows to extend the area, and Enter to confirm. To reposition an existing item, open it from the list or **Cell info**, choose **Move marker on grid** or **Redraw guide on grid**, then choose **Apply changes**. These changes use the same Undo and **Save blockout** controls as terrain edits.

### Navigate command groups

From the selected editing tab, press Tab three times to reach the canvas. Shift+Tab retraces the path through history and editing tools. In a toolbar, use Left and Right to explore the commands, Home or End to jump to an edge and Space or Enter to act. Focus an unavailable tool to see what it needs. In **Selection options** use Up and Down, then Escape to return. World commands, Scene commands and zoom use the same horizontal navigation. On macOS, use Option+Tab if WebKit skips buttons.

### Scene selection shortcuts

**Select / move (V)** and **Marquee (M)** are the first two tools in every mode. In Artwork, **Select / move** is the Move tool for tiles. Drag inside a selection to move it or use Shift + arrows to move by one tile. Escape cancels the current gesture. On the canvas, Delete or Backspace clears the eligible selection. Use Ctrl or ⌘ with C, X, D or V to copy, cut, duplicate or paste.

| Mode | Select / move (V) | Marquee (M) |
| --- | --- | --- |
| Blockout | Pick or drag a painted cell. Click empty space to clear. | Enclose painted cells. Gaps stay empty. |
| Artwork | The Artwork Move tool snaps a drag to the grid and includes both endpoint tiles. | Enclose whole tiles on the active layer. The rectangle can include empty cells for a bounded fill. |
| Sprites | Pick or drag an actor. Shift-click to toggle group membership. | Enclose entire sprite images. Shift adds to the group. |

With the canvas focused, use arrows and Enter to select. For a marquee or an Artwork rectangle, press Enter at each corner. **G** remains a compatibility shortcut for **Move** in Sprites. In Blockout and Artwork, **G** chooses **Contiguous fill**. Press **V** for movement in all three modes.

### Painting and filling

The **Eyedropper (I)** beside Terrain picks a brush from a painted cell. The canvas toolbar offers freehand painting, rectangles, contiguous fill, and fill inside the current selection. With **Brush** or **Eraser** set to **Freehand** in Blockout or Artwork, click a tile, then hold Shift and move the pointer to preview a line. Click to paint or erase the line, or release Shift to dismiss the preview. Each Shift-click continues from the last endpoint and can be undone in one step. With the keyboard, use the arrow keys and Shift+Enter. Open **Terrain help** beside the Terrain heading for the selected terrain’s behavior in Play. Choose **Eraser** before choosing an area tool to clear cells. With an imported **Terrain brush** active in Artwork, choose **Rectangle (R)** to paint or erase connected terrain in one edit. Drag the rectangle, or use arrows and Enter to mark each corner. Use **Contiguous fill (G)** to fill the connected terrain or empty region under the cursor. Use **Marquee** to limit it to a selection, or choose **Fill selection** to fill all eligible cells inside the rectangle. The preview includes matching changes to surrounding terrain. In Artwork, **Sheet pattern** retains tile positions from the source PNG. A layer’s actions menu can lock reference artwork, which remains available for sampling.

**View → Tile grid** toggles the grid. Press **H** to pan and **H** again to return to the previous tool. **Scene actions → Resize room** previews an anchored change in dimensions and identifies objects that would be clipped.

The Canvas uses 8×8-pixel tiles. Use the zoom buttons or **Fit scene** to adjust the view. Arrow keys select a cell and Enter applies the current tool. A completed paint or erase stroke, artwork move, layer action, or sprite placement is one Undo step. Blockout and artwork drafts stay in the current tab when switching desks, and failed saves preserve them. When another writer changes the same layer, the workbench shows the saved and draft versions for comparison.

If another writer changes the same artwork or blockout, open **Review artwork conflict** or **Review blockout conflict** in the inspector. Use **Saved** and **Draft** to compare the version at the failed save with your current work. You can isolate an artwork layer, including one hidden by other layers. **Download draft** saves a JSON recovery copy for inspection. It does not replace the project or bundle its images. **Defer** or Escape returns to your open draft. A later Save checks the revision again.

In Blockout, the comparison refreshes the saved room and checks both versions against the original terrain. The outlined cells differ on both sides. Tab to a row to locate that cell and use Space or the arrow keys to choose **Saved** or **Draft**. The row also shows the original terrain. **Save resolution** commits all choices and preserves matching and independent paints. If anyone saves again, inspect the refreshed values and repeat your choices. **Undo** returns to the most recent saved terrain before the resolution. Save again to persist Undo or Redo.

If a connection drops during **Save resolution**, use **Download draft** to keep your choices, then **Defer** and **Save blockout** to check the saved revision. Even after Undo, the draft stays guarded until that check. A pending request that has yet to arrive can no longer commit after the check succeeds. Use **Review blockout conflict** again if there is still a conflict. When the check confirms the request never committed, you can review the remaining draft normally. After Undo of one or more strokes, the draft preview offers the earlier saved values only for disputed cells you undid after choosing **Draft**. Independent edits stay separate. When the editor cannot tell whether Undo would repaint a changed cell, comparison stays read-only. **Download draft** includes the working copy and interrupted choices.

Only terrain paints with up to 128 disputed cells qualify. When the comparison explains a structural conflict, use **Download draft** before reopening the latest project and reapplying your intended edits. Artwork and combined moves remain available for comparison and recovery.

### Review an agent proposal

In Live, a proposed Blockout or Terrain edit appears on the Scene canvas. A proposed connection appears on the World map. The **Agent proposal** panel identifies the target. **Compare** shows the saved version at the same camera. Choose it again to return to the proposal. In Artwork you can also check the covering layers. Return to the proposed layer before accepting.

In development builds after v0.13.0, the panel counts changed cells. Expand **changed areas** to browse their locations and choose **Locate** to view one. **Inspect** records the changes visible on the proposal canvas and jumps to the next location. Continue until the panel reports zero still to inspect. Keep the final changed area visible for approval. A fully visible edit is ready immediately after the desktop acknowledges it. Blockout scope includes cells whose movement changes with the scene profile. Entrance and exit markers stay hidden in both Blockout review views and return when review closes. Terrain review hides actor and Blockout references in both views and restores your visibility settings when review closes.

**Accept** saves only the displayed proposal. In development builds after v0.13.0, you can keep tile paint unsaved on one existing Artwork layer while accepting a Blockout terrain change elsewhere in the same room. Finish the stroke before review. If you started in Artwork, acceptance returns you there with the draft and its Undo history. Export uses the saved room. Choose **Save artwork** separately when ready to include the paint. The editor checks the Artwork draft and history while preparing the preview. If you edit, use Undo or Redo, or change the tile catalog during review, dismiss the proposal and request a fresh preview. Approval pauses if the change would discard Undo or Redo steps, or if new paint uses a changed, missing or unverifiable tile. If the connection drops during approval, wait while Cartquilt checks whether the write has finished.

Once the write finishes, three failed reads open **Reload the saved project**. Check that the project is accessible. Choose **Retry reload** to read it again without repeating the approval. If you have a private draft, **Download draft** lets you keep a separate copy while the project is unavailable. If the download takes time, you can still choose **Retry reload** or press Escape. Editing resumes after a successful reload.

Overlapping cells, changes to the layer stack, linked Terrain stamps, collision overrides, actor footprints and other unresolved edits still block this shortcut. If you change your draft during review, choose **Dismiss** and request a fresh preview. Resolve any conflict before retrying. Escape in the review controls also dismisses. **Save** and Ctrl/⌘+S never approve a proposal. The header and tab indicators continue to describe your own drafts.

For agent-assisted authoring, use `cartquilt -mcp` headlessly or open the desktop app and use `cartquilt -mcp -live`. A project created in the live session opens in the workbench, where you can edit it and review proposals. [Plugin setup, examples and tool inventory](codex-plugin.md)

### Play a scene

Choose **Play** from the Scene header to start at the authored player spawn with your current blockout and artwork drafts. If the scene has named entrances, open **Play from entrance** (the arrow beside Play) and choose a name to launch there. If an edit blocks that entrance, return to the editor to adjust or undo it. Opening **Play** starts a fresh session at the authored spawn.

Open the included `examples/forest-path` project to try the platformer. Move with the D-pad, Left and Right, or the A and D keys. Jump with the on-screen **A** button or Space. **Start** and the header playback button pause or resume. **Restart** returns to the starting point you chose for this session, and the **Close playtest** (×) button returns to the desk where you started.

Open the chevron next to the scene title and choose **Blockout only** to hide backdrops, painted tiles, and actor sprites. Choose **Artwork** to restore the normal view. The player and connection cues stay visible, and the same view carries through restarts, replays, and connected rooms until you close Play.

With a controller that the browser recognizes as a standard gamepad, use the D-pad or left stick to move in either playtest mode. The bottom face button maps to **A** by default. A gamepad identified as an 8BitDo SN30 Pro uses its printed A and B labels. The matching on-screen controls respond as you play.

Choose the **Record** dot to start a timed run at the same starting point and the **Stop recording** square to keep it. The circular **Replay** arrow starts at the recorded spawn or entrance, repeats those inputs, and stops at the recorded duration. Hover or focus an icon to see its label. The timer measures simulation time, and connected routes also show the time at arrival. To compare an artwork change, return to the editor, paint, then open Play again and choose **Replay**. If the live spawn is missing or blocked, the dialog still offers **Replay** for a run recorded from an entrance. The last recording stays available while you work in the same Scene desk.

Live play shows **Ready · 0.00 s** until you first move or use a bound gameplay action. The clock keeps running after you release the controls, freezes on pause, and resets on restart. The FPS counter beside it shows the average animation frame rate over the last half-second in World and Scene Play. It shows a dash while play is suspended. At the end of a replay, choose **Replay again** or **Play live**. Use the circled **?** between **Select** and **Start** to see the current scene’s keyboard shortcuts and suspend play. Escape closes the shortcuts and returns focus to **?**. A second Escape returns to the editor.

### Import artwork

In **Tiles** or **Project sprites**, choose **Imports → Import**. An empty sprite library shows **Import** directly. If the menu is unavailable, both pickers show **Import** and **Manage imports** in their headers.

Use **PNG tilesheet** for 8×8 cells, **Single sprite PNG** for a single image, **GBC Atlas pack** for a PNG and its matching v1 `.atlas.json`, or **Tiled tileset** for a TSJ or TSX and the referenced PNG. The form keeps validation errors beside the files for correction. After a successful import, the count appears briefly above the canvas footer and clears when you resume editing. Choose a tile or sprite to use it. Importing leaves your scene drafts and active brush in place.

**Imports → Manage imports** lists the scenes using each pack and confirms deletion of an unused pack in the dialog. To replace a supported sheet, choose it under **Sheet pattern → Source sheet**, then choose **Update from PNG**. Review the changed cells and affected scenes before applying the update.

Cartquilt preserves atlas animation metadata for future workflows. Existing loose PNGs in `assets/tiles/` and `assets/sprites/` also appear in the pickers.

### Export rooms from World

Open **Export World to Tiled** on the World toolbar. Every saved scene starts checked, including rooms outside the current map filters. Above eight scenes, choose **Clear all** to start a smaller set. Search by name or ID, press Enter to focus the first result and Space to toggle it. For example, type `pump 32` to find Pump House 32. Duplicate names show their IDs.

**All matches** selects or clears only the filtered rooms. Changing the search keeps earlier checks. The selected count includes hidden choices. Choose **Export Tiled archive** to download the [saved maps and connection manifest](authoring-workflows.md#tiled-world-archive). Escape or **Cancel** returns to World without exporting. Working edits stay in the editor.

### Export a scene to Tiled

When **Play uses draft** appears, Play includes working edits in this scene or a connected destination. Staged sprite previews stay outside the simulation. Open **Export scene** to see which unsaved targets in the current scene will be omitted. Choose **Export to Tiled** to download the saved version. The ZIP contains the last saved artwork, actors, blockout, connections, and referenced images. Extract it and open the `.tmj` file with its adjacent tileset and images. Turn on **Blockout** and **Connections** in Tiled to inspect their geometry and IDs. Saved collision overrides appear in **Blockout** as `collision-override` rectangles with an `open` or `blocked` value in `cartquiltKind`.

### Inspect a scrolling GBC viewport

Open `examples/reedwater-quay` and enter **Towpath**. Turn on **View → GBC viewport**, then drag the frame’s top handle with mouse or touch. You can also drag the frame border with a mouse. Focus the handle and press the arrow keys to move one pixel, or hold Shift to move one tile. The **GBC** button beside **View** shows the estimated peak per scanline against the 10-object limit. It opens camera sliders and sprite counts even with the frame hidden. The estimate includes actor bounds regardless of reference visibility. A warning triangle flags either an over-limit line or more than 40 objects in view. Move Camera X to 96 px to see the dockhands exceed the scanline budget. Activate **Peak objects per scanline** to mark the first peak and outline the contributors. Choose **Dockhand 1** (ID `dockhand-1`) under **Select in Sprites**. Change **Y (px)** to 104 and press Enter. The estimate falls to **10 / 10 · At limit** before saving. Undo restores the previous position and count. Open GBC again to restore a prior actor selection before making a different selection. Restoring selection leaves edits intact.

### Export a playable GBDK blockout

From **Scene actions**, choose **Export to GBDK blockout**. The ZIP contains a standalone C runtime and the last saved scene’s tile and collision grids. It supports one top-down scene up to 32 × 32 tiles with a clear player spawn. The runtime draws placeholder terrain and uses the saved collision rules, including actor footprints and overrides.

Extract the ZIP, then build it with [GBDK-2020](https://gbdk.org/docs/api/docs_toolchain.html).

```sh
lcc -Wm-yC -o scene.gbc main.c
```

Run `scene.gbc` in a Game Boy Color emulator and move with the D-pad. The camera follows the player. The browser playtest remains the place to review current drafts, artwork, connected scenes, and replay.
