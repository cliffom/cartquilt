#!/bin/sh
set -eu
if [ "$(uname -s)" != Darwin ]; then
  echo 'Build the Cartquilt macOS app on macOS.' >&2
  exit 1
fi
app=".local/Cartquilt.app"
if [ "$#" -gt 0 ]; then
  if [ "$#" -ne 1 ] || ! printf '%s\n' "$1" | LC_ALL=C grep -Eq '^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)-preview\.[1-9][0-9]*$'; then
    echo 'Expected one preview tag, e.g. v0.1.0-preview.1' >&2
    exit 1
  fi
  version=${1#v}
  version=${version%-preview.*}
  build=${1##*.}
fi
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
export MACOSX_DEPLOYMENT_TARGET=13.0
export CGO_CFLAGS="${CGO_CFLAGS:--O2 -g} -mmacosx-version-min=$MACOSX_DEPLOYMENT_TARGET"
desktop=cmd/cartquilt/desktop
wails_version=$(go -C "$desktop" list -m -f '{{.Version}}' github.com/wailsapp/wails/v3)
go -C "$desktop" run "github.com/wailsapp/wails/v3/cmd/wails3@$wails_version" generate bindings \
  -ts -i -b -noevents -noindex -d ../../../web/src/desktop-bindings
npm run build
go -C "$desktop" build -ldflags "-extldflags=-mmacosx-version-min=$MACOSX_DEPLOYMENT_TARGET" -tags production,release -o "../../../$app/Contents/MacOS/Cartquilt" .
cp cmd/cartquilt/desktop/Info.plist "$app/Contents/"
if [ "$#" -eq 1 ]; then
  plutil -replace CFBundleShortVersionString -string "$version" "$app/Contents/Info.plist"
  plutil -replace CFBundleVersion -string "$build" "$app/Contents/Info.plist"
fi
sips -s format icns web/static/cartquilt-512.png --out "$app/Contents/Resources/Cartquilt.icns" >/dev/null
codesign --force --sign - "$app"
echo "Built $app"
