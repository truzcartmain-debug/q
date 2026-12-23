import crypto from "crypto";
import fs from "fs";
import path from "path";

export type QuotaProvider = "gemini" | "openai" | "groq" | "openrouter";

export type QuotaErrorKind =
  | "auth"
  | "forbidden"
  | "billing"
  | "rate_limit"
  | "not_found"
  | "transient"
  | "bad_request";

export interface ModelQuotaDefaults {
  rpm: number;
  rpd: number;
  tpm: number;
}

export const DEFAULT_MODEL_QUOTA_LIMITS: Record<string, ModelQuotaDefaults> = {
  "gemini-4-hydrogen": { rpm: 15, rpd: 1500, tpm: 1_000_000 },
  "gemini-3.5-flash-lite": { rpm: 30, rpd: 1500, tpm: 1_000_000 },
  "gemini-3.5-transcribe": { rpm: 20, rpd: 1500, tpm: 500_000 },
  "gemini-3.8-flash-lite-tts": { rpm: 15, rpd: 500, tpm: 200_000 },
  "whisper-large-v3-turbo": { rpm: 20, rpd: 2000, tpm: 120_000 },
  "whisper-large-v3": { rpm: 20, rpd: 2000, tpm: 100_000 },
  "llama-3.3-70b-versatile": { rpm: 30, rpd: 1000, tpm: 12_000 },
  "openai/gpt-oss-120b": { rpm: 30, rpd: 1000, tpm: 8_000 },
  "llama-3.1-8b-instant": { rpm: 30, rpd: 14_400, tpm: 6_000 },
  "gpt-4o": { rpm: 60, rpd: 5000, tpm: 30_000 },
  "gpt-4o-mini": { rpm: 100, rpd: 10_000, tpm: 200_000 },
  "gpt-4o-mini-transcribe": { rpm: 50, rpd: 5000, tpm: 150_000 },
  "whisper-1": { rpm: 50, rpd: 5000, tpm: 150_000 },
  "gpt-4o-mini-tts": { rpm: 50, rpd: 5000, tpm: 150_000 },
  "tts-1": { rpm: 50, rpd: 5000, tpm: 150_000 },
};

export interface HeaderRateLimitSnapshot {
  limitRequests?: number;
  remainingRequests?: number;
  resetRequestsAt?: number;
  limitTokens?: number;
  remainingTokens?: number;
  resetTokensAt?: number;
  retryAfterUntil?: number;
  observedOrgId?: string;
  updatedAt: number;
}

export interface UsageBucketState {
  rpmTimestamps: number[];
  tpmEvents: Array<{ ts: number; tokens: number }>;
  rpdDayKey: string;
  rpdCount: number;
  rpdTokens: number;
  totalRequestsLifetime: number;
  totalTokensLifetime: number;
  headerSnapshot?: HeaderRateLimitSnapshot;
}

export interface PersistedModelHealth {
  consecutiveFailures: number;
  cooldownUntil: number;
  limitHitUntil: number;
  hardDisabledUntil: number;
  lastErrorKind?: QuotaErrorKind;
  lastError?: string;
  lastStatus?: number;
  lastFailureAt?: number;
  lastSuccessAt?: number;
  lastCheckedAt?: number;
}

interface QuotaStoreFile {
  version: number;
  savedAt: string;
  observedOrgByProvider: Partial<Record<QuotaProvider, string>>;
  buckets: Record<string, UsageBucketState>;
  modelHealth: Record<string, PersistedModelHealth>;
  providerHardDisableUntil: Partial<Record<QuotaProvider, number>>;
  providerRateLimitUntil?: Partial<Record<QuotaProvider, number>>;
  stats: {
    cacheHits: number;
    dedupHits: number;
  };
}

let quotaPersistPath: string | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

const observedOrgByProvider = new Map<QuotaProvider, string>();
const buckets = new Map<string, UsageBucketState>();
const persistedHealth = new Map<string, PersistedModelHealth>();
const providerHardDisableMap = new Map<QuotaProvider, number>();
const providerRateLimitMap = new Map<QuotaProvider, number>();

const inFlightDedup = new Map<string, Promise<unknown>>();
const responseCache = new Map<string, { value: unknown; expiresAt: number }>();

