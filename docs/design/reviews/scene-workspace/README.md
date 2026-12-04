# Scene workspace design review

The pre-R8 audit records the December 4 baseline, the Scene tools delivered in v0.3.0, and the remaining playtest and usability questions. [Audit and release outcomes](pre-r8-audit.md#outcome-in-v030)

Both versions use the checked-in Lockkeeper’s Crossing project, opened in Chromium through the production Go service. Each comparison starts in Sluice Walk with **Fit scene**, the Blockout brush selected, and an untouched copy of the project. The baseline is main at `b65d7b7`.

| Viewport | Before | Proposed |
| --- | --- | --- |
| 1440 × 900 | [Before](before-1440x900.png) | [After](after-1440x900.png) |
| 1024 × 768 | [Before](before-1024x768.png) | [After](after-1024x768.png) |
| 390 × 844 | | [After](after-390x844.png) |

[Watch the Sluice Walk authoring flow](sluice-walk.mp4).

The recording opens Sluice Walk from World, paints and inspects a blocked stroke, undoes it, paints starter floor tiles on an artwork layer, saves, and reopens before returning to World.

Scene editing now requires 1024 CSS px of viewport width. The 390 px comparison records the earlier proposal. At that width, current coverage checks the scene guidance and return to World.

The service-backed Playwright regression exercises the editing flow at 1440 × 900, 1024 × 768, and 1280 × 720. It checks focus, toolbar and canvas position, the saved artwork layer and exact painted cell, and restored World camera and selection. The tablet test uses touch to paint and erase terrain and save artwork. The breakpoint test checks that resizing preserves the unsaved stroke, tools, selection, camera, and undo history without a write. [Populated Artwork at 1024 × 768](artwork-tablet-1024x768.png)

The Sprites tablet flow selects Courier in Project sprites, stages a preview by touch, and adjusts it with the keyboard. It switches modes while preserving the artwork draft and pre-save preview, then saves and reopens the actor placement. [Courier preview over Willow Bank at 1024 × 768](courier-placement-1024x768.png)

## World workspace follow-up

The World layout uses the same palette and compact project header as Scene. The inspector prioritizes Open scene, then shows size and map position. Rename and Delete sit by the title. The entrance and exit groups have matching add buttons, and Add exit stays visible when disabled. Shift+Enter on a map card opens the exact coordinates form. The map stays above the inspector on narrow screens.

[World before at 1024 × 768](world-before-1024x768.png) · [World after at 1024 × 768](world-after-1024x768.png) · [World after at 390 × 844](world-after-390x844.png)
