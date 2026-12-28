/** @jest-environment node */
import { describe, expect, it } from "@jest/globals";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const script = resolve("scripts/check_ui_i18n.mjs");
function run(cwd: string, ...flags: string[]) {
  const result = spawnSync(process.execPath, [script, ...flags], {
    cwd,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  return result;
}

describe("Chinese UI catalog", () => {
  it("covers static UI references with matching placeholder counts", () => {
    const { status, stderr } = run(process.cwd());
    if (status !== 0) throw new Error(stderr);
    expect(status).toBe(0);
  }, 30000);

  it("checks future catalogs and source files without flagging dynamic labels or reordered values", () => {
    const dir = mkdtempSync(join(tmpdir(), "measure-ui-"));
    const catalog = join(dir, "app/i18n/zh-CN");
    const page = join(dir, "app/[teamId]/new");
    try {
      for (const path of [catalog, page]) mkdirSync(path, { recursive: true });
      writeFileSync(
        join(catalog, "future.json"),
        JSON.stringify({
          Save: "保存",
          "{0} of {1}": "共 {1} 个，已选择 {0} 个",
          "Repeat {0} {0}": "重复 {0} {0}",
        }),
      );
      writeFileSync(
        join(page, "page.tsx"),
        `
        tr("{0} of {1}", used, total);
        tr("Repeat {0} {0}", label);
        tr(key);
        tr("{0} of {1}", ...values);
        <Message id={"Save"} />;
        <Message id={row.name} />;
        <div>Android</div>;
        <div>ANR</div>;
        <div>Check this copy</div>;
        <button aria-label="New action"/>;
      `,
      );
      const valid = run(dir, "--review");
      expect(valid.status).toBe(0);
      expect(valid.stderr).toContain("Check this copy");
      expect(valid.stderr).toContain("New action");
      expect(valid.stderr).not.toMatch(/Android|ANR/);

      writeFileSync(
        join(catalog, "invalid.json"),
        JSON.stringify({
          Save: "存储",
          Delete: "  ",
          "Broken {0}": "缺失 {1}",
          "Twice {0} {0}": "一次 {0}",
          "Gap {0} {2}": "间隔 {0} {2}",
        }),
      );
      writeFileSync(
        join(page, "banner.tsx"),
        `
        tr("New label");
        tr(ok ? "Save" : "Try again");
        tr("{0} of {1}", used);
        tr("Save", extra);
        <Message id={"New button"} />;
        <Message id="Another button" />;
        <Message id={"{0} of {1}"} />;
      `,
      );
      const invalid = run(dir);
      expect(invalid.status).toBe(1);
      for (const problem of [
        "duplicate ID",
        "empty or invalid translation",
        '"Broken {0}": placeholders differ',
        '"Twice {0} {0}": placeholders differ',
        "placeholder indices",
        "New label",
        "Try again",
        "New button",
        "Another button",
        "expected 2 values, got 1",
        "expected 0 values, got 1",
        "expected 2 values, got 0",
      ])
        expect(invalid.stderr).toContain(problem);
      expect(invalid.stderr).not.toContain("review JSX");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);
});