let dedupHits = 0;
let cacheHits = 0;

export function getUtcDayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function hashKeyFingerprint(rawKey: string | null): string {
  if (!rawKey) return "none";
  const digest = crypto.createHash("sha256").update(rawKey).digest("hex");
  return `key:${digest.slice(0, 10)}`;
}

export function getProviderCredentialIdentity(provider: QuotaProvider): {
  configured: boolean;
  keyFingerprint: string;
  accountScope: string;
} {
  let rawKey = "";
  let explicitScope = "";
  if (provider === "gemini") {
    const k = process.env.GEMINI_API_KEY?.trim() || "";
    rawKey = k && k !== "MY_GEMINI_API_KEY" ? k : "";
    explicitScope =
      process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
      process.env.GEMINI_PROJECT_ID?.trim() ||
      observedOrgByProvider.get("gemini") ||
      "gemini-default-project";
  } else if (provider === "openai") {
    const k = process.env.OPENAI_API_KEY?.trim() || "";
    rawKey = k && !k.startsWith("YOUR_") ? k : "";
    explicitScope =
      process.env.OPENAI_PROJECT_ID?.trim() ||
      process.env.OPENAI_ORG_ID?.trim() ||
      observedOrgByProvider.get("openai") ||
      "openai-default-org";
  } else if (provider === "openrouter") {
    const k = process.env.OPENROUTER_API_KEY?.trim() || "";
    rawKey = k && !k.startsWith("YOUR_") ? k : "";
    explicitScope =
      process.env.OPENROUTER_WORKSPACE_ID?.trim() ||
      observedOrgByProvider.get("openrouter") ||
      "openrouter-default";
  } else {
    const k = process.env.GROQ_API_KEY?.trim() || "";
    rawKey = k && !k.startsWith("YOUR_") ? k : "";
    explicitScope =
      process.env.GROQ_PROJECT_ID?.trim() ||
      process.env.GROQ_ORG_ID?.trim() ||
      observedOrgByProvider.get("groq") ||
      "groq-default-org";
  }

  return {
    configured: Boolean(rawKey),
    keyFingerprint: hashKeyFingerprint(rawKey || null),
    accountScope: explicitScope,
  };
}

function makeAccountBucketKey(provider: QuotaProvider, accountScope: string, modelId: string): string {
  return `acct::${provider}::${accountScope}::${modelId}`;
}

function makeKeyBucketKey(provider: QuotaProvider, keyFingerprint: string, modelId: string): string {
  return `cred::${provider}::${keyFingerprint}::${modelId}`;
}

function getOrCreateBucket(bucketKey: string, now = Date.now()): UsageBucketState {
  const dayKey = getUtcDayKey(now);
  let b = buckets.get(bucketKey);
  if (!b) {
    b = {
      rpmTimestamps: [],
      tpmEvents: [],
      rpdDayKey: dayKey,
      rpdCount: 0,
      rpdTokens: 0,
      totalRequestsLifetime: 0,
      totalTokensLifetime: 0,
    };
    buckets.set(bucketKey, b);
  }
  pruneBucket(b, now);
  return b;
}

function pruneBucket(b: UsageBucketState, now = Date.now()): void {
  const oneMinAgo = now - 60_000;
  if (b.rpmTimestamps.length > 0 && b.rpmTimestamps[0] < oneMinAgo) {
    b.rpmTimestamps = b.rpmTimestamps.filter((ts) => ts >= oneMinAgo);
  }
  if (b.tpmEvents.length > 0 && b.tpmEvents[0].ts < oneMinAgo) {
    b.tpmEvents = b.tpmEvents.filter((ev) => ev.ts >= oneMinAgo);
  }
  const dayKey = getUtcDayKey(now);
  if (b.rpdDayKey !== dayKey) {
    b.rpdDayKey = dayKey;
    b.rpdCount = 0;
    b.rpdTokens = 0;
  }
}

