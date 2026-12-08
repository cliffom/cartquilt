# Windows x64 desktop preview

Cartquilt runs on Windows 11 x64 and uses the installed Microsoft Edge WebView2 Evergreen Runtime. If the runtime is missing, Cartquilt displays an installation message and exits. Install or repair the [Evergreen x64 runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and launch again.

## Install and test

1. Download the Windows x64 ZIP and its matching .sha256 file from the same GitHub release. For a PR candidate, download the **windows-x64** Actions artifact and extract its outer ZIP first.
2. In PowerShell, run the commands below in the download directory. Substitute the actual ZIP filename. Continue when the two SHA-256 values match.
3. Use **Extract All** on the verified ZIP and double-click **Cartquilt.exe** in Explorer. The preview is unsigned. Windows may identify an unknown publisher or display SmartScreen. Record the exact message. If local policy blocks launch, report that result and leave the policy in place.
4. Download the matching source ZIP from GitHub and extract it to a writable directory. In Cartquilt, press Ctrl+O and select the extracted examples/threadvale folder. Repeat using its project.json file. In Willow Bank, paint a tile in Blockout and press Ctrl+S. Quit with Alt+F4, relaunch from Explorer, and verify the tile through **File → Open Recent**.
5. Export Willow Bank as Tiled and GBDK ZIPs and inspect the scene data and assets. Import a small PNG. Press Ctrl+N and select a nonempty folder. Check the retry prompt, then use **New folder** to make an empty folder with spaces and Unicode in its name and choose **Select Folder**. Verify the World opens with that name and the folder contains the new manifest. Cancel a file dialog and check keyboard focus.
6. With unsaved edits, try Alt+F4, the close button, Ctrl+R and F5. Choose **Keep editing**, verify focus and edits, then discard and check that the action happens once. Repeat with a detached draft and a pending save. Export the detached draft and inspect its JSON.
7. Record the tag or PR commit, download URL, SHA-256, Windows build (winver), WebView2 version (Installed apps), prompts, and results in [the acceptance issue](https://github.com/cliffom/cartquilt/issues/118). Copy the published-tag results to the roadmap.

```powershell
$zip = 'Cartquilt-<tag>-windows-x64.zip'
(Get-FileHash $zip -Algorithm SHA256).Hash
Get-Content "$zip.sha256"
```

## Build from source

From the repository root on Windows x64, install the Go and Node versions used by CI, then run the following in PowerShell 7.4 or later. The script regenerates Wails bindings, builds the frontend, embeds the icon, manifest and version resource, and writes the ZIP and digest under .local.

```powershell
npm ci
./scripts/build-windows.ps1 v0.3.0-preview.1
```

Headless Codex users can install the [Windows plugin](codex-plugin.md#install-from-github) on its own. For live editing, open the matching desktop app. Both platform jobs use the same release tag. The publisher downloads the macOS and Windows archives, compares the bytes downloaded from the draft release with the verified build artifacts, and publishes after both comparisons pass.

For an installed copy of an updater-enabled build, choose **Help → Check for Updates…**. [Desktop update procedure](desktop-updates.md)
