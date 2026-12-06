#!/bin/bash
# Run on a disposable macOS release runner after the versioned build and tests.
set -euo pipefail
. scripts/macos-release.sh
tag=${GITHUB_REF_NAME:?Missing release tag}
app=.local/Cartquilt.app
archive=".local/Cartquilt-$tag-macos-arm64.zip"
verify_release_plist "$tag" "$app/Contents/Info.plist"
test "$(lipo -archs "$app/Contents/MacOS/Cartquilt")" = arm64
test "$(lipo -archs "$app/Contents/Helpers/cartquilt")" = arm64

: "${MACOS_CERTIFICATE_P12_BASE64:?Missing signing identity}"
: "${MACOS_CERTIFICATE_PASSWORD:?Missing P12 password}"
: "${APPLE_ID:?Missing Apple Account}"
: "${APPLE_TEAM_ID:?Missing Apple Developer Team ID}"
: "${APPLE_APP_SPECIFIC_PASSWORD:?Missing notarization password}"

umask 077
work=$(mktemp -d "${RUNNER_TEMP:?}/cartquilt-signing.XXXXXX")
keychain="$work/signing.keychain-db"
cleanup() {
  security delete-keychain "$keychain" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

password=$(openssl rand -hex 32)
security create-keychain -p "$password" "$keychain"
security unlock-keychain -p "$password" "$keychain"
printf '%s' "$MACOS_CERTIFICATE_P12_BASE64" | base64 -D > "$work/identity.p12"
security import "$work/identity.p12" -k "$keychain" -P "$MACOS_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" >/dev/null
# codesign uses the user search list to resolve the certificate chain. Keep
# the runner's existing keychains available for Apple's intermediates.
search_list=("$keychain")
while IFS= read -r path; do
  if [[ "$path" != "$keychain" ]]; then search_list+=("$path"); fi
done < <(security list-keychains -d user | sed -E 's/^[[:space:]]*"//; s/"[[:space:]]*$//')
security list-keychains -d user -s "${search_list[@]}"
identity=$(security find-identity -v -p codesigning "$keychain" |
  awk -v team="($APPLE_TEAM_ID)\"" '/"Developer ID Application: / && $NF == team {print $2}')
if ! [[ "$identity" =~ ^[[:xdigit:]]{40}$ ]]; then
  echo 'Expected one valid Developer ID Application identity for APPLE_TEAM_ID in the P12.' >&2
  exit 1
fi

codesign --force --sign "$identity" --options runtime --timestamp "$app/Contents/Helpers/cartquilt"
codesign --force --sign "$identity" --options runtime --timestamp "$app"
codesign --verify --deep --strict "$app"
ditto -c -k --keepParent "$app" "$work/submission.zip"
auth=(--apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" --password "$APPLE_APP_SPECIFIC_PASSWORD")
if ! xcrun notarytool submit "$work/submission.zip" "${auth[@]}" --wait --output-format json > "$work/result.json" ||
   ! jq -e '.status == "Accepted"' "$work/result.json" >/dev/null; then
  cat "$work/result.json" >&2
  if submission=$(jq -er '.id // empty' "$work/result.json"); then
    xcrun notarytool log "$submission" "${auth[@]}" >&2
  fi
  exit 1
fi

xcrun stapler staple "$app"
verify() {
  verify_release_plist "$tag" "$1/Contents/Info.plist"
  codesign --verify --deep --strict "$1"
  codesign --verify --strict "$1/Contents/Helpers/cartquilt"
  xcrun stapler validate "$1"
  spctl --assess --type execute --verbose=2 "$1"
}
verify "$app"
ditto -c -k --keepParent "$app" "$archive"
ditto -x -k "$archive" "$work/download"
verify "$work/download/Cartquilt.app"
node tests/packaged-mcp.mjs "$work/download/Cartquilt.app/Contents/Helpers/cartquilt" "$work"
