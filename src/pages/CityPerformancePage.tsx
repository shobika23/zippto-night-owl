import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  Store,
  Upload,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AnalyticsSnapshot,
  CityMetricRow,
  StorePerformanceRow,
} from "../types/analytics";
import { KpiCard } from "../components/KpiCard";
import { ChartTooltip } from "../components/ChartTooltip";
import {
  exportCityPerformanceCsv,
  exportStorePerformanceCsv,
  exportUnmatchedStoresCsv,
} from "../lib/exportUtils";
import {
  formatINR,
  formatINRCompact,
  formatNumber,
  formatPct,
} from "../lib/formatters";

interface CityPerformancePageProps {
  snapshot: AnalyticsSnapshot | null;
  isProcessing: boolean;
  progress: { stage: string; percent: number; detail?: string } | null;
  error: string | null;
  onUploadFiles: (files: FileList | File[], stayOnCurrentPage?: boolean) => void;
  onMergeStoresFile: (file: File) => void;
}

type SortKey =
  | "rank"
  | "netGmv"
  | "orders"
  | "ordersPerStore"
  | "nightSharePct"
  | "nightCmPerOrder"
  | "zeroOrderStoreNights"
  | "nightOnTimePct"
  | "refundRatePct";

type StoreFilterTab =
  | "all"
  | "top"
  | "low"
  | "night"
  | "day"
  | "unmatched";

type StoreSortKey =
  | "netGmv"
  | "totalOrders"
  | "nightOrders"
  | "aov"
  | "onTimePct"
  | "zeroOrderStoreNights"
  | "nightCmPerOrder";

const STORE_PAGE_SIZE = 15;

