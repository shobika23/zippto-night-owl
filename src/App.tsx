import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AnalyticsSnapshot,
  CostSheetConfig,
  FilterState,
  NavPageId,
  WorkerOutboundMessage,
} from "./types/analytics";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { FilterBar } from "./components/FilterBar";
import { EmptyDatasetState } from "./components/EmptyDatasetState";
import { OverviewPage } from "./pages/OverviewPage";
import { DataUploadPage } from "./pages/DataUploadPage";
import { DataCleaningPage } from "./pages/DataCleaningPage";
import { BusinessAnalyticsPage } from "./pages/BusinessAnalyticsPage";
import { CityPerformancePage } from "./pages/CityPerformancePage";
import { CustomerInsightsPage } from "./pages/CustomerInsightsPage";
import { DeliveryPerformancePage } from "./pages/DeliveryPerformancePage";
import { ExperimentAnalysisPage } from "./pages/ExperimentAnalysisPage";
import { ProfitabilityPage } from "./pages/ProfitabilityPage";
import { RiderCostAnalysisPage } from "./pages/RiderCostAnalysisPage";
import { ReportsPage } from "./pages/ReportsPage";
import { exportExecutivePdf } from "./lib/exportUtils";

const DEFAULT_FILTERS: FilterState = {
  period: "since_launch",
  city: "ALL",
  timeWindow: "all",
  experimentGroup: "all",
  weekMin: 1,
  weekMax: 16,
  searchQuery: "",
};

const DATA_REQUIRED_PAGES = new Set<NavPageId>([
  "overview",
  "questions",
]);

