import { GoogleGenAI } from "@google/genai";
import {
  addDecisionRecord,
  getAiHuntSettings,
  getAllRegistryModels,
  getPerformanceMemory,
  getRegistryModel,
  getTaskAssignment,
  getUserManualOverride,
} from "./aiHuntMemory.ts";
import { isProviderKeyConfigured } from "./aiHuntRegistry.ts";
import {
  sanitizeUntrustedText,
  type AiHuntDecisionRecord,
  type AiHuntModelRecord,
  type AiHuntSelectionPolicy,
  type AiHuntTaskType,
  type AiHuntVideoCategory,
} from "./aiHuntTypes.ts";

export interface TaskRequirement {
  requiresVision: boolean;
  requiresVideoNative: boolean;
  requiresAudioInput: boolean;
  requiresAudioTranscription: boolean;
  requiresJson: boolean;
  requiresTts: boolean;
  requiresImageGeneration: boolean;
  requiresVideoGeneration: boolean;
  requiresAudioGeneration: boolean;
  requiresEmbeddings: boolean;
  requiresReranking: boolean;
}

export function getTaskRequirements(task: AiHuntTaskType): TaskRequirement {
  const req: TaskRequirement = {
    requiresVision: false,
    requiresVideoNative: false,
    requiresAudioInput: false,
    requiresAudioTranscription: false,
    requiresJson: false,
    requiresTts: false,
    requiresImageGeneration: false,
    requiresVideoGeneration: false,
    requiresAudioGeneration: false,
    requiresEmbeddings: false,
    requiresReranking: false,
  };
  switch (task) {
    case "video_analysis":
    case "gaming_analysis":
    case "facecam_scene_analysis":
    case "face_detection":
      req.requiresVision = true;
      req.requiresJson = true;
      break;
    case "podcast_analysis":
    case "speaker_analysis":
      req.requiresJson = true;
      break;
    case "audio_transcription":
      req.requiresAudioTranscription = true;
      break;
    case "hook_detection":
    case "clip_selection":
    case "on_screen_text":
    case "caption_generation":
    case "editing_decisions":
      req.requiresJson = true;
      break;
    case "tts":
      req.requiresTts = true;
      break;
    case "image_generation":
      req.requiresImageGeneration = true;
      break;
    case "video_generation":
      req.requiresVideoGeneration = true;
      break;
    case "audio_generation":
      req.requiresAudioGeneration = true;
      break;
    case "embeddings":
      req.requiresEmbeddings = true;
      break;
    case "reranking":
      req.requiresReranking = true;
      break;
    case "text_generation":
    default:
      break;
  }
  return req;
}

export function planTasksForVideoCategory(category: AiHuntVideoCategory): {
  category: AiHuntVideoCategory;
  requiredTasks: AiHuntTaskType[];
  optionalTasks: AiHuntTaskType[];
  notes: string;
} {
  switch (category) {
    case "gaming":
      return {
        category,
        requiredTasks: ["audio_transcription", "gaming_analysis", "hook_detection", "clip_selection", "caption_generation", "editing_decisions"],
        optionalTasks: ["facecam_scene_analysis", "on_screen_text", "audio_generation"],
        notes: "Prioritize action/reaction detection, fast pacing, HUD/facecam awareness, and punchy captions.",
      };
    case "podcast":
    case "interview":
      return {
        category,
        requiredTasks: ["audio_transcription", "speaker_analysis", "podcast_analysis", "hook_detection", "clip_selection", "caption_generation"],
        optionalTasks: ["face_detection", "editing_decisions", "on_screen_text"],
        notes: "Prioritize accurate verbatim transcript, speaker turn awareness, and clean active-speaker framing.",
      };
    case "educational":
    case "documentary":
      return {
        category,
        requiredTasks: ["audio_transcription", "video_analysis", "clip_selection", "caption_generation", "on_screen_text"],
        optionalTasks: ["hook_detection", "editing_decisions", "image_generation"],
        notes: "Prioritize clarity, structured key takeaways, factual accuracy, and readable subtitles.",
      };
    case "vlog":
    case "meme":
    case "commentary":
    case "reaction":
      return {
        category,
        requiredTasks: ["audio_transcription", "video_analysis", "hook_detection", "on_screen_text", "caption_generation", "clip_selection"],
        optionalTasks: ["face_detection", "editing_decisions"],
        notes: "Prioritize emotional beats, relatable on-screen text, and strong opening hooks.",
      };
    case "product":
      return {
        category,
        requiredTasks: ["video_analysis", "hook_detection", "on_screen_text", "caption_generation", "editing_decisions"],
        optionalTasks: ["audio_transcription", "image_generation"],
        notes: "Prioritize visual clarity, benefit framing, and clean call-to-action pacing.",
      };
    default:
      return {
        category,
        requiredTasks: ["audio_transcription", "video_analysis", "hook_detection", "clip_selection", "caption_generation"],
        optionalTasks: ["editing_decisions", "on_screen_text", "speaker_analysis"],
        notes: "Balanced short-form clipping pipeline with adaptive fallbacks.",
      };
  }
}

