import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import { pathToFileURL } from "node:url";
import postcss from "postcss";
import selectorParser from "postcss-selector-parser";
import ts from "typescript";

const primitives = new Map([
  ["Button", "Use ActionButton, AddActionButton or TooltipButton."],
  ["DialogSurface", "Use WorkbenchDialog."],
  ["DisclosureSurface", "Use Disclosure."],
]);

// Bind only this source file. Local references resolve to their import aliases
// without loading the editor graph, project libraries or files from disk.
function localChecker(tree) {
  const options = { noLib: true, noResolve: true, jsx: ts.JsxEmit.Preserve, types: [] };
  const host = ts.createCompilerHost(options);
  host.getSourceFile = (name) => (name === tree.fileName ? tree : undefined);
  return ts.createProgram([tree.fileName], options, host).getTypeChecker();
}

function referencesImport(checker, node, binding) {
  const symbol = ts.isShorthandPropertyAssignment(node.parent)
    ? checker.getShorthandAssignmentValueSymbol(node.parent)
    : checker.getSymbolAtLocation(node);
  return symbol !== undefined && symbol === checker.getSymbolAtLocation(binding.name);
}

// Identify the control rather than its line number or position in a list.
// Keep callbacks and unrelated surrounding JSX out of the exception.
const identityProps = new Set(["className", "aria-label", "aria-labelledby", "key", "role", "id"]);
// A completely static caption is part of a command's identity even through
// markup. Leave data-driven compositions to review, just like dynamic labels.
function nestedCaption(children) {
  const text = [];
  for (const child of children) {
    if (ts.isJsxText(child)) text.push(child.text);
    else if (ts.isJsxElement(child) || ts.isJsxFragment(child)) {
      const caption = nestedCaption(child.children);
      if (caption === undefined) return;
      text.push(caption);
    } else if (ts.isJsxExpression(child) && child.expression) {
      if (!ts.isStringLiteralLike(child.expression)) return;
      text.push(child.expression.text);
    }
  }
  return text.join("").trim();
}

function usage(node) {
  const element = node.parent;
  if (!ts.isJsxOpeningElement(element) && !ts.isJsxSelfClosingElement(element))
    return element.getText().replace(/\s+/g, " ");
  const attrs = element.attributes.properties.filter(ts.isJsxAttribute);
  const parts = attrs.filter((a) => identityProps.has(a.name.getText())).map((a) => a.getText());
  if (ts.isJsxOpeningElement(element)) {
    const caption = parts.length && nestedCaption(element.parent.children);
    if (caption && element.parent.children.some((child) => !ts.isJsxText(child)))
      parts.push(caption);
    for (const child of element.parent.children)
      if (ts.isJsxText(child) && child.text.trim()) parts.push(child.text.trim());
  }
  if (!parts.length) {
    const label = attrs.find((a) => ["title", "summary"].includes(a.name.getText()));
    const surface = ts.isJsxOpeningElement(element) ? element.parent : element;
    parts.push((label ?? surface).getText());
  }
  return parts.join(" ").replace(/\s+/g, " ");
}

function staticRole(initializer) {
  let value = ts.isJsxExpression(initializer) ? initializer.expression : initializer;
  while (
    value &&
    (ts.isParenthesizedExpression(value) ||
      ts.isAsExpression(value) ||
      ts.isSatisfiesExpression(value))
  )
    value = value.expression;
  return value && ts.isStringLiteralLike(value) ? value.text.trim() : undefined;
}

