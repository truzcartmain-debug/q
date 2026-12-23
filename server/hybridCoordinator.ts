import fs from "fs";
import path from "path";
import { runAiHuntDiscovery } from "./aiHuntDiscovery.ts";
import { getPriorityOrderForRouter, getTaskRankings } from "./aiHuntEvolution.ts";
import {
  getAiHuntSettings,
  getAiHuntStore,
  getPerformanceMemory,
  isAiHuntStoreHealthy,
} from "./aiHuntMemory.ts";
import { recommendModelForTask } from "./aiHuntOrchestrator.ts";
import { ALL_AI_HUNT_TASKS, type AiHuntTaskType, type AiHuntVideoCategory } from "./aiHuntTypes.ts";
import {
  checkQuotaPreFlight,
  getModelQuotaSnapshot,
  type QuotaProvider,
} from "./aiQuota.ts";
import {
  estimateActionCostUsd,
  getEmergencySpendSummary,
  type CreditActionType,
} from "./usagePolicy.ts";

export type LimitSource = "verified" | "observed" | "estimated";

export interface HybridCandidateEvaluation {
  modelId: string;
  provider: string;
  canonicalKey: string;
  eligible: boolean;
  blockedReason: string | null;
  limitSource: LimitSource;
  estimatedCostUsd: number | null;
  qualityEstimate: number | null;
  rpmUsed: number;
  rpmLimit: number | null;
  remainingRequests: number | null;
  cooldownRemainingSec: number;
}

export interface HybridSelectionPlan {
  task: string;
  mode: "hybrid";
  usedCachedIntelligence: boolean;
  discoveryStale: boolean;
  backgroundRefreshTriggered: boolean;
  budgetOk: boolean;
  budgetNote: string;
  aiHuntPolicy: string;
  candidates: HybridCandidateEvaluation[];
  orderedModelIds: string[];
  rejectedReasons: Array<{ modelId: string; reason: string }>;
  rationale: string;
}

export interface TaskCheckpointRecord {
  key: string;
  task: string;
  step: string;
  data: Record<string, unknown>;
  updatedAt: string;
  expiresAt: string;
}

const DEFAULT_STALE_REGISTRY_MS = 6 * 60 * 60 * 1000;
const DEFAULT_CHECKPOINT_TTL_MS = 24 * 60 * 60 * 1000;

let checkpointFilePath: string | null = null;
const checkpoints = new Map<string, TaskCheckpointRecord>();
let backgroundRefreshInFlight = false;
let lastBackgroundRefreshAt: string | null = null;

function toQuotaProvider(p: string): QuotaProvider | null {
  if (p === "gemini" || p === "openai" || p === "groq" || p === "openrouter") {
    return p;
  }
  return null;
}

function toHuntTask(task: string): AiHuntTaskType | null {
  return (ALL_AI_HUNT_TASKS as string[]).includes(task) ? (task as AiHuntTaskType) : null;
}

function toCreditAction(task: string): CreditActionType {
  const known: CreditActionType[] = [
    "video_analysis",
    "audio_transcription",
    "caption_generation",
    "editing_decisions",
    "text_generation",
    "hook_detection",
    "on_screen_text",
    "gaming_analysis",
    "podcast_analysis",
    "facecam_scene_analysis",
    "tts",
  ];
  return (known as string[]).includes(task) ? (task as CreditActionType) : "text_generation";
}

function deriveLimitSourceFromSnapshot(snap: ReturnType<typeof getModelQuotaSnapshot>): LimitSource {
  if (snap.limitSource) return snap.limitSource;
  if (snap.remainingRequestsHeader !== null || snap.remainingTokensHeader !== null) {
    return "verified";
  }
  if (snap.lastSuccessAt || snap.lastFailureAt || snap.cooldownRemainingSec > 0) {
    return "observed";
  }
  return "estimated";
}

export function isRegistryIntelligenceStale(maxAgeMs = DEFAULT_STALE_REGISTRY_MS, now = Date.now()): boolean {
  const store = getAiHuntStore();
  const count = Object.keys(store.registry || {}).length;
  if (count === 0) return true;
  if (!store.lastSuccessfulDiscoveryAt) return true;
  const lastMs = Date.parse(store.lastSuccessfulDiscoveryAt);
  if (!Number.isFinite(lastMs)) return true;
  return now - lastMs > maxAgeMs;
}

