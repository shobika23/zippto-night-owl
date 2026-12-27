import { FileArchive, Upload } from "lucide-react";

interface EmptyDatasetStateProps {
  title?: string;
  description?: string;
  onGoToUpload: () => void;
  onQuickUploadFiles: (files: FileList) => void;
}

export function EmptyDatasetState({
  title = "Shared default dataset is not published yet",
  description = "New visitors automatically load the real Zippto Night Owl dataset once it is hosted in /public/datasets/ (manifest.json) or configured via VITE_DEFAULT_DATASET_ZIP_URL. Admins can also upload the real archive manually below.",
  onGoToUpload,
  onQuickUploadFiles,
}: EmptyDatasetStateProps) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center justify-center rounded-xl border border-[#1E2949] bg-[#0D1428] px-6 py-12 text-center sm:px-10">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#7C5CFF]/15 text-[#A78BFA]">
        <FileArchive className="h-6 w-6" />
      </div>
      <h2 className="mt-5 font-display text-xl font-semibold text-[#F1F5FF]">
        {title}
      </h2>
      <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-[#92A2C6]">
        {description}
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onGoToUpload}
          className="rounded-lg bg-[#7C5CFF] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#8F73FF] whitespace-nowrap shrink-0"
        >
          Open Admin Dataset Manager
        </button>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#2A3963] bg-[#111933] px-5 py-2.5 text-sm font-medium text-[#D5DDF2] transition-colors hover:border-[#3D518A] hover:text-white whitespace-nowrap shrink-0">
          <Upload className="h-4 w-4" />
          Admin: Upload Real Files
          <input
            type="file"
            accept=".zip,.csv,.json,.md"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onQuickUploadFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />
        </label>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#6F80A8]">
        <span>orders.csv (~340K rows)</span>
        <span aria-hidden="true">·</span>
        <span>customers.csv</span>
        <span aria-hidden="true">·</span>
        <span>stores.csv</span>
        <span aria-hidden="true">·</span>
        <span>riders.csv</span>
        <span aria-hidden="true">·</span>
        <span>experiment_assignment.csv</span>
        <span aria-hidden="true">·</span>
        <span>cost_sheet.json</span>
        <span aria-hidden="true">·</span>
        <span>cost_rider_by_hour.csv</span>
      </div>
    </div>
  );
}
