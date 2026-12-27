export type NavPageId =
  | "overview"
  | "upload"
  | "cleaning"
  | "questions"
  | "cities"
  | "customers"
  | "delivery"
  | "experiment"
  | "profitability"
  | "rider_costs"
  | "reports";

export interface CostSheetConfig {
  grossMarginRate: number; // e.g. 0.22
  packagingCostPerOrder: number; // e.g. 7
  nightStoreCostPerNight: number; // e.g. 2300
  defaultRiderCostPerOrder: number; // fallback if hourly table missing
  nightStartHour: number; // 0
  nightEndHour: number; // 4 (exclusive: 00:00 to 03:59:59 IST)
  launchDateIst: string; // "2026-09-28"
  sourceFileName?: string;
  rawJson?: Record<string, unknown>;
}

export interface RiderCostRow {
  hour: number;
  cost: number;
  city?: string;
}

export interface UploadedFileMeta {
  name: string;
  size: number;
  type: "csv" | "json" | "md" | "other";
  role:
    | "orders"
    | "customers"
    | "stores"
    | "riders"
    | "experiment"
    | "cost_sheet"
    | "cost_rider"
    | "questions"
    | "readme"
    | "other";
  rowCount?: number;
  headers?: string[];
  previewText?: string;
}

export interface CityMappingAudit {
  rawValue: string;
  canonicalCity: string;
  rowCount: number;
  wasChanged: boolean;
  rule: string;
}

export interface SourceSystemAudit {
  sourceSystem: string;
  rowCount: number;
  detectedTz: "UTC" | "IST";
  confidence: "explicit" | "heuristic" | "default";
  reason: string;
  peakHourRaw: number;
  sampleTimestamp: string;
}

export interface ColumnQualityStat {
  column: string;
  missingCount: number;
  missingPct: number;
  invalidCount: number;
  invalidPct: number;
  invalidReason: string;
}

export interface CleaningAuditStats {
  rawOrderRows: number;
  exactDuplicateRows: number;
  duplicateKeyRows: number; // duplicate (order_id, status, refund_flag)
  duplicateRowsRemoved: number;
  duplicateRefundRowsRemoved: number;
  testRowsRemoved: number;
  testExclusionReasons: Array<{ reason: string; count: number }>;
  nonDeliveredExcluded: number; // cancelled / failed / pending
  refundRowsTotal: number;
  refundRowsLinked: number;
  refundRowsUnlinked: number;
  refundGmvTotal: number;
  deliveredGrossGmvAllWeeks: number;
  uniqueDeliveredOrderIds: number;
  cleanedDeliveredOrders: number;
  nightDeliveredAllWeeks: number;
  dayDeliveredAllWeeks: number;
  nightDeliveredPostLaunch: number;
  dayDeliveredPostLaunch: number;
  rawUtcRows: number;
  rawIstRows: number;
  invalidTimestampRows: number;
  missingOrInvalidRows: number;
  cityVariantsFound: number;
  cityRowsStandardized: number;
  storesTotal: number;
  nightEnabledStores: number;
  nightEnabledStoreSource: "stores_csv" | "inferred_from_orders";
  customersTotal: number;
  ridersTotal: number;
  experimentAssignedTotal: number;
  dateMinIst: string;
  dateMaxIst: string;
  launchDateIst: string;
  postLaunchDays: number;
  totalWeeks: number;
  columnQuality: ColumnQualityStat[];
  cityMappings: CityMappingAudit[];
  sourceSystems: SourceSystemAudit[];
  sampleRaw: Array<Record<string, string>>;
  sampleDuplicates: Array<Record<string, string>>;
  sampleTestOrders: Array<Record<string, string>>;
  sampleInvalidRows: Array<Record<string, string>>;
  sampleRefunds: Array<Record<string, string>>;
  sampleCleaned: Array<Record<string, string>>;
  detectedMappings: {
    orders: Record<string, string | null>;
    stores: Record<string, string | null>;
    customers: Record<string, string | null>;
    experiment: Record<string, string | null>;
    costRider: Record<string, string | null>;
  };
  warnings: string[];
}

