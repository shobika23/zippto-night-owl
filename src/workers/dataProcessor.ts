/// <reference lib="webworker" />
import JSZip from "jszip";
import Papa from "papaparse";
import type {
  AnalyticsSnapshot,
  CityMappingAudit,
  CityMetricRow,
  CleaningAuditStats,
  ColumnQualityStat,
  CostSheetConfig,
  CustomerAnalyticsData,
  CustomerCohortRow,
  CustomerMatchAudit,
  CustomerOrderSummaryRow,
  CustomerSegmentRow,
  CustomerSignupCohortRow,
  DeliveryBucketRow,
  ExperimentAudit,
  ExperimentGroupMetrics,
  ExperimentSummary,
  FilterState,
  HourlySeriesRow,
  KpiSummary,
  RiderAnalyticsData,
  RiderCostAudit,
  RiderCostRow,
  RiderMatchAudit,
  RiderPerformanceRow,
  RiderTierRow,
  SourceSystemAudit,
  StoreAnalyticsData,
  StorePerformanceRow,
  UploadedFileMeta,
} from "../types/analytics";
import { normalizeCityName } from "../lib/cityNormalizer";
import {
  DEFAULT_COST_SHEET,
  detectCostRiderColumns,
  detectCustomerColumns,
  detectExperimentColumns,
  detectFileRole,
  detectOrderColumns,
  detectRiderColumns,
  detectStoreColumns,
  getTestOrderReason,
  isNightStoreEnabledFlag,
  isTruthyFlag,
  parseCostSheetJson,
} from "../lib/schemaDetector";
import {
  detectExplicitTimezoneToken,
  formatIstDateFromWallMs,
  formatIstDateTimeFromWallMs,
  parseDateOnlyWallMs,
  parseTimestampToIst,
} from "../lib/timestampParser";
import { buildAll12Questions } from "../lib/questionTemplates";

const DAY_MS = 24 * 60 * 60 * 1000;
const BASE_START_DATE = "2026-08-03"; // Monday, Week 1 start from README

interface StoreMeta {
  storeId: string;
  storeName: string;
  city: string;
  cityIdx: number;
  nightEnabled: boolean;
  nightLaunchDate: string;
  inStoresCsv: boolean;
}

interface StoreMetaRecord {
  storeId: string;
  storeName: string;
  city: string;
  nightEnabled: boolean | null;
  nightLaunchDate: string;
}

interface StoreFileStats {
  hasStoresFile: boolean;
  storesFileName: string;
  hasNightEnabledColumn: boolean;
  hasStoreNameColumn: boolean;
  hasLaunchDateColumn: boolean;
  rawStoreRows: number;
  duplicateStoreIdsRemoved: number;
  missingStoreIdRows: number;
}

const EMPTY_STORE_FILE_STATS: StoreFileStats = {
  hasStoresFile: false,
  storesFileName: "",
  hasNightEnabledColumn: false,
  hasStoreNameColumn: false,
  hasLaunchDateColumn: false,
  rawStoreRows: 0,
  duplicateStoreIdsRemoved: 0,
  missingStoreIdRows: 0,
};

interface RawOrderCompact {
  orderId: string;
  customerId: string;
  storeId: string;
  riderId: string;
  rawTs: string;
  rawTzCol: string;
  sourceSystem: string;
  cityRaw: string;
  cityClean: string;
  status: string;
  gmv: number;
  discount: number;
  deliveryFee: number;
  promoCode: string;
  promisedMin: number;
  deliveredMin: number;
  explicitRiderCost: number; // NaN if not present in orders.csv
  explicitRefundAmount: number; // 0 if absent; read from m.refundAmount without double-counting separate refund rows
  explicitExpGroup: string;
  isRefund: boolean;
  isDelivered: boolean;
}

interface CustomerMetaRecord {
  customerId: string;
  city: string;
  isTest: boolean;
  signupDate: string;
  segment: string;
}

interface CustomerFileStats {
  hasCustomersFile: boolean;
  customersFileName: string;
  hasCityColumn: boolean;
  hasSegmentColumn: boolean;
  hasSignupDateColumn: boolean;
  hasIsTestColumn: boolean;
  rawCustomerRows: number;
  duplicateCustomerIdsRemoved: number;
  missingCustomerIdRows: number;
  testCustomersInFile: number;
}

const EMPTY_CUSTOMER_FILE_STATS: CustomerFileStats = {
  hasCustomersFile: false,
  customersFileName: "",
  hasCityColumn: false,
  hasSegmentColumn: false,
  hasSignupDateColumn: false,
  hasIsTestColumn: false,
  rawCustomerRows: 0,
  duplicateCustomerIdsRemoved: 0,
  missingCustomerIdRows: 0,
  testCustomersInFile: 0,
};

interface RiderMetaRecord {
  riderId: string;
  riderName: string;
  city: string;
  vehicleType: string;
  shift: string;
  status: string;
  joinedDate: string;
}

interface RiderFileStats {
  hasRidersFile: boolean;
  ridersFileName: string;
  hasRiderNameColumn: boolean;
  hasVehicleColumn: boolean;
  hasShiftColumn: boolean;
  hasCityColumn: boolean;
  rawRiderRows: number;
  duplicateRiderIdsRemoved: number;
  missingRiderIdRows: number;
}

const EMPTY_RIDER_FILE_STATS: RiderFileStats = {
  hasRidersFile: false,
  ridersFileName: "",
  hasRiderNameColumn: false,
  hasVehicleColumn: false,
  hasShiftColumn: false,
  hasCityColumn: false,
  rawRiderRows: 0,
  duplicateRiderIdsRemoved: 0,
  missingRiderIdRows: 0,
};

interface ExperimentFileStats {
  hasExperimentFile: boolean;
  experimentFileName: string;
  rawExperimentRows: number;
  duplicateAssignmentRowsRemoved: number;
  conflictingGroupIds: number;
  invalidGroupRows: number;
  missingCustomerIdRows: number;
  rawLabelBreakdown: Array<{ rawLabel: string; mappedGroup: string; count: number }>;
}

const EMPTY_EXPERIMENT_FILE_STATS: ExperimentFileStats = {
  hasExperimentFile: false,
  experimentFileName: "",
  rawExperimentRows: 0,
  duplicateAssignmentRowsRemoved: 0,
  conflictingGroupIds: 0,
  invalidGroupRows: 0,
  missingCustomerIdRows: 0,
  rawLabelBreakdown: [],
};

interface RiderCostFileStats {
  hasCostRiderFile: boolean;
  fileName: string;
  hasCityColumn: boolean;
  rawRows: number;
  duplicateRowsRemoved: number;
  invalidRows: number;
}

const EMPTY_RIDER_COST_FILE_STATS: RiderCostFileStats = {
  hasCostRiderFile: false,
  fileName: "",
  hasCityColumn: false,
  rawRows: 0,
  duplicateRowsRemoved: 0,
  invalidRows: 0,
};

interface CompactDataset {
  count: number;
  customerIntId: Int32Array;
  storeIdx: Int32Array;
  riderIntId: Int32Array;
  cityIdx: Int16Array;
  promoIdx: Int16Array;
  dayNum: Int16Array; // days since BASE_START_DATE in IST
  weekNum: Uint8Array; // 1..N
  hourIst: Uint8Array; // 0..23
  isNight: Uint8Array; // 1 if hourIst in [0, 4)
  expGroup: Uint8Array; // 0 unassigned, 1 free_delivery, 2 control
  gmv: Float32Array;
  discount: Float32Array;
  deliveryFee: Float32Array;
  refundGmv: Float32Array;
  promisedMin: Float32Array;
  deliveredMin: Float32Array;
  riderCost: Float32Array;
  riderCostSource: Uint8Array; // 0 fallback, 1 explicit orders.csv, 2 city+hour table, 3 hour table
  isOnTime: Uint8Array;
  // Dictionary tables
  cities: string[];
  promos: string[];
  stores: StoreMeta[];
  storeFileStats: StoreFileStats;
  allWeeksActiveStoreIds: Set<string>;
  intToCustomerId: string[];
  customersMetaMap: Map<string, CustomerMetaRecord>;
  customerFileStats: CustomerFileStats;
  allWeeksActiveCustomerIds: Set<string>;
  intToRiderId: string[];
  ridersMetaMap: Map<string, RiderMetaRecord>;
  riderFileStats: RiderFileStats;
  allWeeksActiveRiderIds: Set<string>;
  totalCustomersCount: number;
  totalRidersCount: number;
  // Experiment user table (aligned with customer integer id)
  expAssignedCustomerIds: Int32Array;
  expAssignedGroups: Uint8Array; // 1 free_delivery, 2 control
  expAssignedCityIdx: Int16Array; // -1 if unknown
  expFileStats: ExperimentFileStats;
  hasExperimentData: boolean;
  // Metadata
  costConfig: CostSheetConfig;
  riderCostTable: RiderCostRow[];
  riderCostFileStats: RiderCostFileStats;
  cleaning: CleaningAuditStats;
  files: UploadedFileMeta[];
  questionsMarkdown: string;
  readmeMarkdown: string;
  launchDayNum: number;
  minDayNum: number;
  maxDayNum: number;
  availableWeeks: number[];
}

// Retained in worker memory for instant filtering & TZ overrides
let currentDataset: CompactDataset | null = null;
let lastRawDelivered: RawOrderCompact[] = [];
let lastRawRefunds: RawOrderCompact[] = [];
let lastBaseState: {
  costConfig: CostSheetConfig;
  riderCostTable: RiderCostRow[];
  riderCostFileStats: RiderCostFileStats;
  storesMap: Map<string, StoreMetaRecord>;
  storeFileStats: StoreFileStats;
  customersCityMap: Map<string, string>;
  customersMetaMap: Map<string, CustomerMetaRecord>;
  customerFileStats: CustomerFileStats;
  testCustomers: Set<string>;
  expMap: Map<string, number>;
  expFileStats: ExperimentFileStats;
  ridersCount: number;
  ridersMetaMap: Map<string, RiderMetaRecord>;
  riderFileStats: RiderFileStats;
  files: UploadedFileMeta[];
  questionsMarkdown: string;
  readmeMarkdown: string;
  cleaningBase: Omit<
    CleaningAuditStats,
    | "rawUtcRows"
    | "rawIstRows"
    | "invalidTimestampRows"
    | "sourceSystems"
    | "dateMinIst"
    | "dateMaxIst"
    | "postLaunchDays"
    | "totalWeeks"
    | "nightEnabledStores"
    | "nightEnabledStoreSource"
    | "sampleCleaned"
    | "refundGmvTotal"
    | "deliveredGrossGmvAllWeeks"
    | "uniqueDeliveredOrderIds"
    | "nightDeliveredAllWeeks"
    | "dayDeliveredAllWeeks"
    | "nightDeliveredPostLaunch"
    | "dayDeliveredPostLaunch"
  >;
  rawRowsBySource: Map<
    string,
    {
      rowCount: number;
      explicitUtcCount: number;
      explicitIstCount: number;
      rawHourHist: number[];
      sampleTimestamp: string;
    }
  >;
  orderMappings: Record<string, string | null>;
  storeMappings: Record<string, string | null>;
  customerMappings: Record<string, string | null>;
  expMappings: Record<string, string | null>;
  costRiderMappings: Record<string, string | null>;
  manualSourceTzOverrides: Record<string, "UTC" | "IST">;
  allRawRowTzCounts: Map<string, { total: number; explicitUtc: number; explicitIst: number }>;
  warnings: string[];
} | null = null;

function postProgress(stage: string, percent: number, detail?: string) {
  self.postMessage({ type: "progress", stage, percent, detail });
}

function parseNumber(val: string | undefined | null, fallback = 0): number {
  if (val === undefined || val === null || val === "") return fallback;
  const raw = String(val).trim();
  if (!raw) return fallback;
  const isParenNeg = /^\(.*\)$/.test(raw);
  const inner = isParenNeg ? raw.slice(1, -1) : raw;
  const cleaned = inner.replace(/[₹,\s]/g, "");
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return fallback;
  return isParenNeg ? -Math.abs(n) : n;
}

function parseCsvText(
  text: string
): Promise<{ headers: string[]; rows: Array<Record<string, string>> }> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.replace(/^\ufeff/, "").trim(),
      complete: (results) => {
        resolve({
          headers: results.meta.fields || [],
          rows: results.data || [],
        });
      },
      error: (err: Error) => reject(err),
    });
  });
}

function streamCsvBlob(
  blob: Blob,
  onHeaders: (headers: string[]) => void,
  onChunk: (rows: Array<Record<string, string>>, bytesDone: number) => void
): Promise<number> {
  let headersSent = false;
  let totalRows = 0;
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(blob as unknown as File, {
      header: true,
      skipEmptyLines: "greedy",
      worker: false,
      chunkSize: 1024 * 1024 * 2, // 2MB chunks
      transformHeader: (h) => h.replace(/^\ufeff/, "").trim(),
      chunk: (results, parser) => {
        try {
          if (!headersSent && results.meta.fields) {
            headersSent = true;
            onHeaders(results.meta.fields);
          }
          totalRows += results.data.length;
          onChunk(results.data, results.meta.cursor || 0);
        } catch (err) {
          parser.abort();
          reject(err);
        }
      },
      complete: () => resolve(totalRows),
      error: (err: Error) => reject(err),
    });
  });
}

/**
 * Normalizes experiment group names into 1 (free_delivery) or 2 (control) or 0 (unknown).
 */
function normalizeExpGroup(raw: string | undefined | null): number {
  const s = (raw || "").trim().toLowerCase();
  if (!s) return 0;
  if (
    s.includes("free") ||
    s === "treatment" ||
    s === "variant" ||
    s === "test" ||
    s === "b" ||
    s === "1"
  ) {
    return 1;
  }
  if (s.includes("control") || s === "a" || s === "0" || s === "baseline") {
    return 2;
  }
  return 0;
}

/**
 * Quick-commerce IST diurnal profile check:
 * Indian quick-commerce peaks between 17:00–22:00 IST and troughs between 02:00–06:00 IST.
 * If shifting a source system's raw hour histogram by +5.5h (+5 or +6h) drastically reduces
 * order count in the trough and moves peaks into IST evening hours, classify as UTC.
 */
function detectSourceSystemTimezones(
  rawRowsBySource: NonNullable<typeof lastBaseState>["rawRowsBySource"],
  overrides: Record<string, "UTC" | "IST">
): SourceSystemAudit[] {
  const entries = Array.from(rawRowsBySource.entries());
  const audits: SourceSystemAudit[] = [];

  // Reference: check if any system has explicit IST or UTC markers
  const istWeight = (h: number) => {
    // Expected quick-commerce relative activity in IST (low at 03-06, high at 11-13 & 18-22)
    const curve = [
      0.28, 0.2, 0.14, 0.08, 0.04, 0.05, 0.18, 0.42, 0.65, 0.78, 0.85, 0.9,
      0.86, 0.72, 0.62, 0.65, 0.78, 0.92, 1.0, 1.0, 0.92, 0.75, 0.55, 0.38,
    ];
    return curve[((h % 24) + 24) % 24];
  };

  for (const [sourceSystem, stats] of entries) {
    let peakHourRaw = 0;
    let peakVal = -1;
    for (let h = 0; h < 24; h++) {
      if (stats.rawHourHist[h] > peakVal) {
        peakVal = stats.rawHourHist[h];
        peakHourRaw = h;
      }
    }

    if (overrides[sourceSystem]) {
      audits.push({
        sourceSystem,
        rowCount: stats.rowCount,
        detectedTz: overrides[sourceSystem],
        confidence: "explicit",
        reason: "Manually set in Data Cleaning",
        peakHourRaw,
        sampleTimestamp: stats.sampleTimestamp,
      });
      continue;
    }

    const lower = sourceSystem.toLowerCase();
    const utcRatio = stats.rowCount > 0 ? stats.explicitUtcCount / stats.rowCount : 0;
    const istRatio = stats.rowCount > 0 ? stats.explicitIstCount / stats.rowCount : 0;

    if (utcRatio > 0.5) {
      audits.push({
        sourceSystem,
        rowCount: stats.rowCount,
        detectedTz: "UTC",
        confidence: "explicit",
        reason: `${Math.round(utcRatio * 100)}% of rows carry explicit UTC/Z offset`,
        peakHourRaw,
        sampleTimestamp: stats.sampleTimestamp,
      });
    } else if (istRatio > 0.5) {
      audits.push({
        sourceSystem,
        rowCount: stats.rowCount,
        detectedTz: "IST",
        confidence: "explicit",
        reason: `${Math.round(istRatio * 100)}% of rows carry explicit IST/+05:30 offset`,
        peakHourRaw,
        sampleTimestamp: stats.sampleTimestamp,
      });
    } else if (/\b(utc|gmt)\b|_utc|-utc/i.test(lower)) {
      audits.push({
        sourceSystem,
        rowCount: stats.rowCount,
        detectedTz: "UTC",
        confidence: "explicit",
        reason: `source_system "${sourceSystem}" indicates UTC`,
        peakHourRaw,
        sampleTimestamp: stats.sampleTimestamp,
      });
    } else if (/\bist\b|_ist|-ist/i.test(lower)) {
      audits.push({
        sourceSystem,
        rowCount: stats.rowCount,
        detectedTz: "IST",
        confidence: "explicit",
        reason: `source_system "${sourceSystem}" indicates IST`,
        peakHourRaw,
        sampleTimestamp: stats.sampleTimestamp,
      });
    } else if (stats.rowCount >= 200) {
      // Score naive histogram as IST vs UTC (shifted by +6h / +5.5h)
      let scoreAsIst = 0;
      let scoreAsUtc = 0;
      for (let h = 0; h < 24; h++) {
        const cnt = stats.rawHourHist[h];
        scoreAsIst += cnt * istWeight(h);
        // If raw is UTC, actual IST hour is h + 5.5 (blend h+5 and h+6)
        scoreAsUtc += cnt * (0.5 * istWeight(h + 5) + 0.5 * istWeight(h + 6));
      }
      if (scoreAsUtc > scoreAsIst * 1.12) {
        audits.push({
          sourceSystem,
          rowCount: stats.rowCount,
          detectedTz: "UTC",
          confidence: "heuristic",
          reason: `Raw peak at ${String(peakHourRaw).padStart(2, "0")}:00 aligns much closer to IST demand when shifted +05:30`,
          peakHourRaw,
          sampleTimestamp: stats.sampleTimestamp,
        });
      } else {
        audits.push({
          sourceSystem,
          rowCount: stats.rowCount,
          detectedTz: "IST",
          confidence: "heuristic",
          reason: `Raw peak at ${String(peakHourRaw).padStart(2, "0")}:00 matches expected IST diurnal demand`,
          peakHourRaw,
          sampleTimestamp: stats.sampleTimestamp,
        });
      }
    } else {
      audits.push({
        sourceSystem,
        rowCount: stats.rowCount,
        detectedTz: "IST",
        confidence: "default",
        reason: "Defaulted to IST (no explicit UTC marker or enough rows for shift detection)",
        peakHourRaw,
        sampleTimestamp: stats.sampleTimestamp,
      });
    }
  }

  return audits.sort((a, b) => b.rowCount - a.rowCount);
}

