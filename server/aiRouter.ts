import crypto from "crypto";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import {
  checkQuotaPreFlight,
  clearQuotaCooldowns,
  extractHeaderRateLimitSnapshot,
  getModelQuotaSnapshot,
  getPersistedHealth,
  getProviderCredentialIdentity,
  getProviderHardDisableUntil,
  getQuotaStatsSummary,
  ingestProviderResponseHeaders,
  initQuotaStore,
  parseRateLimitDurationMs,
  recordActualTokenUsage,
  recordRequestDispatch,
  runWithDedupAndCache,
  schedulePersist,
  setProviderHardDisableUntil,
  _resetQuotaStoreForTests,
  type PersistedModelHealth,
} from "./aiQuota.ts";
import {
  EmergencySpendCapError,
  enforceAiCreditAndSpendGuard,
  recordAiUsageOutcome,
  type CreditActionType,
} from "./usagePolicy.ts";

export type AiProvider = "gemini" | "openai" | "groq";

export type AiExecutionMode = "normal" | "pro" | "offline" | "resilient";

export type AiModelLiveStatus =
  | "available"
  | "untested"
  | "limit_hit"
  | "overloaded"
  | "unavailable";

export type AiTaskType =
  | "video_analysis"
  | "audio_transcription"
  | "caption_generation"
  | "editing_decisions"
  | "text_generation"
  | "tts";

export interface InlinePart {
  inlineData: {
    mimeType: string;
    data: string;
  };
}

export interface FileDataPart {
  fileData: {
    mimeType: string;
    fileUri: string;
  };
}

export interface TextPart {
  text: string;
}

export type UnifiedPart = InlinePart | FileDataPart | TextPart;

export interface ModelSpec {
  id: string;
  label: string;
  provider: AiProvider;
  description: string;
  tasks: AiTaskType[];
  supportsText: boolean;
  supportsJson: boolean;
  supportsVision: boolean;
  maxImages?: number;
  supportsAudioInput: boolean;
  supportsAudioTranscription: boolean;
  supportsTts: boolean;
  supportsThinkingLevel?: boolean;
  requiresV1Beta?: boolean;
  /** Optional relative speed/quality metadata for diagnostics */
  tier: "flagship" | "fast" | "specialized";
}

export const MODEL_REGISTRY: Record<string, ModelSpec> = {
  "gemini-4-hydrogen": {
    id: "gemini-4-hydrogen",
    label: "Gemini 4 Flash",
    provider: "gemini",
    description: "Multimodal video frames, native audio listening & structured JSON",
    tasks: ["video_analysis", "caption_generation", "editing_decisions", "text_generation", "audio_transcription"],
    supportsText: true,
    supportsJson: true,
    supportsVision: true,
    supportsAudioInput: true,
    supportsAudioTranscription: true,
    supportsTts: false,
    supportsThinkingLevel: true,
    tier: "flagship",
  },
  "gemini-3.5-flash-lite": {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash Lite",
    provider: "gemini",
    description: "Fast high-quota Gemini Flash Lite with multimodal vision, audio & JSON support",
    tasks: ["video_analysis", "caption_generation", "editing_decisions", "text_generation", "audio_transcription"],
    supportsText: true,
    supportsJson: true,
    supportsVision: true,
    supportsAudioInput: true,
    supportsAudioTranscription: true,
    supportsTts: false,
    supportsThinkingLevel: true,
    tier: "fast",
  },
  "gemini-3.5-transcribe": {
    id: "gemini-3.5-transcribe",
    label: "Gemini 3.5 Transcribe",
    provider: "gemini",
    description: "Dedicated verbatim speech transcription model",
    tasks: ["audio_transcription"],
    supportsText: false,
    supportsJson: false,
    supportsVision: false,
    supportsAudioInput: false,
    supportsAudioTranscription: true,
    supportsTts: false,
    requiresV1Beta: true,
    tier: "specialized",
  },
  "gemini-3.8-flash-lite-tts": {
    id: "gemini-3.8-flash-lite-tts",
    label: "Gemini 3.8 Flash Lite TTS",
    provider: "gemini",
    description: "Natural voiceover text-to-speech synthesis",
    tasks: ["tts"],
    supportsText: false,
    supportsJson: false,
    supportsVision: false,
    supportsAudioInput: false,
    supportsAudioTranscription: false,
    supportsTts: true,
    requiresV1Beta: true,
    tier: "specialized",
  },
  "gpt-4o": {
    id: "gpt-4o",
    label: "OpenAI GPT-4o",
    provider: "openai",
    description: "High-accuracy multimodal vision & complex editing reasoning",
    tasks: ["video_analysis", "caption_generation", "editing_decisions", "text_generation"],
    supportsText: true,
    supportsJson: true,
    supportsVision: true,
    supportsAudioInput: false,
    supportsAudioTranscription: false,
    supportsTts: false,
    tier: "flagship",
  },
  "gpt-4o-mini": {
    id: "gpt-4o-mini",
    label: "OpenAI GPT-4o Mini",
    provider: "openai",
    description: "Fast structured JSON, visual captions & copywriting",
    tasks: ["video_analysis", "caption_generation", "editing_decisions", "text_generation"],
    supportsText: true,
    supportsJson: true,
    supportsVision: true,
    supportsAudioInput: false,
    supportsAudioTranscription: false,
    supportsTts: false,
    tier: "fast",
  },
  "gpt-4o-mini-transcribe": {
    id: "gpt-4o-mini-transcribe",
    label: "OpenAI GPT-4o Mini Transcribe",
    provider: "openai",
    description: "High-accuracy multilingual speech-to-text",
    tasks: ["audio_transcription"],
    supportsText: false,
    supportsJson: false,
    supportsVision: false,
    supportsAudioInput: false,
    supportsAudioTranscription: true,
    supportsTts: false,
    tier: "specialized",
  },
  "whisper-1": {
    id: "whisper-1",
    label: "OpenAI Whisper-1",
    provider: "openai",
    description: "Proven OpenAI speech transcription fallback",
    tasks: ["audio_transcription"],
    supportsText: false,
    supportsJson: false,
    supportsVision: false,
    supportsAudioInput: false,
    supportsAudioTranscription: true,
    supportsTts: false,
    tier: "specialized",
  },
  "gpt-4o-mini-tts": {
    id: "gpt-4o-mini-tts",
    label: "OpenAI GPT-4o Mini TTS",
    provider: "openai",
    description: "High-clarity OpenAI text-to-speech",
    tasks: ["tts"],
    supportsText: false,
    supportsJson: false,
    supportsVision: false,
    supportsAudioInput: false,
    supportsAudioTranscription: false,
    supportsTts: true,
    tier: "specialized",
  },
  "tts-1": {
    id: "tts-1",
    label: "OpenAI TTS-1",
    provider: "openai",
    description: "Fast OpenAI speech synthesis fallback",
    tasks: ["tts"],
    supportsText: false,
    supportsJson: false,
    supportsVision: false,
    supportsAudioInput: false,
    supportsAudioTranscription: false,
    supportsTts: true,
    tier: "specialized",
  },
  "whisper-large-v3-turbo": {
    id: "whisper-large-v3-turbo",
    label: "Groq Whisper Large V3 Turbo",
    provider: "groq",
    description: "Ultra-fast high-accuracy speech transcription on Groq LPU",
    tasks: ["audio_transcription"],
    supportsText: false,
    supportsJson: false,
    supportsVision: false,
    supportsAudioInput: false,
    supportsAudioTranscription: true,
    supportsTts: false,
    tier: "specialized",
  },
  "whisper-large-v3": {
    id: "whisper-large-v3",
    label: "Groq Whisper Large V3",
    provider: "groq",
    description: "Maximum-accuracy multilingual Whisper transcription on Groq",
    tasks: ["audio_transcription"],
    supportsText: false,
    supportsJson: false,
    supportsVision: false,
    supportsAudioInput: false,
    supportsAudioTranscription: true,
    supportsTts: false,
    tier: "specialized",
  },
  "llama-3.3-70b-versatile": {
    id: "llama-3.3-70b-versatile",
    label: "Groq Llama 3.3 70B",
    provider: "groq",
    description: "Fast high-reasoning Groq production LLM for analysis, captions & editing decisions",
    tasks: ["video_analysis", "caption_generation", "editing_decisions", "text_generation"],
    supportsText: true,
    supportsJson: true,
    supportsVision: false,
    supportsAudioInput: false,
    supportsAudioTranscription: false,
    supportsTts: false,
    tier: "flagship",
  },
  "openai/gpt-oss-120b": {
    id: "openai/gpt-oss-120b",
    label: "Groq GPT-OSS 120B",
    provider: "groq",
    description: "Groq flagship 120B reasoning model for structured editing & script analysis",
    tasks: ["video_analysis", "caption_generation", "editing_decisions", "text_generation"],
    supportsText: true,
    supportsJson: true,
    supportsVision: false,
    supportsAudioInput: false,
    supportsAudioTranscription: false,
    supportsTts: false,
    tier: "flagship",
  },
  "llama-3.1-8b-instant": {
    id: "llama-3.1-8b-instant",
    label: "Groq Llama 3.1 8B Instant",
    provider: "groq",
    description: "Sub-second text & hook fallback on Groq LPU",
    tasks: ["text_generation"],
    supportsText: true,
    supportsJson: true,
    supportsVision: false,
    supportsAudioInput: false,
    supportsAudioTranscription: false,
    supportsTts: false,
    tier: "fast",
  },
};

/**
 * Per-task ordered priority lists (Best -> Fallback).
 * Always picks the #1 healthy compatible model with a configured provider key.
 * Automatically returns to #1 as soon as its cooldown expires.
 */
