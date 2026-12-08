# Release Cartquilt for Apple silicon

## Configure the release environments

In each of the `macos-release` and `windows-release` environments, choose **Selected branches and tags**. Add a deployment rule with ref type **Tag** and pattern `v[0-9]*.[0-9]*.[0-9]*`. The rule covers finals such as `v0.1.0` and previews such as `v12.10.3-preview.4`. Tagged desktop builds record a deployment for each platform, and pull request checks run outside the release environments. [Repository environments](https://github.com/cliffom/cartquilt/settings/environments)

Environment rules use Ruby glob syntax. Each `[0-9]` requires a digit, but each `*` can also match letters or punctuation. For example, the environment rule also matches `v1.2.3-rc.1`. The release workflow filters and build script enforce the two supported tag formats. Limit creation of matching tags to release maintainers with a tag ruleset. [GitHub environment pattern syntax](https://docs.github.com/en/rest/deployments/branch-policies#create-a-deployment-branch-policy) · [Release workflow](../.github/workflows/publish.yml) · [Tag rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository)

Add these five entries under **Environment secrets** in `macos-release`. The workflow uses an Apple Developer Program team and a Developer ID Application signing identity whose private key can be exported.

| Secret | Where to get the value |
| --- | --- |
| `MACOS_CERTIFICATE_P12_BASE64` | Use an existing **Developer ID Application** identity, or have the team Account Holder [create one](https://developer.apple.com/help/account/certificates/create-developer-id-certificates). On the Mac with the private key, export the identity and key together as a password-protected `.p12` from Xcode or Keychain Access → My Certificates. Encode the exported file with the command below. [Export a signing identity](https://developer.apple.com/documentation/xcode/sharing-your-teams-signing-certificates) |
| `MACOS_CERTIFICATE_PASSWORD` | The password you choose when exporting that `.p12`. |
| `APPLE_ID` | The sign-in email of the Apple Account authorized to submit software for this developer team. [Developer account](https://developer.apple.com/account/) |
| `APPLE_TEAM_ID` | The ten-character Team ID in **Membership details** for the team that issued the certificate. [Apple Developer membership](https://developer.apple.com/account/#/membership) |
| `APPLE_APP_SPECIFIC_PASSWORD` | Sign in with the same Apple Account at **account.apple.com → Sign-In and Security → App-Specific Passwords**, generate one for Cartquilt notarization, and copy it when shown. The account needs two-factor authentication. [Apple instructions](https://support.apple.com/en-us/102654) |

On the exporting Mac, copy the value for `MACOS_CERTIFICATE_P12_BASE64` to the clipboard:

```sh
base64 -i Cartquilt.p12 | pbcopy
```

GitHub supplies the workflow token used to publish the release. The signing step generates a temporary keychain password on the runner.

## Publish a tag

Configure the [desktop update signing key](desktop-updates.md#configure-release-signing) before tagging an updater-enabled release.

Choose the reviewed commit on `main`. The release tag determines the bundle identity and GitHub release type.

| Tag | macOS version | macOS build | GitHub release |
| --- | --- | --- | --- |
| `v0.1.0-preview.4` | `0.1.0` | `4`, from the preview suffix | Prerelease, excluded from Latest |
| `v0.6.3` | `0.6.3` | `14`, from the checked-in app plist | Full release, eligible for Latest |

For a final release, set the short version in the app plist to the version in the tag and choose a build number higher than the distributed previews. If another preview ships before the final, check the build number again. Run `bash tests/macos-release.sh` on a Mac to build and check both release types. [App plist](../cmd/cartquilt/desktop/Info.plist)

For the next final release, set the version and build in the app plist, commit that change, and check out the reviewed commit on `main`. The commands below read its short version and publish the corresponding tag.

```sh
version=$(plutil -extract CFBundleShortVersionString raw cmd/cartquilt/desktop/Info.plist)
git tag -a "v$version" -m "Cartquilt $version" && git push origin "refs/tags/v$version"
```

For a preview, use the next `vMAJOR.MINOR.PATCH-preview.N` tag when creating and pushing the tag. Each tagged build embeds its exact tag. The workflow tests the desktop adapter on Apple silicon, verifies the tag and bundle versions, signs the embedded Cartquilt CLI and its enclosing app with hardened runtime and a secure timestamp, and submits the ZIP to Apple. After acceptance, it staples the ticket and checks the signature, ticket, and Gatekeeper assessment on both the app and an extracted copy of the download. The extracted macOS and Windows archives are both exercised as stdio MCP servers. GitHub stages each verified CLI in a versioned plugin marketplace and exercises a clean GitHub install on both platforms. After headless creation and live desktop inspection pass, GitHub publishes the verified macOS ZIP alongside the Windows x64 ZIP and its checksum, plus signed update metadata covering both archives. A failed job can be rerun for the same tag after correcting credentials. Use a new tag for a changed commit. [Release workflow](../.github/workflows/publish.yml)

For both final and preview releases, GitHub appends a generated changelog after the installation and testing instructions. It lists merged pull requests and links to the full comparison against the previous release selected by GitHub.

## Test the download on a second Mac

Use a second Apple silicon Mac with normal Gatekeeper settings, no checkout and no development tools. Record the Mac model, chip and exact macOS version from **About This Mac**.

1. Visit the tagged GitHub release in a browser. Download the named arm64 ZIP from **Assets** and copy its direct download link for the roadmap.
2. In Finder, double-click the ZIP if the browser hasn't expanded it. Drag **Cartquilt** to **Applications** and double-click it there. Confirm the standard downloaded-app prompt if shown. If launch requires a security override, record the message and mark launch as failed.
3. Download and extract the release’s source ZIP, then choose **Open Project…** and select its extracted examples/threadvale folder. Open **Willow Bank → Blockout**, paint one identifiable tile, note its location, and press ⌘S.
4. Quit with ⌘Q, relaunch Cartquilt from Applications, open Threadvale from **Recent projects**, and confirm that the same tile is still painted in Willow Bank.
5. Update the [roadmap evidence row](ROADMAP.md#apple-silicon-preview-distribution) with the tag, direct ZIP link, Mac model and chip, macOS version, Finder launch result and saved-edit result. Record the failing step and observed message if either check fails.
