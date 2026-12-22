import { MODEL_REGISTRY, type ModelSpec } from "./aiRouter.ts";
import { getOpenRouterCatalogState, type OpenRouterModelRecord } from "./openRouterCatalog.ts";
import {
  getAllRegistryModels,
  getAiHuntStore,
  getRegistryModel,
  upsertRegistryModel,
} from "./aiHuntMemory.ts";
import {
  makeModelCanonicalKey,
  sanitizeUntrustedText,
  type AiHuntCapabilities,
  type AiHuntLifecycleStatus,
  type AiHuntModality,
  type AiHuntModelRecord,
  type AiHuntProvider,
  type AiHuntServiceCategory,
  type AiHuntTaskType,
} from "./aiHuntTypes.ts";

const PROVIDER_LABELS: Record<AiHuntProvider, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
  groq: "Groq",
  openrouter: "OpenRouter",
  custom: "Custom Endpoint",
};

const DEPRECATED_MODEL_PATTERNS: RegExp[] = [
  /^gemini-1\.5-/i,
  /^gemini-1\.0-/i,
  /^gemini-pro$/i,
  /^gemini-2\.0-flash/i,
  /^gemini-2\.0-pro/i,
  /^lyria-realtime-exp$/i,
  /^text-davinci-/i,
  /^code-davinci-/i,
  /^gpt-3\.5-turbo-0301$/i,
  /^gpt-4-0314$/i,
];