export const TASK_MODEL_PRIORITIES: Record<AiTaskType, string[]> = {
  audio_transcription: [
    "whisper-large-v3-turbo",
    "whisper-large-v3",
    "gemini-3.5-transcribe",
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
    "gpt-4o-mini-transcribe",
    "whisper-1",
  ],
  video_analysis: [
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
    "gpt-4o",
    "gpt-4o-mini",
    "openai/gpt-oss-120b",
    "llama-3.3-70b-versatile",
  ],
  caption_generation: [
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
    "llama-3.3-70b-versatile",
    "gpt-4o-mini",
    "openai/gpt-oss-120b",
    "gpt-4o",
  ],
  editing_decisions: [
    "gemini-4-hydrogen",
    "llama-3.3-70b-versatile",
    "openai/gpt-oss-120b",
    "gemini-3.5-flash-lite",
    "gpt-4o",
    "gpt-4o-mini",
  ],
  text_generation: [
    "gemini-4-hydrogen",
    "llama-3.3-70b-versatile",
    "gemini-3.5-flash-lite",
    "openai/gpt-oss-120b",
    "gpt-4o-mini",
    "gpt-4o",
    "llama-3.1-8b-instant",
  ],
  tts: [
    "gemini-3.8-flash-lite-tts",
    "gpt-4o-mini-tts",
    "tts-1",
  ],
};

export const PRO_TASK_MODEL_PRIORITIES: Record<AiTaskType, string[]> = {
  audio_transcription: [
    "whisper-large-v3",
    "whisper-large-v3-turbo",
    "gemini-3.5-transcribe",
    "gemini-4-hydrogen",
    "gpt-4o-mini-transcribe",
    "gemini-3.5-flash-lite",
    "whisper-1",
  ],
  video_analysis: [
    "gemini-4-hydrogen",
    "gpt-4o",
    "openai/gpt-oss-120b",
    "llama-3.3-70b-versatile",
    "gemini-3.5-flash-lite",
    "gpt-4o-mini",
  ],
  caption_generation: [
    "gemini-4-hydrogen",
    "gpt-4o",
    "openai/gpt-oss-120b",
    "llama-3.3-70b-versatile",
    "gpt-4o-mini",
    "gemini-3.5-flash-lite",
  ],
  editing_decisions: [
    "gemini-4-hydrogen",
    "openai/gpt-oss-120b",
    "gpt-4o",
    "llama-3.3-70b-versatile",
    "gpt-4o-mini",
    "gemini-3.5-flash-lite",
  ],
  text_generation: [
    "gemini-4-hydrogen",
    "openai/gpt-oss-120b",
    "gpt-4o",
    "llama-3.3-70b-versatile",
    "gpt-4o-mini",
    "gemini-3.5-flash-lite",
    "llama-3.1-8b-instant",
  ],
  tts: [
    "gemini-3.8-flash-lite-tts",
    "gpt-4o-mini-tts",
    "tts-1",
  ],
};

export const RESILIENT_TASK_MODEL_PRIORITIES: Record<AiTaskType, string[]> = {
  audio_transcription: [
    "whisper-large-v3-turbo",
    "gemini-3.5-transcribe",
    "gemini-3.5-flash-lite",
    "whisper-large-v3",
    "gemini-4-hydrogen",
    "gpt-4o-mini-transcribe",
    "whisper-1",
  ],
  video_analysis: [
    "gemini-3.5-flash-lite",
    "gemini-4-hydrogen",
    "gpt-4o-mini",
    "gpt-4o",
    "llama-3.3-70b-versatile",
    "openai/gpt-oss-120b",
  ],
  caption_generation: [
    "gemini-3.5-flash-lite",
    "llama-3.3-70b-versatile",
    "gemini-4-hydrogen",
    "gpt-4o-mini",
    "openai/gpt-oss-120b",
    "gpt-4o",
  ],
  editing_decisions: [
    "llama-3.3-70b-versatile",
    "gemini-3.5-flash-lite",
    "openai/gpt-oss-120b",
    "gemini-4-hydrogen",
    "gpt-4o-mini",
    "gpt-4o",
  ],
  text_generation: [
    "llama-3.3-70b-versatile",
    "gemini-3.5-flash-lite",
    "llama-3.1-8b-instant",
    "gpt-4o-mini",
    "gemini-4-hydrogen",
    "openai/gpt-oss-120b",
    "gpt-4o",
  ],
  tts: [
    "gemini-3.8-flash-lite-tts",
    "gpt-4o-mini-tts",
    "tts-1",
  ],
};

type ModelHealthState = PersistedModelHealth;

let lastProbeRunAt = 0;

export function initAiRouterStore(workRoot: string): void {
  initQuotaStore(workRoot);
}

export function resetAiCooldowns(opts?: { modelId?: string; provider?: AiProvider }): void {
  clearQuotaCooldowns(opts);
}

// Lightweight per-provider concurrency gate + dispatch spacing to prevent thundering-herd 503 spikes
const PROVIDER_MAX_CONCURRENT: Record<AiProvider, number> = {
  gemini: 2,
  openai: 3,
  groq: 3,
};
const providerActiveCount: Record<AiProvider, number> = {
  gemini: 0,
  openai: 0,
  groq: 0,
};
const providerLastStartAt: Record<AiProvider, number> = {
  gemini: 0,
  openai: 0,
  groq: 0,
};
const providerWaitQueues: Record<AiProvider, Array<() => void>> = {
  gemini: [],
  openai: [],
  groq: [],
};

async function withProviderConcurrency<T>(provider: AiProvider, fn: () => Promise<T>): Promise<T> {
  const maxConc = PROVIDER_MAX_CONCURRENT[provider] ?? 2;
  if (providerActiveCount[provider] >= maxConc) {
    await new Promise<void>((resolve) => {
      providerWaitQueues[provider].push(resolve);
    });
  }
  providerActiveCount[provider] += 1;
  try {
    const minSpacingMs = provider === "gemini" ? 140 : 60;
    const elapsed = Date.now() - providerLastStartAt[provider];
    if (elapsed < minSpacingMs) {
      await new Promise((r) => setTimeout(r, minSpacingMs - elapsed));
    }
    providerLastStartAt[provider] = Date.now();
    return await fn();
  } finally {
    providerActiveCount[provider] = Math.max(0, providerActiveCount[provider] - 1);
    const next = providerWaitQueues[provider].shift();
    if (next) next();
  }
}

function getHealth(modelId: string): ModelHealthState {
  return getPersistedHealth(modelId);
}

export function getProviderKeys() {
  const geminiRaw = process.env.GEMINI_API_KEY?.trim() || "";
  const openaiRaw = process.env.OPENAI_API_KEY?.trim() || "";
  const groqRaw = process.env.GROQ_API_KEY?.trim() || "";

  const geminiKey = geminiRaw && geminiRaw !== "MY_GEMINI_API_KEY" ? geminiRaw : null;
  const openaiKey = openaiRaw && !openaiRaw.startsWith("YOUR_") ? openaiRaw : null;
  const groqKey = groqRaw && !groqRaw.startsWith("YOUR_") ? groqRaw : null;

  return {
    gemini: geminiKey,
    openai: openaiKey,
    groq: groqKey,
    hasGeminiKey: Boolean(geminiKey),
    hasOpenAiKey: Boolean(openaiKey),
    hasGroqKey: Boolean(groqKey),
  };
}

export function isProviderConfigured(provider: AiProvider): boolean {
  const keys = getProviderKeys();
  return Boolean(keys[provider]);
}

function classifyError(err: unknown): {
  status?: number;
  kind: "auth" | "billing" | "rate_limit" | "not_found" | "transient" | "bad_request";
  retryAfterMs?: number;
  message: string;
} {
  const errObj = err as { status?: number; retryAfterMs?: number; headers?: Record<string, string> };
  const msg = err instanceof Error ? err.message : String(err || "Unknown AI error");
  const lower = msg.toLowerCase();
  const statusMatch = msg.match(/\b(400|401|402|403|404|429|500|502|503|504)\b/);
  const explicitStatus = errObj?.status;
  const status = typeof explicitStatus === "number" ? explicitStatus : statusMatch ? Number(statusMatch[1]) : undefined;

  let retryAfterMs: number | undefined = typeof errObj?.retryAfterMs === "number" ? errObj.retryAfterMs : undefined;
  if (retryAfterMs === undefined && errObj?.headers) {
    const snap = extractHeaderRateLimitSnapshot(errObj.headers);
    const until = snap?.retryAfterUntil || snap?.resetRequestsAt || snap?.resetTokensAt;
    if (until && until > Date.now()) {
      retryAfterMs = Math.min(3600_000, Math.max(2_000, until - Date.now()));
    }
  }
  if (retryAfterMs === undefined) {
    const headerRetryMatch = msg.match(/retry[- ]after[:\s]+([^\s,;]+)/i);
    const pleaseRetryMatch = msg.match(/retry in\s+(\d+(?:\.\d+)?)\s*(ms|s|m|h|seconds?|minutes?)/i);
    if (headerRetryMatch) {
      const parsed = parseRateLimitDurationMs(headerRetryMatch[1]);
      if (parsed !== undefined) retryAfterMs = Math.min(3600_000, Math.max(5_000, parsed));
    } else if (pleaseRetryMatch) {
      const unitShort = pleaseRetryMatch[2].toLowerCase().startsWith("mi")
        ? "m"
        : pleaseRetryMatch[2].toLowerCase().startsWith("h")
        ? "h"
        : pleaseRetryMatch[2].toLowerCase().startsWith("ms")
        ? "ms"
        : "s";
      const parsed = parseRateLimitDurationMs(`${pleaseRetryMatch[1]}${unitShort}`);
      if (parsed !== undefined) retryAfterMs = Math.min(3600_000, Math.max(5_000, parsed));
    }
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("invalid_api_key") ||
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("incorrect api key")
  ) {
    return { status: status || 401, kind: "auth", message: msg };
  }
  const isTrueBillingExhaustion =
    status === 402 ||
    lower.includes("insufficient_quota") ||
    lower.includes("no credits remaining") ||
    lower.includes("billing_not_active") ||
    lower.includes("billing hard limit") ||
    lower.includes("account is not active");
  if (isTrueBillingExhaustion) {
    return { status: status || 402, kind: "billing", retryAfterMs, message: msg };
  }
  if (
    status === 429 ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    lower.includes("rate limit") ||
    lower.includes("rate_limit") ||
    lower.includes("too many requests") ||
    lower.includes("exceeded your current quota") ||
    lower.includes("quota")
  ) {
    return { status: 429, kind: "rate_limit", retryAfterMs, message: msg };
  }
  if (status === 404 || msg.includes("NOT_FOUND") || lower.includes("model_not_found") || lower.includes("does not exist")) {
    return { status: 404, kind: "not_found", message: msg };
  }
  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("DEADLINE_EXCEEDED") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    msg.includes("ETIMEDOUT") ||
    msg.includes("ECONNRESET") ||
    lower.includes("fetch failed")
  ) {
    return { status: status || 503, kind: "transient", retryAfterMs, message: msg };
  }
  if (status === 400 || lower.includes("invalid_request") || lower.includes("bad request")) {
    return { status: 400, kind: "bad_request", message: msg };
  }
  return { status, kind: "transient", retryAfterMs, message: msg };
}

