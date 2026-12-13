# Visual comparison · 0918591

Open an image for the original pixels. All current captures are from this audit. Use the archive pairs to compare workflows. Room contents, pointer position, focus, fixture data and window dimensions can differ. The first section uses the same diagnostic on both commits. All other original images come from the [archived review](../CARTQUILT_UI_UX_REVIEW.md). Historical milestone images represent their own builds.

## Chromium · 1024 × 768

Willow Bank, 12 empty layers, a wall at (3,3), a new mark at (5,5) and one pasted Courier at (5,4). Each save wrote just the actor change. [Raw output](browser/runs.txt) and [script](browser/walk.spec.mjs).

| Rebuilt e4c3fd0 | Rebuilt 0918591 |
|---|---|
| [![Rebuilt e4c3fd0 · The first swatch moves from y=830 to 497, with the selected layer in view.](matched/before/chromium-layers.png)](matched/before/chromium-layers.png) | [![Rebuilt 0918591 · The first swatch moves from y=830 to 497, with the selected layer in view.](matched/after/chromium-layers.png)](matched/after/chromium-layers.png) |
| The first swatch moves from y=830 to 497, with the selected layer in view. | [Full size](matched/after/chromium-layers.png) |
| [![Rebuilt e4c3fd0 · Selected Courier gains a row cue, order number and pixel fields before Save.](matched/before/chromium-actors.png)](matched/before/chromium-actors.png) | [![Rebuilt 0918591 · Selected Courier gains a row cue, order number and pixel fields before Save.](matched/after/chromium-actors.png)](matched/after/chromium-actors.png) |
| Selected Courier gains a row cue, order number and pixel fields before Save. | [Full size](matched/after/chromium-actors.png) |
| [![Rebuilt e4c3fd0 · After Save, two identical generic warnings give way to a receipt and two named starred modes.](matched/before/chromium-partial.png)](matched/before/chromium-partial.png) | [![Rebuilt 0918591 · After Save, two identical generic warnings give way to a receipt and two named starred modes.](matched/after/chromium-partial.png)](matched/after/chromium-partial.png) |
| After Save, two identical generic warnings give way to a receipt and two named starred modes. | [Full size](matched/after/chromium-partial.png) |
| [![Rebuilt e4c3fd0 · The switcher now resolves individual drafts within Willow Bank.](matched/before/chromium-targets.png)](matched/before/chromium-targets.png) | [![Rebuilt 0918591 · The switcher now resolves individual drafts within Willow Bank.](matched/after/chromium-targets.png)](matched/after/chromium-targets.png) |
| The switcher now resolves individual drafts within Willow Bank. | [Full size](matched/after/chromium-targets.png) |

## WebKit · 1024 × 768

Willow Bank, 12 empty layers, a wall at (3,3), a new mark at (5,5) and one pasted Courier at (5,4). Each save wrote just the actor change. [Raw output](browser/runs.txt) and [script](browser/walk.spec.mjs).

| Rebuilt e4c3fd0 | Rebuilt 0918591 |
|---|---|
| [![Rebuilt e4c3fd0 · The first swatch moves from y=830 to 497, with the selected layer in view.](matched/before/webkit-layers.png)](matched/before/webkit-layers.png) | [![Rebuilt 0918591 · The first swatch moves from y=830 to 497, with the selected layer in view.](matched/after/webkit-layers.png)](matched/after/webkit-layers.png) |
| The first swatch moves from y=830 to 497, with the selected layer in view. | [Full size](matched/after/webkit-layers.png) |
| [![Rebuilt e4c3fd0 · Selected Courier gains a row cue, order number and pixel fields before Save.](matched/before/webkit-actors.png)](matched/before/webkit-actors.png) | [![Rebuilt 0918591 · Selected Courier gains a row cue, order number and pixel fields before Save.](matched/after/webkit-actors.png)](matched/after/webkit-actors.png) |
| Selected Courier gains a row cue, order number and pixel fields before Save. | [Full size](matched/after/webkit-actors.png) |
| [![Rebuilt e4c3fd0 · After Save, two identical generic warnings give way to a receipt and two named starred modes.](matched/before/webkit-partial.png)](matched/before/webkit-partial.png) | [![Rebuilt 0918591 · After Save, two identical generic warnings give way to a receipt and two named starred modes.](matched/after/webkit-partial.png)](matched/after/webkit-partial.png) |
| After Save, two identical generic warnings give way to a receipt and two named starred modes. | [Full size](matched/after/webkit-partial.png) |
| [![Rebuilt e4c3fd0 · The switcher now resolves individual drafts within Willow Bank.](matched/before/webkit-targets.png)](matched/before/webkit-targets.png) | [![Rebuilt 0918591 · The switcher now resolves individual drafts within Willow Bank.](matched/after/webkit-targets.png)](matched/after/webkit-targets.png) |
| The switcher now resolves individual drafts within Willow Bank. | [Full size](matched/after/webkit-targets.png) |

