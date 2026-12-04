#!/bin/bash
set -euo pipefail
. scripts/macos-release.sh
read_release_tag "${GITHUB_REF_NAME:?Missing release tag}"
asset="Cartquilt-$GITHUB_REF_NAME-macos-arm64.zip"
cat > "$RUNNER_TEMP/release.md" <<EOF_NOTES
Download **$asset** for an Apple silicon Mac (arm64). The desktop tests, signature, stapled ticket and Gatekeeper assessment passed on macOS $(sw_vers -productVersion).

1. Download the ZIP in your browser and double-click it in Finder if needed to extract Cartquilt.
2. Drag Cartquilt to Applications, double-click it in Finder and confirm Open if prompted.
3. Download and extract the release’s source ZIP, then choose **Open Project…** and select its extracted examples/threadvale folder. Open **Willow Bank**, paint a tile in **Blockout**, and save with ⌘S.
4. Quit with ⌘Q, relaunch from Finder, and open Threadvale from **Recent projects**. Check that Willow Bank still contains the edit.

[Record the second-Mac result](https://github.com/$GITHUB_REPOSITORY/blob/$GITHUB_REF_NAME/docs/macos-preview.md#test-the-download-on-a-second-mac).
EOF_NOTES
args=("$GITHUB_REF_NAME" ".local/$asset" --verify-tag
  --title "Cartquilt $GITHUB_REF_NAME for Apple silicon" --notes-file "$RUNNER_TEMP/release.md" --generate-notes)
if [[ $GITHUB_REF_NAME == *-preview.* ]]; then
  args+=(--prerelease --latest=false)
fi
gh release create "${args[@]}"