function recordModelSuccess(modelId: string, now = Date.now()): void {
  const s = getHealth(modelId);
  s.consecutiveFailures = 0;
  s.cooldownUntil = 0;
  s.limitHitUntil = 0;
  s.hardDisabledUntil = 0;
  s.lastErrorKind = undefined;
  s.lastError = undefined;
  s.lastStatus = 200;
  s.lastSuccessAt = now;
  s.lastCheckedAt = now;
  const spec = MODEL_REGISTRY[modelId];
  if (spec) {
    setProviderHardDisableUntil(spec.provider, 0);
  }
  schedulePersist();
}

export function recordExternalModelSuccess(modelId: string, now = Date.now()): void {
  recordModelSuccess(modelId, now);
}

export function recordExternalModelFailure(modelId: string, err: unknown, now = Date.now()): void {
  recordModelFailure(modelId, err, now);
}

function recordModelFailure(modelId: string, err: unknown, now = Date.now()): void {
  const info = classifyError(err);
  const s = getHealth(modelId);
  s.consecutiveFailures += 1;
  s.lastErrorKind = info.kind;
  s.lastError = info.message.slice(0, 240);
  s.lastStatus = info.status;
  s.lastFailureAt = now;
  s.lastCheckedAt = now;

  const spec = MODEL_REGISTRY[modelId];

  if (info.kind === "auth") {
    s.cooldownUntil = now + 30 * 60_000;
    s.hardDisabledUntil = now + 30 * 60_000;
    if (spec) setProviderHardDisableUntil(spec.provider, now + 30 * 60_000);
  } else if (info.kind === "not_found") {
    s.cooldownUntil = now + 60 * 60_000;
    s.hardDisabledUntil = now + 60 * 60_000;
  } else if (info.kind === "billing") {
    const billingWaitMs = info.retryAfterMs ?? 6 * 60 * 60_000;
    s.limitHitUntil = now + billingWaitMs;
    s.cooldownUntil = now + billingWaitMs;
    s.hardDisabledUntil = now + billingWaitMs;
    if (spec) setProviderHardDisableUntil(spec.provider, now + billingWaitMs);
  } else if (info.kind === "rate_limit") {
    const lowerMsg = info.message.toLowerCase();
    const isZeroFreeTierLimit =
      lowerMsg.includes("limit: 0") || lowerMsg.includes('"quotavalue":"0"');
    const isDaily =
      lowerMsg.includes("per day") ||
      lowerMsg.includes("rpd") ||
      lowerMsg.includes("daily");
    const defaultWait = isZeroFreeTierLimit
      ? 30 * 60_000
      : isDaily
      ? Math.min(60 * 60_000, 15 * 60_000 * Math.min(4, s.consecutiveFailures))
      : Math.min(300_000, 60_000 * Math.min(5, s.consecutiveFailures));
    const limitWaitMs = info.retryAfterMs ?? defaultWait;
    s.limitHitUntil = Math.max(s.limitHitUntil, now + limitWaitMs);
    s.cooldownUntil = Math.max(s.cooldownUntil, now + limitWaitMs);
  } else if (info.kind === "transient") {
    const backoff = info.retryAfterMs ?? Math.min(90_000, 20_000 * Math.pow(2, Math.min(2, s.consecutiveFailures - 1)));
    s.cooldownUntil = now + backoff;
  } else {
    s.cooldownUntil = now + 5_000;
  }
  schedulePersist();
}

export function getModelLiveStatus(modelId: string, now = Date.now()): {
  status: AiModelLiveStatus;
  cooldownRemainingSec: number;
  limitHit: boolean;
  lastError?: string;
  lastCheckedAt?: number;
} {
  const spec = MODEL_REGISTRY[modelId];
  if (!spec || !isProviderConfigured(spec.provider)) {
    return { status: "unavailable", cooldownRemainingSec: 0, limitHit: false, lastError: "API key not configured" };
  }
  const h = getHealth(modelId);
  const providerDisabledUntil = getProviderHardDisableUntil(spec.provider);
  const effectiveHard = Math.max(h.hardDisabledUntil, providerDisabledUntil);

  if (now < h.limitHitUntil) {
    return {
      status: "limit_hit",
      cooldownRemainingSec: Math.max(1, Math.ceil((h.limitHitUntil - now) / 1000)),
      limitHit: true,
      lastError: h.lastError,
      lastCheckedAt: h.lastCheckedAt,
    };
  }
  if (now < effectiveHard) {
    return {
      status: h.lastErrorKind === "billing" ? "limit_hit" : "unavailable",
      cooldownRemainingSec: Math.max(1, Math.ceil((effectiveHard - now) / 1000)),
      limitHit: h.lastErrorKind === "billing",
      lastError: h.lastError,
      lastCheckedAt: h.lastCheckedAt,
    };
  }
  if (now < h.cooldownUntil) {
    return {
      status: "overloaded",
      cooldownRemainingSec: Math.max(1, Math.ceil((h.cooldownUntil - now) / 1000)),
      limitHit: false,
      lastError: h.lastError,
      lastCheckedAt: h.lastCheckedAt,
    };
  }
  if (h.lastSuccessAt && (!h.lastFailureAt || h.lastSuccessAt >= h.lastFailureAt)) {
    return {
      status: "available",
      cooldownRemainingSec: 0,
      limitHit: false,
      lastCheckedAt: h.lastCheckedAt || h.lastSuccessAt,
    };
  }
  return {
    status: "untested",
    cooldownRemainingSec: 0,
    limitHit: false,
    lastCheckedAt: h.lastCheckedAt,
  };
}

export interface TaskCompatibilityRequirements {
  requiresAudioTranscription?: boolean;
  requiresAudioInput?: boolean;
  requiresVision?: boolean;
  requiresJson?: boolean;
  requiresTts?: boolean;
  hasFileDataUri?: boolean;
  allowTextFallback?: boolean;
}

export function isModelCompatibleWithTask(
  model: ModelSpec,
  task: AiTaskType,
  reqs: TaskCompatibilityRequirements = {}
): boolean {
  if (!model.tasks.includes(task)) return false;
  if (reqs.requiresAudioTranscription && !model.supportsAudioTranscription) return false;
  if (reqs.requiresAudioInput && !model.supportsAudioInput) return false;
  if (reqs.requiresVision && !model.supportsVision) return false;
  if (reqs.requiresJson && !model.supportsJson) return false;
  if (reqs.requiresTts && !model.supportsTts) return false;
  if (reqs.hasFileDataUri && model.provider !== "gemini") return false;
  return true;
}