export function getBucketUsageMetrics(bucketKey: string, now = Date.now()): {
  rpmUsed: number;
  tpmUsed: number;
  rpdUsed: number;
  rpdTokens: number;
  totalRequestsLifetime: number;
  totalTokensLifetime: number;
  headerSnapshot?: HeaderRateLimitSnapshot;
} {
  const b = buckets.get(bucketKey);
  if (!b) {
    return {
      rpmUsed: 0,
      tpmUsed: 0,
      rpdUsed: 0,
      rpdTokens: 0,
      totalRequestsLifetime: 0,
      totalTokensLifetime: 0,
    };
  }
  pruneBucket(b, now);
  const tpmUsed = b.tpmEvents.reduce((sum, ev) => sum + ev.tokens, 0);
  return {
    rpmUsed: b.rpmTimestamps.length,
    tpmUsed,
    rpdUsed: b.rpdCount,
    rpdTokens: b.rpdTokens,
    totalRequestsLifetime: b.totalRequestsLifetime,
    totalTokensLifetime: b.totalTokensLifetime,
    headerSnapshot: b.headerSnapshot,
  };
}

/**
 * Parses reset / retry-after header values into milliseconds from `now`.
 * Supports:
 *  - Integer or decimal seconds ("45", "12.5")
 *  - Duration expressions used by OpenAI/Groq ("1m30s", "250ms", "1h2m3s", "6m0s")
 *  - HTTP-date strings ("Wed, 21 Oct 2026 07:28:00 GMT")
 */
export function parseRateLimitDurationMs(raw: string | null | undefined, now = Date.now()): number | undefined {
  if (!raw) return undefined;
  const trimmed = String(raw).trim();
  if (!trimmed) return undefined;

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const secs = Number(trimmed);
    if (Number.isFinite(secs) && secs >= 0) {
      return Math.ceil(secs * 1000);
    }
  }

  let matchedUnits = false;
  let totalMs = 0;
  const unitRegex = /(\d+(?:\.\d+)?)(ms|h|m|s)/gi;
  let match: RegExpExecArray | null = null;
  while ((match = unitRegex.exec(trimmed)) !== null) {
    matchedUnits = true;
    const val = Number(match[1]);
    const unit = match[2].toLowerCase();
    if (!Number.isFinite(val)) continue;
    if (unit === "ms") totalMs += val;
    else if (unit === "s") totalMs += val * 1000;
    else if (unit === "m") totalMs += val * 60_000;
    else if (unit === "h") totalMs += val * 3_600_000;
  }
  if (matchedUnits && totalMs >= 0) {
    return Math.ceil(totalMs);
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    return Math.max(0, parsedDate - now);
  }
  return undefined;
}

export function normalizeHeaders(headers: Headers | Record<string, string | undefined> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (typeof (headers as Headers).forEach === "function") {
    (headers as Headers).forEach((value, key) => {
      out[key.toLowerCase()] = String(value);
    });
  } else {
    for (const [k, v] of Object.entries(headers)) {
      if (v !== undefined) out[k.toLowerCase()] = String(v);
    }
  }
  return out;
}

export function extractHeaderRateLimitSnapshot(
  headers: Headers | Record<string, string | undefined> | null | undefined,
  now = Date.now()
): HeaderRateLimitSnapshot | undefined {
  const h = normalizeHeaders(headers);
  if (Object.keys(h).length === 0) return undefined;

  const num = (k: string): number | undefined => {
    const v = h[k];
    if (v === undefined) return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };

  const limitRequests = num("x-ratelimit-limit-requests");
  const remainingRequests = num("x-ratelimit-remaining-requests");
  const limitTokens = num("x-ratelimit-limit-tokens");
  const remainingTokens = num("x-ratelimit-remaining-tokens");

  const resetReqMs = parseRateLimitDurationMs(h["x-ratelimit-reset-requests"], now);
  const resetTokMs = parseRateLimitDurationMs(h["x-ratelimit-reset-tokens"], now);
  const retryAfterMs =
    parseRateLimitDurationMs(h["retry-after"], now) ??
    parseRateLimitDurationMs(h["x-ratelimit-retry-after"], now);

  const observedOrgId =
    h["openai-organization"] ||
    h["x-groq-org"] ||
    h["x-goog-user-project"] ||
    undefined;

  const hasAny =
    limitRequests !== undefined ||
    remainingRequests !== undefined ||
    limitTokens !== undefined ||
    remainingTokens !== undefined ||
    resetReqMs !== undefined ||
    resetTokMs !== undefined ||
    retryAfterMs !== undefined ||
    Boolean(observedOrgId);

  if (!hasAny) return undefined;

  return {
    limitRequests,
    remainingRequests,
    resetRequestsAt: resetReqMs !== undefined ? now + resetReqMs : undefined,
    limitTokens,
    remainingTokens,
    resetTokensAt: resetTokMs !== undefined ? now + resetTokMs : undefined,
    retryAfterUntil: retryAfterMs !== undefined ? now + retryAfterMs : undefined,
    observedOrgId,
    updatedAt: now,
  };
}

