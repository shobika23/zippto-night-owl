import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Globe,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  AnalyticsSnapshot,
  CostSheetConfig,
  UploadedFileMeta,
} from "../types/analytics";
import type { PersistenceSummary } from "../lib/datasetStorage";
import { formatBytes, formatNumber } from "../lib/formatters";

export interface SharedDatasetUiStatus {
  state: "checking" | "available" | "loading" | "not_configured" | "error";
  label?: string;
  version?: string;
  reason?: string;
}

interface DataUploadPageProps {
  snapshot: AnalyticsSnapshot | null;
  isProcessing: boolean;
  progress: { stage: string; percent: number; detail?: string } | null;
  error: string | null;
  persistence: PersistenceSummary;
  sharedDataset: SharedDatasetUiStatus;
  onLoadSharedDefault: () => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onUpdateCostConfig: (patch: Partial<CostSheetConfig>) => void;
  onClearSavedData: () => Promise<void> | void;
}

const EXPECTED_FILES = [
  { name: "orders.csv", role: "Core fact table (~340K raw rows, 16 weeks, refunds, duplicates, UTC/IST mix)" },
  { name: "customers.csv", role: "Customer dimension (city, signup, test flags)" },
  { name: "stores.csv", role: "Dark store dimension (night_enabled flag, city, launch dates)" },
  { name: "riders.csv", role: "Rider dimension" },
  { name: "experiment_assignment.csv", role: "A/B assignment (free_delivery vs control)" },
  { name: "cost_sheet.json", role: "Gross margin (22%), packaging (₹7/order), night store cost (₹2,300/store-night)" },
  { name: "cost_rider_by_hour.csv", role: "Actual hourly rider cost lookup table" },
  { name: "questions.md & README.md", role: "Definitions and documentation" },
];

function fileIcon(type: UploadedFileMeta["type"]) {
  if (type === "csv") return <FileSpreadsheet className="h-4 w-4 text-[#5EA8FF]" />;
  if (type === "json") return <FileCode2 className="h-4 w-4 text-[#FBBF24]" />;
  return <FileText className="h-4 w-4 text-[#A78BFA]" />;
}

