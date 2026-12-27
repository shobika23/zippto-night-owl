export interface SharedDatasetFileSpec {
  name: string;
  url: string;
  mimeType?: string;
}

export interface SharedDatasetManifest {
  enabled?: boolean;
  version?: string;
  label?: string;
  zipUrl?: string | null;
  files?: SharedDatasetFileSpec[];
}

export type SharedDatasetCheckResult =
  | {
      status: "available";
      sourceKey: string;
      version: string;
      label: string;
      zipUrl?: string;
      files?: SharedDatasetFileSpec[];
    }
  | {
      status: "not_configured";
      reason: string;
    }
  | {
      status: "error";
      message: string;
    };

export type SharedDatasetLoadResult =
  | {
      status: "loaded";
      sourceKey: string;
      version: string;
      label: string;
      files: File[];
    }
  | {
      status: "not_configured";
      reason: string;
    }
  | {
      status: "error";
      message: string;
    };

const DEFAULT_MANIFEST_URL = "/datasets/manifest.json";
const GITHUB_RELEASE_V11_PREFIX =
  "https://github.com/shobika23/zippto-night-owl/releases/download/v1.1/";
const ALLOWED_PROXIED_FILES = new Set([
  "orders.csv",
  "customers.csv",
  "stores.csv",
  "riders.csv",
  "experiment_assignment.csv",
  "cost_sheet.json",
  "cost_rider_by_hour.csv",
]);

/**
 * GitHub Release download URLs 302-redirect to release-assets.githubusercontent.com
 * without Access-Control-Allow-Origin headers, which blocks browser fetch().
 * Route those exact allow-listed assets through the same-origin streaming proxy.
 */
function resolveDatasetFetchUrl(url: string): string {
  if (url.startsWith(GITHUB_RELEASE_V11_PREFIX)) {
    const fileName = decodeURIComponent(url.slice(GITHUB_RELEASE_V11_PREFIX.length));
    if (ALLOWED_PROXIED_FILES.has(fileName)) {
      return `/api/shared-dataset/${encodeURIComponent(fileName)}`;
    }
  }
  return url;
}

function inferMimeType(name: string, serverType?: string | null): string {
  const cleanServer = (serverType || "").split(";")[0].trim().toLowerCase();
  if (cleanServer && cleanServer !== "application/octet-stream") {
    return cleanServer;
  }
  const lower = name.toLowerCase();
  if (lower.endsWith(".zip")) return "application/zip";
  if (lower.endsWith(".csv")) return "text/csv";
  if (lower.endsWith(".json")) return "application/json";
  if (lower.endsWith(".md")) return "text/markdown";
  return "application/octet-stream";
}

function fileNameFromUrl(url: string, fallback: string): string {
  try {
    const parsed = new URL(url, window.location.origin);
    const segment = parsed.pathname.split("/").filter(Boolean).pop();
    if (segment) return decodeURIComponent(segment);
  } catch {
    // ignore malformed relative path
  }
  return fallback;
}

function isHtmlFallbackResponse(res: Response, expectedName: string): boolean {
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!ct.includes("text/html")) return false;
  return !expectedName.toLowerCase().endsWith(".html");
}

function getEnvZipUrl(): string {
  const raw = import.meta.env.VITE_DEFAULT_DATASET_ZIP_URL;
  return typeof raw === "string" ? raw.trim() : "";
}

function getEnvManifestUrl(): string {
  const raw = import.meta.env.VITE_DEFAULT_DATASET_MANIFEST_URL;
  return typeof raw === "string" && raw.trim()
    ? raw.trim()
    : DEFAULT_MANIFEST_URL;
}

/**
 * Checks whether a real shared default dataset is configured either via
 * VITE_DEFAULT_DATASET_ZIP_URL or /datasets/manifest.json.
 */
export async function checkSharedDefaultDataset(): Promise<SharedDatasetCheckResult> {
  const envZipUrl = getEnvZipUrl();
  if (envZipUrl) {
    return {
      status: "available",
      sourceKey: `zip:${envZipUrl}`,
      version: "env",
      label: fileNameFromUrl(envZipUrl, "zippto-night-owl.zip"),
      zipUrl: envZipUrl,
    };
  }

  const manifestUrl = getEnvManifestUrl();
  try {
    const res = await fetch(manifestUrl, { cache: "no-store" });
    if (res.status === 404) {
      return {
        status: "not_configured",
        reason: "No shared dataset manifest found at /datasets/manifest.json.",
      };
    }
    if (!res.ok) {
      return {
        status: "error",
        message: `Failed to read shared dataset manifest (HTTP ${res.status}).`,
      };
    }
    if (isHtmlFallbackResponse(res, "manifest.json")) {
      return {
        status: "not_configured",
        reason: "Shared dataset manifest is not published on this deployment.",
      };
    }

    const manifest = (await res.json()) as SharedDatasetManifest;
    const zipUrl = typeof manifest.zipUrl === "string" ? manifest.zipUrl.trim() : "";
    const files = Array.isArray(manifest.files)
      ? manifest.files.filter(
          (f) => f && typeof f.url === "string" && f.url.trim() && f.name
        )
      : [];

    if (manifest.enabled === false || (!zipUrl && files.length === 0)) {
      return {
        status: "not_configured",
        reason:
          "Shared default dataset files have not been published yet. Upload the real archive via Data Upload (Admin) or configure public/datasets/manifest.json.",
      };
    }

    const version = (manifest.version || "1").trim();
    const label = (manifest.label || "Zippto Night Owl Dataset").trim();
    const sourceKey = zipUrl
      ? `manifest:${version}:zip:${zipUrl}`
      : `manifest:${version}:files:${files.map((f) => `${f.name}@${f.url}`).join("|")}`;

    return {
      status: "available",
      sourceKey,
      version,
      label,
      zipUrl: zipUrl || undefined,
      files: files.length > 0 ? files : undefined,
    };
  } catch (err) {
    return {
      status: "error",
      message:
        err instanceof Error
          ? `Could not check shared dataset: ${err.message}`
          : "Could not check shared dataset manifest.",
    };
  }
}

