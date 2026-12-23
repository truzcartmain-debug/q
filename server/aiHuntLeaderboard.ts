import crypto from "crypto";
import {
  addRankingSnapshot,
  getAiHuntStore,
  getAllRegistryModels,
  getRankingSnapshots,
} from "./aiHuntMemory.ts";
import { estimateModelTaskCostUsd } from "./aiHuntOrchestrator.ts";
import type {
  AiHuntLeaderboardEntry,
  AiHuntModelRecord,
  AiHuntPerformanceMemory,
  AiHuntProvider,
  AiHuntRankingCategory,
  AiHuntRankingSnapshot,
} from "./aiHuntTypes.ts";

export interface RankingCategoryMeta {
  id: AiHuntRankingCategory;
  label: string;
  shortLabel: string;
  description: string;
  comparable: boolean;
  /** Which AI Hunt task scores feed this category when aggregating real benchmark telemetry */
  mappedTasks: string[];
}

export const RANKING_CATEGORIES: RankingCategoryMeta[] = [
  {
    id: "global",
    label: "Global Inventory",
    shortLabel: "Global",
    description: "Every discovered model across all providers. Specialized modalities are grouped separately instead of receiving misleading universal scores.",
    comparable: false,
    mappedTasks: [],
  },
  {
    id: "overall_general",
    label: "Overall LLM",
    shortLabel: "Overall",
    description: "Comparable general-purpose chat, reasoning, and multimodal language models ranked within the same class.",
    comparable: true,
    mappedTasks: ["video_analysis", "hook_detection", "clip_selection", "caption_generation", "editing_decisions", "text_generation"],
  },
  {
    id: "video_understanding",
    label: "Video Understanding",
    shortLabel: "Video",
    description: "Native video and keyframe-capable multimodal models evaluated for temporal scene analysis.",
    comparable: true,
    mappedTasks: ["video_analysis", "gaming_analysis", "podcast_analysis", "facecam_scene_analysis"],
  },
  {
    id: "image_understanding",
    label: "Image Understanding",
    shortLabel: "Vision",
    description: "Vision-capable models for frame inspection, OCR, face/framing context, and visual reasoning.",
    comparable: true,
    mappedTasks: ["face_detection", "facecam_scene_analysis", "video_analysis"],
  },
  {
    id: "image_generation",
    label: "Image Generation",
    shortLabel: "Image Gen",
    description: "Text-to-image and image editing models.",
    comparable: true,
    mappedTasks: ["image_generation"],
  },
  {
    id: "audio_understanding",
    label: "Audio Understanding",
    shortLabel: "Audio",
    description: "Models that accept native audio input for listening, tone, music, or speaker analysis.",
    comparable: true,
    mappedTasks: ["speaker_analysis", "audio_transcription", "audio_generation"],
  },
  {
    id: "transcription",
    label: "Transcription",
    shortLabel: "ASR",
    description: "Speech-to-text models optimized for verbatim transcription and timestamped captions.",
    comparable: true,
    mappedTasks: ["audio_transcription"],
  },
  {
    id: "reasoning",
    label: "Reasoning",
    shortLabel: "Reasoning",
    description: "Models with dedicated reasoning/thinking capabilities or complex planning support.",
    comparable: true,
    mappedTasks: ["editing_decisions", "hook_detection", "clip_selection", "podcast_analysis"],
  },
  {
    id: "coding",
    label: "Coding",
    shortLabel: "Coding",
    description: "Code generation, tool-use, structured output, and software engineering specialist models.",
    comparable: true,
    mappedTasks: ["text_generation", "editing_decisions"],
  },
  {
    id: "multimodal",
    label: "Multimodal",
    shortLabel: "Multimodal",
    description: "Models spanning two or more input modalities (text + image/video/audio).",
    comparable: true,
    mappedTasks: ["video_analysis", "gaming_analysis", "hook_detection", "facecam_scene_analysis"],
  },
  {
    id: "video_generation",
    label: "Video Generation",
    shortLabel: "Video Gen",
    description: "Generative video synthesis models.",
    comparable: true,
    mappedTasks: ["video_generation"],
  },
  {
    id: "tts",
    label: "Text-to-Speech",
    shortLabel: "TTS",
    description: "Voice synthesis and speech generation models.",
    comparable: true,
    mappedTasks: ["tts"],
  },
  {
    id: "embeddings",
    label: "Embeddings",
    shortLabel: "Embeddings",
    description: "Vector embedding and semantic reranking models.",
    comparable: true,
    mappedTasks: ["embeddings", "reranking"],
  },
  {
    id: "other",
    label: "Other Capabilities",
    shortLabel: "Other",
    description: "Moderation, routers, upscalers, realtime live endpoints, and specialized models.",
    comparable: false,
    mappedTasks: [],
  },
];

