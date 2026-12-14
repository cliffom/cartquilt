# Milestone 25 macOS verification

**13 December 2026** · [Integrated verdicts](../integrated.md#acceptance) · [32 observations](observations.csv) · #318–320

Tested at `5638e9ab151a9fc336a0726e44d4964f792b1e78`. Only documentation changed after the last production change at `24bd85f`. macOS 27.2.1 arm64, 2× display scale, Node 24.22.1, Go 1.27.5 and Playwright 1.64.1. No code, exception or approval changes in this pass.

## What ran

- **Stock package** · The local app passed `codesign --verify --deep --strict`. Its executable SHA-256 was `8745c50d3f536237520901bb858e6542e309a26c827c1268a6e92573168f2e78`. In an isolated copy, opened Sheet pattern, tabbed to Source sheet, chose sluice with Space, Down and Return, then tabbed to water (1, 1) at 0, 0. The desktop became inaccessible during the next step. A fresh launch also reported a hidden canvas. The Mac reported a locked screen. Live returned unchanged saved revisions on both attempts. [Earlier stock checks](../integrated.md#native-hosts) covered the two-cell grid, Tiled sheet, painting, undo, dialogs and selection contrast.
- **Instrumented package** · Used the [desktop test host](../../../../../cmd/cartquilt/desktop/live_probe.go) with the release frontend in a separately signed local copy. A temporary Go build overlay supplied fixed test gestures, native window sizes and observations. The host reported a hidden, unfocused window. Measurements below cover WKWebView layout, DOM focus, synthetic events and native client captures. They cannot establish foreground keyboard rings, hardware input delivery or running game motion.
- **Project** · The bundled Live helper created two 20 × 18 rooms in a disposable home and imported the [sparse atlas](../../../../../tests/e2e/sheet-pattern.spec.mjs#L10). Upper Rigging had a Rungs layer and a player spawn at (9, 6). The saved revision before and after the instrumented sequence was `561c901f68b6e19eaf6eb90eaedff4529077673da3d15d25be282aa2f017a3c1`. The scene stayed Saved throughout.

## Results

| Criterion | Observed in the instrumented package |
|---|---|
| 318.3 | Opening Play focused Playtest view. Info moved focus to Close playtest info. Closing it restored Open playtest info. A repeated Escape keydown left the parent dialog open. Closing Play restored Play scene. |
| 318.4 · M25-082 | The 16 × 14 grid exposed 222 buttons and preserved both holes in column 13. Programmatic focus on (14, 10) scrolled both axes. The 26 × 26 cell and its 24 × 24 image stayed inside the inspector, sheet and viewport at all four desktop sizes. |
| 318.4 · suspension | [1023 × 768](width1023.png) and 401 × 619 each hid the cell and focused the width warning heading. Both returns to [1024 × 768](width1024.png) restored the same cell, camera bounds and sheet offsets. Activating the [first corner](anchor.png) gave a 2px solid outline. Moving focus to Current brush and sending Escape cleared the corner. Activating (14, 10) then (15, 13) produced a Sheet pattern brush. |
| 319.2 · M25-026 and 049–051 | ArrowRight keydown and repeat kept exactly one input [held](right.png). Keyup [released it](release.png). Comparing decoded 2400 × 1600 captures gave 4,018 changed pixels, all inside the right arm of the D-pad (x 928–992, y 1142–1209 inclusive). Opening Info during a second hold cleared the input and dismissal left it clear. |
| 320.3 | Submitting three spaces in Rename layer [displayed the error](submit.png) “Enter a layer name.” in RGB (255, 185, 173). The focused field reported `aria-invalid="true"` and referenced `artwork-layer-name-error`. Cancel restored Actions for Rungs. |

The [observation log](observations.csv) uses CSS pixels. Rectangles are left, top, width and height. Sizes and scroll offsets are horizontal then vertical. The ring column is the computed outline of the active element. The plain programmatic focus had no painted outline. The selected corner did. The observed viewport sizes below exclude window chrome.

| Viewport | Sheet scroll offset | Focused cell top left |
|---|---|---|
| 1920 × 1080 | 193, 112 | 1812, 900.1875 |
| 1440 × 900 | 193, 112 | 1332, 870.1875 |
| 1280 × 800 | 204, 112 | 1194.203125, 770.1875 |
| 1024 × 768 | 223, 112 | 938, 738.1875 |

## Remaining foreground checks

On an unlocked Mac, repeat with the stock package. Scroll the sheet to (12, 11), tab across the gap to (14, 10) and inspect the keyboard outline through resize, suspension and return. Cancel a captured drag before release. In Play, hold and release Right by key and pointer, confirm movement stops, then open Info during a hold and verify dismissal leaves the control released. Check the layer error and Escape return in the foreground.

The focused browser rerun passed 14/14 in each of Chromium and WebKit, including all eight [sheet tests](../../../../../tests/e2e/sheet-pattern.spec.mjs), [workbench checks](../../../../../tests/e2e/workbench-maintenance.spec.mjs) and [Play controls](../../../../../tests/e2e/playtest-controls.spec.mjs) tagged for platform parity. The four cross-platform criteria remain PARTIAL. Windows WebView2, Windows contrast themes and physical touch are deferred.
