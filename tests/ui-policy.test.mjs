import assert from "node:assert/strict";
import test from "node:test";
import { inspect, violations } from "../scripts/check-ui.mjs";

const tsx = (source) => inspect("web/src/workbench/example.tsx", source);
const css = (source) => inspect("web/src/workbench/example.css", source);

test("public actions and outer layout pass, including in a shared composition", () => {
  assert.deepEqual(
    tsx(
      'import { ActionButton } from "./ui/controls.js"; const add=<ActionButton>Add</ActionButton>',
    ),
    [],
  );
  assert.deepEqual(css(".pane > .ui-action { grid-area: add; margin-left: auto }"), []);
  assert.deepEqual(
    inspect("web/src/workbench/ui/controls.css", ".ui-action:hover { color: #123; }"),
    [],
  );
  assert.deepEqual(css(".map { background: url(#abc) }"), []);
});

test("raw wrappers, renamed imports, namespace imports and simulated buttons need review", () => {
  for (const code of [
    'import { Button as Custom } from "./ui/controls.js"; function Example(){return <Custom>Save</Custom>}',
    'import * as UI from "./ui/controls.js"; const dialog=<UI.DialogSurface/>',
    'export { DisclosureSurface as Toggle } from "./ui/controls.js"',
    'const control = <div role="button"/>',
    'import { Button } from "./ui/controls.js"; const LocalButton=Button;',
  ])
    assert.equal(tsx(code).length, 1, code);
});

test("shared states and workbench color literals are checked with actionable locations", () => {
  for (const rule of [
    ".desk button:focus-visible { outline: none }",
    ".pane .ui-action { &:hover { background: var(--editor-panel) } }",
    ".pane .ui-action { padding: 2px }",
    ".tab { color: #fff }",
    ".tab { background: rgb(10 12 14 / 60%) }",
  ]) {
    const issues = violations(css("\n" + rule), []);
    assert.equal(issues.length, 1, rule);
    assert.match(issues[0], /example.css:2 (Use|Move)/);
  }
});

test("old exceptions cannot mask new occurrences or changed values and cannot go stale", () => {
  const findings = css(".a {color:#123}");
  const baseline = [findings[0].key];
  assert.deepEqual(violations(findings, baseline), []);
  assert.equal(violations([...findings, ...findings], baseline).length, 1);
  assert.equal(violations(css(".a {color:#456}"), baseline).length, 2);
  assert.match(violations([], baseline)[0], /unused UI exception/);
});
