# Acceptance ledger

The [CSV](traceability.csv) has one row per original acceptance statement, followed by one per GitHub checkbox. GitHub uses three checkboxes per implementation issue. Multiple conditions in a checkbox share a verdict. Observations and gaps distinguish the parts that worked. An active maintenance item is assessed only on evidence already available. Presentation boundaries and regression evidence are separate from user outcomes.

Source shorthand is relative to web/src/ or web/src/workbench/. Bare browser names mean tests/e2e/NAME.spec.mjs. “walk” is the [independent diagnostic](browser/walk.spec.mjs). Evidence folders beginning with m are relative to [reviews](../). See the [test outcomes](browser/tests.csv), [workbench](system.md), [navigation](navigation.md) and [desktop](desktop.md) records.

## Original acceptance statements

### CQ-01 · Show what Save actually covers · P1

**Original acceptance**<br>
saving one of three dirty tabs identifies the saved target, marks the remaining two without hue, preserves their history, and each switcher link opens its actual draft. A draft in another room stays discoverable. A failed save names the target and retains focus or offers a focused remedy.

**VERIFIED** · [#262](https://github.com/cliffom/cartquilt/issues/262)<br>
Scoped receipt, non-color dirty marks and both keyboard links verified. Same-name other-room switcher identified by ID. Injected failure retained focusable retry and history. World detour after conflict loses remedy (R1), separate from ordinary failed-save retry.<br>
Follow-up coverage · None for R1

### CQ-02 · Compare and resolve in the room · P1

**Original acceptance**<br>
the row-1 trial highlights x=4…7 as contested, retains saved x=8, supports either choice without repainting and revalidates after a third write. Defer changes no bytes. Undo of the merged edit uses the newest pre-merge baseline and cannot undo another writer’s unrelated work.

**VERIFIED** · [#267](https://github.com/cliffom/cartquilt/issues/267), [#280](https://github.com/cliffom/cartquilt/issues/280)<br>
Four contested cells, individual and all-one-side choices, retained x=8, rejected stale third write and newest-baseline Undo verified. Defer/download wrote no bytes. R1 weakens resumption after leaving Scene. Ambiguous structural edits remain comparison-only by design.<br>
Follow-up coverage · None for R1

### CQ-03 · Put the export menu under its button · P1

**Original acceptance**<br>
the menu overlaps the trigger horizontally, sits 4–8 px below unless flipped, and stays on screen in both engines at all four sizes. Assert rectangles, focus return, archive revision and retained drafts. Check entrance and selection menus independently.

**VERIFIED** · [#261](https://github.com/cliffom/cartquilt/issues/261), [#263](https://github.com/cliffom/cartquilt/issues/263)<br>
16 current header openings across two engines and four sizes. Full containment, aligned edges, 4 px gap, Escape return and exact ZIP revision. Compact selection separately 5 px. Retained draft confirmed. Minor Selection tooltip edge under S2. Save link was a proposal, ordinary scoped Save remains after dismissal.<br>
Follow-up coverage · #319 adjacent

### CQ-04 · Turn missing spawn into a placement action · P1

**Original acceptance**<br>
Play → Place player spawn → valid tile → Play works from a blank Top Down room. Arrow keys and Enter work, invalid tiles explain the blocker and one Undo removes the spawn. Cancel restores the original mode. Logo and entrance starts retain their current rules.

**VERIFIED** · [#265](https://github.com/cliffom/cartquilt/issues/265)<br>
Blank top-down run, invalid foot contact and footprint messages, pointer and Enter, arrows, Escape to prior mode, one Undo and explicit Play. Logo/entrance paths retained. Unaided discovery unobserved (D3). Move player spawn gives a direct remedy instead of a separate Reveal step.<br>
Follow-up coverage · Closed #284 only

### CQ-05 · Let draft actors be inspected and positioned precisely · P1

**Original acceptance**<br>
place two → select either row → adjust Y by 1 px → undo adjustment → redo → save completes with one actor-batch write. Both instances are individually identifiable, draw order and footprints survive, and bad group bounds reject the entire change. Mirror the operation through MCP.

**VERIFIED** · [#269](https://github.com/cliffom/cartquilt/issues/269)<br>
Two provisional IDs. Chosen row Y +1 px, Undo/Redo, single write and identical MCP records. Bounds rejected together. Order and footprint checked across batch and receipt tests. Footprint editing still requires saved positions, explained at the field.<br>
Follow-up coverage · None needed

### CQ-06 · Treat creating a link as one intent · P1

**Original acceptance**<br>
cancelling any endpoint step leaves existing endpoints untouched, the new-room boundary is explicit, both IDs validate together, a failed reverse route saves neither direction, and reopening the arrow reveals the correct source trigger. Keep keyboard grid and numeric alternatives.

**VERIFIED** · [#279](https://github.com/cliffom/cartquilt/issues/279)<br>
Paired review validates both endpoint IDs, keyboard grids and numeric fields. Cancel retains separately saved room only. Invalid return rejected, reopen and replay identify correct triggers. Alternate standalone Add exit path remains ambiguous (N1). Paired workflow passes.<br>
Follow-up coverage · None for N1

### CQ-07 · Keep layers and brushes reachable together · P1

**Original acceptance**<br>
a 12-layer room and eight swatches at 1024 show the selected layer and two swatch rows simultaneously in normal painting state. Switching first ↔ last, dragging beyond the list and keyboard reordering reveal the result. Hidden, locked and empty states remain obvious.

**VERIFIED** · [#268](https://github.com/cliffom/cartquilt/issues/268)<br>
Twelve layers and eight swatches in view at minimum. Pointer alternation, keyboard and edge drag reveal, hidden/locked and empty cases passed. Readback verifies order and paint. Bounded list works without a splitter. No evidence of faster human completion.<br>
Follow-up coverage · None needed

### CQ-08 · Lead from a hardware warning to its contributors · P1

**Original acceptance**<br>
the Towpath trial reaches an identified actor within two actions of the highlighted peak, keeps camera X=96, recalculates 12 → 10 → 12 on edit/undo, labels the estimate, and never changes content just by inspecting. Match the same six IDs via `diagnostics`.

**VERIFIED** · [#270](https://github.com/cliffom/cartquilt/issues/270)<br>
Six IDs match stdio at camera X=96. From highlighted peak, one click or Tab and Enter selects contributor. No history until adjustment. Estimate 12 to 10 and back to 12. Allocation remains an estimate. Participant comprehension untested.<br>
Follow-up coverage · Closed #284 only

### CQ-09 · Make room navigation scale beyond thumbnails · P1

**Original acceptance**<br>
typing “pump 32” from either entry and pressing Enter opens the right ID without scrolling, Escape restores focus and camera, duplicate names expose disambiguation, and selecting a filtered room reveals it without silently losing filters.

**VERIFIED** · [#276](https://github.com/cliffom/cartquilt/issues/276)<br>
pump 32 from either desk, Enter opens correct ID. Duplicate labels, temporary reveal through filters, Escape focus and camera tested. N1 affects adjacent target lists, outside finder itself.<br>
Follow-up coverage · None for N1

### CQ-10 · Name the next undo and its target · P2

**Original acceptance**<br>
tooltip and accessible description match the next draft, persisted edit, resize or placement cancellation. Redo updates after undo, a new edit clears invalid redo, and one paired move remains one history entry.

**VERIFIED** · [#264](https://github.com/cliffom/cartquilt/issues/264)<br>
Next operation and target agree across hover, focus, preview cancellation, saved placement, resize and paired moves. Redo changes or clears correctly. Automatic reveal and after-action announcement were proposals. User can undo in a different mode.<br>
Follow-up coverage · None needed

### CQ-11 · Explain a brush that cannot paint · P2

**Original acceptance**<br>
both Enter and click without a tile explain the missing prerequisite without writing or adding history. A choice immediately restores the footprint and target. Locked, hidden and empty layers report distinct remedies.

**VERIFIED** · [#266](https://github.com/cliffom/cartquilt/issues/266)<br>
Click and Enter guide to palette. No write or history before real stroke. Selection restores preview, locked/hidden/missing layer and filtered search have separate recovery. Manual brush hover from #298 strengthens feedback.<br>
Follow-up coverage · Closed #297

### CQ-12 · Resume the last task when reopening a room · P2

**Original acceptance**<br>
an ordinary round-trip restores the mode, zoom, active layer and scroll position where still valid, explicit navigation overrides only its necessary fields, and navigation creates no revision or history entry.

**VERIFIED** · [#277](https://github.com/cliffom/cartquilt/issues/277)<br>
Two cameras, active tab and layer, scroll and explicit navigation verified. Missing-layer fallback did not write. Drag ending immediately before leaving covered by #315. R1 concerns recovery state specifically. Ordinary navigation keeps edit context.<br>
Follow-up coverage · None for R1

### CQ-13 · Give selection one meaning across modes · P2

**Original acceptance**<br>
V selects a valid subject, dragging it moves within its scope, M creates a rectangle in each applicable mode, and Escape cancels without mutation. The tooltip and shortcut reference agree. No tool shortcut fires in search or numeric input.

**VERIFIED** · [#271](https://github.com/cliffom/cartquilt/issues/271)<br>
All three modes support V select/drag and M bounded selection. Escape cancels, pointer and key behavior and hints agree. Search and numeric input protected. G intentionally remains mode-specific for compatibility. V is the consistent path.<br>
Follow-up coverage · None needed

### CQ-14 · Explain terrain and overlay semantics where they diverge · P2

**Original acceptance**<br>
a monochrome capture distinguishes all override states, moving the pointer into Cell info keeps its subject, and the explanation agrees with resolved collision for Top Down footprints, Platformer one-way surfaces and explicit overrides. Visibility changes remain revision-free.

**VERIFIED** · [#273](https://github.com/cliffom/cartquilt/issues/273)<br>
Grayscale distinguishes override shapes. Pointer transfer preserves inspected cell. Top Down footprint, one-way and explicit override reasons agree with effective collision. No revision change from overlay. Long explanations can truncate in footer. Full Cell info retained.<br>
Follow-up coverage · None needed

### CQ-15 · Say which version Play and export use · P2

**Original acceptance**<br>
painting over a spawn changes working Play, saved export still uses the saved spawn and both explain this before the author relies on the result. After saving, the draft qualifier disappears. Replay controls never shift when status changes.

**VERIFIED** · [#263](https://github.com/cliffom/cartquilt/issues/263)<br>
Changed spawn occupancy affects working Play and is explicitly excluded in saved ZIP. Saving clears qualifier. Replay layout tested through record and completion. Run saved route and interactive replay use different inputs. Recording stores input and entrance, no revision provenance. Suggestion beyond literal acceptance.<br>
Follow-up coverage · None

### CQ-16 · Separate project import feedback from the active brush · P3

**Original acceptance**<br>
changing modes removes stale success, retryable errors remain findable, no focus is stolen and a used pack opens its affected-scene list before replacement. Preserve current brush and camera.

**PARTIAL** · [#274](https://github.com/cliffom/cartquilt/issues/274)<br>
Import success clears, retry and focus intact. Brush/camera retained. Sheet pattern lists affected rooms before Apply. Duplicate room names make the affected list ambiguous (N1). Manage imports still lacks the proposed shortcut.<br>
Follow-up coverage · None for N1

### CQ-17 · Make “these actors” an explicit, inspectable reference · P1

**Original acceptance**<br>
two same-name Couriers resolve by ID, a changed selection invalidates a pending selection-relative proposal, and a draft-only ID returns an explicit blocker or an approved local staging path. Headless sessions cannot invent a current selection. A normal selection does not dirty the project.

**VERIFIED** · [#281](https://github.com/cliffom/cartquilt/issues/281)<br>
Two same-name actors resolved by ID, selection generation, room and revision invalidate stale moves. Draft-only references blocked. Sharing alone makes no change. Headless has no active selection. Actor acceptance met. Rectangle sharing is distinct future scope.<br>
Follow-up coverage · #236 area only

### CQ-18 · Distinguish proposed, local and externally saved edits · P1

**Original acceptance**<br>
equivalent outcomes hold for Blockout, Terrain and links. Hidden or stale candidates cannot commit. The editor and MCP reflect the same decision once. Dismissal restores the prior view, selection and human history. Show a clear scope on Ctrl/⌘+S or explain why it cannot accept.

**FAILED** · [#282](https://github.com/cliffom/cartquilt/issues/282), [#285](https://github.com/cliffom/cartquilt/issues/285)<br>
Replacement, hidden-window refusal, stale rejection, idempotent decisions, separate Save and dismissal recovery work in bounded examples. Sparse Blockout accepted with an undisclosed change outside the viewport in both decision paths (D1). Exact ID is insufficient evidence of complete review. Additional release hold D2. D5 affects the advertised tag.<br>
Follow-up coverage · #237 adjacent only

### CQ-19 · Give committed changes a reversible receipt · P2

**Original acceptance**<br>
an inverse preserves intervening unrelated changes, refuses a conflicting edit to the same actor, restores draw order and footprints, and creates one reversible result. Unsupported changes explicitly offer comparison without a false Undo promise. Keep receipts out of gameplay content.

**VERIFIED** · [#283](https://github.com/cliffom/cartquilt/issues/283)<br>
Supported actor batch reverts as a new guarded receipt after unrelated save, preserving footprints, order and other drafts. Same-target conflict refused. External save lists revisions and scope without a false inverse. Unknown changes offer summary comparison, no general visual diff or durable session log. No gameplay entity created for receipts.<br>
Follow-up coverage · None needed for supported batch

### CQ-20 · Shorten keyboard travel without hiding prerequisites · P2

**Original acceptance**<br>
keyboard users can reach the canvas in at most four Tabs from the active tab in the clean case, inspect every unavailable reason by arrow, and return from a menu with a visible ring. Test reverse traversal, macOS full keyboard access, forced colors and actual screen-reader announcements. Never move canvas focus during text entry.

**PARTIAL** · [#272](https://github.com/cliffom/cartquilt/issues/272), [#284](https://github.com/cliffom/cartquilt/issues/284)<br>
Three stops both ways, unavailable explanations, menu return, held-key handling and focused field ownership confirmed. Chromium forced-colors emulation exercised. Physical Full Keyboard Access and speech UNVERIFIED (D4). Selected mode loses visible distinction under forced colors (N2).<br>
Follow-up coverage · #319 for N2. No open host gate

### CQ-21 · Keep World export actionable at project scale · P2

**Original acceptance**<br>
two of 34 rooms can be chosen with clear-all plus two checks, Cancel and Export stay visible at 768 px, long names wrap, and zero picked disables Export. The archive contains exactly the selected stable IDs.

**VERIFIED** · [#278](https://github.com/cliffom/cartquilt/issues/278)<br>
Clear all plus two checks, no zero-choice export. Footer and cancel remain in viewport, long names wrap. Stable IDs and two TMJs verified against MCP. Scoped bulk controls meet need without requiring a particular tri-state widget.<br>
Follow-up coverage · None needed

### CQ-22 · Consolidate contrast, sizes and section grammar · P3

**Original acceptance**<br>
the two desks share a disclosure primitive, chevrons align at the trailing inset, adjacent field groups have ≥8 px separation, and keyboard, hover, selection and unavailable states are distinguishable on all editor surfaces. Verify painted labels and scroll gutters in both engines.

**PARTIAL** · [#275](https://github.com/cliffom/cartquilt/issues/275), [#272](https://github.com/cliffom/cartquilt/issues/272)<br>
Shared Disclosure, trailing 8 px inset, representative field gaps at least 8 px, scroll/paint and ordinary hover, focus, pressed and unavailable states checked in both engines. All-surface state claim fails under forced colors (N2). Remaining style exceptions S1/S2 are risks, not 164 visual defects.<br>
Follow-up coverage · #317–320, make N2 explicit in #319

## Milestone 18

### [#258](https://github.com/cliffom/cartquilt/issues/258) · Define component ownership and audit workbench controls

[#286](https://github.com/cliffom/cartquilt/pull/286) · [0c3fde7](https://github.com/cliffom/cartquilt/commit/0c3fde7919be6d3725af9b4bac8fb99059657d72)<br>
**Relevant outcomes** · CQ-22<br>
**Source** · AGENTS.md, docs/design/WORKBENCH.md, docs/DESIGN-GUIDELINES.md, .github/pull_request_template.md, docs/decisions/README.md:581<br>
**Tests** · tests/e2e/artwork-layers.spec.mjs, scene-command-menus.spec.mjs, scene-toolbar.spec.mjs<br>
**Evidence** · 0c3fde7, system.md § Foundations

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Trace Add layer, Export and save state to the library and identify consolidation work. Verify documentation links and run npm run check. No runtime changes. | **VERIFIED** Traced shared addLayer callback, Export trigger and both SaveStatus instances. Local link targets resolve. npm run check passed. #286 changed six documentation or template files only. | None observed | None |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** PR and diff confirm documentation only. No new authored action. | None observed | None |
| 3. Distinguish current rules from proposed enforcement. | **VERIFIED** Decision and contracts distinguish review from mechanical lint. #287 subsequently supplied the checker. | None observed | None |

### [#259](https://github.com/cliffom/cartquilt/issues/259) · Reject new control bypasses in the UI check

[#287](https://github.com/cliffom/cartquilt/pull/287) · [d26ad0b](https://github.com/cliffom/cartquilt/commit/d26ad0ba64b4307ae07c1aaf48579e504ec9e1e5)<br>
**Relevant outcomes** · CQ-22<br>
**Source** · scripts/check-ui.mjs:31–261, scripts/ui-exceptions.json, biome.json, package.json, .github/workflows/pr-checks.yml:49<br>
**Tests** · tests/ui-policy.test.mjs, ui-audit.mjs<br>
**Evidence** · d26ad0b, ui-policy.json, system.md S1

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Exercise passing composition, aliases, disallowed overrides, permitted layout, and expired or expanded exceptions. Fail with location and remediation. Avoid production dependencies. | **PARTIAL** Passing composition, aliases, nested overrides, stale and duplicate rejection confirmed. New diagnostics include file, line and remedy. Only dev dependencies added. | Nested replacement can reuse an identity. Current and checked states pass. Stale messages lack a numeric location. | M25 #317 and #319 adjacent. Add explicit probes. |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Tooling-only diff. No operation or runtime dependency changed. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Uses existing primitives as policy subjects and supplies nine regression tests. No visible feature change. | None observed | None |

### [#260](https://github.com/cliffom/cartquilt/issues/260) · Exercise production controls in a development gallery

[#288](https://github.com/cliffom/cartquilt/pull/288) · [6f052f9](https://github.com/cliffom/cartquilt/commit/6f052f9baa0ecd94d9e9d71c363d78599d8d91e8)<br>
**Relevant outcomes** · CQ-22<br>
**Source** · web/gallery.html, web/src/gallery.tsx, web/vite.config.mjs<br>
**Tests** · tests/e2e/control-gallery.spec.mjs, helpers/workbench-layout.mjs<br>
**Evidence** · 6f052f9, docs/design/CONTROL-GALLERY.md, system.md § Gallery

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Exercise keyboard and pointer behavior in both engines. Prove visual checks detect a deliberate difference. Verify no gallery entry or code ships. Avoid a second implementation of any component. | **VERIFIED** Pointer and keyboard scenarios passed in both engines. Both rejected an isolated red primary action. No gallery module among 218 production module entries. | None observed | None |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Standalone dev page owns local samples only. Production controls imported directly. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Fixtures reuse actual controls and focus behavior. New dev page has a focus capture and regression. No prior gallery. | None observed | None |

### [#261](https://github.com/cliffom/cartquilt/issues/261) · Anchor Scene Export and entrance actions to their launchers · CQ-03

[#289](https://github.com/cliffom/cartquilt/pull/289) · [39eedc0](https://github.com/cliffom/cartquilt/commit/39eedc0f8cdd056782cd8cbf73daa335aed35adf)<br>
**Relevant outcomes** · CQ-03<br>
**Source** · web/src/workbench/scene-desk.tsx:2201–2279, ui/controls.tsx:168–174, ui/controls.css:260–275<br>
**Tests** · tests/e2e/scene-command-menus.spec.mjs, artwork-import-export.spec.mjs, playtest-replay.spec.mjs<br>
**Evidence** · 39eedc0, docs/design/reviews/scene-popovers, ui-menus.json

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Show the failure first. Require horizontal overlap, 4–8 px below unless flipped, full on-screen placement, hidden opener tooltip, Escape focus return and two-action clean export. Check both engines at 1024×768, 1280×800, 1440×900 and 1920×1080. | **VERIFIED** Old Chromium Export x=0 at all widths. All 16 current header menus meet overlap, viewport, tooltip, 4px gap and Escape. Clean two-click Tiled exports contained the exact saved digest in both engines at 1920. | Two-action readback sampled at 1920. Compact Selection options is separate. | M25 #319 for adjacent visual behavior |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Header menu anchoring and tooltip suppression only. No new export or gameplay operation. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Shared CommandPopover, TooltipButton and Fieldset with before/after evidence and a cross-engine geometry regression. | None observed | None |

## Milestone 19

### [#262](https://github.com/cliffom/cartquilt/issues/262) · Identify saved and outstanding scene targets · CQ-01

[#291](https://github.com/cliffom/cartquilt/pull/291) · [b57a16c](https://github.com/cliffom/cartquilt/commit/b57a16cbe50cb12a1f0e4dc2adc14600f0a68719)<br>
**Relevant outcomes** · CQ-01<br>
**Source** · web/src/model.ts:1155, workbench/scene-desk.tsx:1895,2305, save-status.tsx, project-picker.tsx, world.tsx:357<br>
**Tests** · draft-targets, scene-history, project-picker, walk: cross-target readback<br>
**Evidence** · m2-262/ and browser suite ledger

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Save one of three drafts. Identify the two remaining targets without color, open each by keyboard and retain history after failure. | **VERIFIED** One Sprites save leaves two named starred tabs. Switch links restore keyboard focus by room ID. Injected 400 retains Undo/Redo and saved snapshot. Combined run reopened all three after separate saves. | Separate persistence of the conflict remedy fails across World (R1). Immediate scoped result verified. | None for R1 |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** SceneDocument targets drive status, local navigation and picker. No broader write. HTTP readback and MCP actor parity checked. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** SaveStatus, ActionButton, tablist, WorkbenchDialog. Before/after in m2-262/ and browser suite ledger. | None observed | None |

### [#263](https://github.com/cliffom/cartquilt/issues/263) · Identify draft Play and saved Export inputs · CQ-15, CQ-03

[#294](https://github.com/cliffom/cartquilt/pull/294) · [a6cde17](https://github.com/cliffom/cartquilt/commit/a6cde1768ee57286fc1114237b27ab7116d5aa2a)<br>
**Relevant outcomes** · CQ-03, CQ-15<br>
**Source** · web/src/playtest.ts:28, workbench/play-inputs.ts:8, scene-desk.tsx:1908,2199, world-controls.tsx:48<br>
**Tests** · play-inputs, playtest-replay, partial-delivery, tests/play-inputs.test.mjs<br>
**Evidence** · m2-263/ and browser suite ledger

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Play over a changed spawn. Inspect the archive, verify excluded edits remain open, then save and confirm the message clears. | **VERIFIED** Painting across spawn prevents draft Play. Parsed TMJ has saved revision and spawn at (16,16) px, no new terrain. Draft survives and qualifier clears after save. Replay geometry stable. | Recording origin is separate from this acceptance test. No source revision in PlaytestRecording. | None |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Capture and qualifier traverse the same reachable graph. Disconnected, linked Logo artwork and preview-only inputs excluded as specified. Saved route and export still use saved data. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** CommandPopover, TooltipButton, SettingsPlayActions. Before/after in m2-263/ and browser suite ledger. | None observed | None |

### [#264](https://github.com/cliffom/cartquilt/issues/264) · Describe the next Undo and Redo from history · CQ-10

[#292](https://github.com/cliffom/cartquilt/pull/292) · [17bec9c](https://github.com/cliffom/cartquilt/commit/17bec9c4b9047e51e0d0ec2eeedfc0cc39b12c5c)<br>
**Relevant outcomes** · CQ-10<br>
**Source** · web/src/model.ts:1758, workbench/scene-desk.tsx:1604, web/src/history-refresh.ts<br>
**Tests** · scene-history, milestone-11, actor-receipt, sprite-placement, tests/model.test.mjs<br>
**Evidence** · m2-264/ and browser suite ledger

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Switch modes and predict both commands. Preserve one undoable operation for paired terrain and artwork. | **VERIFIED** Floor paint named from Sprites, new edit branches Redo. Resize, placement preview cancellation and committed placement have different names. Artwork + Blockout moves undo together. | None observed | None |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Labels consume SceneDocument history and pending preview, preserving chronological commands. Paired saved data and MCP traversal checked. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** TooltipButton, history group, unavailable reasons. Before/after in m2-264/ and browser suite ledger. | None observed | None |

### [#265](https://github.com/cliffom/cartquilt/issues/265) · Offer spawn placement after a blocked first Play · CQ-04

[#295](https://github.com/cliffom/cartquilt/pull/295) · [dfe0dc2](https://github.com/cliffom/cartquilt/commit/dfe0dc2a454ef3394f1be4d189917b80ecce7e26)<br>
**Relevant outcomes** · CQ-04<br>
**Source** · web/src/workbench/scene-playtest.tsx, scene-desk.tsx:372–406, web/src/playtest-spawn.ts<br>
**Tests** · first-play, playtest-replay, playtest-traversal, walk: from blank to saved start<br>
**Evidence** · m2-265/ and browser suite ledger

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Reach Play by pointer and keyboard. Reject invalid cells. Escape restores focus without editing. | **VERIFIED** Pointer and keyboard placed start, blocked tile and footprint explained. Escape restored Play and prior Artwork/World. One Undo removed marker. Fresh Millrace reached (40,32) px. | None observed | None |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Same marker operation and collision check. Stdio apply_blockout moved blocked Platformer spawn, matched ID/label, rejected stale repeat. Logo and entrance rules separate. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** WorkbenchDialog, ActionButton, MarkerPlacementGrid and footer. Before/after in m2-265/ and browser suite ledger. | None observed | None |

### [#266](https://github.com/cliffom/cartquilt/issues/266) · Explain the missing tile when a brush cannot paint · CQ-11

[#293](https://github.com/cliffom/cartquilt/pull/293) · [a89702e](https://github.com/cliffom/cartquilt/commit/a89702efa29459a4f9ec72083fd0931ee0097395)<br>
**Relevant outcomes** · CQ-11<br>
**Source** · web/src/workbench/artwork-inspector.tsx:634, scene-desk.tsx, scene-viewport.tsx<br>
**Tests** · artwork-prerequisites, artwork-painting, scene-authoring, artwork-stack<br>
**Evidence** · m2-266/ and browser suite ledger

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Try click and Enter with no tile, select one and paint. Only the real stroke creates history. | **VERIFIED** Click and Enter invoke the picker. Held Enter does not paint. First valid mark alone creates history and saved tile. Hidden, locked, filtered and empty states distinguish remedies. | None observed | None |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Prerequisite focus and preview precede local stroke. No new tool semantics. Manual and Terrain paint parity exercised through mcp-connections. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Existing palette buttons, field feedback, canvas description and status. #298 later added manual hover preview. Before/after in m2-266/ and browser suite ledger. | None observed | None |

### [#267](https://github.com/cliffom/cartquilt/issues/267) · Compare conflicting scene drafts on the same canvas · CQ-02

[#296](https://github.com/cliffom/cartquilt/pull/296) · [ae42eed](https://github.com/cliffom/cartquilt/commit/ae42eedb11d703c5f4f032542ae8fb5fb932376d)<br>
**Relevant outcomes** · CQ-02<br>
**Source** · web/src/workbench/conflict-review.tsx:28–134,320, scene-desk.tsx:268,519,1724,3198, draft-download.ts<br>
**Tests** · artwork-saving, blockout-saving, blockout-resolution, walk: resume deferred conflict via World<br>
**Evidence** · m2-267/ and browser suite ledger

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Exercise a real second writer. Keep both versions and the camera after defer, change no saved bytes and verify the recovery copy. | **PARTIAL** Matched camera, real writers, intact recovery JSON and unchanged saved bytes on Defer. Same-desk resume works. World round-trip loses both the warning and review until Save fails again. | R1. Both versions and view survive, but the user loses direct access after changing desks. | None. #134 concerns narrow suspension. |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Review is local, private draft stays private. Stdio second writer confirmed no accidental apply. #314 separately adds revision-checked resolution. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** WorkbenchDialog, SegmentedChoice, ActionButton, choice and download path. Before/after in m2-267/ and browser suite ledger. | None observed | None |

## Milestone 20

### [#268](https://github.com/cliffom/cartquilt/issues/268) · Keep the active layer and tile palette visible together · CQ-07

[#300](https://github.com/cliffom/cartquilt/pull/300) · [8fbe965](https://github.com/cliffom/cartquilt/commit/8fbe9651b2f2773e0aa4096ddb3b2fe5588a389c)<br>
**Relevant outcomes** · CQ-07<br>
**Source** · web/src/workbench/artwork-inspector.tsx:72–204, scene.css, scene-desk.tsx<br>
**Tests** · artwork-stack, artwork-layers, artwork-prerequisites, walk: matched capture<br>
**Evidence** · m20-268/ and browser suite ledger

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Alternate between the first and last layer ten times with two swatch rows visible. Preserve canvas fit. | **VERIFIED** Twelve layers, eight swatches, ten alternations, five keyboard moves and edge drag. Both rows accessible at 400%, inspector scroll 0. Order and saved tile IDs survived reopen. | Measured pointer travel is still substantial. No creator speed claim. | No remediation required for this AC |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Bounded list and scroll are view state. Whole-stack save unchanged, dense-artwork-saving exercises restore. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** TooltipButton, CommandPopover, AddActionButton, existing compound selector. Before/after in m20-268/ and browser suite ledger. | None observed | None |

### [#269](https://github.com/cliffom/cartquilt/issues/269) · Inspect draft actors and adjust positions by pixel · CQ-05

[#299](https://github.com/cliffom/cartquilt/pull/299) · [8939ec7](https://github.com/cliffom/cartquilt/commit/8939ec77bbcf7c7e20cf79bbff528becc4dae29e)<br>
**Relevant outcomes** · CQ-05<br>
**Source** · web/src/workbench/actor-inspector.tsx:29–163, scene-desk.tsx:1662, web/src/sprite-editing.ts, internal/project/actor_batch.go<br>
**Tests** · actor-inspector, sprite-tools, actor-removal, actor-receipt, tests/desktop-live.mjs<br>
**Evidence** · m20-269/ and browser suite ledger

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Place two actors with the same name, move one 1 px, undo and redo then save once. Check bounds, cancellation and persisted IDs. | **VERIFIED** Distinct provisional Couriers. First Y 48→49. Undo/Redo and one batch. Exact actor records reopened. Invalid group offsets rejected as a unit, Escape cancels. | None observed | None |
| 2. Include equivalent editor and MCP behavior, parity fixtures, and tool docs for authored changes. Cover stale revisions and retained drafts. | **VERIFIED** edit_scene edit-actors on twin manifest yields matching actors and rejects stale and out-of-range batches. Draft survives revision conflict. docs/codex-plugin.md workflow inventory covers saved actors. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** ActionButton rows, NumberField, explicit footprint prerequisite. Before/after in m20-269/ and browser suite ledger. | None observed | None |

### [#270](https://github.com/cliffom/cartquilt/issues/270) · Reveal contributors from a scanline warning · CQ-08

[#301](https://github.com/cliffom/cartquilt/pull/301) · [388703a](https://github.com/cliffom/cartquilt/commit/388703a5de30d22179c1bfb88cd16425d35cef2f)<br>
**Relevant outcomes** · CQ-08<br>
**Source** · web/src/workbench/gbc-diagnostics-panel.tsx:15, actor-inspector.tsx:94, web/src/gbc-diagnostics.ts<br>
**Tests** · gbc-contributors, gbc-sprite-diagnostics, tests/gbc-diagnostics.test.mjs<br>
**Evidence** · m20-270/ and browser suite ledger

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Reach a contributor within two actions, keep the camera stable, reduce the six-actor estimate from 12 to 10 and undo to 12. | **VERIFIED** Towpath at X=96. From highlighted peak one contributor click or Tab+Enter. Six matching IDs, 24 objects, line 120. Y 120→104 gives 12→10, Undo 12. Inspection alone left history empty. | None observed | None |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Local selection over working estimate. Saved diagnostics via stdio returned dockhand-1…6. Simulated allocation only. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** ActionButton, anchored panel, actor rows and pixel fields. Before/after in m20-270/ and browser suite ledger. | None observed | None |

### [#271](https://github.com/cliffom/cartquilt/issues/271) · Align selection and marquee shortcuts across scene modes · CQ-13

[#302](https://github.com/cliffom/cartquilt/pull/302) · [07f21f0](https://github.com/cliffom/cartquilt/commit/07f21f04e94ca8124644d86efebcc808efe4129c)<br>
**Relevant outcomes** · CQ-13<br>
**Source** · web/src/workbench/scene-desk.tsx, scene-viewport.tsx, scene-selection-toolbar.tsx, web/src/selection-command.ts<br>
**Tests** · selection-shortcuts, scene-authoring, sprite-tools, milestone-11<br>
**Evidence** · m20-271/ and browser suite ledger

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Verify pointer and key selection, Escape and one-step history in all three modes. Protect focused text fields. | **VERIFIED** V selects and drags, M encloses across modes. Escape, pointer and key movement, one-step history and focused search/invalid number ownership passed. G compatibility remains explicit. | None observed | None |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** View shortcuts reuse existing scene transactions. edit-actors and move-tiles parity remain in sprite-tools and mcp-connections. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** TooltipButton, common descriptors and existing marquee. Shortcut inventory in m20-271. Before/after in m20-271/ and browser suite ledger. | None observed | None |

## Milestone 21

### [#272](https://github.com/cliffom/cartquilt/issues/272) · Shorten keyboard travel through shared toolbars · CQ-20

[#305](https://github.com/cliffom/cartquilt/pull/305) · [a5caa31](https://github.com/cliffom/cartquilt/commit/a5caa31841ae1a6d0b7aadea1b7c81df3c8f71ae)<br>
**Relevant outcomes** · CQ-20, CQ-22<br>
**Source** · web/src/workbench/ui/toolbar.tsx, tooltip-button.tsx, scene-desk.tsx<br>
**Tests** · tests/e2e/toolbar-keys.spec.mjs, tests/e2e/scene-history.spec.mjs<br>
**Evidence** · docs/design/reviews/m21-272/, milestone-closure-audit/navigation.md

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Reach the canvas in at most four Tab stops without losing a command. Verify both directions and focus after closing menus. | **VERIFIED** Three Tab stops each way across all four desktop sizes. Arrow access and Escape restored the 2 px Selection options ring. | N2 concerns tab selection in forced colors. Physical input and speech remain open under CQ-20. | #319 (N2), #284 closed with host gates outstanding |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Roving focus stays local to the shared Toolbar. No authored command change. | None within criterion | None needed |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Toolbar, TooltipButton and native popovers. Before and after focus captures and keyboard cases cover removal and suspension. | None within criterion | None needed |

### [#273](https://github.com/cliffom/cartquilt/issues/273) · Explain effective collision and overrides at the cursor · CQ-14

[#304](https://github.com/cliffom/cartquilt/pull/304) · [b8691fe](https://github.com/cliffom/cartquilt/commit/b8691fe5ee085a4db076a560919e7adb20c42243)<br>
**Relevant outcomes** · CQ-14<br>
**Source** · web/src/workbench/cell-info.tsx, scene-viewport.tsx, blockout-renderer.ts, web/src/top-down-collision.ts<br>
**Tests** · tests/e2e/effective-collision.spec.mjs, tests/e2e/scene-collision.spec.mjs, tests/top-down.test.mjs<br>
**Evidence** · docs/design/reviews/m21-273/, milestone-closure-audit/navigation.md

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Compare solid and overridden cells against Play. Check keyboard access and monochrome visibility. | **VERIFIED** Square, ring, cross and top bar distinguish row 6 in grayscale on both engines. Play and saved MCP tests cover wall crossing, landing and footprint causes. | None within criterion | None needed |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Shared collision semantics. Real stdio inspect_scene and playtest agree after Save. Inspection left the project digest unchanged. | None within criterion | None needed |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Disclosure, existing status area and Cell info. Grayscale comparison, preview pixels and cursor retention regressions. | None within criterion | None needed |

### [#274](https://github.com/cliffom/cartquilt/issues/274) · Expire unrelated import feedback when editing resumes · CQ-16

[#303](https://github.com/cliffom/cartquilt/pull/303) · [b45f70a](https://github.com/cliffom/cartquilt/commit/b45f70a28cc489796ef06214ebe8ac109040d478)<br>
**Relevant outcomes** · CQ-16<br>
**Source** · web/src/workbench/scene-desk.tsx:536-564, manage-imports.tsx:153-185, tileset-update.tsx:8-20<br>
**Tests** · tests/e2e/import-feedback.spec.mjs, tests/e2e/milestone-11.spec.mjs, tests/e2e/milestone-14.spec.mjs<br>
**Evidence** · docs/design/reviews/m21-274/, milestone-closure-audit/navigation.md

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Import four tiles and switch modes. Only stale success disappears. Preserve focus, errors and current brush. | **VERIFIED** Four-tile notice cleared on input or mode change. Retry and uncertain-save errors persisted. Brush, active layer and camera survived. | N1 affects duplicate identities in the original replacement criterion. The issue itself covers message lifetime. | None for N1 |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Local notice lifecycle. Existing import and replacement writes retain Go validation. Separate stdio and browser previews agreed on changed cell. | None within criterion | None needed |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** ToastRegion and WorkbenchDialog. Before and after notice location, deletion recovery and delayed import tests. | None within criterion | None needed |

### [#275](https://github.com/cliffom/cartquilt/issues/275) · Consolidate inspector boundaries and disclosure states · CQ-22

[#306](https://github.com/cliffom/cartquilt/pull/306) · [dc51352](https://github.com/cliffom/cartquilt/commit/dc51352661986a9a1742f42cd04ad3582d41301f)<br>
**Relevant outcomes** · CQ-22<br>
**Source** · web/src/workbench/ui/controls.tsx, ui/controls.css, artwork-inspector.tsx, scene.css<br>
**Tests** · tests/e2e/inspector-layout.spec.mjs, tests/e2e/control-gallery.spec.mjs, tests/e2e/actor-inspector.spec.mjs<br>
**Evidence** · docs/design/reviews/m21-275/, milestone-closure-audit/navigation.md

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Check keyboard focus and selected state on light and dark art in both engines, without reducing fitted zoom or adding a toolbar row. | **VERIFIED** At 400% both engines showed selected actor frame over light and dark artwork and 2 px field focus. 48 px row and fitted 400–700% across four desktop sizes. | N2 outside normal color mode. All-surface CQ-22 exceeds the sampled issue criterion. | #319 |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Presentation only. No scene operation or revision change from expanding or switching sections. | None within criterion | None needed |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Disclosure and InspectorHeading, native fields and gallery. Painted Inter, 32 px summary and 8 px trailing inset reproduced. | None within criterion | None needed |

## Milestone 22

### [#276](https://github.com/cliffom/cartquilt/issues/276) · Find and reveal a room by name in World and Scene · CQ-09

[#310](https://github.com/cliffom/cartquilt/pull/310) · [2035fd6](https://github.com/cliffom/cartquilt/commit/2035fd62d8337d2392f03daf9a7f7c82b8d104ba)<br>
**Relevant outcomes** · CQ-09<br>
**Source** · web/src/workbench/room-search.ts, ui/command-search.tsx, world.tsx, scene-header-navigation.tsx<br>
**Tests** · tests/e2e/room-search.spec.mjs, tests/e2e/draft-targets.spec.mjs, tests/room-search.test.mjs<br>
**Evidence** · docs/design/reviews/m22-276/, milestone-closure-audit/navigation.md

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Find pump 32 without scrolling, open the right scene, and verify Escape restores prior focus and camera. | **VERIFIED** pump 32 opened pump-32 from both entries. Escape restored card focus and geometry. Annex second result opened pump-34. Filter tests retain region and floor. | N1 concerns subsequent exit selection and review outside the two specified search controls. | None for N1 |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Query and temporary reveal remain local. open_project and inspect_scene retain stable IDs and saved revision. | None within criterion | None needed |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** CommandSearch composes labeled Input and ActionButton. Before and after captures and regressions cover Escape and hidden rooms. | None within criterion | None needed |

### [#277](https://github.com/cliffom/cartquilt/issues/277) · Restore scene editing context on return from World · CQ-12

[#308](https://github.com/cliffom/cartquilt/pull/308) · [f352441](https://github.com/cliffom/cartquilt/commit/f352441867d8b58f415b334034a47312d59cf010)<br>
**Relevant outcomes** · CQ-12<br>
**Source** · web/src/model.ts:2000-2120, web/src/workbench/world.tsx, artwork-inspector.tsx<br>
**Tests** · tests/e2e/room-context.spec.mjs, tests/model.test.mjs<br>
**Evidence** · docs/design/reviews/m22-277/, milestone-closure-audit/navigation.md

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Round-trip through World with two different cameras and modes. Remove a remembered layer and verify safe fallback without revision changes. | **VERIFIED** Sprites resumed at 500% via a second room in Artwork. Two-camera, layer removal, locked fallback and Undo regressions assert exact saved project. | None within criterion | None needed |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Workspace owns per-room state. Explicit target wins. Live navigate_desktop mode behavior documented in docs/codex-plugin.md. No authored command change. | None within criterion | None needed |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Reuses mode tabs, title picker, layer and actor lists. Return captures and deleted-layer regression. | None within criterion | None needed |

### [#278](https://github.com/cliffom/cartquilt/issues/278) · Select a subset efficiently for World export · CQ-21

[#307](https://github.com/cliffom/cartquilt/pull/307) · [cc36153](https://github.com/cliffom/cartquilt/commit/cc36153b5fdedf15f5b4af3b849af3a33e95f19a)<br>
**Relevant outcomes** · CQ-21<br>
**Source** · web/src/workbench/world-handoff-dialog.tsx:43-185, room-search.ts, ui/fields.tsx<br>
**Tests** · tests/e2e/world-export.spec.mjs, tests/e2e/milestone-14.spec.mjs<br>
**Evidence** · docs/design/reviews/m22-278/, milestone-closure-audit/navigation.md

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Clear all, choose two rooms and verify only their IDs are in the export. Check keyboard, filtering and minimum viewport. | **VERIFIED** Clear all and two checks exported only pump-22 and pump-34 at 1024 × 768. One choice hidden. Excluded draft subsequently saved as five cells. | None within criterion | None needed |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Saved ZIP digest 40184cea… matched stdio export_world. Project digest unchanged. | None within criterion | None needed |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Shared matcher, CheckField and DialogActions. Old footer comparison and tests for keyboard, stale revision and zero choices. | None within criterion | None needed |

### [#279](https://github.com/cliffom/cartquilt/issues/279) · Preview both ends of a route and apply them together · CQ-06

[#309](https://github.com/cliffom/cartquilt/pull/309) · [7b53052](https://github.com/cliffom/cartquilt/commit/7b530524896034aa324bea717cdcf8b200238cf7)<br>
**Relevant outcomes** · CQ-06<br>
**Source** · web/src/workbench/world-edit.tsx, world-service.ts:488-524, internal/project/connection_pair.go, internal/editor/project_routes.go:235-239, internal/mcpserver/server.go:196-215<br>
**Tests** · tests/e2e/paired-routes.spec.mjs, tests/e2e/world-connections.spec.mjs, internal/project/connections_test.go, tests/desktop-live.mjs<br>
**Evidence** · docs/design/reviews/m22-279/, milestone-closure-audit/navigation.md

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Cancel without mutating existing endpoints. Reject an invalid return as a pair, then verify valid traversal both ways. | **VERIFIED** Invalid return and cancel each retained manifest digest. Applied pair replayed both ways at ticks 12 and 73. Independent draft survived. | N1 affects Add exit to an existing entrance outside paired creation. Geometry plus three-room edits are separate. | #237 for broader review only |
| 2. Include equivalent editor and MCP behavior, parity fixtures, and tool docs for authored changes. Cover stale revisions and retained drafts. | **VERIFIED** HTTP and stdio share Go staging and save. Paired-routes cases compare bytes, stale review, exact retries and dirty endpoint rejection. docs/codex-plugin.md documents returnRoute. | None within criterion | None needed |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** WorkbenchDialog, CheckField and grids. Before and after reload comparison plus negative and traversal tests. | None within criterion | None needed |

## Milestone 23

### [#280](https://github.com/cliffom/cartquilt/issues/280) · Resolve overlapping Blockout cells against a common baseline · CQ-02

[#314](https://github.com/cliffom/cartquilt/pull/314) · [777b472](https://github.com/cliffom/cartquilt/commit/777b472c95abc23ae0af00d5261f1e1a31eb8fd6)<br>
**Relevant outcomes** · CQ-02<br>
**Source** · internal/project/blockout_resolution.go:42–193, web/src/workbench/conflict-review.tsx, web/src/model.ts, docs/codex-plugin.md:127–133<br>
**Tests** · tests/e2e/blockout-resolution.spec.mjs:44–202, internal/project/blockout_resolution_test.go, tests/desktop-recovery.mjs:108–140<br>
**Evidence** · 777b472, m23-280, native/conflict.png, native/trace.json

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Resolve four disputed cells at x=4…7 while keeping independent x=8. Simulate a third write and check that undo preserves unrelated work. | **VERIFIED** Both browsers resolved 4–7 after a third write, retained 8, undid to the external project and reopened the mix. Native Brook kept water at 8 and a pending layer. | Resolution limited to unambiguous paint, up to 128 disputes as documented. | None |
| 2. Include equivalent editor and MCP behavior, parity fixtures, and tool docs for authored changes. Cover stale revisions and retained drafts. | **VERIFIED** Real stdio compared the same pre-commit project, refused stale and incomplete requests and matched editor output. Native Live resolution repainted without manufacturing local Undo. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Matched screenshots and regression confirm WorkbenchDialog, SegmentedChoice, explicit choices, download and Defer preserving bytes. | None observed | None |

### [#281](https://github.com/cliffom/cartquilt/issues/281) · Extend Live selection handoff to identified actors · CQ-17

[#312](https://github.com/cliffom/cartquilt/pull/312) · [a73d253](https://github.com/cliffom/cartquilt/commit/a73d25335449fc290142fb57b7fa8c422efa1a84)<br>
**Relevant outcomes** · CQ-17<br>
**Source** · web/src/model.ts:2016–2110, web/src/workbench/actor-inspector.tsx:174–310, internal/mcpserver/desktop.go:241–267, docs/codex-plugin.md:117–120<br>
**Tests** · tests/e2e/actor-share.spec.mjs:91–431, internal/mcpserver/actor_selection_test.go, tests/desktop-recovery.mjs:338–379<br>
**Evidence** · a73d253, m23-281, native/staged.png, native/trace.json

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Change selection, scene or revision before review and reject stale targets. Sharing alone grants no write. | **VERIFIED** The pair resolved by ID after opt-in. Revocation blocked staging. Browser tests invalidated selections and independently changed revisions. Sharing never wrote. | Actor-only scope. No inference of unsaved or area contents. | #236 covers tile and area sharing separately |
| 2. Include equivalent editor and MCP behavior, parity fixtures, and tool docs for authored changes. Cover stale revisions and retained drafts. | **VERIFIED** Native Live staged and undid one group edit at unchanged b2365162. Both browser runs matched Save sprites to stdio edit-actors and retained an unrelated Blockout draft. | Headless has no active selection by design. | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Inspector ActionButton supports explicit opt-in. Focus, bounds, dismissed and superseded suggestions covered in release scenarios and matched pictures. | None observed | None |

### [#282](https://github.com/cliffom/cartquilt/issues/282) · Identify and acknowledge the displayed Live proposal · CQ-18

[#311](https://github.com/cliffom/cartquilt/pull/311) · [16f811b](https://github.com/cliffom/cartquilt/commit/16f811bc25d2f044803c72b66674ab439d895bb0)<br>
**Relevant outcomes** · CQ-18<br>
**Source** · web/src/proposal-frame.ts:89–125, web/src/workbench/proposal-review.tsx:28–103, web/src/workbench/live-project.tsx:254–280, internal/mcpserver/live.go:187–249, README.md:39–43<br>
**Tests** · tests/e2e/live-proposal.spec.mjs:225–360, internal/mcpserver/live_review_test.go, tests/desktop-live.mjs, tests/desktop-recovery.mjs:142–280, native/sparse-body.txt<br>
**Evidence** · 16f811b, live-proposal, native/sparse.json, native/split.json, native/trace.json, desktop.md D1, D2, D5

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Test visible, hidden, replaced, dismissed and repeated decisions on packaged hosts. Only the exact displayed candidate can be accepted. Preserve unrelated history. | **PARTIAL** Minimized, replaced, stale and Compare cases refused. Exact-ID retry returned one result. Disjoint paint committed two regions after showing one on both editor and Live paths. | D1 hidden scope. D2 acceptance with unrelated drafts remains blocked. Windows final combination unverified. | None. #237 concerns connected edits |
| 2. Include equivalent editor and MCP behavior, parity fixtures, and tool docs for authored changes. Cover stale revisions and retained drafts. | **PARTIAL** Blockout, Terrain and paired links used the same guarded decisions. Both interfaces also accepted the sparse proposal. Tool docs exist. | D1 shared blind spot. D5 linked guidance disagrees with the tagged release. | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Before and after captures, live-proposal browser tests and native client show ActionButton, ToastRegion, separate scoped Save and review commands. | None for control reuse | None |

### [#283](https://github.com/cliffom/cartquilt/issues/283) · Provide attributed receipts and guarded actor reversal · CQ-19

[#313](https://github.com/cliffom/cartquilt/pull/313) · [af15062](https://github.com/cliffom/cartquilt/commit/af1506216b8821ec22a16fd9e334c04d5cc4d5be)<br>
**Relevant outcomes** · CQ-19<br>
**Source** · internal/project/actor_receipts.go:48–118 and 155–265, web/src/workbench/actor-receipts.tsx, docs/codex-plugin.md:75<br>
**Tests** · tests/e2e/actor-receipt.spec.mjs, internal/project/actor_receipts_test.go, internal/mcpserver/actor_receipt_test.go, tests/desktop-recovery.mjs:382–489<br>
**Evidence** · af15062, m23-283, native/receipt.png, native/trace.json

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Undo an actor change after an unrelated save. Refuse a conflicting edit to the same actor and preserve all other work. | **VERIFIED** Inverse 21e1a9e3 retained intervening Blockout work, actor order and footprints, the Artwork draft and its Undo. Two-actor conflict stopped the whole inverse. | Bounded local receipt history is explicit. | None |
| 2. Include equivalent editor and MCP behavior, parity fixtures, and tool docs for authored changes. Cover stale revisions and retained drafts. | **VERIFIED** Native editor retried a dropped reversal reply. Stdio recovered the same receipt and revision. Browser coverage includes reversal of a reversal and unidentified saves. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** ActionButton opens WorkbenchDialog. Disclosure exposes full version and receipt details. Focus and Escape are covered in both engines and matched screenshots. | None observed | None |

## Milestone 24

### [#284](https://github.com/cliffom/cartquilt/issues/284) · Qualify creator workflows and accessibility for desktop release

[#315](https://github.com/cliffom/cartquilt/pull/315) · [d6fc4c7](https://github.com/cliffom/cartquilt/commit/d6fc4c76e5d9d6bea1485794fba0e8f03a591473)<br>
**Relevant outcomes** · CQ-04, CQ-07, CQ-08, CQ-01, CQ-15, CQ-02, CQ-20, CQ-22<br>
**Source** · web/src/workbench/blockout-renderer.ts, web/src/workbench/scene-viewport.tsx, tests/creator-fixtures.mjs, docs/design/reviews/m24-284/facilitator.md<br>
**Tests** · tests/e2e/artwork-stack.spec.mjs, room-context.spec.mjs, playtest-replay.spec.mjs, partial-delivery.spec.mjs, native/size-body.txt<br>
**Evidence** · d6fc4c7, m24-284, native/sizes.json, native/pixels.txt, desktop.md D3–D4

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Report the four supported viewport sizes, keyboard and screen reader coverage, scaling, reduced motion, pixel fit and unresolved blockers. Include a first-time creator and an experienced author. | **PARTIAL** Four-size browser runs and measured Mac web areas, preserved returned pixels and fixture generation verified. Prior report correctly labels missing observations. | D3 first-time and practiced participation requirement unmet. Keyboard-first success, speech, OS settings and physical input unverified. | No active gate owner. #114 covers adjacent Windows dialogs |
| 2. Document the presentation or tooling boundary. If authored outcomes change, supply editor and MCP parity tests and tool docs. | **VERIFIED** Inspected selection strokes, palette focus and room camera handling. Changes are viewport and input presentation. Project persistence unchanged. | None observed | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** Before and after selection captures, measured edges, shortcut and room camera tests cover the reused controls and canvas. | None for this criterion | None |

### [#285](https://github.com/cliffom/cartquilt/issues/285) · Verify packaged Live handoff and recovery on macOS and Windows

[#316](https://github.com/cliffom/cartquilt/pull/316) · [0918591](https://github.com/cliffom/cartquilt/commit/0918591b662bf4b99e83b92b1bfb91a6c8c7e4de)<br>
**Relevant outcomes** · CQ-02, CQ-17, CQ-18, CQ-19<br>
**Source** · tests/shipped-live.mjs, tests/desktop-live.mjs, tests/desktop-recovery.mjs, docs/design/reviews/m24-285/attended.md<br>
**Tests** · tests/desktop-recovery.mjs:150–489, tests/shipped-live.mjs, internal/mcpserver/live_review_test.go, native/size-body.txt<br>
**Evidence** · 0918591, m24-285, native/ci316-jobs.json, native/ci316-win32.json, native/trace.json, native/shipped.json, desktop.md D2–D4

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Demonstrate the exact accepted revision, preserved draft and safe reversal on both hosts. Report each untested path explicitly. | **FAILED** Both #316 CI probes and the current Mac refused acceptance beside an unrelated draft. Saving it separately enabled clean acceptance. Reversal with a later draft worked. | D2 acceptance with retained draft unmet. D4 attended and combined Windows results unverified. Release hold accurately recorded. | No active issue. Closed M24 explicitly requires this |
| 2. Include equivalent editor and MCP behavior, parity fixtures, and tool docs for authored changes. Cover stale revisions and retained drafts. | **VERIFIED** Test-only PR. Stock Live compared saved bytes with a fresh headless read. Native tests combined a second writer, stale refusals and retained drafts. | No new authoring surface | None |
| 3. Cite reused controls or justify a new pattern. Include before/after evidence for visible changes and a regression test. | **VERIFIED** No control change. Reused ProposalReview, ActorInspector and ActorReceipts in automated native regressions with candidate, comparison and result captures. | No visible change requiring a historical pair | None |

## Milestone 25

### [#317](https://github.com/cliffom/cartquilt/issues/317) · Document why each workbench UI exception remains and how to retire it

Open · no linked implementation<br>
**Relevant outcomes** · CQ-22<br>
**Source** · scripts/ui-exceptions.json, scripts/check-ui.mjs:229–261, docs/design/WORKBENCH.md<br>
**Tests** · tests/ui-policy.test.mjs<br>
**Evidence** · Open M25, system.md S2, ui-policy.json

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Reconcile all 164 occurrences with the [checker](https://github.com/cliffom/cartquilt/blob/main/scripts/check-ui.mjs) and group them by caller or styling rule. A shared rationale may cover multiple occurrences if every key can be traced. | **PARTIAL** Independent count reconciles 164 unique keys. | Project inventory has no durable per-key disposition. | M25 #317 |
| 2. Record each removal with a link to the change. For retained entries, document the exact caller, why the shared pattern falls short, regression coverage, removal or reassessment condition and review evidence. Flag missing approvals until reviewed. | **UNVERIFIED** Keys identify call sites and rules. | Retained justifications, tests, reviewer decisions and reassessment criteria absent as a complete register. | M25 #317 |
| 3. Keep durable documentation under `docs/` and link it from the control inventory. Preserve one allowance per occurrence and the existing rejection of new, duplicate or obsolete uses. Cover any checker changes in [policy tests](https://github.com/cliffom/cartquilt/blob/main/tests/ui-policy.test.mjs). | **PARTIAL** Duplicate and stale guards work in sampled cases. | No linked disposition register. Replacement with identical key can pass. | M25 #317 |
| 4. At milestone close, publish starting, removed and retained counts by category. Verify that every remaining entry has an explanation and that `npm run check:ui` passes without regenerating the baseline. | **UNVERIFIED** Baseline passes unchanged. | No closeout totals or sign-off. | M25 #317 |

### [#318](https://github.com/cliffom/cartquilt/issues/318) · Migrate routine workbench commands and review specialized controls

Open · no linked implementation<br>
**Relevant outcomes** · CQ-03, CQ-22<br>
**Source** · web/src/workbench/viewport-zoom.tsx:23–40, world.tsx:1597–1727, scene-desk.tsx:2219, scene-playtest.tsx:91<br>
**Tests** · tests/e2e/shared-controls.spec.mjs, scene-command-menus.spec.mjs, playtest-controls.spec.mjs<br>
**Evidence** · Open M25, system.md S2, ui-policy.json

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Evaluate ordinary commands first, including Zoom in/out, Add entrance/exit, Open scene, Update from PNG and export actions. Reuse ActionButton, AddActionButton or TooltipButton where they fit. | **UNVERIFIED** Zoom and Export still use primitive buttons. | No migration disposition. | M25 #318 |
| 2. Review map cards, thumbnail palettes, positioning grids, controller inputs and the tooltip wrapper individually. Keep specialized behavior when justified. Record each retained use in the inventory. | **UNVERIFIED** Spatial controls and wrapper verified in source. | Per-use rationale and approval outstanding. | M25 #318 |
| 3. Review GBC diagnostics, Playtest Info, Scene View and World scene actions. Preserve backdrop behavior, Escape, focus restoration, repeated keys and menu handoff. | **UNVERIFIED** Low-level surfaces remain. | Migration-specific dismissal and focus checks pending. | M25 #318 |
| 4. Verify pointer and keyboard use in real project workflows, including narrow suspension and return to World where affected. Test packaged hosts for native behavior. | **UNVERIFIED** Pre-change browser evidence only. | Repeat both input paths, resize and applicable packaged host cases after migration. | M25 #318 |
| 5. Remove only the matching allowances as callers migrate. Preserve existing assertions and tolerances. Run `npm run check:ui`, `npm run check` and the affected Chromium and WebKit scenarios. Include before/after evidence and identify any outstanding host coverage. Explain the presentation boundary or supply [editor and MCP parity evidence](https://github.com/cliffom/cartquilt/blob/main/docs/codex-plugin.md#feature-parity-requirements) for changed capabilities. | **UNVERIFIED** Baseline check passes. | No migration PR or before/after results. | M25 #318 |

### [#319](https://github.com/cliffom/cartquilt/issues/319) · Consolidate repeated focus, hover, selection and disabled styles

Open · no linked implementation<br>
**Relevant outcomes** · CQ-20, CQ-22<br>
**Source** · web/src/workbench/scene.css:135, world.css:374, workbench.css:10–15, ui/controls.css:226–283<br>
**Tests** · tests/e2e/toolbar-keys.spec.mjs, control-gallery.spec.mjs, inspector-layout.spec.mjs<br>
**Evidence** · Open M25, system.md S2, ui-policy.json

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Compare equivalent controls across World, Scene, Play and the pickers. Move repeated interaction styling into the owning shared component while keeping feature layout local. | **UNVERIFIED** 42 listed declarations. Additional current, checked and summary states exist outside checker. | No consolidation change to assess. | M25 #319 |
| 2. Preserve keyboard focus rings, contrast over artwork, selected and disabled states, held controller inputs and pointer feedback. Document any necessary local behavior. | **UNVERIFIED** Existing focused and held states have fixtures. | No migration evidence. | M25 #319 |
| 3. Verify representative controls in the gallery and their real workflows, including focus after scrolling. Check 1024 × 768 and 1440 × 900, plus 1280 × 800 and 1920 × 1080 for layout changes. | **UNVERIFIED** Gallery and caller scenarios exist for baseline. | Recheck scrolling, both engines and four layouts after consolidation. | M25 #319 |
| 4. Remove only the matching allowances as callers migrate. Preserve existing assertions and tolerances. Run `npm run check:ui`, `npm run check` and the affected Chromium and WebKit scenarios. Include before/after evidence and identify any outstanding host coverage. Explain the presentation boundary or supply [editor and MCP parity evidence](https://github.com/cliffom/cartquilt/blob/main/docs/codex-plugin.md#feature-parity-requirements) for changed capabilities. | **UNVERIFIED** No new baseline keys. | Migration evidence and affected host checks pending. | M25 #319 |

### [#320](https://github.com/cliffom/cartquilt/issues/320) · Replace repeated workbench color literals with semantic theme tokens

Open · no linked implementation<br>
**Relevant outcomes** · CQ-22<br>
**Source** · web/src/workbench/world.css, scene.css, workbench.css, ui/controls.css:1–25<br>
**Tests** · tests/e2e/inspector-layout.spec.mjs, artwork-painting.spec.mjs<br>
**Evidence** · Open M25, system.md S2, ui-policy.json

| Criterion | Assessment and observation | Remaining gap | Existing coverage |
|---|---|---|---|
| 1. Map repeated surfaces, borders, text, shadows, status and error colors to existing semantic tokens. Add a shared token only when its purpose and real caller justify it. | **UNVERIFIED** 81 declarations counted. Shared semantic tokens exist. | Complete role mapping outstanding. | M25 #320 |
| 2. Review map markers, canvas grids, selection overlays, collision indicators and the Play controller separately. Keep rendering-specific values with a documented rationale where necessary. | **UNVERIFIED** Map, controller and overlays have specialized colors. | Individual rationale and reassessment pending. | M25 #320 |
| 3. Compare bright, dark and monochrome scenes at fitted integer zoom. Verify selection contrast, unsmoothed artwork, focus visibility and clear saved, draft and error states. Include any affected packaged rendering checks. | **UNVERIFIED** Existing pixel and contrast evidence predates migration. | Repeat bright, dark and monochrome checks on changed controls. | M25 #320 |
| 4. Remove only the matching allowances as callers migrate. Preserve existing assertions and tolerances. Run `npm run check:ui`, `npm run check` and the affected Chromium and WebKit scenarios. Include before/after evidence and identify any outstanding host coverage. Explain the presentation boundary or supply [editor and MCP parity evidence](https://github.com/cliffom/cartquilt/blob/main/docs/codex-plugin.md#feature-parity-requirements) for changed capabilities. | **UNVERIFIED** Baseline check passes. | No change or migration comparison to qualify. | M25 #320 |
