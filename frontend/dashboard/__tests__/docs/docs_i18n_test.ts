/** @jest-environment node */
import { describe, expect, it } from "@jest/globals";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Run the same ESM Fumadocs plugins as the site, outside Jest's CJS transforms.
const script = resolve("scripts/check_docs_i18n.mjs");
function run(cwd: string, ...flags: string[]) {
  const result = spawnSync(process.execPath, [script, ...flags], {
    cwd,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  return result;
}

describe("Simplified Chinese documentation", () => {
  it("keeps translated pages, anchors, links, examples and navigation in sync", () => {
    const { status, stderr } = run(process.cwd());
    expect(stderr).toBe("");
    expect(status).toBe(0);
  }, 30000);

  it("adds stable IDs once and reports regressions without changing the reviewed versions", () => {
    const dir = mkdtempSync(join(tmpdir(), "measure-docs-"));
    const write = (file: string, text: string) =>
      writeFileSync(join(dir, file), text);
    const read = (file: string) => readFileSync(join(dir, file), "utf8");
    const source = "content/docs/index.mdx";
    const translation = "content/docs-zh/index.mdx";
    const manifest = "scripts/docs_zh_sources.json";
    const example = "\n\n```sh\n# shell comment\necho 42\n```\n";
    const en =
      "---\ntitle: Test\n---\n## Code\n\n## Code\n\n[Try](#code-1) `identifier`" +
      example;
    const zh =
      "---\ntitle: 测试\n---\n## 代码\n\n## 代码\n\n[试用](#code-1) `identifier`" +
      example;

    try {
      for (const folder of [
        "scripts",
        "content/docs/api/sdk",
        "content/docs-zh",
      ]) {
        mkdirSync(join(dir, folder), { recursive: true });
      }
      write(source, en);
      write(translation, zh);
      write("content/docs/api/sdk/endpoint.mdx", "Generated English reference");
      for (const folder of ["docs", "docs-zh"]) {
        write("content/" + folder + "/meta.json", '{"pages":["index"]}');
      }

      const initial = run(dir, "--add-anchors", "--accept");
      expect(initial.stderr).toBe("");
      expect(initial.status).toBe(0);
      const anchored = read(translation);
      expect(anchored).toContain("## 代码 [#code]\n\n## 代码 [#code-1]");
      expect(anchored).toContain(example);
      expect(run(dir, "--add-anchors").status).toBe(0);
      expect(read(translation)).toBe(anchored);
      const before = read(manifest);

      write(source, en + "\nNew English section.\n");
      write("content/docs/new.mdx", en);
      write("content/docs-zh/meta.json", '{"pages":[]}');
      write(
        translation,
        anchored
          .replace("[#code-1]", "[#wrong]")
          .replace("42", "24")
          .replace("identifier", "changed")
          .replace("(#code-1)", "(/docs/missing#code-1)"),
      );
      const result = run(dir);
      expect(result.status).toBe(1);
      for (const message of [
        "index.mdx: English source changed",
        "new.mdx: missing translation",
        "meta.json: navigation differs",
        "index.mdx: expected heading #code-1",
        "index.mdx: code blocks differ",
        "index.mdx: inline code differs",
        "index.mdx: broken link /docs/missing#code-1",
      ]) {
        expect(result.stderr).toContain(message);
      }
      expect(read(manifest)).toBe(before);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);
});
