import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Download,
  Gauge,
  Search,
  Upload,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnalyticsSnapshot } from "../types/analytics";
import { KpiCard } from "../components/KpiCard";
import { ChartTooltip } from "../components/ChartTooltip";
import { exportRiderCostAnalysisCsv } from "../lib/exportUtils";
import {
  formatINR,
  formatINRCompact,
  formatNumber,
  formatPct,
} from "../lib/formatters";

interface RiderCostAnalysisPageProps {
  snapshot: AnalyticsSnapshot | null;
  isProcessing: boolean;
  progress: { stage: string; percent: number; detail?: string } | null;
  error: string | null;
  onUploadFiles: (files: FileList | File[], stayOnCurrentPage?: boolean) => void;
  onMergeCostRiderFile: (file: File) => void;
}

type CityChartMode = "avg_per_order" | "total_cost" | "pct_net_rev";
type HourlyCmMode = "per_order" | "total";
type HourFilter = "all" | "night" | "day";
type CitySortKey =
  | "orders"
  | "riderCost"
  | "avgCostPerOrder"
  | "nightOrders"
  | "nightRiderCost"
  | "nightAvgCost"
  | "dayRiderCost"
  | "dayAvgCost"
  | "nightPremium"
  | "riderPctNetRev"
  | "nightCmPerOrder"
  | "cmPerOrder";

