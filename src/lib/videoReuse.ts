import type { VideoProject } from '../types.ts';

export const SIGNATURE_SLICE_BYTES = 65536;

export interface SliceRange {
  offset: number;
  length: number;
}

export interface ReusableProjectLike {
  id: string;
  originalName: string;
  sizeBytes: number;
  contentSignature?: string;
  createdAt?: string;
  hasVideo?: boolean;
}

export const VAULT_SOFT_BUDGET_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB target soft budget
export const VAULT_INDEXEDDB_MAX_FILE_BYTES = 600 * 1024 * 1024; // 600 MB fallback cap without OPFS
export const VAULT_SAFETY_HEADROOM_BYTES = 256 * 1024 * 1024; // Keep 256 MB buffer on device disk

export type LocalVaultStorageBackend = 'opfs' | 'indexeddb';

export interface CachedLocalVideoMeta {
  cacheKey: string;
  contentSignature: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  duration?: number;
  width?: number;
  height?: number;
  lastProjectId?: string;
  savedAt: string;
  storageBackend?: LocalVaultStorageBackend;
  opfsFileName?: string;
  pinned?: boolean;
  savedClipCount?: number;
  videoMode?: VideoProject['videoMode'];
}

export interface VaultQuotaCheckResult {
  allowed: boolean;
  reason?: 'too_large_for_idb' | 'soft_budget_exceeded' | 'browser_quota_low';
  availableBytes: number;
  requiredBytes: number;
}

export function sanitizeOpfsFilename(cacheKey: string): string {
  const safe = String(cacheKey || 'video')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 96);
  return `${safe || 'video'}.bin`;
}

export function evaluateVaultQuota(params: {
  fileSizeBytes: number;
  currentVaultBytes: number;
  softBudgetBytes?: number;
  browserQuotaBytes?: number;
  browserUsageBytes?: number;
  opfsAvailable: boolean;
  alreadyCachedBytes?: number;
}): VaultQuotaCheckResult {
  const requiredBytes = Math.max(0, Math.floor(Number(params.fileSizeBytes) || 0));
  const softBudget =
    params.softBudgetBytes && params.softBudgetBytes > 0
      ? Math.floor(params.softBudgetBytes)
      : VAULT_SOFT_BUDGET_BYTES;
  const replacingBytes = Math.max(0, Math.floor(Number(params.alreadyCachedBytes) || 0));
  const effectiveCurrent = Math.max(0, Math.floor(Number(params.currentVaultBytes) || 0) - replacingBytes);
  const softAvailable = Math.max(0, softBudget - effectiveCurrent);

  let browserAvailable = Infinity;
  if (
    typeof params.browserQuotaBytes === 'number' &&
    Number.isFinite(params.browserQuotaBytes) &&
    params.browserQuotaBytes > 0
  ) {
    const usage = Math.max(0, Number(params.browserUsageBytes) || 0);
    browserAvailable = Math.max(
      0,
      params.browserQuotaBytes - Math.max(0, usage - replacingBytes) - VAULT_SAFETY_HEADROOM_BYTES
    );
  }

  const availableBytes = Math.floor(Math.min(softAvailable, browserAvailable));

  if (!params.opfsAvailable && requiredBytes > VAULT_INDEXEDDB_MAX_FILE_BYTES) {
    return {
      allowed: false,
      reason: 'too_large_for_idb',
      availableBytes,
      requiredBytes,
    };
  }

  if (requiredBytes > softAvailable) {
    return {
      allowed: false,
      reason: 'soft_budget_exceeded',
      availableBytes,
      requiredBytes,
    };
  }

  if (requiredBytes > browserAvailable) {
    return {
      allowed: false,
      reason: 'browser_quota_low',
      availableBytes,
      requiredBytes,
    };
  }

  return {
    allowed: true,
    availableBytes,
    requiredBytes,
  };
}

export function getClearableVaultEntries(
  entries: CachedLocalVideoMeta[]
): CachedLocalVideoMeta[] {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  return entries.filter((entry) => entry && !entry.pinned);
}

export function normalizeMediaFilename(filename: string): string {
  const base = String(filename || '')
    .split(/[\\/]/)
    .pop() || '';
  return base.trim().toLowerCase();
}

export function getSignatureSliceRanges(sizeBytes: number): SliceRange[] {
  const size = Math.max(0, Math.floor(Number(sizeBytes) || 0));
  if (size <= 0) return [];
  const headLen = Math.min(SIGNATURE_SLICE_BYTES, size);
  const ranges: SliceRange[] = [{ offset: 0, length: headLen }];
  if (size > SIGNATURE_SLICE_BYTES) {
    const midOffset = Math.max(0, Math.floor(size / 2) - Math.floor(SIGNATURE_SLICE_BYTES / 2));
    const midLen = Math.min(SIGNATURE_SLICE_BYTES, size - midOffset);
    ranges.push({ offset: midOffset, length: midLen });

    const tailOffset = Math.max(0, size - SIGNATURE_SLICE_BYTES);
    const tailLen = Math.min(SIGNATURE_SLICE_BYTES, size - tailOffset);
    ranges.push({ offset: tailOffset, length: tailLen });
  }
  return ranges;
}

