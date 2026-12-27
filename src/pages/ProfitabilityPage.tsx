import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Download,
  IndianRupee,
  Search,
  Upload,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AnalyticsSnapshot,
  CityMetricRow,
  CostSheetConfig,
} from "../types/analytics";
import { KpiCard } from "../components/KpiCard";
import { ChartTooltip } from "../components/ChartTooltip";
import { exportProfitabilityCsv } from "../lib/exportUtils";
import {
  formatINR,
  formatINRCompact,
  formatNumber,
  formatPct,
} from "../lib/formatters";

interface ProfitabilityPageProps {
  snapshot: AnalyticsSnapshot | null;
  isProcessing: boolean;
  progress: { stage: string; percent: number; detail?: string } | null;
  error: string | null;
  onUploadFiles: (files: FileList | File[], stayOnCurrentPage?: boolean) => void;
  onMergeCostSheetFile: (file: File) => void;
  onUpdateCostConfig: (patch: Partial<CostSheetConfig>) => void;
}

type WindowScope = "overall" | "night" | "day";
type CitySortKey =
  | "orders"
  | "netRevenue"
  | "grossMargin"
  | "deliveryFee"
  | "discount"
  | "riderCost"
  | "packagingCost"
  | "nightStoreCost"
  | "zeroOrderStoreNights"
  | "totalCosts"
  | "cmTotal"
  | "cmPerOrder"
  | "cmMarginPct";