export function selectCandidateModels(opts: {
  task: AiTaskType;
  mode?: AiExecutionMode;
  preferredModel?: string;
  requirements?: TaskCompatibilityRequirements;
  now?: number;
  estimatedTokens?: number;
  providerCheck?: (provider: AiProvider) => boolean;
}): {
  primaryEligible: ModelSpec[];
  cooledFallback: ModelSpec[];
  allCompatible: ModelSpec[];
} {
  const {
    task,
    mode = "normal",
    preferredModel,
    requirements = {},
    now = Date.now(),
    estimatedTokens = 0,
    providerCheck = isProviderConfigured,
  } = opts;

  if (mode === "offline") {
    return { primaryEligible: [], cooledFallback: [], allCompatible: [] };
  }

  const baseOrder =
    mode === "pro"
      ? PRO_TASK_MODEL_PRIORITIES[task] || TASK_MODEL_PRIORITIES[task] || []
      : mode === "resilient"
      ? RESILIENT_TASK_MODEL_PRIORITIES[task] || TASK_MODEL_PRIORITIES[task] || []
      : TASK_MODEL_PRIORITIES[task] || [];
  const priorityIds = [...baseOrder];

  if (preferredModel && preferredModel !== "auto" && MODEL_REGISTRY[preferredModel]) {
    const idx = priorityIds.indexOf(preferredModel);
    if (idx > 0) {
      priorityIds.splice(idx, 1);
      priorityIds.unshift(preferredModel);
    } else if (idx === -1) {
      priorityIds.unshift(preferredModel);
    }
  }

  const allCompatible: ModelSpec[] = [];
  const primaryEligible: ModelSpec[] = [];
  const cooledFallback: ModelSpec[] = [];

  for (const id of priorityIds) {
    const spec = MODEL_REGISTRY[id];
    if (!spec) continue;
    if (!providerCheck(spec.provider)) continue;
    if (!isModelCompatibleWithTask(spec, task, requirements)) continue;
    allCompatible.push(spec);

    const providerDisabledUntil = getProviderHardDisableUntil(spec.provider);
    const h = getHealth(id);
    const effectiveHardDisable = Math.max(h.hardDisabledUntil, providerDisabledUntil);

    if (now < effectiveHardDisable) {
      continue;
    }

    const effectiveCooldown = Math.max(h.cooldownUntil, h.limitHitUntil);
    const quotaGate =
      providerCheck === isProviderConfigured
        ? checkQuotaPreFlight(spec.provider, id, estimatedTokens, now)
        : { allowed: true };

    if (now >= effectiveCooldown && quotaGate.allowed) {
      primaryEligible.push(spec);
    } else {
      cooledFallback.push(spec);
    }
  }

  // In Normal and Resilient modes, prefer verified healthy models ahead of untested ones when both have no limit hit
  if ((mode === "normal" || mode === "resilient") && (!preferredModel || preferredModel === "auto")) {
    primaryEligible.sort((a, b) => {
      const ha = getHealth(a.id);
      const hb = getHealth(b.id);
      const aVerified = Boolean(ha.lastSuccessAt && (!ha.lastFailureAt || ha.lastSuccessAt >= ha.lastFailureAt));
      const bVerified = Boolean(hb.lastSuccessAt && (!hb.lastFailureAt || hb.lastSuccessAt >= hb.lastFailureAt));
      if (aVerified !== bVerified) return aVerified ? -1 : 1;
      return priorityIds.indexOf(a.id) - priorityIds.indexOf(b.id);
    });
  }

  cooledFallback.sort(
    (a, b) =>
      Math.max(getHealth(a.id).cooldownUntil, getHealth(a.id).limitHitUntil) -
      Math.max(getHealth(b.id).cooldownUntil, getHealth(b.id).limitHitUntil)
  );
  return { primaryEligible, cooledFallback, allCompatible };
}

// ---------- Gemini / OpenAI / Groq Execution Adapters ----------

function getGeminiClient(apiVersion?: "v1beta"): GoogleGenAI {
  const { gemini } = getProviderKeys();
  if (!gemini) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }
  return new GoogleGenAI({
    apiKey: gemini,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      timeout: 120_000,
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function normalizeSchemaType(t: unknown): string {
  if (!t) return "string";
  const str = String(t).toLowerCase();
  if (str === "object" || str === "array" || str === "string" || str === "number" || str === "integer" || str === "boolean") {
    return str;
  }
  if (t === Type.OBJECT) return "object";
  if (t === Type.ARRAY) return "array";
  if (t === Type.INTEGER) return "integer";
  if (t === Type.NUMBER) return "number";
  if (t === Type.BOOLEAN) return "boolean";
  return "string";
}

export function geminiSchemaToJsonSchema(schema: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!schema || typeof schema !== "object") return undefined;
  const typeStr = normalizeSchemaType(schema.type);
  const out: Record<string, unknown> = { type: typeStr };
  if (typeof schema.description === "string") out.description = schema.description;
  if (Array.isArray(schema.enum)) out.enum = schema.enum;
  if (typeStr === "object" && schema.properties && typeof schema.properties === "object") {
    const propsOut: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(schema.properties as Record<string, unknown>)) {
      propsOut[k] = geminiSchemaToJsonSchema(v as Record<string, unknown>) || { type: "string" };
    }
    out.properties = propsOut;
    if (Array.isArray(schema.required)) {
      out.required = schema.required;
    }
    out.additionalProperties = false;
  }
  if (typeStr === "array" && schema.items && typeof schema.items === "object") {
    out.items = geminiSchemaToJsonSchema(schema.items as Record<string, unknown>) || { type: "string" };
  }
  return out;
}

function extractFirstBalancedJsonSubstring(input: string): string | null {
  const firstObj = input.indexOf("{");
  const firstArr = input.indexOf("[");
  let start = -1;
  if (firstObj >= 0 && firstArr >= 0) {
    start = Math.min(firstObj, firstArr);
  } else {
    start = Math.max(firstObj, firstArr);
  }
  if (start < 0) return null;

  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (let i = start; i < input.length; i++) {
    const ch = input[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === "{") stack.push("}");
    else if (ch === "[") stack.push("]");
    else if (ch === "}" || ch === "]") {
      if (stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop();
        if (stack.length === 0) {
          return input.slice(start, i + 1);
        }
      }
    }
  }
  return null;
}

export function extractCleanJsonText(rawText: string, expectArray = false): string {
  let cleaned = (rawText || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }
  if (!cleaned) return expectArray ? "[]" : "{}";

  const unwrapIfNeeded = (parsed: unknown): string => {
    if (expectArray && parsed && !Array.isArray(parsed) && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      for (const candidateKey of ["items", "data", "results", "options", "captions", "cues", "overlays"]) {
        if (Array.isArray(obj[candidateKey])) {
          return JSON.stringify(obj[candidateKey]);
        }
      }
      const firstArr = Object.values(obj).find((v) => Array.isArray(v));
      if (Array.isArray(firstArr)) {
        return JSON.stringify(firstArr);
      }
    }
    return JSON.stringify(parsed);
  };

  try {
    return unwrapIfNeeded(JSON.parse(cleaned));
  } catch {
    const candidate = extractFirstBalancedJsonSubstring(cleaned);
    if (candidate) {
      try {
        return unwrapIfNeeded(JSON.parse(candidate));
      } catch {
        // fall through
      }
    }
    return cleaned;
  }
}

function normalizePartsInput(contents: unknown): UnifiedPart[] {
  if (typeof contents === "string") {
    return [{ text: contents }];
  }
  if (Array.isArray(contents)) {
    const flat: UnifiedPart[] = [];
    for (const item of contents) {
      if (item && typeof item === "object" && "parts" in item && Array.isArray((item as { parts: unknown[] }).parts)) {
        flat.push(...((item as { parts: UnifiedPart[] }).parts));
      } else if (typeof item === "string") {
        flat.push({ text: item });
      } else if (item && typeof item === "object") {
        flat.push(item as UnifiedPart);
      }
    }
    return flat;
  }
  if (contents && typeof contents === "object" && "parts" in contents && Array.isArray((contents as { parts: unknown[] }).parts)) {
    return (contents as { parts: UnifiedPart[] }).parts;
  }
  return [{ text: String(contents || "") }];
}

function inspectPartsModalities(parts: UnifiedPart[]): {
  imageParts: InlinePart[];
  audioInlineParts: InlinePart[];
  audioFileParts: FileDataPart[];
  textParts: TextPart[];
} {
  const imageParts: InlinePart[] = [];
  const audioInlineParts: InlinePart[] = [];
  const audioFileParts: FileDataPart[] = [];
  const textParts: TextPart[] = [];

  for (const p of parts) {
    if ("text" in p && typeof p.text === "string") {
      textParts.push(p);
    } else if ("inlineData" in p && p.inlineData) {
      if (p.inlineData.mimeType.startsWith("image/")) {
        imageParts.push(p);
      } else if (p.inlineData.mimeType.startsWith("audio/")) {
        audioInlineParts.push(p);
      }
    } else if ("fileData" in p && p.fileData) {
      if (p.fileData.mimeType.startsWith("audio/")) {
        audioFileParts.push(p);
      }
    }
  }

  return { imageParts, audioInlineParts, audioFileParts, textParts };
}

function downsampleImages<T>(images: T[], maxCount: number): T[] {
  if (images.length <= maxCount) return images;
  if (maxCount <= 1) return [images[Math.floor(images.length / 2)]];
  const out: T[] = [];
  for (let i = 0; i < maxCount; i++) {
    const idx = Math.round((i / (maxCount - 1)) * (images.length - 1));
    out.push(images[idx]);
  }
  return out;
}

function estimatePromptTokens(parts: UnifiedPart[]): number {
  let chars = 0;
  let imageCount = 0;
  let audioBytes = 0;
  for (const p of parts) {
    if ("text" in p && typeof p.text === "string") {
      chars += p.text.length;
    } else if ("inlineData" in p && p.inlineData) {
      if (p.inlineData.mimeType.startsWith("image/")) imageCount += 1;
      else audioBytes += Math.floor((p.inlineData.data.length * 3) / 4);
    }
  }
  return Math.max(64, Math.ceil(chars / 4) + imageCount * 350 + Math.ceil(audioBytes / 600));
}

