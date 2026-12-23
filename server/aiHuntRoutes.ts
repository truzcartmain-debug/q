import type { Express, Request, Response } from "express";
import { BUILT_IN_BENCHMARK_DATASET, runAiHuntBenchmark } from "./aiHuntBenchmark.ts";
import { runAiHuntDiscovery, verifyRegistryModel } from "./aiHuntDiscovery.ts";
import {
  applyManualOverride,
  evaluatePromotionFromRun,
  getAllDashboardRankings,
  getEvolutionOverview,
  getTaskRankings,
  promoteModel,
  rollbackTaskModel,
} from "./aiHuntEvolution.ts";
import {
  addFeedbackRecord,
  getAiHuntSettings,
  getAiHuntStore,
  getExecutionReportById,
  getExecutionReports,
  getRemainingBenchmarkBudgetUsd,
  isAiHuntStoreHealthy,
  searchAiHuntMemory,
  updateAiHuntSettings,
} from "./aiHuntMemory.ts";
import {
  planTasksForVideoCategory,
  recommendModelForTask,
} from "./aiHuntOrchestrator.ts";
import {
  buildLeaderboard,
  captureRankingSnapshot,
  isValidRankingCategory,
  type LeaderboardSortField,
} from "./aiHuntLeaderboard.ts";
import {
  getRankingSnapshots,
} from "./aiHuntMemory.ts";
import {
  getCapabilityRegistryCounts,
  searchRegistryModels,
} from "./aiHuntRegistry.ts";
import {
  fetchAndResearchUrl,
  getResearchAdapterStatus,
  recordResearchEntry,
  searchExternalModelDocs,
} from "./aiHuntResearch.ts";
import { getSchedulerStatus } from "./aiHuntScheduler.ts";
import {
  ALL_AI_HUNT_TASKS,
  DASHBOARD_RANKING_TASKS,
  isValidAiHuntPolicy,
  isValidAiHuntPromotionMode,
  isValidAiHuntTask,
  isValidVideoCategory,
  sanitizeUntrustedText,
  type AiHuntLifecycleStatus,
  type AiHuntModality,
  type AiHuntProvider,
  type AiHuntServiceCategory,
  type AiHuntTaskType,
} from "./aiHuntTypes.ts";

export interface AiHuntRouteOptions {
  getUserId?: (req: Request) => string | null;
}

function getSafeUserId(req: Request, opts?: AiHuntRouteOptions): string | null {
  if (opts?.getUserId) return opts.getUserId(req);
  const maybeUser = (req as Request & { user?: { id?: string; sub?: string } }).user;
  return maybeUser?.id || maybeUser?.sub || null;
}

function parseProvider(v: unknown): AiHuntProvider | undefined {
  if (v === "gemini" || v === "openai" || v === "groq" || v === "openrouter" || v === "custom") {
    return v;
  }
  return undefined;
}