function buildCompactDatasetFromRaw(): CompactDataset {
  if (!lastBaseState) {
    throw new Error("No parsed dataset available.");
  }
  const st = lastBaseState;
  const sourceSystems = detectSourceSystemTimezones(
    st.rawRowsBySource,
    st.manualSourceTzOverrides
  );
  const utcSourceSet = new Set(
    sourceSystems.filter((s) => s.detectedTz === "UTC").map((s) => s.sourceSystem)
  );

  // Compute exact raw UTC rows across ALL raw rows (including duplicates/test/refunds!)
  let rawUtcRows = 0;
  let rawIstRows = 0;
  for (const [src, counts] of st.allRawRowTzCounts.entries()) {
    if (utcSourceSet.has(src)) {
      // Every row in a UTC source_system unless explicitly marked IST
      rawUtcRows += Math.max(0, counts.total - counts.explicitIst);
      rawIstRows += counts.explicitIst;
    } else {
      rawUtcRows += counts.explicitUtc;
      rawIstRows += Math.max(0, counts.total - counts.explicitUtc);
    }
  }

  // Build rider cost lookup map: key = `${city}|${hour}` or `*|`+hour
  const riderCostByCityHour = new Map<string, number>();
  const riderCostByHour = new Map<number, number>();
  for (const r of st.riderCostTable) {
    if (r.city) {
      riderCostByCityHour.set(`${r.city}|${r.hour}`, r.cost);
    } else {
      riderCostByHour.set(r.hour, r.cost);
    }
  }
  const getRiderCost = (
    city: string,
    hour: number,
    explicitCost: number
  ): { cost: number; source: number } => {
    if (Number.isFinite(explicitCost)) return { cost: explicitCost, source: 1 };
    const ch = riderCostByCityHour.get(`${city}|${hour}`);
    if (ch !== undefined) return { cost: ch, source: 2 };
    const h = riderCostByHour.get(hour);
    if (h !== undefined) return { cost: h, source: 3 };
    return { cost: st.costConfig.defaultRiderCostPerOrder, source: 0 };
  };

  // Build refund lookup map keyed by normalized uppercase order_id (deduplicated rows from lastRawRefunds)
  const refundByOrderId = new Map<string, number>();
  for (let i = 0; i < lastRawRefunds.length; i++) {
    const ref = lastRawRefunds[i];
    const oidUpper = ref.orderId.trim().toUpperCase();
    const amt =
      Math.abs(ref.gmv) > 0
        ? Math.abs(ref.gmv)
        : Math.abs(ref.explicitRefundAmount || 0);
    if (amt > 0 && oidUpper) {
      refundByOrderId.set(
        oidUpper,
        (refundByOrderId.get(oidUpper) || 0) + amt
      );
    }
  }

  const baseWallMs = parseDateOnlyWallMs(BASE_START_DATE);
  const launchWallMs = parseDateOnlyWallMs(st.costConfig.launchDateIst);
  const launchDayNum = Math.round((launchWallMs - baseWallMs) / DAY_MS);

  // Dictionary encoders
  const cityToIdx = new Map<string, number>();
  const cities: string[] = [];
  const getCityIdx = (c: string): number => {
    let idx = cityToIdx.get(c);
    if (idx === undefined) {
      idx = cities.length;
      cities.push(c);
      cityToIdx.set(c, idx);
    }
    return idx;
  };

  const promoToIdx = new Map<string, number>();
  const promos: string[] = ["None"];
  promoToIdx.set("None", 0);
  const getPromoIdx = (p: string): number => {
    const key = p.trim().toUpperCase() || "None";
    let idx = promoToIdx.get(key);
    if (idx === undefined) {
      idx = promos.length;
      promos.push(key);
      promoToIdx.set(key, idx);
    }
    return idx;
  };

  const custToInt = new Map<string, number>();
  const intToCustomerId: string[] = [];
  let nextCustInt = 0;
  const getCustInt = (cid: string): number => {
    const clean = cid.trim();
    let idx = custToInt.get(clean);
    if (idx === undefined) {
      idx = nextCustInt++;
      custToInt.set(clean, idx);
      intToCustomerId.push(clean);
    }
    return idx;
  };

  const riderToInt = new Map<string, number>();
  const intToRiderId: string[] = [];
  let nextRiderInt = 0;
  const getRiderInt = (rid: string): number => {
    const clean = rid.trim();
    if (!clean) return -1;
    let idx = riderToInt.get(clean);
    if (idx === undefined) {
      idx = nextRiderInt++;
      riderToInt.set(clean, idx);
      intToRiderId.push(clean);
    }
    return idx;
  };
  const allWeeksActiveRiderIds = new Set<string>();

  const storeToIdx = new Map<string, number>();
  const stores: StoreMeta[] = [];
  const storesHadNightFlag = Array.from(st.storesMap.values()).some(
    (s) => s.nightEnabled !== null
  );

  // Seed all known stores from stores.csv
  for (const [sid, sMeta] of st.storesMap.entries()) {
    const cIdx = getCityIdx(sMeta.city || "Unknown");
    const idx = stores.length;
    storeToIdx.set(sid, idx);
    stores.push({
      storeId: sid,
      storeName: sMeta.storeName || "",
      city: sMeta.city || "Unknown",
      cityIdx: cIdx,
      nightEnabled: Boolean(sMeta.nightEnabled),
      nightLaunchDate: sMeta.nightLaunchDate || st.costConfig.launchDateIst,
      inStoresCsv: true,
    });
  }
  const getStoreIdx = (sid: string, fallbackCityIdx: number, fallbackCity: string): number => {
    const cleanSid = sid.trim();
    let idx = storeToIdx.get(cleanSid);
    if (idx === undefined) {
      idx = stores.length;
      storeToIdx.set(cleanSid, idx);
      stores.push({
        storeId: cleanSid,
        storeName: "",
        city: fallbackCity,
        cityIdx: fallbackCityIdx,
        nightEnabled: false,
        nightLaunchDate: st.costConfig.launchDateIst,
        inStoresCsv: false,
      });
    }
    return idx;
  };
  const allWeeksActiveStoreIds = new Set<string>();

  const n = lastRawDelivered.length;
  const customerIntId = new Int32Array(n);
  const storeIdxArr = new Int32Array(n);
  const riderIntId = new Int32Array(n);
  const cityIdxArr = new Int16Array(n);
  const promoIdxArr = new Int16Array(n);
  const dayNumArr = new Int16Array(n);
  const weekNumArr = new Uint8Array(n);
  const hourIstArr = new Uint8Array(n);
  const isNightArr = new Uint8Array(n);
  const expGroupArr = new Uint8Array(n);
  const gmvArr = new Float32Array(n);
  const discountArr = new Float32Array(n);
  const deliveryFeeArr = new Float32Array(n);
  const refundGmvArr = new Float32Array(n);
  const promisedMinArr = new Float32Array(n);
  const deliveredMinArr = new Float32Array(n);
  const riderCostArr = new Float32Array(n);
  const riderCostSourceArr = new Uint8Array(n);
  const isOnTimeArr = new Uint8Array(n);

  let validCount = 0;
  let invalidTimestampRows = 0;
  let minDayNum = Infinity;
  let maxDayNum = -Infinity;
  let nightDeliveredAllWeeks = 0;
  let dayDeliveredAllWeeks = 0;
  let nightDeliveredPostLaunch = 0;
  let dayDeliveredPostLaunch = 0;
  let deliveredGrossGmvAllWeeks = 0;
  const uniqueDeliveredIds = new Set<string>();
  const uniqueDeliveredIdsUpper = new Set<string>();
  let explicitRefundRowsLinked = 0;
  let explicitRefundGmvTotal = 0;
  const weekSet = new Set<number>();
  const sampleCleaned: Array<Record<string, string>> = [];
  const inferredNightStores = new Set<number>();
  const customerPrimaryCity = new Map<number, number>();
  const allWeeksActiveCustomerIds = new Set<string>();

  for (let i = 0; i < n; i++) {
    const row = lastRawDelivered[i];
    const treatUtc =
      row.rawTzCol === "UTC" ||
      (row.rawTzCol !== "IST" && utcSourceSet.has(row.sourceSystem));
    const parsed = parseTimestampToIst(row.rawTs, treatUtc);
    if (!parsed.valid) {
      invalidTimestampRows++;
      continue;
    }

    const dayWallMs = parseDateOnlyWallMs(parsed.istDate);
    const dayNum = Math.round((dayWallMs - baseWallMs) / DAY_MS);
    const weekNum = Math.max(1, Math.min(250, Math.floor(dayNum / 7) + 1));
    const hourIst = parsed.istHour;
    const isNight =
      hourIst >= st.costConfig.nightStartHour && hourIst < st.costConfig.nightEndHour
        ? 1
        : 0;

    if (isNight === 1) {
      nightDeliveredAllWeeks++;
      if (dayNum >= launchDayNum) nightDeliveredPostLaunch++;
    } else {
      dayDeliveredAllWeeks++;
      if (dayNum >= launchDayNum) dayDeliveredPostLaunch++;
    }
    deliveredGrossGmvAllWeeks += row.gmv;
    uniqueDeliveredIds.add(row.orderId);
    const oidUpper = row.orderId.trim().toUpperCase();
    if (oidUpper) uniqueDeliveredIdsUpper.add(oidUpper);

    const cIdx = getCityIdx(row.cityClean);
    const sidClean = row.storeId.trim();
    const sIdx = getStoreIdx(sidClean, cIdx, row.cityClean);
    const cidClean = row.customerId.trim();
    const custInt = getCustInt(cidClean);
    const rInt = getRiderInt(row.riderId);
    const pIdx = getPromoIdx(row.promoCode);

    if (sidClean) {
      allWeeksActiveStoreIds.add(sidClean);
    }
    if (cidClean) {
      allWeeksActiveCustomerIds.add(cidClean);
    }
    if (row.riderId && row.riderId.trim()) {
      allWeeksActiveRiderIds.add(row.riderId.trim());
    }
    if (!customerPrimaryCity.has(custInt)) {
      customerPrimaryCity.set(custInt, cIdx);
    }

    if (isNight === 1 && dayNum >= launchDayNum) {
      inferredNightStores.add(sIdx);
    }

    const hasSeparateRefund = oidUpper ? refundByOrderId.has(oidUpper) : false;
    const inlineRefundAmt = Math.abs(row.explicitRefundAmount || 0);
    const refGmv = hasSeparateRefund
      ? refundByOrderId.get(oidUpper)!
      : inlineRefundAmt;
    if (!hasSeparateRefund && inlineRefundAmt > 0) {
      explicitRefundRowsLinked++;
      explicitRefundGmvTotal += inlineRefundAmt;
    }
    const rCostInfo = getRiderCost(row.cityClean, hourIst, row.explicitRiderCost);
    const expGrp =
      st.expMap.size > 0
        ? st.expMap.get(cidClean) ?? 0
        : normalizeExpGroup(row.explicitExpGroup);

    customerIntId[validCount] = custInt;
    storeIdxArr[validCount] = sIdx;
    riderIntId[validCount] = rInt;
    cityIdxArr[validCount] = cIdx;
    promoIdxArr[validCount] = pIdx;
    dayNumArr[validCount] = dayNum;
    weekNumArr[validCount] = weekNum;
    hourIstArr[validCount] = hourIst;
    isNightArr[validCount] = isNight;
    expGroupArr[validCount] = expGrp;
    gmvArr[validCount] = row.gmv;
    discountArr[validCount] = row.discount;
    deliveryFeeArr[validCount] = row.deliveryFee;
    refundGmvArr[validCount] = refGmv;
    promisedMinArr[validCount] = row.promisedMin;
    deliveredMinArr[validCount] = row.deliveredMin;
    riderCostArr[validCount] = rCostInfo.cost;
    riderCostSourceArr[validCount] = rCostInfo.source;
    isOnTimeArr[validCount] =
      row.promisedMin > 0 && row.deliveredMin <= row.promisedMin ? 1 : 0;

    if (dayNum < minDayNum) minDayNum = dayNum;
    if (dayNum > maxDayNum) maxDayNum = dayNum;
    weekSet.add(weekNum);

    if (sampleCleaned.length < 200) {
      const convertedFromUtc = parsed.hasExplicitUtc || (!parsed.hasExplicitIst && treatUtc);
      sampleCleaned.push({
        order_id: row.orderId,
        customer_id: row.customerId,
        city_raw: row.cityRaw,
        city_clean: row.cityClean,
        source_system: row.sourceSystem,
        raw_ts: row.rawTs,
        source_tz: convertedFromUtc ? "UTC" : "IST",
        tz_shift: convertedFromUtc ? "+05:30" : "None",
        ist_timestamp: formatIstDateTimeFromWallMs(parsed.istWallMs),
        window: isNight ? "Night" : "Day",
        gmv: row.gmv.toFixed(2),
        discount: row.discount.toFixed(2),
        delivery_fee: row.deliveryFee.toFixed(2),
        refund_gmv: refGmv.toFixed(2),
        net_gmv: (row.gmv - refGmv).toFixed(2),
        refund_linked: refGmv > 0 ? "Yes" : "No",
        promised_min: row.promisedMin.toFixed(1),
        delivered_min: row.deliveredMin.toFixed(1),
        rider_cost: rCostInfo.cost.toFixed(2),
      });
    }

    validCount++;
  }

  // Reconcile refund linkage strictly against valid delivered orders (after timestamp validation)
  let refundRowsLinked = 0;
  let refundRowsUnlinked = 0;
  let refundGmvTotal = 0;
  for (let i = 0; i < lastRawRefunds.length; i++) {
    const ref = lastRawRefunds[i];
    const oidUpper = ref.orderId.trim().toUpperCase();
    const amt =
      Math.abs(ref.gmv) > 0
        ? Math.abs(ref.gmv)
        : Math.abs(ref.explicitRefundAmount || 0);
    if (oidUpper && uniqueDeliveredIdsUpper.has(oidUpper)) {
      refundRowsLinked++;
      refundGmvTotal += amt;
    } else {
      refundRowsUnlinked++;
    }
  }
  if (explicitRefundRowsLinked > 0) {
    refundRowsLinked += explicitRefundRowsLinked;
    refundGmvTotal += explicitRefundGmvTotal;
  }

  // If stores.csv did not carry an explicit night_enabled flag, infer from stores with night orders post-launch
  if (!storesHadNightFlag) {
    for (const sIdx of inferredNightStores) {
      if (stores[sIdx]) stores[sIdx].nightEnabled = true;
    }
  }

  const nightEnabledStores = stores.filter((s) => s.nightEnabled).length;

  // Build experiment assigned user arrays
  const expAssignedIdsList: number[] = [];
  const expAssignedGrpList: number[] = [];
  const expAssignedCityList: number[] = [];

  for (const [cid, grp] of st.expMap.entries()) {
    if (grp !== 1 && grp !== 2) continue;
    const cInt = getCustInt(cid);
    expAssignedIdsList.push(cInt);
    expAssignedGrpList.push(grp);
    const custCityName = st.customersCityMap.get(cid);
    if (custCityName && cityToIdx.has(custCityName)) {
      expAssignedCityList.push(cityToIdx.get(custCityName)!);
    } else if (customerPrimaryCity.has(cInt)) {
      expAssignedCityList.push(customerPrimaryCity.get(cInt)!);
    } else {
      expAssignedCityList.push(-1);
    }
  }

  const minDay = Number.isFinite(minDayNum) ? minDayNum : 0;
  const maxDay = Number.isFinite(maxDayNum) ? maxDayNum : launchDayNum + 55;
  const dateMinIst = formatIstDateFromWallMs(baseWallMs + minDay * DAY_MS);
  const dateMaxIst = formatIstDateFromWallMs(baseWallMs + maxDay * DAY_MS);
  const postLaunchDays = Math.max(0, maxDay - Math.max(launchDayNum, minDay) + 1);
  const availableWeeks = Array.from(weekSet).sort((a, b) => a - b);
  const totalWeeks = Math.max(1, availableWeeks.length);

  const auditWarnings = [...st.warnings];
  if (lastRawRefunds.length === 0 && explicitRefundRowsLinked === 0) {
    auditWarnings.push(
      "Refund audit: 0 refund rows (status REFUNDED/REVERSED/CHARGEBACK or negative GMV) and 0 non-zero refund_amount values were found in orders.csv — 0.00% refund rate reflects the uploaded file."
    );
  } else if (refundRowsUnlinked > 0 && refundRowsLinked === 0) {
    auditWarnings.push(
      `Refund audit: ${refundRowsUnlinked.toLocaleString("en-IN")} refund rows were found in orders.csv, but 0 matched a valid delivered order_id (check order_id format or missing delivered rows).`
    );
  } else if (refundRowsLinked > 0 && refundGmvTotal === 0) {
    auditWarnings.push(
      `Refund audit: ${refundRowsLinked.toLocaleString("en-IN")} refund rows linked to delivered orders, but their GMV/refund_amount summed to ₹0.`
    );
  }
  if (storesHadNightFlag && nightEnabledStores === 0) {
    auditWarnings.push(
      "Store audit: stores.csv includes a night_enabled column, but 0 stores parsed as night-enabled — totalStoreNights and zero-order store-nights are 0."
    );
  } else if (!storesHadNightFlag) {
    auditWarnings.push(
      "Store audit: stores.csv did not include a night_enabled column; night-enabled stores were inferred from post-launch night orders, which can understate zero-order store-nights."
    );
  }

  return {
    count: validCount,
    customerIntId: customerIntId.subarray(0, validCount),
    storeIdx: storeIdxArr.subarray(0, validCount),
    riderIntId: riderIntId.subarray(0, validCount),
    cityIdx: cityIdxArr.subarray(0, validCount),
    promoIdx: promoIdxArr.subarray(0, validCount),
    dayNum: dayNumArr.subarray(0, validCount),
    weekNum: weekNumArr.subarray(0, validCount),
    hourIst: hourIstArr.subarray(0, validCount),
    isNight: isNightArr.subarray(0, validCount),
    expGroup: expGroupArr.subarray(0, validCount),
    gmv: gmvArr.subarray(0, validCount),
    discount: discountArr.subarray(0, validCount),
    deliveryFee: deliveryFeeArr.subarray(0, validCount),
    refundGmv: refundGmvArr.subarray(0, validCount),
    promisedMin: promisedMinArr.subarray(0, validCount),
    deliveredMin: deliveredMinArr.subarray(0, validCount),
    riderCost: riderCostArr.subarray(0, validCount),
    riderCostSource: riderCostSourceArr.subarray(0, validCount),
    isOnTime: isOnTimeArr.subarray(0, validCount),
    cities,
    promos,
    stores,
    storeFileStats: st.storeFileStats,
    allWeeksActiveStoreIds,
    intToCustomerId,
    customersMetaMap: st.customersMetaMap,
    customerFileStats: st.customerFileStats,
    allWeeksActiveCustomerIds,
    intToRiderId,
    ridersMetaMap: st.ridersMetaMap,
    riderFileStats: st.riderFileStats,
    allWeeksActiveRiderIds,
    totalCustomersCount: Math.max(st.cleaningBase.customersTotal, allWeeksActiveCustomerIds.size),
    totalRidersCount: Math.max(st.ridersCount, nextRiderInt),
    expAssignedCustomerIds: new Int32Array(expAssignedIdsList),
    expAssignedGroups: new Uint8Array(expAssignedGrpList),
    expAssignedCityIdx: new Int16Array(expAssignedCityList),
    expFileStats: st.expFileStats,
    hasExperimentData: expAssignedIdsList.length > 0,
    costConfig: st.costConfig,
    riderCostTable: st.riderCostTable,
    riderCostFileStats: st.riderCostFileStats,
    cleaning: {
      ...st.cleaningBase,
      refundRowsTotal:
        explicitRefundRowsLinked > 0
          ? lastRawRefunds.length + explicitRefundRowsLinked
          : st.cleaningBase.refundRowsTotal,
      refundRowsLinked,
      refundRowsUnlinked,
      refundGmvTotal,
      deliveredGrossGmvAllWeeks,
      uniqueDeliveredOrderIds: uniqueDeliveredIds.size,
      cleanedDeliveredOrders: validCount,
      nightDeliveredAllWeeks,
      dayDeliveredAllWeeks,
      nightDeliveredPostLaunch,
      dayDeliveredPostLaunch,
      rawUtcRows,
      rawIstRows,
      invalidTimestampRows,
      sourceSystems,
      dateMinIst,
      dateMaxIst,
      postLaunchDays,
      totalWeeks,
      nightEnabledStores,
      nightEnabledStoreSource: storesHadNightFlag
        ? "stores_csv"
        : "inferred_from_orders",
      sampleCleaned,
      warnings: auditWarnings,
    },
    files: st.files,
    questionsMarkdown: st.questionsMarkdown,
    readmeMarkdown: st.readmeMarkdown,
    launchDayNum,
    minDayNum: minDay,
    maxDayNum: maxDay,
    availableWeeks,
  };
}

/** Standard normal CDF approximation (Abramowitz and Stegun 26.2.17) */
function normalCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const prob =
    d *
    t *
    (0.3193815 +
      t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - prob : prob;
}