const CATEGORY_MAP = new Map(RANKING_CATEGORIES.map((c) => [c.id, c]));

export function isValidRankingCategory(v: unknown): v is AiHuntRankingCategory {
  return typeof v === "string" && CATEGORY_MAP.has(v as AiHuntRankingCategory);
}

const CODING_REGEX = /\b(coder?|codex|codestral|devstral|starcoder|wizardcoder|deepseek-coder|qwen.*coder|swe|programming|toolcall)\b/i;
const REASONING_REGEX = /\b(reason|think|o1\b|o3\b|o4\b|r1\b|qwq|intellect|opus|helium|pro\b)\b/i;

export function getComparableGroupLabel(model: AiHuntModelRecord): string {
  switch (model.serviceCategory) {
    case "image_generation":
      return "Image Generation";
    case "video_generation":
      return "Video Generation";
    case "tts":
      return "Text-to-Speech";
    case "transcription":
      return "Transcription (ASR)";
    case "embeddings":
    case "reranking":
      return "Embeddings & Reranking";
    case "audio_music_generation":
      return "Audio & Music Gen";
    case "moderation":
      return "Moderation";
    case "realtime_live":
      return "Realtime / Live";
    case "upscaling":
      return "Upscaling";
    case "other":
      return "Specialized / Other";
    case "video_understanding":
    case "diarization":
    case "chat_reasoning":
    default:
      return "General & Multimodal LLM";
  }
}

