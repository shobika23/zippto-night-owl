import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Bike,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  Upload,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AnalyticsSnapshot,
  RiderPerformanceRow,
} from "../types/analytics";
import { KpiCard } from "../components/KpiCard";
import { ChartTooltip } from "../components/ChartTooltip";
import {
  exportRiderPerformanceCsv,
  exportUnmatchedRidersCsv,
} from "../lib/exportUtils";
import {
  formatDurationMin,
  formatINR,
  formatNumber,
  formatPct,
} from "../lib/formatters";

interface DeliveryPerformancePageProps {
  snapshot: AnalyticsSnapshot | null;
  isProcessing: boolean;
  progress: { stage: string; percent: number; detail?: string } | null;
  error: string | null;
  onUploadFiles: (files: FileList | File[], stayOnCurrentPage?: boolean) => void;
  onMergeRidersFile: (file: File) => void;
}

type RiderFilterTab = "all" | "top" | "night" | "day_only" | "missing";
type RiderSortKey =
  | "totalOrders"
  | "nightOrders"
  | "avgDeliveredMin"
  | "nightAvgDeliveredMin"
  | "dayAvgDeliveredMin"
  | "onTimePct"
  | "avgCostPerOrder";

const RIDER_PAGE_SIZE = 15;
const UNMATCHED_PAGE_SIZE = 10;

