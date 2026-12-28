"use client";

import { useTranslate } from "@/app/i18n/provider";
import { type useErrorsOverviewPlotQuery } from "@/app/query/hooks";
import { CircleCheck } from "lucide-react";
import React from "react";
import { numberToKMB } from "../utils/number_utils";
import { getPlotTimeGroupForRange } from "../utils/time_utils";
import EmptyState from "./empty_state";
import { SkeletonPlot } from "./skeleton";
import TimeSeriesPlot, { formatCount } from "./time_series_plot";

const ErrorsOverviewPlot: React.FC<{
  startDate: string;
  endDate: string;
  query: ReturnType<typeof useErrorsOverviewPlotQuery>;
}> = ({ startDate, endDate, query }) => {
  const tr = useTranslate();

  const { data: plot, status } = query;
  const plotTimeGroup = getPlotTimeGroupForRange(startDate, endDate);

  return (
    <div
      data-testid="exceptions-plot"
      className="flex font-body items-center justify-center w-full h-64 2xl:h-96"
    >
      {status === "pending" && (
        <div data-testid="exceptions-plot-skeleton" className="w-full h-full">
          <SkeletonPlot />
        </div>
      )}
      {status === "error" && (
        <p className="text-lg font-display text-center p-4">
          {tr(
            "Error fetching plot, please change filters or refresh page to try again",
          )}
        </p>
      )}
      {status === "success" && plot === null && (
        <div data-testid="exceptions-plot-no-data" className="size-full">
          <EmptyState
            icon={CircleCheck}
            title={tr("No errors found")}
            description={tr("Try a wider time range or different filters")}
            className="h-full"
          />
        </div>
      )}
      {status === "success" && plot !== null && plot !== undefined && (
        <div data-testid="exceptions-plot-data" className="size-full">
          <TimeSeriesPlot
            data={plot}
            plotTimeGroup={plotTimeGroup}
            formatTick={numberToKMB}
            startDate={startDate}
            endDate={endDate}
            integerTicks
            showAllSeriesInTooltip
            formatTooltip={(seriesId, datum) =>
              `${seriesId} - ${formatCount(Number(datum.y), tr("error"), tr("errors"))}`
            }
          />
        </div>
      )}
    </div>
  );
};

export default ErrorsOverviewPlot;
