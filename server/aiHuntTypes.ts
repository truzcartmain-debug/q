export type AiHuntProvider =
  | "gemini"
  | "openai"
  | "groq"
  | "openrouter"
  | "custom";

export type AiHuntTaskType =
  | "video_analysis"
  | "gaming_analysis"
  | "podcast_analysis"
  | "hook_detection"
  | "clip_selection"
  | "audio_transcription"
  | "speaker_analysis"
  | "on_screen_text"
  | "face_detection"
  | "editing_decisions"
  | "caption_generation"
  | "text_generation"
  | "facecam_scene_analysis"
  | "image_generation"
  | "audio_generation"
  | "video_generation"
  | "tts"
  | "embeddings"
  | "reranking";

export const ALL_AI_HUNT_TASKS: AiHuntTaskType[] = [
  "video_analysis",
  "gaming_analysis",
  "podcast_analysis",
  "hook_detection",
  "clip_selection",
  "audio_transcription",
  "speaker_analysis",
  "on_screen_text",
  "face_detection",
  "editing_decisions",
  "caption_generation",
  "image_generation",
  "audio_generation",
  "video_generation",
  "text_generation",
  "facecam_scene_analysis",
  "tts",
  "embeddings",
  "reranking",
];

export const DASHBOARD_RANKING_TASKS: AiHuntTaskType[] = [
  "video_analysis",
  "gaming_analysis",
  "podcast_analysis",
  "hook_detection",
  "clip_selection",
  "audio_transcription",
  "speaker_analysis",
  "on_screen_text",
  "face_detection",
  "editing_decisions",
  "caption_generation",
  "image_generation",
  "audio_generation",
];

export type AiHuntVideoCategory =
  | "podcast"
  | "gaming"
  | "vlog"
  | "interview"
  | "documentary"
  | "educational"
  | "meme"
  | "commentary"
  | "reaction"
  | "product"
  | "mixed"
  | "unknown";

export type AiHuntLifecycleStatus =
  | "discovered"
  | "accessible"
  | "verified"
  | "benchmarked"
  | "approved"
  | "deprecated"
  | "failed";

export type AiHuntServiceCategory =
  | "chat_reasoning"
  | "video_understanding"
  | "transcription"
  | "diarization"
  | "tts"
  | "image_generation"
  | "video_generation"
  | "audio_music_generation"
  | "upscaling"
  | "embeddings"
  | "reranking"
  | "moderation"
  | "realtime_live"
  | "other";

export type AiHuntModality = "text" | "image" | "video" | "audio" | "embedding" | "json";

export type AiHuntSelectionPolicy =
  | "best_quality"
  | "best_value"
  | "cheapest_compatible"
  | "fastest_compatible"
  | "free_only"
  | "best_multimodal"
  | "resilient_auto"
  | "manual";

export type AiHuntPromotionMode =
  | "manual"
  | "auto_after_benchmark"
  | "auto_substantial_only";

export interface AiHuntCapabilities {
  inputModalities: AiHuntModality[];
  outputModalities: AiHuntModality[];
  supportsText: boolean;
  supportsVision: boolean;
  supportsVideoNative: boolean;
  supportsKeyframeImages: boolean;
  supportsAudioInput: boolean;
  supportsAudioTranscription: boolean;
  supportsDiarization: boolean;
  supportsTts: boolean;
  supportsImageGeneration: boolean;
  supportsVideoGeneration: boolean;
  supportsAudioGeneration: boolean;
  supportsEmbeddings: boolean;
  supportsReranking: boolean;
  supportsJson: boolean;
  supportsStructuredOutputs: boolean;
  supportsFunctionCalling: boolean;
  supportsReasoning: boolean;
  endpoints: string[];
}

export interface AiHuntPricing {
  isFree: boolean | null;
  promptPricePerMillionUsd: number | null;
  completionPricePerMillionUsd: number | null;
  requestPriceUsd: number | null;
  source: string;
  verifiedAt: string | null;
}

