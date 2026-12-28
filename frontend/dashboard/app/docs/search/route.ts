import { localeCookie, parseLocale } from "@/app/i18n/locale";
import { source } from "@/app/utils/docs_source";
import { searchChineseDocs } from "@/app/utils/docs_search";
import { createFromSource } from "fumadocs-core/search/server";
import type { NextRequest } from "next/server";

// Keep separate lazy indexes for each language. The docs provider adds the
// locale to its client-side search cache key; API callers can use a cookie.
const english = createFromSource(source, { language: "english" });

export async function GET(request: NextRequest) {
  const locale = parseLocale(
    request.nextUrl.searchParams.get("locale") ??
      request.cookies.get(localeCookie)?.value,
  );
  const response =
    locale === "en"
      ? await english.GET(request)
      : Response.json(await searchChineseDocs(request.nextUrl.searchParams));
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.append("Vary", "Cookie");
  return response;
}
