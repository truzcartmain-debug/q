import crypto from "crypto";
import fs from "fs";
import path from "path";
import {
  DEFAULT_AI_HUNT_SETTINGS,
  makePerfKey,
  type AiHuntBenchmarkRun,
  type AiHuntDecisionRecord,
  type AiHuntDiscoveryScanReport,
  type AiHuntEvolutionEvent,
  type AiHuntExecutionReport,
  type AiHuntFeedbackRecord,
  type AiHuntJobStatus,
  type AiHuntModelRecord,
  type AiHuntPerformanceMemory,
  type AiHuntProvider,
  type AiHuntRankingSnapshot,
  type AiHuntResearchEntry,
  type AiHuntSettings,
  type AiHuntStoreData,
  type AiHuntTaskAssignment,
  type AiHuntTaskType,
  type AiHuntVideoCategory,
} from "./aiHuntTypes.ts";

const CURRENT_STORE_VERSION = 1;
const MAX_RESEARCH_ENTRIES = 600;
const MAX_BENCHMARK_RUNS = 200;
const MAX_DECISIONS = 400;
const MAX_FEEDBACK = 500;
const MAX_EVOLUTION_EVENTS = 300;
const MAX_DISCOVERY_REPORTS = 50;
const MAX_EXECUTION_REPORTS = 150;
const MAX_RANKING_SNAPSHOTS = 30;
const MAX_JOBS = 80;

let storeFilePath: string | null = null;
let storeData: AiHuntStoreData = createEmptyStore();
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let storeHealthy = true;
let lastStoreError: string | null = null;

function createEmptyStore(): AiHuntStoreData {
  return {
    version: CURRENT_STORE_VERSION,
    savedAt: new Date().toISOString(),
    settings: {
      ...DEFAULT_AI_HUNT_SETTINGS,
      benchmarkSpendDayKey: new Date().toISOString().slice(0, 10),
    },
    registry: {},
    researchMemory: [],
    benchmarkRuns: [],
    performanceMemory: {},
    decisionMemory: [],
    feedbackMemory: [],
    evolutionHistory: [],
    taskAssignments: {},
    discoveryReports: [],
    executionReports: [],
    rankingSnapshots: [],
    jobs: [],
    userOverridesByUser: {},
    lastSuccessfulDiscoveryAt: null,
    lastSuccessfulVerificationAt: null,
  };
}

function migrateStore(raw: unknown): AiHuntStoreData {
  const base = createEmptyStore();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Partial<AiHuntStoreData>;
  const mergedSettings: AiHuntSettings = {
    ...DEFAULT_AI_HUNT_SETTINGS,
    ...(obj.settings && typeof obj.settings === "object" ? obj.settings : {}),
  };
  const today = new Date().toISOString().slice(0, 10);
  if (mergedSettings.benchmarkSpendDayKey !== today) {
    mergedSettings.benchmarkSpendDayKey = today;
    mergedSettings.benchmarkSpentTodayUsd = 0;
  }
  return {
    version: CURRENT_STORE_VERSION,
    savedAt: typeof obj.savedAt === "string" ? obj.savedAt : base.savedAt,
    settings: mergedSettings,
    registry: obj.registry && typeof obj.registry === "object" ? obj.registry : {},
    researchMemory: Array.isArray(obj.researchMemory) ? obj.researchMemory : [],
    benchmarkRuns: Array.isArray(obj.benchmarkRuns) ? obj.benchmarkRuns : [],
    performanceMemory:
      obj.performanceMemory && typeof obj.performanceMemory === "object"
        ? obj.performanceMemory
        : {},
    decisionMemory: Array.isArray(obj.decisionMemory) ? obj.decisionMemory : [],
    feedbackMemory: Array.isArray(obj.feedbackMemory) ? obj.feedbackMemory : [],
    evolutionHistory: Array.isArray(obj.evolutionHistory) ? obj.evolutionHistory : [],
    taskAssignments:
      obj.taskAssignments && typeof obj.taskAssignments === "object" ? obj.taskAssignments : {},
    discoveryReports: Array.isArray(obj.discoveryReports) ? obj.discoveryReports : [],
    executionReports: Array.isArray(obj.executionReports) ? obj.executionReports : [],
    rankingSnapshots: Array.isArray(obj.rankingSnapshots) ? obj.rankingSnapshots : [],
    jobs: Array.isArray(obj.jobs)
      ? obj.jobs.map((j) =>
          j.status === "running"
            ? {
                ...j,
                status: "failed" as const,
                completedAt: new Date().toISOString(),
                error: "Server restarted while job was running.",
              }
            : j
        )
      : [],
    userOverridesByUser:
      obj.userOverridesByUser && typeof obj.userOverridesByUser === "object"
        ? obj.userOverridesByUser
        : {},
    lastSuccessfulDiscoveryAt:
      typeof obj.lastSuccessfulDiscoveryAt === "string" ? obj.lastSuccessfulDiscoveryAt : null,
    lastSuccessfulVerificationAt:
      typeof obj.lastSuccessfulVerificationAt === "string"
        ? obj.lastSuccessfulVerificationAt
        : null,
  };
}

