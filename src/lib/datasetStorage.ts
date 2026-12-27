import type {
  AnalyticsSnapshot,
  CostSheetConfig,
  FilterState,
} from "../types/analytics";

export type MergeMessageType =
  | "merge_customers_file"
  | "merge_stores_file"
  | "merge_riders_file"
  | "merge_experiment_file"
  | "merge_cost_sheet_file"
  | "merge_cost_rider_file";

export interface StoredFileEntry {
  id: string;
  kind: "base" | "aux";
  mergeType?: MergeMessageType;
  name: string;
  mimeType: string;
  lastModified: number;
  size: number;
  blob: Blob;
}

export type DatasetSource = "shared_default" | "manual_upload";

export interface PersistedMeta {
  id: "session";
  schemaVersion: number;
  savedAt: number;
  totalBytes: number;
  fileCount: number;
  fileNames: string[];
  source?: DatasetSource;
  sourceKey?: string;
  filters: FilterState;
  manualSourceTzOverrides: Record<string, "UTC" | "IST">;
  costConfigPatch: Partial<CostSheetConfig> | null;
}

export interface PersistedSnapshotRecord {
  id: "latest";
  schemaVersion: number;
  savedAt: number;
  snapshot: AnalyticsSnapshot;
}

export interface PersistedSession {
  meta: PersistedMeta;
  baseFiles: File[];
  auxFiles: Array<{ mergeType: MergeMessageType; file: File }>;
  snapshot: AnalyticsSnapshot | null;
}

export interface PersistenceSummary {
  status: "idle" | "saving" | "saved" | "restoring" | "error" | "unsupported";
  savedAt: number | null;
  totalBytes: number;
  fileCount: number;
  source?: DatasetSource;
  sourceKey?: string;
  error?: string;
}

const DB_NAME = "zippto_night_owl_db";
const DB_VERSION = 1;
const STORE_META = "meta";
const STORE_FILES = "files";
const STORE_SNAPSHOT = "snapshot";

// Bump whenever AnalyticsSnapshot shape or core cleaning formulas change
export const PERSISTENCE_SCHEMA_VERSION = 2;

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error("IndexedDB is unavailable in this browser context."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_SNAPSHOT)) {
        db.createObjectStore(STORE_SNAPSHOT, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || new Error("Failed to open IndexedDB storage."));
    req.onblocked = () =>
      reject(new Error("IndexedDB upgrade was blocked by another open tab."));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error || new Error("IndexedDB transaction failed."));
    tx.onabort = () =>
      reject(tx.error || new Error("IndexedDB transaction aborted."));
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || new Error("IndexedDB request failed."));
  });
}

function entryToFile(entry: StoredFileEntry): File {
  return new File([entry.blob], entry.name, {
    type: entry.mimeType || entry.blob.type || "application/octet-stream",
    lastModified: entry.lastModified || Date.now(),
  });
}

/**
 * Replaces the persisted dataset files with a fresh base upload and resets
 * previous auxiliary merges, timezone overrides, and cost rule patches.
 */
export async function saveBaseFiles(
  files: File[],
  filters: FilterState,
  options?: { source?: DatasetSource; sourceKey?: string }
): Promise<PersistedMeta> {
  const db = await openDb();
  try {
    const tx = db.transaction([STORE_META, STORE_FILES, STORE_SNAPSHOT], "readwrite");
    const filesStore = tx.objectStore(STORE_FILES);
    const metaStore = tx.objectStore(STORE_META);
    const snapStore = tx.objectStore(STORE_SNAPSHOT);

    filesStore.clear();
    snapStore.clear();

    let totalBytes = 0;
    const fileNames: string[] = [];
    files.forEach((file, idx) => {
      totalBytes += file.size;
      fileNames.push(file.name);
      const entry: StoredFileEntry = {
        id: `base:${idx}:${file.name}`,
        kind: "base",
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        lastModified: file.lastModified || Date.now(),
        size: file.size,
        blob: file,
      };
      filesStore.put(entry);
    });

    const meta: PersistedMeta = {
      id: "session",
      schemaVersion: PERSISTENCE_SCHEMA_VERSION,
      savedAt: Date.now(),
      totalBytes,
      fileCount: files.length,
      fileNames,
      source: options?.source ?? "manual_upload",
      sourceKey: options?.sourceKey,
      filters,
      manualSourceTzOverrides: {},
      costConfigPatch: null,
    };
    metaStore.put(meta);
    await txDone(tx);
    return meta;
  } finally {
    db.close();
  }
}

