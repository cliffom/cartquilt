# Update from PNG · M25-081

2026-12-13 · [#318](https://github.com/cliffom/cartquilt/issues/318) · S2 · [Register](../exceptions.csv) · [Progress](../../CARTQUILT_AUDIT_PROGRESS.md#exception-accounting)

## Tested change

The [project owner approved both changes](../../CARTQUILT_AUDIT_PROGRESS.md#m25-081-approval) on 2026-12-13. Local branch `codex/m25-318-update-from-png` contains the following commits after the #317 checkpoint `c3f26dfafda9f680a8d834963ee385cf6861661e`.

- `2f915a82036838055a36f2ab3721e240c2ac71ce` migrates the launcher, removes its allowance and adds the regression test.
- `3013765fb24a09847b28571b2992a8f58a77c133` standardizes [Node 24 LTS](#node-24-lts-review) separately.

Use `git show 2f915a8` and `git show 3013765` to inspect the local commits. The tested Git blob IDs below match the committed files.

| File | Git blob after the change |
|---|---|
| [SheetPalette](../../../../../web/src/workbench/sheet-palette.tsx#L120) | `e67f4d5c23d174039728c0ca5bb0e0ecc4c021e8` |
| [Allowances](../../../../../scripts/ui-exceptions.json#L82) | `cf737e80f4e72f2d15a278e9771d0ce6f5263655` |
| [Launcher regression](../../../../../tests/e2e/milestone-11.spec.mjs#L363) | `a85df1693a7cdd2f8205009a4f3ebd6f59f06d9b` |

The [secondary ActionButton](../../../../../web/src/workbench/ui/controls.tsx#L19) supplies the outlined surface and label. The eligibility condition, native disabled flag, button type, dialog relationship and [focus return target](../../../../../web/src/workbench/scene-desk.tsx#L3138) stayed in place. This changes presentation only. The editor and MCP still use the existing tileset review and apply operations. No protocol, project capability or tool documentation change.

```diff
diff --git a/scripts/ui-exceptions.json b/scripts/ui-exceptions.json
index ae8730e..cf737e8 100644
--- a/scripts/ui-exceptions.json
+++ b/scripts/ui-exceptions.json
@@ -82 +81,0 @@
-  "web/src/workbench/sheet-palette.tsx | SheetPalette / Button / Update from PNG",
diff --git a/web/src/workbench/sheet-palette.tsx b/web/src/workbench/sheet-palette.tsx
index 6648253..e67f4d5 100644
--- a/web/src/workbench/sheet-palette.tsx
+++ b/web/src/workbench/sheet-palette.tsx
@@ -3 +3 @@ import { PopoverChoice } from "./ui/popover-choice.js";
-import { Disclosure, Button } from "./ui/controls.js";
+import { ActionButton, Button, Disclosure } from "./ui/controls.js";
@@ -85 +85 @@ export function SheetPalette({
-            <Button
+            <ActionButton
@@ -92 +92 @@ export function SheetPalette({
-            </Button>
+            </ActionButton>
```

The [checker](../../../../../scripts/check-ui.mjs#L231) found 163 occurrences. Comparing full keys and multiplicities against the opening 164 identified only M25-081 as absent from both the source and the allowance list. Using the old list with current findings reports exactly that one unused allowance. M25-082 remains the [sheet cell](../../../../../web/src/workbench/sheet-palette.tsx#L150). No checker changes.

## Browser evidence

macOS 27.2.1 arm64, Playwright 1.64.1, Chromium 156.0.8078.4 and WebKit 27.2. Each engine passed all three scenarios on both release builds in disposable projects. The baseline run used the same behavior checks and captures. Only the updated build adds the secondary variant assertion and [painted label check](../../../../../tests/e2e/helpers/control-label.mjs#L5). Existing assertions and tolerances stayed intact.

| Workflow | Observed before and after |
|---|---|
| [Grid replacement](../../../../../tests/e2e/milestone-11.spec.mjs#L259) | Click, wrong-size recovery and review before Apply. Cancel returned focus with unchanged revision and pixels. Enter reopened the dialog. Apply kept the camera, pack and tile IDs and placements. Reopened pixels matched in both rooms. |
| [Sheet launcher](../../../../../tests/e2e/milestone-11.spec.mjs#L363) | Tab reached the visible focus ring and then the first sheet cell. Space opened the selected pack. At 1023 × 768 the dialog suspended and World return was disabled. Widening to 1024 restored the dialog. Escape returned focus without changing revision or source. The button disabled during a held save and recovered after completion. No launcher appeared with no selection or a selected pack with incomplete coordinates. World return focused the original card. |
| [Tiled replacement](../../../../../tests/e2e/milestone-14.spec.mjs#L480) | The legacy import required its original definition. Wrong dimensions and stale updates were rejected. After a lost Apply response the launcher regained focus, the project matched a separate headless MCP apply, and stable IDs, placements and the imported pack persisted through reload. |

### Node 20 compatibility

On 2026-12-13, Chromium reproduced the review finding on Node 20.19.0, the minimum declared at checkpoint `c3f26df`. These results predate the [Node 24 LTS standard](../../../../development.md#nodejs-version). The original test (blob `e708474b7678dd48cb5f249fbf73b833d908760d`) threw `TypeError: Promise.withResolvers is not a function` before the held save. The [revised test](../../../../../tests/e2e/milestone-11.spec.mjs#L422) captures a standard promise’s resolver and releases the request in `finally`. The native disabled and re-enabled assertions are unchanged.

The rerun used the same two release builds and disposable projects. Each browser ran the three workflows above against each build. The baseline test (blob `17f6875de3d932e8a2749150143e1e1652368b87`) omitted only the two shared-control checks and the unused label helper import. On both runtimes all 16 palette captures matched the original runs byte for byte, including the eight images below.

| Node | Chromium before / after | WebKit before / after | UI checker and policy | `npm run check` |
|---|---|---|---|---|
| 20.19.0 | 3/3 and 3/3 | 3/3 and 3/3 | 163 occurrences, 9/9 passed | Go passed. 101/108 Node tests passed. |
| 24.22.1 | 3/3 and 3/3 | 3/3 and 3/3 | 163 occurrences, 9/9 passed | Go and all 108 Node tests passed. |

The full Node 20 check failed on the same seven cases at checkpoint `c3f26df` and with M25-081. The [scene edit lifecycle tests](../../../../../tests/scene-edit-lifecycle.test.mjs#L31) still use `Promise.withResolvers()` [in two places](../../../../../tests/scene-edit-lifecycle.test.mjs#L124). They are outside this launcher revision.

### Node 24 LTS review

On 2026-12-13, the revised launcher, grid and Tiled scenarios passed in Chromium and WebKit on Node 20.19.0 and 24.22.1 during independent verification. All eight new candidate screenshots across both engines and four sizes per runtime matched the earlier candidate captures. The Node 20 check used the previous project metadata.

The [Node 24 LTS policy](../../../../development.md#nodejs-version) is a separate tooling change. Clean installs and `npm run check` passed on 24.11.0 and 24.22.1 with npm 11.19.1 on macOS arm64, including Go and 108 Node tests. A clean 24.11.0 build also passed all six candidate browser cases. Under the new policy, `npm ci` rejected Node 20.19.0 with `EBADENGINE`. Hosted CI and release jobs were checked locally for configuration only.

### Focused sheet palette

The secondary action adds a border and raised fill. The palette grew 2 CSS pixels in height at each tested size. The label fit and the next tile stayed reachable at 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080. Representative captures show the focused launcher and the adjacent controls.

| Engine and viewport | Before | After |
|---|---|---|
| Chromium 1024 × 768 | ![chromium 1024 before](chromium-1024-before.png) | ![chromium 1024 after](chromium-1024-after.png) |
| Chromium 1440 × 900 | ![chromium 1440 before](chromium-1440-before.png) | ![chromium 1440 after](chromium-1440-after.png) |
| WebKit 1024 × 768 | ![webkit 1024 before](webkit-1024-before.png) | ![webkit 1024 after](webkit-1024-after.png) |
| WebKit 1440 × 900 | ![webkit 1440 before](webkit-1440-before.png) | ![webkit 1440 after](webkit-1440-after.png) |

## Desktop focus

Two temporary ad hoc macOS packages used the [native test host](../../../../../cmd/cartquilt/desktop/live_probe.go#L31) with a fixed test gesture script in an isolated copy and the corresponding production frontend. Each opened a disposable Threadvale project with Rungs imported through MCP. The probe selected the sheet, focused and clicked the launcher, then called `dialog.requestClose()` and, on a second opening, clicked Cancel. The [recorded samples](mac-focus.json) show that the native window and WKWebView were focused, the launcher regained DOM focus after each dismissal and the project file stayed byte-identical. The sample named `escape` exercises the close request. Actual Escape key input was exercised in Playwright.

The stock macOS Accessibility run could not locate Sheet pattern. Foreground keyboard checks in the uninstrumented Mac package and Windows WebView2 remain open. On each host, select a sheet, Tab to the launcher, use Space then Escape and Enter then Cancel, and verify visible focus returns to that launcher with no write.

## Reproduction

Use the [supported Node.js LTS version](../../../../development.md#nodejs-version) and run these checks from the repository root after `npm ci`. The tests use both editor and headless MCP processes.

```sh
npm run check:ui
node --test tests/ui-policy.test.mjs
npm run check
for engine in chromium webkit; do
  npm run test:e2e -- --browser "$engine" --workers=1 --output ".local/m25-081-$engine" tests/e2e/milestone-11.spec.mjs tests/e2e/milestone-14.spec.mjs --grep 'reviews and replaces|PNG launcher'
done
```

Both full runs passed formatting, lint, build and Go tests. Biome informational diagnostics and the Vite chunk-size warning remain. See [Node 20 compatibility](#node-20-compatibility) for the Node test results.
