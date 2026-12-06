#!/bin/bash
# Run from the source tag with the two verified desktop artifacts in .local.
set -euo pipefail
. scripts/macos-release.sh
read_release_tag "${GITHUB_REF_NAME:?Missing release tag}"
source_commit=$(git rev-parse HEAD)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Identical inputs produce identical refs, including when retrying publication.
GIT_AUTHOR_DATE=$(git show -s --format=%cI HEAD)
export GIT_AUTHOR_DATE
export GIT_COMMITTER_DATE="$GIT_AUTHOR_DATE"
refs=()
for platform in macos-arm64 windows-x64; do
  ref="plugin-$GITHUB_REF_NAME-$platform"
  stage="$work/$platform"
  python3 scripts/package-plugin.py "$GITHUB_REF_NAME" "$platform" .local "$stage"
  git -C "$stage" init --quiet
  git -C "$stage" add --force .agents plugins
  git -C "$stage" -c user.name=Cartquilt -c user.email=release@users.noreply.github.com \
    commit --no-gpg-sign --quiet -m "Package $ref from $source_commit"
  git fetch --quiet "$stage" HEAD
  refs+=("$(git rev-parse FETCH_HEAD):refs/tags/$ref")
done
# A conflicting tag rejects the pair. Never move a released marketplace.
git push --atomic origin "${refs[@]}"