function computeSnapshot(
  ds: CompactDataset,
  filters: FilterState
): AnalyticsSnapshot {
  const { costConfig, launchDayNum, minDayNum, maxDayNum } = ds;
  const baseWallMs = parseDateOnlyWallMs(BASE_START_DATE);
  const gmRate = costConfig.grossMarginRate;
  const pkgCost = costConfig.packagingCostPerOrder;
  const nightStoreCostPerNight = costConfig.nightStoreCostPerNight;

  const filterCityIdx =
    filters.city !== "ALL" ? ds.cities.indexOf(filters.city) : -1;

  // Determine active day range matching period & week range filter
  let activeDayMin = minDayNum;
  let activeDayMax = maxDayNum;
  if (filters.period === "since_launch") {
    activeDayMin = Math.max(activeDayMin, launchDayNum);
  } else if (filters.period === "pre_launch") {
    activeDayMax = Math.min(activeDayMax, launchDayNum - 1);
  }

  const weekDayMin = (filters.weekMin - 1) * 7;
  const weekDayMax = filters.weekMax * 7 - 1;
  activeDayMin = Math.max(activeDayMin, weekDayMin);
  activeDayMax = Math.min(activeDayMax, weekDayMax);

  const count = ds.count;
  const nCities = ds.cities.length;
  const nPromos = ds.promos.length;

  // Global KPIs
  let totalOrders = 0;
  let nightOrders = 0;
  let dayOrders = 0;
  let gmv = 0;
  let nightGmv = 0;
  let dayGmv = 0;
  let discount = 0;
  let nightDiscount = 0;
  let dayDiscount = 0;
  let deliveryFee = 0;
  let nightDeliveryFee = 0;
  let dayDeliveryFee = 0;
  let refundGmv = 0;
  let nightRefundGmv = 0;
  let dayRefundGmv = 0;
  let refundCount = 0;
  let onTimeCount = 0;
  let nightOnTimeCount = 0;
  let dayOnTimeCount = 0;
  let deliveredMinSum = 0;
  let nightDeliveredMinSum = 0;
  let dayDeliveredMinSum = 0;
  let promisedMinSum = 0;
  let nightNetRev = 0;
  let dayNetRev = 0;
  let nightGrossMarginRev = 0;
  let dayGrossMarginRev = 0;
  let nightRiderCost = 0;
  let dayRiderCost = 0;
  let ordersMatchedExplicitCost = 0;
  let ordersMatchedCityHourCost = 0;
  let ordersMatchedHourCost = 0;
  let ordersFallbackDefaultCost = 0;

  // City accumulators
  const cityOrders = new Int32Array(nCities);
  const cityNightOrders = new Int32Array(nCities);
  const cityDayOrders = new Int32Array(nCities);
  const cityGmv = new Float64Array(nCities);
  const cityNightGmv = new Float64Array(nCities);
  const cityDayGmv = new Float64Array(nCities);
  const cityNightDiscount = new Float64Array(nCities);
  const cityDayDiscount = new Float64Array(nCities);
  const cityNightFee = new Float64Array(nCities);
  const cityDayFee = new Float64Array(nCities);
  const cityNightGrossMargin = new Float64Array(nCities);
  const cityDayGrossMargin = new Float64Array(nCities);
  const cityRefundGmv = new Float64Array(nCities);
  const cityOnTime = new Int32Array(nCities);
  const cityNightOnTime = new Int32Array(nCities);
  const cityDayOnTime = new Int32Array(nCities);
  const cityNightNetRev = new Float64Array(nCities);
  const cityDayNetRev = new Float64Array(nCities);
  const cityNightRiderCost = new Float64Array(nCities);
  const cityDayRiderCost = new Float64Array(nCities);
  const cityNightCustCounts: Array<Map<number, number>> = Array.from(
    { length: nCities },
    () => new Map()
  );

  // Weekly accumulators
  const maxWeek = Math.max(16, ds.availableWeeks[ds.availableWeeks.length - 1] || 16);
  const wkOrders = new Int32Array(maxWeek + 1);
  const wkNightOrders = new Int32Array(maxWeek + 1);
  const wkDayOrders = new Int32Array(maxWeek + 1);
  const wkGmv = new Float64Array(maxWeek + 1);
  const wkRefund = new Float64Array(maxWeek + 1);
  const wkNightOnTime = new Int32Array(maxWeek + 1);
  const wkDayOnTime = new Int32Array(maxWeek + 1);
  const wkNightNetRev = new Float64Array(maxWeek + 1);
  const wkDayNetRev = new Float64Array(maxWeek + 1);
  const wkNightRiderCost = new Float64Array(maxWeek + 1);
  const wkDayRiderCost = new Float64Array(maxWeek + 1);
  const wkActiveStoreNights: Array<Set<number>> = Array.from(
    { length: maxWeek + 1 },
    () => new Set()
  );
  const wkNightDays: Array<Set<number>> = Array.from(
    { length: maxWeek + 1 },
    () => new Set()
  );

  // Hourly accumulators (0..23)
  const hrOrders = new Int32Array(24);
  const hrGmv = new Float64Array(24);
  const hrRefund = new Float64Array(24);
  const hrOnTime = new Int32Array(24);
  const hrDelMin = new Float64Array(24);
  const hrPromMin = new Float64Array(24);
  const hrNetRev = new Float64Array(24);
  const hrRiderCost = new Float64Array(24);

  // Delivery time buckets: 0-10, 10-15, 15-20, 20-25, 25-30, 30-40, 40+
  const delBucketNight = new Int32Array(7);
  const delBucketDay = new Int32Array(7);

  // Customer repeat maps & per-customer typed accumulators (aligned with ds.intToCustomerId)
  const nightCustOrders = new Map<number, number>();
  const dayCustOrders = new Map<number, number>();
  const nCusts = ds.intToCustomerId.length;
  const custTotalOrders = new Int32Array(nCusts);
  const custNightOrders = new Int32Array(nCusts);
  const custDayOrders = new Int32Array(nCusts);
  const custGmv = new Float64Array(nCusts);
  const custDiscount = new Float64Array(nCusts);
  const custFee = new Float64Array(nCusts);
  const custRefund = new Float64Array(nCusts);
  const custOnTime = new Int32Array(nCusts);
  const custMinDay = new Int16Array(nCusts);
  custMinDay.fill(32767);
  const custMaxDay = new Int16Array(nCusts);
  custMaxDay.fill(-32768);
  const custLastCity = new Int16Array(nCusts);
  custLastCity.fill(-1);
  const custExpGrp = new Uint8Array(nCusts);
  let ordersWithMissingCustomerId = 0;

  // Rider performance map & per-rider typed accumulators (aligned with ds.intToRiderId)
  const riderOrderCnt = new Map<number, number>();
  const riderOnTimeCnt = new Map<number, number>();
  const riderDelMinSum = new Map<number, number>();
  const nRiders = ds.intToRiderId.length;
  const rdTotalOrders = new Int32Array(nRiders);
  const rdNightOrders = new Int32Array(nRiders);
  const rdDayOrders = new Int32Array(nRiders);
  const rdOnTime = new Int32Array(nRiders);
  const rdNightOnTime = new Int32Array(nRiders);
  const rdDayOnTime = new Int32Array(nRiders);
  const rdDelMinSum = new Float64Array(nRiders);
  const rdNightDelMinSum = new Float64Array(nRiders);
  const rdDayDelMinSum = new Float64Array(nRiders);
  const rdPromMinSum = new Float64Array(nRiders);
  const rdCostSum = new Float64Array(nRiders);
  const rdNightCostSum = new Float64Array(nRiders);
  const rdDayCostSum = new Float64Array(nRiders);
  const rdRefundCnt = new Int32Array(nRiders);
  const rdMinDay = new Int16Array(nRiders);
  rdMinDay.fill(32767);
  const rdMaxDay = new Int16Array(nRiders);
  rdMaxDay.fill(-32768);
  const rdLastCity = new Int16Array(nRiders);
  rdLastCity.fill(-1);
  let ordersWithMissingRiderId = 0;

  // Promo accumulators
  const promoOrders = new Int32Array(nPromos);
  const promoNightOrders = new Int32Array(nPromos);
  const promoGmv = new Float64Array(nPromos);
  const promoDiscount = new Float64Array(nPromos);

  // Active store-nights & per-store performance accumulators
  const activeStoreNightsAll = new Set<number>();
  const activeStoreNightsByCity: Array<Set<number>> = Array.from(
    { length: nCities },
    () => new Set()
  );
  const storesWithNightOrdersSet = new Set<number>();
  const nStores = ds.stores.length;
  const stOrders = new Int32Array(nStores);
  const stNightOrders = new Int32Array(nStores);
  const stDayOrders = new Int32Array(nStores);
  const stGmv = new Float64Array(nStores);
  const stRefund = new Float64Array(nStores);
  const stOnTime = new Int32Array(nStores);
  const stNightOnTime = new Int32Array(nStores);
  const stDelMinSum = new Float64Array(nStores);
  const stNightNetRev = new Float64Array(nStores);
  const stDayNetRev = new Float64Array(nStores);
  const stNightRider = new Float64Array(nStores);
  const stDayRider = new Float64Array(nStores);
  const stMinDay = new Int16Array(nStores);
  stMinDay.fill(32767);
  const stMaxDay = new Int16Array(nStores);
  stMaxDay.fill(-32768);
  const stActiveNightDays: Array<Set<number>> = Array.from(
    { length: nStores },
    () => new Set()
  );
  let ordersWithMissingStoreId = 0;

  // Experiment order accumulators (STRICTLY over assigned users in period + city scope,
  // independent of timeWindow/experimentGroup dropdown so Free vs Control comparison stays intact)
  const expAssignedGrpByCust = new Map<number, number>();
  const expAssignedCityByCust = new Map<number, number>();
  for (let i = 0; i < ds.expAssignedCustomerIds.length; i++) {
    const cKey = ds.expAssignedCustomerIds[i];
    expAssignedGrpByCust.set(cKey, ds.expAssignedGroups[i]);
    expAssignedCityByCust.set(cKey, ds.expAssignedCityIdx[i]);
  }
  const expNightOrdersByUser = new Map<number, number>();
  const expAnyOrderUsers = new Set<number>();
  const expUnassignedOrderCusts = new Set<number>();
  let expUnassignedNightOrders = 0;
  const expCityFreeNightOrders = new Int32Array(nCities);
  const expCityCtrlNightOrders = new Int32Array(nCities);
  const expCityFreeActiveUsers: Array<Set<number>> = Array.from(
    { length: nCities },
    () => new Set()
  );
  const expCityCtrlActiveUsers: Array<Set<number>> = Array.from(
    { length: nCities },
    () => new Set()
  );
  const expWkFreeNightOrders = new Int32Array(maxWeek + 1);
  const expWkCtrlNightOrders = new Int32Array(maxWeek + 1);
  const expWkFreeActiveUsers: Array<Set<number>> = Array.from(
    { length: maxWeek + 1 },
    () => new Set()
  );
  const expWkCtrlActiveUsers: Array<Set<number>> = Array.from(
    { length: maxWeek + 1 },
    () => new Set()
  );

  let expFreeNightOrders = 0;
  let expCtrlNightOrders = 0;
  let expFreeDayOrders = 0;
  let expCtrlDayOrders = 0;
  let expFreeNightGmv = 0;
  let expCtrlNightGmv = 0;
  let expFreeNightDisc = 0;
  let expCtrlNightDisc = 0;
  let expFreeNightRef = 0;
  let expCtrlNightRef = 0;
  let expFreeNightOnTime = 0;
  let expCtrlNightOnTime = 0;
  let expFreeNightFee = 0;
  let expCtrlNightFee = 0;
  let expFreeNightNetRev = 0;
  let expCtrlNightNetRev = 0;
  let expFreeNightRider = 0;
  let expCtrlNightRider = 0;

  const isFilteredTimeNight = filters.timeWindow === "night";
  const isFilteredTimeDay = filters.timeWindow === "day";
  const filterExpVal =
    filters.experimentGroup === "free_delivery"
      ? 1
      : filters.experimentGroup === "control"
        ? 2
        : filters.experimentGroup === "unassigned"
          ? 0
          : -1;

  // Precompute guarded post-launch store-night boundaries BEFORE order loop
  const nightStartDay = Math.max(activeDayMin, launchDayNum);
  const nightEndDay = activeDayMax;
  const storeLaunchDays = new Int32Array(nStores);
  for (let sIdx = 0; sIdx < nStores; sIdx++) {
    const rawStoreLaunch = parseDateOnlyWallMs(
      ds.stores[sIdx].nightLaunchDate || costConfig.launchDateIst
    );
    storeLaunchDays[sIdx] = Number.isFinite(rawStoreLaunch)
      ? Math.round((rawStoreLaunch - baseWallMs) / DAY_MS)
      : launchDayNum;
  }

  for (let i = 0; i < count; i++) {
    const dNum = ds.dayNum[i];
    const wNum = ds.weekNum[i];
    const cIdx = ds.cityIdx[i];
    const isNight = ds.isNight[i] === 1;
    const expG = ds.expGroup[i];

    // Weekly trend series ignores timeWindow & period filter? No, let weekly span full 16 weeks for context (respecting city & experiment filter!)
    const matchesCityAndExp =
      (filterCityIdx === -1 || cIdx === filterCityIdx) &&
      (filterExpVal === -1 || expG === filterExpVal);

    if (matchesCityAndExp && wNum <= maxWeek) {
      const _gmv = ds.gmv[i];
      const _disc = ds.discount[i];
      const _fee = ds.deliveryFee[i];
      const _ref = ds.refundGmv[i];
      const _rc = ds.riderCost[i];
      const _ot = ds.isOnTime[i];
      const _nr = gmRate * (_gmv - _disc) + _fee;

      wkOrders[wNum]++;
      wkGmv[wNum] += _gmv;
      wkRefund[wNum] += _ref;
      if (isNight) {
        wkNightOrders[wNum]++;
        wkNightOnTime[wNum] += _ot;
        wkNightNetRev[wNum] += _nr;
        wkNightRiderCost[wNum] += _rc;
        if (dNum >= launchDayNum) {
          wkNightDays[wNum].add(dNum);
          wkActiveStoreNights[wNum].add(ds.storeIdx[i] * 10000 + (dNum + 1000));
        }
      } else {
        wkDayOrders[wNum]++;
        wkDayOnTime[wNum] += _ot;
        wkDayNetRev[wNum] += _nr;
        wkDayRiderCost[wNum] += _rc;
      }

      // Weekly experiment trend respects city & period/assigned scope, independent of experimentGroup dropdown
      if (
        (filterCityIdx === -1 || cIdx === filterCityIdx) &&
        dNum >= launchDayNum &&
        isNight
      ) {
        const custForExpWk = ds.customerIntId[i];
        const assignedGrpWk = expAssignedGrpByCust.get(custForExpWk) || 0;
        if (assignedGrpWk === 1) {
          expWkFreeNightOrders[wNum]++;
          if (custForExpWk >= 0) expWkFreeActiveUsers[wNum].add(custForExpWk);
        } else if (assignedGrpWk === 2) {
          expWkCtrlNightOrders[wNum]++;
          if (custForExpWk >= 0) expWkCtrlActiveUsers[wNum].add(custForExpWk);
        }
      }
    }

    // Period & week range filter for experiment scorecard (independent of timeWindow/experimentGroup dropdown)
    if (dNum >= activeDayMin && dNum <= activeDayMax && (filterCityIdx === -1 || cIdx === filterCityIdx)) {
      const custExp = ds.customerIntId[i];
      const hasCustExp = custExp >= 0 && ds.intToCustomerId[custExp] !== "";
      const assignedGrp = hasCustExp ? expAssignedGrpByCust.get(custExp) || 0 : 0;
      if (hasCustExp) {
        if (assignedGrp === 1 || assignedGrp === 2) {
          expAnyOrderUsers.add(custExp);
        } else if (isNight) {
          expUnassignedOrderCusts.add(custExp);
        }
      }
      if (isNight) {
        const eGmv = ds.gmv[i];
        const eDisc = ds.discount[i];
        const eFee = ds.deliveryFee[i];
        const eRef = ds.refundGmv[i];
        const eRc = ds.riderCost[i];
        const eOt = ds.isOnTime[i];
        const eNr = gmRate * (eGmv - eDisc) + eFee;
        const assignedCityForExp = expAssignedCityByCust.get(custExp);
        const expCityBucket =
          assignedCityForExp !== undefined &&
          assignedCityForExp >= 0 &&
          assignedCityForExp < nCities
            ? assignedCityForExp
            : cIdx;
        if (assignedGrp === 1) {
          expFreeNightOrders++;
          expFreeNightGmv += eGmv;
          expFreeNightDisc += eDisc;
          expFreeNightRef += eRef;
          expFreeNightOnTime += eOt;
          expFreeNightFee += eFee;
          expFreeNightNetRev += eNr;
          expFreeNightRider += eRc;
          expCityFreeNightOrders[expCityBucket]++;
          expCityFreeActiveUsers[expCityBucket].add(custExp);
          expNightOrdersByUser.set(custExp, (expNightOrdersByUser.get(custExp) || 0) + 1);
        } else if (assignedGrp === 2) {
          expCtrlNightOrders++;
          expCtrlNightGmv += eGmv;
          expCtrlNightDisc += eDisc;
          expCtrlNightRef += eRef;
          expCtrlNightOnTime += eOt;
          expCtrlNightFee += eFee;
          expCtrlNightNetRev += eNr;
          expCtrlNightRider += eRc;
          expCityCtrlNightOrders[expCityBucket]++;
          expCityCtrlActiveUsers[expCityBucket].add(custExp);
          expNightOrdersByUser.set(custExp, (expNightOrdersByUser.get(custExp) || 0) + 1);
        } else {
          expUnassignedNightOrders++;
        }
      } else {
        if (assignedGrp === 1) expFreeDayOrders++;
        else if (assignedGrp === 2) expCtrlDayOrders++;
      }
    }

    // Period & week range filter for all other KPIs/charts
    if (dNum < activeDayMin || dNum > activeDayMax) continue;
    if (!matchesCityAndExp) continue;
    if (isFilteredTimeNight && !isNight) continue;
    if (isFilteredTimeDay && isNight) continue;

    const orderGmv = ds.gmv[i];
    const orderDisc = ds.discount[i];
    const orderFee = ds.deliveryFee[i];
    const orderRef = ds.refundGmv[i];
    const orderProm = ds.promisedMin[i];
    const orderDel = ds.deliveredMin[i];
    const orderRiderCost = ds.riderCost[i];
    const orderOnTime = ds.isOnTime[i];
    const netRev = gmRate * (orderGmv - orderDisc) + orderFee;
    const hr = ds.hourIst[i];
    const cust = ds.customerIntId[i];
    const sIdx = ds.storeIdx[i];
    const rId = ds.riderIntId[i];
    const pIdx = ds.promoIdx[i];

    totalOrders++;
    gmv += orderGmv;
    discount += orderDisc;
    deliveryFee += orderFee;
    refundGmv += orderRef;
    if (orderRef > 0) refundCount++;
    onTimeCount += orderOnTime;
    deliveredMinSum += orderDel;
    promisedMinSum += orderProm;

    const rCostSrc = ds.riderCostSource[i];
    if (rCostSrc === 1) ordersMatchedExplicitCost++;
    else if (rCostSrc === 2) ordersMatchedCityHourCost++;
    else if (rCostSrc === 3) ordersMatchedHourCost++;
    else ordersFallbackDefaultCost++;

    cityOrders[cIdx]++;
    cityGmv[cIdx] += orderGmv;
    cityRefundGmv[cIdx] += orderRef;
    cityOnTime[cIdx] += orderOnTime;

    hrOrders[hr]++;
    hrGmv[hr] += orderGmv;
    hrRefund[hr] += orderRef;
    hrOnTime[hr] += orderOnTime;
    hrDelMin[hr] += orderDel;
    hrPromMin[hr] += orderProm;
    hrNetRev[hr] += netRev;
    hrRiderCost[hr] += orderRiderCost;

    promoOrders[pIdx]++;
    promoGmv[pIdx] += orderGmv;
    promoDiscount[pIdx] += orderDisc;

    const bucketIdx =
      orderDel <= 10
        ? 0
        : orderDel <= 15
          ? 1
          : orderDel <= 20
            ? 2
            : orderDel <= 25
              ? 3
              : orderDel <= 30
                ? 4
                : orderDel <= 40
                  ? 5
                  : 6;

    if (rId >= 0) {
      riderOrderCnt.set(rId, (riderOrderCnt.get(rId) || 0) + 1);
      riderOnTimeCnt.set(rId, (riderOnTimeCnt.get(rId) || 0) + orderOnTime);
      riderDelMinSum.set(rId, (riderDelMinSum.get(rId) || 0) + orderDel);

      rdTotalOrders[rId]++;
      rdOnTime[rId] += orderOnTime;
      rdDelMinSum[rId] += orderDel;
      rdPromMinSum[rId] += orderProm;
      rdCostSum[rId] += orderRiderCost;
      if (orderRef > 0) rdRefundCnt[rId]++;
      if (dNum < rdMinDay[rId]) rdMinDay[rId] = dNum;
      if (dNum > rdMaxDay[rId]) rdMaxDay[rId] = dNum;
      rdLastCity[rId] = cIdx;
      if (isNight) {
        rdNightOrders[rId]++;
        rdNightOnTime[rId] += orderOnTime;
        rdNightDelMinSum[rId] += orderDel;
        rdNightCostSum[rId] += orderRiderCost;
      } else {
        rdDayOrders[rId]++;
        rdDayOnTime[rId] += orderOnTime;
        rdDayDelMinSum[rId] += orderDel;
        rdDayCostSum[rId] += orderRiderCost;
      }
    } else {
      ordersWithMissingRiderId++;
    }

    const cidStr = ds.intToCustomerId[cust];
    const hasValidCustId = Boolean(cidStr);
    if (!hasValidCustId) {
      ordersWithMissingCustomerId++;
    } else {
      custTotalOrders[cust]++;
      custGmv[cust] += orderGmv;
      custDiscount[cust] += orderDisc;
      custFee[cust] += orderFee;
      custRefund[cust] += orderRef;
      custOnTime[cust] += orderOnTime;
      if (dNum < custMinDay[cust]) custMinDay[cust] = dNum;
      if (dNum > custMaxDay[cust]) custMaxDay[cust] = dNum;
      custLastCity[cust] = cIdx;
      if (expG > 0) custExpGrp[cust] = expG;
    }

    const hasValidStoreId = Boolean(ds.stores[sIdx]?.storeId);
    if (!hasValidStoreId) {
      ordersWithMissingStoreId++;
    } else {
      stOrders[sIdx]++;
      stGmv[sIdx] += orderGmv;
      stRefund[sIdx] += orderRef;
      stOnTime[sIdx] += orderOnTime;
      stDelMinSum[sIdx] += orderDel;
      if (dNum < stMinDay[sIdx]) stMinDay[sIdx] = dNum;
      if (dNum > stMaxDay[sIdx]) stMaxDay[sIdx] = dNum;
      if (isNight) {
        stNightOrders[sIdx]++;
        stNightOnTime[sIdx] += orderOnTime;
        stNightNetRev[sIdx] += netRev;
        stNightRider[sIdx] += orderRiderCost;
        if (
          ds.stores[sIdx]?.nightEnabled &&
          dNum >= Math.max(nightStartDay, storeLaunchDays[sIdx]) &&
          dNum <= nightEndDay
        ) {
          stActiveNightDays[sIdx].add(dNum);
        }
      } else {
        stDayOrders[sIdx]++;
        stDayNetRev[sIdx] += netRev;
        stDayRider[sIdx] += orderRiderCost;
      }
    }

    const orderGrossMargin = gmRate * (orderGmv - orderDisc);
    if (isNight) {
      nightOrders++;
      nightGmv += orderGmv;
      nightDiscount += orderDisc;
      nightDeliveryFee += orderFee;
      nightGrossMarginRev += orderGrossMargin;
      nightRefundGmv += orderRef;
      nightOnTimeCount += orderOnTime;
      nightDeliveredMinSum += orderDel;
      nightNetRev += netRev;
      nightRiderCost += orderRiderCost;

      cityNightOrders[cIdx]++;
      cityNightGmv[cIdx] += orderGmv;
      cityNightDiscount[cIdx] += orderDisc;
      cityNightFee[cIdx] += orderFee;
      cityNightGrossMargin[cIdx] += orderGrossMargin;
      cityNightOnTime[cIdx] += orderOnTime;
      cityNightNetRev[cIdx] += netRev;
      cityNightRiderCost[cIdx] += orderRiderCost;
      if (hasValidCustId) {
        cityNightCustCounts[cIdx].set(
          cust,
          (cityNightCustCounts[cIdx].get(cust) || 0) + 1
        );
        custNightOrders[cust]++;
        nightCustOrders.set(cust, (nightCustOrders.get(cust) || 0) + 1);
      }

      delBucketNight[bucketIdx]++;
      promoNightOrders[pIdx]++;

      if (
        ds.stores[sIdx]?.nightEnabled &&
        dNum >= Math.max(nightStartDay, storeLaunchDays[sIdx]) &&
        dNum <= nightEndDay
      ) {
        const snKey = sIdx * 100000 + (dNum + 10000);
        activeStoreNightsAll.add(snKey);
        const storeCityIdx = ds.stores[sIdx].cityIdx;
        if (storeCityIdx >= 0 && storeCityIdx < nCities) {
          activeStoreNightsByCity[storeCityIdx].add(snKey);
        } else {
          activeStoreNightsByCity[cIdx].add(snKey);
        }
        storesWithNightOrdersSet.add(sIdx);
      }
    } else {
      dayOrders++;
      dayGmv += orderGmv;
      dayDiscount += orderDisc;
      dayDeliveryFee += orderFee;
      dayGrossMarginRev += orderGrossMargin;
      dayRefundGmv += orderRef;
      dayOnTimeCount += orderOnTime;
      dayDeliveredMinSum += orderDel;
      dayNetRev += netRev;
      dayRiderCost += orderRiderCost;

      cityDayOrders[cIdx]++;
      cityDayGmv[cIdx] += orderGmv;
      cityDayDiscount[cIdx] += orderDisc;
      cityDayFee[cIdx] += orderFee;
      cityDayGrossMargin[cIdx] += orderGrossMargin;
      cityDayOnTime[cIdx] += orderOnTime;
      cityDayNetRev[cIdx] += netRev;
      cityDayRiderCost[cIdx] += orderRiderCost;

      delBucketDay[bucketIdx]++;
      if (hasValidCustId) {
        custDayOrders[cust]++;
        dayCustOrders.set(cust, (dayCustOrders.get(cust) || 0) + 1);
      }
    }
  }

  // Night store fixed cost allocation (INCLUDING ZERO-ORDER STORE-NIGHTS!)
  // When viewing Day-only hours (timeWindow === "day"), do not subtract night store fixed cost.
  const includeNightFixedCost = !isFilteredTimeDay;
  const activeNightDaysCount =
    includeNightFixedCost && nightEndDay >= nightStartDay
      ? nightEndDay - nightStartDay + 1
      : 0;

  let totalStoreNights = 0;
  let totalNightEnabledStores = 0;
  const cityNightStores = new Int32Array(nCities);
  const cityStoreNights = new Int32Array(nCities);

  for (let sIdx = 0; sIdx < ds.stores.length; sIdx++) {
    const store = ds.stores[sIdx];
    if (!store.nightEnabled) continue;
    if (filterCityIdx !== -1 && store.cityIdx !== filterCityIdx) continue;
    const sStart = Math.max(nightStartDay, storeLaunchDays[sIdx]);
    const sNights =
      includeNightFixedCost && nightEndDay >= sStart ? nightEndDay - sStart + 1 : 0;
    totalNightEnabledStores++;
    totalStoreNights += sNights;
    if (store.cityIdx >= 0 && store.cityIdx < nCities) {
      cityNightStores[store.cityIdx]++;
      cityStoreNights[store.cityIdx] += sNights;
    }
  }

  const activeStoreNights = includeNightFixedCost ? activeStoreNightsAll.size : 0;
  const zeroOrderStoreNights = includeNightFixedCost
    ? Math.max(0, totalStoreNights - activeStoreNights)
    : 0;
  const nightStoreCost = totalStoreNights * nightStoreCostPerNight;

  const nightPackagingCost = nightOrders * pkgCost;
  const dayPackagingCost = dayOrders * pkgCost;
  const packagingCost = totalOrders * pkgCost;

  const nightCmTotal =
    nightNetRev - nightRiderCost - nightPackagingCost - nightStoreCost;
  const dayCmTotal = dayNetRev - dayRiderCost - dayPackagingCost;
  const contributionMarginTotal = nightCmTotal + dayCmTotal;

  // Customer repeat rates
  let nightRepeatCustomers = 0;
  const nightCohortBins = new Int32Array(5); // 1, 2, 3, 4-5, 6+
  for (const cnt of nightCustOrders.values()) {
    if (cnt >= 2) nightRepeatCustomers++;
    if (cnt === 1) nightCohortBins[0]++;
    else if (cnt === 2) nightCohortBins[1]++;
    else if (cnt === 3) nightCohortBins[2]++;
    else if (cnt <= 5) nightCohortBins[3]++;
    else nightCohortBins[4]++;
  }

  let dayRepeatCustomers = 0;
  const dayCohortBins = new Int32Array(5);
  for (const cnt of dayCustOrders.values()) {
    if (cnt >= 2) dayRepeatCustomers++;
    if (cnt === 1) dayCohortBins[0]++;
    else if (cnt === 2) dayCohortBins[1]++;
    else if (cnt === 3) dayCohortBins[2]++;
    else if (cnt <= 5) dayCohortBins[3]++;
    else dayCohortBins[4]++;
  }

  const kpis: KpiSummary = {
    totalOrders,
    deliveredAllWeeks: ds.count,
    nightOrders,
    dayOrders,
    gmv,
    nightGmv,
    dayGmv,
    discount,
    nightDiscount,
    dayDiscount,
    deliveryFee,
    nightDeliveryFee,
    dayDeliveryFee,
    grossMarginRevenue: nightGrossMarginRev + dayGrossMarginRev,
    nightGrossMarginRevenue: nightGrossMarginRev,
    dayGrossMarginRevenue: dayGrossMarginRev,
    refundGmv,
    nightRefundGmv,
    dayRefundGmv,
    refundCount,
    netGmv: gmv - refundGmv,
    nightOrderSharePct: totalOrders > 0 ? (nightOrders / totalOrders) * 100 : 0,
    aov: totalOrders > 0 ? gmv / totalOrders : 0,
    nightAov: nightOrders > 0 ? nightGmv / nightOrders : 0,
    dayAov: dayOrders > 0 ? dayGmv / dayOrders : 0,
    onTimePct: totalOrders > 0 ? (onTimeCount / totalOrders) * 100 : 0,
    nightOnTimePct: nightOrders > 0 ? (nightOnTimeCount / nightOrders) * 100 : 0,
    dayOnTimePct: dayOrders > 0 ? (dayOnTimeCount / dayOrders) * 100 : 0,
    avgDeliveredMin: totalOrders > 0 ? deliveredMinSum / totalOrders : 0,
    nightAvgDeliveredMin: nightOrders > 0 ? nightDeliveredMinSum / nightOrders : 0,
    dayAvgDeliveredMin: dayOrders > 0 ? dayDeliveredMinSum / dayOrders : 0,
    avgPromisedMin: totalOrders > 0 ? promisedMinSum / totalOrders : 0,
    netRevenue: nightNetRev + dayNetRev,
    nightNetRevenue: nightNetRev,
    dayNetRevenue: dayNetRev,
    riderCost: nightRiderCost + dayRiderCost,
    nightRiderCost,
    dayRiderCost,
    packagingCost,
    nightPackagingCost,
    dayPackagingCost,
    nightStoreCost,
    totalStoreNights,
    activeStoreNights,
    zeroOrderStoreNights,
    contributionMarginTotal,
    contributionMarginPerOrder:
      totalOrders > 0 ? contributionMarginTotal / totalOrders : 0,
    nightCmTotal,
    nightCmPerOrder: nightOrders > 0 ? nightCmTotal / nightOrders : 0,
    dayCmTotal,
    dayCmPerOrder: dayOrders > 0 ? dayCmTotal / dayOrders : 0,
    refundRatePct: gmv > 0 ? (refundGmv / gmv) * 100 : 0,
    nightRefundRatePct: nightGmv > 0 ? (nightRefundGmv / nightGmv) * 100 : 0,
    dayRefundRatePct: dayGmv > 0 ? (dayRefundGmv / dayGmv) * 100 : 0,
    nightCustomers: nightCustOrders.size,
    nightRepeatCustomers,
    nightRepeatRatePct:
      nightCustOrders.size > 0
        ? (nightRepeatCustomers / nightCustOrders.size) * 100
        : 0,
    dayCustomers: dayCustOrders.size,
    dayRepeatCustomers,
    dayRepeatRatePct:
      dayCustOrders.size > 0 ? (dayRepeatCustomers / dayCustOrders.size) * 100 : 0,
  };

  // Full stores.csv integration & store-level performance computation
  const sStats = ds.storeFileStats;
  const cityTotalStores = new Int32Array(nCities);
  const cityMatchedStores = new Int32Array(nCities);
  const allStoreRows: StorePerformanceRow[] = [];
  let totalStoresInScope = 0;
  let nightEnabledStoresInScope = 0;
  let matchedStoresWithOrders = 0;
  let matchedStoreOrdersCount = 0;
  let unmatchedStoresNoOrders = 0;
  let unmatchedStoresAllWeeks = 0;
  let unmatchedOrderStoreIds = 0;
  let unmatchedStoreOrdersCount = 0;
  let nightOrdersFromNightStores = 0;

  for (let sIdx = 0; sIdx < nStores; sIdx++) {
    const store = ds.stores[sIdx];
    if (!store.storeId) continue;

    if (store.inStoresCsv && !ds.allWeeksActiveStoreIds.has(store.storeId)) {
      unmatchedStoresAllWeeks++;
    }

    const inCityScope = filterCityIdx === -1 || store.cityIdx === filterCityIdx;
    const ord = stOrders[sIdx];
    if (!inCityScope && ord === 0) continue;

    if (store.cityIdx >= 0 && store.cityIdx < nCities) {
      cityTotalStores[store.cityIdx]++;
      if (ord > 0) cityMatchedStores[store.cityIdx]++;
    }

    totalStoresInScope++;
    if (store.nightEnabled) {
      nightEnabledStoresInScope++;
      nightOrdersFromNightStores += stNightOrders[sIdx];
    }

    if (sStats.hasStoresFile) {
      if (store.inStoresCsv && ord > 0) {
        matchedStoresWithOrders++;
        matchedStoreOrdersCount += ord;
      } else if (store.inStoresCsv && ord === 0) {
        unmatchedStoresNoOrders++;
      } else if (!store.inStoresCsv && ord > 0) {
        unmatchedOrderStoreIds++;
        unmatchedStoreOrdersCount += ord;
      }
    } else if (ord > 0) {
      matchedStoresWithOrders++;
    }

    const sStart = Math.max(nightStartDay, storeLaunchDays[sIdx]);
    const sNights =
      includeNightFixedCost && store.nightEnabled && nightEndDay >= sStart
        ? nightEndDay - sStart + 1
        : 0;
    const activeNights = includeNightFixedCost ? stActiveNightDays[sIdx].size : 0;
    const zeroNights = Math.max(0, sNights - activeNights);
    const sNightStoreCost = sNights * nightStoreCostPerNight;

    const nOrd = stNightOrders[sIdx];
    const dOrd = stDayOrders[sIdx];
    const sGmv = stGmv[sIdx];
    const sRef = stRefund[sIdx];
    const sNightCmTotal =
      stNightNetRev[sIdx] - stNightRider[sIdx] - nOrd * pkgCost - sNightStoreCost;
    const sDayCmTotal = stDayNetRev[sIdx] - stDayRider[sIdx] - dOrd * pkgCost;

    const matchStatus: StorePerformanceRow["matchStatus"] = !sStats.hasStoresFile
      ? "No stores.csv"
      : store.inStoresCsv
        ? ord > 0
          ? "Matched"
          : "No orders in window"
        : "Missing in stores.csv";

    allStoreRows.push({
      storeId: store.storeId,
      storeName: store.storeName,
      city: store.city,
      nightEnabled: store.nightEnabled,
      nightLaunchDate: store.nightLaunchDate,
      inStoresCsv: store.inStoresCsv,
      matchStatus,
      totalOrders: ord,
      nightOrders: nOrd,
      dayOrders: dOrd,
      nightSharePct: ord > 0 ? (nOrd / ord) * 100 : 0,
      gmv: sGmv,
      refundGmv: sRef,
      netGmv: sGmv - sRef,
      aov: ord > 0 ? sGmv / ord : 0,
      onTimePct: ord > 0 ? (stOnTime[sIdx] / ord) * 100 : 0,
      nightOnTimePct: nOrd > 0 ? (stNightOnTime[sIdx] / nOrd) * 100 : 0,
      avgDeliveredMin: ord > 0 ? stDelMinSum[sIdx] / ord : 0,
      refundRatePct: sGmv > 0 ? (sRef / sGmv) * 100 : 0,
      storeNights: sNights,
      activeStoreNights: activeNights,
      zeroOrderStoreNights: zeroNights,
      ordersPerStoreNight: sNights > 0 ? nOrd / sNights : 0,
      nightStoreCost: sNightStoreCost,
      nightCmTotal: sNightCmTotal,
      nightCmPerOrder: nOrd > 0 ? sNightCmTotal / nOrd : 0,
      dayCmPerOrder: dOrd > 0 ? sDayCmTotal / dOrd : 0,
      hasOrdersAllWeeks: ds.allWeeksActiveStoreIds.has(store.storeId),
      firstOrderDateIst:
        stMinDay[sIdx] < 32767
          ? formatIstDateFromWallMs(baseWallMs + stMinDay[sIdx] * DAY_MS)
          : "",
      lastOrderDateIst:
        stMaxDay[sIdx] > -32768
          ? formatIstDateFromWallMs(baseWallMs + stMaxDay[sIdx] * DAY_MS)
          : "",
    });
  }

  allStoreRows.sort((a, b) => b.netGmv - a.netGmv || b.totalOrders - a.totalOrders);
  const activeStoreRows = allStoreRows.filter((s) => s.totalOrders > 0);
  const topStores = activeStoreRows.slice(0, 10);
  const lowStores = [...activeStoreRows]
    .sort((a, b) => a.totalOrders - b.totalOrders || a.netGmv - b.netGmv)
    .slice(0, 10);
  const unmatchedInFile = allStoreRows.filter(
    (s) => s.inStoresCsv && s.totalOrders === 0
  );
  const unmatchedInOrders = sStats.hasStoresFile
    ? allStoreRows.filter((s) => !s.inStoresCsv && s.totalOrders > 0)
    : [];

  const validStoreIdOrders = Math.max(0, totalOrders - ordersWithMissingStoreId);
  const eligibleStoresInFile = allStoreRows.filter((s) => s.inStoresCsv).length;
  const storeAnalytics: StoreAnalyticsData = {
    audit: {
      hasStoresFile: sStats.hasStoresFile,
      storesFileName: sStats.storesFileName,
      hasNightEnabledColumn: sStats.hasNightEnabledColumn,
      hasStoreNameColumn: sStats.hasStoreNameColumn,
      hasLaunchDateColumn: sStats.hasLaunchDateColumn,
      rawStoreRows: sStats.rawStoreRows,
      duplicateStoreIdsRemoved: sStats.duplicateStoreIdsRemoved,
      missingStoreIdRows: sStats.missingStoreIdRows,
      totalStoresInFile: sStats.hasStoresFile
        ? ds.stores.filter((s) => s.inStoresCsv).length
        : 0,
      totalStoresInScope,
      nightEnabledStoresInScope,
      dayOnlyStoresInScope: Math.max(
        0,
        totalStoresInScope - nightEnabledStoresInScope
      ),
      matchedStoresWithOrders,
      unmatchedStoresNoOrders,
      unmatchedStoresAllWeeks,
      unmatchedOrderStoreIds,
      unmatchedOrdersCount: unmatchedStoreOrdersCount,
      ordersWithMissingStoreId,
      matchRateOrdersPct:
        sStats.hasStoresFile && validStoreIdOrders > 0
          ? (matchedStoreOrdersCount / validStoreIdOrders) * 100
          : 0,
      matchRateStoresPct:
        sStats.hasStoresFile && eligibleStoresInFile > 0
          ? (matchedStoresWithOrders / eligibleStoresInFile) * 100
          : 0,
      avgOrdersPerStore:
        totalStoresInScope > 0 ? totalOrders / totalStoresInScope : 0,
      avgOrdersPerActiveStore:
        activeStoreRows.length > 0 ? totalOrders / activeStoreRows.length : 0,
      avgNightOrdersPerNightStore:
        nightEnabledStoresInScope > 0
          ? nightOrdersFromNightStores / nightEnabledStoresInScope
          : 0,
    },
    stores: allStoreRows.slice(0, 1000),
    topStores,
    lowStores,
    unmatchedInFile: unmatchedInFile.slice(0, 250),
    unmatchedInOrders: unmatchedInOrders.slice(0, 250),
  };

  // City performance rows sorted by Net GMV desc
  const cityRows: CityMetricRow[] = [];
  for (let cIdx = 0; cIdx < nCities; cIdx++) {
    const ord = cityOrders[cIdx];
    const nOrd = cityNightOrders[cIdx];
    const dOrd = cityDayOrders[cIdx];
    if (ord === 0 && cityNightStores[cIdx] === 0 && cityTotalStores[cIdx] === 0) continue;

    const cGmv = cityGmv[cIdx];
    const cRef = cityRefundGmv[cIdx];
    const sn = cityStoreNights[cIdx];
    const asn = activeStoreNightsByCity[cIdx].size;
    const zsn = Math.max(0, sn - asn);
    const nStoreCost = sn * nightStoreCostPerNight;
    const nPkg = nOrd * pkgCost;
    const dPkg = dOrd * pkgCost;
    const nCmTotal =
      cityNightNetRev[cIdx] - cityNightRiderCost[cIdx] - nPkg - nStoreCost;
    const dCmTotal = cityDayNetRev[cIdx] - cityDayRiderCost[cIdx] - dPkg;

    let nCustRepeat = 0;
    for (const cnt of cityNightCustCounts[cIdx].values()) {
      if (cnt >= 2) nCustRepeat++;
    }
    const nCustTotal = cityNightCustCounts[cIdx].size;
    const cTotalStores = cityTotalStores[cIdx];
    const cNightStores = cityNightStores[cIdx];

    const cNightNetRev = cityNightNetRev[cIdx];
    const cDayNetRev = cityDayNetRev[cIdx];
    const cNetRev = cNightNetRev + cDayNetRev;
    const cNightRider = cityNightRiderCost[cIdx];
    const cDayRider = cityDayRiderCost[cIdx];
    const cRider = cNightRider + cDayRider;
    const cPkg = nPkg + dPkg;
    const cNightTotalCosts = cNightRider + nPkg + nStoreCost;
    const cDayTotalCosts = cDayRider + dPkg;
    const cTotalCosts = cNightTotalCosts + cDayTotalCosts;
    const cTotalCm = nCmTotal + dCmTotal;

    cityRows.push({
      city: ds.cities[cIdx],
      rank: 0,
      orders: ord,
      nightOrders: nOrd,
      dayOrders: dOrd,
      nightSharePct: ord > 0 ? (nOrd / ord) * 100 : 0,
      gmv: cGmv,
      refundGmv: cRef,
      netGmv: cGmv - cRef,
      nightGmv: cityNightGmv[cIdx],
      dayGmv: cityDayGmv[cIdx],
      aov: ord > 0 ? cGmv / ord : 0,
      nightAov: nOrd > 0 ? cityNightGmv[cIdx] / nOrd : 0,
      dayAov: dOrd > 0 ? cityDayGmv[cIdx] / dOrd : 0,
      onTimePct: ord > 0 ? (cityOnTime[cIdx] / ord) * 100 : 0,
      nightOnTimePct: nOrd > 0 ? (cityNightOnTime[cIdx] / nOrd) * 100 : 0,
      dayOnTimePct: dOrd > 0 ? (cityDayOnTime[cIdx] / dOrd) * 100 : 0,
      refundRatePct: cGmv > 0 ? (cRef / cGmv) * 100 : 0,
      nightStores: cNightStores,
      totalStores: cTotalStores,
      matchedStores: cityMatchedStores[cIdx],
      ordersPerStore: cTotalStores > 0 ? ord / cTotalStores : 0,
      nightOrdersPerStore: cNightStores > 0 ? nOrd / cNightStores : 0,
      storeNights: sn,
      activeStoreNights: asn,
      zeroOrderStoreNights: zsn,
      discount: cityNightDiscount[cIdx] + cityDayDiscount[cIdx],
      nightDiscount: cityNightDiscount[cIdx],
      dayDiscount: cityDayDiscount[cIdx],
      deliveryFee: cityNightFee[cIdx] + cityDayFee[cIdx],
      nightDeliveryFee: cityNightFee[cIdx],
      dayDeliveryFee: cityDayFee[cIdx],
      grossMargin: cityNightGrossMargin[cIdx] + cityDayGrossMargin[cIdx],
      nightGrossMargin: cityNightGrossMargin[cIdx],
      dayGrossMargin: cityDayGrossMargin[cIdx],
      netRevenue: cNetRev,
      nightStoreCost: nStoreCost,
      nightNetRevenue: cNightNetRev,
      dayNetRevenue: cDayNetRev,
      riderCost: cRider,
      nightRiderCost: cNightRider,
      dayRiderCost: cDayRider,
      packagingCost: cPkg,
      nightPackagingCost: nPkg,
      dayPackagingCost: dPkg,
      totalCosts: cTotalCosts,
      nightTotalCosts: cNightTotalCosts,
      dayTotalCosts: cDayTotalCosts,
      totalCm: cTotalCm,
      cmPerOrder: ord > 0 ? cTotalCm / ord : 0,
      nightCmTotal: nCmTotal,
      nightCmPerOrder: nOrd > 0 ? nCmTotal / nOrd : 0,
      dayCmTotal: dCmTotal,
      dayCmPerOrder: dOrd > 0 ? dCmTotal / dOrd : 0,
      cmMarginPct: cNetRev > 0 ? (cTotalCm / cNetRev) * 100 : 0,
      nightCmMarginPct: cNightNetRev > 0 ? (nCmTotal / cNightNetRev) * 100 : 0,
      dayCmMarginPct: cDayNetRev > 0 ? (dCmTotal / cDayNetRev) * 100 : 0,
      nightRepeatRatePct: nCustTotal > 0 ? (nCustRepeat / nCustTotal) * 100 : 0,
    });
  }
  cityRows.sort((a, b) => b.netGmv - a.netGmv);
  cityRows.forEach((c, idx) => {
    c.rank = idx + 1;
  });

  // Weekly series (includes fleet-wide zero-order calendar store-nights post-launch)
  const weekly = ds.availableWeeks.map((w) => {
    const ord = wkOrders[w];
    const nOrd = wkNightOrders[w];
    const dOrd = wkDayOrders[w];
    const wStartDay = (w - 1) * 7;
    const wEndDay = Math.min(maxDayNum, wStartDay + 6);
    const wStartMs = baseWallMs + wStartDay * DAY_MS;
    const isPost = wStartDay + 6 >= launchDayNum;
    let wkStoreNights = 0;
    if (isPost && includeNightFixedCost) {
      const wkPostStart = Math.max(launchDayNum, wStartDay);
      if (wEndDay >= wkPostStart) {
        for (let sIdx = 0; sIdx < ds.stores.length; sIdx++) {
          const store = ds.stores[sIdx];
          if (!store.nightEnabled) continue;
          if (filterCityIdx !== -1 && store.cityIdx !== filterCityIdx) continue;
          const sStart = Math.max(wkPostStart, storeLaunchDays[sIdx]);
          if (wEndDay >= sStart) wkStoreNights += wEndDay - sStart + 1;
        }
      }
    }
    const wkFixedCost = wkStoreNights * nightStoreCostPerNight;
    const nCm =
      wkNightNetRev[w] - wkNightRiderCost[w] - nOrd * pkgCost - wkFixedCost;
    const dCm = wkDayNetRev[w] - wkDayRiderCost[w] - dOrd * pkgCost;

    return {
      week: w,
      label: `W${w}`,
      startDate: formatIstDateFromWallMs(wStartMs),
      isPostLaunch: isPost,
      orders: ord,
      nightOrders: nOrd,
      dayOrders: dOrd,
      nightSharePct: ord > 0 ? (nOrd / ord) * 100 : 0,
      gmv: wkGmv[w],
      netGmv: wkGmv[w] - wkRefund[w],
      refundGmv: wkRefund[w],
      nightOnTimePct: nOrd > 0 ? (wkNightOnTime[w] / nOrd) * 100 : 0,
      dayOnTimePct: dOrd > 0 ? (wkDayOnTime[w] / dOrd) * 100 : 0,
      nightCmPerOrder: nOrd > 0 ? nCm / nOrd : 0,
      dayCmPerOrder: dOrd > 0 ? dCm / dOrd : 0,
    };
  });

  // Hourly table-rate lookup (median/average if city-specific rows exist for that hour)
  const tableRateSumsByHour = new Float64Array(24);
  const tableRateCountsByHour = new Int32Array(24);
  const tableGlobalRateByHour = new Map<number, number>();
  const coveredHoursSet = new Set<number>();
  for (const r of ds.riderCostTable) {
    coveredHoursSet.add(r.hour);
    if (!r.city) {
      tableGlobalRateByHour.set(r.hour, r.cost);
    } else {
      tableRateSumsByHour[r.hour] += r.cost;
      tableRateCountsByHour[r.hour]++;
    }
  }
  const missingHours: number[] = [];
  for (let h = 0; h < 24; h++) {
    if (!coveredHoursSet.has(h)) missingHours.push(h);
  }

  // Hourly series (0..23 IST)
  const hourly: HourlySeriesRow[] = [];
  for (let h = 0; h < 24; h++) {
    const ord = hrOrders[h];
    const isNight = h >= costConfig.nightStartHour && h < costConfig.nightEndHour;
    const fixedPerHr =
      isNight && activeNightDaysCount > 0
        ? (nightStoreCost / 4)
        : 0;
    const hrPkg = ord * pkgCost;
    const cm = hrNetRev[h] - hrRiderCost[h] - hrPkg - fixedPerHr;
    const tableRate = tableGlobalRateByHour.has(h)
      ? tableGlobalRateByHour.get(h)!
      : tableRateCountsByHour[h] > 0
        ? tableRateSumsByHour[h] / tableRateCountsByHour[h]
        : null;
    hourly.push({
      hour: h,
      label: `${String(h).padStart(2, "0")}:00`,
      isNight,
      orders: ord,
      gmv: hrGmv[h],
      onTimePct: ord > 0 ? (hrOnTime[h] / ord) * 100 : 0,
      avgDeliveredMin: ord > 0 ? hrDelMin[h] / ord : 0,
      avgPromisedMin: ord > 0 ? hrPromMin[h] / ord : 0,
      riderCostPerOrder: ord > 0 ? hrRiderCost[h] / ord : 0,
      riderCostTotal: hrRiderCost[h],
      tableRatePerOrder: tableRate,
      netRevenue: hrNetRev[h],
      packagingCost: hrPkg,
      fixedStoreCost: fixedPerHr,
      cmTotal: cm,
      refundRatePct: hrGmv[h] > 0 ? (hrRefund[h] / hrGmv[h]) * 100 : 0,
      cmPerOrder: ord > 0 ? cm / ord : 0,
    });
  }

  const riderCostAudit: RiderCostAudit = {
    hasCostRiderFile: ds.riderCostFileStats.hasCostRiderFile,
    fileName: ds.riderCostFileStats.fileName,
    hasCityColumn: ds.riderCostFileStats.hasCityColumn,
    rawRows: ds.riderCostFileStats.rawRows,
    duplicateRowsRemoved: ds.riderCostFileStats.duplicateRowsRemoved,
    invalidRows: ds.riderCostFileStats.invalidRows,
    uniqueRates: ds.riderCostTable.length,
    hoursCovered: coveredHoursSet.size,
    missingHours,
    ordersMatchedExplicit: ordersMatchedExplicitCost,
    ordersMatchedCityHour: ordersMatchedCityHourCost,
    ordersMatchedHour: ordersMatchedHourCost,
    ordersFallbackDefault: ordersFallbackDefaultCost,
  };

  // Delivery time buckets
  const bucketLabels = ["≤10m", "10–15m", "15–20m", "20–25m", "25–30m", "30–40m", "40m+"];
  const deliveryBuckets: DeliveryBucketRow[] = bucketLabels.map((bucket, idx) => ({
    bucket,
    nightOrders: delBucketNight[idx],
    dayOrders: delBucketDay[idx],
    nightSharePct: nightOrders > 0 ? (delBucketNight[idx] / nightOrders) * 100 : 0,
    daySharePct: dayOrders > 0 ? (delBucketDay[idx] / dayOrders) * 100 : 0,
  }));

  // Customer order frequency cohorts
  const cohortLabels = ["1 Order", "2 Orders", "3 Orders", "4–5 Orders", "6+ Orders"];
  const customerCohorts: CustomerCohortRow[] = cohortLabels.map((bucket, idx) => ({
    bucket,
    nightCustomers: nightCohortBins[idx],
    dayCustomers: dayCohortBins[idx],
    nightSharePct:
      nightCustOrders.size > 0
        ? (nightCohortBins[idx] / nightCustOrders.size) * 100
        : 0,
    daySharePct:
      dayCustOrders.size > 0
        ? (dayCohortBins[idx] / dayCustOrders.size) * 100
        : 0,
  }));

  // Rider performance tiers
  const riderTierBuckets = [
    { bucket: "≥95% On-Time", count: 0, orders: 0, ot: 0, del: 0 },
    { bucket: "85–95% On-Time", count: 0, orders: 0, ot: 0, del: 0 },
    { bucket: "70–85% On-Time", count: 0, orders: 0, ot: 0, del: 0 },
    { bucket: "<70% On-Time", count: 0, orders: 0, ot: 0, del: 0 },
  ];
  for (const [rId, ord] of riderOrderCnt.entries()) {
    const ot = riderOnTimeCnt.get(rId) || 0;
    const del = riderDelMinSum.get(rId) || 0;
    const pct = ord > 0 ? (ot / ord) * 100 : 0;
    const t =
      pct >= 95
        ? riderTierBuckets[0]
        : pct >= 85
          ? riderTierBuckets[1]
          : pct >= 70
            ? riderTierBuckets[2]
            : riderTierBuckets[3];
    t.count++;
    t.orders += ord;
    t.ot += ot;
    t.del += del;
  }
  const riderTiers: RiderTierRow[] = riderTierBuckets.map((t) => ({
    bucket: t.bucket,
    count: t.count,
    orders: t.orders,
    onTimePct: t.orders > 0 ? (t.ot / t.orders) * 100 : 0,
    avgDeliveredMin: t.orders > 0 ? t.del / t.orders : 0,
  }));

  // Full riders.csv integration & rider-level delivery performance
  const rStats = ds.riderFileStats;
  const rMetaMap = ds.ridersMetaMap;
  const activeRiderIdsSet = new Set<string>();
  const riderDistBuckets = [
    { bucket: "1–5 Ord", riders: 0, orders: 0 },
    { bucket: "6–20 Ord", riders: 0, orders: 0 },
    { bucket: "21–50 Ord", riders: 0, orders: 0 },
    { bucket: "51–100 Ord", riders: 0, orders: 0 },
    { bucket: "100+ Ord", riders: 0, orders: 0 },
  ];
  let matchedRidersWithOrders = 0;
  let matchedRiderOrdersCount = 0;
  let unmatchedOrderRiderIds = 0;
  let unmatchedRiderOrdersCount = 0;
  let nightActiveRiders = 0;
  let dayActiveRiders = 0;
  const allActiveRiderRows: RiderPerformanceRow[] = [];

  for (let rId = 0; rId < nRiders; rId++) {
    const ord = rdTotalOrders[rId];
    if (ord === 0) continue;
    const ridStr = ds.intToRiderId[rId];
    if (!ridStr) continue;

    activeRiderIdsSet.add(ridStr);
    const nOrd = rdNightOrders[rId];
    const dOrd = rdDayOrders[rId];
    if (nOrd > 0) nightActiveRiders++;
    if (dOrd > 0) dayActiveRiders++;

    const db =
      ord <= 5
        ? riderDistBuckets[0]
        : ord <= 20
          ? riderDistBuckets[1]
          : ord <= 50
            ? riderDistBuckets[2]
            : ord <= 100
              ? riderDistBuckets[3]
              : riderDistBuckets[4];
    db.riders++;
    db.orders += ord;

    const meta = rStats.hasRidersFile ? rMetaMap.get(ridStr) : undefined;
    if (rStats.hasRidersFile) {
      if (meta) {
        matchedRidersWithOrders++;
        matchedRiderOrdersCount += ord;
      } else {
        unmatchedOrderRiderIds++;
        unmatchedRiderOrdersCount += ord;
      }
    } else {
      matchedRidersWithOrders++;
    }

    const cityName =
      meta?.city ||
      (rdLastCity[rId] >= 0 ? ds.cities[rdLastCity[rId]] : "Unknown");

    allActiveRiderRows.push({
      riderId: ridStr,
      riderName: meta?.riderName || "",
      city: cityName,
      vehicleType: meta?.vehicleType || "",
      shift: meta?.shift || "",
      status: meta?.status || "",
      matchStatus: !rStats.hasRidersFile
        ? "No riders.csv"
        : meta
          ? "Matched"
          : "Missing in riders.csv",
      totalOrders: ord,
      nightOrders: nOrd,
      dayOrders: dOrd,
      nightSharePct: ord > 0 ? (nOrd / ord) * 100 : 0,
      avgDeliveredMin: ord > 0 ? rdDelMinSum[rId] / ord : 0,
      nightAvgDeliveredMin: nOrd > 0 ? rdNightDelMinSum[rId] / nOrd : 0,
      dayAvgDeliveredMin: dOrd > 0 ? rdDayDelMinSum[rId] / dOrd : 0,
      avgPromisedMin: ord > 0 ? rdPromMinSum[rId] / ord : 0,
      onTimePct: ord > 0 ? (rdOnTime[rId] / ord) * 100 : 0,
      nightOnTimePct: nOrd > 0 ? (rdNightOnTime[rId] / nOrd) * 100 : 0,
      dayOnTimePct: dOrd > 0 ? (rdDayOnTime[rId] / dOrd) * 100 : 0,
      totalRiderCost: rdCostSum[rId],
      avgCostPerOrder: ord > 0 ? rdCostSum[rId] / ord : 0,
      refundOrders: rdRefundCnt[rId],
      refundRatePct: ord > 0 ? (rdRefundCnt[rId] / ord) * 100 : 0,
      firstOrderDateIst:
        rdMinDay[rId] < 32767
          ? formatIstDateFromWallMs(baseWallMs + rdMinDay[rId] * DAY_MS)
          : "",
      lastOrderDateIst:
        rdMaxDay[rId] > -32768
          ? formatIstDateFromWallMs(baseWallMs + rdMaxDay[rId] * DAY_MS)
          : "",
    });
  }

  let eligibleRidersInFile = 0;
  let unmatchedRidersNoOrders = 0;
  let unmatchedRidersAllWeeks = 0;
  const sampleUnmatchedRidersInFile: RiderMatchAudit["sampleUnmatchedInFile"] = [];

  if (rStats.hasRidersFile) {
    for (const [rid, meta] of rMetaMap.entries()) {
      const hasAnyAllWeeks = ds.allWeeksActiveRiderIds.has(rid);
      if (!hasAnyAllWeeks) unmatchedRidersAllWeeks++;

      const cityMatchesFilter =
        filterCityIdx === -1 || meta.city === filters.city;
      const isActive = activeRiderIdsSet.has(rid);
      if (cityMatchesFilter || isActive) {
        eligibleRidersInFile++;
        if (!isActive) {
          unmatchedRidersNoOrders++;
          if (sampleUnmatchedRidersInFile.length < 150) {
            sampleUnmatchedRidersInFile.push({
              riderId: rid,
              riderName: meta.riderName,
              city: meta.city,
              vehicleType: meta.vehicleType,
              shift: meta.shift,
              status: meta.status,
              joinedDate: meta.joinedDate,
              hasOrdersAllWeeks: hasAnyAllWeeks,
            });
          }
        }
      }
    }
  }

  // Sort active riders by totalOrders desc (and onTimePct desc tiebreak)
  allActiveRiderRows.sort(
    (a, b) =>
      b.totalOrders - a.totalOrders ||
      b.onTimePct - a.onTimePct ||
      a.avgDeliveredMin - b.avgDeliveredMin
  );

  // Top riders: prefer riders with meaningful volume (>=5 orders if available), ranked by On-Time %, then volume, then speed
  const highVolRiders = allActiveRiderRows.filter((r) => r.totalOrders >= 5);
  const topRidersPool =
    highVolRiders.length >= 5 ? highVolRiders : allActiveRiderRows;
  const topRiders = [...topRidersPool]
    .sort(
      (a, b) =>
        b.onTimePct - a.onTimePct ||
        b.totalOrders - a.totalOrders ||
        a.avgDeliveredMin - b.avgDeliveredMin
    )
    .slice(0, 10);

  const sampleUnmatchedRidersInOrders: RiderMatchAudit["sampleUnmatchedInOrders"] =
    rStats.hasRidersFile
      ? allActiveRiderRows
          .filter((r) => r.matchStatus === "Missing in riders.csv")
          .slice(0, 150)
          .map((r) => ({
            riderId: r.riderId,
            city: r.city,
            totalOrders: r.totalOrders,
            nightOrders: r.nightOrders,
            dayOrders: r.dayOrders,
            avgDeliveredMin: r.avgDeliveredMin,
            onTimePct: r.onTimePct,
            firstOrderDateIst: r.firstOrderDateIst,
            lastOrderDateIst: r.lastOrderDateIst,
          }))
      : [];

  const validRiderOrders = Math.max(0, totalOrders - ordersWithMissingRiderId);
  const totalActiveRiders = allActiveRiderRows.length;
  const riderAnalytics: RiderAnalyticsData = {
    audit: {
      hasRidersFile: rStats.hasRidersFile,
      ridersFileName: rStats.ridersFileName,
      hasRiderNameColumn: rStats.hasRiderNameColumn,
      hasVehicleColumn: rStats.hasVehicleColumn,
      hasShiftColumn: rStats.hasShiftColumn,
      hasCityColumn: rStats.hasCityColumn,
      rawRiderRows: rStats.rawRiderRows,
      duplicateRiderIdsRemoved: rStats.duplicateRiderIdsRemoved,
      missingRiderIdRows: rStats.missingRiderIdRows,
      totalUniqueRidersInFile: rMetaMap.size,
      totalActiveRidersInWindow: totalActiveRiders,
      matchedRidersWithOrders,
      unmatchedRidersNoOrders,
      unmatchedRidersAllWeeks,
      unmatchedOrderRiderIds,
      unmatchedOrdersCount: unmatchedRiderOrdersCount,
      ordersWithMissingRiderId,
      matchRateOrdersPct:
        rStats.hasRidersFile && validRiderOrders > 0
          ? (matchedRiderOrdersCount / validRiderOrders) * 100
          : 0,
      matchRateRidersPct:
        rStats.hasRidersFile && eligibleRidersInFile > 0
          ? (matchedRidersWithOrders / eligibleRidersInFile) * 100
          : 0,
      avgOrdersPerActiveRider:
        totalActiveRiders > 0 ? validRiderOrders / totalActiveRiders : 0,
      avgOrdersPerTotalRider:
        rStats.hasRidersFile && eligibleRidersInFile > 0
          ? validRiderOrders / eligibleRidersInFile
          : totalActiveRiders > 0
            ? validRiderOrders / totalActiveRiders
            : 0,
      nightActiveRiders,
      dayActiveRiders,
      avgDeliveryMinOverall: kpis.avgDeliveredMin,
      avgDeliveryMinNight: kpis.nightAvgDeliveredMin,
      avgDeliveryMinDay: kpis.dayAvgDeliveredMin,
      sampleUnmatchedInFile: sampleUnmatchedRidersInFile,
      sampleUnmatchedInOrders: sampleUnmatchedRidersInOrders,
    },
    topRiders,
    riders: allActiveRiderRows.slice(0, 400),
    totalSummaryRowsAvailable: allActiveRiderRows.length,
    nightVsDayRiders: [
      {
        window: "Night (00:00–04:00 IST)",
        activeRiders: nightActiveRiders,
        orders: nightOrders,
        avgOrdersPerRider:
          nightActiveRiders > 0 ? nightOrders / nightActiveRiders : 0,
        avgDeliveredMin: kpis.nightAvgDeliveredMin,
        onTimePct: kpis.nightOnTimePct,
        avgCostPerOrder: nightOrders > 0 ? nightRiderCost / nightOrders : 0,
        refundRatePct: kpis.nightRefundRatePct,
      },
      {
        window: "Day (04:00–24:00 IST)",
        activeRiders: dayActiveRiders,
        orders: dayOrders,
        avgOrdersPerRider:
          dayActiveRiders > 0 ? dayOrders / dayActiveRiders : 0,
        avgDeliveredMin: kpis.dayAvgDeliveredMin,
        onTimePct: kpis.dayOnTimePct,
        avgCostPerOrder: dayOrders > 0 ? dayRiderCost / dayOrders : 0,
        refundRatePct: kpis.dayRefundRatePct,
      },
    ],
    riderOrderDistribution: riderDistBuckets,
  };

  // Promo breakdown
  const promoList = [];
  for (let p = 0; p < nPromos; p++) {
    if (promoOrders[p] === 0) continue;
    promoList.push({
      promoCode: ds.promos[p],
      orders: promoOrders[p],
      nightOrders: promoNightOrders[p],
      gmv: promoGmv[p],
      discount: promoDiscount[p],
      discountRatePct: promoGmv[p] > 0 ? (promoDiscount[p] / promoGmv[p]) * 100 : 0,
    });
  }
  promoList.sort((a, b) => b.orders - a.orders);

  // Experiment Metrics (Q12) — exact variance & significance over ALL assigned users
  let freeAssigned = 0;
  let ctrlAssigned = 0;
  let freeActive = 0;
  let ctrlActive = 0;
  let freeAnyOrder = 0;
  let ctrlAnyOrder = 0;
  let freeRepeat = 0;
  let ctrlRepeat = 0;
  let freeSumSq = 0;
  let ctrlSumSq = 0;
  const freeCityUsers = new Int32Array(nCities);
  const ctrlCityUsers = new Int32Array(nCities);

  for (let i = 0; i < ds.expAssignedCustomerIds.length; i++) {
    const cid = ds.expAssignedCustomerIds[i];
    const grp = ds.expAssignedGroups[i];
    const cIdx = ds.expAssignedCityIdx[i];

    if (cIdx >= 0 && cIdx < nCities) {
      if (grp === 1) freeCityUsers[cIdx]++;
      else if (grp === 2) ctrlCityUsers[cIdx]++;
    }

    if (filterCityIdx !== -1 && cIdx !== filterCityIdx) continue;

    const uOrders = expNightOrdersByUser.get(cid) || 0;
    const hasAnyOrder = expAnyOrderUsers.has(cid);
    if (grp === 1) {
      freeAssigned++;
      if (uOrders >= 1) freeActive++;
      if (hasAnyOrder) freeAnyOrder++;
      if (uOrders >= 2) freeRepeat++;
      freeSumSq += uOrders * uOrders;
    } else if (grp === 2) {
      ctrlAssigned++;
      if (uOrders >= 1) ctrlActive++;
      if (hasAnyOrder) ctrlAnyOrder++;
      if (uOrders >= 2) ctrlRepeat++;
      ctrlSumSq += uOrders * uOrders;
    }
  }

  const freeRate = freeAssigned > 0 ? expFreeNightOrders / freeAssigned : 0;
  const ctrlRate = ctrlAssigned > 0 ? expCtrlNightOrders / ctrlAssigned : 0;
  const liftPct = ctrlRate > 0 ? ((freeRate - ctrlRate) / ctrlRate) * 100 : 0;

  const freeConv = freeAssigned > 0 ? (freeActive / freeAssigned) * 100 : 0;
  const ctrlConv = ctrlAssigned > 0 ? (ctrlActive / ctrlAssigned) * 100 : 0;
  const convLift = ctrlConv > 0 ? ((freeConv - ctrlConv) / ctrlConv) * 100 : 0;
  const conversionDiffPp = freeConv - ctrlConv;

  // Two-proportion pooled z-test on night conversion rate
  const totalAssignedInScope = freeAssigned + ctrlAssigned;
  const pooledP =
    totalAssignedInScope > 0 ? (freeActive + ctrlActive) / totalAssignedInScope : 0;
  const convSe =
    freeAssigned > 0 && ctrlAssigned > 0
      ? Math.sqrt(pooledP * (1 - pooledP) * (1 / freeAssigned + 1 / ctrlAssigned))
      : 0;
  const conversionZScore =
    convSe > 0 ? ((freeConv - ctrlConv) / 100) / convSe : 0;
  const conversionPValueApprox =
    convSe > 0 ? 2 * (1 - normalCdf(Math.abs(conversionZScore))) : 1;

  // Frequency among converting night buyers
  const freeActiveOrdersPerUser =
    freeActive > 0 ? expFreeNightOrders / freeActive : 0;
  const ctrlActiveOrdersPerUser =
    ctrlActive > 0 ? expCtrlNightOrders / ctrlActive : 0;
  const ordersPerActiveUserLiftPct =
    ctrlActiveOrdersPerUser > 0
      ? ((freeActiveOrdersPerUser - ctrlActiveOrdersPerUser) /
          ctrlActiveOrdersPerUser) *
        100
      : 0;

  // Sample Ratio Mismatch (SRM) check vs 50/50 split
  const expectedHalf = totalAssignedInScope / 2;
  const srmChiSquare =
    expectedHalf > 0
      ? Math.pow(freeAssigned - expectedHalf, 2) / expectedHalf +
        Math.pow(ctrlAssigned - expectedHalf, 2) / expectedHalf
      : 0;
  const srmObservedFreePct =
    totalAssignedInScope > 0 ? (freeAssigned / totalAssignedInScope) * 100 : 0;
  const srmWarning = totalAssignedInScope >= 100 && srmChiSquare > 6.635;

  // Welch's t / z-test on orders per assigned user
  const freeVar =
    freeAssigned > 1
      ? Math.max(0, (freeSumSq - freeAssigned * freeRate * freeRate) / (freeAssigned - 1))
      : 0;
  const ctrlVar =
    ctrlAssigned > 1
      ? Math.max(0, (ctrlSumSq - ctrlAssigned * ctrlRate * ctrlRate) / (ctrlAssigned - 1))
      : 0;
  const se = Math.sqrt(
    (freeAssigned > 0 ? freeVar / freeAssigned : 0) +
      (ctrlAssigned > 0 ? ctrlVar / ctrlAssigned : 0)
  );
  const zScore = se > 0 ? (freeRate - ctrlRate) / se : 0;
  const pValueApprox = se > 0 ? 2 * (1 - normalCdf(Math.abs(zScore))) : 1;

  const freeMetrics: ExperimentGroupMetrics = {
    group: "free_delivery",
    label: "Free Delivery (Treatment)",
    assignedUsers: freeAssigned,
    activeNightUsers: freeActive,
    assignedWithAnyOrders: freeAnyOrder,
    zeroNightOrderUsers: Math.max(0, freeAssigned - freeActive),
    zeroAnyOrderUsers: Math.max(0, freeAssigned - freeAnyOrder),
    nightOrders: expFreeNightOrders,
    dayOrders: expFreeDayOrders,
    nightOrdersPerAssignedUser: freeRate,
    nightOrdersPerActiveUser: freeActiveOrdersPerUser,
    conversionRatePct: freeConv,
    nightGmv: expFreeNightGmv,
    nightDiscountTotal: expFreeNightDisc,
    nightRefundGmv: expFreeNightRef,
    nightRefundRatePct:
      expFreeNightGmv > 0 ? (expFreeNightRef / expFreeNightGmv) * 100 : 0,
    nightAov: expFreeNightOrders > 0 ? expFreeNightGmv / expFreeNightOrders : 0,
    nightOnTimePct:
      expFreeNightOrders > 0 ? (expFreeNightOnTime / expFreeNightOrders) * 100 : 0,
    nightDeliveryFeeTotal: expFreeNightFee,
    nightCmTotal:
      expFreeNightNetRev - expFreeNightRider - expFreeNightOrders * pkgCost,
    nightCmPerOrder:
      expFreeNightOrders > 0
        ? (expFreeNightNetRev - expFreeNightRider - expFreeNightOrders * pkgCost) /
          expFreeNightOrders
        : 0,
    nightRepeatRatePct: freeActive > 0 ? (freeRepeat / freeActive) * 100 : 0,
  };

  const ctrlMetrics: ExperimentGroupMetrics = {
    group: "control",
    label: "Control Group",
    assignedUsers: ctrlAssigned,
    activeNightUsers: ctrlActive,
    assignedWithAnyOrders: ctrlAnyOrder,
    zeroNightOrderUsers: Math.max(0, ctrlAssigned - ctrlActive),
    zeroAnyOrderUsers: Math.max(0, ctrlAssigned - ctrlAnyOrder),
    nightOrders: expCtrlNightOrders,
    dayOrders: expCtrlDayOrders,
    nightOrdersPerAssignedUser: ctrlRate,
    nightOrdersPerActiveUser: ctrlActiveOrdersPerUser,
    conversionRatePct: ctrlConv,
    nightGmv: expCtrlNightGmv,
    nightDiscountTotal: expCtrlNightDisc,
    nightRefundGmv: expCtrlNightRef,
    nightRefundRatePct:
      expCtrlNightGmv > 0 ? (expCtrlNightRef / expCtrlNightGmv) * 100 : 0,
    nightAov: expCtrlNightOrders > 0 ? expCtrlNightGmv / expCtrlNightOrders : 0,
    nightOnTimePct:
      expCtrlNightOrders > 0 ? (expCtrlNightOnTime / expCtrlNightOrders) * 100 : 0,
    nightDeliveryFeeTotal: expCtrlNightFee,
    nightCmTotal:
      expCtrlNightNetRev - expCtrlNightRider - expCtrlNightOrders * pkgCost,
    nightCmPerOrder:
      expCtrlNightOrders > 0
        ? (expCtrlNightNetRev - expCtrlNightRider - expCtrlNightOrders * pkgCost) /
          expCtrlNightOrders
        : 0,
    nightRepeatRatePct: ctrlActive > 0 ? (ctrlRepeat / ctrlActive) * 100 : 0,
  };

  const weeklyExperiment = ds.availableWeeks
    .filter((w) => (w - 1) * 7 + 6 >= launchDayNum)
    .map((w) => {
      const fOrders = expWkFreeNightOrders[w];
      const cOrders = expWkCtrlNightOrders[w];
      const fRate = freeAssigned > 0 ? fOrders / freeAssigned : 0;
      const cRate = ctrlAssigned > 0 ? cOrders / ctrlAssigned : 0;
      const fConvWk =
        freeAssigned > 0 ? (expWkFreeActiveUsers[w].size / freeAssigned) * 100 : 0;
      const cConvWk =
        ctrlAssigned > 0 ? (expWkCtrlActiveUsers[w].size / ctrlAssigned) * 100 : 0;
      return {
        week: w,
        label: `W${w}`,
        freeOrders: fOrders,
        controlOrders: cOrders,
        freeDeliveryOrdersPerUser: fRate,
        controlOrdersPerUser: cRate,
        freeConvPct: fConvWk,
        controlConvPct: cConvWk,
        liftPct: cRate > 0 ? ((fRate - cRate) / cRate) * 100 : 0,
      };
    });

  const cityExperiment = [];
  for (let c = 0; c < nCities; c++) {
    const fU = freeCityUsers[c];
    const cU = ctrlCityUsers[c];
    if (fU === 0 && cU === 0) continue;
    const fR = fU > 0 ? expCityFreeNightOrders[c] / fU : 0;
    const cR = cU > 0 ? expCityCtrlNightOrders[c] / cU : 0;
    const fAct = expCityFreeActiveUsers[c].size;
    const cAct = expCityCtrlActiveUsers[c].size;
    const fConvC = fU > 0 ? (fAct / fU) * 100 : 0;
    const cConvC = cU > 0 ? (cAct / cU) * 100 : 0;
    cityExperiment.push({
      city: ds.cities[c],
      freeDeliveryOrders: expCityFreeNightOrders[c],
      controlOrders: expCityCtrlNightOrders[c],
      freeDeliveryUsers: fU,
      controlUsers: cU,
      freeActiveNightUsers: fAct,
      controlActiveNightUsers: cAct,
      freeRate: fR,
      controlRate: cR,
      freeConvPct: fConvC,
      controlConvPct: cConvC,
      convLiftPct: cConvC > 0 ? ((fConvC - cConvC) / cConvC) * 100 : 0,
      liftPct: cR > 0 ? ((fR - cR) / cR) * 100 : 0,
    });
  }
  cityExperiment.sort((a, b) => b.liftPct - a.liftPct);

  const expAudit: ExperimentAudit = {
    hasExperimentFile: ds.expFileStats.hasExperimentFile,
    experimentFileName: ds.expFileStats.experimentFileName,
    rawExperimentRows: ds.expFileStats.rawExperimentRows,
    duplicateAssignmentRowsRemoved: ds.expFileStats.duplicateAssignmentRowsRemoved,
    conflictingGroupIds: ds.expFileStats.conflictingGroupIds,
    invalidGroupRows: ds.expFileStats.invalidGroupRows,
    missingCustomerIdRows: ds.expFileStats.missingCustomerIdRows,
    totalUniqueAssignedUsers: totalAssignedInScope,
    assignedWithNightOrders: freeActive + ctrlActive,
    assignedWithAnyOrders: freeAnyOrder + ctrlAnyOrder,
    assignedWithNoOrders: Math.max(0, totalAssignedInScope - (freeAnyOrder + ctrlAnyOrder)),
    unassignedOrderCustomers: expUnassignedOrderCusts.size,
    unassignedNightOrders: expUnassignedNightOrders,
    rawLabelBreakdown: ds.expFileStats.rawLabelBreakdown,
    srmObservedFreePct,
    srmChiSquare,
    srmWarning,
  };

  const experiment: ExperimentSummary = {
    hasExperimentData: ds.hasExperimentData,
    audit: expAudit,
    freeDelivery: freeMetrics,
    control: ctrlMetrics,
    liftPct,
    conversionLiftPct: convLift,
    conversionDiffPp,
    conversionZScore,
    conversionPValueApprox,
    conversionStatisticallySignificant:
      conversionPValueApprox < 0.05 && freeAssigned > 0 && ctrlAssigned > 0,
    ordersPerActiveUserLiftPct,
    zScore,
    pValueApprox,
    statisticallySignificant: pValueApprox < 0.05 && freeAssigned > 0 && ctrlAssigned > 0,
    incrementalOrdersPerUser: freeRate - ctrlRate,
    weeklyExperiment,
    cityExperiment,
  };

  const questions = buildAll12Questions({
    cleaning: ds.cleaning,
    kpis,
    cities: cityRows,
    experiment,
    costConfig,
  });

  // Full customers.csv integration & matching audit (strictly deduplicated, zero fabrication)
  const cStats = ds.customerFileStats;
  const custMetaMap = ds.customersMetaMap;
  const overallCohortBins = new Int32Array(5); // 1, 2, 3, 4-5, 6+
  let totalActiveCustomers = 0;
  let uniqueOneTimeCustomers = 0;
  let repeatCustomers = 0;
  let matchedCustomersWithOrders = 0;
  let matchedOrdersCount = 0;
  let unmatchedOrderCustomerIds = 0;
  let unmatchedOrdersCount = 0;
  const activeCustomerIdsSet = new Set<string>();
  const activeCustIndices: number[] = [];
  const unmatchedOrderCustIndices: number[] = [];

  const segmentMap = new Map<
    string,
    {
      customersInFile: number;
      activeCustomers: number;
      repeatCustomers: number;
      nightCustomers: number;
      nightRepeatCustomers: number;
      orders: number;
      nightOrders: number;
      gmv: number;
      netGmv: number;
    }
  >();
  const signupCohortMap = new Map<
    string,
    {
      customersInFile: number;
      activeCustomers: number;
      repeatCustomers: number;
      nightOrders: number;
      netGmv: number;
    }
  >();

  const extractYearMonth = (rawDate: string): string => {
    if (!rawDate) return "";
    const iso = rawDate.match(/^(\d{4})[-/](\d{1,2})/);
    if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}`;
    const dmy = rawDate.match(/^\d{1,2}[-/](\d{1,2})[-/](\d{4})/);
    if (dmy) return `${dmy[2]}-${dmy[1].padStart(2, "0")}`;
    const dt = new Date(rawDate);
    if (!Number.isNaN(dt.getTime())) {
      return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
    }
    return "";
  };

  for (let c = 0; c < nCusts; c++) {
    const ord = custTotalOrders[c];
    if (ord === 0) continue;
    const cid = ds.intToCustomerId[c];
    if (!cid) continue;

    totalActiveCustomers++;
    activeCustomerIdsSet.add(cid);
    activeCustIndices.push(c);

    if (ord === 1) {
      uniqueOneTimeCustomers++;
      overallCohortBins[0]++;
    } else {
      repeatCustomers++;
      if (ord === 2) overallCohortBins[1]++;
      else if (ord === 3) overallCohortBins[2]++;
      else if (ord <= 5) overallCohortBins[3]++;
      else overallCohortBins[4]++;
    }

    const meta = cStats.hasCustomersFile ? custMetaMap.get(cid) : undefined;
    if (cStats.hasCustomersFile) {
      if (meta) {
        matchedCustomersWithOrders++;
        matchedOrdersCount += ord;
      } else {
        unmatchedOrderCustomerIds++;
        unmatchedOrdersCount += ord;
        unmatchedOrderCustIndices.push(c);
      }
    }

    if (cStats.hasSegmentColumn && meta) {
      const seg = meta.segment || "Unspecified";
      let entry = segmentMap.get(seg);
      if (!entry) {
        entry = {
          customersInFile: 0,
          activeCustomers: 0,
          repeatCustomers: 0,
          nightCustomers: 0,
          nightRepeatCustomers: 0,
          orders: 0,
          nightOrders: 0,
          gmv: 0,
          netGmv: 0,
        };
        segmentMap.set(seg, entry);
      }
      entry.activeCustomers++;
      if (ord >= 2) entry.repeatCustomers++;
      if (custNightOrders[c] > 0) {
        entry.nightCustomers++;
        if (custNightOrders[c] >= 2) entry.nightRepeatCustomers++;
      }
      entry.orders += ord;
      entry.nightOrders += custNightOrders[c];
      entry.gmv += custGmv[c];
      entry.netGmv += custGmv[c] - custRefund[c];
    }

    if (cStats.hasSignupDateColumn && meta) {
      const ym = extractYearMonth(meta.signupDate);
      if (ym) {
        let entry = signupCohortMap.get(ym);
        if (!entry) {
          entry = {
            customersInFile: 0,
            activeCustomers: 0,
            repeatCustomers: 0,
            nightOrders: 0,
            netGmv: 0,
          };
          signupCohortMap.set(ym, entry);
        }
        entry.activeCustomers++;
        if (ord >= 2) entry.repeatCustomers++;
        entry.nightOrders += custNightOrders[c];
        entry.netGmv += custGmv[c] - custRefund[c];
      }
    }
  }

  let nonTestCustomersInFile = 0;
  let eligibleCustomersInFileForFilter = 0;
  let unmatchedCustomersNoOrders = 0;
  let unmatchedCustomersAllWeeks = 0;
  const sampleUnmatchedInFile: CustomerMatchAudit["sampleUnmatchedInFile"] = [];

  if (cStats.hasCustomersFile) {
    for (const [cid, meta] of custMetaMap.entries()) {
      if (meta.isTest) continue;
      nonTestCustomersInFile++;

      if (!ds.allWeeksActiveCustomerIds.has(cid)) {
        unmatchedCustomersAllWeeks++;
      }

      const cityMatchesFilter =
        filterCityIdx === -1 || meta.city === filters.city;
      const isActiveInWindow = activeCustomerIdsSet.has(cid);
      if (cityMatchesFilter || isActiveInWindow) {
        eligibleCustomersInFileForFilter++;
        if (!isActiveInWindow) {
          unmatchedCustomersNoOrders++;
          if (sampleUnmatchedInFile.length < 150) {
            sampleUnmatchedInFile.push({
              customerId: cid,
              city: meta.city,
              segment: meta.segment,
              signupDate: meta.signupDate,
              isTest: meta.isTest,
            });
          }
        }
      }

      if (cStats.hasSegmentColumn && cityMatchesFilter) {
        const seg = meta.segment || "Unspecified";
        let entry = segmentMap.get(seg);
        if (!entry) {
          entry = {
            customersInFile: 0,
            activeCustomers: 0,
            repeatCustomers: 0,
            nightCustomers: 0,
            nightRepeatCustomers: 0,
            orders: 0,
            nightOrders: 0,
            gmv: 0,
            netGmv: 0,
          };
          segmentMap.set(seg, entry);
        }
        entry.customersInFile++;
      }

      if (cStats.hasSignupDateColumn && cityMatchesFilter) {
        const ym = extractYearMonth(meta.signupDate);
        if (ym) {
          let entry = signupCohortMap.get(ym);
          if (!entry) {
            entry = {
              customersInFile: 0,
              activeCustomers: 0,
              repeatCustomers: 0,
              nightOrders: 0,
              netGmv: 0,
            };
            signupCohortMap.set(ym, entry);
          }
          entry.customersInFile++;
        }
      }
    }
  }

  // Sort active customers by net GMV desc and keep top 300 summary rows
  activeCustIndices.sort(
    (a, b) =>
      custGmv[b] - custRefund[b] - (custGmv[a] - custRefund[a]) ||
      custTotalOrders[b] - custTotalOrders[a]
  );

  const mapExpLabel = (grp: number): CustomerOrderSummaryRow["experimentGroup"] =>
    grp === 1 ? "Free Delivery" : grp === 2 ? "Control" : "Unassigned";

  const topCustomers: CustomerOrderSummaryRow[] = activeCustIndices
    .slice(0, 300)
    .map((c) => {
      const cid = ds.intToCustomerId[c];
      const meta = cStats.hasCustomersFile ? custMetaMap.get(cid) : undefined;
      const tot = custTotalOrders[c];
      const night = custNightOrders[c];
      const day = custDayOrders[c];
      const cGmv = custGmv[c];
      const cRef = custRefund[c];
      const netGmvVal = cGmv - cRef;
      const cityName =
        meta?.city ||
        (custLastCity[c] >= 0 ? ds.cities[custLastCity[c]] : "Unknown");
      return {
        customerId: cid,
        city: cityName,
        segment: meta?.segment || "",
        signupDate: meta?.signupDate || "",
        matchStatus: !cStats.hasCustomersFile
          ? "No customers.csv"
          : meta
            ? "Matched"
            : "Missing in customers.csv",
        experimentGroup: mapExpLabel(custExpGrp[c]),
        totalOrders: tot,
        nightOrders: night,
        dayOrders: day,
        nightSharePct: tot > 0 ? (night / tot) * 100 : 0,
        gmv: cGmv,
        discount: custDiscount[c],
        deliveryFee: custFee[c],
        refundGmv: cRef,
        netGmv: netGmvVal,
        aov: tot > 0 ? cGmv / tot : 0,
        onTimePct: tot > 0 ? (custOnTime[c] / tot) * 100 : 0,
        isRepeat: tot >= 2,
        isNightRepeat: night >= 2,
        firstOrderDateIst:
          custMinDay[c] < 32767
            ? formatIstDateFromWallMs(baseWallMs + custMinDay[c] * DAY_MS)
            : "",
        lastOrderDateIst:
          custMaxDay[c] > -32768
            ? formatIstDateFromWallMs(baseWallMs + custMaxDay[c] * DAY_MS)
            : "",
      };
    });

  // Sort unmatched order customers by net GMV desc and keep top 150
  unmatchedOrderCustIndices.sort(
    (a, b) =>
      custGmv[b] - custRefund[b] - (custGmv[a] - custRefund[a]) ||
      custTotalOrders[b] - custTotalOrders[a]
  );
  const sampleUnmatchedInOrders: CustomerMatchAudit["sampleUnmatchedInOrders"] =
    unmatchedOrderCustIndices.slice(0, 150).map((c) => {
      const cGmv = custGmv[c];
      const cRef = custRefund[c];
      return {
        customerId: ds.intToCustomerId[c],
        city: custLastCity[c] >= 0 ? ds.cities[custLastCity[c]] : "Unknown",
        totalOrders: custTotalOrders[c],
        nightOrders: custNightOrders[c],
        dayOrders: custDayOrders[c],
        gmv: cGmv,
        netGmv: cGmv - cRef,
        firstOrderDateIst:
          custMinDay[c] < 32767
            ? formatIstDateFromWallMs(baseWallMs + custMinDay[c] * DAY_MS)
            : "",
        lastOrderDateIst:
          custMaxDay[c] > -32768
            ? formatIstDateFromWallMs(baseWallMs + custMaxDay[c] * DAY_MS)
            : "",
      };
    });

  const segments: CustomerSegmentRow[] = cStats.hasSegmentColumn
    ? Array.from(segmentMap.entries())
        .map(([segment, s]) => ({
          segment,
          customersInFile: s.customersInFile,
          activeCustomers: s.activeCustomers,
          repeatCustomers: s.repeatCustomers,
          repeatRatePct:
            s.activeCustomers > 0
              ? (s.repeatCustomers / s.activeCustomers) * 100
              : 0,
          nightCustomers: s.nightCustomers,
          nightRepeatRatePct:
            s.nightCustomers > 0
              ? (s.nightRepeatCustomers / s.nightCustomers) * 100
              : 0,
          orders: s.orders,
          nightOrders: s.nightOrders,
          netGmv: s.netGmv,
          aov: s.orders > 0 ? s.gmv / s.orders : 0,
        }))
        .sort((a, b) => b.netGmv - a.netGmv)
    : [];

  const signupCohorts: CustomerSignupCohortRow[] = cStats.hasSignupDateColumn
    ? Array.from(signupCohortMap.entries())
        .map(([month, s]) => ({
          month,
          customersInFile: s.customersInFile,
          activeCustomers: s.activeCustomers,
          repeatCustomers: s.repeatCustomers,
          repeatRatePct:
            s.activeCustomers > 0
              ? (s.repeatCustomers / s.activeCustomers) * 100
              : 0,
          nightOrders: s.nightOrders,
          netGmv: s.netGmv,
        }))
        .sort((a, b) => a.month.localeCompare(b.month))
        .slice(-24)
    : [];

  const validIdOrders = Math.max(0, totalOrders - ordersWithMissingCustomerId);
  const customerAnalytics: CustomerAnalyticsData = {
    audit: {
      hasCustomersFile: cStats.hasCustomersFile,
      customersFileName: cStats.customersFileName,
      hasCityColumn: cStats.hasCityColumn,
      hasSegmentColumn: cStats.hasSegmentColumn,
      hasSignupDateColumn: cStats.hasSignupDateColumn,
      hasIsTestColumn: cStats.hasIsTestColumn,
      rawCustomerRows: cStats.rawCustomerRows,
      duplicateCustomerIdsRemoved: cStats.duplicateCustomerIdsRemoved,
      missingCustomerIdRows: cStats.missingCustomerIdRows,
      testCustomersInFile: cStats.testCustomersInFile,
      totalUniqueCustomersInFile: custMetaMap.size,
      nonTestCustomersInFile,
      matchedCustomersWithOrders,
      unmatchedCustomersNoOrders,
      unmatchedCustomersAllWeeks,
      unmatchedOrderCustomerIds,
      unmatchedOrdersCount,
      ordersWithMissingCustomerId,
      matchRateOrdersPct:
        cStats.hasCustomersFile && validIdOrders > 0
          ? (matchedOrdersCount / validIdOrders) * 100
          : 0,
      matchRateCustomersPct:
        cStats.hasCustomersFile && eligibleCustomersInFileForFilter > 0
          ? (matchedCustomersWithOrders / eligibleCustomersInFileForFilter) * 100
          : 0,
      totalActiveCustomers,
      uniqueOneTimeCustomers,
      repeatCustomers,
      repeatRatePct:
        totalActiveCustomers > 0
          ? (repeatCustomers / totalActiveCustomers) * 100
          : 0,
      nightActiveCustomers: nightCustOrders.size,
      nightUniqueOneTimeCustomers: Math.max(
        0,
        nightCustOrders.size - nightRepeatCustomers
      ),
      nightRepeatCustomers,
      nightRepeatRatePct: kpis.nightRepeatRatePct,
      dayActiveCustomers: dayCustOrders.size,
      dayUniqueOneTimeCustomers: Math.max(
        0,
        dayCustOrders.size - dayRepeatCustomers
      ),
      dayRepeatCustomers,
      dayRepeatRatePct: kpis.dayRepeatRatePct,
      sampleUnmatchedInFile,
      sampleUnmatchedInOrders,
    },
    topCustomers,
    totalSummaryRowsAvailable: activeCustIndices.length,
    segments,
    signupCohorts,
    overallCohorts: cohortLabels.map((bucket, idx) => ({
      bucket,
      customers: overallCohortBins[idx],
      sharePct:
        totalActiveCustomers > 0
          ? (overallCohortBins[idx] / totalActiveCustomers) * 100
          : 0,
    })),
  };

  return {
    isReady: true,
    generatedAt: new Date().toISOString(),
    appliedFilters: filters,
    costConfig,
    riderCostsByHour: ds.riderCostTable,
    riderCostAudit,
    cleaning: ds.cleaning,
    availableCities: [...ds.cities].sort(),
    availableWeeks: ds.availableWeeks,
    kpis,
    cities: cityRows,
    weekly,
    hourly,
    deliveryBuckets,
    customerCohorts,
    customerAnalytics,
    storeAnalytics,
    riderAnalytics,
    experiment,
    riderTiers,
    promoBreakdown: promoList.slice(0, 12),
    questions,
    files: ds.files,
    questionsMarkdown: ds.questionsMarkdown,
    readmeMarkdown: ds.readmeMarkdown,
    storeNightBreakdown: {
      storesWithZeroNightOrders: Math.max(
        0,
        totalNightEnabledStores - storesWithNightOrdersSet.size
      ),
      storesWithNightOrders: storesWithNightOrdersSet.size,
      totalNightEnabledStores,
      avgOrdersPerStoreNight:
        totalStoreNights > 0 ? nightOrders / totalStoreNights : 0,
      fixedCostPerNightOrder:
        nightOrders > 0 ? nightStoreCost / nightOrders : 0,
      zeroOrderStoreNightCost: zeroOrderStoreNights * nightStoreCostPerNight,
    },
  };
}

async function processUploadedFiles(files: File[], initialFilters: FilterState) {
  postProgress("Extracting archive & inspecting files", 5);

  const extractedEntries: Array<{
    name: string;
    size: number;
    blob: Blob;
    role: UploadedFileMeta["role"];
    ext: "csv" | "json" | "md" | "other";
  }> = [];

  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".zip")) {
      postProgress(`Extracting ${file.name}`, 10, "Decompressing ZIP entries...");
      const zip = await JSZip.loadAsync(file);
      const entries = Object.values(zip.files).filter(
        (f) => !f.dir && !f.name.startsWith("__MACOSX") && !f.name.split("/").pop()?.startsWith(".")
      );
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const baseName = entry.name.split("/").pop() || entry.name;
        const extLower = baseName.toLowerCase();
        const ext: "csv" | "json" | "md" | "other" = extLower.endsWith(".csv")
          ? "csv"
          : extLower.endsWith(".json")
            ? "json"
            : extLower.endsWith(".md")
              ? "md"
              : "other";
        if (ext === "other") continue;
        postProgress(
          `Extracting ${file.name}`,
          10 + Math.round((i / Math.max(1, entries.length)) * 18),
          baseName
        );
        const blob = await entry.async("blob");
        extractedEntries.push({
          name: baseName,
          size: blob.size,
          blob,
          role: detectFileRole(baseName),
          ext,
        });
      }
    } else {
      const ext: "csv" | "json" | "md" | "other" = lower.endsWith(".csv")
        ? "csv"
        : lower.endsWith(".json")
          ? "json"
          : lower.endsWith(".md")
            ? "md"
            : "other";
      extractedEntries.push({
        name: file.name,
        size: file.size,
        blob: file,
        role: detectFileRole(file.name),
        ext,
      });
    }
  }

  if (extractedEntries.length === 0) {
    throw new Error("No CSV, JSON, or MD files found in the upload.");
  }

  const ordersEntry = extractedEntries.find((e) => e.role === "orders" && e.ext === "csv");
  if (!ordersEntry) {
    throw new Error(
      "Could not find orders.csv inside the uploaded files. Include orders.csv in your ZIP or selection."
    );
  }

  const fileMetas: UploadedFileMeta[] = [];
  const warnings: string[] = [];
  let costConfig: CostSheetConfig = { ...DEFAULT_COST_SHEET };
  let riderCostTable: RiderCostRow[] = [];
  let riderCostFileStats: RiderCostFileStats = { ...EMPTY_RIDER_COST_FILE_STATS };
  let questionsMarkdown = "";
  let readmeMarkdown = "";

  const storesMap = new Map<string, StoreMetaRecord>();
  let storeFileStats: StoreFileStats = { ...EMPTY_STORE_FILE_STATS };
  const customersCityMap = new Map<string, string>();
  const customersMetaMap = new Map<string, CustomerMetaRecord>();
  let customerFileStats: CustomerFileStats = { ...EMPTY_CUSTOMER_FILE_STATS };
  const testCustomers = new Set<string>();
  const ridersMetaMap = new Map<string, RiderMetaRecord>();
  let riderFileStats: RiderFileStats = { ...EMPTY_RIDER_FILE_STATS };
  const expMap = new Map<string, number>();
  let expFileStats: ExperimentFileStats = { ...EMPTY_EXPERIMENT_FILE_STATS };
  let ridersCount = 0;

  let storeMappings: Record<string, string | null> = {};
  let customerMappings: Record<string, string | null> = {};
  let expMappings: Record<string, string | null> = {};
  let costRiderMappings: Record<string, string | null> = {};

  postProgress("Parsing dimension & configuration files", 32);

  // Process non-orders files first
  for (const entry of extractedEntries) {
    if (entry.role === "orders") continue;

    if (entry.ext === "md") {
      const text = await entry.blob.text();
      if (entry.role === "questions") questionsMarkdown = text;
      else if (entry.role === "readme") readmeMarkdown = text;
      fileMetas.push({
        name: entry.name,
        size: entry.size,
        type: "md",
        role: entry.role,
        previewText: text.slice(0, 600),
      });
      continue;
    }

    if (entry.ext === "json") {
      const text = await entry.blob.text();
      try {
        const jsonObj = JSON.parse(text) as Record<string, unknown>;
        if (entry.role === "cost_sheet") {
          costConfig = parseCostSheetJson(jsonObj, entry.name);
        }
        fileMetas.push({
          name: entry.name,
          size: entry.size,
          type: "json",
          role: entry.role,
          previewText: JSON.stringify(jsonObj, null, 2).slice(0, 600),
        });
      } catch {
        warnings.push(`Could not parse JSON file ${entry.name}`);
      }
      continue;
    }

    if (entry.ext === "csv") {
      const text = await entry.blob.text();
      const { headers, rows } = await parseCsvText(text);
      fileMetas.push({
        name: entry.name,
        size: entry.size,
        type: "csv",
        role: entry.role,
        rowCount: rows.length,
        headers,
      });

      if (entry.role === "stores") {
        const parsedStores = parseStoresCsvRows(
          headers,
          rows,
          entry.name,
          costConfig.launchDateIst
        );
        storeMappings = parsedStores.mappings;
        storeFileStats = parsedStores.stats;
        storesMap.clear();
        for (const [sid, rec] of parsedStores.metaMap.entries()) {
          storesMap.set(sid, rec);
        }
      } else if (entry.role === "customers") {
        const parsedCust = parseCustomersCsvRows(headers, rows, entry.name);
        customerMappings = parsedCust.mappings;
        customerFileStats = parsedCust.stats;
        customersMetaMap.clear();
        customersCityMap.clear();
        testCustomers.clear();
        for (const [cid, rec] of parsedCust.metaMap.entries()) {
          customersMetaMap.set(cid, rec);
          if (rec.city) customersCityMap.set(cid, rec.city);
          if (rec.isTest) testCustomers.add(cid);
        }
      } else if (entry.role === "riders") {
        const parsedRiders = parseRidersCsvRows(headers, rows, entry.name);
        riderFileStats = parsedRiders.stats;
        ridersMetaMap.clear();
        for (const [rid, rec] of parsedRiders.metaMap.entries()) {
          ridersMetaMap.set(rid, rec);
        }
        ridersCount = parsedRiders.metaMap.size;
      } else if (entry.role === "experiment") {
        const parsedExp = parseExperimentCsvRows(headers, rows, entry.name);
        expMappings = parsedExp.mappings;
        expFileStats = parsedExp.stats;
        expMap.clear();
        for (const [cid, grp] of parsedExp.expMap.entries()) {
          expMap.set(cid, grp);
        }
      } else if (entry.role === "cost_rider") {
        const parsedCostRider = parseCostRiderCsvRows(headers, rows, entry.name);
        costRiderMappings = parsedCostRider.mappings;
        riderCostTable = parsedCostRider.table;
        riderCostFileStats = parsedCostRider.stats;
      }
    }
  }

  // Fallback hourly rider table warning if missing
  if (riderCostTable.length === 0) {
    warnings.push(
      "cost_rider_by_hour.csv was not found; using default rider cost fallback. Upload cost_rider_by_hour.csv for exact hourly rider costs."
    );
  }

  // Stream-parse orders.csv (~340k rows!)
  postProgress("Streaming and cleaning orders.csv", 42, "Starting chunked parse...");

  const totalBytes = Math.max(1, ordersEntry.size);
  let orderMappings: ReturnType<typeof detectOrderColumns> | null = null;
  let orderHeaders: string[] = [];

  const exactHashSeen = new Set<string>();
  const keySeen = new Set<string>();
  let rawOrderRows = 0;
  let exactDuplicateRows = 0;
  let duplicateKeyRows = 0;
  let duplicateRefundRowsRemoved = 0;
  let testRowsRemoved = 0;
  let nonDeliveredExcluded = 0;
  let missingOrInvalidRows = 0;

  const testReasonCounts = new Map<string, number>();

  // Per-column missing & invalid counters
  const colMissOrderId = { miss: 0, inv: 0 };
  const colMissCustomerId = { miss: 0, inv: 0 };
  const colMissStoreId = { miss: 0, inv: 0 };
  const colMissTimestamp = { miss: 0, inv: 0 };
  const colMissCity = { miss: 0, inv: 0 };
  const colMissStatus = { miss: 0, inv: 0 };
  const colMissGmv = { miss: 0, inv: 0 };
  const colMissDiscount = { miss: 0, inv: 0 };
  const colMissDeliveryFee = { miss: 0, inv: 0 };
  const colMissPromised = { miss: 0, inv: 0 };
  const colMissDelivered = { miss: 0, inv: 0 };

  const cityMapStats = new Map<string, CityMappingAudit>();
  let cityRowsStandardized = 0;

  const rawRowsBySource = new Map<
    string,
    {
      rowCount: number;
      explicitUtcCount: number;
      explicitIstCount: number;
      rawHourHist: number[];
      sampleTimestamp: string;
    }
  >();
  const allRawRowTzCounts = new Map<
    string,
    { total: number; explicitUtc: number; explicitIst: number }
  >();

  const sampleRaw: Array<Record<string, string>> = [];
  const sampleDuplicates: Array<Record<string, string>> = [];
  const sampleTestOrders: Array<Record<string, string>> = [];
  const sampleInvalidRows: Array<Record<string, string>> = [];
  const sampleRefunds: Array<Record<string, string>> = [];

  const rawDelivered: RawOrderCompact[] = [];
  const rawRefunds: RawOrderCompact[] = [];

  await streamCsvBlob(
    ordersEntry.blob,
    (headers) => {
      orderHeaders = headers;
      orderMappings = detectOrderColumns(headers);
    },
    (rows, bytesDone) => {
      const m = orderMappings!;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        rawOrderRows++;

        if (sampleRaw.length < 120) {
          sampleRaw.push(r);
        }

        const rawOrderIdStr = m.orderId ? (r[m.orderId] ?? "") : "";
        const rawCustomerIdStr = m.customerId ? (r[m.customerId] ?? "") : "";
        const rawStoreIdStr = m.storeId ? (r[m.storeId] ?? "") : "";
        const rawTsStr = m.timestamp ? (r[m.timestamp] ?? "") : "";
        const rawCityStr = m.city ? (r[m.city] ?? "") : "";
        const rawStatusStr = m.status ? (r[m.status] ?? "") : "";
        const rawGmvStr = m.gmv ? (r[m.gmv] ?? "") : "";
        const rawDiscStr = m.discount ? (r[m.discount] ?? "") : "";
        const rawFeeStr = m.deliveryFee ? (r[m.deliveryFee] ?? "") : "";
        const rawPromStr = m.promisedMin ? (r[m.promisedMin] ?? "") : "";
        const rawDelStr = m.deliveredMin ? (r[m.deliveredMin] ?? "") : "";

        const orderId = rawOrderIdStr.trim();
        const customerId = rawCustomerIdStr.trim();
        const storeId = rawStoreIdStr.trim();
        const riderId = (m.riderId ? r[m.riderId] : "").trim();
        const rawTs = rawTsStr.trim();
        const rawTzCol = (m.timezone ? r[m.timezone] : "").trim().toUpperCase();
        const sourceSystem = (m.sourceSystem ? r[m.sourceSystem] : "default").trim() || "default";
        const cityRaw = rawCityStr;
        const statusRaw = (rawStatusStr || "DELIVERED").trim().toUpperCase();
        const gmvNum = rawGmvStr.trim() === "" ? NaN : parseNumber(rawGmvStr, NaN);
        const gmv = Number.isFinite(gmvNum) ? gmvNum : 0;
        const discNum = rawDiscStr.trim() === "" ? NaN : parseNumber(rawDiscStr, NaN);
        const discount = Number.isFinite(discNum) ? Math.abs(discNum) : 0;
        const feeNum = rawFeeStr.trim() === "" ? NaN : parseNumber(rawFeeStr, NaN);
        const deliveryFee = Number.isFinite(feeNum) ? feeNum : 0;
        const promoCode = (m.promoCode ? r[m.promoCode] : "").trim();
        const promNum = rawPromStr.trim() === "" ? NaN : parseNumber(rawPromStr, NaN);
        const promisedMin = Number.isFinite(promNum) ? promNum : 0;
        const delNum = rawDelStr.trim() === "" ? NaN : parseNumber(rawDelStr, NaN);
        const deliveredMin = Number.isFinite(delNum) ? delNum : 0;
        const explicitRiderCost = m.riderCost && r[m.riderCost] !== ""
          ? parseNumber(r[m.riderCost], NaN)
          : NaN;
        const rawRefundAmtStr = m.refundAmount ? (r[m.refundAmount] ?? "") : "";
        const refAmtNum =
          rawRefundAmtStr.trim() === "" ? NaN : parseNumber(rawRefundAmtStr, NaN);
        const explicitRefundAmount = Number.isFinite(refAmtNum) ? refAmtNum : 0;
        const explicitExpGroup = m.experimentGroup ? r[m.experimentGroup] || "" : "";

        // Data quality profiling (missing & invalid values)
        const rowIssues: string[] = [];
        if (m.orderId && !orderId) {
          colMissOrderId.miss++;
          rowIssues.push("missing order_id");
        }
        if (m.customerId && !customerId) {
          colMissCustomerId.miss++;
          rowIssues.push("missing customer_id");
        }
        if (m.storeId && !storeId) {
          colMissStoreId.miss++;
          rowIssues.push("missing store_id");
        }
        if (m.timestamp) {
          if (!rawTs) {
            colMissTimestamp.miss++;
            rowIssues.push("missing timestamp");
          } else if (!parseTimestampToIst(rawTs, false).valid) {
            colMissTimestamp.inv++;
            rowIssues.push("invalid timestamp");
          }
        }
        if (m.city && !cityRaw.trim()) {
          colMissCity.miss++;
          rowIssues.push("missing city");
        }
        if (m.status && !rawStatusStr.trim()) {
          colMissStatus.miss++;
          rowIssues.push("missing status");
        }
        if (m.gmv) {
          if (rawGmvStr.trim() === "") {
            colMissGmv.miss++;
            rowIssues.push("missing gmv");
          } else if (!Number.isFinite(gmvNum)) {
            colMissGmv.inv++;
            rowIssues.push("non-numeric gmv");
          } else if (
            gmvNum < 0 &&
            !statusRaw.includes("REFUND") &&
            !statusRaw.includes("REVERSED") &&
            !statusRaw.includes("CHARGEBACK")
          ) {
            colMissGmv.inv++;
            rowIssues.push("negative gmv on non-refund");
          }
        }
        if (m.discount) {
          if (rawDiscStr.trim() === "") {
            colMissDiscount.miss++;
          } else if (!Number.isFinite(discNum) || discNum < 0) {
            colMissDiscount.inv++;
            rowIssues.push("invalid discount");
          }
        }
        if (m.deliveryFee) {
          if (rawFeeStr.trim() === "") {
            colMissDeliveryFee.miss++;
          } else if (!Number.isFinite(feeNum) || feeNum < 0) {
            colMissDeliveryFee.inv++;
            rowIssues.push("invalid delivery_fee");
          }
        }
        if (m.promisedMin) {
          if (rawPromStr.trim() === "") {
            colMissPromised.miss++;
          } else if (!Number.isFinite(promNum) || promNum <= 0) {
            colMissPromised.inv++;
            rowIssues.push("invalid promised_minutes");
          }
        }
        if (m.deliveredMin) {
          if (rawDelStr.trim() === "") {
            colMissDelivered.miss++;
          } else if (!Number.isFinite(delNum) || delNum <= 0) {
            colMissDelivered.inv++;
            rowIssues.push("invalid delivered_minutes");
          }
        }
        if (rowIssues.length > 0) {
          missingOrInvalidRows++;
          if (sampleInvalidRows.length < 120) {
            sampleInvalidRows.push({
              ...r,
              _validation_issue: rowIssues.join("; "),
            });
          }
        }

        // Track raw timezone info across ALL raw rows (for Q11!)
        const explicitTok =
          rawTzCol === "UTC" || rawTzCol === "GMT"
            ? "UTC"
            : rawTzCol === "IST"
              ? "IST"
              : detectExplicitTimezoneToken(rawTs);
        let tzCount = allRawRowTzCounts.get(sourceSystem);
        if (!tzCount) {
          tzCount = { total: 0, explicitUtc: 0, explicitIst: 0 };
          allRawRowTzCounts.set(sourceSystem, tzCount);
        }
        tzCount.total++;
        if (explicitTok === "UTC") tzCount.explicitUtc++;
        else if (explicitTok === "IST") tzCount.explicitIst++;

        let srcStat = rawRowsBySource.get(sourceSystem);
        if (!srcStat) {
          srcStat = {
            rowCount: 0,
            explicitUtcCount: 0,
            explicitIstCount: 0,
            rawHourHist: new Array(24).fill(0),
            sampleTimestamp: rawTs,
          };
          rawRowsBySource.set(sourceSystem, srcStat);
        }
        srcStat.rowCount++;
        if (explicitTok === "UTC") srcStat.explicitUtcCount++;
        else if (explicitTok === "IST") srcStat.explicitIstCount++;
        const hourMatch = rawTs.match(/[T ](\d{1,2}):/);
        if (hourMatch) {
          const rh = Number(hourMatch[1]);
          if (rh >= 0 && rh <= 23) srcStat.rawHourHist[rh]++;
        }

        // Exact full-row duplicate check
        const exactSig = `${orderId}|${customerId}|${storeId}|${rawTs}|${statusRaw}|${gmv}|${discount}|${deliveryFee}|${cityRaw}|${sourceSystem}`;
        const isExactDup = exactHashSeen.has(exactSig);
        if (!isExactDup) {
          exactHashSeen.add(exactSig);
        }

        // Logical duplicate check: (order_id, status, sign)
        const isRefund =
          statusRaw.includes("REFUND") ||
          statusRaw.includes("REVERSED") ||
          statusRaw.includes("CHARGEBACK") ||
          gmv < 0;
        const rowKey = `${orderId}|${statusRaw}|${isRefund ? -1 : 1}`;
        if (orderId && keySeen.has(rowKey)) {
          duplicateKeyRows++;
          if (isExactDup) exactDuplicateRows++;
          if (isRefund) duplicateRefundRowsRemoved++;
          if (sampleDuplicates.length < 120) {
            sampleDuplicates.push({
              ...r,
              _dup_type: isExactDup ? "Exact Row" : "Duplicate order_id + status",
            });
          }
          continue;
        }
        if (orderId) keySeen.add(rowKey);

        // Test order exclusion
        const testReason = getTestOrderReason({
          isTestFlag: m.isTest ? r[m.isTest] : undefined,
          orderId,
          customerId,
          storeId,
          promoCode,
          status: statusRaw,
          city: cityRaw,
          testCustomers,
        });
        if (testReason) {
          testRowsRemoved++;
          testReasonCounts.set(
            testReason,
            (testReasonCounts.get(testReason) || 0) + 1
          );
          if (sampleTestOrders.length < 120) {
            sampleTestOrders.push({
              ...r,
              _test_reason: testReason,
            });
          }
          continue;
        }

        // City standardization (prefer stores.csv authoritative city if raw missing, else normalize raw)
        const storeLookup = storesMap.get(storeId);
        const cityRes = cityRaw.trim()
          ? normalizeCityName(cityRaw)
          : storeLookup
            ? { canonical: storeLookup.city, rule: "store_lookup", changed: true }
            : { canonical: "Unknown", rule: "empty_fallback", changed: true };

        if (cityRes.changed) cityRowsStandardized++;
        const cmKey = `${cityRaw}|||${cityRes.canonical}`;
        const existingCm = cityMapStats.get(cmKey);
        if (existingCm) {
          existingCm.rowCount++;
        } else {
          cityMapStats.set(cmKey, {
            rawValue: cityRaw || "(empty)",
            canonicalCity: cityRes.canonical,
            rowCount: 1,
            wasChanged: cityRes.changed,
            rule: cityRes.rule,
          });
        }

        const isDelivered =
          !isRefund &&
          (statusRaw === "DELIVERED" ||
            statusRaw === "COMPLETED" ||
            statusRaw === "SUCCESS" ||
            statusRaw === "");

        if (isRefund) {
          if (sampleRefunds.length < 120) sampleRefunds.push(r);
          rawRefunds.push({
            orderId,
            customerId,
            storeId,
            riderId,
            rawTs,
            rawTzCol,
            sourceSystem,
            cityRaw,
            cityClean: cityRes.canonical,
            status: statusRaw,
            gmv,
            discount,
            deliveryFee,
            promoCode,
            promisedMin,
            deliveredMin,
            explicitRiderCost,
            explicitRefundAmount,
            explicitExpGroup,
            isRefund: true,
            isDelivered: false,
          });
          continue;
        }

        if (!isDelivered) {
          nonDeliveredExcluded++;
          continue;
        }

        rawDelivered.push({
          orderId,
          customerId,
          storeId,
          riderId,
          rawTs,
          rawTzCol,
          sourceSystem,
          cityRaw,
          cityClean: cityRes.canonical,
          status: statusRaw,
          gmv,
          discount,
          deliveryFee,
          promoCode,
          promisedMin,
          deliveredMin,
          explicitRiderCost,
          explicitRefundAmount,
          explicitExpGroup,
          isRefund: false,
          isDelivered: true,
        });
      }

      const pct = 42 + Math.min(44, Math.round((bytesDone / totalBytes) * 44));
      postProgress(
        "Streaming and cleaning orders.csv",
        pct,
        `${rawOrderRows.toLocaleString("en-IN")} raw rows processed...`
      );
    }
  );

  fileMetas.unshift({
    name: ordersEntry.name,
    size: ordersEntry.size,
    type: "csv",
    role: "orders",
    rowCount: rawOrderRows,
    headers: orderHeaders,
  });

  postProgress("Building columnar analytics engine & computing 12 questions", 90);

  const cityMappings = Array.from(cityMapStats.values()).sort(
    (a, b) => b.rowCount - a.rowCount
  );
  const cityVariantsFound = cityMappings.filter((c) => c.wasChanged).length;

  const pctOfRaw = (cnt: number) => (rawOrderRows > 0 ? (cnt / rawOrderRows) * 100 : 0);
  const mOrders = orderMappings!;
  const columnQuality: ColumnQualityStat[] = [
    {
      column: mOrders.orderId || "order_id",
      missingCount: colMissOrderId.miss,
      missingPct: pctOfRaw(colMissOrderId.miss),
      invalidCount: colMissOrderId.inv,
      invalidPct: pctOfRaw(colMissOrderId.inv),
      invalidReason: "Empty primary order identifier",
    },
    {
      column: mOrders.customerId || "customer_id",
      missingCount: colMissCustomerId.miss,
      missingPct: pctOfRaw(colMissCustomerId.miss),
      invalidCount: colMissCustomerId.inv,
      invalidPct: pctOfRaw(colMissCustomerId.inv),
      invalidReason: "Blank customer identifier",
    },
    {
      column: mOrders.storeId || "store_id",
      missingCount: colMissStoreId.miss,
      missingPct: pctOfRaw(colMissStoreId.miss),
      invalidCount: colMissStoreId.inv,
      invalidPct: pctOfRaw(colMissStoreId.inv),
      invalidReason: "Blank dark store identifier",
    },
    {
      column: mOrders.timestamp || "order_ts",
      missingCount: colMissTimestamp.miss,
      missingPct: pctOfRaw(colMissTimestamp.miss),
      invalidCount: colMissTimestamp.inv,
      invalidPct: pctOfRaw(colMissTimestamp.inv),
      invalidReason: "Unparseable date/time string",
    },
    {
      column: mOrders.city || "city",
      missingCount: colMissCity.miss,
      missingPct: pctOfRaw(colMissCity.miss),
      invalidCount: colMissCity.inv,
      invalidPct: pctOfRaw(colMissCity.inv),
      invalidReason: "Blank city (backfilled via stores.csv when available)",
    },
    {
      column: mOrders.status || "status",
      missingCount: colMissStatus.miss,
      missingPct: pctOfRaw(colMissStatus.miss),
      invalidCount: colMissStatus.inv,
      invalidPct: pctOfRaw(colMissStatus.inv),
      invalidReason: "Blank status value",
    },
    {
      column: mOrders.gmv || "gmv",
      missingCount: colMissGmv.miss,
      missingPct: pctOfRaw(colMissGmv.miss),
      invalidCount: colMissGmv.inv,
      invalidPct: pctOfRaw(colMissGmv.inv),
      invalidReason: "Non-numeric GMV or negative on non-refund row",
    },
    {
      column: mOrders.discount || "discount",
      missingCount: colMissDiscount.miss,
      missingPct: pctOfRaw(colMissDiscount.miss),
      invalidCount: colMissDiscount.inv,
      invalidPct: pctOfRaw(colMissDiscount.inv),
      invalidReason: "Non-numeric or negative discount",
    },
    {
      column: mOrders.deliveryFee || "delivery_fee",
      missingCount: colMissDeliveryFee.miss,
      missingPct: pctOfRaw(colMissDeliveryFee.miss),
      invalidCount: colMissDeliveryFee.inv,
      invalidPct: pctOfRaw(colMissDeliveryFee.inv),
      invalidReason: "Non-numeric or negative delivery fee",
    },
    {
      column: mOrders.promisedMin || "promised_minutes",
      missingCount: colMissPromised.miss,
      missingPct: pctOfRaw(colMissPromised.miss),
      invalidCount: colMissPromised.inv,
      invalidPct: pctOfRaw(colMissPromised.inv),
      invalidReason: "Non-numeric or ≤0 promised minutes",
    },
    {
      column: mOrders.deliveredMin || "delivered_minutes",
      missingCount: colMissDelivered.miss,
      missingPct: pctOfRaw(colMissDelivered.miss),
      invalidCount: colMissDelivered.inv,
      invalidPct: pctOfRaw(colMissDelivered.inv),
      invalidReason: "Non-numeric or ≤0 delivered minutes",
    },
  ];

  const testExclusionReasons = Array.from(testReasonCounts.entries())
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);

  lastRawDelivered = rawDelivered;
  lastRawRefunds = rawRefunds;
  lastBaseState = {
    costConfig,
    riderCostTable,
    riderCostFileStats,
    storesMap,
    storeFileStats,
    customersCityMap,
    customersMetaMap,
    customerFileStats,
    testCustomers,
    expMap,
    expFileStats,
    ridersCount,
    ridersMetaMap,
    riderFileStats,
    files: fileMetas,
    questionsMarkdown,
    readmeMarkdown,
    cleaningBase: {
      rawOrderRows,
      exactDuplicateRows,
      duplicateKeyRows,
      duplicateRowsRemoved: duplicateKeyRows,
      duplicateRefundRowsRemoved,
      testRowsRemoved,
      testExclusionReasons,
      nonDeliveredExcluded,
      refundRowsTotal: rawRefunds.length,
      refundRowsLinked: 0,
      refundRowsUnlinked: 0,
      cleanedDeliveredOrders: 0,
      missingOrInvalidRows,
      cityVariantsFound,
      cityRowsStandardized,
      storesTotal: storesMap.size,
      customersTotal: customersMetaMap.size,
      ridersTotal: ridersCount,
      experimentAssignedTotal: expMap.size,
      launchDateIst: costConfig.launchDateIst,
      columnQuality,
      cityMappings,
      sampleRaw,
      sampleDuplicates,
      sampleTestOrders,
      sampleInvalidRows,
      sampleRefunds,
      detectedMappings: {
        orders: (orderMappings || {}) as unknown as Record<string, string | null>,
        stores: storeMappings,
        customers: customerMappings,
        experiment: expMappings,
        costRider: costRiderMappings,
      },
      warnings,
    },
    rawRowsBySource,
    orderMappings: (orderMappings || {}) as unknown as Record<string, string | null>,
    storeMappings,
    customerMappings,
    expMappings,
    costRiderMappings,
    manualSourceTzOverrides: {},
    allRawRowTzCounts,
    warnings,
  };

  currentDataset = buildCompactDatasetFromRaw();
  const minW = currentDataset.availableWeeks[0] || 1;
  const maxW =
    currentDataset.availableWeeks[currentDataset.availableWeeks.length - 1] || 16;

  const adjustedFilters: FilterState = {
    ...initialFilters,
    weekMin: minW,
    weekMax: maxW,
  };

  postProgress("Done", 100);
  const snapshot = computeSnapshot(currentDataset, adjustedFilters);
  emitReady(snapshot);
}

let suppressWorkerReady = false;
function emitReady(snapshot: AnalyticsSnapshot, isRestore = false) {
  if (!suppressWorkerReady) {
    self.postMessage({ type: "ready", snapshot, ...(isRestore ? { isRestore: true } : {}) });
  }
}

async function handleWorkerMessage(msg: any): Promise<void> {
  if (msg.type === "reset") {
    currentDataset = null;
    lastBaseState = null;
    lastRawDelivered = [];
    lastRawRefunds = [];
    return;
  }
  if (msg.type === "restore_session") {
    const {
      baseFiles,
      auxFiles,
      filters,
      manualSourceTzOverrides,
      costConfigPatch,
    } = msg as {
      baseFiles: File[];
      auxFiles: Array<{ mergeType: string; file: File }>;
      filters: FilterState;
      manualSourceTzOverrides?: Record<string, "UTC" | "IST">;
      costConfigPatch?: Partial<CostSheetConfig> | null;
    };
    suppressWorkerReady = true;
    try {
      await processUploadedFiles(baseFiles, filters);
      if (auxFiles && auxFiles.length > 0) {
        for (const aux of auxFiles) {
          await handleWorkerMessage({
            type: aux.mergeType,
            file: aux.file,
            filters,
          });
        }
      }
      if (lastBaseState) {
        let needsRebuild = false;
        if (
          manualSourceTzOverrides &&
          Object.keys(manualSourceTzOverrides).length > 0
        ) {
          lastBaseState.manualSourceTzOverrides = {
            ...lastBaseState.manualSourceTzOverrides,
            ...manualSourceTzOverrides,
          };
          needsRebuild = true;
        }
        if (costConfigPatch && Object.keys(costConfigPatch).length > 0) {
          lastBaseState.costConfig = {
            ...lastBaseState.costConfig,
            ...costConfigPatch,
          };
          if (costConfigPatch.launchDateIst) {
            lastBaseState.cleaningBase.launchDateIst =
              costConfigPatch.launchDateIst;
          }
          needsRebuild = true;
        }
        if (needsRebuild) {
          currentDataset = buildCompactDatasetFromRaw();
        }
      }
      if (!currentDataset) {
        throw new Error("Could not restore dataset from saved files.");
      }
      const minW = currentDataset.availableWeeks[0] || 1;
      const maxW =
        currentDataset.availableWeeks[currentDataset.availableWeeks.length - 1] ||
        16;
      const restoredFilters: FilterState = {
        ...filters,
        weekMin:
          Number.isFinite(filters.weekMin) && filters.weekMin >= minW
            ? Math.min(filters.weekMin, maxW)
            : minW,
        weekMax:
          Number.isFinite(filters.weekMax) && filters.weekMax <= maxW
            ? Math.max(filters.weekMax, minW)
            : maxW,
      };
      if (restoredFilters.weekMin > restoredFilters.weekMax) {
        restoredFilters.weekMin = minW;
        restoredFilters.weekMax = maxW;
      }
      const snapshot = computeSnapshot(currentDataset, restoredFilters);
      postProgress("Done", 100);
      suppressWorkerReady = false;
      emitReady(snapshot, true);
    } finally {
      suppressWorkerReady = false;
    }
    return;
  }
  if (msg.type === "process_files") {
      await processUploadedFiles(msg.files as File[], msg.filters as FilterState);
    } else if (msg.type === "apply_filters") {
      if (!currentDataset) return;
      const snapshot = computeSnapshot(currentDataset, msg.filters as FilterState);
      emitReady(snapshot);
    } else if (msg.type === "override_source_tz") {
      if (!lastBaseState) return;
      const { sourceSystem, tz, filters } = msg as {
        sourceSystem: string;
        tz: "UTC" | "IST";
        filters: FilterState;
      };
      lastBaseState.manualSourceTzOverrides[sourceSystem] = tz;
      currentDataset = buildCompactDatasetFromRaw();
      const snapshot = computeSnapshot(currentDataset, filters);
      emitReady(snapshot);
    } else if (msg.type === "update_cost_config") {
      if (!lastBaseState || !currentDataset) return;
      lastBaseState.costConfig = {
        ...lastBaseState.costConfig,
        ...(msg.patch as Partial<CostSheetConfig>),
      };
      currentDataset = buildCompactDatasetFromRaw();
      const snapshot = computeSnapshot(
        currentDataset,
        msg.filters as FilterState
      );
      emitReady(snapshot);
    } else if (msg.type === "merge_cost_sheet_file") {
      if (!lastBaseState || !currentDataset) {
        throw new Error(
          "Please upload orders.csv first before attaching cost_sheet.json."
        );
      }
      const { file, filters } = msg as { file: File; filters: FilterState };
      postProgress(`Parsing ${file.name}`, 25, "Applying cost assumptions from JSON...");
      const text = await file.text();
      const parsedJson = JSON.parse(text) as Record<string, unknown>;
      const nextConfig = parseCostSheetJson(parsedJson, file.name);
      lastBaseState.costConfig = nextConfig;
      lastBaseState.cleaningBase.launchDateIst = nextConfig.launchDateIst;

      const fileMeta: UploadedFileMeta = {
        name: file.name,
        size: file.size,
        type: "json",
        role: "cost_sheet",
        previewText: text.slice(0, 1000),
      };
      const existingIdx = lastBaseState.files.findIndex(
        (f) => f.role === "cost_sheet"
      );
      if (existingIdx >= 0) {
        lastBaseState.files = lastBaseState.files.map((f, i) =>
          i === existingIdx ? fileMeta : f
        );
      } else {
        lastBaseState.files = [...lastBaseState.files, fileMeta];
      }

      postProgress("Recalculating unit economics & city margins", 75);
      currentDataset = buildCompactDatasetFromRaw();
      const snapshot = computeSnapshot(currentDataset, filters);
      postProgress("Done", 100);
      emitReady(snapshot);
    } else if (msg.type === "merge_cost_rider_file") {
      if (!lastBaseState || !currentDataset) {
        throw new Error(
          "Please upload orders.csv first before attaching cost_rider_by_hour.csv."
        );
      }
      const { file, filters } = msg as { file: File; filters: FilterState };
      postProgress(
        `Parsing ${file.name}`,
        25,
        "Deduplicating hourly rider cost rates..."
      );
      const text = await file.text();
      const { headers, rows } = await parseCsvText(text);
      const parsed = parseCostRiderCsvRows(headers, rows, file.name);
      lastBaseState.riderCostTable = parsed.table;
      lastBaseState.riderCostFileStats = parsed.stats;
      lastBaseState.costRiderMappings = parsed.mappings;
      lastBaseState.cleaningBase.detectedMappings = {
        ...lastBaseState.cleaningBase.detectedMappings,
        costRider: parsed.mappings,
      };

      const fileMeta: UploadedFileMeta = {
        name: file.name,
        size: file.size,
        type: "csv",
        role: "cost_rider",
        rowCount: rows.length,
        headers,
      };
      const existingIdx = lastBaseState.files.findIndex(
        (f) => f.role === "cost_rider"
      );
      if (existingIdx >= 0) {
        lastBaseState.files = lastBaseState.files.map((f, i) =>
          i === existingIdx ? fileMeta : f
        );
      } else {
        lastBaseState.files = [...lastBaseState.files, fileMeta];
      }

      postProgress("Recalculating hourly rider costs & margins", 75);
      currentDataset = buildCompactDatasetFromRaw();
      const snapshot = computeSnapshot(currentDataset, filters);
      postProgress("Done", 100);
      emitReady(snapshot);
    } else if (msg.type === "merge_customers_file") {
      if (!lastBaseState || !currentDataset) {
        throw new Error(
          "Please upload orders.csv first before attaching customers.csv."
        );
      }
      const { file, filters } = msg as { file: File; filters: FilterState };
      postProgress(`Parsing ${file.name}`, 25, "Deduplicating & matching customer_id...");
      const text = await file.text();
      const { headers, rows } = await parseCsvText(text);
      const parsedCust = parseCustomersCsvRows(headers, rows, file.name);

      lastBaseState.customerMappings = parsedCust.mappings;
      lastBaseState.customerFileStats = parsedCust.stats;
      lastBaseState.customersMetaMap = parsedCust.metaMap;
      lastBaseState.customersCityMap = new Map<string, string>();
      lastBaseState.testCustomers = new Set<string>();
      for (const [cid, rec] of parsedCust.metaMap.entries()) {
        if (rec.city) lastBaseState.customersCityMap.set(cid, rec.city);
        if (rec.isTest) lastBaseState.testCustomers.add(cid);
      }

      // Exclude any newly flagged test customers from retained delivered/refund arrays
      let newlyExcludedTest = 0;
      if (lastBaseState.testCustomers.size > 0) {
        const nextDelivered: RawOrderCompact[] = [];
        for (const r of lastRawDelivered) {
          if (r.customerId && lastBaseState.testCustomers.has(r.customerId.trim())) {
            newlyExcludedTest++;
          } else {
            nextDelivered.push(r);
          }
        }
        const nextRefunds: RawOrderCompact[] = [];
        for (const r of lastRawRefunds) {
          if (r.customerId && lastBaseState.testCustomers.has(r.customerId.trim())) {
            newlyExcludedTest++;
          } else {
            nextRefunds.push(r);
          }
        }
        if (newlyExcludedTest > 0) {
          lastRawDelivered = nextDelivered;
          lastRawRefunds = nextRefunds;
          lastBaseState.cleaningBase.testRowsRemoved += newlyExcludedTest;
          const reasons = [...lastBaseState.cleaningBase.testExclusionReasons];
          const existingIdx = reasons.findIndex(
            (x) => x.reason === "customers.csv is_test"
          );
          if (existingIdx >= 0) {
            reasons[existingIdx] = {
              reason: "customers.csv is_test",
              count: reasons[existingIdx].count + newlyExcludedTest,
            };
          } else {
            reasons.push({
              reason: "customers.csv is_test",
              count: newlyExcludedTest,
            });
          }
          reasons.sort((a, b) => b.count - a.count);
          lastBaseState.cleaningBase.testExclusionReasons = reasons;
        }
      }

      lastBaseState.cleaningBase.customersTotal = parsedCust.metaMap.size;
      lastBaseState.cleaningBase.detectedMappings = {
        ...lastBaseState.cleaningBase.detectedMappings,
        customers: parsedCust.mappings,
      };
      const fileMeta: UploadedFileMeta = {
        name: file.name,
        size: file.size,
        type: "csv",
        role: "customers",
        rowCount: rows.length,
        headers,
      };
      const existingFileIdx = lastBaseState.files.findIndex(
        (f) => f.role === "customers"
      );
      if (existingFileIdx >= 0) {
        lastBaseState.files = lastBaseState.files.map((f, i) =>
          i === existingFileIdx ? fileMeta : f
        );
      } else {
        lastBaseState.files = [...lastBaseState.files, fileMeta];
      }

      postProgress("Matching customers against cleaned orders", 72);
      currentDataset = buildCompactDatasetFromRaw();
      const snapshot = computeSnapshot(currentDataset, filters);
      postProgress("Done", 100);
      emitReady(snapshot);
    } else if (msg.type === "merge_stores_file") {
      if (!lastBaseState || !currentDataset) {
        throw new Error(
          "Please upload orders.csv first before attaching stores.csv."
        );
      }
      const { file, filters } = msg as { file: File; filters: FilterState };
      postProgress(`Parsing ${file.name}`, 25, "Deduplicating & matching store_id...");
      const text = await file.text();
      const { headers, rows } = await parseCsvText(text);
      const parsedStores = parseStoresCsvRows(
        headers,
        rows,
        file.name,
        lastBaseState.costConfig.launchDateIst
      );

      lastBaseState.storeMappings = parsedStores.mappings;
      lastBaseState.storeFileStats = parsedStores.stats;
      lastBaseState.storesMap = parsedStores.metaMap;
      lastBaseState.cleaningBase.storesTotal = parsedStores.metaMap.size;
      lastBaseState.cleaningBase.detectedMappings = {
        ...lastBaseState.cleaningBase.detectedMappings,
        stores: parsedStores.mappings,
      };

      // Backfill city only on orders whose raw city was blank
      for (const r of lastRawDelivered) {
        if (!r.cityRaw.trim() && r.storeId) {
          const stMeta = parsedStores.metaMap.get(r.storeId.trim());
          if (stMeta?.city) r.cityClean = stMeta.city;
        }
      }

      const fileMeta: UploadedFileMeta = {
        name: file.name,
        size: file.size,
        type: "csv",
        role: "stores",
        rowCount: rows.length,
        headers,
      };
      const existingFileIdx = lastBaseState.files.findIndex(
        (f) => f.role === "stores"
      );
      if (existingFileIdx >= 0) {
        lastBaseState.files = lastBaseState.files.map((f, i) =>
          i === existingFileIdx ? fileMeta : f
        );
      } else {
        lastBaseState.files = [...lastBaseState.files, fileMeta];
      }

      postProgress("Matching stores against cleaned orders", 72);
      currentDataset = buildCompactDatasetFromRaw();
      const snapshot = computeSnapshot(currentDataset, filters);
      postProgress("Done", 100);
      emitReady(snapshot);
    } else if (msg.type === "merge_riders_file") {
      if (!lastBaseState || !currentDataset) {
        throw new Error(
          "Please upload orders.csv first before attaching riders.csv."
        );
      }
      const { file, filters } = msg as { file: File; filters: FilterState };
      postProgress(`Parsing ${file.name}`, 25, "Deduplicating & matching rider_id...");
      const text = await file.text();
      const { headers, rows } = await parseCsvText(text);
      const parsedRiders = parseRidersCsvRows(headers, rows, file.name);

      lastBaseState.riderFileStats = parsedRiders.stats;
      lastBaseState.ridersMetaMap = parsedRiders.metaMap;
      lastBaseState.ridersCount = parsedRiders.metaMap.size;
      lastBaseState.cleaningBase.ridersTotal = parsedRiders.metaMap.size;

      const fileMeta: UploadedFileMeta = {
        name: file.name,
        size: file.size,
        type: "csv",
        role: "riders",
        rowCount: rows.length,
        headers,
      };
      const existingFileIdx = lastBaseState.files.findIndex(
        (f) => f.role === "riders"
      );
      if (existingFileIdx >= 0) {
        lastBaseState.files = lastBaseState.files.map((f, i) =>
          i === existingFileIdx ? fileMeta : f
        );
      } else {
        lastBaseState.files = [...lastBaseState.files, fileMeta];
      }

      postProgress("Matching riders against cleaned orders", 72);
      currentDataset = buildCompactDatasetFromRaw();
      const snapshot = computeSnapshot(currentDataset, filters);
      postProgress("Done", 100);
      emitReady(snapshot);
    } else if (msg.type === "merge_experiment_file") {
      if (!lastBaseState || !currentDataset) {
        throw new Error(
          "Please upload orders.csv first before attaching experiment_assignment.csv."
        );
      }
      const { file, filters } = msg as { file: File; filters: FilterState };
      postProgress(
        `Parsing ${file.name}`,
        25,
        "Deduplicating & validating experiment_assignment.csv..."
      );
      const text = await file.text();
      const { headers, rows } = await parseCsvText(text);
      const parsedExp = parseExperimentCsvRows(headers, rows, file.name);

      lastBaseState.expMap = parsedExp.expMap;
      lastBaseState.expMappings = parsedExp.mappings;
      lastBaseState.expFileStats = parsedExp.stats;
      lastBaseState.cleaningBase.experimentAssignedTotal = parsedExp.expMap.size;
      lastBaseState.cleaningBase.detectedMappings = {
        ...lastBaseState.cleaningBase.detectedMappings,
        experiment: parsedExp.mappings,
      };

      const fileMeta: UploadedFileMeta = {
        name: file.name,
        size: file.size,
        type: "csv",
        role: "experiment",
        rowCount: rows.length,
        headers,
      };
      const existingFileIdx = lastBaseState.files.findIndex(
        (f) => f.role === "experiment"
      );
      if (existingFileIdx >= 0) {
        lastBaseState.files = lastBaseState.files.map((f, i) =>
          i === existingFileIdx ? fileMeta : f
        );
      } else {
        lastBaseState.files = [...lastBaseState.files, fileMeta];
      }

      postProgress("Evaluating experiment lift on cleaned orders", 72);
      currentDataset = buildCompactDatasetFromRaw();
      const snapshot = computeSnapshot(currentDataset, filters);
      postProgress("Done", 100);
      emitReady(snapshot);
    }
}

self.onmessage = async (event: MessageEvent) => {
  try {
    await handleWorkerMessage(event.data);
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Unexpected data processing error.";
    self.postMessage({ type: "error", message });
  }
};

function parseCostRiderCsvRows(
  headers: string[],
  rows: Array<Record<string, string>>,
  fileName: string
): {
  mappings: Record<string, string | null>;
  table: RiderCostRow[];
  stats: RiderCostFileStats;
} {
  const m = detectCostRiderColumns(headers);
  const seen = new Map<string, RiderCostRow>();
  let duplicateRowsRemoved = 0;
  let invalidRows = 0;

  for (const r of rows) {
    const hr = Math.floor(parseNumber(m.hour ? r[m.hour] : "", NaN));
    const cost = parseNumber(m.cost ? r[m.cost] : "", NaN);
    if (!Number.isFinite(hr) || hr < 0 || hr > 23 || !Number.isFinite(cost) || cost < 0) {
      invalidRows++;
      continue;
    }
    const city =
      m.city && r[m.city] && r[m.city].trim()
        ? normalizeCityName(r[m.city]).canonical
        : undefined;
    const key = `${city || "*"}|${hr}`;
    if (seen.has(key)) {
      duplicateRowsRemoved++;
      continue;
    }
    seen.set(key, { hour: hr, cost, city });
  }

  const table = Array.from(seen.values()).sort(
    (a, b) => a.hour - b.hour || (a.city || "").localeCompare(b.city || "")
  );

  return {
    mappings: m,
    table,
    stats: {
      hasCostRiderFile: true,
      fileName,
      hasCityColumn: Boolean(m.city),
      rawRows: rows.length,
      duplicateRowsRemoved,
      invalidRows,
    },
  };
}

function parseExperimentCsvRows(
  headers: string[],
  rows: Array<Record<string, string>>,
  fileName: string
): {
  mappings: Record<string, string | null>;
  expMap: Map<string, number>;
  stats: ExperimentFileStats;
} {
  const m = detectExperimentColumns(headers);
  const expMap = new Map<string, number>();
  const conflicted = new Set<string>();
  const labelCounts = new Map<string, { mappedGroup: string; count: number }>();

  let duplicateAssignmentRowsRemoved = 0;
  let invalidGroupRows = 0;
  let missingCustomerIdRows = 0;

  for (const r of rows) {
    const cid = (m.customerId ? r[m.customerId] : "").trim();
    if (!cid) {
      missingCustomerIdRows++;
      continue;
    }
    const grpRaw = (m.group ? r[m.group] : "").trim();
    const grp = normalizeExpGroup(grpRaw);
    const labelKey = grpRaw || "(blank)";
    const mappedLabel =
      grp === 1 ? "Free Delivery" : grp === 2 ? "Control" : "Unrecognized";
    const lc = labelCounts.get(labelKey);
    if (lc) lc.count++;
    else labelCounts.set(labelKey, { mappedGroup: mappedLabel, count: 1 });

    if (grp !== 1 && grp !== 2) {
      invalidGroupRows++;
      continue;
    }

    if (conflicted.has(cid)) {
      duplicateAssignmentRowsRemoved++;
      continue;
    }

    const existing = expMap.get(cid);
    if (existing !== undefined) {
      if (existing === grp) {
        duplicateAssignmentRowsRemoved++;
      } else {
        // Conflicting assignment for the same user — exclude from both arms to prevent contamination
        expMap.delete(cid);
        conflicted.add(cid);
      }
      continue;
    }

    expMap.set(cid, grp);
  }

  const rawLabelBreakdown = Array.from(labelCounts.entries())
    .map(([rawLabel, info]) => ({
      rawLabel,
      mappedGroup: info.mappedGroup,
      count: info.count,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    mappings: m,
    expMap,
    stats: {
      hasExperimentFile: true,
      experimentFileName: fileName,
      rawExperimentRows: rows.length,
      duplicateAssignmentRowsRemoved,
      conflictingGroupIds: conflicted.size,
      invalidGroupRows,
      missingCustomerIdRows,
      rawLabelBreakdown,
    },
  };
}

function parseRidersCsvRows(
  headers: string[],
  rows: Array<Record<string, string>>,
  fileName: string
): {
  mappings: Record<string, string | null>;
  metaMap: Map<string, RiderMetaRecord>;
  stats: RiderFileStats;
} {
  const m = detectRiderColumns(headers);
  const metaMap = new Map<string, RiderMetaRecord>();
  let duplicateRiderIdsRemoved = 0;
  let missingRiderIdRows = 0;

  for (const r of rows) {
    const rid = (m.riderId ? r[m.riderId] : "").trim();
    if (!rid) {
      missingRiderIdRows++;
      continue;
    }
    const cityClean =
      m.city && r[m.city] && r[m.city].trim()
        ? normalizeCityName(r[m.city]).canonical
        : "";
    const riderName = m.riderName && r[m.riderName] ? r[m.riderName].trim() : "";
    const vehicleType =
      m.vehicleType && r[m.vehicleType] ? r[m.vehicleType].trim() : "";
    const shift = m.shift && r[m.shift] ? r[m.shift].trim() : "";
    const status = m.status && r[m.status] ? r[m.status].trim() : "";
    const joinedDate =
      m.joinedDate && r[m.joinedDate] ? r[m.joinedDate].trim() : "";

    const existing = metaMap.get(rid);
    if (existing) {
      duplicateRiderIdsRemoved++;
      if (!existing.city && cityClean) existing.city = cityClean;
      if (!existing.riderName && riderName) existing.riderName = riderName;
      if (!existing.vehicleType && vehicleType) existing.vehicleType = vehicleType;
      if (!existing.shift && shift) existing.shift = shift;
      if (!existing.status && status) existing.status = status;
      if (!existing.joinedDate && joinedDate) existing.joinedDate = joinedDate;
      continue;
    }

    metaMap.set(rid, {
      riderId: rid,
      riderName,
      city: cityClean,
      vehicleType,
      shift,
      status,
      joinedDate,
    });
  }

  return {
    mappings: m,
    metaMap,
    stats: {
      hasRidersFile: true,
      ridersFileName: fileName,
      hasRiderNameColumn: Boolean(m.riderName),
      hasVehicleColumn: Boolean(m.vehicleType),
      hasShiftColumn: Boolean(m.shift),
      hasCityColumn: Boolean(m.city),
      rawRiderRows: rows.length,
      duplicateRiderIdsRemoved,
      missingRiderIdRows,
    },
  };
}

function parseStoresCsvRows(
  headers: string[],
  rows: Array<Record<string, string>>,
  fileName: string,
  defaultLaunchDate: string
): {
  mappings: Record<string, string | null>;
  metaMap: Map<string, StoreMetaRecord>;
  stats: StoreFileStats;
} {
  const m = detectStoreColumns(headers);
  const metaMap = new Map<string, StoreMetaRecord>();
  let duplicateStoreIdsRemoved = 0;
  let missingStoreIdRows = 0;

  for (const r of rows) {
    const sid = (m.storeId ? r[m.storeId] : "").trim();
    if (!sid) {
      missingStoreIdRows++;
      continue;
    }
    const cityNorm =
      m.city && r[m.city] && r[m.city].trim()
        ? normalizeCityName(r[m.city]).canonical
        : "Unknown";
    const storeName = m.storeName && r[m.storeName] ? r[m.storeName].trim() : "";
    const nightRaw = m.nightEnabled ? r[m.nightEnabled] : undefined;
    const nightEnabled =
      nightRaw !== undefined && nightRaw !== ""
        ? isNightStoreEnabledFlag(nightRaw)
        : null;
    const nld = m.nightLaunchDate ? (r[m.nightLaunchDate] || "").trim() : "";

    const existing = metaMap.get(sid);
    if (existing) {
      duplicateStoreIdsRemoved++;
      if ((existing.city === "Unknown" || !existing.city) && cityNorm !== "Unknown") {
        existing.city = cityNorm;
      }
      if (!existing.storeName && storeName) existing.storeName = storeName;
      if (existing.nightEnabled === null && nightEnabled !== null) {
        existing.nightEnabled = nightEnabled;
      }
      if (!existing.nightLaunchDate && nld) existing.nightLaunchDate = nld;
      continue;
    }

    metaMap.set(sid, {
      storeId: sid,
      storeName,
      city: cityNorm,
      nightEnabled,
      nightLaunchDate: nld || defaultLaunchDate,
    });
  }

  return {
    mappings: m,
    metaMap,
    stats: {
      hasStoresFile: true,
      storesFileName: fileName,
      hasNightEnabledColumn: Boolean(m.nightEnabled),
      hasStoreNameColumn: Boolean(m.storeName),
      hasLaunchDateColumn: Boolean(m.nightLaunchDate),
      rawStoreRows: rows.length,
      duplicateStoreIdsRemoved,
      missingStoreIdRows,
    },
  };
}

function parseCustomersCsvRows(
  headers: string[],
  rows: Array<Record<string, string>>,
  fileName: string
): {
  mappings: Record<string, string | null>;
  metaMap: Map<string, CustomerMetaRecord>;
  stats: CustomerFileStats;
} {
  const m = detectCustomerColumns(headers);
  const metaMap = new Map<string, CustomerMetaRecord>();
  let duplicateCustomerIdsRemoved = 0;
  let missingCustomerIdRows = 0;
  let testCustomersInFile = 0;

  for (const r of rows) {
    const cid = (m.customerId ? r[m.customerId] : "").trim();
    if (!cid) {
      missingCustomerIdRows++;
      continue;
    }
    const cityClean =
      m.city && r[m.city] && r[m.city].trim()
        ? normalizeCityName(r[m.city]).canonical
        : "";
    const signupDate =
      m.signupDate && r[m.signupDate] ? r[m.signupDate].trim() : "";
    const segment = m.segment && r[m.segment] ? r[m.segment].trim() : "";
    const isTest = Boolean(m.isTest && isTruthyFlag(r[m.isTest]));

    const existing = metaMap.get(cid);
    if (existing) {
      duplicateCustomerIdsRemoved++;
      if (!existing.city && cityClean) existing.city = cityClean;
      if (!existing.signupDate && signupDate) existing.signupDate = signupDate;
      if (!existing.segment && segment) existing.segment = segment;
      if (!existing.isTest && isTest) {
        existing.isTest = true;
        testCustomersInFile++;
      }
      continue;
    }

    if (isTest) testCustomersInFile++;
    metaMap.set(cid, {
      customerId: cid,
      city: cityClean,
      isTest,
      signupDate,
      segment,
    });
  }

  return {
    mappings: m,
    metaMap,
    stats: {
      hasCustomersFile: true,
      customersFileName: fileName,
      hasCityColumn: Boolean(m.city),
      hasSegmentColumn: Boolean(m.segment),
      hasSignupDateColumn: Boolean(m.signupDate),
      hasIsTestColumn: Boolean(m.isTest),
      rawCustomerRows: rows.length,
      duplicateCustomerIdsRemoved,
      missingCustomerIdRows,
      testCustomersInFile,
    },
  };
}
