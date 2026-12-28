import type { Locale } from "./locale";

// MDX is rendered at build time. Preserve the article, query and fragment
// while requesting the static representation selected by the new cookie.
export function reloadDocument() {
  const url = new URL(location.href);
  url.pathname = url.pathname.replace(/^\/docs\/(?:zh-CN|en)(?=\/|$)/, "/docs");
  if (url.href === location.href) window.location.reload();
  else window.location.assign(url);
}

export type BeforeDocsReload = (
  next: Locale,
  retry: () => void,
  manual: boolean,
) => boolean;
