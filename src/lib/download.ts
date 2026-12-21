import { getAuthHeaders, mediaUrl } from './api.ts';

const DOWNLOAD_CHUNK_BYTES = 4 * 1024 * 1024;
const DOWNLOAD_CONCURRENCY = 3;
export const DIRECT_DOWNLOAD_MAX_BYTES = 24 * 1024 * 1024;

function assertNotHtmlResponse(res: Response): void {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error(
      'Received an HTML security page instead of the MP4 file. Please refresh the preview frame and try downloading again.'
    );
  }
}

async function readErrorMessage(res: Response): Promise<string> {
  let msg = `Download failed (HTTP ${res.status}).`;
  try {
    const data = (await res.json()) as { error?: string };
    if (data?.error) msg = data.error;
  } catch {
    // ignore non-JSON body
  }
  return msg;
}

const DOWNLOAD_CHUNK_TIMEOUT_MS = 25_000;

export function isAbortError(err: unknown): boolean {
  return (
    err instanceof DOMException
      ? err.name === 'AbortError'
      : err instanceof Error && err.name === 'AbortError'
  );
}

function createAbortError(): DOMException {
  return new DOMException('Download aborted.', 'AbortError');
}

function waitMsWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) {
    return new Promise((r) => setTimeout(r, ms));
  }
  if (signal.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchChunkWithRetry(
  targetUrl: string,
  headers: Record<string, string>,
  maxAttempts = 3,
  callerSignal?: AbortSignal
): Promise<Response> {
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (callerSignal?.aborted) {
      throw createAbortError();
    }
    const attemptController = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      attemptController.abort();
    }, DOWNLOAD_CHUNK_TIMEOUT_MS);
    const onCallerAbort = () => attemptController.abort();
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

    try {
      const res = await fetch(targetUrl, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers,
        signal: attemptController.signal,
      });
      if (res.status >= 500 && res.status < 600 && attempt < maxAttempts) {
        await waitMsWithSignal(600 * attempt, callerSignal);
        continue;
      }
      return res;
    } catch (err) {
      if (callerSignal?.aborted) {
        throw createAbortError();
      }
      lastErr = timedOut
        ? new Error('Download timed out while fetching MP4 chunk. Please try downloading again.')
        : err;
      if (attempt < maxAttempts) {
        await waitMsWithSignal(600 * attempt, callerSignal);
      }
    } finally {
      clearTimeout(timeoutId);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network error while downloading MP4.');
}

const MP4_BOX_TYPES = new Set(['ftyp', 'moov', 'mdat', 'free', 'wide', 'skip', 'styp', 'pdin']);

export function assertValidBinaryBuffer(buf: ArrayBuffer, expectedMime: string): void {
  if (buf.byteLength === 0) {
    throw new Error('Downloaded file was empty.');
  }
  const headBytes = new Uint8Array(buf, 0, Math.min(buf.byteLength, 512));
  const headText = new TextDecoder('utf-8', { fatal: false }).decode(headBytes).trimStart().toLowerCase();
  if (
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<head') ||
    headText.startsWith('<script') ||
    headText.includes('verifycansetcookies')
  ) {
    throw new Error(
      'Received an HTML security page instead of the MP4 file. Please refresh the preview frame and try downloading again.'
    );
  }
  if (expectedMime.toLowerCase().includes('video/mp4') && buf.byteLength >= 8) {
    const boxType = String.fromCharCode(
      headBytes[4],
      headBytes[5],
      headBytes[6],
      headBytes[7]
    ).toLowerCase();
    if (!MP4_BOX_TYPES.has(boxType)) {
      throw new Error('Downloaded file is not a valid MP4 video stream.');
    }
  }
}

