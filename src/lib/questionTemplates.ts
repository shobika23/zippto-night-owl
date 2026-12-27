import type {
  BusinessQuestionResult,
  CityMetricRow,
  CleaningAuditStats,
  CostSheetConfig,
  ExperimentSummary,
  KpiSummary,
} from "../types/analytics";
import { formatINR, formatINRCompact, formatNumber, formatPct } from "./formatters";

export function buildAll12Questions(params: {
  cleaning: CleaningAuditStats;
  kpis: KpiSummary;
  cities: CityMetricRow[];
  experiment: ExperimentSummary;
  costConfig: CostSheetConfig;
}): BusinessQuestionResult[] {
  const { cleaning, kpis, cities, experiment, costConfig } = params;
  const gmPct = Math.round(costConfig.grossMarginRate * 1000) / 10;
  const pkg = costConfig.packagingCostPerOrder;
  const storeCost = costConfig.nightStoreCostPerNight;
  const launchDate = costConfig.launchDateIst;

  const sortedCitiesByNetGmv = [...cities].sort((a, b) => b.netGmv - a.netGmv);
  const topCity = sortedCitiesByNetGmv[0];
  const nightCities = cities.filter((c) => c.nightOrders > 0);
  const worstNightCity =
    nightCities.length > 0
      ? [...nightCities].sort((a, b) => a.nightCmPerOrder - b.nightCmPerOrder)[0]
      : null;

  const orderMappings = cleaning.detectedMappings.orders;
  const colOrderId = orderMappings.orderId || "order_id";
  const colCustomerId = orderMappings.customerId || "customer_id";
  const colStoreId = orderMappings.storeId || "store_id";
  const colTs = orderMappings.timestamp || "order_ts";
  const colGmv = orderMappings.gmv || "gmv";
  const colDiscount = orderMappings.discount || "discount";
  const colFee = orderMappings.deliveryFee || "delivery_fee";
  const colPromised = orderMappings.promisedMin || "promised_minutes";
  const colDelivered = orderMappings.deliveredMin || "delivered_minutes";
  const colSource = orderMappings.sourceSystem || "source_system";

  return [
    {
      number: 1,
      shortTitle: "Delivered Orders (All 16 Weeks)",
      question:
        "How many delivered orders are there after cleaning (all 16 weeks)?",
      answerHeadline: formatNumber(cleaning.cleanedDeliveredOrders),
      answerSubtext: `From ${formatNumber(cleaning.rawOrderRows)} raw rows (${formatPct(
        cleaning.rawOrderRows > 0
          ? (cleaning.cleanedDeliveredOrders / cleaning.rawOrderRows) * 100
          : 0,
        1
      )} retention)`,
      rawMetric: `${cleaning.cleanedDeliveredOrders}`,
      category: "Data Quality",
      formula:
        "COUNT(DISTINCT order_id) WHERE status = 'DELIVERED' AND is_test = FALSE AND row_dedup_rank = 1",
      sqlQuery: `SELECT COUNT(*) AS delivered_orders
FROM cleaned_orders
WHERE status = 'DELIVERED'
  AND is_test = FALSE;`,
      pandasQuery: `delivered = clean_orders[
    (clean_orders["status"].str.upper() == "DELIVERED")
    & (~clean_orders["is_test"])
]
answer_q1 = delivered["${colOrderId}"].nunique()`,
      insight: `After removing ${formatNumber(
        cleaning.duplicateRowsRemoved
      )} duplicate rows, ${formatNumber(
        cleaning.testRowsRemoved
      )} test rows, ${formatNumber(
        cleaning.nonDeliveredExcluded
      )} non-delivered rows, and separating ${formatNumber(
        cleaning.refundRowsLinked
      )} linked refund rows, exactly ${formatNumber(
        cleaning.cleanedDeliveredOrders
      )} valid delivered orders remain across ${cleaning.totalWeeks} weeks.`,
      breakdown: [
        { label: "Raw rows loaded", value: formatNumber(cleaning.rawOrderRows) },
        { label: "Duplicates removed", value: formatNumber(cleaning.duplicateRowsRemoved) },
        { label: "Test rows removed", value: formatNumber(cleaning.testRowsRemoved) },
        { label: "Non-delivered excluded", value: formatNumber(cleaning.nonDeliveredExcluded) },
        { label: "Linked refund rows", value: formatNumber(cleaning.refundRowsLinked) },
        { label: "Cleaned delivered orders", value: formatNumber(cleaning.cleanedDeliveredOrders) },
      ],
    },
    {
      number: 2,
      shortTitle: "Net GMV by City (Since Launch)",
      question:
        "What is the net GMV (GMV minus refunds) by city since launch? Rank the cities.",
      answerHeadline: topCity ? `${topCity.city}: ${formatINRCompact(topCity.netGmv)}` : "—",
      answerSubtext: `Total post-launch net GMV: ${formatINR(kpis.netGmv)} across ${sortedCitiesByNetGmv.length} cities`,
      rawMetric: sortedCitiesByNetGmv
        .map((c, idx) => `#${idx + 1} ${c.city} (${formatINR(c.netGmv)})`)
        .join("; "),
      category: "Growth & Revenue",
      formula:
        "Net GMV(city) = SUM(GMV of delivered orders since launch) − SUM(ABS(refund GMV linked by order_id))",
      sqlQuery: `SELECT
  o.city_clean AS city,
  SUM(o.${colGmv}) AS gross_gmv,
  COALESCE(SUM(ABS(r.${colGmv})), 0) AS refunded_gmv,
  SUM(o.${colGmv}) - COALESCE(SUM(ABS(r.${colGmv})), 0) AS net_gmv,
  RANK() OVER (ORDER BY SUM(o.${colGmv}) - COALESCE(SUM(ABS(r.${colGmv})), 0) DESC) AS city_rank
FROM cleaned_delivered_orders o
LEFT JOIN cleaned_refunds r ON o.${colOrderId} = r.${colOrderId}
WHERE o.order_ts_ist >= '${launchDate} 00:00:00'
GROUP BY o.city_clean
ORDER BY net_gmv DESC;`,
      pandasQuery: `post = delivered[delivered["order_ts_ist"] >= "${launchDate}"]
ref_agg = refunds.groupby("${colOrderId}")["${colGmv}"].apply(lambda s: s.abs().sum())
post = post.assign(refund_gmv=post["${colOrderId}"].map(ref_agg).fillna(0))
city_net_gmv = (
    post.groupby("city_clean")
    .agg(gross_gmv=("${colGmv}", "sum"), refund_gmv=("refund_gmv", "sum"))
    .assign(net_gmv=lambda d: d["gross_gmv"] - d["refund_gmv"])
    .sort_values("net_gmv", ascending=False)
)`,
      insight: topCity
        ? `${topCity.city} ranks #1 with ${formatINR(topCity.netGmv)} net GMV (${formatPct(
            kpis.netGmv > 0 ? (topCity.netGmv / kpis.netGmv) * 100 : 0,
            1
          )} of total), after deducting ${formatINR(topCity.refundGmv)} in linked refunds. Total net GMV across all active cities since ${launchDate} is ${formatINR(kpis.netGmv)}.`
        : "No city data available for the active filter selection.",
      breakdown: sortedCitiesByNetGmv.map((c, i) => ({
        label: `#${i + 1} ${c.city}`,
        value: formatINR(c.netGmv),
        note: `Gross ${formatINRCompact(c.gmv)} · Refunds ${formatINRCompact(c.refundGmv)}`,
      })),
    },
    {
      number: 3,
      shortTitle: "Night Order Share %",
      question: "What share of orders since launch are night orders (%)?",
      answerHeadline: formatPct(kpis.nightOrderSharePct, 2),
      answerSubtext: `${formatNumber(kpis.nightOrders)} night orders of ${formatNumber(kpis.totalOrders)} total orders`,
      rawMetric: `${kpis.nightOrderSharePct.toFixed(2)}%`,
      category: "Growth & Revenue",
      formula:
        "Night Order Share % = (Orders placed 00:00–03:59 IST / Total delivered orders since launch) × 100",
      sqlQuery: `SELECT
  COUNT(*) AS total_orders,
  SUM(CASE WHEN EXTRACT(HOUR FROM order_ts_ist) >= 0 AND EXTRACT(HOUR FROM order_ts_ist) < 4 THEN 1 ELSE 0 END) AS night_orders,
  100.0 * SUM(CASE WHEN EXTRACT(HOUR FROM order_ts_ist) < 4 THEN 1 ELSE 0 END) / COUNT(*) AS night_share_pct
FROM cleaned_delivered_orders
WHERE order_ts_ist >= '${launchDate} 00:00:00';`,
      pandasQuery: `post = delivered[delivered["order_ts_ist"] >= "${launchDate}"]
is_night = post["order_ts_ist"].dt.hour.between(0, 3)
night_share_pct = is_night.mean() * 100`,
      insight: `Since ${launchDate}, ${formatPct(
        kpis.nightOrderSharePct,
        2
      )} of delivered orders (${formatNumber(
        kpis.nightOrders
      )} out of ${formatNumber(
        kpis.totalOrders
      )}) occurred in the 00:00–04:00 IST night window, generating ${formatINRCompact(
        kpis.nightGmv
      )} in gross GMV.`,
    },
    {
      number: 4,
      shortTitle: "Average Order Value (Night vs Day)",
      question:
        "What is the average order value (GMV) of night orders and of day orders since launch?",
      answerHeadline: `Night ${formatINR(kpis.nightAov, 2)} · Day ${formatINR(kpis.dayAov, 2)}`,
      answerSubtext: `Night vs Day delta: ${
        kpis.nightAov >= kpis.dayAov ? "+" : "-"
      }${formatINR(Math.abs(kpis.nightAov - kpis.dayAov), 2)} (${formatPct(
        kpis.dayAov > 0 ? ((kpis.nightAov - kpis.dayAov) / kpis.dayAov) * 100 : 0,
        1
      )})`,
      rawMetric: `Night: ${formatINR(kpis.nightAov, 2)} | Day: ${formatINR(kpis.dayAov, 2)}`,
      category: "Growth & Revenue",
      formula: "AOV(window) = SUM(GMV of delivered orders) / COUNT(delivered orders)",
      sqlQuery: `SELECT
  CASE WHEN EXTRACT(HOUR FROM order_ts_ist) < 4 THEN 'night' ELSE 'day' END AS time_window,
  COUNT(*) AS orders,
  SUM(${colGmv}) AS total_gmv,
  AVG(${colGmv}) AS aov
FROM cleaned_delivered_orders
WHERE order_ts_ist >= '${launchDate} 00:00:00'
GROUP BY 1;`,
      pandasQuery: `post = delivered[delivered["order_ts_ist"] >= "${launchDate}"].copy()
post["window"] = np.where(post["order_ts_ist"].dt.hour < 4, "night", "day")
aov = post.groupby("window")["${colGmv}"].mean()`,
      insight: `Night basket sizes average ${formatINR(
        kpis.nightAov,
        2
      )} versus ${formatINR(kpis.dayAov, 2)} during day hours — a ${
        kpis.nightAov >= kpis.dayAov ? "higher" : "lower"
      } basket by ${formatINR(Math.abs(kpis.nightAov - kpis.dayAov), 2)} per order, which directly impacts gross margin dollars available to absorb fixed night store costs.`,
    },
    {
      number: 5,
      shortTitle: "On-Time Delivery % (Night vs Day)",
      question:
        "What is the on-time % (delivered within the promised minutes) for night and for day orders since launch?",
      answerHeadline: `Night ${formatPct(kpis.nightOnTimePct, 2)} · Day ${formatPct(kpis.dayOnTimePct, 2)}`,
      answerSubtext: `Avg time: Night ${kpis.nightAvgDeliveredMin.toFixed(1)} min · Day ${kpis.dayAvgDeliveredMin.toFixed(1)} min`,
      rawMetric: `Night: ${kpis.nightOnTimePct.toFixed(2)}% | Day: ${kpis.dayOnTimePct.toFixed(2)}%`,
      category: "Operations & SLA",
      formula:
        "On-Time % = (COUNT(delivered_minutes <= promised_minutes) / COUNT(delivered orders)) × 100",
      sqlQuery: `SELECT
  CASE WHEN EXTRACT(HOUR FROM order_ts_ist) < 4 THEN 'night' ELSE 'day' END AS time_window,
  COUNT(*) AS orders,
  AVG(${colDelivered}) AS avg_delivered_min,
  AVG(${colPromised}) AS avg_promised_min,
  100.0 * AVG(CASE WHEN ${colDelivered} <= ${colPromised} THEN 1.0 ELSE 0.0 END) AS on_time_pct
FROM cleaned_delivered_orders
WHERE order_ts_ist >= '${launchDate} 00:00:00'
GROUP BY 1;`,
      pandasQuery: `post["is_on_time"] = post["${colDelivered}"] <= post["${colPromised}"]
on_time_pct = post.groupby("window")["is_on_time"].mean() * 100`,
      insight: `Night orders hit ${formatPct(
        kpis.nightOnTimePct,
        2
      )} on-time SLA compared to ${formatPct(
        kpis.dayOnTimePct,
        2
      )} during the day (${
        kpis.nightOnTimePct - kpis.dayOnTimePct >= 0 ? "+" : ""
      }${(kpis.nightOnTimePct - kpis.dayOnTimePct).toFixed(
        2
      )} pp difference). Average actual delivery time is ${kpis.nightAvgDeliveredMin.toFixed(
        1
      )} min at night vs ${kpis.dayAvgDeliveredMin.toFixed(1)} min during day.`,
    },
    {
      number: 6,
      shortTitle: "Contribution Margin / Order (Night vs Day)",
      question:
        "What is the contribution margin per order for night and for day orders since launch (net revenue after discounts, minus rider cost, packaging and night store cost, including store-nights with no orders)?",
      answerHeadline: `Night ${formatINR(kpis.nightCmPerOrder, 2)} · Day ${formatINR(kpis.dayCmPerOrder, 2)}`,
      answerSubtext: `Includes ${formatNumber(kpis.totalStoreNights)} store-nights (${formatNumber(kpis.zeroOrderStoreNights)} zero-order)`,
      rawMetric: `Night: ${formatINR(kpis.nightCmPerOrder, 2)} | Day: ${formatINR(kpis.dayCmPerOrder, 2)}`,
      category: "Unit Economics",
      formula: `Net Rev = ${gmPct}% × (GMV − Discount) + Delivery Fee | Night CM/Order = [Σ Net Rev − Σ Rider Cost − (₹${pkg} × Orders) − (${formatNumber(
        kpis.totalStoreNights
      )} store-nights × ₹${formatNumber(storeCost)})] / Night Orders`,
      sqlQuery: `WITH order_econ AS (
  SELECT
    o.${colOrderId},
    CASE WHEN EXTRACT(HOUR FROM o.order_ts_ist) < 4 THEN 'night' ELSE 'day' END AS time_window,
    (${costConfig.grossMarginRate} * (o.${colGmv} - o.${colDiscount}) + o.${colFee}) AS net_revenue,
    r.rider_cost,
    ${pkg} AS packaging_cost
  FROM cleaned_delivered_orders o
  JOIN cost_rider_by_hour r ON EXTRACT(HOUR FROM o.order_ts_ist) = r.hour
  WHERE o.order_ts_ist >= '${launchDate} 00:00:00'
),
night_fixed AS (
  SELECT COUNT(*) * ${storeCost} AS total_night_store_cost
  FROM stores s
  CROSS JOIN calendar_nights d
  WHERE s.night_enabled = TRUE
    AND d.night_date >= '${launchDate}'
)
SELECT
  time_window,
  COUNT(*) AS orders,
  (SUM(net_revenue) - SUM(rider_cost) - SUM(packaging_cost)
   - CASE WHEN time_window = 'night' THEN (SELECT total_night_store_cost FROM night_fixed) ELSE 0 END
  ) / COUNT(*) AS cm_per_order
FROM order_econ
GROUP BY time_window;`,
      pandasQuery: `post["net_rev"] = ${costConfig.grossMarginRate} * (post["${colGmv}"] - post["${colDiscount}"]) + post["${colFee}"]
post["rider_cost"] = post["hour_ist"].map(rider_cost_by_hour)
post["packaging"] = ${pkg}
store_nights = night_enabled_stores * post_launch_days  # includes zero-order nights
night_fixed_cost = store_nights * ${storeCost}
night_cm_per_order = (night["net_rev"].sum() - night["rider_cost"].sum() - night["packaging"].sum() - night_fixed_cost) / len(night)
day_cm_per_order = (day["net_rev"].sum() - day["rider_cost"].sum() - day["packaging"].sum()) / len(day)`,
      insight: `Fixed night store staffing/overhead (${formatNumber(
        kpis.totalStoreNights
      )} store-nights × ${formatINR(storeCost)} = ${formatINRCompact(
        kpis.nightStoreCost
      )}, including ${formatNumber(
        kpis.zeroOrderStoreNights
      )} zero-order store-nights) adds ${formatINR(
        kpis.nightOrders > 0 ? kpis.nightStoreCost / kpis.nightOrders : 0,
        2
      )} of fixed drag per night order. Night CM is ${formatINR(
        kpis.nightCmPerOrder,
        2
      )}/order vs Day CM ${formatINR(kpis.dayCmPerOrder, 2)}/order.`,
      breakdown: [
        { label: "Night gross GMV", value: formatINR(kpis.nightGmv) },
        { label: "Night discounts", value: `−${formatINR(kpis.nightDiscount)}` },
        {
          label: `Night gross margin (${gmPct}%)`,
          value: formatINR(kpis.nightGrossMarginRevenue),
          note: `${gmPct}% × (GMV − Discount)`,
        },
        { label: "Night delivery fees", value: formatINR(kpis.nightDeliveryFee) },
        { label: "Night net revenue", value: formatINR(kpis.nightNetRevenue) },
        { label: "Night rider cost", value: `−${formatINR(kpis.nightRiderCost)}` },
        {
          label: "Night packaging cost",
          value: `−${formatINR(kpis.nightPackagingCost)}`,
          note: `${formatNumber(kpis.nightOrders)} orders × ₹${pkg}`,
        },
        {
          label: "Night store fixed cost",
          value: `−${formatINR(kpis.nightStoreCost)}`,
          note: `${formatNumber(kpis.totalStoreNights)} store-nights (${formatNumber(kpis.zeroOrderStoreNights)} zero-order) × ₹${formatNumber(storeCost)}`,
        },
        { label: "Night CM total", value: formatINR(kpis.nightCmTotal) },
        { label: "Night CM / order", value: formatINR(kpis.nightCmPerOrder, 2) },
        { label: "Day net revenue", value: formatINR(kpis.dayNetRevenue) },
        {
          label: "Day rider + packaging cost",
          value: `−${formatINR(kpis.dayRiderCost + kpis.dayPackagingCost)}`,
          note: `Rider ${formatINR(kpis.dayRiderCost)} · Pkg ${formatINR(kpis.dayPackagingCost)}`,
        },
        { label: "Day CM total", value: formatINR(kpis.dayCmTotal) },
        { label: "Day CM / order", value: formatINR(kpis.dayCmPerOrder, 2) },
      ],
    },
    {
      number: 7,
      shortTitle: "Worst City (Night CM / Order)",
      question:
        "Which city has the most negative contribution margin per night order?",
      answerHeadline: worstNightCity
        ? `${worstNightCity.city}: ${formatINR(worstNightCity.nightCmPerOrder, 2)}`
        : "—",
      answerSubtext: worstNightCity
        ? `${formatNumber(worstNightCity.nightOrders)} night orders · ${formatNumber(
            worstNightCity.zeroOrderStoreNights
          )} zero-order store-nights`
        : "No night orders in current filter",
      rawMetric: worstNightCity
        ? `${worstNightCity.city} (${formatINR(worstNightCity.nightCmPerOrder, 2)}/order)`
        : "N/A",
      category: "Unit Economics",
      formula:
        "MIN_CITY( (Σ Night Net Rev − Σ Rider Cost − Night Packaging − Night Store Cost incl. zero-order nights) / Night Orders )",
      sqlQuery: `SELECT
  city,
  night_orders,
  (night_net_revenue - night_rider_cost - night_packaging_cost - night_store_cost) / NULLIF(night_orders, 0) AS night_cm_per_order
FROM city_night_unit_economics
ORDER BY night_cm_per_order ASC
LIMIT 1;`,
      pandasQuery: `city_econ["night_cm_per_order"] = (
    city_econ["night_net_rev"]
    - city_econ["night_rider_cost"]
    - city_econ["night_orders"] * ${pkg}
    - city_econ["store_nights"] * ${storeCost}
) / city_econ["night_orders"]
worst_city = city_econ.sort_values("night_cm_per_order").iloc[0]`,
      insight: worstNightCity
        ? `${worstNightCity.city} posts the lowest night contribution margin at ${formatINR(
            worstNightCity.nightCmPerOrder,
            2
          )}/order, driven by ${formatINR(
            worstNightCity.nightOrders > 0
              ? worstNightCity.nightStoreCost / worstNightCity.nightOrders
              : 0,
            2
          )}/order in fixed store-night cost across ${formatNumber(
            worstNightCity.nightStores
          )} night-enabled stores (${formatNumber(
            worstNightCity.zeroOrderStoreNights
          )} zero-order store-nights). Consolidating under-utilized stores is the fastest loss-reduction lever.`
        : "Upload dataset to rank night unit economics by city.",
      breakdown: nightCities
        .slice()
        .sort((a, b) => a.nightCmPerOrder - b.nightCmPerOrder)
        .map((c) => ({
          label: c.city,
          value: `${formatINR(c.nightCmPerOrder, 2)}/order`,
          note: `${formatNumber(c.nightOrders)} orders · ${formatNumber(c.zeroOrderStoreNights)} zero-order nights`,
        })),
    },
    {
      number: 8,
      shortTitle: "Night Customer Repeat Rate %",
      question:
        "What is the night repeat rate: of customers with at least one night order since launch, what % placed 2 or more?",
      answerHeadline: formatPct(kpis.nightRepeatRatePct, 2),
      answerSubtext: `${formatNumber(kpis.nightRepeatCustomers)} repeat customers of ${formatNumber(kpis.nightCustomers)} night customers`,
      rawMetric: `${kpis.nightRepeatRatePct.toFixed(2)}%`,
      category: "Customer",
      formula:
        "Night Repeat Rate % = (COUNT(customers with >= 2 night orders since launch) / COUNT(customers with >= 1 night order)) × 100",
      sqlQuery: `WITH night_cust AS (
  SELECT ${colCustomerId}, COUNT(*) AS night_order_cnt
  FROM cleaned_delivered_orders
  WHERE order_ts_ist >= '${launchDate} 00:00:00'
    AND EXTRACT(HOUR FROM order_ts_ist) < 4
  GROUP BY ${colCustomerId}
)
SELECT
  COUNT(*) AS night_customers,
  SUM(CASE WHEN night_order_cnt >= 2 THEN 1 ELSE 0 END) AS repeat_customers,
  100.0 * AVG(CASE WHEN night_order_cnt >= 2 THEN 1.0 ELSE 0.0 END) AS night_repeat_rate_pct
FROM night_cust;`,
      pandasQuery: `night = delivered[(delivered["order_ts_ist"] >= "${launchDate}") & (delivered["order_ts_ist"].dt.hour < 4)]
cnts = night.groupby("${colCustomerId}")["${colOrderId}"].nunique()
repeat_rate_pct = (cnts >= 2).mean() * 100`,
      insight: `Of ${formatNumber(
        kpis.nightCustomers
      )} unique customers who tried Night Owl since launch, ${formatNumber(
        kpis.nightRepeatCustomers
      )} (${formatPct(
        kpis.nightRepeatRatePct,
        2
      )}) placed 2 or more night orders, compared to a ${formatPct(
        kpis.dayRepeatRatePct,
        2
      )} repeat rate in day hours.`,
    },
    {
      number: 9,
      shortTitle: "Refund Rate % (Night vs Day)",
      question:
        "What is the refund rate (refunded GMV as % of GMV) for night and for day orders since launch?",
      answerHeadline: `Night ${formatPct(kpis.nightRefundRatePct, 2)} · Day ${formatPct(kpis.dayRefundRatePct, 2)}`,
      answerSubtext: `Night refunds ${formatINRCompact(kpis.nightRefundGmv)} · Day refunds ${formatINRCompact(kpis.dayRefundGmv)}`,
      rawMetric: `Night: ${kpis.nightRefundRatePct.toFixed(2)}% | Day: ${kpis.dayRefundRatePct.toFixed(2)}%`,
      category: "Operations & SLA",
      formula:
        "Refund Rate % = (SUM(ABS(refund GMV linked by order_id)) / SUM(gross GMV of delivered orders)) × 100",
      sqlQuery: `SELECT
  CASE WHEN EXTRACT(HOUR FROM o.order_ts_ist) < 4 THEN 'night' ELSE 'day' END AS time_window,
  SUM(o.${colGmv}) AS gross_gmv,
  COALESCE(SUM(ABS(r.${colGmv})), 0) AS refund_gmv,
  100.0 * COALESCE(SUM(ABS(r.${colGmv})), 0) / NULLIF(SUM(o.${colGmv}), 0) AS refund_rate_pct
FROM cleaned_delivered_orders o
LEFT JOIN cleaned_refunds r ON o.${colOrderId} = r.${colOrderId}
WHERE o.order_ts_ist >= '${launchDate} 00:00:00'
GROUP BY 1;`,
      pandasQuery: `post = post.merge(ref_by_order, on="${colOrderId}", how="left").fillna({"refund_gmv": 0})
refund_rate = post.groupby("window").apply(lambda d: 100 * d["refund_gmv"].sum() / d["${colGmv}"].sum())`,
      insight: `Night refund rate sits at ${formatPct(
        kpis.nightRefundRatePct,
        2
      )} (${formatINR(kpis.nightRefundGmv)}) versus ${formatPct(
        kpis.dayRefundRatePct,
        2
      )} (${formatINR(
        kpis.dayRefundGmv
      )}) during day hours — a ${(
        kpis.nightRefundRatePct - kpis.dayRefundRatePct
      ).toFixed(2)} pp spread tied closely to late-night SLA misses and stockouts.`,
    },
    {
      number: 10,
      shortTitle: "Duplicate Order Rows Removed",
      question: "How many duplicate order rows did you remove?",
      answerHeadline: formatNumber(cleaning.duplicateRowsRemoved),
      answerSubtext: `${formatNumber(cleaning.exactDuplicateRows)} exact full-row · ${formatNumber(
        cleaning.duplicateKeyRows - cleaning.exactDuplicateRows >= 0
          ? cleaning.duplicateKeyRows - cleaning.exactDuplicateRows
          : 0
      )} duplicate order_id+status`,
      rawMetric: `${cleaning.duplicateRowsRemoved}`,
      category: "Data Quality",
      formula:
        "Duplicates Removed = COUNT(raw rows) − COUNT(unique rows keyed by (order_id, normalized_status, refund_sign))",
      sqlQuery: `SELECT COUNT(*) - COUNT(DISTINCT (${colOrderId}, UPPER(status), SIGN(${colGmv}))) AS duplicate_rows_removed
FROM raw_orders;`,
      pandasQuery: `raw["_key_sign"] = np.where(raw["${colGmv}"] < 0, -1, 1)
before = len(raw)
deduped = raw.drop_duplicates(subset=["${colOrderId}", "status", "_key_sign"], keep="first")
duplicate_rows_removed = before - len(deduped)`,
      insight: `Removing ${formatNumber(
        cleaning.duplicateRowsRemoved
      )} duplicate order records (${formatPct(
        cleaning.rawOrderRows > 0
          ? (cleaning.duplicateRowsRemoved / cleaning.rawOrderRows) * 100
          : 0,
        2
      )} of raw rows) prevented double-counting GMV and rider cost while keeping negative REFUNDED rows linked cleanly by ${colOrderId}.`,
      breakdown: [
        { label: "Total duplicate rows removed", value: formatNumber(cleaning.duplicateRowsRemoved) },
        { label: "Exact identical rows", value: formatNumber(cleaning.exactDuplicateRows) },
        {
          label: "Same key (order_id + status) extras",
          value: formatNumber(Math.max(0, cleaning.duplicateKeyRows - cleaning.exactDuplicateRows)),
        },
      ],
    },
    {
      number: 11,
      shortTitle: "Raw Rows Stamped in UTC",
      question: "How many raw rows have timestamps stamped in UTC?",
      answerHeadline: formatNumber(cleaning.rawUtcRows),
      answerSubtext: `${formatPct(
        cleaning.rawOrderRows > 0
          ? (cleaning.rawUtcRows / cleaning.rawOrderRows) * 100
          : 0,
        2
      )} of ${formatNumber(cleaning.rawOrderRows)} raw rows converted +05:30 to IST`,
      rawMetric: `${cleaning.rawUtcRows}`,
      category: "Data Quality",
      formula:
        "COUNT(raw rows WHERE timestamp ends in Z/UTC/+00:00 OR timezone='UTC' OR source_system detected as UTC)",
      sqlQuery: `SELECT COUNT(*) AS raw_utc_rows
FROM raw_orders
WHERE timezone = 'UTC'
   OR ${colTs}::TEXT ~* '(Z|UTC|\\+00:?00)$'
   OR ${colSource} IN (${
     cleaning.sourceSystems
       .filter((s) => s.detectedTz === "UTC")
       .map((s) => `'${s.sourceSystem}'`)
       .join(", ") || "'utc_system'"
   });`,
      pandasQuery: `utc_systems = {${cleaning.sourceSystems
        .filter((s) => s.detectedTz === "UTC")
        .map((s) => `"${s.sourceSystem}"`)
        .join(", ")}}
is_utc = raw["${colSource}"].isin(utc_systems) | raw["${colTs}"].astype(str).str.contains(r"(?:Z|UTC|\\+00:?00)$", case=False)
raw_utc_rows = int(is_utc.sum())`,
      insight: `${formatNumber(
        cleaning.rawUtcRows
      )} raw rows were stamped in UTC and shifted by +05:30 to IST before classifying orders into the 00:00–04:00 IST night window. You can inspect or toggle each ${colSource} timezone assignment in the Data Cleaning view.`,
      breakdown: [
        ...cleaning.sourceSystems.map((s) => ({
          label: s.sourceSystem,
          value: `${formatNumber(s.rowCount)} rows (${s.detectedTz})`,
          note: `${s.confidence} · ${s.reason}`,
        })),
        {
          label: "Total UTC rows converted (+05:30)",
          value: formatNumber(cleaning.rawUtcRows),
          note: `${formatPct(cleaning.rawOrderRows > 0 ? (cleaning.rawUtcRows / cleaning.rawOrderRows) * 100 : 0, 2)} of raw rows`,
        },
        {
          label: "Total IST rows retained",
          value: formatNumber(cleaning.rawIstRows),
          note: `${formatPct(cleaning.rawOrderRows > 0 ? (cleaning.rawIstRows / cleaning.rawOrderRows) * 100 : 0, 2)} of raw rows`,
        },
        ...(cleaning.invalidTimestampRows > 0
          ? [
              {
                label: "Invalid timestamp rows",
                value: formatNumber(cleaning.invalidTimestampRows),
                note: "Excluded from cleaned delivered orders",
              },
            ]
          : []),
      ],
    },
    {
      number: 12,
      shortTitle: "Free-Delivery Experiment Lift",
      question:
        "Experiment: how many night orders per assigned user did the free-delivery group and the control group place since launch, and what is the % lift?",
      answerHeadline: experiment.hasExperimentData
        ? `${experiment.liftPct >= 0 ? "+" : ""}${experiment.liftPct.toFixed(2)}% Lift`
        : "No Experiment File",
      answerSubtext: experiment.hasExperimentData
        ? `Free delivery ${experiment.freeDelivery.nightOrdersPerAssignedUser.toFixed(
            4
          )} vs Control ${experiment.control.nightOrdersPerAssignedUser.toFixed(4)} orders/user`
        : "Upload experiment_assignment.csv to compute",
      rawMetric: experiment.hasExperimentData
        ? `Free: ${experiment.freeDelivery.nightOrdersPerAssignedUser.toFixed(
            4
          )} | Control: ${experiment.control.nightOrdersPerAssignedUser.toFixed(
            4
          )} | Lift: ${experiment.liftPct.toFixed(2)}%`
        : "N/A",
      category: "Experiment",
      formula:
        "Rate(group) = Night Orders / Total Assigned Users | Lift % = ((Rate_free − Rate_control) / Rate_control) × 100",
      sqlQuery: `WITH user_night AS (
  SELECT
    ea.customer_id,
    ea.experiment_group,
    COUNT(o.${colOrderId}) AS night_orders
  FROM experiment_assignment ea
  LEFT JOIN cleaned_delivered_orders o
    ON ea.customer_id = o.${colCustomerId}
   AND o.order_ts_ist >= '${launchDate} 00:00:00'
   AND EXTRACT(HOUR FROM o.order_ts_ist) < 4
  GROUP BY ea.customer_id, ea.experiment_group
),
summary AS (
  SELECT
    experiment_group,
    COUNT(*) AS assigned_users,
    SUM(night_orders) AS total_night_orders,
    1.0 * SUM(night_orders) / COUNT(*) AS night_orders_per_user
  FROM user_night
  GROUP BY experiment_group
)
SELECT * FROM summary;`,
      pandasQuery: `night_counts = night.groupby("${colCustomerId}")["${colOrderId}"].nunique()
exp = experiment_assignment.copy()
exp["night_orders"] = exp["customer_id"].map(night_counts).fillna(0)
rates = exp.groupby("group")["night_orders"].mean()
lift_pct = (rates["free_delivery"] - rates["control"]) / rates["control"] * 100`,
      insight: experiment.hasExperimentData
        ? `Free-delivery users placed ${experiment.freeDelivery.nightOrdersPerAssignedUser.toFixed(
            4
          )} night orders/assigned user versus ${experiment.control.nightOrdersPerAssignedUser.toFixed(
            4
          )} in control (${experiment.liftPct >= 0 ? "+" : ""}${experiment.liftPct.toFixed(
            2
          )}% lift, Welch z = ${experiment.zScore.toFixed(2)}, ${
            experiment.statisticallySignificant ? "statistically significant at p < 0.05" : "not statistically significant at p < 0.05"
          }). Night order conversion moved from ${formatPct(
            experiment.control.conversionRatePct,
            2
          )} to ${formatPct(experiment.freeDelivery.conversionRatePct, 2)} (${
            experiment.conversionLiftPct >= 0 ? "+" : ""
          }${experiment.conversionLiftPct.toFixed(2)}% relative lift). Evaluate incremental orders against delivery fee revenue (${formatINR(
            experiment.freeDelivery.nightDeliveryFeeTotal
          )} collected in treatment vs ${formatINR(experiment.control.nightDeliveryFeeTotal)} in control).`
        : `Upload experiment_assignment.csv containing customer_id and group (free_delivery / control) to measure exact lift.`,
      breakdown: experiment.hasExperimentData
        ? [
            {
              label: "Free delivery assigned users",
              value: formatNumber(experiment.freeDelivery.assignedUsers),
              note: `${formatNumber(experiment.freeDelivery.activeNightUsers)} converted (placed ≥1 night order)`,
            },
            {
              label: "Free delivery night orders",
              value: formatNumber(experiment.freeDelivery.nightOrders),
            },
            {
              label: "Free delivery orders / assigned user",
              value: experiment.freeDelivery.nightOrdersPerAssignedUser.toFixed(4),
              note: `Conversion rate: ${formatPct(experiment.freeDelivery.conversionRatePct, 2)}`,
            },
            {
              label: "Control assigned users",
              value: formatNumber(experiment.control.assignedUsers),
              note: `${formatNumber(experiment.control.activeNightUsers)} converted (placed ≥1 night order)`,
            },
            {
              label: "Control night orders",
              value: formatNumber(experiment.control.nightOrders),
            },
            {
              label: "Control orders / assigned user",
              value: experiment.control.nightOrdersPerAssignedUser.toFixed(4),
              note: `Conversion rate: ${formatPct(experiment.control.conversionRatePct, 2)}`,
            },
            {
              label: "Orders / user relative lift",
              value: `${experiment.liftPct >= 0 ? "+" : ""}${experiment.liftPct.toFixed(2)}%`,
              note: `Welch z = ${experiment.zScore.toFixed(2)} (p ≈ ${experiment.pValueApprox < 0.0001 ? "<0.0001" : experiment.pValueApprox.toFixed(4)})`,
            },
            {
              label: "Conversion rate relative lift",
              value: `${experiment.conversionLiftPct >= 0 ? "+" : ""}${experiment.conversionLiftPct.toFixed(2)}% (${experiment.conversionDiffPp >= 0 ? "+" : ""}${experiment.conversionDiffPp.toFixed(2)} pp)`,
              note: `Two-proportion pooled z = ${experiment.conversionZScore.toFixed(2)} (p ≈ ${experiment.conversionPValueApprox < 0.0001 ? "<0.0001" : experiment.conversionPValueApprox.toFixed(4)})`,
            },
          ]
        : undefined,
    },
  ];
}
