import type { VideoProject } from '../types';
import {
  buildVaultCacheKey,
  type CachedLocalVideoMeta,
  formatContentSignature,
  getSignatureSliceRanges,
  normalizeMediaFilename,
} from './videoReuse';

const DB_NAME = 'klipcut_local_video_vault_v1';
const STORE_NAME = 'videos';
const MAX_VAULT_FILE_BYTES = 600 * 1024 * 1024; // 600 MB browser cache guard

export interface StoredLocalVideoRecord extends CachedLocalVideoMeta {
  blob: Blob;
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
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'cacheKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed opening video cache DB.'));
  });
}

function toMeta(rec: StoredLocalVideoRecord): CachedLocalVideoMeta {
  const { blob: _blob, ...meta } = rec;
  return meta;
}

export async function saveVideoToLocalVault(
  file: File | Blob,
  project: VideoProject,
  computedSignature?: string
): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  if (!file || file.size <= 0 || file.size > MAX_VAULT_FILE_BYTES) return false;
  const contentSignature =
    String(computedSignature || project.contentSignature || '').trim();
  const originalName =
    (file instanceof File && file.name ? file.name : project.originalName) || 'uploaded-video.mp4';
  const cacheKey = buildVaultCacheKey({
    contentSignature,
    originalName,
    sizeBytes: file.size,
  });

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
    savedAt: new Date().toISOString(),
    blob: file,
  };

  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed storing video in browser vault.'));
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function listLocalVaultEntries(): Promise<CachedLocalVideoMeta[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const db = await openVaultDb();
    const entries = await new Promise<CachedLocalVideoMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const raw = Array.isArray(req.result) ? (req.result as StoredLocalVideoRecord[]) : [];
        resolve(
          raw
            .filter((r) => r && r.cacheKey && r.sizeBytes > 0)
            .map(toMeta)
            .sort((a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0))
        );
      };
      req.onerror = () => reject(req.error || new Error('Failed reading browser video vault.'));
    });
    db.close();
    return entries;
  } catch {
    return [];
  }
}

export async function getLocalVaultBlob(cacheKey: string): Promise<StoredLocalVideoRecord | null> {
  if (typeof indexedDB === 'undefined' || !cacheKey) return null;
  try {
    const db = await openVaultDb();
    const record = await new Promise<StoredLocalVideoRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(cacheKey);
      req.onsuccess = () => resolve((req.result as StoredLocalVideoRecord) || null);
      req.onerror = () => reject(req.error || new Error('Failed retrieving cached video.'));
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function removeLocalVaultEntry(cacheKey: string): Promise<void> {
  if (typeof indexedDB === 'undefined' || !cacheKey) return;
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed removing cached video.'));
    });
    db.close();
  } catch {
    // ignore vault removal errors
  }
}

export async function removeLocalVaultForProject(
  project: Pick<VideoProject, 'id' | 'originalName' | 'sizeBytes' | 'contentSignature'>
): Promise<void> {
  const entries = await listLocalVaultEntries();
  const normName = normalizeMediaFilename(project.originalName);
  const matching = entries.filter(
    (entry) =>
      (project.contentSignature && entry.contentSignature === project.contentSignature) ||
      entry.lastProjectId === project.id ||
      (normName &&
        normalizeMediaFilename(entry.originalName) === normName &&
        entry.sizeBytes === project.sizeBytes)
  );
  await Promise.all(matching.map((entry) => removeLocalVaultEntry(entry.cacheKey)));
}
