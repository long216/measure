import { parseLocale, type Locale } from "@/app/i18n/locale";
import { openapi } from "@/app/utils/openapi_source";
import { loader } from "fumadocs-core/source";
import { pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";
import { z } from "zod";

// Both collections use relative paths and the same schema so the English
// originals and generated OpenAPI pages can be used as fallbacks.
const schema = pageSchema.extend({ seoTitle: z.string().optional() });
// The MDX macro reads both options objects statically to expand its globs.
const docs = defineDocs({
  dir: "content/docs",
  docs: { async: false, schema },
});
const zhDocs = defineDocs({
  dir: "content/docs-zh",
  docs: { async: false, schema },
});

const originals = docs.toFumadocsSource();
const translations = new Map(
  zhDocs.toFumadocsSource().files.map((file) => [file.path, file]),
);

function loadDocs(files: typeof originals.files) {
  return loader({
    baseUrl: "/docs",
    source: { files },
    plugins: [openapi.loaderPlugin()],
  });
}

// Keep the original source for llms.txt and other English-only consumers.
// New upstream pages are accessible in Chinese mode even before translation.
export const source = loadDocs(originals.files);
export const zhSource = loadDocs(
  originals.files.map((file) => translations.get(file.path) ?? file),
);

export function docsFor(locale: Locale) {
  return locale === "en" ? source : zhSource;
}

// The proxy adds the locale to the static path internally. Links, metadata,
// page tree entries and search result URLs always use the public /docs path.
export function docsParams() {
  return source
    .generateParams()
    .flatMap(({ slug }) => ["zh-CN", "en"].map((locale) => ({ locale, slug })));
}

export type DocsRouteParams = { locale: string; slug?: string[] };

export function docsRoute({ locale: prefix, slug = [] }: DocsRouteParams) {
  const locale = parseLocale(prefix);
  const docs = docsFor(locale);
  const page = docs.getPage(slug);
  const fallback =
    locale === "zh-CN" &&
    page !== undefined &&
    !translations.has(page.path) &&
    !/^api\/(dashboard|sdk)\//.test(page.path);
  return { locale, docs, page, fallback };
}
