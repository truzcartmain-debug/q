import {
  addEvolutionEvent,
  getAiHuntSettings,
  getAiHuntStore,
  getAllRegistryModels,
  getPerformanceMemory,
  getRegistryModel,
  getTaskAssignment,
  getUserManualOverride,
  setTaskAssignment,
  setUserManualOverride,
  upsertRegistryModel,
} from "./aiHuntMemory.ts";
import {
  checkModelCompatibilityForTask,
  estimateModelTaskCostUsd,
  scoreCandidateForPolicy,
} from "./aiHuntOrchestrator.ts";
import {
  ALL_AI_HUNT_TASKS,
  DASHBOARD_RANKING_TASKS,
  type AiHuntBenchmarkRun,
  type AiHuntEvolutionEvent,
  type AiHuntSelectionPolicy,
  type AiHuntTaskAssignment,
  type AiHuntTaskRankingEntry,
  type AiHuntTaskType,
} from "./aiHuntTypes.ts";

export function getTaskRankings(
  task: AiHuntTaskType,
  opts?: { policy?: AiHuntSelectionPolicy; limit?: number; includeInaccessible?: boolean; userId?: string | null }
): AiHuntTaskRankingEntry[] {
  const settings = getAiHuntSettings();
  const policy = opts?.policy || settings.selectionPolicy;
  const limit = Math.max(1, Math.min(50, opts?.limit ?? 15));
  const assignment = getTaskAssignment(task);
  const manualKey = getUserManualOverride(opts?.userId, task);

  const entries: AiHuntTaskRankingEntry[] = [];

  for (const model of getAllRegistryModels()) {
    const compat = checkModelCompatibilityForTask(model, task, {
      policy,
      requireAccessible: !opts?.includeInaccessible,
    });
    if (!compat.compatible) continue;

    const perf = getPerformanceMemory(task, model.canonicalKey);
    const scored = scoreCandidateForPolicy(model, task, policy);

    entries.push({
      modelKey: model.canonicalKey,
      provider: model.provider,
      modelId: model.modelId,
      displayName: model.displayName,
      rank: 0,
      compositeScore: scored.score,
      qualityScore: perf && perf.sampleCount > 0 ? Math.round(perf.avgQuality) : null,
      latencyMs: perf && perf.sampleCount > 0 ? perf.avgLatencyMs : null,
      costUsd: perf && perf.sampleCount > 0 ? perf.avgCostUsd : estimateModelTaskCostUsd(model),
      failureRate: perf && perf.sampleCount > 0 ? perf.failureRate : null,
      confidence: perf ? perf.confidence : 0,
      sampleCount: perf ? perf.sampleCount : 0,
      lifecycleStatus: model.lifecycleStatus,
      isChampion: assignment.championModelKey === model.canonicalKey,
      isManualOverride: manualKey === model.canonicalKey,
      isFree: model.pricing.isFree,
      supportsVision: model.capabilities.supportsVision,
      supportsVideoNative: model.capabilities.supportsVideoNative,
      supportsAudioInput: model.capabilities.supportsAudioInput,
      supportsJson: model.capabilities.supportsJson,
    });
  }

  entries.sort((a, b) => {
    if (a.isManualOverride !== b.isManualOverride) return a.isManualOverride ? -1 : 1;
    if (a.isChampion !== b.isChampion) return a.isChampion ? -1 : 1;
    if (a.sampleCount > 0 && b.sampleCount === 0) return -1;
    if (b.sampleCount > 0 && a.sampleCount === 0) return 1;
    return b.compositeScore - a.compositeScore;
  });

  return entries.slice(0, limit).map((e, idx) => ({ ...e, rank: idx + 1 }));
}

export function getAllDashboardRankings(policy?: AiHuntSelectionPolicy) {
  const result: Record<string, AiHuntTaskRankingEntry[]> = {};
  for (const task of DASHBOARD_RANKING_TASKS) {
    result[task] = getTaskRankings(task, { policy, limit: 6, includeInaccessible: true });
  }
  return result;
}