function maybeScheduleStaleBackgroundRefresh(allowBackgroundRefresh: boolean): boolean {
  if (!allowBackgroundRefresh || backgroundRefreshInFlight) return false;
  if (process.env.AI_HUNT_DISABLE_BACKGROUND_REFRESH === "1") return false;
  if (!isRegistryIntelligenceStale()) return false;

  backgroundRefreshInFlight = true;
  lastBackgroundRefreshAt = new Date().toISOString();
  void runAiHuntDiscovery({ timeoutMs: 8000 })
    .catch(() => {
      // Non-fatal: Hybrid continues seamlessly with cached registry intelligence.
    })
    .finally(() => {
      backgroundRefreshInFlight = false;
    });
  return true;
}

/**
 * Executes the invisible Hybrid AI <-> AI Hunt coordination workflow:
 * 1. Check current spend budget & provider limits.
 * 2. Consult AI Hunt's cached persistent intelligence (never scans all models per request).
 * 3. Receive candidate models with capabilities, benchmarks, and estimated costs.
 * 4. Re-check each candidate's current RPM/TPM/daily limits, cooldowns, and budget cap.
 * 5. Return final ordered eligible model IDs (Hybrid retains final execution authority).
 */
export async function coordinateHybridSelection(opts: {
  task: string;
  videoCategory?: AiHuntVideoCategory;
  userId?: string | null;
  estimatedTokens?: number;
  maxCostPerTaskUsd?: number | null;
  allowBackgroundRefresh?: boolean;
  now?: number;
  budgetOverride?: { dailyRemainingUsd: number; monthlyRemainingUsd: number };
}): Promise<HybridSelectionPlan> {
  const now = opts.now ?? Date.now();
  const estimatedTokens = Math.max(0, opts.estimatedTokens ?? 0);
  const settings = getAiHuntSettings();
  const huntTask = toHuntTask(opts.task);
  const spend = getEmergencySpendSummary(now);
  const dailyRemaining =
    opts.budgetOverride?.dailyRemainingUsd ?? Math.max(0, spend.dailyCapUsd - spend.dailySpendUsd);
  const monthlyRemaining =
    opts.budgetOverride?.monthlyRemainingUsd ?? Math.max(0, spend.monthlyCapUsd - spend.monthlySpendUsd);
  const baseActionCost = estimateActionCostUsd(toCreditAction(opts.task), estimatedTokens);
  const budgetOk = dailyRemaining > 0 && monthlyRemaining > 0;
  const budgetNote = budgetOk
    ? `Daily remaining $${dailyRemaining.toFixed(4)} / Monthly remaining $${monthlyRemaining.toFixed(4)}`
    : "Emergency spending cap exhausted — only verified $0/free candidates may run.";

  const stale = isRegistryIntelligenceStale(DEFAULT_STALE_REGISTRY_MS, now);
  const backgroundRefreshTriggered = maybeScheduleStaleBackgroundRefresh(
    opts.allowBackgroundRefresh === true
  );

  // Use AI Hunt's cached persistent rankings + orchestrator (zero live LLM reasoning per request)
  let huntPolicy = settings.selectionPolicy || "resilient_auto";
  if (!budgetOk) {
    huntPolicy = "free_only";
  }

  const candidateRecords: Array<{
    modelId: string;
    provider: string;
    canonicalKey: string;
    estimatedCostUsd: number | null;
    qualityEstimate: number | null;
    isFree: boolean;
  }> = [];
  const seenModelIds = new Set<string>();
  let rationale = "Hybrid AI used cached AI Hunt intelligence and live provider limit checks.";

  if (huntTask && !settings.paused) {
    try {
      const rec = await recommendModelForTask({
        task: huntTask,
        videoCategory: opts.videoCategory || "mixed",
        policy: huntPolicy,
        userId: opts.userId ?? null,
        maxCostPerTaskUsd: opts.maxCostPerTaskUsd,
        useLiveReasoning: false,
        requireAccessible: false,
      });
      rationale = rec.decision.rationale || rationale;
      const orderedModels = [rec.selectedModel, ...rec.fallbackModels].filter(
        (m): m is NonNullable<typeof m> => Boolean(m)
      );
      for (const m of orderedModels) {
        if (seenModelIds.has(m.modelId)) continue;
        seenModelIds.add(m.modelId);
        const mem = getPerformanceMemory(huntTask, m.canonicalKey);
        candidateRecords.push({
          modelId: m.modelId,
          provider: m.provider,
          canonicalKey: m.canonicalKey,
          estimatedCostUsd: mem?.avgCostUsd ?? (m.pricing.isFree ? 0 : baseActionCost),
          qualityEstimate: mem?.avgQuality ?? null,
          isFree: m.pricing.isFree === true,
        });
      }
    } catch {
      // Fall through to cached rankings safely.
    }

    try {
      const ranked = getTaskRankings(huntTask, {
        policy: huntPolicy,
        limit: 12,
        includeInaccessible: false,
      });
      for (const r of ranked) {
        if (seenModelIds.has(r.modelId)) continue;
        seenModelIds.add(r.modelId);
        candidateRecords.push({
          modelId: r.modelId,
          provider: r.provider,
          canonicalKey: r.modelKey,
          estimatedCostUsd: r.costUsd ?? (r.isFree ? 0 : baseActionCost),
          qualityEstimate: r.qualityScore ?? null,
          isFree: r.isFree === true,
        });
      }
    } catch {
      // Keep any candidates already collected.
    }
  }

  // Final authority step: Hybrid re-checks current provider limits, cooldowns, and budget cap
  // RIGHT before dispatching — AI Hunt never bypasses live guardrails.
  const evaluations: HybridCandidateEvaluation[] = [];
  const orderedModelIds: string[] = [];
  const rejectedReasons: Array<{ modelId: string; reason: string }> = [];

  for (const cand of candidateRecords) {
    const qp = toQuotaProvider(cand.provider);
    let blockedReason: string | null = null;
    let limitSource: LimitSource = "estimated";
    let rpmUsed = 0;
    let rpmLimit: number | null = null;
    let remainingRequests: number | null = null;
    let cooldownRemainingSec = 0;

    if (qp) {
      const snap = getModelQuotaSnapshot(qp, cand.modelId, now);
      limitSource = deriveLimitSourceFromSnapshot(snap);
      rpmUsed = snap.rpmUsed;
      rpmLimit = snap.rpmLimit;
      // Never invent remaining quota counts — use provider header value when actually reported.
      remainingRequests = snap.remainingRequestsHeader;
      cooldownRemainingSec = snap.cooldownRemainingSec;

      const preflight = checkQuotaPreFlight(qp, cand.modelId, estimatedTokens, now);
      if (!preflight.allowed) {
        blockedReason = preflight.reason || "Blocked by current provider limit/cooldown.";
      }
    }

    const estCost = cand.estimatedCostUsd ?? (cand.isFree ? 0 : baseActionCost);
    if (!blockedReason && !cand.isFree) {
      if (!budgetOk) {
        blockedReason = "Blocked by emergency spending cap (only verified free models allowed).";
      } else if (estCost > dailyRemaining || estCost > monthlyRemaining) {
        blockedReason = `Estimated cost ($${estCost.toFixed(4)}) exceeds remaining spend cap ($${Math.min(dailyRemaining, monthlyRemaining).toFixed(4)}).`;
      } else if (
        typeof opts.maxCostPerTaskUsd === "number" &&
        opts.maxCostPerTaskUsd >= 0 &&
        estCost > opts.maxCostPerTaskUsd
      ) {
        blockedReason = `Estimated cost ($${estCost.toFixed(4)}) exceeds per-task cap ($${opts.maxCostPerTaskUsd.toFixed(4)}).`;
      }
    }

    const eligible = blockedReason === null;
    evaluations.push({
      modelId: cand.modelId,
      provider: cand.provider,
      canonicalKey: cand.canonicalKey,
      eligible,
      blockedReason,
      limitSource,
      estimatedCostUsd: estCost,
      qualityEstimate: cand.qualityEstimate,
      rpmUsed,
      rpmLimit,
      remainingRequests,
      cooldownRemainingSec,
    });

    if (eligible) {
      orderedModelIds.push(cand.modelId);
    } else if (blockedReason) {
      rejectedReasons.push({ modelId: cand.modelId, reason: blockedReason });
    }
  }

  return {
    task: opts.task,
    mode: "hybrid",
    usedCachedIntelligence: true,
    discoveryStale: stale,
    backgroundRefreshTriggered,
    budgetOk,
    budgetNote,
    aiHuntPolicy: huntPolicy,
    candidates: evaluations,
    orderedModelIds,
    rejectedReasons,
    rationale,
  };
}