export function checkModelCompatibilityForTask(
  model: AiHuntModelRecord,
  task: AiHuntTaskType,
  opts: {
    policy: AiHuntSelectionPolicy;
    maxCostPerTaskUsd?: number | null;
    maxLatencyMs?: number | null;
    allowCrossProviderSending?: boolean;
    preferredProvider?: string | null;
    requireAccessible?: boolean;
  }
): { compatible: boolean; reason: string | null } {
  if (model.lifecycleStatus === "deprecated" || model.availabilityStatus === "deprecated") {
    return { compatible: false, reason: "Model is deprecated." };
  }
  if (model.serviceCategory === "other" && /^openrouter\/auto|jev-router/i.test(model.modelId)) {
    return { compatible: false, reason: "Dynamic meta-router excluded from concrete model selection." };
  }
  if (opts.requireAccessible !== false && !isProviderKeyConfigured(model.provider)) {
    return { compatible: false, reason: `Provider API key (${model.provider}) not configured.` };
  }
  if (opts.allowCrossProviderSending === false && opts.preferredProvider && model.provider !== opts.preferredProvider) {
    return { compatible: false, reason: "Cross-provider sending disabled by privacy setting." };
  }

  // Strict free-only enforcement: never allow paid or unknown-price models
  if (opts.policy === "free_only" && model.pricing.isFree !== true) {
    return {
      compatible: false,
      reason:
        model.pricing.isFree === false
          ? "Rejected by strict free_only policy (paid model)."
          : "Rejected by strict free_only policy (pricing unverified).",
    };
  }

  const req = getTaskRequirements(task);
  if (req.requiresVision && !model.capabilities.supportsVision && !model.capabilities.supportsVideoNative) {
    return { compatible: false, reason: "Missing required vision/video input modality." };
  }
  if (req.requiresAudioTranscription && !model.capabilities.supportsAudioTranscription && !model.capabilities.supportsAudioInput) {
    return { compatible: false, reason: "Missing required audio transcription capability." };
  }
  if (req.requiresTts && !model.capabilities.supportsTts) {
    return { compatible: false, reason: "Missing required TTS output capability." };
  }
  if (req.requiresImageGeneration && !model.capabilities.supportsImageGeneration) {
    return { compatible: false, reason: "Missing required image generation capability." };
  }
  if (req.requiresVideoGeneration && !model.capabilities.supportsVideoGeneration) {
    return { compatible: false, reason: "Missing required video generation capability." };
  }
  if (req.requiresAudioGeneration && !model.capabilities.supportsAudioGeneration) {
    return { compatible: false, reason: "Missing required audio/music generation capability." };
  }
  if (req.requiresEmbeddings && !model.capabilities.supportsEmbeddings) {
    return { compatible: false, reason: "Missing required embeddings capability." };
  }
  if (req.requiresReranking && !model.capabilities.supportsReranking) {
    return { compatible: false, reason: "Missing required reranking capability." };
  }
  if (req.requiresJson && !model.capabilities.supportsJson && !model.capabilities.supportsStructuredOutputs) {
    return { compatible: false, reason: "Missing required structured JSON output support." };
  }

  // Cost / latency ceilings using real recorded benchmark memory or verified unit pricing
  const perf = getPerformanceMemory(task, model.canonicalKey);
  if (typeof opts.maxCostPerTaskUsd === "number" && opts.maxCostPerTaskUsd >= 0) {
    const estCost = perf ? perf.avgCostUsd : estimateModelTaskCostUsd(model);
    if (estCost !== null && estCost > opts.maxCostPerTaskUsd) {
      return { compatible: false, reason: `Estimated cost $${estCost.toFixed(5)} exceeds max $${opts.maxCostPerTaskUsd.toFixed(5)}.` };
    }
  }
  if (typeof opts.maxLatencyMs === "number" && opts.maxLatencyMs > 0 && perf && perf.sampleCount > 0) {
    if (perf.avgLatencyMs > opts.maxLatencyMs) {
      return { compatible: false, reason: `Historical latency ${perf.avgLatencyMs}ms exceeds limit ${opts.maxLatencyMs}ms.` };
    }
  }

  return { compatible: true, reason: null };
}

