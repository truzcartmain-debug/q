const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export type AiHuntProvider = 'gemini' | 'openai' | 'groq' | 'openrouter' | 'custom';
export type AiHuntSelectionPolicy =
  | 'best_quality'
  | 'best_value'
  | 'cheapest_compatible'
  | 'fastest_compatible'
  | 'free_only'
  | 'best_multimodal'
  | 'resilient_auto'
  | 'manual';
export type AiHuntPromotionMode = 'manual' | 'auto_after_benchmark' | 'auto_substantial_only';

export interface AiHuntSettings {
  paused: boolean;
  primaryReasoningModel: string;
  fallbackReasoningModel: string;
  selectionPolicy: AiHuntSelectionPolicy;
  promotionMode: AiHuntPromotionMode;
  autoDiscoveryEnabled: boolean;
  discoveryIntervalMinutes: number;
  autoBenchmarkEnabled: boolean;
  benchmarkIntervalHours: number;
  benchmarkBudgetDailyUsd: number;
  benchmarkSpentTodayUsd: number;
  benchmarkSpendDayKey: string;
  maxCostPerTaskUsd: number | null;
  maxLatencyMs: number | null;
  minBenchmarkSamples: number;
  minQualityImprovementPoints: number;
  substantialImprovementPoints: number;
  maxAllowedFailureRate: number;
  allowExternalResearch: boolean;
  allowCrossProviderSending: boolean;
  allowSharedAnonymizedLearning: boolean;
  enabledProviders: AiHuntProvider[];
}

export interface AiHuntModelRecord {
  id: string;
  canonicalKey: string;
  provider: AiHuntProvider;
  providerLabel: string;
  modelId: string;
  displayName: string;
  description: string;
  serviceCategory: string;
  releaseDate: string | null;
  discoveredAt: string;
  lastSeenAt: string;
  lastVerifiedAt: string | null;
  lastBenchmarkedAt: string | null;
  lifecycleStatus: 'discovered' | 'accessible' | 'verified' | 'benchmarked' | 'approved' | 'deprecated' | 'failed';
  accessibleWithKey: boolean;
  verifiedCallable: boolean;
  isAliasOrDuplicateOf: string | null;
  availabilityStatus: string;
  contextLength: number | null;
  capabilities: {
    inputModalities: string[];
    outputModalities: string[];
    supportsVision: boolean;
    supportsVideoNative: boolean;
    supportsAudioInput: boolean;
    supportsAudioTranscription: boolean;
    supportsTts: boolean;
    supportsJson: boolean;
    supportsStructuredOutputs: boolean;
    supportsReasoning: boolean;
  };
  pricing: {
    isFree: boolean | null;
    promptPricePerMillionUsd: number | null;
    completionPricePerMillionUsd: number | null;
    source: string;
  };
  compatibleTasks: string[];
  knownLimitations: string[];
  researchConfidence: number;
  researchSummary: string | null;
  lastError: string | null;
}

export interface AiHuntOverviewResponse {
  ok: boolean;
  storeHealth: { healthy: boolean; error: string | null; pathConfigured: boolean };
  settings: AiHuntSettings;
  scheduler: {
    active: boolean;
    paused: boolean;
    autoDiscoveryEnabled: boolean;
    discoveryIntervalMinutes: number;
    lastSchedulerTickAt: string | null;
    jobRunning: boolean;
  };
  researchAdapter: {
    allowExternalResearch: boolean;
    externalSearchConfigured: boolean;
    officialApiProviders: string[];
  };
  remainingBenchmarkBudgetUsd: number;
  counts: {
    discovered: number;
    accessible: number;
    verified: number;
    benchmarked: number;
    approved: number;
    deprecated: number;
    failed: number;
    freeModels: number;
    aliases: number;
    byProvider: Record<string, number>;
    byModality: Record<string, number>;
    byServiceCategory: Record<string, number>;
  };
  activeChampionsCount: number;
  manualOverridesCount: number;
  shadowTestsCount: number;
  recentJobs: Array<{
    id: string;
    type: string;
    status: string;
    startedAt: string;
    completedAt: string | null;
    progressMessage: string;
    error: string | null;
  }>;
  recentDecisions: Array<{
    id: string;
    createdAt: string;
    task: string;
    videoCategory: string;
    policy: string;
    orchestratorModel: string;
    selectedModelKey: string | null;
    rationale: string;
  }>;
  recentBenchmarks: AiHuntBenchmarkRun[];
  recentExecutions: AiHuntExecutionReport[];
  executionReportsCount: number;
  lastDiscoveryReport: {
    id: string;
    completedAt: string;
    totalDiscovered: number;
    totalNew: number;
    totalUpdated: number;
    totalDeprecated: number;
    durationMs: number;
    providersScanned: Array<{
      provider: string;
      source: string;
      ok: boolean;
      pagesFetched: number;
      modelsFound: number;
      newModelsAdded: number;
      updatedModels: number;
      accessibleWithKey: boolean;
      error: string | null;
    }>;
  } | null;
  lastSuccessfulDiscoveryAt: string | null;
  lastSuccessfulVerificationAt: string | null;
  tasks: string[];
  allTasks: string[];
  providerKeyStatus: Record<string, boolean>;
}

