// Run from frontend/dashboard. --add-anchors fills in missing heading IDs.
// After reviewing translations, --accept records the English revisions.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { remarkGfm } from "fumadocs-core/mdx-plugins/remark-gfm";
import { remarkHeading } from "fumadocs-core/mdx-plugins/remark-heading";
import { remark } from "remark";
import remarkMdx from "remark-mdx";
import { visit } from "unist-util-visit";
import { parse } from "yaml";
import { docsRouteFromFile } from "./generate_sitemap.js";

const en = "content/docs";
const zh = "content/docs-zh";
const manifest = "scripts/docs_zh_sources.json";
const addAnchors = process.argv.includes("--add-anchors");
const accept = process.argv.includes("--accept");
const failures = [];
const revisions = {};
const previous = existsSync(manifest)
  ? JSON.parse(readFileSync(manifest, "utf8"))
  : {};
const generated = /^api\/(dashboard|sdk)\//;
const files = (dir) =>
  readdirSync(dir, { recursive: true })
    .map((name) => name.split(path.sep).join("/"))
    .filter(
      (name) =>
        /(?:\.mdx$|(?:^|\/)meta\.json$)/.test(name) && !generated.test(name),
    )
    .sort();
const read = (dir, file) =>
  readFileSync(path.join(dir, file), "utf8").replaceAll("\r\n", "\n");

// Use Fumadocs' slugger so duplicate headings, inline code, punctuation
// and explicit [#id] markers behave exactly as they do on the site.
const processor = remark().use(remarkMdx).use(remarkGfm).use(remarkHeading);
function page(content) {
  const header = /^---\n([\s\S]*?)\n---\n/.exec(content);
  if (!header) throw new Error("missing frontmatter");
  const metadata = parse(header[1]);
  const body = content.slice(header[0].length);
  const tree = processor.runSync(processor.parse(body), body);
  const headings = [];
  const code = [];
  const links = [];
  const inline = [];
  visit(tree, (node) => {
    if (node.type === "heading") {
      headings.push({
        depth: node.depth,
        id: node.data.hProperties.id,
        offset: header[0].length + node.position.end.offset,
      });
    }
    if (node.type === "code") {
      code.push(
        body.slice(node.position.start.offset, node.position.end.offset),
      );
    }
    if (node.type === "inlineCode") inline.push(node.value);
    if (node.url) links.push(node.url);
    for (const attr of node.attributes ?? []) {
      if (["href", "src"].includes(attr.name) && typeof attr.value === "string")
        links.push(attr.value);
    }
  });
  return {
    metadata,
    body,
    headings,
    code,
    inline: inline.sort(),
    links: links.sort(),
  };
}

function fillAnchors(file, original, translated, content) {
  if (
    !isDeepStrictEqual(
      original.headings.map((h) => h.depth),
      translated.headings.map((h) => h.depth),
    )
  ) {
    throw new Error(
      "heading count or level differs; align the headings before adding IDs",
    );
  }
  let updated = content;
  for (let i = translated.headings.length - 1; i >= 0; i--) {
    const { offset } = translated.headings[i];
    const before = content.slice(0, offset).trimEnd();
    if (/\[#[^\]\n]+\]$/.test(before)) continue;
    updated =
      before + " [#" + original.headings[i].id + "]" + updated.slice(offset);
  }
  if (updated !== content) {
    const checked = page(updated);
    writeFileSync(path.join(zh, file), updated);
    return checked;
  }
  return translated;
}

const routes = new Map();
function comparePage(file, source, content) {
  const original = page(source);
  let translated = page(content);
  if (addAnchors) translated = fillAnchors(file, original, translated, content);
  for (const key of ["title", "description", "seoTitle"]) {
    if (!original.metadata[key]) continue;
    if (!translated.metadata[key]?.trim())
      failures.push(file + ": missing " + key);
    else if (
      key !== "title" &&
      !/\p{Script=Han}/u.test(translated.metadata[key])
    )
      failures.push(file + ": untranslated " + key);
  }
  if (!/\p{Script=Han}/u.test(translated.body))
    failures.push(file + ": missing Chinese body");
  if (!isDeepStrictEqual(original.code, translated.code))
    failures.push(file + ": code blocks differ");
  if (!isDeepStrictEqual(original.inline, translated.inline))
    failures.push(file + ": inline code differs");
  if (!isDeepStrictEqual(original.links, translated.links))
    failures.push(file + ": link or image targets differ");
  const ids = new Set();
  original.headings.forEach(({ id, depth }, i) => {
    const heading = translated.headings[i];
    if (heading?.id !== id || heading.depth !== depth)
      failures.push(file + ": expected heading #" + id);
    if (heading) ids.add(heading.id);
  });
  if (ids.size !== translated.headings.length)
    failures.push(file + ": extra or duplicate headings");
  const route = docsRouteFromFile(zh, path.join(zh, file));
  routes.set(route, { file, ids, links: translated.links });
}

// Compare navigation to the English tree (checked by docs_nav_coverage_test).
// Localized labels and separators may differ; page paths must not.
function navigation(content) {
  return JSON.parse(content).pages?.filter((item) => !item.startsWith("---"));
}

const sources = files(en);
const unmatched = new Set(files(zh));
if (!accept) {
  for (const name of Object.keys(previous)) {
    if (!sources.includes(name))
      failures.push(name + ": English source removed; review translation");
  }
}
for (const file of sources) {
  if (!unmatched.delete(file)) {
    failures.push(file + ": missing translation");
    continue;
  }
  const source = read(en, file);
  const content = read(zh, file);
  revisions[file] = createHash("sha256").update(source).digest("hex");
  if (!accept && previous[file] !== revisions[file])
    failures.push(file + ": English source changed; review translation");
  try {
    if (file.endsWith(".mdx")) comparePage(file, source, content);
    else if (!isDeepStrictEqual(navigation(source), navigation(content)))
      failures.push(file + ": navigation differs");
  } catch (error) {
    failures.push(file + ": " + error.message);
  }
}
for (const file of unmatched)
  failures.push(file + ": translation without English source");

for (const [route, { file, links }] of routes) {
  for (const link of links) {
    if (!/^(?:#|\/docs(?:\/|$))/.test(link) || link.startsWith("/docs/assets/"))
      continue;
    const [target, id] = link.split("#");
    const slug = target ? target.split("?")[0].replace(/\/$/, "") : route;
    if (generated.test(slug.slice("/docs/".length))) continue;
    const page = routes.get(slug);
    if (!page || (id && !page.ids.has(id)))
      failures.push(file + ": broken link " + link);
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  if (accept)
    writeFileSync(manifest, JSON.stringify(revisions, null, 2) + "\n");
  console.log(
    "Verified " +
      routes.size +
      " translated docs and " +
      (sources.length - routes.size) +
      " navigation files.",
  );
}
