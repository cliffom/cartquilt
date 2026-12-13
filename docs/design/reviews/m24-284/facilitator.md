# Desktop creator sessions · facilitator copy

**Pending evidence for [#284](https://github.com/cliffom/cartquilt/issues/284).** Keep this sheet out of the participant’s view. Recruit one new creator and one practiced tile editor author. Include a keyboard-first user in either group or add a third session. Obtain informed permission for anonymized notes, allow stopping at any time, and use no recordings by default. Do not send names, local paths, recents or personal projects. Keep private notes separate. Return only approved, de-identified observations. An author who saw the success criteria cannot supply a blind first attempt.

## Setup before each session

From a clean checkout of the candidate, record `git rev-parse HEAD`. With Node 24 and Go installed, run `npm ci`, `npm run build:release` then `node tests/creator-fixtures.mjs`. Alternatively pass an absolute path to the matching packaged CLI as the sole argument to the script. It prints a unique temporary folder and starting revisions. Repeat for each participant, host and reset. Open only these copies in the **packaged app** from the same build. Record package digest, OS, CPU, WebView version and whether the app was instrumented. Keep only one Live desktop connected, check its project path before every action, and close the disposable session before removing its folder.

Use an isolated test account and clean display. Log physical pixel resolution, display scale, OS text size, logical client width × height, zoom and input devices separately. Start at default scale. Run the first goal first and vary the order of the others. Record time or effort, pauses and wrong targets. Ask “What do you expect will happen?” before each decision. Do not demonstrate controls. Allow a pause, ask what they are looking for, then offer help only if requested or stuck. End the unaided attempt before giving any hint. Record exact help and the subsequent attempt on a separate row.

## Read one goal at a time

1. “Make a room with a starting point and a passage you can’t walk through. Try walking in it.” Later, “The start is obstructed. Get back to walking using only the keyboard.”
2. “Decorate the two outermost layers of this room. Alternate between them for ten marks in different squares. Reuse a colour or tile from each layer by sampling it. Come back after closing the project and check your work.”
3. “Something looks expensive to display here. Find what contributes to it, bring it within budget, reverse your change and explain what you learned.”
4. “Keep the wall change for delivery and leave the other change in progress. Send me just Pump House 32 and Annex pump-34 as Tiled maps.” Pause before download for the prediction. “Show me how you would continue your unfinished work.”
5. “You and a colleague edited this strip. Keep your ground in the first and third disputed squares and their work elsewhere. Decline the next suggestion and continue making a change of your own. Show what survived.”

## Facilitator-only checks and interventions

| Run and owner | Preparation and proposed criterion | Evidence to retain |
| --- | --- | --- |
| 1 · observer, Start | Blank project. Require unaided first Play, no documentation. After first run, obstruct the spawn with Solid ground. Ask about the error before keyboard repair. Then open the generated Entrance copy of Lockkeeper’s Crossing. In Pump House paint Solid ground at (4,5) without saving. Launch Play from entrance → Entrance A. Ask the creator to recover by keyboard from the resulting error. Confirm the next run from Entrance A starts at (32,40) px. | Record first route, position, blocker, whether the creator can explain it, visible focus, repair, movement stop, Escape return and one Undo. |
| 2 · observer, Paint | Willow Bank, Artwork 1 and 12. Assign separate squares x=5…14 on row 5, one mark per square. Have them sample each layer after its first mark. | Tally wrong layers, switches, pointer trips, inspector vs list scroll and sampling mistakes. Expect visible active target and reachable palette without scrolling the whole inspector. Compare each tile ID and coordinate in project.json after Save and reopen, including unchanged intermediate layers. |
| 3 · observer, Diagnose | Reedwater Quay, Towpath. Set camera to (96,0). Require dockhand-1 through dockhand-6, line 120. One possible repair moves Dockhand 1 from Y 120 to 104. | Record IDs, action count, 12 → 10 → 12 with Undo, retained camera and whether they distinguish a camera sample from a guarantee for the entire game. |
| 4 · observer, Deliver | Generated 34 rooms. In pump-32 paint Solid ground (2,2) then move the Courier one pixel right, leaving both changes unsaved. | Before export write down predicted saved targets, IDs and exclusions. Compare project.json with ZIP manifest revision and both .tmj maps. Require wall included, actor still X=73 on disk and in export, X=74 in draft. Verify Undo and Redo affect only the move and leave the export revision intact. |
| 5 · second writer and observer, Recover | Open Willow Bank twice at the same revision, in the desktop and a separate browser service started with `./cartquilt -port 0 -project ""` (Windows uses cartquilt.exe). Make an unrelated Artwork layer draft on desktop, then paint Solid ground x=4…7, y=1 there. Save Water x=4…8 on row 1 from browser. Have the creator save and resolve. | Require ground at 4 and 6, water at 5,7,8. Check Undo restores the second writer’s row and Redo restores the mix. Check the unrelated draft. Preview Water at (10,5) through [Live](../../../codex-plugin.md#control-and-inspect-the-live-desktop) with preview_blockout at the new revision. After dismissal verify no write, focus, camera, selection and next Undo. Make a keyboard stroke, save targets separately and verify the entire row, new stroke, layer and actors on reopen. |

## Accessibility follow-up · host operator

After unaided tasks test macOS VoiceOver in WKWebView and Windows Narrator or NVDA in WebView2. Record reader version, navigation mode, keyboard settings, any accessibility permission failure and **verbatim speech** or silence per step. For each desktop size (1024 × 768, 1280 × 800, 1440 × 900, 1920 × 1080 CSS pixels), check fitted zoom, crisp tile edges, one toolbar row, palette reach, light and dark art, selection without colour, scroll then Tab and Shift+Tab, held arrows and Enter, Escape, dialog return, failure and retry, Save and Undo. Narrow to 1023 and restore, then return through World. Repeat at OS reduced motion and 125% **system text** keeping ≥1024 CSS px. If the OS lacks that setting, record the limitation. A zoom or font simulation gets a separate row. Restore settings afterwards.

At the blocked start, listen for coordinates and blocker. On switching tabs and choosing a layer, listen for name and selected state. At partial save check outstanding target, exact Save scope and result. At a stale save check error, remedy, status and restored focus. Record each missed or duplicated announcement, trapped focus or offscreen control. Compare seen, heard and saved results independently.

## Copy one anonymous row per attempt or checkpoint

```text
Session code | role / experience | keyboard-first? | permission for anonymized notes?
SHA / package digest | host / OS / WebView / reader versions | fixture / starting revision
Physical px / display scale / text scale / client CSS px / zoom / motion | input and method
Goal / step / unaided or assisted | predicted outcome before action | proposed criterion
Observed actions / wrong targets / effort / prompts / recovery | exact speech / visible focus
Actual file, revision or archive difference | approved evidence reference | blocker / repeat step
```

Record pass, fail, blocked or untested per item. Report each person separately. Never infer comprehension from task completion or speech from DOM labels.