export interface FilterState {
  period: "since_launch" | "all_16_weeks" | "pre_launch";
  city: string; // "ALL" or canonical city name
  timeWindow: "all" | "night" | "day";
  experimentGroup: "all" | "free_delivery" | "control" | "unassigned";
  weekMin: number;
  weekMax: number;
  searchQuery: string;
}

export interface KpiSummary {
  totalOrders: number;
  deliveredAllWeeks: number;
  nightOrders: number;
  dayOrders: number;
  gmv: number;
  nightGmv: number;
  dayGmv: number;
  discount: number;
  nightDiscount: number;
  dayDiscount: number;
  deliveryFee: number;
  nightDeliveryFee: number;
  dayDeliveryFee: number;
  grossMarginRevenue: number;
  nightGrossMarginRevenue: number;
  dayGrossMarginRevenue: number;
  refundGmv: number;
  nightRefundGmv: number;
  dayRefundGmv: number;
  refundCount: number;
  netGmv: number;
  nightOrderSharePct: number;
  aov: number;
  nightAov: number;
  dayAov: number;
  onTimePct: number;
  nightOnTimePct: number;
  dayOnTimePct: number;
  avgDeliveredMin: number;
  nightAvgDeliveredMin: number;
  dayAvgDeliveredMin: number;
  avgPromisedMin: number;
  netRevenue: number;
  nightNetRevenue: number;
  dayNetRevenue: number;
  riderCost: number;
  nightRiderCost: number;
  dayRiderCost: number;
  packagingCost: number;
  nightPackagingCost: number;
  dayPackagingCost: number;
  nightStoreCost: number;
  totalStoreNights: number;
  activeStoreNights: number;
  zeroOrderStoreNights: number;
  contributionMarginTotal: number;
  contributionMarginPerOrder: number;
  nightCmTotal: number;
  nightCmPerOrder: number;
  dayCmTotal: number;
  dayCmPerOrder: number;
  refundRatePct: number;
  nightRefundRatePct: number;
  dayRefundRatePct: number;
  nightCustomers: number;
  nightRepeatCustomers: number;
  nightRepeatRatePct: number;
  dayCustomers: number;
  dayRepeatCustomers: number;
  dayRepeatRatePct: number;
}

export interface CityMetricRow {
  city: string;
  rank: number;
  orders: number;
  nightOrders: number;
  dayOrders: number;
  nightSharePct: number;
  gmv: number;
  refundGmv: number;
  netGmv: number;
  nightGmv: number;
  dayGmv: number;
  aov: number;
  nightAov: number;
  dayAov: number;
  onTimePct: number;
  nightOnTimePct: number;
  dayOnTimePct: number;
  refundRatePct: number;
  nightStores: number;
  totalStores: number;
  matchedStores: number;
  ordersPerStore: number;
  nightOrdersPerStore: number;
  storeNights: number;
  activeStoreNights: number;
  zeroOrderStoreNights: number;
  discount: number;
  nightDiscount: number;
  dayDiscount: number;
  deliveryFee: number;
  nightDeliveryFee: number;
  dayDeliveryFee: number;
  grossMargin: number;
  nightGrossMargin: number;
  dayGrossMargin: number;
  netRevenue: number;
  nightStoreCost: number;
  nightNetRevenue: number;
  dayNetRevenue: number;
  riderCost: number;
  nightRiderCost: number;
  dayRiderCost: number;
  packagingCost: number;
  nightPackagingCost: number;
  dayPackagingCost: number;
  totalCosts: number;
  nightTotalCosts: number;
  dayTotalCosts: number;
  totalCm: number;
  cmPerOrder: number;
  nightCmTotal: number;
  nightCmPerOrder: number;
  dayCmTotal: number;
  dayCmPerOrder: number;
  cmMarginPct: number;
  nightCmMarginPct: number;
  dayCmMarginPct: number;
  nightRepeatRatePct: number;
}