async function callOpenAiCompatibleChat(
  spec: ModelSpec,
  parts: UnifiedPart[],
  config?: Record<string, unknown>
): Promise<{ text: string; totalTokens?: number }> {
  const keys = getProviderKeys();
  const apiKey = spec.provider === "openai" ? keys.openai : keys.groq;
  if (!apiKey) {
    throw new Error(`${spec.provider.toUpperCase()} API key is not configured.`);
  }
  const url =
    spec.provider === "openai"
      ? "https://api.openai.com/v1/chat/completions"
      : "https://api.groq.com/openai/v1/chat/completions";

  const { imageParts, textParts } = inspectPartsModalities(parts);
  const maxImgs = spec.maxImages ?? 16;
  const selectedImages = spec.supportsVision ? downsampleImages(imageParts, maxImgs) : [];

  const contentItems: Array<
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } }
  > = [];

  for (const img of selectedImages) {
    contentItems.push({
      type: "image_url",
      image_url: {
        url: `data:${img.inlineData.mimeType};base64,${img.inlineData.data}`,
      },
    });
  }
  const combinedText = textParts.map((t) => t.text).join("\n\n");
  if (combinedText) {
    contentItems.push({ type: "text", text: combinedText });
  }

  const wantsJson = config?.responseMimeType === "application/json" || Boolean(config?.responseSchema);
  const rawSchema = config?.responseSchema as Record<string, unknown> | undefined;
  const expectArray = normalizeSchemaType(rawSchema?.type) === "array";
  const jsonSchema = geminiSchemaToJsonSchema(rawSchema);

  const messages: Array<{ role: string; content: unknown }> = [];
  if (wantsJson && jsonSchema) {
    const schemaNote = expectArray
      ? `Respond ONLY with a valid JSON object matching {"items": <array>} where each element matches this JSON Schema:\n${JSON.stringify(jsonSchema.items || jsonSchema)}`
      : `Respond ONLY with a valid JSON object matching this JSON Schema:\n${JSON.stringify(jsonSchema)}`;
    messages.push({ role: "system", content: schemaNote });
  } else if (wantsJson) {
    messages.push({ role: "system", content: "Respond ONLY with valid JSON." });
  }

  messages.push({
    role: "user",
    content: selectedImages.length > 0 ? contentItems : combinedText,
  });

  const buildRequestBody = (includeResponseFormat: boolean) => {
    const body: Record<string, unknown> = {
      model: spec.id,
      messages,
      temperature: 0.2,
    };
    if (spec.provider === "groq" && spec.id.startsWith("openai/gpt-oss")) {
      body.reasoning_effort = "low";
    }
    if (wantsJson && includeResponseFormat) {
      body.response_format = { type: "json_object" };
    }
    return body;
  };

  const doPost = async (includeResponseFormat: boolean): Promise<{ res: Response; rawBody: string }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(buildRequestBody(includeResponseFormat)),
        signal: controller.signal,
      });
      const rawBody = await res.text();
      ingestProviderResponseHeaders(spec.provider, spec.id, res.headers, res.status);
      return { res, rawBody };
    } finally {
      clearTimeout(timer);
    }
  };

  let { res, rawBody } = await doPost(wantsJson);
  if (!res.ok && res.status === 400 && wantsJson) {
    ({ res, rawBody } = await doPost(false));
  }
  if (!res.ok) {
    const snap = extractHeaderRateLimitSnapshot(res.headers);
    const err = new Error(`${spec.provider.toUpperCase()} HTTP ${res.status}: ${rawBody.slice(0, 400)}`) as Error & {
      status?: number;
      retryAfterMs?: number;
    };
    err.status = res.status;
    const until = snap?.retryAfterUntil || snap?.resetRequestsAt || snap?.resetTokensAt;
    if (until && until > Date.now()) {
      err.retryAfterMs = Math.max(2000, until - Date.now());
    }
    throw err;
  }
  const parsed = JSON.parse(rawBody) as {
    choices?: Array<{ message?: { content?: string | null } }>;
    usage?: { total_tokens?: number; prompt_tokens?: number; completion_tokens?: number };
  };
  const rawContent = parsed.choices?.[0]?.message?.content ?? "";
  const text = wantsJson ? extractCleanJsonText(rawContent, expectArray) : rawContent.trim();
  if (!text) {
    throw new Error(`${spec.provider.toUpperCase()} returned empty completion.`);
  }
  const totalTokens =
    typeof parsed.usage?.total_tokens === "number"
      ? parsed.usage.total_tokens
      : (parsed.usage?.prompt_tokens || 0) + (parsed.usage?.completion_tokens || 0) || undefined;
  return { text, totalTokens };
}

async function callMultipartWhisper(
  spec: ModelSpec,
  audioPart: InlinePart,
  promptHint?: string,
  language?: string
): Promise<{ text: string }> {
  const keys = getProviderKeys();
  const apiKey = spec.provider === "openai" ? keys.openai : keys.groq;
  if (!apiKey) {
    throw new Error(`${spec.provider.toUpperCase()} API key is not configured.`);
  }
  const url =
    spec.provider === "openai"
      ? "https://api.openai.com/v1/audio/transcriptions"
      : "https://api.groq.com/openai/v1/audio/transcriptions";

  const buf = Buffer.from(audioPart.inlineData.data, "base64");
  if (buf.length > 24 * 1024 * 1024) {
    throw new Error(`${spec.id} audio buffer exceeds 24 MiB Whisper upload limit.`);
  }

  const ext = audioPart.inlineData.mimeType.includes("mp3") || audioPart.inlineData.mimeType.includes("mpeg")
    ? "mp3"
    : "wav";
  const form = new FormData();
  form.append("file", new Blob([buf], { type: audioPart.inlineData.mimeType }), `audio.${ext}`);
  form.append("model", spec.id);
  form.append("response_format", "json");
  if (promptHint && promptHint.trim()) {
    form.append("prompt", promptHint.trim().slice(0, 220));
  }
  if (language && (language === "en" || language === "hi" || language === "es")) {
    form.append("language", language);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
      signal: controller.signal,
    });
    const rawBody = await res.text();
    ingestProviderResponseHeaders(spec.provider, spec.id, res.headers, res.status);
    if (!res.ok) {
      const snap = extractHeaderRateLimitSnapshot(res.headers);
      const err = new Error(`${spec.provider.toUpperCase()} ASR HTTP ${res.status}: ${rawBody.slice(0, 400)}`) as Error & {
        status?: number;
        retryAfterMs?: number;
      };
      err.status = res.status;
      const until = snap?.retryAfterUntil || snap?.resetRequestsAt || snap?.resetTokensAt;
      if (until && until > Date.now()) {
        err.retryAfterMs = Math.max(2000, until - Date.now());
      }
      throw err;
    }
    const parsed = JSON.parse(rawBody) as { text?: string };
    return { text: (parsed.text ?? "").trim() };
  } finally {
    clearTimeout(timer);
  }
}

export interface WhisperWordTimestamp {
  word: string;
  start: number;
  end: number;
}

export interface WhisperVerboseTranscription {
  text: string;
  words: WhisperWordTimestamp[];
  modelUsed: string;
  providerUsed: "groq" | "openai";
}

export async function transcribeAudioWithWordTimestamps(opts: {
  audioPart: InlinePart;
  promptHint?: string;
  language?: string;
  mode?: AiExecutionMode;
}): Promise<WhisperVerboseTranscription | null> {
  if (opts.mode === "offline") return null;
  const keys = getProviderKeys();
  const candidates: Array<{ provider: "groq" | "openai"; model: string; url: string; key: string }> = [];
  if (keys.groq) {
    candidates.push(
      {
        provider: "groq",
        model: "whisper-large-v3-turbo",
        url: "https://api.groq.com/openai/v1/audio/transcriptions",
        key: keys.groq,
      },
      {
        provider: "groq",
        model: "whisper-large-v3",
        url: "https://api.groq.com/openai/v1/audio/transcriptions",
        key: keys.groq,
      }
    );
  }
  if (keys.openai) {
    candidates.push({
      provider: "openai",
      model: "whisper-1",
      url: "https://api.openai.com/v1/audio/transcriptions",
      key: keys.openai,
    });
  }
  if (candidates.length === 0) return null;

  enforceAiCreditAndSpendGuard("audio_transcription", 250);

  const buf = Buffer.from(opts.audioPart.inlineData.data, "base64");
  if (buf.length === 0 || buf.length > 24 * 1024 * 1024) return null;

  const ext =
    opts.audioPart.inlineData.mimeType.includes("mp3") ||
    opts.audioPart.inlineData.mimeType.includes("mpeg")
      ? "mp3"
      : "wav";

  for (const cand of candidates) {
    const now = Date.now();
    const h = getHealth(cand.model);
    const provDisabled = getProviderHardDisableUntil(cand.provider);
    const gate = checkQuotaPreFlight(cand.provider, cand.model, 250, now);
    if (now < h.limitHitUntil || now < h.hardDisabledUntil || now < provDisabled || !gate.allowed) {
      continue;
    }

    try {
      const result = await withProviderConcurrency(cand.provider, async () => {
        recordRequestDispatch(cand.provider, cand.model, 250);
        const form = new FormData();
        form.append("file", new Blob([buf], { type: opts.audioPart.inlineData.mimeType }), `audio.${ext}`);
        form.append("model", cand.model);
        form.append("response_format", "verbose_json");
        form.append("timestamp_granularities[]", "word");
        form.append("timestamp_granularities[]", "segment");
        if (opts.promptHint && opts.promptHint.trim()) {
          form.append("prompt", opts.promptHint.trim().slice(0, 220));
        }
        if (opts.language && (opts.language === "en" || opts.language === "hi" || opts.language === "es")) {
          form.append("language", opts.language);
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 90_000);
        try {
          const res = await fetch(cand.url, {
            method: "POST",
            headers: { Authorization: `Bearer ${cand.key}` },
            body: form,
            signal: controller.signal,
          });
          const rawBody = await res.text();
          ingestProviderResponseHeaders(cand.provider, cand.model, res.headers, res.status);
          if (!res.ok) {
            const snap = extractHeaderRateLimitSnapshot(res.headers);
            const err = new Error(
              `${cand.provider.toUpperCase()} ASR verbose HTTP ${res.status}: ${rawBody.slice(0, 300)}`
            ) as Error & { status?: number; retryAfterMs?: number };
            err.status = res.status;
            const until = snap?.retryAfterUntil || snap?.resetRequestsAt || snap?.resetTokensAt;
            if (until && until > Date.now()) {
              err.retryAfterMs = Math.max(2000, until - Date.now());
            }
            throw err;
          }
          const parsed = JSON.parse(rawBody) as {
            text?: string;
            words?: Array<{ word?: string; start?: number; end?: number }>;
            segments?: Array<{
              text?: string;
              start?: number;
              end?: number;
              words?: Array<{ word?: string; start?: number; end?: number }>;
            }>;
          };

          const rawWords =
            Array.isArray(parsed.words) && parsed.words.length > 0
              ? parsed.words
              : Array.isArray(parsed.segments)
              ? parsed.segments.flatMap((seg) => (Array.isArray(seg.words) ? seg.words : []))
              : [];

          const words: WhisperWordTimestamp[] = rawWords
            .map((w) => ({
              word: String(w.word || "").trim(),
              start: Number(w.start),
              end: Number(w.end),
            }))
            .filter(
              (w) =>
                w.word.length > 0 &&
                Number.isFinite(w.start) &&
                Number.isFinite(w.end) &&
                w.end >= w.start
            );

          const text = String(parsed.text || words.map((w) => w.word).join(" ")).trim();
          if (!text && words.length === 0) {
            return null;
          }
          return {
            text,
            words,
            modelUsed: cand.model,
            providerUsed: cand.provider,
          } satisfies WhisperVerboseTranscription;
        } finally {
          clearTimeout(timer);
        }
      });

      if (result) {
        recordModelSuccess(cand.model);
        recordAiUsageOutcome({
          action: "audio_transcription",
          estimatedTokens: 250,
          modelUsed: cand.model,
          providerUsed: cand.provider,
        });
        return result;
      }
    } catch (err) {
      recordModelFailure(cand.model, err);
    }
  }
  return null;
}

