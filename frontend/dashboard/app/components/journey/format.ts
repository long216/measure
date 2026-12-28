import { translate, type Translate } from "@/app/i18n/translate";
import type { JourneyNode } from "@/app/api/api_calls";
import { useChartColor } from "@/app/utils/chart_utils";
import { numberToKMB } from "@/app/utils/number_utils";
import { formatMillisToHumanReadable } from "@/app/utils/time_utils";
import { formatShare } from "../funnel/format";

export const KIND_LABELS: Record<JourneyNode["kind"], string> = {
  screen: "Screen",
  event: "Custom event",
  fatal: "Fatal error",
};

export function useKindColours(): Record<JourneyNode["kind"], string> {
  const chartColor = useChartColor();
  return {
    screen: chartColor.blue,
    event: chartColor.violet,
    fatal: chartColor.red,
  };
}

// Only the fatal node is synthetic. Translate it at render time so a locale
// change leaves the journey object (and the graph's current view) intact.
export function nodeName(node: JourneyNode, tr: Translate): string {
  return node.kind === "fatal" ? tr("Fatal error") : node.name;
}

// Screen names are often fully qualified class names, whose last segment is
// the part people recognise.
export function shortName(name: string): string {
  return name.split(".").pop() || name;
}

export function formatUsers(
  users: number,
  tr: Translate = translate.en,
): string {
  return tr(users === 1 ? "{0} user" : "{0} users", numberToKMB(users));
}

export type Stat = { label: string; value: string; className?: string };

const DROPPED_CLASS = "text-red-600 dark:text-red-400";

// Continuing and dropping off don't apply to the fatal error node, which ends
// every session that reaches it.
export function nodeStats(
  node: JourneyNode,
  tr: Translate = translate.en,
): Stat[] {
  const stats: Stat[] = [
    { label: tr("Users"), value: numberToKMB(node.users) },
  ];
  if (node.kind !== "fatal") {
    const dropping = node.users - node.continuing;
    stats.push(
      {
        label: tr("Continuing"),
        value: `${numberToKMB(node.continuing)} (${formatShare(node.continuing, node.users)})`,
      },
      {
        label: tr("Dropping off"),
        value: `${numberToKMB(dropping)} (${formatShare(dropping, node.users)})`,
        className: dropping > 0 ? DROPPED_CLASS : undefined,
      },
    );
  }
  if (node.median_ms_from_previous !== null) {
    stats.push({
      label: tr("Median time from previous step"),
      value: formatMillisToHumanReadable(node.median_ms_from_previous),
    });
  }
  return stats;
}

export function linkStats(
  source: JourneyNode,
  users: number,
  tr: Translate = translate.en,
): Stat[] {
  return [
    { label: tr("Users"), value: numberToKMB(users) },
    {
      label: tr("Conversion from {0}", shortName(source.name)),
      value: formatShare(users, source.users),
    },
  ];
}
