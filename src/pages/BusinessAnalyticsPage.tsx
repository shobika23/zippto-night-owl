import { useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Search,
  Sparkles,
} from "lucide-react";
import type { AnalyticsSnapshot, BusinessQuestionResult } from "../types/analytics";
import { exportExecutivePdf, exportQuestionsCsv } from "../lib/exportUtils";
import { formatINR, formatINRCompact, formatNumber, formatPct } from "../lib/formatters";

interface BusinessAnalyticsPageProps {
  snapshot: AnalyticsSnapshot;
}

const CATEGORIES = [
  "All",
  "Data Quality",
  "Growth & Revenue",
  "Operations & SLA",
  "Unit Economics",
  "Customer",
  "Experiment",
] as const;

type CompareMetricKey = "aov" | "onTime" | "cm" | "refund" | "repeat";

const COMPARE_TABS: Array<{ id: CompareMetricKey; label: string; questionTag: string }> = [
  { id: "aov", label: "AOV", questionTag: "Q4" },
  { id: "onTime", label: "On-Time %", questionTag: "Q5" },
  { id: "cm", label: "CM / Order", questionTag: "Q6" },
  { id: "repeat", label: "Repeat %", questionTag: "Q8" },
  { id: "refund", label: "Refund %", questionTag: "Q9" },
];

