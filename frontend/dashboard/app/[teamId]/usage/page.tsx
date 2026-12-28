"use client";

import { DateTime } from "luxon";
import type { Translate } from "@/app/i18n/translate";
import { useLocale, useTranslate, Message } from "@/app/i18n/provider";
import { Button } from "@/app/components/button";
import { buttonVariants } from "@/app/components/button_variants";
import EmptyState from "@/app/components/empty_state";
import PlanFeature from "@/app/components/plan_feature";
import DropdownSelect, {
  DropdownSelectType,
} from "@/app/components/dropdown_select";
import { Skeleton } from "@/app/components/skeleton";

import {
  fetchCustomerPortalUrl,
  useBillingInfoQuery,
  useDowngradeToFreeMutation,
  useHandleUpgradeMutation,
  useUndoDowngradeMutation,
  useUsagePermissionsQuery,
  useUsageQuery,
} from "@/app/query/hooks";
import { isBillingEnabled } from "@/app/utils/feature_flag_utils";
import { formatBytesSI, numberToKMB } from "@/app/utils/number_utils";
import {
  FREE_GB,
  FREE_RETENTION_DAYS,
  INCLUDED_PRO_GB,
  MINIMUM_PRICE_AFTER_FREE_TIER,
  PRICE_PER_GB_MONTH,
  PRO_RETENTION_DAYS,
} from "@/app/utils/pricing_constants";
import { isSandboxTeamId } from "@/app/utils/sandbox";
import { chartTheme, useChartColors } from "@/app/utils/chart_utils";
import { underlineLinkStyle } from "@/app/utils/shared_styles";
import { PlotTooltip, PlotTooltipArea } from "@/app/components/plot_tooltip";
import { ResponsivePie } from "@nivo/pie";

import DangerConfirmationDialog from "@/app/components/danger_confirmation_dialog";
import { navigateTo } from "@/app/utils/navigation";
import { toastNegative, toastPositive } from "@/app/components/toast";
import { useIsMobile } from "@/app/utils/use_mobile";
import { ChartPie } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { use, useEffect, useState } from "react";

type AppMonthlyUsage = {
  id: string;
  label: string;
  value: number;
  events: number;
  spans: number;
  bytes_in: number;
};

// Renders the "Data" line on the current plan card entirely from BillingInfo,
// so the caller needs no plan-specific constants.
function formatDataLine(
  tr: Translate,
  billingInfo: {
    bytes_used?: number;
    bytes_granted?: number;
    bytes_unlimited?: boolean;
    bytes_overage_allowed?: boolean;
  },
): string {
  if (billingInfo?.bytes_unlimited) {
    return tr("Unlimited");
  }
  const used = billingInfo?.bytes_used ?? 0;
  const granted = billingInfo?.bytes_granted ?? 0;
  const base = tr(
    "{0} of {1} used",
    formatBytesSI(used),
    formatBytesSI(granted),
  );
  if (billingInfo?.bytes_overage_allowed && used > granted) {
    return tr("{0}, {1} overage", base, formatBytesSI(used - granted));
  }
  return base;
}

// Mirrors formatDataLine for the "Token credits" line. The caller renders the
// line only once credits have been used, so a zero total never reaches here.
function formatTokenCreditsLine(
  tr: Translate,
  billingInfo: {
    token_credits_used?: number;
    token_credits_granted?: number;
    token_credits_unlimited?: boolean;
    token_credits_overage_allowed?: boolean;
  },
): string {
  if (billingInfo?.token_credits_unlimited) {
    return tr("Unlimited");
  }
  const used = billingInfo?.token_credits_used ?? 0;
  const granted = billingInfo?.token_credits_granted ?? 0;
  if (granted <= 0) {
    return tr("{0} used", numberToKMB(used));
  }
  const base = tr("{0} of {1} used", numberToKMB(used), numberToKMB(granted));
  if (billingInfo?.token_credits_overage_allowed && used > granted) {
    return tr("{0}, {1} overage", base, numberToKMB(used - granted));
  }
  return base;
}

// Billing keys are English "MMM yyyy" values, including in Chinese mode.
function formatUsageMonth(value: string) {
  const month = DateTime.fromFormat(value, "MMM yyyy", { locale: "en" });
  return month.isValid ? month.toFormat("yyyy年M月") : value;
}