function getEffectiveBuckets(provider: QuotaProvider, modelId: string, now = Date.now()) {
  const cred = getProviderCredentialIdentity(provider);
  const acctKey = makeAccountBucketKey(provider, cred.accountScope, modelId);
  const keyKey = makeKeyBucketKey(provider, cred.keyFingerprint, modelId);
  const acctBucket = getOrCreateBucket(acctKey, now);
  const keyBucket = getOrCreateBucket(keyKey, now);
  return { cred, acctKey, keyKey, acctBucket, keyBucket };
}

export function ingestProviderResponseHeaders(
  provider: QuotaProvider,
  modelId: string,
  headers: Headers | Record<string, string | undefined> | null | undefined,
  status?: number,
  now = Date.now()
): HeaderRateLimitSnapshot | undefined {
  const snap = extractHeaderRateLimitSnapshot(headers, now);
  if (!snap) return undefined;

  if (snap.observedOrgId) {
    observedOrgByProvider.set(provider, snap.observedOrgId);
  }

  const { acctBucket, keyBucket } = getEffectiveBuckets(provider, modelId, now);
  acctBucket.headerSnapshot = snap;
  keyBucket.headerSnapshot = snap;

  const health = getPersistedHealth(modelId);
  // Respect actual quota reset windows when remaining hits 0 or 429 was received
  if (snap.retryAfterUntil && snap.retryAfterUntil > now && status === 429) {
    health.limitHitUntil = Math.max(health.limitHitUntil, snap.retryAfterUntil);
    health.cooldownUntil = Math.max(health.cooldownUntil, snap.retryAfterUntil);
  }
  if (snap.remainingRequests !== undefined && snap.remainingRequests <= 0 && snap.resetRequestsAt) {
    health.limitHitUntil = Math.max(health.limitHitUntil, snap.resetRequestsAt);
    health.cooldownUntil = Math.max(health.cooldownUntil, snap.resetRequestsAt);
  }
  if (snap.remainingTokens !== undefined && snap.remainingTokens <= 100 && snap.resetTokensAt) {
    health.limitHitUntil = Math.max(health.limitHitUntil, snap.resetTokensAt);
    health.cooldownUntil = Math.max(health.cooldownUntil, snap.resetTokensAt);
  }

  schedulePersist();
  return snap;
}

export function recordRequestDispatch(
  provider: QuotaProvider,
  modelId: string,
  estimatedTokens = 0,
  now = Date.now()
): void {
  const { acctBucket, keyBucket } = getEffectiveBuckets(provider, modelId, now);
  for (const b of [acctBucket, keyBucket]) {
    b.rpmTimestamps.push(now);
    b.rpdCount += 1;
    b.totalRequestsLifetime += 1;
    if (estimatedTokens > 0) {
      b.tpmEvents.push({ ts: now, tokens: estimatedTokens });
      b.rpdTokens += estimatedTokens;
      b.totalTokensLifetime += estimatedTokens;
    }
  }
  schedulePersist();
}

export function recordActualTokenUsage(
  provider: QuotaProvider,
  modelId: string,
  totalTokens: number,
  alreadyEstimatedTokens = 0,
  now = Date.now()
): void {
  const delta = Math.max(0, Math.round(totalTokens) - Math.max(0, Math.round(alreadyEstimatedTokens)));
  if (delta <= 0) return;
  const { acctBucket, keyBucket } = getEffectiveBuckets(provider, modelId, now);
  for (const b of [acctBucket, keyBucket]) {
    b.tpmEvents.push({ ts: now, tokens: delta });
    b.rpdTokens += delta;
    b.totalTokensLifetime += delta;
  }
  schedulePersist();
}