export function initAiHuntStore(workRoot: string): void {
  const dir = path.resolve(workRoot);
  fs.mkdirSync(dir, { recursive: true });
  storeFilePath = path.join(dir, "ai_hunt_store.json");
  try {
    if (fs.existsSync(storeFilePath)) {
      const content = fs.readFileSync(storeFilePath, "utf-8");
      storeData = migrateStore(JSON.parse(content));
    } else {
      storeData = createEmptyStore();
      flushAiHuntStoreNow();
    }
    storeHealthy = true;
    lastStoreError = null;
  } catch (err) {
    storeHealthy = false;
    lastStoreError = err instanceof Error ? err.message : "Failed to load AI Hunt memory store.";
    storeData = createEmptyStore();
  }
}

export function _resetAiHuntStoreForTests(workRoot?: string): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  storeData = createEmptyStore();
  storeHealthy = true;
  lastStoreError = null;
  storeFilePath = workRoot ? path.join(path.resolve(workRoot), "ai_hunt_store.json") : null;
}

export function isAiHuntStoreHealthy(): { healthy: boolean; error: string | null; pathConfigured: boolean } {
  return {
    healthy: storeHealthy,
    error: lastStoreError,
    pathConfigured: Boolean(storeFilePath),
  };
}

export function flushAiHuntStoreNow(): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (!storeFilePath) return;
  try {
    storeData.savedAt = new Date().toISOString();
    const dir = path.dirname(storeFilePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${storeFilePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(storeData, null, 2), "utf-8");
    fs.renameSync(tmpPath, storeFilePath);
    storeHealthy = true;
    lastStoreError = null;
  } catch (err) {
    storeHealthy = false;
    lastStoreError = err instanceof Error ? err.message : "Failed to persist AI Hunt memory store.";
  }
}

export function scheduleAiHuntPersist(delayMs = 250): void {
  if (!storeFilePath) return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    flushAiHuntStoreNow();
  }, delayMs);
  if (typeof persistTimer.unref === "function") {
    persistTimer.unref();
  }
}

export function getAiHuntStore(): AiHuntStoreData {
  const today = new Date().toISOString().slice(0, 10);
  if (storeData.settings.benchmarkSpendDayKey !== today) {
    storeData.settings.benchmarkSpendDayKey = today;
    storeData.settings.benchmarkSpentTodayUsd = 0;
  }
  return storeData;
}

export function getAiHuntSettings(): AiHuntSettings {
  return { ...getAiHuntStore().settings };
}

export function updateAiHuntSettings(patch: Partial<AiHuntSettings>): AiHuntSettings {
  const s = getAiHuntStore();
  s.settings = {
    ...s.settings,
    ...patch,
    benchmarkSpendDayKey: s.settings.benchmarkSpendDayKey,
    benchmarkSpentTodayUsd:
      typeof patch.benchmarkSpentTodayUsd === "number"
        ? Math.max(0, patch.benchmarkSpentTodayUsd)
        : s.settings.benchmarkSpentTodayUsd,
  };
  scheduleAiHuntPersist();
  return { ...s.settings };
}

export function recordBenchmarkSpendUsd(amountUsd: number): void {
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) return;
  const s = getAiHuntStore();
  s.settings.benchmarkSpentTodayUsd = Number(
    (s.settings.benchmarkSpentTodayUsd + amountUsd).toFixed(6)
  );
  scheduleAiHuntPersist();
}

export function getRemainingBenchmarkBudgetUsd(): number {
  const settings = getAiHuntSettings();
  return Math.max(0, Number((settings.benchmarkBudgetDailyUsd - settings.benchmarkSpentTodayUsd).toFixed(6)));
}