function inspectCode(file, text, report) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const locals = new Map();
  for (const statement of tree.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
    const source = statement.moduleSpecifier;
    if (!source || !ts.isStringLiteral(source)) continue;
    const module = posix.join(posix.dirname(file), source.text).replace(/\.(js|tsx?)$/, "");
    if (module !== "web/src/workbench/ui/controls") continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) {
      report(
        tree.getLineAndCharacterOfPosition(statement.getStart()).line + 1,
        "indirect controls",
        "Import public controls by name.",
      );
      continue;
    }
    for (const spec of bindings.elements) {
      const name = (spec.propertyName ?? spec.name).text;
      if (primitives.has(name)) locals.set(spec.name.text, spec);
    }
  }
  const checker = locals.size ? localChecker(tree) : undefined;
  function visit(node, owner) {
    if (ts.isFunctionDeclaration(node) && node.name) owner = node.name.text;
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isArrowFunction(node.initializer))
      owner = node.name.getText();
    const binding = ts.isIdentifier(node) && locals.get(node.text);
    if (
      binding &&
      !ts.isImportSpecifier(node.parent) &&
      !ts.isJsxClosingElement(node.parent) &&
      referencesImport(checker, node, binding)
    ) {
      const name = (binding.propertyName ?? binding.name).text;
      report(
        tree.getLineAndCharacterOfPosition(node.getStart()).line + 1,
        owner + " / " + name + " / " + usage(node),
        primitives.get(name),
      );
    }
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      ["div", "span"].includes(node.tagName.getText())
    ) {
      for (const attr of node.attributes.properties) {
        if (
          ts.isJsxAttribute(attr) &&
          attr.name.getText() === "role" &&
          attr.initializer &&
          staticRole(attr.initializer) === "button"
        ) {
          report(
            tree.getLineAndCharacterOfPosition(attr.getStart()).line + 1,
            "role=button",
            "Use a shared native button.",
          );
        }
      }
    }
    ts.forEachChild(node, (child) => visit(child, owner));
  }
  visit(tree, "module");
}

const literal = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\(/i;
// CSS strings hold text, not paint. Skip escaped quotes and keep colors
// following a URL or string in the same declaration visible to the checker.
function hasLiteralColor(decl) {
  const value = decl.value.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\([^)]*\)/gi, " ");
  return (
    literal.test(value) ||
    (/^(?:color|background|border|outline|box-shadow|text-shadow|fill|stroke)(?:-|$)/i.test(
      decl.prop,
    ) &&
      /(?<![\w-])(?:aqua|black|blue|fuchsia|gray|green|lime|maroon|navy|olive|purple|red|silver|teal|white|yellow)(?![\w-])/i.test(
        value,
      ))
  );
}
const controls = new Set([
  "ui-action",
  "ui-field",
  "ui-dialog",
  "ui-check",
  "ui-segmented-choice",
  "ui-disclosure",
  "tooltip-control",
  "ui-command-popover",
  "ui-menu",
  "ui-menu-danger",
  "ui-menu-summary",
  "ui-menu-trigger",
  "ui-choice-picker",
  "ui-radio-menu",
  "ui-dismiss",
]);
const tags = new Set(["button", "input", "select", "textarea", "summary"]);
const states = new Set([
  ":hover",
  ":active",
  ":checked",
  ":focus",
  ":focus-visible",
  ":focus-within",
  ":disabled",
  ":enabled",
]);
const ariaStates = new Set([
  "aria-checked",
  "aria-current",
  "aria-pressed",
  "aria-disabled",
  "aria-selected",
  "aria-expanded",
]);
const appearance =
  /^(?:background|color|opacity|outline|box-shadow|border|font|padding|text-shadow|appearance)(?:-|$)/i;