export interface WeeklySeriesRow {
  week: number;
  label: string;
  startDate: string;
  isPostLaunch: boolean;
  orders: number;
  nightOrders: number;
  dayOrders: number;
  nightSharePct: number;
  gmv: number;
  netGmv: number;
  refundGmv: number;
  nightOnTimePct: number;
  dayOnTimePct: number;
  nightCmPerOrder: number;
  dayCmPerOrder: number;
}

export interface HourlySeriesRow {
  hour: number;
  label: string;
  isNight: boolean;
  orders: number;
  gmv: number;
  onTimePct: number;
  avgDeliveredMin: number;
  avgPromisedMin: number;
  riderCostPerOrder: number;
  riderCostTotal: number;
  tableRatePerOrder: number | null;
  netRevenue: number;
  packagingCost: number;
  fixedStoreCost: number;
  cmTotal: number;
  refundRatePct: number;
  cmPerOrder: number;
}

export interface DeliveryBucketRow {
  bucket: string;
  nightOrders: number;
  dayOrders: number;
  nightSharePct: number;
  daySharePct: number;
}

export interface CustomerCohortRow {
  bucket: string;
  nightCustomers: number;
  dayCustomers: number;
  nightSharePct: number;
  daySharePct: number;
}

export interface ExperimentGroupMetrics {
  group: "free_delivery" | "control";
  label: string;
  assignedUsers: number;
  activeNightUsers: number;
  assignedWithAnyOrders: number;
  zeroNightOrderUsers: number;
  zeroAnyOrderUsers: number;
  nightOrders: number;
  dayOrders: number;
  nightOrdersPerAssignedUser: number;
  nightOrdersPerActiveUser: number;
  conversionRatePct: number;
  nightGmv: number;
  nightDiscountTotal: number;
  nightRefundGmv: number;
  nightRefundRatePct: number;
  nightAov: number;
  nightOnTimePct: number;
  nightDeliveryFeeTotal: number;
  nightCmTotal: number;
  nightCmPerOrder: number;
  nightRepeatRatePct: number;
}

export interface ExperimentAudit {
  hasExperimentFile: boolean;
  experimentFileName: string;
  rawExperimentRows: number;
  duplicateAssignmentRowsRemoved: number;
  conflictingGroupIds: number;
  invalidGroupRows: number;
  missingCustomerIdRows: number;
  totalUniqueAssignedUsers: number;
  assignedWithNightOrders: number;
  assignedWithAnyOrders: number;
  assignedWithNoOrders: number;
  unassignedOrderCustomers: number;
  unassignedNightOrders: number;
  rawLabelBreakdown: Array<{ rawLabel: string; mappedGroup: string; count: number }>;
  srmObservedFreePct: number;
  srmChiSquare: number;
  srmWarning: boolean;
}

export interface ExperimentSummary {
  hasExperimentData: boolean;
  audit: ExperimentAudit;
  freeDelivery: ExperimentGroupMetrics;
  control: ExperimentGroupMetrics;
  liftPct: number;
  conversionLiftPct: number;
  conversionDiffPp: number;
  conversionZScore: number;
  conversionPValueApprox: number;
  conversionStatisticallySignificant: boolean;
  ordersPerActiveUserLiftPct: number;
  zScore: number;
  pValueApprox: number;
  statisticallySignificant: boolean;
  incrementalOrdersPerUser: number;
  weeklyExperiment: Array<{
    week: number;
    label: string;
    freeOrders: number;
    controlOrders: number;
    freeDeliveryOrdersPerUser: number;
    controlOrdersPerUser: number;
    freeConvPct: number;
    controlConvPct: number;
    liftPct: number;
  }>;
  cityExperiment: Array<{
    city: string;
    freeDeliveryOrders: number;
    controlOrders: number;
    freeDeliveryUsers: number;
    controlUsers: number;
    freeActiveNightUsers: number;
    controlActiveNightUsers: number;
    freeRate: number;
    controlRate: number;
    freeConvPct: number;
    controlConvPct: number;
    convLiftPct: number;
    liftPct: number;
  }>;
}

