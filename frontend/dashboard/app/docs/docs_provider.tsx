"use client";

import { FrameworkProvider, type Framework } from "fumadocs-core/framework";
import { RootProvider } from "fumadocs-ui/provider/base";
import Image from "next/image";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useLocale } from "@/app/i18n/provider";
import { publicDocsPathname } from "./public_pathname";
import { translations } from "./zh";

// Prerendering sees the proxy's internal static path while the browser
// sees the public path. Both must select the same sidebar and breadcrumbs.
function useDocsPathname() {
  return publicDocsPathname(usePathname());
}

export default function DocsProvider({ children }: { children: ReactNode }) {
  const locale = useLocale();
  return (
    <FrameworkProvider
      usePathname={useDocsPathname}
      useParams={useParams}
      useRouter={useRouter}
      Link={Link as Framework["Link"]}
      Image={Image as Framework["Image"]}
    >
      <RootProvider
        i18n={{
          locale,
          translations: locale === "zh-CN" ? translations : undefined,
        }}
        theme={{ enabled: false }}
        search={{ options: { api: "/docs/search" } }}
      >
        {children}
      </RootProvider>
    </FrameworkProvider>
  );
}