export function promoteModel(params: {
  task: AiHuntTaskType;
  modelKey: string;
  reason: string;
  actor: "system" | "user";
  benchmarkRunId?: string | null;
  qualityDelta?: number | null;
  canaryPercent?: number;
}): { ok: boolean; assignment?: AiHuntTaskAssignment; event?: AiHuntEvolutionEvent; error?: string } {
  const model = getRegistryModel(params.modelKey);
  if (!model) {
    return { ok: false, error: `Model ${params.modelKey} not found in registry.` };
  }
  if (model.lifecycleStatus === "deprecated") {
    return { ok: false, error: "Cannot promote a deprecated model." };
  }

  const assignment = getTaskAssignment(params.task);
  const prevChampion = assignment.championModelKey;
  const canary = Math.max(0, Math.min(100, params.canaryPercent ?? 100));

  assignment.previousChampionModelKey = prevChampion;
  assignment.championModelKey = model.canonicalKey;
  assignment.candidateModelKey = null;
  assignment.shadowModelKey = null;
  assignment.canaryPercent = canary;
  assignment.promotionStatus = canary < 100 ? "canary" : "promoted";
  assignment.lastRunId = params.benchmarkRunId ?? assignment.lastRunId;
  setTaskAssignment(assignment);

  model.lifecycleStatus = "approved";
  upsertRegistryModel(model);

  const event = addEvolutionEvent({
    task: params.task,
    eventType: canary < 100 ? "canary_updated" : "promoted",
    fromModelKey: prevChampion,
    toModelKey: model.canonicalKey,
    reason: params.reason,
    benchmarkRunId: params.benchmarkRunId ?? null,
    qualityDelta: params.qualityDelta ?? null,
    actor: params.actor,
    canaryPercent: canary,
  });

  return { ok: true, assignment, event };
}

export function rollbackTaskModel(params: {
  task: AiHuntTaskType;
  reason: string;
  actor: "system" | "user";
}): { ok: boolean; assignment?: AiHuntTaskAssignment; event?: AiHuntEvolutionEvent; error?: string } {
  const assignment = getTaskAssignment(params.task);
  if (!assignment.previousChampionModelKey) {
    return { ok: false, error: `No previous champion available to roll back to for ${params.task}.` };
  }
  const current = assignment.championModelKey;
  const restore = assignment.previousChampionModelKey;

  assignment.championModelKey = restore;
  assignment.previousChampionModelKey = current;
  assignment.shadowModelKey = null;
  assignment.canaryPercent = 100;
  assignment.promotionStatus = "rolled_back";
  setTaskAssignment(assignment);

  const event = addEvolutionEvent({
    task: params.task,
    eventType: "rolled_back",
    fromModelKey: current,
    toModelKey: restore,
    reason: params.reason,
    benchmarkRunId: assignment.lastRunId,
    qualityDelta: null,
    actor: params.actor,
  });

  return { ok: true, assignment, event };
}

export function startShadowTest(task: AiHuntTaskType, candidateModelKey: string, reason: string) {
  const assignment = getTaskAssignment(task);
  assignment.shadowModelKey = candidateModelKey;
  assignment.candidateModelKey = candidateModelKey;
  assignment.promotionStatus = "shadow_testing";
  setTaskAssignment(assignment);

  return addEvolutionEvent({
    task,
    eventType: "shadow_started",
    fromModelKey: assignment.championModelKey,
    toModelKey: candidateModelKey,
    reason,
    benchmarkRunId: assignment.lastRunId,
    qualityDelta: null,
    actor: "system",
  });
}

export function applyManualOverride(
  userId: string | null | undefined,
  task: AiHuntTaskType,
  modelKey: string | null
): { ok: boolean; error?: string } {
  if (modelKey) {
    const model = getRegistryModel(modelKey);
    if (!model) {
      return { ok: false, error: `Model ${modelKey} not found in registry.` };
    }
    if (model.lifecycleStatus === "deprecated") {
      return { ok: false, error: "Cannot override with a deprecated model." };
    }
    setUserManualOverride(userId, task, modelKey);
    addEvolutionEvent({
      task,
      eventType: "manual_override_set",
      fromModelKey: getTaskAssignment(task).championModelKey,
      toModelKey: modelKey,
      reason: `User set manual override for ${task}.`,
      benchmarkRunId: null,
      qualityDelta: null,
      actor: "user",
    });
    return { ok: true };
  }

  const prev = getUserManualOverride(userId, task);
  setUserManualOverride(userId, task, null);
  addEvolutionEvent({
    task,
    eventType: "manual_override_cleared",
    fromModelKey: prev,
    toModelKey: getTaskAssignment(task).championModelKey,
    reason: `User cleared manual override for ${task}.`,
    benchmarkRunId: null,
    qualityDelta: null,
    actor: "user",
  });
  return { ok: true };
}

/**
 * Evaluate a completed benchmark run against configured promotion policy gates.
 * Only auto-promotes when settings.promotionMode allows AND all thresholds pass.
 */
