import { useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  Upload,
  Users,
} from "lucide-react";
import type {
  AnalyticsSnapshot,
  CustomerOrderSummaryRow,
} from "../types/analytics";
import { KpiCard } from "../components/KpiCard";
import { ChartTooltip } from "../components/ChartTooltip";
import { formatINR, formatNumber, formatPct } from "../lib/formatters";
import {
  exportCustomerSummaryCsv,
  exportUnmatchedCustomersCsv,
} from "../lib/exportUtils";

interface CustomerInsightsPageProps {
  snapshot: AnalyticsSnapshot | null;
  isProcessing: boolean;
  progress: { stage: string; percent: number; detail?: string } | null;
  error: string | null;
  onUploadFiles: (files: FileList | File[], stayOnCurrentPage?: boolean) => void;
  onMergeCustomersFile: (file: File) => void;
}

type SummaryFilterTab =
  | "all"
  | "repeat"
  | "night_repeat"
  | "one_time"
  | "missing";

type SummarySortKey =
  | "netGmv"
  | "totalOrders"
  | "nightOrders"
  | "aov"
  | "refundGmv"
  | "onTimePct";

const SUMMARY_PAGE_SIZE = 15;
const UNMATCHED_PAGE_SIZE = 10;

export function CustomerInsightsPage({
  snapshot,
  isProcessing,
  progress,
  error,
  onUploadFiles,
  onMergeCustomersFile,
}: CustomerInsightsPageProps) {
  const fullUploadInputRef = useRef<HTMLInputElement>(null);
  const attachCustomersInputRef = useRef<HTMLInputElement>(null);

  const [summaryTab, setSummaryTab] = useState<SummaryFilterTab>("all");
  const [summarySearch, setSummarySearch] = useState("");
  const [sortKey, setSortKey] = useState<SummarySortKey>("netGmv");
  const [sortDesc, setSortDesc] = useState(true);
  const [summaryPage, setSummaryPage] = useState(1);

  const [unmatchedTab, setUnmatchedTab] = useState<"in_file" | "in_orders">(
    "in_file"
  );
  const [unmatchedSearch, setUnmatchedSearch] = useState("");
  const [unmatchedPage, setUnmatchedPage] = useState(1);

  const handleSort = (key: SummarySortKey) => {
    if (sortKey === key) {
      setSortDesc((d) => !d);
    } else {
      setSortKey(key);
      setSortDesc(true);
    }
    setSummaryPage(1);
  };

  // Filtered & sorted customer-wise order summary rows (always called before early return)
  const filteredSummaryRows = useMemo(() => {
    if (!snapshot) return [];
    const { audit, topCustomers } = snapshot.customerAnalytics;
    let base: CustomerOrderSummaryRow[];
    if (summaryTab === "missing") {
      base = audit.sampleUnmatchedInOrders.map((u) => ({
        customerId: u.customerId,
        city: u.city,
        segment: "",
        signupDate: "",
        matchStatus: "Missing in customers.csv",
        experimentGroup: "Unassigned",
        totalOrders: u.totalOrders,
        nightOrders: u.nightOrders,
        dayOrders: u.dayOrders,
        nightSharePct:
          u.totalOrders > 0 ? (u.nightOrders / u.totalOrders) * 100 : 0,
        gmv: u.gmv,
        discount: 0,
        deliveryFee: 0,
        refundGmv: Math.max(0, u.gmv - u.netGmv),
        netGmv: u.netGmv,
        aov: u.totalOrders > 0 ? u.gmv / u.totalOrders : 0,
        onTimePct: 0,
        isRepeat: u.totalOrders >= 2,
        isNightRepeat: u.nightOrders >= 2,
        firstOrderDateIst: u.firstOrderDateIst,
        lastOrderDateIst: u.lastOrderDateIst,
      }));
    } else {
      base = topCustomers.filter((r) => {
        if (summaryTab === "repeat") return r.isRepeat;
        if (summaryTab === "night_repeat") return r.isNightRepeat;
        if (summaryTab === "one_time") return !r.isRepeat;
        return true;
      });
    }

    const q = summarySearch.trim().toLowerCase();
    const searched = q
      ? base.filter(
          (r) =>
            r.customerId.toLowerCase().includes(q) ||
            r.city.toLowerCase().includes(q) ||
            r.segment.toLowerCase().includes(q)
        )
      : base;

    return [...searched].sort((a, b) => {
      const diff = a[sortKey] - b[sortKey];
      return sortDesc ? -diff : diff;
    });
  }, [snapshot, summaryTab, summarySearch, sortKey, sortDesc]);

  const filteredUnmatchedInFile = useMemo(() => {
    if (!snapshot) return [];
    const list = snapshot.customerAnalytics.audit.sampleUnmatchedInFile;
    const q = unmatchedSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) =>
        r.customerId.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        r.segment.toLowerCase().includes(q)
    );
  }, [snapshot, unmatchedSearch]);

  const filteredUnmatchedInOrders = useMemo(() => {
    if (!snapshot) return [];
    const list = snapshot.customerAnalytics.audit.sampleUnmatchedInOrders;
    const q = unmatchedSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) =>
        r.customerId.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q)
    );
  }, [snapshot, unmatchedSearch]);

  // Pre-upload state when user opens Customer Insights directly before uploading orders.csv
  if (!snapshot) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Customer Insights & Matching
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            Upload orders.csv and customers.csv (or your full ZIP archive) to match customer_id records, audit unmatched accounts, and compute real repeat retention metrics.
          </p>
        </div>

        <div className="mx-auto max-w-3xl rounded-xl border border-dashed border-[#2C3C68] bg-[#0D1428] p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#161F3E] text-[#A78BFA]">
            <Users className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-lg font-semibold text-[#F1F5FF]">
            Upload orders.csv & customers.csv
          </h3>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-[#8D9EC4]">
            All matching, deduplication, unique vs repeat classification, night-time repeat rate (00:00–04:00 IST), and customer-wise order summaries are computed strictly from your uploaded files in the browser. Zero dummy data is used.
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
              {progress.detail && (
                <p className="mt-1 text-[11px] text-[#7E8FB6]">{progress.detail}</p>
              )}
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

  const { kpis, customerCohorts, customerAnalytics, cities, promoBreakdown } =
    snapshot;
  const {
    audit,
    topCustomers,
    totalSummaryRowsAvailable,
    segments,
    signupCohorts,
    overallCohorts,
  } = customerAnalytics;

  const cityRepeatData = [...cities]
    .filter((c) => c.nightOrders > 0)
    .sort((a, b) => b.nightRepeatRatePct - a.nightRepeatRatePct);

  const matchCompositionData = audit.hasCustomersFile
    ? [
        {
          label: "Matched Active",
          count: audit.matchedCustomersWithOrders,
          color: "#A78BFA",
        },
        {
          label: "In File · 0 Orders",
          count: audit.unmatchedCustomersNoOrders,
          color: "#FBBF24",
        },
        {
          label: "Orders · Missing in File",
          count: audit.unmatchedOrderCustomerIds,
          color: "#F87171",
        },
      ]
    : [
        {
          label: "Repeat (2+ Orders)",
          count: audit.repeatCustomers,
          color: "#7C5CFF",
        },
        {
          label: "One-Time (1 Order)",
          count: audit.uniqueOneTimeCustomers,
          color: "#5EA8FF",
        },
      ];

  const summaryTotalPages = Math.max(
    1,
    Math.ceil(filteredSummaryRows.length / SUMMARY_PAGE_SIZE)
  );
  const safeSummaryPage = Math.min(summaryPage, summaryTotalPages);
  const summarySlice = filteredSummaryRows.slice(
    (safeSummaryPage - 1) * SUMMARY_PAGE_SIZE,
    safeSummaryPage * SUMMARY_PAGE_SIZE
  );

  const activeUnmatchedListLen =
    unmatchedTab === "in_file"
      ? filteredUnmatchedInFile.length
      : filteredUnmatchedInOrders.length;
  const unmatchedTotalPages = Math.max(
    1,
    Math.ceil(activeUnmatchedListLen / UNMATCHED_PAGE_SIZE)
  );
  const safeUnmatchedPage = Math.min(unmatchedPage, unmatchedTotalPages);

  const totalUnmatchedRecords =
    audit.unmatchedCustomersNoOrders + audit.unmatchedOrderCustomerIds;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Customer Insights, Matching & Retention
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            {audit.hasCustomersFile ? (
              <>
                Joined <span className="font-mono text-[#DCE4F7]">{audit.customersFileName}</span> with cleaned orders on{" "}
                <span className="font-mono text-[#C4B5FD]">customer_id</span> ·{" "}
                {formatNumber(audit.duplicateCustomerIdsRemoved)} duplicate IDs deduplicated · Question 8 night repeat rate active.
              </>
            ) : (
              <>
                Showing order-derived customer retention from cleaned orders · Attach{" "}
                <span className="font-mono text-[#C4B5FD]">customers.csv</span> to unlock customer_id matching, unmatched record audit, and segments.
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={attachCustomersInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onMergeCustomersFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => attachCustomersInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#2C3C68] bg-[#131C36] px-3.5 py-2 text-xs font-medium text-[#E6ECFA] transition-colors hover:bg-[#1B274A] disabled:opacity-60"
          >
            <Upload className="h-3.5 w-3.5 text-[#A78BFA]" />
            {audit.hasCustomersFile ? "Replace customers.csv" : "Attach customers.csv"}
          </button>
          <button
            type="button"
            onClick={() => exportCustomerSummaryCsv(snapshot)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#2C3C68] bg-[#0D1428] px-3.5 py-2 text-xs font-medium text-[#CBD5F1] transition-colors hover:bg-[#162040]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Summary CSV
          </button>
        </div>
      </div>

      {/* Inline upload progress or error if merging customers.csv */}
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

      {/* Missing customers.csv notice */}
      {!audit.hasCustomersFile && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3E3219] bg-[#19160E] px-4 py-3 text-xs text-[#F3D289]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#FBBF24]" />
            <span>
              <strong>customers.csv not attached yet.</strong> Order-based unique/repeat counts are shown below from{" "}
              <span className="font-mono">orders.csv</span>. Upload <span className="font-mono">customers.csv</span> to match records and inspect unmatched accounts.
            </span>
          </div>
          <button
            type="button"
            onClick={() => attachCustomersInputRef.current?.click()}
            className="whitespace-nowrap shrink-0 rounded-md bg-[#FBBF24] px-3 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F59E0B]"
          >
            Upload customers.csv
          </button>
        </div>
      )}

      {/* KPI Row 1: Total Customers, Matching Audit, Unique vs Repeat */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Customers"
          value={formatNumber(
            audit.hasCustomersFile
              ? audit.totalUniqueCustomersInFile
              : audit.totalActiveCustomers
          )}
          tone="night"
          secondary={
            audit.hasCustomersFile
              ? `${formatNumber(audit.nonTestCustomersInFile)} non-test · ${formatNumber(audit.testCustomersInFile)} test`
              : `${formatNumber(audit.totalActiveCustomers)} active in window`
          }
          comparison={
            audit.hasCustomersFile
              ? `${formatNumber(audit.rawCustomerRows)} raw rows (${formatNumber(audit.duplicateCustomerIdsRemoved)} dupes removed)`
              : "From cleaned orders.csv"
          }
        />
        <KpiCard
          label="Matched Customers"
          value={
            audit.hasCustomersFile
              ? formatNumber(audit.matchedCustomersWithOrders)
              : "—"
          }
          secondary={
            audit.hasCustomersFile
              ? `${formatPct(audit.matchRateOrdersPct, 2)} of orders matched`
              : "Attach customers.csv"
          }
          comparison={
            audit.hasCustomersFile
              ? `${formatPct(audit.matchRateCustomersPct, 1)} of eligible file users`
              : "Join key: customer_id"
          }
        />
        <KpiCard
          label="Unmatched Records"
          value={
            audit.hasCustomersFile ? formatNumber(totalUnmatchedRecords) : "—"
          }
          secondary={
            audit.hasCustomersFile
              ? `${formatNumber(audit.unmatchedCustomersNoOrders)} in file (0 orders)`
              : "Attach customers.csv"
          }
          comparison={
            audit.hasCustomersFile
              ? `${formatNumber(audit.unmatchedOrderCustomerIds)} order IDs missing in file`
              : undefined
          }
        />
        <KpiCard
          label="Repeat Customers (2+)"
          value={formatNumber(audit.repeatCustomers)}
          secondary={`${formatPct(audit.repeatRatePct, 2)} overall repeat rate`}
          comparison={`${formatNumber(audit.uniqueOneTimeCustomers)} one-time · ${formatNumber(audit.totalActiveCustomers)} active`}
        />
      </div>

      {/* KPI Row 2: Night & Day Repeat Behavior (preserves original Q8 KPIs) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Night Repeat Rate (Q8)"
          value={formatPct(kpis.nightRepeatRatePct, 2)}
          tone="night"
          secondary={`${formatNumber(kpis.nightRepeatCustomers)} repeat`}
          comparison={`${formatNumber(audit.nightUniqueOneTimeCustomers)} one-time of ${formatNumber(kpis.nightCustomers)} night users`}
        />
        <KpiCard
          label="Day Repeat Rate"
          value={formatPct(kpis.dayRepeatRatePct, 2)}
          secondary={`${formatNumber(kpis.dayRepeatCustomers)} repeat`}
          comparison={`${formatNumber(audit.dayUniqueOneTimeCustomers)} one-time of ${formatNumber(kpis.dayCustomers)} day users`}
        />
        <KpiCard
          label="Night Avg Orders / User"
          value={(kpis.nightCustomers > 0
            ? kpis.nightOrders / kpis.nightCustomers
            : 0
          ).toFixed(2)}
          secondary={`Night AOV ${formatINR(kpis.nightAov, 0)}`}
        />
        <KpiCard
          label="Day Avg Orders / User"
          value={(kpis.dayCustomers > 0
            ? kpis.dayOrders / kpis.dayCustomers
            : 0
          ).toFixed(2)}
          secondary={`Day AOV ${formatINR(kpis.dayAov, 0)}`}
        />
      </div>

      {/* Customer Matching Reconciliation Strip */}
      {audit.hasCustomersFile && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              customer_id Join & Deduplication Audit
            </h3>
            <span className="text-[11px] text-[#7E8FB6]">
              All-time customers in file with zero cleaned orders:{" "}
              <span className="font-mono text-[#FBBF24] tabular-nums">
                {formatNumber(audit.unmatchedCustomersAllWeeks)}
              </span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Raw Rows</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#F1F5FF] tabular-nums">
                {formatNumber(audit.rawCustomerRows)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Duplicate IDs Removed</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#FBBF24] tabular-nums">
                {formatNumber(audit.duplicateCustomerIdsRemoved)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Missing ID Rows</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#F87171] tabular-nums">
                {formatNumber(audit.missingCustomerIdRows)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Test Accounts</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#A78BFA] tabular-nums">
                {formatNumber(audit.testCustomersInFile)}
              </div>
            </div>
            <div className="rounded-lg border border-[#182342] bg-[#090F22] p-3">
              <div className="text-[11px] text-[#7E8FB6]">Orders w/ Missing ID</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#F87171] tabular-nums">
                {formatNumber(audit.ordersWithMissingCustomerId)}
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

      {/* Charts Row 1: Match/Composition + Order Frequency Distribution */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            {audit.hasCustomersFile
              ? "Customer Matching Breakdown (Active Filter Window)"
              : "Unique vs Repeat Active Customers"}
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            {audit.hasCustomersFile
              ? "Exact deduplicated customer counts across matched orders, zero-order file records, and missing order IDs"
              : "Combined Day + Night unique ordering customers split by 1-order vs 2+ orders"}
          </p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={matchCompositionData}
                margin={{ top: 8, right: 16, left: 4, bottom: 0 }}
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
                  tickFormatter={(v) => formatNumber(v)}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatNumber(v)} />
                  }
                />
                <Bar dataKey="count" name="Customers" radius={[4, 4, 0, 0]}>
                  {matchCompositionData.map((entry) => (
                    <Cell key={entry.label} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Order Frequency Distribution (% of Customers)
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Share of customers by number of orders placed in window
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#8D9EC4]">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#A78BFA]" />
                Night
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#5EA8FF]" />
                Day
              </span>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={customerCohorts}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#1B2644"
                  strokeDasharray="3 3"
                  vertical={false}
                />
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
                  name="Night Customers %"
                  fill="#A78BFA"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="daySharePct"
                  name="Day Customers %"
                  fill="#5EA8FF"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Night Repeat Rate by City + Segment or Overall Cohort */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Night Repeat Rate by City (2+ Night Orders)
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            Markets with stronger habit formation at 00:00–04:00 IST
          </p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={cityRepeatData}
                layout="vertical"
                margin={{ top: 0, right: 16, left: 10, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#1B2644"
                  strokeDasharray="3 3"
                  horizontal={false}
                />
                <XAxis
                  type="number"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <YAxis
                  type="category"
                  dataKey="city"
                  width={84}
                  tick={{ fill: "#DCE4F7", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatPct(v, 2)} />
                  }
                />
                <Bar
                  dataKey="nightRepeatRatePct"
                  name="Night Repeat %"
                  fill="#7C5CFF"
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          {segments.length > 0 ? (
            <>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Customer Segments — Repeat Rate & Net GMV
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Computed directly from the segment column in {audit.customersFileName}
              </p>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={segments}
                    margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="#1B2644"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="segment"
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
                      dataKey="repeatRatePct"
                      name="Overall Repeat %"
                      fill="#5EA8FF"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="nightRepeatRatePct"
                      name="Night Repeat %"
                      fill="#A78BFA"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          ) : (
            <>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Overall Active Customers by Order Count
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Combined Day + Night order frequency counts across {formatNumber(audit.totalActiveCustomers)} active customers
              </p>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={overallCohorts}
                    margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="#1B2644"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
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
                      dataKey="customers"
                      name="Customers"
                      fill="#A78BFA"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Segment Summary Table (only when customers.csv has segment column) */}
      {segments.length > 0 && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="mb-4 font-display text-sm font-semibold text-[#F1F5FF]">
            Segment-Wise Customer Summary
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                  <th className="py-2 pr-3 font-medium">Segment</th>
                  <th className="py-2 pr-3 text-right font-medium">In File</th>
                  <th className="py-2 pr-3 text-right font-medium">Active</th>
                  <th className="py-2 pr-3 text-right font-medium">Repeat (2+)</th>
                  <th className="py-2 pr-3 text-right font-medium">Repeat %</th>
                  <th className="py-2 pr-3 text-right font-medium">Night Repeat %</th>
                  <th className="py-2 pr-3 text-right font-medium">Orders</th>
                  <th className="py-2 pr-3 text-right font-medium">Net GMV</th>
                  <th className="py-2 text-right font-medium">AOV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#17203A]">
                {segments.map((s) => (
                  <tr key={s.segment} className="hover:bg-[#121B36]">
                    <td className="py-2.5 pr-3 font-medium text-[#F1F5FF]">
                      {s.segment}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {formatNumber(s.customersInFile)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {formatNumber(s.activeCustomers)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {formatNumber(s.repeatCustomers)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#5EA8FF] tabular-nums">
                      {formatPct(s.repeatRatePct, 2)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums">
                      {formatPct(s.nightRepeatRatePct, 2)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {formatNumber(s.orders)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#F4F7FF] tabular-nums">
                      {formatINR(s.netGmv)}
                    </td>
                    <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {formatINR(s.aov, 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Signup Month Cohort Table (only when customers.csv has signup_date column) */}
      {signupCohorts.length > 0 && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="mb-1 font-display text-sm font-semibold text-[#F1F5FF]">
            Signup Month Cohorts
          </h3>
          <p className="mb-4 text-xs text-[#7E8FB6]">
            Grouped by signup date month from {audit.customersFileName} (up to 24 most recent months)
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={signupCohorts}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#1B2644"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="month"
                  tick={{ fill: "#8D9EC4", fontSize: 10 }}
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
                  dataKey="customersInFile"
                  name="Customers Signed Up"
                  fill="#334572"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="activeCustomers"
                  name="Active Ordering"
                  fill="#7C5CFF"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Customer-Wise Order Summary Table */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              Customer-Wise Order Summary
            </h3>
            <p className="mt-0.5 text-xs text-[#7E8FB6]">
              {summaryTab === "missing"
                ? `Showing top ${formatNumber(audit.sampleUnmatchedInOrders.length)} of ${formatNumber(audit.unmatchedOrderCustomerIds)} ordering customer_ids missing from customers.csv`
                : `Top ${formatNumber(topCustomers.length)} customers by Net GMV out of ${formatNumber(totalSummaryRowsAvailable)} active ordering customers (deduplicated per order_id)`}
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6D7FA6]" />
            <input
              type="text"
              value={summarySearch}
              onChange={(e) => {
                setSummarySearch(e.target.value);
                setSummaryPage(1);
              }}
              placeholder="Search ID, city, segment..."
              className="w-56 rounded-lg border border-[#223054] bg-[#090F22] py-1.5 pr-3 pl-8 text-xs text-[#E6ECFA] placeholder-[#5F7199] focus:border-[#7C5CFF] focus:outline-none"
            />
          </div>
        </div>

        {/* Filter tabs */}
        <div className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-[#1E2949] pb-3">
          {(
            [
              { id: "all", label: "All Top Customers" },
              { id: "repeat", label: "Repeat (2+)" },
              { id: "night_repeat", label: "Night Repeat (2+)" },
              { id: "one_time", label: "One-Time (1)" },
              ...(audit.hasCustomersFile
                ? [
                    {
                      id: "missing" as const,
                      label: `Missing in customers.csv (${formatNumber(audit.unmatchedOrderCustomerIds)})`,
                    },
                  ]
                : []),
            ] as Array<{ id: SummaryFilterTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSummaryTab(t.id);
                setSummaryPage(1);
              }}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                summaryTab === t.id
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
                <th className="py-2 pr-3 font-medium">Customer ID</th>
                <th className="py-2 pr-3 font-medium">City · Segment</th>
                <th className="py-2 pr-3 font-medium">Match · Type</th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("totalOrders")}
                    className="inline-flex items-center gap-1 hover:text-[#F1F5FF]"
                  >
                    Orders
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("nightOrders")}
                    className="inline-flex items-center gap-1 hover:text-[#F1F5FF]"
                  >
                    Night (Day)
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("netGmv")}
                    className="inline-flex items-center gap-1 hover:text-[#F1F5FF]"
                  >
                    Net GMV
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("aov")}
                    className="inline-flex items-center gap-1 hover:text-[#F1F5FF]"
                  >
                    AOV
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("refundGmv")}
                    className="inline-flex items-center gap-1 hover:text-[#F1F5FF]"
                  >
                    Refunds
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                {summaryTab !== "missing" && (
                  <th className="py-2 pr-3 text-right font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort("onTimePct")}
                      className="inline-flex items-center gap-1 hover:text-[#F1F5FF]"
                    >
                      On-Time
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                )}
                <th className="py-2 text-right font-medium">First → Last (IST)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {summarySlice.length === 0 ? (
                <tr>
                  <td
                    colSpan={summaryTab !== "missing" ? 10 : 9}
                    className="py-8 text-center text-xs text-[#7E8FB6]"
                  >
                    No customer rows match the current tab and search filter.
                  </td>
                </tr>
              ) : (
                summarySlice.map((r) => (
                  <tr key={`${r.customerId}-${r.matchStatus}`} className="hover:bg-[#121B36]">
                    <td className="py-2.5 pr-3 font-mono text-[#E6ECFA]">
                      {r.customerId}
                    </td>
                    <td className="py-2.5 pr-3 text-[#9AAAD0]">
                      {r.city}
                      {r.segment ? (
                        <span className="text-[#6E81AB]"> · {r.segment}</span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span
                        className={
                          r.matchStatus === "Matched"
                            ? "text-[#4ADE80]"
                            : r.matchStatus === "Missing in customers.csv"
                              ? "text-[#F87171]"
                              : "text-[#8D9EC4]"
                        }
                      >
                        {r.matchStatus === "Missing in customers.csv"
                          ? "Unmatched"
                          : r.matchStatus === "No customers.csv"
                            ? "No file"
                            : "Matched"}
                      </span>
                      <span className="text-[#5F7199]"> · </span>
                      <span
                        className={
                          r.isNightRepeat
                            ? "text-[#C4B5FD]"
                            : r.isRepeat
                              ? "text-[#5EA8FF]"
                              : "text-[#8D9EC4]"
                        }
                      >
                        {r.isNightRepeat
                          ? "Night Repeat"
                          : r.isRepeat
                            ? "Repeat"
                            : "One-Time"}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#F1F5FF] tabular-nums">
                      {formatNumber(r.totalOrders)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums">
                      {formatNumber(r.nightOrders)}{" "}
                      <span className="text-[#6E81AB]">
                        ({formatNumber(r.dayOrders)})
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#F4F7FF] tabular-nums">
                      {formatINR(r.netGmv, 0)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {formatINR(r.aov, 0)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#FBBF24] tabular-nums">
                      {r.refundGmv > 0 ? formatINR(r.refundGmv, 0) : "—"}
                    </td>
                    {summaryTab !== "missing" && (
                      <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                        {formatPct(r.onTimePct, 1)}
                      </td>
                    )}
                    <td className="py-2.5 text-right font-mono text-[11px] text-[#7E8FB6] whitespace-nowrap tabular-nums">
                      {r.firstOrderDateIst || "—"} → {r.lastOrderDateIst || "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Summary Pagination */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#7E8FB6]">
          <span className="tabular-nums">
            Showing{" "}
            {filteredSummaryRows.length === 0
              ? 0
              : (safeSummaryPage - 1) * SUMMARY_PAGE_SIZE + 1}
            –
            {Math.min(
              safeSummaryPage * SUMMARY_PAGE_SIZE,
              filteredSummaryRows.length
            )}{" "}
            of {formatNumber(filteredSummaryRows.length)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safeSummaryPage <= 1}
              onClick={() => setSummaryPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-[#223054] p-1.5 text-[#CBD5F1] hover:bg-[#162040] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 font-mono tabular-nums">
              {safeSummaryPage} / {summaryTotalPages}
            </span>
            <button
              type="button"
              disabled={safeSummaryPage >= summaryTotalPages}
              onClick={() =>
                setSummaryPage((p) => Math.min(summaryTotalPages, p + 1))
              }
              className="rounded-md border border-[#223054] p-1.5 text-[#CBD5F1] hover:bg-[#162040] disabled:opacity-40"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Unmatched Customer Records Audit Table */}
      {audit.hasCustomersFile && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Unmatched Customer Records Audit
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Inspect customer_ids present in only one dataset so gaps never distort retention or LTV calculations (samples capped at 150 rows).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6D7FA6]" />
                <input
                  type="text"
                  value={unmatchedSearch}
                  onChange={(e) => {
                    setUnmatchedSearch(e.target.value);
                    setUnmatchedPage(1);
                  }}
                  placeholder="Search unmatched..."
                  className="w-44 rounded-lg border border-[#223054] bg-[#090F22] py-1.5 pr-3 pl-8 text-xs text-[#E6ECFA] placeholder-[#5F7199] focus:border-[#7C5CFF] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  exportUnmatchedCustomersCsv(snapshot, unmatchedTab)
                }
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#2C3C68] bg-[#131C36] px-3 py-1.5 text-xs font-medium text-[#CBD5F1] hover:bg-[#1B274A]"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>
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
              In customers.csv · 0 Orders ({formatNumber(audit.unmatchedCustomersNoOrders)})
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
              In orders.csv · Missing in File ({formatNumber(audit.unmatchedOrderCustomerIds)})
            </button>
          </div>

          <div className="overflow-x-auto">
            {unmatchedTab === "in_file" ? (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                    <th className="py-2 pr-3 font-medium">Customer ID</th>
                    <th className="py-2 pr-3 font-medium">City</th>
                    <th className="py-2 pr-3 font-medium">Segment</th>
                    <th className="py-2 pr-3 font-medium">Signup Date</th>
                    <th className="py-2 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17203A]">
                  {filteredUnmatchedInFile.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-6 text-center text-xs text-[#7E8FB6]"
                      >
                        No unmatched customers with zero orders in the current filter window.
                      </td>
                    </tr>
                  ) : (
                    filteredUnmatchedInFile
                      .slice(
                        (safeUnmatchedPage - 1) * UNMATCHED_PAGE_SIZE,
                        safeUnmatchedPage * UNMATCHED_PAGE_SIZE
                      )
                      .map((r) => (
                        <tr key={r.customerId} className="hover:bg-[#121B36]">
                          <td className="py-2.5 pr-3 font-mono text-[#E6ECFA]">
                            {r.customerId}
                          </td>
                          <td className="py-2.5 pr-3 text-[#9AAAD0]">
                            {r.city || "—"}
                          </td>
                          <td className="py-2.5 pr-3 text-[#9AAAD0]">
                            {r.segment || "—"}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[#7E8FB6]">
                            {r.signupDate || "—"}
                          </td>
                          <td className="py-2.5 text-right text-[#FBBF24]">
                            0 orders in window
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
                    <th className="py-2 pr-3 font-medium">Customer ID</th>
                    <th className="py-2 pr-3 font-medium">City</th>
                    <th className="py-2 pr-3 text-right font-medium">Orders</th>
                    <th className="py-2 pr-3 text-right font-medium">Night</th>
                    <th className="py-2 pr-3 text-right font-medium">Net GMV</th>
                    <th className="py-2 text-right font-medium">First → Last (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17203A]">
                  {filteredUnmatchedInOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-6 text-center text-xs text-[#4ADE80]"
                      >
                        100% matched — every ordering customer_id exists in {audit.customersFileName}.
                      </td>
                    </tr>
                  ) : (
                    filteredUnmatchedInOrders
                      .slice(
                        (safeUnmatchedPage - 1) * UNMATCHED_PAGE_SIZE,
                        safeUnmatchedPage * UNMATCHED_PAGE_SIZE
                      )
                      .map((r) => (
                        <tr key={r.customerId} className="hover:bg-[#121B36]">
                          <td className="py-2.5 pr-3 font-mono text-[#FCA5A5]">
                            {r.customerId}
                          </td>
                          <td className="py-2.5 pr-3 text-[#9AAAD0]">
                            {r.city}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono text-[#F1F5FF] tabular-nums">
                            {formatNumber(r.totalOrders)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums">
                            {formatNumber(r.nightOrders)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono text-[#F4F7FF] tabular-nums">
                            {formatINR(r.netGmv, 0)}
                          </td>
                          <td className="py-2.5 text-right font-mono text-[11px] text-[#7E8FB6] whitespace-nowrap tabular-nums">
                            {r.firstOrderDateIst || "—"} → {r.lastOrderDateIst || "—"}
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            )}
          </div>

          {activeUnmatchedListLen > UNMATCHED_PAGE_SIZE && (
            <div className="mt-4 flex items-center justify-between text-xs text-[#7E8FB6]">
              <span className="tabular-nums">
                Page {safeUnmatchedPage} of {unmatchedTotalPages} (
                {formatNumber(activeUnmatchedListLen)} sample rows)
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

      {/* Promo code breakdown (preserved from original page) */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <h3 className="mb-4 font-display text-sm font-semibold text-[#F1F5FF]">
          Promo Code Usage & Discount Impact
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-3 font-medium">Promo Code</th>
                <th className="py-2 pr-3 text-right font-medium">Total Orders</th>
                <th className="py-2 pr-3 text-right font-medium">Night Orders</th>
                <th className="py-2 pr-3 text-right font-medium">Gross GMV</th>
                <th className="py-2 pr-3 text-right font-medium">Discount Total</th>
                <th className="py-2 text-right font-medium">Discount Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {promoBreakdown.map((p) => (
                <tr key={p.promoCode} className="hover:bg-[#121B36]">
                  <td className="py-2.5 pr-3 font-mono text-[#C4B5FD]">
                    {p.promoCode}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatNumber(p.orders)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatNumber(p.nightOrders)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#F4F7FF] tabular-nums">
                    {formatINR(p.gmv)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#FBBF24] tabular-nums">
                    {formatINR(p.discount)}
                  </td>
                  <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                    {formatPct(p.discountRatePct, 2)}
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