/**
 * Upserts an auxiliary dataset file (customers, stores, riders, experiment,
 * cost_sheet, cost_rider_by_hour) into the existing persisted session.
 */
export async function saveAuxiliaryFile(
  mergeType: MergeMessageType,
  file: File
): Promise<PersistedMeta | null> {
  const db = await openDb();
  try {
    const tx = db.transaction([STORE_META, STORE_FILES], "readwrite");
    const filesStore = tx.objectStore(STORE_FILES);
    const metaStore = tx.objectStore(STORE_META);

    const existingMeta = await reqPromise<PersistedMeta | undefined>(
      metaStore.get("session")
    );
    if (!existingMeta) {
      await txDone(tx);
      return null;
    }

    const entryId = `aux:${mergeType}`;
    const entry: StoredFileEntry = {
      id: entryId,
      kind: "aux",
      mergeType,
      name: file.name,
      mimeType: file.type || "application/octet-stream",
      lastModified: file.lastModified || Date.now(),
      size: file.size,
      blob: file,
    };
    filesStore.put(entry);

    // Recompute totals from all stored entries in the same transaction
    const allEntries = await reqPromise<StoredFileEntry[]>(filesStore.getAll());
    // Ensure our newly put entry is reflected cleanly
    const map = new Map<string, StoredFileEntry>();
    for (const e of allEntries) map.set(e.id, e);
    map.set(entryId, entry);
    let totalBytes = 0;
    const fileNames: string[] = [];
    for (const e of map.values()) {
      totalBytes += e.size;
      fileNames.push(e.name);
    }

    const nextMeta: PersistedMeta = {
      ...existingMeta,
      schemaVersion: PERSISTENCE_SCHEMA_VERSION,
      savedAt: Date.now(),
      totalBytes,
      fileCount: map.size,
      fileNames,
      // Uploading a new cost_sheet.json supersedes manual cost overrides
      costConfigPatch:
        mergeType === "merge_cost_sheet_file"
          ? null
          : existingMeta.costConfigPatch,
    };
    metaStore.put(nextMeta);
    await txDone(tx);
    return nextMeta;
  } finally {
    db.close();
  }
}

/**
 * Updates persisted session preferences (filters, timezone overrides, cost rules)
 * without touching stored file blobs.
 */
export async function updatePersistedPreferences(patch: {
  filters?: FilterState;
  tzOverride?: { sourceSystem: string; tz: "UTC" | "IST" };
  costConfigPatch?: Partial<CostSheetConfig>;
}): Promise<PersistedMeta | null> {
  const db = await openDb();
  try {
    const tx = db.transaction([STORE_META], "readwrite");
    const metaStore = tx.objectStore(STORE_META);
    const existing = await reqPromise<PersistedMeta | undefined>(
      metaStore.get("session")
    );
    if (!existing) {
      await txDone(tx);
      return null;
    }

    const nextMeta: PersistedMeta = {
      ...existing,
      savedAt: Date.now(),
      filters: patch.filters ?? existing.filters,
      manualSourceTzOverrides: patch.tzOverride
        ? {
            ...existing.manualSourceTzOverrides,
            [patch.tzOverride.sourceSystem]: patch.tzOverride.tz,
          }
        : existing.manualSourceTzOverrides,
      costConfigPatch: patch.costConfigPatch
        ? {
            ...(existing.costConfigPatch || {}),
            ...patch.costConfigPatch,
          }
        : existing.costConfigPatch,
    };
    metaStore.put(nextMeta);
    await txDone(tx);
    return nextMeta;
  } finally {
    db.close();
  }
}

