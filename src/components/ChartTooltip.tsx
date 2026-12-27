interface TooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  valueFormatter?: (value: number, name: string) => string;
}

export function ChartTooltip({
  active,
  payload,
  label,
  valueFormatter,
}: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-lg border border-[#2B3B66] bg-[#0A1024]/95 px-3.5 py-2.5 text-xs shadow-lg">
      {label && (
        <div className="mb-1.5 border-b border-[#1E2949] pb-1 font-medium text-[#E6ECFA]">
          {label}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const num = Number(entry.value);
          const name = String(entry.name || entry.dataKey || "Value");
          const formatted =
            Number.isFinite(num) && valueFormatter
              ? valueFormatter(num, name)
              : String(entry.value ?? "—");
          return (
            <div
              key={`${name}-${idx}`}
              className="flex items-center justify-between gap-4"
            >
              <span className="flex items-center gap-1.5 text-[#9AAAD0]">
                <span
                  className="inline-block h-2 w-2 rounded-sm"
                  style={{ backgroundColor: entry.color || "#7C5CFF" }}
                  aria-hidden="true"
                />
                {name}
              </span>
              <span className="font-mono font-medium text-[#F4F7FF] tabular-nums">
                {formatted}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
