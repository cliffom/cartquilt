# Choosing rooms for World export

[Issue #278](https://github.com/cliffom/cartquilt/issues/278) · [CQ-21](../CARTQUILT_UI_UX_REVIEW.md#cq-21--keep-world-export-actionable-at-project-scale--p2--s) · [Fixture](../../../../tests/fixtures/pump-houses.mjs) · [Browser and MCP regression](../../../../tests/e2e/world-export.spec.mjs)

## Matched captures

Both builds opened a disposable 34-room Threadvale project at 1024 × 768 with an unsaved Blockout stroke in Pump House 32. All rooms start checked.

| Browser | Main at dc51352 | Initial focus after change | Two chosen across searches |
| --- | --- | --- | --- |
| Chromium 156.0.8078.4 | [Before](before-chromium.png) | [After](after-chromium.png) | [Mixed group](two-chromium.png) |
| WebKit 27.2 | [Before](before-webkit.png) | [After](after-webkit.png) | [Mixed group](two-webkit.png) |

The top edge of **Export Tiled archive** moved from 1622.75 to 548.75 CSS px in both engines. The dialog stays 344 px wide. With 34 rooms, the count and actions remain in view while the list scrolls. Browser checks covered 1024 × 768, 1280 × 800, 1440 × 900, 1920 × 1080 and a 320 × 760 window followed by desktop recovery.

## Selection and focus

- Choosing two rooms took 32 individual deselections before. Now choose **Clear all**, search for `pump 32`, check Pump House 32, search for `annex` and check **Pump House Annex · pump-34**. That takes two individual checks with no scrolling. The status reports two selected, one hidden.
- Keyboard focus starts in search. Tab twice to **Clear all** and activate it to return to search. Enter moves to the first match, holding Enter keeps the dialog open and Space toggles the check. Shift+Tab returns toward the filter. Tab from the last result reaches **Cancel** then **Export Tiled archive**. Escape and successful export restore focus to the World toolbar command.
- Selecting a subset, changing the search and toggling **All matches** preserves hidden checks. **Clear all** includes hidden checks. Zero chosen disables export. With two rooms, the direct checklist stays in place.
- A concurrent file edit reproduced a second failure. Disabling Export during the request left focus on the page body after an HTTP 409. The dialog now retains its query, checks and error and restores focus to Export when the request finishes. The newer file stays intact.

The tests use native semantics, accessible names, focus outlines, keyboard navigation, pointer input and emulated touch. They do not include a screen reader or physical touchscreen.

## Saved output and cost

The editor submitted one export request for `pump-32` and `pump-34` at revision `05fcffacabe8a4ad6a7165e4829c195181a9f8141b66613f96d79e95c751b73d`. Only these IDs appear in the manifest’s scene list and only their two maps are in the ZIP. MCP `export_world` returned identical bytes. The revision, World camera and selected card stayed unchanged. Reopening the room kept its draft available to save.

Filtering made no project requests apart from the independent World watch. In ten successive `pump 32` searches including nine clears, the median input-to-next-animation-frame interval was 8.4 ms in Chromium and 7 ms in WebKit. Those 79 events measure frame scheduling on macOS, not paint completion.

The release contained 24 files, 991,071 raw bytes and 455,425 summed gzip bytes on Node 24.22.1. The entry script was 660,015 bytes, entry CSS 90,430 bytes and deferred handoff script 9,333 bytes. Three cold Chromium runs at 1200 × 800 each made 22 requests through Threadvale’s first Play prompt. The gallery stays out of the release.
