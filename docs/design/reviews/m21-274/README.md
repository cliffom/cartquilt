# Artwork import feedback · [#274](https://github.com/cliffom/cartquilt/issues/274)

## What changed

At `07f21f0` in Willow Bank, “Imported 4 tiles.” occupied a 234 × 36 px row below the tile picker. After adding a layer, painting three cells, switching to Sprites and selecting two Couriers, the same row still separated Project sprites from Actors. These are Chromium captures of disposable Threadvale projects at 1024 × 768.

| Step | Before | After |
| --- | --- | --- |
| Import room.png by keyboard | [Inspector result](import-before.png) | [Canvas corner and focus on Imports](import-after.png) |
| Select two Couriers | [Actors at y 323](actors-before.png) | [Actors at y 287](actors-after.png) |
| Delete an unused pack | [Confirmation behind the modal](delete-before.png) | [Result inside Manage imports](delete-after.png) |

The fitted plane stays 640 × 448 px at 400%. The count now sits 12 px above the view controls. It takes no inspector space, adds no Tab stop and passes pointer input through to the canvas.

## Feedback ownership

| Result | Where it belongs | Lifetime |
| --- | --- | --- |
| Confirmed PNG tilesheet, single sprite, atlas or Tiled import | One atomic status in the existing ToastRegion | Clears on the next Scene desk key, pointer press or activation, on working scene, mode or revision change, or when a canvas proposal arrives. A three-second idle timeout follows World. Each timer owns only its own result. Narrowing the desk clears a displayed count. An upload that finishes while narrow gets its first announcement when editing resumes. |
| Validation, failed request or uncertain upload | Import form | Files stay available for correction or retry. The existing import ID lets a retry check for a committed pack before uploading again. |
| Successful deletion | Manage imports header | Clears on pack selection, another deletion attempt or closing the manager. The next pack or the empty heading receives focus. Errors stay in the dialog. |
| PNG replacement | Sheet pattern → Update from PNG | The existing review lists affected cells and scenes before Apply. Manage imports already names rooms using a pack and blocks deletion while in use. This change keeps those entry points. |
| Pending save, partial save, conflict or disconnected Live session | Existing SaveStatus, inspector recovery controls and Live feedback | Independent of the import count. Dismissing a count only updates React state. |

## Verification

The [regression scenarios](../../../../tests/e2e/import-feedback.spec.mjs) exercise Chromium and WebKit at 1024 × 768, 1280 × 800, 1440 × 900 and 1920 × 1080. They check the active layer and brush, stable framing, multi-selection, keyboard ownership in a pixel field, one-pixel correction, Undo and Redo, a sprite-only save and the saved room after reopening. They also check browser history, duplicate imports with overlapping timeout windows, validation, focus and an unconfirmed Artwork save across an import. A simulated desktop transport delivers a Live move to the production editor after a real import. The paired draft clears the count without a mode switch or a new saved revision. The live-region check counts DOM updates. It does not measure speech from assistive technology.

The [existing import checks](../../../../tests/e2e/artwork-import-export.spec.mjs) cover atlas and sprite counts, response loss, narrow suspension and concurrent writes. [Catalog parity](../../../../tests/e2e/mcp-connections.spec.mjs), [PNG grid replacement](../../../../tests/e2e/milestone-11.spec.mjs) and [Tiled replacement](../../../../tests/e2e/milestone-14.spec.mjs) exercise the existing service and MCP operations. This presentation change adds no command, write, validation rule, proposal handling or MCP capability.