async function callOpenAiTts(spec: ModelSpec, text: string): Promise<{ audioBuffer: Buffer }> {
  const { openai } = getProviderKeys();
  if (!openai) {
    throw new Error("OPENAI_API_KEY is not configured.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const res = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openai}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: spec.id,
        voice: "alloy",
        input: text,
        response_format: "wav",
      }),
      signal: controller.signal,
    });
    ingestProviderResponseHeaders("openai", spec.id, res.headers, res.status);
    if (!res.ok) {
      const rawErr = await res.text().catch(() => "");
      const snap = extractHeaderRateLimitSnapshot(res.headers);
      const err = new Error(`OpenAI TTS HTTP ${res.status}: ${rawErr.slice(0, 300)}`) as Error & {
        status?: number;
        retryAfterMs?: number;
      };
      err.status = res.status;
      const until = snap?.retryAfterUntil || snap?.resetRequestsAt || snap?.resetTokensAt;
      if (until && until > Date.now()) {
        err.retryAfterMs = Math.max(2000, until - Date.now());
      }
      throw err;
    }
    const ab = await res.arrayBuffer();
    return { audioBuffer: Buffer.from(ab) };
  } finally {
    clearTimeout(timer);
  }
}

export interface RunTaskOptions {
  task: AiTaskType;
  mode?: AiExecutionMode;
  contents: unknown;
  config?: Record<string, unknown>;
  preferredModel?: string;
  requirements?: TaskCompatibilityRequirements;
  /** Optional hint & ISO-639-1 language for transcription fallback */
  asrHint?: string;
  asrLanguage?: string;
  /** Optional deduplication / short-TTL response cache */
  cacheKey?: string;
  cacheTtlMs?: number;
  /** Optional override executor for testing */
  customExecutor?: (spec: ModelSpec, contents: unknown, config?: Record<string, unknown>) => Promise<{ text?: string }>;
}

export interface TaskRunResult {
  text: string;
  modelUsed: string;
  providerUsed: AiProvider;
  attempts: Array<{ model: string; provider: AiProvider; ok: boolean; error?: string }>;
  fallbackUsed?: boolean;
  cached?: boolean;
  deduped?: boolean;
}