function parseMonths(data: any[]): string[] {
  const monthYearSet: Set<string> = new Set();
  data.forEach((app) => {
    app.monthly_app_usage.forEach((u: any) => {
      monthYearSet.add(u.month_year);
    });
  });
  return Array.from(monthYearSet);
}

function parseUsageForMonth(usage: any[], month: string): AppMonthlyUsage[] {
  const result: AppMonthlyUsage[] = [];
  usage.forEach((app) => {
    app.monthly_app_usage.forEach((u: any) => {
      if (u.month_year === month) {
        result.push({
          id: app.app_id,
          label: app.app_name,
          value: u.sessions,
          events: u.events,
          spans: u.spans,
          bytes_in: u.bytes_in,
        });
      }
    });
  });
  return result;
}

export default function Usage(props: { params: Promise<{ teamId: string }> }) {
  const tr = useTranslate();
  const locale = useLocale();

  const params = use(props.params);
  const showBilling = isBillingEnabled() && !isSandboxTeamId(params.teamId);
  const { resolvedTheme } = useTheme();
  const chartColors = useChartColors();

  const [isUpgrading, setIsUpgrading] = useState(false);
  const [isDowngrading, setIsDowngrading] = useState(false);
  const [isUndoingDowngrade, setIsUndoingDowngrade] = useState(false);
  const [downgradeConfirmationDialogOpen, setDowngradeConfirmationDialogOpen] =
    useState(false);
  const [isLoadingPortal, setIsLoadingPortal] = useState(false);

  const [selectedMonth, setSelectedMonth] = useState<string | undefined>(
    undefined,
  );

  // Autumn confirms an upgrade some moments after the checkout redirect back,
  // so the billing info query polls until the plan reads as pro.
  const [awaitingProConfirmation, setAwaitingProConfirmation] = useState(false);

  const { data: usageData, status: usageStatus } = useUsageQuery(params.teamId);
  const { data: permissions } = useUsagePermissionsQuery(
    showBilling ? params.teamId : undefined,
  );
  const { data: billingInfo, status: billingInfoStatus } = useBillingInfoQuery(
    showBilling ? params.teamId : undefined,
    {
      refetchInterval: awaitingProConfirmation
        ? (q) => (q.state.data?.plan === "pro" ? false : 1000)
        : false,
    },
  );
  const currentUserCanChangePlan = permissions?.canChangePlan === true;

  const upgradeMutation = useHandleUpgradeMutation();
  const downgradeMutation = useDowngradeToFreeMutation();
  const undoDowngradeMutation = useUndoDowngradeMutation();

  const months = usageData ? parseMonths(usageData) : [];

  // Pin the selected month to the latest available month when usage data first
  // loads, so a later refetch that introduces a newer month doesn't move the
  // selection out from under the user.
  const [prevUsageData, setPrevUsageData] = useState(usageData);
  if (usageData !== prevUsageData) {
    setPrevUsageData(usageData);
    if (!selectedMonth && months.length > 0) {
      setSelectedMonth(months[months.length - 1]);
    }
  }

  const effectiveMonth =
    selectedMonth ??
    (months.length > 0 ? months[months.length - 1] : undefined);
  const selectedMonthUsage =
    usageData && effectiveMonth
      ? parseUsageForMonth(usageData, effectiveMonth)
      : [];

  // Checkout sends the user back here with success or canceled in the query
  // string.
  useEffect(() => {
    const timer = setTimeout(() => {
      const searchParams = new URLSearchParams(window.location.search);
      const success = searchParams.get("success");
      const canceled = searchParams.get("canceled");

      if (success === "true") {
        toastPositive(
          tr("Successfully upgraded to Pro! Your plan is now active."),
        );
        setAwaitingProConfirmation(true);
        window.history.replaceState({}, "", window.location.pathname);
      } else if (canceled === "true") {
        toastNegative(
          tr("Checkout canceled"),
          tr("You can try again anytime."),
        );
        window.history.replaceState({}, "", window.location.pathname);
      }
    }, 100);

    return () => clearTimeout(timer);
  }, []);

  // Pressing back from checkout or the billing portal can restore this page
  // from the browser's back/forward cache with its old state, leaving the
  // buttons stuck on "Redirecting...".
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setIsUpgrading(false);
        setIsLoadingPortal(false);
      }
    };

    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  if (awaitingProConfirmation && billingInfo?.plan === "pro") {
    setAwaitingProConfirmation(false);
  }

  const [now] = useState(() => Date.now());
  const cancellationScheduled =
    billingInfo?.plan === "pro" &&
    (billingInfo?.canceled_at ?? 0) > 0 &&
    (billingInfo?.current_period_end ?? 0) * 1000 > now;

  const onUpgrade = async () => {
    setIsUpgrading(true);
    const currentUrl = window.location.href.split("?")[0];

    upgradeMutation.mutate(
      { teamId: params.teamId, successUrl: `${currentUrl}?success=true` },
      {
        onSuccess: (data) => {
          if (data?.already_upgraded) {
            toastPositive(
              tr(
                "Your Pro plan is now active! A previous subscription was found and applied.",
              ),
            );
            setIsUpgrading(false);
          } else if (data?.checkout_url) {
            navigateTo(data.checkout_url);
          } else {
            toastNegative(
              tr("Failed to start checkout"),
              tr("Please try again."),
            );
            setIsUpgrading(false);
          }
        },
        onError: () => {
          toastNegative(
            tr("Failed to start checkout"),
            tr("Please try again."),
          );
          setIsUpgrading(false);
        },
      },
    );
  };

  const onDowngrade = async () => {
    setIsDowngrading(true);

    downgradeMutation.mutate(
      { teamId: params.teamId },
      {
        onSuccess: () => {
          toastPositive(
            tr(
              "Cancellation scheduled. Pro stays active until the end of the current billing cycle.",
            ),
          );
          setIsDowngrading(false);
        },
        onError: () => {
          toastNegative(
            tr("Failed to schedule cancellation"),
            tr("Please try again."),
          );
          setIsDowngrading(false);
        },
      },
    );
  };

  const onUndoDowngrade = async () => {
    setIsUndoingDowngrade(true);

    undoDowngradeMutation.mutate(
      { teamId: params.teamId },
      {
        onSuccess: () => {
          toastPositive(
            tr("Cancellation undone. Your Pro plan continues as normal."),
          );
          setIsUndoingDowngrade(false);
        },
        onError: () => {
          toastNegative(
            tr("Failed to undo cancellation"),
            tr("Please try again."),
          );
          setIsUndoingDowngrade(false);
        },
      },
    );
  };

  const onManageBilling = async () => {
    setIsLoadingPortal(true);
    const returnUrl = window.location.href.split("?")[0];
    const result = await fetchCustomerPortalUrl(params.teamId, returnUrl);

    if (result.redirect) {
      navigateTo(result.redirect);
    } else {
      toastNegative(tr("Failed to open billing portal"), result.error);
      setIsLoadingPortal(false);
    }
  };

  const isMobile = useIsMobile();
  // App names around the pie do not fit on small screens. A legend below the
  // pie lists them there, leaving room for the pie to fill the chart area.
  const pieMargin = isMobile ? 16 : 80;
  const chartHeight = "h-96 md:h-144 2xl:h-180";
  const totals = selectedMonthUsage.reduce(
    (sum, appMonthlyUsage) => ({
      sessions: sum.sessions + appMonthlyUsage.value,
      events: sum.events + appMonthlyUsage.events,
      spans: sum.spans + appMonthlyUsage.spans,
    }),
    { sessions: 0, events: 0, spans: 0 },
  );

  const usageIsError = usageStatus === "error";
  const usageIsLoading = usageStatus === "pending";
  const usageHasNoData = usageStatus === "success" && usageData === null;
  const usageIsSuccess = usageStatus === "success" && usageData !== null;
  const monthHasNoUsage = selectedMonthUsage.every(
    (appUsage) =>
      appUsage.value === 0 && appUsage.events === 0 && appUsage.spans === 0,
  );

  return (
    <div className="flex flex-col items-start">
      <div className="py-4" />

      {/* Error states */}
      {usageIsError && (
        <p className="font-body text-sm">
          {tr("Error fetching usage data, please refresh page to try again")}
        </p>
      )}
      {usageHasNoData && (
        <EmptyState
          icon={ChartPie}
          title={tr("No usage found")}
          description={tr("Usage shows up here once your apps send events")}
          className={chartHeight}
        />
      )}

      {/* Main UI */}
      {usageIsLoading && (
        <div className="flex flex-col items-start w-full">
          <Skeleton className="h-9 w-37.5" />
          <div className="py-4" />
          <div
            className={`w-full ${chartHeight} flex items-center justify-center`}
          >
            <Skeleton className="w-72 h-72 2xl:w-96 2xl:h-96 rounded-full" />
          </div>
        </div>
      )}
      {usageIsSuccess && (
        <div className="flex flex-col items-start w-full">
          <DropdownSelect
            title={tr("Month")}
            type={DropdownSelectType.SingleString}
            items={
              locale === "en"
                ? months
                : months.map((value) => ({
                    value,
                    label: formatUsageMonth(value),
                  }))
            }
            initialSelected={effectiveMonth!}
            onChangeSelected={(item) => setSelectedMonth(item as string)}
          />
          <div className="py-4" />
          {monthHasNoUsage && (
            <EmptyState
              icon={ChartPie}
              title={tr("No usage found")}
              description={tr("Try a different month")}
              className={chartHeight}
            />
          )}
          {!monthHasNoUsage && (
            <div
              className={`relative w-full ${chartHeight} border border-dashed border-border rounded-sm`}
            >
              <PlotTooltipArea>
                <ResponsivePie
                  data={selectedMonthUsage}
                  theme={chartTheme}
                  animate
                  margin={{
                    top: pieMargin,
                    right: pieMargin,
                    bottom: pieMargin,
                    left: pieMargin,
                  }}
                  innerRadius={0.7}
                  enableArcLinkLabels={!isMobile}
                  enableArcLabels={false}
                  arcLinkLabel={(d) => `${d.label}`}
                  padAngle={0.7}
                  cornerRadius={3}
                  activeOuterRadiusOffset={8}
                  colors={chartColors}
                  arcLinkLabelsSkipAngle={10}
                  arcLinkLabelsThickness={2}
                  arcLinkLabelsColor={{ from: "color" }}
                  tooltip={({ datum: { id, label, value, color } }) => {
                    return (
                      <PlotTooltip className="px-4 py-2">
                        <p
                          className="text-sm font-semibold"
                          style={{
                            color:
                              resolvedTheme === "dark"
                                ? color
                                : `color-mix(in oklch, ${color} 80%, black)`,
                          }}
                        >
                          {label}
                        </p>
                        <div className="py-0.5" />
                        <p className="text-xs">
                          {tr("Sessions:")} {numberToKMB(value)}
                        </p>
                        <p className="text-xs">
                          {tr("Events:")}{" "}
                          {numberToKMB(
                            selectedMonthUsage?.find((i) => i.id === id)!
                              .events!,
                          )}
                        </p>
                        <p className="text-xs">
                          {tr("Spans:")}{" "}
                          {numberToKMB(
                            selectedMonthUsage?.find((i) => i.id === id)!.spans,
                          )}
                        </p>
                      </PlotTooltip>
                    );
                  }}
                  legends={[]}
                />
              </PlotTooltipArea>
              {/* Equal margins on each side of the pie keep the center of
                  this box aligned with the pie's center. */}
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 pointer-events-none font-display font-semibold text-center">
                <p className="text-base md:text-2xl">
                  {tr("Sessions:")} {numberToKMB(totals.sessions)}
                </p>
                <p className="text-xs md:text-sm">
                  {tr("Events:")} {numberToKMB(totals.events)}
                </p>
                <p className="text-xs md:text-sm">
                  {tr("Spans:")} {numberToKMB(totals.spans)}
                </p>
              </div>
            </div>
          )}
          {!monthHasNoUsage && isMobile && (
            <ul className="mt-4 flex flex-col gap-2 font-body text-sm">
              {selectedMonthUsage.map((appUsage, index) => (
                <li key={appUsage.id} className="flex items-center gap-2">
                  {/* Keep the legend colors in the same order as the pie
                      slices. */}
                  <span
                    className="size-3 shrink-0 rounded-full"
                    style={{
                      backgroundColor: chartColors[index % chartColors.length],
                    }}
                  />
                  {appUsage.label}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {showBilling && (
        <div className="flex flex-col items-start py-4 w-full">
          <div className="py-4" />
          <p className="font-display text-3xl max-w-6xl text-center">
            {tr("Billing")}
          </p>
          <div className="py-2" />

          {/* Error states */}
          {billingInfoStatus === "error" && (
            <p className="font-body text-sm">
              {tr(
                "Error fetching billing data, please refresh page to try again",
              )}
            </p>
          )}

          {/* Main UI */}
          {billingInfoStatus === "pending" && (
            <div className="flex flex-col items-start w-full">
              {/* Plan cards */}
              <div className="flex flex-col md:flex-row gap-8 w-full">
                <div className="w-full md:w-1/2 flex flex-col rounded-2xl border-2 border-border bg-card p-8">
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="h-14 w-40 mt-6" />
                  <Skeleton className="h-4 w-32 mt-2" />
                  <div className="flex flex-col gap-3 mt-8 pt-8 border-t border-border">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-4 w-5/6" />
                  </div>
                </div>
                <div className="w-full md:w-1/2 flex flex-col rounded-2xl border-2 border-border bg-card p-8">
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="h-14 w-40 mt-6" />
                  <Skeleton className="h-4 w-32 mt-2" />
                  <div className="flex flex-col gap-3 mt-8 pt-8 border-t border-border">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-4 w-5/6" />
                  </div>
                  <Skeleton className="h-9 w-40 mt-8" />
                </div>
              </div>
            </div>
          )}
          {billingInfoStatus === "success" && (
            <div className="flex flex-col items-start w-full">
              {/* Plan Cards */}
              <div className="flex flex-col md:flex-row gap-8 w-full">
                {/* Free plan card */}
                {billingInfo?.plan === "free" && (
                  <section className="w-full md:w-1/2 flex flex-col rounded-2xl border-2 border-border bg-card text-card-foreground p-8">
                    <div className="flex items-center justify-between gap-4">
                      <h2 className="font-display text-2xl">{tr("Free")}</h2>
                      {showCurrentPlanBadge()}
                    </div>
                    <p className="mt-6 flex items-baseline gap-2 font-display">
                      <span className="text-6xl">$0</span>{" "}
                      <span className="text-lg text-muted-foreground">
                        {tr("per month")}
                      </span>
                    </p>
                    <p className="mt-2 font-body text-muted-foreground">
                      {FREE_GB} {tr("GB of data")}
                    </p>
                    <ul className="mt-8 pt-8 border-t border-border space-y-3 font-body">
                      <li>
                        {tr("Data:")}{" "}
                        <span className="font-semibold">
                          {formatDataLine(tr, billingInfo)}
                        </span>
                      </li>
                      {(billingInfo?.token_credits_used ?? 0) > 0 && (
                        <li>
                          {tr("Token credits:")}{" "}
                          <span className="font-semibold">
                            {formatTokenCreditsLine(tr, billingInfo)}
                          </span>
                        </li>
                      )}
                    </ul>
                  </section>
                )}

                {/* Pro plan card, an upgrade pitch on the free plan and the
                    current plan on pro. Enterprise teams get their own card
                    below instead. */}
                {billingInfo?.plan !== "enterprise" && (
                  <section
                    className={`${billingInfo?.plan === "pro" ? "w-full" : "w-full md:w-1/2"} flex flex-col rounded-2xl border-2 border-primary bg-card text-card-foreground p-8`}
                  >
                    <div className="flex items-center justify-between gap-4">
                      <h2 className="font-display text-2xl">{tr("Pro")}</h2>
                      {billingInfo?.plan === "pro" && showCurrentPlanBadge()}
                    </div>
                    <p className="mt-6 flex items-baseline gap-2 font-display">
                      <span className="text-6xl">
                        ${MINIMUM_PRICE_AFTER_FREE_TIER}
                      </span>{" "}
                      <span className="text-lg text-muted-foreground">
                        {tr("per month")}
                      </span>
                    </p>
                    <p className="mt-2 font-body text-muted-foreground">
                      {INCLUDED_PRO_GB} {tr("GB of data, then $")}
                      {PRICE_PER_GB_MONTH.toFixed(2)} {tr("per GB")}
                    </p>
                    {billingInfo?.plan !== "pro" && (
                      <ul className="mt-8 pt-8 border-t border-border space-y-3 font-body">
                        <PlanFeature>
                          {PRO_RETENTION_DAYS} {tr("days retention")}
                        </PlanFeature>
                        <PlanFeature>
                          {tr("MCP server and Measure Agent")}
                        </PlanFeature>
                        <PlanFeature>
                          {tr(
                            "Agent usage at provider token rates + a percentage markup for compute",
                          )}
                        </PlanFeature>
                      </ul>
                    )}
                    {billingInfo?.plan === "pro" &&
                      currentUserCanChangePlan &&
                      billingInfo.status && (
                        <ul className="mt-8 pt-8 border-t border-border space-y-3 font-body">
                          <li>
                            {tr("Status:")}{" "}
                            <span className="font-semibold capitalize">
                              {billingInfo.status}
                            </span>
                          </li>
                          <li>
                            {tr("Current billing cycle:")}{" "}
                            <span className="font-semibold">
                              {new Date(
                                billingInfo.current_period_start * 1000,
                              ).toLocaleDateString(locale)}{" "}
                              –{" "}
                              {new Date(
                                billingInfo.current_period_end * 1000,
                              ).toLocaleDateString(locale)}
                            </span>
                          </li>
                          {!cancellationScheduled && (
                            <li>
                              {tr("Next invoice:")}{" "}
                              <span className="font-semibold">
                                {new Date(
                                  billingInfo.current_period_end * 1000,
                                ).toLocaleDateString(locale)}
                              </span>
                            </li>
                          )}
                          <li>
                            {tr("Data:")}{" "}
                            <span className="font-semibold">
                              {formatDataLine(tr, billingInfo)}
                            </span>
                          </li>
                          {(billingInfo?.token_credits_used ?? 0) > 0 && (
                            <li>
                              {tr("Token credits:")}{" "}
                              <span className="font-semibold">
                                {formatTokenCreditsLine(tr, billingInfo)}
                              </span>
                            </li>
                          )}
                        </ul>
                      )}
                    <div className="mt-auto pt-8">
                      {billingInfo?.plan === "free" && (
                        <Button
                          className={buttonVariants({ variant: "default" })}
                          onClick={onUpgrade}
                          disabled={!currentUserCanChangePlan || isUpgrading}
                        >
                          {isUpgrading
                            ? tr("Redirecting...")
                            : tr("Upgrade to Pro")}
                        </Button>
                      )}
                      {billingInfo?.plan === "pro" && (
                        <div className="flex flex-col gap-3 items-start">
                          <Button
                            className="w-56"
                            variant={"default"}
                            onClick={onManageBilling}
                            disabled={
                              !currentUserCanChangePlan ||
                              isLoadingPortal ||
                              isDowngrading ||
                              isUndoingDowngrade
                            }
                          >
                            {isLoadingPortal
                              ? tr("Redirecting...")
                              : tr("Manage Billing")}
                          </Button>
                          {cancellationScheduled ? (
                            <Button
                              className="w-56"
                              variant={"default"}
                              onClick={onUndoDowngrade}
                              disabled={
                                !currentUserCanChangePlan ||
                                isUndoingDowngrade ||
                                isLoadingPortal
                              }
                            >
                              {isUndoingDowngrade
                                ? tr("Undoing...")
                                : tr("Undo Cancellation")}
                            </Button>
                          ) : (
                            <Button
                              className="w-56"
                              variant={"destructive"}
                              onClick={() =>
                                setDowngradeConfirmationDialogOpen(true)
                              }
                              disabled={
                                !currentUserCanChangePlan ||
                                isDowngrading ||
                                isLoadingPortal
                              }
                            >
                              {isDowngrading
                                ? tr("Scheduling...")
                                : tr("Downgrade to Free")}
                            </Button>
                          )}
                          {cancellationScheduled &&
                            billingInfo.current_period_end && (
                              <p className="font-body text-sm text-muted-foreground pt-2">
                                {tr("Cancellation scheduled for")}{" "}
                                {new Date(
                                  billingInfo.current_period_end * 1000,
                                ).toLocaleDateString(locale)}
                              </p>
                            )}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {/* Enterprise plan card. It shows no price because the terms,
                    including retention and plan length, are whatever the
                    enterprise plan in Autumn was configured with. */}
                {billingInfo?.plan === "enterprise" && (
                  <section className="w-full flex flex-col rounded-2xl border-2 border-primary bg-card text-card-foreground p-8">
                    <div className="flex items-center justify-between gap-4">
                      <h2 className="font-display text-2xl">
                        {tr("Enterprise")}
                      </h2>
                      {showCurrentPlanBadge()}
                    </div>
                    <ul className="mt-8 pt-8 border-t border-border space-y-3 font-body">
                      <li>
                        {tr("Data:")}{" "}
                        <span className="font-semibold">
                          {formatDataLine(tr, billingInfo)}
                        </span>
                      </li>
                      {(billingInfo?.token_credits_used ?? 0) > 0 ? (
                        <li>
                          {tr("Token credits:")}{" "}
                          <span className="font-semibold">
                            {formatTokenCreditsLine(tr, billingInfo)}
                          </span>
                        </li>
                      ) : null}
                      {billingInfo?.retention_days ? (
                        <li>
                          {tr("Retention:")}{" "}
                          <span className="font-semibold">
                            {billingInfo.retention_days} {tr("days")}
                          </span>
                        </li>
                      ) : null}
                      {billingInfo?.current_period_start &&
                      billingInfo?.current_period_end ? (
                        <li>
                          {tr("Plan period:")}{" "}
                          <span className="font-semibold">
                            {new Date(
                              billingInfo.current_period_start * 1000,
                            ).toLocaleDateString(locale)}{" "}
                            –{" "}
                            {new Date(
                              billingInfo.current_period_end * 1000,
                            ).toLocaleDateString(locale)}
                          </span>
                        </li>
                      ) : null}
                    </ul>
                    <div className="mt-auto pt-8">
                      <Button
                        className="w-56"
                        variant={"default"}
                        onClick={onManageBilling}
                        disabled={!currentUserCanChangePlan || isLoadingPortal}
                      >
                        {isLoadingPortal
                          ? tr("Redirecting...")
                          : tr("Manage Billing")}
                      </Button>
                    </div>
                  </section>
                )}
              </div>

              {billingInfo?.plan !== "enterprise" && (
                <p
                  className={`text-sm text-card-foreground font-body mt-8 p-4 w-full text-center`}
                >
                  {tr("Have large data volumes or need custom retention?")}{" "}
                  <Link
                    href="mailto:hello@measure.sh"
                    className={underlineLinkStyle}
                  >
                    {tr("Contact us")}
                  </Link>{" "}
                  {tr("for personalised plans.")}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <DangerConfirmationDialog
        body={
          <div className="font-body">
            <p>
              {tr("Are you sure you want to downgrade to the")}{" "}
              <span className="font-display font-bold">{tr("Free")}</span>{" "}
              {tr("plan?")}
            </p>
            <ul className="list-disc list-inside pt-2 text-sm">
              <li>
                {tr(
                  "Pro stays active until the end of the current billing cycle",
                )}
              </li>
              <li>{tr("At cycle end, you'll be moved to the Free plan")}</li>
              <li>
                {tr("App retention will be reset to")} {FREE_RETENTION_DAYS}{" "}
                {tr("days")}
              </li>
              <li>
                {tr("Data will be limited to")} {FREE_GB} {tr("GB per month")}
              </li>
              <li>{tr("You will lose access to Measure Agent")}</li>
              <li>{tr("You can undo this anytime before the cycle ends")}</li>
            </ul>
          </div>
        }
        open={downgradeConfirmationDialogOpen}
        affirmativeText={tr("Yes, schedule cancellation")}
        cancelText={tr("Cancel")}
        onAffirmativeAction={() => {
          setDowngradeConfirmationDialogOpen(false);
          onDowngrade();
        }}
        onCancelAction={() => setDowngradeConfirmationDialogOpen(false)}
      />
    </div>
  );
}

function showCurrentPlanBadge() {
  return (
    <div className="bg-primary text-primary-foreground text-xs font-display px-2 py-1 rounded">
      <Message id={"Current Plan"} />
    </div>
  );
}