export function classifyModelCategories(model: AiHuntModelRecord): AiHuntRankingCategory[] {
  const cats = new Set<AiHuntRankingCategory>();
  const hay = `${model.modelId} ${model.displayName} ${model.description} ${(model.tags || []).join(" ")}`;
  const c = model.capabilities;

  const isNonLlmSpecialist =
    model.serviceCategory === "image_generation" ||
    model.serviceCategory === "video_generation" ||
    model.serviceCategory === "tts" ||
    model.serviceCategory === "embeddings" ||
    model.serviceCategory === "reranking" ||
    model.serviceCategory === "moderation" ||
    model.serviceCategory === "upscaling" ||
    model.serviceCategory === "transcription";

  const isDynamicRouter =
    model.serviceCategory === "other" && /^openrouter\/auto|jev-router/i.test(model.modelId);

  if (!isNonLlmSpecialist && !isDynamicRouter && (model.serviceCategory === "chat_reasoning" || model.serviceCategory === "video_understanding" || c.supportsText)) {
    cats.add("overall_general");
  }

  if (c.supportsVideoNative || c.supportsKeyframeImages || model.serviceCategory === "video_understanding") {
    cats.add("video_understanding");
  }
  if (c.supportsVision || (c.inputModalities || []).includes("image")) {
    cats.add("image_understanding");
  }
  if (c.supportsImageGeneration || model.serviceCategory === "image_generation") {
    cats.add("image_generation");
  }
  if (c.supportsAudioInput || (c.inputModalities || []).includes("audio") || model.serviceCategory === "audio_music_generation") {
    cats.add("audio_understanding");
  }
  if (c.supportsAudioTranscription || model.serviceCategory === "transcription") {
    cats.add("transcription");
  }
  if (c.supportsReasoning || (!isNonLlmSpecialist && !isDynamicRouter && REASONING_REGEX.test(hay))) {
    cats.add("reasoning");
  }
  if (!isNonLlmSpecialist && !isDynamicRouter && CODING_REGEX.test(hay)) {
    cats.add("coding");
  }
  const extraModalities =
    (c.supportsVision ? 1 : 0) +
    (c.supportsVideoNative ? 1 : 0) +
    (c.supportsAudioInput ? 1 : 0);
  if (!isNonLlmSpecialist && !isDynamicRouter && extraModalities >= 1 && c.supportsText) {
    cats.add("multimodal");
  } else if (extraModalities >= 2) {
    cats.add("multimodal");
  }
  if (c.supportsVideoGeneration || model.serviceCategory === "video_generation") {
    cats.add("video_generation");
  }
  if (c.supportsTts || model.serviceCategory === "tts") {
    cats.add("tts");
  }
  if (c.supportsEmbeddings || c.supportsReranking || model.serviceCategory === "embeddings" || model.serviceCategory === "reranking") {
    cats.add("embeddings");
  }
  if (
    cats.size === 0 ||
    isDynamicRouter ||
    model.serviceCategory === "moderation" ||
    model.serviceCategory === "upscaling" ||
    model.serviceCategory === "realtime_live" ||
    model.serviceCategory === "other"
  ) {
    cats.add("other");
  }

  return Array.from(cats);
}

function buildCapabilitiesSummary(model: AiHuntModelRecord): string[] {
  const out: string[] = [];
  const c = model.capabilities;
  if (c.supportsVideoNative) out.push("Native Video");
  else if (c.supportsVision) out.push("Vision");
  if (c.supportsAudioTranscription) out.push("ASR");
  else if (c.supportsAudioInput) out.push("Audio");
  if (c.supportsReasoning) out.push("Reasoning");
  if (c.supportsImageGeneration) out.push("Image Gen");
  if (c.supportsVideoGeneration) out.push("Video Gen");
  if (c.supportsTts) out.push("TTS");
  if (c.supportsEmbeddings) out.push("Embeddings");
  if (c.supportsJson || c.supportsStructuredOutputs) out.push("JSON");
  if (out.length === 0 && c.supportsText) out.push("Text");
  return out.slice(0, 4);
}

function aggregatePerfForModel(
  modelKey: string,
  mappedTasks: string[],
  perfMap: Record<string, AiHuntPerformanceMemory>
): {
  sampleCount: number;
  avgQuality: number | null;
  avgLatencyMs: number | null;
  avgCostUsd: number | null;
  failureRate: number | null;
  confidence: number;
} {
  const records: AiHuntPerformanceMemory[] = [];
  const allowAllTasks = mappedTasks.length === 0;
  for (const perf of Object.values(perfMap)) {
    if (perf.modelKey !== modelKey) continue;
    if (perf.sampleCount <= 0) continue;
    if (allowAllTasks || mappedTasks.includes(perf.task)) {
      records.push(perf);
    }
  }
  if (records.length === 0) {
    return {
      sampleCount: 0,
      avgQuality: null,
      avgLatencyMs: null,
      avgCostUsd: null,
      failureRate: null,
      confidence: 0,
    };
  }
  const totalSamples = records.reduce((s, r) => s + r.sampleCount, 0);
  const wAvg = (fn: (r: AiHuntPerformanceMemory) => number) =>
    records.reduce((s, r) => s + fn(r) * r.sampleCount, 0) / totalSamples;
  return {
    sampleCount: totalSamples,
    avgQuality: Number(wAvg((r) => r.avgQuality).toFixed(1)),
    avgLatencyMs: Math.round(wAvg((r) => r.avgLatencyMs)),
    avgCostUsd: Number(wAvg((r) => r.avgCostUsd).toFixed(6)),
    failureRate: Number(wAvg((r) => r.failureRate).toFixed(4)),
    confidence: Number(Math.min(1, wAvg((r) => r.confidence)).toFixed(2)),
  };
}