export async function runTaskWithFallback(opts: RunTaskOptions): Promise<TaskRunResult> {
  const mode: AiExecutionMode = opts.mode || "normal";
  if (mode === "offline") {
    throw new Error("Offline Mode is active — AI model execution is disabled.");
  }
  const parts = normalizePartsInput(opts.contents);
  const { imageParts, audioInlineParts, audioFileParts, textParts } = inspectPartsModalities(parts);
  const estimatedTokens = estimatePromptTokens(parts);

  // Automatic deduplication & optional short-TTL cache for text/JSON generation (avoid duplicate paid/quota hits)
  const canAutoCache =
    (!opts.customExecutor || (opts.cacheTtlMs ?? 0) > 0) &&
    imageParts.length === 0 &&
    audioInlineParts.length === 0 &&
    audioFileParts.length === 0 &&
    (opts.task === "text_generation" || opts.task === "caption_generation" || opts.task === "editing_decisions");

  const effectiveCacheKey =
    opts.cacheKey ||
    (canAutoCache && (opts.cacheTtlMs ?? 0) > 0
      ? crypto
          .createHash("sha256")
          .update(
            JSON.stringify({
              task: opts.task,
              mode,
              preferredModel: opts.preferredModel || "auto",
              text: textParts.map((t) => t.text).join("\n"),
              schema: opts.config?.responseSchema || null,
            })
          )
          .digest("hex")
      : null);
  const effectiveTtlMs = opts.cacheTtlMs ?? (effectiveCacheKey ? 45_000 : 0);

  const mapTaskToCreditAction = (t: AiTaskType): CreditActionType => {
    if (t === "video_analysis") return "video_analysis";
    if (t === "audio_transcription") return "audio_transcription";
    if (t === "caption_generation") return "caption_generation";
    if (t === "editing_decisions") return "editing_decisions";
    if (t === "tts") return "tts";
    return "text_generation";
  };

  const runCore = async (): Promise<TaskRunResult> => {
    const creditAction = mapTaskToCreditAction(opts.task);
    enforceAiCreditAndSpendGuard(creditAction, estimatedTokens);

    const preferredSpec =
      opts.preferredModel && opts.preferredModel !== "auto"
        ? MODEL_REGISTRY[opts.preferredModel]
        : undefined;
    const userChoseTextOnlyModel = Boolean(preferredSpec && !preferredSpec.supportsVision);

    const inferredReqs: TaskCompatibilityRequirements = {
      requiresVision:
        opts.requirements?.requiresVision ??
        (imageParts.length > 0 && !userChoseTextOnlyModel),
      requiresAudioInput:
        opts.requirements?.requiresAudioInput ??
        (audioInlineParts.length > 0 && opts.task !== "audio_transcription"),
      requiresAudioTranscription:
        opts.requirements?.requiresAudioTranscription ?? opts.task === "audio_transcription",
      requiresJson:
        opts.requirements?.requiresJson ??
        (opts.config?.responseMimeType === "application/json" || Boolean(opts.config?.responseSchema)),
      requiresTts: opts.requirements?.requiresTts ?? opts.task === "tts",
      hasFileDataUri: opts.requirements?.hasFileDataUri ?? audioFileParts.length > 0,
    };

    const attempts: TaskRunResult["attempts"] = [];
    let lastErr: unknown = null;

    const executeQueue = async (
      queue: ModelSpec[],
      activeParts: UnifiedPart[],
      activeContents: unknown
    ): Promise<TaskRunResult | null> => {
      const executeSingleSpec = async (spec: ModelSpec): Promise<string> => {
        const runProviderCall = async (): Promise<string> => {
          let text = "";
          const activeEstTokens = estimatePromptTokens(activeParts);
          if (!opts.customExecutor) {
            recordRequestDispatch(spec.provider, spec.id, activeEstTokens);
          }

          if (opts.customExecutor) {
            const customRes = await opts.customExecutor(spec, activeContents, opts.config);
            text = (customRes.text ?? "").trim();
          } else if (spec.provider === "gemini") {
            const cfg = { ...(opts.config || {}) };
            if (!spec.supportsThinkingLevel || opts.task === "audio_transcription") {
              delete cfg.thinkingConfig;
            }
            const invokeGemini = async (apiVersion?: "v1beta") => {
              const client = getGeminiClient(apiVersion);
              const controller = new AbortController();
              const mergedCfg: Record<string, unknown> = {
                ...cfg,
                abortSignal: controller.signal,
              };
              let timer: ReturnType<typeof setTimeout> | null = null;
              const resp = await Promise.race([
                client.models.generateContent({
                  model: spec.id,
                  contents: activeContents as never,
                  config: mergedCfg as never,
                }),
                new Promise<never>((_, reject) => {
                  timer = setTimeout(() => {
                    controller.abort();
                    reject(new Error(`${spec.id} request timed out after 55s.`));
                  }, 55_000);
                }),
              ]).finally(() => {
                if (timer) clearTimeout(timer);
              });
              const totalTok = resp.usageMetadata?.totalTokenCount;
              if (typeof totalTok === "number" && totalTok > 0) {
                recordActualTokenUsage("gemini", spec.id, totalTok, activeEstTokens);
              }
              return (resp.text ?? "").trim();
            };
            try {
              text = await invokeGemini(spec.requiresV1Beta ? "v1beta" : undefined);
            } catch (gemErr) {
              const info = classifyError(gemErr);
              if (info.kind === "not_found" && !spec.requiresV1Beta) {
                text = await invokeGemini("v1beta");
              } else {
                throw gemErr;
              }
            }
          } else if (opts.task === "audio_transcription" && audioInlineParts.length > 0) {
            const res = await callMultipartWhisper(spec, audioInlineParts[0], opts.asrHint, opts.asrLanguage);
            text = res.text;
          } else {
            const res = await callOpenAiCompatibleChat(spec, activeParts, opts.config);
            text = res.text;
            if (typeof res.totalTokens === "number" && res.totalTokens > 0) {
              recordActualTokenUsage(spec.provider, spec.id, res.totalTokens, activeEstTokens);
            }
          }

          if (!text) {
            throw new Error(`${spec.id} returned an empty response.`);
          }

          if (inferredReqs.requiresJson) {
            const expectArr =
              normalizeSchemaType((opts.config?.responseSchema as Record<string, unknown> | undefined)?.type) === "array";
            text = extractCleanJsonText(text, expectArr);
            try {
              JSON.parse(text);
            } catch {
              throw new Error(`${spec.id} returned invalid JSON output.`);
            }
          }
          return text;
        };

        return opts.customExecutor
          ? runProviderCall()
          : withProviderConcurrency(spec.provider, runProviderCall);
      };

      let currentPassQueue = queue;
      const maxPasses = opts.customExecutor ? 1 : 3;

      for (let pass = 0; pass < maxPasses && currentPassQueue.length > 0; pass++) {
        if (pass > 0) {
          const baseDelay = pass === 1 ? 1400 : 2800;
          const delayMs = baseDelay + Math.floor(Math.random() * 500);
          await new Promise((r) => setTimeout(r, delayMs));
        }
        const nextRetryable: ModelSpec[] = [];
        for (let i = 0; i < currentPassQueue.length; i++) {
          const spec = currentPassQueue[i];
          const providerDisabled = getProviderHardDisableUntil(spec.provider);
          if (Date.now() < providerDisabled) {
            continue;
          }
          try {
            const text = await executeSingleSpec(spec);
            recordModelSuccess(spec.id);
            const fallbackUsed = attempts.some((a) => !a.ok);
            attempts.push({ model: spec.id, provider: spec.provider, ok: true });
            return {
              text,
              modelUsed: spec.id,
              providerUsed: spec.provider,
              attempts,
              fallbackUsed,
            };
          } catch (err) {
            lastErr = err;
            const info = classifyError(err);
            recordModelFailure(spec.id, err);
            attempts.push({
              model: spec.id,
              provider: spec.provider,
              ok: false,
              error: info.message.slice(0, 160),
            });
            // Never hammer rate-limited or billing/auth failed models again in the same request!
            if (info.kind === "transient") {
              nextRetryable.push(spec);
            }
            const nextSpec = i + 1 < currentPassQueue.length ? currentPassQueue[i + 1] : null;
            if (!opts.customExecutor && info.kind === "transient" && nextSpec && nextSpec.provider === spec.provider) {
              await new Promise((r) => setTimeout(r, 420 + Math.floor(Math.random() * 220)));
            }
            if (process.env.DEBUG_AI_ROUTER === "1") {
              const hasMoreInPass = Boolean(nextSpec);
              const willRetry = !hasMoreInPass && pass + 1 < maxPasses && nextRetryable.length > 0;
              console.debug(
                `[AI Router] mode=${mode} task=${opts.task} model=${spec.id} (${spec.provider}) unavailable [${info.kind}]${
                  hasMoreInPass
                    ? ` -> switching to ${nextSpec!.id}`
                    : willRetry
                    ? ` -> retrying ${nextRetryable.length} model(s) after backoff`
                    : " -> exhausted pass"
                }`
              );
            }
          }
        }
        currentPassQueue = nextRetryable;
      }

      return null;
    };

    const selectionOpts = opts.customExecutor
      ? { providerCheck: () => true }
      : {};

    const { primaryEligible, cooledFallback, allCompatible } = selectCandidateModels({
      task: opts.task,
      mode,
      preferredModel: opts.preferredModel,
      requirements: inferredReqs,
      estimatedTokens,
      ...selectionOpts,
    });

    const queue = primaryEligible.length > 0 ? [...primaryEligible, ...cooledFallback] : cooledFallback;
    if (queue.length > 0) {
      const primaryParts = userChoseTextOnlyModel && textParts.length > 0 ? textParts : parts;
      const primaryContents =
        userChoseTextOnlyModel && textParts.length > 0 ? textParts : opts.contents;
      const res = await executeQueue(queue, primaryParts, primaryContents);
      if (res) return res;
    }

    const canDegradeAudioInResilient =
      mode === "resilient" &&
      inferredReqs.requiresAudioInput &&
      !inferredReqs.requiresAudioTranscription &&
      !inferredReqs.requiresTts &&
      imageParts.length > 0;

    if (canDegradeAudioInResilient) {
      const triedIds = new Set(queue.map((m) => m.id));
      const visionParts: UnifiedPart[] = [...imageParts, ...textParts];
      const visionSelection = selectCandidateModels({
        task: opts.task,
        mode,
        preferredModel: opts.preferredModel,
        requirements: {
          ...inferredReqs,
          requiresAudioInput: false,
          hasFileDataUri: false,
        },
        ...selectionOpts,
      });
      const visionQueue = [...visionSelection.primaryEligible, ...visionSelection.cooledFallback].filter(
        (m) => !triedIds.has(m.id)
      );
      if (visionQueue.length > 0) {
        const res = await executeQueue(visionQueue, visionParts, visionParts);
        if (res) return res;
        for (const m of visionQueue) triedIds.add(m.id);
      }
    }

    const canFallbackToTextOnly =
      (inferredReqs.requiresVision ||
        (mode === "resilient" &&
          inferredReqs.requiresAudioInput &&
          opts.requirements?.allowTextFallback === true)) &&
      (mode === "resilient" || opts.requirements?.requiresVision !== true) &&
      textParts.length > 0 &&
      !inferredReqs.requiresAudioTranscription &&
      !inferredReqs.requiresTts;

    if (canFallbackToTextOnly) {
      const triedIds = new Set(queue.map((m) => m.id));
      const textSelection = selectCandidateModels({
        task: opts.task,
        mode,
        preferredModel: opts.preferredModel,
        requirements: {
          ...inferredReqs,
          requiresVision: false,
          requiresAudioInput: false,
          hasFileDataUri: false,
        },
        ...selectionOpts,
      });
      const textQueue = [...textSelection.primaryEligible, ...textSelection.cooledFallback].filter(
        (m) => !triedIds.has(m.id)
      );
      if (textQueue.length > 0) {
        const res = await executeQueue(textQueue, textParts, textParts);
        if (res) return res;
      }
    }

    if (queue.length === 0 && allCompatible.length === 0 && !lastErr) {
      throw new Error(
        `No compatible AI model is configured for task "${opts.task}" with current provider keys.`
      );
    }

    throw lastErr instanceof Error
      ? lastErr
      : new Error(String(lastErr || `All compatible models failed for ${opts.task}.`));
  };

  if (effectiveCacheKey) {
    const out = await runWithDedupAndCache(effectiveCacheKey, effectiveTtlMs, runCore);
    if (!out.cached && !out.deduped) {
      recordAiUsageOutcome({
        action: mapTaskToCreditAction(opts.task),
        estimatedTokens,
        modelUsed: out.value.modelUsed,
        providerUsed: out.value.providerUsed,
      });
    }
    return {
      ...out.value,
      cached: out.cached,
      deduped: out.deduped,
    };
  }
  const directRes = await runCore();
  recordAiUsageOutcome({
    action: mapTaskToCreditAction(opts.task),
    estimatedTokens,
    modelUsed: directRes.modelUsed,
    providerUsed: directRes.providerUsed,
  });
  return directRes;
}

export async function runTtsWithFallback(script: string): Promise<{
  audioBuffer: Buffer;
  modelUsed: string;
  providerUsed: AiProvider;
}> {
  const { primaryEligible, cooledFallback } = selectCandidateModels({
    task: "tts",
    requirements: { requiresTts: true },
  });
  const queue = primaryEligible.length > 0 ? [...primaryEligible, ...cooledFallback] : cooledFallback;
  if (queue.length === 0) {
    throw new Error("No TTS model configured.");
  }

  enforceAiCreditAndSpendGuard("tts", 120);

  let lastErr: unknown = null;
  for (let i = 0; i < queue.length; i++) {
    const spec = queue[i];
    try {
      recordRequestDispatch(spec.provider, spec.id, 120);
      if (spec.provider === "gemini") {
        const ttsClient = getGeminiClient("v1beta");
        const ttsResponse = await ttsClient.models.generateContent({
          model: spec.id,
          contents: [{ role: "user", parts: [{ text: script }] }],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: "Kore" },
              },
            },
          },
        });
        const base64Audio = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!base64Audio) {
          throw new Error("Gemini TTS returned no audio payload.");
        }
        recordModelSuccess(spec.id);
        recordAiUsageOutcome({
          action: "tts",
          estimatedTokens: 120,
          modelUsed: spec.id,
          providerUsed: "gemini",
        });
        return {
          audioBuffer: Buffer.from(base64Audio, "base64"),
          modelUsed: spec.id,
          providerUsed: "gemini",
        };
      }
      const res = await callOpenAiTts(spec, script);
      recordModelSuccess(spec.id);
      recordAiUsageOutcome({
        action: "tts",
        estimatedTokens: 120,
        modelUsed: spec.id,
        providerUsed: spec.provider,
      });
      return {
        audioBuffer: res.audioBuffer,
        modelUsed: spec.id,
        providerUsed: spec.provider,
      };
    } catch (err) {
      lastErr = err;
      recordModelFailure(spec.id, err);
      console.warn(
        `[AI Router] task=tts model=${spec.id} (${spec.provider}) failed: ${
          err instanceof Error ? err.message.slice(0, 120) : String(err)
        }`
      );
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error("All TTS models failed.");
}