export function upsertRegistryModel(record: AiHuntModelRecord): AiHuntModelRecord {
  const s = getAiHuntStore();
  s.registry[record.canonicalKey] = record;
  scheduleAiHuntPersist();
  return record;
}

export function getRegistryModel(canonicalKey: string): AiHuntModelRecord | undefined {
  return getAiHuntStore().registry[canonicalKey];
}

export function getAllRegistryModels(): AiHuntModelRecord[] {
  return Object.values(getAiHuntStore().registry);
}

export function addResearchEntry(entry: Omit<AiHuntResearchEntry, "id">): AiHuntResearchEntry {
  const s = getAiHuntStore();
  const full: AiHuntResearchEntry = {
    ...entry,
    id: `res_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
  };
  s.researchMemory.unshift(full);
  if (s.researchMemory.length > MAX_RESEARCH_ENTRIES) {
    s.researchMemory = s.researchMemory.slice(0, MAX_RESEARCH_ENTRIES);
  }
  scheduleAiHuntPersist();
  return full;
}

export function addBenchmarkRun(run: AiHuntBenchmarkRun): AiHuntBenchmarkRun {
  const s = getAiHuntStore();
  const idx = s.benchmarkRuns.findIndex((r) => r.id === run.id);
  if (idx >= 0) {
    s.benchmarkRuns[idx] = run;
  } else {
    s.benchmarkRuns.unshift(run);
    if (s.benchmarkRuns.length > MAX_BENCHMARK_RUNS) {
      s.benchmarkRuns = s.benchmarkRuns.slice(0, MAX_BENCHMARK_RUNS);
    }
  }
  scheduleAiHuntPersist();
  return run;
}

export function updatePerformanceMemory(
  task: AiHuntTaskType,
  record: AiHuntModelRecord,
  sample: {
    quality: number;
    accuracy: number;
    latencyMs: number;
    costUsd: number;
    failed: boolean;
    rateLimited: boolean;
    jsonValid: boolean;
    runId: string;
  }
): AiHuntPerformanceMemory {
  const s = getAiHuntStore();
  const key = makePerfKey(task, record.canonicalKey);
  const prev = s.performanceMemory[key];
  const nPrev = prev ? prev.sampleCount : 0;
  const nNext = nPrev + 1;

  const avg = (oldVal: number, newVal: number) =>
    Number(((oldVal * nPrev + newVal) / nNext).toFixed(4));

  const next: AiHuntPerformanceMemory = {
    modelKey: record.canonicalKey,
    task,
    provider: record.provider,
    modelId: record.modelId,
    sampleCount: nNext,
    avgQuality: avg(prev?.avgQuality ?? 0, sample.quality),
    avgAccuracy: avg(prev?.avgAccuracy ?? 0, sample.accuracy),
    avgLatencyMs: Math.round(avg(prev?.avgLatencyMs ?? 0, sample.latencyMs)),
    avgCostUsd: Number(avg(prev?.avgCostUsd ?? 0, sample.costUsd).toFixed(6)),
    failureRate: avg(prev?.failureRate ?? 0, sample.failed ? 1 : 0),
    rateLimitRate: avg(prev?.rateLimitRate ?? 0, sample.rateLimited ? 1 : 0),
    jsonValidityRate: avg(prev?.jsonValidityRate ?? 0, sample.jsonValid ? 1 : 0),
    confidence: Number(Math.min(0.99, 1 - Math.exp(-nNext / 4)).toFixed(3)),
    lastUpdatedAt: new Date().toISOString(),
    lastRunId: sample.runId,
  };
  s.performanceMemory[key] = next;
  scheduleAiHuntPersist();
  return next;
}

export function getPerformanceMemory(
  task: AiHuntTaskType,
  modelKey: string
): AiHuntPerformanceMemory | undefined {
  return getAiHuntStore().performanceMemory[makePerfKey(task, modelKey)];
}

export function addDecisionRecord(
  decision: Omit<AiHuntDecisionRecord, "id" | "createdAt">
): AiHuntDecisionRecord {
  const s = getAiHuntStore();
  const full: AiHuntDecisionRecord = {
    ...decision,
    id: `dec_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
    createdAt: new Date().toISOString(),
  };
  s.decisionMemory.unshift(full);
  if (s.decisionMemory.length > MAX_DECISIONS) {
    s.decisionMemory = s.decisionMemory.slice(0, MAX_DECISIONS);
  }
  scheduleAiHuntPersist();
  return full;
}

