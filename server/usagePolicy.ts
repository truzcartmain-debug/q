import fs from "fs";
import path from "path";
import { AsyncLocalStorage } from "async_hooks";

export type CreditActionType =
  | "video_analysis"
  | "audio_transcription"
  | "caption_generation"
  | "editing_decisions"
  | "text_generation"
  | "hook_detection"
  | "on_screen_text"
  | "gaming_analysis"
  | "podcast_analysis"
  | "facecam_scene_analysis"
  | "tts"
  | "podcast_generation"
  | "image_generation"
  | "ai_probe";

export interface AiRequestLogEntry {
  id: string;
  timestamp: string;
  provider: string;
  model: string;
  task: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  isFree: boolean;
  durationMs: number;
  ok: boolean;
  fallbackUsed: boolean;
  fallbackFrom?: string;
  error?: string;
}

export interface RequestAccessContext {
  actorKey: string;
  userId?: string;
  userEmail?: string;
}

export interface EmergencySpendBucket {
  dayKey: string;
  monthKey: string;
  dailySpendUsd: number;
  monthlySpendUsd: number;
}

interface UsagePolicyStoreFile {
  version: number;
  savedAt: string;
  emergencySpend: EmergencySpendBucket;
}

export class EmergencySpendCapError extends Error {
  statusCode: number;
  code: string;
  dailySpendUsd: number;
  dailyCapUsd: number;
  monthlySpendUsd: number;
  monthlyCapUsd: number;

  constructor(opts: {
    message: string;
    dailySpendUsd: number;
    dailyCapUsd: number;
    monthlySpendUsd: number;
    monthlyCapUsd: number;
  }) {
    super(opts.message);
    this.name = "EmergencySpendCapError";
    this.statusCode = 429;
    this.code = "EMERGENCY_SPEND_CAP_REACHED";
    this.dailySpendUsd = opts.dailySpendUsd;
    this.dailyCapUsd = opts.dailyCapUsd;
    this.monthlySpendUsd = opts.monthlySpendUsd;
    this.monthlyCapUsd = opts.monthlyCapUsd;
  }
}

const usageContextStorage = new AsyncLocalStorage<RequestAccessContext>();

let usageLedgerPath: string | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function getUtcDayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

function getUtcMonthKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 7);
}

let emergencySpend: EmergencySpendBucket = {
  dayKey: getUtcDayKey(),
  monthKey: getUtcMonthKey(),
  dailySpendUsd: 0,
  monthlySpendUsd: 0,
};

const MAX_REQUEST_LOG_ENTRIES = 120;
let recentRequestLog: AiRequestLogEntry[] = [];
let requestSeq = 1;

export function getSpendCapConfig() {
  const parsePos = (raw: string | undefined, fallback: number, min = 0.01, max = 1_000_000) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.max(min, Math.min(max, n));
  };
  return {
    emergencyDailySpendUsd: Number(
      parsePos(process.env.AI_EMERGENCY_DAILY_SPEND_USD, 25, 0.01, 100_000).toFixed(4)
    ),
    emergencyMonthlySpendUsd: Number(
      parsePos(process.env.AI_EMERGENCY_MONTHLY_SPEND_USD, 250, 0.01, 1_000_000).toFixed(4)
    ),
  };
}

export function runWithUsageContext<T>(ctx: RequestAccessContext, fn: () => T): T {
  return usageContextStorage.run(ctx, fn);
}

export function getActiveUsageContext(): RequestAccessContext {
  return (
    usageContextStorage.getStore() || {
      actorKey: "system",
    }
  );
}

function rolloverEmergencySpend(now = Date.now()): EmergencySpendBucket {
  const dayKey = getUtcDayKey(now);
  const monthKey = getUtcMonthKey(now);
  if (emergencySpend.dayKey !== dayKey) {
    emergencySpend.dayKey = dayKey;
    emergencySpend.dailySpendUsd = 0;
  }
  if (emergencySpend.monthKey !== monthKey) {
    emergencySpend.monthKey = monthKey;
    emergencySpend.monthlySpendUsd = 0;
  }
  return emergencySpend;
}

