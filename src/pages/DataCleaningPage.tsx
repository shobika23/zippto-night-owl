import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Search,
  Upload,
} from "lucide-react";
import type { AnalyticsSnapshot } from "../types/analytics";
import { KpiCard } from "../components/KpiCard";
import {
  exportCleanedSampleCsv,
  exportDataQualityAuditCsv,
} from "../lib/exportUtils";
import { formatINR, formatNumber, formatPct } from "../lib/formatters";

interface DataCleaningPageProps {
  snapshot: AnalyticsSnapshot | null;
  isProcessing: boolean;
  progress: { stage: string; percent: number; detail?: string } | null;
  error: string | null;
  onUploadFiles: (files: FileList | File[], stayOnCurrentPage?: boolean) => void;
  onOverrideSourceTz: (sourceSystem: string, tz: "UTC" | "IST") => void;
}

type SampleTab =
  | "cleaned"
  | "raw"
  | "duplicates"
  | "test"
  | "invalid"
  | "refunds";

const PAGE_SIZE = 15;

export function DataCleaningPage({
  snapshot,
  isProcessing,
  progress,
  error,
  onUploadFiles,
  onOverrideSourceTz,
}: DataCleaningPageProps) {
  const [citySearch, setCitySearch] = useState("");
  const [showChangedOnly, setShowChangedOnly] = useState(true);
  const [sampleTab, setSampleTab] = useState<SampleTab>("cleaned");
  const [previewSearch, setPreviewSearch] = useState("");
  const [cleanedWindowFilter, setCleanedWindowFilter] = useState<
    "all" | "Night" | "Day"
  >("all");
  const [previewPage, setPreviewPage] = useState(1);

  const cleaning = snapshot?.cleaning ?? null;

  const filteredCities = useMemo(() => {
    if (!cleaning) return [];
    const q = citySearch.trim().toLowerCase();
    return cleaning.cityMappings.filter((m) => {
      if (showChangedOnly && !m.wasChanged) return false;
      if (!q) return true;
      return (
        m.rawValue.toLowerCase().includes(q) ||
        m.canonicalCity.toLowerCase().includes(q) ||
        m.rule.toLowerCase().includes(q)
      );
    });
  }, [cleaning, citySearch, showChangedOnly]);

  const rawPreviewRows = useMemo(() => {
    if (!cleaning) return [];
    switch (sampleTab) {
      case "raw":
        return cleaning.sampleRaw;
      case "duplicates":
        return cleaning.sampleDuplicates;
      case "test":
        return cleaning.sampleTestOrders;
      case "invalid":
        return cleaning.sampleInvalidRows;
      case "refunds":
        return cleaning.sampleRefunds;
      case "cleaned":
      default:
        return cleaning.sampleCleaned;
    }
  }, [cleaning, sampleTab]);

  const filteredPreviewRows = useMemo(() => {
    const q = previewSearch.trim().toLowerCase();
    return rawPreviewRows.filter((row) => {
      if (
        sampleTab === "cleaned" &&
        cleanedWindowFilter !== "all" &&
        row.window !== cleanedWindowFilter
      ) {
        return false;
      }
      if (!q) return true;
      return Object.values(row).some((val) =>
        String(val ?? "").toLowerCase().includes(q)
      );
    });
  }, [rawPreviewRows, sampleTab, cleanedWindowFilter, previewSearch]);

  const totalPreviewPages = Math.max(
    1,
    Math.ceil(filteredPreviewRows.length / PAGE_SIZE)
  );
  const safePage = Math.min(previewPage, totalPreviewPages);
  const pagedPreviewRows = filteredPreviewRows.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const sampleHeaders = useMemo(() => {
    if (pagedPreviewRows.length === 0) return [];
    if (sampleTab === "cleaned") {
      return [
        "order_id",
        "customer_id",
        "city_raw",
        "city_clean",
        "source_system",
        "raw_ts",
        "source_tz",
        "tz_shift",
        "ist_timestamp",
        "window",
        "gmv",
        "refund_gmv",
        "net_gmv",
        "refund_linked",
        "delivered_min",
        "rider_cost",
      ].filter((k) => k in pagedPreviewRows[0]);
    }
    const keys = Object.keys(pagedPreviewRows[0]);
    // Put validation/dup/test tag first when present
    const tagKeys = keys.filter((k) => k.startsWith("_"));
    const regularKeys = keys.filter((k) => !k.startsWith("_"));
    return [...tagKeys, ...regularKeys].slice(0, 14);
  }, [pagedPreviewRows, sampleTab]);

  const switchTab = (tab: SampleTab) => {
    setSampleTab(tab);
    setPreviewPage(1);
    setPreviewSearch("");
    if (tab !== "cleaned") setCleanedWindowFilter("all");
  };

  // Pre-upload state: let user load orders.csv directly inside the Data Cleaning module
  if (!snapshot || !cleaning) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Data Cleaning Module
          </h2>
          <p className="mt-1 text-sm text-[#8D9EC4]">
            Load your actual <span className="font-mono text-[#DCE4F7]">orders.csv</span> (or full Zippto Night Owl ZIP archive) to execute the live cleaning pipeline, inspect missing/invalid values, verify UTC→IST conversion, and preview cleaned records.
          </p>
        </div>

        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#2D3C67] bg-[#0D1428] px-6 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#7C5CFF]/15 text-[#A78BFA]">
            <FileSpreadsheet className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-lg font-semibold text-[#F1F5FF]">
            Load orders.csv to Run Cleaning Pipeline
          </h3>
          <p className="mt-2 max-w-lg text-xs leading-relaxed text-[#8D9EC4]">
            Runs entirely in your browser via a dedicated Web Worker. Zero dummy records or fabricated numbers are ever generated. Optionally select <span className="font-mono text-[#DCE4F7]">stores.csv</span>, <span className="font-mono text-[#DCE4F7]">customers.csv</span>, or the full <span className="font-mono text-[#DCE4F7]">.zip</span> archive together.
          </p>

          <label className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#7C5CFF] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#8F73FF] whitespace-nowrap shrink-0">
            <Upload className="h-4 w-4" />
            Upload orders.csv or ZIP
            <input
              type="file"
              accept=".csv,.zip,.json,.md"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadFiles(e.target.files, true);
                  e.target.value = "";
                }
              }}
            />
          </label>

          {isProcessing && progress && (
            <div className="mt-6 w-full max-w-md space-y-2 text-left">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#DCE4F7]">{progress.stage}</span>
                <span className="font-mono text-[#A78BFA] tabular-nums">
                  {progress.percent}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#17203A]">
                <div
                  className="h-full rounded-full bg-[#7C5CFF] transition-all duration-150"
                  style={{ width: `${Math.min(100, Math.max(4, progress.percent))}%` }}
                />
              </div>
              {progress.detail && (
                <div className="font-mono text-[11px] text-[#7E8FB6]">
                  {progress.detail}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="mt-5 flex max-w-xl items-start gap-2.5 rounded-lg border border-[#FB7185]/30 bg-[#FB7185]/10 px-4 py-3 text-left text-xs text-[#FECDD3]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FB7185]" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Automated Cleaning Stages Included
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2.5 text-xs text-[#9AAAD0] sm:grid-cols-2 lg:grid-cols-3">
            <div>01. Load & preview raw orders.csv rows</div>
            <div>02. Remove exact & key duplicate records</div>
            <div>03. Exclude test & internal QA orders</div>
            <div>04. Profile missing & invalid column values</div>
            <div>05. Detect & convert UTC timestamps (+05:30 IST)</div>
            <div>06. Classify Night (00:00–04:00 IST) vs Day</div>
            <div>07. Separate & link refunds without double-counting</div>
            <div>08. Reconcile raw → cleaned counts transparently</div>
            <div>09. Inspect, search, filter & export cleaned table</div>
          </div>
        </div>
      </div>
    );
  }

  const retentionPct =
    cleaning.rawOrderRows > 0
      ? (cleaning.cleanedDeliveredOrders / cleaning.rawOrderRows) * 100
      : 0;
  const allNightPct =
    cleaning.cleanedDeliveredOrders > 0
      ? (cleaning.nightDeliveredAllWeeks / cleaning.cleanedDeliveredOrders) * 100
      : 0;
  const postTotal =
    cleaning.nightDeliveredPostLaunch + cleaning.dayDeliveredPostLaunch;
  const postNightPct =
    postTotal > 0 ? (cleaning.nightDeliveredPostLaunch / postTotal) * 100 : 0;
  const noDoubleCount =
    cleaning.uniqueDeliveredOrderIds === cleaning.cleanedDeliveredOrders;

  const funnelSteps = [
    {
      step: "1. Raw order rows loaded (orders.csv)",
      rows: cleaning.rawOrderRows,
      delta: "—",
      pct: 100,
    },
    {
      step: "2. Duplicate order records removed (Q10)",
      rows: cleaning.rawOrderRows - cleaning.duplicateRowsRemoved,
      delta: `−${formatNumber(cleaning.duplicateRowsRemoved)}`,
      pct:
        cleaning.rawOrderRows > 0
          ? ((cleaning.rawOrderRows - cleaning.duplicateRowsRemoved) /
              cleaning.rawOrderRows) *
            100
          : 0,
    },
    {
      step: "3. Test orders excluded",
      rows:
        cleaning.rawOrderRows -
        cleaning.duplicateRowsRemoved -
        cleaning.testRowsRemoved,
      delta: `−${formatNumber(cleaning.testRowsRemoved)}`,
      pct:
        cleaning.rawOrderRows > 0
          ? ((cleaning.rawOrderRows -
              cleaning.duplicateRowsRemoved -
              cleaning.testRowsRemoved) /
              cleaning.rawOrderRows) *
            100
          : 0,
    },
    {
      step: "4. Refund rows separated & linked by order_id",
      rows:
        cleaning.rawOrderRows -
        cleaning.duplicateRowsRemoved -
        cleaning.testRowsRemoved -
        cleaning.refundRowsTotal,
      delta: `−${formatNumber(cleaning.refundRowsTotal)}`,
      pct:
        cleaning.rawOrderRows > 0
          ? ((cleaning.rawOrderRows -
              cleaning.duplicateRowsRemoved -
              cleaning.testRowsRemoved -
              cleaning.refundRowsTotal) /
              cleaning.rawOrderRows) *
            100
          : 0,
    },
    {
      step: "5. Non-delivered (cancelled/failed) excluded",
      rows: cleaning.cleanedDeliveredOrders + cleaning.invalidTimestampRows,
      delta: `−${formatNumber(cleaning.nonDeliveredExcluded)}`,
      pct:
        cleaning.rawOrderRows > 0
          ? ((cleaning.cleanedDeliveredOrders + cleaning.invalidTimestampRows) /
              cleaning.rawOrderRows) *
            100
          : 0,
    },
    {
      step: "6. Final cleaned delivered orders (Q1)",
      rows: cleaning.cleanedDeliveredOrders,
      delta:
        cleaning.invalidTimestampRows > 0
          ? `−${formatNumber(cleaning.invalidTimestampRows)} invalid ts`
          : "0 invalid ts",
      pct: retentionPct,
    },
  ];

  const netGmvAllWeeks =
    cleaning.deliveredGrossGmvAllWeeks - cleaning.refundGmvTotal;

  return (
    <div className="space-y-6">
      {/* Header + actions */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Data Cleaning Pipeline & Audit Trail
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            Live cleaning results computed directly from uploaded <span className="font-mono text-[#DCE4F7]">orders.csv</span>. Toggle any <span className="font-mono text-[#DCE4F7]">source_system</span> timezone below to verify UTC→IST impact across the entire dashboard.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportDataQualityAuditCsv(snapshot)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3A64] bg-[#0D1428] px-3 py-2 text-xs font-medium text-[#DCE4F7] transition-colors hover:border-[#7C5CFF] hover:text-white whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Audit CSV
          </button>
          <button
            type="button"
            onClick={() => exportCleanedSampleCsv(snapshot)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3A64] bg-[#0D1428] px-3 py-2 text-xs font-medium text-[#DCE4F7] transition-colors hover:border-[#7C5CFF] hover:text-white whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Cleaned Sample
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#7C5CFF] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#8F73FF] whitespace-nowrap shrink-0">
            <Upload className="h-3.5 w-3.5" />
            Reload CSV
            <input
              type="file"
              accept=".csv,.zip,.json,.md"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadFiles(e.target.files, true);
                  e.target.value = "";
                }
              }}
            />
          </label>
        </div>
      </div>

      {isProcessing && progress && (
        <div className="rounded-xl border border-[#2D3C67] bg-[#0D1428] p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#DCE4F7]">{progress.stage}</span>
            <span className="font-mono text-[#A78BFA] tabular-nums">
              {progress.percent}%
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#17203A]">
            <div
              className="h-full rounded-full bg-[#7C5CFF] transition-all duration-150"
              style={{ width: `${Math.min(100, Math.max(4, progress.percent))}%` }}
            />
          </div>
        </div>
      )}

      {/* Primary Required Summary Counts (Feature #8) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Raw Order Rows"
          value={formatNumber(cleaning.rawOrderRows)}
          secondary="Before deduplication & filtering"
        />
        <KpiCard
          label="Duplicates Removed (Q10)"
          value={formatNumber(cleaning.duplicateRowsRemoved)}
          secondary={`Exact ${formatNumber(cleaning.exactDuplicateRows)}`}
          comparison={`Key dupes ${formatNumber(cleaning.duplicateKeyRows)}`}
          tone="warning"
        />
        <KpiCard
          label="Test Orders Excluded"
          value={formatNumber(cleaning.testRowsRemoved)}
          secondary={`${formatPct(
            cleaning.rawOrderRows > 0
              ? (cleaning.testRowsRemoved / cleaning.rawOrderRows) * 100
              : 0,
            2
          )} of raw`}
          tone="warning"
        />
        <KpiCard
          label="Final Cleaned Rows (Q1)"
          value={formatNumber(cleaning.cleanedDeliveredOrders)}
          secondary={`${formatPct(retentionPct, 2)} retained`}
          comparison={noDoubleCount ? "Unique order_ids" : "Check IDs"}
          tone="positive"
        />
      </div>

      {/* Secondary Quality & Classification Counts */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Raw UTC Rows Converted (Q11)"
          value={formatNumber(cleaning.rawUtcRows)}
          tone="night"
          secondary={`IST raw ${formatNumber(cleaning.rawIstRows)}`}
          comparison="Shifted +05:30"
        />
        <KpiCard
          label="Rows with Missing / Invalid Values"
          value={formatNumber(cleaning.missingOrInvalidRows)}
          tone={cleaning.missingOrInvalidRows > 0 ? "warning" : "positive"}
          secondary={`${formatNumber(cleaning.invalidTimestampRows)} unparseable ts`}
        />
        <KpiCard
          label="Refund Rows Linked (No Double-Count)"
          value={formatNumber(cleaning.refundRowsLinked)}
          secondary={`${formatNumber(cleaning.refundRowsUnlinked)} unlinked`}
          comparison={`${formatNumber(cleaning.duplicateRefundRowsRemoved)} dup refunds dropped`}
        />
        <KpiCard
          label="City Names Standardized"
          value={formatNumber(cleaning.cityRowsStandardized)}
          secondary={`${cleaning.cityVariantsFound} spelling variants mapped`}
        />
      </div>

      {/* Reconciliation Waterfall */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
          Row Reconciliation Waterfall
        </h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-4 font-medium">Cleaning Step</th>
                <th className="py-2 pr-4 text-right font-medium">Delta</th>
                <th className="py-2 pr-4 text-right font-medium">Remaining Rows</th>
                <th className="py-2 text-right font-medium">% of Raw</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {funnelSteps.map((row, idx) => (
                <tr
                  key={row.step}
                  className={
                    idx === funnelSteps.length - 1
                      ? "bg-[#7C5CFF]/10 font-semibold text-[#F4F7FF]"
                      : "text-[#DCE4F7]"
                  }
                >
                  <td className="py-2.5 pr-4">{row.step}</td>
                  <td className="py-2.5 pr-4 text-right font-mono text-[#FB7185] tabular-nums">
                    {row.delta}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                    {formatNumber(row.rows)}
                  </td>
                  <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                    {row.pct.toFixed(2)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Night/Day Classification & Refund Double-Count Guard */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Night vs Day Classification (IST)
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            Night = 00:00–03:59 IST · Day = 04:00–23:59 IST (applied after UTC→IST conversion)
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9AAAD0]">All Cleaned Delivered Orders ({cleaning.totalWeeks} wks)</span>
                <span className="font-mono text-[#E6ECFA] tabular-nums">
                  {formatNumber(cleaning.cleanedDeliveredOrders)} total
                </span>
              </div>
              <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-[#17203A]">
                <div
                  className="bg-[#A78BFA]"
                  style={{ width: `${Math.max(0, Math.min(100, allNightPct))}%` }}
                />
                <div
                  className="bg-[#5EA8FF]"
                  style={{ width: `${Math.max(0, 100 - allNightPct)}%` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="text-[#C4B5FD]">
                  Night: <span className="font-mono font-semibold">{formatNumber(cleaning.nightDeliveredAllWeeks)}</span> ({formatPct(allNightPct, 2)})
                </span>
                <span className="text-[#7CC4FF]">
                  Day: <span className="font-mono font-semibold">{formatNumber(cleaning.dayDeliveredAllWeeks)}</span> ({formatPct(100 - allNightPct, 2)})
                </span>
              </div>
            </div>

            <div className="border-t border-[#17203A] pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9AAAD0]">
                  Since Launch (≥ {cleaning.launchDateIst} 00:00 IST)
                </span>
                <span className="font-mono text-[#E6ECFA] tabular-nums">
                  {formatNumber(postTotal)} total
                </span>
              </div>
              <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-[#17203A]">
                <div
                  className="bg-[#A78BFA]"
                  style={{ width: `${Math.max(0, Math.min(100, postNightPct))}%` }}
                />
                <div
                  className="bg-[#5EA8FF]"
                  style={{ width: `${Math.max(0, 100 - postNightPct)}%` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="text-[#C4B5FD]">
                  Night: <span className="font-mono font-semibold">{formatNumber(cleaning.nightDeliveredPostLaunch)}</span> ({formatPct(postNightPct, 2)})
                </span>
                <span className="text-[#7CC4FF]">
                  Day: <span className="font-mono font-semibold">{formatNumber(cleaning.dayDeliveredPostLaunch)}</span> ({formatPct(100 - postNightPct, 2)})
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              Refund Handling & Double-Count Check
            </h3>
            <span
              className={`inline-flex items-center gap-1 text-xs font-medium ${
                noDoubleCount ? "text-[#4ADE80]" : "text-[#FBBF24]"
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {noDoubleCount ? "1 row per order_id" : "Duplicate IDs detected"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            Negative REFUNDED rows are separated from order counts and joined by <span className="font-mono text-[#DCE4F7]">order_id</span>
          </p>

          <dl className="mt-4 divide-y divide-[#17203A] text-xs">
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#9AAAD0]">Unique delivered order_ids</dt>
              <dd className="font-mono text-[#F4F7FF] tabular-nums">
                {formatNumber(cleaning.uniqueDeliveredOrderIds)} / {formatNumber(cleaning.cleanedDeliveredOrders)} rows
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#9AAAD0]">Refund rows separated from order rows</dt>
              <dd className="font-mono text-[#DCE4F7] tabular-nums">
                {formatNumber(cleaning.refundRowsTotal)} ({formatNumber(cleaning.refundRowsLinked)} linked · {formatNumber(cleaning.refundRowsUnlinked)} orphan)
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#9AAAD0]">Duplicate refund rows removed</dt>
              <dd className="font-mono text-[#FBBF24] tabular-nums">
                {formatNumber(cleaning.duplicateRefundRowsRemoved)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#9AAAD0]">Gross GMV (all cleaned delivered)</dt>
              <dd className="font-mono text-[#F4F7FF] tabular-nums">
                {formatINR(cleaning.deliveredGrossGmvAllWeeks)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#9AAAD0]">Refunded GMV subtracted</dt>
              <dd className="font-mono text-[#FB7185] tabular-nums">
                −{formatINR(cleaning.refundGmvTotal)}
              </dd>
            </div>
            <div className="flex items-center justify-between pt-2 font-semibold">
              <dt className="text-[#F1F5FF]">Net GMV (all 16 weeks)</dt>
              <dd className="font-mono text-[#4ADE80] tabular-nums">
                {formatINR(netGmvAllWeeks)}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Column-level Missing & Invalid Values Audit (Feature #4) */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              Missing & Invalid Values Audit (Raw orders.csv)
            </h3>
            <p className="mt-0.5 text-xs text-[#7E8FB6]">
              Column-by-column scan across all {formatNumber(cleaning.rawOrderRows)} raw rows
            </p>
          </div>
          <span className="font-mono text-xs text-[#9AAAD0] tabular-nums">
            {formatNumber(cleaning.missingOrInvalidRows)} rows flagged
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-3 font-medium">Column</th>
                <th className="py-2 pr-3 text-right font-medium">Missing</th>
                <th className="py-2 pr-3 text-right font-medium">Missing %</th>
                <th className="py-2 pr-3 text-right font-medium">Invalid</th>
                <th className="py-2 pr-3 text-right font-medium">Invalid %</th>
                <th className="py-2 font-medium">Validation Rule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {cleaning.columnQuality.map((col) => {
                const hasIssue = col.missingCount > 0 || col.invalidCount > 0;
                return (
                  <tr key={col.column} className="hover:bg-[#121B36]">
                    <td className="py-2.5 pr-3 font-mono text-[#E6ECFA]">
                      {col.column}
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-mono tabular-nums ${
                        col.missingCount > 0 ? "text-[#FBBF24]" : "text-[#7E8FB6]"
                      }`}
                    >
                      {formatNumber(col.missingCount)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {col.missingPct.toFixed(2)}%
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-mono tabular-nums ${
                        col.invalidCount > 0 ? "text-[#FB7185]" : "text-[#7E8FB6]"
                      }`}
                    >
                      {formatNumber(col.invalidCount)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {col.invalidPct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 text-[#8D9EC4]">
                      {hasIssue ? col.invalidReason : "OK · " + col.invalidReason}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Timezone Assignment per source_system */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-4">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Timezone Detection & UTC→IST Conversion (by source_system)
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            Flip a source system between UTC and IST to verify how Q11, night order share, and cleaned IST timestamps update in real time.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-3 font-medium">source_system</th>
                <th className="py-2 pr-3 text-right font-medium">Raw Rows</th>
                <th className="py-2 pr-3 text-right font-medium">Raw Peak Hr</th>
                <th className="py-2 pr-3 font-medium">Sample Timestamp</th>
                <th className="py-2 pr-3 font-medium">Detection Basis</th>
                <th className="py-2 text-right font-medium">Assigned TZ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              {cleaning.sourceSystems.map((s) => (
                <tr key={s.sourceSystem} className="hover:bg-[#121B36]">
                  <td className="py-2.5 pr-3 font-mono text-[#E6ECFA]">
                    {s.sourceSystem}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                    {formatNumber(s.rowCount)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                    {String(s.peakHourRaw).padStart(2, "0")}:00
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#7E8FB6]">
                    {s.sampleTimestamp || "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-[#8D9EC4]">
                    {s.confidence} · {s.reason}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex rounded-md border border-[#243258] bg-[#070B19] p-0.5">
                      {(["IST", "UTC"] as const).map((tz) => (
                        <button
                          key={tz}
                          type="button"
                          onClick={() => onOverrideSourceTz(s.sourceSystem, tz)}
                          className={`rounded px-2.5 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                            s.detectedTz === tz
                              ? tz === "UTC"
                                ? "bg-[#7C5CFF] text-white"
                                : "bg-[#243258] text-[#F1F5FF]"
                              : "text-[#7E8FB6] hover:text-white"
                          }`}
                        >
                          {tz}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* City Spelling Standardization + Test Order Exclusion Reasons */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 xl:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                City Spelling Standardization Audit
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Raw city values mapped to canonical names
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-[#9AAAD0]">
                <input
                  type="checkbox"
                  checked={showChangedOnly}
                  onChange={(e) => setShowChangedOnly(e.target.checked)}
                />
                Changed only
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#6D7DA3]" />
                <input
                  type="text"
                  placeholder="Search city..."
                  value={citySearch}
                  onChange={(e) => setCitySearch(e.target.value)}
                  className="h-8 rounded-lg border border-[#1E2949] bg-[#070B19] pl-8 pr-3 text-xs text-[#E6ECFA] focus:border-[#7C5CFF] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#0D1428]">
                <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                  <th className="py-2 pr-3 font-medium">Raw Value</th>
                  <th className="py-2 pr-3 font-medium">Canonical City</th>
                  <th className="py-2 pr-3 font-medium">Rule</th>
                  <th className="py-2 text-right font-medium">Rows</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#17203A]">
                {filteredCities.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-[#7E8FB6]">
                      No city variants match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredCities.map((m, idx) => (
                    <tr
                      key={`${m.rawValue}-${m.canonicalCity}-${idx}`}
                      className="hover:bg-[#121B36]"
                    >
                      <td className="py-2 pr-3 font-mono text-[#DCE4F7]">
                        {JSON.stringify(m.rawValue)}
                      </td>
                      <td className="py-2 pr-3">
                        <span className="inline-flex items-center gap-1.5 text-[#C4B5FD]">
                          <ArrowRight className="h-3 w-3 text-[#6D7DA3]" />
                          {m.canonicalCity}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-[#7E8FB6]">
                        {m.rule}
                      </td>
                      <td className="py-2 text-right font-mono text-[#E6ECFA] tabular-nums">
                        {formatNumber(m.rowCount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 xl:col-span-4">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Test Order Exclusion Breakdown
          </h3>
          <p className="mt-0.5 text-xs text-[#7E8FB6]">
            Why test records were excluded
          </p>
          <div className="mt-4">
            {cleaning.testExclusionReasons.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#7E8FB6]">
                No test orders detected in uploaded file.
              </div>
            ) : (
              <ul className="divide-y divide-[#17203A] text-xs">
                {cleaning.testExclusionReasons.map((item) => (
                  <li
                    key={item.reason}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <span className="text-[#DCE4F7]">{item.reason}</span>
                    <span className="font-mono font-medium text-[#FBBF24] tabular-nums">
                      {formatNumber(item.count)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Raw & Cleaned Data Preview Table (Features #1 & #9) */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              Data Preview Table (Raw vs Cleaned)
            </h3>
            <p className="mt-0.5 text-xs text-[#7E8FB6]">
              Showing actual sample rows from uploaded orders.csv ({formatNumber(filteredPreviewRows.length)} matching rows in sample)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sampleTab === "cleaned" && (
              <div className="inline-flex rounded-lg border border-[#1E2949] bg-[#070B19] p-0.5">
                {(["all", "Night", "Day"] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => {
                      setCleanedWindowFilter(w);
                      setPreviewPage(1);
                    }}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      cleanedWindowFilter === w
                        ? "bg-[#232F54] text-[#F1F5FF]"
                        : "text-[#8D9EC4] hover:text-white"
                    }`}
                  >
                    {w === "all" ? "All Windows" : w}
                  </button>
                ))}
              </div>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#6D7DA3]" />
              <input
                type="text"
                value={previewSearch}
                onChange={(e) => {
                  setPreviewSearch(e.target.value);
                  setPreviewPage(1);
                }}
                placeholder="Search rows..."
                className="h-8 w-44 rounded-lg border border-[#1E2949] bg-[#070B19] pl-8 pr-3 text-xs text-[#E6ECFA] focus:border-[#7C5CFF] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="mb-4 flex flex-wrap items-center gap-1 rounded-lg border border-[#1E2949] bg-[#070B19] p-1">
          {(
            [
              { id: "cleaned", label: `Cleaned Data (${cleaning.sampleCleaned.length})` },
              { id: "raw", label: `Raw (${cleaning.sampleRaw.length})` },
              { id: "duplicates", label: `Duplicates (${cleaning.sampleDuplicates.length})` },
              { id: "test", label: `Test Orders (${cleaning.sampleTestOrders.length})` },
              { id: "invalid", label: `Missing & Invalid (${cleaning.sampleInvalidRows.length})` },
              { id: "refunds", label: `Refunds (${cleaning.sampleRefunds.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => switchTab(t.id)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                sampleTab === t.id
                  ? "bg-[#7C5CFF] text-white"
                  : "text-[#95A4C7] hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          {pagedPreviewRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#7E8FB6]">
              No sample rows recorded for this category or search query.
            </div>
          ) : (
            <table className="w-full text-left text-[11px]">
              <thead>
                <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                  {sampleHeaders.map((h) => (
                    <th
                      key={h}
                      className="whitespace-nowrap py-2 pr-3 font-mono font-medium"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#17203A]">
                {pagedPreviewRows.map((r, i) => (
                  <tr key={i} className="hover:bg-[#121B36]">
                    {sampleHeaders.map((h) => {
                      const val = r[h] ?? "";
                      let textClass = "text-[#DCE4F7]";
                      if (h === "window") {
                        textClass =
                          val === "Night"
                            ? "font-semibold text-[#C4B5FD]"
                            : "text-[#7CC4FF]";
                      } else if (h === "source_tz" && val === "UTC") {
                        textClass = "font-semibold text-[#FBBF24]";
                      } else if (h === "refund_gmv" && Number(val) > 0) {
                        textClass = "text-[#FB7185]";
                      } else if (h === "_validation_issue" || h === "_dup_type" || h === "_test_reason") {
                        textClass = "text-[#FBBF24]";
                      }
                      return (
                        <td
                          key={h}
                          className={`max-w-[200px] truncate whitespace-nowrap py-2 pr-3 font-mono tabular-nums ${textClass}`}
                          title={val}
                        >
                          {val}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {filteredPreviewRows.length > PAGE_SIZE && (
          <div className="mt-4 flex items-center justify-between border-t border-[#17203A] pt-3 text-xs text-[#8D9EC4]">
            <span className="font-mono tabular-nums">
              Page {safePage} of {totalPreviewPages} · Rows{" "}
              {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredPreviewRows.length)} of{" "}
              {filteredPreviewRows.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-md border border-[#243258] bg-[#070B19] px-2.5 py-1 text-xs text-[#DCE4F7] hover:border-[#7C5CFF] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPreviewPages}
                onClick={() =>
                  setPreviewPage((p) => Math.min(totalPreviewPages, p + 1))
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#243258] bg-[#070B19] px-2.5 py-1 text-xs text-[#DCE4F7] hover:border-[#7C5CFF] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
