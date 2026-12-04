// A scene change or dialog can transfer focus after the initiating click has finished.
const root = document.documentElement;
export function setKeyboardFocus(keyboard: boolean) {
  root.toggleAttribute("data-pointer-input", !keyboard);
}

window.addEventListener("pointerdown", () => setKeyboardFocus(false), true);
window.addEventListener(
  "keydown",
  (event) => {
    if (["Alt", "Control", "Meta", "Shift"].includes(event.key)) return;
    // Typing into a clicked field keeps the current focus treatment.
    if (
      !["Tab", "Enter", "Escape"].includes(event.key) &&
      !event.ctrlKey &&
      !event.metaKey &&
      event.target instanceof HTMLElement &&
      event.target.matches(":read-write")
    )
      return;
    setKeyboardFocus(true);
  },
  true,
);
