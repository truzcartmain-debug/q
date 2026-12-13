export interface RetryBackoffOptions {
  attempt: number;
  retryAfterMs?: number | null;
  baseDelayMs?: number;
  maxDelayMs?: number;
  randomValue?: number;
}

export interface RetryDecisionInput {
  method?: string;
  status: number;
  isJsonBody: boolean;
  attempt: number;
  maxRetries: number;
}

const MIN_RETRY_AFTER_MS = 500;
const MAX_RETRY_AFTER_MS = 20_000;

export function parseRetryAfterMs(
  headerValue: string | null | undefined,
  now = Date.now()
): number | null {
  if (!headerValue || typeof headerValue !== 'string') return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (!Number.isFinite(seconds)) return null;
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(MIN_RETRY_AFTER_MS, Math.round(seconds * 1000)));
  }

  const targetMs = Date.parse(trimmed);
  if (Number.isFinite(targetMs)) {
    const delta = targetMs - now;
    if (delta <= 0) return MIN_RETRY_AFTER_MS;
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(MIN_RETRY_AFTER_MS, Math.round(delta)));
  }

  return null;
}

export function computeBackoffDelayMs(opts: RetryBackoffOptions): number {
  const base = Math.max(200, opts.baseDelayMs ?? 1100);
  const maxDelay = Math.max(base, opts.maxDelayMs ?? 15_000);
  const attempt = Math.max(0, Math.floor(opts.attempt));
  const jitterSeed =
    typeof opts.randomValue === 'number' && Number.isFinite(opts.randomValue)
      ? Math.min(1, Math.max(0, opts.randomValue))
      : Math.random();

  if (typeof opts.retryAfterMs === 'number' && Number.isFinite(opts.retryAfterMs) && opts.retryAfterMs > 0) {
    const jitter = Math.round(jitterSeed * 350);
    return Math.min(maxDelay, Math.max(MIN_RETRY_AFTER_MS, Math.round(opts.retryAfterMs) + jitter));
  }

  const exponential = Math.min(maxDelay, base * 2 ** attempt);
  const jitter = Math.round(exponential * 0.25 * jitterSeed);
  return Math.min(maxDelay, exponential + jitter);
}

export function isJsonResponseBody(rawText: string, contentType?: string | null): boolean {
  const trimmed = rawText.trim();
  if (!trimmed) return false;
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return false;
  }
  if (contentType && !/json/i.test(contentType) && trimmed.startsWith('<')) {
    return false;
  }
  try {
    const parsed = JSON.parse(trimmed);
    return parsed !== null && typeof parsed === 'object';
  } catch {
    return false;
  }
}

export function isSafeIdempotentMethod(method?: string): boolean {
  const upper = (method || 'GET').toUpperCase();
  return upper === 'GET' || upper === 'HEAD' || upper === 'OPTIONS' || upper === 'PUT' || upper === 'DELETE';
}

export function shouldRetryHttpResponse(input: RetryDecisionInput): boolean {
  if (input.attempt >= input.maxRetries) return false;
  const method = (input.method || 'GET').toUpperCase();

  if (input.status === 429) {
    // Always retry safe/idempotent methods on 429; for POST/PATCH, retry only when a reverse proxy
    // (not our app's JSON error handler) returned a plain-text/HTML 429 throttle page.
    if (isSafeIdempotentMethod(method)) return true;
    return !input.isJsonBody;
  }

  if (input.status === 502 || input.status === 503 || input.status === 504) {
    return method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
  }

  return false;
}

export function shouldRetryUploadChunk(status: number, attempt: number, maxAttempts: number): boolean {
  if (attempt >= maxAttempts - 1) return false;
  return status === 0 || status === 429 || status >= 500;
}
