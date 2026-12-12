import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import { pathToFileURL } from "node:url";
import postcss from "postcss";
import ts from "typescript";

const primitives = new Map([
  ["Button", "Use ActionButton, AddActionButton or TooltipButton."],
  ["DialogSurface", "Use WorkbenchDialog."],
  ["DisclosureSurface", "Use Disclosure."],
]);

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
      if (primitives.has(name)) locals.set(spec.name.text, name);
    }
  }
  function visit(node, owner) {
    if (ts.isFunctionDeclaration(node) && node.name) owner = node.name.text;
    if (
      ts.isIdentifier(node) &&
      locals.has(node.text) &&
      !ts.isImportSpecifier(node.parent) &&
      !ts.isJsxClosingElement(node.parent)
    ) {
      const name = locals.get(node.text);
      report(
        tree.getLineAndCharacterOfPosition(node.getStart()).line + 1,
        owner + " / " + name,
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
          ts.isStringLiteral(attr.initializer) &&
          attr.initializer.text === "button"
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
const control =
  /\.ui-(?:action|field|dialog|check|segmented-choice|disclosure)\b|\.tooltip-control\b|(?:^|[\s>(,+~])(?:button|input|select|textarea)\b/i;
const state =
  /:(?:hover|active|focus(?:-visible|-within)?|disabled|enabled)\b|\[aria-(?:pressed|disabled|selected|expanded)/i;
const appearance =
  /^(?:background|color|opacity|outline|box-shadow|border|font|padding|text-shadow|appearance)(?:-|$)/i;

function inspectCSS(file, text, report) {
  postcss.parse(text, { from: file }).walkDecls((decl) => {
    const parents = [];
    for (let p = decl.parent; p && p.type !== "root"; p = p.parent)
      parents.unshift(p.type === "rule" ? p.selector : "@" + p.name + " " + p.params);
    const scope = parents.join(" ").replace(/\s+/g, " ");
    const key =
      scope + " / " + decl.prop + ": " + decl.value + (decl.important ? " !important" : "");
    if (literal.test(decl.value.replace(/url\([^)]*\)/gi, ""))) {
      report(decl.source.start.line, key, "Use a semantic token from ui/controls.css.");
    } else if (
      control.test(scope) &&
      (state.test(scope) || scope.includes(".ui-action")) &&
      appearance.test(decl.prop)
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
