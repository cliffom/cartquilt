# Inspector boundaries and disclosure states

[Issue #275](https://github.com/cliffom/cartquilt/issues/275) · [CQ-22](../CARTQUILT_UI_UX_REVIEW.md#cq-22--consolidate-contrast-sizes-and-section-grammar--p3--m) · [Regression](../../../../tests/e2e/inspector-layout.spec.mjs) · [Component catalog](../../../DESIGN-GUIDELINES.md#choose-a-component)

## Browser captures

Both builds used disposable Threadvale projects. Willow Bank has 12 empty layers, including a long locked and hidden layer above the active layer. Loom Yard retains its original empty stack. The two rooms cover pale paving, dark tree canopies and detailed artwork. The selected actor has an uncommitted, out-of-range X value.

| Surface | Main at 07f21f0 | Revised inspector |
| --- | --- | --- |
| World overview, keyboard focus and hover at 1024 × 768 in Chromium | [Before](chromium-world-before.png) | [After](chromium-world-after.png) |
| Blockout, Cell info and Markers at 1024 × 768 in Chromium | [Before](chromium-cell-before.png) | [After](chromium-cell-after.png) |
| Artwork, focused search and unavailable Brush size at 1024 × 768 in Chromium | [Before](chromium-art-before.png) | [After](chromium-art-after.png) |
| Scene Details and type picker at 1024 × 768 in WebKit | [Before](webkit-details-before.png) | [After](webkit-details-after.png) |
| Sprite library, selection and validation at 1440 × 900 in WebKit | [Before](webkit-actors-before.png) | [After](webkit-actors-after.png) |
| Loom Yard with no active layer at 1440 × 900 in WebKit | [Before](webkit-loom-before.png) | [After](webkit-loom-after.png) |

## Measurements

The original review called out Brush size. On current main that field already had 8 px separation. The sprite search still touched its results. A Scene section border rule also overrode the picker’s field edge. The table compares computed styles and bounding boxes at 1024 × 768. Contrast uses relative luminance against the panel background, excluding disabled states.

| Measure | Main | Revised |
| --- | --- | --- |
| Position of 14 px World disclosure arrow | 4 px from left | 8 px from right |
| Position of Scene arrow | 8 px from right | 8 px from right |
| World / Scene summary height | 38 / 32 px | 32 / 32 px |
| World / Scene summary weight | 400 / 600 | 600 / 600 |
| Sprite search to first result | 0 px | 8 px |
| Search / picker height | 30 / 32 px | 32 / 32 px |
| Scene search and Pack edges | 1.51:1 | 4.04:1 |
| World filter and numeric edges | 2.40:1 | 4.04:1 |
| Selected scope | Fill and text color | Fill, text and 2 px underline |
| Selected actor | Fill, edge and selected count | Added 3 px leading stripe |

Chromium reserved a 15 px scrollbar gutter in Scene alone on main. Both desks now reserve that space. With overlay scrollbars WebKit reserved zero on both. The controls align within each host. The scope segments share the available width after measuring the labels, so World overview stays on one line. The inspector occupies the same grid track. Both builds keep the 48 px editing toolbar and the following fitted viewports on macOS.

| Window | Editing viewport in CSS px | Fit |
| --- | --- | --- |
| 1024 × 768 | 774 × 579 | 400% |
| 1280 × 800 | 1011.2 × 611 | 500% |
| 1440 × 900 | 1138 × 711 | 600% |
| 1920 × 1080 | 1618 × 891 | 700% |

## Verification boundaries

The [gallery](gallery.png) exercises a wrapped disclosure label, native keyboard expansion and a disabled setting. The real project checks compare painted labels, hover, Enter, Space, Tab, media-emulated forced colors in Chromium, error description, selection, Escape, camera geometry and saved revision. The [layer stress test](../../../../tests/e2e/artwork-stack.spec.mjs) covers two rows of available swatches and keyboard and pointer reordering. The [World settings checks](../../../../tests/e2e/world-settings.spec.mjs) retain narrow navigation. These are browser checks without a screen reader.

Seven obsolete UI allowances were removed. Detached draft disclosures now use Disclosure. Two search focus declarations and three literal colors were replaced by shared fields and tokens. The [editor and MCP workflow inventory](../../../codex-plugin.md#workflow-inventory) is unchanged. No authoring operations, save checks, Live guards, or saved project data changed.

With Node 24.22.1 and Go 1.27.5 on macOS arm64, the release retained 24 files. Embedded size changed from 981,124 to 980,975 raw bytes and from 451,974 to 452,004 summed gzip bytes. The gallery and its sample copy stayed out of the release. Three cold Chromium 156 runs per build at 1200 × 800 each made the same 22 requests through Artwork and Play, apart from asset hashes. For that measurement the disposable Threadvale copy includes a player spawn at tile (2, 2) in Willow Bank.
