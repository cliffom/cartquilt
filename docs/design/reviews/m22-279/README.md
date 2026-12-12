# Connect rooms · CQ-06

Lockkeeper’s Crossing at 1440 × 900 in Chromium, using disposable copies and a separately created Pump House. The old flow changed the manifest once for the room and again for the entrance. Escape left South door at (4, 5) without an exit, at revision `3042b6077f751d73056ebf256f8f62ed138282bb7f0fef0a35213ceb2b8ca441`. The new flow saves the room once. Placement is local. One preview request validates both ends. Cancel leaves the post-creation revision unchanged, including after reopening. Apply uses one PUT for either direction count.

| Stage | Main dc51352 | Paired flow |
| --- | --- | --- |
| Placement | [Exit after entrance write](before.png) | [Both grids before any endpoint write](after.png) |
| Reload after cancellation | [Unlinked entrance](before-reload.png) | [Saved room without endpoints](after-reload.png) |

[Chromium](review.png) · [WebKit](webkit.png) · Threadvale at 1024 × 768. Review fits both cards alongside the dialog. The dashed line shows the pending route. The heading receives focus, then Tab reaches Cancel, Edit endpoints and Apply connection. Escape restores the camera and launcher. The entrance and exit grids use the existing arrow keys, pointer selection and numeric fields. Placement also ran at 1280 × 800, 1440 × 900 and 1920 × 1080, plus the narrow 390 px cancellation path. Checks use browser focus and accessible names, without a screen reader or physical touchscreen.

[World interactions](../../../../tests/e2e/world-connections.spec.mjs) · [Editor and stdio parity](../../../../tests/e2e/paired-routes.spec.mjs) · [Go validation and retry](../../../../internal/project/connections_test.go) · [Packaged Live](../../../../tests/desktop-live.mjs)

Both directions are validated together, including overlaps within the proposal. The editor and MCP produce identical manifest bytes from identical inputs. The browser drops a successful PUT response and retries unchanged. A concurrent rename requires fresh preview. A local source draft blocks preview and is still saveable. Play and 120 ticks of saved replay exercise the outbound and optional return paths. Opening the saved World connection verifies the source trigger.

On macOS arm64 with Node 24.22.1 the release has 24 embedded files, 995,789 bytes raw and 456,655 summed gzip bytes. Three cold 1200 × 800 Chromium runs through first Play on Threadvale made 22 requests each. The benchmark used the current Artwork tab and first Play spawn prompt. The release omits the gallery.

Independent review prompted regressions for a deleted return entrance, reused entrance coordinates, separately authored links after cancellation, World and entrance facing overrides, and camera fit after a 1920 → 1024 resize. The retry tests rename both rooms after commit, verify that the unchanged route is recognized and then move the return entrance to prove the old retry can no longer succeed.

Combined review reproduced three more failures. A busy project rejected the first write but locked the fields, a lost response left no focused retry button, and an authored name could impersonate a destination label. Keyboard regressions cover failed preview, rejected save and a rejected retry after a dropped response. Only the last case keeps the edits locked. The destination menu, grid headings and review resolve labels against the whole project using the same matcher as search and export.
