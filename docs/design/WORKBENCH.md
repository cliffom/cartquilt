# Workbench control inventory and review

Use the [component catalog](../DESIGN-GUIDELINES.md#choose-a-component) for API choices and [UX](UX.md) for editing behavior. This inventory started with the production React workbench at e4c3fd0. Paths below are relative to [workbench](../../web/src/workbench/) and [browser scenarios](../../tests/e2e/). The last column identifies migration work. It does not grant permanent exceptions.

## Inventory

The [integrated Milestone 25 review](reviews/m25/integrated.md) records the current decisions and [live exceptions](reviews/m25/integrated.md#owner-approval-package). Use the [shared interaction rules](../DESIGN-GUIDELINES.md#interaction-styling) for recurring menu, toggle, preview and controller feedback. Use the theme roles for surfaces, errors and overlay paint. Keep coordinates and sampling local.

The [Milestone 25 exception register](reviews/m25/exceptions.csv) traces each original allowance at `0918591` to its caller or rule, proposed action, responsible role, regression evidence or gap, and reassessment condition. The [approved plan](reviews/CARTQUILT_AUDIT_PROGRESS.md#inventory-approval) leaves final decisions to the evidence for each change. See the [#317 review and evidence rules](reviews/CARTQUILT_AUDIT_PROGRESS.md#milestone-25) before changing an allowance or counting an exception as retained.

| Need | First choice and caller | Evidence and consolidation |
| --- | --- | --- |
| Labeled commands and creation | ActionButton and AddActionButton in ui/controls.tsx. artwork-inspector.tsx uses AddActionButton for visible Add artwork layer and TooltipButton for its compact icon. | artwork-layers.spec.mjs. Keep the two presentations on the same command. Avoid local plus alignment. |
| Compound buttons | Button is the low-level primitive for composite content such as world-map.tsx cards and sheet-palette.tsx tiles. | world-map.spec.mjs, artwork-painting.spec.mjs. Keep thumbnail geometry local. Use ActionButton for ordinary text commands, with truncate for single-line names. |
| Icon tools, launchers and tabs | tooltip-button.tsx and ui/settings-play-actions.tsx in scene-desk.tsx and world.tsx. SegmentedChoice for inspector switches. | shared-controls.spec.mjs, scene-toolbar.spec.mjs. TabButton owns editing-mode focus, activation and arrow navigation. |
| Action popovers | Scene Export and Play from entrance use TooltipButton and a popover Fieldset in scene-desk.tsx. | artwork-import-export.spec.mjs checks saved data and containment. Share anchoring, tooltip suppression and placement checks. A command is distinct from a selected value. |
| Value pickers and search | GroupedChoice for terrain groups, Choice or PopoverChoice, useChoicePopover and ui/list-search.ts. See terrain-picker.tsx and scene-type-field.tsx. | shared-controls.spec.mjs. Reuse keyboard navigation and fallback selection. Keep catalog IDs stable. |
| Context actions | ui/context-menu.tsx with groups and items, used by scene-tile-menu.tsx and world-scene-menu.tsx. | canvas-context-menu.spec.mjs. Capture targets at open. Share dismissal and keyboard navigation. |
| Fields and validation | Field, FieldLabel, CheckField, NumberField, Input, Select, Textarea and Fieldset in ui/fields.tsx. See profile-fields.tsx. | world-settings.spec.mjs. Keep units, labels, intermediate drafts and validation beside the input. |
| Inspector sections | InspectorHeading for a static title and adjacent actions, Disclosure for inline content and SegmentedChoice for scope. See artwork-inspector.tsx and world.tsx. | inspector-layout.spec.mjs and actor-geometry.spec.mjs cover alignment, keyboard focus and detached drafts. The ellipsis menu in World and the View menu in Scene retain separate dismissal behavior. |
| Dialogs | WorkbenchDialog, DialogActions, useNativeDialog and useDialogTrigger. Reuse confirmation-dialog.tsx for destructive actions. | shared-controls.spec.mjs, project-picker.spec.mjs. Keep scene-playtest.tsx lifecycle and controller focus specialized. Use WorkbenchDialog for GBC diagnostics and Play Info. |
| Status and errors | save-status.tsx in World and Scene for persistent state. ui/toast-region.tsx for transient results. | scene-toolbar.spec.mjs, artwork-saving.spec.mjs. Derive outstanding targets from document state. Keep failure remedies visible. |
| Art, actors and diagnostics | tile-thumbnail.tsx, tile-browser.tsx, object-position.tsx and gbc-diagnostics-panel.tsx with library controls. | sprite-placement.spec.mjs, gbc-sprite-diagnostics.spec.mjs. Reuse IDs and selection. Keep sampling, footprints and camera calculations in the domain. |

## Interaction contracts

- A selection has a visible target. A context action keeps the position or identity captured at open. Switching views preserves valid context. Text fields own editing shortcuts while focused.
- Escape cancels the innermost pending action first. Restore focus to the launcher or the next meaningful target if removed. Cancellation adds no edit. Keep pointer and keyboard operations equivalent.
- Commit one logical gesture per undo step, including paired edits. Preserve unrelated history, drafts and focus after failures. Expose the target of Save and history commands. Test what Play uses and what exported files actually contain.
- Keep camera and selection in Workspace, baselines and history in SceneDocument, and saved revision checks in Go. Reject stale writes. For Live proposals, verify the displayed candidate before accepting it and preserve unrelated drafts on dismissal.

These contracts guide new changes. See the [1.0 roadmap](../ROADMAP.md#workbench-quality-for-10) for direction and [GitHub issues](https://github.com/cliffom/cartquilt/issues) for outstanding authoring and recovery gaps. Attach merge evidence to the PR and record verdicts on the linked issue using the [tracking guidance](../development.md#tracking-work).

## Merge evidence

1. Name the affected workflow and canonical control. Demonstrate the original failure with a regression for a fix. Verify the control in a real disposable project. Check pointer and keyboard entry, visible focus, Escape, cancellation, failure and recovery where applicable.
2. Use 1024 × 768 and 1440 × 900 for desktop editing. Add 1280 × 800 and 1920 × 1080 for layout changes. Retain narrow World and return-to-World checks for affected navigation. Protect fitted zoom, nearest-neighbor pixels, visible actions and reachable scrolling.
3. Assert geometry relative to the target and test the saved outcome separately. Mark representative cross-engine scenarios with @platform-parity for Chromium and WebKit. Exercise packaged hosts for native behavior. Record missing coverage explicitly.
4. Run npm run check and the affected browser scenarios. Review visible changes side by side. Require a reason and reviewer approval for exceptions, changed baselines and tolerance adjustments. Keep production bundle checks for dependencies and entry points.
5. Apply the [feature parity criteria](../codex-plugin.md#feature-parity-requirements) for authored changes. Show shared operation, editor and MCP evidence plus tool docs, or link the approved exception. Identify presentation-only work explicitly.