export function addFeedbackRecord(
  fb: Omit<AiHuntFeedbackRecord, "id" | "createdAt">
): AiHuntFeedbackRecord {
  const s = getAiHuntStore();
  const full: AiHuntFeedbackRecord = {
    ...fb,
    id: `fb_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
    createdAt: new Date().toISOString(),
  };
  s.feedbackMemory.unshift(full);
  if (s.feedbackMemory.length > MAX_FEEDBACK) {
    s.feedbackMemory = s.feedbackMemory.slice(0, MAX_FEEDBACK);
  }
  scheduleAiHuntPersist();
  return full;
}

export function addEvolutionEvent(
  event: Omit<AiHuntEvolutionEvent, "id" | "timestamp">
): AiHuntEvolutionEvent {
  const s = getAiHuntStore();
  const full: AiHuntEvolutionEvent = {
    ...event,
    id: `evo_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
    timestamp: new Date().toISOString(),
  };
  s.evolutionHistory.unshift(full);
  if (s.evolutionHistory.length > MAX_EVOLUTION_EVENTS) {
    s.evolutionHistory = s.evolutionHistory.slice(0, MAX_EVOLUTION_EVENTS);
  }
  scheduleAiHuntPersist();
  return full;
}

export function getTaskAssignment(task: AiHuntTaskType): AiHuntTaskAssignment {
  const s = getAiHuntStore();
  if (!s.taskAssignments[task]) {
    s.taskAssignments[task] = {
      task,
      championModelKey: null,
      previousChampionModelKey: null,
      candidateModelKey: null,
      manualOverrideModelKey: null,
      shadowModelKey: null,
      canaryPercent: 0,
      promotionStatus: "awaiting_benchmark",
      updatedAt: new Date().toISOString(),
      lastRunId: null,
    };
  }
  return s.taskAssignments[task];
}

export function setTaskAssignment(assignment: AiHuntTaskAssignment): void {
  const s = getAiHuntStore();
  s.taskAssignments[assignment.task] = {
    ...assignment,
    updatedAt: new Date().toISOString(),
  };
  scheduleAiHuntPersist();
}

export function addDiscoveryReport(report: AiHuntDiscoveryScanReport): void {
  const s = getAiHuntStore();
  s.discoveryReports.unshift(report);
  if (s.discoveryReports.length > MAX_DISCOVERY_REPORTS) {
    s.discoveryReports = s.discoveryReports.slice(0, MAX_DISCOVERY_REPORTS);
  }
  if (report.providersScanned.some((p) => p.ok)) {
    s.lastSuccessfulDiscoveryAt = report.completedAt;
  }
  scheduleAiHuntPersist();
}

export function addExecutionReport(report: AiHuntExecutionReport): AiHuntExecutionReport {
  const s = getAiHuntStore();
  if (!Array.isArray(s.executionReports)) s.executionReports = [];
  const idx = s.executionReports.findIndex((r) => r.id === report.id);
  if (idx >= 0) {
    s.executionReports[idx] = report;
  } else {
    s.executionReports.unshift(report);
    if (s.executionReports.length > MAX_EXECUTION_REPORTS) {
      s.executionReports = s.executionReports.slice(0, MAX_EXECUTION_REPORTS);
    }
  }
  scheduleAiHuntPersist();
  return report;
}

export function getExecutionReports(filter?: {
  userId?: string | null;
  projectId?: string;
  aiMode?: string;
  status?: string;
  limit?: number;
}): AiHuntExecutionReport[] {
  const s = getAiHuntStore();
  const list = Array.isArray(s.executionReports) ? s.executionReports : [];
  const limit = Math.max(1, Math.min(150, filter?.limit ?? 50));
  return list
    .filter((r) => {
      if (r.ownerUserId && filter?.userId && r.ownerUserId !== filter.userId) return false;
      if (filter?.projectId && r.projectId !== filter.projectId) return false;
      if (filter?.aiMode && r.aiMode !== filter.aiMode) return false;
      if (filter?.status && r.status !== filter.status) return false;
      return true;
    })
    .slice(0, limit);
}