## Comparing three stages

The middle column isolates the milestone change. The third column checks whether it survived integration. Current browser images here are Chromium unless marked WebKit.

| Original | Milestone evidence | Current |
|---|---|---|
| [![Original First Play · action now focused](../release-review/first-play.png)](../release-review/first-play.png) | [![Milestone First Play · action now focused](../m2-265/after.png)](../m2-265/after.png) | [![Current First Play · action now focused](browser/webkit-start.png)](browser/webkit-start.png) |
| First Play · action now focused | [Historical](../m2-265/after.png) | [Current](browser/webkit-start.png) |
| [![Original Brush · empty selection leads to palette](../release-review/no-brush.png)](../release-review/no-brush.png) | [![Milestone Brush · empty selection leads to palette](../m2-266/after.png)](../m2-266/after.png) | [![Current Brush · empty selection leads to palette](browser/brush.png)](browser/brush.png) |
| Brush · empty selection leads to palette | [Historical](../m2-266/after.png) | [Current](browser/brush.png) |
| [![Original History · operation and target](../release-review/undo.png)](../release-review/undo.png) | [![Milestone History · operation and target](../m2-264/after.png)](../m2-264/after.png) | [![Current History · operation and target](browser/history.png)](browser/history.png) |
| History · operation and target | [Historical](../m2-264/after.png) | [Current](browser/history.png) |
| [![Original Export · scope beside command](../release-review/saved-only.png)](../release-review/saved-only.png) | [![Milestone Export · scope beside command](../m2-263/after.png)](../m2-263/after.png) | [![Current Export · scope beside command](browser/scene-export.png)](browser/scene-export.png) |
| Export · scope beside command | [Historical](../m2-263/after.png) | [Current](browser/scene-export.png) |
| [![Original Actor · precise fields before save](../release-review/group.png)](../release-review/group.png) | [![Milestone Actor · precise fields before save](../m20-269/after.png)](../m20-269/after.png) | [![Current Actor · precise fields before save](browser/move.png)](browser/move.png) |
| Actor · precise fields before save | [Historical](../m20-269/after.png) | [Current](browser/move.png) |
| [![Original Peak · identified contributors](../release-review/budget.png)](../release-review/budget.png) | [![Milestone Peak · identified contributors](../m20-270/peak.png)](../m20-270/peak.png) | [![Current Peak · identified contributors](browser/peak.png)](browser/peak.png) |
| Peak · identified contributors | [Historical](../m20-270/peak.png) | [Current](browser/peak.png) |
| [![Original Lookup · room suffixes and query](../release-review/picker.png)](../release-review/picker.png) | [![Milestone Lookup · room suffixes and query](../m22-276/picker-after.png)](../m22-276/picker-after.png) | [![Current Lookup · room suffixes and query](browser/picker.png)](browser/picker.png) |
| Lookup · room suffixes and query | [Historical](../m22-276/picker-after.png) | [Current](browser/picker.png) |
| [![Original Subset · checklist scrolls, footer remains](../release-review/world-export.png)](../release-review/world-export.png) | [![Milestone Subset · checklist scrolls, footer remains](../m22-278/two-chromium.png)](../m22-278/two-chromium.png) | [![Current Subset · checklist scrolls, footer remains](browser/world-export.png)](browser/world-export.png) |
| Subset · checklist scrolls, footer remains | [Historical](../m22-278/two-chromium.png) | [Current](browser/world-export.png) |
| [![Original Connection · both ends before apply](../release-review/mid-link.png)](../release-review/mid-link.png) | [![Milestone Connection · both ends before apply](../m22-279/review.png)](../m22-279/review.png) | [![Current Connection · both ends before apply](browser/paired.png)](browser/paired.png) |
| Connection · both ends before apply | [Historical](../m22-279/review.png) | [Current](browser/paired.png) |
| [![Original Conflict · comparison then disputed tiles](../release-review/compare.png)](../release-review/compare.png) | [![Milestone Conflict · comparison then disputed tiles](../m2-267/after.png)](../m2-267/after.png) | [![Current Conflict · comparison then disputed tiles](browser/chromium-compare.png)](browser/chromium-compare.png) |
| Conflict · comparison then disputed tiles | [Historical](../m2-267/after.png) | [Current](browser/chromium-compare.png) |