export function getPersistedHealth(modelId: string): PersistedModelHealth {
  let h = persistedHealth.get(modelId);
  if (!h) {
    h = {
      consecutiveFailures: 0,
      cooldownUntil: 0,
      limitHitUntil: 0,
      hardDisabledUntil: 0,
    };
    persistedHealth.set(modelId, h);
  }
  return h;
}

export function getProviderHardDisableUntil(provider: QuotaProvider): number {
  return providerHardDisableMap.get(provider) || 0;
}

export function setProviderHardDisableUntil(provider: QuotaProvider, until: number): void {
  if (until <= 0) {
    providerHardDisableMap.delete(provider);
  } else {
    providerHardDisableMap.set(provider, until);
  }
  schedulePersist();
}

export function getProviderRateLimitCooldownUntil(provider: QuotaProvider): number {
  return providerRateLimitMap.get(provider) || 0;
}

export function setProviderRateLimitCooldownUntil(provider: QuotaProvider, until: number): void {
  if (until <= 0) {
    providerRateLimitMap.delete(provider);
  } else {
    const prev = providerRateLimitMap.get(provider) || 0;
    providerRateLimitMap.set(provider, Math.max(prev, until));
  }
  schedulePersist();
}

export function getEffectiveLimitsForModel(
  provider: QuotaProvider,
  modelId: string,
  now = Date.now()
): ModelQuotaDefaults & {
  remainingRequests?: number;
  remainingTokens?: number;
  resetRequestsAt?: number;
  resetTokensAt?: number;
} {
  const isFreeOr = provider === "openrouter" && modelId.endsWith(":free");
  const base =
    DEFAULT_MODEL_QUOTA_LIMITS[modelId] ||
    (isFreeOr ? { rpm: 18, rpd: 50, tpm: 120_000 } : { rpm: 15, rpd: 1500, tpm: 250_000 });
  const cred = getProviderCredentialIdentity(provider);
  const acctKey = makeAccountBucketKey(provider, cred.accountScope, modelId);
  const acct = buckets.get(acctKey);
  const snap = acct?.headerSnapshot;

  const validSnap = snap && now - snap.updatedAt < 10 * 60_000 ? snap : undefined;
  return {
    rpm: validSnap?.limitRequests ? Math.max(1, validSnap.limitRequests) : base.rpm,
    rpd: base.rpd,
    tpm: validSnap?.limitTokens ? Math.max(500, validSnap.limitTokens) : base.tpm,
    remainingRequests: validSnap?.remainingRequests,
    remainingTokens: validSnap?.remainingTokens,
    resetRequestsAt: validSnap?.resetRequestsAt && validSnap.resetRequestsAt > now ? validSnap.resetRequestsAt : undefined,
    resetTokensAt: validSnap?.resetTokensAt && validSnap.resetTokensAt > now ? validSnap.resetTokensAt : undefined,
  };
}

/**
 * Checks whether a model has remaining RPM, RPD, and TPM capacity across BOTH
 * credential key bucket and shared account/project bucket.
 * Never assumes adding another key on the same account increases quota!
 */