export function getExecutionReportById(
  id: string,
  userId?: string | null
): AiHuntExecutionReport | null {
  const s = getAiHuntStore();
  const list = Array.isArray(s.executionReports) ? s.executionReports : [];
  const found = list.find((r) => r.id === id);
  if (!found) return null;
  if (found.ownerUserId && userId && found.ownerUserId !== userId) return null;
  return found;
}

export function addRankingSnapshot(snapshot: AiHuntRankingSnapshot): AiHuntRankingSnapshot {
  const s = getAiHuntStore();
  if (!Array.isArray(s.rankingSnapshots)) s.rankingSnapshots = [];
  s.rankingSnapshots.unshift(snapshot);
  if (s.rankingSnapshots.length > MAX_RANKING_SNAPSHOTS) {
    s.rankingSnapshots = s.rankingSnapshots.slice(0, MAX_RANKING_SNAPSHOTS);
  }
  scheduleAiHuntPersist();
  return snapshot;
}

export function getRankingSnapshots(limit = 20): AiHuntRankingSnapshot[] {
  const s = getAiHuntStore();
  const list = Array.isArray(s.rankingSnapshots) ? s.rankingSnapshots : [];
  return list.slice(0, Math.max(1, Math.min(MAX_RANKING_SNAPSHOTS, limit)));
}

export function markVerificationSucceeded(): void {
  const s = getAiHuntStore();
  s.lastSuccessfulVerificationAt = new Date().toISOString();
  scheduleAiHuntPersist();
}

