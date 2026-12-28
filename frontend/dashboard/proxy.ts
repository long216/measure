/**
 * Reverse proxy (`/yrtmlt`) and markdown content negotiation.
 *
 * Docs pages, blog posts and the marketing pages with a hand-authored
 * `page.md` next to their `page.tsx` are also served as markdown, to
 * agents that prefer it in the Accept header or add `.md` to the URL.
 * `/privacy-policy` and `/terms-of-service` have no `page.md` on purpose.
 *
 * **Sync rule:** if you change a marketing `page.tsx`, update the
 * sibling `page.md` in the same change. Visual-only components
 * (calculators, demos, icons, CTA buttons, layout chrome) are
 * intentionally omitted from the markdown; keep copy, prices, links,
 * and definitions aligned and drop the chrome.
 */
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { localeCookie, parseLocale } from "@/app/i18n/locale";
import { negotiate } from "@/app/utils/llms/content_negotiation";
import { hasMarkdownTwin } from "@/app/utils/llms/markdown_twins";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/yrtmlt/static/")) {
    const url = request.nextUrl.clone();
    url.protocol = "https:";
    url.hostname = "us-assets.i.posthog.com";
    url.port = "";
    url.pathname = pathname.replace("/yrtmlt/static", "/static");

    return NextResponse.rewrite(url);
  }

  if (pathname.startsWith("/yrtmlt/")) {
    const phHost = new URL(process.env.POSTHOG_HOST || "");

    const url = request.nextUrl.clone();
    url.protocol = phHost.protocol;
    url.hostname = phHost.hostname;
    url.port = phHost.port;
    url.pathname = pathname.replace("/yrtmlt", "");

    return NextResponse.rewrite(url);
  }

  return negotiateRepresentation(request);
}

function markdownRoute(pagePath: string): string | null {
  // Blog tag pages are post lists rendered by HTML components and have no
  // markdown source.
  if (
    pagePath === "/blog" ||
    (pagePath.startsWith("/blog/") && !pagePath.startsWith("/blog/tags/"))
  ) {
    return `/llms.blog${pagePath.slice("/blog".length)}`;
  }
  if (hasMarkdownTwin(pagePath)) {
    return `/page-md${pagePath === "/" ? "/index" : pagePath}`;
  }
  return null;
}

function withVaryAccept(response: NextResponse): NextResponse {
  response.headers.append("Vary", "Accept");
  return response;
}

// Next can replace Vary on HTML. Prevent a shared cache from serving a
// language chosen for another reader, including when the server proxies
// an internal URL over HTTP and forwards its response headers.
function privateDocsResponse(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Vary", "Accept, Cookie");
  return response;
}

function negotiateRepresentation(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  // Standalone Next.js can forward a rewrite back through the proxy when
  // it normalizes a loopback IP to localhost. Never prefix the locale twice.
  if (/^\/docs\/(?:en|zh-CN)(?:\/|$)/.test(pathname)) {
    return privateDocsResponse(NextResponse.next());
  }
  const explicitMarkdown = pathname.endsWith(".md");

  let pagePath = pathname.replace(/\.md$/, "").replace(/\/$/, "");
  // /index.md is the homepage's .md URL.
  if (explicitMarkdown && pagePath === "/index") {
    pagePath = "";
  }
  pagePath = pagePath || "/";

  const isDocs = pagePath === "/docs" || pagePath.startsWith("/docs/");
  const route = isDocs ? null : markdownRoute(pagePath);

  // Prerender both languages and keep one shareable path. An explicit
  // language on copied .md links also works for clients without cookies.
  const docsResponse = (markdown: boolean) => {
    const url = request.nextUrl.clone();
    const requested = markdown && url.searchParams.get("locale");
    const locale =
      requested === "en" || requested === "zh-CN"
        ? requested
        : parseLocale(request.cookies.get(localeCookie)?.value);
    url.pathname =
      (markdown ? "/llms.docs/" : "/docs/") +
      locale +
      pagePath.slice("/docs".length);
    return privateDocsResponse(NextResponse.rewrite(url));
  };
  const rewriteToMarkdown = () => {
    const url = request.nextUrl.clone();
    url.pathname = route!;
    return NextResponse.rewrite(url);
  };

  // A .md URL asks for markdown whatever the Accept header says. Without a
  // markdown route, Next.js returns its 404 page.
  if (explicitMarkdown) {
    if (isDocs) return docsResponse(true);
    return route ? rewriteToMarkdown() : NextResponse.next();
  }

  // Server actions POST to page URLs with Accept: text/x-component, and
  // negotiating them as documents would return 406.
  if (request.method !== "GET" && request.method !== "HEAD") {
    return NextResponse.next();
  }

  // HTML is listed first so that a client which weights both equally,
  // such as a browser sending only */*, gets the HTML page.
  const offered =
    isDocs || route ? ["text/html", "text/markdown"] : ["text/html"];
  const chosen = negotiate(request.headers.get("accept"), offered);

  if (chosen === null) {
    return withVaryAccept(
      new NextResponse(
        `Not Acceptable. Available representations: ${offered.join(", ")}\n`,
        {
          status: 406,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        },
      ),
    );
  }
  if (isDocs) return docsResponse(chosen === "text/markdown");
  if (chosen === "text/markdown") {
    return withVaryAccept(rewriteToMarkdown());
  }
  // Next.js replaces the Vary header of App Router page responses with its
  // own list, so a Vary: Accept set here would not reach the client. A
  // shared cache added in front of the app needs to vary HTML pages on
  // Accept itself.
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/yrtmlt/:path*",
    // Route handlers and files in public/ are skipped, because negotiating
    // them as pages would return 406 to fetches that accept only JSON,
    // feeds or images. Docs slugs can contain dots
    // (/docs/hosting/migration-guides/v0.4.x), so the file extension check
    // does not apply under /docs and /blog.
    "/((?!_next|page-md|llms|api|yrtmlt|sandbox-attachments|auth/(?:callback|logout|mcp/consent|refresh|status)(?:/|$)|docs/(?:assets|chat|search)(?:/|$)|blog/(?:assets/|rss\\.xml$))(?!(?!docs/|blog/).*\\.(?!md$)[^/.]+$).*)",
  ],
};