// Match only the subject, after the last combinator. Each alternative in
// :is() or :where() is a separate subject. A condition in :has() describes
// other elements, and :not() may qualify a state but cannot supply a target.
function selectorTargets(selectors, parents) {
  return selectors.flatMap((selector) => {
    const start = selector.nodes.findLastIndex((node) => node.type === "combinator") + 1;
    let targets = [{}];
    for (const node of selector.nodes.slice(start)) {
      let options;
      if (node.type === "nesting") options = parents;
      else if (node.type === "pseudo" && [":is", ":where", ":not"].includes(node.value)) {
        options = selectorTargets(node.nodes, parents);
        if (node.value === ":not") options = [{ state: options.some((opt) => opt.state) }];
      } else if (node.type === "class" && controls.has(node.value)) {
        options = [{ control: true, action: node.value === "ui-action" }];
      } else if (node.type === "tag" && tags.has(node.value.toLowerCase())) {
        options = [{ control: true }];
      } else if (
        (node.type === "attribute" && ariaStates.has(node.attribute)) ||
        (node.type === "pseudo" && states.has(node.value))
      ) {
        options = [{ state: true }];
      } else continue;
      targets = targets.flatMap((a) =>
        options.map((b) => ({
          control: a.control || b.control,
          action: a.action || b.action,
          state: a.state || b.state,
        })),
      );
    }
    return targets;
  });
}

function inspectCSS(file, text, report) {
  const targets = new Map();
  function targetsOf(rule) {
    if (!rule || rule.type === "root") return [{}];
    if (rule.type !== "rule") return targetsOf(rule.parent);
    if (!targets.has(rule)) {
      const selectors = selectorParser().astSync(rule.selector);
      targets.set(rule, selectorTargets(selectors.nodes, targetsOf(rule.parent)));
    }
    return targets.get(rule);
  }
  postcss.parse(text.replaceAll("\r\n", "\n"), { from: file }).walkDecls((decl) => {
    const parents = [];
    for (let p = decl.parent; p && p.type !== "root"; p = p.parent)
      parents.unshift(p.type === "rule" ? p.selector : "@" + p.name + " " + p.params);
    const scope = parents.join(" ").replace(/\s+/g, " ");
    const key =
      scope + " / " + decl.prop + ": " + decl.value + (decl.important ? " !important" : "");
    if (hasLiteralColor(decl)) {
      report(decl.source.start.line, key, "Use a semantic token from ui/controls.css.");
    } else if (
      appearance.test(decl.prop) &&
      targetsOf(decl.parent).some((t) => t.action || (t.control && t.state))
    ) {
      report(decl.source.start.line, key, "Move control appearance into the shared component.");
    }
  });
}

export function inspect(file, text) {
  const results = [];
  function report(line, key, remedy) {
    results.push({ line, key: file + " | " + key, remedy });
  }
  if (file.startsWith("web/src/workbench/ui/")) return results;
  if (file.endsWith(".css") && file.startsWith("web/src/workbench/"))
    inspectCSS(file, text, report);
  if (/\.tsx?$/.test(file)) inspectCode(file, text, report);
  return results;
}

// Each existing occurrence can be consumed once. A fixed key cannot mask a
// second occurrence, and obsolete allowances must leave with their callers.
export function violations(findings, baseline) {
  const remaining = [...baseline];
  const errors = [];
  for (const { key, line, remedy } of findings) {
    const i = remaining.indexOf(key);
    if (i === -1)
      errors.push(
        key.split(" | ")[0] + ":" + line + " " + remedy + " (" + key.split(" | ")[1] + ")",
      );
    else remaining.splice(i, 1);
  }
  return errors.concat(remaining.map((key) => "Remove unused UI exception: " + key));
}

export function workbenchFindings() {
  return readdirSync("web/src", { recursive: true })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((file) => /\.(?:tsx?|css)$/.test(file) && !file.startsWith("desktop-bindings/"))
    .flatMap((file) => inspect("web/src/" + file, readFileSync("web/src/" + file, "utf8")));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const baseline = JSON.parse(
    readFileSync(new URL("./ui-exceptions.json", import.meta.url), "utf8"),
  );
  const errors = violations(workbenchFindings(), baseline);
  if (errors.length) {
    console.error(errors.join("\n"));
    console.error("See docs/DESIGN-GUIDELINES.md. New exceptions require explicit review.");
    process.exitCode = 1;
  } else console.log("UI controls checked against " + baseline.length + " existing occurrences.");
}
