Continue Cartquilt Milestone 25 — Workbench maintenance and UI
exception cleanup — through completion of the remaining in-scope
work.

Work autonomously. I am authorizing implementation, testing,
documentation and local commits for the remaining milestone work.
Do not stop for routine decisions, individual exception approvals,
implementation reviews or permission to proceed between batches.

CURRENT CHECKPOINT

Repository: cliffom/cartquilt
Branch: codex/m25-318-update-from-png
Expected HEAD: ff974a3
Expected working tree: clean
Node standard: Node 24 LTS

The following work is complete and approved:

- #317 opening inventory and revised proposed dispositions.
- M25-081 — Update from PNG migration.
- M25-082 — Sheet pattern cell implementation and retention.
- Node 24 LTS standardization.

The original 164 exceptions currently reconcile to:
- 1 removed
- 1 approved retention
- 162 pending

Verify the actual repository state before proceeding. Preserve all
existing work and reconcile any differences without discarding it.

SOURCE OF TRUTH

Read the following before implementation:

- AGENTS.md
- docs/ROADMAP.md
- docs/design/WORKBENCH.md
- docs/DESIGN-GUIDELINES.md
- docs/design/CONTROL-GALLERY.md
- docs/design/reviews/CARTQUILT_AUDIT_PROGRESS.md
- docs/design/reviews/m25/exceptions.csv
- docs/design/reviews/milestone-closure-audit/acceptance.md
  (Milestone 25 section)
- docs/design/reviews/milestone-closure-audit/system.md
- docs/design/reviews/milestone-closure-audit/navigation.md
- docs/design/reviews/m25/START.md for historical context

Check Milestone 25 and GitHub issues #317–320 read-only.

The opening-only restrictions in START.md have already been
satisfied. This instruction authorizes the remaining implementation.

OBJECTIVE AND EXECUTION ORDER

The finite scope is Milestone 25, issues #317–320, the original
164 exception register entries and the 17 milestone acceptance
criteria.

1. Complete the remaining #318 component migrations and specialized
   control evaluations. M25-083 is authorized. Group related work
   into coherent batches instead of processing one ID per session.

2. Complete #319 interaction style consolidation, including the
   applicable audit findings, outstanding behavior investigations,
   and N2 forced-colors verification.

3. Complete #320 semantic color token consolidation, coordinating
   overlapping findings with #319.

4. Complete the integrated #317 reconciliation and final milestone
   audit after the implementation work.

Follow the approved proposed dispositions in the audit tracker.
Use engineering judgment where experiments demonstrate that a
proposal needs adjustment. Document the evidence and rationale.

AUTONOMY

- Implement, review, test and correct your own work.
- Make logical, focused local commits as batches pass their checks.
- Continue directly into the next batch without waiting for me.
- Maintain a clean working tree at completed checkpoints.
- Give concise progress updates at meaningful milestones.
- Do not repeatedly ask me to approve routine implementation
  choices or individual migrations.
- If one item is blocked, document it and continue all independent
  work.
- Collect genuine owner decisions into a single consolidated
  approval package at the end.

I authorize routine removals that meet the existing acceptance
and regression requirements.

For proposed retentions, complete the investigation, comparison,
regression evidence and recommendation autonomously. Where explicit
reviewer approval is still required, leave the disposition Pending
and collect it for the final consolidated approval. Do not invent
review evidence or claim approval that has not been granted.

QUALITY AND REGRESSION REQUIREMENTS

Follow all applicable repository guidance and milestone acceptance
criteria.

- Reproduce defects before correcting them.
- Preserve existing behavior, accessibility, keyboard navigation,
  visible focus, pointer behavior, pixel rendering, project
  compatibility and editor/MCP parity.
- Supply before-and-after evidence for meaningful changes.
- Run formatting, npm run check:ui, the UI policy tests,
  npm run check and affected Chromium and WebKit scenarios.
- Exercise the required desktop sizes, narrow navigation,
  representative real workflows and packaged hosts where available.
- Record unavailable native platform checks accurately.
- Never weaken tests, assertions, tolerances or checker rules.
- Never expand or regenerate the exception baseline to pass checks.
- Remove only allowances corresponding to verified migrations.
- Do not force specialized controls into unsuitable abstractions
  merely to reduce the exception count.

AUDIT AND PROGRESS TRACKING

Preserve the original independent audit, matrix, screenshots,
checksums, historical evidence and approved decisions.

Keep the following current throughout the work:

- docs/design/reviews/CARTQUILT_AUDIT_PROGRESS.md
- docs/design/reviews/m25/exceptions.csv
- docs/ROADMAP.md
- Supporting evidence under docs/design/reviews/m25/

Preserve the original register IDs, categories, keys and baseline
locations. Reconcile live findings by exact key and multiplicity.
Record ownership, rationale, regression evidence, reassessment
conditions, approvals and change references as applicable.

At each completed batch record:

- Completed exception IDs and associated issue.
- Implementation commit references.
- Checks performed and outcomes.
- Updated disposition counts.
- Remaining work and next batch.
- Outstanding decisions and unavailable verification.

Maintain a concise current checkpoint in the progress tracker so
a future session can resume from the repository without depending
on this conversation.

SCOPE CONTROL AND STOPPING CONDITIONS

Do not turn this milestone into an unlimited general code,
architecture, accessibility or product audit.

Additional defects discovered during implementation should be fixed
when necessary to satisfy Milestone 25 acceptance criteria or
prevent a regression introduced by this work.

Record unrelated findings as separate follow-up recommendations.
Do not automatically expand the milestone scope.

Do not repeatedly reopen previously approved work without concrete
new evidence of a regression.

Do not pursue cosmetic refinements indefinitely once the applicable
acceptance criteria are satisfied.

The objective is justified, maintainable exception ownership and
verified shared-control adoption. Zero remaining allowances is not
a requirement.

FINAL HANDOFF

Continue until all independently achievable Milestone 25 work is
complete.

Perform one final integrated verification and provide:

1. Verdicts for all 17 acceptance criteria.
2. Original, pending, removed and approved-retained counts by
   category and issue.
3. A consolidated list of proposed retentions awaiting my approval,
   with concise rationale and evidence links.
4. Any genuine blockers or outstanding native-platform checks.
5. A summary of implementation commits and verification results.
6. Separate out-of-scope follow-up recommendations.
7. A clear recommendation on milestone completion.
8. Confirmation that the original audit is intact and the working
   tree is clean.

Do not declare the milestone complete if mandatory evidence or
approvals remain outstanding. Distinguish implementation completion
from final milestone acceptance.

Do not push, create pull requests, edit GitHub issues, close issues,
merge branches or begin another milestone.

Begin now. Do not return a plan and wait for approval. Execute the
authorized work autonomously.
