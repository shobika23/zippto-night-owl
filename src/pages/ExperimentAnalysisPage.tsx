import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FlaskConical,
  Lightbulb,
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
import type { AnalyticsSnapshot } from "../types/analytics";
import { KpiCard } from "../components/KpiCard";
import { ChartTooltip } from "../components/ChartTooltip";
import { exportExperimentCsv } from "../lib/exportUtils";
import { formatINR, formatNumber, formatPct } from "../lib/formatters";

interface ExperimentAnalysisPageProps {
  snapshot: AnalyticsSnapshot | null;
  isProcessing: boolean;
  progress: { stage: string; percent: number; detail?: string } | null;
  error: string | null;
  onUploadFiles: (files: FileList | File[], stayOnCurrentPage?: boolean) => void;
  onMergeExperimentFile: (file: File) => void;
}

type CompareChartMetric =
  | "ordersPerUser"
  | "conversionPct"
  | "repeatPct"
  | "ordersPerActiveUser";
type WeeklyChartMetric = "ordersPerUser" | "conversionPct" | "liftPct";

export function ExperimentAnalysisPage({
  snapshot,
  isProcessing,
  progress,
  error,
  onUploadFiles,
  onMergeExperimentFile,
}: ExperimentAnalysisPageProps) {
  const fullUploadInputRef = useRef<HTMLInputElement>(null);
  const attachExpInputRef = useRef<HTMLInputElement>(null);

  const [compareMetric, setCompareMetric] =
    useState<CompareChartMetric>("ordersPerUser");
  const [weeklyMetric, setWeeklyMetric] =
    useState<WeeklyChartMetric>("ordersPerUser");

  // Hooks declared before any conditional returns
  const insights = useMemo(() => {
    if (!snapshot || !snapshot.experiment.hasExperimentData) return [];
    const exp = snapshot.experiment;
    const { freeDelivery: free, control: ctrl, audit } = exp;
    const list: Array<{
      title: string;
      body: string;
      tone: "positive" | "negative" | "warning" | "neutral";
    }> = [];

    // 1. Headline lift & statistical significance
    const liftDir = exp.liftPct >= 0 ? "higher" : "lower";
    const pTxt = exp.pValueApprox < 0.0001 ? "<0.0001" : exp.pValueApprox.toFixed(4);
    list.push({
      title: exp.statisticallySignificant
        ? `Statistically Significant ${exp.liftPct >= 0 ? "Positive" : "Negative"} Lift`
        : "Lift Not Statistically Significant at 95% Confidence",
      body: `Across all ${formatNumber(
        free.assignedUsers + ctrl.assignedUsers
      )} assigned users, Free Delivery generated ${free.nightOrdersPerAssignedUser.toFixed(
        4
      )} night orders/user vs ${ctrl.nightOrdersPerAssignedUser.toFixed(
        4
      )} in Control — a ${exp.liftPct >= 0 ? "+" : ""}${exp.liftPct.toFixed(
        2
      )}% (${Math.abs(exp.liftPct).toFixed(
        2
      )}% ${liftDir}) relative change (${exp.incrementalOrdersPerUser >= 0 ? "+" : ""}${exp.incrementalOrdersPerUser.toFixed(
        4
      )} orders/user, z = ${exp.zScore.toFixed(2)}, p ≈ ${pTxt}). ${
        exp.statisticallySignificant
          ? "The observed difference is unlikely due to random chance."
          : "More sample size or a longer experiment window is needed before concluding a true causal lift."
      }`,
      tone: exp.statisticallySignificant
        ? exp.liftPct > 0
          ? "positive"
          : "negative"
        : "warning",
    });

    // 2. Conversion vs frequency decomposition
    const convAbs = Math.abs(exp.conversionLiftPct);
    const freqAbs = Math.abs(exp.ordersPerActiveUserLiftPct);
    const driver =
      convAbs >= freqAbs ? "new night buyer conversion" : "repeat order frequency";
    list.push({
      title: `Primary Lift Driver: ${
        driver === "new night buyer conversion"
          ? "User Conversion"
          : "Order Frequency"
      }`,
      body: `Night order conversion rate moved from ${formatPct(
        ctrl.conversionRatePct,
        2
      )} (${formatNumber(ctrl.activeNightUsers)}/${formatNumber(
        ctrl.assignedUsers
      )}) to ${formatPct(free.conversionRatePct, 2)} (${formatNumber(
        free.activeNightUsers
      )}/${formatNumber(free.assignedUsers)}), a ${
        exp.conversionLiftPct >= 0 ? "+" : ""
      }${exp.conversionLiftPct.toFixed(2)}% relative shift (${
        exp.conversionDiffPp >= 0 ? "+" : ""
      }${exp.conversionDiffPp.toFixed(2)} pp). Among active night buyers only, orders/buyer shifted by ${
        exp.ordersPerActiveUserLiftPct >= 0 ? "+" : ""
      }${exp.ordersPerActiveUserLiftPct.toFixed(2)}% (${ctrl.nightOrdersPerActiveUser.toFixed(
        2
      )} → ${free.nightOrdersPerActiveUser.toFixed(2)}).`,
      tone:
        exp.conversionLiftPct > 0 && exp.conversionStatisticallySignificant
          ? "positive"
          : "neutral",
    });

    // 3. Unit economics & delivery fee trade-off
    const cmDiff = free.nightCmPerOrder - ctrl.nightCmPerOrder;
    const cmTotalDiff = free.nightCmTotal - ctrl.nightCmTotal;
    const feeDelta = free.nightDeliveryFeeTotal - ctrl.nightDeliveryFeeTotal;
    list.push({
      title: "Delivery Fee & Contribution Margin Trade-Off",
      body: `Free Delivery collected ${formatINR(
        free.nightDeliveryFeeTotal
      )} in night delivery fees vs ${formatINR(
        ctrl.nightDeliveryFeeTotal
      )} in Control (${formatINR(feeDelta)} difference). Excluding fixed store-night costs, variable night CM/order is ${formatINR(
        free.nightCmPerOrder,
        2
      )} vs ${formatINR(ctrl.nightCmPerOrder, 2)} (${
        cmDiff >= 0 ? "+" : ""
      }${formatINR(cmDiff, 2)}/order), yielding ${formatINR(
        free.nightCmTotal
      )} vs ${formatINR(ctrl.nightCmTotal)} in total variable night CM (${
        cmTotalDiff >= 0 ? "+" : ""
      }${formatINR(cmTotalDiff)}).`,
      tone: cmTotalDiff >= 0 ? "positive" : "warning",
    });

    // 4. Quality & guardrail metrics
    const slaDiff = free.nightOnTimePct - ctrl.nightOnTimePct;
    const refDiff = free.nightRefundRatePct - ctrl.nightRefundRatePct;
    const aovDiff = free.nightAov - ctrl.nightAov;
    list.push({
      title: "AOV, SLA & Refund Guardrails",
      body: `Night AOV in Free Delivery is ${formatINR(
        free.nightAov,
        2
      )} vs ${formatINR(ctrl.nightAov, 2)} (${
        aovDiff >= 0 ? "+" : ""
      }${formatINR(aovDiff, 2)}). Operational guardrails show Night On-Time % at ${formatPct(
        free.nightOnTimePct,
        1
      )} vs ${formatPct(ctrl.nightOnTimePct, 1)} (${
        slaDiff >= 0 ? "+" : ""
      }${slaDiff.toFixed(1)} pp) and Night Refund Rate at ${formatPct(
        free.nightRefundRatePct,
        2
      )} vs ${formatPct(ctrl.nightRefundRatePct, 2)} (${
        refDiff >= 0 ? "+" : ""
      }${refDiff.toFixed(2)} pp).`,
      tone: slaDiff < -2 || refDiff > 1.5 ? "warning" : "neutral",
    });

    // 5. Assignment balance / SRM & data hygiene
    list.push({
      title: audit.srmWarning
        ? "Sample Ratio Mismatch Detected"
        : "Randomization Split & Denominator Integrity",
      body: `Observed allocation is ${audit.srmObservedFreePct.toFixed(
        2
      )}% Free Delivery vs ${(100 - audit.srmObservedFreePct).toFixed(
        2
      )}% Control (χ² = ${audit.srmChiSquare.toFixed(2)}). ${
        audit.srmWarning
          ? "This deviates significantly from a 50/50 split (p < 0.01) — verify upstream assignment bucketing before rolling out."
          : "Assignment split is consistent with a balanced 50/50 test."
      } Denominator includes all ${formatNumber(
        audit.assignedWithNoOrders
      )} assigned users with zero orders and excludes ${formatNumber(
        audit.unassignedNightOrders
      )} night orders from unassigned customers.`,
      tone: audit.srmWarning ? "warning" : "positive",
    });

    // 6. City heterogeneity
    if (exp.cityExperiment.length >= 2) {
      const best = exp.cityExperiment[0];
      const worst = exp.cityExperiment[exp.cityExperiment.length - 1];
      list.push({
        title: `City Spread: ${best.city} Leads, ${worst.city} Trails`,
        body: `Among cities with assigned users, ${best.city} achieved the highest relative lift at ${
          best.liftPct >= 0 ? "+" : ""
        }${best.liftPct.toFixed(2)}% (${best.freeRate.toFixed(
          4
        )} vs ${best.controlRate.toFixed(4)} ord/user), whereas ${
          worst.city
        } posted ${worst.liftPct >= 0 ? "+" : ""}${worst.liftPct.toFixed(
          2
        )}% (${worst.freeRate.toFixed(4)} vs ${worst.controlRate.toFixed(
          4
        )} ord/user). Consider targeted rollout rather than blanket city-wide free delivery.`,
        tone: "neutral",
      });
    }

    return list;
  }, [snapshot]);

  // Pre-upload state (no orders.csv uploaded yet)
  if (!snapshot) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Experiment Analysis
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            Upload your dataset (orders.csv and experiment_assignment.csv, or a full ZIP archive) to evaluate Free Delivery vs Control using assigned users as the denominator.
          </p>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-10 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#7C5CFF]/40 bg-[#7C5CFF]/15 text-[#C4B5FD]">
            <FlaskConical className="h-6 w-6" />
          </div>
          <h3 className="font-display text-lg font-semibold text-[#F1F5FF]">
            No Dataset Loaded Yet
          </h3>
          <p className="mx-auto mt-2 max-w-xl text-sm text-[#8D9EC4]">
            All experiment rates, conversion lifts, and statistical significance tests are computed live from your uploaded{" "}
            <span className="font-mono text-[#C4B5FD]">orders.csv</span> and{" "}
            <span className="font-mono text-[#C4B5FD]">experiment_assignment.csv</span>. Nothing is hardcoded or fabricated.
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

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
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
              {progress.detail && (
                <p className="mt-1.5 text-[11px] text-[#7E8FB6]">{progress.detail}</p>
              )}
            </div>
          )}

          {error && (
            <p className="mt-4 text-xs text-[#FB7185]">{error}</p>
          )}
        </div>
      </div>
    );
  }

  const { experiment } = snapshot;
  const { audit } = experiment;

  // Orders loaded, but experiment_assignment.csv not yet attached
  if (!experiment.hasExperimentData) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
              Night Free-Delivery Experiment Analysis (Q12)
            </h2>
            <p className="mt-1 text-xs text-[#8D9EC4]">
              Attach experiment_assignment.csv to compare Free Delivery vs Control over all assigned users.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-10 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#7C5CFF]/40 bg-[#7C5CFF]/15 text-[#C4B5FD]">
            <FlaskConical className="h-6 w-6" />
          </div>
          <h3 className="font-display text-lg font-semibold text-[#F1F5FF]">
            No Experiment Assignment Data Found
          </h3>
          <p className="mx-auto mt-2 max-w-xl text-sm text-[#8D9EC4]">
            Upload{" "}
            <span className="font-mono text-[#C4B5FD]">
              experiment_assignment.csv
            </span>{" "}
            (containing <span className="font-mono text-[#C4B5FD]">customer_id</span> and{" "}
            <span className="font-mono text-[#C4B5FD]">group</span>: free_delivery / control) to match against your{" "}
            {formatNumber(snapshot.cleaning.cleanedDeliveredOrders)} cleaned delivered orders.
          </p>

          <input
            ref={attachExpInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onMergeExperimentFile(file);
              e.target.value = "";
            }}
          />

          <div className="mt-6 flex justify-center">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => attachExpInputRef.current?.click()}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#7C5CFF] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#6D4DF0] disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              {isProcessing
                ? "Processing..."
                : "Attach experiment_assignment.csv"}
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

  const { freeDelivery: free, control: ctrl } = experiment;
  const totalAssigned = free.assignedUsers + ctrl.assignedUsers;
  const freeSharePct =
    totalAssigned > 0 ? (free.assignedUsers / totalAssigned) * 100 : 0;
  const ctrlSharePct =
    totalAssigned > 0 ? (ctrl.assignedUsers / totalAssigned) * 100 : 0;

  const barCompareData = [
    {
      group: "Control",
      ordersPerUser: ctrl.nightOrdersPerAssignedUser,
      conversionPct: ctrl.conversionRatePct,
      repeatPct: ctrl.nightRepeatRatePct,
      ordersPerActiveUser: ctrl.nightOrdersPerActiveUser,
    },
    {
      group: "Free Delivery",
      ordersPerUser: free.nightOrdersPerAssignedUser,
      conversionPct: free.conversionRatePct,
      repeatPct: free.nightRepeatRatePct,
      ordersPerActiveUser: free.nightOrdersPerActiveUser,
    },
  ];

  const userFunnelData = [
    {
      group: "Control",
      nightBuyers: ctrl.activeNightUsers,
      dayOnlyUsers: Math.max(0, ctrl.assignedWithAnyOrders - ctrl.activeNightUsers),
      noOrders: ctrl.zeroAnyOrderUsers,
    },
    {
      group: "Free Delivery",
      nightBuyers: free.activeNightUsers,
      dayOnlyUsers: Math.max(0, free.assignedWithAnyOrders - free.activeNightUsers),
      noOrders: free.zeroAnyOrderUsers,
    },
  ];

  const compareChartLabel: Record<CompareChartMetric, string> = {
    ordersPerUser: "Night Orders / Assigned User",
    conversionPct: "Night Order Conversion Rate (%)",
    repeatPct: "Night Repeat Rate 2+ (%)",
    ordersPerActiveUser: "Orders / Active Night Buyer",
  };

  const formatCompareVal = (v: number) => {
    if (compareMetric === "ordersPerUser" || compareMetric === "ordersPerActiveUser") {
      return v.toFixed(4);
    }
    return `${v.toFixed(2)}%`;
  };

  const weeklyDataKey =
    weeklyMetric === "ordersPerUser"
      ? { free: "freeDeliveryOrdersPerUser", ctrl: "controlOrdersPerUser" }
      : weeklyMetric === "conversionPct"
        ? { free: "freeConvPct", ctrl: "controlConvPct" }
        : { free: "liftPct", ctrl: null };

  return (
    <div className="space-y-6">
      {/* Header + Actions */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Night Free-Delivery Experiment Analysis (Q12)
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            Compares Free Delivery vs Control across{" "}
            <span className="font-semibold text-[#DCE4F7]">
              all assigned users
            </span>{" "}
            (including users with 0 orders). Respects active period & city filters; unaffected by Day/Night or group filter dropdown so both arms stay directly comparable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={attachExpInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onMergeExperimentFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => attachExpInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#2B3B66] bg-[#121B36] px-3.5 py-2 text-xs font-medium text-[#DCE4F7] transition hover:border-[#7C5CFF]/60 hover:bg-[#192547] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5 text-[#A78BFA]" />
            Replace experiment_assignment.csv
          </button>
          <button
            type="button"
            onClick={() => exportExperimentCsv(snapshot)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#2B3B66] bg-[#121B36] px-3.5 py-2 text-xs font-medium text-[#DCE4F7] transition hover:border-[#5EA8FF]/60 hover:bg-[#192547]"
          >
            <Download className="h-3.5 w-3.5 text-[#5EA8FF]" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Processing / Error feedback */}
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

      {/* SRM or Conflicting Assignment Warning */}
      {(audit.srmWarning || audit.conflictingGroupIds > 0) && (
        <div className="flex flex-wrap items-start gap-3 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-4 text-xs text-[#FDE68A]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
          <div className="space-y-1">
            {audit.srmWarning && (
              <p>
                <span className="font-semibold">Sample Ratio Mismatch:</span>{" "}
                Assigned split is {audit.srmObservedFreePct.toFixed(2)}% Free Delivery vs{" "}
                {(100 - audit.srmObservedFreePct).toFixed(2)}% Control (χ² ={" "}
                {audit.srmChiSquare.toFixed(2)}, p &lt; 0.01 vs 50/50 split).
              </p>
            )}
            {audit.conflictingGroupIds > 0 && (
              <p>
                <span className="font-semibold">Conflicting Assignments Excluded:</span>{" "}
                {formatNumber(audit.conflictingGroupIds)} customer_id(s) appeared in both Free Delivery and Control and were excluded from both arms to prevent contamination.
              </p>
            )}
          </div>
        </div>
      )}

      {/* KPI Row 1: Assigned Users & Orders per Assigned User */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Assigned Users"
          value={formatNumber(totalAssigned)}
          secondary={`Free: ${formatNumber(free.assignedUsers)} (${freeSharePct.toFixed(1)}%)`}
          comparison={`Ctrl: ${formatNumber(ctrl.assignedUsers)} (${ctrlSharePct.toFixed(1)}%)`}
        />
        <KpiCard
          label="Free Delivery Orders / User"
          value={free.nightOrdersPerAssignedUser.toFixed(4)}
          tone="night"
          secondary={`${formatNumber(free.nightOrders)} night orders`}
          comparison={`÷ ${formatNumber(free.assignedUsers)} assigned`}
        />
        <KpiCard
          label="Control Orders / User"
          value={ctrl.nightOrdersPerAssignedUser.toFixed(4)}
          secondary={`${formatNumber(ctrl.nightOrders)} night orders`}
          comparison={`÷ ${formatNumber(ctrl.assignedUsers)} assigned`}
        />
        <KpiCard
          label="Orders / User Lift % (Q12)"
          value={`${experiment.liftPct >= 0 ? "+" : ""}${experiment.liftPct.toFixed(2)}%`}
          tone={experiment.liftPct > 0 ? "positive" : "negative"}
          secondary={`${experiment.incrementalOrdersPerUser >= 0 ? "+" : ""}${experiment.incrementalOrdersPerUser.toFixed(4)} ord/user`}
          comparison={
            experiment.statisticallySignificant
              ? "p < 0.05 (sig.)"
              : "not sig."
          }
        />
      </div>

      {/* KPI Row 2: Conversion Rate & Statistical Significance */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Free Delivery Conversion %"
          value={formatPct(free.conversionRatePct, 2)}
          tone="night"
          secondary={`${formatNumber(free.activeNightUsers)} night buyers`}
          comparison={`÷ ${formatNumber(free.assignedUsers)} assigned`}
        />
        <KpiCard
          label="Control Conversion %"
          value={formatPct(ctrl.conversionRatePct, 2)}
          secondary={`${formatNumber(ctrl.activeNightUsers)} night buyers`}
          comparison={`÷ ${formatNumber(ctrl.assignedUsers)} assigned`}
        />
        <KpiCard
          label="Conversion Rate Lift %"
          value={`${experiment.conversionLiftPct >= 0 ? "+" : ""}${experiment.conversionLiftPct.toFixed(2)}%`}
          tone={experiment.conversionLiftPct > 0 ? "positive" : "negative"}
          secondary={`${experiment.conversionDiffPp >= 0 ? "+" : ""}${experiment.conversionDiffPp.toFixed(2)} pp`}
          comparison={`z = ${experiment.conversionZScore.toFixed(2)}`}
        />
        <KpiCard
          label="Statistical Significance"
          value={
            experiment.statisticallySignificant ? "Significant" : "Not Significant"
          }
          tone={experiment.statisticallySignificant ? "positive" : "warning"}
          secondary={`z = ${experiment.zScore.toFixed(2)}`}
          comparison={`p ≈ ${
            experiment.pValueApprox < 0.0001
              ? "<0.0001"
              : experiment.pValueApprox.toFixed(4)
          }`}
        />
      </div>

      {/* Formula Verification Card */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Lift Calculation Formula & Denominator Check
          </h3>
          <span className="text-[11px] font-medium text-[#A78BFA]">
            Denominator = ALL Assigned Users (incl. 0-order users)
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3.5 font-mono text-xs text-[#DCE4F7]">
            <p className="text-[11px] text-[#7E8FB6]">
              Night Orders per Assigned User Lift %
            </p>
            <p className="mt-1 text-[#C4B5FD]">
              ((Free Delivery Rate − Control Rate) / Control Rate) × 100
            </p>
            <p className="mt-1.5 text-[#F1F5FF] tabular-nums">
              (({free.nightOrdersPerAssignedUser.toFixed(5)} −{" "}
              {ctrl.nightOrdersPerAssignedUser.toFixed(5)}) /{" "}
              {ctrl.nightOrdersPerAssignedUser.toFixed(5)}) × 100 ={" "}
              <span
                className={
                  experiment.liftPct >= 0
                    ? "font-semibold text-[#4ADE80]"
                    : "font-semibold text-[#FB7185]"
                }
              >
                {experiment.liftPct >= 0 ? "+" : ""}
                {experiment.liftPct.toFixed(2)}%
              </span>
            </p>
          </div>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3.5 font-mono text-xs text-[#DCE4F7]">
            <p className="text-[11px] text-[#7E8FB6]">
              Night Order Conversion Rate Lift %
            </p>
            <p className="mt-1 text-[#C4B5FD]">
              ((Free Conv Rate − Control Conv Rate) / Control Conv Rate) × 100
            </p>
            <p className="mt-1.5 text-[#F1F5FF] tabular-nums">
              (({free.conversionRatePct.toFixed(3)}% −{" "}
              {ctrl.conversionRatePct.toFixed(3)}%) /{" "}
              {ctrl.conversionRatePct.toFixed(3)}%) × 100 ={" "}
              <span
                className={
                  experiment.conversionLiftPct >= 0
                    ? "font-semibold text-[#4ADE80]"
                    : "font-semibold text-[#FB7185]"
                }
              >
                {experiment.conversionLiftPct >= 0 ? "+" : ""}
                {experiment.conversionLiftPct.toFixed(2)}%
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Assignment Audit Strip */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Experiment Assignment Audit
          </h3>
          {audit.hasExperimentFile && (
            <span className="font-mono text-[11px] text-[#7E8FB6]">
              {audit.experimentFileName}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Raw Assignment Rows</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#F1F5FF] tabular-nums">
              {formatNumber(audit.rawExperimentRows)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Duplicates Removed</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#DCE4F7] tabular-nums">
              {formatNumber(audit.duplicateAssignmentRowsRemoved)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Conflicts / Invalid</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#FBBF24] tabular-nums">
              {formatNumber(audit.conflictingGroupIds)} /{" "}
              {formatNumber(audit.invalidGroupRows + audit.missingCustomerIdRows)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Assigned w/ Night Ord</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#C4B5FD] tabular-nums">
              {formatNumber(audit.assignedWithNightOrders)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Assigned w/ 0 Orders</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#9AAAD0] tabular-nums">
              {formatNumber(audit.assignedWithNoOrders)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1B2644] bg-[#080E21] p-3">
            <p className="text-[11px] text-[#7E8FB6]">Unassigned Night Ord</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#8D9EC4] tabular-nums">
              {formatNumber(audit.unassignedNightOrders)}
            </p>
          </div>
        </div>
        {audit.rawLabelBreakdown.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-[#8D9EC4]">
            <span className="font-medium text-[#A8B6D8]">Mapped group labels:</span>
            {audit.rawLabelBreakdown.map((lbl) => (
              <span key={lbl.rawLabel} className="font-mono tabular-nums">
                &quot;{lbl.rawLabel}&quot; →{" "}
                <span
                  className={
                    lbl.mappedGroup === "Free Delivery"
                      ? "text-[#C4B5FD]"
                      : lbl.mappedGroup === "Control"
                        ? "text-[#5EA8FF]"
                        : "text-[#FB7185]"
                  }
                >
                  {lbl.mappedGroup}
                </span>{" "}
                ({formatNumber(lbl.count)})
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Group Comparison Scorecard Table */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <h3 className="mb-4 font-display text-sm font-semibold text-[#F1F5FF]">
          Group Comparison Scorecard
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                <th className="py-2 pr-4 font-medium">Metric</th>
                <th className="py-2 pr-4 text-right font-medium">Control</th>
                <th className="py-2 pr-4 text-right font-medium">Free Delivery</th>
                <th className="py-2 text-right font-medium">Difference / Lift</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17203A]">
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">
                  Assigned Users (Denominator)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatNumber(ctrl.assignedUsers)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatNumber(free.assignedUsers)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                  {free.assignedUsers >= ctrl.assignedUsers ? "+" : ""}
                  {formatNumber(free.assignedUsers - ctrl.assignedUsers)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">
                  Assigned Users with ≥1 Night Order
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatNumber(ctrl.activeNightUsers)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatNumber(free.activeNightUsers)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                  {free.activeNightUsers >= ctrl.activeNightUsers ? "+" : ""}
                  {formatNumber(free.activeNightUsers - ctrl.activeNightUsers)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">
                  Assigned Users with 0 Night Orders
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#8D9EC4] tabular-nums">
                  {formatNumber(ctrl.zeroNightOrderUsers)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#8D9EC4] tabular-nums">
                  {formatNumber(free.zeroNightOrderUsers)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#8D9EC4] tabular-nums">
                  {free.zeroNightOrderUsers >= ctrl.zeroNightOrderUsers ? "+" : ""}
                  {formatNumber(free.zeroNightOrderUsers - ctrl.zeroNightOrderUsers)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">Night Orders Placed</td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatNumber(ctrl.nightOrders)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatNumber(free.nightOrders)}
                </td>
                <td
                  className={`py-2.5 text-right font-mono tabular-nums ${
                    free.nightOrders >= ctrl.nightOrders
                      ? "text-[#4ADE80]"
                      : "text-[#FB7185]"
                  }`}
                >
                  {free.nightOrders >= ctrl.nightOrders ? "+" : ""}
                  {formatNumber(free.nightOrders - ctrl.nightOrders)}
                </td>
              </tr>
              <tr className="bg-[#7C5CFF]/10 font-semibold">
                <td className="py-2.5 pr-4 text-[#F4F7FF]">
                  Night Orders per Assigned User (Q12)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {ctrl.nightOrdersPerAssignedUser.toFixed(4)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#C4B5FD] tabular-nums">
                  {free.nightOrdersPerAssignedUser.toFixed(4)}
                </td>
                <td
                  className={`py-2.5 text-right font-mono tabular-nums ${
                    experiment.liftPct >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                  }`}
                >
                  {experiment.liftPct >= 0 ? "+" : ""}
                  {experiment.liftPct.toFixed(2)}%
                </td>
              </tr>
              <tr className="bg-[#5EA8FF]/5 font-medium">
                <td className="py-2.5 pr-4 text-[#F1F5FF]">
                  Night Order Conversion Rate
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatPct(ctrl.conversionRatePct, 2)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-[#5EA8FF] tabular-nums">
                  {formatPct(free.conversionRatePct, 2)}
                </td>
                <td
                  className={`py-2.5 text-right font-mono tabular-nums ${
                    experiment.conversionLiftPct >= 0
                      ? "text-[#4ADE80]"
                      : "text-[#FB7185]"
                  }`}
                >
                  {experiment.conversionLiftPct >= 0 ? "+" : ""}
                  {experiment.conversionLiftPct.toFixed(2)}% (
                  {experiment.conversionDiffPp >= 0 ? "+" : ""}
                  {experiment.conversionDiffPp.toFixed(2)} pp)
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">
                  Night Orders per Active Night Buyer{" "}
                  <span className="text-[11px] text-[#7E8FB6]">(buyers only)</span>
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {ctrl.nightOrdersPerActiveUser.toFixed(3)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {free.nightOrdersPerActiveUser.toFixed(3)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                  {experiment.ordersPerActiveUserLiftPct >= 0 ? "+" : ""}
                  {experiment.ordersPerActiveUserLiftPct.toFixed(2)}%
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">
                  Night Repeat Rate (2+ of active night buyers)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatPct(ctrl.nightRepeatRatePct, 2)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatPct(free.nightRepeatRatePct, 2)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                  {free.nightRepeatRatePct >= ctrl.nightRepeatRatePct ? "+" : ""}
                  {(free.nightRepeatRatePct - ctrl.nightRepeatRatePct).toFixed(2)} pp
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">Night AOV</td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(ctrl.nightAov, 2)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(free.nightAov, 2)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                  {formatINR(free.nightAov - ctrl.nightAov, 2)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">
                  Night On-Time Delivery %
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatPct(ctrl.nightOnTimePct, 2)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatPct(free.nightOnTimePct, 2)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                  {free.nightOnTimePct >= ctrl.nightOnTimePct ? "+" : ""}
                  {(free.nightOnTimePct - ctrl.nightOnTimePct).toFixed(2)} pp
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">Night Refund Rate %</td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatPct(ctrl.nightRefundRatePct, 2)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatPct(free.nightRefundRatePct, 2)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                  {free.nightRefundRatePct >= ctrl.nightRefundRatePct ? "+" : ""}
                  {(free.nightRefundRatePct - ctrl.nightRefundRatePct).toFixed(2)} pp
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">
                  Delivery Fees Collected
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(ctrl.nightDeliveryFeeTotal)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(free.nightDeliveryFeeTotal)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#FB7185] tabular-nums">
                  {formatINR(free.nightDeliveryFeeTotal - ctrl.nightDeliveryFeeTotal)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[#DCE4F7]">
                  Variable CM / Order (excl. fixed store night)
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(ctrl.nightCmPerOrder, 2)}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                  {formatINR(free.nightCmPerOrder, 2)}
                </td>
                <td className="py-2.5 text-right font-mono text-[#9AAAD0] tabular-nums">
                  {formatINR(free.nightCmPerOrder - ctrl.nightCmPerOrder, 2)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts Grid Row 1 */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              {compareChartLabel[compareMetric]}
            </h3>
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#1E2949] bg-[#080E21] p-0.5 text-[11px]">
              {(
                [
                  ["ordersPerUser", "Ord/User"],
                  ["conversionPct", "Conv %"],
                  ["repeatPct", "Repeat %"],
                  ["ordersPerActiveUser", "Ord/Buyer"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCompareMetric(key)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 transition ${
                    compareMetric === key
                      ? "bg-[#7C5CFF] font-medium text-white"
                      : "text-[#8D9EC4] hover:text-[#F1F5FF]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={barCompareData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#1B2644"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="group"
                  tick={{ fill: "#8D9EC4", fontSize: 12 }}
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
                    <ChartTooltip valueFormatter={formatCompareVal} />
                  }
                />
                <Bar
                  dataKey={compareMetric}
                  name={compareChartLabel[compareMetric]}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={84}
                >
                  {barCompareData.map((entry) => (
                    <Cell
                      key={entry.group}
                      fill={
                        entry.group === "Free Delivery" ? "#7C5CFF" : "#5EA8FF"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Assigned User Funnel Breakdown (Denominator Composition)
          </h3>
          <p className="mt-0.5 text-[11px] text-[#7E8FB6]">
            Shows every assigned user across night buyers, day-only buyers, and zero-order users.
          </p>
          <div className="mt-3 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={userFunnelData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="#1B2644"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="group"
                  tick={{ fill: "#8D9EC4", fontSize: 12 }}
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
                    <ChartTooltip
                      valueFormatter={(v) => `${formatNumber(v)} users`}
                    />
                  }
                />
                <Legend
                  wrapperStyle={{ fontSize: 11, color: "#9AAAD0" }}
                />
                <Bar
                  dataKey="nightBuyers"
                  name="Night Buyers (≥1 Night Ord)"
                  stackId="a"
                  fill="#7C5CFF"
                />
                <Bar
                  dataKey="dayOnlyUsers"
                  name="Day-Only Buyers"
                  stackId="a"
                  fill="#5EA8FF"
                />
                <Bar
                  dataKey="noOrders"
                  name="Zero Orders"
                  stackId="a"
                  fill="#263459"
                  radius={[4, 4, 0, 0]}
                />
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
              Weekly Experiment Trend
            </h3>
            <div className="flex items-center gap-1 rounded-lg border border-[#1E2949] bg-[#080E21] p-0.5 text-[11px]">
              {(
                [
                  ["ordersPerUser", "Ord/User"],
                  ["conversionPct", "Conv %"],
                  ["liftPct", "Lift %"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setWeeklyMetric(key)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 transition ${
                    weeklyMetric === key
                      ? "bg-[#7C5CFF] font-medium text-white"
                      : "text-[#8D9EC4] hover:text-[#F1F5FF]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={experiment.weeklyExperiment}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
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
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      valueFormatter={(v) =>
                        weeklyMetric === "ordersPerUser"
                          ? v.toFixed(4)
                          : `${v >= 0 && weeklyMetric === "liftPct" ? "+" : ""}${v.toFixed(2)}%`
                      }
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: 11, color: "#9AAAD0" }} />
                {weeklyMetric === "liftPct" && (
                  <ReferenceLine y={0} stroke="#475987" strokeDasharray="3 3" />
                )}
                <Line
                  type="monotone"
                  dataKey={weeklyDataKey.free}
                  name={
                    weeklyMetric === "liftPct"
                      ? "Relative Lift %"
                      : "Free Delivery"
                  }
                  stroke={weeklyMetric === "liftPct" ? "#4ADE80" : "#A78BFA"}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                {weeklyDataKey.ctrl && (
                  <Line
                    type="monotone"
                    dataKey={weeklyDataKey.ctrl}
                    name="Control"
                    stroke="#5EA8FF"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Relative Lift % by City (Orders / Assigned User)
          </h3>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={experiment.cityExperiment}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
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
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      valueFormatter={(v) =>
                        `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`
                      }
                    />
                  }
                />
                <ReferenceLine y={0} stroke="#475987" strokeDasharray="3 3" />
                <Bar
                  dataKey="liftPct"
                  name="Relative Lift %"
                  radius={[4, 4, 0, 0]}
                >
                  {experiment.cityExperiment.map((c) => (
                    <Cell
                      key={c.city}
                      fill={c.liftPct >= 0 ? "#4ADE80" : "#FB7185"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Business Insights Panel */}
      {insights.length > 0 && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-[#A78BFA]" />
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              Data-Driven Business Insights
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {insights.map((ins) => (
              <div
                key={ins.title}
                className="rounded-lg border border-[#1B2644] bg-[#080E21] p-4"
              >
                <div className="mb-1.5 flex items-center gap-2">
                  {ins.tone === "positive" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#4ADE80]" />
                  ) : ins.tone === "warning" || ins.tone === "negative" ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FBBF24]" />
                  ) : (
                    <Lightbulb className="h-3.5 w-3.5 shrink-0 text-[#5EA8FF]" />
                  )}
                  <h4 className="text-xs font-semibold text-[#F1F5FF]">
                    {ins.title}
                  </h4>
                </div>
                <p className="text-xs leading-relaxed text-[#9AAAD0]">
                  {ins.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Weekly Experiment Breakdown Table */}
      {experiment.weeklyExperiment.length > 0 && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="mb-4 font-display text-sm font-semibold text-[#F1F5FF]">
            Weekly Experiment Results Table
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                  <th className="py-2 pr-3 font-medium">Week</th>
                  <th className="py-2 pr-3 text-right font-medium">Free Orders</th>
                  <th className="py-2 pr-3 text-right font-medium">Free Ord / User</th>
                  <th className="py-2 pr-3 text-right font-medium">Free Conv %</th>
                  <th className="py-2 pr-3 text-right font-medium">Ctrl Orders</th>
                  <th className="py-2 pr-3 text-right font-medium">Ctrl Ord / User</th>
                  <th className="py-2 pr-3 text-right font-medium">Ctrl Conv %</th>
                  <th className="py-2 text-right font-medium">Lift %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#17203A]">
                {experiment.weeklyExperiment.map((w) => (
                  <tr key={w.week} className="hover:bg-[#121B36]">
                    <td className="py-2.5 pr-3 font-medium text-[#F1F5FF]">
                      {w.label}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {formatNumber(w.freeOrders)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#C4B5FD] tabular-nums">
                      {w.freeDeliveryOrdersPerUser.toFixed(4)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {formatPct(w.freeConvPct, 2)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {formatNumber(w.controlOrders)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#5EA8FF] tabular-nums">
                      {w.controlOrdersPerUser.toFixed(4)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {formatPct(w.controlConvPct, 2)}
                    </td>
                    <td
                      className={`py-2.5 text-right font-mono font-semibold tabular-nums ${
                        w.liftPct >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                      }`}
                    >
                      {w.liftPct >= 0 ? "+" : ""}
                      {w.liftPct.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* City-level Experiment Lift Table */}
      {experiment.cityExperiment.length > 0 && (
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <h3 className="mb-4 font-display text-sm font-semibold text-[#F1F5FF]">
            Experiment Lift by City
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                  <th className="py-2 pr-3 font-medium">City</th>
                  <th className="py-2 pr-3 text-right font-medium">
                    Free Users (Active)
                  </th>
                  <th className="py-2 pr-3 text-right font-medium">
                    Ctrl Users (Active)
                  </th>
                  <th className="py-2 pr-3 text-right font-medium">
                    Free Orders / User
                  </th>
                  <th className="py-2 pr-3 text-right font-medium">
                    Ctrl Orders / User
                  </th>
                  <th className="py-2 pr-3 text-right font-medium">
                    Free / Ctrl Conv %
                  </th>
                  <th className="py-2 pr-3 text-right font-medium">Conv Lift %</th>
                  <th className="py-2 text-right font-medium">Ord/User Lift %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#17203A]">
                {experiment.cityExperiment.map((c) => (
                  <tr key={c.city} className="hover:bg-[#121B36]">
                    <td className="py-2.5 pr-3 font-medium text-[#F1F5FF]">
                      {c.city}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {formatNumber(c.freeDeliveryUsers)} (
                      {formatNumber(c.freeActiveNightUsers)})
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#9AAAD0] tabular-nums">
                      {formatNumber(c.controlUsers)} (
                      {formatNumber(c.controlActiveNightUsers)})
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {c.freeRate.toFixed(4)} ({formatNumber(c.freeDeliveryOrders)})
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {c.controlRate.toFixed(4)} ({formatNumber(c.controlOrders)})
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#DCE4F7] tabular-nums">
                      {formatPct(c.freeConvPct, 2)} / {formatPct(c.controlConvPct, 2)}
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-mono tabular-nums ${
                        c.convLiftPct >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                      }`}
                    >
                      {c.convLiftPct >= 0 ? "+" : ""}
                      {c.convLiftPct.toFixed(2)}%
                    </td>
                    <td
                      className={`py-2.5 text-right font-mono font-semibold tabular-nums ${
                        c.liftPct >= 0 ? "text-[#4ADE80]" : "text-[#FB7185]"
                      }`}
                    >
                      {c.liftPct >= 0 ? "+" : ""}
                      {c.liftPct.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
