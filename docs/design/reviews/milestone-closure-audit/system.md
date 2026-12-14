# Shared controls, enforcement and bundle evidence

**M18 · Closure justified with tracked follow-up.** Eleven of twelve issue bullets verified. #259's first bullet is partial under the intended protection against fresh bypasses. The checker does enforce its named examples. The rendered header regression is fixed. **M25 · Keep open.** Its starting inventory is accurate and the four issues divide the work sensibly. No cleanup PR, review or closure event is linked to #317–320. Treat those criteria as prospective.

## Foundations

The GitHub completion events identify #286 → #258, #287 → #259, #288 → #260 and #289 → #261. There were no issue or PR conversation comments, formal reviews or review threads for these four pairs in the retrieved records. An author statement in a PR body establishes intent. It cannot establish independent approval. #286 changed six guidance or template files. I checked relative file destinations in AGENTS, the inventory, catalog, gallery guide, roadmap and decision log. All resolved locally. This check excludes remote targets and fragment navigation.

The [inventory](../../WORKBENCH.md) explicitly describes `e4c3fd0`. Use it for migration history. Current source paths below are relative to [web/src/workbench](../../../../web/src/workbench/).

| Contract | Production observation at 0918591 | Implication |
|---|---|---|
| Commands and empty states | `artwork-inspector.tsx:196–227` sends both the empty-list AddActionButton and the compact TooltipButton through addLayer and then returns focus to the active layer. `ui/controls.tsx` gives Button a safe default type and centers labeled variants through ControlLabel. | One command can serve two densities. Keep the explanatory empty-state action visible until content exists. |
| Validation | `ui/fields.tsx` forwards native constraints and refs. NumberField represents blank input as a non-finite numeric draft. CheckField sets the native mixed property. `ui/controls.css:126–178` gives fields a 32 px minimum, 4 px radius, explicit invalid edge and dashed disabled edge. | The field component supplies semantics. Its caller still owns error text, description links and the decision to enable Save. The gallery tests both invalid and corrected input. |
| Status | `world.tsx:1153` and `scene-desk.tsx:2304` share atomic, labeled SaveStatus. `ui/toast-region.tsx` only positions children. `ui/command-search.tsx` announces result counts and offers a specific no-match remedy. | A toast wrapper alone supplies neither announcement nor expiry. Verify each result at its caller. |
| Tabs, disclosure and toolbar | SegmentedChoice uses native radios. Disclosure uses native summary. `ui/toolbar.tsx` gives enabled commands one roving stop, filters nested popovers, tracks replacements and ignores repeated activation. Scene mode tabs remain a separate tablist. | Related commands and exclusive choices merit different key behavior. The [toolbar tests](../../../../tests/e2e/toolbar-keys.spec.mjs) exercise transitions that a static control gallery cannot. |
| Dialogs and focus | `ui/use-native-dialog.ts` delegates containment to the modal and guards cancellation during pending work. `ui/use-dialog-trigger.ts` restores a surviving target. Narrow suspension in `world.tsx:944–962` still exempts the switcher by CSS class. | Keep the [existing #134](https://github.com/cliffom/cartquilt/issues/134) for the coupling between CSS and suspension. It specifies the recovery tests. No additional issue for this. |
| Type and spacing | The theme uses paired ink, accent, danger and disabled states. Inspector headings and disclosure labels share 13 px, weight 600 and an 8 px chevron inset. The field edge changed from #536460 to #748983. Against #202829 that raises calculated contrast from about 2.40 to 4.04. | More consistent hierarchy and alignment, with remaining local overrides. The [inspector evidence](../m21-275/) and [browser assertions](../../../../tests/e2e/inspector-layout.spec.mjs) cover named pairs, scroll gutters and focus. They cannot establish every surface or OS text scaling. |

## Gallery

[Gallery source](../../../../web/src/gallery.tsx) imports production actions, search, toolbar, fields, focus handling and styles. It uses separate sample data. The original [control-gallery.spec.mjs](../../../../tests/e2e/control-gallery.spec.mjs) passed in both engines. It checks viewport containment at four sizes, then most behavior at 1024. It covers reversible commands, segmentation, mixed checkboxes, invalid input and repair, focus modality, disabled explanation, removal fallback and search. It lacks a complete modal, save lifecycle and transient failure sequence. The real editor tests remain essential. Inspection of the gallery test history found the former Details checked assertion retained via a named locator and additional focus and geometry assertions.

I copied the test to an isolated archive and added only the following line immediately before its first primary background assertion.

```js
await page.addStyleTag({content:'.ui-action[data-variant="primary"]{background-color:red !important}'})
```

Both engines failed at that assertion after 5 s. Expected `rgb(196, 223, 160)`, observed `rgb(255, 0, 0)`. This is a successful negative control. It proves sensitivity to that property. A Vite build with `write:false` and a `generateBundle` inspection of every chunk found zero gallery IDs across 218 module entries. No gallery HTML, fixture “Pump House 32” or gallery heading shipped.

## Command menus

For both revisions I built release binaries from separate Git archives and opened disposable Lockkeeper’s Crossing copies with one Arrival entrance. Start in Sluice Walk, wait for fonts, hover until the tooltip appears, click, measure both rectangles, focus the first item and press Escape. After the last size click Export then Export to Tiled and read the ZIP. Host was macOS 27.2.1 arm64, Playwright 1.64.1 headless Chromium 156.0.8078.4 and WebKit 27.2, DPR 1. [Raw results](ui-menus.json) include both launchers, compact selection when present, focus and manifest digest. The entrance shifts Export 33 px left from the original review's no-entrance wide example.

| CSS viewport | Export trigger x | Original popup x, Chromium / WebKit | Current x, both | Current header gap, both commands |
|---|---:|---:|---:|---:|
| 1024 × 768 | 557 | 0 / 557 | 383 | 4 |
| 1280 × 800 | 794.2 | 0 / 794.2 | 620.2 | 4 |
| 1440 × 900 | 921 | 0 / 921 | 747 | 4 |
| 1920 × 1080 | 1401 | 0 / 1401 | 1227 | 4 |

| Original Chromium | Current Chromium |
|---|---|
| [![Menu at left edge](ui-e4c3fd0-chromium-Export.png)](ui-e4c3fd0-chromium-Export.png) | [![Menu under Export](ui-0918591-chromium-Export.png)](ui-0918591-chromium-Export.png) |

All 16 current header openings overlapped the correct trigger, fit on screen, suppressed the originating tooltip and restored focus. The two-action clean archive at 1920 contained the exact saved revision in the TMJ in each engine. The [original archived before](../scene-popovers/before.png) and [after](../scene-popovers/after.png) agree with the independent Chromium result. The current CSS applies both anchor coordinates and the reset in one rule. The existing [command test](../../../../tests/e2e/scene-command-menus.spec.mjs) enforces horizontal overlap but would tolerate minimal overlap. The observed right edges align fully.

[Compact Selection options](ui-compact-selection.png) was independently measured at 1024. It also anchors and returns focus, with a 5 px gap. Its tooltip still has a layout box behind the top-layer menu in both revisions and engines. The screenshot shows a narrow strip above the menu. There is no evidence of an obscured command. Expanded widths present direct actions. Keep this adjacent case in S2. The header menus satisfy #261. The broader CQ-03 suggestion of a direct return-to-Save link was omitted. The draft text and ordinary scoped Save remain available after dismissal. A second actionable save path inside a saved-only export menu would need a demonstrated benefit.

## S1 · The checker misses real control states and can reuse a changed control identity

**Architectural or maintenance debt · P2 · M · high confidence · nonblocking for creator preview.** M18 #259 / PR #287, CQ-22. Extend M25 #317 and #319. They cover inventory protection and state consolidation but do not explicitly require the following fixtures.

**Reproduce.** From the repository root with dependencies installed, run `node docs/design/reviews/milestone-closure-audit/ui-audit.mjs`. This [read-only script](ui-audit.mjs) supplies in-memory sources to the unmodified checker. [Recorded output](ui-policy.json) includes the source and exact responses for all 29 samples. The `review` field expresses whether a design reviewer should inspect the pattern. Other lints can reject independent issues in these small fragments.

- Aliased primitives, namespaces, literal div/span roles, nested hover, focus removal, direct action padding and OKLCH declarations produced actionable diagnostics. Shadowed symbols, outer grid placement, container `:has()` and URL fragments passed. An extra or obsolete occurrence failed. An obsolete key reports caller identity without a line number, reasonable when the caller has been deleted.
- Replacing a nested “Inspect” with “Remove” while retaining `key={id}` yielded no violation. `scripts/check-ui.mjs:31–50` omits nested content once it has identifying attributes. A change in meaning can survive even under exact multiset comparison. This is a fixture, with no evidence of intentional bypass in production.
- Checked and current buttons, checked inputs and summary hover were missed. Compare `scene.css:84,677` and `world.css:485` with `scripts/check-ui.mjs:129–151,199–213`. These are real local states absent from the 42 declarations. Class-only focus rules such as `world.css:374` require caller inspection. Literal red passed while quoted CSS content '#123' was misidentified as a color. A re-export of the public ActionButton produced the indirect-import warning. This last result may be intentional to discourage barrels. Dynamic imports, inline color, nonliteral role and section roles are outside the documented structural coverage.
- CI runs Biome's restricted-element rule separately from check:ui, then the policy tests during npm test. The current comparison reads the checked-in baseline. It cannot establish that a matching addition to code and baseline received approval.

**Expected and acceptance.** A maintainer should be able to tell when a new special case needs review. Under #317 add tests for nested static labels with retained keys and quoted content. Under #319 test checked/current/summary states against genuine layout-only examples. Require a review signal for changed identities, detect those states and leave quoted text alone. Address matching production rules before tightening the gate. Keep existing guards and allowances intact during investigation. Use reviewer inspection for dynamic behavior and caller-specific classes. This reduces quiet drift without a general CSS evaluator.

## S2 · Maintenance needs a review record and shared ownership of recurring appearance

**Already documented follow-up · P2 · L across four existing issues · high confidence · ongoing maintenance.** CQ-03 and CQ-22, M18 #258–261 / PRs #286–289, M21 #272 and #275 / PRs #305 and #306. Destination [M25](https://github.com/cliffom/cartquilt/milestone/25). No replacement milestone. Preserve specialized rendering during cleanup.

**Reproduce.** Run the S1 script and `npm run check:ui`. Inspect the matching call sites and compare `git diff d26ad0b 0918591 -- scripts/ui-exceptions.json`. The independent source pass counts direct opening tags and parses CSS declarations for this checkout's syntax. It reconciles every file/line occurrence, including multiplicities, against the checker. All 164 baseline keys are unique. The 179 at PR #287 declined by 15 with no added keys. This demonstrates actual retirement. It does not measure every possible style inconsistency or approval.

| Starting group at 0918591 | Count | Disposition to require |
|---|---:|---|
| Button | 37 | #318 review ordinary actions first. `viewport-zoom.tsx:23–40` mixes native title on ± with TooltipButton on Fit. `scene-desk.tsx:2219` uses Button for format actions. Compare shared plain actions and disabled reasons. |
| DialogSurface | 2 | #318 preserve GBC panel semantics and Playtest Info's own dismissal and input sequence. |
| DisclosureSurface | 2 | #318 check World scene actions and Scene View independently. Retain direct use when native details and custom menu behavior justify it. |
| Control appearance | 42 | #319 covers Scene 24, World 12, workbench 2, tile browser 2 and manage imports 2. Include S1's real equivalents in the same review. |
| Literal declarations | 81 | #320 covers World 32, Scene 30 and workbench 19. Count each declaration once, even for gradients or overlap with interaction styling. |

**Impact and acceptance.** A creator currently encounters small differences in disabled help and menu surfaces. A maintainer can change the World menu class and affect Scene and the gallery. `ui/controls.tsx:168–174` supplies popover behavior while `world.css:486–496` supplies its shared-looking surface. `scene-selection-toolbar.tsx:66–84` has separate markup and `scene.css:329–345` handles its geometry. The menu's vertical toolbar and command focus deserve preservation.

1. Start #317 now and finish it last. Assign a maintainer per group and a reviewing role. Link each key to removal or justification, regression, review decision and revisit condition. Approval is not established by a merge event.
2. Triage #318 before moving CSS. Distinguish generic commands from spatial hit testing, thumbnails, held controller inputs and the shared tooltip wrapper. Preserve pointer, focus, repeated keys, Escape, suspension and fallback in real projects.
3. In #319 move recurring menu surface and states to their shared owner. Confirm that Selection options hides the opener tooltip while open at minimum size. Keep its vertical arrow handling and collapse/expansion focus. Check the gallery and real callers across both engines, all four sizes and affected packaged hosts.
4. In #320 compare bright, dark and monochrome scenes at integer fit before and after moving colors. Separate domain graphics from error, focus, surface and status tokens. Keep selection visible and pixel edges intact. Reconcile removed and retained totals to 164 without regenerating the baseline. Report later discoveries separately.

## S3 · The published startup procedure no longer reaches Artwork

**Test or evidence gap · P3 · XS · high confidence · pre-existing · no user-facing release block.** No original CQ issue. M13 #211 / PR #222, followed by the tab layout in PR #250. No open issue covers this selector. Include in the next release evidence task, outside M25. [Bundle procedure](../../../editor-bundles.md) and [script](../../../../scripts/benchmark-editor-startup.mjs#L74).

**Reproduce.** After building the production executable as `cartquilt`, run `node scripts/benchmark-editor-startup.mjs 3` on either audited revision. Both failed after 10,000 ms waiting for a button named by `/^Editing mode: Blockout/` on line 74. The real mode controls are tabs. This prevents repeating the timing evidence even when the normal CI size report passes. It occurred before the seven milestones.

**Independent measurement.** I used two isolated Git archives, identical installed dependencies, Node 24.22.1, Go 1.27.5, macOS arm64, Vite 8.4.0, `npm run build`, `go build -tags release -o cartquilt ./cmd/cartquilt` and `node scripts/measure-editor-bundle.mjs --modules`. A temporary diagnostic copy selected the exact Artwork tab instead of the obsolete two-button sequence. All readiness and request collection logic was retained. [Measurements](ui-startup.json) include the unmodified script failure, five diagnostic runs per revision, request paths from run one and summaries. Cold headless Chromium, 1200 × 800, new service and project per run, ordinary caching thereafter.

| Metric | e4c3fd0 | 0918591 |
|---|---:|---:|
| Entry JS bytes, raw / gzip | 636,048 / 196,965 | 700,254 / 217,620 |
| Entry CSS bytes, raw / gzip | 87,563 / 17,225 | 94,817 / 18,625 |
| 24 embedded files, raw / summed gzip | 962,511 / 445,883 | 1,035,494 / 468,510 |
| Launcher median and range, ms | 42.3 (39.1–60.8) | 62.0 (43.1–91.2) |
| Open median and range, ms | 84.8 (83.4–87.3) | 88.3 (82.0–108.3) |
| First Play median and range, ms | 54.0 (36.2–61.8) | 54.0 (38.9–65.6) |

Both entries have five dynamic import paths and no static chunk imports. All ten executions made 19 requests and no further JS or CSS request at Scene or Play. Startup JS grew 10.1% raw. Concurrent test load, sequential build ordering and the small sample limit latency inference. The evidence supports monitoring entry growth. It gives no convincing case for adding a first-Play loading boundary. The largest first-party module remains Scene Desk, 102,165 → 109,310 rendered bytes before final minification. The build includes no Zustand dependency.

**Expected and acceptance.** Use the shared mode selector or its role contract. A clean build must complete three or more runs from the documented command and record requests, focused Play, medians and ranges. Include a lightweight invocation when the measured navigation changes. Avoid imposing a latency threshold from this sample.