export function registerAiHuntRoutes(app: Express, opts?: AiHuntRouteOptions): void {
  // Overview & status summary
  app.get("/api/ai-hunt/overview", (_req: Request, res: Response) => {
    const store = getAiHuntStore();
    const settings = getAiHuntSettings();
    const counts = getCapabilityRegistryCounts();
    const evolution = getEvolutionOverview();
    const lastReport = store.discoveryReports[0] || null;
    res.json({
      ok: true,
      storeHealth: isAiHuntStoreHealthy(),
      settings,
      scheduler: getSchedulerStatus(),
      researchAdapter: getResearchAdapterStatus(),
      remainingBenchmarkBudgetUsd: getRemainingBenchmarkBudgetUsd(),
      counts,
      activeChampionsCount: evolution.activeChampionsCount,
      manualOverridesCount: evolution.manualOverridesCount,
      shadowTestsCount: evolution.shadowTestsCount,
      recentJobs: store.jobs.slice(0, 12),
      recentDecisions: store.decisionMemory.slice(0, 12),
      recentBenchmarks: store.benchmarkRuns.slice(0, 10),
      recentExecutions: getExecutionReports({ userId: getSafeUserId(_req, opts), limit: 10 }),
      executionReportsCount: (store.executionReports || []).length,
      lastDiscoveryReport: lastReport,
      lastSuccessfulDiscoveryAt: store.lastSuccessfulDiscoveryAt,
      lastSuccessfulVerificationAt: store.lastSuccessfulVerificationAt,
      tasks: DASHBOARD_RANKING_TASKS,
      allTasks: ALL_AI_HUNT_TASKS,
      providerKeyStatus: {
        gemini: Boolean((process.env.GEMINI_API_KEY || "").trim()),
        openrouter: Boolean((process.env.OPENROUTER_API_KEY || "").trim()),
        groq: Boolean((process.env.GROQ_API_KEY || "").trim()),
        openai: Boolean((process.env.OPENAI_API_KEY || "").trim()),
      },
    });
  });

  // Searchable model capability registry
  app.get("/api/ai-hunt/registry", (req: Request, res: Response) => {
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 60));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const result = searchRegistryModels({
      q: typeof req.query.q === "string" ? req.query.q : undefined,
      provider: parseProvider(req.query.provider),
      task: isValidAiHuntTask(req.query.task) ? req.query.task : undefined,
      serviceCategory:
        typeof req.query.serviceCategory === "string" && req.query.serviceCategory
          ? (req.query.serviceCategory as AiHuntServiceCategory)
          : undefined,
      lifecycleStatus:
        typeof req.query.lifecycleStatus === "string" && req.query.lifecycleStatus
          ? (req.query.lifecycleStatus as AiHuntLifecycleStatus)
          : undefined,
      modality:
        typeof req.query.modality === "string" && req.query.modality
          ? (req.query.modality as AiHuntModality)
          : undefined,
      freeOnly: req.query.freeOnly === "true",
      accessibleOnly: req.query.accessibleOnly === "true",
      verifiedOnly: req.query.verifiedOnly === "true",
      includeDeprecated: req.query.includeDeprecated === "true",
      limit,
      offset,
    });
    res.json({
      ok: true,
      counts: getCapabilityRegistryCounts(),
      ...result,
    });
  });

  // Trigger exhaustive provider discovery
  app.post("/api/ai-hunt/discover", async (req: Request, res: Response) => {
    try {
      const requestedProviders = Array.isArray(req.body?.providers)
        ? req.body.providers.map(parseProvider).filter((p: AiHuntProvider | undefined): p is AiHuntProvider => Boolean(p))
        : undefined;
      const report = await runAiHuntDiscovery({
        providers: requestedProviders && requestedProviders.length ? requestedProviders : undefined,
      });
      try {
        captureRankingSnapshot("Discovery scan completed");
      } catch {
        // Non-fatal: discovery succeeded even if snapshot failed
      }
      res.json({ ok: true, report, counts: getCapabilityRegistryCounts() });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : "Discovery scan failed.",
      });
    }
  });

  // Verify a single model record
  app.post("/api/ai-hunt/verify", async (req: Request, res: Response) => {
    const canonicalKey = typeof req.body?.canonicalKey === "string" ? req.body.canonicalKey.trim() : "";
    if (!canonicalKey) {
      return res.status(400).json({ ok: false, error: "canonicalKey is required." });
    }
    const result = await verifyRegistryModel(canonicalKey);
    res.json({ ok: true, ...result });
  });

  // Research notes, safe doc URL ingestion, and optional external search
  app.get("/api/ai-hunt/research", (req: Request, res: Response) => {
    const store = getAiHuntStore();
    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const entries = store.researchMemory
      .filter((e) =>
        q ? `${e.modelId} ${e.provider} ${e.summary} ${e.sourceTitle}`.toLowerCase().includes(q) : true
      )
      .slice(0, 100);
    res.json({
      ok: true,
      adapter: getResearchAdapterStatus(),
      entries,
    });
  });

  app.post("/api/ai-hunt/research/search", async (req: Request, res: Response) => {
    const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    if (!query) return res.status(400).json({ ok: false, error: "query is required." });
    const out = await searchExternalModelDocs(query.slice(0, 200));
    res.json({ ok: true, ...out });
  });

  app.post("/api/ai-hunt/research/url", async (req: Request, res: Response) => {
    const canonicalKey = typeof req.body?.canonicalKey === "string" ? req.body.canonicalKey.trim() : "";
    const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!canonicalKey || !url) {
      return res.status(400).json({ ok: false, error: "canonicalKey and url are required." });
    }
    const result = await fetchAndResearchUrl(canonicalKey, url, "official_docs");
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  });

  app.post("/api/ai-hunt/research/note", (req: Request, res: Response) => {
    const canonicalKey = typeof req.body?.canonicalKey === "string" ? req.body.canonicalKey.trim() : "";
    const rawContent = typeof req.body?.summary === "string" ? req.body.summary : "";
    const sourceTitle = typeof req.body?.sourceTitle === "string" ? req.body.sourceTitle : "Research note";
    const sourceUrl = typeof req.body?.sourceUrl === "string" ? req.body.sourceUrl : "";
    if (!canonicalKey || !rawContent.trim()) {
      return res.status(400).json({ ok: false, error: "canonicalKey and summary are required." });
    }
    const result = recordResearchEntry({
      canonicalKey,
      sourceType: "official_docs",
      sourceTitle,
      sourceUrl,
      rawContent,
      extractedCapabilities: Array.isArray(req.body?.extractedCapabilities)
        ? req.body.extractedCapabilities.map(String)
        : [],
      extractedLimitations: Array.isArray(req.body?.extractedLimitations)
        ? req.body.extractedLimitations.map(String)
        : [],
    });
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  });

  // Task rankings
  app.get("/api/ai-hunt/rankings", (req: Request, res: Response) => {
    const policy = isValidAiHuntPolicy(req.query.policy) ? req.query.policy : undefined;
    const includeInaccessible = req.query.includeInaccessible === "true";
    const userId = getSafeUserId(req, opts);
    if (isValidAiHuntTask(req.query.task)) {
      return res.json({
        ok: true,
        task: req.query.task,
        rankings: getTaskRankings(req.query.task, {
          policy,
          includeInaccessible,
          userId,
          limit: 25,
        }),
      });
    }
    res.json({
      ok: true,
      tasks: DASHBOARD_RANKING_TASKS,
      rankingsByTask: getAllDashboardRankings(policy),
    });
  });

  // Full multi-category AI Leaderboard across all discovered models
  app.get("/api/ai-hunt/leaderboard", (req: Request, res: Response) => {
    const category = isValidRankingCategory(req.query.category)
      ? req.query.category
      : "global";
    const pricingRaw = req.query.pricing;
    const pricing =
      pricingRaw === "free" || pricingRaw === "paid" || pricingRaw === "unknown"
        ? pricingRaw
        : "all";
    const statusRaw = req.query.status;
    const status =
      statusRaw === "approved" ||
      statusRaw === "benchmarked" ||
      statusRaw === "verified" ||
      statusRaw === "accessible" ||
      statusRaw === "discovered" ||
      statusRaw === "deprecated" ||
      statusRaw === "failed"
        ? statusRaw
        : "all";
    const sortByRaw = req.query.sortBy;
    const sortBy: LeaderboardSortField =
      sortByRaw === "rank" ||
      sortByRaw === "score" ||
      sortByRaw === "quality" ||
      sortByRaw === "speed" ||
      sortByRaw === "cost" ||
      sortByRaw === "reliability" ||
      sortByRaw === "name"
        ? sortByRaw
        : "rank";
    const sortDir =
      req.query.sortDir === "asc" || req.query.sortDir === "desc"
        ? req.query.sortDir
        : undefined;
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.max(10, Math.min(200, Number(req.query.pageSize) || 50));

    const data = buildLeaderboard({
      category,
      q: typeof req.query.q === "string" ? req.query.q : undefined,
      provider: parseProvider(req.query.provider) || "",
      pricing,
      status,
      includeDeprecated: req.query.includeDeprecated === "true",
      includeAliases: req.query.includeAliases === "true",
      sortBy,
      sortDir,
      page,
      pageSize,
    });

    res.json({ ok: true, ...data });
  });

  app.get("/api/ai-hunt/leaderboard/snapshots", (req: Request, res: Response) => {
    const limit = Math.max(1, Math.min(30, Number(req.query.limit) || 20));
    const snaps = getRankingSnapshots(limit).map((s) => ({
      id: s.id,
      createdAt: s.createdAt,
      reason: s.reason,
      totalModels: s.totalModels,
      categoriesTracked: Object.keys(s.ranksByCategory || {}).length,
    }));
    res.json({ ok: true, snapshots: snaps });
  });

  app.post("/api/ai-hunt/leaderboard/snapshot", (req: Request, res: Response) => {
    const reason = sanitizeUntrustedText(
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason
        : "Manual snapshot from AI Rankings",
      120
    );
    try {
      const snap = captureRankingSnapshot(reason);
      res.json({
        ok: true,
        snapshot: {
          id: snap.id,
          createdAt: snap.createdAt,
          reason: snap.reason,
          totalModels: snap.totalModels,
          categoriesTracked: Object.keys(snap.ranksByCategory || {}).length,
        },
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to save ranking snapshot.",
      });
    }
  });

  // Task recommendation & video category planning
  app.post("/api/ai-hunt/recommend", async (req: Request, res: Response) => {
    const task: AiHuntTaskType = isValidAiHuntTask(req.body?.task)
      ? req.body.task
      : "video_analysis";
    const videoCategory = isValidVideoCategory(req.body?.videoCategory)
      ? req.body.videoCategory
      : "mixed";
    const policy = isValidAiHuntPolicy(req.body?.policy) ? req.body.policy : undefined;
    const result = await recommendModelForTask({
      task,
      videoCategory,
      policy,
      userId: getSafeUserId(req, opts),
      useLiveReasoning: Boolean(req.body?.useLiveReasoning),
      maxCostPerTaskUsd:
        typeof req.body?.maxCostPerTaskUsd === "number" ? req.body.maxCostPerTaskUsd : undefined,
      maxLatencyMs:
        typeof req.body?.maxLatencyMs === "number" ? req.body.maxLatencyMs : undefined,
    });
    res.json({
      ok: true,
      plan: planTasksForVideoCategory(videoCategory),
      ...result,
    });
  });

  // Benchmarks dataset + runs + execute
  app.get("/api/ai-hunt/benchmarks", (req: Request, res: Response) => {
    const store = getAiHuntStore();
    const userId = getSafeUserId(req, opts);
    const runs = store.benchmarkRuns.filter(
      (r) => !r.ownerUserId || !userId || r.ownerUserId === userId
    );
    res.json({
      ok: true,
      dataset: BUILT_IN_BENCHMARK_DATASET,
      runs: runs.slice(0, 60),
      remainingBudgetUsd: getRemainingBenchmarkBudgetUsd(),
      spentTodayUsd: getAiHuntSettings().benchmarkSpentTodayUsd,
      dailyBudgetUsd: getAiHuntSettings().benchmarkBudgetDailyUsd,
    });
  });

  app.post("/api/ai-hunt/benchmarks/run", async (req: Request, res: Response) => {
    if (!isValidAiHuntTask(req.body?.task)) {
      return res.status(400).json({ ok: false, error: "Valid task is required." });
    }
    const candidateModelKey =
      typeof req.body?.candidateModelKey === "string" ? req.body.candidateModelKey.trim() : "";
    if (!candidateModelKey) {
      return res.status(400).json({ ok: false, error: "candidateModelKey is required." });
    }
    const championModelKey =
      typeof req.body?.championModelKey === "string" && req.body.championModelKey.trim()
        ? req.body.championModelKey.trim()
        : undefined;
    const videoCategory = isValidVideoCategory(req.body?.videoCategory)
      ? req.body.videoCategory
      : "all";
    const maxCases = Math.max(1, Math.min(6, Number(req.body?.maxCases) || 2));

    try {
      const run = await runAiHuntBenchmark({
        task: req.body.task,
        candidateModelKey,
        championModelKey,
        videoCategory,
        mode: "manual",
        maxCases,
        ownerUserId: getSafeUserId(req, opts),
      });
      const evolutionResult = evaluatePromotionFromRun(run);
      try {
        captureRankingSnapshot(`Benchmark completed: ${req.body.task}`);
      } catch {
        // Non-fatal: benchmark succeeded even if snapshot failed
      }
      res.json({ ok: true, run, evolution: evolutionResult });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Benchmark failed.",
      });
    }
  });

  // Searchable persistent memory
  app.get("/api/ai-hunt/memory", (req: Request, res: Response) => {
    const result = searchAiHuntMemory({
      q: typeof req.query.q === "string" ? req.query.q : undefined,
      task: isValidAiHuntTask(req.query.task) ? req.query.task : undefined,
      provider: parseProvider(req.query.provider),
      modelKey: typeof req.query.modelKey === "string" ? req.query.modelKey : undefined,
      videoCategory: isValidVideoCategory(req.query.videoCategory)
        ? req.query.videoCategory
        : undefined,
      sinceIso: typeof req.query.sinceIso === "string" ? req.query.sinceIso : undefined,
      userId: getSafeUserId(req, opts),
      limit: Math.max(1, Math.min(150, Number(req.query.limit) || 50)),
    });
    res.json({ ok: true, ...result });
  });

  // Record user feedback on model outputs
  app.post("/api/ai-hunt/feedback", (req: Request, res: Response) => {
    if (!isValidAiHuntTask(req.body?.task)) {
      return res.status(400).json({ ok: false, error: "Valid task is required." });
    }
    const modelKey = typeof req.body?.modelKey === "string" ? req.body.modelKey.trim() : "";
    if (!modelKey) return res.status(400).json({ ok: false, error: "modelKey is required." });

    const rating = Math.max(1, Math.min(5, Math.round(Number(req.body?.rating) || 3)));
    const record = addFeedbackRecord({
      userId: getSafeUserId(req, opts),
      task: req.body.task,
      modelKey,
      videoCategory: isValidVideoCategory(req.body?.videoCategory)
        ? req.body.videoCategory
        : undefined,
      rating,
      accepted: Boolean(req.body?.accepted ?? rating >= 4),
      issueTags: Array.isArray(req.body?.issueTags)
        ? req.body.issueTags.slice(0, 8).map((t: unknown) => sanitizeUntrustedText(String(t), 40))
        : [],
      comment: sanitizeUntrustedText(typeof req.body?.comment === "string" ? req.body.comment : "", 400),
      allowSharedAggregatedLearning: Boolean(req.body?.allowSharedAggregatedLearning),
    });
    res.json({ ok: true, feedback: record });
  });

  // Model Evolution, promotion, rollback, manual override
  app.get("/api/ai-hunt/evolution", (_req: Request, res: Response) => {
    res.json({ ok: true, ...getEvolutionOverview() });
  });

  app.post("/api/ai-hunt/promote", (req: Request, res: Response) => {
    if (!isValidAiHuntTask(req.body?.task)) {
      return res.status(400).json({ ok: false, error: "Valid task is required." });
    }
    const modelKey = typeof req.body?.modelKey === "string" ? req.body.modelKey.trim() : "";
    if (!modelKey) return res.status(400).json({ ok: false, error: "modelKey is required." });
    const canaryPercent =
      typeof req.body?.canaryPercent === "number" ? req.body.canaryPercent : 100;
    const reason = sanitizeUntrustedText(
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason
        : "Manual promotion from AI Hunt dashboard.",
      240
    );
    const out = promoteModel({
      task: req.body.task,
      modelKey,
      reason,
      actor: "user",
      canaryPercent,
    });
    if (!out.ok) return res.status(400).json(out);
    res.json(out);
  });

  app.post("/api/ai-hunt/rollback", (req: Request, res: Response) => {
    if (!isValidAiHuntTask(req.body?.task)) {
      return res.status(400).json({ ok: false, error: "Valid task is required." });
    }
    const reason = sanitizeUntrustedText(
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason
        : "Manual rollback from AI Hunt dashboard.",
      240
    );
    const out = rollbackTaskModel({ task: req.body.task, reason, actor: "user" });
    if (!out.ok) return res.status(400).json(out);
    res.json(out);
  });

  app.post("/api/ai-hunt/override", (req: Request, res: Response) => {
    if (!isValidAiHuntTask(req.body?.task)) {
      return res.status(400).json({ ok: false, error: "Valid task is required." });
    }
    const modelKey =
      typeof req.body?.modelKey === "string" && req.body.modelKey.trim()
        ? req.body.modelKey.trim()
        : null;
    const out = applyManualOverride(getSafeUserId(req, opts), req.body.task, modelKey);
    if (!out.ok) return res.status(400).json(out);
    res.json(out);
  });

  // Settings & Pause/Resume
  app.get("/api/ai-hunt/settings", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      settings: getAiHuntSettings(),
      scheduler: getSchedulerStatus(),
    });
  });

  app.put("/api/ai-hunt/settings", (req: Request, res: Response) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const patch: Record<string, unknown> = {};

    if (typeof body.paused === "boolean") patch.paused = body.paused;
    if (typeof body.primaryReasoningModel === "string" && body.primaryReasoningModel.trim()) {
      patch.primaryReasoningModel = body.primaryReasoningModel.trim().slice(0, 100);
    }
    if (typeof body.fallbackReasoningModel === "string" && body.fallbackReasoningModel.trim()) {
      patch.fallbackReasoningModel = body.fallbackReasoningModel.trim().slice(0, 100);
    }
    if (isValidAiHuntPolicy(body.selectionPolicy)) patch.selectionPolicy = body.selectionPolicy;
    if (isValidAiHuntPromotionMode(body.promotionMode)) patch.promotionMode = body.promotionMode;
    if (typeof body.autoDiscoveryEnabled === "boolean") patch.autoDiscoveryEnabled = body.autoDiscoveryEnabled;
    if (typeof body.discoveryIntervalMinutes === "number") {
      patch.discoveryIntervalMinutes = Math.max(15, Math.min(10080, Math.round(body.discoveryIntervalMinutes)));
    }
    if (typeof body.autoBenchmarkEnabled === "boolean") patch.autoBenchmarkEnabled = body.autoBenchmarkEnabled;
    if (typeof body.benchmarkIntervalHours === "number") {
      patch.benchmarkIntervalHours = Math.max(1, Math.min(168, Math.round(body.benchmarkIntervalHours)));
    }
    if (typeof body.benchmarkBudgetDailyUsd === "number") {
      patch.benchmarkBudgetDailyUsd = Math.max(0, Math.min(50, Number(body.benchmarkBudgetDailyUsd.toFixed(4))));
    }
    if (body.maxCostPerTaskUsd === null || typeof body.maxCostPerTaskUsd === "number") {
      patch.maxCostPerTaskUsd =
        body.maxCostPerTaskUsd === null ? null : Math.max(0, Number(body.maxCostPerTaskUsd.toFixed(6)));
    }
    if (body.maxLatencyMs === null || typeof body.maxLatencyMs === "number") {
      patch.maxLatencyMs = body.maxLatencyMs === null ? null : Math.max(100, Math.round(body.maxLatencyMs));
    }
    if (typeof body.minBenchmarkSamples === "number") {
      patch.minBenchmarkSamples = Math.max(1, Math.min(30, Math.round(body.minBenchmarkSamples)));
    }
    if (typeof body.minQualityImprovementPoints === "number") {
      patch.minQualityImprovementPoints = Math.max(1, Math.min(40, Number(body.minQualityImprovementPoints)));
    }
    if (typeof body.substantialImprovementPoints === "number") {
      patch.substantialImprovementPoints = Math.max(2, Math.min(60, Number(body.substantialImprovementPoints)));
    }
    if (typeof body.maxAllowedFailureRate === "number") {
      patch.maxAllowedFailureRate = Math.max(0, Math.min(0.9, Number(body.maxAllowedFailureRate)));
    }
    if (typeof body.allowExternalResearch === "boolean") patch.allowExternalResearch = body.allowExternalResearch;
    if (typeof body.allowCrossProviderSending === "boolean") patch.allowCrossProviderSending = body.allowCrossProviderSending;
    if (typeof body.allowSharedAnonymizedLearning === "boolean") patch.allowSharedAnonymizedLearning = body.allowSharedAnonymizedLearning;
    if (Array.isArray(body.enabledProviders)) {
      const valid = body.enabledProviders
        .map(parseProvider)
        .filter((p: AiHuntProvider | undefined): p is AiHuntProvider => Boolean(p));
      if (valid.length > 0) patch.enabledProviders = Array.from(new Set(valid));
    }

    const updated = updateAiHuntSettings(patch);
    res.json({ ok: true, settings: updated, scheduler: getSchedulerStatus() });
  });

  app.post("/api/ai-hunt/pause", (_req: Request, res: Response) => {
    const updated = updateAiHuntSettings({ paused: true });
    res.json({ ok: true, settings: updated });
  });

  app.post("/api/ai-hunt/resume", (_req: Request, res: Response) => {
    const updated = updateAiHuntSettings({ paused: false });
    res.json({ ok: true, settings: updated });
  });

  app.get("/api/ai-hunt/jobs", (_req: Request, res: Response) => {
    res.json({ ok: true, jobs: getAiHuntStore().jobs.slice(0, 40) });
  });

  // Permanent AI Hunt Execution Reports (per-user isolated)
  app.get("/api/ai-hunt/executions", (req: Request, res: Response) => {
    const userId = getSafeUserId(req, opts);
    const reports = getExecutionReports({
      userId,
      projectId: typeof req.query.projectId === "string" && req.query.projectId ? req.query.projectId : undefined,
      aiMode: typeof req.query.aiMode === "string" && req.query.aiMode ? req.query.aiMode : undefined,
      status: typeof req.query.status === "string" && req.query.status ? req.query.status : undefined,
      limit: Math.max(1, Math.min(150, Number(req.query.limit) || 50)),
    });
    res.json({ ok: true, reports, total: reports.length });
  });

  app.get("/api/ai-hunt/executions/:id", (req: Request, res: Response) => {
    const userId = getSafeUserId(req, opts);
    const report = getExecutionReportById(req.params.id, userId);
    if (!report) {
      return res.status(404).json({ ok: false, error: "Execution report not found." });
    }
    res.json({ ok: true, report });
  });
}