## Four-size layout comparison

The archived and current Willow Bank layouts show the same fitted plane size. Current Artwork includes unsaved Blockout and one added layer. [Chromium geometry](browser/chromium.json) and [WebKit geometry](browser/webkit.json) match. Other engine linked alongside each pair.

### 1024 × 768

Also see current WebKit [World](browser/webkit-world-1024.png) and [Artwork](browser/webkit-art-1024.png), [Mac package viewport](native/native-1024.png) and the [prior selection trial](../m24-284/chromium-1024-after.png).

| Archived original | Current Chromium |
|---|---|
| [![Archived original · World · room context and inspector](../release-review/world-1024.png)](../release-review/world-1024.png) | [![Current Chromium · World · room context and inspector](browser/chromium-world-1024.png)](browser/chromium-world-1024.png) |
| World · room context and inspector | [Full size](browser/chromium-world-1024.png) |
| [![Archived original · Artwork · canvas, layer and first-use hint](../release-review/art-1024.png)](../release-review/art-1024.png) | [![Current Chromium · Artwork · canvas, layer and first-use hint](browser/chromium-art-1024.png)](browser/chromium-art-1024.png) |
| Artwork · canvas, layer and first-use hint | [Full size](browser/chromium-art-1024.png) |

### 1280 × 800

Also see current Chromium [World](browser/chromium-world-1280.png) and [Artwork](browser/chromium-art-1280.png), [Mac package viewport](native/native-1280.png) and the [prior selection trial](../m24-284/webkit-1280-after.png).

| Archived original | Current WebKit |
|---|---|
| [![Archived original · World · room context and inspector](../release-review/world-1280.png)](../release-review/world-1280.png) | [![Current WebKit · World · room context and inspector](browser/webkit-world-1280.png)](browser/webkit-world-1280.png) |
| World · room context and inspector | [Full size](browser/webkit-world-1280.png) |
| [![Archived original · Artwork · canvas, layer and first-use hint](../release-review/art-1280.png)](../release-review/art-1280.png) | [![Current WebKit · Artwork · canvas, layer and first-use hint](browser/webkit-art-1280.png)](browser/webkit-art-1280.png) |
| Artwork · canvas, layer and first-use hint | [Full size](browser/webkit-art-1280.png) |

### 1440 × 900

Also see current WebKit [World](browser/webkit-world-1440.png) and [Artwork](browser/webkit-art-1440.png), [Mac package viewport](native/native-1440.png) and the [prior selection trial](../m24-284/chromium-1440-after.png).

| Archived original | Current Chromium |
|---|---|
| [![Archived original · World · room context and inspector](../release-review/world-1440.png)](../release-review/world-1440.png) | [![Current Chromium · World · room context and inspector](browser/chromium-world-1440.png)](browser/chromium-world-1440.png) |
| World · room context and inspector | [Full size](browser/chromium-world-1440.png) |
| [![Archived original · Artwork · canvas, layer and first-use hint](../release-review/art-1440.png)](../release-review/art-1440.png) | [![Current Chromium · Artwork · canvas, layer and first-use hint](browser/chromium-art-1440.png)](browser/chromium-art-1440.png) |
| Artwork · canvas, layer and first-use hint | [Full size](browser/chromium-art-1440.png) |

