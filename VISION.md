# Cartquilt vision

Cartquilt is a local-first, geometry-first, hardware-aware world and scene authoring environment for Game Boy Color development, designed for human creators and coding agents.

## Core tenets

1. Gameplay first: author and play a rough layout before producing finished art.
2. Separation of concerns: geometry, artwork, actors, connections and planning guides have distinct ownership.
3. One source of truth: derive effective collision from authored geometry, object footprints and explicit overrides; never maintain two full competing maps.
4. Direct manipulation: the viewport, brushes, selection and keyboard shortcuts are the primary authoring experience.
5. Hardware awareness: surface target limits and their assumptions during editing, not only at export.
6. Rapid iteration: edit, preview, play, revise and repeat without unnecessary build steps.
7. Reuse: share assets, terrain rules, stamps and actor definitions across scenes.
8. Non-destructive editing: preserve drafts, make transactions undoable and review generated changes before applying them.
9. Developer ownership: local versionable files, documented formats, engine adapters and the same operation semantics for humans and agents.
10. Focus: excel at world and scene authoring rather than chasing feature parity with a complete game engine.

## Product scope

World composition and connections; tile and sprite placement; semantic geometry and collision; reusable asset management; top-down and platformer traversal previews; GBC diagnostics; engine-independent interchange and optional build integrations. Agent-assisted authoring is a first-class interface, not a prerequisite for manual editing.

Aseprite inspires editing ergonomics; Tiled inspires structured composition; GB Studio inspires hardware awareness. Cartquilt retains its own visual identity.

Defer a full pixel-art suite, music tracker, visual scripting language, general-purpose game runtime, comprehensive competitor parity and cloud collaboration. Integrate specialized tools and developer-owned engines where practical.

## Success

Use Threadvale and Lockkeeper’s Crossing to prove top-down authoring, and an original Dover’s Quest-style forest fixture to prove platformer authoring. A creator can organize connected scenes, lay out geometry, test traversal, compose finished art, inspect constraints and export to a chosen engine without changing gameplay accidentally. Artwork is never a prerequisite to play the blockout.

See [architecture](ARCHITECTURE.md), [UX specification](docs/design/UX.md) and [roadmap](docs/ROADMAP.md).