export function formatContentSignature(sizeBytes: number, digestHex: string): string {
  const size = Math.max(0, Math.floor(Number(sizeBytes) || 0));
  const cleanHex = String(digestHex || '')
    .toLowerCase()
    .replace(/[^0-9a-f]/g, '')
    .slice(0, 24);
  if (!size || !cleanHex) return '';
  return `sig_v1_${size}_${cleanHex}`;
}

export function buildVaultCacheKey(params: {
  contentSignature?: string;
  originalName: string;
  sizeBytes: number;
}): string {
  const sig = String(params.contentSignature || '').trim();
  if (sig) return sig;
  return `name_${normalizeMediaFilename(params.originalName)}_${Math.max(
    0,
    Math.floor(Number(params.sizeBytes) || 0)
  )}`;
}

export function findReusableUploadedProject<T extends ReusableProjectLike>(
  projects: T[],
  query: {
    filename?: string;
    sizeBytes: number;
    contentSignature?: string;
    requireVideo?: boolean;
  }
): T | null {
  if (!Array.isArray(projects) || projects.length === 0) return null;
  const querySize = Math.floor(Number(query.sizeBytes) || 0);
  if (querySize <= 0) return null;

  const sorted = [...projects].sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
    return tb - ta;
  });

  const eligible = query.requireVideo
    ? sorted.filter((p) => p.hasVideo !== false)
    : sorted;

  const cleanSig = String(query.contentSignature || '').trim();
  if (cleanSig) {
    const bySig = eligible.find(
      (p) => p.contentSignature && p.contentSignature === cleanSig
    );
    if (bySig) return bySig;
  }

  const normQueryName = normalizeMediaFilename(query.filename || '');
  if (normQueryName) {
    const byNameSize = eligible.find(
      (p) =>
        normalizeMediaFilename(p.originalName) === normQueryName &&
        Math.floor(Number(p.sizeBytes) || 0) === querySize
    );
    if (byNameSize) return byNameSize;
  }

  return null;
}

export function buildSourceIdentityKey(
  project: Pick<ReusableProjectLike, 'originalName' | 'sizeBytes' | 'contentSignature'>
): string {
  const sig = String(project.contentSignature || '').trim();
  if (sig) return sig;
  return `name_${normalizeMediaFilename(project.originalName)}_${Math.max(
    0,
    Math.floor(Number(project.sizeBytes) || 0)
  )}`;
}

export function dedupeUniqueSourceProjects<T extends ReusableProjectLike>(projects: T[]): T[] {
  if (!Array.isArray(projects) || projects.length === 0) return [];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const proj of projects) {
    const key = buildSourceIdentityKey(proj);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(proj);
  }
  return out;
}

export function findMatchingVaultEntry(
  project: Pick<VideoProject, 'id' | 'originalName' | 'sizeBytes' | 'contentSignature'>,
  vaultEntries: CachedLocalVideoMeta[]
): CachedLocalVideoMeta | null {
  if (!Array.isArray(vaultEntries) || vaultEntries.length === 0) return null;
  const sig = String(project.contentSignature || '').trim();
  const normName = normalizeMediaFilename(project.originalName);
  const size = Math.floor(Number(project.sizeBytes) || 0);
  if (sig) {
    const bySig = vaultEntries.find(
      (entry) => entry.contentSignature && entry.contentSignature === sig
    );
    if (bySig) return bySig;
  }
  const byId = vaultEntries.find((entry) => entry.lastProjectId && entry.lastProjectId === project.id);
  if (byId) return byId;
  if (normName) {
    const byName = vaultEntries.find(
      (entry) =>
        normalizeMediaFilename(entry.originalName) === normName &&
        Math.floor(Number(entry.sizeBytes) || 0) === size
    );
    if (byName) return byName;
  }
  return null;
}

export function isProjectCachedInVault(
  project: Pick<VideoProject, 'id' | 'originalName' | 'sizeBytes' | 'contentSignature'>,
  vaultEntries: CachedLocalVideoMeta[]
): boolean {
  return Boolean(findMatchingVaultEntry(project, vaultEntries));
}

export function getRestorableVaultEntries(
  serverProjects: VideoProject[],
  vaultEntries: CachedLocalVideoMeta[]
): CachedLocalVideoMeta[] {
  if (!Array.isArray(vaultEntries) || vaultEntries.length === 0) return [];
  const serverIds = new Set(serverProjects.map((p) => p.id));
  const out: CachedLocalVideoMeta[] = [];
  const seenKeys = new Set<string>();

  const sorted = [...vaultEntries].sort((a, b) => {
    const ta = a.savedAt ? Date.parse(a.savedAt) || 0 : 0;
    const tb = b.savedAt ? Date.parse(b.savedAt) || 0 : 0;
    return tb - ta;
  });

  for (const entry of sorted) {
    if (!entry || entry.sizeBytes <= 0) continue;
    if (entry.lastProjectId && serverIds.has(entry.lastProjectId)) continue;
    const match = findReusableUploadedProject(serverProjects, {
      filename: entry.originalName,
      sizeBytes: entry.sizeBytes,
      contentSignature: entry.contentSignature,
    });
    if (match) continue;
    const dedupKey = entry.contentSignature || buildVaultCacheKey(entry);
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    out.push(entry);
  }
  return out;
}
