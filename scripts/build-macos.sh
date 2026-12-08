#!/bin/bash
set -eu
if [ "$(uname -s)" != Darwin ]; then
  echo 'Build the Cartquilt macOS app on macOS.' >&2
  exit 1
fi
app=".local/Cartquilt.app"
tags=production,release
if [ "$#" -eq 1 ] && [ "$1" = --dev ]; then
  app=".local/air-desktop/Cartquilt.app"
  tags=dev
  shift
elif [ "$#" -gt 0 ]; then
  . scripts/macos-release.sh
  read_release_tag "$@"
fi
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
export MACOSX_DEPLOYMENT_TARGET=13.0
export CGO_CFLAGS="${CGO_CFLAGS:--O2 -g} -mmacosx-version-min=$MACOSX_DEPLOYMENT_TARGET"
desktop=cmd/cartquilt/desktop
node scripts/desktop-bindings.mjs
if [ "$tags" != dev ]; then
  npm run build
fi
link_flags="-mmacosx-version-min=$MACOSX_DEPLOYMENT_TARGET"
# Go adds -lobjc for both our native dialogs and Wails. Older linkers accept
# the duplicate silently and may not recognize the diagnostic flag.
if xcrun ld -no_warn_duplicate_libraries -v >/dev/null 2>&1; then
  link_flags="$link_flags -Wl,-no_warn_duplicate_libraries"
fi
version_flag=""
update_flags=""
if [ "$#" -eq 1 ]; then
  version_flag="-X cartquilt/internal/mcpserver.version=${1#v}"
  update_flags="-X main.updateVersion=${1#v}"
  if [[ -n ${CARTQUILT_UPDATE_PUBLIC_KEY:-} ]]; then
    [[ $CARTQUILT_UPDATE_PUBLIC_KEY =~ ^[A-Za-z0-9+/]{43}=$ ]] || { echo 'Invalid update public key' >&2; exit 1; }
    update_flags="$update_flags -X main.updatePublicKey=$CARTQUILT_UPDATE_PUBLIC_KEY"
  fi
fi
go -C "$desktop" build -ldflags "$version_flag $update_flags -extldflags '$link_flags'" -tags "$tags" -o "../../../$app/Contents/MacOS/Cartquilt" .
if [ "$tags" != dev ]; then
  helper="$app/Contents/Helpers/cartquilt"
  mkdir -p "${helper%/*}"
  go build -trimpath -tags release -ldflags "$version_flag" -o "$helper" ./cmd/cartquilt
  codesign --force --sign - "$helper"
fi
cp cmd/cartquilt/desktop/Info.plist "$app/Contents/"
if [ "$tags" = dev ]; then
  plutil -replace CFBundleIdentifier -string io.github.cliffom.cartquilt.dev "$app/Contents/Info.plist"
elif [ "$#" -eq 1 ]; then
  plutil -insert CartquiltReleaseTag -string "$1" "$app/Contents/Info.plist"
  plutil -replace CFBundleShortVersionString -string "$release_version" "$app/Contents/Info.plist"
  plutil -replace CFBundleVersion -string "$release_build" "$app/Contents/Info.plist"
fi
sips -s format icns web/branding/cartquilt-512.png --out "$app/Contents/Resources/Cartquilt.icns" >/dev/null
codesign --force --sign - "$app"
echo "Built $app"
