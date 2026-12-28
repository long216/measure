import { Document, type DocumentData } from "flexsearch";
import type { Locale } from "@/app/i18n/locale";
import { docsFor } from "@/app/utils/docs_source";
import { docTerms, exactTitlePage } from "@/app/utils/docs_search";

interface CustomDocument extends DocumentData {
  url: string;
  title: string;
  description: string;
  content: string;
}

const searchServers: Partial<
  Record<Locale, Promise<Document<CustomDocument>>>
> = {};

async function createSearchServer(locale: Locale) {
  const search = new Document<CustomDocument>({
    encode: locale === "zh-CN" ? docTerms : undefined,
    document: {
      id: "url",
      index: ["title", "description", "content"],
      store: true,
    },
  });

  const docs = await chunkedAll(
    docsFor(locale)
      .getPages()
      .map(async (page) => {
        if (!("getText" in page.data)) return null;

        return {
          title: page.data.title,
          description: page.data.description,
          url: page.url,
          content: await page.data.getText("processed"),
        } as CustomDocument;
      }),
  );

  for (const doc of docs) {
    if (doc) search.add(doc);
  }

  return search;
}

async function chunkedAll<O>(promises: Promise<O>[]): Promise<O[]> {
  const SIZE = 50;
  const out: O[] = [];
  for (let i = 0; i < promises.length; i += SIZE) {
    out.push(...(await Promise.all(promises.slice(i, i + SIZE))));
  }
  return out;
}

export async function searchChatDocs(
  locale: Locale,
  query: string,
  limit: number,
) {
  const search = await (searchServers[locale] ??= createSearchServer(locale));
  const results = await search.searchAsync(query, {
    limit,
    merge: true,
    enrich: true,
  });
  if (locale === "en") return results;
  const exact = exactTitlePage(query);
  const doc = exact && search.get(exact.url);
  // FlexSearch limits each field before merging the results.
  if (!doc) return results.slice(0, limit);
  return [
    { id: doc.url, doc, field: ["title"] },
    ...results.filter((result) => result.id !== doc.url),
  ].slice(0, limit);
}
