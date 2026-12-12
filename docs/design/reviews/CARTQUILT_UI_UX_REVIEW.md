# Cartquilt UI/UX review

> This review records the editor as of [11 December 2026 at `e4c3fd0`](https://github.com/cliffom/cartquilt/tree/e4c3fd0bbf3c253e3ca3939d0d57862f39751cdd), before Milestone 1. See the [workbench roadmap](../../ROADMAP.md#workbench-quality-for-10) and its linked issues for current implementation status.

**Release decision · Hold broad 1.0 approval. Continue the creator preview.**

Desktop editing from 1024 × 768 · Design review only

[Assessment](#a-executive-assessment) · [Scores](#b-design-scorecard) · [Walkthrough](#workflow-evidence) · [Agent trials](#human-and-agent-handoff) · [Findings](#c-detailed-findings) · [Workspace](#d-proposed-workspace) · [Roadmap](#e-delivery-roadmap) · [Top ten](#f-ten-changes-in-impact-order) · [Evidence](#evidence-index)

## A. Executive assessment

**Cartquilt makes a compelling case for designing the walk through a game before drawing it.** The strongest demonstration takes less than a room. On Towpath I could move a 160 × 144 camera, locate six actors on an over-budget scanline, move one by 16 pixels, see the estimate fall from 12 to 10, then undo it. The agent reported the same six actors and reproduced the repair. That is a stronger reason to adopt Cartquilt than another tile brush.

The weak point is knowing **what a command will change, what is already on disk and how to get back**. I could have two dirty tabs, save Sprites, see both header messages continue to say “Unsaved changes”, and find the next Save disabled. In that same strip Undo could reach into Artwork. Play used working content, Export used saved content, and a conflicting save led to two 97 px previews and no resolution command in the comparison. Each rule has a reason. Together they put the burden of remembering those reasons on the author.

![The Artwork draft survives a successful sprite save. The tab color changes while both header messages remain.](release-review/one-save.png)

The shell already has a distinct identity. The small leaf accents, warm graphite surfaces, sharp art, fixed tool locations and restrained typography work. **It looks closer to finished than it behaves.** Basic painting feels deliberate. Switching between making, testing, saving and resuming work still feels like moving between features built at different times. A broad release would make that inconsistency especially expensive for people who trust a second writer with their files.

**Release gates.** Require a discoverable route to first Play, accurate save and history scope, reliable menu placement, a usable actor draft inspector, and a demonstrated way out of a real same-layer conflict without sacrificing either version. Require an attended Live review on both desktop hosts before promising seamless agent handoff. No confirmed silent loss or irrecoverable critical failure in this review warrants P0. A safe rejection can still be a serious productivity failure.

### What the product should own

The [vision](../../VISION.md), [architecture](../../ARCHITECTURE.md), [UX specification](../UX.md), [control guidelines](../../DESIGN-GUIDELINES.md), [decision log](../../decisions/README.md), [roadmap](../../ROADMAP.md), [editor guide](../../editor-guide.md), [handoff formats](../../authoring-workflows.md) and [plugin contract](../../codex-plugin.md) set the baseline. D01, D03, D05, D06, D11–13 and the later toolbar, sprite history, external review and Live decisions matter most here. I treated proposals as intent and checked the running release build. The three tabs are present even though the last layout entry still says “Proposed”.

| Author’s question | Best home | Boundary to preserve |
|---|---|---|
| Where does the player go next? | World graph and room list | World positions organize the map. Only a named exit targeting an entrance creates a traversal. |
| What can the player do here? | Blockout, effective collision, Play | Terrain, movement profile, applicable footprints and explicit overrides determine movement. A planning marker alone cannot connect rooms. |
| What will the player see? | Artwork layers and sprite placements | A project asset can have many uses. A placed actor has its own identity and pixel bounds. Hiding a reference changes the view. |
| Will it work on the target? | Camera estimate, traversal checks, replay, export | A camera sample and simulated route are evidence with limits. Neither certifies compiled hardware performance. |
| What did we change together? | The current canvas and its history | Keep local selections and camera in Workspace, drafts and undo in SceneDocument, authoritative validation and revision in Go. |

World and Scene are the right two destinations. “Assets” is currently a capability spread across the pickers, sheet controls and import manager. Play is a temporary state. Promoting either to a permanent third desk would impose a navigation cost on every session. The missing relationship is between a *finding* and its *editable subject*. World’s **Edit entrance** already demonstrates the pattern.

## B. Design scorecard

Scores are expert judgments on exercised surfaces. **1–2** means basic work routinely fails, **3–4** means substantial workarounds, **5–6** means workable with recurring friction, **7–8** means strong across ordinary tasks with identifiable gaps under pressure, and **9–10** requires exceptional first use, repetition and recovery. Overall polish weighs repeated authoring and trust most heavily. It is a separate judgment. No score is assigned to unobserved native rendering, assistive technology performance or real hardware.

| Dimension | /10 | Decisive evidence |
|---|---:|---|
| Visual design | 8 | [Artwork](release-review/art-1440.png) has a clear focal plane and restrained theme. Small metadata and repeated outlines flatten hierarchy. |
| Visual consistency | 7 | Consistent desk geometry and icons, divergent [menu anchoring](release-review/export-wide.png) and disclosure conventions. |
| Information architecture | 7 | World → Scene works. Links, profile, type, imports and camera checks require knowledge of separate entry points. |
| Discoverability | 5 | [Missing spawn](release-review/first-play.png), an unlabeled diagnostics chevron and a brush without a tile all require inference. |
| Canvas ergonomics | 8 | 57–70% working viewport, integer fit, collapse and good cancellation. [Dense stacks](release-review/twelve.png) displace the palette. |
| Workflow efficiency | 6 | Repeated Place, strokes, replay and paired moves are fast. Precise actor editing and multi-target saves interrupt them. |
| Interaction consistency | 6 | Predictable context targeting and Escape coexist with different V/G meanings and mismatched Save/Undo scope. |
| Accessibility | 6 | Keyboard canvas, labels and focus returns work. Eleven Tab presses, state conveyed by hue and disabled actor rows remain obstacles. |
| Error prevention and recovery | 7 | Revision checks, protected references and transaction undo are strong. [Conflict resolution](release-review/compare.png) stalls after inspection. |
| Human and agent collaboration | 6 | Tested deterministic comparison, repair, inverse edits and Live refusal. Selection context and visual authorship remain weak. Visible acceptance excluded. |
| Design system maturity | 7 | Good shared, native-based primitives. Too many locally styled tool groups, text sizes, menus and feedback lifetimes. |
| Overall product polish | **7** | Credible daily editor for a trained author. The most important remaining defects show up across workflows. |

### Competitive judgment

These are comparisons to documented interaction conventions, not timed competitor benchmarks. The risks in the last column are design judgments about adopting those conventions here.

| Reference | What transfers | Cartquilt’s position and the trap to avoid |
|---|---|---|
| [GB Studio scenes](https://www.gbstudio.dev/docs/project-editor/scenes/) | Scene type explains gameplay and leads to applicable settings. | Geometry can be tested with no finished art. Surface the relevant profile and missing spawn in context. Avoid collecting every engine option in Scene details. |
| [Tiled stamp brush](https://doc.mapeditor.org/en/stable/manual/editing-tile-layers/) | Sampling a region should feed painting immediately. | Source sheets, stamps and terrain rules are credible. Keep the palette reachable and let a selection become a reusable brush. Preserve right-click for the captured tile menu. |
| [Aseprite eyedropper](https://aseprite.org/docs/eyedropper/) | A temporary sample gesture preserves painting rhythm. | Keep I. Trial a held modifier that shows the sampled layer and returns to the exact brush shape. Resolve OS conflicts first. Avoid pixel-editor tools unrelated to scene composition. |
| [Figma selection](https://help.figma.com/hc/en-us/articles/360040449873-Select-layers-and-objects) | A canvas hit can reveal ordered candidates and correspond to an inspector row. | Cartquilt can explain physical occupancy as well as draw order. Offer a named overlap choice. Never implicitly edit a hidden reference or borrow an arbitrary group hierarchy. |
| [Godot editor](https://docs.godotengine.org/en/stable/getting_started/introduction/first_look_at_the_editor.html) | Keep contextual properties spatially stable. | The right inspector is a strong start. Keep its active subject visible. A node tree, general docking and bottom console would consume the 1024 px budget. |
| [VS Code workspace](https://code.visualstudio.com/docs/editing/getting-started/userinterface) | Give frequent commands keyboard access independent of panel visibility. | Start with searchable room switching and a direct canvas focus command. A general extension surface or multi-editor split has little demonstrated value here. |
| [Linear selection and actions](https://linear.app/docs/creating-issues) | Highlight, selection, context action and Escape have distinct meanings. | Cartquilt’s captured tile menus are precise. Apply equal care to selection in lists and to concise state labels. Avoid hiding essential actions until hover. |

**Switching case.** A Tiled author gets editable maps back plus a way to test collision, routes and budgets before export. A GB Studio author gets playable geometry before committing to backgrounds and deterministic changes an agent can inspect. They would plausibly switch back over a buried palette, an unexplained stale export, or having to save to move a new actor precisely. People needing a complete scripting, audio and build environment will still need an engine. Position Cartquilt honestly as the place to design, validate and hand off rooms. These are adoption hypotheses, pending research with migrating creators.

## Workflow evidence

### Method and limits

I built the checkout with `npm run build` and `go build -tags release`, served it on loopback, and drove the actual editor with Playwright using pointer, keyboard, forms, file inputs and screenshots. Fresh projects, copied Threadvale, Lockkeeper’s Crossing, Forest Path, Reedwater Quay, World Options and imported fixtures lived in temporary folders. Additional stress cases used 12 layers and 34 scenes. The 32 extra rooms came from `create_scene_batch`. No example project was edited in place.

**Evidence key.** **Walk** means a focused browser trial, **Test** means a repository scenario I ran, **Live** means replies or state from the isolated instrumented macOS host, and **Source** means a behavior or limit identified in implementation. All proposed controls, predicted benefits and estimates are design judgments. Click counts describe the exercised path or a named shortest path. One press, command, drag, field fill or choice counts as one action. Waiting, scrolling and OS file selection are excluded. “+” marks optional input or variable distance. No participant timings or conversion rates were collected.

**Verification.** The Playwright selection excluded names matching `benchmark|performance`. Initially 319/320 passed. A test used an older hard-coded MCP executable and rejected `brushSize`. In isolation with editor and MCP built from this checkout, that scenario passed. 316 passed together, then the remaining four passed after I supplied the missing Vite and CSS files in the temporary copy. All 320 selected cases therefore passed across runs. The repository’s `npm run check` also passed, including the Go suites and 83 Node tests. The transport test required local socket access. These include WebKit-specific cases and some out-of-scope narrow tests. Passing tests establish behavior, not usability. I separately compared Scene export placement in Chromium and WebKit at each size.

The packaged Live runner twice timed out waiting for a visible window. A narrower isolated probe exercised real Live commands and native test gestures. The host reported a hidden canvas when asked to capture it. I could verify refusal and dismissal, not visually confirm desktop preview, successful visible acceptance, post-accept Undo or native screen quality. I did not test Windows, OS picker appearance, physical controllers, screen readers, full Tiled round-trip, an emulator or a cartridge. Browser tests exercised archive contents and simulated input. No claim of exhaustive device, menu permutation or disability coverage is intended.

### Viewport audit

Same Willow Bank document and working layer, resized without reopening. Dimensions below are CSS px, measured client boxes for the scene viewport and plane. The inspector is the full layout track including border and scrollbar allowance. World map widths are rounded track calculations. The viewport percentage includes pan margins and excludes the footer and inspector.

| Workspace and captures | World map width | Scene viewport | Share | Fit plane · 20 × 14 | Inspector | Assessment |
|---|---:|---:|---:|---:|---:|---|
| 1024 × 768 [World](release-review/world-1024.png) / [Scene](release-review/art-1024.png) | 614 | 774 × 579 | 57.0% | 640 × 448 · 4× | 250 | Compact selection works. A 20 × 18 room at 4× leaves just 3 vertical px. Protect height. |
| 1280 × 800 [World](release-review/world-1280.png) / [Scene](release-review/art-1280.png) | 819 | 1011 × 611 | 60.3% | 800 × 560 · 5× | 269 | Full clipboard tools fit. The height gain over minimum is only 32 px. Retain compact inspector rules. |
| 1440 × 900 [World](release-review/world-1440.png) / [Scene](release-review/art-1440.png) | 922 | 1138 × 711 | 62.4% | 960 × 672 · 6× | 302 | Best everyday balance. Plenty of horizontal room for a named save and readable status. |
| 1920 × 1080 [World](release-review/world-1920.png) / [Scene](release-review/art-1920.png) | 1330 | 1618 × 891 | 69.5% | 1120 × 784 · 7× | 302 | Integer scaling preserves edges. A larger room benefits more than this small fixture. Avoid filling the margins with permanent panels. |

The 38 px project bar, 47 px heading, 48 px tools and 56 px footer consume 189 px at every width. [Collapse](release-review/collapsed.png) returns the inspector track. Automatic fit can remain height-limited. The real opportunity at minimum size is vertical room and access to the working target. Removing 23 px of chrome would add about 17,800 viewport pixels at 1024 without guaranteeing another integer zoom step.


### Task ledger

Each row pairs the path with the most consequential friction or safeguard. The counts are reproducible examples, not averages. Test references below live in [tests/e2e](../../../tests/e2e/).

| Task and evidence | Actions and context | Feedback, risk, and best next move |
|---|---|---|
| Walk + Test · [Launch](release-review/launch.png), create, reopen | New → name → folder → Create, 4. Open → path → Open, 3. Recent, 1. | Browser paths demand filesystem knowledge. Browse, recents and a delayed busy state mitigate it. Preserve cancellation and existing-folder rejection. No onboarding carousel. |
| Walk · [Empty World](release-review/empty.png) → [first room](release-review/first.png) | First scene → name → Enter → Open, 4 with defaults. Drag card, 1. | [New scene](release-review/new.png) translates tiles to screens particularly well. Creation leaves the author back at the map. Keep arrangement available and focus Open for immediate entry. |
| Walk + Test · [Map actions](release-review/world-context-menu.png), move and navigate | Click selects, double-click opens, middle-drag pans. Keyboard Move on map avoids dragging. Title → room, 2 plus search by eye. | The list, thumbnail and inspector agree on identity. Map moves persist independently. At scale, wrapped names and shrinking labels cost more than zooming. See CQ-09. |
| Walk + Test · [Create a destination](release-review/source.png) and connect | Create destination → name → Enter → add entrance → name → tile → save → exit name → tile → create, 10 with defaults. Three forms and an intervening inspector action. | Keyboard focus advances well and out-of-bounds exit dimensions stay editable. Cancelling the exit retained earlier saves. [Completed route](release-review/two-room-world.png). CQ-06. |
| Walk + Test · Paint geometry and mark spawn | Default Solid ground → drag, 1. Choose another material and drag, 2. Marker + → pick cell → configure → apply, 4+. | Immediate local stroke and single Undo. A new player has to infer how to enter this path from failed Play. Keep drag, Shift-line, rectangle, fill and Escape. CQ-04. |
| Walk · [Inspect collision](release-review/collision.png) | View → Collision overlay → close, 3. Override → Force open → tile, 3. Secondary click → Cell info, 2. | At (0,5) Solid ground remained while collision became Open. The readout explains the override and focus goes to the disclosure. Avoid a second editable collision map. CQ-14. |
| Walk + Test · [Import](release-review/import.png) a sheet or sprite | Imports → Import → PNG → submit, 4. Changing format adds 1. Tiled also needs the referenced sheet and definition. | Wrong-size tiles are rejected in the form. Import commits to the catalog while a painting draft survives. [In-use pack](release-review/used-import.png) gives a route to each placement’s room. CQ-16. |
| Walk + Test · Paint tiles, variants and connected terrain | Artwork → add layer → choose tile → stroke, 4. Later strokes, 1. Browse → tile, 2 when in view. | [Sheet browsing](release-review/tile-browser-desktop.png) retains source positions, search and keyboard navigation. Stamp alignment, terrain preview rejection and a single undo for a matched stroke are worth preserving. Empty-brush ambiguity and trips through the layer stack slow repetition. CQ-07, CQ-11. |
| Walk + Test · Organize layers | Add or eye toggle, 1 each. Row menu → action, 2+. Reorder via grip or commands. Move plus Include terrain can cross two targets. | Lock, visibility and editing target are distinct. [Layer deletion](release-review/delete-artwork-layer-1440x900.png) and Undo protect the stack. Compact selection hides the paired move option. Retain one transaction and report both targets. |
| Walk + Test · Place, move and remove actors | Sprites → Courier → two clicks, 4. Marquee → drag → Backspace → Undo, 4. Drag for tile moves. Row → Y → Save, 3 once eligible. | [Ghost](release-review/ghost.png), [group](release-review/group.png), [removal](release-review/deleted.png), [restore](release-review/restored.png). Place stays active. Disabled rows force a save before precise form work. CQ-05. |
| Walk · Diagnose hardware | From Blockout with frame hidden, View → frame → dismiss → diagnostics → X End → peak, 6. Close → Sprites → row → Y → Save → reopen diagnostics, 6 more. | The warning traces real contributors, but does not select an actor. Undo restores the overage. Bring the editable subject to the finding. CQ-08. |
| Walk + Test · [Play](release-review/play.png), record and return | Play, 1 if spawn exists. Record → movement → Stop → Replay, 4+. Escape from [help](release-review/shortcuts.png) then Escape to desk, 2. | [Platformer recording](release-review/recorded.png) paused with the route action available. The help trigger and then Play regained focus. Input replay after repaint is a signature feature. CQ-15. |
| Test · Save a route and run it again | Open routes → name → choose expectation if necessary → save → run, 4+. | Final scene and ordered transitions test different things. Missing targets stay diagnosable. Keep project routes accessible from both desks. `milestone-14.spec.mjs`. |
| Walk + Test · Undo, redo, save and reopen | One gesture → one Undo → one Redo. Two dirty, independent targets require Save → switch → Save, 3 if starting on one. | Browser reload restored saved content and mode in the import test. World → Open after Sprites returned to Blockout in my trial. Remaining drafts survived. CQ-01, CQ-10, CQ-12. |
| Walk + Test · Export | Scene → format, 2. [World archive](release-review/world-export.png) → choose rooms → export, 2+. | ZIP checks covered saved Tiled content, IDs and dependencies. GBDK test inspected a saved spawn and C source with a conflicting draft still present. No compile test. CQ-02, CQ-03. |

### Interaction contract

| Input | Current evidence | Rule to adopt or retain |
|---|---|---|
| Primary and secondary | A World card selects on click and opens on double-click. A sprite list row launches Move actor. [Tile menu](release-review/tile-menu.png) captures a coordinate. [Marker flyout](release-review/marker-context-submenu.png) offers placement and can also identify [overlapping entries](release-review/cell-info-inline-edit.png). | Select on primary. Use activation or a named edit action for properties. Keep context commands tied to their invocation, with Shift+F10 parity. |
| Gestures | Source · card release moves beyond 4 CSS px, empty-space click clears within 4, sprite placement cancels at ≥4. Painting must start provisionally on press. | Test 3/4/5 px explicitly. Share a threshold for click-versus-drag classification where intent matches. Keep uninterrupted drawing and intentional cancellation of empty Place drags. |
| Navigation | Wheel changes integer scene zoom about the pointer. Ctrl/Meta wheel is left to the host. H toggles pan and middle drag is temporary. Grid, frame and reference visibility are separately controllable. | Keep pointer anchoring and pan without changing the selection. Preserve camera across mode changes. Distinguish panning the work surface from moving the simulated camera. |
| Tool and shape | B paints or places, E erases, V selects or moves, M is available in two modes. G is fill in two modes and Move in Sprites. R changes painting shape. | Preserve B/E/I and tool × shape. CQ-13 makes selection a reusable skill. Never treat a hidden layer as an implicit target. |
| Escape, Delete and Backspace | Test + Source · Escape closes an inner surface first and can cancel a stroke, paste, hand or selection. Both removal keys clear eligible canvas selections. Input fields are protected. | One Escape unwinds one level. Destructive commands must disclose scope and support Undo. Keep confirmation for irreversible deletion and dependency changes. No confirmation per stroke. |
| Focus, loading and errors | [Keyboard](release-review/keyboard.png) shows the canvas outline and dashed cursor. Test · slow project open, retry after lost responses, blocked resize, deletion, browser switches and collapsed inspector recovery are exercised. | Keep the delayed busy treatment and field feedback. Announce save results once. Focus a remedy when returning from failure. Never clear a draft on a timeout. |

### Human and agent handoff

I used the built CLI over newline-delimited MCP, the same Go project on disk as the editor, plus a separate, instrumented Wails host on its own socket. The following log deliberately omits private paths and ephemeral IDs. The [contract](../../codex-plugin.md), [stdio helper](../../../tests/e2e/helpers/mcp.mjs) and [packaged test](../../../tests/desktop-live.mjs) provide reproducible entry points.

| Scenario | Trial and result | Implication |
|---|---|---|
| Human starts, agent extends | Walk · saved Solid ground at x=1…3, y=1 in `willow-bank`. `inspect_scene(includeCollision=true)` returned `.###................` on that row. Two identical `preview_blockout` calls for Water at x=4…8 matched. `apply_blockout` returned the previewed blockout. Reusing the old base returned “project changed on disk”. | Stable IDs, ordered edits and revision checks support deterministic collaboration. A preview can be validated without changing the baseline. |
| Human edits concurrently | Walk · before that apply I painted Solid ground x=4…7 locally. [Before Save](release-review/external.png) the local stroke was still present. [Save failed](release-review/conflict.png) and [comparison](release-review/compare.png) preserved both versions. Retry without resolution failed again. | Headless can save while a browser draft exists. The guard protects against stale commits. It cannot mediate intent. A four-cell overlap and a one-cell external extension should be reviewable separately. |
| Agent starts, human continues | Walk · 32 batch-created rooms appeared on reload. Live · created Gate, applied water, navigated to Blockout. Probe reported Saved and no Undo. A manual paint gesture produced a draft and enabled Undo. Undo returned to Saved. | The human can continue. In this path a direct agent save did not supply a local undo entry. Keep human history distinct from reversal of external commits. |
| Select this content | Live + Source · `desktop_session` returned project, revision, desk, scene, mode, dirty scene IDs, playtest and blockers. The [state type](../../../internal/mcpserver/desktop.go) omits actor selection, region and active artwork layer. | “Move these two” cannot reliably resolve from session metadata alone. A screenshot cannot establish identity. CQ-17. |
| Resolve a budget finding | Walk · `diagnostics` on `towpath` at camera (96,0) returned 24 objects, peak 12, y=120 and `dockhand-1` through `dockhand-6`. `edit_scene` → `artwork/edit-actors` moved the first from (168,120) to (168,104). Peak 10. Applying `actorBatchUndo` at the returned revision restored 12. | Agent and human paths agree. A meaningful receipt can show the affected actor and measured consequence. Test again after movement, since a different scanline may become the peak. |
| Protect human work | Live · open Settings prevented room creation. A later local paint produced `dirty=true`, the exact dirty scene and a blocker. A fresh direct apply was refused. | Check local work in addition to revision. Do not generalize Live safeguards to independent headless processes. |
| Review or reject | Live · attempted acceptance behind Settings was refused. Dismissal preserved the inspected revision. Another candidate reported `proposalId`, `dirty=false` and an enabled blockout Save while the UI probe reported “Unsaved changes”. Capture and acceptance refused the hidden view. Dismissal restored Saved. | The protocol distinguishes proposal and draft better than the editor label does. Successful visible acceptance, revision after modification and native visual comparison remain release checks. |

**Architectural boundary.** Keep typed stable references, preconditions, exact-candidate acknowledgement, validation, idempotent retries where supported, inverse operations and collision/simulation parity below React. The UI should expose affected objects, source when known, consequences and the next reversible decision. Raw revisions belong in expandable technical detail. Keep bulk layout, ASCII input and batch migration under the [documented exceptions](../../codex-plugin.md#mcp-only-exceptions). No permanent chat pane is needed.


## C. Detailed findings

**P0** blocks essential work or risks data loss. **P1** seriously impairs usability or repeated work. **P2** materially improves clarity or consistency. **P3** refines presentation or a minor interaction. Effort is comparative, with **XS** for a local string/style, **S** for one component and tests, **M** for coordinated interaction changes, **L** for a workflow across surfaces and **XL** for new transaction or history semantics. Estimates include regression coverage. Paths in `code` are relative to [web/src/workbench](../../../web/src/workbench/) unless prefixed by `internal/` or `web/`.

### CQ-01 · Show what Save actually covers — P1 · M

**Scene header, tabs and switcher · Walk + Source.** [Two drafts](release-review/group.png) → [Save sprites](release-review/one-save.png) → [blocked switch](release-review/switch.png). The second tab’s color changed, the disk icon disabled and both header messages still said Unsaved changes. The switcher listed a room without a target or direct link. The active Save has a good accessible name but hides its scope at rest.

**Impact and decision.** A successful write can look like a failure. Replace redundant scope text with “Sprites saved · Artwork unsaved”, then a persistent target count. Add a small star to each dirty label, retain its accessible description, and name Save where it fits. Link each outstanding target from the switch dialog. Keep scoped writes and explicitly name the paired artwork/terrain case. This makes a successful partial save legible without silently expanding its scope.

**Accept when** saving one of three dirty tabs identifies the saved target, marks the remaining two without hue, preserves their history, and each switcher link opens its actual draft. A draft in another room stays discoverable. A failed save names the target and retains focus or offers a focused remedy.

**Source** · `save-status.tsx`, `scene-desk.tsx`, `project-picker.tsx`, `world.tsx`, `scene.css`.

### CQ-02 · Compare and resolve in the room — P1 · XL

**Scene save conflict · Walk + Source.** [Expanded comparison](release-review/compare.png). Each 97 px figure at minimum size represents 20 columns, under 5 px per cell. The summaries extend below the fold. The disclosure compares saved and draft, without a common base, overlap controls or a resolution action. Retry reproduced the same failure.

**Impact and decision.** The rejection protects the file but makes a tiny conflict a reconstruction exercise. First deliver a matched-camera Saved / Draft comparison, explicit defer, and export of the retained draft. Then compute changes against the original baseline. Show disjoint edits separately and resolve true overlaps by region or object. Reject automatic merging of ambiguous stamp identity, moves, layer order, deletions or linked endpoints. Preserve the original versions until a fresh validated commit succeeds.

**Accept when** the row-1 trial highlights x=4…7 as contested, retains saved x=8, supports either choice without repainting and revalidates after a third write. Defer changes no bytes. Undo of the merged edit uses the newest pre-merge baseline and cannot undo another writer’s unrelated work.

**Source** · `scene-desk.tsx` (`SceneConflictComparison`), `scene.css`, `external-world-review.tsx`, `web/src/model.ts`, `internal/project/scene_layers.go`.

### CQ-03 · Put the export menu under its button — P1 · S

**Scene command bar · Walk.** [Chromium at 1024](release-review/saved-only.png), [Chromium at 1920](release-review/export-wide.png), [WebKit at 1920](release-review/export-webkit.png). At increasing widths trigger x was 590, 827.2, 954 and 1434. The 204 px popup started at x=0 in Chromium every time. WebKit placed it at trigger x. The nearest menu edge at the widest size is 1,230 px from the button’s left edge in Chromium.

**Impact and decision.** The menu obscures the modes, and a distant note is the only visible explanation of saved-only export. Anchor consistently and suppress the opener tooltip while expanded. Inspect the competing `inset: auto` and horizontal anchor declarations first. The cascade is a diagnosis to test. When dirty, identify exactly which drafts the archive excludes. Offer a link back to save. Keep clean export at two actions.

**Accept when** the menu overlaps the trigger horizontally, sits 4–8 px below unless flipped, and stays on screen in both engines at all four sizes. Assert rectangles, focus return, archive revision and retained drafts. Check entrance and selection menus independently.

**Source** · `scene.css` lines 125–142, `world.css`, `scene-desk.tsx`, `web/src/scene-export.ts`.

### CQ-04 · Turn missing spawn into a placement action — P1 · M

**Blank room → Play · Walk.** [First Play](release-review/first-play.png) gives correct instructions and a close button. It references “Markers and guides” while the visible collapsed group reads “Markers 0”. Play is the moment a new author discovers the dependency.

**Impact and decision.** The author must dismiss, scan, learn the marker tool and choose the right kind. Offer **Place player spawn** directly in the existing error surface. Return to the canvas in the normal one-cell placement state with validation and an Escape path. For a blocked spawn offer **Reveal blocker**. Keep explicit Play as the next step so a draft can be checked first.

**Accept when** Play → Place player spawn → valid tile → Play works from a blank Top Down room. Arrow keys and Enter work, invalid tiles explain the blocker and one Undo removes the spawn. Cancel restores the original mode. Logo and entrance starts retain their current rules.

**Source** · `scene-playtest.tsx`, `blockout-elements.tsx`, `scene-desk.tsx`, `web/src/playtest-spawn.ts`.

### CQ-05 · Let draft actors be inspected and positioned precisely — P1 · L

**Sprites → Actors · Walk + Source.** [Two selected](release-review/group.png), [after Save](release-review/one-save.png), [Move actor](release-review/move.png). All actor rows become disabled while the canvas has actor changes. A native title explains the save prerequisite. The library selection has a check while the selected instances have no equivalent row cue. Once enabled, a row opens a form that saves separately.

**Impact and decision.** A repeated placement workflow stops the moment the author wants a pixel adjustment. Let rows select existing or provisional IDs even while dirty. Show editable pixel bounds for one selection and offsets for a group. Stage position changes with the existing actor draft. Initially keep unsupported footprint changes read-only with a visible reason. This retains batch atomicity and allows precise corrections before committing.

**Accept when** place two → select either row → adjust Y by 1 px → undo adjustment → redo → save completes with one actor-batch write. Both instances are individually identifiable, draw order and footprints survive, and bad group bounds reject the entire change. Mirror the operation through MCP.

**Source** · `world.tsx` around line 1306, `cell-info.tsx`, `object-position.tsx`, `web/src/sprite-editing.ts`, `internal/project/actor_batch.go`.

### CQ-06 · Treat creating a link as one intent — P1 · L

**World → Connections · Walk + Test.** [New destination](release-review/mid-link.png) → [entrance](release-review/entrance.png) → [exit](release-review/exit.png) → [reload after Escape](release-review/reloaded.png). The room and South door persisted without an arrow. “Save entrance & place exit” accurately describes a partial commit. In the next dialog the footer says Unsaved changes, the header says Saved, and the entrance confirmation is behind the modal.

**Impact and decision.** Cancelling late leaves valid pieces but an unfinished route. Keep standalone rooms and entrances available. For **Connect rooms**, stage the two endpoints together using the paired connection path. Show both names, direction and optional return. If a new room is saved first, say “Room saved · link pending” and offer Resume. Do not silently remove a saved room on Cancel.

**Accept when** cancelling any endpoint step leaves existing endpoints untouched, the new-room boundary is explicit, both IDs validate together, a failed reverse route saves neither direction, and reopening the arrow reveals the correct source trigger. Keep keyboard grid and numeric alternatives.

**Source** · `world-edit.tsx`, `connection-tile-picker.tsx`, `world.tsx`, `internal/project/connection_pair.go`, `internal/project/connections.go`.

### CQ-07 · Keep layers and brushes reachable together — P1 · M

**Artwork inspector · Walk.** [One layer](release-review/art-1024.png), [nine](release-review/stack.png), [twelve](release-review/twelve.png), [after scrolling](release-review/scrolled.png). The first tile moved to y=710 with nine layers. The palette container started at y=826 with twelve. Scrolling to it removed the scope switch and selected layer from view. The footer still identified Artwork 12.

**Impact and decision.** Every alternation between a high layer and a low swatch invites a scroll reversal. Bound the layer list to about four 32 px rows at 768 px height, reveal the current row, retain keyboard reorder and drag auto-scroll. Keep the picker heading and first two swatch rows available. Use one flexible split within the inspector, with a keyboard reset. Avoid a third nested wheel trap by moving infrequent options into the existing disclosures.

**Accept when** a 12-layer room and eight swatches at 1024 show the selected layer and two swatch rows simultaneously in normal painting state. Switching first ↔ last, dragging beyond the list and keyboard reordering reveal the result. Hidden, locked and empty states remain obvious.

**Source** · `artwork-inspector.tsx`, `scene-desk.tsx`, `scene.css` (`.scene-inspector`, `.scene-palette`).

### CQ-08 · Lead from a hardware warning to its contributors — P1 · M

**Footer, diagnostics and Sprites · Walk + Test.** [View](release-review/view.png) includes GBC viewport. The neighboring chevron opens a different surface. [Peak](release-review/budget.png) highlights six bounds on Blockout with actor images hidden. [Sprites](release-review/trace.png) shows them, but the author still matches names by hand. [At limit](release-review/fixed.png) removes the warning.

**Impact and decision.** The strongest hardware feature has one of the least recognizable entry points. Replace the bare chevron with **GBC** and a compact estimated peak when applicable. Keep the detailed explanation and frame toggle separate. Let the peak action reveal a temporary contributor selection in Sprites, preserving references, camera and previous selection for return. Distinguish at-limit and over-limit with text and symbols.

**Accept when** the Towpath trial reaches an identified actor within two actions of the highlighted peak, keeps camera X=96, recalculates 12 → 10 → 12 on edit/undo, labels the estimate, and never changes content just by inspecting. Match the same six IDs via `diagnostics`.

**Source** · `gbc-diagnostics-panel.tsx`, `gbc-viewport-control.tsx`, `gbc-viewport-guide.tsx`, `web/src/gbc-diagnostics.ts`.

### CQ-09 · Make room navigation scale beyond thumbnails — P1 · M

**World list and Scene switcher · Walk.** [34 rooms](release-review/many.png) fit at 41%. Similar names wrap across multiple lines in the list. The [title picker](release-review/picker.png) shows ten entries at a time with no query. World region and floor filters serve a different task.

**Impact and decision.** The information needed to distinguish Pump House 2 from 22 is at the end of the name. Give the existing title picker and list a shared incremental finder. Preserve distinguishing suffixes, highlight the selected item and allow open by keyboard. At small scales emphasize map structure, showing a legible full name on focus. Keep the plain two-room experience.

**Accept when** typing “pump 32” from either entry and pressing Enter opens the right ID without scrolling, Escape restores focus and camera, duplicate names expose disambiguation, and selecting a filtered room reveals it without silently losing filters.

**Source** · `scene-header-navigation.tsx`, `world-map.tsx`, `world.tsx`, `ui/list-search.ts`.

### CQ-10 · Name the next undo and its target — P2 · M

**History toolbar · Walk + Source.** [Paint in Artwork](release-review/painting.png) → [Undo in Sprites](release-review/undo.png) → [back in Artwork](release-review/undone.png). The tooltip gave only the shortcut. A scene-wide undo could reverse the tile even while Save sprites was disabled.

**Impact and decision.** Authors can undo an invisible change. Preserve chronological history and derive labels from the same command that will execute. Example copy is “Undo paint · Artwork 9” or “Undo move · Artwork + Blockout”. Announce the result and offer Reveal when outside the visible target. Avoid forcing a mode change.

**Accept when** tooltip and accessible description match the next draft, persisted edit, resize or placement cancellation. Redo updates after undo, a new edit clears invalid redo, and one paired move remains one history entry.

**Source** · `scene-desk.tsx` around line 2214, `web/src/model.ts`, `web/src/history-refresh.ts`.

### CQ-11 · Explain a brush that cannot paint — P2 · S

**Artwork first use · Walk.** [No layer](release-review/no-tiles.png) correctly prioritizes Add artwork layer. [Next click](release-review/no-brush.png) after adding the layer outlined a cell but painted nothing. The brush looked active and the footer said “Brush — Artwork”. “No tile selected” appeared below the palette.

**Impact and decision.** The canvas can appear unresponsive. Reuse the footer for “Choose a tile to paint on Artwork” and focus or briefly highlight the existing palette on attempted placement. Reserve a committed-looking preview for a valid brush. Do not auto-paint an arbitrary first tile.

**Accept when** both Enter and click without a tile explain the missing prerequisite without writing or adding history. A choice immediately restores the footprint and target. Locked, hidden and empty layers report distinct remedies.

**Source** · `scene-desk.tsx`, `scene-viewport.tsx`, `artwork-inspector.tsx`.

### CQ-12 · Resume the last task when reopening a room — P2 · M

**World round-trip · Walk + Test.** [Sprites](release-review/one-save.png) → [World](release-review/return.png) → [Open scene](release-review/return-scene.png) restored Blockout. The illustrated room became an empty grid while the Artwork draft survived. Reloading the saved Sprites route in an import test did retain Sprites.

**Impact and decision.** An intact room can look empty after a navigation detour. Store the last editing target per room in Workspace alongside camera and valid selection. Explicit links to exits, diagnostics, deep links and agent navigation should take precedence. Keep Blockout as first entry.

**Accept when** an ordinary round-trip restores the mode, zoom, active layer and scroll position where still valid, explicit navigation overrides only its necessary fields, and navigation creates no revision or history entry.

**Source** · `world.tsx`, `web/src/editor-route.ts`, `web/src/model.ts`, `scene-header-navigation.tsx`.


### CQ-13 · Give selection one meaning across modes — P2 · M

**Canvas tool groups · Walk + Source.** [Blockout](release-review/tile-menu.png) uses Select and Marquee. [Artwork](release-review/art-1280.png) has Move. [Sprites](release-review/sprites.png) has Select, Marquee and Move. The four-way icon represents V in Artwork and G in Sprites. The same G invokes a potentially broad fill on the painting tabs.

**Impact and decision.** Reusing a familiar gesture becomes risky. Give V the same primary description, “Select / move”, in all three. Allow M to start a bounded selection in all three while retaining V-drag in Artwork. Keep existing G behavior as a compatibility shortcut initially, explicitly labeled in Sprites. Consolidate redundant pointer tools only after verifying that all group moves remain reachable.

**Accept when** V selects a valid subject, dragging it moves within its scope, M creates a rectangle in each applicable mode, and Escape cancels without mutation. The tooltip and shortcut reference agree. No tool shortcut fires in search or numeric input.

**Source** · `scene-desk.tsx`, `scene-viewport.tsx`, `scene-selection-toolbar.tsx`, `web/src/selection-command.ts`.

### CQ-14 · Explain terrain and overlay semantics where they diverge — P2 · M

**Blockout, View and Play · Walk.** [Cell info](release-review/collision.png) correctly separates Solid ground, Open and Force open. The [Play view](release-review/play.png) still depicts the underlying perimeter material. The isolated square is much easier to explain in Cell info than from the overlay alone. [Terrain help](release-review/terrain-help.png) is separate from the inspected tile.

**Impact and decision.** A visual wall can be intentionally traversable. Include a short, unit-labeled coordinate and a causal phrase such as “Open · overrides Solid ground” in the existing status area while inspecting collision. Add different shapes or hatches for forced open, forced blocked and directional contact. Keep Play’s art faithful. Distinguish **Terrain** in Blockout from **Auto-tile terrain** in Artwork and **planning exit** from **linked exit** in help.

**Accept when** a monochrome capture distinguishes all override states, moving the pointer into Cell info keeps its subject, and the explanation agrees with resolved collision for Top Down footprints, Platformer one-way surfaces and explicit overrides. Visibility changes remain revision-free.

**Source** · `cell-info.tsx`, `scene-viewport.tsx`, `blockout-renderer.ts`, `web/src/terrain-collision.ts`, `web/src/platformer-collision.ts`.

### CQ-15 · Say which version Play and export use — P2 · S

**Play, routes and export · Walk + Test.** [Play from a draft](release-review/play.png) has Ready, time and FPS. [Export](release-review/saved-only.png) names the last saved scene. A [recording](release-review/recorded.png) can be replayed against changed artwork. Run saved route reads the saved snapshot. Saved-revision tools have a different contract from interactive Play.

**Impact and decision.** A successful rehearsal does not prove that the exported file contains the same changes. Use a compact “Working draft” qualifier when launching Play with applicable changes. Name the actual input version at route execution and export. Keep recording provenance separate from the revision used to re-run it. Preserve intentional comparisons after edits.

**Accept when** painting over a spawn changes working Play, saved export still uses the saved spawn and both explain this before the author relies on the result. After saving, the draft qualifier disappears. Replay controls never shift when status changes.

**Source** · `scene-playtest.tsx`, `world-handoff-dialog.tsx`, `scene-desk.tsx`, `web/src/playtest-route.ts`.

### CQ-16 · Separate project import feedback from the active brush — P3 · S

**Tiles and Project sprites · Walk.** [Import succeeded](release-review/imported.png). After creating layers, painting, switching tabs and selecting two actors, [Sprites still said “Imported 4 tiles.”](release-review/group.png) The shared message occupied space between library and actors.

**Impact and decision.** An old success competes with current work. Announce it once and clear it on the next unrelated edit or mode change. Keep errors and uncertain saves persistent. Locate source replacement beside usage in [Manage imports](release-review/used-import.png) as a link to the existing review, since Sheet pattern is an unlikely place to maintain a pack.

**Accept when** changing modes removes stale success, retryable errors remain findable, no focus is stolen and a used pack opens its affected-scene list before replacement. Preserve current brush and camera.

**Source** · `scene-desk.tsx` around line 2868, `artwork-import.tsx`, `manage-imports.tsx`, `tileset-update.tsx`, `ui/toast-region.tsx`.

### CQ-17 · Make “these actors” an explicit, inspectable reference — P1 · L

**Live session and Workspace · Live + Source.** The [selected couriers](release-review/group.png) share a display name and asset. `desktop_session` exposes the scene but lacks the selected IDs, brush target and region. The screenshot illustrates the browser selection. This finding about Live comes from the returned schema.

**Impact and decision.** An agent has to ask for coordinates or infer identity. Add an on-demand read-only selection snapshot with project, revision, scene, mode, layer ID where relevant, ordered actor or marker IDs, rectangle and units, local-draft flag and a selection generation. Show a brief human-readable target summary when referenced. Never send unsaved contents implicitly. Recheck the captured selection before an action phrased relative to it.

**Accept when** two same-name Couriers resolve by ID, a changed selection invalidates a pending selection-relative proposal, and a draft-only ID returns an explicit blocker or an approved local staging path. Headless sessions cannot invent a current selection. A normal selection does not dirty the project.

**Source** · `live-project.tsx`, `web/src/model.ts`, `internal/mcpserver/desktop.go`, `internal/mcpserver/live.go`.

### CQ-18 · Distinguish proposed, local and externally saved edits — P1 · L

**Live proposals and external refresh · Live + Source.** A pending blockout reported an ID and clean local state while the host UI probe read Unsaved changes. Blockout can be saved in the editor. The Terrain preview in `scene-desk.tsx` offers saved/above-layer comparisons and directs the decision to chat. Connections have their own review path. Native appearance remains unverified.

**Impact and decision.** “Save” can mean approving a candidate or persisting one’s own work. Expose one transient review state in the current desk. Name the source, operation and target. Offer **Compare**, **Accept** and **Dismiss** using the same proposal ID as MCP. Keep editable human drafts isolated. If the author wants to modify a candidate, explicitly make a local draft or request a new preview. Never accept a superseded version.

**Accept when** equivalent outcomes hold for Blockout, Terrain and links. Hidden or stale candidates cannot commit. The editor and MCP reflect the same decision once. Dismissal restores the prior view, selection and human history. Show a clear scope on Ctrl/⌘+S or explain why it cannot accept.

**Source** · `live-project.tsx`, `scene-desk.tsx`, `world-map.tsx`, `internal/mcpserver/live.go`, [Live tests](../../../tests/desktop-live.mjs).

### CQ-19 · Give committed changes a reversible receipt — P2 · XL

**Direct agent writes and scene history · Live + Walk.** A direct agent edit followed by opening Gate showed Saved with Undo unavailable. A local gesture was undoable. An MCP actor batch returned a usable inverse. This is evidence for those paths only. An independent headless writer cannot reliably be identified from a changed file.

**Impact and decision.** A creator needs a trustworthy answer to “what just changed?” Attach a compact, inspectable result to the existing status after known commits. For example, “Moved Dockhand 1 · Y 120 → 104 px · estimated peak 12 → 10”. Derive effects from validated differences. For a supported operation expose **Revert this change** as a fresh, guarded transaction. Use “External save” for unknown writers. Start with actor batches before generalizing.

**Accept when** an inverse preserves intervening unrelated changes, refuses a conflicting edit to the same actor, restores draw order and footprints, and creates one reversible result. Unsupported changes explicitly offer comparison without a false Undo promise. Keep receipts out of gameplay content.

**Source** · `save-status.tsx`, `external-world-review.tsx`, `web/src/history-refresh.ts`, `internal/project/actor_batch.go`, `internal/mcpserver/authoring.go`.

### CQ-20 · Shorten keyboard travel without hiding prerequisites — P2 · M

**Scene tools, focus and state · Walk + Source.** From the active Blockout tab in a clean minimum-width scene it took 11 Tabs to reach the [canvas](release-review/keyboard.png). Fill selection remained a focus stop to explain its prerequisite. [Selection options](release-review/selection.png) contained five unavailable commands. Mode color alone carried each draft distinction for sighted users.

**Impact and decision.** Preserve accessible disabled reasons. Give each logical toolbar a roving stop with arrow navigation and expose a direct focus-canvas command in shortcut help. Follow the existing tablist and sheet grid patterns. Use shape as well as color for active, dirty and warning states.

**Accept when** keyboard users can reach the canvas in at most four Tabs from the active tab in the clean case, inspect every unavailable reason by arrow, and return from a menu with a visible ring. Test reverse traversal, macOS full keyboard access, forced colors and actual screen-reader announcements. Never move canvas focus during text entry.

**Source** · `tooltip-button.tsx`, `scene-selection-toolbar.tsx`, `scene-desk.tsx`, `ui/controls.css`, `tile-browser.tsx`.

### CQ-21 · Keep World export actionable at project scale — P2 · S

**World Tiled archive · Walk + Source.** In the [34-room dialog](release-review/world-export.png) the footer was below the visible area. The default list was checked. Exporting just two rooms implies 32 deselections in that fixture. The issue is repeated work, not an unreachable export.

**Impact and decision.** Pin the count and footer to the compact dialog, scroll the checklist and add a tri-state master checkbox. Reuse CQ-09’s search for long lists only. Label the scope of any filtered selection.

**Accept when** two of 34 rooms can be chosen with clear-all plus two checks, Cancel and Export stay visible at 768 px, long names wrap, and zero picked disables Export. The archive contains exactly the selected stable IDs.

**Source** · `world-handoff-dialog.tsx`, `world.css`, `internal/project/tiled.go`.

### CQ-22 · Consolidate contrast, sizes and section grammar — P3 · M

**Shared controls and inspectors · Walk + Source.** Compare [World overview](release-review/world-filters-checks.png) and [Scene](release-review/collision.png). Disclosure arrows change sides. Project status is 11 px, some metadata inherits 10 px, body is 13 px. Tool borders repeat around every icon while active fill is close to its surroundings. The palette search and Brush size label nearly touch.

**Impact and decision.** Frequent controls are recognizable, but scan paths and visual grouping shift per feature. Standardize disclosure edges, spacing and primary control boundaries. Preserve text/shape redundancy. Use the following measurements and tokens as a small migration contract.

**Accept when** the two desks share a disclosure primitive, chevrons align at the trailing inset, adjacent field groups have ≥8 px separation, and keyboard, hover, selection and unavailable states are distinguishable on all editor surfaces. Verify painted labels and scroll gutters in both engines.

**Source** · `workbench.css`, `world.css`, `scene.css`, `ui/controls.tsx`, `ui/controls.css`, `ui/fields.tsx`.


## D. Proposed workspace

### One project, two desks, one temporary review surface

The following diagrams are proposals drawn at a 1024 × 768 workspace scale. The right-hand notes live outside the application. Text stands in for some existing icons. The illustrative scenes are schematic. Refer to the PNGs for observed behavior.

![Proposed World connection with two endpoints and a pending route](release-review/proposed-world.svg)

**Global and World.** Retain a 38 px project bar with project identity, one compact state summary and project switching. Desktop keeps its native File menu. Clicking state reveals affected targets only when there is something to resolve. World keeps the room list on the left, spatial map in the middle, and Overview / Scene details on the right. Keep the right inspector aligned across desks. Let the list collapse or resize within 160–280 px, with reset and a minimum central map width. Retain fit, zoom, project export, settings, Play and routes in that order. No second permanently visible navigator.

**Connections.** Switch the inspector temporarily to both endpoints with a live dashed line on the map. Selecting either endpoint zooms to its existing precision grid or accepts coordinates. Enter confirms a deliberate choice, Escape returns one level, Cancel drops the pending link. Show named direction and save boundary continuously. This costs a temporary loss of the general inspector. It eliminates the need to remember one endpoint while editing another. Preserve the original selection and camera on exit.

![Proposed Scene with scoped Save, bounded layers, reachable brushes and camera estimate](release-review/proposed-scene.svg)

**Scene.** Spend the 774 px central track on the canvas. Use the World back button and searchable title as the left navigation affordance. Keep the right rail at 250 px minimum, growing to 302 px by default. Permit a deliberate wider rail only when it leaves at least the minimum working track. Persist size locally and keep the existing collapse button behavior. Restore by keyboard without a precision drag. No permanent left tool rail.

**Heading and tools.** Trial a 44 px heading, 44 px editing row and 40 px footer on fine pointers, retaining 44 px targets on coarse pointers. Together with the project bar this leaves 602 px at 768, a gain of 23 px. Keep tabs, scoped tools, shape, secondary selection, chronological history and scoped Save in that order. Show labels on the high-consequence action first. Fall back to an icon plus visible state target if a translated label cannot fit. Never allow a Save wrap to move the canvas during a stroke.

**Inspector and assets.** Editing follows the active tab. Details handles identity, dimensions, type and a link to effective gameplay settings. Identify fields that save immediately before interaction. Keep a clean separation between project sprite assets and placed actors. Highlight a selected instance in the list, pin its properties while relevant and reveal all occupants from Cell info. Keep layer lock and eye independent. Bound the layer stack, prioritize the grid of brush choices and expose Browse for original sheet positions. Retain pack filtering independently of the current brush. Put usage, replacement and protected removal through one import manager.

**Canvas.** Keep nearest-neighbor rendering, integer zoom, cursor anchoring, immediate local footprints, fixed inspection and keyboard alternatives. Maintain a clear precedence among live ghost, selected bounds, keyboard target, inspected tile, collision, markers and scanline. Draw the ghost underneath a two-tone selection edge. Reserve dashed contours for pending bounds or keyboard position, distinguished by handles and a precise caption. If several actors occupy a point, secondary click offers their names in draw order, with coordinates for duplicates. Keep the library drag-free path and let Escape cancel before commit.

**Diagnostics and Play.** Use the left side of the footer for zoom, Fit, View and the GBC estimate. Use the right side for units, input target and layer. Long warnings replace secondary brush text temporarily. Preserve the focused device and fixed playback strip. Its hardware metaphor helps explain input and dimensions. Disabled device buttons can remain visually quiet. Keep shortcuts, recording, route checks and instant return. Use a jump from a failed run to the offending spawn or transition. Avoid a permanent log panel and frame-by-frame animation in the workbench.

![Proposed three-way comparison at the author’s camera with named regions and explicit choices](release-review/proposed-review.svg)

**Review.** Reuse the same room and inspector. Replace authoring commands temporarily with Base / Saved / Draft / Difference and previous/next change. Keep inspection and zoom available, suspend mutation while reviewing, and keep the original editor session intact. Show ranges, labels, collision consequences, affected links and relevant checks. The right rail shows only choices that are legal for the current change.

- **External conflict** compares baseline, disk and working draft. Defer returns to work. Resolve groups locally, validate, then confirm against the current disk revision. If the revision moves, refresh the comparison.
- **Agent proposal** compares saved and candidate. Surface what will change, who requested it when known and what validation actually ran. Accept the exact displayed candidate once, dismiss it, or explicitly fork a local draft that requires new validation. A comparison with hidden upper artwork must identify that temporary visibility change.
- **Committed edit** shows a brief receipt, reveal and a guarded reversal where available. Headless changes without provenance remain external. The same feature supports human collaborators and version-control changes without showing agent controls when idle.

The tradeoff is temporary replacement of familiar tools. Use a clearly titled review state, one predictable exit and restoration of editor context. Keeping both tool sets simultaneously would imply that a candidate could change underneath the author’s approval.

### Craft and accessibility specification

Measured evidence is from [the shared theme](../../../web/src/workbench/ui/controls.css), [base CSS](../../../web/src/workbench/workbench.css), [World styles](../../../web/src/workbench/world.css) and [Scene styles](../../../web/src/workbench/scene.css). The ratios below use sRGB relative luminance of solid token pairs. They do not sample all rendered states, opacity, antialiasing or user artwork. Use [text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) and [target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) as checks. This is a design audit, not a compliance certification.

| Pair | Ratio | Interpretation |
|---|---:|---|
| Text `#e1e9e5` / panel `#202829` | 12.16:1 | Excellent working text. Keep. |
| Muted `#a1b1ac` / panel | 6.73:1 | Good explanatory text. Do not lower its opacity for important instructions. |
| Leaf `#c4dfa0` / active `#344634` | 6.96:1 | Legible text. Keep checkmarks and selected tab underline. |
| Leaf / panel | 10.32:1 | Strong ring on dark chrome. Use a dark outer keyline over arbitrary art. |
| Actual dirty hue versus selected leaf | 1.20:1 | These two foreground colors are similar in luminance. Add a symbol. This is a state distinction, not a text/background failure. |
| Active fill / raised `#262f30` | 1.35:1 | Weak if used alone. Reinforce selection with a line, glyph or explicit state. |
| Edge `#384544` and control edge `#536460` / panel | 1.51:1 and 2.40:1 | Fine as decorative dividers. Do not rely on either as the only required input boundary. Trial `#748983` on critical field edges, 4.04:1 on panel and 3.69:1 on raised. |

| System area | Proposed rule and implementation boundary |
|---|---|
| Surfaces and color | Preserve ink `#141a1b`, panel, raised, leaf, draft `#dec085` and error `#ffb9ad`. Alias legacy slate tokens to semantic roles as controls migrate. Do not recolor game artwork to match the shell. Use a single 1 px group separator instead of borders around every passive icon. |
| Type | Keep bundled Inter. Start with 12/16 metadata, 13/18 working labels, 14/20 section titles, 16/22 scene and dialog titles. Use weights 450–500 and 600–650. Keep tabular numerals for timers and coordinates, reserve mono for values. Test 10–11 px metadata replacements first in World cards and save scope. Never shrink essential labels with map zoom. |
| Rhythm and density | 4 px base with 2 px optical corrections, 4 px icon gaps, 8 px related groups, 12 px panel insets, 16 px section spacing. Use 4 px control and 8 px dialog radii. Match disclosure and list baselines. Keep density within the existing rail. |
| Buttons, icons and tabs | Standardize on 16 px Lucide glyphs, 14 px subordinate chevrons, 28 px toolbar hit boxes, 32 px fields/rows, 44 px coarse targets. Retain short mode labels and current active underline. Prefer one emphasized forward action in a dialog. Keep Cancel before it. Never make destructive confirmation the initial focus. |
| Menus and dialogs | Prefer native controls, `ActionButton`, `PopoverChoice`, `WorkbenchDialog`, `DialogActions` and `useNativeDialog`. Reuse `ContextMenuItem` for captured targets. Share a measured placement and focus test for anchored menus. Preserve a fixed footer, scrollable body and restoration on Escape. Do not force complex Play lifecycle into a generic modal. |
| State and help | Hover highlights the hit region. Pressed gets a persistent edge or check. Keyboard shows 2 px focus with 2 px separation where possible. Tooltips name action, shortcut and reason, hide when their own menu opens and avoid covering the current row. Use an adjacent reason when a native disabled control cannot receive focus. |
| Inspector, lists and overflow | Reuse `Disclosure`, segmented choices, `Fieldset`, `TooltipButton`, list search and tile navigation. Keep sticky scope and destructive actions out of nested scrolling. Retain stable gutters, visual evidence of more rows, focus scrolling and keyboard reordering. Empty states explain the next action in one line. |
| Errors, status and motion | Use `SaveStatus` for persistent state and `ToastRegion` for transient results. Coalesce repeats. Keep errors near the failed control and announce them. Preserve the existing reduced-motion loading rule. Test reveal, focus scroll and future comparison transitions under reduced motion. Never animate camera movement as the only indication of a change. |

**Accessibility release checks.** Complete a first room and fix a blocked entrance with keyboard alone. Verify visible focus after scrolling, a screen-reader description of cell position and blocker, readable state at 125% system text scaling within a supported CSS viewport, and monochrome selection against both bright and dark artwork. At 1024 avoid placing critical information exclusively in a hover tooltip. Test scaled desktop configurations separately from a browser zoom that takes the CSS viewport under the supported minimum.

### What I would challenge

| Question | Decision |
|---|---|
| Remove | Repeated identical World and Scene save messages, lingering unrelated success text and purely decorative tool outlines. Keep the ability to see unsaved work elsewhere. |
| Simplify | One target vocabulary across hover, toolbar, shortcuts, inspector and MCP summaries. One grammar for selecting, moving and cancelling. |
| Reorganize | Surface profile beside scene type, source replacement beside import usage, contributors beside budget findings and brush choices beside the active layer. |
| Redesign entirely | Conflict review. A tiny side-by-side thumbnail cannot carry a spatial merge decision. Also replace the sequential link ritual with an endpoint pair. |
| Preserve | Semantic geometry, planning guides, independent artwork, ordinary local files, immediate brush feedback, transaction-based history, Play device, real source sheets and guarded MCP writes. |
| Overengineered | The user-facing matrix of immediate saves, draft saves, proposal Save, local history and separate inspector writes. Keep the underlying safety mechanisms. Expose their consequences only at decisions. |
| Underdeveloped | First playable room, multi-room search, precise unsaved actor work, selection handoff and post-commit review. |
| Exposed implementation details | Catalog transactions surface as lingering picker feedback, actor batching disables unrelated rows and storage boundaries dictate the order of linking. Users should think about rooms and placements. |
| Blank-slate direction | Design around “lay out a route → walk it → dress it → replay → hand it off”. Every important claim should be inspectable in the room. Every consequential edit should have an identifiable target, a preview where needed and a credible reversal. |


## E. Delivery roadmap

The numbers below are proposed review slices, not issue numbers. Each letter is independently reviewable. Start the conflict work early because the transaction model is the longest dependency. Ship small visible improvements as they are ready. Do not wait for a new system library or a comprehensive merge engine.

| Phase | Proposed PR slices in dependency order | Gate and dependency |
|---|---|---|
| **1 · Critical correction** | **1a** CQ-03 popup geometry and cross-engine assertions. **1b** CQ-01 visible dirty markers and target-aware result. **1c** CQ-04 launch existing spawn placement from failure. **1d** CQ-11 missing brush remedy. **1e** CQ-02 same-camera comparison, defer and draft recovery. | No file format change for presentation slices. Reuse current placement validation. Verify blocked switching, missing start, dirty archive and real second-writer rejection before promotion. |
| **2 · Interaction and ergonomics** | **2a** CQ-10 action descriptions from real history. **2b** CQ-12 per-room session restoration. **2c** CQ-07 bound stack and keep active layer visible. **2d** CQ-20 grouped keyboard traversal. **2e** CQ-13 selection labels and M parity. **2f** CQ-08 visible estimate and contributor reveal. | Capture current gesture behavior first. Run 12-layer, six-contributor, keyboard-only and paired-move tests. Selection IDs remain local until phase 5. |
| **3 · Visual foundations** | **3a** CQ-22 semantic colors and measured focus states. **3b** CQ-22 field, header and disclosure alignment. **3c** CQ-16 status lifetime. **3d** CQ-14 overlay symbols and causal status. **3e** CQ-15 input-version labels. | Adopt incrementally in touched controls. Test monochrome, light/dark artwork and reduced motion. Validate causal text against Play. Avoid wholesale restyling. |
| **4 · Structural workflow** | **4a** CQ-09 shared scene lookup and reveal. **4b** CQ-21 checked count, select-all and sticky actions. **4c** CQ-05 identity-backed row selection. **4d** CQ-05 draft pixel edits and batch parity. **4e** CQ-06 endpoint preview using the paired path. **4f** CQ-06 cancel, return route and atomic apply. **4g** CQ-01 draft links in switcher. | Lookup precedes reuse in long export lists. Selection precedes mutable properties. Prove bounds, reference integrity and baseline behavior before replacing immediate writes. Keep unsupported fields explicit. |
| **5 · Human and agent review** | **5a** CQ-02 compute baseline/draft/disk differences read-only. **5b** CQ-02 resolve independent blockout cells and reject ambiguous groups. **5c** CQ-17 read-only selection snapshot. **5d** CQ-17 recheck captured context. **5e** CQ-18 unify compare and decision controls per proposal type. **5f** CQ-19 actor receipts and guarded reversal. | 1e enables 5a. Start 5a alongside phase 2. 4c supports 5c. 5e needs displayed-candidate acknowledgement. Require stale, hidden, dismissed and repeated decisions on real hosts. Extend reconciliation to artwork only after proving stamp and layer identity. |
| **6 · Final polish** | **6a** CQ-22 compact footer/heading trial with the four viewport fixtures. **6b** CQ-16 link replacement from pack usage. **6c** CQ-09 low-zoom card labels. **6d** review error copy, tooltip occlusion, long names and focus restoration against the entire workflow. | Compare against this baseline. Reject changes that reduce fit scale, bury the active brush, create a second toolbar row or make desktop shortcuts slower. |

**Quick wins** are 1a, 1b, 1d, 3c and the footer portion of 2f. **Foundations** are 1e, 2a, 4c and 5a. **Defer** arbitrary docking, editable multi-room splits, global command search beyond demonstrated lookup needs, full visual merging of complex stamp conflicts and durable cross-session history until specific workflows justify them. **Avoid** blanket autosave, default acceptance of agent edits, a single flat list mixing gameplay and art layers, disabling keyboard explanations for the sake of fewer Tab stops, or a persistent assistant sidebar.

Every slice affecting authored outcomes needs comparable editor and MCP behavior, contract and parity fixtures, and updated tool docs under the [feature criteria](../../codex-plugin.md#feature-parity-requirements). Record when a slice changes presentation alone. Keep local view state outside saved revisions. Preserve backward compatibility. Verify at least one old project, one generated project, keyboard and pointer paths, and both engines for layout-sensitive work.

**Before approval, watch creators do these without instructions.** These are proposed gates for a formative study, not results. Include beginners, practiced Tiled/GB Studio authors and a keyboard-first user. Record wrong-target edits, recoveries, pointer trips between rail and canvas, and whether the predicted save/export scope matches the actual file.

1. Create a room, place a spawn, block a passage and play it. Require a successful first run without consulting docs.
2. Alternate top and bottom layers ten times while painting and sampling. Require no scrolling of the entire inspector to reach the palette.
3. Identify the six contributors, correct the peak, undo and explain the estimate. Require the creator to distinguish the camera sample from a whole-game guarantee.
4. Begin with two drafts, save one, export and identify exactly what was excluded. Require correct prediction before downloading.
5. Resolve the four-cell overlap, then dismiss an agent proposal and resume editing. Require the independent fifth cell, local history and all unrelated work to survive.

## F. Ten changes in impact order

| Rank | Change | Why this earns a slot |
|---:|---|---|
| 1 | **Make Save scope visible** · CQ-01 | Every session crosses this boundary. Prevents repeated uncertainty with very little additional UI. |
| 2 | **Resolve conflicts in the canvas** · CQ-02 | Protects the most expensive work to recreate and makes two-writer use viable. |
| 3 | **Edit draft actors precisely** · CQ-05 | Removes a forced disk round trip from a frequent creative loop. |
| 4 | **Make first Play repair itself through placement** · CQ-04 | Turns the first failure into a successful encounter with the product’s central idea. |
| 5 | **Keep the palette beside the active layer** · CQ-07 | Saves repeated travel on every complex art pass and protects the editing target. |
| 6 | **Join diagnostics to the actor** · CQ-08 | Makes hardware-aware authoring easy to demonstrate, understand and repeat. |
| 7 | **Preview and commit a connection as a pair** · CQ-06 | Reduces partial routes and removes reconstruction of source and destination context. |
| 8 | **Anchor export and identify omitted drafts** · CQ-03 | An inexpensive cross-engine correction prevents a particularly confusing handoff. Ship it first despite its narrower frequency. |
| 9 | **Find and resume a room by name** · CQ-09, CQ-12 | Pays off as soon as a human or agent creates a world larger than the viewport. |
| 10 | **Bind review to selected IDs and an exact proposal** · CQ-17, CQ-18 | Makes “change these” dependable while preserving a clean standalone editor. |

**The release standard** is simple to explain to a creator. I can tell what I am editing, walk it immediately, see why it behaves that way, and know which version the next person or tool will receive.

## Evidence index

The [review directory](release-review/) contains 77 unmodified PNG captures and three annotated SVG proposals. Images in the viewport table are the four-size baseline. The following groups make additional evidence easy to browse. Some repository scenarios capture a component directly. File names describe the trial and should be read with the captions.

- **Project** · [Launcher](release-review/launch.png) · [Empty](release-review/empty.png) · [New room](release-review/new.png) · [Long title](release-review/long.png) · [Blocked switch](release-review/switch.png)
- **World** · [Settings](release-review/world-settings.png) · [Checks](release-review/world-filters-checks.png) · [Partial connection](release-review/aborted.png) · [Draft card](release-review/return.png) · [Large map](release-review/many.png) · [Archive](release-review/world-export.png)
- **Scene** · [Details](release-review/scene-details-1024.png) · [Room picker](release-review/scene-picker-1440x900.png) · [Small picker under load](release-review/picker.png) · [Marker edit](release-review/cell-info-inline-edit.png) · [Terrain](release-review/forest.png) · [View](release-review/view.png)
- **Artwork and actors** · [Sheet](release-review/tile-browser-desktop.png) · [No selected brush](release-review/no-brush.png) · [Layer stress](release-review/twelve.png) · [Changing modes](release-review/other-mode.png) · [Actor selection](release-review/group.png) · [Actor position](release-review/move.png)
- **Play and recovery** · [Play](release-review/play.png) · [Paused](release-review/recorded.png) · [Routes](release-review/routes.png) · [WebKit routes](release-review/routes-empty.png) · [Stale save](release-review/conflict.png) · [Compare](release-review/compare.png)
- **Automated evidence** · [project picker](../../../tests/e2e/project-picker.spec.mjs) · [connections](../../../tests/e2e/world-connections.spec.mjs) · [toolbar](../../../tests/e2e/scene-toolbar.spec.mjs) · [scene authoring](../../../tests/e2e/scene-authoring.spec.mjs) · [artwork](../../../tests/e2e/artwork-import-export.spec.mjs) · [sprites](../../../tests/e2e/sprite-tools.spec.mjs) · [budget](../../../tests/e2e/gbc-sprite-diagnostics.spec.mjs) · [replay](../../../tests/e2e/playtest-replay.spec.mjs) · [export](../../../tests/e2e/gbc-target.spec.mjs) · [conflicts](../../../tests/e2e/blockout-saving.spec.mjs) · [MCP](../../../tests/e2e/mcp-connections.spec.mjs) · [routes](../../../tests/e2e/milestone-14.spec.mjs)