export function isDeprecatedModelId(modelId: string): boolean {
  const clean = modelId.replace(/^models\//i, "").trim();
  return DEPRECATED_MODEL_PATTERNS.some((re) => re.test(clean));
}

export function getProviderLabel(provider: AiHuntProvider): string {
  return PROVIDER_LABELS[provider] || provider;
}

export function isProviderKeyConfigured(provider: AiHuntProvider, envVarOverride?: string): boolean {
  if (envVarOverride) {
    return Boolean((process.env[envVarOverride] || "").trim());
  }
  switch (provider) {
    case "gemini":
      return Boolean((process.env.GEMINI_API_KEY || "").trim());
    case "openai":
      return Boolean((process.env.OPENAI_API_KEY || "").trim());
    case "groq":
      return Boolean((process.env.GROQ_API_KEY || "").trim());
    case "openrouter":
      return Boolean((process.env.OPENROUTER_API_KEY || "").trim());
    case "custom":
      return Boolean((process.env.AI_HUNT_EXTRA_PROVIDER_URLS || "").trim());
    default:
      return false;
  }
}

export function createDefaultCapabilities(): AiHuntCapabilities {
  return {
    inputModalities: ["text"],
    outputModalities: ["text"],
    supportsText: true,
    supportsVision: false,
    supportsVideoNative: false,
    supportsKeyframeImages: false,
    supportsAudioInput: false,
    supportsAudioTranscription: false,
    supportsDiarization: false,
    supportsTts: false,
    supportsImageGeneration: false,
    supportsVideoGeneration: false,
    supportsAudioGeneration: false,
    supportsEmbeddings: false,
    supportsReranking: false,
    supportsJson: false,
    supportsStructuredOutputs: false,
    supportsFunctionCalling: false,
    supportsReasoning: false,
    endpoints: [],
  };
}

export function inferServiceCategory(
  modelId: string,
  caps: AiHuntCapabilities,
  rawDescription = ""
): AiHuntServiceCategory {
  const hay = `${modelId} ${rawDescription}`.toLowerCase();
  if (caps.supportsVideoGeneration || /\b(veo|sora|video-gen|text-to-video|image-to-video)\b/.test(hay)) {
    return "video_generation";
  }
  if (caps.supportsImageGeneration || /\b(imagen|dall-e|gpt-image|flux|stable-diffusion|midjourney|image-gen)\b/.test(hay)) {
    return "image_generation";
  }
  if (caps.supportsAudioGeneration || /\b(lyria|musicgen|suno|udio|audio-gen)\b/.test(hay)) {
    return "audio_music_generation";
  }
  if (caps.supportsTts || /\b(tts|text-to-speech|voice-synth)\b/.test(hay)) {
    return "tts";
  }
  if (caps.supportsDiarization || /\b(diariz|speaker-id)\b/.test(hay)) {
    return "diarization";
  }
  if (caps.supportsAudioTranscription || /\b(whisper|transcrib|speech-to-text|\basr\b|stt)\b/.test(hay)) {
    return "transcription";
  }
  if (caps.supportsEmbeddings || /\b(embed|embedding|text-embedding|bge-)\b/.test(hay)) {
    return "embeddings";
  }
  if (caps.supportsReranking || /\b(rerank|re-rank|cross-encoder)\b/.test(hay)) {
    return "reranking";
  }
  if (/\b(moderation|omni-moderation|guard|llama-guard)\b/.test(hay)) {
    return "moderation";
  }
  if (/\b(upscal|super-resolution|esrgan)\b/.test(hay)) {
    return "upscaling";
  }
  if (/\b(realtime|live-api|native-audio-dialog)\b/.test(hay)) {
    return "realtime_live";
  }
  if (caps.supportsVideoNative || caps.supportsVision) {
    return "video_understanding";
  }
  return "chat_reasoning";
}

export function inferCompatibleTasks(
  caps: AiHuntCapabilities,
  serviceCategory: AiHuntServiceCategory
): AiHuntTaskType[] {
  const tasks = new Set<AiHuntTaskType>();

  if (serviceCategory === "transcription" || caps.supportsAudioTranscription) {
    tasks.add("audio_transcription");
  }
  if (serviceCategory === "diarization" || caps.supportsDiarization) {
    tasks.add("speaker_analysis");
  }
  if (serviceCategory === "tts" || caps.supportsTts) {
    tasks.add("tts");
  }
  if (serviceCategory === "image_generation" || caps.supportsImageGeneration) {
    tasks.add("image_generation");
  }
  if (serviceCategory === "video_generation" || caps.supportsVideoGeneration) {
    tasks.add("video_generation");
  }
  if (serviceCategory === "audio_music_generation" || caps.supportsAudioGeneration) {
    tasks.add("audio_generation");
  }
  if (serviceCategory === "embeddings" || caps.supportsEmbeddings) {
    tasks.add("embeddings");
  }
  if (serviceCategory === "reranking" || caps.supportsReranking) {
    tasks.add("reranking");
  }

  if (caps.supportsText) {
    tasks.add("text_generation");
    tasks.add("caption_generation");
    tasks.add("hook_detection");
    tasks.add("on_screen_text");
    tasks.add("clip_selection");
    if (caps.supportsJson || caps.supportsStructuredOutputs) {
      tasks.add("editing_decisions");
    }
    tasks.add("podcast_analysis");
    tasks.add("speaker_analysis");
  }

  if (caps.supportsVision || caps.supportsVideoNative || caps.supportsKeyframeImages) {
    tasks.add("video_analysis");
    tasks.add("gaming_analysis");
    tasks.add("facecam_scene_analysis");
    tasks.add("face_detection");
    tasks.add("podcast_analysis");
    tasks.add("hook_detection");
    tasks.add("clip_selection");
    if (caps.supportsJson || caps.supportsStructuredOutputs) {
      tasks.add("editing_decisions");
    }
  }

  if (caps.supportsAudioInput) {
    tasks.add("audio_transcription");
    tasks.add("podcast_analysis");
    tasks.add("speaker_analysis");
  }

  return Array.from(tasks);
}

function fromModelSpec(spec: ModelSpec): AiHuntModelRecord {
  const provider = spec.provider as AiHuntProvider;
  const canonicalKey = makeModelCanonicalKey(provider, spec.id);
  const existing = getRegistryModel(canonicalKey);
  const now = new Date().toISOString();
  const inputModalities: AiHuntModality[] = [];
  if (spec.supportsText) inputModalities.push("text");
  if (spec.supportsVision) inputModalities.push("image");
  if (spec.supportsVideo) inputModalities.push("video");
  if (spec.supportsAudioInput || spec.supportsAudioTranscription) inputModalities.push("audio");

  const outputModalities: AiHuntModality[] = [];
  if (spec.supportsText || spec.supportsAudioTranscription) outputModalities.push("text");
  if (spec.supportsJson || spec.supportsStructuredOutputs) outputModalities.push("json");
  if (spec.supportsTts) outputModalities.push("audio");

  const caps: AiHuntCapabilities = {
    inputModalities: inputModalities.length ? inputModalities : ["text"],
    outputModalities: outputModalities.length ? outputModalities : ["text"],
    supportsText: spec.supportsText,
    supportsVision: spec.supportsVision,
    supportsVideoNative: Boolean(spec.supportsVideo),
    supportsKeyframeImages: spec.supportsVision,
    supportsAudioInput: spec.supportsAudioInput,
    supportsAudioTranscription: spec.supportsAudioTranscription,
    supportsDiarization: false,
    supportsTts: spec.supportsTts,
    supportsImageGeneration: false,
    supportsVideoGeneration: false,
    supportsAudioGeneration: false,
    supportsEmbeddings: false,
    supportsReranking: false,
    supportsJson: spec.supportsJson,
    supportsStructuredOutputs: Boolean(spec.supportsStructuredOutputs ?? spec.supportsJson),
    supportsFunctionCalling: spec.supportsText && spec.supportsJson,
    supportsReasoning: Boolean(spec.supportsThinkingLevel || spec.tier === "flagship"),
    endpoints: existing?.capabilities.endpoints || [],
  };

  const serviceCategory = inferServiceCategory(spec.id, caps, spec.description);
  const deprecated = isDeprecatedModelId(spec.id);
  const accessibleWithKey = isProviderKeyConfigured(provider);

  const lifecycleStatus: AiHuntLifecycleStatus = deprecated
    ? "deprecated"
    : existing?.lifecycleStatus === "approved" ||
        existing?.lifecycleStatus === "benchmarked" ||
        existing?.lifecycleStatus === "verified"
      ? existing.lifecycleStatus
      : accessibleWithKey
        ? "accessible"
        : "discovered";

  return {
    id: canonicalKey,
    canonicalKey,
    provider,
    providerLabel: getProviderLabel(provider),
    modelId: spec.id,
    displayName: spec.label,
    description: sanitizeUntrustedText(spec.description, 500),
    serviceCategory,
    releaseDate: existing?.releaseDate ?? null,
    discoveredAt: existing?.discoveredAt || now,
    lastSeenAt: now,
    lastVerifiedAt: existing?.lastVerifiedAt ?? null,
    lastBenchmarkedAt: existing?.lastBenchmarkedAt ?? null,
    lifecycleStatus,
    accessibleWithKey,
    verifiedCallable: existing?.verifiedCallable ?? false,
    publiclyListed: true,
    isAliasOrDuplicateOf: existing?.isAliasOrDuplicateOf ?? null,
    availabilityStatus: deprecated
      ? "deprecated"
      : existing?.availabilityStatus && existing.availabilityStatus !== "unknown"
        ? existing.availabilityStatus
        : accessibleWithKey
          ? "available"
          : "unknown",
    contextLength: spec.contextLength ?? existing?.contextLength ?? null,
    maxCompletionTokens: existing?.maxCompletionTokens ?? null,
    capabilities: caps,
    pricing: {
      isFree: typeof spec.isFree === "boolean" ? spec.isFree : existing?.pricing.isFree ?? null,
      promptPricePerMillionUsd:
        typeof spec.promptPricePerMillion === "number"
          ? spec.promptPricePerMillion
          : existing?.pricing.promptPricePerMillionUsd ?? null,
      completionPricePerMillionUsd:
        typeof spec.completionPricePerMillion === "number"
          ? spec.completionPricePerMillion
          : existing?.pricing.completionPricePerMillionUsd ?? null,
      requestPriceUsd: existing?.pricing.requestPriceUsd ?? null,
      source: existing?.pricing.source || "klipcut_router_registry",
      verifiedAt: existing?.pricing.verifiedAt ?? null,
    },
    rateLimits: existing?.rateLimits || {
      rpm: null,
      rpd: null,
      tpm: null,
      source: null,
    },
    compatibleTasks: Array.from(
      new Set([...(spec.tasks as AiHuntTaskType[]), ...inferCompatibleTasks(caps, serviceCategory)])
    ),
    knownLimitations: existing?.knownLimitations || [],
    researchSourceLinks: existing?.researchSourceLinks || [],
    researchConfidence: existing?.researchConfidence ?? 0.5,
    researchSummary: existing?.researchSummary ?? null,
    discoverySource: existing?.discoverySource || "klipcut_model_registry",
    version: (existing?.version ?? 0) + (existing ? 0 : 1),
    lastError: existing?.lastError ?? null,
    tags: Array.from(new Set([...(existing?.tags || []), spec.tier, provider])),
  };
}

function fromOpenRouterRecord(rec: OpenRouterModelRecord): AiHuntModelRecord {
  const provider: AiHuntProvider = "openrouter";
  const canonicalKey = makeModelCanonicalKey(provider, rec.id);
  const existing = getRegistryModel(canonicalKey);
  const now = new Date().toISOString();

  const inputModalities: AiHuntModality[] = [];
  if (rec.supportsText) inputModalities.push("text");
  if (rec.supportsImage) inputModalities.push("image");
  if (rec.supportsVideo) inputModalities.push("video");
  if (rec.supportsAudioInput) inputModalities.push("audio");

  const outputModalities: AiHuntModality[] = [];
  if (rec.supportsText) outputModalities.push("text");
  if (rec.supportsJson || rec.supportsStructuredOutputs) outputModalities.push("json");

  const caps: AiHuntCapabilities = {
    inputModalities: inputModalities.length ? inputModalities : ["text"],
    outputModalities: outputModalities.length ? outputModalities : ["text"],
    supportsText: rec.supportsText,
    supportsVision: rec.supportsImage,
    supportsVideoNative: rec.supportsVideo,
    supportsKeyframeImages: rec.supportsImage,
    supportsAudioInput: rec.supportsAudioInput,
    supportsAudioTranscription: rec.supportsAudioInput,
    supportsDiarization: false,
    supportsTts: false,
    supportsImageGeneration: false,
    supportsVideoGeneration: false,
    supportsAudioGeneration: false,
    supportsEmbeddings: false,
    supportsReranking: false,
    supportsJson: rec.supportsJson,
    supportsStructuredOutputs: rec.supportsStructuredOutputs,
    supportsFunctionCalling: Boolean(rec.supportsTools),
    supportsReasoning: Boolean(rec.supportsReasoning),
    endpoints: ["https://openrouter.ai/api/v1/chat/completions"],
  };

  const serviceCategory = inferServiceCategory(rec.id, caps, rec.description);
  const deprecated = isDeprecatedModelId(rec.id);
  const accessibleWithKey = isProviderKeyConfigured("openrouter");

  const isRouterMeta = Boolean(rec.isDynamicRouter) || /^openrouter\/auto|jev-router/i.test(rec.id);
  const promptPricePerMillionUsd = isRouterMeta
    ? null
    : Number((rec.promptPriceUsdPerToken * 1_000_000).toFixed(4));
  const completionPricePerMillionUsd = isRouterMeta
    ? null
    : Number((rec.completionPriceUsdPerToken * 1_000_000).toFixed(4));

  return {
    id: canonicalKey,
    canonicalKey,
    provider,
    providerLabel: getProviderLabel(provider),
    modelId: rec.id,
    displayName: rec.name || rec.id,
    description: sanitizeUntrustedText(rec.description || "", 500),
    serviceCategory: isRouterMeta ? "other" : serviceCategory,
    releaseDate: existing?.releaseDate ?? null,
    discoveredAt: existing?.discoveredAt || now,
    lastSeenAt: now,
    lastVerifiedAt: existing?.lastVerifiedAt ?? null,
    lastBenchmarkedAt: existing?.lastBenchmarkedAt ?? null,
    lifecycleStatus: deprecated
      ? "deprecated"
      : existing?.lifecycleStatus === "approved" ||
          existing?.lifecycleStatus === "benchmarked" ||
          existing?.lifecycleStatus === "verified"
        ? existing.lifecycleStatus
        : accessibleWithKey
          ? "accessible"
          : "discovered",
    accessibleWithKey,
    verifiedCallable: existing?.verifiedCallable ?? false,
    publiclyListed: true,
    isAliasOrDuplicateOf: existing?.isAliasOrDuplicateOf ?? null,
    availabilityStatus: deprecated
      ? "deprecated"
      : existing?.availabilityStatus && existing.availabilityStatus !== "unknown"
        ? existing.availabilityStatus
        : accessibleWithKey
          ? "available"
          : "unknown",
    contextLength: rec.contextLength || null,
    maxCompletionTokens: rec.maxCompletionTokens || null,
    capabilities: caps,
    pricing: {
      isFree: isRouterMeta ? null : rec.isFree,
      promptPricePerMillionUsd,
      completionPricePerMillionUsd,
      requestPriceUsd: isRouterMeta ? null : rec.requestPriceUsd ?? null,
      source: isRouterMeta ? "openrouter_dynamic_router_unpriced" : "openrouter_catalog",
      verifiedAt: isRouterMeta ? null : now,
    },
    rateLimits: existing?.rateLimits || {
      rpm: null,
      rpd: null,
      tpm: null,
      source: null,
    },
    compatibleTasks: inferCompatibleTasks(caps, serviceCategory),
    knownLimitations: existing?.knownLimitations || [],
    researchSourceLinks: existing?.researchSourceLinks?.length
      ? existing.researchSourceLinks
      : [`https://openrouter.ai/models/${encodeURIComponent(rec.id)}`],
    researchConfidence: existing?.researchConfidence ?? 0.65,
    researchSummary: existing?.researchSummary ?? null,
    discoverySource: "openrouter_catalog_api",
    version: (existing?.version ?? 0) + (existing ? 0 : 1),
    lastError: existing?.lastError ?? null,
    tags: Array.from(new Set([...(existing?.tags || []), "openrouter", rec.isFree ? "free" : "paid"])),
  };
}

export function seedRegistryFromExistingRouter(): {
  routerModelsSeeded: number;
  openRouterModelsSeeded: number;
  aliasesDetected: number;
} {
  let routerModelsSeeded = 0;
  for (const spec of Object.values(MODEL_REGISTRY)) {
    const rec = fromModelSpec(spec);
    upsertRegistryModel(rec);
    routerModelsSeeded += 1;
  }

  let openRouterModelsSeeded = 0;
  try {
    const orState = getOpenRouterCatalogState();
    for (const orModel of orState.models) {
      const rec = fromOpenRouterRecord(orModel);
      upsertRegistryModel(rec);
      openRouterModelsSeeded += 1;
    }
  } catch {
    // OpenRouter catalog may be empty on cold boot; live discovery will populate it
  }

  const aliasesDetected = detectAliasesAndDuplicates();
  return { routerModelsSeeded, openRouterModelsSeeded, aliasesDetected };
}

/**
 * Mark obvious alias/duplicate entries (e.g. `:free` variants or OpenRouter mirrors of native provider models)
 * while keeping both records inspectable so pricing/access differences stay visible.
 */
export function detectAliasesAndDuplicates(): number {
  const models = getAllRegistryModels();
  const byNormalizedBase = new Map<string, AiHuntModelRecord[]>();

  for (const m of models) {
    const cleanId = m.modelId
      .replace(/^models\//i, "")
      .replace(/:free$/i, "")
      .replace(/^(google|openai|meta-llama|groq)\//i, "")
      .toLowerCase();
    const list = byNormalizedBase.get(cleanId) || [];
    list.push(m);
    byNormalizedBase.set(cleanId, list);
  }

  let aliasCount = 0;
  for (const group of byNormalizedBase.values()) {
    if (group.length < 2) continue;
    // Prefer native provider record (gemini, openai, groq) as canonical reference
    const sorted = [...group].sort((a, b) => {
      const rank = (p: AiHuntProvider) => (p === "gemini" || p === "openai" || p === "groq" ? 0 : 1);
      const diff = rank(a.provider) - rank(b.provider);
      if (diff !== 0) return diff;
      if (a.modelId.endsWith(":free") !== b.modelId.endsWith(":free")) {
        return a.modelId.endsWith(":free") ? 1 : -1;
      }
      return a.canonicalKey.localeCompare(b.canonicalKey);
    });
    const canonical = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      const dup = sorted[i];
      if (dup.isAliasOrDuplicateOf !== canonical.canonicalKey) {
        dup.isAliasOrDuplicateOf = canonical.canonicalKey;
        upsertRegistryModel(dup);
        aliasCount += 1;
      }
    }
  }
  return aliasCount;
}

export interface RegistryFilter {
  q?: string;
  provider?: AiHuntProvider;
  task?: AiHuntTaskType;
  serviceCategory?: AiHuntServiceCategory;
  lifecycleStatus?: AiHuntLifecycleStatus;
  freeOnly?: boolean;
  accessibleOnly?: boolean;
  verifiedOnly?: boolean;
  includeDeprecated?: boolean;
  modality?: AiHuntModality;
  limit?: number;
  offset?: number;
}

export function searchRegistryModels(filter: RegistryFilter = {}): {
  total: number;
  items: AiHuntModelRecord[];
} {
  const qLower = (filter.q || "").trim().toLowerCase();
  const limit = Math.max(1, Math.min(250, filter.limit ?? 80));
  const offset = Math.max(0, filter.offset ?? 0);

  const matched = getAllRegistryModels().filter((m) => {
    if (!filter.includeDeprecated && m.lifecycleStatus === "deprecated" && filter.lifecycleStatus !== "deprecated") {
      return false;
    }
    if (filter.provider && m.provider !== filter.provider) return false;
    if (filter.task && !m.compatibleTasks.includes(filter.task)) return false;
    if (filter.serviceCategory && m.serviceCategory !== filter.serviceCategory) return false;
    if (filter.lifecycleStatus && m.lifecycleStatus !== filter.lifecycleStatus) return false;
    if (filter.freeOnly && m.pricing.isFree !== true) return false;
    if (filter.accessibleOnly && !m.accessibleWithKey) return false;
    if (filter.verifiedOnly && !m.verifiedCallable) return false;
    if (filter.modality && !m.capabilities.inputModalities.includes(filter.modality) && !m.capabilities.outputModalities.includes(filter.modality)) {
      return false;
    }
    if (qLower) {
      const hay = `${m.modelId} ${m.displayName} ${m.provider} ${m.serviceCategory} ${m.description} ${m.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const statusOrder: Record<AiHuntLifecycleStatus, number> = {
    approved: 0,
    benchmarked: 1,
    verified: 2,
    accessible: 3,
    discovered: 4,
    failed: 5,
    deprecated: 6,
  };

  matched.sort((a, b) => {
    const sDiff = statusOrder[a.lifecycleStatus] - statusOrder[b.lifecycleStatus];
    if (sDiff !== 0) return sDiff;
    if (a.accessibleWithKey !== b.accessibleWithKey) return a.accessibleWithKey ? -1 : 1;
    if (a.pricing.isFree === true && b.pricing.isFree !== true) return -1;
    if (b.pricing.isFree === true && a.pricing.isFree !== true) return 1;
    return a.modelId.localeCompare(b.modelId);
  });

  return {
    total: matched.length,
    items: matched.slice(offset, offset + limit),
  };
}

export function getCapabilityRegistryCounts() {
  const models = getAllRegistryModels();
  const store = getAiHuntStore();
  const championKeys = new Set(
    Object.values(store.taskAssignments)
      .map((a) => a.championModelKey)
      .filter((k): k is string => Boolean(k))
  );

  let accessible = 0;
  let verified = 0;
  let benchmarked = 0;
  let approved = 0;
  let deprecated = 0;
  let failed = 0;
  let freeModels = 0;
  let aliases = 0;

  const byProvider: Record<string, number> = {};
  const byModality: Record<string, number> = {
    text: 0,
    image: 0,
    video: 0,
    audio: 0,
    json: 0,
  };
  const byServiceCategory: Record<string, number> = {};

  for (const m of models) {
    byProvider[m.provider] = (byProvider[m.provider] || 0) + 1;
    byServiceCategory[m.serviceCategory] = (byServiceCategory[m.serviceCategory] || 0) + 1;
    if (m.accessibleWithKey) accessible += 1;
    if (m.verifiedCallable || m.lifecycleStatus === "verified") verified += 1;
    if (m.lastBenchmarkedAt || m.lifecycleStatus === "benchmarked") benchmarked += 1;
    if (m.lifecycleStatus === "approved" || championKeys.has(m.canonicalKey)) approved += 1;
    if (m.lifecycleStatus === "deprecated") deprecated += 1;
    if (m.lifecycleStatus === "failed") failed += 1;
    if (m.pricing.isFree === true) freeModels += 1;
    if (m.isAliasOrDuplicateOf) aliases += 1;
    for (const mod of new Set([...m.capabilities.inputModalities, ...m.capabilities.outputModalities])) {
      byModality[mod] = (byModality[mod] || 0) + 1;
    }
  }

  return {
    discovered: models.length,
    accessible,
    verified,
    benchmarked,
    approved,
    deprecated,
    failed,
    freeModels,
    aliases,
    byProvider,
    byModality,
    byServiceCategory,
  };
}
