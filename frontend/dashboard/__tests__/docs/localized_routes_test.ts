/** @jest-environment node */
import { describe, expect, it } from "@jest/globals";
import { NextRequest } from "next/server";
import { docsParams, docsRoute } from "@/app/utils/docs_source";
import { GET as markdown } from "@/app/llms.docs/[locale]/[[...slug]]/route";
import { docTerms } from "@/app/utils/docs_search";
import { searchChatDocs } from "@/app/docs/chat/search";
import { GET as search } from "@/app/docs/search/route";

// Jest cannot compile the MDX macro or load the loader's import.meta.env.
// Supply their boundaries, exercising the actual overlay and search index.
jest.mock("fumadocs-core/source", () => ({
  loader({ source }: { source: { files: { path: string }[] } }) {
    const pages = source.files.map((file) => {
      const slug = file.path.replace(/(?:^|\/)index\.mdx$|\.mdx$/, "");
      return {
        ...file,
        slugs: slug ? slug.split("/") : [],
        url: slug ? "/docs/" + slug : "/docs",
      };
    });
    return {
      generateParams: () => pages.map(({ slugs }) => ({ slug: slugs })),
      getPage: (slug: string[]) =>
        pages.find(({ slugs }) => slugs.join("/") === slug.join("/")),
      getPages: () => pages,
      getPageTree: () => ({ children: [] }),
    };
  },
}));
jest.mock("fumadocs-mdx/macro", () => ({
  defineDocs({ dir }: { dir: string }) {
    const page = (path: string, title: string, content = title) => ({
      path,
      type: "page",
      data: {
        title,
        structuredData: { headings: [], contents: [{ content }] },
        getText: async () => content,
      },
    });
    return {
      toFumadocsSource: () => ({
        files:
          dir === "content/docs"
            ? [
                page("index.mdx", "Crashes and ANRs"),
                page(
                  "new.mdx",
                  "New page",
                  "Kotlin Multiplatform supports Android and iOS",
                ),
                page(
                  "getting-started/kotlin.mdx",
                  "Kotlin Multiplatform",
                  "Android 初始化指南",
                ),
                page("getting-started/android.mdx", "Android"),
                page("api/sdk/events.mdx", "Send events"),
              ]
            : [page("index.mdx", "崩溃与 ANR 分析")],
      }),
    };
  },
}));
jest.mock("@/app/utils/openapi_source", () => ({
  openapi: { loaderPlugin: () => ({ name: "openapi" }) },
}));

describe("localized documentation", () => {
  it("prerenders both locale variants for the same public URL", () => {
    expect(docsParams()).toHaveLength(10);
    expect(docsParams()).toEqual(
      expect.arrayContaining([
        { locale: "en", slug: [] },
        { locale: "zh-CN", slug: [] },
        { locale: "en", slug: ["new"] },
        { locale: "zh-CN", slug: ["new"] },
      ]),
    );
    for (const locale of ["en", "zh-CN"]) {
      expect(docsRoute({ locale, slug: ["new"] }).page?.url).toBe("/docs/new");
    }
  });

  it("marks only untranslated handwritten pages as fallbacks", () => {
    expect(docsRoute({ locale: "zh-CN", slug: ["new"] }).fallback).toBe(true);
    expect(
      docsRoute({ locale: "zh-CN", slug: ["api", "sdk", "events"] }).fallback,
    ).toBe(false);
    expect(docsRoute({ locale: "en", slug: ["new"] }).fallback).toBe(false);
    expect(
      docsRoute({ locale: "zh-CN", slug: ["missing"] }).page,
    ).toBeUndefined();
  });

  it.each([
    ["zh-CN", "崩溃与 ANR 分析"],
    ["en", "Crashes and ANRs"],
  ])(
    "returns the %s Markdown with a private cache policy",
    async (locale, title) => {
      const response = await markdown(
        new Request("https://measure.sh/docs.md"),
        { params: Promise.resolve({ locale }) },
      );
      expect(response.headers.get("vary")).toContain("Cookie");
      expect(response.headers.get("cache-control")).toContain("private");
      expect(await response.text()).toContain("# " + title);
    },
  );

  it("uses the English search index when the cookie selects English", async () => {
    const response = await search(
      new NextRequest("https://measure.sh/docs/search?query=Crashes", {
        headers: { cookie: "measure_locale=en" },
      }),
    );
    expect(await response.json()).toContainEqual(
      expect.objectContaining({ content: "Crashes and ANRs", url: "/docs" }),
    );
    expect(response.headers.get("cache-control")).toContain("private");
  });

  it.each(["崩溃", "ANR"])(
    "searches Chinese text and acronyms (%s) by default",
    async (q) => {
      const response = await search(
        new NextRequest("https://measure.sh/docs/search?query=" + q),
      );
      expect(await response.json()).toContainEqual(
        expect.objectContaining({ content: "崩溃与 ANR 分析", url: "/docs" }),
      );
    },
  );
});

describe("mixed Chinese and English search", () => {
  async function find(query: string, limit = 60) {
    const params = new URLSearchParams({ query, limit: String(limit) });
    const response = await search(
      new NextRequest("https://measure.sh/docs/search?" + params),
    );
    return response.json();
  }

  it("keeps words, SDK identifiers and acronyms intact", () => {
    expect(docTerms("崩溃 ANR Kotlin Multiplatform app_hang")).toEqual([
      "崩溃",
      "anr",
      "kotlin",
      "multiplatform",
      "app_hang",
    ]);
  });

  it.each([
    ["Kotlin Multiplatform", "/docs/getting-started/kotlin"],
    ["  kotlin   MULTIPLATFORM  ", "/docs/getting-started/kotlin"],
    ["Android", "/docs/getting-started/android"],
  ])(
    "puts the whole title ahead of paragraph hits even with limit=1 (%s)",
    async (query, url) => {
      expect(await find(query, 1)).toEqual([
        expect.objectContaining({ type: "page", url }),
      ]);
      expect(await searchChatDocs("zh-CN", query, 1)).toEqual([
        expect.objectContaining({ doc: expect.objectContaining({ url }) }),
      ]);
    },
  );

  it("keeps snippets under their page without duplicating the promoted result", async () => {
    const pages = (await find("Kotlin Multiplatform")).filter(
      (result: { type: string }) => result.type === "page",
    );
    expect(pages.map((page: { url: string }) => page.url)).toEqual([
      "/docs/getting-started/kotlin",
      "/docs/new",
    ]);
    expect(await find("Android 初始化")).toContainEqual(
      expect.objectContaining({
        type: "page",
        url: "/docs/getting-started/kotlin",
      }),
    );
  });

  it("doesn't match scattered letters in either search surface", async () => {
    for (const query of ["ktoiln", "zzzxywwqq"]) {
      expect(await find(query)).toEqual([]);
      expect(await searchChatDocs("zh-CN", query, 10)).toEqual([]);
    }
  });
});
