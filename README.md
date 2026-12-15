# ![Cartquilt](docs/assets/cartquilt-hero.png)

[![Pull request checks](https://github.com/cliffom/cartquilt/actions/workflows/pr-checks.yml/badge.svg?event=pull_request)](https://github.com/cliffom/cartquilt/actions/workflows/pr-checks.yml)

Cartquilt is a local-first Game Boy Color world and scene editor. Use its Codex plugin to build rooms, connect entrances, paint blockouts and playtest saved projects. Open the desktop workbench when you want to see or edit the same world.

## Install the Codex plugin

Choose the marketplace command for your platform, then install Cartquilt. The v0.14.0 plugin includes its own MCP executable. If you already use Cartquilt, follow the [upgrade instructions](docs/codex-plugin.md#install-from-github).

**macOS · Apple silicon**

```sh
codex plugin marketplace add cliffom/cartquilt --ref plugin-v0.14.0-macos-arm64
```

**Windows · x64**

```powershell
codex plugin marketplace add cliffom/cartquilt --ref plugin-v0.14.0-windows-x64
```

**Both platforms**

```sh
codex plugin add cartquilt@cartquilt
```

### Work headlessly

Start a new local Codex chat with the desktop app closed. Give Cartquilt a writable project location, for example:

> Use @cartquilt to create River Market in a new folder in my workspace. Add a top-down room called Ferry Landing and preview a river along its south edge.

Ask to save the preview, then reopen the project by its folder or `cartquilt.json` path in a later chat. The plugin can also check traversal, run a playtest and export a saved scene. [Tool inventory and examples](docs/codex-plugin.md#workflow-inventory)

### Work live in the editor

Download the matching v0.14.0 desktop archive for your platform, extract it, and open **Cartquilt**. Start a fresh local chat with the same plugin installed. [Desktop downloads](https://github.com/cliffom/cartquilt/releases/tag/v0.14.0) · [macOS setup](docs/macos-preview.md#test-the-download-on-a-second-mac) · [Windows setup](docs/windows-preview.md#install-and-test)

**Upgrading?** Update the desktop app and plugin together. In v0.12.0, Save could accept a pending Blockout proposal. Since v0.13.0, Save (⌘S or Ctrl+S) is reserved for your edits. Use **Accept** to apply a proposal.

> Use @cartquilt live to open River Market from its saved folder. Tell me which project is visible, then preview a bridge across the river in Ferry Landing.

Review the proposed blockout on the canvas. A proposal can include changes outside the visible area. In v0.14.0, use **Inspect** until no changed cells remain to review. Keep the last area visible for approval. You can leave independent paint on one existing Artwork layer unsaved when accepting a Blockout terrain change elsewhere in the same room. Ask Codex to accept, revise or dismiss it, or use **Compare**, **Accept** and **Dismiss** in the editor. [Live tools](docs/codex-plugin.md#control-and-inspect-the-live-desktop) · [Editor guide](docs/editor-guide.md)

## Development mode

Install Go 1.27.4 or later and the [supported Node.js LTS version](docs/development.md#nodejs-version) with npm. From the repository root, start the Go service and Vite:

```sh
npm ci
npm run dev -- -project examples/threadvale/project.json
```

Open the [local editor](http://127.0.0.1:5173). On macOS, use `npm run dev:desktop` for the native workbench with live reload. Press Ctrl+C to stop either development session.

Run `npm run format` and `npm run check` before submitting changes. [Development and testing](docs/development.md) · [Plugin development](docs/codex-plugin.md#install-from-a-source-checkout) · [Contributing](AGENTS.md)
