import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { LocalizedDocument } from "./i18n/document";
import { localeCookie, parseLocale } from "./i18n/locale";
import { ClientProviders } from "./components/client_providers";
import { ConsentManager } from "./components/consent_manager";
import { ThemeProvider } from "./components/theme_provider";
import { Toaster } from "./components/toast";
import "./globals.css";
import { fira_code, josefin_sans, work_sans } from "./utils/fonts";
import { siteMetadata } from "./utils/metadata";

export const metadata: Metadata = siteMetadata;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
};

// Public pages are prerendered without cookies. The team and auth layouts
// opt back into request rendering for the browser's language preference.
export const dynamic = "force-static";

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const preference = parseLocale((await cookies()).get(localeCookie)?.value);
  return (
    <LocalizedDocument preference={preference}>
      <body
        className={`${josefin_sans.variable} ${work_sans.variable} ${fira_code.variable}`}
      >
        <ClientProviders>
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            <ConsentManager>
              <div className="bg-background text-foreground">{children}</div>
            </ConsentManager>
            <Toaster />
          </ThemeProvider>
        </ClientProviders>
      </body>
    </LocalizedDocument>
  );
}
