import type { CostSheetConfig, UploadedFileMeta } from "../types/analytics";

function normHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/^\ufeff/, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function findColumn(
  headers: string[],
  candidates: string[],
  excludeSubstrings: string[] = []
): string | null {
  const map = new Map<string, string>();
  for (const h of headers) {
    map.set(normHeader(h), h);
  }
  for (const c of candidates) {
    const exact = map.get(normHeader(c));
    if (exact) return exact;
  }
  // partial contains fallback (skip excluded substrings)
  const excl = excludeSubstrings.map(normHeader);
  for (const c of candidates) {
    const nc = normHeader(c);
    for (const [nh, orig] of map.entries()) {
      if (excl.some((e) => e && nh.includes(e))) continue;
      if (nh.includes(nc)) return orig;
    }
  }
  return null;
}

export function detectFileRole(fileName: string): UploadedFileMeta["role"] {
  const lower = fileName.toLowerCase().split("/").pop() || fileName.toLowerCase();
  if (lower.includes("question")) return "questions";
  if (lower.includes("readme")) return "readme";
  if (lower.includes("cost_sheet") || (lower.includes("cost") && lower.endsWith(".json"))) {
    return "cost_sheet";
  }
  if (lower.includes("cost_rider") || (lower.includes("rider") && lower.includes("cost"))) {
    return "cost_rider";
  }
  if (lower.includes("experiment") || lower.includes("assignment") || lower.includes("ab_test")) {
    return "experiment";
  }
  if (lower.includes("order")) return "orders";
  if (lower.includes("customer") || lower.includes("user")) return "customers";
  if (lower.includes("store") || lower.includes("dark_store") || lower.includes("hub")) {
    return "stores";
  }
  if (lower.includes("rider") || lower.includes("driver") || lower.includes("courier")) {
    return "riders";
  }
  return "other";
}

export function detectOrderColumns(headers: string[]) {
  return {
    orderId: findColumn(headers, ["order_id", "orderid", "id", "order_no", "order_number"]),
    customerId: findColumn(headers, ["customer_id", "user_id", "cust_id", "customerid", "userid"]),
    storeId: findColumn(headers, ["store_id", "dark_store_id", "hub_id", "storeid"]),
    riderId: findColumn(headers, ["rider_id", "courier_id", "driver_id", "riderid"]),
    timestamp: findColumn(headers, [
      "order_ts",
      "order_timestamp",
      "placed_at",
      "created_at",
      "order_time",
      "order_datetime",
      "timestamp",
      "ts",
      "order_date",
    ]),
    timezone: findColumn(headers, ["timezone", "tz", "time_zone", "ts_tz", "timestamp_tz"]),
    sourceSystem: findColumn(headers, ["source_system", "source", "system", "origin_system", "ingestion_source", "platform"]),
    city: findColumn(headers, ["city", "city_name", "location", "market"]),
    status: findColumn(headers, ["status", "order_status", "state"]),
    gmv: findColumn(
      headers,
      ["gmv", "order_gmv", "gross_amount", "subtotal", "item_total", "order_value", "amount", "basket_value"],
      ["refund", "discount", "rider", "delivery_fee", "packaging", "net_"]
    ),
    discount: findColumn(headers, ["discount", "discount_amount", "promo_discount", "disc"]),
    deliveryFee: findColumn(headers, ["delivery_fee", "del_fee", "shipping_fee", "fee"]),
    promoCode: findColumn(headers, ["promo_code", "coupon_code", "promo", "coupon"]),
    promisedMin: findColumn(headers, ["promised_minutes", "promised_min", "eta_minutes", "sla_minutes", "promised_eta", "promised_mins"]),
    deliveredMin: findColumn(headers, ["delivered_minutes", "delivered_min", "actual_minutes", "actual_delivery_minutes", "delivery_time_min", "delivered_mins", "actual_mins"]),
    isTest: findColumn(headers, ["is_test", "test_order", "test_flag", "is_internal", "debug"]),
    riderCost: findColumn(headers, ["rider_cost", "delivery_cost"]),
    refundAmount: findColumn(headers, ["refund_amount", "refund_gmv"]),
    experimentGroup: findColumn(headers, ["experiment_group", "variant", "ab_group", "exp_group"]),
  };
}