export default function App() {
  const [activePage, setActivePage] = useState<NavPageId>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [progress, setProgress] = useState<{
    stage: string;
    percent: number;
    detail?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [defaultQuestionsMd, setDefaultQuestionsMd] = useState("");
  const [defaultReadmeMd, setDefaultReadmeMd] = useState("");

  const workerRef = useRef<Worker | null>(null);
  const processingUploadRef = useRef(false);

  // Load the attached questions.md and README.md reference files on mount
  useEffect(() => {
    fetch("/assets/aistudio/questions_18212757.md")
      .then((r) => (r.ok ? r.text() : ""))
      .then((t) => setDefaultQuestionsMd(t))
      .catch(() => undefined);

    fetch("/assets/aistudio/README_a26302af.md")
      .then((r) => (r.ok ? r.text() : ""))
      .then((t) => setDefaultReadmeMd(t))
      .catch(() => undefined);
  }, []);

  // Initialize Web Worker once
  useEffect(() => {
    const worker = new Worker(
      new URL("./workers/dataProcessor.ts", import.meta.url),
      { type: "module" }
    );
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      const msg = event.data;
      if (msg.type === "progress") {
        setProgress({
          stage: msg.stage,
          percent: msg.percent,
          detail: msg.detail,
        });
      } else if (msg.type === "ready") {
        setSnapshot(msg.snapshot);
        setFilters(msg.snapshot.appliedFilters);
        setIsProcessing(false);
        setIsFiltering(false);
        setProgress(null);
        setError(null);
        if (processingUploadRef.current) {
          processingUploadRef.current = false;
          setActivePage("overview");
        }
      } else if (msg.type === "error") {
        setIsProcessing(false);
        setIsFiltering(false);
        setProgress(null);
        processingUploadRef.current = false;
        setError(msg.message);
      }
    };

    worker.onerror = (err) => {
      setIsProcessing(false);
      setIsFiltering(false);
      setProgress(null);
      processingUploadRef.current = false;
      setError(err.message || "Worker encountered an unexpected error.");
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const handleUploadFiles = useCallback(
    (fileList: FileList | File[], stayOnCurrentPage = false) => {
      const files = Array.from(fileList);
      if (files.length === 0 || !workerRef.current) return;
      setError(null);
      setIsProcessing(true);
      setProgress({ stage: "Preparing files", percent: 2 });
      if (!stayOnCurrentPage) {
        setActivePage("upload");
        processingUploadRef.current = true;
      } else {
        processingUploadRef.current = false;
      }
      workerRef.current.postMessage({
        type: "process_files",
        files,
        filters: DEFAULT_FILTERS,
      });
    },
    []
  );

  const handleFilterChange = useCallback(
    (nextFilters: FilterState) => {
      setFilters(nextFilters);
      if (!snapshot || !workerRef.current) return;
      setIsFiltering(true);
      workerRef.current.postMessage({
        type: "apply_filters",
        filters: nextFilters,
      });
    },
    [snapshot]
  );

  const handleResetFilters = useCallback(() => {
    if (!snapshot) return;
    const minW = snapshot.availableWeeks[0] || 1;
    const maxW =
      snapshot.availableWeeks[snapshot.availableWeeks.length - 1] || 16;
    handleFilterChange({
      ...DEFAULT_FILTERS,
      weekMin: minW,
      weekMax: maxW,
    });
  }, [snapshot, handleFilterChange]);

  const handleOverrideSourceTz = useCallback(
    (sourceSystem: string, tz: "UTC" | "IST") => {
      if (!workerRef.current || !snapshot) return;
      setIsFiltering(true);
      workerRef.current.postMessage({
        type: "override_source_tz",
        sourceSystem,
        tz,
        filters,
      });
    },
    [snapshot, filters]
  );

  const handleUpdateCostConfig = useCallback(
    (patch: Partial<CostSheetConfig>) => {
      if (!workerRef.current || !snapshot) return;
      setIsFiltering(true);
      workerRef.current.postMessage({
        type: "update_cost_config",
        patch,
        filters,
      });
    },
    [snapshot, filters]
  );

  const handleMergeCustomersFile = useCallback(
    (file: File) => {
      if (!workerRef.current || !snapshot) return;
      setError(null);
      setIsProcessing(true);
      setProgress({
        stage: `Attaching ${file.name}`,
        percent: 10,
        detail: "Matching customer_id against cleaned orders...",
      });
      workerRef.current.postMessage({
        type: "merge_customers_file",
        file,
        filters,
      });
    },
    [snapshot, filters]
  );

  const handleMergeStoresFile = useCallback(
    (file: File) => {
      if (!workerRef.current || !snapshot) return;
      setError(null);
      setIsProcessing(true);
      setProgress({
        stage: `Attaching ${file.name}`,
        percent: 10,
        detail: "Matching store_id against cleaned orders...",
      });
      workerRef.current.postMessage({
        type: "merge_stores_file",
        file,
        filters,
      });
    },
    [snapshot, filters]
  );

  const handleMergeRidersFile = useCallback(
    (file: File) => {
      if (!workerRef.current || !snapshot) return;
      setError(null);
      setIsProcessing(true);
      setProgress({
        stage: `Attaching ${file.name}`,
        percent: 10,
        detail: "Matching rider_id against cleaned orders...",
      });
      workerRef.current.postMessage({
        type: "merge_riders_file",
        file,
        filters,
      });
    },
    [snapshot, filters]
  );

  const handleMergeExperimentFile = useCallback(
    (file: File) => {
      if (!workerRef.current || !snapshot) return;
      setError(null);
      setIsProcessing(true);
      setProgress({
        stage: `Attaching ${file.name}`,
        percent: 10,
        detail: "Matching assigned users against cleaned orders...",
      });
      workerRef.current.postMessage({
        type: "merge_experiment_file",
        file,
        filters,
      });
    },
    [snapshot, filters]
  );

  const handleMergeCostSheetFile = useCallback(
    (file: File) => {
      if (!workerRef.current || !snapshot) return;
      setError(null);
      setIsProcessing(true);
      setProgress({
        stage: `Attaching ${file.name}`,
        percent: 10,
        detail: "Recalculating unit economics from cost_sheet.json...",
      });
      workerRef.current.postMessage({
        type: "merge_cost_sheet_file",
        file,
        filters,
      });
    },
    [snapshot, filters]
  );

  const handleMergeCostRiderFile = useCallback(
    (file: File) => {
      if (!workerRef.current || !snapshot) return;
      setError(null);
      setIsProcessing(true);
      setProgress({
        stage: `Attaching ${file.name}`,
        percent: 10,
        detail: "Recalculating hourly rider payouts...",
      });
      workerRef.current.postMessage({
        type: "merge_cost_rider_file",
        file,
        filters,
      });
    },
    [snapshot, filters]
  );

  const renderPageContent = () => {
    if (activePage === "upload") {
      return (
        <DataUploadPage
          snapshot={snapshot}
          isProcessing={isProcessing}
          progress={progress}
          error={error}
          onUploadFiles={handleUploadFiles}
          onUpdateCostConfig={handleUpdateCostConfig}
        />
      );
    }

    if (activePage === "cleaning") {
      return (
        <DataCleaningPage
          snapshot={snapshot}
          isProcessing={isProcessing}
          progress={progress}
          error={error}
          onUploadFiles={handleUploadFiles}
          onOverrideSourceTz={handleOverrideSourceTz}
        />
      );
    }

    if (activePage === "cities") {
      return (
        <CityPerformancePage
          snapshot={snapshot}
          isProcessing={isProcessing}
          progress={progress}
          error={error}
          onUploadFiles={handleUploadFiles}
          onMergeStoresFile={handleMergeStoresFile}
        />
      );
    }

    if (activePage === "customers") {
      return (
        <CustomerInsightsPage
          snapshot={snapshot}
          isProcessing={isProcessing}
          progress={progress}
          error={error}
          onUploadFiles={handleUploadFiles}
          onMergeCustomersFile={handleMergeCustomersFile}
        />
      );
    }

    if (activePage === "delivery") {
      return (
        <DeliveryPerformancePage
          snapshot={snapshot}
          isProcessing={isProcessing}
          progress={progress}
          error={error}
          onUploadFiles={handleUploadFiles}
          onMergeRidersFile={handleMergeRidersFile}
        />
      );
    }

    if (activePage === "experiment") {
      return (
        <ExperimentAnalysisPage
          snapshot={snapshot}
          isProcessing={isProcessing}
          progress={progress}
          error={error}
          onUploadFiles={handleUploadFiles}
          onMergeExperimentFile={handleMergeExperimentFile}
        />
      );
    }

    if (activePage === "profitability") {
      return (
        <ProfitabilityPage
          snapshot={snapshot}
          isProcessing={isProcessing}
          progress={progress}
          error={error}
          onUploadFiles={handleUploadFiles}
          onMergeCostSheetFile={handleMergeCostSheetFile}
          onUpdateCostConfig={handleUpdateCostConfig}
        />
      );
    }

    if (activePage === "rider_costs") {
      return (
        <RiderCostAnalysisPage
          snapshot={snapshot}
          isProcessing={isProcessing}
          progress={progress}
          error={error}
          onUploadFiles={handleUploadFiles}
          onMergeCostRiderFile={handleMergeCostRiderFile}
        />
      );
    }

    if (activePage === "reports") {
      return (
        <ReportsPage
          snapshot={snapshot}
          defaultQuestionsMd={defaultQuestionsMd}
          defaultReadmeMd={defaultReadmeMd}
        />
      );
    }

    if (!snapshot && DATA_REQUIRED_PAGES.has(activePage)) {
      return (
        <div className="space-y-8 py-4">
          <EmptyDatasetState
            onGoToUpload={() => setActivePage("upload")}
            onQuickUploadFiles={handleUploadFiles}
          />

          {/* Show the exact 12 business questions preview from attached questions.md */}
          {defaultQuestionsMd && (
            <div className="mx-auto max-w-4xl rounded-xl border border-[#1E2949] bg-[#0D1428] p-6">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                  Loaded Definitions & 12 Business Questions (questions.md)
                </h3>
                <span className="text-xs text-[#7E8FB6]">
                  Answers appear once dataset is uploaded
                </span>
              </div>
              <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#A8B6D8]">
                {defaultQuestionsMd}
              </pre>
            </div>
          )}
        </div>
      );
    }

    if (!snapshot) return null;

    switch (activePage) {
      case "overview":
        return <OverviewPage snapshot={snapshot} onNavigate={setActivePage} />;
      case "questions":
        return <BusinessAnalyticsPage snapshot={snapshot} />;
      default:
        return <OverviewPage snapshot={snapshot} onNavigate={setActivePage} />;
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-[#070B19] text-[#E6ECFA]">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        hasData={Boolean(snapshot)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        datasetSummary={
          snapshot
            ? {
                deliveredOrders: snapshot.cleaning.cleanedDeliveredOrders,
                nightSharePct: snapshot.kpis.nightOrderSharePct,
                fileCount: snapshot.files.length,
              }
            : undefined
        }
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activePage={activePage}
          hasData={Boolean(snapshot)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenUpload={() => setActivePage("upload")}
          onQuickExportPdf={() => snapshot && exportExecutivePdf(snapshot)}
        />

        {snapshot && activePage !== "upload" && (
          <FilterBar
            filters={filters}
            availableCities={snapshot.availableCities}
            availableWeeks={snapshot.availableWeeks}
            onChange={handleFilterChange}
            onReset={handleResetFilters}
            isBusy={isFiltering}
          />
        )}

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1440px]">{renderPageContent()}</div>
        </main>
      </div>
    </div>
  );
}
