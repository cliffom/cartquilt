# ![Cartquilt](docs/assets/cartquilt-hero.png)

[![Pull request checks](https://github.com/cliffom/cartquilt/actions/workflows/pr-checks.yml/badge.svg?event=pull_request)](https://github.com/cliffom/cartquilt/actions/workflows/pr-checks.yml)

Cartquilt is a local-first Game Boy Color world and scene editor for developers, creators, and coding agents. The Canvas workbench runs in your browser and saves projects through a local Go service.

The [Windows x64 preview guide](docs/windows-preview.md) covers the desktop download, SHA-256 verification and WebView2 setup.

## Get started

### Run the standalone executable

Run `cartquilt` (`cartquilt.exe` on Windows) from any directory and open the loopback URL it prints. To start with Threadvale, give `-starter` a new folder inside an existing writable directory. Cartquilt copies the project and its artwork there and opens it. On later runs, use `-project` to reopen the saved copy.

```sh
./cartquilt -starter "$HOME/Threadvale"
# After stopping Cartquilt with Ctrl+C
./cartquilt -project "$HOME/Threadvale/cartquilt.json"
```

### Build from source

Install Go 1.27.4 or later and Node.js 20.19+ on the Node 20 line, or Node.js 22.12+ with npm. Start Cartquilt from the repository root.

```sh
npm ci
npm run build:release
./cartquilt
```

The release build compiles the frontend and embeds it in the executable at the repository root. You can copy that one file to another location on the same OS and architecture. The browser and executable handle the entire editing session.

Open [Cartquilt on your computer](http://127.0.0.1:4173). Choose **Open Project…**, then enter the path to the included `examples/threadvale` folder or its `project.json`. On macOS, **Browse** opens the system folder picker. Choose **New Project…** on the start screen to start an empty world. **Browse** in that form picks the parent folder and suggests a path based on the project name. New projects store their manifest in `cartquilt.json`. You can use an existing folder containing artwork, notes, or another tool’s `project.json`. Existing Cartquilt projects continue to open and save in their original `project.json`.

On macOS, choose **File → New Project…** (⌘N) or **Open Project…** (⌘O) to open the corresponding native sheet. **File → Open Recent** lists previously opened projects. In the browser, **Switch project** opens a dialog over the current workspace. Choose a recent project to open it directly, or choose **Open Project…** and confirm the folder or manifest. **Cancel** or **Escape** returns to the current workspace. **Create and switch** commits the new folder before opening it. Once creation succeeds, **Stay in current project** can cancel the switch while the new project loads. Resolve any unsaved changes before switching. **Recent projects** remembers saved projects in the same browser, including after a service restart. Bookmarks such as `/projects/threadvale/` open the project during the server session that registered it. After a restart, select the project from Recents or enter its path again. Keep referenced PNGs beside the project manifest and give the plugin the same path to work on the saved project.

You can start the service with a specific saved file.

```sh
npm run build
go run ./cmd/cartquilt -project examples/threadvale/project.json
```

### Build the macOS desktop prototype

For Apple silicon, download the signed and notarized ZIP and follow the Finder instructions on the release page. [Latest Apple silicon release](https://github.com/cliffom/cartquilt/releases/latest) · [Release and test procedure](docs/macos-preview.md)

On a Mac with Xcode Command Line Tools, Go 1.27.4 and the Node dependencies installed, run `npm run build:desktop` from the repository root. Open `.local/Cartquilt.app` in Finder. You can copy the whole app elsewhere and run it without Node, Go, a terminal or a separate asset folder.

Choose **New Project…**, name your project, choose its location, and click **Create**. Cartquilt opens the empty world in the same window. **Open Project…** accepts a project folder or its JSON manifest. On your next launch, choose the project by name under **Recent projects**.

To try the [Threadvale sample](examples/threadvale), download and extract the repository’s source ZIP from the release page or use a local checkout. Copy the entire `examples/threadvale` folder to a writable location and choose that copy with **Open Project…**. The sample includes Willow Bank and its artwork. [Native smoke test](docs/macos-prototype.md)

## Arrange and connect scenes

1. Choose **New scene**, enter a name and its dimensions in tiles, then save.
2. Drag a scene card or choose **Move on map** from its context menu to set its world coordinates, then save. Drag the map background or middle-drag over a card to pan. Use the zoom buttons to adjust the view.
3. Select the destination scene and choose **Add entrance** in the Inspector. Select the source scene and choose **Add exit** to set its trigger rectangle and destination entrance. In top-down and platformer Play, crossing into that trigger takes you to the linked entrance. Arrival facing and velocity overrides are optional. Choose a named connection in the Inspector to edit its source trigger.
4. Double-click a card or choose **Open scene**. **World map** returns to the same camera and selected scene.

To remove a connection, open its entrance or exit in the Inspector and choose **Remove**. Use **Delete scene** to remove the selected scene. Relink or remove incoming exits before removing an entrance or scene they reference.

**World settings** lets you choose the starting room and entrance for **Play World**, tune shared movement and cameras, and define presets for new rooms. Use **Scene gameplay settings** to assign a room its own profile, camera bounds, region or floor. Walk speed is shown in pixels and tiles per second. For a platformer jump, edit the height and time to apex or switch to **Advanced jump physics** for gravity and launch speed.

Open **Traversal checks** to find unreachable rooms and blocked entrances. Select a finding to inspect its room or entrance. **World view** filters the map and controls thumbnail size and connection labels for the current workspace.

## Block out and dress a room

1. Choose **Blockout**, select a terrain type, and drag across the grid. Choose **Save blockout** to write the geometry.
2. Choose **Artwork** and **Add artwork layer**. Select a **Project tile** and paint it on the grid. Add a second layer for decoration. **Raise layer**, **Lower layer**, **Show layer**, **Hide layer**, and **Delete layer** act on the selected layer, including saved hidden layers.
3. Choose **Eyedropper** to sample the active layer or the top visible tile. Use **Eraser** to remove tiles from the active layer. With **Move**, drag a selection rectangle, then drag inside it to move the tiles. Painted cells on that layer block an overlapping drop unless they are part of the selection. Choose **Save artwork**.
4. Choose **Sprites**, select **Courier**, and click the canvas to preview its position. Choose **Save placement** to add the actor. Open an existing actor from the Actors list or the selected tile’s **Cell info**. Drag or nudge it in the actor editor, or enter exact pixel coordinates.

**Blockout** opens with terrain alone. **Artwork** shows terrain and artwork. **Sprites** shows terrain, artwork, and actors. Use **View** in the canvas footer to change references for the active tab. Each tab remembers its visibility settings, including **View → Collision overlay** in playable scenes.

Use **Scene actions → Scene type** to choose how the room plays. **Save scene settings** writes the type from any tab. In **Blockout**, use **Markers and guides** to place player spawns, checkpoints, and rectangular guides. **Add at selection** defaults to a **Named section** covering a multi-tile selection or a **Player spawn** on a single tile. You can change the type in the dialog. Without a selection, choose **Add marker or guide**, then click a tile on the scene grid or drag across tiles for a guide. Empty tiles work too. With the keyboard, use arrows to pick a tile, Shift + arrows to extend the area, and Enter to confirm. To reposition an existing item, open it from the list or **Cell info**, choose **Move marker on grid** or **Redraw guide on grid**, then choose **Apply changes**. These changes use the same Undo and **Save blockout** controls as terrain edits.

In Blockout, **Select (V)** picks or drags one painted terrain cell. Clicking an empty cell clears the selection. **Marquee (M)** selects the painted cells fully enclosed by a dashed rectangle. The **Eyedropper (I)** beside Terrain picks a brush from a painted cell. In Artwork, **Move (V)** selects a rectangle. Drag inside to move it, or use the selection commands to copy cells between rooms. The canvas toolbar offers freehand painting, rectangles, contiguous fill, and fill inside the current selection. With **Brush** or **Eraser** set to **Freehand** in Blockout or Artwork, click a tile, then hold Shift and move the pointer to preview a line. Click to paint or erase the line, or release Shift to dismiss the preview. Each Shift-click continues from the last endpoint and can be undone in one step. With the keyboard, use the arrow keys and Shift+Enter. Open **Terrain help** beside the Terrain heading for the selected terrain’s behavior in Play. Choose **Eraser** before choosing an area tool to clear cells. In Artwork, **Sheet pattern** retains tile positions from the source PNG. A layer’s actions menu can lock reference artwork, which remains available for sampling.

**View → Tile grid** toggles the grid. Press **H** to pan and **H** again to return to the previous tool. **Scene actions → Resize room** previews an anchored change in dimensions and identifies objects that would be clipped.

The Canvas uses 8×8-pixel tiles. Use the zoom buttons or **Fit scene** to adjust the view. Arrow keys select a cell and Enter applies the current tool. A completed paint or erase stroke, artwork move, layer action, or sprite placement is one Undo step. Blockout and artwork drafts stay in the current tab when switching desks, and failed saves preserve them. When another writer changes the same layer, the workbench shows the saved and draft versions for comparison.

For agent-assisted authoring, use `cartquilt -mcp` headlessly or open the desktop app and use `cartquilt -mcp -live`. A project created in the live session opens in the workbench, where you can edit it and review proposals. [Plugin setup, examples and tool inventory](docs/codex-plugin.md)

### Play a scene

Choose **Play** from the Scene header to start at the authored player spawn with your current blockout and artwork drafts. If the scene has named entrances, open **Play from entrance** (the arrow beside Play) and choose a name to launch there. If an edit blocks that entrance, return to the editor to adjust or undo it. Opening **Play** starts a fresh session at the authored spawn.

Open the included `examples/forest-path` project to try the platformer. Move with the D-pad, Left and Right, or the A and D keys. Jump with the on-screen **A** button or Space. **Start** and the header playback button pause or resume. **Restart** returns to the starting point you chose for this session, and the **Close playtest** (×) button returns to the desk where you started.

With a controller that the browser recognizes as a standard gamepad, use the D-pad or left stick to move in either playtest mode. The bottom face button maps to **A** by default. A gamepad identified as an 8BitDo SN30 Pro uses its printed A and B labels. The matching on-screen controls respond as you play.

Choose the **Record** dot to start a timed run at the same starting point and the **Stop recording** square to keep it. The circular **Replay** arrow starts at the recorded spawn or entrance, repeats those inputs, and stops at the recorded duration. Hover or focus an icon to see its label. The timer measures simulation time, and connected routes also show the time at arrival. To compare an artwork change, return to the editor, paint, then open Play again and choose **Replay**. If the live spawn is missing or blocked, the dialog still offers **Replay** for a run recorded from an entrance. The last recording stays available while you work in the same Scene desk.

Live play shows **Ready · 0.00 s** until you first move or use a bound gameplay action. The clock keeps running after you release the controls, freezes on pause, and resets on restart. The FPS counter beside it shows the average animation frame rate over the last half-second in World and Scene Play. It shows a dash while play is suspended. At the end of a replay, choose **Replay again** or **Play live**. Use the circled **?** between **Select** and **Start** to see the current scene’s keyboard shortcuts and suspend play. Escape closes the shortcuts and returns focus to **?**. A second Escape returns to the editor.

### Import artwork

In the Scene desk, choose **Import PNG artwork**. Use **PNG tilesheet** for 8×8 cells, **PNG sprite** for a single image, or **GBC Atlas pack** for a PNG and its matching v1 `.atlas.json`. The form reports validation errors and imported assets become available in the tile and sprite pickers. Cartquilt preserves atlas animation metadata for future workflows. Existing loose PNGs in `assets/tiles/` and `assets/sprites/` also appear in the pickers.

### Export a scene to Tiled

Choose **Export scene to Tiled** in the Scene desk. The ZIP contains the last saved artwork, actors, blockout, connections, and referenced images. Extract it and open the `.tmj` file with its adjacent tileset and images. Turn on **Blockout** and **Connections** in Tiled to inspect their geometry and IDs. Saved collision overrides appear in **Blockout** as `collision-override` rectangles with an `open` or `blocked` value in `cartquiltKind`.

### Inspect a scrolling GBC viewport

Open `examples/reedwater-quay` and enter **Towpath**. Turn on **View → GBC viewport**, then drag the frame’s top handle with mouse or touch. You can also drag the frame border with a mouse. Focus the handle and press the arrow keys to move one pixel, or hold Shift to move one tile. The chevron beside **View** opens **GBC diagnostics**, including camera sliders and sprite counts for the current camera position, even with the frame hidden. Move Camera X to 96 px to see the dockhands exceed the scanline budget. Activate **Peak objects per scanline** to mark the first peak and outline the contributors. Move Dockhand 1 to Y 104 px through the **Actors** list. The estimate falls to **10 / 10 · At limit**, and Undo restores the previous position and count.

### Export a playable GBDK blockout

From **Scene actions**, choose **Export to GBDK blockout**. The ZIP contains a standalone C runtime and the last saved scene’s tile and collision grids. It supports one top-down scene up to 32 × 32 tiles with a clear player spawn. The runtime draws placeholder terrain and uses the saved collision rules, including actor footprints and overrides.

Extract the ZIP, then build it with [GBDK-2020](https://gbdk.org/docs/api/docs_toolchain.html).

```sh
lcc -Wm-yC -o scene.gbc main.c
```

Run `scene.gbc` in a Game Boy Color emulator and move with the D-pad. The camera follows the player. The browser playtest remains the place to review current drafts, artwork, connected scenes, and replay.

## Development and roadmap

For native macOS development, run `npm run dev:desktop` from the repository root. It opens a development app with its own **Recent projects**, serves the frontend through Vite on loopback port 5174, and watches the desktop and shared Go code with Air. Go edits rebuild the app and return you to the launcher. A failed rebuild closes the app. Correcting the error relaunches it automatically. Save scene edits before a page reload or rebuild because drafts and undo history live in memory. Press Ctrl+C in the terminal to stop the app and both watchers.

For browser development, run `npm run dev` from the repository root and open [the Vite editor](http://127.0.0.1:5173). It starts Air and Vite in the same terminal. Press Ctrl+C to stop both. The first run downloads the pinned Air version and may fetch its Go toolchain.

Both development modes use React Fast Refresh. Editing a label or JSX layout in a component-only module preserves compatible component state, including an open scene draft. Changing a component’s hook order can remount it. Changes to the HTML entry, or to a module whose update reaches the entry without a refresh boundary, can reload the page. Save in-memory edits before those changes. CSS updates apply in place.

### Tests

Keep project validation and persistence tests with their Go packages. Use TypeScript tests for decoder, workspace, and undo behavior. Use Playwright for workflows that need the browser and service together.

- `npm run check` builds the editor and runs formatting, linting, Go tests, and TypeScript tests. Run `npm run test:go` or `npm run test:ts` for a narrower pass. The TypeScript suite uses Go to capture an actual HTTP response for the shared contract tests.
- Run `npx playwright install chromium webkit` once, then `npm run test:e2e` for browser flows. The suite starts Cartquilt on an available loopback port and uses disposable project folders. Pull request checks run `npm run check` and the browser suite. CI runs the browser suite with four workers and allows tests in the same file to run in parallel. Failed tests save traces under `.local/playwright-results/` locally. In GitHub Actions, download the `playwright-failures-attempt-<n>` artifact within seven days and open a trace with `npx playwright show-trace path/to/trace.zip`.

Air rebuilds and restarts Go on source changes behind the same Vite address. A successful Go rebuild leaves the page open. Reopen a project from **Recent projects** if refreshing after a rebuild invalidates its session URL.

Pass `npm run dev -- -project examples/threadvale/project.json` to start with the sample. Set `CARTQUILT_SERVICE_PORT` when running `npm run dev` to use an existing Go service with its own lifecycle.

Use `npm start` for a single-server setup. It builds the frontend into `web/dist/` and serves it from Go alongside the project API.

The Go executable lives in [cmd/cartquilt](cmd/cartquilt/). [internal/project](internal/project/) owns the project format, validation, and file operations. The [HTTP editor](internal/editor/) and [MCP server](internal/mcpserver/) share that package.

From the repository root, run `npm run format` to apply gofmt to Go code and Biome to TypeScript and JavaScript source, tests, and tooling. Use `npm run format:check` for a read-only formatting check.

Run `npm run lint` for Go vet, Biome’s recommended lint rules, and strict TypeScript checking. Before handing off a change, run `npm run check` to verify formatting, lint, and tests together.

Run `npm test` to build the TypeScript client and check the Go service, the project data exchanged with the browser, and scene undo/redo. The [engineering guide](AGENTS.md) describes how the service, scene documents, and workspace share responsibility.

See the [product vision](docs/VISION.md), [architecture](docs/ARCHITECTURE.md), [UX specification](docs/design/UX.md), [design guidelines](docs/DESIGN-GUIDELINES.md), [roadmap](docs/ROADMAP.md), [plugin delivery plan](docs/codex-plugin.md), and [decision log](docs/decisions/README.md).

### Fixture preview

With `npm run dev` running, open the [Vite fixture preview](http://127.0.0.1:5173/fixture.html) to exercise the in-memory workbench prototype. The preview makes no project writes. The Go-served production build contains the real-project editor.
