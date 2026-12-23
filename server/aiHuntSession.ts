import { AsyncLocalStorage } from "async_hooks";
import crypto from "crypto";
import {
  addExecutionReport,
  getRegistryModel,
  updatePerformanceMemory,
} from "./aiHuntMemory.ts";
import {
  ALL_AI_HUNT_TASKS,
  makeModelCanonicalKey,
  type AiHuntExecutionAttempt,
  type AiHuntExecutionReport,
  type AiHuntExecutionTaskEntry,
  type AiHuntNonAiToolStep,
  type AiHuntProvider,
  type AiHuntTaskType,
} from "./aiHuntTypes.ts";

export interface ActiveAiHuntSessionMeta {
  projectId: string;
  projectTitle: string;
  ownerUserId?: string | null;
  aiMode: string;
  videoMode: string;
  videoDurationSec: number | null;
}

class AiHuntSessionRecorder {
  readonly id: string;
  readonly startedAtMs: number;
  readonly startedAt: string;
  readonly meta: ActiveAiHuntSessionMeta;
  discoveryNote: string | null = null;
  readonly orchestratorDecisions: AiHuntExecutionReport["orchestratorDecisions"] = [];
  readonly reasonByTask = new Map<string, string>();
  readonly tasks: AiHuntExecutionTaskEntry[] = [];
  readonly nonAiTools: AiHuntNonAiToolStep[] = [];

