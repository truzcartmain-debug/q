import {
  computeBackoffDelayMs,
  isJsonResponseBody,
  parseRetryAfterMs,
  shouldRetryHttpResponse,
} from './httpRetry';

const rawBase = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || '';
export const API_BASE_URL = rawBase.replace(/\/+$/, '');

const APP_MODE_STORAGE_KEY = 'klipcut_app_mode';

function readStoredAppMode(): 'owner' | 'customer' {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(APP_MODE_STORAGE_KEY) === 'customer'
        ? 'customer'
        : 'owner';
    }
  } catch {
    // ignore storage errors
  }
  return 'owner';
}

// Session Bearer token kept strictly in JS memory (never stored in localStorage/sessionStorage)
let inMemoryAuthToken: string | null = null;
let inMemoryOwnerToken: string | null = null;
let inMemoryMediaToken: string | null = null;
let inMemoryAiModel: string | null = null;
let inMemoryAiMode: string | null = null;
let inMemoryAppMode: 'owner' | 'customer' = readStoredAppMode();

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token && token.trim() ? token.trim() : null;
}

export function setOwnerToken(token: string | null): void {
  inMemoryOwnerToken = token && token.trim() ? token.trim() : null;
}

export function getOwnerToken(): string | null {
  return inMemoryOwnerToken;
}

export function getAppMode(): 'owner' | 'customer' {
  return inMemoryAppMode;
}

export function setAppMode(mode: 'owner' | 'customer'): void {
  inMemoryAppMode = mode === 'customer' ? 'customer' : 'owner';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (inMemoryAppMode === 'customer') {
        window.localStorage.setItem(APP_MODE_STORAGE_KEY, 'customer');
      } else {
        window.localStorage.removeItem(APP_MODE_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function setMediaToken(token: string | null): void {
  inMemoryMediaToken = token && token.trim() ? token.trim() : null;
}

export function setSelectedAiModelHeader(model: string | null): void {
  inMemoryAiModel = model && model.trim() ? model.trim() : null;
}

export function setSelectedAiModeHeader(mode: string | null): void {
  inMemoryAiMode = mode && mode.trim() ? mode.trim() : null;
}

export function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    'X-App-Mode': inMemoryAppMode,
  };
  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  }
  if (inMemoryOwnerToken) {
    headers['X-Owner-Token'] = inMemoryOwnerToken;
  }
  if (inMemoryAiModel && inMemoryAiModel !== 'auto') {
    headers['X-AI-Model'] = inMemoryAiModel;
  }
  if (inMemoryAiMode) {
    headers['X-AI-Mode'] = inMemoryAiMode;
  }
  return headers;
}

export function apiUrl(path: string): string {
  if (!path) return API_BASE_URL || '';
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

export function mediaUrl(path: string): string {
  const base = apiUrl(path);
  if (!base || !inMemoryMediaToken) return base;
  if (/[?&]mt=/.test(base)) return base;
  return `${base}${base.includes('?') ? '&' : '?'}mt=${encodeURIComponent(inMemoryMediaToken)}`;
}

function sleepWithSignal(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (!signal) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const mergedHeaders = new Headers(init.headers);
  const authHdrs = getAuthHeaders();
  for (const [k, v] of Object.entries(authHdrs)) {
    if (!mergedHeaders.has(k)) {
      mergedHeaders.set(k, v);
    }
  }

  const method = (init.method || 'GET').toUpperCase();
  const targetUrl = apiUrl(path);
  const maxRetries = 3;

  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(targetUrl, {
      ...init,
      credentials: 'include',
      headers: mergedHeaders,
    });

    if (res.ok || attempt >= maxRetries) {
      return res;
    }

    if (res.status !== 429 && res.status !== 502 && res.status !== 503 && res.status !== 504) {
      return res;
    }

    let isJsonBody = false;
    if (res.status === 429) {
      try {
        const previewText = await res.clone().text();
        isJsonBody = isJsonResponseBody(previewText, res.headers.get('content-type'));
      } catch {
        isJsonBody = false;
      }
    }

    if (
      !shouldRetryHttpResponse({
        method,
        status: res.status,
        isJsonBody,
        attempt,
        maxRetries,
      })
    ) {
      return res;
    }

    const retryAfterMs = parseRetryAfterMs(res.headers.get('Retry-After'));
    const delayMs = computeBackoffDelayMs({
      attempt,
      retryAfterMs,
      baseDelayMs: res.status === 429 ? 1200 : 800,
      maxDelayMs: 15_000,
    });
    await sleepWithSignal(delayMs, init.signal);
  }
}

export async function safeParseJson<T = Record<string, unknown>>(res: Response): Promise<T> {
  const raw = await res.text();
  if (!raw.trim()) {
    if (!res.ok) {
      if (res.status === 429) {
        throw new Error(
          'The server is temporarily busy handling requests (HTTP 429). Please wait a few seconds and try again.'
        );
      }
      throw new Error(`Request failed with HTTP ${res.status}. Please try again.`);
    }
    return {} as T;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    if (!res.ok) {
      if (res.status === 404 || res.status === 405) {
        throw new Error(
          `Backend API returned HTTP ${res.status}. If you deployed the frontend to Vercel, connect a persistent Node backend via VITE_API_URL or vercel.json /api rewrites.`
        );
      }
      if (res.status === 429) {
        throw new Error(
          'The server is temporarily busy handling requests (HTTP 429). Please wait a few seconds and try again.'
        );
      }
      throw new Error(`Request failed with HTTP ${res.status}. Please try again.`);
    }
    throw new Error('Server returned an unexpected non-JSON response.');
  }
}
