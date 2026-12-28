/**
 * Pins the improve-docs call to action: the issue link must name the docs
 * issue template (a bare ?title= link loses the title on the template
 * chooser) and prefill the title with the page path, and a click emits
 * the docs_action_click event shared with the other docs actions.
 */
import { beforeEach, describe, expect, it } from "@jest/globals";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { renderToString } from "react-dom/server";

jest.mock("@/app/utils/analytics/track", () => ({
  track: jest.fn(),
}));

jest.mock("next/navigation", () => ({
  __esModule: true,
  usePathname: jest.fn(),
}));

import { track } from "@/app/utils/analytics/track";
import { ImproveDocsCta } from "@/app/docs/components/improve_docs_cta";
import DocsTracking, {
  deriveDocSection,
} from "@/app/docs/components/docs_tracking";
import { publicDocsPathname } from "@/app/docs/public_pathname";
import { LocaleProvider } from "@/app/i18n/provider";

describe("ImproveDocsCta", () => {
  beforeEach(() => {
    jest.mocked(usePathname).mockReturnValue("/docs/hosting/slack");
  });

  it("links to a new issue with the docs template and page title", () => {
    render(<ImproveDocsCta />);

    const link = screen.getByRole("link", { name: /open an issue/i });
    const url = new URL(link.getAttribute("href")!);

    expect(url.origin + url.pathname).toBe(
      "https://github.com/measure-sh/measure/issues/new",
    );
    expect(url.searchParams.get("template")).toBe("docs_improvement.md");
    expect(url.searchParams.get("title")).toBe(
      "Improve doc: /docs/hosting/slack",
    );
    expect(url.searchParams.get("body")).toBe(
      "**Page**\n\nhttps://measure.sh/docs/hosting/slack\n\n**What could be better?**\n",
    );
    expect(url.searchParams.get("labels")).toBe("docs");
  });

  it.each(["zh-CN", "en"] as const)(
    "renders the same public issue link at prerender and on navigation in %s",
    (locale) => {
      document.cookie = `measure_locale=${locale}; path=/`;
      const cta = (
        <LocaleProvider initialLocale={locale} docs>
          <ImproveDocsCta />
        </LocaleProvider>
      );
      jest.mocked(usePathname).mockReturnValue(`/docs/${locale}/hosting/slack`);
      const prerendered = document.createElement("div");
      prerendered.innerHTML = renderToString(cta);
      const href = prerendered.querySelector("a")!.href;
      const params = new URL(href).searchParams;
      expect(params.get("title")).toBe(
        locale === "zh-CN"
          ? "改进文档：/docs/hosting/slack"
          : "Improve doc: /docs/hosting/slack",
      );
      expect(params.get("body")).toContain(
        "https://measure.sh/docs/hosting/slack",
      );

      jest.mocked(usePathname).mockReturnValue("/docs/hosting/slack");
      render(cta);
      expect(screen.getByRole("link").getAttribute("href")).toBe(href);
      document.cookie = "measure_locale=; Max-Age=0; path=/";
    },
  );

  it("tracks the click as a docs action", () => {
    jest.mocked(usePathname).mockReturnValue("/docs/zh-CN/hosting/slack");
    render(<ImproveDocsCta />);

    fireEvent.click(screen.getByRole("link", { name: /open an issue/i }));

    expect(track).toHaveBeenCalledWith("docs_action_click", {
      action: "open_issue",
      doc_section: "hosting",
    });
  });
});

describe("public documentation paths", () => {
  it.each([
    ["/docs/zh-CN", "/docs", "index"],
    ["/docs/en/", "/docs", "index"],
    ["/docs/en/hosting/slack/", "/docs/hosting/slack", "hosting"],
    ["/docs/entry", "/docs/entry", "entry"],
    ["/docs/hosting/en", "/docs/hosting/en", "hosting"],
  ])(
    "maps %s to the public page and section",
    (internal, publicPath, section) => {
      expect(publicDocsPathname(internal)).toBe(publicPath);
      expect(deriveDocSection(internal)).toBe(section);
    },
  );

  it("tracks a document once when its internal path becomes public", () => {
    jest.mocked(usePathname).mockReturnValue("/docs/en/hosting/slack");
    const { rerender } = render(<DocsTracking />);
    jest.mocked(usePathname).mockReturnValue("/docs/hosting/slack");
    rerender(<DocsTracking />);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("docs_viewed", {
      doc_section: "hosting",
    });
  });
});