export function createJob(
  type: AiHuntJobStatus["type"],
  progressMessage: string
): AiHuntJobStatus {
  const s = getAiHuntStore();
  const job: AiHuntJobStatus = {
    id: `job_${type}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    type,
    status: "running",
    startedAt: new Date().toISOString(),
    completedAt: null,
    progressMessage,
    error: null,
  };
  s.jobs.unshift(job);
  if (s.jobs.length > MAX_JOBS) {
    s.jobs = s.jobs.slice(0, MAX_JOBS);
  }
  scheduleAiHuntPersist();
  return job;
}

export function updateJob(
  id: string,
  patch: Partial<Pick<AiHuntJobStatus, "status" | "progressMessage" | "error" | "resultSummary" | "completedAt">>
): AiHuntJobStatus | null {
  const s = getAiHuntStore();
  const job = s.jobs.find((j) => j.id === id);
  if (!job) return null;
  Object.assign(job, patch);
  scheduleAiHuntPersist();
  return job;
}

export function getUserManualOverride(userId: string | undefined | null, task: AiHuntTaskType): string | null {
  const s = getAiHuntStore();
  if (userId && s.userOverridesByUser[userId]?.[task]) {
    return s.userOverridesByUser[userId][task];
  }
  return s.taskAssignments[task]?.manualOverrideModelKey || null;
}

export function setUserManualOverride(
  userId: string | undefined | null,
  task: AiHuntTaskType,
  modelKey: string | null
): void {
  const s = getAiHuntStore();
  if (userId) {
    if (!s.userOverridesByUser[userId]) s.userOverridesByUser[userId] = {};
    if (modelKey) s.userOverridesByUser[userId][task] = modelKey;
    else delete s.userOverridesByUser[userId][task];
  } else {
    const a = getTaskAssignment(task);
    a.manualOverrideModelKey = modelKey;
    a.updatedAt = new Date().toISOString();
    s.taskAssignments[task] = a;
  }
  scheduleAiHuntPersist();
}

export interface MemorySearchQuery {
  q?: string;
  task?: AiHuntTaskType;
  provider?: AiHuntProvider;
  modelKey?: string;
  videoCategory?: AiHuntVideoCategory;
  sinceIso?: string;
  userId?: string | null;
  limit?: number;
}

export function searchAiHuntMemory(query: MemorySearchQuery = {}) {
  const s = getAiHuntStore();
  const qLower = (query.q || "").trim().toLowerCase();
  const limit = Math.max(1, Math.min(200, query.limit ?? 50));
  const sinceMs = query.sinceIso ? Date.parse(query.sinceIso) : 0;

  const matchesTime = (iso?: string | null) => {
    if (!sinceMs || Number.isNaN(sinceMs)) return true;
    if (!iso) return false;
    return Date.parse(iso) >= sinceMs;
  };

  const research = s.researchMemory
    .filter((r) => {
      if (query.provider && r.provider !== query.provider) return false;
      if (query.modelKey && r.recordId !== query.modelKey && `${r.provider}::${r.modelId}` !== query.modelKey) return false;
      if (!matchesTime(r.retrievedAt)) return false;
      if (qLower && !`${r.modelId} ${r.summary} ${r.sourceTitle}`.toLowerCase().includes(qLower)) return false;
      return true;
    })
    .slice(0, limit);

  const experiments = s.benchmarkRuns
    .filter((b) => {
      // Isolate user-specific benchmark runs unless shared/system
      if (b.ownerUserId && query.userId && b.ownerUserId !== query.userId) return false;
      if (query.task && b.task !== query.task) return false;
      if (query.videoCategory && b.videoCategory !== "all" && b.videoCategory !== query.videoCategory) return false;
      if (query.modelKey && b.candidateModelKey !== query.modelKey && b.championModelKey !== query.modelKey) return false;
      if (query.provider && !b.candidateModelKey.startsWith(`${query.provider}::`)) return false;
      if (!matchesTime(b.completedAt || b.startedAt)) return false;
      if (qLower && !`${b.task} ${b.candidateModelKey} ${b.summary.reason}`.toLowerCase().includes(qLower)) return false;
      return true;
    })
    .slice(0, limit);

  const decisions = s.decisionMemory
    .filter((d) => {
      if (d.userId && query.userId && d.userId !== query.userId) return false;
      if (query.task && d.task !== query.task) return false;
      if (query.videoCategory && d.videoCategory !== query.videoCategory) return false;
      if (query.modelKey && d.selectedModelKey !== query.modelKey) return false;
      if (query.provider && !(d.selectedModelKey || "").startsWith(`${query.provider}::`)) return false;
      if (!matchesTime(d.createdAt)) return false;
      if (qLower && !`${d.task} ${d.selectedModelKey || ""} ${d.rationale}`.toLowerCase().includes(qLower)) return false;
      return true;
    })
    .slice(0, limit);

  const feedback = s.feedbackMemory
    .filter((f) => {
      // Enforce strict per-user isolation for private feedback unless opted-in to aggregated learning
      if (f.userId && query.userId && f.userId !== query.userId && !f.allowSharedAggregatedLearning) {
        return false;
      }
      if (query.task && f.task !== query.task) return false;
      if (query.videoCategory && f.videoCategory && f.videoCategory !== query.videoCategory) return false;
      if (query.modelKey && f.modelKey !== query.modelKey) return false;
      if (!matchesTime(f.createdAt)) return false;
      if (qLower && !`${f.task} ${f.modelKey} ${f.comment} ${f.issueTags.join(" ")}`.toLowerCase().includes(qLower)) return false;
      return true;
    })
    .slice(0, limit);

  const evolution = s.evolutionHistory
    .filter((e) => {
      if (query.task && e.task !== query.task) return false;
      if (query.modelKey && e.fromModelKey !== query.modelKey && e.toModelKey !== query.modelKey) return false;
      if (!matchesTime(e.timestamp)) return false;
      if (qLower && !`${e.task} ${e.eventType} ${e.reason} ${e.toModelKey || ""}`.toLowerCase().includes(qLower)) return false;
      return true;
    })
    .slice(0, limit);

  const failures = s.benchmarkRuns
    .filter(
      (b) =>
        (b.status === "failed" || b.summary.candidateFailureRate > 0) &&
        (!b.ownerUserId || !query.userId || b.ownerUserId === query.userId) &&
        (!query.task || b.task === query.task) &&
        (!query.modelKey || b.candidateModelKey === query.modelKey)
    )
    .slice(0, limit);

  const performance = Object.values(s.performanceMemory)
    .filter((p) => {
      if (query.task && p.task !== query.task) return false;
      if (query.provider && p.provider !== query.provider) return false;
      if (query.modelKey && p.modelKey !== query.modelKey) return false;
      if (qLower && !`${p.task} ${p.modelId} ${p.provider}`.toLowerCase().includes(qLower)) return false;
      return true;
    })
    .sort((a, b) => b.avgQuality - a.avgQuality)
    .slice(0, limit);

  return {
    research,
    experiments,
    performance,
    decisions,
    feedback,
    failures,
    evolution,
    totals: {
      research: s.researchMemory.length,
      experiments: s.benchmarkRuns.length,
      performance: Object.keys(s.performanceMemory).length,
      decisions: s.decisionMemory.length,
      feedback: s.feedbackMemory.length,
      evolution: s.evolutionHistory.length,
    },
  };
}
