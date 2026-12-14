// Read-only diagnostic. Run with node from the Cartquilt root on 0918591.
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { inspect, violations, workbenchFindings } from "../../../../scripts/check-ui.mjs";
const require = createRequire(process.cwd() + "/package.json");
const postcss = require("postcss");
const dir = "web/src/workbench/";
const read = (path) => readFileSync(path, "utf8");
const baseline = JSON.parse(read("scripts/ui-exceptions.json"));
const initial = JSON.parse(execFileSync("git", ["show", "d26ad0b:scripts/ui-exceptions.json"]));
const findings = workbenchFindings();
const grouped = {};
const loc = [];
const record = (file, line, type) => {
  (grouped[file] ??= {})[type] = (grouped[file][type] ?? 0) + 1;
  loc.push(dir + file + ":" + line);
};
// Independent direct tag inventory and PostCSS declaration walk on current syntax.
// Enumerate all hex/function colors. Independently count nonliteral declarations
// on interactive subjects in the present stylesheets. Compare source positions.
for (const file of readdirSync(dir)) {
  if (file.endsWith(".tsx")) {
    const source = read(dir + file);
    for (const match of source.matchAll(/<(Button|DisclosureSurface|DialogSurface)\b/g)) {
      record(file, source.slice(0, match.index).split("\n").length, match[1]);
    }
  } else if (file.endsWith(".css")) {
    postcss.parse(read(dir + file)).walkDecls((d) => {
      const selector = d.parent.selector || "";
      if (/#(?:[\da-f]{3,8})\b|\b(rgb|hsl|oklch|color)a?\(/i.test(d.value))
        record(file, d.source.start.line, "literal");
      else if (
        /^(background|border|color|font|box-shadow|padding|text-shadow|outline|opacity|appearance)(-|$)/.test(
          d.prop,
        ) &&
        (/\.ui-action\b/.test(selector) ||
          /(?:^|[ ,(>])(button|select|input|textarea)\b[^>+]*(:hover|:active|:focus|:disabled|:enabled|aria-(pressed|selected|expanded|disabled))/.test(
            selector,
          ))
      )
        record(file, d.source.start.line, "appearance");
    });
  }
}
const sourceDelta = (a, b) => {
  const remaining = b.slice();
  const unmatched = [];
  for (const s of a) {
    const i = remaining.indexOf(s);
    if (i >= 0) remaining.splice(i, 1);
    else unmatched.push(s);
  }
  return { unmatched, remaining };
};
const result = {
  initial: initial.length,
  starting: baseline.length,
  unique: new Set(baseline).size,
  removed: initial.filter((key) => !baseline.includes(key)).length,
  added: baseline.filter((key) => !initial.includes(key)).length,
  errors: violations(findings, baseline),
  sourceTotal: loc.length,
  grouped,
  delta: sourceDelta(
    loc,
    findings.map((f) => f.key.split(" | ")[0] + ":" + f.line),
  ),
  cases: [],
};
const probe = (kind, source, review) => {
  const file = dir + "probe." + kind;
  const messages = violations(inspect(file, source), []);
  result.cases.push({ source, review, messages });
};
for (const [source, review] of [
  [
    'import {ActionButton} from "./ui/controls.js"; const x=<ActionButton>Save</ActionButton>',
    false,
  ],
  ['import {Button as B} from "./ui/controls.js"; const x=<B>Save</B>', true],
  ['import * as UI from "./ui/controls.js"; const x=<UI.Button>Save</UI.Button>', true],
  ['import {Button} from "./ui/controls.js"; function F(Button){return <Button/>}', false],
  ['export { ActionButton } from "./ui/controls.js"', false],
  ['const x=<span role={"button"}/>;', true],
  ['const x=<div role={("button" as const)}/>;', true],
  ['const x=<div role="button " />;', true],
  ['const x=<section role="button" />;', true],
  ['const role="button"; const x=<span role={role}/>;', true],
  [
    'import {ActionButton} from "./ui/controls.js"; const x=<ActionButton style={{color:"#f00"}}>Save</ActionButton>',
    true,
  ],
  ['const c=await import("./ui/controls.js"); const x=<c.Button>Save</c.Button>', true],
])
  probe("tsx", source, review);
for (const [source, review] of [
  [".row:has(.ui-action) { padding: 8px }", false],
  [".row > .ui-action { grid-column: 2; margin-top: auto }", false],
  ["button:focus-visible { outline: none }", true],
  [".pane:has(button:hover) { padding: 10px }", false],
  ["button { &:hover { color: var(--editor-muted) }}", true],
  [".pane > :is(input,button):disabled { opacity:.4 }", true],
  ["button[aria-current=true] { color: var(--editor-leaf) }", true],
  ["button[aria-checked=true] { color: var(--editor-leaf) }", true],
  ["summary:hover { background: var(--editor-raised) }", true],
  ["input:checked { border-color: var(--editor-leaf) }", true],
  ["button:focus-visible { outline:none !important }", true],
  [".list .ui-action { padding: 2px }", true],
  [".item {color: oklch(65% .3 120)}", true],
  [".item {color: red}", true],
  [".item::after {content: '#123'}", false],
  [".item {clip-path: url(#abc)}", false],
  [".item:hover {background:var(--editor-panel)}", false],
])
  probe("css", source, review);
const control = (label) =>
  inspect(
    dir + "probe.tsx",
    'import {Button} from "./ui/controls.js"; function Row(){return <Button key={id}><span>' +
      label +
      "</span></Button>}",
  );
const old = control("Inspect");
const allow = old.map((f) => f.key);
result.guard = {
  allow,
  duplicate: violations(old.concat(old), allow),
  stale: violations([], allow),
  changedNestedLabel: violations(control("Remove"), allow),
};
console.log(JSON.stringify(result, null, 2));