export function BusinessAnalyticsPage({ snapshot }: BusinessAnalyticsPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [search, setSearch] = useState("");
  const [expandedNums, setExpandedNums] = useState<number[]>([6]);
  const [queryTabByNum, setQueryTabByNum] = useState<
    Record<number, "sql" | "pandas" | "formula">
  >({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [aiNotes, setAiNotes] = useState<Record<number, string>>({});
  const [aiLoading, setAiLoading] = useState<Record<number, boolean>>({});
  const [aiErrors, setAiErrors] = useState<Record<number, string>>({});
  const [compareMetric, setCompareMetric] = useState<CompareMetricKey>("cm");
  const [expChartMode, setExpChartMode] = useState<"orders_per_user" | "conversion">("orders_per_user");
  const cardRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const { cleaning, kpis, cities, experiment, costConfig, appliedFilters } = snapshot;

  const isDefaultScope =
    appliedFilters.period === "since_launch" &&
    appliedFilters.timeWindow === "all" &&
    appliedFilters.city === "ALL" &&
    appliedFilters.experimentGroup === "all";

  const datasetStatus = useMemo(
    () => [
      {
        label: "orders.csv",
        loaded: cleaning.rawOrderRows > 0,
        detail: `${formatNumber(cleaning.cleanedDeliveredOrders)} delivered`,
      },
      {
        label: "customers.csv",
        loaded: snapshot.customerAnalytics.audit.hasCustomersFile,
        detail: snapshot.customerAnalytics.audit.hasCustomersFile
          ? `${formatNumber(snapshot.customerAnalytics.audit.totalUniqueCustomersInFile)} unique`
          : "Inferred from orders",
      },
      {
        label: "stores.csv",
        loaded: snapshot.storeAnalytics.audit.hasStoresFile,
        detail: snapshot.storeAnalytics.audit.hasStoresFile
          ? `${formatNumber(snapshot.storeAnalytics.audit.nightEnabledStoresInScope)} night-enabled`
          : "Inferred from orders",
      },
      {
        label: "riders.csv",
        loaded: snapshot.riderAnalytics.audit.hasRidersFile,
        detail: snapshot.riderAnalytics.audit.hasRidersFile
          ? `${formatNumber(snapshot.riderAnalytics.audit.totalUniqueRidersInFile)} riders`
          : "Inferred from orders",
      },
      {
        label: "experiment_assignment.csv",
        loaded: experiment.hasExperimentData,
        detail: experiment.hasExperimentData
          ? `${formatNumber(experiment.audit.totalUniqueAssignedUsers)} assigned`
          : "Not uploaded",
      },
      {
        label: "cost_sheet.json",
        loaded: Boolean(costConfig.sourceFileName),
        detail: `${(costConfig.grossMarginRate * 100).toFixed(0)}% GM · ₹${costConfig.packagingCostPerOrder} pkg`,
      },
      {
        label: "cost_rider_by_hour.csv",
        loaded: snapshot.riderCostAudit.hasCostRiderFile,
        detail: snapshot.riderCostAudit.hasCostRiderFile
          ? `${snapshot.riderCostAudit.hoursCovered}/24 hrs covered`
          : "Fallback rate",
      },
    ],
    [snapshot, cleaning, experiment, costConfig]
  );

  const loadedDatasetCount = datasetStatus.filter((d) => d.loaded).length;

  const sortedCitiesByNetGmv = useMemo(
    () => [...cities].sort((a, b) => b.netGmv - a.netGmv),
    [cities]
  );

  const nightCitiesSortedByCm = useMemo(
    () =>
      cities
        .filter((c) => c.nightOrders > 0)
        .sort((a, b) => a.nightCmPerOrder - b.nightCmPerOrder),
    [cities]
  );

  const worstNightCity = nightCitiesSortedByCm[0] || null;
  const topCity = sortedCitiesByNetGmv[0] || null;
  const negativeNightCities = nightCitiesSortedByCm.filter((c) => c.nightCmPerOrder < 0);

  const compareChartData = useMemo(() => {
    const map: Record<
      CompareMetricKey,
      { label: string; night: number; day: number; format: (v: number) => string }
    > = {
      aov: {
        label: "Average Order Value (INR)",
        night: Number(kpis.nightAov.toFixed(2)),
        day: Number(kpis.dayAov.toFixed(2)),
        format: (v) => formatINR(v, 2),
      },
      onTime: {
        label: "On-Time Delivery %",
        night: Number(kpis.nightOnTimePct.toFixed(2)),
        day: Number(kpis.dayOnTimePct.toFixed(2)),
        format: (v) => formatPct(v, 2),
      },
      cm: {
        label: "Contribution Margin / Order (INR)",
        night: Number(kpis.nightCmPerOrder.toFixed(2)),
        day: Number(kpis.dayCmPerOrder.toFixed(2)),
        format: (v) => formatINR(v, 2),
      },
      repeat: {
        label: "Customer Repeat Rate % (2+ Orders)",
        night: Number(kpis.nightRepeatRatePct.toFixed(2)),
        day: Number(kpis.dayRepeatRatePct.toFixed(2)),
        format: (v) => formatPct(v, 2),
      },
      refund: {
        label: "Refund Rate % of GMV",
        night: Number(kpis.nightRefundRatePct.toFixed(2)),
        day: Number(kpis.dayRefundRatePct.toFixed(2)),
        format: (v) => formatPct(v, 2),
      },
    };
    const active = map[compareMetric];
    return {
      title: active.label,
      format: active.format,
      rows: [
        { window: "Night (00:00–04:00)", value: active.night, fill: "#7C5CFF" },
        { window: "Day (04:00–24:00)", value: active.day, fill: "#5EA8FF" },
      ],
    };
  }, [compareMetric, kpis]);

  const experimentChartData = useMemo(() => {
    if (!experiment.hasExperimentData) return [];
    if (expChartMode === "orders_per_user") {
      return [
        {
          group: "Free Delivery",
          value: Number(experiment.freeDelivery.nightOrdersPerAssignedUser.toFixed(4)),
          orders: experiment.freeDelivery.nightOrders,
          users: experiment.freeDelivery.assignedUsers,
          fill: "#7C5CFF",
        },
        {
          group: "Control",
          value: Number(experiment.control.nightOrdersPerAssignedUser.toFixed(4)),
          orders: experiment.control.nightOrders,
          users: experiment.control.assignedUsers,
          fill: "#5EA8FF",
        },
      ];
    }
    return [
      {
        group: "Free Delivery",
        value: Number(experiment.freeDelivery.conversionRatePct.toFixed(2)),
        orders: experiment.freeDelivery.activeNightUsers,
        users: experiment.freeDelivery.assignedUsers,
        fill: "#7C5CFF",
      },
      {
        group: "Control",
        value: Number(experiment.control.conversionRatePct.toFixed(2)),
        orders: experiment.control.activeNightUsers,
        users: experiment.control.assignedUsers,
        fill: "#5EA8FF",
      },
    ];
  }, [experiment, expChartMode]);

  const kpiCards = useMemo(
    () => [
      {
        qNum: 1,
        label: "Q1 · Delivered (16 wks)",
        value: formatNumber(cleaning.cleanedDeliveredOrders),
        sub: `${formatNumber(cleaning.rawOrderRows)} raw rows`,
        accent: "text-[#F4F7FF]",
      },
      {
        qNum: 2,
        label: "Q2 · Net GMV (Top City)",
        value: topCity ? formatINRCompact(topCity.netGmv) : "—",
        sub: topCity ? `${topCity.city} · Total ${formatINRCompact(kpis.netGmv)}` : "No cities",
        accent: "text-[#5EA8FF]",
      },
      {
        qNum: 3,
        label: "Q3 · Night Order Share",
        value: formatPct(kpis.nightOrderSharePct, 2),
        sub: `${formatNumber(kpis.nightOrders)} of ${formatNumber(kpis.totalOrders)}`,
        accent: "text-[#A78BFA]",
      },
      {
        qNum: 4,
        label: "Q4 · Night / Day AOV",
        value: formatINR(kpis.nightAov, 0),
        sub: `Day ${formatINR(kpis.dayAov, 0)}`,
        accent: "text-[#F4F7FF]",
      },
      {
        qNum: 5,
        label: "Q5 · Night On-Time SLA",
        value: formatPct(kpis.nightOnTimePct, 1),
        sub: `Day ${formatPct(kpis.dayOnTimePct, 1)}`,
        accent: kpis.nightOnTimePct >= kpis.dayOnTimePct ? "text-[#4ADE80]" : "text-[#FBBF24]",
      },
      {
        qNum: 6,
        label: "Q6 · Night CM / Order",
        value: formatINR(kpis.nightCmPerOrder, 2),
        sub: `Day ${formatINR(kpis.dayCmPerOrder, 2)}`,
        accent: kpis.nightCmPerOrder >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]",
      },
      {
        qNum: 7,
        label: "Q7 · Worst Night City",
        value: worstNightCity ? worstNightCity.city : "—",
        sub: worstNightCity ? `${formatINR(worstNightCity.nightCmPerOrder, 2)}/ord` : "No night orders",
        accent: "text-[#FB7185]",
      },
      {
        qNum: 8,
        label: "Q8 · Night Repeat Rate",
        value: formatPct(kpis.nightRepeatRatePct, 2),
        sub: `${formatNumber(kpis.nightRepeatCustomers)} / ${formatNumber(kpis.nightCustomers)}`,
        accent: "text-[#A78BFA]",
      },
      {
        qNum: 9,
        label: "Q9 · Night Refund Rate",
        value: formatPct(kpis.nightRefundRatePct, 2),
        sub: `Day ${formatPct(kpis.dayRefundRatePct, 2)}`,
        accent: kpis.nightRefundRatePct > kpis.dayRefundRatePct ? "text-[#FBBF24]" : "text-[#4ADE80]",
      },
      {
        qNum: 10,
        label: "Q10 · Duplicates Removed",
        value: formatNumber(cleaning.duplicateRowsRemoved),
        sub: `${formatPct(
          cleaning.rawOrderRows > 0
            ? (cleaning.duplicateRowsRemoved / cleaning.rawOrderRows) * 100
            : 0,
          2
        )} of raw`,
        accent: "text-[#F4F7FF]",
      },
      {
        qNum: 11,
        label: "Q11 · Raw UTC Rows",
        value: formatNumber(cleaning.rawUtcRows),
        sub: "Shifted +05:30 to IST",
        accent: "text-[#5EA8FF]",
      },
      {
        qNum: 12,
        label: "Q12 · Experiment Lift",
        value: experiment.hasExperimentData
          ? `${experiment.liftPct >= 0 ? "+" : ""}${experiment.liftPct.toFixed(2)}%`
          : "N/A",
        sub: experiment.hasExperimentData
          ? `${experiment.statisticallySignificant ? "Sig." : "Not sig."} · ${formatPct(
              experiment.conversionLiftPct,
              1
            )} conv lift`
          : "Upload assignment CSV",
        accent: experiment.hasExperimentData
          ? experiment.liftPct >= 0
            ? "text-[#4ADE80]"
            : "text-[#FB7185]"
          : "text-[#7E8FB6]",
      },
    ],
    [cleaning, kpis, topCity, worstNightCity, experiment]
  );

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.questions.filter((item) => {
      if (selectedCategory !== "All" && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.shortTitle.toLowerCase().includes(q) ||
        item.answerHeadline.toLowerCase().includes(q) ||
        item.insight.toLowerCase().includes(q)
      );
    });
  }, [snapshot.questions, selectedCategory, search]);

  const jumpToQuestion = (qNum: number) => {
    setSelectedCategory("All");
    setSearch("");
    setExpandedNums((prev) => (prev.includes(qNum) ? prev : [...prev, qNum]));
    setTimeout(() => {
      cardRefs.current[qNum]?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
  };

  const toggleQuestion = (qNum: number) => {
    setExpandedNums((prev) =>
      prev.includes(qNum) ? prev.filter((n) => n !== qNum) : [...prev, qNum]
    );
  };

  const allVisibleExpanded =
    filteredQuestions.length > 0 &&
    filteredQuestions.every((q) => expandedNums.includes(q.number));

  const toggleAllVisible = () => {
    if (allVisibleExpanded) {
      setExpandedNums([]);
    } else {
      setExpandedNums(filteredQuestions.map((q) => q.number));
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const runQuestionAi = async (q: BusinessQuestionResult) => {
    setAiLoading((prev) => ({ ...prev, [q.number]: true }));
    setAiErrors((prev) => ({ ...prev, [q.number]: "" }));
    try {
      const resp = await fetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "question",
          questionNumber: q.number,
          focusPrompt: q.question,
          summary: {
            question: q.question,
            calculatedAnswer: q.rawMetric,
            subtext: q.answerSubtext,
            formula: q.formula,
            breakdown: q.breakdown,
            kpis: {
              nightOrders: kpis.nightOrders,
              dayOrders: kpis.dayOrders,
              nightCmPerOrder: kpis.nightCmPerOrder,
              dayCmPerOrder: kpis.dayCmPerOrder,
              zeroOrderStoreNights: kpis.zeroOrderStoreNights,
              nightStoreCost: kpis.nightStoreCost,
              nightRepeatRatePct: kpis.nightRepeatRatePct,
              nightOnTimePct: kpis.nightOnTimePct,
              dayOnTimePct: kpis.dayOnTimePct,
              nightRefundRatePct: kpis.nightRefundRatePct,
              experimentLiftPct: experiment.liftPct,
            },
          },
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Failed to generate AI commentary.");
      }
      setAiNotes((prev) => ({ ...prev, [q.number]: data.analysis }));
    } catch (err: unknown) {
      setAiErrors((prev) => ({
        ...prev,
        [q.number]: err instanceof Error ? err.message : "Error calling AI service.",
      }));
    } finally {
      setAiLoading((prev) => ({ ...prev, [q.number]: false }));
    }
  };

  const slaSpreadPp = kpis.nightOnTimePct - kpis.dayOnTimePct;
  const refundSpreadPp = kpis.nightRefundRatePct - kpis.dayRefundRatePct;

  return (
    <div className="space-y-6">
      {/* Header + Export Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Business Analytics — All 12 Questions
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            Live answers validated against questions.md &amp; README.md — formulas, SQL, Pandas code, interactive charts, and executive synthesis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => exportQuestionsCsv(snapshot)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2C3A64] bg-[#0D1428] px-3.5 py-2 text-xs font-medium text-[#DCE4F7] transition-colors hover:border-[#7C5CFF] hover:text-white whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Answers CSV
          </button>
          <button
            type="button"
            onClick={() => exportExecutivePdf(snapshot)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#7C5CFF] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#8F73FF] whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5" />
            Export Executive PDF
          </button>
        </div>
      </div>

      {/* Scope notice if global filters deviate from official questions.md default */}
      {!isDefaultScope && (
        <div className="flex items-start gap-3 rounded-xl border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-4 py-3 text-xs text-[#FDE68A]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
          <div>
            <span className="font-semibold text-[#FEF3C7]">Active filter notice: </span>
            Official questions.md definitions use <span className="font-mono">Since Launch ({costConfig.launchDateIst}) · All Hours · All Cities · All Groups</span>. Q1, Q10, and Q11 always reflect full 16-week cleaning totals; Q12 always uses all assigned users across free_delivery vs control; Q2–Q9 reflect your active filter selection.
          </div>
        </div>
      )}

      {/* Dataset Integration Status Strip */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#DCE4F7]">
            Integrated Dataset Sources ({loadedDatasetCount}/{datasetStatus.length} loaded)
          </span>
          <span className="font-mono text-[11px] text-[#7E8FB6] tabular-nums">
            Night: 00:00–04:00 IST · Launch: {costConfig.launchDateIst} · GM {(costConfig.grossMarginRate * 100).toFixed(0)}% · Pkg ₹{costConfig.packagingCostPerOrder} · Store ₹{formatNumber(costConfig.nightStoreCostPerNight)}/night
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {datasetStatus.map((ds) => (
            <div
              key={ds.label}
              className="rounded-lg border border-[#17203A] bg-[#090F22] px-3 py-2"
            >
              <div className="flex items-center gap-1.5">
                {ds.loaded ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#4ADE80]" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#FBBF24]" />
                )}
                <span className="truncate font-mono text-[11px] font-medium text-[#E6ECFA]">
                  {ds.label}
                </span>
              </div>
              <div className="mt-1 truncate text-[11px] text-[#7E8FB6] tabular-nums">
                {ds.detail}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Executive Summary Card */}
      <div className="rounded-xl border border-[#2B3B66] bg-[#0D1428] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Executive Summary
          </h3>
          <span className="font-mono text-[11px] text-[#A78BFA] tabular-nums">
            {formatNumber(cleaning.cleanedDeliveredOrders)} clean orders · {cities.length} cities · {cleaning.totalWeeks} weeks
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 text-xs leading-relaxed text-[#CBD5EE] md:grid-cols-3">
          <div className="rounded-lg border border-[#17203A] bg-[#090F22] p-3.5">
            <div className="font-semibold text-[#5EA8FF]">Demand &amp; Revenue</div>
            <p className="mt-1.5">
              Across {cleaning.totalWeeks} weeks, cleaning removed{" "}
              <span className="font-mono text-[#F4F7FF] tabular-nums">
                {formatNumber(cleaning.duplicateRowsRemoved)}
              </span>{" "}
              duplicates and converted{" "}
              <span className="font-mono text-[#F4F7FF] tabular-nums">
                {formatNumber(cleaning.rawUtcRows)}
              </span>{" "}
              UTC timestamps to IST, leaving{" "}
              <span className="font-mono text-[#F4F7FF] tabular-nums">
                {formatNumber(cleaning.cleanedDeliveredOrders)}
              </span>{" "}
              delivered orders. Night Owl accounts for{" "}
              <span className="font-mono text-[#F4F7FF] tabular-nums">
                {formatPct(kpis.nightOrderSharePct, 2)}
              </span>{" "}
              of post-launch orders ({topCity ? `${topCity.city} leads at ${formatINRCompact(topCity.netGmv)} net GMV` : "no city data"}).
            </p>
          </div>

          <div className="rounded-lg border border-[#17203A] bg-[#090F22] p-3.5">
            <div className="font-semibold text-[#FB7185]">Unit Economics &amp; Cost Drag</div>
            <p className="mt-1.5">
              Night orders deliver{" "}
              <span className="font-mono text-[#F4F7FF] tabular-nums">
                {formatINR(kpis.nightCmPerOrder, 2)}
              </span>{" "}
              CM/order vs{" "}
              <span className="font-mono text-[#F4F7FF] tabular-nums">
                {formatINR(kpis.dayCmPerOrder, 2)}
              </span>{" "}
              during day, weighed down by{" "}
              <span className="font-mono text-[#F4F7FF] tabular-nums">
                {formatINRCompact(kpis.nightStoreCost)}
              </span>{" "}
              in fixed night store cost ({formatNumber(kpis.zeroOrderStoreNights)} zero-order store-nights).{" "}
              {worstNightCity
                ? `${worstNightCity.city} is the deepest drag at ${formatINR(
                    worstNightCity.nightCmPerOrder,
                    2
                  )}/order (${negativeNightCities.length} of ${nightCitiesSortedByCm.length} cities negative at night).`
                : "No night order volume in current view."}
            </p>
          </div>

          <div className="rounded-lg border border-[#17203A] bg-[#090F22] p-3.5">
            <div className="font-semibold text-[#A78BFA]">Retention, Quality &amp; Experiment</div>
            <p className="mt-1.5">
              Night repeat rate is{" "}
              <span className="font-mono text-[#F4F7FF] tabular-nums">
                {formatPct(kpis.nightRepeatRatePct, 2)}
              </span>{" "}
              with SLA{" "}
              <span className="font-mono text-[#F4F7FF] tabular-nums">
                {slaSpreadPp >= 0 ? "+" : ""}
                {slaSpreadPp.toFixed(2)} pp
              </span>{" "}
              and refund rate{" "}
              <span className="font-mono text-[#F4F7FF] tabular-nums">
                {refundSpreadPp >= 0 ? "+" : ""}
                {refundSpreadPp.toFixed(2)} pp
              </span>{" "}
              vs day.{" "}
              {experiment.hasExperimentData
                ? `Free delivery lifted night orders/assigned user by ${
                    experiment.liftPct >= 0 ? "+" : ""
                  }${experiment.liftPct.toFixed(2)}% (${
                    experiment.statisticallySignificant ? "statistically significant" : "not significant"
                  }, Welch z = ${experiment.zScore.toFixed(2)}).`
                : "Upload experiment_assignment.csv to evaluate the free-delivery lift."}
            </p>
          </div>
        </div>
      </div>

      {/* 12-Metric Executive KPI Overview Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {kpiCards.map((card) => (
          <button
            key={card.qNum}
            type="button"
            onClick={() => jumpToQuestion(card.qNum)}
            className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-3.5 text-left transition-colors hover:border-[#7C5CFF]"
          >
            <div className="truncate text-[11px] font-medium text-[#7E8FB6]">
              {card.label}
            </div>
            <div className={`mt-1.5 truncate font-mono text-base font-semibold tabular-nums ${card.accent}`}>
              {card.value}
            </div>
            <div className="mt-1 truncate text-[11px] text-[#6D7DA3] tabular-nums">
              {card.sub}
            </div>
          </button>
        ))}
      </div>

      {/* 4 Interactive Charts (2x2 grid) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Chart 1: City Net GMV (Q2) */}
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Q2 · Net GMV by City (Ranked)
              </h3>
              <p className="text-[11px] text-[#7E8FB6]">
                Gross GMV minus linked refunds
              </p>
            </div>
            <button
              type="button"
              onClick={() => jumpToQuestion(2)}
              className="text-[11px] font-medium text-[#A78BFA] hover:text-white whitespace-nowrap shrink-0"
            >
              View Formula
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sortedCitiesByNetGmv}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
              >
                <CartesianGrid stroke="#17203A" strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: "#7E8FB6", fontSize: 11 }}
                  tickFormatter={(v) => formatINRCompact(Number(v))}
                />
                <YAxis
                  type="category"
                  dataKey="city"
                  width={90}
                  tick={{ fill: "#CBD5EE", fontSize: 11 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#090F22",
                    borderColor: "#243258",
                    borderRadius: 8,
                    fontSize: 12,
                    color: "#E6ECFA",
                  }}
                  formatter={(value: unknown, _name: unknown, props: { payload?: { gmv?: number; refundGmv?: number; nightSharePct?: number } }) => [
                    `${formatINR(Number(value))} (Gross ${formatINRCompact(props.payload?.gmv || 0)} · Refunds ${formatINRCompact(props.payload?.refundGmv || 0)} · Night ${formatPct(props.payload?.nightSharePct || 0, 1)})`,
                    "Net GMV",
                  ]}
                />
                <Bar dataKey="netGmv" fill="#5EA8FF" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Night vs Day Comparison (Q4/Q5/Q6/Q8/Q9) */}
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Night vs Day Comparison
              </h3>
              <p className="text-[11px] text-[#7E8FB6]">
                {compareChartData.title}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#1E2949] bg-[#070B19] p-0.5">
              {COMPARE_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCompareMetric(t.id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    compareMetric === t.id
                      ? "bg-[#7C5CFF] text-white"
                      : "text-[#95A4C7] hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={compareChartData.rows}
                margin={{ top: 12, right: 20, left: 10, bottom: 4 }}
              >
                <CartesianGrid stroke="#17203A" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="window" tick={{ fill: "#CBD5EE", fontSize: 11 }} />
                <YAxis
                  tick={{ fill: "#7E8FB6", fontSize: 11 }}
                  tickFormatter={(v) =>
                    compareMetric === "aov" || compareMetric === "cm"
                      ? `₹${Number(v).toFixed(0)}`
                      : `${Number(v).toFixed(0)}%`
                  }
                />
                {compareMetric === "cm" && <ReferenceLine y={0} stroke="#475569" strokeWidth={1.5} />}
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#090F22",
                    borderColor: "#243258",
                    borderRadius: 8,
                    fontSize: 12,
                    color: "#E6ECFA",
                  }}
                  formatter={(value: unknown) => [compareChartData.format(Number(value)), compareChartData.title]}
                />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={96}>
                  {compareChartData.rows.map((row) => (
                    <Cell key={row.window} fill={row.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 3: City Night CM / Order (Q7) */}
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Q7 · Night CM / Order by City
              </h3>
              <p className="text-[11px] text-[#7E8FB6]">
                Includes fixed night store cost &amp; zero-order store-nights
              </p>
            </div>
            <button
              type="button"
              onClick={() => jumpToQuestion(7)}
              className="text-[11px] font-medium text-[#A78BFA] hover:text-white whitespace-nowrap shrink-0"
            >
              View Formula
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={nightCitiesSortedByCm}
                margin={{ top: 10, right: 16, left: 10, bottom: 4 }}
              >
                <CartesianGrid stroke="#17203A" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="city" tick={{ fill: "#CBD5EE", fontSize: 11 }} />
                <YAxis
                  tick={{ fill: "#7E8FB6", fontSize: 11 }}
                  tickFormatter={(v) => `₹${Number(v).toFixed(0)}`}
                />
                <ReferenceLine y={0} stroke="#64748B" strokeWidth={1.5} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#090F22",
                    borderColor: "#243258",
                    borderRadius: 8,
                    fontSize: 12,
                    color: "#E6ECFA",
                  }}
                  formatter={(value: unknown, _name: unknown, props: { payload?: { nightOrders?: number; zeroOrderStoreNights?: number } }) => [
                    `${formatINR(Number(value), 2)}/ord (${formatNumber(props.payload?.nightOrders || 0)} orders · ${formatNumber(props.payload?.zeroOrderStoreNights || 0)} 0-ord nights)`,
                    "Night CM / Order",
                  ]}
                />
                <Bar dataKey="nightCmPerOrder" radius={[4, 4, 0, 0]} maxBarSize={56}>
                  {nightCitiesSortedByCm.map((c) => (
                    <Cell
                      key={c.city}
                      fill={c.nightCmPerOrder < 0 ? "#FB7185" : "#22C55E"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 4: Experiment Lift (Q12) */}
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Q12 · Free Delivery vs Control
              </h3>
              <p className="text-[11px] text-[#7E8FB6]">
                {experiment.hasExperimentData
                  ? `Denominator: all assigned users (${formatNumber(experiment.audit.totalUniqueAssignedUsers)})`
                  : "Upload experiment_assignment.csv to compute"}
              </p>
            </div>
            {experiment.hasExperimentData && (
              <div className="flex items-center gap-1 rounded-lg border border-[#1E2949] bg-[#070B19] p-0.5">
                <button
                  type="button"
                  onClick={() => setExpChartMode("orders_per_user")}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    expChartMode === "orders_per_user"
                      ? "bg-[#7C5CFF] text-white"
                      : "text-[#95A4C7] hover:text-white"
                  }`}
                >
                  Orders / User
                </button>
                <button
                  type="button"
                  onClick={() => setExpChartMode("conversion")}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    expChartMode === "conversion"
                      ? "bg-[#7C5CFF] text-white"
                      : "text-[#95A4C7] hover:text-white"
                  }`}
                >
                  Conversion %
                </button>
              </div>
            )}
          </div>
          {experiment.hasExperimentData ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={experimentChartData}
                  margin={{ top: 12, right: 20, left: 10, bottom: 4 }}
                >
                  <CartesianGrid stroke="#17203A" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="group" tick={{ fill: "#CBD5EE", fontSize: 11 }} />
                  <YAxis
                    tick={{ fill: "#7E8FB6", fontSize: 11 }}
                    tickFormatter={(v) =>
                      expChartMode === "orders_per_user"
                        ? Number(v).toFixed(3)
                        : `${Number(v).toFixed(1)}%`
                    }
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#090F22",
                      borderColor: "#243258",
                      borderRadius: 8,
                      fontSize: 12,
                      color: "#E6ECFA",
                    }}
                    formatter={(value: unknown, _name: unknown, props: { payload?: { orders?: number; users?: number } }) => [
                      expChartMode === "orders_per_user"
                        ? `${Number(value).toFixed(4)} (${formatNumber(props.payload?.orders || 0)} orders / ${formatNumber(props.payload?.users || 0)} users)`
                        : `${Number(value).toFixed(2)}% (${formatNumber(props.payload?.orders || 0)} buyers / ${formatNumber(props.payload?.users || 0)} users)`,
                      expChartMode === "orders_per_user" ? "Orders / User" : "Conversion Rate",
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: "#95A4C7" }} />
                  <Bar
                    name={expChartMode === "orders_per_user" ? "Night Orders / Assigned User" : "Night Conversion %"}
                    dataKey="value"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={96}
                  >
                    {experimentChartData.map((row) => (
                      <Cell key={row.group} fill={row.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center rounded-lg border border-[#17203A] bg-[#090F22] px-6 text-center text-xs text-[#7E8FB6]">
              No experiment assignment file loaded yet. Upload <span className="mx-1 font-mono text-[#CBD5EE]">experiment_assignment.csv</span> from Data Upload or Experiment Analysis to visualize Free Delivery vs Control lift.
            </div>
          )}
        </div>
      </div>

      {/* Compact 12-Question Executive Answer Table */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              Executive Answer Table (Q1–Q12)
            </h3>
            <p className="text-[11px] text-[#7E8FB6]">
              Click any row to jump directly to its formula, SQL query, Pandas code, and breakdown
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-3 font-medium">Q#</th>
                <th className="py-2 pr-4 font-medium">Topic</th>
                <th className="py-2 pr-4 font-medium">Category</th>
                <th className="py-2 pr-4 text-right font-medium">Calculated Answer</th>
                <th className="py-2 font-medium">Key Context</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {snapshot.questions.map((q) => (
                <tr
                  key={q.number}
                  onClick={() => jumpToQuestion(q.number)}
                  className="cursor-pointer transition-colors hover:bg-[#111933]/70"
                >
                  <td className="py-2.5 pr-3 font-mono font-semibold text-[#A78BFA] whitespace-nowrap">
                    Q{q.number}
                  </td>
                  <td className="py-2.5 pr-4 font-medium text-[#E6ECFA]">
                    {q.shortTitle}
                  </td>
                  <td className="py-2.5 pr-4 text-[#8D9EC4] whitespace-nowrap">
                    {q.category}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono font-semibold text-[#F4F7FF] tabular-nums whitespace-nowrap">
                    {q.answerHeadline}
                  </td>
                  <td className="py-2.5 text-[#7E8FB6]">
                    {q.answerSubtext}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Category tabs, search & expand/collapse */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#1E2949] bg-[#0A1023] p-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? "bg-[#7C5CFF] text-white"
                  : "text-[#95A4C7] hover:text-white"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={toggleAllVisible}
            className="rounded-lg border border-[#1E2949] bg-[#0D1428] px-3 py-1.5 text-xs font-medium text-[#9AAAD0] transition-colors hover:border-[#7C5CFF] hover:text-white whitespace-nowrap shrink-0"
          >
            {allVisibleExpanded ? "Collapse All" : "Expand All"}
          </button>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#6D7DA3]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search questions..."
              className="h-8 w-56 rounded-lg border border-[#1E2949] bg-[#0D1428] pl-8 pr-3 text-xs text-[#E6ECFA] focus:border-[#7C5CFF] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Accordion Cards */}
      <div className="space-y-3">
        {filteredQuestions.map((q) => {
          const isOpen = expandedNums.includes(q.number);
          const activeCodeTab = queryTabByNum[q.number] || "sql";
          const codeText =
            activeCodeTab === "sql"
              ? q.sqlQuery
              : activeCodeTab === "pandas"
                ? q.pandasQuery
                : q.formula;

          return (
            <div
              key={q.number}
              ref={(el) => {
                cardRefs.current[q.number] = el;
              }}
              className="rounded-xl border border-[#1E2949] bg-[#0D1428] transition-colors"
            >
              <button
                type="button"
                onClick={() => toggleQuestion(q.number)}
                className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-[#111933]/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#7E8FB6]">
                    <span className="font-mono font-semibold text-[#A78BFA]">
                      Question {q.number}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{q.category}</span>
                  </div>
                  <div className="mt-1 text-sm font-medium text-[#F1F5FF]">
                    {q.question}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-4 text-right">
                  <div>
                    <div className="font-mono text-sm font-semibold text-[#F4F7FF] tabular-nums sm:text-base">
                      {q.answerHeadline}
                    </div>
                    <div className="hidden text-[11px] text-[#7E8FB6] sm:block">
                      {q.answerSubtext}
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 text-[#8D9EC4]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[#8D9EC4]" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="space-y-4 border-t border-[#1E2949] px-5 py-4">
                  {/* Insight box */}
                  <div className="rounded-lg border border-[#243258] bg-[#090F22] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#C4B5FD]">
                        Business Insight
                      </span>
                      <button
                        type="button"
                        disabled={aiLoading[q.number]}
                        onClick={() => runQuestionAi(q)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#344575] bg-[#121C3A] px-2.5 py-1 text-[11px] font-medium text-[#DCE4F7] transition-colors hover:border-[#7C5CFF] hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="h-3 w-3 text-[#A78BFA]" />
                        {aiLoading[q.number]
                          ? "Analyzing..."
                          : "AI Deep-Dive"}
                      </button>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#CBD5EE]">
                      {q.insight}
                    </p>
                    {aiErrors[q.number] && (
                      <p className="mt-2 text-xs text-[#FB7185]">
                        {aiErrors[q.number]}
                      </p>
                    )}
                    {aiNotes[q.number] && (
                      <div className="mt-3 border-t border-[#1E2949] pt-3 text-xs leading-relaxed whitespace-pre-wrap text-[#DCE4F7]">
                        {aiNotes[q.number]}
                      </div>
                    )}
                  </div>

                  {/* Optional breakdown table */}
                  {q.breakdown && q.breakdown.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                            <th className="py-1.5 pr-4 font-medium">Component</th>
                            <th className="py-1.5 pr-4 text-right font-medium">Value</th>
                            <th className="py-1.5 font-medium">Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#17203A]">
                          {q.breakdown.map((b, idx) => (
                            <tr key={idx}>
                              <td className="py-2 pr-4 text-[#DCE4F7]">{b.label}</td>
                              <td className="py-2 pr-4 text-right font-mono font-medium text-[#F4F7FF] tabular-nums whitespace-nowrap">
                                {b.value}
                              </td>
                              <td className="py-2 text-[#7E8FB6]">{b.note || "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Formula / SQL / Pandas viewer */}
                  <div className="overflow-hidden rounded-lg border border-[#1E2949] bg-[#070B19]">
                    <div className="flex items-center justify-between border-b border-[#1E2949] px-3 py-2">
                      <div className="flex items-center gap-1">
                        {(["sql", "pandas", "formula"] as const).map((tab) => (
                          <button
                            key={tab}
                            type="button"
                            onClick={() =>
                              setQueryTabByNum((prev) => ({
                                ...prev,
                                [q.number]: tab,
                              }))
                            }
                            className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                              activeCodeTab === tab
                                ? "bg-[#232F54] text-[#F1F5FF]"
                                : "text-[#7E8FB6] hover:text-white"
                            }`}
                          >
                            {tab === "sql"
                              ? "SQL Query"
                              : tab === "pandas"
                                ? "Pandas Code"
                                : "Formula"}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(`${q.number}-${activeCodeTab}`, codeText)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#9AAAD0] hover:text-white whitespace-nowrap shrink-0"
                      >
                        {copiedKey === `${q.number}-${activeCodeTab}` ? (
                          <>
                            <Check className="h-3 w-3 text-[#4ADE80]" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="overflow-x-auto p-3.5 font-mono text-[11px] leading-relaxed text-[#CBD5EE]">
                      <code>{codeText}</code>
                    </pre>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
