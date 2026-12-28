import type { SortedResult } from "fumadocs-core/search";
import { flexsearchFromSource } from "fumadocs-core/search/flexsearch";
import { zhSource } from "./docs_source";

// Use the same word boundaries for the search dialog and the chat tool.
// Splitting every character would let unrelated words match SDK names.
const words = new Intl.Segmenter("zh-CN", { granularity: "word" });

function normalize(text: string) {
  return text.normalize("NFKC").trim().toLowerCase();
}

export function docTerms(text: string) {
  const terms: string[] = [];
  for (const word of words.segment(normalize(text))) {
    if (word.isWordLike) terms.push(word.segment);
  }
  return terms;
}

const chinese = flexsearchFromSource(zhSource, {
  document: { encode: docTerms, tokenize: "forward" },
});

// Search limits apply to individual paragraphs. A frequently mentioned page
// can fall outside that window even when the reader entered its whole title.
export function exactTitlePage(query: string) {
  const title = normalize(query).replace(/\s+/gu, " ");
  return zhSource
    .getPages()
    .find((page) => normalize(page.data.title) === title);
}

export async function searchChineseDocs(params: URLSearchParams) {
  const query = params.get("query")?.trim();
  if (!query) return [];
  const tag = params.get("tag")?.split(",");
  const requested = Number(params.get("limit"));
  const limit = Number.isInteger(requested) && requested > 0 ? requested : 60;
  const hits = await chinese.search(query, { limit, tag });
  const exact = !tag && exactTitlePage(query);
  if (!exact) return hits;

  // Keep the matching page's heading and snippet records next to it.
  const first: SortedResult[] = [];
  const rest: SortedResult[] = [];
  for (const hit of hits) {
    (hit.url.split("#")[0] === exact.url ? first : rest).push(hit);
  }
  if (first.length === 0) {
    first.push({
      type: "page",
      id: exact.url,
      url: exact.url,
      content: exact.data.title,
    });
  }
  return [...first, ...rest].slice(0, limit);
}