/**
 * Synchronous priority hook used inside aiRouter.ts so Hybrid automatically
 * inherits AI Hunt's cached intelligence without blocking on external discovery.
 */
export function getHybridPriorityOrderFromAiHunt(task: string, mode: string): string[] {
  if (mode === "offline") return [];
  const effectiveMode = mode === "hybrid" || mode === "resilient" ? "hybrid" : mode;
  return getPriorityOrderForRouter(task, effectiveMode);
}

// --- Persistent Task Checkpoint Store (resume multi-step AI workflows cleanly) ---

export function initHybridCheckpointStore(workRoot: string): void {
  checkpointFilePath = path.join(workRoot, "hybrid_checkpoints.json");
  checkpoints.clear();
  try {
    if (!fs.existsSync(checkpointFilePath)) return;
    const raw = JSON.parse(fs.readFileSync(checkpointFilePath, "utf8")) as {
      checkpoints?: TaskCheckpointRecord[];
    };
    const now = Date.now();
    for (const rec of raw.checkpoints || []) {
      if (rec && rec.key && Date.parse(rec.expiresAt) > now) {
        checkpoints.set(rec.key, rec);
      }
    }
  } catch {
    // Non-fatal: start with clean checkpoint map
  }
}

function flushCheckpointsSync(): void {
  if (!checkpointFilePath) return;
  try {
    fs.mkdirSync(path.dirname(checkpointFilePath), { recursive: true });
    const now = Date.now();
    const valid = Array.from(checkpoints.values()).filter((c) => Date.parse(c.expiresAt) > now);
    fs.writeFileSync(
      checkpointFilePath,
      JSON.stringify({ version: 1, savedAt: new Date(now).toISOString(), checkpoints: valid.slice(-100) }, null, 2),
      "utf8"
    );
  } catch {
    // Non-fatal
  }
}