export function estimateModelTaskCostUsd(model: AiHuntModelRecord, inputTokens = 1500, outputTokens = 500): number | null {
  if (model.pricing.isFree === true) return 0;
  if (
    model.pricing.promptPricePerMillionUsd === null ||
    model.pricing.completionPricePerMillionUsd === null
  ) {
    return null;
  }
  return Number(
    (
      (inputTokens / 1_000_000) * model.pricing.promptPricePerMillionUsd +
      (outputTokens / 1_000_000) * model.pricing.completionPricePerMillionUsd +
      (model.pricing.requestPriceUsd || 0)
    ).toFixed(6)
  );
}

export function scoreCandidateForPolicy(
  model: AiHuntModelRecord,
  task: AiHuntTaskType,
  policy: AiHuntSelectionPolicy
): {
  score: number;
  qualityEstimate: number;
  estLatencyMs: number | null;
  estCostUsd: number | null;
  hasBenchmarks: boolean;
} {
  const perf = getPerformanceMemory(task, model.canonicalKey);
  const assignment = getTaskAssignment(task);
  const isChampion = assignment.championModelKey === model.canonicalKey;

  const hasBenchmarks = Boolean(perf && perf.sampleCount > 0);
  // Prior quality estimate ONLY from real signals (verified, multimodal richness, research confidence)
  let priorQuality = 45;
  if (model.verifiedCallable) priorQuality += 10;
  if (model.capabilities.supportsStructuredOutputs) priorQuality += 6;
  if (model.capabilities.supportsReasoning) priorQuality += 6;
  if (model.capabilities.supportsVideoNative) priorQuality += 8;
  if (model.capabilities.supportsAudioInput) priorQuality += 5;
  if (model.researchConfidence >= 0.75) priorQuality += 4;
  if (model.provider === "gemini" && model.modelId === "gemini-helium") priorQuality += 8;

  const qualityEstimate = hasBenchmarks
    ? Math.round(perf!.avgQuality * (0.5 + 0.5 * perf!.confidence) + priorQuality * (0.5 - 0.5 * perf!.confidence))
    : priorQuality;

  const estLatencyMs = hasBenchmarks ? perf!.avgLatencyMs : null;
  const estCostUsd = hasBenchmarks ? perf!.avgCostUsd : estimateModelTaskCostUsd(model);
  const failurePenalty = hasBenchmarks ? perf!.failureRate * 40 : 0;
  const championBonus = isChampion ? 5 : 0;
  const costPenalty = estCostUsd !== null ? Math.min(35, estCostUsd * 4000) : 8;
  const speedBonus = estLatencyMs !== null ? Math.max(0, Math.min(30, 30 - estLatencyMs / 400)) : 8;
  const freeBonus = model.pricing.isFree === true ? 25 : 0;
  const multimodalBonus =
    (model.capabilities.supportsVideoNative ? 18 : 0) +
    (model.capabilities.supportsVision ? 10 : 0) +
    (model.capabilities.supportsAudioInput ? 10 : 0);

  let score = qualityEstimate - failurePenalty + championBonus;
  switch (policy) {
    case "best_quality":
      score = qualityEstimate * 1.25 - failurePenalty * 0.8 + championBonus;
      break;
    case "best_value":
      score = qualityEstimate * 0.9 - costPenalty + speedBonus * 0.4 - failurePenalty + championBonus;
      break;
    case "cheapest_compatible":
      score = freeBonus * 2 - costPenalty * 2 + qualityEstimate * 0.25 - failurePenalty;
      break;
    case "fastest_compatible":
      score = speedBonus * 2 + qualityEstimate * 0.35 - failurePenalty;
      break;
    case "free_only":
      score = freeBonus + qualityEstimate * 0.9 + speedBonus * 0.3 - failurePenalty + championBonus;
      break;
    case "best_multimodal":
      score = multimodalBonus + qualityEstimate * 0.8 - failurePenalty + championBonus;
      break;
    case "resilient_auto":
    case "manual":
    default:
      score = qualityEstimate * 0.85 + speedBonus * 0.3 - costPenalty * 0.35 - failurePenalty * 1.4 + championBonus;
      break;
  }

  return {
    score: Number(score.toFixed(2)),
    qualityEstimate,
    estLatencyMs,
    estCostUsd,
    hasBenchmarks,
  };
}

