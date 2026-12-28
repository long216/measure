"use client";

import { useParams, useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";
import { parseLocale, type Locale } from "./locale";
import { LocaleProvider, useLocale } from "./provider";

function Html({ children }: { children: ReactNode }) {
  return (
    <html lang={useLocale()} suppressHydrationWarning>
      {children}
    </html>
  );
}

// Use the matched route. A rewritten document and a global 404 can both
// have a public URL starting with /docs.
export function LocalizedDocument({
  children,
  preference,
}: {
  children: ReactNode;
  preference: Locale;
}) {
  const { teamId, locale } = useParams();
  const segment = useSelectedLayoutSegment();
  const docs = segment === "docs" && typeof locale === "string";
  const localized = !!teamId || segment === "auth" || segment === "/_not-found";
  return (
    <LocaleProvider
      initialLocale={docs ? parseLocale(locale) : preference}
      docs={docs}
      site={!docs && !localized}
    >
      <Html>{children}</Html>
    </LocaleProvider>
  );
}