export function DataUploadPage({
  snapshot,
  isProcessing,
  progress,
  error,
  persistence,
  sharedDataset,
  onLoadSharedDefault,
  onUploadFiles,
  onUpdateCostConfig,
  onClearSavedData,
}: DataUploadPageProps) {
  const [dragging, setDragging] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const [gmInput, setGmInput] = useState(
    snapshot ? String((snapshot.costConfig.grossMarginRate * 100).toFixed(1)) : "22"
  );
  const [pkgInput, setPkgInput] = useState(
    snapshot ? String(snapshot.costConfig.packagingCostPerOrder) : "7"
  );
  const [storeCostInput, setStoreCostInput] = useState(
    snapshot ? String(snapshot.costConfig.nightStoreCostPerNight) : "2300"
  );
  const [launchInput, setLaunchInput] = useState(
    snapshot ? snapshot.costConfig.launchDateIst : "2026-09-28"
  );

  useEffect(() => {
    if (!snapshot) return;
    setGmInput(String((snapshot.costConfig.grossMarginRate * 100).toFixed(1)));
    setPkgInput(String(snapshot.costConfig.packagingCostPerOrder));
    setStoreCostInput(String(snapshot.costConfig.nightStoreCostPerNight));
    setLaunchInput(snapshot.costConfig.launchDateIst);
  }, [snapshot?.costConfig]);

  const applyCostOverrides = () => {
    const gm = Number(gmInput);
    const pkg = Number(pkgInput);
    const sc = Number(storeCostInput);
    onUpdateCostConfig({
      grossMarginRate: Number.isFinite(gm) && gm > 0 ? gm / 100 : 0.22,
      packagingCostPerOrder: Number.isFinite(pkg) && pkg >= 0 ? pkg : 7,
      nightStoreCostPerNight: Number.isFinite(sc) && sc >= 0 ? sc : 2300,
      launchDateIst: launchInput || "2026-09-28",
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
          Dataset Manager (Admin / Optional Upload)
        </h2>
        <p className="mt-1 text-sm text-[#8D9EC4]">
          New visitors automatically load the shared default dataset when hosted via{" "}
          <span className="font-mono text-[#DCE4F7]">/public/datasets/manifest.json</span> or{" "}
          <span className="font-mono text-[#DCE4F7]">VITE_DEFAULT_DATASET_ZIP_URL</span>. Use manual upload below only to test or override with a custom archive.
        </p>
      </div>

      {/* Shared default dataset status card */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#1E2949] bg-[#0D1428] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#38BDF8]/15 text-[#7DD3FC]">
            <Globe className="h-4 w-4" />
          </div>
          <div className="min-w-0 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-semibold text-[#F1F5FF]">
              <span>Shared Default Dataset</span>
              {sharedDataset.state === "checking" && (
                <span className="font-normal text-[#60A5FA]">Checking...</span>
              )}
              {sharedDataset.state === "loading" && (
                <span className="font-normal text-[#FBBF24]">Downloading...</span>
              )}
              {sharedDataset.state === "available" && (
                <span className="font-normal text-[#4ADE80]">
                  Published{sharedDataset.version ? ` (v${sharedDataset.version})` : ""}
                </span>
              )}
              {sharedDataset.state === "not_configured" && (
                <span className="font-normal text-[#FBBF24]">Not yet published</span>
              )}
              {sharedDataset.state === "error" && (
                <span className="font-normal text-[#FB7185]">Unavailable</span>
              )}
            </div>
            <p className="mt-0.5 text-[#7E8FB6]">
              {sharedDataset.state === "available"
                ? `${sharedDataset.label || "Zippto Night Owl Dataset"} · Automatically served to every new visitor.`
                : sharedDataset.reason ||
                  "Host the real Zippto .zip archive in public/datasets/ or Vercel Blob / R2 / S3 and set manifest.json or VITE_DEFAULT_DATASET_ZIP_URL."}
            </p>
          </div>
        </div>
        {sharedDataset.state === "available" && (
          <button
            type="button"
            disabled={isProcessing}
            onClick={onLoadSharedDefault}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#2D3C67] bg-[#111933] px-3 py-1.5 text-xs font-medium text-[#DCE4F7] transition-colors hover:border-[#7C5CFF] hover:text-white disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {persistence.source === "manual_upload"
              ? "Reset to Shared Default"
              : "Reload Shared Default"}
          </button>
        )}
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            onUploadFiles(e.dataTransfer.files);
          }
        }}
        className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors ${
          dragging
            ? "border-[#7C5CFF] bg-[#7C5CFF]/10"
            : "border-[#2D3C67] bg-[#0D1428] hover:border-[#495D99]"
        }`}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#7C5CFF]/15 text-[#A78BFA]">
          <FileArchive className="h-6 w-6" />
        </div>
        <h3 className="mt-4 font-display text-base font-semibold text-[#F1F5FF]">
          Admin Override: Drag & drop a Zippto ZIP archive or CSV/JSON/MD files
        </h3>
        <p className="mt-1.5 text-xs text-[#7E8FB6]">
          Supports nested folders inside ZIP archives · Automatic role & schema detection · Cached locally in your browser (IndexedDB)
        </p>

        <label className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#7C5CFF] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#8F73FF] whitespace-nowrap shrink-0">
          <Upload className="h-4 w-4" />
          Browse Files
          <input
            type="file"
            accept=".zip,.csv,.json,.md"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onUploadFiles(e.target.files);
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

      {/* Warnings if any */}
      {snapshot && snapshot.cleaning.warnings.length > 0 && (
        <div className="space-y-2 rounded-xl border border-[#FBBF24]/30 bg-[#FBBF24]/10 p-4">
          <div className="text-xs font-semibold text-[#FDE68A]">
            Ingestion Notes
          </div>
          <ul className="list-disc space-y-1 pl-4 text-xs text-[#FEF3C7]">
            {snapshot.cleaning.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Local browser persistence banner */}
      {(snapshot || persistence.status !== "idle") && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#1E2949] bg-[#0D1428] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#7C5CFF]/15 text-[#A78BFA]">
              <Database className="h-4 w-4" />
            </div>
            <div className="min-w-0 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-semibold text-[#F1F5FF]">
                <span>Local Dataset Storage (IndexedDB)</span>
                {persistence.status === "saved" && (
                  <span className="font-normal text-[#4ADE80]">Saved across reloads</span>
                )}
                {persistence.status === "saving" && (
                  <span className="font-normal text-[#FBBF24]">Saving locally...</span>
                )}
                {persistence.status === "restoring" && (
                  <span className="font-normal text-[#60A5FA]">Restoring saved data...</span>
                )}
                {persistence.status === "unsupported" && (
                  <span className="font-normal text-[#94A3B8]">Unavailable in this browser</span>
                )}
                {persistence.status === "error" && (
                  <span className="font-normal text-[#FB7185]">Not persisted</span>
                )}
              </div>
              <p className="mt-0.5 text-[#7E8FB6]">
                {persistence.status === "error" && persistence.error
                  ? persistence.error
                  : persistence.fileCount > 0
                    ? `${persistence.fileCount} file(s) · ${formatBytes(persistence.totalBytes)}${
                        persistence.savedAt
                          ? ` · Updated ${new Date(persistence.savedAt).toLocaleString("en-IN")}`
                          : ""
                      } · Automatically restored after page refresh or browser restart.`
                    : "Uploaded files are kept privately in your browser storage so you don't need to re-upload them."}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  disabled={clearing}
                  onClick={async () => {
                    setClearing(true);
                    try {
                      await onClearSavedData();
                    } finally {
                      setClearing(false);
                      setConfirmClear(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FB7185] px-3 py-1.5 text-xs font-semibold text-[#0B0F1F] transition-colors hover:bg-[#FDA4AF] disabled:opacity-50 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {clearing ? "Clearing..." : "Confirm Clear"}
                </button>
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg border border-[#2D3C67] px-3 py-1.5 text-xs font-medium text-[#A8B6D8] transition-colors hover:bg-[#17203A] whitespace-nowrap"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2D3C67] px-3 py-1.5 text-xs font-medium text-[#C4D0ED] transition-colors hover:border-[#FB7185]/60 hover:text-[#FDA4AF] whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Saved Data
              </button>
            )}
          </div>
        </div>
      )}

      {/* Loaded files inventory */}
      {snapshot && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Extracted & Processed Files ({snapshot.files.length})
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Parsed directly from your uploaded archive
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-[#4ADE80]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {persistence.status === "saved"
                ? "Saved locally (IndexedDB)"
                : persistence.status === "saving"
                  ? "Saving locally..."
                  : persistence.status === "restoring"
                    ? "Restoring..."
                    : "Active in memory"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                  <th className="py-2 pr-3 font-medium">File</th>
                  <th className="py-2 pr-3 font-medium">Detected Role</th>
                  <th className="py-2 pr-3 text-right font-medium">Size</th>
                  <th className="py-2 pr-3 text-right font-medium">Rows</th>
                  <th className="py-2 font-medium">Detected Columns</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#17203A]">
                {snapshot.files.map((f) => (
                  <tr key={f.name} className="hover:bg-[#121B36]">
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2 font-mono text-[#E6ECFA]">
                        {fileIcon(f.type)}
                        <span>{f.name}</span>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-[#B8AAFF]">{f.role}</td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {formatBytes(f.size)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {f.rowCount !== undefined ? formatNumber(f.rowCount) : "—"}
                    </td>
                    <td className="py-2.5 font-mono text-[11px] text-[#7E8FB6]">
                      {f.headers ? f.headers.slice(0, 10).join(", ") : "Document / Config"}
                      {f.headers && f.headers.length > 10
                        ? ` (+${f.headers.length - 10})`
                        : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cost Rules & Sensitivity Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Business Cost Rules & Parameters
          </h3>
          <p className="mt-1 text-xs text-[#7E8FB6]">
            Auto-populated from <span className="font-mono text-[#DCE4F7]">cost_sheet.json</span> when uploaded. Edit below to test unit-economics sensitivity live.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs">
              <span className="text-[#95A4C7]">Gross Margin (%)</span>
              <input
                type="number"
                step="0.5"
                value={gmInput}
                onChange={(e) => setGmInput(e.target.value)}
                className="w-full rounded-lg border border-[#243258] bg-[#070B19] px-3 py-2 font-mono text-sm text-[#F4F7FF] tabular-nums focus:border-[#7C5CFF] focus:outline-none"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-[#95A4C7]">Packaging Cost (₹ / order)</span>
              <input
                type="number"
                step="1"
                value={pkgInput}
                onChange={(e) => setPkgInput(e.target.value)}
                className="w-full rounded-lg border border-[#243258] bg-[#070B19] px-3 py-2 font-mono text-sm text-[#F4F7FF] tabular-nums focus:border-[#7C5CFF] focus:outline-none"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-[#95A4C7]">Night Store Cost (₹ / store-night)</span>
              <input
                type="number"
                step="50"
                value={storeCostInput}
                onChange={(e) => setStoreCostInput(e.target.value)}
                className="w-full rounded-lg border border-[#243258] bg-[#070B19] px-3 py-2 font-mono text-sm text-[#F4F7FF] tabular-nums focus:border-[#7C5CFF] focus:outline-none"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-[#95A4C7]">Night Launch Date (IST)</span>
              <input
                type="date"
                value={launchInput}
                onChange={(e) => setLaunchInput(e.target.value)}
                className="w-full rounded-lg border border-[#243258] bg-[#070B19] px-3 py-2 font-mono text-sm text-[#F4F7FF] focus:border-[#7C5CFF] focus:outline-none"
              />
            </label>
          </div>

          <button
            type="button"
            disabled={!snapshot}
            onClick={applyCostOverrides}
            className="mt-4 rounded-lg bg-[#232F54] px-4 py-2 text-xs font-semibold text-[#F1F5FF] transition-colors hover:bg-[#7C5CFF] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Recalculate with Updated Rules
          </button>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Expected Dataset Files
          </h3>
          <p className="mt-1 text-xs text-[#7E8FB6]">
            Standard Zippto Night Owl (v1.1) archive structure
          </p>
          <ul className="mt-4 divide-y divide-[#17203A] text-xs">
            {EXPECTED_FILES.map((item) => (
              <li key={item.name} className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <span className="font-mono text-[#C4B5FD]">{item.name}</span>
                <span className="text-[#8D9EC4] sm:text-right">{item.role}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
