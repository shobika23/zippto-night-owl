import { Download, Menu, Upload } from "lucide-react";
import type { NavPageId } from "../types/analytics";

interface TopBarProps {
  activePage: NavPageId;
  hasData: boolean;
  onOpenMobileMenu: () => void;
  onOpenUpload: () => void;
  onQuickExportPdf: () => void;
}

const PAGE_TITLES: Record<NavPageId, { section: string; title: string }> = {
  overview: { section: "Executive Summary", title: "Overview" },
  upload: { section: "Admin Dataset Control", title: "Dataset Manager" },
  cleaning: { section: "Quality Audit", title: "Data Cleaning" },
  questions: { section: "12 Questions", title: "Business Analytics" },
  cities: { section: "Regional Economics", title: "City Performance" },
  customers: { section: "Retention & Cohorts", title: "Customer Insights" },
  delivery: { section: "SLA & Rider Ops", title: "Delivery Performance" },
  experiment: { section: "Causal Analysis", title: "Experiment Analysis" },
  profitability: { section: "Unit Economics", title: "Cost & Profit" },
  rider_costs: { section: "Fleet Economics", title: "Rider Cost" },
  reports: { section: "Exports & AI Brief", title: "Reports" },
};

export function TopBar({
  activePage,
  hasData,
  onOpenMobileMenu,
  onOpenUpload,
  onQuickExportPdf,
}: TopBarProps) {
  const info = PAGE_TITLES[activePage];

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#1E2949] bg-[#070B19]/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1E2949] bg-[#0D1428] text-[#B8C4E0] hover:text-white lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden text-[#6D7DA3] sm:inline whitespace-nowrap">
            {info.section}
          </span>
          <span className="hidden text-[#3B4B75] sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="truncate font-display text-base font-semibold text-[#F1F5FF] sm:text-lg">
            {info.title}
          </h1>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        {hasData && (
          <button
            type="button"
            onClick={onQuickExportPdf}
            className="hidden items-center gap-2 rounded-lg border border-[#26335A] bg-[#0D1428] px-3.5 py-2 text-xs font-medium text-[#D5DDF2] transition-colors hover:border-[#3A4D82] hover:text-white whitespace-nowrap shrink-0 sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5" />
            Export PDF
          </button>
        )}
        <button
          type="button"
          onClick={onOpenUpload}
          className="inline-flex items-center gap-2 rounded-lg border border-[#2A3963] bg-[#111933] px-3.5 py-2 text-xs font-medium text-[#D5DDF2] transition-colors hover:border-[#3D518A] hover:text-white whitespace-nowrap shrink-0"
        >
          <Upload className="h-3.5 w-3.5" />
          Dataset Manager
        </button>
      </div>
    </header>
  );
}