export interface RiderTierRow {
  bucket: string;
  count: number;
  orders: number;
  onTimePct: number;
  avgDeliveredMin: number;
}

export interface BusinessQuestionResult {
  number: number;
  shortTitle: string;
  question: string;
  answerHeadline: string;
  answerSubtext: string;
  rawMetric: string;
  formula: string;
  sqlQuery: string;
  pandasQuery: string;
  insight: string;
  category: "Data Quality" | "Growth & Revenue" | "Operations & SLA" | "Unit Economics" | "Customer" | "Experiment";
  breakdown?: Array<{ label: string; value: string; note?: string }>;
}

export interface CustomerMatchAudit {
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
  totalUniqueCustomersInFile: number;
  nonTestCustomersInFile: number;
  matchedCustomersWithOrders: number;
  unmatchedCustomersNoOrders: number;
  unmatchedCustomersAllWeeks: number;
  unmatchedOrderCustomerIds: number;
  unmatchedOrdersCount: number;
  ordersWithMissingCustomerId: number;
  matchRateOrdersPct: number;
  matchRateCustomersPct: number;
  // Overall (Day + Night combined) unique & repeat counts from filtered cleaned orders
  totalActiveCustomers: number;
  uniqueOneTimeCustomers: number;
  repeatCustomers: number;
  repeatRatePct: number;
  // Night & Day breakdown
  nightActiveCustomers: number;
  nightUniqueOneTimeCustomers: number;
  nightRepeatCustomers: number;
  nightRepeatRatePct: number;
  dayActiveCustomers: number;
  dayUniqueOneTimeCustomers: number;
  dayRepeatCustomers: number;
  dayRepeatRatePct: number;
  // Sample unmatched records (bounded for UI performance)
  sampleUnmatchedInFile: Array<{
    customerId: string;
    city: string;
    segment: string;
    signupDate: string;
    isTest: boolean;
  }>;
  sampleUnmatchedInOrders: Array<{
    customerId: string;
    city: string;
    totalOrders: number;
    nightOrders: number;
    dayOrders: number;
    gmv: number;
    netGmv: number;
    firstOrderDateIst: string;
    lastOrderDateIst: string;
  }>;
}

export interface CustomerOrderSummaryRow {
  customerId: string;
  city: string;
  segment: string;
  signupDate: string;
  matchStatus: "Matched" | "Missing in customers.csv" | "No customers.csv";
  experimentGroup: "Free Delivery" | "Control" | "Unassigned";
  totalOrders: number;
  nightOrders: number;
  dayOrders: number;
  nightSharePct: number;
  gmv: number;
  discount: number;
  deliveryFee: number;
  refundGmv: number;
  netGmv: number;
  aov: number;
  onTimePct: number;
  isRepeat: boolean;
  isNightRepeat: boolean;
  firstOrderDateIst: string;
  lastOrderDateIst: string;
}

export interface CustomerSegmentRow {
  segment: string;
  customersInFile: number;
  activeCustomers: number;
  repeatCustomers: number;
  repeatRatePct: number;
  nightCustomers: number;
  nightRepeatRatePct: number;
  orders: number;
  nightOrders: number;
  netGmv: number;
  aov: number;
}

export interface CustomerSignupCohortRow {
  month: string;
  customersInFile: number;
  activeCustomers: number;
  repeatCustomers: number;
  repeatRatePct: number;
  nightOrders: number;
  netGmv: number;
}

export interface CustomerAnalyticsData {
  audit: CustomerMatchAudit;
  topCustomers: CustomerOrderSummaryRow[];
  totalSummaryRowsAvailable: number;
  segments: CustomerSegmentRow[];
  signupCohorts: CustomerSignupCohortRow[];
  overallCohorts: Array<{
    bucket: string;
    customers: number;
    sharePct: number;
  }>;
}

