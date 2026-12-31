import { parseLocale } from "@/app/i18n/locale";
import { docsFor } from "@/app/utils/docs_source";
import { LanguageSwitch } from "@/app/i18n/provider";
import DocsProvider from "../docs_provider";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import MeasureLogo from "@/app/components/measure_logo";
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
        nav={{ title: <MeasureLogo width={160} /> }}
      >
        {children}
        <AskAI />
      </DocsLayout>
    </DocsProvider>
  );
}
