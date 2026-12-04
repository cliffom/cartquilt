import { createRoot } from "react-dom/client";
import { WorldWorkbench } from "./world.js";
import "./focus-input.js";
import "./workbench.css";

const root = document.getElementById("workbench-root");
if (root) createRoot(root).render(<WorldWorkbench />);
