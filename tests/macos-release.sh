#!/bin/bash
# Exercise the tagged builds and release commands without a publishing identity.
set -euo pipefail
. scripts/macos-release.sh

expect_failure() {
  if "$@"; then
    echo "Expected failure: $*" >&2
    exit 1
  fi
}

source_plist=cmd/cartquilt/desktop/Info.plist
version=$(plutil -extract CFBundleShortVersionString raw "$source_plist")
build=$(plutil -extract CFBundleVersion raw "$source_plist")
final=v$version
preview=v1.2.3-preview.4
# The 0.1.0 release follows the distributed preview build 4.
if [[ $final == v0.1.0 ]]; then test "$build" -gt 4; fi
for invalid in v1.2 v01.2.3 v1.2.3-rc.1 v1.2.3-preview.0 v1.2.3-preview.01 v1.2.3+build $'v1.2.3-preview.4\n'; do
  expect_failure read_release_tag "$invalid"
done
expect_failure read_release_tag "$final" extra
expect_failure read_release_tag "v1$version" # Valid syntax, different final version.

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cat > "$work/gh" <<'MOCK'
#!/bin/bash
set -eu
remote=$RUNNER_TEMP/mock
case "$2" in
  view) cat "$remote/state";;
  create) mkdir "$remote"; printf true > "$remote/state"; printf '%s\n' "$@" > "$remote/create";;
  upload)
    test "$(cat "$remote/state")" = true
    shift 3
    for file in "$@"; do
      if [[ $file != --clobber ]]; then cp "$file" "$remote/"; fi
    done
    ;;
  download)
    cp "$remote"/*.zip* "$remote/Cartquilt-update.json" "$5/"
    if [[ -f $RUNNER_TEMP/corrupt ]]; then
      echo 'corrupt' >> "$5/$UPDATE_CORRUPT_ASSET"
    fi
    ;;
  edit) test "$4" = --draft=false; printf false > "$remote/state";;
  *) exit 1;;
esac
MOCK
chmod +x "$work/gh"
export CARTQUILT_UPDATE_SIGNING_SEED
CARTQUILT_UPDATE_SIGNING_SEED=$(openssl rand -base64 32)
export CARTQUILT_UPDATE_PUBLIC_KEY
CARTQUILT_UPDATE_PUBLIC_KEY=$(go -C cmd/cartquilt/desktop run ./cmd/update-metadata public-key)
app=.local/Cartquilt.app
plist=$app/Contents/Info.plist
for tag in "$preview" "$final"; do
  npm run build:desktop -- "$tag"
  plutil -lint "$plist"
  codesign --verify --deep --strict "$app"
  node tests/packaged-mcp.mjs "$app/Contents/Helpers/cartquilt" "$work"
  expected_version=$version
  expected_build=$build
  if [[ $tag == "$preview" ]]; then
    expected_version=1.2.3
    expected_build=4
  fi
  test "$(plutil -extract CFBundleShortVersionString raw "$plist")" = "$expected_version"
  test "$(plutil -extract CFBundleVersion raw "$plist")" = "$expected_build"
  test "$(plutil -extract CartquiltReleaseTag raw "$plist")" = "$tag"
  verify_release_plist "$tag" "$plist"

  assets="$work/assets"
  mkdir -p "$assets"
  rm -rf "$work/mock"
  win="Cartquilt-$tag-windows-x64.zip"
  echo windows > "$assets/$win"
  (cd "$assets" && shasum -a 256 "$win" > "$win.sha256")
  echo macos > "$assets/Cartquilt-$tag-macos-arm64.zip"
  go -C cmd/cartquilt/desktop run ./cmd/update-metadata "$tag" "$assets"
  publish() {
    RELEASE_ASSETS_DIR="$assets" RUNNER_TEMP="$work" GITHUB_REF_NAME="$tag" GITHUB_REPOSITORY=cliffom/cartquilt \
      PATH="$work:$PATH" bash scripts/publish-desktop-release.sh
  }
  touch "$work/corrupt"
  UPDATE_CORRUPT_ASSET="Cartquilt-$tag-macos-arm64.zip" expect_failure publish
  test "$(cat "$work/mock/state")" = true
  UPDATE_CORRUPT_ASSET=Cartquilt-update.json expect_failure publish
  test "$(cat "$work/mock/state")" = true
  rm "$work/corrupt"
  touch "$work/mock/stale.zip"
  expect_failure publish
  test "$(cat "$work/mock/state")" = true
  rm "$work/mock/stale.zip"
  publish
  test "$(cat "$work/mock/state")" = false
  publish
  if [[ $tag == "$preview" ]]; then grep -Fxq -- --prerelease "$work/mock/create"; fi
  grep -Fq "$win" "$work/release.md"
  grep -Fq "plugin-$tag-macos-arm64" "$work/release.md"
  grep -Fq "plugin-$tag-windows-x64" "$work/release.md"
  echo damaged >> "$assets/$win"
  expect_failure publish
done

# Even when the numeric versions coincide, a preview is a different artifact.
same_build_preview="$final-preview.$build"
expect_failure verify_release_plist "$same_build_preview" "$plist"
cp "$plist" "$work/Info.plist"
plutil -replace CFBundleVersion -string 0 "$work/Info.plist"
expect_failure verify_release_plist "$final" "$work/Info.plist"

if env -i PATH="$PATH" GITHUB_REF_NAME="$same_build_preview" bash scripts/notarize-macos-release.sh > "$work/signing.log" 2>&1; then
  echo 'Signing accepted the final bundle for a preview tag.' >&2
  exit 1
fi
grep -Fq "Expected $plist to identify $same_build_preview" "$work/signing.log"
