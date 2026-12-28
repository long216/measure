import type { Locale } from "@/app/i18n/locale";
import { publicDocsPathname } from "../../public_pathname";
import type { ChatUIMessage } from "./search";

const draftKey = "measure:docs:chat-draft";
const transferKey = "measure:docs:chat-language-switch";

// The draft belongs to this tab. Keep it across an ordinary refresh, but
// never share it with the user's other tabs or write it to localStorage.
export function saveDraft(value: string) {
  try {
    if (value) sessionStorage.setItem(draftKey, value);
    else sessionStorage.removeItem(draftKey);
    return true;
  } catch {
    return false;
  }
}

export function loadDraft() {
  try {
    return sessionStorage.getItem(draftKey) ?? "";
  } catch {
    return "";
  }
}

// Transfer only visible text, never tool results, page URLs or SDK state.
// A normal refresh or a visit to another article does not save chat history.
export function saveForLanguageSwitch(
  locale: Locale,
  open: boolean,
  messages: ChatUIMessage[],
) {
  try {
    sessionStorage.setItem(
      transferKey,
      JSON.stringify({
        locale,
        pathname: publicDocsPathname(location.pathname),
        expires: Date.now() + 60_000,
        open,
        messages: messages
          .filter(({ role }) => role === "user" || role === "assistant")
          .map(({ id, role, parts }) => ({
            id,
            role,
            text: parts
              .map((part) => (part.type === "text" ? part.text : ""))
              .join(""),
          }))
          .filter(({ text }) => text.length > 0),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export function takeLanguageSwitch(locale: Locale) {
  try {
    const raw = sessionStorage.getItem(transferKey);
    if (!raw) return null;
    sessionStorage.removeItem(transferKey);
    const saved = JSON.parse(raw);
    if (
      saved.locale !== locale ||
      saved.pathname !== publicDocsPathname(location.pathname) ||
      !(saved.expires > Date.now()) ||
      typeof saved.open !== "boolean" ||
      !Array.isArray(saved.messages)
    )
      return null;
    const messages: ChatUIMessage[] = [];
    for (const { id, role, text } of saved.messages) {
      if (
        typeof id !== "string" ||
        (role !== "user" && role !== "assistant") ||
        typeof text !== "string"
      )
        return null;
      messages.push({ id, role, parts: [{ type: "text", text }] });
    }
    return { open: saved.open, messages };
  } catch {
    return null;
  }
}