export function checkQuotaPreFlight(
  provider: QuotaProvider,
  modelId: string,
  estimatedTokens = 0,
  now = Date.now()
): { allowed: boolean; reason?: string; retryAt?: number } {
  const cred = getProviderCredentialIdentity(provider);
  if (!cred.configured) {
    return { allowed: false, reason: `${provider.toUpperCase()} API key not configured.` };
  }

  const provHard = getProviderHardDisableUntil(provider);
  if (now < provHard) {
    return { allowed: false, reason: `${provider.toUpperCase()} credential disabled until reset.`, retryAt: provHard };
  }

  const provRateLimit = getProviderRateLimitCooldownUntil(provider);
  if (now < provRateLimit) {
    return {
      allowed: false,
      reason: `${provider.toUpperCase()} provider rate-limit cooldown active.`,
      retryAt: provRateLimit,
    };
  }

  const h = getPersistedHealth(modelId);
  if (now < h.hardDisabledUntil) {
    return { allowed: false, reason: h.lastError || "Model hard-disabled", retryAt: h.hardDisabledUntil };
  }
  if (now < h.limitHitUntil) {
    return { allowed: false, reason: "Rate limit cooldown active", retryAt: h.limitHitUntil };
  }
  if (now < h.cooldownUntil) {
    return { allowed: false, reason: "Transient backoff active", retryAt: h.cooldownUntil };
  }

  const limits = getEffectiveLimitsForModel(provider, modelId, now);
  if (limits.remainingRequests !== undefined && limits.remainingRequests <= 0 && limits.resetRequestsAt) {
    return {
      allowed: false,
      reason: `Provider remaining requests = 0 (resets at ${new Date(limits.resetRequestsAt).toISOString()})`,
      retryAt: limits.resetRequestsAt,
    };
  }
  if (
    limits.remainingTokens !== undefined &&
    estimatedTokens > 0 &&
    limits.remainingTokens < Math.min(estimatedTokens, 512) &&
    limits.resetTokensAt
  ) {
    return {
      allowed: false,
      reason: `Provider remaining tokens exhausted until ${new Date(limits.resetTokensAt).toISOString()}`,
      retryAt: limits.resetTokensAt,
    };
  }

  const acctMetrics = getBucketUsageMetrics(makeAccountBucketKey(provider, cred.accountScope, modelId), now);
  const keyMetrics = getBucketUsageMetrics(makeKeyBucketKey(provider, cred.keyFingerprint, modelId), now);
  const effectiveRpm = Math.max(acctMetrics.rpmUsed, keyMetrics.rpmUsed);
  const effectiveRpd = Math.max(acctMetrics.rpdUsed, keyMetrics.rpdUsed);
  const effectiveTpm = Math.max(acctMetrics.tpmUsed, keyMetrics.tpmUsed);

  if (effectiveRpm >= limits.rpm) {
    const oldest = Math.min(
      acctMetrics.headerSnapshot?.resetRequestsAt || now + 15_000,
      now + 60_000
    );
    return {
      allowed: false,
      reason: `Local RPM cap reached (${effectiveRpm}/${limits.rpm}) on account scope ${cred.accountScope}`,
      retryAt: oldest,
    };
  }

  if (effectiveRpd >= limits.rpd) {
    const nextUtcMidnight = Date.UTC(
      new Date(now).getUTCFullYear(),
      new Date(now).getUTCMonth(),
      new Date(now).getUTCDate() + 1,
      0,
      0,
      5
    );
    return {
      allowed: false,
      reason: `Daily RPD cap reached (${effectiveRpd}/${limits.rpd})`,
      retryAt: nextUtcMidnight,
    };
  }

  if (effectiveTpm > 0 && estimatedTokens > 0 && effectiveTpm + estimatedTokens > limits.tpm) {
    return {
      allowed: false,
      reason: `Local TPM cap reached (${effectiveTpm}+${estimatedTokens}/${limits.tpm})`,
      retryAt: limits.resetTokensAt || now + 30_000,
    };
  }

  return { allowed: true };
}

export async function runWithDedupAndCache<T>(
  cacheKey: string | null,
  ttlMs: number,
  fn: () => Promise<T>
): Promise<{ value: T; cached: boolean; deduped: boolean }> {
  const now = Date.now();
  if (cacheKey && ttlMs > 0) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      cacheHits += 1;
      return { value: cached.value as T, cached: true, deduped: false };
    }
    if (cached) {
      responseCache.delete(cacheKey);
    }
  }

  if (cacheKey) {
    const existing = inFlightDedup.get(cacheKey);
    if (existing) {
      dedupHits += 1;
      const value = (await existing) as T;
      return { value, cached: false, deduped: true };
    }
  }

  const p = fn();
  if (cacheKey) {
    inFlightDedup.set(cacheKey, p as Promise<unknown>);
  }
  try {
    const value = await p;
    if (cacheKey && ttlMs > 0) {
      if (responseCache.size > 200) {
        const firstKey = responseCache.keys().next().value;
        if (firstKey) responseCache.delete(firstKey);
      }
      responseCache.set(cacheKey, { value, expiresAt: Date.now() + ttlMs });
    }
    return { value, cached: false, deduped: false };
  } finally {
    if (cacheKey) {
      inFlightDedup.delete(cacheKey);
    }
  }
}

