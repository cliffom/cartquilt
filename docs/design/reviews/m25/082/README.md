# Sheet pattern cells · M25-082

2026-12-13 · [#318](https://github.com/cliffom/cartquilt/issues/318) · S2 · [Register](../exceptions.csv) · [Audit progress](../../CARTQUILT_AUDIT_PROGRESS.md#sheet-pattern-cells)

**[Approved retention](../../CARTQUILT_AUDIT_PROGRESS.md#m25-082-approval).** Keep the low-level [Button in SheetPalette](../../../../../web/src/workbench/sheet-palette.tsx#L150) for the image cells. The measured alternatives lose pixel area or alignment. Chromium and WebKit passed the [initial retest](#interaction-retest) and the [follow-up after review](#focus-and-cancellation-follow-up). The [final checks](#approval-checks) passed. Packaged input checks remain open.

The Artwork maintainer owns this proposal. It covers one source occurrence repeated for each tile with coordinates. The [Update from PNG command](../081/README.md) remains a separate ActionButton. Reassess when a shared spatial picker can preserve the full image, the source gaps, captured drag and two-corner keyboard selection. Rerun the geometry and interaction checks before removing the allowance.

## Comparison

The [catalog](../../../../DESIGN-GUIDELINES.md#choose-a-component) and [inventory](../../../WORKBENCH.md#inventory) distinguish labeled commands from compound buttons. The [grid](../../../../../web/src/workbench/scene.css#L1289) uses 2rem tracks with zero button padding. Its image should fill the inside of the border. [ActionButton](../../../../../web/src/workbench/ui/controls.tsx#L19) forwards native events, but always renders a label span. The [plain variant](../../../../../web/src/workbench/ui/controls.css#L30) still uses a flex row with a 6px gap.

In temporary source copies I changed only the cell composition and removed the unused Button import. Each copy used the same production CSS, event handlers, image and release build process. No workaround styles were added. The [32 measurements](geometry.csv) cover 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080 in both engines. All sizes gave the same geometry in CSS pixels. Offsets start at the button’s outer top left.

| Cell composition | Direct children | Button | Image | Image offset | Result |
|---|---|---|---|---|---|
| Current Button | img | 26 × 26 | 24 × 24 | 1, 1 | Fills the inner box |
| Secondary ActionButton with image child | span | 26 × 32 | 8 × 8 | 9, 12.72 | Exceeds the row by 6px and shrinks the image |
| Plain ActionButton with image child | span | 26 × 26 | 8 × 8 | 9, 9.72 | Leaves most of the cell empty |
| Plain ActionButton with image as icon | img + empty span | 26 × 26 | 24 × 24 | −2, 1 | Gap shifts the image 3px left of the inner box |

The center and near-corner hit tests found the intended button in all four builds. Tab reached the named cell and the computed outline was 2px solid. Before the fix, neighboring images partly covered the outer focus outline. Each alternative failed the unchanged [geometry assertions](../../../../../tests/e2e/sheet-pattern.spec.mjs#L99) in both engines. A separate measurement run collected all sizes even when a candidate would fail the first assertion. All four builds passed the drag and keyboard placement scenario.

### Focused cell at 1024 × 768

| Composition | Chromium | WebKit |
|---|---|---|
| Current | ![Current cell in Chromium](chromium-baseline.png) | ![Current cell in WebKit](webkit-baseline.png) |
| Secondary | ![Secondary in Chromium](chromium-secondary.png) | ![Secondary in WebKit](webkit-secondary.png) |
| Plain | ![Plain in Chromium](chromium-plain.png) | ![Plain in WebKit](webkit-plain.png) |
| Plain with icon | ![Icon in Chromium](chromium-icon.png) | ![Icon in WebKit](webkit-icon.png) |
| Current during drag | ![Four selected tiles in Chromium](chromium-held.png) | ![Four selected tiles in WebKit](webkit-held.png) |

## Regression results

**Before the interaction fixes.** Tested `6f68d312106fe11c4000f6329606adcd936d4962` on `codex/m25-318-update-from-png` with the new [Playwright file](../../../../../tests/e2e/sheet-pattern.spec.mjs) (Git blob `d6cf61d1862f42698fb8da8f5c6f39ec4cea281c`). macOS 27.2.1 arm64, Node 24.22.1, npm 11.19.1, Go 1.27.5, Playwright 1.64.1, Chromium 156.0.8078.4 and WebKit 27.2. No production, CSS, checker, allowance, project format or MCP capability changes.

- [Geometry and navigation](../../../../../tests/e2e/sheet-pattern.spec.mjs#L69) passed in both engines. An MCP import into disposable Threadvale creates a 16 × 14 atlas with a sprite in column 13, rows 10 and 11. Tab reaches the tile beyond the gap. The image fills the button and the two pixels across its blue/cyan boundary stay distinct. At 1023px the width gate takes focus. Returning to World at 390px focuses Willow Bank without a write.
- [Selection and persistence](../../../../../tests/e2e/sheet-pattern.spec.mjs#L126) passed in both engines. Escape after the first Enter, release in the gap and a synthetic pointercancel with the active pointer ID preserved the brush. Real mouse capture survived scrolling on both axes. Dragging from (12,10) to (14,11) selected four tiles in a 3 × 2 footprint. Selection added no history or write. One Undo and Redo reversed and restored the placement. After replacing the brush, reverse keyboard corners with the first scrolled out of view produced the same sparse placement. Save and reload preserved the four tile IDs at all eight positions across the two stamps, leaving both gaps empty.
- All seven main scenarios passed per engine. The other five cover [doorway authoring](../../../../../tests/e2e/scene-authoring.spec.mjs#L599), [unused import deletion](../../../../../tests/e2e/mcp-connections.spec.mjs#L625), [grid replacement](../../../../../tests/e2e/milestone-11.spec.mjs#L259), [launcher focus](../../../../../tests/e2e/milestone-11.spec.mjs#L363) and [Tiled replacement](../../../../../tests/e2e/milestone-14.spec.mjs#L480). The two new scenarios passed twice more in each engine.
- Formatting, UI check at 163, nine policy tests and the full check passed, including Go and 108 Node tests. Biome informational diagnostics and the Vite chunk-size warning remain.

## Interaction failures

[Recorded observations](interactions.csv) separate normal selection from these two failures. Each occurred on the unmodified editor and persisted with all three alternatives. The [reproduction patch](interaction.patch) (Git blob `d495c6e0d563494d7b6a3df01f6bc1effecbdc96`) adds the two failing checks in a disposable copy. Their results are separate from the seven passing scenarios. No existing assertions or tolerances changed.

1. **Focus after suspension failed in both engines.** Focus (14,10) at 1920 × 1080, narrow to 1023 × 768 and restore at 1024 × 768. [Chromium](chromium-resume.png) and [WebKit](webkit-resume.png) restored DOM focus but the cell was entirely outside the viewport. Its top was at 853px and 841px respectively. A second 1024 → 1023 → 1024 pass left only 34% and 80% visible. [Desk focus restoration](../../../../../web/src/workbench/world.tsx#L959) uses preventScroll. Require the full focused cell to be visible after restoration without moving the scene camera.
2. **Escape during a held mouse drag failed in WebKit.** From a fresh selection, drag across the gap and press Escape before releasing. In [Chromium](chromium-escape.png) the button held focus and no cells remained pressed. In [WebKit](webkit-escape.png) the body held focus, four cells stayed pressed and release changed the brush to Sheet pattern. Both saved revisions were unchanged. At that point only the cell handled sheet cancellation. Require cancellation to clear the preview and preserve the previous brush through mouse release in both engines.

The patch and original captures document the initial failures. The two scenarios now run in the main test file. Leave the patch unapplied on the revised tree.

## Interaction retest

**2026-12-13 · First retest of the original two failures.** Tested the same base revision and environment as [above](#regression-results) with these uncommitted files. Each identifier is a Git blob from the tested source.

| File | Blob |
|---|---|
| [Sheet cell input](../../../../../web/src/workbench/sheet-palette.tsx#L159) | `9cd2c24d65a0c5b94c494e0c427858f728a157c3` |
| [Layer stack resize](../../../../../web/src/workbench/artwork-inspector.tsx#L118) | `0a6e2d1998b55c2faf36e2bb471febd5445fd48e` |
| [Sheet focus layout](../../../../../web/src/workbench/scene.css#L1291) | `7685b6298d894dc05154926d3e7d1c0f4b392d7a` |
| [Four sheet scenarios](../../../../../tests/e2e/sheet-pattern.spec.mjs#L69) | `a3c927360b65b0edbc746c4bcbf75bfe4fda8d88` |

The [original probes](interaction.patch) reproduced the failures on the base build and passed against the revised build. Both new regression tests also failed on the base build in **each** browser. The stronger Escape test exposed a second path in Chromium. With a pattern already selected, the desk also handled Escape and cleared that brush.

- [Focus after suspension](../../../../../tests/e2e/sheet-pattern.spec.mjs#L262). The cell now scrolls into view on keyboard focus or restoration. Pointer capture keeps the target stationary. During resize the layer stack scrolls only its own list, so revealing the active layer cannot scroll the inspector away from the cell. The grid reserves room for the existing focus outline and draws it above neighboring images. Both engines restored the whole cell with a solid 2px outline. The zoomed 1024 → 1023 → 1024 pass preserved the scene plane bounds. Neither pass changed the revision.
- [Held drag and keyboard Escape](../../../../../tests/e2e/sheet-pattern.spec.mjs#L300). Primary pointer down now focuses the captured cell without scrolling or letting WebKit move focus to the page. An active selection consumes Escape before the desk can clear the brush. Both engines cleared the four pressed cells and preview before release. Releasing immediately preserved the empty brush. Moving again before release and canceling a keyboard corner each preserved a previous 1 × 1 pattern. A fresh drag chose 3 × 2 and idle Escape cleared it. Undo stayed disabled and the saved revision stayed unchanged.

| After the fix at 1024 × 768 | Chromium | WebKit |
|---|---|---|
| Resume from 1920 via 1023, visible ratio 1 in both | [Focused cell](chromium-resume-after.png) | [Focused cell](webkit-resume-after.png) |
| Resume from 1024 via 1023, visible ratio 1 in both | [Zoomed scene](chromium-minimum-after.png) | [Zoomed scene](webkit-minimum-after.png) |
| Escape and release, zero pressed cells in both | [Canceled drag](chromium-escape-after.png) | [Canceled drag](webkit-escape-after.png) |

**24/24 scenarios passed per engine.** The seven original workflows, both regressions and all 15 [layer](../../../../../tests/e2e/artwork-layers.spec.mjs) and [stack](../../../../../tests/e2e/artwork-stack.spec.mjs) cases passed. The four sheet tests passed twice more per engine. Formatting, UI check at 163, all nine policy tests and the full check passed, including Go and 108 Node tests. Biome information and the Vite chunk-size warning remain.

This changes editor focus, scrolling and cancellation only. Placement, history, project data and MCP commands are unchanged. The tests still import via MCP and verify saved editor placement. The Button allowance, geometry assertions and tolerances are unchanged. Retention was pending at this first retest. Stock packaged macOS and Windows keyboard and pointer behavior, native focus recovery and physical touch cancellation remain unverified.

## Focus and cancellation follow-up

**2026-12-13 · #318 · S2 · M25-082 before sign-off.** All four additional [platform parity tests](../../../../../tests/e2e/sheet-pattern.spec.mjs#L367) failed on the [first revision](#interaction-retest) in both engines. All four passed after the changes below. Both builds used disposable Threadvale copies and the [same environment](#regression-results).

### Escape after leaving the grid

[Tab from the final cell to Current brush](../../../../../tests/e2e/sheet-pattern.spec.mjs#L396) with a drag or first keyboard corner pending. Previously Escape left six cells pressed during a drag and one pressed for a keyboard corner. A subsequent release over a tile could apply the canceled pattern. The desk also cleared a previously chosen brush on the keyboard path.

[Scene now asks the sheet to cancel](../../../../../web/src/workbench/scene-desk.tsx#L2119) before handling its own Escape shortcut. The [sheet clears both corners and the pointer ID](../../../../../web/src/workbench/sheet-palette.tsx#L54) only for a pending selection. In both engines the preview disappeared and zero cells stayed pressed. Focus remained on Current brush. Moving and releasing over a tile preserved the empty brush. Canceling the keyboard corner preserved the existing pattern. Both paths left Undo disabled and the saved revision unchanged. A fresh corner worked, and [the first Escape closed an open menu](../../../../../tests/e2e/sheet-pattern.spec.mjs#L451) before the second canceled the corner.

### Resizing with focus already on the cell

Focus (14,10) at 1920 × 1080. Shrink directly to 1024 × 768 or pass through 1023 × 1080 and resume at 1024 × 1080 before reducing the height. Neither final resize fires another focus event. [Observing the inspector](../../../../../web/src/workbench/sheet-palette.tsx#L67) keeps the focused cell visible across both paths without scrolling during a captured drag. In both browsers the visible fraction went from 0 to 1. The cell retained focus, its 2px outline and the saved revision.

| Route | Chromium before and after | WebKit before and after |
|---|---|---|
| Direct shrink | [Before](chromium-direct-before.png) · [After](chromium-direct-after.png) | [Before](webkit-direct-before.png) · [After](webkit-direct-after.png) |
| Continued resize after suspension | [Before](chromium-continued-before.png) · [After](chromium-continued-after.png) | [Before](webkit-continued-before.png) · [After](webkit-continued-after.png) |

### Tested revision

Base `6f68d312106fe11c4000f6329606adcd936d4962` on `codex/m25-318-update-from-png` plus the following files at the follow-up review. The [approval checks](#approval-checks) record the subsequent test change and final commit. The [earlier implementation patch](before-followup.patch) recreates the first retest build from that base. Applying it in an isolated copy reproduced the recorded source files byte for byte. To reproduce the four failures, use that copy with the latest sheet test and filter on `sheet cell focus follows resize|Escape outside the sheet`.

| File | Tested Git blob |
|---|---|
| [Sheet selection and visibility](../../../../../web/src/workbench/sheet-palette.tsx#L59) | `e1b20b0abeca9b5a1ea31ed880cbbd0764dd646b` |
| [Artwork inspector](../../../../../web/src/workbench/artwork-inspector.tsx#L813) | `cd1bc5367d856fb66bdbd4a3cba873b6b65789e2` |
| [Scene shortcuts](../../../../../web/src/workbench/scene-desk.tsx#L2119) | `b23bbe19f9fdeb236e84ee8dbad59b5d51692398` |
| [Existing sheet layout](../../../../../web/src/workbench/scene.css#L1291) | `7685b6298d894dc05154926d3e7d1c0f4b392d7a` |
| [Eight sheet scenarios](../../../../../tests/e2e/sheet-pattern.spec.mjs#L69) | `eb9175d9f3a009919bba0ef2a95b04a6318106af` |

**31/31 passed per engine.** The prior 24 scenarios, four new regressions and three [toolbar and popover checks](../../../../../tests/e2e/toolbar-keys.spec.mjs#L144) passed. All eight sheet tests passed twice more per engine. Formatting, UI checks at 163, nine policy tests and the full check passed including Go and 108 Node tests. Biome informational diagnostics and the Vite chunk-size warning remain. These changes affect only editor input and scrolling. The checker, allowances, existing tolerances, project operations and MCP behavior are unchanged. Packaged macOS and Windows input and physical touch cancellation still need verification.

## Approval checks

**2026-12-13 · [Owner approval](../../CARTQUILT_AUDIT_PROGRESS.md#m25-082-approval)** covers the implementation and the single sheet cell Button allowance in `6dddb1f18fd505d88c2a8e282a7583c4c2c99df3`. The four production blobs above match the commit. The final [sheet regression file](../../../../../tests/e2e/sheet-pattern.spec.mjs#L388) is `83ccd82b31e9d2cd4467ab40c81c27c0524ed560`.

The [intermediate WebKit capture](webkit-direct-intermediate.png) showed the scene at 700% during direct resize. The test now waits for the fitted 400% zoom at 1024 × 768 before capturing either resize path. The [settled WebKit capture](webkit-direct-after.png) matched both repeat runs byte for byte. The original full-cell visibility and focus assertions still apply. Three [M25-081 source links](../081/README.md#tested-change) now point to the launcher, the focus return target and the cell in this revision.

On the [same environment](#regression-results), Chromium and WebKit each passed 31/31 scenarios plus 16/16 repeated sheet cases. The UI checker matched 163 occurrences, all nine policy tests passed and the full check passed including Go and 108 Node tests. Packaged input and physical touch cancellation remain open.

## Reproduction

From the repository root with dependencies and Playwright browsers installed, run the following on the current implementation.

```sh
npm run check:ui
node --test tests/ui-policy.test.mjs
npm run check
for engine in chromium webkit; do
  npm run test:e2e -- --browser "$engine" --workers=1 --output ".local/m25-082-$engine" \
    tests/e2e/sheet-pattern.spec.mjs tests/e2e/scene-authoring.spec.mjs \
    tests/e2e/milestone-11.spec.mjs tests/e2e/milestone-14.spec.mjs tests/e2e/mcp-connections.spec.mjs \
    tests/e2e/artwork-stack.spec.mjs tests/e2e/artwork-layers.spec.mjs \
    tests/e2e/toolbar-keys.spec.mjs \
    --grep 'sheet patterns preserve|sheet drag and two|authors, copies and reopens|PNG launcher|reviews and replaces|deletes only the selected unused import|sheet cell focus|Escape cancels a held sheet|artwork-stack.spec.mjs|artwork-layers.spec.mjs|Escape outside the sheet|keyboard-only terrain editing|suspended command popovers|World and Scene toolbars leave native popovers'
  npm run test:e2e -- --browser "$engine" --workers=1 --repeat-each=2 \
    --output ".local/m25-082-repeat-$engine" tests/e2e/sheet-pattern.spec.mjs
done
```