/**
 * Compute an honest provisional score purely from verified metadata & capability richness
 * when no real benchmark runs exist yet. Never presented as a verified benchmark score.
 */
function computeProvisionalCapabilityScore(model: AiHuntModelRecord): number {
  let score = 42;
  if (model.lifecycleStatus === "approved") score += 14;
  else if (model.lifecycleStatus === "benchmarked") score += 10;
  else if (model.verifiedCallable) score += 8;
  else if (model.accessibleWithKey) score += 4;

  const c = model.capabilities;
  if (c.supportsVideoNative) score += 8;
  else if (c.supportsVision) score += 5;
  if (c.supportsAudioInput || c.supportsAudioTranscription) score += 4;
  if (c.supportsStructuredOutputs) score += 5;
  else if (c.supportsJson) score += 3;
  if (c.supportsReasoning) score += 6;
  if (c.supportsFunctionCalling) score += 2;
  if (typeof model.contextLength === "number" && model.contextLength >= 200_000) score += 5;
  else if (typeof model.contextLength === "number" && model.contextLength >= 100_000) score += 3;
  if (model.researchConfidence >= 0.75) score += 4;
  else if (model.researchConfidence >= 0.5) score += 2;
  if (model.lifecycleStatus === "failed") score = Math.max(10, score - 20);
  return Math.min(92, Math.max(10, Math.round(score)));
}

function computeSpeedScore(latencyMs: number | null): number | null {
  if (latencyMs === null || !Number.isFinite(latencyMs) || latencyMs <= 0) return null;
  // Logarithmic-ish curve: 200ms -> 98, 1000ms -> 80, 3000ms -> 58, 10000ms -> 25
  const score = 100 - Math.min(90, Math.max(2, (Math.log10(latencyMs / 150) / Math.log10(100)) * 75));
  return Math.round(Math.max(5, Math.min(100, score)));
}

function computeCostEfficiencyScore(
  model: AiHuntModelRecord,
  costPerTaskUsd: number | null
): number | null {
  if (model.pricing.isFree === true) return 100;
  if (costPerTaskUsd === null || !Number.isFinite(costPerTaskUsd)) return null;
  if (costPerTaskUsd <= 0) return 100;
  // $0.0001 -> ~92, $0.001 -> ~72, $0.01 -> ~42, $0.05 -> ~12
  const score = 95 - Math.min(90, Math.max(0, (Math.log10(costPerTaskUsd / 0.00005) / 3.2) * 85));
  return Math.round(Math.max(5, Math.min(99, score)));
}