export interface StoreMatchAudit {
  hasStoresFile: boolean;
  storesFileName: string;
  hasNightEnabledColumn: boolean;
  hasStoreNameColumn: boolean;
  hasLaunchDateColumn: boolean;
  rawStoreRows: number;
  duplicateStoreIdsRemoved: number;
  missingStoreIdRows: number;
  totalStoresInFile: number;
  totalStoresInScope: number;
  nightEnabledStoresInScope: number;
  dayOnlyStoresInScope: number;
  matchedStoresWithOrders: number;
  unmatchedStoresNoOrders: number;
  unmatchedStoresAllWeeks: number;
  unmatchedOrderStoreIds: number;
  unmatchedOrdersCount: number;
  ordersWithMissingStoreId: number;
  matchRateOrdersPct: number;
  matchRateStoresPct: number;
  avgOrdersPerStore: number;
  avgOrdersPerActiveStore: number;
  avgNightOrdersPerNightStore: number;
}

export interface StorePerformanceRow {
  storeId: string;
  storeName: string;
  city: string;
  nightEnabled: boolean;
  nightLaunchDate: string;
  inStoresCsv: boolean;
  matchStatus: "Matched" | "No orders in window" | "Missing in stores.csv" | "No stores.csv";
  totalOrders: number;
  nightOrders: number;
  dayOrders: number;
  nightSharePct: number;
  gmv: number;
  refundGmv: number;
  netGmv: number;
  aov: number;
  onTimePct: number;
  nightOnTimePct: number;
  avgDeliveredMin: number;
  refundRatePct: number;
  storeNights: number;
  activeStoreNights: number;
  zeroOrderStoreNights: number;
  ordersPerStoreNight: number;
  nightStoreCost: number;
  nightCmTotal: number;
  nightCmPerOrder: number;
  dayCmPerOrder: number;
  hasOrdersAllWeeks: boolean;
  firstOrderDateIst: string;
  lastOrderDateIst: string;
}

export interface StoreAnalyticsData {
  audit: StoreMatchAudit;
  stores: StorePerformanceRow[];
  topStores: StorePerformanceRow[];
  lowStores: StorePerformanceRow[];
  unmatchedInFile: StorePerformanceRow[];
  unmatchedInOrders: StorePerformanceRow[];
}

export interface RiderMatchAudit {
  hasRidersFile: boolean;
  ridersFileName: string;
  hasRiderNameColumn: boolean;
  hasVehicleColumn: boolean;
  hasShiftColumn: boolean;
  hasCityColumn: boolean;
  rawRiderRows: number;
  duplicateRiderIdsRemoved: number;
  missingRiderIdRows: number;
  totalUniqueRidersInFile: number;
  totalActiveRidersInWindow: number;
  matchedRidersWithOrders: number;
  unmatchedRidersNoOrders: number;
  unmatchedRidersAllWeeks: number;
  unmatchedOrderRiderIds: number;
  unmatchedOrdersCount: number;
  ordersWithMissingRiderId: number;
  matchRateOrdersPct: number;
  matchRateRidersPct: number;
  avgOrdersPerActiveRider: number;
  avgOrdersPerTotalRider: number;
  nightActiveRiders: number;
  dayActiveRiders: number;
  avgDeliveryMinOverall: number;
  avgDeliveryMinNight: number;
  avgDeliveryMinDay: number;
  sampleUnmatchedInFile: Array<{
    riderId: string;
    riderName: string;
    city: string;
    vehicleType: string;
    shift: string;
    status: string;
    joinedDate: string;
    hasOrdersAllWeeks: boolean;
  }>;
  sampleUnmatchedInOrders: Array<{
    riderId: string;
    city: string;
    totalOrders: number;
    nightOrders: number;
    dayOrders: number;
    avgDeliveredMin: number;
    onTimePct: number;
    firstOrderDateIst: string;
    lastOrderDateIst: string;
  }>;
}

