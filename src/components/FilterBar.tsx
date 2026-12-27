import { RotateCcw } from "lucide-react";
import type { FilterState } from "../types/analytics";

interface FilterBarProps {
  filters: FilterState;
  availableCities: string[];
  availableWeeks: number[];
  onChange: (next: FilterState) => void;
  onReset: () => void;
  isBusy?: boolean;
}

export function FilterBar({
  filters,
  availableCities,
  availableWeeks,
  onChange,
  onReset,
  isBusy = false,
}: FilterBarProps) {
  const minW = availableWeeks[0] || 1;
  const maxW = availableWeeks[availableWeeks.length - 1] || 16;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2949] bg-[#0A1023] px-4 py-3 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Period segmented control */}
        <div
          className="inline-flex items-center rounded-lg border border-[#1E2949] bg-[#070B19] p-0.5"
          role="group"
          aria-label="Period filter"
        >
          {(
            [
              { id: "since_launch", label: "Since Launch" },
              { id: "all_16_weeks", label: "All 16 Weeks" },
              { id: "pre_launch", label: "Pre-Launch" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange({ ...filters, period: opt.id })}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filters.period === opt.id
                  ? "bg-[#7C5CFF] text-white"
                  : "text-[#95A4C7] hover:text-[#E6ECFA]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Time window segmented control */}
        <div
          className="inline-flex items-center rounded-lg border border-[#1E2949] bg-[#070B19] p-0.5"
          role="group"
          aria-label="Time window filter"
        >
          {(
            [
              { id: "all", label: "All Hours" },
              { id: "night", label: "Night 00–04" },
              { id: "day", label: "Day 04–24" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange({ ...filters, timeWindow: opt.id })}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filters.timeWindow === opt.id
                  ? "bg-[#232F54] text-[#F1F5FF]"
                  : "text-[#95A4C7] hover:text-[#E6ECFA]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* City dropdown */}
        <label className="sr-only" htmlFor="filter-city">
          Filter by city
        </label>
        <select
          id="filter-city"
          value={filters.city}
          onChange={(e) => onChange({ ...filters, city: e.target.value })}
          className="h-8 rounded-lg border border-[#1E2949] bg-[#0D1428] px-3 text-xs font-medium text-[#DCE4F7] focus:border-[#7C5CFF] focus:outline-none"
        >
          <option value="ALL">All Cities ({availableCities.length})</option>
          {availableCities.map((city) => (
            <option key={city} value={city}>
              {city}
            </option>
          ))}
        </select>

        {/* Experiment group dropdown */}
        <label className="sr-only" htmlFor="filter-exp">
          Filter by experiment group
        </label>
        <select
          id="filter-exp"
          value={filters.experimentGroup}
          onChange={(e) =>
            onChange({
              ...filters,
              experimentGroup: e.target.value as FilterState["experimentGroup"],
            })
          }
          className="h-8 rounded-lg border border-[#1E2949] bg-[#0D1428] px-3 text-xs font-medium text-[#DCE4F7] focus:border-[#7C5CFF] focus:outline-none"
        >
          <option value="all">All Experiment Groups</option>
          <option value="free_delivery">Free Delivery (Treatment)</option>
          <option value="control">Control Group</option>
          <option value="unassigned">Unassigned Users</option>
        </select>

        {/* Week range selector */}
        <div className="flex items-center gap-1.5 text-xs text-[#8E9DC2]">
          <span>Weeks</span>
          <select
            aria-label="Start week"
            value={filters.weekMin}
            onChange={(e) => {
              const v = Number(e.target.value);
              onChange({
                ...filters,
                weekMin: v,
                weekMax: Math.max(v, filters.weekMax),
              });
            }}
            className="h-8 rounded-lg border border-[#1E2949] bg-[#0D1428] px-2 font-mono text-xs text-[#DCE4F7] tabular-nums focus:border-[#7C5CFF] focus:outline-none"
          >
            {Array.from({ length: maxW - minW + 1 }, (_, i) => minW + i).map(
              (w) => (
                <option key={w} value={w}>
                  W{w}
                </option>
              )
            )}
          </select>
          <span aria-hidden="true">–</span>
          <select
            aria-label="End week"
            value={filters.weekMax}
            onChange={(e) => {
              const v = Number(e.target.value);
              onChange({
                ...filters,
                weekMax: v,
                weekMin: Math.min(v, filters.weekMin),
              });
            }}
            className="h-8 rounded-lg border border-[#1E2949] bg-[#0D1428] px-2 font-mono text-xs text-[#DCE4F7] tabular-nums focus:border-[#7C5CFF] focus:outline-none"
          >
            {Array.from({ length: maxW - minW + 1 }, (_, i) => minW + i).map(
              (w) => (
                <option key={w} value={w}>
                  W{w}
                </option>
              )
            )}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {isBusy && (
          <span className="text-xs text-[#A78BFA] whitespace-nowrap">
            Recalculating...
          </span>
        )}
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#8E9DC2] transition-colors hover:bg-[#141D38] hover:text-[#E6ECFA] whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Filters
        </button>
      </div>
    </div>
  );
}