function buildEntryForModel(
  model: AiHuntModelRecord,
  category: AiHuntRankingCategory,
  meta: RankingCategoryMeta,
  perfMap: Record<string, AiHuntPerformanceMemory>,
  championTasksByModel: Map<string, string[]>,
  overrideModels: Set<string>
): AiHuntLeaderboardEntry {
  const categories = classifyModelCategories(model);
  const comparableGroup = getComparableGroupLabel(model);
  const isDeprecated = model.lifecycleStatus === "deprecated" || model.availabilityStatus === "deprecated";

  const isGlobal = category === "global";
  // In Global Inventory view, only General & Multimodal LLMs receive a comparable overallScore
  // so incompatible categories (TTS vs Image Gen vs Embeddings) are NEVER compared with a misleading number.
  const isComparableInView =
    !isDeprecated &&
    (isGlobal ? comparableGroup === "General & Multimodal LLM" && !model.isAliasOrDuplicateOf : meta.comparable);

  const perf = aggregatePerfForModel(model.canonicalKey, meta.mappedTasks, perfMap);
  const hasBenchmarks = perf.sampleCount > 0 && perf.avgQuality !== null;
  const costPerTaskUsd =
    perf.sampleCount > 0 && perf.avgCostUsd !== null
      ? perf.avgCostUsd
      : estimateModelTaskCostUsd(model);

  const speedScore = computeSpeedScore(perf.avgLatencyMs);
  const costEfficiencyScore = computeCostEfficiencyScore(model, costPerTaskUsd);
  const reliabilityScore =
    perf.sampleCount > 0 && perf.failureRate !== null
      ? Math.round(Math.max(0, Math.min(100, (1 - perf.failureRate) * 100)))
      : null;

  const provisionalQualityScore = !hasBenchmarks && !isDeprecated ? computeProvisionalCapabilityScore(model) : null;

  let rankingSource: AiHuntLeaderboardEntry["rankingSource"] = "not_comparable";
  let overallScore: number | null = null;

  if (isComparableInView) {
    if (hasBenchmarks) {
      rankingSource = "benchmarked";
      const q = perf.avgQuality!;
      const rel = reliabilityScore ?? 85;
      const spd = speedScore ?? 70;
      const ce = costEfficiencyScore ?? 65;
      overallScore = Number((q * 0.55 + rel * 0.2 + spd * 0.15 + ce * 0.1).toFixed(1));
    } else {
      rankingSource = "provisional_research";
      overallScore = provisionalQualityScore;
    }
  }

  const championTasks = championTasksByModel.get(model.canonicalKey) || [];

  return {
    rank: null,
    previousRank: null,
    rankDelta: null,
    isNewEntry: false,
    modelKey: model.canonicalKey,
    provider: model.provider,
    providerLabel: model.providerLabel,
    modelId: model.modelId,
    displayName: model.displayName,
    description: model.description || "",
    serviceCategory: model.serviceCategory,
    lifecycleStatus: model.lifecycleStatus,
    accessibleWithKey: model.accessibleWithKey,
    verifiedCallable: model.verifiedCallable,
    isAliasOrDuplicateOf: model.isAliasOrDuplicateOf,
    rankingSource,
    isComparableInView,
    comparableGroup,
    overallScore,
    qualityScore: hasBenchmarks ? perf.avgQuality : null,
    provisionalQualityScore,
    latencyMs: perf.avgLatencyMs,
    speedScore,
    costPerTaskUsd,
    costEfficiencyScore,
    reliabilityScore,
    failureRate: perf.failureRate,
    sampleCount: perf.sampleCount,
    confidence: perf.confidence,
    researchConfidence: model.researchConfidence,
    isFree: model.pricing.isFree,
    promptPricePerMillionUsd: model.pricing.promptPricePerMillionUsd,
    completionPricePerMillionUsd: model.pricing.completionPricePerMillionUsd,
    contextLength: model.contextLength,
    releaseDate: model.releaseDate,
    discoveredAt: model.discoveredAt,
    lastVerifiedAt: model.lastVerifiedAt,
    lastBenchmarkedAt: model.lastBenchmarkedAt,
    isChampion: championTasks.length > 0,
    championTasks,
    isManualOverride: overrideModels.has(model.canonicalKey),
    categories,
    capabilitiesSummary: buildCapabilitiesSummary(model),
  };
}

function defaultRankComparator(a: AiHuntLeaderboardEntry, b: AiHuntLeaderboardEntry): number {
  if (a.isComparableInView !== b.isComparableInView) return a.isComparableInView ? -1 : 1;
  const aDep = a.lifecycleStatus === "deprecated";
  const bDep = b.lifecycleStatus === "deprecated";
  if (aDep !== bDep) return aDep ? 1 : -1;
  // Benchmarked models ALWAYS rank ahead of provisional research estimates
  const aBench = a.rankingSource === "benchmarked";
  const bBench = b.rankingSource === "benchmarked";
  if (aBench !== bBench) return aBench ? -1 : 1;
  if (a.isChampion !== b.isChampion) return a.isChampion ? -1 : 1;
  const aScore = a.overallScore ?? -1;
  const bScore = b.overallScore ?? -1;
  if (bScore !== aScore) return bScore - aScore;
  if (a.verifiedCallable !== b.verifiedCallable) return a.verifiedCallable ? -1 : 1;
  if (a.accessibleWithKey !== b.accessibleWithKey) return a.accessibleWithKey ? -1 : 1;
  return a.displayName.localeCompare(b.displayName);
}

