import type { Translate } from "./translate";

// Only translate diagnostics emitted by the pin endpoints. Leave unexpected
// messages intact, even if they happen to match a label in another catalog.
export function pinErrorReason(error: unknown, tr: Translate) {
  if (!(error instanceof Error)) return tr("Unknown error");
  const { message } = error;
  switch (message) {
    case "Dashboard not found":
    case "Funnel not found":
    case "error changing dashboard pin":
    case "error changing funnel pin":
    case "Failed to pin dashboard":
    case "Failed to unpin dashboard":
    case "Failed to pin funnel":
    case "Failed to unpin funnel":
      return tr(message);
  }

  const limit =
    /^Up to (\d+) (dashboards|funnels) can be pinned, unpin one to pin another$/.exec(
      message,
    );
  if (!limit) return message;
  return limit[2] === "dashboards"
    ? tr(
        "Up to {0} dashboards can be pinned, unpin one to pin another",
        limit[1],
      )
    : tr("Up to {0} funnels can be pinned, unpin one to pin another", limit[1]);
}
