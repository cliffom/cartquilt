# Saved actor changes · CQ-19

[Before](before.png) · [After](after.png) · [Review](review.png)

Chromium, 1024 × 768, 400% fitted zoom. The [fixture](../../../../tests/e2e/actor-receipt.spec.mjs) copies Threadvale, adds a second Courier with the same PNG, adds two artwork layers and moves only `courier-two` from (104, 66) to (104, 50) px through stdio MCP. On main `7b53052`, opening Sprites showed Saved and disabled Undo. The returned inverse had no corresponding control. The same change at revision `76bcd07b79d301a5ecfd9467873b1ee7057516f558600add3fbc68ad818ae3fa` now exposes **Agent change** in the header without changing local Undo.

ActionButton opens WorkbenchDialog. Close gets initial focus. Disclosure exposes full revisions, operation and receipt ID. Escape returns to the launcher with unchanged bytes. The test saves a Blockout stroke, adds an unsaved Artwork layer and drops the first successful reversal response. Two identical HTTP requests produce one new receipt. MCP recovers it with the same request and then reverses the reversal. Reopening preserves the saved stroke and exact actor records. The creator's next Undo still addresses the Artwork layer.

[Project tests](../../../../internal/project/actor_receipts_test.go) cover mixed batches, no-op exclusion, intervening positions, draw order, footprints, actor ID reuse and deletion. [HTTP](../../../../internal/editor/actor_receipt_test.go) and [TypeScript](../../../../tests/actor-receipt.test.mjs) share a response fixture. [MCP retry](../../../../internal/mcpserver/actor_receipt_test.go) and [packaged Live](../../../../tests/desktop-live.mjs) exercise the two adapters.

The dialog checks run in Chromium and WebKit at 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080. Browser automation covers keyboard entry, visible focus, Escape, pointer actions, clipping and accessible names. Physical touch and screen readers remain untested.

## Bundle comparison

macOS arm64, Node 24.22.1, Chromium 156.0.8078.4. Both release builds used the same temporary adaptation of the startup script with Threadvale, the Artwork tab and canvas, then first Play's spawn prompt at 1200 × 800. All three cold runs per build used 22 requests. Neither build includes the development gallery.

| Bytes | Main | This change |
| --- | ---: | ---: |
| Entry JavaScript | 672,650 | 678,219 |
| Entry CSS | 93,828 | 93,866 |
| All 24 files | 1,006,901 | 1,012,508 |
| Sum of individual gzip sizes | 459,911 | 461,404 |

## Review and CI corrections

Reversing a reversal could reproduce the original revision and admit a stale writer. Every successful reversal now advances the existing opaque artwork write ID. A mixed batch using literal `Rock & Roll <tour>` also reproduced a failed immediate inverse. Its record guard now accounts for the same HTML escaping as the manifest writer, including on restore. A missing filesystem identity no longer matches a cached receipt or permits a new one. A dropped ordinary Sprites save or room resize now returns the original receipt on replay. The [browser tests](../../../../tests/e2e/actor-receipt.spec.mjs) drop the first successful response and check two identical requests. The creator can still open **Agent change**. Reverting the agent move preserves the newly placed sprite or the wider room. [Project tests](../../../../internal/project/actor_receipts_test.go) also check retry responses for single and batch scene creation and connections, plus unchanged actor and tileset saves.

The [Linux trace](https://github.com/cliffom/cartquilt/actions/runs/49040380745/job/150845225519) exposed the additional MCP receipt on sprite placement. [Parity checks](../../../../tests/e2e/mcp-connections.spec.mjs) now compare exact authoring results and manifest bytes, then check every origin-specific receipt field independently. The [Windows log](https://github.com/cliffom/cartquilt/actions/runs/49040380745/job/150845225748) showed a stale image after a timestamp-preserving manifest rewrite. A [deterministic equal-metadata fixture](../../../../internal/project/manifest_cache_test.go) reproduced the stale cache hit. Windows now verifies the digest across the initial clock tick while retaining decoded snapshot sharing and the [steady-state metadata check](../../../dense-project-memory.md).

A same-position move could reorder actor fields, invalidating the exact inverse while its receipt still looked usable. The [geometry regression](../../../../internal/project/actor_receipts_test.go) verifies an inserted actor survives a same-position save with its inverse intact. It also covers a tracked edit with an unknown footprint field and a stationary resize with omitted zero coordinates. The [room tests](../../../../tests/e2e/actor-receipt.spec.mjs) shrink Willow Bank to eight tiles after a move or removal. The editor explains the limit and MCP rejects the inverse without writing. Expanding to 22 tiles restores eligibility. Reversal keeps the new width and restores the exact original actor list.