function computeRankedListForCategory(
  models: AiHuntModelRecord[],
  category: AiHuntRankingCategory,
  perfMap: Record<string, AiHuntPerformanceMemory>,
  championTasksByModel: Map<string, string[]>,
  overrideModels: Set<string>
): AiHuntLeaderboardEntry[] {
  const meta = CATEGORY_MAP.get(category) || RANKING_CATEGORIES[0];
  const filtered =
    category === "global"
      ? models
      : models.filter((m) => classifyModelCategories(m).includes(category));

  const entries = filtered.map((m) =>
    buildEntryForModel(m, category, meta, perfMap, championTasksByModel, overrideModels)
  );
  entries.sort(defaultRankComparator);

  let nextRank = 1;
  return entries.map((e) => {
    if (!e.isComparableInView || e.overallScore === null) {
      return { ...e, rank: null };
    }
    const r = nextRank++;
    return { ...e, rank: r };
  });
}

function collectStoreContext() {
  const store = getAiHuntStore();
  const championTasksByModel = new Map<string, string[]>();
  const overrideModels = new Set<string>();
  for (const assignment of Object.values(store.taskAssignments || {})) {
    if (assignment.championModelKey) {
      const list = championTasksByModel.get(assignment.championModelKey) || [];
      list.push(assignment.task);
      championTasksByModel.set(assignment.championModelKey, list);
    }
    if (assignment.manualOverrideModelKey) {
      overrideModels.add(assignment.manualOverrideModelKey);
    }
  }
  return {
    store,
    models: getAllRegistryModels(),
    perfMap: store.performanceMemory || {},
    championTasksByModel,
    overrideModels,
  };
}

/**
 * Persist a real snapshot of current category rankings so previousRank and rankDelta
 * reflect genuine changes after discovery scans or benchmark runs.
 */