export function RiderCostAnalysisPage({
  snapshot,
  isProcessing,
  progress,
  error,
  onUploadFiles,
  onMergeCostRiderFile,
}: RiderCostAnalysisPageProps) {
  const fullUploadInputRef = useRef<HTMLInputElement>(null);
  const attachCostRiderRef = useRef<HTMLInputElement>(null);

  const [cityChartMode, setCityChartMode] =
    useState<CityChartMode>("avg_per_order");
  const [hourlyCmMode, setHourlyCmMode] = useState<HourlyCmMode>("per_order");
  const [hourFilter, setHourFilter] = useState<HourFilter>("all");
  const [citySearch, setCitySearch] = useState("");
  const [citySortKey, setCitySortKey] = useState<CitySortKey>("riderCost");
  const [citySortDesc, setCitySortDesc] = useState(true);

  // All hooks before any conditional returns
  const cityRows = useMemo(() => {
    if (!snapshot) return [];
    const mapped = snapshot.cities.map((c) => {
      const avgCostPerOrder = c.orders > 0 ? c.riderCost / c.orders : 0;
      const nightAvgCost =
        c.nightOrders > 0 ? c.nightRiderCost / c.nightOrders : 0;
      const dayAvgCost = c.dayOrders > 0 ? c.dayRiderCost / c.dayOrders : 0;
      const riderPctNetRev =
        c.netRevenue > 0 ? (c.riderCost / c.netRevenue) * 100 : 0;
      return {
        city: c.city,
        orders: c.orders,
        riderCost: c.riderCost,
        avgCostPerOrder,
        nightOrders: c.nightOrders,
        nightRiderCost: c.nightRiderCost,
        nightAvgCost,
        dayOrders: c.dayOrders,
        dayRiderCost: c.dayRiderCost,
        dayAvgCost,
        nightPremium:
          c.nightOrders > 0 && c.dayOrders > 0 ? nightAvgCost - dayAvgCost : 0,
        netRevenue: c.netRevenue,
        riderPctNetRev,
        nightCmPerOrder: c.nightCmPerOrder,
        cmPerOrder: c.cmPerOrder,
      };
    });

    const q = citySearch.trim().toLowerCase();
    const filtered = q
      ? mapped.filter((r) => r.city.toLowerCase().includes(q))
      : mapped;

    return [...filtered].sort((a, b) => {
      const diff = a[citySortKey] - b[citySortKey];
      return citySortDesc ? -diff : diff;
    });
  }, [snapshot, citySearch, citySortKey, citySortDesc]);

  const filteredHours = useMemo(() => {
    if (!snapshot) return [];
    if (hourFilter === "night") return snapshot.hourly.filter((h) => h.isNight);
    if (hourFilter === "day") return snapshot.hourly.filter((h) => !h.isNight);
    return snapshot.hourly;
  }, [snapshot, hourFilter]);

  const handleCitySort = (key: CitySortKey) => {
    if (citySortKey === key) setCitySortDesc((d) => !d);
    else {
      setCitySortKey(key);
      setCitySortDesc(key !== "nightCmPerOrder" && key !== "cmPerOrder");
    }
  };

  if (!snapshot) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Rider Cost Analysis
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            Upload your dataset (orders.csv and cost_rider_by_hour.csv, or a full ZIP archive) to analyze hourly rider payouts, Night vs Day premiums, city rider costs, and contribution margin impact.
          </p>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-10 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#7C5CFF]/40 bg-[#7C5CFF]/15 text-[#C4B5FD]">
            <Gauge className="h-6 w-6" />
          </div>
          <h3 className="font-display text-lg font-semibold text-[#F1F5FF]">
            No Dataset Loaded Yet
          </h3>
          <p className="mx-auto mt-2 max-w-xl text-sm text-[#8D9EC4]">
            Every hourly rider rate, spend total, city comparison, and margin deduction is calculated strictly from your uploaded{" "}
            <span className="font-mono text-[#C4B5FD]">
              cost_rider_by_hour.csv
            </span>{" "}
            and <span className="font-mono text-[#C4B5FD]">orders.csv</span>.
          </p>

          <input
            ref={fullUploadInputRef}
            type="file"
            accept=".zip,.csv,.json,.md"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onUploadFiles(e.target.files, true);
              }
              e.target.value = "";
            }}
          />

          <div className="mt-6 flex justify-center">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => fullUploadInputRef.current?.click()}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#7C5CFF] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#6D4DF0] disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              {isProcessing ? "Processing..." : "Upload ZIP or CSV Files"}
            </button>
          </div>

          {isProcessing && progress && (
            <div className="mx-auto mt-5 max-w-md text-left">
              <div className="mb-1 flex justify-between text-xs text-[#A8B6D8]">
                <span>{progress.stage}</span>
                <span className="font-mono tabular-nums">{progress.percent}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[#1B2644]">
                <div
                  className="h-full bg-[#7C5CFF] transition-all"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}
          {error && <p className="mt-4 text-xs text-[#FB7185]">{error}</p>}
        </div>
      </div>
    );
  }

  const { kpis, hourly, riderCostAudit, costConfig } = snapshot;
  const totalCost = kpis.riderCost;
  const avgCostOverall = kpis.totalOrders > 0 ? totalCost / kpis.totalOrders : 0;
  const nightAvgCost =
    kpis.nightOrders > 0 ? kpis.nightRiderCost / kpis.nightOrders : 0;
  const dayAvgCost =
    kpis.dayOrders > 0 ? kpis.dayRiderCost / kpis.dayOrders : 0;
  const nightCostSharePct =
    totalCost > 0 ? (kpis.nightRiderCost / totalCost) * 100 : 0;
  const dayCostSharePct =
    totalCost > 0 ? (kpis.dayRiderCost / totalCost) * 100 : 0;
  const nightPremiumInr =
    kpis.nightOrders > 0 && kpis.dayOrders > 0 ? nightAvgCost - dayAvgCost : 0;
  const nightPremiumPct =
    dayAvgCost > 0 && kpis.nightOrders > 0
      ? ((nightAvgCost - dayAvgCost) / dayAvgCost) * 100
      : 0;
  const riderPctNetRev =
    kpis.netRevenue > 0 ? (totalCost / kpis.netRevenue) * 100 : 0;
  const nightRiderPctNetRev =
    kpis.nightNetRevenue > 0
      ? (kpis.nightRiderCost / kpis.nightNetRevenue) * 100
      : 0;
  const dayRiderPctNetRev =
    kpis.dayNetRevenue > 0 ? (kpis.dayRiderCost / kpis.dayNetRevenue) * 100 : 0;

  const activeHours = hourly.filter((h) => h.orders > 0);
  const peakCostHour = activeHours.reduce(
    (best, h) =>
      !best || h.riderCostPerOrder > best.riderCostPerOrder ? h : best,
    null as (typeof hourly)[number] | null
  );

  const matchedFromTable =
    riderCostAudit.ordersMatchedCityHour + riderCostAudit.ordersMatchedHour;

  const cityChartData = cityRows.map((c) => ({
    city: c.city,
    nightAvgCost: Number(c.nightAvgCost.toFixed(2)),
    dayAvgCost: Number(c.dayAvgCost.toFixed(2)),
    nightRiderCost: Math.round(c.nightRiderCost),
    dayRiderCost: Math.round(c.dayRiderCost),
    riderPctNetRev: Number(c.riderPctNetRev.toFixed(2)),
  }));

  const hourlyCmChartData = hourly.map((h) => ({
    label: h.label,
    isNight: h.isNight,
    riderCost:
      hourlyCmMode === "per_order"
        ? Number(h.riderCostPerOrder.toFixed(2))
        : Math.round(h.riderCostTotal),
    netRevenue:
      hourlyCmMode === "per_order"
        ? h.orders > 0
          ? Number((h.netRevenue / h.orders).toFixed(2))
          : 0
        : Math.round(h.netRevenue),
    cm:
      hourlyCmMode === "per_order"
        ? Number(h.cmPerOrder.toFixed(2))
        : Math.round(h.cmTotal),
  }));

  return (
    <div className="space-y-6">
      {/* Header + Actions */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Rider Cost Analysis (Hourly &amp; City Payouts)
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            Matches every cleaned delivered order once to{" "}
            <span className="font-mono text-[#DCE4F7]">
              cost_rider_by_hour.csv
            </span>{" "}
            (zero duplication) and feeds directly into Night, Day, and City Contribution Margin calculations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={attachCostRiderRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onMergeCostRiderFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => attachCostRiderRef.current?.click()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#2B3B66] bg-[#121B36] px-3.5 py-2 text-xs font-medium text-[#DCE4F7] transition hover:border-[#7C5CFF]/60 hover:bg-[#192547] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5 text-[#A78BFA]" />
            {riderCostAudit.hasCostRiderFile
              ? "Replace cost_rider_by_hour.csv"
              : "Attach cost_rider_by_hour.csv"}
          </button>
          <button
            type="button"
            onClick={() => exportRiderCostAnalysisCsv(snapshot)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#2B3B66] bg-[#121B36] px-3.5 py-2 text-xs font-medium text-[#DCE4F7] transition hover:border-[#5EA8FF]/60 hover:bg-[#192547]"
          >
            <Download className="h-3.5 w-3.5 text-[#5EA8FF]" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Warning banner when file missing or incomplete */}
      {(!riderCostAudit.hasCostRiderFile ||
        riderCostAudit.missingHours.length > 0) && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-3 text-xs text-[#FDE68A]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
          <div>
            {!riderCostAudit.hasCostRiderFile ? (
              <span>
                <span className="font-semibold">cost_rider_by_hour.csv not attached.</span>{" "}
                Using fallback rate of ₹{costConfig.defaultRiderCostPerOrder}/order (unless orders.csv has an explicit rider_cost column). Attach{" "}
                <span className="font-mono font-semibold">cost_rider_by_hour.csv</span>{" "}
                for exact hourly payouts.
              </span>
            ) : (
              <span>
                Hourly rate table covers{" "}
                <span className="font-semibold">
                  {riderCostAudit.hoursCovered}/24 hours
                </span>
                . Missing hour(s):{" "}
                <span className="font-mono">
                  {riderCostAudit.missingHours.join(", ")}
                </span>{" "}
                (falling back to ₹{costConfig.defaultRiderCostPerOrder}/order where absent).
              </span>
            )}
          </div>
        </div>
      )}

      {isProcessing && progress && (
        <div className="rounded-lg border border-[#7C5CFF]/40 bg-[#7C5CFF]/10 px-4 py-3 text-xs text-[#DCE4F7]">
          <div className="flex items-center justify-between gap-2">
            <span>{progress.stage}</span>
            <span className="font-mono tabular-nums">{progress.percent}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#1B2644]">
            <div
              className="h-full bg-[#7C5CFF] transition-all"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#FB7185]/40 bg-[#FB7185]/10 px-4 py-3 text-xs text-[#FDA4AF]">
          {error}
        </div>
      )}

      {/* KPI Row 1: Spend & Night vs Day */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Rider Cost"
          value={formatINRCompact(totalCost)}
          secondary={`${formatNumber(kpis.totalOrders)} orders`}
          comparison={`${formatINR(totalCost)}`}
        />
        <KpiCard
          label="Avg Rider Cost / Order"
          value={formatINR(avgCostOverall, 2)}
          secondary={`Night: ${formatINR(nightAvgCost, 2)}`}
          comparison={`Day: ${formatINR(dayAvgCost, 2)}`}
        />
        <KpiCard
          label="Night Rider Cost (00–04 IST)"
          value={formatINRCompact(kpis.nightRiderCost)}
          tone="night"
          secondary={`${formatPct(nightCostSharePct, 1)} of spend`}
          comparison={`${formatINR(nightAvgCost, 2)} / ord`}
        />
        <KpiCard
          label="Day Rider Cost (04–24 IST)"
          value={formatINRCompact(kpis.dayRiderCost)}
          secondary={`${formatPct(dayCostSharePct, 1)} of spend`}
          comparison={`${formatINR(dayAvgCost, 2)} / ord`}
        />
      </div>

      {/* KPI Row 2: Premium, Peak Hour, Net Rev Share, Coverage */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Night vs Day Cost Premium"
          value={`${nightPremiumInr >= 0 ? "+" : ""}${formatINR(nightPremiumInr, 2)}`}
          tone={nightPremiumInr > 0 ? "warning" : "positive"}
          secondary={`${nightPremiumPct >= 0 ? "+" : ""}${nightPremiumPct.toFixed(1)}% per order`}
        />
        <KpiCard
          label="Peak Cost Hour (IST)"
          value={peakCostHour ? peakCostHour.label : "—"}
          secondary={
            peakCostHour
              ? `${formatINR(peakCostHour.riderCostPerOrder, 2)} / ord`
              : "No active orders"
          }
          comparison={
            peakCostHour
              ? formatINRCompact(peakCostHour.riderCostTotal)
              : undefined
          }
        />
        <KpiCard
          label="Rider Cost % of Net Rev"
          value={formatPct(riderPctNetRev, 1)}
          secondary={`Night: ${formatPct(nightRiderPctNetRev, 1)}`}
          comparison={`Day: ${formatPct(dayRiderPctNetRev, 1)}`}
        />
        <KpiCard
          label="Hourly Rate Table Coverage"
          value={`${riderCostAudit.hoursCovered} / 24 hrs`}
          tone={riderCostAudit.hoursCovered === 24 ? "positive" : "warning"}
          secondary={`${formatNumber(riderCostAudit.uniqueRates)} unique rates`}
          comparison={`${formatNumber(riderCostAudit.duplicateRowsRemoved)} dupes dropped`}
        />
      </div>

      {/* Attribution & Deduplication Audit Strip */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Rider Cost Source &amp; Deduplication Audit
          </h3>
          <span className="font-mono text-[11px] text-[#7E8FB6]">
            {riderCostAudit.hasCostRiderFile
              ? riderCostAudit.fileName
              : "Fallback default rate"}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Raw Sheet Rows</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#F1F5FF] tabular-nums">
              {formatNumber(riderCostAudit.rawRows)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Duplicates Removed</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#DCE4F7] tabular-nums">
              {formatNumber(riderCostAudit.duplicateRowsRemoved)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Invalid Rows Skipped</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#FBBF24] tabular-nums">
              {formatNumber(riderCostAudit.invalidRows)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Matched via Table</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#4ADE80] tabular-nums">
              {formatNumber(matchedFromTable)}
            </p>
            <p className="text-[10px] text-[#7E8FB6] tabular-nums">
              {riderCostAudit.ordersMatchedCityHour > 0
                ? `${formatNumber(riderCostAudit.ordersMatchedCityHour)} city+hr · `
                : ""}
              {formatNumber(riderCostAudit.ordersMatchedHour)} hr
            </p>
          </div>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Explicit in Orders</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#5EA8FF] tabular-nums">
              {formatNumber(riderCostAudit.ordersMatchedExplicit)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Fallback Rate Orders</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#9AAAD0] tabular-nums">
              {formatNumber(riderCostAudit.ordersFallbackDefault)}
            </p>
          </div>
        </div>
      </div>

      {/* Night vs Day Comparison Summary Table */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <h3 className="mb-4 font-display text-sm font-semibold text-[#F1F5FF]">
          Night vs Day Rider Cost &amp; Margin Impact
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-4 font-medium">Window</th>
                <th className="py-2 pr-4 text-right font-medium">Orders</th>
                <th className="py-2 pr-4 text-right font-medium">Total Rider Cost</th>
                <th className="py-2 pr-4 text-right font-medium">Spend Share %</th>
                <th className="py-2 pr-4 text-right font-medium">Avg Cost / Ord</th>
                <th className="py-2 pr-4 text-right font-medium">Net Revenue</th>
                <th className="py-2 pr-4 text-right font-medium">Rider % of Net Rev</th>
                <th className="py-2 pr-4 text-right font-medium">CM Total</th>
                <th className="py-2 text-right font-medium">CM / Order</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              <tr className="bg-[#7C5CFF]/10">
                <td className="py-2.5 pr-4 font-medium text-[#C4B5FD]">
                  Night (00:00–04:00 IST)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatNumber(kpis.nightOrders)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono font-semibold text-[#F1F5FF] tabular-nums">
                  {formatINR(kpis.nightRiderCost)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatPct(nightCostSharePct, 2)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono font-semibold text-[#C4B5FD] tabular-nums">
                  {formatINR(nightAvgCost, 2)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(kpis.nightNetRevenue)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#FBBF24] tabular-nums">
                  {formatPct(nightRiderPctNetRev, 2)}
                </td>
                <td
                  className={`py-2.5 pr-4 text-right font-mono tabular-nums ${
                    kpis.nightCmTotal >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {formatINR(kpis.nightCmTotal)}
                </td>
                <td
                  className={`py-2.5 text-right font-mono font-semibold tabular-nums ${
                    kpis.nightCmPerOrder >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {formatINR(kpis.nightCmPerOrder, 2)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#5EA8FF]">
                  Day (04:00–24:00 IST)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatNumber(kpis.dayOrders)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono font-semibold text-[#F1F5FF] tabular-nums">
                  {formatINR(kpis.dayRiderCost)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatPct(dayCostSharePct, 2)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono font-semibold text-[#5EA8FF] tabular-nums">
                  {formatINR(dayAvgCost, 2)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(kpis.dayNetRevenue)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatPct(dayRiderPctNetRev, 2)}
                </td>
                <td
                  className={`py-2.5 pr-4 text-right font-mono tabular-nums ${
                    kpis.dayCmTotal >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {formatINR(kpis.dayCmTotal)}
                </td>
                <td
                  className={`py-2.5 text-right font-mono font-semibold tabular-nums ${
                    kpis.dayCmPerOrder >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {formatINR(kpis.dayCmPerOrder, 2)}
                </td>
              </tr>
              <tr className="bg-[#0B1226] font-semibold">
                <td className="py-2.5 pr-4 text-[#F4F7FF]">Combined Total</td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatNumber(kpis.totalOrders)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(totalCost)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  100.00%
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(avgCostOverall, 2)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(kpis.netRevenue)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatPct(riderPctNetRev, 2)}
                </td>
                <td
                  className={`py-2.5 pr-4 text-right font-mono tabular-nums ${
                    kpis.contributionMarginTotal >= 0
                      ? "text-[#4ADE80]"
                      : "text-[#FB7185]"
                  }`}
                >
                  {formatINR(kpis.contributionMarginTotal)}
                </td>
                <td
                  className={`py-2.5 text-right font-mono tabular-nums ${
                    kpis.contributionMarginPerOrder >= 0
                      ? "text-[#4ADE80]"
                      : "text-[#FB7185]"
                  }`}
                >
                  {formatINR(kpis.contributionMarginPerOrder, 2)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts Grid Row 1 */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Rider Cost per Order by Hour (00:00–23:00 IST)
          </h3>
          <p className="mt-0.5 text-[11px] text-[#7E8FB6]">
            Purple bars mark Night Owl hours (00:00–03:59 IST); dashed lines show Night &amp; Day averages.
          </p>
          <div className="mt-3 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={hourly}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#1B2644"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#8D9EC4", fontSize: 10 }}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                  interval={1}
                />
                <YAxis
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₹${v}`}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatINR(v, 2)} />
                  }
                />
                {kpis.nightOrders > 0 && (
                  <ReferenceLine
                    y={nightAvgCost}
                    stroke="#A78BFA"
                    strokeDasharray="4 4"
                  />
                )}
                {kpis.dayOrders > 0 && (
                  <ReferenceLine
                    y={dayAvgCost}
                    stroke="#5EA8FF"
                    strokeDasharray="4 4"
                  />
                )}
                <Bar
                  dataKey="riderCostPerOrder"
                  name="Rider Cost / Order"
                  radius={[3, 3, 0, 0]}
                >
                  {hourly.map((h) => (
                    <Cell
                      key={h.hour}
                      fill={h.isNight ? "#A78BFA" : "#5EA8FF"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Total Rider Spend &amp; Order Volume by Hour
          </h3>
          <p className="mt-0.5 text-[11px] text-[#7E8FB6]">
            Compares hourly total payout (₹) against delivered order volume.
          </p>
          <div className="mt-3 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={hourly}
                margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#1B2644"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#8D9EC4", fontSize: 10 }}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                  interval={1}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatINRCompact(Number(v))}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fill: "#8D9EC4", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      valueFormatter={(v, name) =>
                        String(name).includes("Orders")
                          ? formatNumber(v)
                          : formatINR(v)
                      }
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: 11, color: "#9AAAD0" }} />
                <Bar
                  yAxisId="left"
                  dataKey="riderCostTotal"
                  name="Total Rider Cost"
                  fill="#7C5CFF"
                  radius={[3, 3, 0, 0]}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="orders"
                  name="Delivered Orders"
                  stroke="#4ADE80"
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Grid Row 2 */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              Rider Cost vs Net Revenue &amp; CM by Hour
            </h3>
            <div className="flex items-center gap-1 rounded-lg border border-[#1E2949] bg-[#080E21] p-0.5 text-[11px]">
              {(
                [
                  ["per_order", "Per Order"],
                  ["total", "Total ₹"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setHourlyCmMode(key)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 transition ${
                    hourlyCmMode === key
                      ? "bg-[#7C5CFF] font-medium text-white"
                      : "text-[#8D9EC4] hover:text-[#F1F5FF]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={hourlyCmChartData}
                margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#1B2644"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#8D9EC4", fontSize: 10 }}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                  interval={1}
                />
                <YAxis
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) =>
                    hourlyCmMode === "per_order"
                      ? `₹${v}`
                      : formatINRCompact(Number(v))
                  }
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      valueFormatter={(v) =>
                        formatINR(v, hourlyCmMode === "per_order" ? 2 : 0)
                      }
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: 11, color: "#9AAAD0" }} />
                <ReferenceLine y={0} stroke="#64748B" strokeDasharray="3 3" />
                <Line
                  type="monotone"
                  dataKey="netRevenue"
                  name="Net Revenue"
                  stroke="#5EA8FF"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="riderCost"
                  name="Rider Cost"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="cm"
                  name="Contribution Margin"
                  stroke="#4ADE80"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              City-Wise Rider Cost Comparison
            </h3>
            <div className="flex items-center gap-1 rounded-lg border border-[#1E2949] bg-[#080E21] p-0.5 text-[11px]">
              {(
                [
                  ["avg_per_order", "Avg / Ord"],
                  ["total_cost", "Total ₹"],
                  ["pct_net_rev", "% Net Rev"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCityChartMode(key)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 transition ${
                    cityChartMode === key
                      ? "bg-[#7C5CFF] font-medium text-white"
                      : "text-[#8D9EC4] hover:text-[#F1F5FF]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={cityChartData}
                margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#1B2644"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="city"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) =>
                    cityChartMode === "pct_net_rev"
                      ? `${v}%`
                      : cityChartMode === "avg_per_order"
                        ? `₹${v}`
                        : formatINRCompact(Number(v))
                  }
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      valueFormatter={(v) =>
                        cityChartMode === "pct_net_rev"
                          ? `${v.toFixed(2)}%`
                          : formatINR(
                              v,
                              cityChartMode === "avg_per_order" ? 2 : 0
                            )
                      }
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: 11, color: "#9AAAD0" }} />
                {cityChartMode === "pct_net_rev" ? (
                  <Bar
                    dataKey="riderPctNetRev"
                    name="Rider Cost % of Net Rev"
                    fill="#F59E0B"
                    radius={[4, 4, 0, 0]}
                  />
                ) : cityChartMode === "avg_per_order" ? (
                  <>
                    <Bar
                      dataKey="nightAvgCost"
                      name="Night Avg / Ord"
                      fill="#A78BFA"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="dayAvgCost"
                      name="Day Avg / Ord"
                      fill="#5EA8FF"
                      radius={[4, 4, 0, 0]}
                    />
                  </>
                ) : (
                  <>
                    <Bar
                      dataKey="nightRiderCost"
                      name="Night Total Cost"
                      fill="#A78BFA"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="dayRiderCost"
                      name="Day Total Cost"
                      fill="#5EA8FF"
                      radius={[4, 4, 0, 0]}
                    />
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* City-Wise Rider Cost Table */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              City-Wise Rider Cost &amp; Contribution Margin Summary
            </h3>
            <p className="mt-0.5 text-[11px] text-[#7E8FB6]">
              Click any column header to sort across {cityRows.length} cities.
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6F80A8]" />
            <input
              type="text"
              value={citySearch}
              onChange={(e) => setCitySearch(e.target.value)}
              placeholder="Search city..."
              className="w-40 rounded-lg border border-[#1E2949] bg-[#080E21] py-1.5 pr-3 pl-8 text-xs text-[#E6ECFA] placeholder-[#5F7096] outline-none focus:border-[#7C5CFF]/60"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-3 font-medium">City</th>
                {(
                  [
                    ["orders", "Orders"],
                    ["riderCost", "Total Cost"],
                    ["avgCostPerOrder", "Avg / Ord"],
                    ["nightOrders", "Night Ord"],
                    ["nightRiderCost", "Night Cost"],
                    ["nightAvgCost", "Night / Ord"],
                    ["dayRiderCost", "Day Cost"],
                    ["dayAvgCost", "Day / Ord"],
                    ["nightPremium", "N vs D Diff"],
                    ["riderPctNetRev", "% Net Rev"],
                    ["nightCmPerOrder", "Night CM/Ord"],
                    ["cmPerOrder", "CM/Ord"],
                  ] as Array<[CitySortKey, string]>
                ).map(([key, label]) => (
                  <th
                    key={key}
                    className="py-2 pr-3 text-right font-medium last:pr-0"
                  >
                    <button
                      type="button"
                      onClick={() => handleCitySort(key)}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-[#F1F5FF]"
                    >
                      {label}
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {cityRows.map((r) => (
                <tr key={r.city} className="hover:bg-[#121B36]">
                  <td className="py-2.5 pr-3 font-medium text-[#F1F5FF] whitespace-nowrap">
                    {r.city}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatNumber(r.orders)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono font-medium text-[#F1F5FF] tabular-nums">
                    {formatINRCompact(r.riderCost)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatINR(r.avgCostPerOrder, 2)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                    {formatNumber(r.nightOrders)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums">
                    {formatINRCompact(r.nightRiderCost)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums">
                    {formatINR(r.nightAvgCost, 2)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#5EA8FF] tabular-nums">
                    {formatINRCompact(r.dayRiderCost)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#5EA8FF] tabular-nums">
                    {formatINR(r.dayAvgCost, 2)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#FBBF24] tabular-nums">
                    {r.nightPremium >= 0 ? "+" : ""}
                    {formatINR(r.nightPremium, 2)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                    {formatPct(r.riderPctNetRev, 1)}
                  </td>
                  <td
                    className={`py-2.5 pr-3 text-right font-mono font-semibold tabular-nums ${
                      r.nightCmPerOrder >= 0
                        ? "text-[#4ADE80]"
                        : "text-[#FB7185]"
                    }`}
                  >
                    {formatINR(r.nightCmPerOrder, 2)}
                  </td>
                  <td
                    className={`py-2.5 text-right font-mono font-semibold tabular-nums ${
                      r.cmPerOrder >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                    }`}
                  >
                    {formatINR(r.cmPerOrder, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detailed 24-Hour Rider Cost Summary Table */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              Detailed Hourly Rider Cost Summary (IST)
            </h3>
            <p className="mt-0.5 text-[11px] text-[#7E8FB6]">
              Shows exact table rate, effective avg cost, spend share, and full Contribution Margin impact per hour.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-[#1E2949] bg-[#080E21] p-0.5 text-[11px]">
            {(
              [
                ["all", "All 24h"],
                ["night", "Night (00–03)"],
                ["day", "Day (04–23)"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setHourFilter(key)}
                className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 transition ${
                  hourFilter === key
                    ? "bg-[#7C5CFF] font-medium text-white"
                    : "text-[#8D9EC4] hover:text-[#F1F5FF]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-3 font-medium">Hour (IST)</th>
                <th className="py-2 pr-3 font-medium">Window</th>
                <th className="py-2 pr-3 text-right font-medium">Orders</th>
                <th className="py-2 pr-3 text-right font-medium">Table Rate</th>
                <th className="py-2 pr-3 text-right font-medium">Avg Cost/Ord</th>
                <th className="py-2 pr-3 text-right font-medium">Total Cost</th>
                <th className="py-2 pr-3 text-right font-medium">Spend %</th>
                <th className="py-2 pr-3 text-right font-medium">Net Revenue</th>
                <th className="py-2 pr-3 text-right font-medium">Rider % Rev</th>
                <th className="py-2 pr-3 text-right font-medium">Packaging</th>
                <th className="py-2 pr-3 text-right font-medium">Store Alloc</th>
                <th className="py-2 pr-3 text-right font-medium">CM Total</th>
                <th className="py-2 text-right font-medium">CM / Ord</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {filteredHours.map((h) => {
                const spendShare =
                  totalCost > 0 ? (h.riderCostTotal / totalCost) * 100 : 0;
                const riderPct =
                  h.netRevenue > 0
                    ? (h.riderCostTotal / h.netRevenue) * 100
                    : 0;
                return (
                  <tr
                    key={h.hour}
                    className={
                      h.isNight ? "bg-[#7C5CFF]/5 hover:bg-[#7C5CFF]/10" : "hover:bg-[#121B36]"
                    }
                  >
                    <td className="py-2 pr-3 font-mono font-medium text-[#F1F5FF] whitespace-nowrap tabular-nums">
                      {h.label}
                    </td>
                    <td
                      className={`py-2 pr-3 text-[11px] font-medium ${
                        h.isNight ? "text-[#C4B5FD]" : "text-[#5EA8FF]"
                      }`}
                    >
                      {h.isNight ? "Night" : "Day"}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {formatNumber(h.orders)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {h.tableRatePerOrder !== null
                        ? formatINR(h.tableRatePerOrder, 2)
                        : "—"}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono font-medium text-[#DCE4F7] tabular-nums">
                      {h.orders > 0 ? formatINR(h.riderCostPerOrder, 2) : "—"}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono font-medium text-[#F1F5FF] tabular-nums">
                      {formatINR(h.riderCostTotal)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {formatPct(spendShare, 2)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-[#5EA8FF] tabular-nums">
                      {formatINRCompact(h.netRevenue)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {formatPct(riderPct, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {formatINRCompact(h.packagingCost)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-[#FB7185] tabular-nums">
                      {h.fixedStoreCost > 0
                        ? formatINRCompact(h.fixedStoreCost)
                        : "—"}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right font-mono tabular-nums ${
                        h.cmTotal >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                      }`}
                    >
                      {formatINRCompact(h.cmTotal)}
                    </td>
                    <td
                      className={`py-2 text-right font-mono font-semibold tabular-nums ${
                        h.cmPerOrder >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                      }`}
                    >
                      {h.orders > 0 ? formatINR(h.cmPerOrder, 2) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