async function fetchAsFileWithProgress(
  url: string,
  fileName: string,
  explicitMime: string | undefined,
  onByteProgress?: (loaded: number, total: number | null) => void
): Promise<File> {
  const fetchUrl = resolveDatasetFetchUrl(url);
  let res: Response;
  try {
    res = await fetch(fetchUrl);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Network error";
    throw new Error(
      `Could not download ${fileName} (${detail}). If hosted cross-origin, ensure CORS headers are enabled or use /api/shared-dataset/${encodeURIComponent(fileName)}.`
    );
  }
  if (!res.ok) {
    throw new Error(
      `Failed to download ${fileName} from shared storage (HTTP ${res.status}).`
    );
  }
  if (isHtmlFallbackResponse(res, fileName)) {
    throw new Error(
      `Expected ${fileName} at ${fetchUrl}, but the server returned HTML instead of dataset content.`
    );
  }

  const contentLengthHeader = res.headers.get("content-length");
  const totalBytes =
    contentLengthHeader && Number.isFinite(Number(contentLengthHeader))
      ? Number(contentLengthHeader)
      : null;

  const mimeType = explicitMime || inferMimeType(fileName, res.headers.get("content-type"));

  if (res.body && onByteProgress) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onByteProgress(loaded, totalBytes);
      }
    }
    const blobParts = chunks.map((chunk) => {
      const copy = new Uint8Array(chunk.byteLength);
      copy.set(chunk);
      return copy.buffer;
    });
    return new File(blobParts, fileName, {
      type: mimeType,
      lastModified: Date.now(),
    });
  }

  const blob = await res.blob();
  if (onByteProgress) onByteProgress(blob.size, blob.size);
  return new File([blob], fileName, {
    type: mimeType,
    lastModified: Date.now(),
  });
}

/**
 * Downloads the configured shared default dataset as real File objects so it can
 * flow directly into the existing Web Worker cleaning and analytics pipeline.
 */
export async function downloadSharedDefaultDataset(
  check: Extract<SharedDatasetCheckResult, { status: "available" }>,
  onProgress?: (stage: string, percent: number, detail?: string) => void
): Promise<SharedDatasetLoadResult> {
  try {
    if (check.zipUrl) {
      const zipName = fileNameFromUrl(check.zipUrl, "zippto-night-owl.zip");
      onProgress?.("Downloading shared dataset archive", 4, zipName);
      const zipFile = await fetchAsFileWithProgress(
        check.zipUrl,
        zipName,
        "application/zip",
        (loaded, total) => {
          const pct = total ? Math.min(28, 4 + Math.round((loaded / total) * 24)) : 14;
          const mbLoaded = (loaded / (1024 * 1024)).toFixed(1);
          const mbTotal = total ? ` / ${(total / (1024 * 1024)).toFixed(1)} MB` : " MB";
          onProgress?.(
            "Downloading shared dataset archive",
            pct,
            `${zipName} (${mbLoaded}${mbTotal})`
          );
        }
      );
      return {
        status: "loaded",
        sourceKey: check.sourceKey,
        version: check.version,
        label: check.label,
        files: [zipFile],
      };
    }

    const specs = check.files || [];
    if (specs.length === 0) {
      return {
        status: "not_configured",
        reason: "Shared dataset manifest did not list any dataset files.",
      };
    }

    const loadedFiles: File[] = [];
    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      const basePct = 4 + Math.round((i / specs.length) * 24);
      onProgress?.(
        `Downloading shared dataset (${i + 1}/${specs.length})`,
        basePct,
        spec.name
      );
      const file = await fetchAsFileWithProgress(
        spec.url,
        spec.name,
        spec.mimeType,
        (loaded, total) => {
          const slice = 24 / specs.length;
          const pct = total
            ? Math.min(28, Math.round(basePct + (loaded / total) * slice))
            : basePct;
          const formatSize = (bytes: number) =>
            bytes >= 1024 * 1024
              ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
              : `${Math.max(1, Math.round(bytes / 1024))} KB`;
          const sizeDetail = total
            ? `${formatSize(loaded)} / ${formatSize(total)}`
            : formatSize(loaded);
          onProgress?.(
            `Downloading shared dataset (${i + 1}/${specs.length})`,
            pct,
            `${spec.name} (${sizeDetail})`
          );
        }
      );
      loadedFiles.push(file);
    }

    return {
      status: "loaded",
      sourceKey: check.sourceKey,
      version: check.version,
      label: check.label,
      files: loadedFiles,
    };
  } catch (err) {
    return {
      status: "error",
      message:
        err instanceof Error
          ? err.message
          : "Failed to download the shared default dataset.",
    };
  }
}
