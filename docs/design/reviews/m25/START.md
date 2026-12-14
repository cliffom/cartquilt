# Milestone 25 opening prompt

> **Archived prompt · [Milestone 25](https://github.com/cliffom/cartquilt/milestone/25).** Retained for historical context. Use the current GitHub issue and [tracking guidance](../../../development.md#tracking-work) for new work. The instructions below to update or push a tracker entry have been retired.

Use the following text in a Cartquilt checkout containing the local audit and progress files.

---

Start Cartquilt Milestone 25, **Workbench maintenance · UI exception cleanup**. Work on the opening pass of [#317](https://github.com/cliffom/cartquilt/issues/317) only. Produce a reviewable disposition of every original exception and identify the first small change for #318. Leave #317 open until the other work has landed and the integrated result has been audited.

### Read and verify

1. Read `AGENTS.md`, `docs/design/WORKBENCH.md`, the component catalog and exception rules in `docs/DESIGN-GUIDELINES.md`, and `docs/design/CONTROL-GALLERY.md`. Inspect the current shared controls, `scripts/check-ui.mjs`, `scripts/ui-exceptions.json` and `tests/ui-policy.test.mjs`.
2. Read [audit sections E–I](../CARTQUILT_MILESTONE_CLOSURE_AUDIT.md), [S1 and S2](../milestone-closure-audit/system.md), [N2](../milestone-closure-audit/navigation.md#n2--keep-the-active-editing-tab-visible-when-forced-colors-remove-shadows), the [progress tracker](../CARTQUILT_AUDIT_PROGRESS.md) and [register](exceptions.csv). Check the current milestone, issues #317–320 and linked changes read-only. Record HEAD, branch, local changes and differences since 0918591. Preserve existing work.

### Deliver the review

1. Compare the original 164 entries at 0918591, current allowances and live `workbenchFindings()` results **by exact key and multiplicity**. Check for changed meaning behind unchanged keys. Explain missing, duplicate, changed or new entries separately. Preserve the register’s original IDs and categories.
2. Inspect each caller or styling rule. For each row record a proposed action, responsible role, reason, applicable shared component or token and specific existing test or coverage gap. Group decisions only where the same reasoning applies to every linked key. For proposed retention, explain the interaction or rendering requirement and the condition for reassessment. Keep missing approval explicit. Apply the tracker’s evidence rules before marking anything Removed or Retained.
3. Prioritize routine commands under #318. Review spatial controls, thumbnails, held input, native disclosure, dialog focus and pixel rendering individually. Route repeated interaction states and N2 to #319 and semantic colors to #320. Record S1 checker cases as proposed follow-ups. Keep product and release defects separate.
4. Update the register and progress tracker in place. Link the register from `docs/design/WORKBENCH.md` and record the checkpoint in `docs/ROADMAP.md`. Preserve the original report, matrix, screenshots and checksums. Use relative links for local evidence.
5. Run `npm run check:ui`, `node --test tests/ui-policy.test.mjs` and `npm run check`. Verify the links, row counts, category totals and pending approvals. Report unavailable checks accurately. This pass changes documentation only.

### Boundaries and handoff

Do not change production code, CSS, tests, checker rules or the exception baseline. Do not commit, push, open PRs, post comments, edit GitHub or claim approval. Leave #318–320 implementation for separate changes.

Return the changed files, per-category starting/pending/removed/retained counts, unresolved evidence, verdicts for 317.1–317.4 and a proposed first #318 change. Name its exact register IDs, shared control, user-visible behavior to preserve and regression checks. Stop after this handoff.