### 1920 × 1080

Also see current Chromium [World](browser/chromium-world-1920.png) and [Artwork](browser/chromium-art-1920.png), [Mac package viewport](native/native-1920.png) and the [prior selection trial](../m24-284/webkit-1920-after.png).

| Archived original | Current WebKit |
|---|---|
| [![Archived original · World · room context and inspector](../release-review/world-1920.png)](../release-review/world-1920.png) | [![Current WebKit · World · room context and inspector](browser/webkit-world-1920.png)](browser/webkit-world-1920.png) |
| World · room context and inspector | [Full size](browser/webkit-world-1920.png) |
| [![Archived original · Artwork · canvas, layer and first-use hint](../release-review/art-1920.png)](../release-review/art-1920.png) | [![Current WebKit · Artwork · canvas, layer and first-use hint](browser/webkit-art-1920.png)](browser/webkit-art-1920.png) |
| Artwork · canvas, layer and first-use hint | [Full size](browser/webkit-art-1920.png) |

## Remaining issues and positive controls

| First state | Second state |
|---|---|
| [![First state · R1 · Same draft after a World detour. Look at the inspector below Collision override.](browser/chromium-deferred.png)](browser/chromium-deferred.png) | [![Second state · R1 · Same draft after a World detour. Look at the inspector below Collision override.](browser/chromium-resume.png)](browser/chromium-resume.png) |
| R1 · Same draft after a World detour. Look at the inspector below Collision override. | [Full size](browser/chromium-resume.png) |
| [![First state · N1 · Different existing destination IDs. Same label.](navigation/chromium-first.png)](navigation/chromium-first.png) | [![Second state · N1 · Different existing destination IDs. Same label.](navigation/chromium-second.png)](navigation/chromium-second.png) |
| N1 · Different existing destination IDs. Same label. | [Full size](navigation/chromium-second.png) |
| [![First state · N2 · Tools change but tab strip pixels do not in forced colors.](navigation/chromium-contrast-blockout.png)](navigation/chromium-contrast-blockout.png) | [![Second state · N2 · Tools change but tab strip pixels do not in forced colors.](navigation/chromium-contrast-art.png)](navigation/chromium-contrast-art.png) |
| N2 · Tools change but tab strip pixels do not in forced colors. | [Full size](navigation/chromium-contrast-art.png) |
| [![First state · Peak repair · row focus at 1440 then at-limit feedback at 1280.](browser/actor.png)](browser/actor.png) | [![Second state · Peak repair · row focus at 1440 then at-limit feedback at 1280.](browser/limit.png)](browser/limit.png) |
| Peak repair · row focus at 1440 then at-limit feedback at 1280. | [Full size](browser/limit.png) |
| [![First state · D2 · Instrumented Mac. Draft refusal versus later clean acceptance.](native/draft-blocked.png)](native/draft-blocked.png) | [![Second state · D2 · Instrumented Mac. Draft refusal versus later clean acceptance.](native/candidate.png)](native/candidate.png) |
| D2 · Instrumented Mac. Draft refusal versus later clean acceptance. | [Full size](native/candidate.png) |
| [![First state · D1 · Full client probe and separate uninstrumented viewport. Neither shows the far wall.](native/sparse.png)](native/sparse.png) | [![Second state · D1 · Full client probe and separate uninstrumented viewport. Neither shows the far wall.](native/split.png)](native/split.png) |
| D1 · Full client probe and separate uninstrumented viewport. Neither shows the far wall. | [Full size](native/split.png) |
| [![First state · Staged local pixel offset versus independently committed actor batch.](native/staged.png)](native/staged.png) | [![Second state · Staged local pixel offset versus independently committed actor batch.](native/receipt.png)](native/receipt.png) |
| Staged local pixel offset versus independently committed actor batch. | [Full size](native/receipt.png) |
