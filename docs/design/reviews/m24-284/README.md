# Creator workflows and desktop accessibility

[Issue #284](https://github.com/cliffom/cartquilt/issues/284) · [Original formative goals](../CARTQUILT_UI_UX_REVIEW.md#e-delivery-roadmap) · [Facilitator sheet, fixtures and anonymous form](facilitator.md)

**Release qualification remains blocked.** No consented participant results are available here. The first-time creator, experienced author and keyboard-first perspective each have zero observed trials. Unaided completion, predictions, mistakes, assistance, effort, recovery and comprehension remain unknown. Collect them separately per person using the sheet. Keep the first attempt blind.

## Proposed criteria and ownership

The facilitator owns the five goals and the success criteria on the [session sheet](facilitator.md). The browser maintainer owns the automated comparisons below. A host operator must repeat the accessibility checks on both packaged builds and record what was seen and heard. The old [twelve-layer capture](../release-review/twelve.png) predates the [bounded list](../m20-268/README.md). The earlier [comparison](../release-review/compare.png) predates [disputed-cell resolution](../m23-280/README.md). Neither is the baseline for this comparison.

## Matched observations from browser automation

Compared [main af15062](https://github.com/cliffom/cartquilt/commit/af1506216b8821ec22a16fd9e334c04d5cc4d5be) with [editor 4cd1640](https://github.com/cliffom/cartquilt/commit/4cd1640193793e3afcc61c24b161cc1651710ae4) on macOS 27.2.1 arm64. Both used the Go release service, Playwright 1.64.1, Chromium 156.0.8078.4 and WebKit 27.2 headless. Input was simulated. Logical CSS pixels, default browser zoom (100%), device pixel ratio 1. Physical display scale is inapplicable to these headless captures. Reduced motion was emulated for the matrix. A CSS grayscale filter covered the scene plane during the final selection check.

The [regression](../../../../tests/e2e/artwork-stack.spec.mjs) imports four generated tiles into a disposable 12-layer Willow Bank. With the grid off, select the last mark at (14,5) after reopening. The right half of the tile matches the selection color. On main the outline disappears there. Both top-edge samples had identical outer and inner gray values in all eight runs. The same two-pixel footprint now uses a dark outer stroke and the existing accent inside. Over both halves, the pair measured 27 and 228 in Chromium, 27 and 227 in WebKit. The center row still changes directly between two uniform halves with no intermediate shades. The test requires a difference above 150 on the 8-bit scale, a regression check for this fixture only.

| CSS viewport | Usable canvas viewport | Fitted scene | List travel | Pointer travel Chromium / WebKit | Matched captures |
| --- | --- | --- | ---: | ---: | --- |
| 1024 × 768 | 774 × 579 | 640 × 448 at 4× | 2,880 | 22,442 / 22,580 | Chromium [before](chromium-1024-before.png) · [after](chromium-1024-after.png) |
| 1280 × 800 | 1011.2 × 611 | 800 × 560 at 5× | 2,720 | 27,226 / 27,665 | WebKit [before](webkit-1280-before.png) · [after](webkit-1280-after.png) |
| 1440 × 900 | 1138 × 711 | 960 × 672 at 6× | 2,220 | 30,707 / 30,878 | Chromium [before](chromium-1440-before.png) · [after](chromium-1440-after.png) |
| 1920 × 1080 | 1618 × 891 | 1120 × 784 at 7× | 1,320 | 40,457 / 40,626 | WebKit [before](webkit-1920-before.png) · [after](webkit-1920-after.png) |

All tabulated metrics were unchanged between builds. Each cycle selected layer 1 or 12, picked a swatch, painted, changed brush and sampled that mark with I on the canvas and a click. Sum straight-line distances between 50 consecutive pointer presses and absolute changes in layer-list scroll offset from the starting position through those presses. Playwright scrolls targets into view. Travel increases on larger screens. No human timings or wheel counts were measured.

A separate 1024 × 768 trial pressed I immediately after a mouse click on the first swatch, without refocusing the canvas. On main WebKit, [Brush stayed active](webkit-shortcut-before.png). The desk missed the shortcut when focus left the button. Now [Eyedropper activates](webkit-shortcut-after.png), the next click recovers the painted swatch and one Undo removes the only mark. Chromium passed on both builds. A tap retains native focus behavior, pressing Enter or Space chooses the focused tile, and a brush requested by the canvas returns focus to it.

## Automated assertions

The following checks used the same candidate editor and hosts. [Fixture and partial-delivery coverage](https://github.com/cliffom/cartquilt/commit/a92dff67f2122c4ec1dfe6df67a318ec73518d65) adds no runtime change.

| Goal | Browser result and limit |
| --- | --- |
| First Play | [Project picker](../../../../tests/e2e/project-picker.spec.mjs) creates a blank project and first room. Separately [First Play](../../../../tests/e2e/first-play.spec.mjs) exercises a missing spawn at all four sizes, rejects solid ground at (1,0), starts at (2,0), returns focus on Escape and verifies Undo. In the [shared Pump House fixture](../../../../tests/fixtures/pump-house-entry.mjs), [keyboard recovery](../../../../tests/e2e/playtest-replay.spec.mjs) at 1024 × 768 blocks Entrance A, dismisses the error, undoes the wall and starts at (32,40) px without saving. Neither route establishes unaided discovery or physical input. |
| Painting | All eight matrix cases checked a single toolbar row with zero horizontal overflow, a fully visible fitted plane, three forward and three reverse keyboard stops with 2 px focus, visible active layer and both swatch rows. Inspector scrollTop was zero after each cycle. At 1023 px editing suspended and the heading received focus. Restoring width preserved the draft. Save and reopen verified all ten marks and ten untouched layers. At 390 × 844, World regained focus on Willow Bank. |
| Diagnosis | [Towpath](../../../../tests/e2e/gbc-contributors.spec.mjs) at all four sizes and camera (96,0) matched MCP diagnostics for dockhand-1 through dockhand-6, 24 visible objects, peak 12 on line 120. Moving Dockhand 1 from Y 120 to 104 reduced the estimate to 10. Undo restored 12. Understanding the camera limit requires an interview. |
| Partial save | [Generated 34-room test](../../../../tests/e2e/partial-delivery.spec.mjs) at 1024 × 768 saved only the wall. Project and two exported maps kept actor X=73, the draft retained X=74 and Undo/Redo worked. MCP exported identical ZIP bytes. [Draft indicators](../../../../tests/e2e/draft-targets.spec.mjs) stayed visible at all four sizes. No creator prediction was collected. |
| Two writers | [Two browser pages](../../../../tests/e2e/blockout-resolution.spec.mjs) contested x=4…7 on row 1. The comparison fit all four sizes. A third write invalidated choices. Mixed resolution retained x=8 and unrelated Water. Undo, Redo, saved project and reopen were checked. Follow the session sheet to combine this with Live dismissal, retained draft, selection and manual editing on each host. |

[Toolbar tests](../../../../tests/e2e/toolbar-keys.spec.mjs) cover held Enter, Save, Undo and Escape. The project picker checks a stationary loading bar under emulated reduced motion. Two previously Chromium-only picker scenarios failed on both builds on macOS WebKit when plain Tab skipped buttons. They now use the existing [controlTab helper](../../../../tests/e2e/helpers/workbench-layout.mjs) for Option+Tab there and Tab elsewhere. The same focus assertions cover launcher cancellation and failed project switching.

Focused release runs passed 54 Artwork and scene-view checks plus 144 workflow checks across both engines. These are targeted runs and overlap the full suite. Repeat with the same Playwright options below, omitting the grep, first with `artwork-stack.spec artwork-prerequisites.spec scene-view-webkit.spec artwork-painting.spec`, then with `first-play.spec gbc-contributors.spec gbc-sprite-diagnostics.spec draft-targets.spec world-export.spec partial-delivery.spec blockout-resolution.spec toolbar-keys.spec project-picker.spec`.

### Returning to a panned room

[Linux WebKit at 1920 × 1080](https://github.com/cliffom/cartquilt/actions/runs/49047063487/job/150867021634) returned to Willow Bank at (1449,891) instead of (1413,869), losing the last 36 × 22 px middle-button drag at 800%. The [room regression](../../../../tests/e2e/room-context.spec.mjs) models leaving before the outgoing viewport delivers its scroll event. Both Chromium and WebKit reproduced that exact offset on main. SceneViewport now records the browser's clamped scroll position in the existing Workspace camera when the drag ends. Both engines restored (1413,869) and all 22 room-context cases passed, including the original four-size test. This changes only local navigation.

## Repeat the comparison

Build each checkout with `npm ci` and `npm run build:release`. From the candidate checkout, set `CARTQUILT_TEST_BINARY` to each absolute release executable in turn. Use a distinct output directory per build. The baseline should fail all eight monochrome checks and the WebKit palette shortcut. Keep the generated metrics.json and PNGs. Traces and project-picker screenshots may include private temporary paths, so inspect them locally.

```sh
npx playwright test --config tests/playwright.config.mjs artwork-stack.spec \
  --browser all --project chromium --project webkit --workers=2 \
  --grep 'desktop qualification|palette input|palette click retains' --output .local/comparison
```

**Boundary.** Existing palette Button and Fieldset, editing toolbar, save status, dialogs and selection canvas remain in place. The changes affect mouse focus and the shared tile outline, including Live review frames. The [renderer](../../../../web/src/workbench/blockout-renderer.ts) keeps both strokes inside each selection. No control pattern, project schema, operation, history or revision behavior changed. The [MCP workflow inventory](../../../codex-plugin.md#workflow-inventory) still applies.

## Untested and blocked

For both macOS WKWebView and Windows WebView2, these browser runs leave native fit, display scale, 125% system text with at least 1024 CSS px, OS reduced motion, physical keyboard and touch, focus visibility, and spoken feedback untested. Repeat the [accessibility follow-up](facilitator.md) on each package. Record exact VoiceOver and Narrator or NVDA speech for position, blocker, selected state, draft, save scope, error, status and restored focus. Log failed access or silence separately. No accessibility-tree assertion establishes speech. Keep release blocked until actual sessions and attended native evidence are reviewed.
