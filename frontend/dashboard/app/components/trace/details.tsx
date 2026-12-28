"use client";

import { deviceLabel, networkLabel } from "@/app/i18n/telemetry";
import { useLocale, useTranslate } from "@/app/i18n/provider";
import { buttonVariants } from "@/app/components/button_variants";
import { Skeleton } from "@/app/components/skeleton";
import TraceWaterfall from "@/app/components/trace/waterfall";
import { useTraceQuery } from "@/app/query/hooks";
import { cn } from "@/app/utils/shadcn_utils";
import {
  formatDateToHumanReadableDateTime,
  formatMillisToHumanReadable,
} from "@/app/utils/time_utils";
import Link from "next/link";
import Pill, { PillType } from "../pill";
import { demoTrace } from "./demo_trace";
import { Span, Trace } from "./model";

interface TraceDetailsProps {
  params?: { teamId: string; appId: string; traceId: string };
  demo?: boolean;
  hideDemoTitle?: boolean;
}

export default function TraceDetails({
  params = {
    teamId: "demo-team-id",
    appId: "demo-app-id",
    traceId: "demo-trace-id",
  },
  demo = false,
  hideDemoTitle = false,
}: TraceDetailsProps) {
  const locale = useLocale();
  const tr = useTranslate();

  const { data: trace, status: traceStatus } = useTraceQuery(
    demo ? "" : params.appId,
    demo ? "" : params.traceId,
  );

  const displayTrace = demo ? demoTrace : trace;
  const displayStatus = demo ? "success" : traceStatus;

  return (
    <div className="flex flex-col items-start">
      <p className="font-display text-4xl">
        {demo ? (hideDemoTitle ? "" : tr("Performance Traces")) : ""}
      </p>
      <div className="py-2" />

      {displayStatus === "pending" && (
        <div className="flex flex-col w-full py-4">
          {/* Pills */}
          <div className="flex flex-wrap gap-2 py-2 pb-8">
            <Skeleton className="h-6 w-32 rounded-full" />
            <Skeleton className="h-6 w-36 rounded-full" />
            <Skeleton className="h-6 w-28 rounded-full" />
            <Skeleton className="h-6 w-36 rounded-full" />
            <Skeleton className="h-6 w-32 rounded-full" />
            <Skeleton className="h-6 w-32 rounded-full" />
          </div>
          {/* Trace visualization */}
          <Skeleton className="h-75 w-full rounded-lg" />
          {/* Button */}
          <div className="py-4" />
          <Skeleton className="h-9 w-44" />
        </div>
      )}

      {displayStatus === "error" && (
        <p className="font-body text-sm">
          {tr("Error fetching trace, please refresh page to try again")}
        </p>
      )}

      {displayStatus === "success" && (
        <div className="w-full">
          <div className="flex flex-wrap gap-2 py-2 pb-8 items-center">
            {(() => {
              const root = (displayTrace as Trace).spans?.find(
                (s: Span) => s.parent_id === "",
              );
              if (!root) {
                return null;
              }
              const type =
                root.status === 1
                  ? PillType.StatusOkay
                  : root.status === 2
                    ? PillType.StatusError
                    : PillType.StatusUnset;
              return <Pill type={type} />;
            })()}
            <Pill tooltip>
              {tr(
                "User ID: {0}",
                displayTrace.user_id !== "" ? displayTrace.user_id : "N/A",
              )}
            </Pill>
            <Pill tooltip>
              {tr(
                "Start Time: {0}",
                formatDateToHumanReadableDateTime(
                  displayTrace.start_time,
                  locale,
                ),
              )}
            </Pill>
            <Pill tooltip>
              {tr(
                "Duration: {0}",
                formatMillisToHumanReadable(displayTrace.duration),
              )}
            </Pill>
            <Pill tooltip>
              {tr("Spans: {0}", displayTrace.spans?.length ?? 0)}
            </Pill>
            <Pill tooltip>
              {tr(
                "Device: {0}",
                deviceLabel(
                  displayTrace.device_manufacturer,
                  displayTrace.device_model,
                  tr,
                ),
              )}
            </Pill>
            <Pill tooltip>
              {tr("App version: {0}", displayTrace.app_version)}
            </Pill>
            <Pill tooltip>
              {tr(
                "Network type: {0}",
                networkLabel(displayTrace.network_type, tr),
              )}
            </Pill>
          </div>
          <TraceWaterfall
            inputTrace={displayTrace}
            demo={demo}
            sessionReplayNode={
              demo ? (
                <div
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "font-display select-none",
                  )}
                >
                  {tr("View Session Replay")}
                </div>
              ) : displayTrace.has_replay ? (
                <Link
                  href={`/${params.teamId}/session_replays/${params.appId}/${displayTrace.session_id}?from=trace_details`}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                  )}
                >
                  {tr("View Session Replay")}
                </Link>
              ) : null
            }
          />
        </div>
      )}
    </div>
  );
}