export interface RecommendModelRequest {
  task: AiHuntTaskType;
  videoCategory?: AiHuntVideoCategory;
  policy?: AiHuntSelectionPolicy;
  userId?: string | null;
  maxCostPerTaskUsd?: number | null;
  maxLatencyMs?: number | null;
  preferredProvider?: string | null;
  useLiveReasoning?: boolean;
  requireAccessible?: boolean;
}

export interface RecommendModelResponse {
  decision: AiHuntDecisionRecord;
  selectedModel: AiHuntModelRecord | null;
  fallbackModels: AiHuntModelRecord[];
  orchestratorUsed: string;
  usedLiveReasoning: boolean;
  liveReasoningNote?: string;
}

async function askOrchestratorLlm(
  modelId: string,
  task: AiHuntTaskType,
  videoCategory: AiHuntVideoCategory,
  policy: AiHuntSelectionPolicy,
  shortlist: Array<{ modelKey: string; score: number; qualityEstimate: number; estCostUsd: number | null; isFree: boolean | null; hasBenchmarks: boolean }>
): Promise<{ selectedModelKey: string; rationale: string; strategy: AiHuntDecisionRecord["strategy"] } | null> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || !modelId.startsWith("gemini-")) return null;

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 15_000,
      headers: { "User-Agent": "aistudio-build" },
    },
  });

  const allowedKeys = new Set(shortlist.map((c) => c.modelKey));
  const prompt = [
    `You are AI Hunt's independent model-selection orchestrator for Hope Clips.`,
    `Task: ${task} | Video category: ${videoCategory} | Policy: ${policy}`,
    `Choose the single best candidate modelKey strictly from the verified shortlist below.`,
    `Shortlist JSON: ${JSON.stringify(shortlist)}`,
    `Explain briefly why it wins for this task and policy using only the provided data.`,
  ].join("\n");

  const interaction = await ai.interactions.create({
    model: modelId,
    input: prompt,
    store: false,
    generation_config: {
      thinking_level: "low",
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          selectedModelKey: { type: "string" },
          rationale: { type: "string" },
          strategy: {
            type: "string",
            enum: ["single_specialist", "multi_model_ensemble", "fallback_chain", "local_only"],
          },
        },
        required: ["selectedModelKey", "rationale", "strategy"],
        additionalProperties: false,
      },
    },
  });

  const outText = (interaction.steps || [])
    .flatMap((step) =>
      step.type === "model_output" && Array.isArray(step.content) ? step.content : []
    )
    .filter((part): part is { type: "text"; text: string } => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("");

  if (!outText) return null;
  const parsed = JSON.parse(outText) as {
    selectedModelKey?: string;
    rationale?: string;
    strategy?: AiHuntDecisionRecord["strategy"];
  };
  if (!parsed.selectedModelKey || !allowedKeys.has(parsed.selectedModelKey)) {
    return null;
  }
  return {
    selectedModelKey: parsed.selectedModelKey,
    rationale: sanitizeUntrustedText(parsed.rationale || "Selected via orchestrator reasoning.", 400),
    strategy:
      parsed.strategy === "multi_model_ensemble" ||
      parsed.strategy === "fallback_chain" ||
      parsed.strategy === "local_only"
        ? parsed.strategy
        : "single_specialist",
  };
}