export function estimateActionCostUsd(
  action: CreditActionType,
  estimatedTokens = 0,
  provider?: string
): number {
  const baseByAction: Record<CreditActionType, number> = {
    video_analysis: 0.015,
    podcast_generation: 0.012,
    podcast_analysis: 0.008,
    gaming_analysis: 0.008,
    facecam_scene_analysis: 0.006,
    hook_detection: 0.004,
    on_screen_text: 0.002,
    audio_transcription: 0.005,
    image_generation: 0.03,
    caption_generation: 0.004,
    editing_decisions: 0.004,
    tts: 0.006,
    text_generation: 0.002,
    ai_probe: 0.0005,
  };
  if (provider === "openrouter_free") return 0;
  const per1kTokens =
    provider === "openai"
      ? 0.0025
      : provider === "openrouter"
      ? 0.0005
      : provider === "groq"
      ? 0.0006
      : 0.0008;
  const tokCost = Math.max(0, estimatedTokens) > 0 ? (estimatedTokens / 1000) * per1kTokens : 0;
  return Number(Math.max(baseByAction[action] || 0.002, tokCost).toFixed(6));
}

export function enforceAiCreditAndSpendGuard(
  action: CreditActionType,
  estimatedTokens = 0,
  _ctxOverride?: RequestAccessContext,
  now = Date.now(),
  opts?: { isVerifiedFree?: boolean }
): {
  allowed: true;
  estimatedCostUsd: number;
} {
  if (opts?.isVerifiedFree) {
    return { allowed: true, estimatedCostUsd: 0 };
  }
  const cfg = getSpendCapConfig();
  const spend = rolloverEmergencySpend(now);
  const estUsd = estimateActionCostUsd(action, estimatedTokens);

  if (
    spend.dailySpendUsd + estUsd > cfg.emergencyDailySpendUsd ||
    spend.monthlySpendUsd + estUsd > cfg.emergencyMonthlySpendUsd
  ) {
    throw new EmergencySpendCapError({
      message: `Emergency AI spending cap reached ($${spend.dailySpendUsd.toFixed(2)} / $${cfg.emergencyDailySpendUsd.toFixed(2)} daily). Try Free-Only Mode, Offline Mode, or wait for the daily UTC reset.`,
      dailySpendUsd: Number(spend.dailySpendUsd.toFixed(4)),
      dailyCapUsd: cfg.emergencyDailySpendUsd,
      monthlySpendUsd: Number(spend.monthlySpendUsd.toFixed(4)),
      monthlyCapUsd: cfg.emergencyMonthlySpendUsd,
    });
  }

  return {
    allowed: true,
    estimatedCostUsd: estUsd,
  };
}

