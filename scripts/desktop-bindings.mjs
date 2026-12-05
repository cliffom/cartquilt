import { execFileSync } from "node:child_process";

const cwd = "cmd/cartquilt/desktop";
const module = "github.com/wailsapp/wails/v3";
const version = execFileSync("go", ["list", "-m", "-f", "{{.Version}}", module], {
  cwd,
  encoding: "utf8",
}).trim();
execFileSync(
  "go",
  [
    "run",
    module + "/cmd/wails3@" + version,
    "generate",
    "bindings",
    "-ts",
    "-i",
    "-b",
    "-noevents",
    "-noindex",
    "-d",
    "../../../web/src/desktop-bindings",
  ],
  { cwd, stdio: "inherit" },
);
