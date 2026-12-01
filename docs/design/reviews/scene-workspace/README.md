# Scene workspace design review

Both versions use the checked-in Lockkeeper’s Crossing project, opened in Chromium through the production Go service. Each comparison starts in Sluice Walk with **Fit scene**, the Blockout brush selected, and an untouched copy of the project. The baseline is main at `b65d7b7`.

| Viewport | Before | Proposed |
| --- | --- | --- |
| 1440 × 900 | [Before](before-1440x900.png) | [After](after-1440x900.png) |
| 1024 × 768 | [Before](before-1024x768.png) | [After](after-1024x768.png) |
| 390 × 844 | | [After](after-390x844.png) |

[Watch the Sluice Walk authoring flow](sluice-walk.mp4).

The recording opens Sluice Walk from World, paints and inspects a blocked stroke, undoes it, paints starter floor tiles on an artwork layer, saves, and reopens before returning to World.

The service-backed Playwright regression exercises the flow at all three widths. It checks keyboard focus and outline, panel widths, canvas position across tool and inspection changes, the saved artwork layer and exact painted cell, unchanged blockout and actors, and restored World camera and selection. The existing long-actor-name regression checks that the next canvas click still lands in the intended cell.

## World workspace follow-up

The World layout uses the same palette and compact project header as Scene. The inspector prioritizes Open scene, then shows size and map position. Rename and Delete sit by the title. The entrance and exit groups have matching add buttons, and Add exit stays visible when disabled. Shift+Enter on a map card opens the exact coordinates form. The map stays above the inspector on narrow screens.

[World before at 1024 × 768](world-before-1024x768.png) · [World after at 1024 × 768](world-after-1024x768.png) · [World after at 390 × 844](world-after-390x844.png)