export function clearQuotaCooldowns(opts?: { modelId?: string; provider?: QuotaProvider }): void {
  if (opts?.modelId) {
    const h = getPersistedHealth(opts.modelId);
    h.consecutiveFailures = 0;
    h.cooldownUntil = 0;
    h.limitHitUntil = 0;
    h.hardDisabledUntil = 0;
    h.lastErrorKind = undefined;
    h.lastError = undefined;
  } else {
    for (const [id, h] of persistedHealth.entries()) {
      if (!opts?.provider || id.startsWith(opts.provider)) {
        h.consecutiveFailures = 0;
        h.cooldownUntil = 0;
        h.limitHitUntil = 0;
        h.hardDisabledUntil = 0;
        h.lastErrorKind = undefined;
        h.lastError = undefined;
      }
    }
    if (opts?.provider) {
      providerHardDisableMap.delete(opts.provider);
      providerRateLimitMap.delete(opts.provider);
    } else {
      providerHardDisableMap.clear();
      providerRateLimitMap.clear();
    }
  }
  schedulePersist();
}

export function schedulePersist(): void {
  if (!quotaPersistPath) return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    flushQuotaPersistSync();
  }, 600);
}

export function flushQuotaPersistSync(): void {
  if (!quotaPersistPath) return;
  try {
    const payload: QuotaStoreFile = {
      version: 1,
      savedAt: new Date().toISOString(),
      observedOrgByProvider: Object.fromEntries(observedOrgByProvider.entries()),
      buckets: Object.fromEntries(buckets.entries()),
      modelHealth: Object.fromEntries(persistedHealth.entries()),
      providerHardDisableUntil: Object.fromEntries(providerHardDisableMap.entries()),
      providerRateLimitUntil: Object.fromEntries(providerRateLimitMap.entries()),
      stats: { cacheHits, dedupHits },
    };
    fs.mkdirSync(path.dirname(quotaPersistPath), { recursive: true });
    fs.writeFileSync(quotaPersistPath, JSON.stringify(payload, null, 2), "utf8");
  } catch (err) {
    console.warn("[aiQuota] Failed to persist quota state:", err instanceof Error ? err.message : String(err));
  }
}