export interface AiHuntRankingEntry {
  modelKey: string;
  provider: AiHuntProvider;
  modelId: string;
  displayName: string;
  rank: number;
  compositeScore: number;
  qualityScore: number | null;
  latencyMs: number | null;
  costUsd: number | null;
  failureRate: number | null;
  confidence: number;
  sampleCount: number;
  lifecycleStatus: string;
  isChampion: boolean;
  isManualOverride: boolean;
  isFree: boolean | null;
  supportsVision: boolean;
  supportsVideoNative: boolean;
  supportsAudioInput: boolean;
  supportsJson: boolean;
}

export interface AiHuntBenchmarkRun {
  id: string;
  completedAt: string;
  task: string;
  videoCategory: string;
  championModelKey: string | null;
  candidateModelKey: string;
  sampleCount: number;
  totalCostUsd: number;
  status: string;
  summary: {
    candidateAvgQuality: number;
    candidateAvgLatencyMs: number;
    candidateFailureRate: number;
    championAvgQuality: number | null;
    qualityDelta: number | null;
    recommendation: string;
    reason: string;
  };
}

export interface AiHuntTaskAssignment {
  task: string;
  championModelKey: string | null;
  previousChampionModelKey: string | null;
  candidateModelKey: string | null;
  manualOverrideModelKey: string | null;
  shadowModelKey: string | null;
  canaryPercent: number;
  promotionStatus: string;
  updatedAt: string;
}

export interface AiHuntEvolutionEvent {
  id: string;
  timestamp: string;
  task: string;
  eventType: string;
  fromModelKey: string | null;
  toModelKey: string | null;
  reason: string;
  actor: string;
  qualityDelta: number | null;
}

export interface AiHuntExecutionAttempt {
  model: string;
  provider: string;
  ok: boolean;
  status?: number;
  errorKind?: string;
  error?: string;
}

export interface AiHuntExecutionTaskEntry {
  task: string;
  selectedModel: string | null;
  providerUsed: string | null;
  selectionReason: string;
  status: 'succeeded' | 'failed' | 'skipped';
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  actualCostUsd: number | null;
  costSource: 'provider_reported' | 'openrouter_catalog' | 'free_verified' | 'unreported';
  fallbackUsed: boolean;
  retriesCount: number;
  failedAttempts: AiHuntExecutionAttempt[];
  attempts: AiHuntExecutionAttempt[];
  error?: string | null;
  cached?: boolean;
  deduped?: boolean;
}

export interface AiHuntNonAiToolStep {
  tool: 'FFmpeg' | 'FFprobe' | 'Local Speech DSP' | 'MediaPipe' | 'Local Cache';
  operation: string;
  durationMs: number;
  status: 'succeeded' | 'failed' | 'skipped';
  details?: string;
}

export interface AiHuntExecutionReport {
  id: string;
  projectId: string;
  projectTitle: string;
  ownerUserId?: string | null;
  aiMode: string;
  videoMode: string;
  videoDurationSec: number | null;
  status: 'completed' | 'partial' | 'failed';
  startedAt: string;
  completedAt: string;
  totalDurationMs: number;
  discoveryNote: string | null;
  orchestratorDecisions: Array<{
    task: string;
    recommendedModelKey: string | null;
    reason: string;
    orchestratorUsed: string;
  }>;
  tasks: AiHuntExecutionTaskEntry[];
  nonAiTools: AiHuntNonAiToolStep[];
  totals: {
    totalAiCalls: number;
    totalSucceeded: number;
    totalFailed: number;
    totalFallbacks: number;
    totalRetries: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalActualCostUsd: number | null;
    costIsComplete: boolean;
    uniqueModelsUsed: string[];
  };
  learningUpdates: number;
  error?: string | null;
}

