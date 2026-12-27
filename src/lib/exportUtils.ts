import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { AnalyticsSnapshot } from "../types/analytics";
import { formatINR, formatNumber, formatPct } from "./formatters";

function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCsv(
  fileName: string,
  headers: string[],
  rows: Array<Array<unknown>>
) {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ];
  const blob = new Blob(["\ufeff" + lines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportQuestionsCsv(snapshot: AnalyticsSnapshot) {
  const headers = [
    "Question #",
    "Category",
    "Question",
    "Answer",
    "Details",
    "Formula",
    "Business Insight",
    "SQL Query",
    "Pandas Query",
  ];
  const rows = snapshot.questions.map((q) => [
    `Q${q.number}`,
    q.category,
    q.question,
    q.rawMetric,
    q.answerSubtext,
    q.formula,
    q.insight,
    q.sqlQuery,
    q.pandasQuery,
  ]);
  downloadCsv("zippto-night-owl-12-questions.csv", headers, rows);
}

export function exportCityPerformanceCsv(snapshot: AnalyticsSnapshot) {
  const headers = [
    "Rank",
    "City",
    "Orders",
    "Night Orders",
    "Day Orders",
    "Night Share %",
    "Gross GMV",
    "Refund GMV",
    "Net GMV",
    "Night AOV",
    "Day AOV",
    "Night On-Time %",
    "Day On-Time %",
    "Refund Rate %",
    "Total Stores",
    "Matched Stores",
    "Night Stores",
    "Orders/Store",
    "Store Nights",
    "Zero-Order Store Nights",
    "Night Store Cost",
    "Night CM Total",
    "Night CM/Order",
    "Day CM/Order",
    "Night Repeat Rate %",
  ];
  const rows = snapshot.cities.map((c) => [
    c.rank,
    c.city,
    c.orders,
    c.nightOrders,
    c.dayOrders,
    c.nightSharePct.toFixed(2),
    c.gmv.toFixed(2),
    c.refundGmv.toFixed(2),
    c.netGmv.toFixed(2),
    c.nightAov.toFixed(2),
    c.dayAov.toFixed(2),
    c.nightOnTimePct.toFixed(2),
    c.dayOnTimePct.toFixed(2),
    c.refundRatePct.toFixed(2),
    c.totalStores,
    c.matchedStores,
    c.nightStores,
    c.ordersPerStore.toFixed(2),
    c.storeNights,
    c.zeroOrderStoreNights,
    c.nightStoreCost.toFixed(2),
    c.nightCmTotal.toFixed(2),
    c.nightCmPerOrder.toFixed(2),
    c.dayCmPerOrder.toFixed(2),
    c.nightRepeatRatePct.toFixed(2),
  ]);
  downloadCsv("zippto-night-owl-city-performance.csv", headers, rows);
}

export function exportStorePerformanceCsv(snapshot: AnalyticsSnapshot) {
  const rowsData = snapshot.storeAnalytics.stores;
  if (!rowsData.length) return;
  const headers = [
    "Store ID",
    "Store Name",
    "City",
    "Night Enabled",
    "Night Launch Date",
    "Match Status",
    "Total Orders",
    "Night Orders",
    "Day Orders",
    "Night Share %",
    "Gross GMV",
    "Refund GMV",
    "Net GMV",
    "AOV",
    "On-Time %",
    "Night On-Time %",
    "Avg Delivered Min",
    "Refund Rate %",
    "Store Nights",
    "Active Store Nights",
    "Zero-Order Store Nights",
    "Orders/Store-Night",
    "Night Store Cost",
    "Night CM Total",
    "Night CM/Order",
    "Day CM/Order",
    "First Order Date (IST)",
    "Last Order Date (IST)",
  ];
  const rows = rowsData.map((s) => [
    s.storeId,
    s.storeName || "—",
    s.city,
    s.nightEnabled ? "Yes" : "No",
    s.nightLaunchDate || "—",
    s.matchStatus,
    s.totalOrders,
    s.nightOrders,
    s.dayOrders,
    s.nightSharePct.toFixed(2),
    s.gmv.toFixed(2),
    s.refundGmv.toFixed(2),
    s.netGmv.toFixed(2),
    s.aov.toFixed(2),
    s.onTimePct.toFixed(2),
    s.nightOnTimePct.toFixed(2),
    s.avgDeliveredMin.toFixed(2),
    s.refundRatePct.toFixed(2),
    s.storeNights,
    s.activeStoreNights,
    s.zeroOrderStoreNights,
    s.ordersPerStoreNight.toFixed(2),
    s.nightStoreCost.toFixed(2),
    s.nightCmTotal.toFixed(2),
    s.nightCmPerOrder.toFixed(2),
    s.dayCmPerOrder.toFixed(2),
    s.firstOrderDateIst || "—",
    s.lastOrderDateIst || "—",
  ]);
  downloadCsv("zippto-night-owl-store-performance.csv", headers, rows);
}

export function exportUnmatchedStoresCsv(
  snapshot: AnalyticsSnapshot,
  mode: "in_file" | "in_orders"
) {
  const data =
    mode === "in_file"
      ? snapshot.storeAnalytics.unmatchedInFile
      : snapshot.storeAnalytics.unmatchedInOrders;
  const headers = [
    "Record Source",
    "Store ID",
    "Store Name",
    "City",
    "Night Enabled",
    "Orders in Window",
    "Night Orders",
    "Net GMV",
    "Orders in Other Weeks",
    "Reason",
  ];
  const rows = data.map((s) => [
    mode === "in_file" ? "stores.csv" : "orders.csv",
    s.storeId,
    s.storeName || "—",
    s.city,
    s.nightEnabled ? "Yes" : "No",
    s.totalOrders,
    s.nightOrders,
    s.netGmv.toFixed(2),
    s.hasOrdersAllWeeks ? "Yes" : "No",
    mode === "in_file"
      ? "No cleaned delivered orders in active filter window"
      : "store_id missing from uploaded stores.csv",
  ]);
  downloadCsv(
    mode === "in_file"
      ? "zippto-night-owl-unmatched-stores-file.csv"
      : "zippto-night-owl-unmatched-order-stores.csv",
    headers,
    rows
  );
}

export function exportRiderPerformanceCsv(snapshot: AnalyticsSnapshot) {
  const rowsData = snapshot.riderAnalytics.riders;
  if (!rowsData.length) return;
  const headers = [
    "Rider ID",
    "Rider Name",
    "City",
    "Vehicle Type",
    "Shift",
    "Match Status",
    "Total Orders",
    "Night Orders",
    "Day Orders",
    "Night Share %",
    "Avg Delivery Min",
    "Night Avg Min",
    "Day Avg Min",
    "Avg Promised Min",
    "On-Time %",
    "Night On-Time %",
    "Day On-Time %",
    "Total Rider Cost",
    "Avg Cost/Order",
    "Refund Orders",
    "Refund Rate %",
    "First Order Date (IST)",
    "Last Order Date (IST)",
  ];
  const rows = rowsData.map((r) => [
    r.riderId,
    r.riderName || "—",
    r.city,
    r.vehicleType || "—",
    r.shift || "—",
    r.matchStatus,
    r.totalOrders,
    r.nightOrders,
    r.dayOrders,
    r.nightSharePct.toFixed(2),
    r.avgDeliveredMin.toFixed(2),
    r.nightAvgDeliveredMin.toFixed(2),
    r.dayAvgDeliveredMin.toFixed(2),
    r.avgPromisedMin.toFixed(2),
    r.onTimePct.toFixed(2),
    r.nightOnTimePct.toFixed(2),
    r.dayOnTimePct.toFixed(2),
    r.totalRiderCost.toFixed(2),
    r.avgCostPerOrder.toFixed(2),
    r.refundOrders,
    r.refundRatePct.toFixed(2),
    r.firstOrderDateIst || "—",
    r.lastOrderDateIst || "—",
  ]);
  downloadCsv("zippto-night-owl-rider-performance.csv", headers, rows);
}

export function exportUnmatchedRidersCsv(
  snapshot: AnalyticsSnapshot,
  mode: "in_file" | "in_orders"
) {
  const { audit } = snapshot.riderAnalytics;
  if (mode === "in_file") {
    const headers = [
      "Record Source",
      "Rider ID",
      "Rider Name",
      "City",
      "Vehicle Type",
      "Shift",
      "Status",
      "Joined Date",
      "Active Other Weeks",
      "Reason",
    ];
    const rows = audit.sampleUnmatchedInFile.map((r) => [
      "riders.csv",
      r.riderId,
      r.riderName || "—",
      r.city || "—",
      r.vehicleType || "—",
      r.shift || "—",
      r.status || "—",
      r.joinedDate || "—",
      r.hasOrdersAllWeeks ? "Yes" : "No",
      "No cleaned delivered orders in active filter window",
    ]);
    downloadCsv("zippto-night-owl-unmatched-riders-file.csv", headers, rows);
    return;
  }

  const headers = [
    "Record Source",
    "Rider ID",
    "City",
    "Orders",
    "Night Orders",
    "Day Orders",
    "Avg Delivery Min",
    "On-Time %",
    "First Order Date (IST)",
    "Last Order Date (IST)",
    "Reason",
  ];
  const rows = audit.sampleUnmatchedInOrders.map((r) => [
    "orders.csv",
    r.riderId,
    r.city,
    r.totalOrders,
    r.nightOrders,
    r.dayOrders,
    r.avgDeliveredMin.toFixed(2),
    r.onTimePct.toFixed(2),
    r.firstOrderDateIst || "—",
    r.lastOrderDateIst || "—",
    "rider_id missing from uploaded riders.csv",
  ]);
  downloadCsv("zippto-night-owl-unmatched-order-riders.csv", headers, rows);
}

export function exportExperimentCsv(snapshot: AnalyticsSnapshot) {
  const { experiment } = snapshot;
  if (!experiment.hasExperimentData) return;
  const { freeDelivery: free, control: ctrl } = experiment;
  const headers = [
    "Section",
    "Segment / Metric",
    "Free Delivery",
    "Control",
    "Diff / Lift",
    "Notes",
  ];
  const rows: Array<Array<unknown>> = [
    ["Scorecard", "Assigned Users (Denominator)", free.assignedUsers, ctrl.assignedUsers, free.assignedUsers - ctrl.assignedUsers, "Includes 0-order users"],
    ["Scorecard", "Active Night Buyers (>=1 night order)", free.activeNightUsers, ctrl.activeNightUsers, free.activeNightUsers - ctrl.activeNightUsers, "Unique users with >=1 night order"],
    ["Scorecard", "Night Orders Placed", free.nightOrders, ctrl.nightOrders, free.nightOrders - ctrl.nightOrders, "Cleaned delivered night orders (00:00-04:00 IST)"],
    ["Scorecard", "Night Orders per Assigned User", free.nightOrdersPerAssignedUser.toFixed(6), ctrl.nightOrdersPerAssignedUser.toFixed(6), `${experiment.liftPct.toFixed(2)}%`, "((Free - Control) / Control) x 100"],
    ["Scorecard", "Night Order Conversion Rate %", `${free.conversionRatePct.toFixed(4)}%`, `${ctrl.conversionRatePct.toFixed(4)}%`, `${experiment.conversionLiftPct.toFixed(2)}% (${experiment.conversionDiffPp.toFixed(2)} pp)`, `z=${experiment.conversionZScore.toFixed(2)}, p=${experiment.conversionPValueApprox.toFixed(4)}`],
    ["Scorecard", "Night Orders per Active Buyer", free.nightOrdersPerActiveUser.toFixed(4), ctrl.nightOrdersPerActiveUser.toFixed(4), `${experiment.ordersPerActiveUserLiftPct.toFixed(2)}%`, "Frequency among converting buyers only"],
    ["Scorecard", "Night Repeat Rate (2+)", `${free.nightRepeatRatePct.toFixed(2)}%`, `${ctrl.nightRepeatRatePct.toFixed(2)}%`, `${(free.nightRepeatRatePct - ctrl.nightRepeatRatePct).toFixed(2)} pp`, "Of active night buyers"],
    ["Scorecard", "Night AOV (INR)", free.nightAov.toFixed(2), ctrl.nightAov.toFixed(2), (free.nightAov - ctrl.nightAov).toFixed(2), "Gross GMV / night orders"],
    ["Scorecard", "Night Delivery Fee Total (INR)", free.nightDeliveryFeeTotal.toFixed(2), ctrl.nightDeliveryFeeTotal.toFixed(2), (free.nightDeliveryFeeTotal - ctrl.nightDeliveryFeeTotal).toFixed(2), "Fee foregone in Free Delivery"],
    ["Scorecard", "Night Variable CM / Order (INR)", free.nightCmPerOrder.toFixed(2), ctrl.nightCmPerOrder.toFixed(2), (free.nightCmPerOrder - ctrl.nightCmPerOrder).toFixed(2), "Excl. fixed store-night cost"],
    ["Scorecard", "Night On-Time Delivery %", `${free.nightOnTimePct.toFixed(2)}%`, `${ctrl.nightOnTimePct.toFixed(2)}%`, `${(free.nightOnTimePct - ctrl.nightOnTimePct).toFixed(2)} pp`, "SLA check"],
    ["Scorecard", "Night Refund Rate %", `${free.nightRefundRatePct.toFixed(2)}%`, `${ctrl.nightRefundRatePct.toFixed(2)}%`, `${(free.nightRefundRatePct - ctrl.nightRefundRatePct).toFixed(2)} pp`, "Linked refund GMV / gross GMV"],
    ["Significance", "Welch z-test (Orders/User)", `z = ${experiment.zScore.toFixed(4)}`, `p = ${experiment.pValueApprox.toFixed(6)}`, experiment.statisticallySignificant ? "Significant (p < 0.05)" : "Not Significant", "Two-sided"],
    ...experiment.weeklyExperiment.map((w) => [
      "Weekly Trend",
      w.label,
      `${w.freeDeliveryOrdersPerUser.toFixed(5)} (${w.freeOrders} ord | ${w.freeConvPct.toFixed(2)}% conv)`,
      `${w.controlOrdersPerUser.toFixed(5)} (${w.controlOrders} ord | ${w.controlConvPct.toFixed(2)}% conv)`,
      `${w.liftPct.toFixed(2)}%`,
      "Assigned-user denominator",
    ]),
    ...experiment.cityExperiment.map((c) => [
      "City Lift",
      c.city,
      `${c.freeRate.toFixed(5)} (${c.freeDeliveryOrders} ord / ${c.freeDeliveryUsers} users | ${c.freeConvPct.toFixed(2)}% conv)`,
      `${c.controlRate.toFixed(5)} (${c.controlOrders} ord / ${c.controlUsers} users | ${c.controlConvPct.toFixed(2)}% conv)`,
      `${c.liftPct.toFixed(2)}%`,
      `Conv lift ${c.convLiftPct.toFixed(2)}%`,
    ]),
  ];
  downloadCsv("zippto-night-owl-experiment-analysis.csv", headers, rows);
}

export function exportProfitabilityCsv(snapshot: AnalyticsSnapshot) {
  const { kpis, costConfig, cities } = snapshot;
  const headers = [
    "Scope",
    "City / Segment",
    "Orders",
    "Gross GMV (INR)",
    "Discount (INR)",
    "Gross Margin Rev (INR)",
    "Delivery Fee (INR)",
    "Net Revenue (INR)",
    "Rider Cost (INR)",
    "Packaging Cost (INR)",
    "Store-Nights (Zero-Ord)",
    "Night Store Cost (INR)",
    "Total Costs (INR)",
    "Contribution Margin (INR)",
    "CM / Order (INR)",
    "CM Margin %",
  ];
  const rows: Array<Array<unknown>> = [
    [
      "Assumptions",
      `GM ${(costConfig.grossMarginRate * 100).toFixed(1)}% | Pkg ₹${costConfig.packagingCostPerOrder}/ord | Store ₹${costConfig.nightStoreCostPerNight}/night`,
      kpis.totalOrders,
      kpis.gmv.toFixed(2),
      kpis.discount.toFixed(2),
      kpis.grossMarginRevenue.toFixed(2),
      kpis.deliveryFee.toFixed(2),
      kpis.netRevenue.toFixed(2),
      kpis.riderCost.toFixed(2),
      kpis.packagingCost.toFixed(2),
      `${kpis.totalStoreNights} (${kpis.zeroOrderStoreNights})`,
      kpis.nightStoreCost.toFixed(2),
      (kpis.riderCost + kpis.packagingCost + kpis.nightStoreCost).toFixed(2),
      kpis.contributionMarginTotal.toFixed(2),
      kpis.contributionMarginPerOrder.toFixed(2),
      kpis.netRevenue > 0
        ? ((kpis.contributionMarginTotal / kpis.netRevenue) * 100).toFixed(2)
        : "0.00",
    ],
    [
      "Window",
      "Night (00:00–04:00 IST)",
      kpis.nightOrders,
      kpis.nightGmv.toFixed(2),
      kpis.nightDiscount.toFixed(2),
      kpis.nightGrossMarginRevenue.toFixed(2),
      kpis.nightDeliveryFee.toFixed(2),
      kpis.nightNetRevenue.toFixed(2),
      kpis.nightRiderCost.toFixed(2),
      kpis.nightPackagingCost.toFixed(2),
      `${kpis.totalStoreNights} (${kpis.zeroOrderStoreNights})`,
      kpis.nightStoreCost.toFixed(2),
      (kpis.nightRiderCost + kpis.nightPackagingCost + kpis.nightStoreCost).toFixed(2),
      kpis.nightCmTotal.toFixed(2),
      kpis.nightCmPerOrder.toFixed(2),
      kpis.nightNetRevenue > 0
        ? ((kpis.nightCmTotal / kpis.nightNetRevenue) * 100).toFixed(2)
        : "0.00",
    ],
    [
      "Window",
      "Day (04:00–24:00 IST)",
      kpis.dayOrders,
      kpis.dayGmv.toFixed(2),
      kpis.dayDiscount.toFixed(2),
      kpis.dayGrossMarginRevenue.toFixed(2),
      kpis.dayDeliveryFee.toFixed(2),
      kpis.dayNetRevenue.toFixed(2),
      kpis.dayRiderCost.toFixed(2),
      kpis.dayPackagingCost.toFixed(2),
      "0 (0)",
      "0.00",
      (kpis.dayRiderCost + kpis.dayPackagingCost).toFixed(2),
      kpis.dayCmTotal.toFixed(2),
      kpis.dayCmPerOrder.toFixed(2),
      kpis.dayNetRevenue > 0
        ? ((kpis.dayCmTotal / kpis.dayNetRevenue) * 100).toFixed(2)
        : "0.00",
    ],
    ...cities.map((c) => [
      "City (Overall)",
      c.city,
      c.orders,
      c.gmv.toFixed(2),
      c.discount.toFixed(2),
      c.grossMargin.toFixed(2),
      c.deliveryFee.toFixed(2),
      c.netRevenue.toFixed(2),
      c.riderCost.toFixed(2),
      c.packagingCost.toFixed(2),
      `${c.storeNights} (${c.zeroOrderStoreNights})`,
      c.nightStoreCost.toFixed(2),
      c.totalCosts.toFixed(2),
      c.totalCm.toFixed(2),
      c.cmPerOrder.toFixed(2),
      c.cmMarginPct.toFixed(2),
    ]),
    ...cities.map((c) => [
      "City (Night)",
      c.city,
      c.nightOrders,
      c.nightGmv.toFixed(2),
      c.nightDiscount.toFixed(2),
      c.nightGrossMargin.toFixed(2),
      c.nightDeliveryFee.toFixed(2),
      c.nightNetRevenue.toFixed(2),
      c.nightRiderCost.toFixed(2),
      c.nightPackagingCost.toFixed(2),
      `${c.storeNights} (${c.zeroOrderStoreNights})`,
      c.nightStoreCost.toFixed(2),
      c.nightTotalCosts.toFixed(2),
      c.nightCmTotal.toFixed(2),
      c.nightCmPerOrder.toFixed(2),
      c.nightCmMarginPct.toFixed(2),
    ]),
  ];
  downloadCsv("zippto-night-owl-cost-profit-analysis.csv", headers, rows);
}

export function exportRiderCostAnalysisCsv(snapshot: AnalyticsSnapshot) {
  const { kpis, hourly, cities, riderCostAudit } = snapshot;
  const totalCost = kpis.riderCost;
  const nightAvg = kpis.nightOrders > 0 ? kpis.nightRiderCost / kpis.nightOrders : 0;
  const dayAvg = kpis.dayOrders > 0 ? kpis.dayRiderCost / kpis.dayOrders : 0;
  const overallAvg = kpis.totalOrders > 0 ? kpis.riderCost / kpis.totalOrders : 0;

  const headers = [
    "Section",
    "Label",
    "Window",
    "Orders",
    "Table Rate/Ord (INR)",
    "Effective Avg Cost/Ord (INR)",
    "Total Rider Cost (INR)",
    "Share of Rider Spend %",
    "Net Revenue (INR)",
    "Rider Cost % of Net Rev",
    "Contribution Margin (INR)",
    "CM / Order (INR)",
  ];
  const rows: Array<Array<unknown>> = [
    [
      "Source Audit",
      riderCostAudit.hasCostRiderFile ? riderCostAudit.fileName : "Fallback default",
      `${riderCostAudit.hoursCovered}/24 hrs covered`,
      kpis.totalOrders,
      "",
      overallAvg.toFixed(2),
      totalCost.toFixed(2),
      "100.00",
      kpis.netRevenue.toFixed(2),
      kpis.netRevenue > 0 ? ((totalCost / kpis.netRevenue) * 100).toFixed(2) : "0.00",
      kpis.contributionMarginTotal.toFixed(2),
      kpis.contributionMarginPerOrder.toFixed(2),
    ],
    [
      "Window",
      "Night (00:00–04:00 IST)",
      "Night",
      kpis.nightOrders,
      "",
      nightAvg.toFixed(2),
      kpis.nightRiderCost.toFixed(2),
      totalCost > 0 ? ((kpis.nightRiderCost / totalCost) * 100).toFixed(2) : "0.00",
      kpis.nightNetRevenue.toFixed(2),
      kpis.nightNetRevenue > 0
        ? ((kpis.nightRiderCost / kpis.nightNetRevenue) * 100).toFixed(2)
        : "0.00",
      kpis.nightCmTotal.toFixed(2),
      kpis.nightCmPerOrder.toFixed(2),
    ],
    [
      "Window",
      "Day (04:00–24:00 IST)",
      "Day",
      kpis.dayOrders,
      "",
      dayAvg.toFixed(2),
      kpis.dayRiderCost.toFixed(2),
      totalCost > 0 ? ((kpis.dayRiderCost / totalCost) * 100).toFixed(2) : "0.00",
      kpis.dayNetRevenue.toFixed(2),
      kpis.dayNetRevenue > 0
        ? ((kpis.dayRiderCost / kpis.dayNetRevenue) * 100).toFixed(2)
        : "0.00",
      kpis.dayCmTotal.toFixed(2),
      kpis.dayCmPerOrder.toFixed(2),
    ],
    ...hourly.map((h) => [
      "Hourly (IST)",
      h.label,
      h.isNight ? "Night" : "Day",
      h.orders,
      h.tableRatePerOrder !== null ? h.tableRatePerOrder.toFixed(2) : "Fallback",
      h.riderCostPerOrder.toFixed(2),
      h.riderCostTotal.toFixed(2),
      totalCost > 0 ? ((h.riderCostTotal / totalCost) * 100).toFixed(2) : "0.00",
      h.netRevenue.toFixed(2),
      h.netRevenue > 0 ? ((h.riderCostTotal / h.netRevenue) * 100).toFixed(2) : "0.00",
      h.cmTotal.toFixed(2),
      h.cmPerOrder.toFixed(2),
    ]),
    ...cities.map((c) => [
      "City",
      c.city,
      "Combined",
      c.orders,
      "",
      c.orders > 0 ? (c.riderCost / c.orders).toFixed(2) : "0.00",
      c.riderCost.toFixed(2),
      totalCost > 0 ? ((c.riderCost / totalCost) * 100).toFixed(2) : "0.00",
      c.netRevenue.toFixed(2),
      c.netRevenue > 0 ? ((c.riderCost / c.netRevenue) * 100).toFixed(2) : "0.00",
      c.totalCm.toFixed(2),
      c.cmPerOrder.toFixed(2),
    ]),
  ];
  downloadCsv("zippto-night-owl-rider-cost-analysis.csv", headers, rows);
}

export function exportWeeklyTrendCsv(snapshot: AnalyticsSnapshot) {
  const headers = [
    "Week",
    "Label",
    "Start Date (IST)",
    "Post Launch",
    "Total Orders",
    "Night Orders",
    "Day Orders",
    "Night Share %",
    "Gross GMV",
    "Net GMV",
    "Refund GMV",
    "Night On-Time %",
    "Day On-Time %",
    "Night CM/Order",
    "Day CM/Order",
  ];
  const rows = snapshot.weekly.map((w) => [
    w.week,
    w.label,
    w.startDate,
    w.isPostLaunch ? "Yes" : "No",
    w.orders,
    w.nightOrders,
    w.dayOrders,
    w.nightSharePct.toFixed(2),
    w.gmv.toFixed(2),
    w.netGmv.toFixed(2),
    w.refundGmv.toFixed(2),
    w.nightOnTimePct.toFixed(2),
    w.dayOnTimePct.toFixed(2),
    w.nightCmPerOrder.toFixed(2),
    w.dayCmPerOrder.toFixed(2),
  ]);
  downloadCsv("zippto-night-owl-weekly-trends.csv", headers, rows);
}

export function exportCleanedSampleCsv(snapshot: AnalyticsSnapshot) {
  const rowsData = snapshot.cleaning.sampleCleaned;
  if (!rowsData.length) return;
  const headers = Object.keys(rowsData[0]);
  const rows = rowsData.map((r) => headers.map((h) => r[h] ?? ""));
  downloadCsv("zippto-night-owl-cleaned-sample.csv", headers, rows);
}

export function exportDataQualityAuditCsv(snapshot: AnalyticsSnapshot) {
  const c = snapshot.cleaning;
  const headers = ["Section", "Metric / Column", "Count / Value", "Percent / Notes"];
  const rows: Array<Array<unknown>> = [
    ["Reconciliation", "Raw order rows", c.rawOrderRows, "100.00%"],
    ["Reconciliation", "Duplicate rows removed", c.duplicateRowsRemoved, `${c.rawOrderRows > 0 ? ((c.duplicateRowsRemoved / c.rawOrderRows) * 100).toFixed(2) : "0.00"}% (exact: ${c.exactDuplicateRows}, key: ${c.duplicateKeyRows})`],
    ["Reconciliation", "Test orders excluded", c.testRowsRemoved, `${c.rawOrderRows > 0 ? ((c.testRowsRemoved / c.rawOrderRows) * 100).toFixed(2) : "0.00"}%`],
    ["Reconciliation", "Non-delivered excluded", c.nonDeliveredExcluded, `${c.rawOrderRows > 0 ? ((c.nonDeliveredExcluded / c.rawOrderRows) * 100).toFixed(2) : "0.00"}%`],
    ["Reconciliation", "Refund rows linked", c.refundRowsLinked, `Unlinked: ${c.refundRowsUnlinked}, dup refunds removed: ${c.duplicateRefundRowsRemoved}`],
    ["Reconciliation", "Invalid timestamp rows", c.invalidTimestampRows, "Excluded from delivered"],
    ["Reconciliation", "Final cleaned delivered rows", c.cleanedDeliveredOrders, `Unique order_ids: ${c.uniqueDeliveredOrderIds}`],
    ["Timezone", "Raw rows in UTC", c.rawUtcRows, `Converted +05:30 to IST`],
    ["Timezone", "Raw rows in IST", c.rawIstRows, "Kept as IST"],
    ["Classification", "Night delivered (all weeks)", c.nightDeliveredAllWeeks, "00:00-03:59 IST"],
    ["Classification", "Day delivered (all weeks)", c.dayDeliveredAllWeeks, "04:00-23:59 IST"],
    ...c.columnQuality.map((col) => [
      "Column Quality",
      col.column,
      `Missing: ${col.missingCount} | Invalid: ${col.invalidCount}`,
      `Missing ${col.missingPct.toFixed(2)}% | Invalid ${col.invalidPct.toFixed(2)}% | ${col.invalidReason}`,
    ]),
  ];
  downloadCsv("zippto-night-owl-data-quality-audit.csv", headers, rows);
}

export function exportCustomerSummaryCsv(snapshot: AnalyticsSnapshot) {
  const rowsData = snapshot.customerAnalytics.topCustomers;
  if (!rowsData.length) return;
  const headers = [
    "Customer ID",
    "City",
    "Segment",
    "Signup Date",
    "Match Status",
    "Experiment Group",
    "Total Orders",
    "Night Orders",
    "Day Orders",
    "Night Share %",
    "Gross GMV",
    "Discount",
    "Delivery Fee",
    "Refund GMV",
    "Net GMV",
    "AOV",
    "On-Time %",
    "Repeat Customer",
    "Night Repeat Customer",
    "First Order Date (IST)",
    "Last Order Date (IST)",
  ];
  const rows = rowsData.map((r) => [
    r.customerId,
    r.city,
    r.segment || "—",
    r.signupDate || "—",
    r.matchStatus,
    r.experimentGroup,
    r.totalOrders,
    r.nightOrders,
    r.dayOrders,
    r.nightSharePct.toFixed(2),
    r.gmv.toFixed(2),
    r.discount.toFixed(2),
    r.deliveryFee.toFixed(2),
    r.refundGmv.toFixed(2),
    r.netGmv.toFixed(2),
    r.aov.toFixed(2),
    r.onTimePct.toFixed(2),
    r.isRepeat ? "Yes" : "No",
    r.isNightRepeat ? "Yes" : "No",
    r.firstOrderDateIst,
    r.lastOrderDateIst,
  ]);
  downloadCsv("zippto-night-owl-customer-order-summary.csv", headers, rows);
}

export function exportUnmatchedCustomersCsv(
  snapshot: AnalyticsSnapshot,
  mode: "in_file" | "in_orders"
) {
  const { audit } = snapshot.customerAnalytics;
  if (mode === "in_file") {
    const headers = [
      "Record Source",
      "Customer ID",
      "City",
      "Segment",
      "Signup Date",
      "Is Test",
      "Reason",
    ];
    const rows = audit.sampleUnmatchedInFile.map((r) => [
      "customers.csv",
      r.customerId,
      r.city || "—",
      r.segment || "—",
      r.signupDate || "—",
      r.isTest ? "Yes" : "No",
      "No cleaned delivered orders in active filter window",
    ]);
    downloadCsv("zippto-night-owl-unmatched-customers-file.csv", headers, rows);
    return;
  }

  const headers = [
    "Record Source",
    "Customer ID",
    "City",
    "Total Orders",
    "Night Orders",
    "Day Orders",
    "Gross GMV",
    "Net GMV",
    "First Order Date (IST)",
    "Last Order Date (IST)",
    "Reason",
  ];
  const rows = audit.sampleUnmatchedInOrders.map((r) => [
    "orders.csv",
    r.customerId,
    r.city || "—",
    r.totalOrders,
    r.nightOrders,
    r.dayOrders,
    r.gmv.toFixed(2),
    r.netGmv.toFixed(2),
    r.firstOrderDateIst,
    r.lastOrderDateIst,
    "customer_id not found in uploaded customers.csv",
  ]);
  downloadCsv("zippto-night-owl-unmatched-order-customers.csv", headers, rows);
}

function pdfSafeText(input: string): string {
  return input
    .replace(/₹/g, "INR ")
    .replace(/−/g, "-")
    .replace(/≈/g, "~")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=");
}

export function exportExecutivePdf(
  snapshot: AnalyticsSnapshot,
  aiBrief?: string | null
) {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const s = pdfSafeText;

  // Header band
  doc.setFillColor(10, 15, 34);
  doc.rect(0, 0, pageWidth, 88, "F");
  doc.setTextColor(235, 240, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("Zippto Night Owl — Executive Analytics Report", 40, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(170, 182, 220);
  doc.text(
    s(
      `Generated: ${new Date(snapshot.generatedAt).toLocaleString("en-IN")}  |  Period: ${
        snapshot.appliedFilters.period.replace("_", " ")
      }  |  City Filter: ${snapshot.appliedFilters.city}`
    ),
    40,
    62
  );

  // Executive KPI Summary Table
  doc.setTextColor(20, 24, 40);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("1. Key Performance Indicators", 40, 120);

  autoTable(doc, {
    startY: 132,
    head: [["Metric", "Overall / Total", "Night (00:00–04:00 IST)", "Day (04:00–24:00 IST)"]],
    body: [
      [
        "Delivered Orders",
        formatNumber(snapshot.kpis.totalOrders),
        formatNumber(snapshot.kpis.nightOrders),
        formatNumber(snapshot.kpis.dayOrders),
      ],
      [
        "Gross GMV",
        s(formatINR(snapshot.kpis.gmv)),
        s(formatINR(snapshot.kpis.nightGmv)),
        s(formatINR(snapshot.kpis.dayGmv)),
      ],
      [
        "Net GMV (after refunds)",
        s(formatINR(snapshot.kpis.netGmv)),
        s(formatINR(snapshot.kpis.nightGmv - snapshot.kpis.nightRefundGmv)),
        s(formatINR(snapshot.kpis.dayGmv - snapshot.kpis.dayRefundGmv)),
      ],
      [
        "Average Order Value (AOV)",
        s(formatINR(snapshot.kpis.aov, 2)),
        s(formatINR(snapshot.kpis.nightAov, 2)),
        s(formatINR(snapshot.kpis.dayAov, 2)),
      ],
      [
        "On-Time Delivery %",
        formatPct(snapshot.kpis.onTimePct, 2),
        formatPct(snapshot.kpis.nightOnTimePct, 2),
        formatPct(snapshot.kpis.dayOnTimePct, 2),
      ],
      [
        "Contribution Margin / Order",
        s(formatINR(snapshot.kpis.contributionMarginPerOrder, 2)),
        s(formatINR(snapshot.kpis.nightCmPerOrder, 2)),
        s(formatINR(snapshot.kpis.dayCmPerOrder, 2)),
      ],
      [
        "Refund Rate %",
        formatPct(snapshot.kpis.refundRatePct, 2),
        formatPct(snapshot.kpis.nightRefundRatePct, 2),
        formatPct(snapshot.kpis.dayRefundRatePct, 2),
      ],
      [
        "Repeat Rate (2+ Orders)",
        "—",
        formatPct(snapshot.kpis.nightRepeatRatePct, 2),
        formatPct(snapshot.kpis.dayRepeatRatePct, 2),
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [24, 33, 66], textColor: [240, 244, 255], fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 36, 56] },
    margin: { left: 40, right: 40 },
  });

  // 12 Business Questions Answer Table
  let currentY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 320;
  currentY += 26;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(20, 24, 40);
  doc.text("2. The 12 Business Questions — Calculated Answers", 40, currentY);

  autoTable(doc, {
    startY: currentY + 12,
    head: [["Q#", "Question", "Calculated Answer"]],
    body: snapshot.questions.map((q) => [
      `Q${q.number}`,
      s(q.question),
      s(`${q.answerHeadline} (${q.answerSubtext})`),
    ]),
    theme: "striped",
    headStyles: { fillColor: [92, 68, 200], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 7.5, textColor: [30, 36, 56] },
    columnStyles: {
      0: { cellWidth: 28, fontStyle: "bold" },
      1: { cellWidth: 270 },
      2: { cellWidth: 215 },
    },
    margin: { left: 40, right: 40 },
  });

  // City Performance Page
  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(20, 24, 40);
  doc.text("3. City Performance & Unit Economics (Since Launch)", 40, 46);

  autoTable(doc, {
    startY: 58,
    head: [
      [
        "Rank",
        "City",
        "Orders",
        "Night %",
        "Net GMV",
        "Night SLA",
        "Store-Nights (0-Ord)",
        "Night CM/Ord",
      ],
    ],
    body: snapshot.cities.map((c) => [
      `#${c.rank}`,
      c.city,
      formatNumber(c.orders),
      formatPct(c.nightSharePct, 1),
      s(formatINR(c.netGmv)),
      formatPct(c.nightOnTimePct, 1),
      `${formatNumber(c.storeNights)} (${formatNumber(c.zeroOrderStoreNights)})`,
      s(formatINR(c.nightCmPerOrder, 2)),
    ]),
    theme: "grid",
    headStyles: { fillColor: [24, 33, 66], textColor: [240, 244, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [30, 36, 56] },
    margin: { left: 40, right: 40 },
  });

  // Data Cleaning Audit
  let nextY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 260;
  nextY += 26;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("4. Data Cleaning & Cost Assumptions Audit", 40, nextY);

  autoTable(doc, {
    startY: nextY + 12,
    head: [["Audit Check", "Value"]],
    body: [
      ["Raw order rows", formatNumber(snapshot.cleaning.rawOrderRows)],
      ["Duplicate rows removed", formatNumber(snapshot.cleaning.duplicateRowsRemoved)],
      ["Test orders removed", formatNumber(snapshot.cleaning.testRowsRemoved)],
      ["Non-delivered rows excluded", formatNumber(snapshot.cleaning.nonDeliveredExcluded)],
      ["Linked refund rows", `${formatNumber(snapshot.cleaning.refundRowsLinked)} (orphan: ${formatNumber(snapshot.cleaning.refundRowsUnlinked)})`],
      ["Raw rows stamped in UTC", formatNumber(snapshot.cleaning.rawUtcRows)],
      ["City spellings standardized", `${formatNumber(snapshot.cleaning.cityRowsStandardized)} rows (${snapshot.cleaning.cityVariantsFound} variants)`],
      ["Cleaned delivered orders (16 wks)", formatNumber(snapshot.cleaning.cleanedDeliveredOrders)],
      ["Gross Margin / Packaging / Night Store Cost", s(`${(snapshot.costConfig.grossMarginRate * 100).toFixed(1)}% / ₹${snapshot.costConfig.packagingCostPerOrder} / ₹${formatNumber(snapshot.costConfig.nightStoreCostPerNight)} per store-night`)],
      ["Night Net Revenue (GM + Delivery Fee)", s(formatINR(snapshot.kpis.nightNetRevenue))],
      ["Night Rider Cost / Packaging", s(`${formatINR(snapshot.kpis.nightRiderCost)} / ${formatINR(snapshot.kpis.nightPackagingCost)}`)],
      ["Night Store Fixed Cost (incl. 0-order nights)", s(`${formatINR(snapshot.kpis.nightStoreCost)} (${formatNumber(snapshot.kpis.totalStoreNights)} store-nights, ${formatNumber(snapshot.kpis.zeroOrderStoreNights)} zero-order)`)],
      ["Rider Cost Table Coverage", snapshot.riderCostAudit.hasCostRiderFile ? `${snapshot.riderCostAudit.fileName} (${snapshot.riderCostAudit.hoursCovered}/24 hrs)` : "Fallback default rate"],
    ],
    theme: "striped",
    headStyles: { fillColor: [24, 33, 66], textColor: [240, 244, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 36, 56] },
    margin: { left: 40, right: 40 },
  });

  if (snapshot.experiment.hasExperimentData) {
    let expY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 500;
    expY += 24;
    if (expY > 620) {
      doc.addPage();
      expY = 46;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(20, 24, 40);
    doc.text("5. Free-Delivery Experiment Summary (Night Orders)", 40, expY);
    const { freeDelivery: fd, control: ctrl, liftPct, conversionLiftPct, zScore, pValueApprox, conversionZScore, conversionPValueApprox } = snapshot.experiment;
    autoTable(doc, {
      startY: expY + 12,
      head: [["Metric", "Free Delivery", "Control", "Lift / Test"]],
      body: [
        ["Assigned Users", formatNumber(fd.assignedUsers), formatNumber(ctrl.assignedUsers), "All assigned users (incl. 0-order)"],
        ["Active Night Buyers", formatNumber(fd.activeNightUsers), formatNumber(ctrl.activeNightUsers), `${formatNumber(fd.nightOrders)} vs ${formatNumber(ctrl.nightOrders)} orders`],
        ["Night Orders / Assigned User", fd.nightOrdersPerAssignedUser.toFixed(4), ctrl.nightOrdersPerAssignedUser.toFixed(4), `${liftPct >= 0 ? "+" : ""}${liftPct.toFixed(2)}% (Welch z=${zScore.toFixed(2)}, p=${pValueApprox < 0.0001 ? "<0.0001" : pValueApprox.toFixed(4)})`],
        ["Night Conversion Rate", formatPct(fd.conversionRatePct, 2), formatPct(ctrl.conversionRatePct, 2), `${conversionLiftPct >= 0 ? "+" : ""}${conversionLiftPct.toFixed(2)}% (pooled z=${conversionZScore.toFixed(2)}, p=${conversionPValueApprox < 0.0001 ? "<0.0001" : conversionPValueApprox.toFixed(4)})`],
        ["Delivery Fee Collected", s(formatINR(fd.nightDeliveryFeeTotal)), s(formatINR(ctrl.nightDeliveryFeeTotal)), s(formatINR(fd.nightDeliveryFeeTotal - ctrl.nightDeliveryFeeTotal))],
      ],
      theme: "grid",
      headStyles: { fillColor: [92, 68, 200], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8, textColor: [30, 36, 56] },
      margin: { left: 40, right: 40 },
    });
  }

  if (aiBrief) {
    let briefY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 500;
    briefY += 26;
    if (briefY > 680) {
      doc.addPage();
      briefY = 46;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(20, 24, 40);
    doc.text(snapshot.experiment.hasExperimentData ? "6. Executive Narrative Brief" : "5. Executive Narrative Brief", 40, briefY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(40, 46, 68);
    const cleaned = s(aiBrief.replace(/[#*`]/g, ""));
    const lines = doc.splitTextToSize(cleaned, pageWidth - 80);
    doc.text(lines, 40, briefY + 18);
  }

  doc.save("zippto-night-owl-executive-report.pdf");
}
