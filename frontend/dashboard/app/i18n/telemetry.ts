import { translate, type Translate } from "./translate";

// Translate only known SDK values for display. Preserve custom values and
// their capitalization, even when the same text also appears in the UI.
const networkTypes = new Set([
  "wifi",
  "vpn",
  "cellular",
  "no_network",
  "unknown",
]);

export function networkLabel(type: string | undefined | null, tr: Translate) {
  if (!type) return type;
  const id = type.toLowerCase();
  return tr !== translate.en && networkTypes.has(id) ? tr(id) : type;
}

export function deviceLabel(
  manufacturer: string,
  model: string,
  tr: Translate,
) {
  return tr === translate.en
    ? manufacturer + model
    : [manufacturer, model]
        .map((part) => part?.trim())
        .filter(Boolean)
        .join(" ");
}