export function detectStoreColumns(headers: string[]) {
  return {
    storeId: findColumn(headers, ["store_id", "dark_store_id", "hub_id", "id"]),
    city: findColumn(headers, ["city", "city_name"]),
    nightEnabled: findColumn(headers, [
      "night_enabled",
      "is_night_enabled",
      "night_delivery",
      "night_owl",
      "is_night_owl",
      "night_open",
      "night_mode",
      "late_night",
      "midnight_delivery",
      "serves_night",
      "open_24x7",
      "supports_night",
      "is_night_store",
      "open_night",
      "has_night_shift",
      "night_active",
      "night_ops",
    ]),
    nightLaunchDate: findColumn(headers, [
      "night_launch_date",
      "night_start_date",
      "launch_date",
      "opened_at",
      "open_date",
    ]),
    storeName: findColumn(headers, ["store_name", "name", "hub_name"]),
  };
}

export function detectCustomerColumns(headers: string[]) {
  return {
    customerId: findColumn(headers, ["customer_id", "user_id", "cust_id", "id"]),
    city: findColumn(headers, ["city", "city_name"]),
    isTest: findColumn(headers, ["is_test", "test_user", "test_account", "internal"]),
    signupDate: findColumn(headers, ["signup_date", "created_at", "joined_at", "registration_date"]),
    segment: findColumn(headers, ["segment", "tier", "cohort"]),
  };
}

export function detectExperimentColumns(headers: string[]) {
  return {
    customerId: findColumn(headers, ["customer_id", "user_id", "cust_id", "id"]),
    group: findColumn(headers, ["group", "variant", "experiment_group", "arm", "treatment", "assignment", "bucket"]),
  };
}

export function detectCostRiderColumns(headers: string[]) {
  return {
    hour: findColumn(headers, ["hour", "hour_ist", "hr", "order_hour", "time_hour"]),
    cost: findColumn(headers, ["rider_cost", "cost_per_order", "cost", "cost_inr", "rider_payout", "payout", "fee"]),
    city: findColumn(headers, ["city", "city_name"]),
  };
}

export function detectRiderColumns(headers: string[]) {
  return {
    riderId: findColumn(headers, ["rider_id", "driver_id", "courier_id", "partner_id", "id"]),
    riderName: findColumn(headers, ["rider_name", "driver_name", "name", "full_name"]),
    city: findColumn(headers, ["city", "city_name", "location"]),
    vehicleType: findColumn(headers, ["vehicle_type", "vehicle", "mode", "fleet_type"]),
    shift: findColumn(headers, ["shift", "preferred_shift", "shift_type", "slot"]),
    status: findColumn(headers, ["status", "active_status", "is_active", "state"]),
    joinedDate: findColumn(headers, ["joined_date", "join_date", "onboarded_at", "created_at", "signup_date"]),
  };
}

export const DEFAULT_COST_SHEET: CostSheetConfig = {
  grossMarginRate: 0.22,
  packagingCostPerOrder: 7,
  nightStoreCostPerNight: 2300,
  defaultRiderCostPerOrder: 32,
  nightStartHour: 0,
  nightEndHour: 4,
  launchDateIst: "2026-09-28",
};

function findNumericInObject(
  obj: Record<string, unknown>,
  patterns: string[]
): number | null {
  const flat: Array<[string, unknown]> = [];
  const walk = (o: Record<string, unknown>, prefix = "") => {
    for (const [k, v] of Object.entries(o)) {
      const fullKey = prefix ? `${prefix}_${k}` : k;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        walk(v as Record<string, unknown>, fullKey);
      } else {
        flat.push([normHeader(fullKey), v]);
      }
    }
  };
  walk(obj);

  for (const pat of patterns) {
    const np = normHeader(pat);
    for (const [k, v] of flat) {
      if (k === np) {
        const num = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.-]/g, ""));
        if (Number.isFinite(num)) return num;
      }
    }
  }
  for (const pat of patterns) {
    const np = normHeader(pat);
    for (const [k, v] of flat) {
      if (k.includes(np)) {
        const num = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.-]/g, ""));
        if (Number.isFinite(num)) return num;
      }
    }
  }
  return null;
}

