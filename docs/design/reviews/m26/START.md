# Milestone 26 opening prompt · D1

> **Archived prompt · [D1 implementation #327](https://github.com/cliffom/cartquilt/issues/327).** Retained for historical context. Use the current GitHub issue and [tracking guidance](../../../development.md#tracking-work) for new work. The instructions below to update or push a tracker entry have been retired.

Use this prompt from the Cartquilt repository root. Milestone 26 is the working title for **Editing trust and creator workflow refinement**.

---

Implement **D1 only · Disclose and review the full scope of a Live Blockout or Terrain proposal before approval**. A creator looking at one corner of a room must be able to discover, inspect and understand every other affected area before either the editor or Live MCP can commit the proposal. Deliver the tested change, documentation and audit checkpoint in a draft pull request against `cliffom/cartquilt:main`.

Before editing, fetch the latest `origin/main` and create a dedicated branch such as `codex/m26-d1-live-proposal-review` from it. If resuming existing D1 work, use its branch and PR. Preserve uncommitted work, including the local M26 planning files and baseline evidence.

## Establish the failure first

Read `AGENTS.md`, [workbench contracts](../../WORKBENCH.md), [component catalog](../../../DESIGN-GUIDELINES.md#choose-a-component), [Live tools and parity rules](../../../codex-plugin.md#feature-parity-requirements), [current tracker](../CARTQUILT_AUDIT_PROGRESS.md#milestone-26-proposal), [original D1](../milestone-closure-audit/desktop.md#d1--disclose-all-changed-regions-before-live-approval) and [post-M25 evidence](baseline/README.md). Record branch, HEAD, related work and local changes. Preserve user work. Use disposable projects and isolated sessions.

1. Trace the changed-cell calculation in `web/src/proposal-frame.ts` through `scene-desk.tsx`, `proposal-review.tsx` and `live-project.tsx` in `web/src/workbench/`, then the Go decision and write handshake in `internal/mcpserver/`. Determine where painting, acknowledgement, eligibility and commitment differ.
2. Before changing product code, add failing regressions for both sparse examples in the baseline. In a 192 × 120 room at 1024 × 768, put water at (2,2) and a wall at (189,117) in one Blockout proposal. Separately erase Terrain at those two positions. Leave the initial camera untouched. Capture the visible scope, decision attempts and revision. Exercise the editor and `review_proposal`. Keep simulated requests and real writes distinct. If HEAD already fixes part of this, prove it and address only the remaining gaps.
3. State the proposed review interaction and how it handles changes larger than the viewport. Then implement the smallest coherent solution meeting the checks below.

## Acceptance checks

- **D1.1 · Complete scope.** Show the target scene, relevant layer, affected cell count and locations of separated changes. Derive scope from the actual saved-to-candidate difference. Include erasures, both ends of moves, collision changes and affected Terrain neighbors. Exclude unchanged gaps and storage-only splits. Test sparse, overlapping, dense and no-change cases.
- **D1.2 · Accessible inspection.** Make every affected region discoverable by keyboard and pointer. Show what remains and offer a direct way to inspect it. Support either a legible complete overview or explicit review of the remaining regions. An outline, a count alone or a generic confirmation cannot establish review. Preserve the straightforward path for a fully visible edit. Keep large edits reviewable without requiring every tile to fit simultaneously.
- **D1.3 · Shared approval guard.** Refuse incomplete review in both the UI and Live MCP with an actionable remedy and unchanged bytes, revision and history. Bind review to the current project, proposal ID, base revision and candidate. Recheck eligibility during the guarded write. A prior acknowledgement, covered cell, clipped canvas, empty gap, saved comparison, hidden window or open dialog must never independently authorize acceptance. Invalidate obsolete review after replacement, project change or competing writes. Preserve existing stale, busy and draft protections.
- **D1.4 · Transaction and recovery.** After complete review, either path commits exactly the proposed change once. Prove it with a fresh headless read and file comparison. Repeat the decision after a lost reply, reject the opposite decision and verify replacement and dismissal. Keep dismissal available without completing review. Confirm Save and Ctrl/⌘+S cannot approve. Verify focus, camera, selection, unrelated work and subsequent manual editing.
- **D1.5 · Parity and qualification.** Supply automated regressions, before/after captures and version-appropriate editor and MCP guidance. Verify the decision matrix for both proposal kinds and both entry points. Record each host and any unverified cells explicitly.

## Engineering and verification

Keep scope calculation framework-independent. Reuse shared controls, existing operation semantics and Go revision authority. Keep review state out of saved game data. If the wire contract changes, update Go, TypeScript decoding, tests and tool documentation together. Preserve connection and tileset review. Do not relax D2’s independent-draft guard, expand UI allowances, weaken tests or change tolerances.

- Extend the relevant frame, [browser](../../../../tests/e2e/live-proposal.spec.mjs), [Go](../../../../internal/mcpserver/live_review_test.go) and [packaged Live](../../../../tests/desktop-live.mjs) checks. Include negative cases and a single-region positive control. The existing browser helper assumes immediate acceptance eligibility. Separate delivery from eligibility in new coverage while preserving its existing assertions.
- Run `npm run format` after Go or TypeScript edits, `npm run check:ui`, `npm run check` and affected Chromium and WebKit scenarios. Check focus, clipping, integer zoom and panel overlap at 1024 × 768 and 1440 × 900, plus 1280 × 800 and 1920 × 1080 for layout changes. Test suspension and return. Run applicable stock and instrumented package checks where available.
- Under `docs/design/reviews/m26/` add a separate D1 result with tested revision and local diff identity, evidence per criterion, commands, results and gaps. Update the living tracker and roadmap. Record consequential decisions under `docs/decisions/`. Preserve the original audit, checksums and opening evidence. Distinguish browser simulation, packaged automation and attended verification.

## Open the draft PR and hand off

1. Review the diff against `origin/main`. Stage and commit only D1 implementation, tests, documentation and relevant audit evidence. Include the M26 opening materials if they are still local so reviewers can follow the evidence links. Preserve unrelated edits. Push the D1 branch to `origin`.
2. Open a draft PR against `main` titled **Review the full scope of Live Blockout and Terrain proposals before approval**. Update the existing D1 PR if one exists. Follow the [PR template](../../../../.github/pull_request_template.md). Include the original failure, creator interaction, shared controls, before/after evidence, editor and Live MCP parity, test results and outstanding host checks. Report D1.1–D1.5 individually using the tracker’s verdicts.
3. Link the PR in the living tracker’s evidence log and push that update to the same branch. Verify the PR targets `main`, contains the final commit and remains a draft. Return the PR URL, head SHA, CI status, remaining risks and next verification step. If publication is blocked, report the exact blocker and what was saved locally.

Stop after the D1 handoff. Do not merge, enable auto-merge, close issues, change milestones or declare release qualification. Leave other findings and #322–323 separate.
