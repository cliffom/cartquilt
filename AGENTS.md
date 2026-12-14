# Working on Cartquilt

Keep `README.md` and `AGENTS.md` at the repository root. Put supporting project documentation under `docs/`.

- For each new or changed project capability, deliver equivalent editor and MCP behavior, parity tests and updated tool documentation in the same feature change unless the capability has a documented MCP-only exception. Reviewers must block feature PRs that lack the applicable evidence. Follow the [MCP parity and exception criteria](docs/codex-plugin.md#feature-parity-requirements).

- Keep executable startup in `cmd/cartquilt/`. Keep project data, validation, and filesystem operations in `internal/project/`. Use `internal/editor/` for browser HTTP routes and `internal/mcpserver/` for plugin tools. Keep adapter tests with their respective package.
- Run the development service from the repository root so relative project and web asset paths resolve consistently. Use `npm run dev` for Air's Go reload and Vite's frontend reload. The release build embeds `web/dist/` and runs from any working directory.
- Keep the Go service on loopback. It owns saved data and revision identity. Load examples through the ordinary project loader.
- Keep scene baselines, working copies, operation validation, and undo/redo in SceneDocument. Keep navigation, object selection, card layout, and camera in Workspace. Browser views dispatch operations. Future plugin edits must use the same semantics.
- Change the Go contract, TypeScript decoder, and contract tests together. Use stable IDs and validate before attaching a project to the UI.
- Follow [DESIGN-GUIDELINES.md](docs/DESIGN-GUIDELINES.md) for editor controls. Keep workbench appearance and behavior consistent across macOS, Windows and the browser. Use shared React controls and native HTML semantics first. Follow the [Wails desktop integration guidance](docs/ARCHITECTURE.md#wails-desktop-integration) for application managers, generated bindings and native events. Keep shared project behavior in Go. Document new control patterns in the design guidelines.
- Use shared CSS tokens and nearest-neighbor artwork. Preserve keyboard equivalents, visible focus, field-level feedback, and text draft indicators. Keep branding outside scene artwork.
- Use original examples and project terminology. Run `npm run format` after editing Go or TypeScript, then `npm run check` before handing off a change. Exercise desk navigation in a browser when changing interaction or layout.
- Follow the [editor bundle review guidelines](docs/editor-bundles.md#review-guidelines) when changing frontend dependencies, entry points, lazy imports, or shipped assets.
- Track objectives in [GitHub milestones](https://github.com/cliffom/cartquilt/milestones), acceptance criteria and current status in issues, and implementation evidence in linked PRs. Follow the [tracking guidance](docs/development.md#tracking-work). Record consequential architecture, interaction, and distribution choices in the [decision log](docs/decisions/README.md), distinguishing proposals from accepted decisions.
- Keep [ROADMAP.md](docs/ROADMAP.md) for strategic direction. Preserve historical audits and prompts. Do not append routine progress, CI results, PR links or closure entries to Git or create a documentation commit for a status change. Update durable contracts, user and tool guidance, tests and the UI exception register with the changes they describe.
- For a [documentation-only PR](docs/development.md#documentation-only-pull-requests), append `[skip ci]` to each commit subject and the squash or merge title. Verify the entire PR diff before each push and merge. Run normal CI for mixed or uncertain changes, including documentation updates on a code PR. Never skip required checks.
- Follow [VISION.md](docs/VISION.md), [ARCHITECTURE.md](docs/ARCHITECTURE.md), and [docs/design/UX.md](docs/design/UX.md) during the React migration. React owns presentation; editor commands, collision and simulation remain framework-independent. Zustand is not a competing document store. Preserve current behavior and project compatibility as each vertical slice lands.
- For UI changes verify actual interaction, keyboard focus, pixel rendering and desktop/narrow layouts in a browser. Keep local brush feedback independent of network latency; use the same validated transaction semantics for browser and MCP.

## Workbench changes

- Start with the [control inventory and interaction contracts](docs/design/WORKBENCH.md) and [component catalog](docs/DESIGN-GUIDELINES.md#choose-a-component). Reuse, compose, extend, then introduce a shared control with its first real caller. A locally restyled primitive is a new control.
- Feature code arranges controls and dispatches commands. Shared controls own appearance, focus, keyboard behavior and accessibility. Record narrow exceptions with rationale, reviewer approval and a regression test. Never expand a baseline or weaken an assertion to make CI pass.
- For each corrected defect, reproduce the failure first. Supply the applicable [merge evidence](docs/design/WORKBENCH.md#merge-evidence), including desktop layout and parity checks. Keep project-specific rendering out of the shared controls.