export interface RiderPerformanceRow {
  riderId: string;
  riderName: string;
  city: string;
  vehicleType: string;
  shift: string;
  status: string;
  matchStatus: "Matched" | "No orders in window" | "Missing in riders.csv" | "No riders.csv";
  totalOrders: number;
  nightOrders: number;
  dayOrders: number;
  nightSharePct: number;
  avgDeliveredMin: number;
  nightAvgDeliveredMin: number;
  dayAvgDeliveredMin: number;
  avgPromisedMin: number;
  onTimePct: number;
  nightOnTimePct: number;
  dayOnTimePct: number;
  totalRiderCost: number;
  avgCostPerOrder: number;
  refundOrders: number;
  refundRatePct: number;
  firstOrderDateIst: string;
  lastOrderDateIst: string;
}

export interface RiderAnalyticsData {
  audit: RiderMatchAudit;
  topRiders: RiderPerformanceRow[];
  riders: RiderPerformanceRow[];
  totalSummaryRowsAvailable: number;
  nightVsDayRiders: Array<{
    window: "Night (00:00–04:00 IST)" | "Day (04:00–24:00 IST)";
    activeRiders: number;
    orders: number;
    avgOrdersPerRider: number;
    avgDeliveredMin: number;
    onTimePct: number;
    avgCostPerOrder: number;
    refundRatePct: number;
  }>;
  riderOrderDistribution: Array<{
    bucket: string;
    riders: number;
    orders: number;
  }>;
}

export interface RiderCostAudit {
  hasCostRiderFile: boolean;
  fileName: string;
  hasCityColumn: boolean;
  rawRows: number;
  duplicateRowsRemoved: number;
  invalidRows: number;
  uniqueRates: number;
  hoursCovered: number;
  missingHours: number[];
  ordersMatchedExplicit: number;
  ordersMatchedCityHour: number;
  ordersMatchedHour: number;
  ordersFallbackDefault: number;
}

export interface AnalyticsSnapshot {
  isReady: boolean;
  generatedAt: string;
  appliedFilters: FilterState;
  costConfig: CostSheetConfig;
  riderCostsByHour: RiderCostRow[];
  riderCostAudit: RiderCostAudit;
  cleaning: CleaningAuditStats;
  availableCities: string[];
  availableWeeks: number[];
  kpis: KpiSummary;
  cities: CityMetricRow[];
  weekly: WeeklySeriesRow[];
  hourly: HourlySeriesRow[];
  deliveryBuckets: DeliveryBucketRow[];
  customerCohorts: CustomerCohortRow[];
  customerAnalytics: CustomerAnalyticsData;
  storeAnalytics: StoreAnalyticsData;
  riderAnalytics: RiderAnalyticsData;
  experiment: ExperimentSummary;
  riderTiers: RiderTierRow[];
  promoBreakdown: Array<{
    promoCode: string;
    orders: number;
    nightOrders: number;
    gmv: number;
    discount: number;
    discountRatePct: number;
  }>;
  questions: BusinessQuestionResult[];
  files: UploadedFileMeta[];
  questionsMarkdown: string;
  readmeMarkdown: string;
  storeNightBreakdown: {
    storesWithZeroNightOrders: number;
    storesWithNightOrders: number;
    totalNightEnabledStores: number;
    avgOrdersPerStoreNight: number;
    fixedCostPerNightOrder: number;
    zeroOrderStoreNightCost: number;
  };
}

export interface WorkerProgressMessage {
  type: "progress";
  stage: string;
  percent: number;
  detail?: string;
}

export interface WorkerReadyMessage {
  type: "ready";
  snapshot: AnalyticsSnapshot;
  isRestore?: boolean;
}

export interface WorkerErrorMessage {
  type: "error";
  message: string;
}

export type WorkerOutboundMessage =
  | WorkerProgressMessage
  | WorkerReadyMessage
  | WorkerErrorMessage;