/**
 * Saves the latest computed AnalyticsSnapshot for instant UI paint on reload.
 * Failures are non-fatal because raw uploaded files remain the source of truth.
 */
export async function savePersistedSnapshot(
  snapshot: AnalyticsSnapshot
): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction([STORE_SNAPSHOT, STORE_META], "readwrite");
    const meta = await reqPromise<PersistedMeta | undefined>(
      tx.objectStore(STORE_META).get("session")
    );
    if (!meta) {
      await txDone(tx);
      return;
    }
    const rec: PersistedSnapshotRecord = {
      id: "latest",
      schemaVersion: PERSISTENCE_SCHEMA_VERSION,
      savedAt: Date.now(),
      snapshot,
    };
    tx.objectStore(STORE_SNAPSHOT).put(rec);
    await txDone(tx);
  } finally {
    db.close();
  }
}

/**
 * Loads persisted uploaded files, preferences, and (if schema-compatible) the
 * cached snapshot for instant startup hydration.
 */
export async function loadPersistedSession(): Promise<PersistedSession | null> {
  if (!isIndexedDbAvailable()) return null;
  const db = await openDb();
  try {
    const tx = db.transaction([STORE_META, STORE_FILES, STORE_SNAPSHOT], "readonly");
    const meta = await reqPromise<PersistedMeta | undefined>(
      tx.objectStore(STORE_META).get("session")
    );
    if (!meta) {
      await txDone(tx);
      return null;
    }
    const entries = await reqPromise<StoredFileEntry[]>(
      tx.objectStore(STORE_FILES).getAll()
    );
    const snapRec = await reqPromise<PersistedSnapshotRecord | undefined>(
      tx.objectStore(STORE_SNAPSHOT).get("latest")
    );
    await txDone(tx);

    const baseFiles: File[] = [];
    const auxFiles: Array<{ mergeType: MergeMessageType; file: File }> = [];
    const sorted = [...entries].sort((a, b) => a.id.localeCompare(b.id));
    for (const entry of sorted) {
      const file = entryToFile(entry);
      if (entry.kind === "base") {
        baseFiles.push(file);
      } else if (entry.kind === "aux" && entry.mergeType) {
        auxFiles.push({ mergeType: entry.mergeType, file });
      }
    }

    if (baseFiles.length === 0) return null;

    const validSnapshot =
      snapRec &&
      snapRec.schemaVersion === PERSISTENCE_SCHEMA_VERSION &&
      meta.schemaVersion === PERSISTENCE_SCHEMA_VERSION
        ? snapRec.snapshot
        : null;

    return {
      meta,
      baseFiles,
      auxFiles,
      snapshot: validSnapshot,
    };
  } finally {
    db.close();
  }
}

/**
 * Completely clears all persisted datasets, snapshots, and preferences from IndexedDB.
 */
export async function clearPersistedSession(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  try {
    const tx = db.transaction([STORE_META, STORE_FILES, STORE_SNAPSHOT], "readwrite");
    tx.objectStore(STORE_META).clear();
    tx.objectStore(STORE_FILES).clear();
    tx.objectStore(STORE_SNAPSHOT).clear();
    await txDone(tx);
  } finally {
    db.close();
  }
}

export function formatStorageError(err: unknown): string {
  if (err && typeof err === "object" && "name" in err) {
    const name = String((err as { name: unknown }).name);
    if (name === "QuotaExceededError") {
      return "Browser storage quota exceeded — data remains active in memory for this session, but could not be saved locally.";
    }
  }
  return err instanceof Error
    ? `Could not persist locally: ${err.message}`
    : "Could not save dataset in browser storage.";
}
