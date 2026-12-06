---
name: cartquilt-blockout
description: Plan, preview, and save editable Cartquilt blockouts for top-down and platformer scenes. Use for walkable routes, walls, platforms, hazards, spawn and exit markers, camera guides, or focused tile revisions.
---

Use the Cartquilt plugin's headless server for file-based work. When the user asks to work in the open desktop app, use the live server for every call in the workflow. Ask for the project path and target scene when the user has not identified them. Call `open_project` to read the saved revision, dimensions, and scene IDs. Use `create_scene` with that revision when the user requests a new scene.

Translate the brief into tile rectangles and named points that preserve the scene's intended traversal. Arrange a top-down route around blockers and a platformer route around landing surfaces, gaps, and climb regions. Mark a precise spawn, key transitions, and framing where they serve the design. A stage exit marker is a plan annotation. Linked scene exits remain separate scene connections.

Pass the chosen path, `sceneId`, `baseRevision`, and ordered `edits` to `preview_blockout`. Review the proposed terrain and element extents against the brief, then report the affected area and any unverified traversal assumptions. In live mode the target room opens with the proposed blockout on its canvas. Wait for the creator’s decision in chat. Use `review_proposal` with the returned proposal ID to accept or dismiss, or preview a revised batch. In headless mode use `apply_blockout` with the same edits and revision when the user asks to save. The saved markers keep their previewed IDs. If the apply response is lost, retry with the original revision. On a stale revision, use `open_project` to compare the saved layer and marker IDs with the preview. Preview any remaining edits against the latest revision before applying them.

- `paint` replaces terrain within an `area` of zero-based tile coordinates `{x, y, width, height}`. Kinds are `walkable`, `blocked`, `one-way`, `water`, `pit`, `hazard`, and `climb`.
- `erase` clears terrain inside an area. Unpainted tiles remain unspecified.
- `place` creates a named or unlabeled element. Supply its saved `id` to update it. Placing another player spawn moves the existing spawn. Omit `label` to keep an existing name, or send an empty string to clear it. Player spawn, checkpoint, stage exit, enemy, boss entrance, reward, discoverable, and note use one tile. Patrol, flying approach, detour, boss arena, section, and camera accept rectangles. Use the tool's kind identifiers.
- `remove` removes a single element by ID. `erase-elements` removes whole elements intersecting an area. Use `profile` with `logo`, `platformer`, or `top-down` to change the scene type.

The MCP preview describes authored geometry. To test traversal, call `playtest` with the saved revision, scene ID and movement spans, or open the scene in the editor and choose **Play**. The run starts at the player spawn and checks blocked terrain and scene bounds.

For a complete blockout restore in live mode, use `preview_blockout_restore` with the scene ID, saved revision, and replacement blockout. Review and accept its proposal just as for a brush edit.
