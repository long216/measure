import "@testing-library/jest-dom";
import { afterEach, describe, expect, it } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { Toaster, toastPositive } from "@/app/components/toast";
import type { Locale } from "@/app/i18n/locale";
import { LanguageSwitch, Message } from "@/app/i18n/provider";

let mockSegment: string | null;
let mockParams: Record<string, string | string[]>;
jest.mock("next/navigation", () => ({
  useSelectedLayoutSegment: () => mockSegment,
  useParams: () => mockParams,
}));

import NotFound from "@/app/not-found";
import { LocalizedDocument } from "@/app/i18n/document";

afterEach(() => {
  document.cookie = "measure_locale=; Max-Age=0; Path=/";
});

function page(preference: Locale) {
  return (
    <LocalizedDocument preference={preference}>
      <body>
        <Message id="Save" />
        <LanguageSwitch />
        <Toaster />
      </body>
    </LocalizedDocument>
  );
}

describe("Document language", () => {
  it("renders the language of the page in the initial HTML, before hydration", () => {
    for (const [segment, params, preference, expected] of [
      ["docs", { locale: "zh-CN", slug: ["hosting"] }, "en", "zh-CN"],
      ["docs", { locale: "en", slug: ["hosting"] }, "zh-CN", "en"],
      ["docs", { locale: "zh-CN" }, "zh-CN", "zh-CN"],
      ["auth", {}, "zh-CN", "zh-CN"],
      ["auth", {}, "en", "en"],
      ["sandbox", { teamId: "sandbox" }, "zh-CN", "zh-CN"],
      ["team", { teamId: "team" }, "en", "en"],
      ["blog", { slug: "article" }, "zh-CN", "en"],
      [null, {}, "zh-CN", "en"],
    ] as [string | null, Record<string, string | string[]>, Locale, Locale][]) {
      mockSegment = segment;
      mockParams = params;
      const html = renderToString(page(preference));
      expect(html).toContain(`<html lang="${expected}">`);
      expect(html).toContain(expected === "zh-CN" ? "保存" : "Save");
    }
  });

  it("renders the global 404 and its document in the same language", () => {
    mockSegment = "/_not-found";
    mockParams = {};
    for (const preference of ["zh-CN", "en"] as const) {
      const html = renderToString(
        <LocalizedDocument preference={preference}>
          <body>
            <NotFound />
          </body>
        </LocalizedDocument>,
      );
      expect(html).toContain(`<html lang="${preference}">`);
      expect(html).toContain(
        preference === "zh-CN" ? "前往控制台" : "Go to Dashboard",
      );
    }
  });

  it("keeps the document and open toast in sync with the console", async () => {
    mockSegment = "sandbox";
    mockParams = { teamId: "sandbox" };
    render(page("zh-CN"), { container: document });
    act(() => toastPositive("ok"));
    expect(screen.getByRole("region", { name: "通知" })).toBeInTheDocument();
    // The close control is aria-hidden until the viewport expands.

    expect(await screen.findByLabelText("关闭提示")).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("zh-CN");
    fireEvent.click(screen.getByRole("button", { name: "Switch to English" }));
    expect(document.documentElement.lang).toBe("en");
    expect(screen.getByLabelText("Close toast")).toBeInTheDocument();
    document.cookie = "measure_locale=zh-CN; Path=/";
    fireEvent(window, new Event("focus"));
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(screen.getByLabelText("关闭提示")).toBeInTheDocument();
  });
});
