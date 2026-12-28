// Run from frontend/dashboard. --review also lists unwrapped JSX for human
// review. Only missing/invalid translations and bad argument counts fail CI.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const folder = "app/i18n/zh-CN";
const catalog = new Map();
const errors = [];
const review = process.argv.includes("--review");
let references = 0;

function placeholders(text) {
  return [...text.matchAll(/\{(\d+)\}/g)].map((match) => match[1]).sort();
}

for (const file of readdirSync(folder).filter((name) =>
  name.endsWith(".json"),
)) {
  const filename = path.join(folder, file);
  const content = readFileSync(filename, "utf8");
  const messages = JSON.parse(content);
  if (!messages || Array.isArray(messages) || typeof messages !== "object") {
    errors.push(
      filename +
        ": expected an object mapping English IDs to Chinese translations",
    );
    continue;
  }
  // JSON.parse alone would silently discard duplicate keys in one file.
  const root = ts.parseJsonText(filename, content).statements[0].expression;
  for (const entry of root.properties) {
    const id = entry.name.text;
    const value = messages[id];
    const where = filename + " " + JSON.stringify(id);
    if (catalog.has(id))
      errors.push(
        where + ": duplicate ID, already defined in " + catalog.get(id),
      );
    catalog.set(id, filename);
    if (!id.trim()) errors.push(where + ": empty ID");
    if (typeof value !== "string" || !value.trim()) {
      errors.push(where + ": empty or invalid translation");
      continue;
    }
    const expected = placeholders(id);
    if (expected.join() !== placeholders(value).join())
      errors.push(where + ": placeholders differ");
    // Numbered values start at zero. Repetition and reordering are valid.
    const indices = new Set(expected);
    if (
      Array.from(indices).some(
        (index) =>
          String(Number(index)) !== index || Number(index) >= indices.size,
      )
    ) {
      errors.push(where + ": placeholder indices must start at 0 without gaps");
    }
  }
}
if (catalog.size === 0) errors.push(folder + ": no messages found");

// Keep the optional review focused on visible English in dashboard and login
// routes. Product names, acronyms, examples and units are often intentional.
function reviewText(node) {
  if (ts.isJsxText(node)) return node.text;
  if (
    ts.isJsxAttribute(node) &&
    /^(?:aria-label|alt|title|placeholder|label|description|tooltip)$/.test(
      node.name.text,
    )
  ) {
    const value = node.initializer;
    if (value && ts.isStringLiteral(value)) return value.text;
    if (
      value &&
      ts.isJsxExpression(value) &&
      value.expression &&
      ts.isStringLiteralLike(value.expression)
    )
      return value.expression.text;
  }
}

function checkSource(file) {
  const code = readFileSync(file, "utf8");
  const inspect = review && /^app\/(?:\[teamId\]|auth)\//.test(file);
  if (!inspect && !/\b(?:tr|Message)\b/.test(code)) return;
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  function location(node) {
    const { line } = source.getLineAndCharacterOfPosition(
      node.getStart(source),
    );
    return `${file}:${line + 1}`;
  }

  // Runtime keys (e.g. tr(option.label)) aren't statically decidable.
  function checkId(node, count) {
    if (!node) return;
    if (
      ts.isJsxExpression(node) ||
      ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node)
    )
      return checkId(node.expression, count);
    if (ts.isConditionalExpression(node)) {
      checkId(node.whenTrue, count);
      checkId(node.whenFalse, count);
      return;
    }
    if (!ts.isStringLiteralLike(node)) return;
    const id = node.text;
    references++;
    const expected = new Set(placeholders(id)).size;
    if (!catalog.has(id))
      errors.push(
        location(node) + ": missing translation " + JSON.stringify(id),
      );
    if (count !== undefined && count !== expected)
      errors.push(
        `${location(node)}: expected ${expected} values, got ${count} for ${JSON.stringify(id)}`,
      );
  }

  function visit(node) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (
        (ts.isIdentifier(callee) && callee.text === "tr") ||
        (ts.isPropertyAccessExpression(callee) && callee.name.text === "tr")
      ) {
        const [id, ...values] = node.arguments;
        checkId(
          id,
          values.some(ts.isSpreadElement) ? undefined : values.length,
        );
      }
    }
    if (
      (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
      node.tagName.getText(source) === "Message"
    ) {
      const id = node.attributes.properties.find(
        (prop) => ts.isJsxAttribute(prop) && prop.name.text === "id",
      );
      checkId(id?.initializer, 0);
    }
    if (inspect) {
      const text = reviewText(node)?.replace(/\s+/g, " ").trim();
      if (
        text &&
        /[a-z]{2}/.test(text) &&
        !/^(?:Measure|Google|GitHub|Slack|Apple|Android|Flutter|React Native|Kotlin Multiplatform|iOS|Web|Perfetto|ms|sec|px)$/.test(
          text,
        )
      )
        console.warn(location(node) + ": review JSX " + JSON.stringify(text));
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

for (const name of readdirSync("app", { recursive: true })) {
  if (/\.[jt]sx?$/.test(name))
    checkSource("app/" + name.split(path.sep).join("/"));
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(
    `Verified ${catalog.size} UI messages and ${references} static references.`,
  );
}
