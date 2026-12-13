# Share selected actors · #281

[Issue #281](https://github.com/cliffom/cartquilt/issues/281) · [CQ-17](../CARTQUILT_UI_UX_REVIEW.md#cq-17--make-these-actors-an-explicit-inspectable-reference--p1--l) · [Live tools](../../../codex-plugin.md#control-and-inspect-the-live-desktop)

## Matched review

In a disposable Threadvale, the Couriers use the same sprite at (32, 48) and (56, 48) px in Willow Bank. The room has two artwork layers. Both captures use the desktop origin in Playwright Chromium at 1024 × 768, fitted to 400%. The release-backed [scenario](../../../../tests/e2e/actor-share.spec.mjs) supplies the poll and command transport while the Go service supplies the project. The [packaged scenario](../../../../tests/desktop-live.mjs) uses the real desktop transport.

| [Main at 7b53052](before.png) | [Explicit share](after.png) | [Suggested move](review.png) |
| --- | --- | --- |
| ![Two selected Couriers without a share action](before.png) | ![Stop sharing has keyboard focus beside two IDs and their bounds](after.png) | ![The actor inspector offers Dismiss or Stage in sprite draft](review.png) |

The earlier CQ-05 inspector work already allowed selecting and positioning individual actors. At 7b53052 the pair was visibly selected, the desktop status had no actor IDs and the new regression failed to find **Share selection**. With this change one activation exposes `courier` and `courier-east` and a 36 × 16 px rectangle starting at (32, 48). A shared ActionButton keeps focus as its label changes to **Stop sharing**. The status gives the same target summary as the button description. No new toolbar stops or UI exceptions.

## Checks

- The four desktop sizes exercise keyboard activation, focus and selection status in Chromium and WebKit. The regression switches away and back, rejects old generations and review IDs, dismisses with Escape, suspends at a narrow width and returns. No physical touch or screen reader result is inferred.
- Selection, sharing, dismissal and staging send zero project writes. Staging makes one local move. Undo restores both Couriers and leaves a prior Blockout edit intact. The Go guard excludes provisional and missing identities. After an independent actor deletion, both staging paths reject the stale revision.
- **Save sprites** commits the reviewed group. A matching stdio actor batch on a twin copy uses the same history write ID so the saved projects and revisions can be compared exactly. [Model checks](../../../../tests/model.test.mjs) cover another workspace, changed bounds, invalid offsets and stale generations.

## Review corrections

Three disposable-project regressions failed at 6e3d634 and passed after correction in Chromium and WebKit.

- Two Couriers exchanged X positions on disk while their group had a local offset. Returning the draft to its old coordinates cleared the dirty flag. Their combined bounds still matched. Sharing now compares every saved actor with the retained baseline, as **Save sprites** does.
- At 1024 × 520 the inspector could clip the second line of the offset while leaving its midpoint visible. Staging now requires the whole suggestion to fit inside the inspector and window. Scrolling the suggestion fully into view permits the same review ID.
- A local staging request waited for the saved revision while a canvas marquee began. The inspector now checks the active gesture again after the read, keeping focus on the canvas and leaving history untouched.

A further review of `bd63a6a` found that replacing a suggestion on the same shared selection retained the previous staging state. Two regressions independently reproduced the old error message and the disabled Stage action. Both the pending read and any error now belong to the exact suggestion ID. A late failed read leaves the replacement actionable and the saved revision intact.