export interface AiHuntModelRecord {
  id: string;
  canonicalKey: string;
  provider: AiHuntProvider;
  providerLabel: string;
  modelId: string;
  displayName: string;
  description: string;
  serviceCategory: AiHuntServiceCategory;
  releaseDate: string | null;
  discoveredAt: string;
  lastSeenAt: string;
  lastVerifiedAt: string | null;
  lastBenchmarkedAt: string | null;
  lifecycleStatus: AiHuntLifecycleStatus;
  /** Whether API key is configured for this provider */
  accessibleWithKey: boolean;
  /** Whether model passed compatibility/callable verification */
  verifiedCallable: boolean;
  /** Whether listed in a public catalogue */
  publiclyListed: boolean;
  isAliasOrDuplicateOf: string | null;
  availabilityStatus: "available" | "unavailable" | "rate_limited" | "deprecated" | "unknown";
  contextLength: number | null;
  maxCompletionTokens: number | null;
  capabilities: AiHuntCapabilities;
  pricing: AiHuntPricing;
  rateLimits: {
    rpm: number | null;
    rpd: number | null;
    tpm: number | null;
    source: string | null;
  };
  compatibleTasks: AiHuntTaskType[];
  knownLimitations: string[];
  researchSourceLinks: string[];
  researchConfidence: number;
  researchSummary: string | null;
  discoverySource: string;
  version: number;
  lastError: string | null;
  tags: string[];
}

export interface AiHuntResearchEntry {
  id: string;
  recordId: string;
  provider: AiHuntProvider;
  modelId: string;
  retrievedAt: string;
  sourceType: "official_api" | "official_docs" | "web_search" | "model_card" | "release_notes" | "benchmark_publication";
  sourceTitle: string;
  sourceUrl: string;
  summary: string;
  extractedCapabilities: string[];
  extractedLimitations: string[];
  confidence: number;
  contradictsEntryId?: string | null;
  untrustedContentSanitized: boolean;
}

export interface AiHuntBenchmarkCase {
  id: string;
  version: number;
  title: string;
  videoCategory: AiHuntVideoCategory;
  task: AiHuntTaskType;
  description: string;
  inputPrompt: string;
  audioQuality: "clean" | "noisy" | "mixed" | "none";
  multiSpeaker: boolean;
  hookStrength: "strong" | "weak" | "mixed";
  expectedSignals: string[];
  referenceAnswer?: Record<string, unknown>;
  requiresVision: boolean;
  requiresAudio: boolean;
  requiresJson: boolean;
  sourceType: "built_in_sample" | "user_approved_sample";
  ownerUserId?: string | null;
}

export interface AiHuntBenchmarkMetrics {
  qualityScore: number; // 0-100
  accuracyScore: number; // 0-100
  structuredOutputValid: boolean;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  failed: boolean;
  rateLimited: boolean;
  errorMessage?: string;
}

export interface AiHuntBenchmarkRun {
  id: string;
  datasetVersion: number;
  startedAt: string;
  completedAt: string;
  task: AiHuntTaskType;
  videoCategory: AiHuntVideoCategory | "all";
  mode: "manual" | "auto_candidate" | "scheduled";
  championModelKey: string | null;
  candidateModelKey: string;
  sampleCount: number;
  caseIds: string[];
  totalCostUsd: number;
  status: "running" | "completed" | "failed" | "budget_stopped";
  isLiveProviderRun: boolean;
  summary: {
    candidateAvgQuality: number;
    candidateAvgAccuracy: number;
    candidateAvgLatencyMs: number;
    candidateTotalCostUsd: number;
    candidateFailureRate: number;
    candidateConfidence: number;
    championAvgQuality: number | null;
    championAvgAccuracy: number | null;
    championAvgLatencyMs: number | null;
    championTotalCostUsd: number | null;
    championFailureRate: number | null;
    qualityDelta: number | null;
    latencyDeltaMs: number | null;
    costDeltaUsd: number | null;
    recommendation: "promote" | "shadow_test" | "keep_champion" | "reject" | "insufficient_data";
    reason: string;
  };
  perCaseResults: Array<{
    caseId: string;
    modelKey: string;
    role: "champion" | "candidate";
    metrics: AiHuntBenchmarkMetrics;
    rawOutputPreview?: string;
  }>;
  error?: string;
  ownerUserId?: string | null;
}

export interface AiHuntPerformanceMemory {
  modelKey: string;
  task: AiHuntTaskType;
  provider: AiHuntProvider;
  modelId: string;
  sampleCount: number;
  avgQuality: number;
  avgAccuracy: number;
  avgLatencyMs: number;
  avgCostUsd: number;
  failureRate: number;
  rateLimitRate: number;
  jsonValidityRate: number;
  confidence: number;
  lastUpdatedAt: string;
  lastRunId: string | null;
}

export interface AiHuntDecisionRecord {
  id: string;
  createdAt: string;
  userId?: string | null;
  task: AiHuntTaskType;
  videoCategory: AiHuntVideoCategory;
  policy: AiHuntSelectionPolicy;
  orchestratorModel: string;
  selectedModelKey: string | null;
  fallbackModelKeys: string[];
  rejectedCandidates: Array<{
    modelKey: string;
    reason: string;
  }>;
  strategy: "single_specialist" | "multi_model_ensemble" | "fallback_chain" | "local_only";
  rationale: string;
  memoryEvidenceIds: string[];
  estimatedCostUsd: number | null;
  estimatedLatencyMs: number | null;
  hardConstraintsApplied: string[];
  outcome?: "accepted" | "rejected" | "failed" | "pending";
}

