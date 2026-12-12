# Find a scene by name or ID

[Issue #276](https://github.com/cliffom/cartquilt/issues/276) · [CQ-09](../CARTQUILT_UI_UX_REVIEW.md#cq-09--make-room-navigation-scale-beyond-thumbnails--p1--m) · [Browser and stdio regression](../../../../tests/e2e/room-search.spec.mjs)

## Matching captures

Each Chromium capture uses 1024 × 768 and a disposable [34-room Threadvale copy](../../../../tests/fixtures/pump-houses.mjs). The room names, positions, art, actors, regions and floors are identical. The initial fit is 40%.

| Workflow | Main at dc51352 | With room search |
| --- | --- | --- |
| World list | [Long names and small card captions](world-before.png) | [One result for pump 32 and visible card suffixes](world-after.png) |
| Scene title | [Suffixes clipped](picker-before.png) | [Focused search and matching room](picker-after.png) |

[Revealing a room outside the filters](outside.png) adds Pump House 32 to the visible Canal and Ground cards. The selected room is marked in the list and on the map. The original filters remain set after opening the scene, switching to a different hidden room and returning. Selecting a matching room ends the exception.

## Measurements

At 1024 × 768 on main, Chromium needed 32 Tab presses from New scene to focus the target in World and 32 from the open title picker in Scene. The two scrollers moved 1,761 and 672 CSS px. Neither entry offered search. Now Tab from New scene or opening the picker focuses the field. Seven characters and Enter open pump-32 directly in both desks with zero scrolling.

On macOS arm64, 25 repetitions per desk changed `pump 3` to `pump 32` in the release build. From dispatching the final input event to reading the single result's layout after the React update, median time was 0.4 ms in Chromium 156.0.8078.4 and 1 ms in WebKit 27.2 in both desks. The WebKit clock resolved whole milliseconds. These observations exclude paint and have no timing assertion. The functional test sends real key events and checks for zero query requests apart from independent conditional project polling.

| Release metric | Main | Room search |
| --- | ---: | ---: |
| Embedded files | 24 | 24 |
| Startup JavaScript, raw / summed gzip bytes | 659,800 / 205,184 | 663,623 / 206,662 |
| Startup CSS, raw / summed gzip bytes | 89,973 / 17,716 | 92,357 / 18,146 |
| Embedded raw / summed gzip bytes | 988,673 / 454,604 | 994,880 / 456,509 |
| Cold Chromium requests through Play | 22 | 22 |
| UI exceptions | 165 | 164 |

The [bundle procedure](../../../editor-bundles.md) used Node 24.22.1, Go 1.27.5 and the same 1200 × 800 Chromium path on both builds. A fresh Threadvale copy had a spawn at (2, 2). The launcher, project open, Artwork and first Play requested the same paths apart from bundle hashes. The development gallery stayed out of the release.

## Boundaries

- The shared command list composes Fieldset, Field, Input and ActionButton. Its native commands preserve context menus. The [matcher](../../../../web/src/workbench/room-search.ts) projects names, IDs and labels. Query changes render inside this list and leave camera, selection and project data alone.
- The browser and stdio MCP agreed on saved revision `05fcffacabe8a4ad6a7165e4829c195181a9f8141b66613f96d79e95c751b73d`, including both Pump House Annex IDs. Navigation opens the chosen stable ID. No change to authored data, validation, save behavior or Live permissions. [Workflow inventory](../../../codex-plugin.md#workflow-inventory)
- Chromium and WebKit automation covered 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080. Checks include keyboard focus, Tab in both directions, arrows, held Enter, text editing, status descriptions, Escape, pointer selection, emulated touch, narrow suspension and recovery, zoom and pixelated artwork. Two-room projects retain direct commands. No screen reader or physical touch device was used.

## Review follow-up

The measurements above describe the first draft at `184ab77`. The review regressions now scroll each list to its end before typing `building`, verify that Enter’s target appears below the field, and return visibly to New scene after navigating to the last result. Holding Escape across the focus transfer preserves the map selection and URL. A direct Pump House 30 bookmark exercises the initial fit before reveal. A second writer using MCP reassigns Pump House 32 to the active region and the map drops the obsolete “Outside filters” label. [Draft targets](../../../../tests/e2e/draft-targets.spec.mjs) also checks each equal-name sidebar choice against its exact scene URL.

The integrated gallery caught a partially clipped focused command. Scroll clearance keeps the whole button in view. On WebKit, returning to a panned map moved the first card by 144 px through native scroll. The map now clips at the camera boundary. Chromium also intermittently failed to lay out the artwork after narrowing and filtering. Centering each preview within the card using its aspect ratio removed that dependency on container query sizing. The touch test now checks all 34 previews and passed 25 consecutive Chromium runs. The corrected release measures 995,768 bytes raw and 456,759 summed gzip across 24 files.

A second integration review found that clipping the map prevented native Tab traversal from revealing an offscreen card. Sequential focus now reveals each card through the same camera calculation as search. The two-room regression pans beyond both edges before Tab and Shift+Tab, separately from the Escape check which preserves the previous camera.
