"use client";

import { Languages } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { reloadDocument, type BeforeDocsReload } from "./docs_reload";
import { localeCookie, parseLocale, type Locale } from "./locale";
import { translate } from "./translate";

// The console, auth, docs and 404 pages share the language preference.
// Marketing pages keep their original copy.
const LocaleContext = createContext<Locale>("en");
const ChangeLocale = createContext<(next: Locale) => void>(() => {});
const ReloadGuard = createContext<RefObject<BeforeDocsReload | null> | null>(
  null,
);

// A document may have work in progress (e.g. a streaming response). Let
// it finish and retry the language change without interrupting the work.
export function useBeforeDocsReload(beforeReload: BeforeDocsReload) {
  const guardRef = useContext(ReloadGuard);
  useEffect(() => {
    if (!guardRef) return;
    guardRef.current = beforeReload;
    return () => {
      guardRef.current = null;
    };
  }, [guardRef, beforeReload]);
}

function browserLocale() {
  const cookie = document.cookie
    .split("; ")
    .find((part) => part.startsWith(localeCookie + "="));
  return parseLocale(cookie?.slice(localeCookie.length + 1));
}

export function LocaleProvider({
  children,
  initialLocale,
  docs = false,
  site = false,
}: {
  children: ReactNode;
  initialLocale: Locale;
  docs?: boolean;
  site?: boolean;
}) {
  const [preference, setLocale] = useState(initialLocale);
  const locale = site ? "en" : docs ? initialLocale : preference;
  const guard = useRef<BeforeDocsReload | null>(null);
  const reloadDocs = useCallback((next: Locale, manual = false) => {
    function attempt() {
      // The other tab might have changed the language back while waiting.
      if (browserLocale() !== next) return;
      if (guard.current?.(next, attempt, manual) !== false) reloadDocument();
    }
    attempt();
  }, []);

  // Another tab can change the preference while a form is being edited.
  useEffect(() => {
    if (site) return;
    function sync() {
      const next = browserLocale();
      if (next === locale) return;
      if (docs) {
        // Direct visits to an internal static path already select a language.
        if (!/^\/docs\/(?:zh-CN|en)(?:\/|$)/.test(location.pathname))
          reloadDocs(next);
      } else setLocale(next);
    }
    // A prefetched server component can predate a language change.
    sync();
    window.addEventListener("focus", sync);
    window.addEventListener("pageshow", sync);
    return () => {
      window.removeEventListener("focus", sync);
      window.removeEventListener("pageshow", sync);
    };
  }, [locale, docs, site, reloadDocs]);

  function change(next: Locale) {
    document.cookie = `${localeCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    if (docs) reloadDocs(next, true);
    else setLocale(next);
  }
  return (
    <LocaleContext.Provider value={locale}>
      <ChangeLocale.Provider value={change}>
        <ReloadGuard.Provider value={guard}>{children}</ReloadGuard.Provider>
      </ChangeLocale.Provider>
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  return useContext(LocaleContext);
}

export function useTranslate() {
  return translate[useLocale()];
}

// Also works inside JSX constants and server components without running a hook there.
export function Message({ id }: { id: string }) {
  return useTranslate()(id);
}

export function LanguageSwitch() {
  const locale = useLocale();
  const change = useContext(ChangeLocale);
  const zh = locale === "zh-CN";
  const label = zh ? "Switch to English" : "切换为简体中文";
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={() => change(zh ? "en" : "zh-CN")}
      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium whitespace-nowrap hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <Languages aria-hidden className="size-4" />
      <span lang={zh ? "en" : "zh-CN"}>{zh ? "English" : "简体中文"}</span>
    </button>
  );
}
