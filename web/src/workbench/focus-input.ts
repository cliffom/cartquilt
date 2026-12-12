// A scene change or dialog can transfer focus after the initiating click has finished.
const root = document.documentElement;
export function setKeyboardFocus(keyboard: boolean) {
  root.toggleAttribute("data-pointer-input", !keyboard);
}

// Only sequential keyboard focus should pan an offscreen card into view.
// Escape and dialog dismissal restore focus without moving the camera.
export let tabNavigationActive = false;
window.addEventListener(
  "keyup",
  (event) => {
    if (event.key === "Tab") tabNavigationActive = false;
  },
  true,
);
window.addEventListener("blur", () => {
  tabNavigationActive = false;
});
window.addEventListener(
  "pointerdown",
  () => {
    tabNavigationActive = false;
    setKeyboardFocus(false);
  },
  true,
);
window.addEventListener(
  "keydown",
  (event) => {
    if (["Alt", "Control", "Meta", "Shift"].includes(event.key)) return;
    tabNavigationActive = event.key === "Tab";
    const target = event.target;
    const navigation = ["Tab", "Enter", "Escape"].includes(event.key);
    // Text entry and gameplay keep the existing focus presentation until the user navigates.
    if (
      !navigation &&
      !event.ctrlKey &&
      !event.metaKey &&
      target instanceof HTMLElement &&
      (target.matches(":read-write") || target.closest("[data-gameplay-keys]"))
    )
      return;
    setKeyboardFocus(true);
  },
  true,
);