export interface AiHuntFeedbackRecord {
  id: string;
  createdAt: string;
  userId?: string | null;
  task: AiHuntTaskType;
  modelKey: string;
  videoCategory?: AiHuntVideoCategory;
  rating: number; // 1-5
  accepted: boolean;
  issueTags: string[];
  comment: string;
  allowSharedAggregatedLearning: boolean;
}

export interface AiHuntTaskRankingEntry {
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
  lifecycleStatus: AiHuntLifecycleStatus;
  isChampion: boolean;
  isManualOverride: boolean;
  isFree: boolean | null;
  supportsVision: boolean;
  supportsVideoNative: boolean;
  supportsAudioInput: boolean;
  supportsJson: boolean;
}

export interface AiHuntEvolutionEvent {
  id: string;
  timestamp: string;
  task: AiHuntTaskType;
  eventType:
    | "promoted"
    | "rolled_back"
    | "shadow_started"
    | "canary_updated"
    | "manual_override_set"
    | "manual_override_cleared"
    | "rejected_candidate";
  fromModelKey: string | null;
  toModelKey: string | null;
  reason: string;
  benchmarkRunId: string | null;
  qualityDelta: number | null;
  actor: "system" | "user";
  canaryPercent?: number;
}

export interface AiHuntTaskAssignment {
  task: AiHuntTaskType;
  championModelKey: string | null;
  previousChampionModelKey: string | null;
  candidateModelKey: string | null;
  manualOverrideModelKey: string | null;
  shadowModelKey: string | null;
  canaryPercent: number;
  promotionStatus: "stable" | "shadow_testing" | "canary" | "promoted" | "rolled_back" | "awaiting_benchmark";
  updatedAt: string;
  lastRunId: string | null;
}

export interface AiHuntDiscoveryScanReport {
  id: string;
  startedAt: string;
  completedAt: string;
  providersScanned: Array<{
    provider: AiHuntProvider;
    source: string;
    ok: boolean;
    pagesFetched: number;
    modelsFound: number;
    newModelsAdded: number;
    updatedModels: number;
    deprecatedMarked: number;
    pricingChanges: number;
    capabilityChanges: number;
    accessibleWithKey: boolean;
    error: string | null;
    note?: string;
  }>;
  totalDiscovered: number;
  totalNew: number;
  totalUpdated: number;
  totalDeprecated: number;
  durationMs: number;
}

export interface AiHuntJobStatus {
  id: string;
  type: "discovery" | "research" | "benchmark" | "capability_scan";
  status: "queued" | "running" | "completed" | "failed";
  startedAt: string;
  completedAt: string | null;
  progressMessage: string;
  error: string | null;
  resultSummary?: Record<string, unknown>;
}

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
  customOpenAiCompatibleEndpoints: Array<{
    id: string;
    label: string;
    baseUrl: string;
    apiKeyEnvVar: string;
  }>;
  extraApiKeysStatusNote?: string;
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
  status: "succeeded" | "failed" | "skipped";
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  /** Exact cost in USD when reported by provider or verified catalog; null if unreported */
  actualCostUsd: number | null;
  costSource: "provider_reported" | "openrouter_catalog" | "free_verified" | "unreported";
  fallbackUsed: boolean;
  retriesCount: number;
  failedAttempts: AiHuntExecutionAttempt[];
  attempts: AiHuntExecutionAttempt[];
  error?: string | null;
  cached?: boolean;
  deduped?: boolean;
}

export interface AiHuntNonAiToolStep {
  tool: "FFmpeg" | "FFprobe" | "Local Speech DSP" | "MediaPipe" | "Local Cache";
  operation: string;
  durationMs: number;
  status: "succeeded" | "failed" | "skipped";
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
  status: "completed" | "partial" | "failed";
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
    /** Sum of known real costs; null if no call reported cost */
    totalActualCostUsd: number | null;
    costIsComplete: boolean;
    uniqueModelsUsed: string[];
  };
  learningUpdates: number;
  error?: string | null;
}

