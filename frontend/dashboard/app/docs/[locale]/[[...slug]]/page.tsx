import JsonLd from "@/app/components/json_ld";
import { openapi } from "@/app/utils/openapi_source";
import {
  docsParams,
  docsRoute,
  type DocsRouteParams,
} from "@/app/utils/docs_source";
import { breadcrumbJsonLd, techArticleJsonLd } from "@/app/utils/json_ld";
import { pageMetadata } from "@/app/utils/metadata";
import { getBreadcrumbItems } from "fumadocs-core/breadcrumb";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
} from "fumadocs-ui/layouts/docs/page";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { OpenAPIPageProps_Preloaded } from "fumadocs-openapi/ui";
import { ImproveDocsCta } from "../../components/improve_docs_cta";
import { OpenAPIPage } from "../../components/openapi_page";
import { LLMCopyButton, ViewOptions } from "../../components/page_actions";
import { getMDXComponents } from "../../mdx_components";

interface PageParams {
  params: Promise<DocsRouteParams>;
}

type DocRoute = ReturnType<typeof docsRoute>;
type DocPage = NonNullable<DocRoute["page"]>;

const GITHUB_BLOB =
  "https://github.com/measure-sh/measure/blob/main/frontend/dashboard";

/**
 * GitHub source link for a docs page. API reference pages are generated
 * from the OpenAPI specs at build time and aren't in the repo, so they
 * link to the spec they were generated from instead.
 */
function githubSourceUrl(page: DocPage) {
  if (page.slugs[0] === "api" && page.slugs.length > 1) {
    const spec = page.slugs[1] === "sdk" ? "sdk" : "dashboard";
    return `${GITHUB_BLOB}/content/openapi/${spec}.yaml`;
  }
  return `${GITHUB_BLOB}/content/docs/${page.path}`;
}

/**
 * TechArticle plus, for pages below the docs root, a BreadcrumbList built
 * from the page tree.
 */
function docsJsonLd(page: DocPage, { docs, locale }: DocRoute) {
  const nodes: Record<string, unknown>[] = [
    techArticleJsonLd({
      headline: page.data.seoTitle ?? page.data.title,
      description: page.data.description,
      path: page.url,
    }),
  ];

  if (page.slugs.length > 0) {
    nodes.push(
      breadcrumbJsonLd([
        { name: locale === "en" ? "Docs" : "文档", url: "/docs" },
        ...getBreadcrumbItems(page.url, docs.pageTree, {
          includePage: true,
        }),
      ]),
    );
  }

  return { "@graph": nodes };
}

// OpenAPIPage renders an already-parsed spec, and a static MDX file
// cannot carry one, so the page renderer parses the spec server-side and
// passes it in a prop named `preloaded`. Every other prop (the spec path,
// operation ids and display options) comes from the generated MDX of the
// API reference page. The wrapper below receives the MDX props and adds
// `preloaded`, so its parameter is typed as OpenAPIPage's props with
// `preloaded` removed, because `preloaded` is the one prop the MDX
// cannot pass.
type OpenAPIPageMdxProps = Omit<OpenAPIPageProps_Preloaded, "preloaded">;

export default async function Page(props: PageParams) {
  const route = docsRoute(await props.params);
  const { page, locale, fallback } = route;
  if (!page) {
    notFound();
  }

  const MDX = page.data.body;
  const markdownUrl = `${page.url}.md?locale=${locale}`;

  return (
    <DocsPage toc={page.data.toc} full={page.data.full}>
      <JsonLd data={docsJsonLd(page, route)} />
      {fallback && (
        <p role="status">这篇文档的中文译文尚未发布，暂时显示英文原文。</p>
      )}
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription className="mb-2">
        {page.data.description}
      </DocsDescription>
      <div className="flex flex-row flex-wrap items-center gap-2 border-b pb-6">
        <LLMCopyButton markdownUrl={markdownUrl} />
        <ViewOptions
          markdownUrl={markdownUrl}
          githubUrl={githubSourceUrl(page)}
        />
      </div>
      <DocsBody>
        <MDX
          components={getMDXComponents({
            OpenAPIPage: async (props: OpenAPIPageMdxProps) => (
              <OpenAPIPage
                {...props}
                {...await openapi.preloadOpenAPIPage(page)}
              />
            ),
          })}
        />
      </DocsBody>
      <ImproveDocsCta />
    </DocsPage>
  );
}

// The page list is fixed at build time. With dynamicParams off, an unknown
// path returns 404 without rendering or caching.
export const dynamicParams = false;

export async function generateStaticParams() {
  return docsParams();
}

export async function generateMetadata(props: PageParams): Promise<Metadata> {
  const { page, locale } = docsRoute(await props.params);
  if (!page) {
    notFound();
  }

  // seoTitle carries the longer search-facing title; the plain title is the
  // visible page heading and sidebar label.
  const title = page.data.seoTitle ?? page.data.title;

  const metadata = pageMetadata(
    { title, description: page.data.description, path: page.url },
    { addMeasureSuffixToTitle: false },
  );
  if (locale === "zh-CN" && metadata.openGraph)
    metadata.openGraph.locale = "zh_CN";
  return metadata;
}
