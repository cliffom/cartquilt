# Inspect workbench controls

Run `npm run dev` at the repository root. Open [/gallery.html](http://127.0.0.1:5173/gallery.html) on the Vite origin. This development entry uses production React controls and styles. It has local sample state and no project connection. Reload to reset.

- Tab to Add layer, press Enter and revert. Save and remove layers to compare the primary, danger and disabled actions.
- Switch inspector views with the arrow keys. In References, **All references** starts mixed. Press Space to check both fields, then press it again to clear them. Check one field to restore the mixed state. In Details, Tab to the long disclosure, press Space and compare the [open and closed sections](reviews/m21-275/gallery.png). Verify that both arrows align and that the disabled checkbox stays unavailable. Press Enter to collapse the section.
- Set X to 160 to expose the invalid state. Enter 4 to clear it. Focus Hide layer to inspect the disabled reason.
- Open Layer actions and choose Duplicate layer. Compare the count above. Reopen the menu and press Escape to return to the launcher.

[Keyboard example at 1024 × 768](reviews/control-gallery/keyboard-focus.png)

In **Command navigation**, use Left, Right, Home and End to move among Add, Move down and Remove last. Move down explains its prerequisite. Remove layers until one remains. Check that both removal buttons become unavailable and focus moves to the adjacent command.

In **Find a command**, type `pump 32` and press Down, then Enter. Check the current mark on Pump House 32. Escape clears the query. Type `reservoir` and compare the IDs in both result labels.

## Extend a fixture

Compose the real control in [gallery.tsx](../../web/src/gallery.tsx). Use the [component catalog](../DESIGN-GUIDELINES.md#choose-a-component). Keep examples deterministic and independent of the editor. Limit gallery CSS to the surrounding layout and explanatory text. Never import this entry from the workbench or add it to static assets.

Run `npx playwright test --config tests/playwright.config.mjs control-gallery.spec` and repeat with `--browser webkit`. The test starts its own Vite server, checks all four desktop sizes, verifies action and error colors, sizing and keyboard focus, and saves a focus screenshot for review. These checks use selected computed properties and live behavior so font rasterization differences do not require separate pixel baselines. Review visible changes against the linked image before updating expectations.