export async function probeModelsHealth(force = false): Promise<{
  probedAt: string;
  models: Array<{
    id: string;
    label: string;
    provider: AiProvider;
    tier: ModelSpec["tier"];
    status: AiModelLiveStatus;
    cooldownRemainingSec: number;
    lastError?: string;
  }>;
}> {
  const now = Date.now();
  const keys = getProviderKeys();
  const candidates = Object.values(MODEL_REGISTRY).filter(
    (m) => m.tasks.includes("video_analysis") && Boolean(keys[m.provider])
  );

  const shouldProbe = force || now - lastProbeRunAt > 25_000;
  if (shouldProbe && candidates.length > 0) {
    lastProbeRunAt = now;
    await Promise.all(
      candidates.map(async (spec) => {
        const h = getHealth(spec.id);
        const providerDisabled = getProviderHardDisableUntil(spec.provider);
        if (!force && (now < h.limitHitUntil || now < h.hardDisabledUntil || now < providerDisabled)) {
          return;
        }
        try {
          await withProviderConcurrency(spec.provider, async () => {
            recordRequestDispatch(spec.provider, spec.id, 12);
            if (spec.provider === "gemini") {
              const client = getGeminiClient(spec.requiresV1Beta ? "v1beta" : undefined);
              await client.models.generateContent({
                model: spec.id,
                contents: [{ role: "user", parts: [{ text: "Reply OK" }] }],
                config: spec.supportsThinkingLevel
                  ? ({ thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } as never)
                  : undefined,
              });
            } else {
              await callOpenAiCompatibleChat(spec, [{ text: "Reply OK" }]);
            }
          });
          recordModelSuccess(spec.id);
        } catch (err) {
          recordModelFailure(spec.id, err);
        }
      })
    );
  }

  const checkNow = Date.now();
  return {
    probedAt: new Date(checkNow).toISOString(),
    models: candidates.map((m) => {
      const live = getModelLiveStatus(m.id, checkNow);
      return {
        id: m.id,
        label: m.label,
        provider: m.provider,
        tier: m.tier,
        status: live.status,
        cooldownRemainingSec: live.cooldownRemainingSec,
        lastError: live.lastError,
      };
    }),
  };
}

export function getPublicModelCatalog(mode: AiExecutionMode = "normal") {
  const now = Date.now();
  const keys = getProviderKeys();
  const availableModels = Object.values(MODEL_REGISTRY).filter((m) => Boolean(keys[m.provider]));
  const videoModels = availableModels.filter((m) => m.tasks.includes("video_analysis"));

  const taskRouting = Object.fromEntries(
    (Object.keys(TASK_MODEL_PRIORITIES) as AiTaskType[]).map((task) => {
      const { primaryEligible, cooledFallback, allCompatible } = selectCandidateModels({
        task,
        mode,
        now,
      });
      return [
        task,
        {
          activeBest: primaryEligible[0]?.id || cooledFallback[0]?.id || allCompatible[0]?.id || null,
          healthyCount: primaryEligible.length,
          limitHitCount: allCompatible.filter((m) => getModelLiveStatus(m.id, now).limitHit).length,
          priorityOrder: allCompatible.map((m) => m.id),
        },
      ];
    })
  );

  const videoRouting = selectCandidateModels({ task: "video_analysis", mode, now });
  const activeBestModel =
    mode === "offline"
      ? null
      : videoRouting.primaryEligible[0]?.id ||
        videoRouting.cooledFallback[0]?.id ||
        videoRouting.allCompatible[0]?.id ||
        null;

  const modelStatuses = videoModels.map((m) => {
    const live = getModelLiveStatus(m.id, now);
    return {
      id: m.id,
      label: m.label,
      provider: m.provider,
      tier: m.tier,
      status: live.status,
      cooldownRemainingSec: live.cooldownRemainingSec,
      limitHit: live.limitHit,
      lastError: live.lastError,
      lastCheckedAt: live.lastCheckedAt,
    };
  });

  return {
    providers: {
      hasGeminiKey: keys.hasGeminiKey,
      hasOpenAiKey: keys.hasOpenAiKey,
      hasGroqKey: keys.hasGroqKey,
    },
    activeBestModel,
    modelStatuses,
    taskRouting,
    selectableModels: [
      {
        id: "auto",
        label:
          mode === "pro"
            ? "Auto (Pro Flagship Best)"
            : mode === "offline"
            ? "Offline (No AI Models)"
            : mode === "resilient"
            ? "Auto (Smart Hybrid — AI + Local Spike Shield)"
            : "Auto (Best Non-Limited AI)",
        provider: "auto" as const,
        description:
          mode === "pro"
            ? "Prioritizes flagship Pro-tier AI models for maximum reasoning & multimodal accuracy"
            : mode === "offline"
            ? "All AI models disabled — local editing & FFmpeg export only"
            : mode === "resilient"
            ? "Tries healthy non-limited AI across providers and auto-switches to local smart processing during demand spikes"
            : "Auto-detects models whose limit is not hit and selects the best available one",
        supportsAudio: true,
      },
      ...videoModels.map((m) => {
        const live = getModelLiveStatus(m.id, now);
        return {
          id: m.id,
          label: m.label,
          provider: m.provider,
          description: m.description,
          supportsAudio: m.supportsAudioInput || m.supportsAudioTranscription,
          tier: m.tier,
          status: live.status,
          cooldownRemainingSec: live.cooldownRemainingSec,
          limitHit: live.limitHit,
        };
      }),
    ],
  };
}

export function getDetailedAiUsageSnapshot(mode: AiExecutionMode = "normal", selectedModel = "auto") {
  const now = Date.now();
  const catalog = getPublicModelCatalog(mode);
  const providers: Array<AiProvider> = ["gemini", "groq", "openai"];

  const modelQuotaList = Object.values(MODEL_REGISTRY).map((spec) => {
    const live = getModelLiveStatus(spec.id, now);
    const quota = getModelQuotaSnapshot(spec.provider, spec.id, now);
    return {
      ...quota,
      id: spec.id,
      label: spec.label,
      provider: spec.provider,
      tier: spec.tier,
      tasks: spec.tasks,
      supportsVision: spec.supportsVision,
      supportsAudioInput: spec.supportsAudioInput,
      supportsAudioTranscription: spec.supportsAudioTranscription,
      supportsTts: spec.supportsTts,
      status: live.status,
      limitHit: live.limitHit,
    };
  });

  const providerSummaries = providers.map((prov) => {
    const cred = getProviderCredentialIdentity(prov);
    const provModels = modelQuotaList.filter((m) => m.provider === prov);
    const rpmUsed = provModels.reduce((s, m) => s + m.rpmUsed, 0);
    const rpdUsed = provModels.reduce((s, m) => s + m.rpdUsed, 0);
    const tpmUsed = provModels.reduce((s, m) => s + m.tpmUsed, 0);
    const totalTokensToday = provModels.reduce((s, m) => s + m.rpdTokens, 0);
    const anyLimitHit = provModels.some((m) => m.limitHit || m.status === "limit_hit");
    const allUnavailable = !cred.configured || provModels.every((m) => m.status === "unavailable");
    const anyAvailable = provModels.some((m) => m.status === "available" || m.status === "untested");
    const maxCooldown = Math.max(
      0,
      ...provModels
        .filter((m) => m.status === "limit_hit" || m.status === "overloaded")
        .map((m) => m.cooldownRemainingSec)
    );
    const latestReset = provModels
      .map((m) => m.estimatedResetAt)
      .filter((x): x is string => Boolean(x))
      .sort()
      .reverse()[0] || null;
    const latestError = provModels
      .filter((m) => m.lastError && m.status !== "available" && m.status !== "unavailable")
      .map((m) => m.lastError)[0] || null;

    const healthState: "healthy" | "degraded" | "limit_hit" | "unavailable" = !cred.configured
      ? "unavailable"
      : anyLimitHit && !anyAvailable
      ? "limit_hit"
      : allUnavailable
      ? "unavailable"
      : anyLimitHit || maxCooldown > 0
      ? "degraded"
      : "healthy";

    return {
      provider: prov,
      label: prov === "gemini" ? "Google Gemini" : prov === "groq" ? "Groq LPU" : "OpenAI",
      configured: cred.configured,
      keyFingerprint: cred.keyFingerprint,
      accountScope: cred.accountScope,
      health: healthState,
      rpmUsed,
      rpdUsed,
      tpmUsed,
      totalTokensToday,
      cooldownRemainingSec: maxCooldown,
      estimatedResetAt: latestReset,
      lastError: latestError,
      activeModels: provModels.filter((m) => m.status === "available" || m.status === "untested").length,
      totalModels: provModels.length,
    };
  });

  return {
    generatedAt: new Date(now).toISOString(),
    selectedMode: mode,
    selectedModel,
    activeBestModel: catalog.activeBestModel,
    providers: providerSummaries,
    taskRouting: catalog.taskRouting,
    models: modelQuotaList,
    stats: getQuotaStatsSummary(),
  };
}

export function getRouterHealthSnapshot(now = Date.now()) {
  const out: Record<string, { healthy: boolean; limitHit: boolean; status: AiModelLiveStatus; cooldownRemainingMs: number; consecutiveFailures: number; lastError?: string }> = {};
  for (const id of Object.keys(MODEL_REGISTRY)) {
    const h = getHealth(id);
    const live = getModelLiveStatus(id, now);
    out[id] = {
      healthy: live.status === "available" || live.status === "untested",
      limitHit: live.limitHit,
      status: live.status,
      cooldownRemainingMs: Math.max(0, Math.max(h.cooldownUntil, h.limitHitUntil) - now),
      consecutiveFailures: h.consecutiveFailures,
      lastError: h.lastError,
    };
  }
  return out;
}

export function _setModelCooldownForTests(modelId: string, cooldownUntil: number, consecutiveFailures = 1): void {
  const s = getHealth(modelId);
  s.cooldownUntil = cooldownUntil;
  s.limitHitUntil = cooldownUntil;
  s.consecutiveFailures = consecutiveFailures;
}

export function _resetRouterHealthForTests(): void {
  _resetQuotaStoreForTests();
  lastProbeRunAt = 0;
}
