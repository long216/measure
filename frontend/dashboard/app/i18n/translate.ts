import type { Locale } from "./locale";
import fields from "./zh-CN/analysis-extra.json";
import analytics from "./zh-CN/analytics.json";
import common from "./zh-CN/common.json";
import components from "./zh-CN/components.json";
import monitoring from "./zh-CN/monitoring.json";
import pages from "./zh-CN/pages.json";

// English source messages are the IDs. Lookup happens at the presentation
// boundary, never on incoming telemetry, form values, or outgoing API data.
const chinese = new Map(
  Object.entries({
    ...fields,
    ...common,
    ...components,
    ...monitoring,
    ...analytics,
    ...pages,
  }),
);
export type Translate = (message: string, ...values: unknown[]) => string;

function interpolate(message: string, values: unknown[]) {
  return values.length
    ? message.replace(/\{(\d+)\}/g, (key, i) =>
        i < values.length ? String(values[i]) : key,
      )
    : message;
}

export const translate: Record<Locale, Translate> = {
  en: (message, ...values) => interpolate(message, values),
  "zh-CN": (message, ...values) =>
    interpolate(chinese.get(message) ?? message, values),
};
