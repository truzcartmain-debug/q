import type { ClipCandidate, VideoMode, VideoProject } from '../types.ts';
import {
  buildVaultCacheKey,
  type CachedLocalVideoMeta,
  evaluateVaultQuota,
  findMatchingVaultEntry,
  formatContentSignature,
  getClearableVaultEntries,
  getSignatureSliceRanges,
  type LocalVaultStorageBackend,
  normalizeMediaFilename,
  sanitizeOpfsFilename,
  VAULT_SOFT_BUDGET_BYTES,
} from './videoReuse.ts';

const DB_NAME = 'klipcut_local_video_vault_v1';
const DB_VERSION = 2;
const LEGACY_BLOB_STORE = 'videos';
const META_STORE = 'meta';
const SNAPSHOT_STORE = 'snapshots';
const OPFS_DIR_NAME = 'klipcut_vault_v1';
const OPFS_WRITE_CHUNK_BYTES = 16 * 1024 * 1024; // 16 MB streaming chunks

export interface StoredLocalVideoRecord extends CachedLocalVideoMeta {
  blob: Blob;
}

export interface VaultProjectSnapshot {
  cacheKey: string;
  savedAt: string;
  videoMode?: VideoMode;
  clips: ClipCandidate[];
}

export interface LocalVaultStorageStatus {
  opfsAvailable: boolean;
  persisted: boolean;
  browserQuotaBytes: number;
  browserUsageBytes: number;
  vaultBytesUsed: number;
  softBudgetBytes: number;
  entryCount: number;
  pinnedCount: number;
}

export interface SaveVaultResult {
  ok: boolean;
  backend?: LocalVaultStorageBackend;
  entry?: CachedLocalVideoMeta;
  code?: 'too_large_for_idb' | 'soft_budget_exceeded' | 'browser_quota_low' | 'write_failed' | 'unsupported';
  reason?: string;
  availableBytes?: number;
  requiredBytes?: number;
}

export function isOpfsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function'
  );
}

export async function computeBrowserFileSignature(file: File | Blob): Promise<string> {
  if (!file || file.size <= 0) return '';
  if (typeof crypto === 'undefined' || !crypto.subtle) return '';
  try {
    const ranges = getSignatureSliceRanges(file.size);
    const prefixBytes = new TextEncoder().encode(`sigv1:${file.size}:`);
    const sliceBuffers = await Promise.all(
      ranges.map((r) => file.slice(r.offset, r.offset + r.length).arrayBuffer())
    );
    const totalLen =
      prefixBytes.byteLength + sliceBuffers.reduce((acc, buf) => acc + buf.byteLength, 0);
    const combined = new Uint8Array(totalLen);
    combined.set(prefixBytes, 0);
    let cursor = prefixBytes.byteLength;
    for (const buf of sliceBuffers) {
      combined.set(new Uint8Array(buf), cursor);
      cursor += buf.byteLength;
    }
    const digest = await crypto.subtle.digest('SHA-256', combined);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return formatContentSignature(file.size, hex);
  } catch {
    return '';
  }
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LEGACY_BLOB_STORE)) {
        db.createObjectStore(LEGACY_BLOB_STORE, { keyPath: 'cacheKey' });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'cacheKey' });
      }
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE, { keyPath: 'cacheKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed opening video cache DB.'));
  });
}

async function getOpfsVaultDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
}

function toMeta(rec: StoredLocalVideoRecord | CachedLocalVideoMeta): CachedLocalVideoMeta {
  if ('blob' in rec) {
    const { blob: _blob, ...meta } = rec;
    return {
      ...meta,
      storageBackend: meta.storageBackend || 'indexeddb',
    };
  }
  return {
    ...rec,
    storageBackend: rec.storageBackend || 'indexeddb',
  };
}

async function putMetaRecord(meta: CachedLocalVideoMeta): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(META_STORE, 'readwrite');
      tx.objectStore(META_STORE).put(meta);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed writing vault metadata.'));
    });
  } finally {
    db.close();
  }
}

