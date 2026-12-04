# Test the macOS desktop prototype

Build on macOS with Xcode Command Line Tools, Go 1.27.4 and Node.js with npm.

```sh
npm ci
npm run build:desktop
go -C cmd/cartquilt/desktop test -race -tags production,release ./...
codesign --verify --strict .local/Cartquilt.app
```

1. Copy the whole app from `.local/Cartquilt.app` to a folder outside the checkout and double-click it in Finder. The project picker opens without starting a server or asking for a port.
2. Activate **Open Project…** with Return and cancel with Escape. Tab to **New Project…** and press Space. Check that **Project name** appears at the top of the native Save sheet. Type a letter immediately and verify it replaces the entire “Untitled Project” name. Repeat with the folder browser expanded. Cancel with Escape. Each cancellation restores focus to its button. Create a named project in a writable location and check its folder contains a blank `cartquilt.json`. Try a name already used by a regular file. The sheet should retain the name and selected folder, explain the collision, and select the name so you can type its replacement immediately. Confirm the original file is intact. Relaunch, open the project from Recents, then copy its manifest to a file named `manifest` and open that file directly with **Open Project…**. For the following editing checks, open a writable copy of the entire [Threadvale sample](../examples/threadvale) folder.
3. Open **Willow Bank**. Check its art in **Artwork** and its actor in **Sprites**. Resize the window from desktop width to a narrow column and back. At 410 points, the scene offers a wider-window message and a way back to the world map. Widen the window and verify that editing resumes with crisp artwork.
4. In **Blockout**, paint a tile. Try ⌘R, ⌘⇧R, the window close button and ⌘Q. Press Escape or Return on each confirmation. The draft and Undo should still be available. Use ⌘S to save. Reload the scoped scene using the View menu, then quit with ⌘Q. Relaunch the same app and open Threadvale from **Recent projects**. Confirm the terrain in Willow Bank and in the saved manifest.
5. In **Artwork**, choose **Import PNG artwork**. Choose an 8 × 8 PNG as a tilesheet and import it. Confirm its tile appears in the palette after reload. Under **Scene actions**, choose **Export to Tiled**, select a writable destination, and open the ZIP. It should contain `willow-bank.tmj` and the referenced artwork. Repeat with Cancel and verify no file is created.
6. In a disposable project, paint a draft, then remove its scene from the manifest with a second editor. Click **Save blockout**. Under **Detached drafts**, choose **Download**, cancel the native save panel, then download again. Open the JSON and verify the scene ID and painted terrain. The detached draft stays available until you explicitly discard it.
7. Use a writable copy of `examples/forest-path`. Open **Forest Entryway** and choose **Play**. Press a controller button to activate it. Try movement with the D-pad and stick and jump with the primary face button. Disconnect while moving, verify movement stops and keyboard input works, then reconnect and try the controls again. Record the controller model, connection type and macOS version.

The app uses ad-hoc signing for local testing. Keep the browser release and MCP smoke checks in the root module. The macOS PR job builds the bundle and tests its desktop adapter.

## Native scene export pilot

1. Make two writable copies of Reedwater Quay in separate folders. Open each in the packaged app and give Towpath a different saved terrain edit in each copy. Keep the player spawn clear.
2. Open those same copies in the browser editor. From **Scene actions**, export Towpath as Tiled and GBDK in both clients. Save each archive in a folder named for its client, project copy and format.
3. Extract each ZIP into its own empty folder. For each project and format, use `diff -r` on the browser and desktop extraction folders. The directories should match. The two project copies should have different terrain in their Tiled maps and GBDK scene headers.
4. Start another native export and press Escape. The export action should remain available and the destination folder should have no new file. In a disposable copy, remove the saved player spawn and retry the GBDK export. Verify that the UI explains the missing spawn and that the previous ZIP still opens with its original contents.
