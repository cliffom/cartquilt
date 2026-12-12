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

test("an exception follows a specific control through reformatting, not its replacement", () => {
  const panel = (body) =>
    tsx(`import { Button, ActionButton } from "./ui/controls.js";
    function Panel() {return <>{${body}}</>}`);
  const card = '<Button className="scene-card"><span>Scene</span></Button>';
  const baseline = panel(card).map(({ key }) => key);
  assert.equal(baseline.length, 1);
  assert.deepEqual(violations(panel("\n" + card), baseline), []);
  const replaced = panel(
    '<><ActionButton>Scene</ActionButton><Button className="custom-save">Save</Button></>',
  );
  const errors = violations(replaced, baseline);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /custom-save/);
  assert.match(errors[1], /unused UI exception.*scene-card/);
  assert.notEqual(panel("<Button>Save</Button>")[0].key, panel("<Button>Delete</Button>")[0].key);
  assert.notEqual(
    panel("<Button><span>Save</span></Button>")[0].key,
    panel("<Button><span>Delete</span></Button>")[0].key,
  );
  assert.deepEqual(violations(panel(card).concat(panel(card)), baseline).length, 1);
});

test("only references to the imported binding consume exceptions", () => {
  const source = `import {Button as Control} from "./ui/controls.js";
    function caption(row: {Control: string}) {return row.Control}
    function Other(Control: () => JSX.Element) {return <Control/>}
    const metadata = {Control: "label"};`;
  assert.deepEqual(tsx(source), []);
  assert.equal(tsx(source + "const item = <Control/>;").length, 1);
  assert.equal(tsx(source + "const actions = {Control};").length, 1);
});

test("JSX expression roles use the same policy as quoted roles", () => {
  for (const role of ['"button"', '{"button"}', "{'button'}", "{`button`}", '{("button")}']) {
    assert.equal(tsx(`const action = <span role=${role}/>;`).length, 1, role);
  }
  assert.deepEqual(tsx('const a = <div role={"group"}/>; const b = <div role={role}/>;'), []);
});

test("line endings do not change a multiline CSS exception", () => {
  const style =
    ".grid {background-image:linear-gradient(#fff, transparent),\n  linear-gradient(#000, transparent)}";
  const baseline = css(style).map(({ key }) => key);
  assert.equal(baseline.length, 1);
  assert.deepEqual(violations(css(style.replaceAll("\n", "\r\n")), baseline), []);
});

test("check the target of each selector independently of ancestors and relational conditions", () => {
  for (const selector of [
    ".panel:has(.ui-action)",
    ".panel:has(button:focus-visible)",
    ".ui-action-list",
    ".panel:not(.ui-action)",
    ".ui-action > .caption",
    "button + .card:hover",
    ".ui-action + div, .other:hover",
  ]) {
    assert.deepEqual(css(selector + " {padding:4px}"), [], selector);
  }
  for (const selector of [
    ".panel:has(.ui-action) > button:focus-visible",
    ".panel .ui-action",
    ".panel > :is(.other, .ui-action)",
    ".panel, .toolbar button:hover",
    ":where(button):disabled",
    "button:not(:disabled):hover",
  ]) {
    assert.equal(css(selector + " {padding:4px}").length, 1, selector);
  }
  assert.deepEqual(css(".ui-action { & > .caption { padding: 4px } }"), []);
  assert.equal(css("button { &:hover {outline:none} }").length, 1);
  assert.equal(css("button:is(:hover, :focus-visible) {outline:none}").length, 1);
  assert.deepEqual(css(":is(button, .label:hover) {padding:4px}"), []);
  assert.equal(css("button:not([aria-pressed=true]) {border-color:transparent}").length, 1);
  assert.equal(css(".ui-action { @media (width > 800px) { padding:4px } }").length, 1);
});