export function saveTaskCheckpoint(
  key: string,
  task: string,
  step: string,
  data: Record<string, unknown>,
  ttlMs = DEFAULT_CHECKPOINT_TTL_MS
): TaskCheckpointRecord {
  const now = Date.now();
  const rec: TaskCheckpointRecord = {
    key,
    task,
    step,
    data,
    updatedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlMs).toISOString(),
  };
  checkpoints.set(key, rec);
  flushCheckpointsSync();
  return rec;
}

export function getTaskCheckpoint(key: string, now = Date.now()): TaskCheckpointRecord | null {
  const rec = checkpoints.get(key);
  if (!rec) return null;
  if (Date.parse(rec.expiresAt) <= now) {
    checkpoints.delete(key);
    flushCheckpointsSync();
    return null;
  }
  return rec;
}

export function clearTaskCheckpoint(key: string): void {
  if (checkpoints.delete(key)) {
    flushCheckpointsSync();
  }
}

export function _resetCheckpointsForTests(workRoot?: string): void {
  checkpoints.clear();
  checkpointFilePath = workRoot ? path.join(workRoot, "hybrid_checkpoints.json") : null;
  backgroundRefreshInFlight = false;
  lastBackgroundRefreshAt = null;
}

export function getHybridIntelligenceStatus() {
  const store = getAiHuntStore();
  const settings = getAiHuntSettings();
  const spend = getEmergencySpendSummary();
  const registryCount = Object.keys(store.registry || {}).length;
  const benchmarkCount = (store.benchmarkRuns || []).length;
  const decisionCount = (store.decisionMemory || []).length;

  return {
    primaryModes: ["hybrid", "offline"] as const,
    aiHuntRole: "invisible_central_intelligence",
    aiHuntPaused: Boolean(settings.paused),
    internalPolicy: settings.selectionPolicy,
    registryHealth: isAiHuntStoreHealthy(),
    registryModelsCount: registryCount,
    benchmarkRunsCount: benchmarkCount,
    decisionRecordsCount: decisionCount,
    lastSuccessfulDiscoveryAt: store.lastSuccessfulDiscoveryAt,
    lastSuccessfulVerificationAt: store.lastSuccessfulVerificationAt,
    registryStale: isRegistryIntelligenceStale(),
    backgroundRefreshInFlight,
    lastBackgroundRefreshAt,
    budget: spend,
    activeCheckpointsCount: checkpoints.size,
  };
}
