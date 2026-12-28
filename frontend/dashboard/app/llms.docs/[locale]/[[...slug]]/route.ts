import { renderPageMarkdown } from "@/app/utils/llms/page_markdown";
import {
  docsParams,
  docsRoute,
  type DocsRouteParams,
} from "@/app/utils/docs_source";

// Public URLs are the page URL with a .md suffix (/docs/foo.md).
// The proxy rewrites them to this route, along with requests for /docs/*
// whose Accept header prefers markdown. The docs source is fixed
// at build time. With dynamicParams off, an unknown slug returns 404
// without running the handler.
export const dynamic = "force-static";
export const dynamicParams = false;

export async function GET(
  _req: Request,
  { params }: { params: Promise<DocsRouteParams> },
) {
  const { page, fallback } = docsRoute(await params);
  if (!page) {
    return new Response("Not found\n", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const text = await renderPageMarkdown(page);
  return new Response(
    fallback
      ? "> 这篇文档的中文译文尚未发布，暂时显示英文原文。\n\n" + text
      : text,
    {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        Vary: "Accept, Cookie",
        "Cache-Control": "private, no-store",
      },
    },
  );
}

export function generateStaticParams() {
  return docsParams();
}