export function parseCostSheetJson(
  rawJson: Record<string, unknown>,
  fileName: string
): CostSheetConfig {
  let gm = findNumericInObject(rawJson, [
    "gross_margin_pct",
    "gross_margin_rate",
    "gross_margin",
    "margin_pct",
    "margin_rate",
    "margin",
  ]);
  if (gm !== null && gm > 1) {
    gm = gm / 100;
  }

  const pkg = findNumericInObject(rawJson, [
    "packaging_cost_per_order",
    "packaging_cost",
    "packaging_inr",
    "packaging",
    "pack_cost",
  ]);

  const nightStore = findNumericInObject(rawJson, [
    "night_store_cost_per_night",
    "night_store_cost",
    "store_night_cost",
    "fixed_night_cost",
    "night_fixed_cost",
    "store_cost_per_night",
  ]);

  const riderDefault = findNumericInObject(rawJson, [
    "default_rider_cost",
    "rider_cost_per_order",
    "rider_cost",
  ]);

  return {
    grossMarginRate: gm !== null && gm > 0 && gm <= 1 ? gm : DEFAULT_COST_SHEET.grossMarginRate,
    packagingCostPerOrder: pkg !== null && pkg >= 0 ? pkg : DEFAULT_COST_SHEET.packagingCostPerOrder,
    nightStoreCostPerNight:
      nightStore !== null && nightStore >= 0
        ? nightStore
        : DEFAULT_COST_SHEET.nightStoreCostPerNight,
    defaultRiderCostPerOrder:
      riderDefault !== null && riderDefault >= 0
        ? riderDefault
        : DEFAULT_COST_SHEET.defaultRiderCostPerOrder,
    nightStartHour: 0,
    nightEndHour: 4,
    launchDateIst: "2026-09-28",
    sourceFileName: fileName,
    rawJson,
  };
}

export function isTruthyFlag(val: string | undefined | null): boolean {
  if (!val) return false;
  const s = val.trim().toLowerCase();
  return s === "1" || s === "true" || s === "yes" || s === "y" || s === "t";
}

export function isNightStoreEnabledFlag(val: string | undefined | null): boolean {
  if (!val) return false;
  if (isTruthyFlag(val)) return true;
  const s = val.trim().toLowerCase();
  return (
    s === "enabled" ||
    s === "active" ||
    s === "open" ||
    s === "on" ||
    s === "24x7" ||
    s === "24/7" ||
    s === "night" ||
    s === "night_enabled" ||
    s === "00:00-04:00" ||
    s === "00:00–04:00"
  );
}

export function getTestOrderReason(params: {
  isTestFlag?: string;
  orderId?: string;
  customerId?: string;
  storeId?: string;
  promoCode?: string;
  status?: string;
  city?: string;
  testCustomers: Set<string>;
}): string | null {
  if (isTruthyFlag(params.isTestFlag)) return "is_test column flag";
  if (params.customerId && params.testCustomers.has(params.customerId.trim())) {
    return "test customer in customers.csv";
  }
  const st = (params.status || "").trim().toUpperCase();
  if (st === "TEST" || st === "TEST_ORDER" || st === "INTERNAL") {
    return `status = ${st}`;
  }
  const testPattern = /(^test[-_]|[-_]test$|\btest\b|\bqa[-_]|[-_]qa$|\bdummy\b|internal[-_]?test|testuser|teststore|testord)/i;
  if (params.orderId && testPattern.test(params.orderId.trim())) {
    return "test pattern in order_id";
  }
  if (params.customerId && testPattern.test(params.customerId.trim())) {
    return "test pattern in customer_id";
  }
  if (params.storeId && testPattern.test(params.storeId.trim())) {
    return "test pattern in store_id";
  }
  if (params.promoCode && /^(test|qa|internal|debug)/i.test(params.promoCode.trim())) {
    return "test promo code";
  }
  if (params.city && /^test$/i.test(params.city.trim())) {
    return "test city value";
  }
  return null;
}

export function isTestOrderRow(params: {
  isTestFlag?: string;
  orderId?: string;
  customerId?: string;
  storeId?: string;
  promoCode?: string;
  status?: string;
  city?: string;
  testCustomers: Set<string>;
}): boolean {
  return getTestOrderReason(params) !== null;
}