export async function recommendModelForTask(
  req: RecommendModelRequest
): Promise<RecommendModelResponse> {
  const settings = getAiHuntSettings();
  const videoCategory = req.videoCategory || "mixed";
  const policy = req.policy || settings.selectionPolicy;
  const maxCostPerTaskUsd =
    req.maxCostPerTaskUsd !== undefined ? req.maxCostPerTaskUsd : settings.maxCostPerTaskUsd;
  const maxLatencyMs =
    req.maxLatencyMs !== undefined ? req.maxLatencyMs : settings.maxLatencyMs;

  const hardConstraintsApplied: string[] = [`policy=${policy}`];
  if (policy === "free_only") hardConstraintsApplied.push("strict_free_only");
  if (maxCostPerTaskUsd !== null) hardConstraintsApplied.push(`max_cost=$${maxCostPerTaskUsd}`);
  if (maxLatencyMs !== null) hardConstraintsApplied.push(`max_latency=${maxLatencyMs}ms`);
  if (!settings.allowCrossProviderSending) hardConstraintsApplied.push("no_cross_provider");

  // 1. Honor explicit manual override first (unless incompatible with strict free_only)
  const overrideKey = getUserManualOverride(req.userId, req.task);
  if (overrideKey) {
    const overrideModel = getRegistryModel(overrideKey);
    if (overrideModel) {
      const check = checkModelCompatibilityForTask(overrideModel, req.task, {
        policy,
        maxCostPerTaskUsd,
        maxLatencyMs,
        allowCrossProviderSending: settings.allowCrossProviderSending,
        preferredProvider: req.preferredProvider,
        requireAccessible: req.requireAccessible,
      });
      if (check.compatible) {
        const decision = addDecisionRecord({
          userId: req.userId ?? null,
          task: req.task,
          videoCategory,
          policy,
          orchestratorModel: "manual_override",
          selectedModelKey: overrideModel.canonicalKey,
          fallbackModelKeys: [],
          rejectedCandidates: [],
          strategy: "single_specialist",
          rationale: `Selected via explicit manual override for ${req.task}.`,
          memoryEvidenceIds: [],
          estimatedCostUsd: estimateModelTaskCostUsd(overrideModel),
          estimatedLatencyMs: getPerformanceMemory(req.task, overrideModel.canonicalKey)?.avgLatencyMs ?? null,
          hardConstraintsApplied: [...hardConstraintsApplied, "manual_override"],
          outcome: "pending",
        });
        return {
          decision,
          selectedModel: overrideModel,
          fallbackModels: [],
          orchestratorUsed: "manual_override",
          usedLiveReasoning: false,
        };
      }
    }
  }

  // 2. Evaluate all registry candidates against strict compatibility & constraints
  const candidates: Array<{
    model: AiHuntModelRecord;
    scoreData: ReturnType<typeof scoreCandidateForPolicy>;
  }> = [];
  const rejectedCandidates: Array<{ modelKey: string; reason: string }> = [];

  for (const model of getAllRegistryModels()) {
    const check = checkModelCompatibilityForTask(model, req.task, {
      policy,
      maxCostPerTaskUsd,
      maxLatencyMs,
      allowCrossProviderSending: settings.allowCrossProviderSending,
      preferredProvider: req.preferredProvider,
      requireAccessible: req.requireAccessible,
    });
    if (!check.compatible) {
      if (rejectedCandidates.length < 20) {
        rejectedCandidates.push({
          modelKey: model.canonicalKey,
          reason: check.reason || "Incompatible.",
        });
      }
      continue;
    }
    candidates.push({
      model,
      scoreData: scoreCandidateForPolicy(model, req.task, policy),
    });
  }

  candidates.sort((a, b) => b.scoreData.score - a.scoreData.score);

  if (candidates.length === 0) {
    const decision = addDecisionRecord({
      userId: req.userId ?? null,
      task: req.task,
      videoCategory,
      policy,
      orchestratorModel: settings.primaryReasoningModel,
      selectedModelKey: null,
      fallbackModelKeys: [],
      rejectedCandidates,
      strategy: "local_only",
      rationale: `No compatible accessible model satisfied ${hardConstraintsApplied.join(", ")} for ${req.task}.`,
      memoryEvidenceIds: [],
      estimatedCostUsd: null,
      estimatedLatencyMs: null,
      hardConstraintsApplied,
      outcome: "failed",
    });
    return {
      decision,
      selectedModel: null,
      fallbackModels: [],
      orchestratorUsed: "deterministic_policy_engine",
      usedLiveReasoning: false,
    };
  }

  let selected = candidates[0];
  let strategy: AiHuntDecisionRecord["strategy"] =
    candidates.length > 1 ? "fallback_chain" : "single_specialist";
  let orchestratorUsed = "deterministic_evidence_scorer";
  let usedLiveReasoning = false;
  let liveReasoningNote: string | undefined;
  let rationale = selected.scoreData.hasBenchmarks
    ? `Selected ${selected.model.displayName} (${selected.model.provider}) for ${req.task} based on benchmark history (avg quality ${selected.scoreData.qualityEstimate}, policy ${policy}).`
    : `Selected ${selected.model.displayName} (${selected.model.provider}) for ${req.task} based on verified capabilities & ${policy} policy (no benchmarks yet).`;

  // 3. Optionally consult primary reasoning model (gemini-helium) with configurable fallback
  if (req.useLiveReasoning && candidates.length > 1 && isProviderKeyConfigured("gemini")) {
    const shortlist = candidates.slice(0, 6).map((c) => ({
      modelKey: c.model.canonicalKey,
      score: c.scoreData.score,
      qualityEstimate: c.scoreData.qualityEstimate,
      estCostUsd: c.scoreData.estCostUsd,
      isFree: c.model.pricing.isFree,
      hasBenchmarks: c.scoreData.hasBenchmarks,
    }));

    const reasoningChain = [
      settings.primaryReasoningModel,
      settings.fallbackReasoningModel,
    ].filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

    for (const orchModel of reasoningChain) {
      try {
        const llmPick = await askOrchestratorLlm(
          orchModel,
          req.task,
          videoCategory,
          policy,
          shortlist
        );
        if (llmPick) {
          const match = candidates.find((c) => c.model.canonicalKey === llmPick.selectedModelKey);
          if (match) {
            selected = match;
            rationale = llmPick.rationale;
            strategy = llmPick.strategy;
            orchestratorUsed = orchModel;
            usedLiveReasoning = true;
            break;
          }
        }
      } catch (err) {
        liveReasoningNote =
          err instanceof Error
            ? `Fallback after ${orchModel}: ${err.message.slice(0, 140)}`
            : `Fallback after ${orchModel} error.`;
      }
    }
  }

  const fallbacks = candidates
    .filter((c) => c.model.canonicalKey !== selected.model.canonicalKey)
    .slice(0, 4)
    .map((c) => c.model);

  const memoryEvidenceIds = candidates
    .map((c) => getPerformanceMemory(req.task, c.model.canonicalKey)?.lastRunId)
    .filter((id): id is string => Boolean(id))
    .slice(0, 5);

  const decision = addDecisionRecord({
    userId: req.userId ?? null,
    task: req.task,
    videoCategory,
    policy,
    orchestratorModel: orchestratorUsed,
    selectedModelKey: selected.model.canonicalKey,
    fallbackModelKeys: fallbacks.map((m) => m.canonicalKey),
    rejectedCandidates,
    strategy,
    rationale,
    memoryEvidenceIds,
    estimatedCostUsd: selected.scoreData.estCostUsd,
    estimatedLatencyMs: selected.scoreData.estLatencyMs,
    hardConstraintsApplied,
    outcome: "pending",
  });

  return {
    decision,
    selectedModel: selected.model,
    fallbackModels: fallbacks,
    orchestratorUsed,
    usedLiveReasoning,
    liveReasoningNote,
  };
}