export function recordAiUsageOutcome(opts: {
  action: CreditActionType;
  estimatedTokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  actualCostUsd?: number;
  isFree?: boolean;
  durationMs?: number;
  ok?: boolean;
  fallbackUsed?: boolean;
  fallbackFrom?: string;
  error?: string;
  modelUsed?: string;
  providerUsed?: string;
  ctxOverride?: RequestAccessContext;
  now?: number;
}): void {
  const now = opts.now ?? Date.now();
  const hasActualCost = typeof opts.actualCostUsd === "number" && Number.isFinite(opts.actualCostUsd) && opts.actualCostUsd >= 0;
  // Never label a paid request as free! Only free when explicitly verified free AND cost === 0.
  const isFree = Boolean(opts.isFree === true && (!hasActualCost || opts.actualCostUsd === 0));
  const estUsd = hasActualCost
    ? Number(opts.actualCostUsd!.toFixed(6))
    : isFree
    ? 0
    : estimateActionCostUsd(
        opts.action,
        opts.estimatedTokens || ((opts.inputTokens || 0) + (opts.outputTokens || 0)),
        opts.providerUsed
      );

  if (opts.ok !== false && estUsd > 0) {
    const spend = rolloverEmergencySpend(now);
    spend.dailySpendUsd = Number((spend.dailySpendUsd + estUsd).toFixed(6));
    spend.monthlySpendUsd = Number((spend.monthlySpendUsd + estUsd).toFixed(6));
    scheduleUsagePersist();
  }

  if (opts.modelUsed || opts.providerUsed || opts.error) {
    recentRequestLog.unshift({
      id: `req_${requestSeq++}`,
      timestamp: new Date(now).toISOString(),
      provider: opts.providerUsed || "unknown",
      model: opts.modelUsed || "unknown",
      task: opts.action,
      inputTokens: Math.max(0, Math.round(opts.inputTokens ?? opts.estimatedTokens ?? 0)),
      outputTokens: Math.max(0, Math.round(opts.outputTokens ?? 0)),
      estimatedCostUsd: opts.ok === false ? 0 : estUsd,
      isFree,
      durationMs: Math.max(0, Math.round(opts.durationMs ?? 0)),
      ok: opts.ok !== false,
      fallbackUsed: Boolean(opts.fallbackUsed),
      fallbackFrom: opts.fallbackFrom,
      error: opts.error ? opts.error.slice(0, 180) : undefined,
    });
    if (recentRequestLog.length > MAX_REQUEST_LOG_ENTRIES) {
      recentRequestLog = recentRequestLog.slice(0, MAX_REQUEST_LOG_ENTRIES);
    }
  }
}

export function getRecentAiRequestLog(limit = 40): AiRequestLogEntry[] {
  return recentRequestLog.slice(0, Math.max(1, Math.min(MAX_REQUEST_LOG_ENTRIES, limit)));
}

export function getEmergencySpendSummary(now = Date.now()) {
  const cfg = getSpendCapConfig();
  const spend = rolloverEmergencySpend(now);
  return {
    dailySpendUsd: Number(spend.dailySpendUsd.toFixed(4)),
    dailyCapUsd: cfg.emergencyDailySpendUsd,
    monthlySpendUsd: Number(spend.monthlySpendUsd.toFixed(4)),
    monthlyCapUsd: cfg.emergencyMonthlySpendUsd,
    capReached:
      spend.dailySpendUsd >= cfg.emergencyDailySpendUsd ||
      spend.monthlySpendUsd >= cfg.emergencyMonthlySpendUsd,
  };
}

export function scheduleUsagePersist(): void {
  if (!usageLedgerPath) return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    flushUsagePolicySync();
  }, 500);
}

export function flushUsagePolicySync(): void {
  if (!usageLedgerPath) return;
  try {
    const payload: UsagePolicyStoreFile = {
      version: 2,
      savedAt: new Date().toISOString(),
      emergencySpend,
    };
    fs.mkdirSync(path.dirname(usageLedgerPath), { recursive: true });
    fs.writeFileSync(usageLedgerPath, JSON.stringify(payload, null, 2), "utf8");
  } catch (err) {
    console.warn("[usagePolicy] Failed persisting usage ledger:", err instanceof Error ? err.message : String(err));
  }
}

export function initUsagePolicyStore(workRoot: string): void {
  usageLedgerPath = path.join(workRoot, "usage_ledger.json");

  try {
    if (fs.existsSync(usageLedgerPath)) {
      const parsed = JSON.parse(fs.readFileSync(usageLedgerPath, "utf8")) as Partial<UsagePolicyStoreFile>;
      const now = Date.now();
      if (parsed.emergencySpend && typeof parsed.emergencySpend === "object") {
        emergencySpend = { ...parsed.emergencySpend };
        rolloverEmergencySpend(now);
      }
    }
  } catch (err) {
    console.warn("[usagePolicy] Failed loading usage ledger:", err instanceof Error ? err.message : String(err));
  }
}

export function _resetUsagePolicyForTests(): void {
  usageLedgerPath = null;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  const now = Date.now();
  emergencySpend = {
    dayKey: getUtcDayKey(now),
    monthKey: getUtcMonthKey(now),
    dailySpendUsd: 0,
    monthlySpendUsd: 0,
  };
  recentRequestLog = [];
  requestSeq = 1;
}