async function getMetaRecord(cacheKey: string): Promise<CachedLocalVideoMeta | null> {
  if (typeof indexedDB === 'undefined' || !cacheKey) return null;
  try {
    const db = await openVaultDb();
    try {
      return await new Promise<CachedLocalVideoMeta | null>((resolve, reject) => {
        const tx = db.transaction(META_STORE, 'readonly');
        const req = tx.objectStore(META_STORE).get(cacheKey);
        req.onsuccess = () => resolve((req.result as CachedLocalVideoMeta) || null);
        req.onerror = () => reject(req.error || new Error('Failed reading vault metadata.'));
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

async function putSnapshotRecord(snapshot: VaultProjectSnapshot): Promise<void> {
  if (typeof indexedDB === 'undefined' || !snapshot.cacheKey) return;
  try {
    const db = await openVaultDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
        tx.objectStore(SNAPSHOT_STORE).put(snapshot);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed saving project snapshot.'));
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore snapshot write errors
  }
}

export async function getProjectSnapshotFromVault(
  cacheKey: string
): Promise<VaultProjectSnapshot | null> {
  if (typeof indexedDB === 'undefined' || !cacheKey) return null;
  try {
    const db = await openVaultDb();
    try {
      return await new Promise<VaultProjectSnapshot | null>((resolve, reject) => {
        const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
        const req = tx.objectStore(SNAPSHOT_STORE).get(cacheKey);
        req.onsuccess = () => resolve((req.result as VaultProjectSnapshot) || null);
        req.onerror = () => reject(req.error || new Error('Failed reading snapshot.'));
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function requestPersistentVaultStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage) return false;
  try {
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
    }
    if (typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore permission errors
  }
  return false;
}

export async function listLocalVaultEntries(): Promise<CachedLocalVideoMeta[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const db = await openVaultDb();
    try {
      const merged = new Map<string, CachedLocalVideoMeta>();

      // Read legacy v1 blobs store metadata without keeping blobs in memory long
      const legacyEntries = await new Promise<CachedLocalVideoMeta[]>((resolve) => {
        try {
          const tx = db.transaction(LEGACY_BLOB_STORE, 'readonly');
          const store = tx.objectStore(LEGACY_BLOB_STORE);
          const out: CachedLocalVideoMeta[] = [];
          const cursorReq = store.openCursor();
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (!cursor) {
              resolve(out);
              return;
            }
            const val = cursor.value as StoredLocalVideoRecord | undefined;
            if (val && val.cacheKey && val.sizeBytes > 0) {
              out.push(toMeta(val));
            }
            cursor.continue();
          };
          cursorReq.onerror = () => resolve(out);
        } catch {
          resolve([]);
        }
      });
      for (const entry of legacyEntries) {
        merged.set(entry.cacheKey, entry);
      }

      // Overlay authoritative v2 meta store entries
      const metaEntries = await new Promise<CachedLocalVideoMeta[]>((resolve) => {
        try {
          const tx = db.transaction(META_STORE, 'readonly');
          const req = tx.objectStore(META_STORE).getAll();
          req.onsuccess = () => {
            const raw = Array.isArray(req.result) ? (req.result as CachedLocalVideoMeta[]) : [];
            resolve(raw.filter((r) => r && r.cacheKey && r.sizeBytes > 0).map(toMeta));
          };
          req.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      });
      for (const entry of metaEntries) {
        merged.set(entry.cacheKey, entry);
      }

      return Array.from(merged.values()).sort(
        (a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0)
      );
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

export async function getLocalVaultStorageStatus(): Promise<LocalVaultStorageStatus> {
  const opfsAvailable = isOpfsSupported();
  let persisted = false;
  let browserQuotaBytes = 0;
  let browserUsageBytes = 0;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      // ignore
    }
    try {
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        browserQuotaBytes = Math.max(0, Number(est.quota) || 0);
        browserUsageBytes = Math.max(0, Number(est.usage) || 0);
      }
    } catch {
      // ignore
    }
  }

  const entries = await listLocalVaultEntries();
  const vaultBytesUsed = entries.reduce((sum, e) => sum + Math.max(0, e.sizeBytes || 0), 0);
  const pinnedCount = entries.filter((e) => e.pinned).length;

  return {
    opfsAvailable,
    persisted,
    browserQuotaBytes,
    browserUsageBytes,
    vaultBytesUsed,
    softBudgetBytes: VAULT_SOFT_BUDGET_BYTES,
    entryCount: entries.length,
    pinnedCount,
  };
}

function formatGb(bytes: number): string {
  if (bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(gb >= 10 ? 1 : 2)} GB`;
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

async function writeFileToOpfs(
  file: File | Blob,
  opfsFileName: string,
  onProgress?: (loadedBytes: number, totalBytes: number) => void
): Promise<void> {
  const dir = await getOpfsVaultDir();
  const handle = await dir.getFileHandle(opfsFileName, { create: true });
  const writable = await handle.createWritable();
  const total = file.size;
  let offset = 0;
  try {
    while (offset < total) {
      const end = Math.min(total, offset + OPFS_WRITE_CHUNK_BYTES);
      const chunk = await file.slice(offset, end).arrayBuffer();
      await writable.write(chunk);
      offset = end;
      onProgress?.(offset, total);
    }
    await writable.close();
  } catch (err) {
    try {
      await writable.abort();
    } catch {
      // ignore abort errors
    }
    try {
      await dir.removeEntry(opfsFileName);
    } catch {
      // ignore cleanup errors
    }
    throw err;
  }
}

export async function saveVideoToLocalVault(
  file: File | Blob,
  project: VideoProject,
  computedSignature?: string,
  opts?: {
    onProgress?: (loadedBytes: number, totalBytes: number) => void;
    pinned?: boolean;
  }
): Promise<SaveVaultResult> {
  if (typeof indexedDB === 'undefined') {
    return {
      ok: false,
      code: 'unsupported',
      reason: 'Browser local storage is unavailable in this window.',
    };
  }
  if (!file || file.size <= 0) {
    return {
      ok: false,
      code: 'write_failed',
      reason: 'Empty file cannot be saved to local storage.',
    };
  }

  const contentSignature = String(computedSignature || project.contentSignature || '').trim();
  const originalName =
    (file instanceof File && file.name ? file.name : project.originalName) || 'uploaded-video.mp4';
  const cacheKey = buildVaultCacheKey({
    contentSignature,
    originalName,
    sizeBytes: file.size,
  });

  const existingEntries = await listLocalVaultEntries();
  const existing = existingEntries.find((e) => e.cacheKey === cacheKey);
  const status = await getLocalVaultStorageStatus();
  const opfsAvailable = status.opfsAvailable;

  const quotaCheck = evaluateVaultQuota({
    fileSizeBytes: file.size,
    currentVaultBytes: status.vaultBytesUsed,
    softBudgetBytes: status.softBudgetBytes,
    browserQuotaBytes: status.browserQuotaBytes,
    browserUsageBytes: status.browserUsageBytes,
    opfsAvailable,
    alreadyCachedBytes: existing?.sizeBytes || 0,
  });

  if (!quotaCheck.allowed) {
    const reason =
      quotaCheck.reason === 'too_large_for_idb'
        ? `File is ${formatGb(file.size)}, which exceeds this browser's fallback cache limit (600 MB). Use Chrome or Edge for multi-GB OPFS storage.`
        : quotaCheck.reason === 'soft_budget_exceeded'
        ? `Needs ${formatGb(file.size)} but only ${formatGb(quotaCheck.availableBytes)} remains in your 10 GB Local Vault. Clear unused videos to save this file locally.`
        : `Browser free storage is low (${formatGb(quotaCheck.availableBytes)} available for ${formatGb(file.size)}). Free disk space or clear unused videos.`;
    return {
      ok: false,
      code: quotaCheck.reason,
      reason,
      availableBytes: quotaCheck.availableBytes,
      requiredBytes: quotaCheck.requiredBytes,
    };
  }

  // Ask browser to protect cached videos from automatic eviction
  void requestPersistentVaultStorage();

  const savedAt = new Date().toISOString();
  const opfsFileName = sanitizeOpfsFilename(cacheKey);
  const pinned = opts?.pinned ?? existing?.pinned ?? false;
  const clipCount = Array.isArray(project.clips) ? project.clips.length : 0;

  // Primary engine: streaming OPFS (handles 2–10 GB seamlessly)
  if (opfsAvailable) {
    try {
      await writeFileToOpfs(file, opfsFileName, opts?.onProgress);
      const entry: CachedLocalVideoMeta = {
        cacheKey,
        contentSignature,
        originalName,
        mimeType: file.type || 'video/mp4',
        sizeBytes: file.size,
        duration: project.duration,
        width: project.width,
        height: project.height,
        lastProjectId: project.id,
        savedAt,
        storageBackend: 'opfs',
        opfsFileName,
        pinned,
        savedClipCount: clipCount > 0 ? clipCount : existing?.savedClipCount,
        videoMode: project.videoMode,
      };
      await putMetaRecord(entry);
      // Remove legacy duplicate blob if we upgraded this entry to OPFS
      try {
        const db = await openVaultDb();
        try {
          await new Promise<void>((resolve) => {
            const tx = db.transaction(LEGACY_BLOB_STORE, 'readwrite');
            tx.objectStore(LEGACY_BLOB_STORE).delete(cacheKey);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          });
        } finally {
          db.close();
        }
      } catch {
        // ignore legacy cleanup errors
      }
      if (clipCount > 0) {
        await putSnapshotRecord({
          cacheKey,
          savedAt,
          videoMode: project.videoMode,
          clips: project.clips,
        });
      }
      return { ok: true, backend: 'opfs', entry };
    } catch {
      // Fall through to IndexedDB only if file fits within safe IDB fallback size
      if (file.size > 600 * 1024 * 1024) {
        return {
          ok: false,
          code: 'write_failed',
          reason: 'Could not write large video into browser OPFS storage. Check free disk space.',
        };
      }
    }
  }

  // Fallback engine: IndexedDB blob store (smaller videos or older browsers)
  const record: StoredLocalVideoRecord = {
    cacheKey,
    contentSignature,
    originalName,
    mimeType: file.type || 'video/mp4',
    sizeBytes: file.size,
    duration: project.duration,
    width: project.width,
    height: project.height,
    lastProjectId: project.id,
    savedAt,
    storageBackend: 'indexeddb',
    pinned,
    savedClipCount: clipCount > 0 ? clipCount : existing?.savedClipCount,
    videoMode: project.videoMode,
    blob: file,
  };

  try {
    const db = await openVaultDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([LEGACY_BLOB_STORE, META_STORE], 'readwrite');
        tx.objectStore(LEGACY_BLOB_STORE).put(record);
        tx.objectStore(META_STORE).put(toMeta(record));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed storing video in browser vault.'));
      });
    } finally {
      db.close();
    }
    if (clipCount > 0) {
      await putSnapshotRecord({
        cacheKey,
        savedAt,
        videoMode: project.videoMode,
        clips: project.clips,
      });
    }
    opts?.onProgress?.(file.size, file.size);
    return { ok: true, backend: 'indexeddb', entry: toMeta(record) };
  } catch {
    return {
      ok: false,
      code: 'write_failed',
      reason: 'Could not save video into browser storage. Check available disk space.',
    };
  }
}

export async function saveProjectSnapshotToVault(project: VideoProject): Promise<void> {
  if (typeof indexedDB === 'undefined' || !project) return;
  const entries = await listLocalVaultEntries();
  const matched = findMatchingVaultEntry(project, entries);
  if (!matched) return;
  const savedAt = new Date().toISOString();
  const clipCount = Array.isArray(project.clips) ? project.clips.length : 0;
  await putSnapshotRecord({
    cacheKey: matched.cacheKey,
    savedAt,
    videoMode: project.videoMode,
    clips: project.clips || [],
  });
  await putMetaRecord({
    ...matched,
    lastProjectId: project.id,
    savedClipCount: clipCount,
    videoMode: project.videoMode,
    duration: project.duration || matched.duration,
    width: project.width || matched.width,
    height: project.height || matched.height,
  });
}

export async function getLocalVaultFile(
  cacheKey: string
): Promise<{ meta: CachedLocalVideoMeta; file: File } | null> {
  if (typeof indexedDB === 'undefined' || !cacheKey) return null;
  const meta = await getMetaRecord(cacheKey);

  // Try OPFS first if metadata indicates OPFS (or filename exists)
  if (meta?.storageBackend === 'opfs' && isOpfsSupported()) {
    try {
      const dir = await getOpfsVaultDir();
      const handle = await dir.getFileHandle(meta.opfsFileName || sanitizeOpfsFilename(cacheKey));
      const rawFile = await handle.getFile();
      const file =
        rawFile.name === meta.originalName && (!meta.mimeType || rawFile.type === meta.mimeType)
          ? rawFile
          : new File([rawFile], meta.originalName, { type: meta.mimeType || rawFile.type || 'video/mp4' });
      return { meta, file };
    } catch {
      return null;
    }
  }

  // Fallback / legacy IndexedDB blob lookup
  try {
    const db = await openVaultDb();
    try {
      const record = await new Promise<StoredLocalVideoRecord | null>((resolve, reject) => {
        const tx = db.transaction(LEGACY_BLOB_STORE, 'readonly');
        const req = tx.objectStore(LEGACY_BLOB_STORE).get(cacheKey);
        req.onsuccess = () => resolve((req.result as StoredLocalVideoRecord) || null);
        req.onerror = () => reject(req.error || new Error('Failed retrieving cached video.'));
      });
      if (!record || !record.blob) return null;
      const resolvedMeta = meta ? { ...toMeta(record), ...meta } : toMeta(record);
      const file = new File([record.blob], resolvedMeta.originalName, {
        type: resolvedMeta.mimeType || 'video/mp4',
      });
      return { meta: resolvedMeta, file };
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function getLocalVaultBlob(cacheKey: string): Promise<StoredLocalVideoRecord | null> {
  const found = await getLocalVaultFile(cacheKey);
  if (!found) return null;
  return {
    ...found.meta,
    blob: found.file,
  };
}

export async function setLocalVaultEntryPinned(
  cacheKey: string,
  pinned: boolean
): Promise<boolean> {
  if (typeof indexedDB === 'undefined' || !cacheKey) return false;
  const entries = await listLocalVaultEntries();
  const target = entries.find((e) => e.cacheKey === cacheKey);
  if (!target) return false;
  await putMetaRecord({ ...target, pinned });
  return true;
}

export async function removeLocalVaultEntry(cacheKey: string): Promise<void> {
  if (typeof indexedDB === 'undefined' || !cacheKey) return;
  const meta = await getMetaRecord(cacheKey);

  // Clean up OPFS file if present
  if (isOpfsSupported()) {
    try {
      const dir = await getOpfsVaultDir();
      await dir.removeEntry(meta?.opfsFileName || sanitizeOpfsFilename(cacheKey));
    } catch {
      // ignore missing OPFS entry
    }
  }

  try {
    const db = await openVaultDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([LEGACY_BLOB_STORE, META_STORE, SNAPSHOT_STORE], 'readwrite');
        tx.objectStore(LEGACY_BLOB_STORE).delete(cacheKey);
        tx.objectStore(META_STORE).delete(cacheKey);
        tx.objectStore(SNAPSHOT_STORE).delete(cacheKey);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed removing cached video.'));
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore vault removal errors
  }
}

export async function clearUnpinnedLocalVaultEntries(): Promise<{
  removedCount: number;
  freedBytes: number;
}> {
  const entries = await listLocalVaultEntries();
  const clearable = getClearableVaultEntries(entries);
  let freedBytes = 0;
  for (const entry of clearable) {
    freedBytes += Math.max(0, entry.sizeBytes || 0);
    await removeLocalVaultEntry(entry.cacheKey);
  }
  return { removedCount: clearable.length, freedBytes };
}

export async function removeLocalVaultForProject(
  project: Pick<VideoProject, 'id' | 'originalName' | 'sizeBytes' | 'contentSignature'>,
  opts?: { force?: boolean }
): Promise<void> {
  const entries = await listLocalVaultEntries();
  const normName = normalizeMediaFilename(project.originalName);
  const matching = entries.filter(
    (entry) =>
      (opts?.force || !entry.pinned) &&
      ((project.contentSignature && entry.contentSignature === project.contentSignature) ||
        entry.lastProjectId === project.id ||
        (normName &&
          normalizeMediaFilename(entry.originalName) === normName &&
          entry.sizeBytes === project.sizeBytes))
  );
  await Promise.all(matching.map((entry) => removeLocalVaultEntry(entry.cacheKey)));
}