export function evaluatePromotionFromRun(run: AiHuntBenchmarkRun): {
  action: "promoted" | "shadow_started" | "rejected" | "awaiting_manual_approval";
  reason: string;
} {
  const settings = getAiHuntSettings();
  const { summary } = run;

  if (run.status !== "completed") {
    return { action: "rejected", reason: `Run status is ${run.status}, not completed.` };
  }
  if (run.sampleCount < settings.minBenchmarkSamples) {
    return {
      action: "rejected",
      reason: `Insufficient samples (${run.sampleCount}/${settings.minBenchmarkSamples}).`,
    };
  }
  if (summary.candidateFailureRate > settings.maxAllowedFailureRate) {
    addEvolutionEvent({
      task: run.task,
      eventType: "rejected_candidate",
      fromModelKey: run.championModelKey,
      toModelKey: run.candidateModelKey,
      reason: `Failure rate ${(summary.candidateFailureRate * 100).toFixed(1)}% exceeded cap.`,
      benchmarkRunId: run.id,
      qualityDelta: summary.qualityDelta,
      actor: "system",
    });
    return { action: "rejected", reason: "Candidate failure rate exceeded threshold." };
  }

  const delta = summary.qualityDelta ?? (run.championModelKey ? 0 : summary.candidateAvgQuality - 60);

  if (summary.recommendation === "shadow_test") {
    startShadowTest(run.task, run.candidateModelKey, summary.reason);
    return { action: "shadow_started", reason: summary.reason };
  }

  if (summary.recommendation !== "promote") {
    addEvolutionEvent({
      task: run.task,
      eventType: "rejected_candidate",
      fromModelKey: run.championModelKey,
      toModelKey: run.candidateModelKey,
      reason: summary.reason,
      benchmarkRunId: run.id,
      qualityDelta: summary.qualityDelta,
      actor: "system",
    });
    return { action: "rejected", reason: summary.reason };
  }

  if (settings.promotionMode === "manual") {
    const a = getTaskAssignment(run.task);
    a.candidateModelKey = run.candidateModelKey;
    a.lastRunId = run.id;
    setTaskAssignment(a);
    return {
      action: "awaiting_manual_approval",
      reason: `Passed promotion checks (${summary.reason}). Awaiting manual approval.`,
    };
  }

  if (
    settings.promotionMode === "auto_substantial_only" &&
    delta < settings.substantialImprovementPoints
  ) {
    startShadowTest(
      run.task,
      run.candidateModelKey,
      `Improvement +${delta} pts below auto-substantial gate (+${settings.substantialImprovementPoints}). Shadow testing started.`
    );
    return { action: "shadow_started", reason: "Queued for shadow test (below substantial threshold)." };
  }

  promoteModel({
    task: run.task,
    modelKey: run.candidateModelKey,
    reason: `Auto-promoted after benchmark: ${summary.reason}`,
    actor: "system",
    benchmarkRunId: run.id,
    qualityDelta: summary.qualityDelta,
    canaryPercent: 100,
  });
  return { action: "promoted", reason: summary.reason };
}

/**
 * Integration hook consumed by server/aiRouter.ts getTaskPriorityListForMode.
 * Surfaces manual overrides and promoted champions first without overriding
 * free_only safety checks or existing fallback resilience.
 */
export function getPriorityOrderForRouter(task: string, mode: string): string[] {
  const settings = getAiHuntSettings();
  if (settings.paused || mode === "offline") return [];
  if (!(ALL_AI_HUNT_TASKS as string[]).includes(task)) return [];
  const huntTask = task as AiHuntTaskType;
  const assignment = getTaskAssignment(huntTask);
  const manualKey = assignment.manualOverrideModelKey;
  const championKey = assignment.championModelKey;

  const preferredKeys = [manualKey, championKey].filter((k): k is string => Boolean(k));
  const out: string[] = [];
  for (const key of preferredKeys) {
    const model = getRegistryModel(key);
    if (!model || model.lifecycleStatus === "deprecated") continue;
    if (mode === "free_only" && model.pricing.isFree !== true) continue;
    if (!out.includes(model.modelId)) {
      out.push(model.modelId);
    }
  }

  // Hybrid AI transparently uses AI Hunt's persistent memory, registry, and
  // configured policy (legacy "ai_hunt" aliases are normalized to Hybrid too).
  if (mode === "hybrid" || mode === "resilient" || mode === "ai_hunt") {
    const ranked = getTaskRankings(huntTask, {
      policy: settings.selectionPolicy,
      limit: 12,
      includeInaccessible: false,
    });
    for (const r of ranked) {
      if (!out.includes(r.modelId)) {
        out.push(r.modelId);
      }
    }
  }
  return out;
}

export function getEvolutionOverview() {
  const store = getAiHuntStore();
  const assignments = ALL_AI_HUNT_TASKS.map((t) => getTaskAssignment(t));
  return {
    assignments,
    history: store.evolutionHistory.slice(0, 80),
    activeChampionsCount: assignments.filter((a) => Boolean(a.championModelKey)).length,
    manualOverridesCount: assignments.filter((a) => Boolean(a.manualOverrideModelKey)).length,
    shadowTestsCount: assignments.filter((a) => a.promotionStatus === "shadow_testing").length,
  };
}