export function DeliveryPerformancePage({
  snapshot,
  isProcessing,
  progress,
  error,
  onUploadFiles,
  onMergeRidersFile,
}: DeliveryPerformancePageProps) {
  const fullUploadInputRef = useRef<HTMLInputElement>(null);
  const attachRidersInputRef = useRef<HTMLInputElement>(null);

  const [topChartMetric, setTopChartMetric] = useState<"onTimePct" | "totalOrders">("onTimePct");
  const [riderTab, setRiderTab] = useState<RiderFilterTab>("all");
  const [riderSearch, setRiderSearch] = useState("");
  const [riderSortKey, setRiderSortKey] = useState<RiderSortKey>("totalOrders");
  const [riderSortDesc, setRiderSortDesc] = useState(true);
  const [riderPage, setRiderPage] = useState(1);

  const [unmatchedTab, setUnmatchedTab] = useState<"in_file" | "in_orders">("in_file");
  const [unmatchedPage, setUnmatchedPage] = useState(1);

  // All hooks declared before any conditional return
  const filteredRiders = useMemo(() => {
    if (!snapshot) return [];
    const { riders, topRiders } = snapshot.riderAnalytics;
    let base: RiderPerformanceRow[];
    if (riderTab === "top") base = topRiders;
    else if (riderTab === "night") base = riders.filter((r) => r.nightOrders > 0);
    else if (riderTab === "day_only") base = riders.filter((r) => r.nightOrders === 0);
    else if (riderTab === "missing") {
      base = riders.filter((r) => r.matchStatus === "Missing in riders.csv");
    } else {
      base = riders;
    }

    const q = riderSearch.trim().toLowerCase();
    const searched = q
      ? base.filter(
          (r) =>
            r.riderId.toLowerCase().includes(q) ||
            r.riderName.toLowerCase().includes(q) ||
            r.city.toLowerCase().includes(q) ||
            r.vehicleType.toLowerCase().includes(q) ||
            r.shift.toLowerCase().includes(q)
        )
      : base;

    return [...searched].sort((a, b) => {
      const diff = a[riderSortKey] - b[riderSortKey];
      return riderSortDesc ? -diff : diff;
    });
  }, [snapshot, riderTab, riderSearch, riderSortKey, riderSortDesc]);

  const handleRiderSort = (key: RiderSortKey) => {
    if (riderSortKey === key) setRiderSortDesc((d) => !d);
    else {
      setRiderSortKey(key);
      setRiderSortDesc(
        key !== "avgDeliveredMin" &&
          key !== "nightAvgDeliveredMin" &&
          key !== "dayAvgDeliveredMin"
      );
    }
    setRiderPage(1);
  };

  // Pre-upload state when user opens Delivery Performance before uploading orders.csv
  if (!snapshot) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Delivery & Rider Performance
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            Upload orders.csv and riders.csv (or your full ZIP archive) to match riders on rider_id, analyze night vs day speed and SLA, and audit unmatched rider records.
          </p>
        </div>

        <div className="mx-auto max-w-3xl rounded-xl border border-dashed border-[#2C3C68] bg-[#0D1428] p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#161F3E] text-[#A78BFA]">
            <Bike className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-lg font-semibold text-[#F1F5FF]">
            Upload orders.csv & riders.csv
          </h3>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-[#8D9EC4]">
            All rider matching, unique rider counts, orders per rider, average delivery time, night vs day SLA comparison, and unmatched audits are computed directly from your uploaded data.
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

  const {
    kpis,
    hourly,
    deliveryBuckets,
    riderTiers,
    weekly,
    riderAnalytics,
  } = snapshot;
  const {
    audit,
    topRiders,
    riders,
    totalSummaryRowsAvailable,
    nightVsDayRiders,
    riderOrderDistribution,
  } = riderAnalytics;

  const topRidersChartData = topRiders.map((r) => ({
    label: r.riderId,
    onTimePct: r.onTimePct,
    totalOrders: r.totalOrders,
  }));

  const riderTotalPages = Math.max(
    1,
    Math.ceil(filteredRiders.length / RIDER_PAGE_SIZE)
  );
  const safeRiderPage = Math.min(riderPage, riderTotalPages);
  const riderSlice = filteredRiders.slice(
    (safeRiderPage - 1) * RIDER_PAGE_SIZE,
    safeRiderPage * RIDER_PAGE_SIZE
  );

  const activeUnmatchedLen =
    unmatchedTab === "in_file"
      ? audit.sampleUnmatchedInFile.length
      : audit.sampleUnmatchedInOrders.length;
  const unmatchedTotalPages = Math.max(
    1,
    Math.ceil(activeUnmatchedLen / UNMATCHED_PAGE_SIZE)
  );
  const safeUnmatchedPage = Math.min(unmatchedPage, unmatchedTotalPages);

  const totalUnmatchedRiders =
    audit.unmatchedRidersNoOrders + audit.unmatchedOrderRiderIds;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Delivery Performance, Riders & Refunds
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            {audit.hasRidersFile ? (
              <>
                Matched <span className="font-mono text-[#DCE4F7]">{audit.ridersFileName}</span> with cleaned orders on{" "}
                <span className="font-mono text-[#C4B5FD]">rider_id</span> · Monitors Q5 (on-time %), Q9 (refund rate), rider throughput, and delivery speed.
              </>
            ) : (
              <>
                Monitors Q5 (on-time % night vs day), Q9 (refund rate), and hourly payouts · Attach{" "}
                <span className="font-mono text-[#C4B5FD]">riders.csv</span> to unlock rider matching, metadata, and unmatched rider audits.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={attachRidersInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onMergeRidersFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => attachRidersInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3A64] bg-[#131C36] px-3.5 py-2 text-xs font-medium text-[#E6ECFA] transition-colors hover:bg-[#1B274A] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5 text-[#A78BFA]" />
            {audit.hasRidersFile ? "Replace riders.csv" : "Attach riders.csv"}
          </button>
          <button
            type="button"
            onClick={() => exportRiderPerformanceCsv(snapshot)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3A64] bg-[#0D1428] px-3.5 py-2 text-xs font-medium text-[#DCE4F7] transition-colors hover:border-[#7C5CFF] hover:text-white whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Riders CSV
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

      {/* Missing riders.csv banner */}
      {!audit.hasRidersFile && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3E3219] bg-[#19160E] px-4 py-3 text-xs text-[#F3D289]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#FBBF24]" />
            <span>
              <strong>riders.csv not attached yet.</strong> Rider stats below come from{" "}
              <span className="font-mono">orders.csv</span>. Upload <span className="font-mono">riders.csv</span> to match rider_id records and identify unmatched riders.
            </span>
          </div>
          <button
            type="button"
            onClick={() => attachRidersInputRef.current?.click()}
            className="whitespace-nowrap shrink-0 rounded-md bg-[#FBBF24] px-3 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F59E0B]"
          >
            Upload riders.csv
          </button>
        </div>
      )}

      {/* KPI Row 1: Rider Fleet & Matching */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Unique Riders"
          value={formatNumber(
            audit.hasRidersFile
              ? audit.totalUniqueRidersInFile
              : audit.totalActiveRidersInWindow
          )}
          tone="night"
          secondary={`${formatNumber(audit.totalActiveRidersInWindow)} active in window`}
          comparison={
            audit.hasRidersFile
              ? `${formatNumber(audit.rawRiderRows)} raw rows (${formatNumber(audit.duplicateRiderIdsRemoved)} dupes)`
              : "From cleaned orders.csv"
          }
        />
        <KpiCard
          label="Avg Orders / Rider"
          value={audit.avgOrdersPerActiveRider.toFixed(1)}
          secondary={`${formatNumber(audit.nightActiveRiders)} night · ${formatNumber(audit.dayActiveRiders)} day riders`}
          comparison={
            audit.hasRidersFile
              ? `${audit.avgOrdersPerTotalRider.toFixed(1)} across eligible fleet`
              : undefined
          }
        />
        <KpiCard
          label="Avg Delivery Time"
          value={formatDurationMin(audit.avgDeliveryMinOverall)}
          secondary={`Night ${formatDurationMin(audit.avgDeliveryMinNight)} · Day ${formatDurationMin(audit.avgDeliveryMinDay)}`}
        />
        <KpiCard
          label="Unmatched Rider Records"
          value={
            audit.hasRidersFile ? formatNumber(totalUnmatchedRiders) : "—"
          }
          tone={
            audit.hasRidersFile && totalUnmatchedRiders > 0
              ? "warning"
              : "default"
          }
          secondary={
            audit.hasRidersFile
              ? `${formatNumber(audit.unmatchedRidersNoOrders)} in file (0 ord) · ${formatNumber(audit.unmatchedOrderRiderIds)} missing`
              : "Attach riders.csv"
          }
          comparison={
            audit.hasRidersFile
              ? `${formatPct(audit.matchRateOrdersPct, 2)} of orders matched`
              : undefined
          }
        />
      </div>

      {/* KPI Row 2: Existing Q5 & Q9 KPIs (preserved verbatim) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Night On-Time % (Q5)"
          value={formatPct(kpis.nightOnTimePct, 2)}
          tone={kpis.nightOnTimePct >= 85 ? "positive" : "warning"}
          secondary={`Avg ${formatDurationMin(kpis.nightAvgDeliveredMin)}`}
        />
        <KpiCard
          label="Day On-Time % (Q5)"
          value={formatPct(kpis.dayOnTimePct, 2)}
          tone={kpis.dayOnTimePct >= 85 ? "positive" : "warning"}
          secondary={`Avg ${formatDurationMin(kpis.dayAvgDeliveredMin)}`}
        />
        <KpiCard
          label="Night Refund Rate (Q9)"
          value={formatPct(kpis.nightRefundRatePct, 2)}
          tone={kpis.nightRefundRatePct > 3 ? "negative" : "default"}
          secondary={formatINR(kpis.nightRefundGmv)}
        />
        <KpiCard
          label="Day Refund Rate (Q9)"
          value={formatPct(kpis.dayRefundRatePct, 2)}
          secondary={formatINR(kpis.dayRefundGmv)}
          comparison={`Avg rider ${formatINR(
            kpis.totalOrders > 0 ? kpis.riderCost / kpis.totalOrders : 0,
            2
          )}`}
        />
      </div>

      {/* Rider Join Audit Strip */}
      {audit.hasRidersFile && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              rider_id Join & Deduplication Audit
            </h3>
            <span className="text-[11px] text-[#7E8FB6]">
              Riders in {audit.ridersFileName} with zero orders across all weeks:{" "}
              <span className="font-mono text-[#FBBF24] tabular-nums">
                {formatNumber(audit.unmatchedRidersAllWeeks)}
              </span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Raw Rows</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#F1F5FF] tabular-nums">
                {formatNumber(audit.rawRiderRows)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Duplicate IDs Removed</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#FBBF24] tabular-nums">
                {formatNumber(audit.duplicateRiderIdsRemoved)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Missing ID Rows</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#F87171] tabular-nums">
                {formatNumber(audit.missingRiderIdRows)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Rider Match Rate</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#4ADE80] tabular-nums">
                {formatPct(audit.matchRateRidersPct, 1)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Orders w/ Missing ID</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#F87171] tabular-nums">
                {formatNumber(audit.ordersWithMissingRiderId)}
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

      {/* Night vs Day Rider Performance Summary */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <h3 className="mb-4 font-display text-sm font-semibold text-[#F1F5FF]">
          Night vs Day Rider Performance Comparison
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-3 font-medium">Window</th>
                <th className="py-2 pr-3 text-right font-medium">Active Riders</th>
                <th className="py-2 pr-3 text-right font-medium">Orders</th>
                <th className="py-2 pr-3 text-right font-medium">Orders / Rider</th>
                <th className="py-2 pr-3 text-right font-medium">Avg Delivery Time</th>
                <th className="py-2 pr-3 text-right font-medium">On-Time %</th>
                <th className="py-2 pr-3 text-right font-medium">Avg Rider Payout</th>
                <th className="py-2 text-right font-medium">Refund Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {nightVsDayRiders.map((w) => (
                <tr key={w.window} className="hover:bg-[#121B36]">
                  <td className="py-2.5 pr-3 font-medium text-[#F1F5FF]">
                    {w.window}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatNumber(w.activeRiders)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatNumber(w.orders)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#5EA8FF] tabular-nums">
                    {w.avgOrdersPerRider.toFixed(1)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatDurationMin(w.avgDeliveredMin)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums">
                    {formatPct(w.onTimePct, 2)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatINR(w.avgCostPerOrder, 2)}
                  </td>
                  <td className="py-2.5 text-right font-mono text-[#FB7185] tabular-nums">
                    {formatPct(w.refundRatePct, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Existing Charts Row 1 */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Hourly On-Time % & Refund Rate (IST)
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            Compare late-night SLA dips against refund spikes
          </p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={hourly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#8D9EC4", fontSize: 10 }}
                  interval={2}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fill: "#FB7185", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatPct(v, 2)} />
                  }
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="onTimePct"
                  name="On-Time %"
                  stroke="#5EA8FF"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="refundRatePct"
                  name="Refund Rate %"
                  stroke="#FB7185"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Hourly Rider Cost per Order (IST)
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            Actual payouts sourced from cost_rider_by_hour.csv
          </p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#8D9EC4", fontSize: 10 }}
                  interval={2}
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
                <Bar
                  dataKey="riderCostPerOrder"
                  name="Rider Cost / Order"
                  fill="#A78BFA"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Existing Charts Row 2 */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Delivery Time Distribution (Night vs Day)
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            % of delivered orders falling in each completion bucket
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deliveryBuckets} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="bucket"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatPct(v, 2)} />
                  }
                />
                <Bar
                  dataKey="nightSharePct"
                  name="Night Share %"
                  fill="#A78BFA"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="daySharePct"
                  name="Day Share %"
                  fill="#5EA8FF"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Weekly On-Time SLA Trend (Night vs Day)
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            Tracks SLA stability before and after Night Owl launch
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weekly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatPct(v, 2)} />
                  }
                />
                <Line
                  type="monotone"
                  dataKey="dayOnTimePct"
                  name="Day On-Time %"
                  stroke="#5EA8FF"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="nightOnTimePct"
                  name="Night On-Time %"
                  stroke="#A78BFA"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* New Rider Charts Row: Top 10 Riders + Orders Per Rider Distribution */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Top 10 Performing Riders
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Prioritizes riders with 5+ deliveries ranked by On-Time %, volume, and speed
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-[#090F22] p-0.5">
              <button
                type="button"
                onClick={() => setTopChartMetric("onTimePct")}
                className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  topChartMetric === "onTimePct"
                    ? "bg-[#7C5CFF] text-white"
                    : "text-[#8D9EC4] hover:text-white"
                }`}
              >
                On-Time %
              </button>
              <button
                type="button"
                onClick={() => setTopChartMetric("totalOrders")}
                className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  topChartMetric === "totalOrders"
                    ? "bg-[#5EA8FF] text-[#090F22]"
                    : "text-[#8D9EC4] hover:text-white"
                }`}
              >
                Orders
              </button>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topRidersChartData}
                layout="vertical"
                margin={{ top: 0, right: 16, left: 10, bottom: 0 }}
              >
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  domain={topChartMetric === "onTimePct" ? [0, 100] : [0, "auto"]}
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) =>
                    topChartMetric === "onTimePct" ? `${v}%` : formatNumber(v)
                  }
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
                    <ChartTooltip
                      valueFormatter={(v) =>
                        topChartMetric === "onTimePct"
                          ? formatPct(v, 1)
                          : formatNumber(v)
                      }
                    />
                  }
                />
                <Bar
                  dataKey={topChartMetric}
                  name={topChartMetric === "onTimePct" ? "On-Time %" : "Orders"}
                  fill={topChartMetric === "onTimePct" ? "#7C5CFF" : "#5EA8FF"}
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Orders Handled per Rider Distribution
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            Active riders grouped by completed deliveries in window
          </p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={riderOrderDistribution}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="bucket"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatNumber(v)}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatNumber(v)} />
                  }
                />
                <Bar
                  dataKey="riders"
                  name="Active Riders"
                  fill="#A78BFA"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Existing Rider SLA Tiers */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <h3 className="mb-4 font-display text-sm font-semibold text-[#F1F5FF]">
          Rider SLA Performance Tiers
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-3 font-medium">Tier</th>
                <th className="py-2 pr-3 text-right font-medium">Riders</th>
                <th className="py-2 pr-3 text-right font-medium">Delivered Orders</th>
                <th className="py-2 pr-3 text-right font-medium">On-Time %</th>
                <th className="py-2 text-right font-medium">Avg Delivery Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {riderTiers.map((t) => (
                <tr key={t.bucket} className="hover:bg-[#121B36]">
                  <td className="py-2.5 pr-3 font-medium text-[#F1F5FF]">
                    {t.bucket}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatNumber(t.count)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatNumber(t.orders)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums">
                    {formatPct(t.onTimePct, 2)}
                  </td>
                  <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                    {formatDurationMin(t.avgDeliveredMin)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Rider-Wise Delivery Performance Table */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              Rider-Wise Delivery Performance
            </h3>
            <p className="mt-0.5 text-xs text-[#7E8FB6]">
              Top {formatNumber(riders.length)} riders by order volume out of {formatNumber(totalSummaryRowsAvailable)} active riders in window
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6D7FA6]" />
            <input
              type="text"
              value={riderSearch}
              onChange={(e) => {
                setRiderSearch(e.target.value);
                setRiderPage(1);
              }}
              placeholder="Search rider ID, name, city..."
              className="w-56 rounded-lg border border-[#223054] bg-[#090F22] py-1.5 pr-3 pl-8 text-xs text-[#E6ECFA] placeholder-[#5F7199] focus:border-[#7C5CFF] focus:outline-none"
            />
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-[#1E2949] pb-3">
          {(
            [
              { id: "all", label: `All Active (${formatNumber(riders.length)})` },
              { id: "top", label: "Top 10" },
              { id: "night", label: "Night Riders" },
              { id: "day_only", label: "Day-Only" },
              ...(audit.hasRidersFile
                ? [
                    {
                      id: "missing" as const,
                      label: `Missing in riders.csv (${formatNumber(audit.unmatchedOrderRiderIds)})`,
                    },
                  ]
                : []),
            ] as Array<{ id: RiderFilterTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setRiderTab(t.id);
                setRiderPage(1);
              }}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                riderTab === t.id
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
                <th className="py-2 pr-3 font-medium">Rider ID</th>
                <th className="py-2 pr-3 font-medium">City · Info</th>
                <th className="py-2 pr-3 font-medium">Match</th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleRiderSort("totalOrders")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Orders <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleRiderSort("nightOrders")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Night (Day) <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleRiderSort("avgDeliveredMin")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Avg Min <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleRiderSort("nightAvgDeliveredMin")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Night Min <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleRiderSort("dayAvgDeliveredMin")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Day Min <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleRiderSort("onTimePct")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    On-Time % <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleRiderSort("avgCostPerOrder")}
                    className="inline-flex items-center gap-1 hover:text-white whitespace-nowrap"
                  >
                    Avg Payout <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {riderSlice.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="py-8 text-center text-xs text-[#7E8FB6]"
                  >
                    No rider rows match the current filter and search query.
                  </td>
                </tr>
              ) : (
                riderSlice.map((r) => (
                  <tr key={`${r.riderId}-${r.matchStatus}`} className="hover:bg-[#121B36]">
                    <td className="py-2.5 pr-3 font-mono text-[#E6ECFA]">
                      {r.riderId}
                      {r.riderName ? (
                        <div className="font-sans text-[11px] text-[#6E81AB]">
                          {r.riderName}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 text-[#9AAAD0]">
                      {r.city}
                      {r.vehicleType || r.shift ? (
                        <span className="text-[#6E81AB]">
                          {" "}
                          · {[r.vehicleType, r.shift].filter(Boolean).join(" / ")}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span
                        className={
                          r.matchStatus === "Matched"
                            ? "text-[#4ADE80]"
                            : r.matchStatus === "Missing in riders.csv"
                              ? "text-[#F87171]"
                              : "text-[#8D9EC4]"
                        }
                      >
                        {r.matchStatus === "Missing in riders.csv"
                          ? "Unmatched"
                          : r.matchStatus === "No riders.csv"
                            ? "No file"
                            : "Matched"}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#F1F5FF] tabular-nums">
                      {formatNumber(r.totalOrders)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums whitespace-nowrap">
                      {formatNumber(r.nightOrders)}{" "}
                      <span className="text-[#6E81AB]">
                        ({formatNumber(r.dayOrders)})
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {formatDurationMin(r.avgDeliveredMin)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#A78BFA] tabular-nums">
                      {r.nightOrders > 0
                        ? formatDurationMin(r.nightAvgDeliveredMin)
                        : "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#5EA8FF] tabular-nums">
                      {r.dayOrders > 0
                        ? formatDurationMin(r.dayAvgDeliveredMin)
                        : "—"}
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-mono font-semibold tabular-nums ${
                        r.onTimePct >= 85
                          ? "text-[#4ADE80]"
                          : r.onTimePct >= 70
                            ? "text-[#FBBF24]"
                            : "text-[#FB7185]"
                      }`}
                    >
                      {formatPct(r.onTimePct, 1)}
                    </td>
                    <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {formatINR(r.avgCostPerOrder, 1)}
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
            {filteredRiders.length === 0
              ? 0
              : (safeRiderPage - 1) * RIDER_PAGE_SIZE + 1}
            –
            {Math.min(safeRiderPage * RIDER_PAGE_SIZE, filteredRiders.length)}{" "}
            of {formatNumber(filteredRiders.length)} riders
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safeRiderPage <= 1}
              onClick={() => setRiderPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-[#223054] p-1.5 text-[#CBD5F1] hover:bg-[#162040] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 font-mono tabular-nums">
              {safeRiderPage} / {riderTotalPages}
            </span>
            <button
              type="button"
              disabled={safeRiderPage >= riderTotalPages}
              onClick={() =>
                setRiderPage((p) => Math.min(riderTotalPages, p + 1))
              }
              className="rounded-md border border-[#223054] p-1.5 text-[#CBD5F1] hover:bg-[#162040] disabled:opacity-40"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Unmatched Rider Records Audit Table */}
      {audit.hasRidersFile && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Unmatched Rider Records Audit
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Riders listed in {audit.ridersFileName} with zero orders in window, and ordering rider_ids missing from {audit.ridersFileName} (samples capped at 150 rows).
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportUnmatchedRidersCsv(snapshot, unmatchedTab)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#2C3C68] bg-[#131C36] px-3 py-1.5 text-xs font-medium text-[#CBD5F1] hover:bg-[#1B274A]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-[#1E2949] pb-3">
            <button
              type="button"
              onClick={() => {
                setUnmatchedTab("in_file");
                setUnmatchedPage(1);
              }}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                unmatchedTab === "in_file"
                  ? "bg-[#FBBF24] text-[#111827]"
                  : "bg-[#111A33] text-[#9AAAD0] hover:bg-[#192547]"
              }`}
            >
              In riders.csv · 0 Orders ({formatNumber(audit.unmatchedRidersNoOrders)})
            </button>
            <button
              type="button"
              onClick={() => {
                setUnmatchedTab("in_orders");
                setUnmatchedPage(1);
              }}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                unmatchedTab === "in_orders"
                  ? "bg-[#F87171] text-[#111827]"
                  : "bg-[#111A33] text-[#9AAAD0] hover:bg-[#192547]"
              }`}
            >
              In orders.csv · Missing in File ({formatNumber(audit.unmatchedOrderRiderIds)})
            </button>
          </div>

          <div className="overflow-x-auto">
            {unmatchedTab === "in_file" ? (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                    <th className="py-2 pr-3 font-medium">Rider ID</th>
                    <th className="py-2 pr-3 font-medium">City</th>
                    <th className="py-2 pr-3 font-medium">Vehicle / Shift</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Other Weeks?</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17203A]">
                  {audit.sampleUnmatchedInFile.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-6 text-center text-xs text-[#4ADE80]"
                      >
                        Every rider in {audit.ridersFileName} handled orders in the active filter window.
                      </td>
                    </tr>
                  ) : (
                    audit.sampleUnmatchedInFile
                      .slice(
                        (safeUnmatchedPage - 1) * UNMATCHED_PAGE_SIZE,
                        safeUnmatchedPage * UNMATCHED_PAGE_SIZE
                      )
                      .map((r) => (
                        <tr key={r.riderId} className="hover:bg-[#121B36]">
                          <td className="py-2.5 pr-3 font-mono text-[#E6ECFA]">
                            {r.riderId}
                            {r.riderName ? ` · ${r.riderName}` : ""}
                          </td>
                          <td className="py-2.5 pr-3 text-[#9AAAD0]">
                            {r.city || "—"}
                          </td>
                          <td className="py-2.5 pr-3 text-[#9AAAD0]">
                            {[r.vehicleType, r.shift].filter(Boolean).join(" / ") || "—"}
                          </td>
                          <td className="py-2.5 pr-3 text-[#7E8FB6]">
                            {r.status || "—"}
                          </td>
                          <td className="py-2.5 text-right text-[#FBBF24]">
                            {r.hasOrdersAllWeeks
                              ? "Active in other weeks"
                              : "No orders anywhere"}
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
                    <th className="py-2 pr-3 font-medium">Rider ID</th>
                    <th className="py-2 pr-3 font-medium">City</th>
                    <th className="py-2 pr-3 text-right font-medium">Orders</th>
                    <th className="py-2 pr-3 text-right font-medium">Night</th>
                    <th className="py-2 pr-3 text-right font-medium">Avg Min</th>
                    <th className="py-2 text-right font-medium">On-Time %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17203A]">
                  {audit.sampleUnmatchedInOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-6 text-center text-xs text-[#4ADE80]"
                      >
                        100% matched — every ordering rider_id exists in {audit.ridersFileName}.
                      </td>
                    </tr>
                  ) : (
                    audit.sampleUnmatchedInOrders
                      .slice(
                        (safeUnmatchedPage - 1) * UNMATCHED_PAGE_SIZE,
                        safeUnmatchedPage * UNMATCHED_PAGE_SIZE
                      )
                      .map((r) => (
                        <tr key={r.riderId} className="hover:bg-[#121B36]">
                          <td className="py-2.5 pr-3 font-mono text-[#FCA5A5]">
                            {r.riderId}
                          </td>
                          <td className="py-2.5 pr-3 text-[#9AAAD0]">{r.city}</td>
                          <td className="py-2.5 pr-3 text-right font-mono text-[#F1F5FF] tabular-nums">
                            {formatNumber(r.totalOrders)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums">
                            {formatNumber(r.nightOrders)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                            {formatDurationMin(r.avgDeliveredMin)}
                          </td>
                          <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                            {formatPct(r.onTimePct, 1)}
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            )}
          </div>

          {activeUnmatchedLen > UNMATCHED_PAGE_SIZE && (
            <div className="mt-4 flex items-center justify-between text-xs text-[#7E8FB6]">
              <span className="tabular-nums">
                Page {safeUnmatchedPage} of {unmatchedTotalPages} (
                {formatNumber(activeUnmatchedLen)} sample rows)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeUnmatchedPage <= 1}
                  onClick={() => setUnmatchedPage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-[#223054] p-1.5 text-[#CBD5F1] hover:bg-[#162040] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safeUnmatchedPage >= unmatchedTotalPages}
                  onClick={() =>
                    setUnmatchedPage((p) => Math.min(unmatchedTotalPages, p + 1))
                  }
                  className="rounded-md border border-[#223054] p-1.5 text-[#CBD5F1] hover:bg-[#162040] disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