export const aiHuntApi = {
  getOverview: () => requestJson<AiHuntOverviewResponse>('/api/ai-hunt/overview'),

  getRegistry: (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    return requestJson<{
      ok: boolean;
      total: number;
      items: AiHuntModelRecord[];
      counts: AiHuntOverviewResponse['counts'];
    }>(`/api/ai-hunt/registry${qs ? `?${qs}` : ''}`);
  },

  runDiscovery: (providers?: AiHuntProvider[]) =>
    requestJson<{ ok: boolean; report: AiHuntOverviewResponse['lastDiscoveryReport'] }>(
      '/api/ai-hunt/discover',
      { method: 'POST', body: JSON.stringify({ providers }) }
    ),

  verifyModel: (canonicalKey: string) =>
    requestJson<{ ok: boolean; verified: boolean; reason: string; model: AiHuntModelRecord | null }>(
      '/api/ai-hunt/verify',
      { method: 'POST', body: JSON.stringify({ canonicalKey }) }
    ),

  getResearch: (q = '') =>
    requestJson<{
      ok: boolean;
      adapter: AiHuntOverviewResponse['researchAdapter'];
      entries: Array<{
        id: string;
        recordId: string;
        provider: string;
        modelId: string;
        retrievedAt: string;
        sourceType: string;
        sourceTitle: string;
        sourceUrl: string;
        summary: string;
        extractedCapabilities: string[];
        extractedLimitations: string[];
        confidence: number;
        contradictsEntryId?: string | null;
      }>;
    }>(`/api/ai-hunt/research${q ? `?q=${encodeURIComponent(q)}` : ''}`),

  searchExternalDocs: (query: string) =>
    requestJson<{
      ok: boolean;
      configured: boolean;
      provider: string;
      results: Array<{ title: string; url: string; snippet: string }>;
      error: string | null;
    }>('/api/ai-hunt/research/search', { method: 'POST', body: JSON.stringify({ query }) }),

  ingestResearchUrl: (canonicalKey: string, url: string) =>
    requestJson<{ ok: boolean; error?: string }>('/api/ai-hunt/research/url', {
      method: 'POST',
      body: JSON.stringify({ canonicalKey, url }),
    }),

  getTaskRankings: (task: string, policy?: AiHuntSelectionPolicy, includeInaccessible = true) =>
    requestJson<{ ok: boolean; task: string; rankings: AiHuntRankingEntry[] }>(
      `/api/ai-hunt/rankings?task=${encodeURIComponent(task)}${policy ? `&policy=${encodeURIComponent(policy)}` : ''}&includeInaccessible=${includeInaccessible}`
    ),

  recommend: (payload: {
    task: string;
    videoCategory: string;
    policy?: AiHuntSelectionPolicy;
    useLiveReasoning?: boolean;
  }) =>
    requestJson<{
      ok: boolean;
      orchestratorUsed: string;
      usedLiveReasoning: boolean;
      liveReasoningNote?: string;
      selectedModel: AiHuntModelRecord | null;
      decision: { rationale: string; rejectedCandidates: Array<{ modelKey: string; reason: string }> };
      plan: { requiredTasks: string[]; optionalTasks: string[]; notes: string };
    }>('/api/ai-hunt/recommend', { method: 'POST', body: JSON.stringify(payload) }),

  getBenchmarks: () =>
    requestJson<{
      ok: boolean;
      dataset: Array<{
        id: string;
        title: string;
        videoCategory: string;
        task: string;
        audioQuality: string;
        multiSpeaker: boolean;
        hookStrength: string;
      }>;
      runs: AiHuntBenchmarkRun[];
      remainingBudgetUsd: number;
      spentTodayUsd: number;
      dailyBudgetUsd: number;
    }>('/api/ai-hunt/benchmarks'),

  runBenchmark: (payload: {
    task: string;
    candidateModelKey: string;
    championModelKey?: string;
    videoCategory?: string;
    maxCases?: number;
  }) =>
    requestJson<{ ok: boolean; run: AiHuntBenchmarkRun; evolution: { action: string; reason: string } }>(
      '/api/ai-hunt/benchmarks/run',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getMemory: (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    return requestJson<{
      ok: boolean;
      research: Array<{ id: string; modelId: string; sourceTitle: string; summary: string; retrievedAt: string }>;
      experiments: AiHuntBenchmarkRun[];
      performance: Array<{
        modelKey: string;
        task: string;
        sampleCount: number;
        avgQuality: number;
        avgLatencyMs: number;
        avgCostUsd: number;
        failureRate: number;
        confidence: number;
      }>;
      decisions: Array<{
        id: string;
        createdAt: string;
        task: string;
        policy: string;
        selectedModelKey: string | null;
        rationale: string;
      }>;
      feedback: Array<{
        id: string;
        createdAt: string;
        task: string;
        modelKey: string;
        rating: number;
        comment: string;
        allowSharedAggregatedLearning: boolean;
      }>;
      evolution: AiHuntEvolutionEvent[];
      totals: Record<string, number>;
    }>(`/api/ai-hunt/memory${qs ? `?${qs}` : ''}`);
  },

  submitFeedback: (payload: {
    task: string;
    modelKey: string;
    rating: number;
    comment: string;
    allowSharedAggregatedLearning: boolean;
  }) => requestJson<{ ok: boolean }>('/api/ai-hunt/feedback', { method: 'POST', body: JSON.stringify(payload) }),

  getEvolution: () =>
    requestJson<{
      ok: boolean;
      assignments: AiHuntTaskAssignment[];
      history: AiHuntEvolutionEvent[];
      activeChampionsCount: number;
      manualOverridesCount: number;
      shadowTestsCount: number;
    }>('/api/ai-hunt/evolution'),

  promote: (task: string, modelKey: string, reason = 'Promoted from AI Hunt dashboard.') =>
    requestJson<{ ok: boolean }>('/api/ai-hunt/promote', {
      method: 'POST',
      body: JSON.stringify({ task, modelKey, reason }),
    }),

  rollback: (task: string) =>
    requestJson<{ ok: boolean }>('/api/ai-hunt/rollback', {
      method: 'POST',
      body: JSON.stringify({ task }),
    }),

  setOverride: (task: string, modelKey: string | null) =>
    requestJson<{ ok: boolean }>('/api/ai-hunt/override', {
      method: 'POST',
      body: JSON.stringify({ task, modelKey }),
    }),

  updateSettings: (patch: Partial<AiHuntSettings>) =>
    requestJson<{ ok: boolean; settings: AiHuntSettings }>('/api/ai-hunt/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  pause: () => requestJson<{ ok: boolean; settings: AiHuntSettings }>('/api/ai-hunt/pause', { method: 'POST' }),
  resume: () => requestJson<{ ok: boolean; settings: AiHuntSettings }>('/api/ai-hunt/resume', { method: 'POST' }),

  getExecutions: (params?: { projectId?: string; aiMode?: string; status?: string; limit?: number }) => {
    const search = new URLSearchParams();
    if (params?.projectId) search.set('projectId', params.projectId);
    if (params?.aiMode) search.set('aiMode', params.aiMode);
    if (params?.status) search.set('status', params.status);
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return requestJson<{ ok: boolean; reports: AiHuntExecutionReport[]; total: number }>(
      `/api/ai-hunt/executions${qs ? `?${qs}` : ''}`
    );
  },

  getExecutionById: (id: string) =>
    requestJson<{ ok: boolean; report: AiHuntExecutionReport }>(
      `/api/ai-hunt/executions/${encodeURIComponent(id)}`
    ),

  getLeaderboard: (params: AiHuntLeaderboardQuery = {}) => {
    const search = new URLSearchParams();
    if (params.category) search.set('category', params.category);
    if (params.q) search.set('q', params.q);
    if (params.provider) search.set('provider', params.provider);
    if (params.pricing && params.pricing !== 'all') search.set('pricing', params.pricing);
    if (params.status && params.status !== 'all') search.set('status', params.status);
    if (params.includeDeprecated) search.set('includeDeprecated', 'true');
    if (params.includeAliases) search.set('includeAliases', 'true');
    if (params.sortBy) search.set('sortBy', params.sortBy);
    if (params.sortDir) search.set('sortDir', params.sortDir);
    if (params.page) search.set('page', String(params.page));
    if (params.pageSize) search.set('pageSize', String(params.pageSize));
    const qs = search.toString();
    return requestJson<AiHuntLeaderboardResponse>(
      `/api/ai-hunt/leaderboard${qs ? `?${qs}` : ''}`
    );
  },

  getLeaderboardSnapshots: (limit = 20) =>
    requestJson<{ ok: boolean; snapshots: AiHuntRankingSnapshotSummary[] }>(
      `/api/ai-hunt/leaderboard/snapshots?limit=${limit}`
    ),

  captureLeaderboardSnapshot: (reason = 'Manual snapshot from AI Rankings') =>
    requestJson<{ ok: boolean; snapshot: AiHuntRankingSnapshotSummary }>(
      '/api/ai-hunt/leaderboard/snapshot',
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),
};

export type AiHuntRankingCategory =
  | 'global'
  | 'overall_general'
  | 'video_understanding'
  | 'image_understanding'
  | 'image_generation'
  | 'audio_understanding'
  | 'transcription'
  | 'reasoning'
  | 'coding'
  | 'multimodal'
  | 'video_generation'
  | 'tts'
  | 'embeddings'
  | 'other';

export type AiHuntLeaderboardSortField =
  | 'rank'
  | 'score'
  | 'quality'
  | 'speed'
  | 'cost'
  | 'reliability'
  | 'name';

export interface AiHuntLeaderboardQuery {
  category?: AiHuntRankingCategory;
  q?: string;
  provider?: AiHuntProvider | '';
  pricing?: 'all' | 'free' | 'paid' | 'unknown';
  status?: 'all' | 'approved' | 'benchmarked' | 'verified' | 'accessible' | 'discovered' | 'deprecated' | 'failed';
  includeDeprecated?: boolean;
  includeAliases?: boolean;
  sortBy?: AiHuntLeaderboardSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface AiHuntRankingCategoryMeta {
  id: AiHuntRankingCategory;
  label: string;
  shortLabel: string;
  description: string;
  comparable: boolean;
  mappedTasks: string[];
}

export interface AiHuntLeaderboardEntry {
  rank: number | null;
  previousRank: number | null;
  rankDelta: number | null;
  isNewEntry: boolean;
  modelKey: string;
  provider: AiHuntProvider;
  providerLabel: string;
  modelId: string;
  displayName: string;
  description: string;
  serviceCategory: string;
  lifecycleStatus: 'discovered' | 'accessible' | 'verified' | 'benchmarked' | 'approved' | 'deprecated' | 'failed';
  accessibleWithKey: boolean;
  verifiedCallable: boolean;
  isAliasOrDuplicateOf: string | null;
  rankingSource: 'benchmarked' | 'provisional_research' | 'not_comparable';
  isComparableInView: boolean;
  comparableGroup: string;
  overallScore: number | null;
  qualityScore: number | null;
  provisionalQualityScore: number | null;
  latencyMs: number | null;
  speedScore: number | null;
  costPerTaskUsd: number | null;
  costEfficiencyScore: number | null;
  reliabilityScore: number | null;
  failureRate: number | null;
  sampleCount: number;
  confidence: number;
  researchConfidence: number;
  isFree: boolean | null;
  promptPricePerMillionUsd: number | null;
  completionPricePerMillionUsd: number | null;
  contextLength: number | null;
  releaseDate: string | null;
  discoveredAt: string;
  lastVerifiedAt: string | null;
  lastBenchmarkedAt: string | null;
  isChampion: boolean;
  championTasks: string[];
  isManualOverride: boolean;
  categories: AiHuntRankingCategory[];
  capabilitiesSummary: string[];
}

export interface AiHuntRankingSnapshotSummary {
  id: string;
  createdAt: string;
  reason: string;
  totalModels: number;
  categoriesTracked?: number;
}

export interface AiHuntLeaderboardResponse {
  ok: boolean;
  category: AiHuntRankingCategory;
  categoryMeta: AiHuntRankingCategoryMeta;
  categories: AiHuntRankingCategoryMeta[];
  isComparableView: boolean;
  comparabilityNotice: string | null;
  hasBenchmarkedModels: boolean;
  podium: AiHuntLeaderboardEntry[];
  items: AiHuntLeaderboardEntry[];
  total: number;
  totalAllDiscovered: number;
  page: number;
  pageSize: number;
  totalPages: number;
  categoryCounts: Record<string, number>;
  providerCounts: Record<string, number>;
  statusCounts: Record<string, number>;
  pricingCounts: { free: number; paid: number; unknown: number };
  lastSnapshotAt: string | null;
  previousSnapshotAt: string | null;
  snapshotsCount: number;
  lastDiscoveryAt: string | null;
  recentSnapshots: AiHuntRankingSnapshotSummary[];
}
