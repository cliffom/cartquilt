# Attended desktop recovery · operator sheet

For [#285](https://github.com/cliffom/cartquilt/issues/285) run once per candidate on an unlocked Apple silicon Mac and on Windows x64. This is a proposed protocol. No attended results are recorded here.

## Setup and evidence

Use a disposable account with an empty recent list. Record the commit and tree, SHA-256 of the app executable and bundled helper, package source, OS build, CPU, WKWebView or WebView2 version, client CSS size, zoom and physical scale. On Mac use [the local build](../../../editor-guide.md#build-the-macos-desktop-prototype). On Windows use the [verified extracted ZIP](../../../windows-preview.md#install-and-test). Mark development, ad hoc, release-signed and instrumented builds separately.

Start the normal app, then connect its bundled CLI with `-mcp -live` on the same account. Keep a separate `-mcp` process for independent reads and competing writes. Use a fresh short absolute CARTQUILT_LIVE_SOCKET path for the app and Live helper when multiple instances are present. Confirm the active project each time. Copy [Threadvale](../../../../internal/project/threadvale/) to a new folder. In that copy only, duplicate the first Courier in Willow Bank, keeping its name and sprite, changing its ID to courier-east and X to 104. Open both writers at the same revision. Use [the tool inputs](../../../codex-plugin.md#control-and-inspect-the-live-desktop).

The operator records one row for every action. Have the observer read the actual controls and describe the candidate before deciding. Capture only the full test window including focus and chrome, with permission. Omit launcher recents, paths, notifications and other apps. Use an approved private evidence location for notes. Preserve project.json bytes between steps, hash and compare them with the revision and a fresh headless open_project. A screenshot, probe, tool response and participant report each answer different questions.

```text
Host/build | fixture | viewport/scales | operator or automation | step and prediction
Visible/minimised/focused | desk/mode/camera/selection | focused control | spoken/visible result
Scene ID | proposal or receipt ID | base | decision | resulting revision | SHA-256 before/after
Draft and Undo before/after | expected and observed file diff | capture reference | blocker/repeat
```

## Checkpoints

1. Create an unsaved artwork layer. Paint Solid ground at (4…7,1) locally. From the second writer apply Water at (4…8,1). Resolve four conflicts for ground. Check water at (8,1), both actors, the other room and the layer draft. Record Undo and Redo. Record the current base.
2. Minimise the actual window. Request preview_blockout of a one-cell paint at (2,2). Try review_proposal accept before display. Replace the candidate with Water. Restore, then try the old ID. Repeat separately with the app visible but the target out of frame or on another desk. Distinguish automatic navigation into view from refusal. Compare bytes after each refusal.
3. Confirm the new ID, source, scene, target cell, scope and base. Record what the window actually exposes separately from desktop_session and tool fields. Compare saved and proposed values. Test ordinary Save and acceptance with the unrelated draft. The current guard refuses acceptance with any pending draft. Record failure of the requested accept-before-saving goal even if the workaround succeeds. Repeat with an overlapping draft. While reviewing, make an independent saved edit at (12,4). Check stale refusal, no extra write, draft survival and fresh review.
4. Return to editing and save the layer separately. Request a fresh proposal at the latest revision. Compare again. Capture the candidate and activate Accept once. Retry the exact ID via review_proposal. Require the same decision revision, a single change and the candidate in inspect_scene and the reopened file. Repeat on disposable copies with a response interrupted after commit. Compare Terrain and paired routes using the [packaged scenarios](../../../../tests/desktop-live.mjs).
5. Record tab, zoom, scroll, selected cell, focus and next Undo. Dismiss a different proposal. Verify unchanged bytes and resumed keyboard control. Paint a fresh cell with arrows and Enter, Undo, Redo, then save only that target. Reopen and compare.
6. In Sprites select both Couriers, explicitly share, and match IDs, bounds and generation to desktop_session. Preview a (2,-1) offset with review_actor_move. Revoke or change selection, try staging the obsolete ID and verify no edit. Repeat after a competing save. Share again, stage a fresh suggestion and Undo once. Expect unchanged bytes throughout.
7. From a clean state apply a direct edit_scene artwork edit-actors batch to move both by 8 px right. Inspect Agent change for attribution, before/after IDs, receipt and revisions. Save unrelated Blockout paint then leave a new Artwork layer unsaved. Record the Undo target. Activate **Revert this change** on the original receipt. Expect one inverse at the latest saved revision, exact prior actors including order and footprints, preserved paint, retained draft and unchanged Undo target. Undo the draft. Retry revert_actor_change with the original receipt and the same intervening base. Require the reversal revision without another write. On a fresh batch edit one target again before attempting reversal. Require refusal of the entire inverse and unchanged bytes.
8. Return to keyboard editing, save, inspect the Tiled archive against the final terrain and actor coordinates and reopen via both interfaces. Log any missing step as untested. Actor staging, proposal acceptance and committed batch reversal have separate histories.

## Uninstrumented automation

Run `node tests/shipped-live.mjs` from the repository after the Mac build, or pass the extracted Windows folder containing Cartquilt.exe and bin as the sole argument. Keep the window visible. The script starts its own app and bundled CLI on a private socket. It checks a disposable Dock scene, acceptance and retry via MCP, dismissal and independent readback. It logs executable hashes and revision IDs. The instrumented recovery run and the attended procedure remain separate.
