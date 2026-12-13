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

export function isProjectCachedInVault(
  project: Pick<VideoProject, 'id' | 'originalName' | 'sizeBytes' | 'contentSignature'>,
  vaultEntries: CachedLocalVideoMeta[]
): boolean {
  if (!Array.isArray(vaultEntries) || vaultEntries.length === 0) return false;
  const sig = String(project.contentSignature || '').trim();
  const normName = normalizeMediaFilename(project.originalName);
  const size = Math.floor(Number(project.sizeBytes) || 0);
  return vaultEntries.some((entry) => {
    if (sig && entry.contentSignature && entry.contentSignature === sig) return true;
    if (entry.lastProjectId && entry.lastProjectId === project.id) return true;
    return (
      Boolean(normName) &&
      normalizeMediaFilename(entry.originalName) === normName &&
      Math.floor(Number(entry.sizeBytes) || 0) === size
    );
  });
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
