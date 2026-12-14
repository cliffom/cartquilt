# Milestone 25 macOS verification

**13 December 2026** · [Integrated verdicts](../integrated.md#acceptance) · [Initial observations](observations.csv) · [Foreground verification](#foreground-verification) · #318–320

Initial pass at `5638e9ab151a9fc336a0726e44d4964f792b1e78`. Only documentation changed after the last production change at `24bd85f`. macOS 27.2.1 arm64, 2× display scale, Node 24.22.1, Go 1.27.5 and Playwright 1.64.1. No code, exception or approval changes in this pass.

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

## Foreground verification

**13 December 2026 · `9edc8f3fa0213603aa4b44cb81628f93b4d390e5`** · After unlock, repeated the checks using the same signed local build and sparse atlas. Verified the signature and executable hash above. No production change since `24bd85f`. The Mac checks below used automated keyboard and pointer input. The stock package and both test copies used separate homes and Live sockets.

### Stock package

| Check | Observation |
|---|---|
| Sheet focus · 318.4 | Scrolled down and right. Tab moved from left (12, 11) to right (14, 10) across the two missing tiles. The visible outline surrounded the right cell. Window → Move & Resize → Left and Return to Previous Size kept that cell focused. |
| Suspension and World · 318.4 | View → Zoom In reduced the effective webview width until the width warning appeared and Upper Rigging took focus. Actual Size restored the visible outline on (14, 10) and 400% scene fit. On a second suspension, Shift+Tab and Return on World map focused the selected Upper Rigging card. Restored Actual Size. |
| Sheet gestures · 318.4 | Return, Tab and Escape cleared the 1 × 1 preview without selecting a new brush. Dragging across the gap made a 3 × 2 pattern. Dropping in the gap preserved the previous brush, including a separate 4 × 2 trial. |
| Play · 318.3 and 319.2 | Held Right for 320 ms by keyboard, then the right D-pad arm for 340 ms by pointer. The player moved on each hold and stopped after each release. The leftmost bright 8-pixel block of the player moved from x 1112 to 1192 to 1272 in 2× window captures. Repeat samples stayed at 1192 and 1272 respectively while the clock advanced. Holding Escape for 600 ms closed Info alone and focused its trigger. The next Escape returned to Play scene. |
| Layer validation · 320.3 | Replaced Rungs with three spaces and pressed Return. “Enter a layer name.” appeared with a red border and a separate green focus outline. Escape restored Actions for Rungs. The scene stayed Saved. |

Live returned the same saved revision before and after the stock run, `e9981d5412aef7cb8bb7441bbcd465a7ccdb079b326b49423cc86494444072f9`.

### Overlapping gestures and captures

The stock driver completed each hold or drag before sending the next action. To test overlap, the [desktop test host](../../../../../cmd/cartquilt/desktop/live_probe.go) ran the same release frontend with temporary test gestures in a Go build overlay. The [22 samples](foreground.csv) report milliseconds since each gesture began. Foreground required a visible document with focus. Player x is the left edge in CSS pixels. Blank fields are inactive or inapplicable.

- **Play 1 and 2** · A native Right keydown started movement. While it remained down the test host activated Info and then its close button. Both trials cleared the pressed direction by the open sample. The player stayed at x 580 and 576 respectively through dismissal, keyup and the final sample. Focus returned to Open playtest info. An extra attempt with an idle frame clock never established movement and was excluded. Restarting Play restored live motion.
- **Empty and Pattern** · Dragged from (12, 10) to (14, 11). The first probe waited for a nonzero mouse button mask and missed the drag because automated pointer events reported zero. The completed drag made a 3 × 2 brush. The revised probe required active pointer capture, a rendered 3 × 2 preview and no pointerup. It dispatched a synthetic Escape keydown at that point. All four selected cells cleared while capture was still active. The release sample was taken 120 ms after pointerup. Both trials kept focus on the starting cell, left Undo disabled and preserved the prior brush, first empty and then [3 × 1](foreground-cancel.png).
- **Foreground captures** · The host reported a visible, focused window for each linked capture. At [999 × 666](foreground-narrow.png) the width heading had the focus ring. At [1200 × 800](foreground-return.png) the same 26 × 26 cell at (14, 10) regained a 2px solid outline around its 24 × 24 image. The [layer error](foreground-error.png) stayed linked by `aria-describedby` to the invalid field. Escape restored a 2px outline on Actions for Rungs.

Both test copies ended at their starting revisions, `3847f9c8d14722f7054b4bd1ca7309147070d724d3f37d988abd56c864c17480` and `26cdbb70eab8d09e3f97538aa29ad7515de88015d6caf1b4944809550922425f`. These overlap checks combine native input with test-host actions. Fully manual simultaneous gestures and physical touch were not observed.

## Reassessment

The focused browser rerun passed 14/14 in each of Chromium and WebKit, including all eight [sheet tests](../../../../../tests/e2e/sheet-pattern.spec.mjs), [workbench checks](../../../../../tests/e2e/workbench-maintenance.spec.mjs) and [Play controls](../../../../../tests/e2e/playtest-controls.spec.mjs) tagged for platform parity. The four cross-platform criteria remain PARTIAL. Windows WebView2, Windows contrast themes and physical touch are deferred.
