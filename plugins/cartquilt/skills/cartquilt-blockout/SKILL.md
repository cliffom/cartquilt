---
name: cartquilt-blockout
description: Plan, preview, and save editable Cartquilt blockouts for top-down and platformer scenes. Use for walkable routes, walls, platforms, hazards, spawn and exit markers, camera guides, or focused tile revisions.
---

Use the Cartquilt plugin's headless server for file-based work. When the user asks to work in the open desktop app, use the live server for every call in the workflow. Ask for the project path and target scene when the user has not identified them. Call `open_project` to read the saved revision, dimensions, and scene IDs. Use `create_scene` with that revision when the user requests a new scene.

Translate the brief into tile rectangles and named points that preserve the scene's intended traversal. Arrange a top-down route around blockers and a platformer route around landing surfaces, gaps, and climb regions. Mark a precise spawn, key transitions, and framing where they serve the design. A stage exit marker is a plan annotation. Linked scene exits remain separate scene connections.

Before every edit, call `inspect_scene` for the target scene and use the returned revision. For an ordinary authoring request, call `apply_blockout` directly in either mode. Report the saved result. If the revision changed, inspect again and reconcile the requested edit with the creator's changes. If the desktop reports unsaved work, leave it intact and ask the creator to finish or save it before retrying.

When the creator explicitly asks to preview, call `preview_blockout` with the chosen path, scene ID, revision and ordered edits. In live mode, the target room displays the candidate. Accept or dismiss it with `review_proposal` only when requested. In headless mode, apply the same batch and revision on acceptance. If a response is lost, inspect the scene before retrying.

- `paint` replaces terrain within an `area` of zero-based tile coordinates `{x, y, width, height}`. Kinds are `walkable`, `blocked`, `one-way`, `water`, `pit`, `hazard`, and `climb`.
- `erase` clears terrain inside an area. Unpainted tiles remain unspecified.
- `place` creates a named or unlabeled element. Supply its saved `id` to update it. Placing another player spawn moves the existing spawn. Omit `label` to keep an existing name, or send an empty string to clear it. Player spawn, checkpoint, stage exit, enemy, boss entrance, reward, discoverable, and note use one tile. Patrol, flying approach, detour, boss arena, section, and camera accept rectangles. Use the tool's kind identifiers.
- `remove` removes a single element by ID. `erase-elements` removes whole elements intersecting an area. Use `profile` with `logo`, `platformer`, or `top-down` to change the scene type.

The MCP preview describes authored geometry. To test traversal, call `playtest` with the saved revision, scene ID and movement spans, or open the scene in the editor and choose **Play**. The run starts at the player spawn and checks blocked terrain and scene bounds.

For a requested complete replacement, inspect the scene and call `restore_scene_layer`. Use `preview_blockout_restore` when the creator explicitly wants to review a replacement in the desktop.