export function triggerAnchorDownload(href: string, filename: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function fetchBinaryInChunks(
  url: string,
  fallbackMime = 'video/mp4',
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const targetUrl = mediaUrl(url);
  const firstRes = await fetchChunkWithRetry(
    targetUrl,
    {
      ...getAuthHeaders(),
      Range: `bytes=0-${DOWNLOAD_CHUNK_BYTES - 1}`,
    },
    3,
    signal
  );

  if (!firstRes.ok && firstRes.status !== 206) {
    throw new Error(await readErrorMessage(firstRes));
  }
  assertNotHtmlResponse(firstRes);

  const serverMime = (firstRes.headers.get('content-type') || '').split(';')[0].trim();
  const resolvedMime =
    serverMime && serverMime !== 'application/octet-stream' ? serverMime : fallbackMime;

  if (firstRes.status !== 206) {
    const buf = await firstRes.arrayBuffer();
    if (signal?.aborted) throw createAbortError();
    assertValidBinaryBuffer(buf, resolvedMime);
    onProgress?.(100);
    return new Blob([buf], { type: resolvedMime });
  }

  const contentRange = firstRes.headers.get('content-range') || '';
  const match = contentRange.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  const firstBuf = await firstRes.arrayBuffer();
  if (signal?.aborted) throw createAbortError();
  assertValidBinaryBuffer(firstBuf, resolvedMime);
  if (!match || match[3] === '*') {
    onProgress?.(100);
    return new Blob([firstBuf], { type: resolvedMime });
  }

  const firstEnd = parseInt(match[2], 10);
  const totalBytes = parseInt(match[3], 10);
  if (!Number.isFinite(totalBytes) || firstEnd + 1 >= totalBytes) {
    onProgress?.(100);
    return new Blob([firstBuf], { type: resolvedMime });
  }

  let loadedBytes = firstBuf.byteLength;
  onProgress?.(Math.min(99, Math.round((loadedBytes / totalBytes) * 100)));

  const ranges: Array<{ start: number; end: number; idx: number }> = [];
  let cursor = firstEnd + 1;
  let idx = 1;
  while (cursor < totalBytes) {
    const end = Math.min(totalBytes - 1, cursor + DOWNLOAD_CHUNK_BYTES - 1);
    ranges.push({ start: cursor, end, idx });
    cursor = end + 1;
    idx += 1;
  }

  const chunks: ArrayBuffer[] = new Array(ranges.length + 1);
  chunks[0] = firstBuf;

  let nextTask = 0;
  const worker = async () => {
    while (nextTask < ranges.length) {
      if (signal?.aborted) throw createAbortError();
      const task = ranges[nextTask++];
      const res = await fetchChunkWithRetry(
        targetUrl,
        {
          ...getAuthHeaders(),
          Range: `bytes=${task.start}-${task.end}`,
        },
        3,
        signal
      );
      if (!res.ok && res.status !== 206) {
        throw new Error(await readErrorMessage(res));
      }
      assertNotHtmlResponse(res);
      const buf = await res.arrayBuffer();
      if (signal?.aborted) throw createAbortError();
      chunks[task.idx] = buf;
      loadedBytes += buf.byteLength;
      onProgress?.(Math.min(99, Math.round((loadedBytes / totalBytes) * 100)));
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, ranges.length) }, () => worker())
  );

  const blob = new Blob(chunks, { type: resolvedMime });
  if (blob.size === 0) {
    throw new Error('Downloaded file was empty.');
  }
  onProgress?.(100);
  return blob;
}

export async function createExportBlobUrl(
  url: string,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<string> {
  const cleanUrl = url.replace(/([?&])download=1(&?)/, (_m, sep, trailing) =>
    sep === '?' && trailing ? '?' : trailing ? sep : ''
  );
  const typedBlob = await fetchBinaryInChunks(cleanUrl, 'video/mp4', onProgress, signal);
  return URL.createObjectURL(typedBlob);
}

export async function downloadExportFile(
  url: string,
  filename: string,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<string> {
  const blobUrl = await createExportBlobUrl(url, onProgress, signal);
  triggerAnchorDownload(blobUrl, filename);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5 * 60 * 1000);
  return blobUrl;
}

export function downloadTextFile(content: string, filename: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  triggerAnchorDownload(blobUrl, filename);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30 * 1000);
}

export async function downloadExportPackZip(
  payload: unknown,
  fallbackFilename: string
): Promise<void> {
  const res = await fetch(mediaUrl('/api/exports/pack'), {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(await readErrorMessage(res));
  }
  assertNotHtmlResponse(res);

  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error('Generated export pack ZIP was empty.');
  }

  const headerBytes = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
  const isZipMagic = headerBytes.length >= 2 && headerBytes[0] === 0x50 && headerBytes[1] === 0x4b;
  if (!isZipMagic) {
    throw new Error('Server returned an unexpected file instead of a ZIP archive.');
  }

  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const resolvedName = match?.[1]?.trim() || fallbackFilename;

  const blobUrl = URL.createObjectURL(blob);
  triggerAnchorDownload(blobUrl, resolvedName);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5 * 60 * 1000);
}