export function initQuotaStore(workRoot: string): void {
  quotaPersistPath = path.join(workRoot, "ai_quota_state.json");
  try {
    if (!fs.existsSync(quotaPersistPath)) return;
    const raw = fs.readFileSync(quotaPersistPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<QuotaStoreFile>;
    if (parsed.observedOrgByProvider) {
      for (const [prov, org] of Object.entries(parsed.observedOrgByProvider)) {
        if (org) observedOrgByProvider.set(prov as QuotaProvider, org);
      }
    }
    if (parsed.buckets) {
      const now = Date.now();
      for (const [k, b] of Object.entries(parsed.buckets)) {
        if (b && typeof b === "object") {
          pruneBucket(b, now);
          buckets.set(k, b);
        }
      }
    }
    if (parsed.modelHealth) {
      for (const [m, h] of Object.entries(parsed.modelHealth)) {
        if (h && typeof h === "object") {
          persistedHealth.set(m, h);
        }
      }
    }
    if (parsed.providerHardDisableUntil) {
      for (const [p, until] of Object.entries(parsed.providerHardDisableUntil)) {
        if (typeof until === "number" && until > Date.now()) {
          providerHardDisableMap.set(p as QuotaProvider, until);
        }
      }
    }
    if (parsed.providerRateLimitUntil) {
      for (const [p, until] of Object.entries(parsed.providerRateLimitUntil)) {
        if (typeof until === "number" && until > Date.now()) {
          providerRateLimitMap.set(p as QuotaProvider, until);
        }
      }
    }
    if (parsed.stats) {
      cacheHits = Number(parsed.stats.cacheHits) || 0;
      dedupHits = Number(parsed.stats.dedupHits) || 0;
    }
  } catch (err) {
    console.warn("[aiQuota] Failed to load persisted quota state:", err instanceof Error ? err.message : String(err));
  }
}

export function getQuotaStatsSummary() {
  return {
    cacheHits,
    dedupHits,
    cacheEntries: responseCache.size,
    inFlightRequests: inFlightDedup.size,
  };
}

export function getModelQuotaSnapshot(provider: QuotaProvider, modelId: string, now = Date.now()) {
  const cred = getProviderCredentialIdentity(provider);
  const acctMetrics = getBucketUsageMetrics(makeAccountBucketKey(provider, cred.accountScope, modelId), now);
  const keyMetrics = getBucketUsageMetrics(makeKeyBucketKey(provider, cred.keyFingerprint, modelId), now);
  const limits = getEffectiveLimitsForModel(provider, modelId, now);
  const h = getPersistedHealth(modelId);
  const provHard = getProviderHardDisableUntil(provider);
  const reqExhaustedReset =
    limits.remainingRequests !== undefined && limits.remainingRequests <= 0 && limits.resetRequestsAt
      ? limits.resetRequestsAt
      : 0;
  const tokExhaustedReset =
    limits.remainingTokens !== undefined && limits.remainingTokens <= 100 && limits.resetTokensAt
      ? limits.resetTokensAt
      : 0;
  const activeCooldownUntil = Math.max(
    h.limitHitUntil || 0,
    h.cooldownUntil || 0,
    h.hardDisabledUntil || 0,
    provHard || 0,
    reqExhaustedReset,
    tokExhaustedReset
  );
  const nextResetAt = activeCooldownUntil;
  const hasVerifiedHeaders =
    limits.remainingRequests !== undefined || limits.remainingTokens !== undefined;
  const hasObservedEvents = Boolean(
    h.lastSuccessAt || h.lastFailureAt || activeCooldownUntil > now || acctMetrics.totalRequestsLifetime > 0
  );
  const limitSource: "verified" | "observed" | "estimated" = hasVerifiedHeaders
    ? "verified"
    : hasObservedEvents
    ? "observed"
    : "estimated";

  return {
    provider,
    modelId,
    configured: cred.configured,
    keyFingerprint: cred.keyFingerprint,
    accountScope: cred.accountScope,
    limitSource,
    rpmUsed: Math.max(acctMetrics.rpmUsed, keyMetrics.rpmUsed),
    rpmLimit: limits.rpm,
    rpdUsed: Math.max(acctMetrics.rpdUsed, keyMetrics.rpdUsed),
    rpdLimit: limits.rpd,
    tpmUsed: Math.max(acctMetrics.tpmUsed, keyMetrics.tpmUsed),
    tpmLimit: limits.tpm,
    rpdTokens: Math.max(acctMetrics.rpdTokens, keyMetrics.rpdTokens),
    totalRequestsLifetime: acctMetrics.totalRequestsLifetime,
    totalTokensLifetime: acctMetrics.totalTokensLifetime,
    remainingRequestsHeader: limits.remainingRequests ?? null,
    remainingTokensHeader: limits.remainingTokens ?? null,
    estimatedResetAt: nextResetAt > now ? new Date(nextResetAt).toISOString() : null,
    cooldownRemainingSec: nextResetAt > now ? Math.max(0, Math.ceil((nextResetAt - now) / 1000)) : 0,
    lastErrorKind: h.lastErrorKind || null,
    lastError: h.lastError || null,
    lastStatus: h.lastStatus || null,
    lastSuccessAt: h.lastSuccessAt ? new Date(h.lastSuccessAt).toISOString() : null,
    lastFailureAt: h.lastFailureAt ? new Date(h.lastFailureAt).toISOString() : null,
  };
}

export function _resetQuotaStoreForTests(): void {
  observedOrgByProvider.clear();
  buckets.clear();
  persistedHealth.clear();
  providerHardDisableMap.clear();
  providerRateLimitMap.clear();
  inFlightDedup.clear();
  responseCache.clear();
  dedupHits = 0;
  cacheHits = 0;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  quotaPersistPath = null;
}
