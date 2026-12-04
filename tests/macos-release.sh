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
#!/bin/sh
printf '%s\n' "$@" > "$RUNNER_TEMP/gh-args"
MOCK
chmod +x "$work/gh"
app=.local/Cartquilt.app
plist=$app/Contents/Info.plist
for tag in "$preview" "$final"; do
  npm run build:desktop -- "$tag"
  plutil -lint "$plist"
  codesign --verify --strict "$app"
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

  RUNNER_TEMP="$work" GITHUB_REF_NAME="$tag" GITHUB_REPOSITORY=cliffom/cartquilt \
    PATH="$work:$PATH" bash scripts/publish-macos-release.sh
  expected=(release create "$tag" ".local/Cartquilt-$tag-macos-arm64.zip" --verify-tag
    --title "Cartquilt $tag for Apple silicon" --notes-file "$work/release.md" --generate-notes)
  if [[ $tag == "$preview" ]]; then expected+=(--prerelease --latest=false); fi
  diff -u <(printf '%s\n' "${expected[@]}") "$work/gh-args"
  grep -Fq "Cartquilt-$tag-macos-arm64.zip" "$work/release.md"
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
