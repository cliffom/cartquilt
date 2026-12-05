import { createRoot } from "react-dom/client";
import { WorldWorkbench } from "./world.js";
import "./focus-input.js";
import "./workbench.css";

// Keep the webview's text editing commands. Other surfaces provide their own
// context actions or stay silent, including when running in desktop dev mode.
const textInputTypes = new Set(["text", "search", "email", "url", "tel", "password", "number"]);
document.addEventListener("contextmenu", (event) => {
  const target = event.target;
  if (target instanceof HTMLElement && target.isContentEditable) return;
  if (
    (target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLInputElement && textInputTypes.has(target.type))) &&
    target.matches(":read-write")
  )
    return;
  event.preventDefault();
});

const root = document.getElementById("workbench-root");
if (root) createRoot(root).render(<WorldWorkbench />);
