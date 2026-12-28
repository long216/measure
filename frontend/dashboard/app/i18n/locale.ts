export const localeCookie = "measure_locale";
export type Locale = "zh-CN" | "en";

export function parseLocale(value?: string | null): Locale {
  return value === "en" ? "en" : "zh-CN";
}
