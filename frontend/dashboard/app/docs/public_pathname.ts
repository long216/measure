// Prerendering sees the proxy's internal locale segment. The browser, shared
// links and analytics should all refer to the same public document.
export function publicDocsPathname(pathname: string): string {
  if (!pathname.startsWith("/docs/")) return pathname;
  return pathname
    .replace(/^\/docs\/(?:zh-CN|en)(?=\/|$)/, "/docs")
    .replace(/\/$/, "");
}
