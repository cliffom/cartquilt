#!/bin/bash
set -euo pipefail
. scripts/macos-release.sh
read_release_tag "${GITHUB_REF_NAME:?Missing release tag}"
asset="Cartquilt-$GITHUB_REF_NAME-macos-arm64.zip"
windows_zip="Cartquilt-$GITHUB_REF_NAME-windows-x64.zip"
assets_dir=${RELEASE_ASSETS_DIR:-.local}
files=("$assets_dir/$asset" "$assets_dir/$windows_zip" "$assets_dir/$windows_zip.sha256" "$assets_dir/Cartquilt-update.json")
for file in "${files[@]}"; do test -s "$file"; done
expected=$(awk '{print $1}' "$assets_dir/$windows_zip.sha256")
actual=$(shasum -a 256 "$assets_dir/$windows_zip" | cut -d' ' -f1)
[[ $expected == "$actual" ]] || { echo 'Windows archive checksum mismatch' >&2; exit 1; }
cat > "$RUNNER_TEMP/release.md" <<EOF_NOTES
Download **$asset** for an Apple silicon Mac (arm64). The app is Developer ID signed, notarized and stapled.

1. Download the ZIP in your browser and double-click it in Finder if needed to extract Cartquilt.
2. Drag Cartquilt to Applications, double-click it in Finder and confirm Open if prompted.
3. Download and extract the release’s source ZIP, then choose **Open Project…** and select its extracted examples/threadvale folder. Open **Willow Bank**, paint a tile in **Blockout**, and save with ⌘S.
4. Quit with ⌘Q, relaunch from Finder, and open Threadvale from **Recent projects**. Check that Willow Bank still contains the edit.

For headless Codex use, install the plugin on its own. Run the marketplace command for your platform, then install Cartquilt:

- macOS arm64: \`codex plugin marketplace add $GITHUB_REPOSITORY --ref plugin-$GITHUB_REF_NAME-macos-arm64\`
- Windows x64: \`codex plugin marketplace add $GITHUB_REPOSITORY --ref plugin-$GITHUB_REF_NAME-windows-x64\`
- Both platforms: \`codex plugin add cartquilt@cartquilt\`

In a new local chat, ask Cartquilt to create or reopen a project. For live use, open the matching desktop app first and ask the same plugin to report the visible project. [Plugin setup and examples](https://github.com/$GITHUB_REPOSITORY/blob/$GITHUB_REF_NAME/docs/codex-plugin.md#install-from-github).

[Record the second-Mac result](https://github.com/$GITHUB_REPOSITORY/blob/$GITHUB_REF_NAME/docs/macos-preview.md#test-the-download-on-a-second-mac).

On Windows 11 x64, download **$windows_zip** and **$windows_zip.sha256**. Verify the ZIP with Get-FileHash, extract it, and launch Cartquilt.exe from Explorer. This unsigned build uses the Microsoft Edge WebView2 Evergreen Runtime. [Windows setup and acceptance steps](https://github.com/$GITHUB_REPOSITORY/blob/$GITHUB_REF_NAME/docs/windows-preview.md).
EOF_NOTES

# Upload only to a draft. A retry can replace an interrupted draft upload.
# A published release can only be verified, never overwritten.
draft=$(gh release view "$GITHUB_REF_NAME" --json isDraft --jq .isDraft) || {
  args=("$GITHUB_REF_NAME" --draft --verify-tag --title "Cartquilt $GITHUB_REF_NAME"
    --notes-file "$RUNNER_TEMP/release.md" --generate-notes)
  if [[ $GITHUB_REF_NAME == *-preview.* ]]; then args+=(--prerelease --latest=false); fi
  gh release create "${args[@]}"
  draft=true
}
if [[ $draft == true ]]; then
  gh release upload "$GITHUB_REF_NAME" "${files[@]}" --clobber
fi
download=$(mktemp -d)
trap 'rm -rf "$download"' EXIT
gh release download "$GITHUB_REF_NAME" --dir "$download"
shopt -s nullglob dotglob
downloaded=("$download"/*)
[[ ${#downloaded[@]} == ${#files[@]} ]] || { echo "Unexpected release asset count" >&2; exit 1; }
for file in "${files[@]}"; do cmp "$file" "$download/${file##*/}"; done
if [[ $draft == true ]]; then
  args=(--draft=false)
  if [[ $GITHUB_REF_NAME == *-preview.* ]]; then args+=(--latest=false); fi
  gh release edit "$GITHUB_REF_NAME" "${args[@]}"
fi