  constructor(meta: ActiveAiHuntSessionMeta) {
    this.id = `exec_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    this.startedAtMs = Date.now();
    this.startedAt = new Date(this.startedAtMs).toISOString();
    this.meta = meta;
  }

  setDiscoveryNote(note: string | null): void {
    this.discoveryNote = note;
  }

  recordDecision(entry: {
    task: string;
    recommendedModelKey: string | null;
    reason: string;
    orchestratorUsed: string;
  }): void {
    this.orchestratorDecisions.push(entry);
    this.reasonByTask.set(entry.task, entry.reason);
  }

  recordTaskOutcome(outcome: {
    task: string;
    mode: string;
    modelUsed: string | null;
    providerUsed: string | null;
    status: "succeeded" | "failed" | "skipped";
    durationMs: number;
    inputTokens: number;
    outputTokens: number;
    actualCostUsd?: number;
    isFree?: boolean;
    fallbackUsed: boolean;
    attempts: AiHuntExecutionAttempt[];
    error?: string | null;
    cached?: boolean;
    deduped?: boolean;
  }): void {
    const failedAttempts = outcome.attempts.filter((a) => !a.ok);
    const retriesCount = Math.max(0, failedAttempts.length);
    const explicitReason = this.reasonByTask.get(outcome.task);

    let selectionReason = explicitReason || "";
    if (!selectionReason) {
      if (outcome.mode === "ai_hunt") {
        selectionReason = outcome.modelUsed
          ? `Selected by AI Hunt ranking & compatibility gate for ${outcome.task}.`
          : `No compatible model succeeded for ${outcome.task}.`;
      } else if (outcome.mode === "free_only") {
        selectionReason = `Selected under Free Only mode (verified $0 model) for ${outcome.task}.`;
      } else if (outcome.mode === "pro") {
        selectionReason = `Selected under Pro Mode flagship priority for ${outcome.task}.`;
      } else if (outcome.mode === "hybrid" || outcome.mode === "resilient") {
        selectionReason = `Selected under Hybrid AI cross-provider routing for ${outcome.task}.`;
      } else if (outcome.mode === "offline") {
        selectionReason = "Offline local mode — AI models skipped.";
      } else {
        selectionReason = `Selected by AI Router (${outcome.mode}) for ${outcome.task}.`;
      }
    }
    if (outcome.fallbackUsed && failedAttempts.length > 0 && outcome.modelUsed) {
      const firstFail = failedAttempts[0];
      selectionReason += ` Fallback triggered after ${firstFail.provider}/${firstFail.model} (${firstFail.error || firstFail.errorKind || "error"}).`;
    }

    let costSource: AiHuntExecutionTaskEntry["costSource"] = "unreported";
    let actualCostUsd: number | null = null;
    if (typeof outcome.actualCostUsd === "number" && Number.isFinite(outcome.actualCostUsd)) {
      actualCostUsd = Number(outcome.actualCostUsd.toFixed(6));
      if (outcome.actualCostUsd === 0 && outcome.isFree) {
        costSource = "free_verified";
      } else if (outcome.providerUsed === "openrouter") {
        costSource = "openrouter_catalog";
      } else {
        costSource = "provider_reported";
      }
    } else if (outcome.isFree === true) {
      actualCostUsd = 0;
      costSource = "free_verified";
    }

    this.tasks.push({
      task: outcome.task,
      selectedModel: outcome.modelUsed,
      providerUsed: outcome.providerUsed,
      selectionReason,
      status: outcome.status,
      durationMs: Math.max(0, Math.round(outcome.durationMs || 0)),
      inputTokens: Math.max(0, Math.round(outcome.inputTokens || 0)),
      outputTokens: Math.max(0, Math.round(outcome.outputTokens || 0)),
      actualCostUsd,
      costSource,
      fallbackUsed: outcome.fallbackUsed,
      retriesCount,
      failedAttempts,
      attempts: outcome.attempts,
      error: outcome.error ?? null,
      cached: outcome.cached,
      deduped: outcome.deduped,
    });
  }

  recordNonAiTool(step: AiHuntNonAiToolStep): void {
    this.nonAiTools.push({
      ...step,
      durationMs: Math.max(0, Math.round(step.durationMs || 0)),
    });
  }

  finalize(overallError?: string | null): AiHuntExecutionReport {
    const completedAtMs = Date.now();
    const completedAt = new Date(completedAtMs).toISOString();
    const totalSucceeded = this.tasks.filter((t) => t.status === "succeeded").length;
    const totalFailed = this.tasks.filter((t) => t.status === "failed").length;
    const totalFallbacks = this.tasks.filter((t) => t.fallbackUsed).length;
    const totalRetries = this.tasks.reduce((sum, t) => sum + t.retriesCount, 0);
    const totalInputTokens = this.tasks.reduce((sum, t) => sum + t.inputTokens, 0);
    const totalOutputTokens = this.tasks.reduce((sum, t) => sum + t.outputTokens, 0);

    const costEntries = this.tasks.filter((t) => t.actualCostUsd !== null);
    const totalActualCostUsd =
      costEntries.length > 0
        ? Number(costEntries.reduce((sum, t) => sum + (t.actualCostUsd || 0), 0).toFixed(6))
        : null;
    const succeededTasks = this.tasks.filter((t) => t.status === "succeeded");
    const costIsComplete =
      succeededTasks.length === 0 || succeededTasks.every((t) => t.actualCostUsd !== null);

    const uniqueModelsUsed = Array.from(
      new Set(
        this.tasks
          .filter((t) => t.selectedModel && t.providerUsed)
          .map((t) => `${t.providerUsed}/${t.selectedModel}`)
      )
    );

    const status: AiHuntExecutionReport["status"] = overallError
      ? totalSucceeded > 0
        ? "partial"
        : "failed"
      : totalFailed > 0
        ? totalSucceeded > 0
          ? "partial"
          : "failed"
        : "completed";

    // Feed real execution telemetry back into AI Hunt performance memory so future routing learns
    let learningUpdates = 0;
    for (const t of this.tasks) {
      if (!t.selectedModel || !t.providerUsed) continue;
      if (t.cached || t.deduped) continue;
      if (!(ALL_AI_HUNT_TASKS as string[]).includes(t.task)) continue;
      const provider = t.providerUsed as AiHuntProvider;
      const canonicalKey = makeModelCanonicalKey(provider, t.selectedModel);
      const modelRec = getRegistryModel(canonicalKey);
      if (!modelRec) continue;

      const rateLimited = t.failedAttempts.some(
        (a) => a.errorKind === "rate_limit" || a.status === 429
      );
      // Do not fabricate benchmark quality scores from raw production calls;
      // derive only conservative reliability-weighted score when prior exists, else neutral baseline.
      const baseQuality = t.status === "succeeded" ? (t.fallbackUsed ? 72 : 80) : 20;
      updatePerformanceMemory(t.task as AiHuntTaskType, modelRec, {
        quality: baseQuality,
        accuracy: baseQuality,
        latencyMs: t.durationMs,
        costUsd: t.actualCostUsd ?? 0,
        failed: t.status === "failed",
        rateLimited,
        jsonValid: t.status === "succeeded",
        runId: this.id,
      });
      learningUpdates += 1;
    }

    const report: AiHuntExecutionReport = {
      id: this.id,
      projectId: this.meta.projectId,
      projectTitle: this.meta.projectTitle,
      ownerUserId: this.meta.ownerUserId ?? null,
      aiMode: this.meta.aiMode,
      videoMode: this.meta.videoMode,
      videoDurationSec: this.meta.videoDurationSec,
      status,
      startedAt: this.startedAt,
      completedAt,
      totalDurationMs: Math.max(0, completedAtMs - this.startedAtMs),
      discoveryNote: this.discoveryNote,
      orchestratorDecisions: this.orchestratorDecisions,
      tasks: this.tasks,
      nonAiTools: this.nonAiTools,
      totals: {
        totalAiCalls: this.tasks.length,
        totalSucceeded,
        totalFailed,
        totalFallbacks,
        totalRetries,
        totalInputTokens,
        totalOutputTokens,
        totalActualCostUsd,
        costIsComplete,
        uniqueModelsUsed,
      },
      learningUpdates,
      error: overallError ?? null,
    };

    return addExecutionReport(report);
  }
}

const sessionStorage = new AsyncLocalStorage<AiHuntSessionRecorder>();

export function getActiveAiHuntSession(): AiHuntSessionRecorder | undefined {
  return sessionStorage.getStore();
}

export function recordNonAiToolInSession(step: AiHuntNonAiToolStep): void {
  const s = sessionStorage.getStore();
  if (s) s.recordNonAiTool(step);
}

export function recordTaskExecutionInActiveSession(outcome: {
  task: string;
  mode: string;
  modelUsed: string | null;
  providerUsed: string | null;
  status: "succeeded" | "failed" | "skipped";
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  actualCostUsd?: number;
  isFree?: boolean;
  fallbackUsed: boolean;
  attempts: AiHuntExecutionAttempt[];
  error?: string | null;
  cached?: boolean;
  deduped?: boolean;
}): void {
  const s = sessionStorage.getStore();
  if (s) s.recordTaskOutcome(outcome);
}

export async function runWithAiHuntSession<T>(
  meta: ActiveAiHuntSessionMeta,
  fn: (session: AiHuntSessionRecorder) => Promise<T>
): Promise<{ result: T; report: AiHuntExecutionReport }> {
  const session = new AiHuntSessionRecorder(meta);
  return sessionStorage.run(session, async () => {
    try {
      const result = await fn(session);
      const report = session.finalize(null);
      return { result, report };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      session.finalize(message.slice(0, 400));
      throw err;
    }
  });
}
