import { useState } from "react";
import { Download, FileSpreadsheet, FileText, Sparkles } from "lucide-react";
import type { AnalyticsSnapshot } from "../types/analytics";
import {
  exportCityPerformanceCsv,
  exportCustomerSummaryCsv,
  exportDataQualityAuditCsv,
  exportExecutivePdf,
  exportExperimentCsv,
  exportProfitabilityCsv,
  exportQuestionsCsv,
  exportRiderCostAnalysisCsv,
  exportRiderPerformanceCsv,
  exportStorePerformanceCsv,
  exportWeeklyTrendCsv,
} from "../lib/exportUtils";

interface ReportsPageProps {
  snapshot: AnalyticsSnapshot | null;
  defaultQuestionsMd: string;
  defaultReadmeMd: string;
}

export function ReportsPage({
  snapshot,
  defaultQuestionsMd,
  defaultReadmeMd,
}: ReportsPageProps) {
  const [aiBrief, setAiBrief] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [docTab, setDocTab] = useState<"questions" | "readme">("questions");

  const generateAiBrief = async () => {
    if (!snapshot) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const resp = await fetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "executive",
          summary: {
            period: snapshot.appliedFilters.period,
            cityFilter: snapshot.appliedFilters.city,
            kpis: snapshot.kpis,
            cleaning: {
              rawOrderRows: snapshot.cleaning.rawOrderRows,
              duplicateRowsRemoved: snapshot.cleaning.duplicateRowsRemoved,
              testRowsRemoved: snapshot.cleaning.testRowsRemoved,
              rawUtcRows: snapshot.cleaning.rawUtcRows,
              cleanedDeliveredOrders: snapshot.cleaning.cleanedDeliveredOrders,
              cityVariantsFound: snapshot.cleaning.cityVariantsFound,
              nightEnabledStores: snapshot.cleaning.nightEnabledStores,
            },
            cities: snapshot.cities.map((c) => ({
              city: c.city,
              rank: c.rank,
              netGmv: c.netGmv,
              nightOrders: c.nightOrders,
              nightCmPerOrder: c.nightCmPerOrder,
              zeroOrderStoreNights: c.zeroOrderStoreNights,
              nightOnTimePct: c.nightOnTimePct,
              nightRepeatRatePct: c.nightRepeatRatePct,
            })),
            experiment: {
              freeOrdersPerUser: snapshot.experiment.freeDelivery.nightOrdersPerAssignedUser,
              controlOrdersPerUser: snapshot.experiment.control.nightOrdersPerAssignedUser,
              liftPct: snapshot.experiment.liftPct,
              significant: snapshot.experiment.statisticallySignificant,
              zScore: snapshot.experiment.zScore,
              freeDeliveryFeeTotal: snapshot.experiment.freeDelivery.nightDeliveryFeeTotal,
              controlDeliveryFeeTotal: snapshot.experiment.control.nightDeliveryFeeTotal,
            },
          },
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Failed to generate executive brief.");
      }
      setAiBrief(data.analysis);
    } catch (err: unknown) {
      setAiError(
        err instanceof Error ? err.message : "Failed to call AI analysis endpoint."
      );
    } finally {
      setAiLoading(false);
    }
  };

  const questionsDoc = snapshot?.questionsMarkdown || defaultQuestionsMd;
  const readmeDoc = snapshot?.readmeMarkdown || defaultReadmeMd;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
          Reports, Exports & Executive Briefing
        </h2>
        <p className="mt-1 text-xs text-[#8D9EC4]">
          Download stakeholder-ready PDF/CSV artifacts generated directly from your cleaned dataset, and inspect the official README and 12 business questions.
        </p>
      </div>

      {/* Export Center */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          disabled={!snapshot}
          onClick={() => snapshot && exportExecutivePdf(snapshot, aiBrief)}
          className="flex flex-col items-start rounded-xl border border-[#2B3B66] bg-[#0D1428] p-5 text-left transition-colors hover:border-[#7C5CFF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#7C5CFF]/20 text-[#C4B5FD]">
            <FileText className="h-4 w-4" />
          </span>
          <span className="mt-3 font-display text-sm font-semibold text-[#F1F5FF]">
            Executive PDF Report
          </span>
          <span className="mt-1 text-xs text-[#7E8FB6]">
            KPIs, all 12 Q&A, city unit economics, cleaning audit & AI brief
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#A78BFA]">
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </span>
        </button>

        <button
          type="button"
          disabled={!snapshot}
          onClick={() => snapshot && exportQuestionsCsv(snapshot)}
          className="flex flex-col items-start rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 text-left transition-colors hover:border-[#5EA8FF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#5EA8FF]/15 text-[#5EA8FF]">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <span className="mt-3 font-display text-sm font-semibold text-[#F1F5FF]">
            12 Questions Answer CSV
          </span>
          <span className="mt-1 text-xs text-[#7E8FB6]">
            Answers, formulas, SQL queries, Pandas code & insights
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#5EA8FF]">
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </span>
        </button>

        <button
          type="button"
          disabled={!snapshot}
          onClick={() => snapshot && exportCityPerformanceCsv(snapshot)}
          className="flex flex-col items-start rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 text-left transition-colors hover:border-[#5EA8FF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#22C55E]/15 text-[#4ADE80]">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <span className="mt-3 font-display text-sm font-semibold text-[#F1F5FF]">
            City Economics CSV
          </span>
          <span className="mt-1 text-xs text-[#7E8FB6]">
            Rankings, zero-order nights, fixed cost drag & CM/order
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#4ADE80]">
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </span>
        </button>

        <button
          type="button"
          disabled={!snapshot}
          onClick={() => snapshot && exportWeeklyTrendCsv(snapshot)}
          className="flex flex-col items-start rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 text-left transition-colors hover:border-[#5EA8FF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F59E0B]/15 text-[#FBBF24]">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <span className="mt-3 font-display text-sm font-semibold text-[#F1F5FF]">
            Weekly Trend CSV
          </span>
          <span className="mt-1 text-xs text-[#7E8FB6]">
            16-week night/day volume, GMV, SLA & contribution margin
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#FBBF24]">
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </span>
        </button>

        <button
          type="button"
          disabled={!snapshot}
          onClick={() => snapshot && exportProfitabilityCsv(snapshot)}
          className="flex flex-col items-start rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 text-left transition-colors hover:border-[#5EA8FF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#A78BFA]/15 text-[#C4B5FD]">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <span className="mt-3 font-display text-sm font-semibold text-[#F1F5FF]">
            Cost &amp; Profit CSV
          </span>
          <span className="mt-1 text-xs text-[#7E8FB6]">
            Full P&amp;L bridge, gross margin, delivery fees &amp; night store costs
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#C4B5FD]">
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </span>
        </button>

        <button
          type="button"
          disabled={!snapshot}
          onClick={() => snapshot && exportRiderCostAnalysisCsv(snapshot)}
          className="flex flex-col items-start rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 text-left transition-colors hover:border-[#5EA8FF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#5EA8FF]/15 text-[#93C5FD]">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <span className="mt-3 font-display text-sm font-semibold text-[#F1F5FF]">
            Rider Cost Analysis CSV
          </span>
          <span className="mt-1 text-xs text-[#7E8FB6]">
            Hourly IST rates, night vs day cost &amp; city rider spend
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#93C5FD]">
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </span>
        </button>

        <button
          type="button"
          disabled={!snapshot || !snapshot.experiment.hasExperimentData}
          onClick={() => snapshot && exportExperimentCsv(snapshot)}
          className="flex flex-col items-start rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 text-left transition-colors hover:border-[#5EA8FF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#22C55E]/15 text-[#4ADE80]">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <span className="mt-3 font-display text-sm font-semibold text-[#F1F5FF]">
            Experiment Analysis CSV
          </span>
          <span className="mt-1 text-xs text-[#7E8FB6]">
            {snapshot && !snapshot.experiment.hasExperimentData
              ? "Upload experiment_assignment.csv to enable"
              : "Free delivery vs control, conversion lift, weekly & city splits"}
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#4ADE80]">
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </span>
        </button>

        <button
          type="button"
          disabled={!snapshot}
          onClick={() => snapshot && exportDataQualityAuditCsv(snapshot)}
          className="flex flex-col items-start rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 text-left transition-colors hover:border-[#5EA8FF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FB7185]/15 text-[#FDA4AF]">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <span className="mt-3 font-display text-sm font-semibold text-[#F1F5FF]">
            Data Quality Audit CSV
          </span>
          <span className="mt-1 text-xs text-[#7E8FB6]">
            Reconciliation, duplicates, UTC conversions &amp; column health
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#FDA4AF]">
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </span>
        </button>

        <button
          type="button"
          disabled={!snapshot || !snapshot.customerAnalytics.topCustomers.length}
          onClick={() => snapshot && exportCustomerSummaryCsv(snapshot)}
          className="flex flex-col items-start rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 text-left transition-colors hover:border-[#5EA8FF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#5EA8FF]/15 text-[#5EA8FF]">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <span className="mt-3 font-display text-sm font-semibold text-[#F1F5FF]">
            Customer Summary CSV
          </span>
          <span className="mt-1 text-xs text-[#7E8FB6]">
            Repeat rates, night orders, GMV &amp; segment rollups
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#5EA8FF]">
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </span>
        </button>

        <button
          type="button"
          disabled={!snapshot || !snapshot.storeAnalytics.stores.length}
          onClick={() => snapshot && exportStorePerformanceCsv(snapshot)}
          className="flex flex-col items-start rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 text-left transition-colors hover:border-[#5EA8FF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#A78BFA]/15 text-[#A78BFA]">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <span className="mt-3 font-display text-sm font-semibold text-[#F1F5FF]">
            Store Performance CSV
          </span>
          <span className="mt-1 text-xs text-[#7E8FB6]">
            Store-nights, zero-order nights, SLA &amp; night CM/order
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#A78BFA]">
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </span>
        </button>

        <button
          type="button"
          disabled={!snapshot || !snapshot.riderAnalytics.riders.length}
          onClick={() => snapshot && exportRiderPerformanceCsv(snapshot)}
          className="flex flex-col items-start rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 text-left transition-colors hover:border-[#5EA8FF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#22C55E]/15 text-[#4ADE80]">
            <FileSpreadsheet className="h-4 w-4" />
          </span>
          <span className="mt-3 font-display text-sm font-semibold text-[#F1F5FF]">
            Rider Performance CSV
          </span>
          <span className="mt-1 text-xs text-[#7E8FB6]">
            Orders/rider, avg delivery minutes, SLA &amp; rider cost
          </span>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#4ADE80]">
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </span>
        </button>
      </div>

      {/* AI Executive Brief */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
              AI-Generated Executive Briefing
            </h3>
            <p className="mt-0.5 text-xs text-[#7E8FB6]">
              Synthesizes your exact calculated KPIs into strategic recommendations (included in PDF export once generated)
            </p>
          </div>
          <button
            type="button"
            disabled={!snapshot || aiLoading}
            onClick={generateAiBrief}
            className="inline-flex items-center gap-2 rounded-lg bg-[#7C5CFF] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#8F73FF] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {aiLoading ? "Generating Brief..." : "Generate Executive Brief"}
          </button>
        </div>

        {aiError && (
          <div className="mt-4 rounded-lg border border-[#FB7185]/30 bg-[#FB7185]/10 px-4 py-3 text-xs text-[#FECDD3]">
            {aiError}
          </div>
        )}

        {aiBrief ? (
          <div className="mt-4 rounded-lg border border-[#243258] bg-[#090F22] p-5 text-sm leading-relaxed whitespace-pre-wrap text-[#DCE4F7]">
            {aiBrief}
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-[#17203A] bg-[#090F22] px-4 py-6 text-center text-xs text-[#7E8FB6]">
            {snapshot
              ? "Click “Generate Executive Brief” to synthesize verified metrics from your uploaded dataset."
              : "Upload the Zippto Night Owl dataset first to unlock the AI executive briefing."}
          </div>
        )}
      </div>

      {/* Reference Documentation viewer */}
      <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
            Reference Documentation & Definitions
          </h3>
          <div className="inline-flex rounded-lg border border-[#1E2949] bg-[#070B19] p-0.5">
            <button
              type="button"
              onClick={() => setDocTab("questions")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                docTab === "questions"
                  ? "bg-[#7C5CFF] text-white"
                  : "text-[#95A4C7] hover:text-white"
              }`}
            >
              questions.md
            </button>
            <button
              type="button"
              onClick={() => setDocTab("readme")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                docTab === "readme"
                  ? "bg-[#7C5CFF] text-white"
                  : "text-[#95A4C7] hover:text-white"
              }`}
            >
              README.md
            </button>
          </div>
        </div>
        <pre className="max-h-96 overflow-auto rounded-lg border border-[#17203A] bg-[#070B19] p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap text-[#CBD5EE]">
          {docTab === "questions" ? questionsDoc : readmeDoc}
        </pre>
      </div>
    </div>
  );
}