export function captureRankingSnapshot(reason: string): AiHuntRankingSnapshot {
  const { models, perfMap, championTasksByModel, overrideModels } = collectStoreContext();
  const ranksByCategory: Record<string, Record<string, number>> = {};

  for (const cat of RANKING_CATEGORIES) {
    if (cat.id === "other") continue;
    const ranked = computeRankedListForCategory(
      models,
      cat.id,
      perfMap,
      championTasksByModel,
      overrideModels
    );
    const map: Record<string, number> = {};
    for (const entry of ranked) {
      if (entry.rank !== null) map[entry.modelKey] = entry.rank;
    }
    ranksByCategory[cat.id] = map;
  }

  const snapshot: AiHuntRankingSnapshot = {
    id: `rank_snap_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    createdAt: new Date().toISOString(),
    reason,
    totalModels: models.length,
    ranksByCategory,
  };

  return addRankingSnapshot(snapshot);
}

export type LeaderboardSortField =
  | "rank"
  | "score"
  | "quality"
  | "speed"
  | "cost"
  | "reliability"
  | "name";

export interface BuildLeaderboardOptions {
  category?: AiHuntRankingCategory;
  q?: string;
  provider?: AiHuntProvider | "";
  pricing?: "all" | "free" | "paid" | "unknown";
  status?: "all" | "approved" | "benchmarked" | "verified" | "accessible" | "discovered" | "deprecated" | "failed";
  includeDeprecated?: boolean;
  includeAliases?: boolean;
  sortBy?: LeaderboardSortField;
  sortDir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export function buildLeaderboard(opts: BuildLeaderboardOptions = {}) {
  const { store, models, perfMap, championTasksByModel, overrideModels } = collectStoreContext();
  const category: AiHuntRankingCategory =
    opts.category && isValidRankingCategory(opts.category) ? opts.category : "global";
  const meta = CATEGORY_MAP.get(category) || RANKING_CATEGORIES[0];

  // Category & status counts computed across the complete discovered inventory
  const categoryCounts: Record<string, number> = { global: models.length };
  const providerCounts: Record<string, number> = {};
  const statusCounts: Record<string, number> = {
    discovered: models.length,
    accessible: 0,
    verified: 0,
    benchmarked: 0,
    approved: 0,
    deprecated: 0,
    failed: 0,
  };
  const pricingCounts = { free: 0, paid: 0, unknown: 0 };

  for (const cat of RANKING_CATEGORIES) {
    if (cat.id !== "global") categoryCounts[cat.id] = 0;
  }

  for (const m of models) {
    providerCounts[m.provider] = (providerCounts[m.provider] || 0) + 1;
    if (m.accessibleWithKey) statusCounts.accessible += 1;
    if (m.verifiedCallable) statusCounts.verified += 1;
    if (m.lifecycleStatus === "benchmarked") statusCounts.benchmarked += 1;
    if (m.lifecycleStatus === "approved") statusCounts.approved += 1;
    if (m.lifecycleStatus === "deprecated") statusCounts.deprecated += 1;
    if (m.lifecycleStatus === "failed") statusCounts.failed += 1;
    if (m.pricing.isFree === true) pricingCounts.free += 1;
    else if (m.pricing.isFree === false) pricingCounts.paid += 1;
    else pricingCounts.unknown += 1;

    for (const cId of classifyModelCategories(m)) {
      categoryCounts[cId] = (categoryCounts[cId] || 0) + 1;
    }
  }

  const rankedAll = computeRankedListForCategory(
    models,
    category,
    perfMap,
    championTasksByModel,
    overrideModels
  );

  // Attach genuine rank movement from the most recent prior snapshot
  const snapshots = getRankingSnapshots(20);
  const latestSnap = snapshots[0] || null;
  const compareSnap =
    snapshots.length >= 2 ? snapshots[1] : latestSnap;
  const prevRanksMap =
    compareSnap && compareSnap.ranksByCategory
      ? compareSnap.ranksByCategory[category] || {}
      : {};
  const hasPreviousSnapshot = Boolean(compareSnap && Object.keys(prevRanksMap).length > 0);

  const enrichedAll = rankedAll.map((entry) => {
    if (!hasPreviousSnapshot || entry.rank === null) {
      return entry;
    }
    const prevRank = prevRanksMap[entry.modelKey];
    if (typeof prevRank === "number") {
      return {
        ...entry,
        previousRank: prevRank,
        rankDelta: prevRank - entry.rank,
        isNewEntry: false,
      };
    }
    return {
      ...entry,
      previousRank: null,
      rankDelta: null,
      isNewEntry: snapshots.length >= 2,
    };
  });

  // Top 3 podium for this category (comparable entries only; never fake)
  const podium = enrichedAll
    .filter((e) => e.isComparableInView && e.rank !== null)
    .slice(0, 3);

  const hasBenchmarkedModels = enrichedAll.some((e) => e.rankingSource === "benchmarked");

  // Apply user filters
  const qLower = (opts.q || "").trim().toLowerCase();
  const filtered = enrichedAll.filter((entry) => {
    if (!opts.includeDeprecated && entry.lifecycleStatus === "deprecated" && opts.status !== "deprecated") {
      return false;
    }
    if (!opts.includeAliases && entry.isAliasOrDuplicateOf) {
      return false;
    }
    if (opts.provider && entry.provider !== opts.provider) return false;
    if (opts.pricing === "free" && entry.isFree !== true) return false;
    if (opts.pricing === "paid" && entry.isFree !== false) return false;
    if (opts.pricing === "unknown" && entry.isFree !== null) return false;
    if (opts.status && opts.status !== "all") {
      if (opts.status === "accessible" && !entry.accessibleWithKey) return false;
      else if (opts.status === "verified" && !entry.verifiedCallable) return false;
      else if (opts.status === "benchmarked" && entry.rankingSource !== "benchmarked" && entry.lifecycleStatus !== "benchmarked") return false;
      else if (opts.status === "approved" && entry.lifecycleStatus !== "approved") return false;
      else if (opts.status === "deprecated" && entry.lifecycleStatus !== "deprecated") return false;
      else if (opts.status === "failed" && entry.lifecycleStatus !== "failed") return false;
      else if (opts.status === "discovered" && entry.lifecycleStatus !== "discovered") return false;
    }
    if (qLower) {
      const hay = `${entry.displayName} ${entry.modelId} ${entry.provider} ${entry.providerLabel} ${entry.comparableGroup} ${entry.capabilitiesSummary.join(" ")}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  // Apply sorting (null metrics always placed last cleanly)
  const sortBy: LeaderboardSortField = opts.sortBy || "rank";
  const sortDir = opts.sortDir || (sortBy === "rank" || sortBy === "cost" || sortBy === "name" ? "asc" : "desc");
  const mult = sortDir === "asc" ? 1 : -1;

  const cmpNullable = (a: number | null, b: number | null): number => {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return (a - b) * mult;
  };

  filtered.sort((a, b) => {
    let diff = 0;
    switch (sortBy) {
      case "score":
        diff = cmpNullable(a.overallScore, b.overallScore);
        break;
      case "quality":
        diff = cmpNullable(
          a.qualityScore ?? a.provisionalQualityScore,
          b.qualityScore ?? b.provisionalQualityScore
        );
        break;
      case "speed":
        // For latency/speed, lower latency = faster; sortBy speedScore when sorting desc
        diff = cmpNullable(a.speedScore, b.speedScore);
        break;
      case "cost":
        diff = cmpNullable(a.costPerTaskUsd, b.costPerTaskUsd);
        break;
      case "reliability":
        diff = cmpNullable(a.reliabilityScore, b.reliabilityScore);
        break;
      case "name":
        diff = a.displayName.localeCompare(b.displayName) * mult;
        break;
      case "rank":
      default:
        diff = cmpNullable(a.rank, b.rank);
        break;
    }
    if (diff !== 0) return diff;
    return a.displayName.localeCompare(b.displayName);
  });

  const pageSize = Math.max(10, Math.min(200, Math.round(opts.pageSize ?? 50)));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(totalPages, Math.round(opts.page ?? 1)));
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  return {
    category,
    categoryMeta: meta,
    categories: RANKING_CATEGORIES,
    isComparableView: meta.comparable,
    comparabilityNotice:
      category === "global"
        ? "Specialized models (Image Gen, Video Gen, TTS, Embeddings, ASR) are listed in full inventory without universal scores so incompatible modalities are never misleadingly compared."
        : category === "other"
          ? "Models in this section perform heterogeneous utility functions (moderation, routing, live endpoints) and are not scored against each other."
          : null,
    hasBenchmarkedModels,
    podium,
    items,
    total,
    totalAllDiscovered: models.length,
    page,
    pageSize,
    totalPages,
    categoryCounts,
    providerCounts,
    statusCounts,
    pricingCounts,
    lastSnapshotAt: latestSnap?.createdAt || null,
    previousSnapshotAt: compareSnap?.createdAt || null,
    snapshotsCount: snapshots.length,
    lastDiscoveryAt: store.lastSuccessfulDiscoveryAt,
    recentSnapshots: snapshots.slice(0, 8).map((s) => ({
      id: s.id,
      createdAt: s.createdAt,
      reason: s.reason,
      totalModels: s.totalModels,
    })),
  };
}