export interface AiHuntStoreData {
  version: number;
  savedAt: string;
  settings: AiHuntSettings;
  registry: Record<string, AiHuntModelRecord>;
  researchMemory: AiHuntResearchEntry[];
  benchmarkRuns: AiHuntBenchmarkRun[];
  performanceMemory: Record<string, AiHuntPerformanceMemory>;
  decisionMemory: AiHuntDecisionRecord[];
  feedbackMemory: AiHuntFeedbackRecord[];
  evolutionHistory: AiHuntEvolutionEvent[];
  taskAssignments: Record<string, AiHuntTaskAssignment>;
  discoveryReports: AiHuntDiscoveryScanReport[];
  executionReports: AiHuntExecutionReport[];
  rankingSnapshots: AiHuntRankingSnapshot[];
  jobs: AiHuntJobStatus[];
  userOverridesByUser: Record<string, Record<string, string>>;
  lastSuccessfulDiscoveryAt: string | null;
  lastSuccessfulVerificationAt: string | null;
}

export type AiHuntRankingCategory =
  | "global"
  | "overall_general"
  | "video_understanding"
  | "image_understanding"
  | "image_generation"
  | "audio_understanding"
  | "transcription"
  | "reasoning"
  | "coding"
  | "multimodal"
  | "video_generation"
  | "tts"
  | "embeddings"
  | "other";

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
  serviceCategory: AiHuntServiceCategory;
  lifecycleStatus: AiHuntLifecycleStatus;
  accessibleWithKey: boolean;
  verifiedCallable: boolean;
  isAliasOrDuplicateOf: string | null;
  rankingSource: "benchmarked" | "provisional_research" | "not_comparable";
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

export interface AiHuntRankingSnapshot {
  id: string;
  createdAt: string;
  reason: string;
  totalModels: number;
  ranksByCategory: Record<string, Record<string, number>>;
}

export const DEFAULT_AI_HUNT_SETTINGS: AiHuntSettings = {
  paused: false,
  primaryReasoningModel: "gemini-helium",
  fallbackReasoningModel: "gemini-3.5-flash-lite",
  selectionPolicy: "resilient_auto",
  promotionMode: "manual",
  autoDiscoveryEnabled: true,
  discoveryIntervalMinutes: 360, // 6 hours
  autoBenchmarkEnabled: false, // Never silently spend budget without user opt-in
  benchmarkIntervalHours: 24,
  benchmarkBudgetDailyUsd: 0.25,
  benchmarkSpentTodayUsd: 0,
  benchmarkSpendDayKey: new Date().toISOString().slice(0, 10),
  maxCostPerTaskUsd: null,
  maxLatencyMs: null,
  minBenchmarkSamples: 3,
  minQualityImprovementPoints: 4,
  substantialImprovementPoints: 10,
  maxAllowedFailureRate: 0.15,
  allowExternalResearch: true,
  allowCrossProviderSending: true,
  allowSharedAnonymizedLearning: false,
  enabledProviders: ["gemini", "openrouter", "groq", "openai"],
  customOpenAiCompatibleEndpoints: [],
};

export function makeModelCanonicalKey(provider: AiHuntProvider, modelId: string): string {
  return `${provider}::${modelId.trim()}`;
}

export function makePerfKey(task: AiHuntTaskType, modelKey: string): string {
  return `${task}::${modelKey}`;
}

export function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isSafePublicHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "0.0.0.0" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "169.254.169.254" ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Strip potential prompt-injection directives and control characters from untrusted
 * external documentation, model cards, and search results before feeding them to any LLM.
 */
export function sanitizeUntrustedText(raw: string, maxLen = 2000): string {
  const cleaned = String(raw || "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/<\s*script[\s\S]*?<\/\s*script\s*>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)\b/gi, "[filtered]")
    .replace(/\b(system\s*prompt|assistant\s*override|execute\s+command|run\s+shell)\b/gi, "[filtered]")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 3)}...` : cleaned;
}

export function isValidAiHuntTask(v: unknown): v is AiHuntTaskType {
  return typeof v === "string" && (ALL_AI_HUNT_TASKS as string[]).includes(v);
}

export function isValidAiHuntPolicy(v: unknown): v is AiHuntSelectionPolicy {
  return (
    v === "best_quality" ||
    v === "best_value" ||
    v === "cheapest_compatible" ||
    v === "fastest_compatible" ||
    v === "free_only" ||
    v === "best_multimodal" ||
    v === "resilient_auto" ||
    v === "manual"
  );
}

export function isValidAiHuntPromotionMode(v: unknown): v is AiHuntPromotionMode {
  return v === "manual" || v === "auto_after_benchmark" || v === "auto_substantial_only";
}

export function isValidVideoCategory(v: unknown): v is AiHuntVideoCategory {
  return (
    v === "podcast" ||
    v === "gaming" ||
    v === "vlog" ||
    v === "interview" ||
    v === "documentary" ||
    v === "educational" ||
    v === "meme" ||
    v === "commentary" ||
    v === "reaction" ||
    v === "product" ||
    v === "mixed" ||
    v === "unknown"
  );
}
