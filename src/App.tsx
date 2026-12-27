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
import {
  DataUploadPage,
  type SharedDatasetUiStatus,
} from "./pages/DataUploadPage";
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
import {
  clearPersistedSession,
  formatStorageError,
  isIndexedDbAvailable,
  loadPersistedSession,
  saveAuxiliaryFile,
  saveBaseFiles,
  savePersistedSnapshot,
  updatePersistedPreferences,
  type MergeMessageType,
  type PersistenceSummary,
} from "./lib/datasetStorage";
import {
  checkSharedDefaultDataset,
  downloadSharedDefaultDataset,
  type SharedDatasetCheckResult,
} from "./lib/sharedDatasetLoader";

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

const INITIAL_PERSISTENCE: PersistenceSummary = {
  status: "idle",
  savedAt: null,
  totalBytes: 0,
  fileCount: 0,
};

export default function App() {
  const [activePage, setActivePage] = useState<NavPageId>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [isRestoringWorker, setIsRestoringWorker] = useState(false);
  const [progress, setProgress] = useState<{
    stage: string;
    percent: number;
    detail?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [persistence, setPersistence] = useState<PersistenceSummary>(
    INITIAL_PERSISTENCE
  );
  const [sharedDataset, setSharedDataset] = useState<SharedDatasetUiStatus>({
    state: "checking",
  });
  const sharedCheckRef = useRef<SharedDatasetCheckResult | null>(null);

  const [defaultQuestionsMd, setDefaultQuestionsMd] = useState("");
  const [defaultReadmeMd, setDefaultReadmeMd] = useState("");

  const workerRef = useRef<Worker | null>(null);
  const processingUploadRef = useRef(false);
  const workerRestoringRef = useRef(false);
  const pendingFilterRef = useRef<FilterState | null>(null);
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const snapshotSaveTimerRef = useRef<number | null>(null);
  const persistSessionVersionRef = useRef(0);

  const enqueuePersist = useCallback((task: () => Promise<void>) => {
    const versionAtStart = persistSessionVersionRef.current;
    saveQueueRef.current = saveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        if (persistSessionVersionRef.current !== versionAtStart) return;
        await task();
      })
      .catch((err) => {
        if (persistSessionVersionRef.current !== versionAtStart) return;
        setPersistence((prev) => ({
          ...prev,
          status: "error",
          error: formatStorageError(err),
        }));
      });
  }, []);

  const scheduleSnapshotSave = useCallback(
    (nextSnapshot: AnalyticsSnapshot) => {
      if (!isIndexedDbAvailable()) return;
      if (snapshotSaveTimerRef.current !== null) {
        window.clearTimeout(snapshotSaveTimerRef.current);
      }
      const versionAtSchedule = persistSessionVersionRef.current;
      snapshotSaveTimerRef.current = window.setTimeout(() => {
        snapshotSaveTimerRef.current = null;
        if (persistSessionVersionRef.current !== versionAtSchedule) return;
        enqueuePersist(async () => {
          await savePersistedSnapshot(nextSnapshot);
        });
      }, 300);
    },
    [enqueuePersist]
  );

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

  // Initialize Web Worker once and auto-restore persisted IndexedDB dataset
  useEffect(() => {
    const worker = new Worker(
      new URL("./workers/dataProcessor.ts", import.meta.url),
      { type: "module" }
    );
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      const msg = event.data;
      if (msg.type === "progress") {
        if (!workerRestoringRef.current || !msg.detail || msg.percent >= 0) {
          setProgress({
            stage: msg.stage,
            percent: msg.percent,
            detail: msg.detail,
          });
        }
      } else if (msg.type === "ready") {
        const wasRestore = Boolean(msg.isRestore);
        const queuedFilter = pendingFilterRef.current;

        if (wasRestore) {
          workerRestoringRef.current = false;
          setIsRestoringWorker(false);
          setPersistence((prev) =>
            prev.fileCount > 0
              ? { ...prev, status: "saved", error: undefined }
              : prev
          );
        }

        if (wasRestore && queuedFilter) {
          // User clicked a filter while background restore was running; apply it now
          pendingFilterRef.current = null;
          setIsProcessing(false);
          setProgress(null);
          setError(null);
          setIsFiltering(true);
          workerRef.current?.postMessage({
            type: "apply_filters",
            filters: queuedFilter,
          });
          return;
        }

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

        scheduleSnapshotSave(msg.snapshot);
        if (!wasRestore && isIndexedDbAvailable()) {
          enqueuePersist(async () => {
            const meta = await updatePersistedPreferences({
              filters: msg.snapshot.appliedFilters,
            });
            if (meta) {
              setPersistence({
                status: "saved",
                savedAt: meta.savedAt,
                totalBytes: meta.totalBytes,
                fileCount: meta.fileCount,
              });
            }
          });
        }
      } else if (msg.type === "error") {
        const wasRestore = workerRestoringRef.current;
        workerRestoringRef.current = false;
        setIsRestoringWorker(false);
        pendingFilterRef.current = null;
        setIsProcessing(false);
        setIsFiltering(false);
        setProgress(null);
        processingUploadRef.current = false;
        setError(
          wasRestore
            ? `Failed to restore saved dataset: ${msg.message}`
            : msg.message
        );
        if (wasRestore) {
          setPersistence((prev) => ({
            ...prev,
            status: "error",
            error: msg.message,
          }));
        }
      }
    };

    worker.onerror = (err) => {
      workerRestoringRef.current = false;
      setIsRestoringWorker(false);
      pendingFilterRef.current = null;
      setIsProcessing(false);
      setIsFiltering(false);
      setProgress(null);
      processingUploadRef.current = false;
      setError(err.message || "Worker encountered an unexpected error.");
    };

    const startSharedDownload = async (
      check: Extract<SharedDatasetCheckResult, { status: "available" }>,
      targetFilters: FilterState = DEFAULT_FILTERS
    ) => {
      if (cancelled) return;
      persistSessionVersionRef.current += 1;
      workerRestoringRef.current = false;
      setIsRestoringWorker(false);
      pendingFilterRef.current = null;
      processingUploadRef.current = false;
      setError(null);
      setIsProcessing(true);
      setSharedDataset({
        state: "loading",
        label: check.label,
        version: check.version,
      });
      setProgress({
        stage: "Loading shared default dataset",
        percent: 4,
        detail: check.label,
      });

      const downloaded = await downloadSharedDefaultDataset(
        check,
        (stage, percent, detail) => {
          if (!cancelled) {
            setProgress({ stage, percent, detail });
          }
        }
      );

      if (cancelled) return;

      if (downloaded.status !== "loaded") {
        setIsProcessing(false);
        setProgress(null);
        const msg =
          downloaded.status === "error"
            ? downloaded.message
            : downloaded.reason;
        setSharedDataset({
          state: downloaded.status === "error" ? "error" : "not_configured",
          reason: msg,
        });
        if (downloaded.status === "error") {
          setError(msg);
        }
        return;
      }

      setSharedDataset({
        state: "available",
        label: downloaded.label,
        version: downloaded.version,
      });

      if (isIndexedDbAvailable()) {
        setPersistence((prev) => ({
          ...prev,
          status: "saving",
          source: "shared_default",
          sourceKey: downloaded.sourceKey,
          error: undefined,
        }));
        enqueuePersist(async () => {
          const meta = await saveBaseFiles(downloaded.files, targetFilters, {
            source: "shared_default",
            sourceKey: downloaded.sourceKey,
          });
          if (!cancelled) {
            setPersistence({
              status: "saved",
              savedAt: meta.savedAt,
              totalBytes: meta.totalBytes,
              fileCount: meta.fileCount,
              source: meta.source,
              sourceKey: meta.sourceKey,
            });
          }
        });
      }

      worker.postMessage({
        type: "process_files",
        files: downloaded.files,
        filters: targetFilters,
      });
    };

    let cancelled = false;
    const bootstrapSession = async () => {
      // Run shared manifest check in parallel with IndexedDB read so new
      // visitors never wait on IndexedDB, and returning visitors detect updates.
      const sharedCheckPromise = checkSharedDefaultDataset();
      const savedPromise = isIndexedDbAvailable()
        ? loadPersistedSession().catch((err) => {
            if (!cancelled) {
              setPersistence({
                ...INITIAL_PERSISTENCE,
                status: "error",
                error: formatStorageError(err),
              });
            }
            return null;
          })
        : Promise.resolve(null);

      if (!isIndexedDbAvailable()) {
        setPersistence({ ...INITIAL_PERSISTENCE, status: "unsupported" });
      }

      const [saved, sharedCheck] = await Promise.all([
        savedPromise,
        sharedCheckPromise,
      ]);

      if (cancelled) return;

      sharedCheckRef.current = sharedCheck;
      if (sharedCheck.status === "available") {
        setSharedDataset({
          state: "available",
          label: sharedCheck.label,
          version: sharedCheck.version,
        });
      } else if (sharedCheck.status === "not_configured") {
        setSharedDataset({
          state: "not_configured",
          reason: sharedCheck.reason,
        });
      } else {
        setSharedDataset({
          state: "error",
          reason: sharedCheck.message,
        });
      }

      if (saved) {
        const savedSource = saved.meta.source ?? "manual_upload";
        const sharedUpdated =
          savedSource === "shared_default" &&
          sharedCheck.status === "available" &&
          Boolean(saved.meta.sourceKey) &&
          saved.meta.sourceKey !== sharedCheck.sourceKey;

        if (sharedUpdated && sharedCheck.status === "available") {
          await startSharedDownload(sharedCheck, saved.meta.filters);
          return;
        }

        setPersistence({
          status: "restoring",
          savedAt: saved.meta.savedAt,
          totalBytes: saved.meta.totalBytes,
          fileCount: saved.meta.fileCount,
          source: savedSource,
          sourceKey: saved.meta.sourceKey,
        });

        // Paint cached snapshot immediately when schema matches
        if (saved.snapshot) {
          setSnapshot(saved.snapshot);
          setFilters(saved.meta.filters);
        } else {
          setIsProcessing(true);
          setProgress({
            stage: "Restoring saved dataset from browser storage",
            percent: 5,
            detail: `${saved.meta.fileCount} file(s) found locally...`,
          });
        }

        workerRestoringRef.current = true;
        setIsRestoringWorker(true);
        worker.postMessage({
          type: "restore_session",
          baseFiles: saved.baseFiles,
          auxFiles: saved.auxFiles,
          filters: saved.meta.filters,
          manualSourceTzOverrides: saved.meta.manualSourceTzOverrides,
          costConfigPatch: saved.meta.costConfigPatch,
        });
        return;
      }

      // Fresh visitor (no IndexedDB cache): auto-load shared default dataset
      if (sharedCheck.status === "available") {
        await startSharedDownload(sharedCheck, DEFAULT_FILTERS);
      }
    };
    void bootstrapSession();

    return () => {
      cancelled = true;
      if (snapshotSaveTimerRef.current !== null) {
        window.clearTimeout(snapshotSaveTimerRef.current);
        snapshotSaveTimerRef.current = null;
      }
      worker.terminate();
      workerRef.current = null;
    };
  }, [enqueuePersist, scheduleSnapshotSave]);

  const handleUploadFiles = useCallback(
    (fileList: FileList | File[], stayOnCurrentPage = false) => {
      const files = Array.from(fileList);
      if (files.length === 0 || !workerRef.current) return;

      persistSessionVersionRef.current += 1;
      if (snapshotSaveTimerRef.current !== null) {
        window.clearTimeout(snapshotSaveTimerRef.current);
        snapshotSaveTimerRef.current = null;
      }
      workerRestoringRef.current = false;
      setIsRestoringWorker(false);
      pendingFilterRef.current = null;
      setError(null);
      setIsProcessing(true);
      setProgress({ stage: "Preparing files", percent: 2 });
      if (!stayOnCurrentPage) {
        setActivePage("upload");
        processingUploadRef.current = true;
      } else {
        processingUploadRef.current = false;
      }

      if (isIndexedDbAvailable()) {
        setPersistence((prev) => ({
          ...prev,
          status: "saving",
          error: undefined,
        }));
        enqueuePersist(async () => {
          const meta = await saveBaseFiles(files, DEFAULT_FILTERS, {
            source: "manual_upload",
          });
          setPersistence({
            status: "saved",
            savedAt: meta.savedAt,
            totalBytes: meta.totalBytes,
            fileCount: meta.fileCount,
            source: meta.source,
            sourceKey: meta.sourceKey,
          });
        });
      }

      workerRef.current.postMessage({
        type: "process_files",
        files,
        filters: DEFAULT_FILTERS,
      });
    },
    [enqueuePersist]
  );

  const handleFilterChange = useCallback(
    (nextFilters: FilterState) => {
      setFilters(nextFilters);
      if (!snapshot || !workerRef.current) return;
      if (isIndexedDbAvailable()) {
        enqueuePersist(async () => {
          await updatePersistedPreferences({ filters: nextFilters });
        });
      }
      if (workerRestoringRef.current) {
        pendingFilterRef.current = nextFilters;
        setIsFiltering(true);
        return;
      }
      setIsFiltering(true);
      workerRef.current.postMessage({
        type: "apply_filters",
        filters: nextFilters,
      });
    },
    [snapshot, enqueuePersist]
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
      if (!workerRef.current || !snapshot || workerRestoringRef.current) return;
      setIsFiltering(true);
      if (isIndexedDbAvailable()) {
        enqueuePersist(async () => {
          await updatePersistedPreferences({
            tzOverride: { sourceSystem, tz },
          });
        });
      }
      workerRef.current.postMessage({
        type: "override_source_tz",
        sourceSystem,
        tz,
        filters,
      });
    },
    [snapshot, filters, enqueuePersist]
  );

  const handleUpdateCostConfig = useCallback(
    (patch: Partial<CostSheetConfig>) => {
      if (!workerRef.current || !snapshot || workerRestoringRef.current) return;
      setIsFiltering(true);
      if (isIndexedDbAvailable()) {
        enqueuePersist(async () => {
          await updatePersistedPreferences({ costConfigPatch: patch });
        });
      }
      workerRef.current.postMessage({
        type: "update_cost_config",
        patch,
        filters,
      });
    },
    [snapshot, filters, enqueuePersist]
  );

  const persistAuxAndPost = useCallback(
    (
      mergeType: MergeMessageType,
      file: File,
      stage: string,
      detail: string
    ) => {
      if (!workerRef.current || !snapshot || workerRestoringRef.current) return;
      setError(null);
      setIsProcessing(true);
      setProgress({ stage, percent: 10, detail });

      if (isIndexedDbAvailable()) {
        setPersistence((prev) => ({
          ...prev,
          status: "saving",
          error: undefined,
        }));
        enqueuePersist(async () => {
          const meta = await saveAuxiliaryFile(mergeType, file);
          if (meta) {
            setPersistence({
              status: "saved",
              savedAt: meta.savedAt,
              totalBytes: meta.totalBytes,
              fileCount: meta.fileCount,
            });
          }
        });
      }

      workerRef.current.postMessage({
        type: mergeType,
        file,
        filters,
      });
    },
    [snapshot, filters, enqueuePersist]
  );

  const handleMergeCustomersFile = useCallback(
    (file: File) => {
      persistAuxAndPost(
        "merge_customers_file",
        file,
        `Attaching ${file.name}`,
        "Matching customer_id against cleaned orders..."
      );
    },
    [persistAuxAndPost]
  );

  const handleMergeStoresFile = useCallback(
    (file: File) => {
      persistAuxAndPost(
        "merge_stores_file",
        file,
        `Attaching ${file.name}`,
        "Matching store_id against cleaned orders..."
      );
    },
    [persistAuxAndPost]
  );

  const handleMergeRidersFile = useCallback(
    (file: File) => {
      persistAuxAndPost(
        "merge_riders_file",
        file,
        `Attaching ${file.name}`,
        "Matching rider_id against cleaned orders..."
      );
    },
    [persistAuxAndPost]
  );

  const handleMergeExperimentFile = useCallback(
    (file: File) => {
      persistAuxAndPost(
        "merge_experiment_file",
        file,
        `Attaching ${file.name}`,
        "Matching assigned users against cleaned orders..."
      );
    },
    [persistAuxAndPost]
  );

  const handleMergeCostSheetFile = useCallback(
    (file: File) => {
      persistAuxAndPost(
        "merge_cost_sheet_file",
        file,
        `Attaching ${file.name}`,
        "Recalculating unit economics from cost_sheet.json..."
      );
    },
    [persistAuxAndPost]
  );

  const handleMergeCostRiderFile = useCallback(
    (file: File) => {
      persistAuxAndPost(
        "merge_cost_rider_file",
        file,
        `Attaching ${file.name}`,
        "Recalculating hourly rider payouts..."
      );
    },
    [persistAuxAndPost]
  );

  const handleClearSavedData = useCallback(async () => {
    persistSessionVersionRef.current += 1;
    if (snapshotSaveTimerRef.current !== null) {
      window.clearTimeout(snapshotSaveTimerRef.current);
      snapshotSaveTimerRef.current = null;
    }
    workerRestoringRef.current = false;
    pendingFilterRef.current = null;
    processingUploadRef.current = false;
    setIsRestoringWorker(false);
    setIsProcessing(false);
    setIsFiltering(false);
    setProgress(null);
    setError(null);
    setSnapshot(null);
    setFilters(DEFAULT_FILTERS);
    workerRef.current?.postMessage({ type: "reset" });

    try {
      await clearPersistedSession();
      setPersistence({
        ...INITIAL_PERSISTENCE,
        status: isIndexedDbAvailable() ? "idle" : "unsupported",
      });
    } catch (err) {
      setPersistence({
        ...INITIAL_PERSISTENCE,
        status: "error",
        error: formatStorageError(err),
      });
    }
  }, []);

  const handleLoadSharedDefault = useCallback(async () => {
    if (!workerRef.current) return;
    let check = sharedCheckRef.current;
    if (!check || check.status !== "available") {
      setSharedDataset({ state: "checking" });
      check = await checkSharedDefaultDataset();
      sharedCheckRef.current = check;
    }
    if (check.status !== "available") {
      setSharedDataset({
        state: check.status === "not_configured" ? "not_configured" : "error",
        reason:
          check.status === "not_configured" ? check.reason : check.message,
      });
      return;
    }

    persistSessionVersionRef.current += 1;
    if (snapshotSaveTimerRef.current !== null) {
      window.clearTimeout(snapshotSaveTimerRef.current);
      snapshotSaveTimerRef.current = null;
    }
    workerRestoringRef.current = false;
    setIsRestoringWorker(false);
    pendingFilterRef.current = null;
    processingUploadRef.current = false;
    setError(null);
    setIsProcessing(true);
    setSharedDataset({
      state: "loading",
      label: check.label,
      version: check.version,
    });
    setProgress({
      stage: "Loading shared default dataset",
      percent: 4,
      detail: check.label,
    });

    const downloaded = await downloadSharedDefaultDataset(
      check,
      (stage, percent, detail) => {
        setProgress({ stage, percent, detail });
      }
    );

    if (downloaded.status !== "loaded") {
      setIsProcessing(false);
      setProgress(null);
      const msg =
        downloaded.status === "error" ? downloaded.message : downloaded.reason;
      setSharedDataset({
        state: downloaded.status === "error" ? "error" : "not_configured",
        reason: msg,
      });
      if (downloaded.status === "error") setError(msg);
      return;
    }

    setSharedDataset({
      state: "available",
      label: downloaded.label,
      version: downloaded.version,
    });

    if (isIndexedDbAvailable()) {
      setPersistence((prev) => ({
        ...prev,
        status: "saving",
        source: "shared_default",
        sourceKey: downloaded.sourceKey,
        error: undefined,
      }));
      enqueuePersist(async () => {
        const meta = await saveBaseFiles(downloaded.files, DEFAULT_FILTERS, {
          source: "shared_default",
          sourceKey: downloaded.sourceKey,
        });
        setPersistence({
          status: "saved",
          savedAt: meta.savedAt,
          totalBytes: meta.totalBytes,
          fileCount: meta.fileCount,
          source: meta.source,
          sourceKey: meta.sourceKey,
        });
      });
    }

    workerRef.current.postMessage({
      type: "process_files",
      files: downloaded.files,
      filters: DEFAULT_FILTERS,
    });
  }, [enqueuePersist]);

  const renderPageContent = () => {
    if (activePage === "upload") {
      return (
        <DataUploadPage
          snapshot={snapshot}
          isProcessing={isProcessing}
          progress={progress}
          error={error}
          persistence={persistence}
          sharedDataset={sharedDataset}
          onLoadSharedDefault={() => void handleLoadSharedDefault()}
          onUploadFiles={handleUploadFiles}
          onUpdateCostConfig={handleUpdateCostConfig}
          onClearSavedData={handleClearSavedData}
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

        {isRestoringWorker && snapshot && (
          <div className="border-b border-[#1E2949] bg-[#0D1428] px-4 py-1.5 text-center text-[11px] text-[#9BB0DC] sm:px-6 lg:px-8">
            Restoring interactive dataset from browser storage
            {progress ? ` (${progress.percent}% · ${progress.stage})` : "..."}
          </div>
        )}

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1440px]">
            {isProcessing && !snapshot && activePage !== "upload" ? (
              <div className="mx-auto mt-12 max-w-md rounded-xl border border-[#1E2949] bg-[#0D1428] p-6 text-center">
                <div className="text-sm font-semibold text-[#F1F5FF]">
                  {progress?.stage || "Restoring saved dataset..."}
                </div>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#17203A]">
                  <div
                    className="h-full rounded-full bg-[#7C5CFF] transition-all duration-150"
                    style={{
                      width: `${Math.min(100, Math.max(6, progress?.percent || 8))}%`,
                    }}
                  />
                </div>
                {progress?.detail && (
                  <p className="mt-2 font-mono text-[11px] text-[#7E8FB6]">
                    {progress.detail}
                  </p>
                )}
              </div>
            ) : (
              renderPageContent()
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
