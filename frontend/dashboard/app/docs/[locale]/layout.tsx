import { parseLocale } from "@/app/i18n/locale";
import { docsFor } from "@/app/utils/docs_source";
import { LanguageSwitch } from "@/app/i18n/provider";
import DocsProvider from "../docs_provider";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import Image from "next/image";
import AskAI from "../components/ai/ask_ai";
import DocsThemeSwitch from "../components/docs_theme_switch";
import DocsTracking from "../components/docs_tracking";

export default async function Layout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = parseLocale((await params).locale);
  const docs = docsFor(locale);
  return (
    <DocsProvider>
      <DocsTracking />
      <DocsLayout
        tree={docs.getPageTree()}
        sidebar={{ footer: <LanguageSwitch /> }}
        githubUrl="https://github.com/measure-sh/measure"
        slots={{ themeSwitch: DocsThemeSwitch }}
        nav={{
          title: (
            <>
              <Image
                src="/images/measure_logo_horizontal_black.svg"
                width={120}
                height={40}
                alt={locale === "zh-CN" ? "Measure 标志" : "Measure logo"}
                className="dark:hidden"
              />
              <Image
                src="/images/measure_logo_horizontal_white.svg"
                width={120}
                height={40}
                alt={locale === "zh-CN" ? "Measure 标志" : "Measure logo"}
                className="hidden dark:block"
              />
            </>
          ),
        }}
      >
        {children}
        <AskAI />
      </DocsLayout>
    </DocsProvider>
  );
}
