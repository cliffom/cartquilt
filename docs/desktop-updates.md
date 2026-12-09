# Desktop updates

On Apple silicon, choose **Cartquilt → Check for Updates…**. On Windows x64, choose **Help → Check for Updates…**. The updater checks the latest stable GitHub release and shows the version and release notes. Choose **Download Update** to stage the signed archive. You can keep editing during the download or cancel it. **Restart & Apply** goes through the editor’s existing draft and pending-save confirmation. Choose **Keep Editing** to leave the update staged until you retry or close the update window.

Install Cartquilt in a writable location. On macOS move the app out of the ZIP or disk image and into Applications. On Windows extract the entire ZIP and keep the `bin` folder beside `Cartquilt.exe`. If an update fails because Windows is using the bundled CLI, close the CLI before retrying. Keep saved project folders separate from the macOS application bundle.

The updater is part of the Desktop application’s distribution. The browser editor and the Codex marketplace have their own installation paths. [Cartquilt releases](https://github.com/cliffom/cartquilt/releases) · [Codex plugin installation](codex-plugin.md#install-from-github)

## Configure release signing

1. Generate a dedicated 32-byte Ed25519 seed and store a secure offline backup. The example uses OpenSSL to generate the seed and the repository command to derive the public key. Keep the seed out of command history, logs, and Git.

   ```sh
   CARTQUILT_UPDATE_SIGNING_SEED="$(openssl rand -base64 32)"
   export CARTQUILT_UPDATE_SIGNING_SEED
   go -C cmd/cartquilt/desktop run ./cmd/update-metadata public-key
   ```

2. Set the repository Actions variable `CARTQUILT_UPDATE_PUBLIC_KEY` to the command’s output. The tagged builds embed this trust root on both platforms.
3. Create the GitHub Actions environment `desktop-update-signing`. Restrict it to release tags using the same tag protection as the macOS signing environment. Set the environment secret `CARTQUILT_UPDATE_SIGNING_SEED` to the base64 seed. Clear the local shell variable after setup. [Tag protection instructions](macos-preview.md#configure-the-release-environment)

Keep the same key for compatible releases. If the seed is lost or compromised, rotate both values and direct users to install a fresh release manually so their app trusts the replacement key. The first updater-enabled release also requires a manual installation.

## Publish a release

Follow the [tag procedure](macos-preview.md#publish-a-tag). After macOS signing and notarization and the Windows checks, the workflow signs `Cartquilt-update.json` before it publishes plugin tags. It binds the release tag and both platform archive names to their SHA-256 digests and includes the Ed25519 signatures that Wails checks against the downloaded bytes. The signer checks that the seed matches the same public key used in the builds. Publication compares each draft asset with the verified local file before making the release public. Preview releases are published as GitHub prereleases.

Wails v3.1.0 checks GitHub’s latest stable release, downloads the matching ZIP and verifies the pinned key before Cartquilt unpacks any files. The restart helper locks the installation and checks that the app on disk still matches the one that requested the update. It then waits for that app to exit. On macOS it renames the signed bundle in place and keeps the previous bundle in its private staging directory until relaunch succeeds. On Windows it moves the GUI aside before changing the CLI. It makes the GUI available again only after the matching CLI has been installed or restored. The helper shows a native error if something goes wrong after the editor exits. [Wails updater tutorial](https://wails.io/tutorials/04-self-update-a-wails-app/) · [Publish workflow](../.github/workflows/publish.yml)

## Verify an installed upgrade

Run this on an Apple silicon Mac and Windows x64 for the first pair of stable updater-enabled releases. Use a writable disposable install and a copy of a real project.

1. Install the older archive and check the installed version. Open a project, make a saved edit, then make another edit and leave it unsaved.
2. Choose **Check for Updates…**. Confirm the expected newer stable version and release notes, then choose **Download Update**. When offered **Restart & Apply**, choose it and select **Keep Editing** in the draft confirmation. Check that the app stays open and the unsaved edit is still present.
3. Save the edit, select **Restart & Apply** again, and confirm that the app relaunches and **Check for Updates…** reports the new version. Reopen the project and check both saved edits. Exercise the newly bundled CLI over stdio. On macOS also run `codesign --verify --deep --strict Cartquilt.app`, `xcrun stapler validate Cartquilt.app`, and `spctl --assess --type execute Cartquilt.app` on the updated bundle.
4. Check that a lost connection produces a retryable error and that closing during download leaves the old install usable. The automated fixture covers missing assets, invalid metadata, and altered downloads without changing published GitHub assets.

Record the tag pair, OS version, result, CLI version, and any prompt or error in the [roadmap](ROADMAP.md#desktop-updates). The PR jobs exercise the real platform restart helpers with disposable installation fixtures. The macOS release job separately verifies the actual notarized archive through the updater’s extraction path. These tests can run before a pair of production releases exists.

| Installed production upgrade | Evidence |
| --- | --- |
| macOS arm64 | Pending a pair of stable updater-enabled releases |
| Windows x64 | Pending a pair of stable updater-enabled releases |