export function CityPerformancePage({
  snapshot,
  isProcessing,
  progress,
  error,
  onUploadFiles,
  onMergeStoresFile,
}: CityPerformancePageProps) {
  const fullUploadInputRef = useRef<HTMLInputElement>(null);
  const attachStoresInputRef = useRef<HTMLInputElement>(null);

  const [sortKey, setSortKey] = useState<SortKey>("rank");
  const [sortAsc, setSortAsc] = useState(true);

  const [storeChartMode, setStoreChartMode] = useState<"top" | "low">("top");
  const [storeTab, setStoreTab] = useState<StoreFilterTab>("all");
  const [storeSearch, setStoreSearch] = useState("");
  const [storeSortKey, setStoreSortKey] = useState<StoreSortKey>("netGmv");
  const [storeSortDesc, setStoreSortDesc] = useState(true);
  const [storePage, setStorePage] = useState(1);

  const [unmatchedTab, setUnmatchedTab] = useState<"in_file" | "in_orders">(
    "in_file"
  );

  // All hooks declared before any conditional return
  const sortedCities = useMemo(() => {
    if (!snapshot) return [];
    const copy = [...snapshot.cities];
    copy.sort((a, b) => {
      const av = a[sortKey] as number;
      const bv = b[sortKey] as number;
      return sortAsc ? av - bv : bv - av;
    });
    return copy;
  }, [snapshot, sortKey, sortAsc]);

  const filteredStores = useMemo(() => {
    if (!snapshot) return [];
    const { stores, topStores, lowStores } = snapshot.storeAnalytics;
    let base: StorePerformanceRow[];
    if (storeTab === "top") base = topStores;
    else if (storeTab === "low") base = lowStores;
    else if (storeTab === "night") base = stores.filter((s) => s.nightEnabled);
    else if (storeTab === "day") base = stores.filter((s) => !s.nightEnabled);
    else if (storeTab === "unmatched") {
      base = stores.filter(
        (s) =>
          s.matchStatus === "No orders in window" ||
          s.matchStatus === "Missing in stores.csv"
      );
    } else {
      base = stores;
    }

    const q = storeSearch.trim().toLowerCase();
    const searched = q
      ? base.filter(
          (s) =>
            s.storeId.toLowerCase().includes(q) ||
            s.storeName.toLowerCase().includes(q) ||
            s.city.toLowerCase().includes(q)
        )
      : base;

    return [...searched].sort((a, b) => {
      const diff = a[storeSortKey] - b[storeSortKey];
      return storeSortDesc ? -diff : diff;
    });
  }, [snapshot, storeTab, storeSearch, storeSortKey, storeSortDesc]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(key === "rank" || key === "nightCmPerOrder");
    }
  };

  const handleStoreSort = (key: StoreSortKey) => {
    if (storeSortKey === key) setStoreSortDesc((d) => !d);
    else {
      setStoreSortKey(key);
      setStoreSortDesc(key !== "zeroOrderStoreNights");
    }
    setStorePage(1);
  };

  // Pre-upload state if opened before uploading orders.csv
  if (!snapshot) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            City & Store Performance
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            Upload orders.csv and stores.csv (or your full ZIP archive) to match stores on store_id, calculate orders per store, and rank top and low performers.
          </p>
        </div>

        <div className="mx-auto max-w-3xl rounded-xl border border-dashed border-[#2C3C68] bg-[#0D1428] p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#161F3E] text-[#A78BFA]">
            <Store className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-lg font-semibold text-[#F1F5FF]">
            Upload orders.csv & stores.csv
          </h3>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-[#8D9EC4]">
            All store matching, night-enabled store counts, zero-order store-night costs, orders per store, and city-wise rankings are computed directly from your uploaded data in the browser.
          </p>

          <input
            ref={fullUploadInputRef}
            type="file"
            multiple
            accept=".zip,.csv,.json,.md"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onUploadFiles(e.target.files, true);
              }
              e.target.value = "";
            }}
          />

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => fullUploadInputRef.current?.click()}
            className="mt-6 inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#7C5CFF] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#6D4DF0] disabled:opacity-60"
          >
            <Upload className="h-4 w-4" />
            {isProcessing ? "Processing files..." : "Select ZIP or CSV Files"}
          </button>

          {progress && (
            <div className="mx-auto mt-5 max-w-md text-left">
              <div className="mb-1 flex items-center justify-between text-xs text-[#A8B6D8]">
                <span>{progress.stage}</span>
                <span className="font-mono tabular-nums">{progress.percent}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#17203A]">
                <div
                  className="h-full bg-[#7C5CFF] transition-all"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="mx-auto mt-4 flex max-w-md items-center gap-2 rounded-lg border border-[#5B2531] bg-[#241218] px-3 py-2 text-left text-xs text-[#FCA5A5]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  const { cities, storeAnalytics } = snapshot;
  const { audit, stores, topStores, lowStores, unmatchedInFile, unmatchedInOrders } =
    storeAnalytics;

  const topNetGmvCity = cities[0];
  const nightCities = cities.filter((c) => c.nightOrders > 0);
  const worstNightCity: CityMetricRow | null =
    nightCities.length > 0
      ? [...nightCities].sort((a, b) => a.nightCmPerOrder - b.nightCmPerOrder)[0]
      : null;
  const bestNightCity: CityMetricRow | null =
    nightCities.length > 0
      ? [...nightCities].sort((a, b) => b.nightCmPerOrder - a.nightCmPerOrder)[0]
      : null;

  const cmChartData = [...nightCities].sort(
    (a, b) => a.nightCmPerOrder - b.nightCmPerOrder
  );

  const storeRankChartData = (
    storeChartMode === "top" ? topStores : lowStores
  ).map((s) => ({
    label: s.storeName ? `${s.storeId}` : s.storeId,
    city: s.city,
    orders: s.totalOrders,
    nightOrders: s.nightOrders,
    netGmv: s.netGmv,
  }));

  const cityStoreFootprintData = cities.map((c) => ({
    city: c.city,
    totalStores: c.totalStores,
    nightStores: c.nightStores,
    ordersPerStore: c.ordersPerStore,
  }));

  const storeTotalPages = Math.max(
    1,
    Math.ceil(filteredStores.length / STORE_PAGE_SIZE)
  );
  const safeStorePage = Math.min(storePage, storeTotalPages);
  const storeSlice = filteredStores.slice(
    (safeStorePage - 1) * STORE_PAGE_SIZE,
    safeStorePage * STORE_PAGE_SIZE
  );

  const totalUnmatchedStores =
    audit.unmatchedStoresNoOrders + audit.unmatchedOrderStoreIds;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            City & Store Performance
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            {audit.hasStoresFile ? (
              <>
                Matched <span className="font-mono text-[#DCE4F7]">{audit.storesFileName}</span> with cleaned orders on{" "}
                <span className="font-mono text-[#C4B5FD]">store_id</span> · Covers Q2 (Net GMV ranking), Q7 (night CM/order), store throughput, and unmatched stores.
              </>
            ) : (
              <>
                Answers Q2 (Net GMV city ranking) and Q7 (night CM/order) · Attach{" "}
                <span className="font-mono text-[#C4B5FD]">stores.csv</span> to unlock store-level matching, night-enabled flags, and zero-order store detection.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={attachStoresInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onMergeStoresFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => attachStoresInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3A64] bg-[#131C36] px-3.5 py-2 text-xs font-medium text-[#E6ECFA] transition-colors hover:bg-[#1B274A] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5 text-[#A78BFA]" />
            {audit.hasStoresFile ? "Replace stores.csv" : "Attach stores.csv"}
          </button>
          <button
            type="button"
            onClick={() => exportCityPerformanceCsv(snapshot)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3A64] bg-[#0D1428] px-3.5 py-2 text-xs font-medium text-[#DCE4F7] transition-colors hover:border-[#7C5CFF] hover:text-white whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export City CSV
          </button>
          <button
            type="button"
            onClick={() => exportStorePerformanceCsv(snapshot)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3A64] bg-[#0D1428] px-3.5 py-2 text-xs font-medium text-[#DCE4F7] transition-colors hover:border-[#7C5CFF] hover:text-white whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Stores CSV
          </button>
        </div>
      </div>

      {/* Inline progress / error */}
      {(progress || error) && (
        <div className="space-y-2">
          {progress && (
            <div className="rounded-lg border border-[#1E2949] bg-[#0D1428] px-4 py-3">
              <div className="mb-1 flex items-center justify-between text-xs text-[#CBD5F1]">
                <span>{progress.stage}</span>
                <span className="font-mono tabular-nums">{progress.percent}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#17203A]">
                <div
                  className="h-full bg-[#7C5CFF] transition-all"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-[#5B2531] bg-[#241218] px-4 py-2.5 text-xs text-[#FCA5A5]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      )}

      {/* Banner when stores.csv is not yet uploaded */}
      {!audit.hasStoresFile && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3E3219] bg-[#19160E] px-4 py-3 text-xs text-[#F3D289]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#FBBF24]" />
            <span>
              <strong>stores.csv not attached yet.</strong> Store metrics below are inferred from{" "}
              <span className="font-mono">orders.csv</span>. Upload <span className="font-mono">stores.csv</span> to match store_id records, night-enabled flags, and zero-order stores.
            </span>
          </div>
          <button
            type="button"
            onClick={() => attachStoresInputRef.current?.click()}
            className="whitespace-nowrap shrink-0 rounded-md bg-[#FBBF24] px-3 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F59E0B]"
          >
            Upload stores.csv
          </button>
        </div>
      )}

      {/* KPI Row 1: Store Footprint & Matching */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Stores"
          value={formatNumber(audit.totalStoresInScope)}
          tone="night"
          secondary={`${formatNumber(audit.matchedStoresWithOrders)} active w/ orders`}
          comparison={
            audit.hasStoresFile
              ? `${formatNumber(audit.rawStoreRows)} raw rows (${formatNumber(audit.duplicateStoreIdsRemoved)} dupes)`
              : "Inferred from orders.csv"
          }
        />
        <KpiCard
          label="Night-Enabled Stores"
          value={formatNumber(audit.nightEnabledStoresInScope)}
          secondary={`${formatNumber(audit.dayOnlyStoresInScope)} day-only stores`}
          comparison={
            snapshot.cleaning.nightEnabledStoreSource === "stores_csv"
              ? "Source: stores.csv flag"
              : "Inferred from night orders"
          }
        />
        <KpiCard
          label="Avg Orders / Store"
          value={audit.avgOrdersPerStore.toFixed(1)}
          secondary={`${audit.avgOrdersPerActiveStore.toFixed(1)} / active store`}
          comparison={`${audit.avgNightOrdersPerNightStore.toFixed(1)} night ord / night store`}
        />
        <KpiCard
          label="Unmatched Store Records"
          value={
            audit.hasStoresFile ? formatNumber(totalUnmatchedStores) : "—"
          }
          tone={
            audit.hasStoresFile && totalUnmatchedStores > 0
              ? "warning"
              : "default"
          }
          secondary={
            audit.hasStoresFile
              ? `${formatNumber(audit.unmatchedStoresNoOrders)} in file (0 ord) · ${formatNumber(audit.unmatchedOrderStoreIds)} missing`
              : "Attach stores.csv"
          }
          comparison={
            audit.hasStoresFile
              ? `${formatPct(audit.matchRateOrdersPct, 2)} of orders matched`
              : undefined
          }
        />
      </div>

      {/* KPI Row 2: Existing City Economics KPIs (preserved verbatim) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="#1 City by Net GMV (Q2)"
          value={topNetGmvCity ? topNetGmvCity.city : "—"}
          secondary={
            topNetGmvCity ? formatINRCompact(topNetGmvCity.netGmv) : "—"
          }
          comparison={
            topNetGmvCity
              ? `${formatNumber(topNetGmvCity.orders)} orders`
              : undefined
          }
        />
        <KpiCard
          label="Worst Night CM / Order (Q7)"
          value={worstNightCity ? worstNightCity.city : "—"}
          tone="negative"
          secondary={
            worstNightCity
              ? formatINR(worstNightCity.nightCmPerOrder, 2)
              : "—"
          }
          comparison={
            worstNightCity
              ? `${formatNumber(worstNightCity.zeroOrderStoreNights)} zero-order nights`
              : undefined
          }
        />
        <KpiCard
          label="Best Night CM / Order"
          value={bestNightCity ? bestNightCity.city : "—"}
          tone={
            bestNightCity && bestNightCity.nightCmPerOrder >= 0
              ? "positive"
              : "warning"
          }
          secondary={
            bestNightCity
              ? formatINR(bestNightCity.nightCmPerOrder, 2)
              : "—"
          }
        />
        <KpiCard
          label="Total Zero-Order Store-Nights"
          value={formatNumber(snapshot.kpis.zeroOrderStoreNights)}
          tone="warning"
          secondary={`of ${formatNumber(snapshot.kpis.totalStoreNights)} store-nights`}
          comparison={`Drag ${formatINRCompact(
            snapshot.storeNightBreakdown.zeroOrderStoreNightCost
          )}`}
        />
      </div>

      {/* Store Matching Audit Strip */}
      {audit.hasStoresFile && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              store_id Join & Deduplication Audit
            </h3>
            <span className="text-[11px] text-[#7E8FB6]">
              Stores in {audit.storesFileName} with zero orders across all weeks:{" "}
              <span className="font-mono text-[#FBBF24] tabular-nums">
                {formatNumber(audit.unmatchedStoresAllWeeks)}
              </span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Raw Rows</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#F1F5FF] tabular-nums">
                {formatNumber(audit.rawStoreRows)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Duplicate IDs Removed</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#FBBF24] tabular-nums">
                {formatNumber(audit.duplicateStoreIdsRemoved)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Missing ID Rows</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#F87171] tabular-nums">
                {formatNumber(audit.missingStoreIdRows)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Store Match Rate</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#4ADE80] tabular-nums">
                {formatPct(audit.matchRateStoresPct, 1)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Orders w/ Missing ID</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#F87171] tabular-nums">
                {formatNumber(audit.ordersWithMissingStoreId)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Orphan Orders</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#F87171] tabular-nums">
                {formatNumber(audit.unmatchedOrdersCount)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Existing City Charts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Net GMV by City (Ranked, Q2)
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            Gross GMV minus linked refunds
          </p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cities} margin={{ top: 8, right: 8, left: 0, bottom: 16 }}>
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="city"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  angle={cities.length > 6 ? -20 : 0}
                  textAnchor={cities.length > 6 ? "end" : "middle"}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatINRCompact(v)}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatINR(v)} />
                  }
                />
                <Bar
                  dataKey="netGmv"
                  name="Net GMV"
                  fill="#7C5CFF"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Night Contribution Margin / Order by City (Q7)
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            Includes ₹{formatNumber(snapshot.costConfig.nightStoreCostPerNight)}/store-night fixed cost & zero-order nights
          </p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={cmChartData}
                margin={{ top: 8, right: 8, left: 0, bottom: 16 }}
              >
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="city"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  angle={cmChartData.length > 6 ? -20 : 0}
                  textAnchor={cmChartData.length > 6 ? "end" : "middle"}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₹${v}`}
                />
                <ReferenceLine y={0} stroke="#495D99" />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatINR(v, 2)} />
                  }
                />
                <Bar dataKey="nightCmPerOrder" name="Night CM/Order" radius={[4, 4, 0, 0]}>
                  {cmChartData.map((c) => (
                    <Cell
                      key={c.city}
                      fill={c.nightCmPerOrder >= 0 ? "#22C55E" : "#F43F5E"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* New Store Charts Row: City Store Footprint + Top / Low Performing Stores */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                City-Wise Store Count (Total vs Night-Enabled)
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Dark store footprint per city from {audit.hasStoresFile ? audit.storesFileName : "orders.csv"}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#8D9EC4]">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#5EA8FF]" />
                Total
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#A78BFA]" />
                Night
              </span>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={cityStoreFootprintData}
                margin={{ top: 8, right: 8, left: 0, bottom: 16 }}
              >
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="city"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  angle={cities.length > 6 ? -20 : 0}
                  textAnchor={cities.length > 6 ? "end" : "middle"}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatNumber(v)} />
                  }
                />
                <Bar
                  dataKey="totalStores"
                  name="Total Stores"
                  fill="#5EA8FF"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="nightStores"
                  name="Night-Enabled Stores"
                  fill="#A78BFA"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                {storeChartMode === "top"
                  ? "Top 10 Performing Stores (Orders)"
                  : "Lowest 10 Active Stores (Orders)"}
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                {storeChartMode === "top"
                  ? "Ranked by Net GMV & order volume"
                  : "Active stores with lowest order throughput"}
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-[#090F22] p-0.5">
              <button
                type="button"
                onClick={() => setStoreChartMode("top")}
                className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  storeChartMode === "top"
                    ? "bg-[#7C5CFF] text-white"
                    : "text-[#8D9EC4] hover:text-white"
                }`}
              >
                Top 10
              </button>
              <button
                type="button"
                onClick={() => setStoreChartMode("low")}
                className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  storeChartMode === "low"
                    ? "bg-[#F59E0B] text-[#111827]"
                    : "text-[#8D9EC4] hover:text-white"
                }`}
              >
                Low 10
              </button>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={storeRankChartData}
                layout="vertical"
                margin={{ top: 0, right: 16, left: 10, bottom: 0 }}
              >
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatNumber(v)}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={80}
                  tick={{ fill: "#DCE4F7", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatNumber(v)} />
                  }
                />
                <Bar
                  dataKey="orders"
                  name="Total Orders"
                  fill={storeChartMode === "top" ? "#7C5CFF" : "#F59E0B"}
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Existing Store-night utilization chart */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
          Active vs Zero-Order Store-Nights by City
        </h3>
        <p className="mt-0.5 text-xs text-[#7E8FB6]">
          Every zero-order night still incurs fixed night store overhead
        </p>
        <div className="mt-4 h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={nightCities} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
              <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" vertical={false} />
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
              />
              <Tooltip
                content={
                  <ChartTooltip valueFormatter={(v) => formatNumber(v)} />
                }
              />
              <Bar
                dataKey="activeStoreNights"
                name="Active Store-Nights"
                stackId="a"
                fill="#5EA8FF"
              />
              <Bar
                dataKey="zeroOrderStoreNights"
                name="Zero-Order Store-Nights"
                stackId="a"
                fill="#F59E0B"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Complete City Breakdown Table (enhanced with Stores & Orders/Store) */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <h3 className="mb-4 font-display text-sm font-semibold text-[#F1F5FF]">
          Complete City Breakdown
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-3 font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("rank")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Rank <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 font-medium">City</th>
                <th className="py-2 pr-3 text-right font-medium whitespace-nowrap">
                  Stores (Night)
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("orders")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Orders <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("ordersPerStore")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Ord / Store <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("nightSharePct")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Night % <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("netGmv")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Net GMV <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("nightOnTimePct")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Night SLA <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("refundRatePct")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Refund % <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("zeroOrderStoreNights")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    0-Ord Nights <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("nightCmPerOrder")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Night CM/Ord <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {sortedCities.map((c) => (
                <tr key={c.city} className="hover:bg-[#121B36]">
                  <td className="py-2.5 pr-3 font-mono text-[#9AAAD0] tabular-nums">
                    #{c.rank}
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-[#F1F5FF]">
                    {c.city}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums whitespace-nowrap">
                    {formatNumber(c.totalStores)}{" "}
                    <span className="text-[#A78BFA]">
                      ({formatNumber(c.nightStores)})
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatNumber(c.orders)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#5EA8FF] tabular-nums">
                    {c.ordersPerStore.toFixed(1)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums">
                    {formatPct(c.nightSharePct, 2)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#F4F7FF] tabular-nums whitespace-nowrap">
                    {formatINR(c.netGmv)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatPct(c.nightOnTimePct, 1)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatPct(c.refundRatePct, 2)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#FBBF24] tabular-nums">
                    {formatNumber(c.zeroOrderStoreNights)}
                  </td>
                  <td
                    className={`py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                      c.nightCmPerOrder >= 0
                        ? "text-[#4ADE80]"
                        : "text-[#FB7185]"
                    }`}
                  >
                    {formatINR(c.nightCmPerOrder, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Store-Level Performance Table */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              Store-Wise Performance & Matching Table
            </h3>
            <p className="mt-0.5 text-xs text-[#7E8FB6]">
              {formatNumber(stores.length)} stores in active scope · Inspect orders, night SLA, zero-order nights, and contribution margin per dark store
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6D7FA6]" />
            <input
              type="text"
              value={storeSearch}
              onChange={(e) => {
                setStoreSearch(e.target.value);
                setStorePage(1);
              }}
              placeholder="Search store ID, name, city..."
              className="w-56 rounded-lg border border-[#223054] bg-[#090F22] py-1.5 pr-3 pl-8 text-xs text-[#E6ECFA] placeholder-[#5F7199] focus:border-[#7C5CFF] focus:outline-none"
            />
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-[#1E2949] pb-3">
          {(
            [
              { id: "all", label: `All (${formatNumber(stores.length)})` },
              { id: "top", label: "Top 10" },
              { id: "low", label: "Low 10 Active" },
              {
                id: "night",
                label: `Night-Enabled (${formatNumber(audit.nightEnabledStoresInScope)})`,
              },
              {
                id: "day",
                label: `Day-Only (${formatNumber(audit.dayOnlyStoresInScope)})`,
              },
              ...(audit.hasStoresFile
                ? [
                    {
                      id: "unmatched" as const,
                      label: `Unmatched (${formatNumber(totalUnmatchedStores)})`,
                    },
                  ]
                : []),
            ] as Array<{ id: StoreFilterTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setStoreTab(t.id);
                setStorePage(1);
              }}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                storeTab === t.id
                  ? "bg-[#7C5CFF] text-white"
                  : "bg-[#111A33] text-[#9AAAD0] hover:bg-[#192547] hover:text-[#F1F5FF]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-3 font-medium">Store ID</th>
                <th className="py-2 pr-3 font-medium">City</th>
                <th className="py-2 pr-3 font-medium">Match · Type</th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleStoreSort("totalOrders")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Orders <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleStoreSort("nightOrders")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Night (Day) <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleStoreSort("netGmv")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Net GMV <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleStoreSort("aov")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    AOV <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleStoreSort("onTimePct")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    On-Time <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleStoreSort("zeroOrderStoreNights")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    0-Ord Nights <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleStoreSort("nightCmPerOrder")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Night CM/Ord <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {storeSlice.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="py-8 text-center text-xs text-[#7E8FB6]"
                  >
                    No stores match the current filter and search query.
                  </td>
                </tr>
              ) : (
                storeSlice.map((s) => (
                  <tr key={`${s.storeId}-${s.city}`} className="hover:bg-[#121B36]">
                    <td className="py-2.5 pr-3 font-mono text-[#E6ECFA]">
                      {s.storeId}
                      {s.storeName ? (
                        <div className="font-sans text-[11px] text-[#6E81AB]">
                          {s.storeName}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 text-[#9AAAD0]">{s.city}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span
                        className={
                          s.matchStatus === "Matched"
                            ? "text-[#4ADE80]"
                            : s.matchStatus === "No orders in window"
                              ? "text-[#FBBF24]"
                              : s.matchStatus === "Missing in stores.csv"
                                ? "text-[#F87171]"
                                : "text-[#8D9EC4]"
                        }
                      >
                        {s.matchStatus === "No orders in window"
                          ? "0 orders"
                          : s.matchStatus === "Missing in stores.csv"
                            ? "Unmatched"
                            : s.matchStatus === "No stores.csv"
                              ? "No file"
                              : "Matched"}
                      </span>
                      <span className="text-[#5F7199]"> · </span>
                      <span
                        className={
                          s.nightEnabled ? "text-[#C4B5FD]" : "text-[#8D9EC4]"
                        }
                      >
                        {s.nightEnabled ? "Night" : "Day-Only"}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#F1F5FF] tabular-nums">
                      {formatNumber(s.totalOrders)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums whitespace-nowrap">
                      {formatNumber(s.nightOrders)}{" "}
                      <span className="text-[#6E81AB]">
                        ({formatNumber(s.dayOrders)})
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#F4F7FF] tabular-nums whitespace-nowrap">
                      {formatINR(s.netGmv, 0)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {s.totalOrders > 0 ? formatINR(s.aov, 0) : "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {s.totalOrders > 0 ? formatPct(s.onTimePct, 1) : "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#FBBF24] tabular-nums">
                      {s.nightEnabled ? formatNumber(s.zeroOrderStoreNights) : "—"}
                    </td>
                    <td
                      className={`py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        s.nightOrders === 0
                          ? "text-[#6E81AB]"
                          : s.nightCmPerOrder >= 0
                            ? "text-[#4ADE80]"
                            : "text-[#FB7185]"
                      }`}
                    >
                      {s.nightOrders > 0
                        ? formatINR(s.nightCmPerOrder, 2)
                        : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#7E8FB6]">
          <span className="tabular-nums">
            Showing{" "}
            {filteredStores.length === 0
              ? 0
              : (safeStorePage - 1) * STORE_PAGE_SIZE + 1}
            –
            {Math.min(safeStorePage * STORE_PAGE_SIZE, filteredStores.length)}{" "}
            of {formatNumber(filteredStores.length)} stores
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safeStorePage <= 1}
              onClick={() => setStorePage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-[#223054] p-1.5 text-[#CBD5F1] hover:bg-[#162040] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 font-mono tabular-nums">
              {safeStorePage} / {storeTotalPages}
            </span>
            <button
              type="button"
              disabled={safeStorePage >= storeTotalPages}
              onClick={() =>
                setStorePage((p) => Math.min(storeTotalPages, p + 1))
              }
              className="rounded-md border border-[#223054] p-1.5 text-[#CBD5F1] hover:bg-[#162040] disabled:opacity-40"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Unmatched Store Records Audit Table */}
      {audit.hasStoresFile && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Unmatched Store Records Audit
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Stores listed in {audit.storesFileName} with zero orders in this window, and ordering store_ids missing from {audit.storesFileName}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportUnmatchedStoresCsv(snapshot, unmatchedTab)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#2C3C68] bg-[#131C36] px-3 py-1.5 text-xs font-medium text-[#CBD5F1] hover:bg-[#1B274A]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-[#1E2949] pb-3">
            <button
              type="button"
              onClick={() => setUnmatchedTab("in_file")}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                unmatchedTab === "in_file"
                  ? "bg-[#FBBF24] text-[#111827]"
                  : "bg-[#111A33] text-[#9AAAD0] hover:bg-[#192547]"
              }`}
            >
              In stores.csv · 0 Orders ({formatNumber(unmatchedInFile.length)})
            </button>
            <button
              type="button"
              onClick={() => setUnmatchedTab("in_orders")}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                unmatchedTab === "in_orders"
                  ? "bg-[#F87171] text-[#111827]"
                  : "bg-[#111A33] text-[#9AAAD0] hover:bg-[#192547]"
              }`}
            >
              In orders.csv · Missing in File ({formatNumber(unmatchedInOrders.length)})
            </button>
          </div>

          <div className="overflow-x-auto">
            {unmatchedTab === "in_file" ? (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                    <th className="py-2 pr-3 font-medium">Store ID</th>
                    <th className="py-2 pr-3 font-medium">City</th>
                    <th className="py-2 pr-3 font-medium">Night Enabled</th>
                    <th className="py-2 pr-3 font-medium">Launch Date</th>
                    <th className="py-2 text-right font-medium">Other Weeks?</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17203A]">
                  {unmatchedInFile.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-6 text-center text-xs text-[#4ADE80]"
                      >
                        Every store in {audit.storesFileName} has cleaned delivered orders in the active filter window.
                      </td>
                    </tr>
                  ) : (
                    unmatchedInFile.slice(0, 50).map((s) => (
                      <tr key={s.storeId} className="hover:bg-[#121B36]">
                        <td className="py-2.5 pr-3 font-mono text-[#E6ECFA]">
                          {s.storeId}
                          {s.storeName ? ` · ${s.storeName}` : ""}
                        </td>
                        <td className="py-2.5 pr-3 text-[#9AAAD0]">{s.city}</td>
                        <td className="py-2.5 pr-3 text-[#C4B5FD]">
                          {s.nightEnabled ? "Yes" : "No"}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[#7E8FB6]">
                          {s.nightLaunchDate || "—"}
                        </td>
                        <td className="py-2.5 text-right text-[#FBBF24]">
                          {s.hasOrdersAllWeeks ? "Active in other weeks" : "No orders anywhere"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                    <th className="py-2 pr-3 font-medium">Store ID</th>
                    <th className="py-2 pr-3 font-medium">City (from orders)</th>
                    <th className="py-2 pr-3 text-right font-medium">Orders</th>
                    <th className="py-2 pr-3 text-right font-medium">Night</th>
                    <th className="py-2 pr-3 text-right font-medium">Net GMV</th>
                    <th className="py-2 text-right font-medium">First → Last (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17203A]">
                  {unmatchedInOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-6 text-center text-xs text-[#4ADE80]"
                      >
                        100% matched — every ordering store_id exists in {audit.storesFileName}.
                      </td>
                    </tr>
                  ) : (
                    unmatchedInOrders.slice(0, 50).map((s) => (
                      <tr key={s.storeId} className="hover:bg-[#121B36]">
                        <td className="py-2.5 pr-3 font-mono text-[#FCA5A5]">
                          {s.storeId}
                        </td>
                        <td className="py-2.5 pr-3 text-[#9AAAD0]">{s.city}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-[#F1F5FF] tabular-nums">
                          {formatNumber(s.totalOrders)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums">
                          {formatNumber(s.nightOrders)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-[#F4F7FF] tabular-nums">
                          {formatINR(s.netGmv, 0)}
                        </td>
                        <td className="py-2.5 text-right font-mono text-[11px] text-[#7E8FB6] whitespace-nowrap tabular-nums">
                          {s.firstOrderDateIst || "—"} → {s.lastOrderDateIst || "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
