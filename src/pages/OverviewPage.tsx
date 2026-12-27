import { ArrowRight, Sparkles } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnalyticsSnapshot, NavPageId } from "../types/analytics";
import { KpiCard } from "../components/KpiCard";
import { ChartTooltip } from "../components/ChartTooltip";
import {
  formatINR,
  formatINRCompact,
  formatNumber,
  formatPct,
} from "../lib/formatters";

interface OverviewPageProps {
  snapshot: AnalyticsSnapshot;
  onNavigate: (page: NavPageId) => void;
}

export function OverviewPage({ snapshot, onNavigate }: OverviewPageProps) {
  const { kpis, weekly, hourly, cities, storeNightBreakdown, cleaning } = snapshot;

  const topCities = cities.slice(0, 8);
  const nightCities = cities.filter((c) => c.nightOrders > 0);
  const worstCity =
    nightCities.length > 0
      ? [...nightCities].sort((a, b) => a.nightCmPerOrder - b.nightCmPerOrder)[0]
      : null;

  return (
    <div className="space-y-6">
      {/* Contextual period & audit note */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F1F5FF]">
            Executive Performance Summary
          </h2>
          <p className="mt-1 text-xs text-[#8D9EC4]">
            <span>
              {snapshot.appliedFilters.period === "since_launch"
                ? `Post-launch (${cleaning.launchDateIst} to ${cleaning.dateMaxIst})`
                : snapshot.appliedFilters.period === "pre_launch"
                  ? `Pre-launch (${cleaning.dateMinIst} to before ${cleaning.launchDateIst})`
                  : `All ${cleaning.totalWeeks} weeks (${cleaning.dateMinIst} to ${cleaning.dateMaxIst})`}
            </span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Night: 00:00–04:00 IST</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>
              {formatNumber(cleaning.cleanedDeliveredOrders)} cleaned delivered orders (16 wks)
            </span>
            {snapshot.appliedFilters.city !== "ALL" && (
              <>
                <span className="mx-2" aria-hidden="true">·</span>
                <span className="text-[#C4B5FD]">
                  City: {snapshot.appliedFilters.city}
                </span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("reports")}
          className="inline-flex items-center gap-2 rounded-lg border border-[#2C3A64] bg-[#0D1428] px-3.5 py-2 text-xs font-medium text-[#DCE4F7] transition-colors hover:border-[#7C5CFF] hover:text-white whitespace-nowrap shrink-0"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#A78BFA]" />
          Open AI Executive Brief & Exports
        </button>
      </div>

      {/* 8 Required KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Delivered Orders"
          value={formatNumber(kpis.totalOrders)}
          secondary={`Night ${formatNumber(kpis.nightOrders)}`}
          comparison={`Day ${formatNumber(kpis.dayOrders)}`}
        />
        <KpiCard
          label="Gross GMV"
          value={formatINRCompact(kpis.gmv)}
          secondary={formatINR(kpis.gmv)}
          comparison={`Night ${formatINRCompact(kpis.nightGmv)}`}
        />
        <KpiCard
          label="Net GMV (after refunds)"
          value={formatINRCompact(kpis.netGmv)}
          secondary={`Refunds −${formatINRCompact(kpis.refundGmv)}`}
          comparison={formatINR(kpis.netGmv)}
        />
        <KpiCard
          label="Night Order Share"
          value={formatPct(kpis.nightOrderSharePct, 2)}
          tone="night"
          secondary={`${formatNumber(kpis.nightOrders)} night orders`}
          comparison={`Repeat ${formatPct(kpis.nightRepeatRatePct, 1)}`}
        />
        <KpiCard
          label="Average Order Value (AOV)"
          value={formatINR(kpis.aov, 2)}
          secondary={`Night ${formatINR(kpis.nightAov, 0)}`}
          comparison={`Day ${formatINR(kpis.dayAov, 0)}`}
        />
        <KpiCard
          label="On-Time Delivery"
          value={formatPct(kpis.onTimePct, 2)}
          tone={kpis.onTimePct >= 85 ? "positive" : "warning"}
          secondary={`Night ${formatPct(kpis.nightOnTimePct, 1)}`}
          comparison={`Day ${formatPct(kpis.dayOnTimePct, 1)}`}
        />
        <KpiCard
          label="Contribution Margin / Order"
          value={formatINR(kpis.contributionMarginPerOrder, 2)}
          tone={kpis.contributionMarginPerOrder >= 0 ? "positive" : "negative"}
          secondary={`Night ${formatINR(kpis.nightCmPerOrder, 2)}`}
          comparison={`Day ${formatINR(kpis.dayCmPerOrder, 2)}`}
        />
        <KpiCard
          label="Refund Rate"
          value={formatPct(kpis.refundRatePct, 2)}
          tone={kpis.refundRatePct > 3 ? "negative" : "default"}
          secondary={`Night ${formatPct(kpis.nightRefundRatePct, 2)}`}
          comparison={`Day ${formatPct(kpis.dayRefundRatePct, 2)}`}
        />
      </div>

      {/* Night Store Fixed Cost Reality Strip */}
      <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 md:grid-cols-4">
        <div>
          <div className="text-xs text-[#8D9EC4]">Night-enabled store-nights</div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#F4F7FF] tabular-nums">
            {formatNumber(kpis.totalStoreNights)}
          </div>
          <div className="mt-0.5 text-xs text-[#6F80A8]">
            {formatNumber(storeNightBreakdown.totalNightEnabledStores)} night stores
          </div>
        </div>
        <div>
          <div className="text-xs text-[#8D9EC4]">Zero-order store-nights</div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#FBBF24] tabular-nums">
            {formatNumber(kpis.zeroOrderStoreNights)}
          </div>
          <div className="mt-0.5 text-xs text-[#6F80A8]">
            {formatPct(
              kpis.totalStoreNights > 0
                ? (kpis.zeroOrderStoreNights / kpis.totalStoreNights) * 100
                : 0,
              1
            )}{" "}
            idle cost ({formatINRCompact(storeNightBreakdown.zeroOrderStoreNightCost)})
          </div>
        </div>
        <div>
          <div className="text-xs text-[#8D9EC4]">Fixed store cost / night order</div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#FB7185] tabular-nums">
            {formatINR(storeNightBreakdown.fixedCostPerNightOrder, 2)}
          </div>
          <div className="mt-0.5 text-xs text-[#6F80A8]">
            {storeNightBreakdown.avgOrdersPerStoreNight.toFixed(1)} avg orders/store-night
          </div>
        </div>
        <div>
          <div className="text-xs text-[#8D9EC4]">Most negative night CM city</div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#FB7185] tabular-nums">
            {worstCity ? worstCity.city : "—"}
          </div>
          <div className="mt-0.5 text-xs text-[#6F80A8]">
            {worstCity
              ? `${formatINR(worstCity.nightCmPerOrder, 2)} per night order`
              : "No night orders in filter"}
          </div>
        </div>
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Weekly Order Volume: Night vs Day (16 Weeks)
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Night delivery launch at Week 9 ({cleaning.launchDateIst})
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#8D9EC4] whitespace-nowrap">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#A78BFA]" />
                Night
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#5EA8FF]" />
                Day
              </span>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weekly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="ovDayGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#5EA8FF" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#5EA8FF" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="ovNightGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#A78BFA" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#A78BFA" stopOpacity={0.04} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" vertical={false} />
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
                  tickFormatter={(v) => `${(v / 1000).toFixed(0)}K`}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      valueFormatter={(v) => formatNumber(v)}
                    />
                  }
                />
                <ReferenceLine
                  x="W9"
                  stroke="#7C5CFF"
                  strokeDasharray="4 4"
                  label={{
                    value: "Launch",
                    position: "top",
                    fill: "#C4B5FD",
                    fontSize: 10,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="dayOrders"
                  name="Day Orders"
                  stroke="#5EA8FF"
                  strokeWidth={2}
                  fill="url(#ovDayGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="nightOrders"
                  name="Night Orders"
                  stroke="#A78BFA"
                  strokeWidth={2}
                  fill="url(#ovNightGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Hourly Demand Profile (IST)
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Purple bars mark the 00:00–04:00 IST night window
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#8D9EC4", fontSize: 10 }}
                  interval={2}
                  axisLine={{ stroke: "#1E2949" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) =>
                    v >= 1000 ? `${(v / 1000).toFixed(0)}K` : `${v}`
                  }
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatNumber(v)} />
                  }
                />
                <Bar dataKey="orders" name="Orders" radius={[3, 3, 0, 0]}>
                  {hourly.map((entry) => (
                    <Cell
                      key={entry.hour}
                      fill={entry.isNight ? "#A78BFA" : "#3B6FB6"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Row: City Net GMV & 12-Question Quick Index */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 xl:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                Top Cities by Net GMV
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Ranked after deducting linked refunds
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("cities")}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#A78BFA] hover:text-[#C4B5FD] whitespace-nowrap shrink-0"
            >
              Details
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topCities}
                layout="vertical"
                margin={{ top: 0, right: 16, left: 10, bottom: 0 }}
              >
                <CartesianGrid stroke="#1B2644" strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: "#8D9EC4", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatINRCompact(v)}
                />
                <YAxis
                  type="category"
                  dataKey="city"
                  width={82}
                  tick={{ fill: "#DCE4F7", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(v) => formatINR(v)} />
                  }
                />
                <Bar
                  dataKey="netGmv"
                  name="Net GMV"
                  fill="#7C5CFF"
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-5 xl:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F1F5FF]">
                All 12 Business Questions Snapshot
              </h3>
              <p className="mt-0.5 text-xs text-[#7E8FB6]">
                Click through for formulas, SQL/Pandas queries, and full breakdowns
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("questions")}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#A78BFA] hover:text-[#C4B5FD] whitespace-nowrap shrink-0"
            >
              Open All 12
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E2949] text-[#7E8FB6]">
                  <th className="py-2 pr-3 font-medium">Q#</th>
                  <th className="py-2 pr-3 font-medium">Question</th>
                  <th className="py-2 text-right font-medium">Calculated Answer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#17203A]">
                {snapshot.questions.map((q) => (
                  <tr
                    key={q.number}
                    className="cursor-pointer transition-colors hover:bg-[#121B36]"
                    onClick={() => onNavigate("questions")}
                  >
                    <td className="py-2 pr-3 font-mono text-[#A78BFA] tabular-nums">
                      Q{q.number}
                    </td>
                    <td className="py-2 pr-3 text-[#DCE4F7]">{q.shortTitle}</td>
                    <td className="py-2 text-right font-mono font-medium text-[#F4F7FF] tabular-nums whitespace-nowrap">
                      {q.answerHeadline}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
