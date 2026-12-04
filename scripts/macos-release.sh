# Shared by the tagged macOS build, signing, and publication steps.
read_release_tag() {
  local tag=${1-} number='(0|[1-9][0-9]*)' LC_ALL=C
  local pattern="^v${number}[.]${number}[.]${number}(-preview[.][1-9][0-9]*)?$"
  if [[ $# != 1 || ! $tag =~ $pattern ]]; then
    echo 'Expected a final or preview tag, e.g. v0.1.0 or v0.1.0-preview.4.' >&2
    return 1
  fi

  release_version=${tag#v}
  release_version=${release_version%-preview.*}
  if [[ $tag == *-preview.* ]]; then
    release_build=${tag##*.}
  else
    local plist=cmd/cartquilt/desktop/Info.plist
    if [[ $(plutil -extract CFBundleShortVersionString raw "$plist") != "$release_version" ]]; then
      echo "Final tag $tag must match the version in $plist." >&2
      return 1
    fi
    release_build=$(plutil -extract CFBundleVersion raw "$plist")
    if [[ ! $release_build =~ ^[1-9][0-9]*$ ]]; then
      echo "Expected a positive build number in $plist." >&2
      return 1
    fi
  fi
}

verify_release_plist() {
  local tag=$1 plist=$2
  read_release_tag "$tag" || return 1
  if [[ $(plutil -extract CartquiltReleaseTag raw "$plist") != "$tag" ||
        $(plutil -extract CFBundleShortVersionString raw "$plist") != "$release_version" ||
        $(plutil -extract CFBundleVersion raw "$plist") != "$release_build" ]]; then
    echo "Expected $plist to identify $tag (version $release_version, build $release_build)." >&2
    return 1
  fi
}
