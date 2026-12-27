import {
  BarChart3,
  Building2,
  ClipboardList,
  Clock,
  FileText,
  FlaskConical,
  Gauge,
  IndianRupee,
  LayoutDashboard,
  Moon,
  Sparkles,
  Upload,
  Users,
  X,
} from "lucide-react";
import type { NavPageId } from "../types/analytics";

interface SidebarProps {
  activePage: NavPageId;
  onSelectPage: (page: NavPageId) => void;
  hasData: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  datasetSummary?: {
    deliveredOrders: number;
    nightSharePct: number;
    fileCount: number;
  };
}

const NAV_ITEMS: Array<{
  id: NavPageId;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "upload", label: "Data Upload", icon: Upload },
  { id: "cleaning", label: "Data Cleaning", icon: Sparkles },
  { id: "questions", label: "Business Analytics", icon: ClipboardList },
  { id: "cities", label: "City Performance", icon: Building2 },
  { id: "customers", label: "Customer Insights", icon: Users },
  { id: "delivery", label: "Delivery Performance", icon: Clock },
  { id: "experiment", label: "Experiment Analysis", icon: FlaskConical },
  { id: "profitability", label: "Cost & Profit", icon: IndianRupee },
  { id: "rider_costs", label: "Rider Cost", icon: Gauge },
  { id: "reports", label: "Reports", icon: FileText },
];

export function Sidebar({
  activePage,
  onSelectPage,
  hasData,
  mobileOpen,
  onCloseMobile,
  datasetSummary,
}: SidebarProps) {
  const handleSelect = (id: NavPageId) => {
    onSelectPage(id);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[#1E2949] bg-[#090F22] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#1E2949] px-5">
          <button
            type="button"
            onClick={() => handleSelect("overview")}
            className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C5CFF]"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#7C5CFF]/20 text-[#B8AAFF]">
              <Moon className="h-4 w-4" />
            </span>
            <span className="font-display text-[15px] font-bold tracking-tight text-[#F1F5FF] whitespace-nowrap shrink-0">
              Zippto Night Owl
            </span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#8E9DC2] hover:bg-[#141D38] hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Primary">
          <div className="space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    isActive
                      ? "bg-[#7C5CFF]/15 text-[#F4F6FF]"
                      : "text-[#95A4C7] hover:bg-[#111933] hover:text-[#E6ECFA]"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? "text-[#A78BFA]" : "text-[#6D7DA3]"
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <div className="border-t border-[#1E2949] px-4 py-4">
          {hasData && datasetSummary ? (
            <div className="space-y-1.5 text-xs text-[#95A4C7]">
              <div className="flex items-center justify-between">
                <span className="text-[#6F80A8]">Delivered orders</span>
                <span className="font-mono tabular-nums text-[#E6ECFA]">
                  {datasetSummary.deliveredOrders.toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#6F80A8]">Night share</span>
                <span className="font-mono tabular-nums text-[#B8AAFF]">
                  {datasetSummary.nightSharePct.toFixed(2)}%
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#6F80A8]">Loaded files</span>
                <span className="font-mono tabular-nums text-[#E6ECFA]">
                  {datasetSummary.fileCount}
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-2 text-xs text-[#8E9DC2]">
              <div className="flex items-center gap-2 text-[#B8C4E0]">
                <BarChart3 className="h-3.5 w-3.5 text-[#7C5CFF]" />
                <span>Waiting for dataset</span>
              </div>
              <p className="leading-relaxed text-[#6E7FA6]">
                Configure shared default datasets or upload an archive in Dataset Manager.
              </p>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
