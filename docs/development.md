# Development

Install Go 1.27.4 or later and the [supported Node.js LTS version](#nodejs-version) with npm. Run `npm ci` from the repository root.

For native macOS development, run `npm run dev:desktop` from the repository root. It opens a development app with its own **Recent projects**, serves the frontend through Vite on loopback port 5174, and watches the desktop and shared Go code with Air. Go edits rebuild the app and return you to the launcher. A failed rebuild closes the app. Correcting the error relaunches it automatically. Save scene edits before a page reload or rebuild because drafts and undo history live in memory. Press Ctrl+C in the terminal to stop the app and both watchers.

For browser development, run `npm run dev` from the repository root and open [the Vite editor](http://127.0.0.1:5173). It starts Air and Vite in the same terminal. Press Ctrl+C to stop both. The first run downloads the pinned Air version and may fetch its Go toolchain.

Both development modes use React Fast Refresh. Editing a label or JSX layout in a component-only module preserves compatible component state, including an open scene draft. Changing a component’s hook order can remount it. Changes to the HTML entry, or to a module whose update reaches the entry without a refresh boundary, can reload the page. Save in-memory edits before those changes. CSS updates apply in place.

## Tracking work

Use [GitHub milestones](https://github.com/cliffom/cartquilt/milestones) for objectives, scope and exit conditions. Use [issues](https://github.com/cliffom/cartquilt/issues) for current requirements, dependencies, acceptance criteria and outstanding checks. Start from the implementation or qualification issue template. Read the issue, linked decisions and relevant evidence before working.

1. Give criteria stable IDs when they span reviews. Keep the current checklist in the issue body. Preserve the original expectation when scope changes and link the decision.
2. Link the issue from the PR. Put the implementation summary, regression, editor and MCP results, captures, CI links and unresolved risks in the PR. Include durable takeaways in the issue when logs or artifacts can expire.
3. At meaningful checkpoints post a dated issue comment with the tested SHA or build, PR, environments, observations, evidence and next action. Use VERIFIED, PARTIAL, FAILED, UNVERIFIED or SUPERSEDED per criterion. VERIFIED needs evidence. SUPERSEDED needs a linked decision. Distinguish simulated, packaged, attended and participant results. Remove private paths, credentials and identifying details from public evidence.
4. Leave incomplete work open or explicitly transfer it to a linked issue with the remaining criteria and owner role. Keep the original verdict visible. Use a non-closing PR reference when acceptance still depends on follow-up. Separate implementation closure from release qualification.

Keep strategic direction in the [roadmap](ROADMAP.md), design decisions in the [decision log](decisions/README.md), and published changes in [GitHub Releases](https://github.com/cliffom/cartquilt/releases). Maintain reproducible tests, contracts, user and tool guidance, and reviewed exceptions alongside the code. Historical audits, evidence and prompts are snapshots. When an older instruction points to the archived audit tracker for results, post them on the corresponding GitHub issue instead. No tracking-only commit is needed after opening a PR, running CI or closing an issue.

## Documentation-only pull requests

Use `[skip ci]` at the end of each commit subject when the entire PR changes only prose, static documentation images or Markdown issue and PR templates. For example, `Clarify the editor guide [skip ci]`. Keep the marker in the squash or merge commit title. This is a contributor convention. GitHub reads the [skip instruction](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs) from the PR head commit, so adding it only at merge time is too late for PR checks.

Before pushing, fetch the target branch and review the complete diff, including both sides of renames. For `main`, use `git diff --name-status origin/main...HEAD` and inspect the patch. Recheck before merging. Run `git diff --check origin/main...HEAD`, check links and validate any template front matter locally. Report the checks in the PR.

Use normal CI if any change affects code, tests, fixtures, generated or shipped inputs, enforcement baselines, dependencies, configuration, automation or release behavior, even under `docs/`. A documentation follow-up on a feature PR still needs CI. When scope changes, push a new head without a skip instruction and verify checks run. Keep skip instructions out of mixed PR commit messages, including the merge body. If required checks would be left pending or the diff is uncertain, run CI.

## Node.js version

Use the latest patch of **Node.js 24 LTS** with npm. [Node 24.11.0](https://nodejs.org/en/blog/release/v24.11.0) was the first LTS release in this line. The [project manifest](../package.json) sets the supported range in `engines.node`. The [npm configuration](../.npmrc) enforces it during installation. Pull requests, desktop builds and publishing read the same range.

Before the [supported line reaches end of life](https://github.com/nodejs/Release#release-schedule), test the next LTS in a separate change. Update `engines.node` to a caret range starting at the chosen LTS release, switch to that runtime, run `npm install --package-lock-only` and review the lockfile diff. Update this section and verify `npm ci`, `npm run check`, browser tests and both desktop builds.

## Tests

Keep project validation and persistence tests with their Go packages. Use TypeScript tests for decoder, workspace, and undo behavior. Use Playwright for workflows that need the browser and service together.

- `npm run check` builds the editor and runs formatting, linting, Go tests, and TypeScript tests. Run `npm run test:go` or `npm run test:ts` for a narrower pass. The TypeScript suite uses Go to capture an actual HTTP response for the shared contract tests.
- Run `npx playwright install chromium webkit` once, then `npm run test:e2e` for browser flows. The suite starts Cartquilt on an available loopback port and uses disposable project folders. Pull request checks run `npm run check` and the browser suite. CI runs the browser suite with four workers and allows tests in the same file to run in parallel. Failed tests save traces under `.local/playwright-results/` locally. In GitHub Actions, download the `playwright-failures-attempt-<n>` artifact within seven days and open a trace with `npx playwright show-trace path/to/trace.zip`.

Air rebuilds and restarts Go on source changes behind the same Vite address. A successful Go rebuild leaves the page open. Reopen a project from **Recent projects** if refreshing after a rebuild invalidates its session URL.

Pass `npm run dev -- -project examples/threadvale/project.json` to start with the sample. Set `CARTQUILT_SERVICE_PORT` when running `npm run dev` to use an existing Go service with its own lifecycle.

Use `npm start` for a single-server setup. It builds the frontend into `web/dist/` and serves it from Go alongside the project API.

The Go executable lives in [cmd/cartquilt](../cmd/cartquilt/). [internal/project](../internal/project/) owns the project format, validation, and file operations. The [HTTP editor](../internal/editor/) and [MCP server](../internal/mcpserver/) share that package.

From the repository root, run `npm run format` to apply gofmt to Go code and Biome to TypeScript and JavaScript source, tests, and tooling. Use `npm run format:check` for a read-only formatting check.

Run `npm run lint` for Go vet, Biome’s recommended lint rules, and strict TypeScript checking. Before handing off a change, run `npm run check` to verify formatting, lint, and tests together.

Run `npm test` to build the TypeScript client and check the Go service, the project data exchanged with the browser, and scene undo/redo. The [engineering guide](../AGENTS.md) describes how the service, scene documents, and workspace share responsibility.

See the [product vision](VISION.md), [architecture](ARCHITECTURE.md), [UX specification](design/UX.md), [design guidelines](DESIGN-GUIDELINES.md), [roadmap](ROADMAP.md), [plugin delivery plan](codex-plugin.md), and [decision log](decisions/README.md).

Use a disposable copy of Threadvale or a checked-in regression project when testing authoring in the Go-served editor. The [editor foundation scenarios](../tests/e2e/editor-foundation.spec.mjs) exercise keyboard and pointer interaction at 1440 × 900 and 1024 × 768.
