interface KpiCardProps {
  label: string;
  value: string;
  secondary?: string;
  tone?: "default" | "positive" | "negative" | "night" | "warning";
  comparison?: string;
}

const TONE_VALUE_CLASS: Record<NonNullable<KpiCardProps["tone"]>, string> = {
  default: "text-[#F4F7FF]",
  positive: "text-[#4ADE80]",
  negative: "text-[#FB7185]",
  night: "text-[#C4B5FD]",
  warning: "text-[#FBBF24]",
};

export function KpiCard({
  label,
  value,
  secondary,
  tone = "default",
  comparison,
}: KpiCardProps) {
  return (
    <div className="rounded-xl border border-[#1E2949] bg-[#0D1428] p-4 sm:p-5">
      <div className="text-xs font-medium text-[#8D9EC4]">{label}</div>
      <div
        className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums ${TONE_VALUE_CLASS[tone]}`}
      >
        {value}
      </div>
      {(secondary || comparison) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#7E8FB6] tabular-nums">
          {secondary && <span>{secondary}</span>}
          {secondary && comparison && <span aria-hidden="true">·</span>}
          {comparison && <span className="text-[#9AAAD0]">{comparison}</span>}
        </div>
      )}
    </div>
  );
}
