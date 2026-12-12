# Effective collision at the cursor

[Issue #273](https://github.com/cliffom/cartquilt/issues/273) · [Original review](../CARTQUILT_UI_UX_REVIEW.md#cq-14--explain-terrain-and-overlay-semantics-where-they-diverge--p2--m) · [Editor guide](../../../editor-guide.md#read-collision-at-a-tile) · [Regression scenarios](../../../../tests/e2e/effective-collision.spec.mjs)

On `07f21f0`, ordinary walls and both overrides used the same square. Moving straight from tile (2, 6) into Cell info cleared every value. The Climb region at (6, 6) read Open with a contradictory Blocked title. The title, Cell info and footer now use the same state from Play’s collision resolver.

| Chromium at 1024 × 768 | Before | After |
| --- | --- | --- |
| Blockout, 400% | [Wall](before.png) | [Open by override](after.png) |
| Artwork, grayscale, 400% | [Square outlines](before-mono.png) | [Distinct shapes](after-mono.png) |
| Artwork, grayscale, 100% | [Small tiles](before-zoom.png) | [Small tiles](after-zoom.png) |

These are browser captures of the platformer fixture in the regression scenarios. The top row from left to right shows solid, forced open, forced blocked, landing only, forced open and climbable terrain. A dark keyline around the colored marks keeps the ring, cross and landing bar legible on the shaded foliage and pale path. Grayscale uses a CSS filter on the entire page. The same fitted 640 × 448 plane and single footer row remain available. The compact caption can truncate long compound causes. Cell info and the full accessible description retain the details.

## Interaction and parity

The shared Disclosure, Cell info output and Scene footer continue to serve the canvas. Pointer handoff carries the last inspected tile through the viewport margin into Cell info without leaving an active brush preview. A context-menu inspection pins a specific tile even while the pointer crosses other tiles. Arrow keys update a polite caption while the overlay is on. Placement errors keep priority.

- Chromium and WebKit checked zoom and layout at 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080, keyboard focus, pointer transfer, accessible descriptions, overlay opacity patterns at 100% and 700%, pixelated art, and unchanged project revision, save traffic and history during inspection. These are automated browser checks. No screen-reader session was run.
- A 12 × 8 px top-down player stopped at x = 20 px beside a wall at tile (4, 8). Opening the wall by keyboard, undoing and redoing allowed Play to reach x = 36 px beside the forced block at (6, 8). An offset actor footprint blocked (8, 8). The stdio MCP grid and replay kept the saved wall during the draft and agreed with Play after Save and reopen.
- In Platformer, Play jumped up through the one-way tile at (4, 6) and landed at y = 40 px. Saved MCP inspection returned `=` and replay reached the same position.
- This is presentation and local inspection. The [existing tools](../../../codex-plugin.md#workflow-inventory) retain their saved-revision boundary. Project data, authored operations, Live, validation and simulation are unchanged.

## Review regressions

- The one-pixel inspector border interrupted the handoff across the viewport margin. The regression now passes over that pixel before entering Cell info. Leaving the section restores the keyboard cursor.
- With the keyboard on Courier and the pointer on Porter, Cell info still offered Edit Courier. Object actions now appear only when their target matches the readout. Focusing Edit Courier holds Courier’s tile while the pointer moves. Opening Move actor clears the old hover before the dialog takes focus. Escape returns to Edit Courier after either keyboard or pointer launch. Shift+Tab returns focus to the summary and resumes inspection at the pointer.
- After [Undo removed a focused marker](before-undo.png) at (0, 0), the browser dropped focus and Cell info stayed at (0, 0) even with the brush at (5, 2). The [same interaction after the fix](after-undo.png) returns focus to the open summary and tracks (5, 2) in both readouts. Chromium and WebKit also verify Redo restores the action. Both captures use Chromium at 1024 × 768.
- Force open preserves climbing on a Climb region. The caption reports “Open · climbable” and MCP replay ascends eight pixels.
- During a wall move or paste, the terrain changed while the mask and readout stayed open. Both now pass the renderer’s preview terrain through the existing resolver. The test checks the source and destination pixels, including after Escape.
- During a sprite move or paste, the footprint stayed behind. Erasing left the footprint and Edit Courier visible. Cell info and collision now use the same actor positions as the canvas during these previews. The test samples both tiles before release, cancels paste and erase, undoes the move and verifies a hidden actor still blocks.
- At 1024 × 768 with the inspector open, a forced-open platform at (15, 6) left only 147 px for the 186 px Artwork brush instruction. The two captions now wrap inside the existing 56 px bar. Chromium and WebKit check both labels for clipping and compare the full bar bounds before and after showing the overlay.

| Chromium at 1024 × 768 | Footer |
| --- | --- |
| Before wrap, `9276fec` | ![The brush instruction cuts off before the layer name.](before-footer.png) |
| After wrap | ![The full collision caption and Choose a tile to paint on Artwork fit on two lines.](after-footer.png) |

## Pointer cost

Three trials per release build on macOS arm64, Node 24.22.1 and Playwright Chromium. In the 400% Blockout fixture with Cell info and the mask open, dispatch 240 mouse pointer moves to tile centers, cycling across row 6. For each, measure from dispatch to a MutationObserver seeing the new tile coordinate. Discard 40 warm-ups for timing. Count overlay canvas clears by wrapping its context’s clearRect. Record page requests through all trials.

| Measurement | 07f21f0 | After |
| --- | --- | --- |
| Trial medians (ms) | 0.2, 0.2, 0.1 | 0.1, 0.1, 0.1 |
| Trial p95 (ms) | 0.3, 0.2, 0.2 | 0.3, 0.2, 0.2 |
| Mask clears per 240 moves | 240 | 0 |
| Requests | 0 | 0 |
| Embedded release files | 24 | 24 |
| Release bytes, raw / gzip | 981,124 / 451,974 | 984,280 / 453,094 |

Timings measure DOM updates with synthetic events, excluding display latency. The mask now stays painted during plain hover. Camera, zoom, resolver and canvas changes invalidate it, and Blockout strokes still repaint their mutable previews. The [collision editing scenarios](../../../../tests/e2e/scene-collision.spec.mjs) exercise scrolling, previews, cancellation, history and saving.

### Sprite previews in a 1024 × 1024 room

In Chromium at `c238bb2`, crossing two tiles with a decorative sprite allocated 12 MiB of collision indexes, even with the mask off. The room contained a second actor with a footprint and a Force open override. With the mask on, dragging or pasting the decorative sprite across two tiles also cleared the mask twice.

The [browser regression](../../../../tests/e2e/effective-collision.spec.mjs) counts room-sized Uint8Array and Uint32Array allocations and mask clears during each preview. Chromium and WebKit now measure zero room-sized allocations and zero mask clears for the decorative drag and paste. Dragging and pasting the physical actor repaint the mask without allocating room-sized arrays. These measurements exclude document commits.

Preview footprints use the same clipped tile spans as Play and saved MCP inspection. Only occupied rows need preview storage. The [model comparison](../../../../tests/top-down.test.mjs) checks every cell against the corresponding committed resolver, including overlaps, reversed draw order, erasure, off-grid edges and override precedence.