export function ProfitabilityPage({
  snapshot,
  isProcessing,
  progress,
  error,
  onUploadFiles,
  onMergeCostSheetFile,
  onUpdateCostConfig,
}: ProfitabilityPageProps) {
  const fullUploadInputRef = useRef<HTMLInputElement>(null);
  const attachCostRef = useRef<HTMLInputElement>(null);

  const [chartCmScope, setChartCmScope] = useState<WindowScope>("night");
  const [chartRevScope, setChartRevScope] = useState<WindowScope>("night");
  const [tableScope, setTableScope] = useState<WindowScope>("night");
  const [citySearch, setCitySearch] = useState("");
  const [sortKey, setSortKey] = useState<CitySortKey>("cmPerOrder");
  const [sortDesc, setSortDesc] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  // All hooks declared before any conditional return
  const cityTableRows = useMemo(() => {
    if (!snapshot) return [];
    const mapped = snapshot.cities.map((c: CityMetricRow) => {
      if (tableScope === "night") {
        return {
          city: c.city,
          orders: c.nightOrders,
          gmv: c.nightGmv,
          discount: c.nightDiscount,
          grossMargin: c.nightGrossMargin,
          deliveryFee: c.nightDeliveryFee,
          netRevenue: c.nightNetRevenue,
          riderCost: c.nightRiderCost,
          packagingCost: c.nightPackagingCost,
          storeNights: c.storeNights,
          zeroOrderStoreNights: c.zeroOrderStoreNights,
          nightStoreCost: c.nightStoreCost,
          totalCosts: c.nightTotalCosts,
          cmTotal: c.nightCmTotal,
          cmPerOrder: c.nightCmPerOrder,
          cmMarginPct: c.nightCmMarginPct,
        };
      }
      if (tableScope === "day") {
        return {
          city: c.city,
          orders: c.dayOrders,
          gmv: c.dayGmv,
          discount: c.dayDiscount,
          grossMargin: c.dayGrossMargin,
          deliveryFee: c.dayDeliveryFee,
          netRevenue: c.dayNetRevenue,
          riderCost: c.dayRiderCost,
          packagingCost: c.dayPackagingCost,
          storeNights: 0,
          zeroOrderStoreNights: 0,
          nightStoreCost: 0,
          totalCosts: c.dayTotalCosts,
          cmTotal: c.dayCmTotal,
          cmPerOrder: c.dayCmPerOrder,
          cmMarginPct: c.dayCmMarginPct,
        };
      }
      return {
        city: c.city,
        orders: c.orders,
        gmv: c.gmv,
        discount: c.discount,
        grossMargin: c.grossMargin,
        deliveryFee: c.deliveryFee,
        netRevenue: c.netRevenue,
        riderCost: c.riderCost,
        packagingCost: c.packagingCost,
        storeNights: c.storeNights,
        zeroOrderStoreNights: c.zeroOrderStoreNights,
        nightStoreCost: c.nightStoreCost,
        totalCosts: c.totalCosts,
        cmTotal: c.totalCm,
        cmPerOrder: c.cmPerOrder,
        cmMarginPct: c.cmMarginPct,
      };
    });

    const q = citySearch.trim().toLowerCase();
    const filtered = q
      ? mapped.filter((r) => r.city.toLowerCase().includes(q))
      : mapped;

    return [...filtered].sort((a, b) => {
      const diff = a[sortKey] - b[sortKey];
      return sortDesc ? -diff : diff;
    });
  }, [snapshot, tableScope, citySearch, sortKey, sortDesc]);

  const negativeNightCities = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.cities
      .filter((c) => c.nightCmTotal < 0 || c.nightCmPerOrder < 0)
      .sort((a, b) => a.nightCmPerOrder - b.nightCmPerOrder);
  }, [snapshot]);

  const negativeOverallCities = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.cities
      .filter((c) => c.totalCm < 0 || c.cmPerOrder < 0)
      .sort((a, b) => a.cmPerOrder - b.cmPerOrder);
  }, [snapshot]);

  const handleSort = (key: CitySortKey) => {
    if (sortKey === key) setSortDesc((d) => !d);
    else {
      setSortKey(key);
      setSortDesc(key !== "cmPerOrder" && key !== "cmTotal");
    }
  };

  if (!snapshot) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Cost & Profit Analysis
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            Upload your dataset (orders.csv, cost_sheet.json, stores.csv, cost_rider_by_hour.csv, or a ZIP archive) to compute unit economics and city profitability.
          </p>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-10 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#7C5CFF]/40 bg-[#7C5CFF]/15 text-[#C4B5FD]">
            <IndianRupee className="h-6 w-6" />
          </div>
          <h3 className="font-display text-lg font-semibold text-[#F1F5FF]">
            No Dataset Loaded Yet
          </h3>
          <p className="mx-auto mt-2 max-w-xl text-sm text-[#8D9EC4]">
            Revenue, gross margin, rider cost, packaging cost, and night store fixed cost (including zero-order store-nights) are computed strictly from your uploaded{" "}
            <span className="font-mono text-[#C4B5FD]">cost_sheet.json</span> and{" "}
            <span className="font-mono text-[#C4B5FD]">orders.csv</span>.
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

  const { kpis, costConfig, storeNightBreakdown } = snapshot;
  const totalCosts = kpis.riderCost + kpis.packagingCost + kpis.nightStoreCost;
  const nightTotalCosts =
    kpis.nightRiderCost + kpis.nightPackagingCost + kpis.nightStoreCost;
  const dayTotalCosts = kpis.dayRiderCost + kpis.dayPackagingCost;
  const overallCmMarginPct =
    kpis.netRevenue > 0
      ? (kpis.contributionMarginTotal / kpis.netRevenue) * 100
      : 0;
  const nightCmMarginPct =
    kpis.nightNetRevenue > 0
      ? (kpis.nightCmTotal / kpis.nightNetRevenue) * 100
      : 0;
  const dayCmMarginPct =
    kpis.dayNetRevenue > 0 ? (kpis.dayCmTotal / kpis.dayNetRevenue) * 100 : 0;

  const hasCostSheetFile = Boolean(costConfig.sourceFileName);
  const hasRiderCostSheet = snapshot.riderCostsByHour.length > 0;
  const gmPctDisplay = (costConfig.grossMarginRate * 100).toFixed(1);

  const windowChartData = [
    {
      window: "Night",
      netRevenue: Math.round(kpis.nightNetRevenue),
      riderCost: Math.round(kpis.nightRiderCost),
      packagingCost: Math.round(kpis.nightPackagingCost),
      nightStoreCost: Math.round(kpis.nightStoreCost),
      cmTotal: Math.round(kpis.nightCmTotal),
    },
    {
      window: "Day",
      netRevenue: Math.round(kpis.dayNetRevenue),
      riderCost: Math.round(kpis.dayRiderCost),
      packagingCost: Math.round(kpis.dayPackagingCost),
      nightStoreCost: 0,
      cmTotal: Math.round(kpis.dayCmTotal),
    },
    {
      window: "Combined",
      netRevenue: Math.round(kpis.netRevenue),
      riderCost: Math.round(kpis.riderCost),
      packagingCost: Math.round(kpis.packagingCost),
      nightStoreCost: Math.round(kpis.nightStoreCost),
      cmTotal: Math.round(kpis.contributionMarginTotal),
    },
  ];

  const cityCmChartData = snapshot.cities
    .map((c) => ({
      city: c.city,
      cmPerOrder:
        chartCmScope === "night"
          ? c.nightCmPerOrder
          : chartCmScope === "day"
            ? c.dayCmPerOrder
            : c.cmPerOrder,
    }))
    .sort((a, b) => a.cmPerOrder - b.cmPerOrder);

  const cityRevCostData = snapshot.cities.map((c) => ({
    city: c.city,
    netRevenue: Math.round(
      chartRevScope === "night"
        ? c.nightNetRevenue
        : chartRevScope === "day"
          ? c.dayNetRevenue
          : c.netRevenue
    ),
    totalCosts: Math.round(
      chartRevScope === "night"
        ? c.nightTotalCosts
        : chartRevScope === "day"
          ? c.dayTotalCosts
          : c.totalCosts
    ),
    profit: Math.round(
      chartRevScope === "night"
        ? c.nightCmTotal
        : chartRevScope === "day"
          ? c.dayCmTotal
          : c.totalCm
    ),
  }));

  return (
    <div className="space-y-6">
      {/* Header + Actions */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Cost & Profit Analysis (Unit Economics)
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            Net Revenue = {gmPctDisplay}% × (GMV − Discount) + Delivery Fee. Includes packaging at{" "}
            <span className="font-mono text-[#DCE4F7]">
              ₹{costConfig.packagingCostPerOrder}/order
            </span>
            , hourly rider costs, and night store cost at{" "}
            <span className="font-mono text-[#DCE4F7]">
              ₹{formatNumber(costConfig.nightStoreCostPerNight)}/store-night
            </span>{" "}
            (including zero-order store-nights).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={attachCostRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onMergeCostSheetFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => attachCostRef.current?.click()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#2B3B66] bg-[#121B36] px-3.5 py-2 text-xs font-medium text-[#DCE4F7] transition hover:border-[#7C5CFF]/60 hover:bg-[#192547] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5 text-[#A78BFA]" />
            {hasCostSheetFile ? "Replace cost_sheet.json" : "Attach cost_sheet.json"}
          </button>
          <button
            type="button"
            onClick={() => exportProfitabilityCsv(snapshot)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#2B3B66] bg-[#121B36] px-3.5 py-2 text-xs font-medium text-[#DCE4F7] transition hover:border-[#5EA8FF]/60 hover:bg-[#192547]"
          >
            <Download className="h-3.5 w-3.5 text-[#5EA8FF]" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Cost Sheet Banner */}
      {!hasCostSheetFile && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-3 text-xs text-[#FDE68A]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#FBBF24]" />
            <span>
              Using default cost rules (22% gross margin, ₹7/order packaging, ₹2,300/night store cost). Attach your{" "}
              <span className="font-mono font-semibold">cost_sheet.json</span> to override with uploaded file parameters.
            </span>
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

      {/* KPI Row 1: Revenue & Costs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Net Revenue"
          value={formatINRCompact(kpis.netRevenue)}
          tone="night"
          secondary={`Night: ${formatINRCompact(kpis.nightNetRevenue)}`}
          comparison={`Day: ${formatINRCompact(kpis.dayNetRevenue)}`}
        />
        <KpiCard
          label={`Gross Margin (${gmPctDisplay}%)`}
          value={formatINRCompact(kpis.grossMarginRevenue)}
          secondary={`GMV: ${formatINRCompact(kpis.gmv)}`}
          comparison={`Disc: −${formatINRCompact(kpis.discount)}`}
        />
        <KpiCard
          label="Delivery Fees Collected"
          value={formatINRCompact(kpis.deliveryFee)}
          secondary={`Night: ${formatINRCompact(kpis.nightDeliveryFee)}`}
          comparison={`Day: ${formatINRCompact(kpis.dayDeliveryFee)}`}
        />
        <KpiCard
          label="Total Operating Costs"
          value={formatINRCompact(totalCosts)}
          secondary={`Rider: ${formatINRCompact(kpis.riderCost)}`}
          comparison={`Pkg + Store: ${formatINRCompact(
            kpis.packagingCost + kpis.nightStoreCost
          )}`}
        />
      </div>

      {/* KPI Row 2: Profit & Contribution Margin */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Contribution Margin"
          value={formatINRCompact(kpis.contributionMarginTotal)}
          tone={kpis.contributionMarginTotal >= 0 ? "positive" : "negative"}
          secondary={`${formatINR(kpis.contributionMarginPerOrder, 2)} / ord`}
          comparison={`${formatPct(overallCmMarginPct, 1)} of net rev`}
        />
        <KpiCard
          label="Night CM / Order"
          value={formatINR(kpis.nightCmPerOrder, 2)}
          tone={kpis.nightCmPerOrder >= 0 ? "positive" : "negative"}
          secondary={`Total: ${formatINRCompact(kpis.nightCmTotal)}`}
          comparison={`Store drag: ${formatINR(
            storeNightBreakdown.fixedCostPerNightOrder,
            2
          )}/ord`}
        />
        <KpiCard
          label="Day CM / Order"
          value={formatINR(kpis.dayCmPerOrder, 2)}
          tone={kpis.dayCmPerOrder >= 0 ? "positive" : "negative"}
          secondary={`Total: ${formatINRCompact(kpis.dayCmTotal)}`}
          comparison={`${formatPct(dayCmMarginPct, 1)} of net rev`}
        />
        <KpiCard
          label="Negative Night CM Cities"
          value={`${negativeNightCities.length} / ${snapshot.cities.length}`}
          tone={negativeNightCities.length > 0 ? "warning" : "positive"}
          secondary={
            negativeNightCities[0]
              ? `Worst: ${negativeNightCities[0].city}`
              : "All cities profitable"
          }
          comparison={
            negativeNightCities[0]
              ? `${formatINR(negativeNightCities[0].nightCmPerOrder, 2)}/ord`
              : `${negativeOverallCities.length} neg. overall`
          }
        />
      </div>

      {/* Cost Sheet Rules & Sensitivity Panel */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              Active Cost Sheet Assumptions
            </h3>
            <p className="mt-0.5 text-[11px] text-[#7E8FB6]">
              Source:{" "}
              <span className="font-mono text-[#A8B6D8]">
                {costConfig.sourceFileName || "Default business rules (cost_sheet.json not uploaded)"}
              </span>{" "}
              · Rider costs:{" "}
              <span className="font-mono text-[#A8B6D8]">
                {hasRiderCostSheet
                  ? `cost_rider_by_hour.csv (${snapshot.riderCostsByHour.length} hourly rows)`
                  : `Fallback ₹${costConfig.defaultRiderCostPerOrder}/order`}
              </span>
            </p>
          </div>
          {costConfig.rawJson && (
            <button
              type="button"
              onClick={() => setShowRawJson((v) => !v)}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-[#2B3B66] bg-[#121B36] px-2.5 py-1 text-[11px] text-[#DCE4F7] hover:border-[#7C5CFF]/60"
            >
              {showRawJson ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
              {showRawJson ? "Hide Raw JSON" : "View Raw JSON"}
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <span className="text-[11px] text-[#7E8FB6]">Gross Margin %</span>
            <input
              type="number"
              min={1}
              max={100}
              step={0.5}
              value={Number((costConfig.grossMarginRate * 100).toFixed(2))}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0 && v <= 100) {
                  onUpdateCostConfig({ grossMarginRate: v / 100 });
                }
              }}
              className="mt-1 w-full bg-transparent font-mono text-sm font-semibold text-[#F1F5FF] outline-none tabular-nums"
            />
          </label>
          <label className="block rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <span className="text-[11px] text-[#7E8FB6]">
              Packaging Cost / Order (₹)
            </span>
            <input
              type="number"
              min={0}
              step={1}
              value={costConfig.packagingCostPerOrder}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0) {
                  onUpdateCostConfig({ packagingCostPerOrder: v });
                }
              }}
              className="mt-1 w-full bg-transparent font-mono text-sm font-semibold text-[#F1F5FF] outline-none tabular-nums"
            />
          </label>
          <label className="block rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <span className="text-[11px] text-[#7E8FB6]">
              Night Store Cost / Store-Night (₹)
            </span>
            <input
              type="number"
              min={0}
              step={100}
              value={costConfig.nightStoreCostPerNight}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0) {
                  onUpdateCostConfig({ nightStoreCostPerNight: v });
                }
              }}
              className="mt-1 w-full bg-transparent font-mono text-sm font-semibold text-[#F1F5FF] outline-none tabular-nums"
            />
          </label>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <span className="text-[11px] text-[#7E8FB6]">
              Zero-Order Store-Night Cost
            </span>
            <p className="mt-1 font-mono text-sm font-semibold text-[#FB7185] tabular-nums">
              {formatINR(storeNightBreakdown.zeroOrderStoreNightCost)}
            </p>
            <p className="mt-0.5 text-[10px] text-[#7E8FB6] tabular-nums">
              {formatNumber(kpis.zeroOrderStoreNights)} of{" "}
              {formatNumber(kpis.totalStoreNights)} store-nights
            </p>
          </div>
        </div>

        {showRawJson && costConfig.rawJson && (
          <pre className="mt-4 max-h-56 overflow-auto rounded-lg border border-[#1B2644] bg-[#080E21] p-3 font-mono text-[11px] text-[#A8B6D8]">
            {JSON.stringify(costConfig.rawJson, null, 2)}
          </pre>
        )}
      </div>

      {/* Full P&L Bridge Table: Night vs Day vs Combined */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <h3 className="mb-4 font-display text-sm font-semibold text-[#F1F5FF]">
          Revenue, Cost & Contribution Margin P&amp;L Statement
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-4 font-medium">P&amp;L Line Item</th>
                <th className="py-2 pr-4 text-right font-medium">
                  Night (00:00–04:00 IST)
                </th>
                <th className="py-2 pr-4 text-right font-medium">
                  Day (04:00–24:00 IST)
                </th>
                <th className="py-2 text-right font-medium">Combined Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">Delivered Orders</td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatNumber(kpis.nightOrders)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatNumber(kpis.dayOrders)}
                </td>
                <td className="py-2.5 text-right font-mono font-medium tabular-nums">
                  {formatNumber(kpis.totalOrders)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">Gross GMV</td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(kpis.nightGmv)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(kpis.dayGmv)}
                </td>
                <td className="py-2.5 text-right font-mono tabular-nums">
                  {formatINR(kpis.gmv)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#9AAAD0]">Less: Discounts</td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(kpis.nightDiscount)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(kpis.dayDiscount)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(kpis.discount)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">
                  Gross Margin ({gmPctDisplay}% × (GMV − Discount))
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(kpis.nightGrossMarginRevenue)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(kpis.dayGrossMarginRevenue)}
                </td>
                <td className="py-2.5 text-right font-mono tabular-nums">
                  {formatINR(kpis.grossMarginRevenue)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">
                  Plus: Delivery Fees
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#4ADE80] tabular-nums">
                  +{formatINR(kpis.nightDeliveryFee)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#4ADE80] tabular-nums">
                  +{formatINR(kpis.dayDeliveryFee)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#4ADE80] tabular-nums">
                  +{formatINR(kpis.deliveryFee)}
                </td>
              </tr>
              <tr className="bg-[#7C5CFF]/10 font-semibold">
                <td className="py-2.5 pr-4 text-[#F4F7FF]">Net Revenue</td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#C4B5FD] tabular-nums">
                  {formatINR(kpis.nightNetRevenue)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#5EA8FF] tabular-nums">
                  {formatINR(kpis.dayNetRevenue)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#F4F7FF] tabular-nums">
                  {formatINR(kpis.netRevenue)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#9AAAD0]">
                  Less: Rider Delivery Cost
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(kpis.nightRiderCost)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(kpis.dayRiderCost)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(kpis.riderCost)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#9AAAD0]">
                  Less: Packaging Cost (₹{costConfig.packagingCostPerOrder}/order)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(kpis.nightPackagingCost)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(kpis.dayPackagingCost)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(kpis.packagingCost)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#9AAAD0]">
                  Less: Night Store Cost ({formatNumber(kpis.totalStoreNights)} store-nights × ₹
                  {formatNumber(costConfig.nightStoreCostPerNight)}, incl.{" "}
                  {formatNumber(kpis.zeroOrderStoreNights)} zero-order)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(kpis.nightStoreCost)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#7E8FB6] tabular-nums">
                  ₹0
                </td>
                <td className="py-2.5 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(kpis.nightStoreCost)}
                </td>
              </tr>
              <tr className="font-medium">
                <td className="py-2.5 pr-4 text-[#DCE4F7]">Total Costs</td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(nightTotalCosts)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(dayTotalCosts)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#FB7185] tabular-nums">
                  −{formatINR(totalCosts)}
                </td>
              </tr>
              <tr className="bg-[#0B1226] font-semibold">
                <td className="py-2.5 pr-4 text-[#F4F7FF]">
                  Contribution Margin (Profit)
                </td>
                <td
                  className={`py-2.5 pr-4 text-right font-mono tabular-nums ${
                    kpis.nightCmTotal >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {formatINR(kpis.nightCmTotal)}
                </td>
                <td
                  className={`py-2.5 pr-4 text-right font-mono tabular-nums ${
                    kpis.dayCmTotal >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {formatINR(kpis.dayCmTotal)}
                </td>
                <td
                  className={`py-2.5 text-right font-mono tabular-nums ${
                    kpis.contributionMarginTotal >= 0
                      ? "text-[#4ADE80]"
                      : "text-[#FB7185]"
                  }`}
                >
                  {formatINR(kpis.contributionMarginTotal)}
                </td>
              </tr>
              <tr className="bg-[#0B1226] font-semibold">
                <td className="py-2.5 pr-4 text-[#F4F7FF]">
                  Contribution Margin / Order
                </td>
                <td
                  className={`py-2.5 pr-4 text-right font-mono tabular-nums ${
                    kpis.nightCmPerOrder >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {formatINR(kpis.nightCmPerOrder, 2)}
                </td>
                <td
                  className={`py-2.5 pr-4 text-right font-mono tabular-nums ${
                    kpis.dayCmPerOrder >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {formatINR(kpis.dayCmPerOrder, 2)}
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
              <tr>
                <td className="py-2.5 pr-4 text-[#9AAAD0]">
                  Contribution Margin % of Net Revenue
                </td>
                <td
                  className={`py-2.5 pr-4 text-right font-mono tabular-nums ${
                    nightCmMarginPct >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {formatPct(nightCmMarginPct, 2)}
                </td>
                <td
                  className={`py-2.5 pr-4 text-right font-mono tabular-nums ${
                    dayCmMarginPct >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {formatPct(dayCmMarginPct, 2)}
                </td>
                <td
                  className={`py-2.5 text-right font-mono tabular-nums ${
                    overallCmMarginPct >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {formatPct(overallCmMarginPct, 2)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Negative Contribution Margin Cities Spotlight */}
      {negativeNightCities.length > 0 && (
        <div className="rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/5 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#FB7185]" />
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Cities with Negative Contribution Margins
              </h3>
            </div>
            <span className="text-[11px] text-[#FDA4AF] tabular-nums">
              {negativeNightCities.length} negative at night ·{" "}
              {negativeOverallCities.length} negative overall
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {negativeNightCities.map((c) => (
              <div
                key={c.city}
                className="rounded-lg border border-[#2C2040] bg-[#0B1124] p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[#F1F5FF]">{c.city}</span>
                  <span className="font-mono text-xs font-semibold text-[#FB7185] tabular-nums">
                    {formatINR(c.nightCmPerOrder, 2)}/ord
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-[#9AAAD0] tabular-nums">
                  <span>Night CM:</span>
                  <span className="text-right font-mono text-[#FDA4AF]">
                    {formatINRCompact(c.nightCmTotal)}
                  </span>
                  <span>Night Orders:</span>
                  <span className="text-right font-mono text-[#DCE4F7]">
                    {formatNumber(c.nightOrders)}
                  </span>
                  <span>Zero-Order Nights:</span>
                  <span className="text-right font-mono text-[#FBBF24]">
                    {formatNumber(c.zeroOrderStoreNights)} /{" "}
                    {formatNumber(c.storeNights)}
                  </span>
                  <span>Fixed Cost / Ord:</span>
                  <span className="text-right font-mono text-[#DCE4F7]">
                    {formatINR(
                      c.nightOrders > 0 ? c.nightStoreCost / c.nightOrders : 0,
                      2
                    )}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts Grid Row 1 */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Revenue vs Cost Components (Night vs Day)
          </h3>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={windowChartData}
                margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#1B2644"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="window"
                  tick={{ fill: "#8D9EC4", fontSize: 12 }}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatINRCompact(Number(v))}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatINR(v)} />
                  }
                />
                <Legend wrapperStyle={{ fontSize: 11, color: "#9AAAD0" }} />
                <ReferenceLine y={0} stroke="#475987" />
                <Bar
                  dataKey="netRevenue"
                  name="Net Revenue"
                  fill="#5EA8FF"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="riderCost"
                  name="Rider Cost"
                  fill="#F59E0B"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="packagingCost"
                  name="Packaging"
                  fill="#A78BFA"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="nightStoreCost"
                  name="Night Store Cost"
                  fill="#FB7185"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="cmTotal"
                  name="Contribution Margin"
                  fill="#4ADE80"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              City-Wise Contribution Margin / Order (₹)
            </h3>
            <div className="flex items-center gap-1 rounded-lg border border-[#1E2949] bg-[#080E21] p-0.5 text-[11px]">
              {(
                [
                  ["night", "Night"],
                  ["overall", "Overall"],
                  ["day", "Day"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setChartCmScope(key)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 transition ${
                    chartCmScope === key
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
                data={cityCmChartData}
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
                  tickFormatter={(v) => `₹${v}`}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatINR(v, 2)} />
                  }
                />
                <ReferenceLine y={0} stroke="#64748B" strokeDasharray="3 3" />
                <Bar dataKey="cmPerOrder" name="CM / Order" radius={[4, 4, 0, 0]}>
                  {cityCmChartData.map((entry) => (
                    <Cell
                      key={entry.city}
                      fill={entry.cmPerOrder >= 0 ? "#4ADE80" : "#FB7185"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Grid Row 2 */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              City-Wise Net Revenue vs Total Costs vs Profit
            </h3>
            <div className="flex items-center gap-1 rounded-lg border border-[#1E2949] bg-[#080E21] p-0.5 text-[11px]">
              {(
                [
                  ["night", "Night"],
                  ["overall", "Overall"],
                  ["day", "Day"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setChartRevScope(key)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 transition ${
                    chartRevScope === key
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
                data={cityRevCostData}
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
                  tickFormatter={(v) => formatINRCompact(Number(v))}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatINR(v)} />
                  }
                />
                <Legend wrapperStyle={{ fontSize: 11, color: "#9AAAD0" }} />
                <ReferenceLine y={0} stroke="#64748B" />
                <Bar
                  dataKey="netRevenue"
                  name="Net Revenue"
                  fill="#5EA8FF"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="totalCosts"
                  name="Total Costs"
                  fill="#FB7185"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="profit"
                  name="Contribution Margin"
                  fill="#4ADE80"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Weekly Margin Trend (Night vs Day CM / Order)
          </h3>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={snapshot.weekly}
                margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#1B2644"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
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
                <Legend wrapperStyle={{ fontSize: 11, color: "#9AAAD0" }} />
                <ReferenceLine y={0} stroke="#64748B" strokeDasharray="3 3" />
                <Line
                  type="monotone"
                  dataKey="nightCmPerOrder"
                  name="Night CM / Order"
                  stroke="#A78BFA"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="dayCmPerOrder"
                  name="Day CM / Order"
                  stroke="#5EA8FF"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* City-Wise Profitability Table */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              City-Wise Profitability Breakdown
            </h3>
            <p className="mt-0.5 text-[11px] text-[#7E8FB6]">
              Sorted live across {cityTableRows.length} cities. Click column headers to sort.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-lg border border-[#1E2949] bg-[#080E21] p-0.5 text-[11px]">
              {(
                [
                  ["night", "Night"],
                  ["overall", "Overall"],
                  ["day", "Day"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTableScope(key)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 transition ${
                    tableScope === key
                      ? "bg-[#7C5CFF] font-medium text-white"
                      : "text-[#8D9EC4] hover:text-[#F1F5FF]"
                  }`}
                >
                  {label}
                </button>
              ))}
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
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-3 font-medium">City</th>
                {(
                  [
                    ["orders", "Orders"],
                    ["discount", "Discount"],
                    ["grossMargin", "Gross Margin"],
                    ["deliveryFee", "Del. Fee"],
                    ["netRevenue", "Net Rev"],
                    ["riderCost", "Rider Cost"],
                    ["packagingCost", "Packaging"],
                    ...(tableScope !== "day"
                      ? ([
                          ["zeroOrderStoreNights", "0-Ord Nights"],
                          ["nightStoreCost", "Store Cost"],
                        ] as Array<[CitySortKey, string]>)
                      : []),
                    ["cmTotal", "CM Total"],
                    ["cmPerOrder", "CM / Order"],
                    ["cmMarginPct", "CM %"],
                  ] as Array<[CitySortKey, string]>
                ).map(([key, label]) => (
                  <th
                    key={key}
                    className="py-2 pr-3 text-right font-medium last:pr-0"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(key)}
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
              {cityTableRows.map((r) => (
                <tr key={r.city} className="hover:bg-[#121B36]">
                  <td className="py-2.5 pr-3 font-medium text-[#F1F5FF] whitespace-nowrap">
                    {r.city}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatNumber(r.orders)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                    {formatINRCompact(r.discount)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatINRCompact(r.grossMargin)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatINRCompact(r.deliveryFee)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono font-medium text-[#5EA8FF] tabular-nums">
                    {formatINRCompact(r.netRevenue)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                    {formatINRCompact(r.riderCost)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                    {formatINRCompact(r.packagingCost)}
                  </td>
                  {tableScope !== "day" && (
                    <>
                      <td className="py-2.5 pr-3 text-right font-mono text-[#FBBF24] tabular-nums">
                        {formatNumber(r.zeroOrderStoreNights)}/{formatNumber(r.storeNights)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono text-[#FB7185] tabular-nums">
                        {formatINRCompact(r.nightStoreCost)}
                      </td>
                    </>
                  )}
                  <td
                    className={`py-2.5 pr-3 text-right font-mono font-medium tabular-nums ${
                      r.cmTotal >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                    }`}
                  >
                    {formatINRCompact(r.cmTotal)}
                  </td>
                  <td
                    className={`py-2.5 pr-3 text-right font-mono font-semibold tabular-nums ${
                      r.cmPerOrder >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                    }`}
                  >
                    {formatINR(r.cmPerOrder, 2)}
                  </td>
                  <td
                    className={`py-2.5 text-right font-mono tabular-nums ${
                      r.cmMarginPct >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                    }`}
                  >
                    {formatPct(r.cmMarginPct, 1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
