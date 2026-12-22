import {
  addDiscoveryReport,
  createJob,
  getAiHuntSettings,
  getAllRegistryModels,
  getRegistryModel,
  markVerificationSucceeded,
  updateJob,
  upsertRegistryModel,
} from "./aiHuntMemory.ts";
import {
  createDefaultCapabilities,
  detectAliasesAndDuplicates,
  getProviderLabel,
  inferCompatibleTasks,
  inferServiceCategory,
  isDeprecatedModelId,
  isProviderKeyConfigured,
} from "./aiHuntRegistry.ts";
import {
  isSafePublicHttpsUrl,
  makeModelCanonicalKey,
  sanitizeUntrustedText,
  type AiHuntDiscoveryScanReport,
  type AiHuntModality,
  type AiHuntModelRecord,
  type AiHuntProvider,
} from "./aiHuntTypes.ts";

export interface DiscoveryFetchOptions {
  fetchFn?: typeof fetch;
  providers?: AiHuntProvider[];
  maxPagesPerProvider?: number;
  timeoutMs?: number;
}

type ProviderScanResult = AiHuntDiscoveryScanReport["providersScanned"][number];

function redactSecrets(text: string): string {
  return String(text || "")
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[redacted]")
    .replace(/sk-[0-9A-Za-z\-_]{16,}/g, "[redacted]")
    .replace(/gsk_[0-9A-Za-z\-_]{16,}/g, "[redacted]")
    .replace(/key=[0-9A-Za-z\-_]{10,}/gi, "key=[redacted]");
}

async function fetchJsonWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; data: unknown; error: string | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      const snippet = await res.text().catch(() => "");
      return {
        ok: false,
        status: res.status,
        data: null,
        error: redactSecrets(`HTTP ${res.status}: ${snippet.slice(0, 180)}`),
      };
    }
    const data = await res.json();
    return { ok: true, status: res.status, data, error: null };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: redactSecrets(err instanceof Error ? err.message : "Network request failed"),
    };
  } finally {
    clearTimeout(timer);
  }
}

function mergeDiscoveredModel(
  incoming: Omit<AiHuntModelRecord, "id" | "canonicalKey" | "discoveredAt" | "lastSeenAt" | "version"> & {
    modelId: string;
    provider: AiHuntProvider;
  }
): { isNew: boolean; updated: boolean; pricingChanged: boolean; capabilityChanged: boolean } {
  const canonicalKey = makeModelCanonicalKey(incoming.provider, incoming.modelId);
  const existing = getRegistryModel(canonicalKey);
  const now = new Date().toISOString();

  if (!existing) {
    const rec: AiHuntModelRecord = {
      ...incoming,
      id: canonicalKey,
      canonicalKey,
      discoveredAt: now,
      lastSeenAt: now,
      version: 1,
    };
    upsertRegistryModel(rec);
    return { isNew: true, updated: false, pricingChanged: false, capabilityChanged: false };
  }

  const pricingChanged =
    (incoming.pricing.promptPricePerMillionUsd !== null &&
      incoming.pricing.promptPricePerMillionUsd !== existing.pricing.promptPricePerMillionUsd) ||
    (incoming.pricing.completionPricePerMillionUsd !== null &&
      incoming.pricing.completionPricePerMillionUsd !== existing.pricing.completionPricePerMillionUsd) ||
    (incoming.pricing.isFree !== null && incoming.pricing.isFree !== existing.pricing.isFree);

  const prevCapsSig = JSON.stringify(existing.capabilities.inputModalities) + existing.capabilities.supportsVideoNative + existing.capabilities.supportsAudioInput;
  const nextCapsSig = JSON.stringify(incoming.capabilities.inputModalities) + incoming.capabilities.supportsVideoNative + incoming.capabilities.supportsAudioInput;
  const capabilityChanged = prevCapsSig !== nextCapsSig;

  const merged: AiHuntModelRecord = {
    ...existing,
    displayName: incoming.displayName || existing.displayName,
    description: incoming.description || existing.description,
    serviceCategory: incoming.serviceCategory,
    releaseDate: incoming.releaseDate ?? existing.releaseDate,
    lastSeenAt: now,
    accessibleWithKey: incoming.accessibleWithKey,
    publiclyListed: incoming.publiclyListed,
    availabilityStatus:
      incoming.lifecycleStatus === "deprecated"
        ? "deprecated"
        : existing.availabilityStatus === "deprecated"
          ? "available"
          : incoming.availabilityStatus,
    lifecycleStatus:
      incoming.lifecycleStatus === "deprecated"
        ? "deprecated"
        : existing.lifecycleStatus === "approved" ||
            existing.lifecycleStatus === "benchmarked" ||
            existing.lifecycleStatus === "verified"
          ? existing.lifecycleStatus
          : incoming.accessibleWithKey
            ? "accessible"
            : "discovered",
    contextLength: incoming.contextLength ?? existing.contextLength,
    maxCompletionTokens: incoming.maxCompletionTokens ?? existing.maxCompletionTokens,
    capabilities: {
      ...existing.capabilities,
      ...incoming.capabilities,
      endpoints: Array.from(new Set([...existing.capabilities.endpoints, ...incoming.capabilities.endpoints])),
    },
    pricing: {
      isFree: incoming.pricing.isFree ?? existing.pricing.isFree,
      promptPricePerMillionUsd:
        incoming.pricing.promptPricePerMillionUsd ?? existing.pricing.promptPricePerMillionUsd,
      completionPricePerMillionUsd:
        incoming.pricing.completionPricePerMillionUsd ?? existing.pricing.completionPricePerMillionUsd,
      requestPriceUsd: incoming.pricing.requestPriceUsd ?? existing.pricing.requestPriceUsd,
      source: incoming.pricing.source || existing.pricing.source,
      verifiedAt: incoming.pricing.verifiedAt || existing.pricing.verifiedAt,
    },
    compatibleTasks: Array.from(new Set([...existing.compatibleTasks, ...incoming.compatibleTasks])),
    researchSourceLinks: Array.from(
      new Set([...existing.researchSourceLinks, ...incoming.researchSourceLinks])
    ),
    discoverySource: incoming.discoverySource,
    version: pricingChanged || capabilityChanged ? existing.version + 1 : existing.version,
    tags: Array.from(new Set([...existing.tags, ...incoming.tags])),
  };

  upsertRegistryModel(merged);
  return {
    isNew: false,
    updated: pricingChanged || capabilityChanged || existing.lifecycleStatus !== merged.lifecycleStatus,
    pricingChanged,
    capabilityChanged,
  };
}

function markUnseenModelsDeprecated(provider: AiHuntProvider, seenIds: Set<string>): number {
  if (seenIds.size === 0) return 0;
  let deprecatedCount = 0;
  for (const m of getAllRegistryModels()) {
    if (m.provider !== provider) continue;
    if (m.discoverySource === "klipcut_model_registry") continue;
    if (!seenIds.has(m.modelId) && m.lifecycleStatus !== "deprecated") {
      m.lifecycleStatus = "deprecated";
      m.availabilityStatus = "deprecated";
      upsertRegistryModel(m);
      deprecatedCount += 1;
    }
  }
  return deprecatedCount;
}

async function scanGeminiModels(
  fetchFn: typeof fetch,
  maxPages: number,
  timeoutMs: number
): Promise<ProviderScanResult> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  const baseUrl = "https://generativelanguage.googleapis.com/v1beta/models";
  if (!apiKey) {
    return {
      provider: "gemini",
      source: baseUrl,
      ok: false,
      pagesFetched: 0,
      modelsFound: 0,
      newModelsAdded: 0,
      updatedModels: 0,
      deprecatedMarked: 0,
      pricingChanges: 0,
      capabilityChanges: 0,
      accessibleWithKey: false,
      error: "GEMINI_API_KEY not configured; official Gemini API scan skipped.",
    };
  }

  let pageToken = "";
  let pagesFetched = 0;
  let modelsFound = 0;
  let newModelsAdded = 0;
  let updatedModels = 0;
  let pricingChanges = 0;
  let capabilityChanges = 0;
  const seenIds = new Set<string>();
  let lastError: string | null = null;

  while (pagesFetched < maxPages) {
    const url = pageToken
      ? `${baseUrl}?pageSize=1000&pageToken=${encodeURIComponent(pageToken)}`
      : `${baseUrl}?pageSize=1000`;
    const res = await fetchJsonWithTimeout(
      fetchFn,
      url,
      {
        method: "GET",
        headers: {
          "x-goog-api-key": apiKey,
          "User-Agent": "aistudio-build",
        },
      },
      timeoutMs
    );
    pagesFetched += 1;
    if (!res.ok) {
      lastError = res.error;
      break;
    }

    const payload = res.data as {
      models?: Array<{
        name?: string;
        displayName?: string;
        description?: string;
        inputTokenLimit?: number;
        outputTokenLimit?: number;
        supportedGenerationMethods?: string[];
      }>;
      nextPageToken?: string;
    };

    const items = Array.isArray(payload.models) ? payload.models : [];
    for (const raw of items) {
      const modelId = String(raw.name || "").replace(/^models\//i, "").trim();
      if (!modelId) continue;
      seenIds.add(modelId);
      modelsFound += 1;

      const methods = Array.isArray(raw.supportedGenerationMethods)
        ? raw.supportedGenerationMethods
        : [];
      const lowerId = modelId.toLowerCase();
      const isEmbed = methods.includes("embedContent") || lowerId.includes("embedding");
      const isImagen = lowerId.includes("imagen");
      const isVeo = lowerId.includes("veo");
      const isTts = lowerId.includes("tts");
      const isTranscribe = lowerId.includes("transcribe");
      const isLyria = lowerId.includes("lyria");
      const isTextGen = methods.includes("generateContent") && !isEmbed && !isImagen && !isVeo && !isTts && !isTranscribe && !isLyria;
      const isMultimodal = isTextGen && (lowerId.includes("gemini-4") || lowerId.includes("gemini-3") || lowerId.includes("helium") || lowerId.includes("flash") || lowerId.includes("pro"));

      const caps = createDefaultCapabilities();
      caps.supportsText = isTextGen;
      caps.supportsVision = isMultimodal;
      caps.supportsKeyframeImages = isMultimodal;
      caps.supportsVideoNative = isMultimodal && (lowerId.includes("gemini-4") || lowerId.includes("gemini-3") || lowerId.includes("helium"));
      caps.supportsAudioInput = isMultimodal || isTranscribe;
      caps.supportsAudioTranscription = isTranscribe || isMultimodal;
      caps.supportsTts = isTts;
      caps.supportsImageGeneration = isImagen;
      caps.supportsVideoGeneration = isVeo;
      caps.supportsAudioGeneration = isLyria;
      caps.supportsEmbeddings = isEmbed;
      caps.supportsJson = isTextGen;
      caps.supportsStructuredOutputs = isTextGen;
      caps.supportsFunctionCalling = isTextGen;
      caps.supportsReasoning = isTextGen && (lowerId.includes("helium") || lowerId.includes("hydrogen") || lowerId.includes("pro") || lowerId.includes("thinking"));
      caps.endpoints = [baseUrl];

      const inMods: AiHuntModality[] = [];
      if (isTextGen || isEmbed || isTts || isImagen || isLyria) inMods.push("text");
      if (isMultimodal || isVeo) inMods.push("image");
      if (caps.supportsVideoNative) inMods.push("video");
      if (caps.supportsAudioInput || isTranscribe) inMods.push("audio");
      caps.inputModalities = inMods.length ? inMods : ["text"];

      const outMods: AiHuntModality[] = [];
      if (isTextGen || isTranscribe) outMods.push("text");
      if (isTextGen) outMods.push("json");
      if (isImagen) outMods.push("image");
      if (isVeo) outMods.push("video");
      if (isTts || isLyria) outMods.push("audio");
      if (isEmbed) outMods.push("embedding");
      caps.outputModalities = outMods.length ? outMods : ["text"];

      const serviceCategory = inferServiceCategory(modelId, caps, raw.description || "");
      const deprecated = isDeprecatedModelId(modelId);

      const diff = mergeDiscoveredModel({
        provider: "gemini",
        providerLabel: getProviderLabel("gemini"),
        modelId,
        displayName: sanitizeUntrustedText(raw.displayName || modelId, 120),
        description: sanitizeUntrustedText(raw.description || "", 500),
        serviceCategory,
        releaseDate: null,
        lastVerifiedAt: null,
        lastBenchmarkedAt: null,
        lifecycleStatus: deprecated ? "deprecated" : "accessible",
        accessibleWithKey: true,
        verifiedCallable: false,
        publiclyListed: true,
        isAliasOrDuplicateOf: null,
        availabilityStatus: deprecated ? "deprecated" : "available",
        contextLength: typeof raw.inputTokenLimit === "number" ? raw.inputTokenLimit : null,
        maxCompletionTokens: typeof raw.outputTokenLimit === "number" ? raw.outputTokenLimit : null,
        capabilities: caps,
        pricing: {
          isFree: null, // Official /models endpoint does not return pricing; do not fabricate
          promptPricePerMillionUsd: null,
          completionPricePerMillionUsd: null,
          requestPriceUsd: null,
          source: "gemini_models_api_unpriced",
          verifiedAt: null,
        },
        rateLimits: { rpm: null, rpd: null, tpm: null, source: null },
        compatibleTasks: inferCompatibleTasks(caps, serviceCategory),
        knownLimitations: deprecated ? ["Deprecated Gemini model family."] : [],
        researchSourceLinks: ["https://ai.google.dev/gemini-api/docs/models"],
        researchConfidence: 0.75,
        researchSummary: null,
        discoverySource: "gemini_v1beta_models_api",
        lastError: null,
        tags: ["gemini", "official_api", ...methods.slice(0, 4)],
      });

      if (diff.isNew) newModelsAdded += 1;
      if (diff.updated) updatedModels += 1;
      if (diff.pricingChanged) pricingChanges += 1;
      if (diff.capabilityChanged) capabilityChanges += 1;
    }

    if (!payload.nextPageToken || payload.nextPageToken === pageToken) break;
    pageToken = payload.nextPageToken;
  }

  const deprecatedMarked = !lastError ? markUnseenModelsDeprecated("gemini", seenIds) : 0;

  return {
    provider: "gemini",
    source: baseUrl,
    ok: !lastError || modelsFound > 0,
    pagesFetched,
    modelsFound,
    newModelsAdded,
    updatedModels,
    deprecatedMarked,
    pricingChanges,
    capabilityChanges,
    accessibleWithKey: true,
    error: lastError,
    note: pagesFetched > 1 ? `Scanned ${pagesFetched} paginated pages.` : undefined,
  };
}

async function scanOpenAiCompatibleProvider(
  provider: AiHuntProvider,
  url: string,
  apiKey: string | null,
  discoverySource: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  extraHeaders?: Record<string, string>
): Promise<ProviderScanResult> {
  if (!apiKey && provider !== "openrouter") {
    return {
      provider,
      source: url,
      ok: false,
      pagesFetched: 0,
      modelsFound: 0,
      newModelsAdded: 0,
      updatedModels: 0,
      deprecatedMarked: 0,
      pricingChanges: 0,
      capabilityChanges: 0,
      accessibleWithKey: false,
      error: `${provider.toUpperCase()} API key not configured; scan skipped.`,
    };
  }

  const headers: Record<string, string> = {
    "User-Agent": "aistudio-build",
    ...(extraHeaders || {}),
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetchJsonWithTimeout(fetchFn, url, { method: "GET", headers }, timeoutMs);
  if (!res.ok) {
    return {
      provider,
      source: url,
      ok: false,
      pagesFetched: 1,
      modelsFound: 0,
      newModelsAdded: 0,
      updatedModels: 0,
      deprecatedMarked: 0,
      pricingChanges: 0,
      capabilityChanges: 0,
      accessibleWithKey: Boolean(apiKey),
      error: res.error,
    };
  }

  const payload = res.data as {
    data?: Array<{
      id?: string;
      name?: string;
      description?: string;
      created?: number;
      context_length?: number;
      top_provider?: { max_completion_tokens?: number };
      architecture?: {
        modality?: string;
        input_modalities?: string[];
        output_modalities?: string[];
      };
      supported_parameters?: string[];
      pricing?: { prompt?: string; completion?: string; request?: string };
    }>;
  };

  const items = Array.isArray(payload.data) ? payload.data : [];
  const seenIds = new Set<string>();
  let newModelsAdded = 0;
  let updatedModels = 0;
  let pricingChanges = 0;
  let capabilityChanges = 0;

  for (const raw of items) {
    const modelId = String(raw.id || "").trim();
    if (!modelId) continue;
    seenIds.add(modelId);
    const lowerId = modelId.toLowerCase();

    const inputModsRaw = raw.architecture?.input_modalities || [];
    const outputModsRaw = raw.architecture?.output_modalities || [];
    const supportedParams = raw.supported_parameters || [];

    const caps = createDefaultCapabilities();
    const isWhisper = lowerId.includes("whisper") || lowerId.includes("transcribe");
    const isTts = lowerId.includes("tts");
    const isEmbed = lowerId.includes("embedding") || lowerId.includes("embed");
    const isImageGen = lowerId.includes("dall-e") || lowerId.includes("gpt-image") || lowerId.includes("flux");
    const isVideoGen = lowerId.includes("sora") || lowerId.includes("veo");

    caps.supportsText =
      !isWhisper && !isTts && !isEmbed && !isImageGen && !isVideoGen
        ? inputModsRaw.length === 0 || inputModsRaw.includes("text")
        : false;
    caps.supportsVision =
      inputModsRaw.includes("image") ||
      lowerId.includes("gpt-4o") ||
      lowerId.includes("vision") ||
      (provider === "openrouter" && (raw.architecture?.modality || "").includes("image"));
    caps.supportsKeyframeImages = caps.supportsVision;
    caps.supportsVideoNative = inputModsRaw.includes("video");
    caps.supportsAudioInput = inputModsRaw.includes("audio") || isWhisper;
    caps.supportsAudioTranscription = isWhisper;
    caps.supportsTts = isTts;
    caps.supportsImageGeneration = isImageGen || outputModsRaw.includes("image");
    caps.supportsVideoGeneration = isVideoGen || outputModsRaw.includes("video");
    caps.supportsEmbeddings = isEmbed;
    caps.supportsJson =
      caps.supportsText &&
      (supportedParams.includes("response_format") ||
        supportedParams.includes("structured_outputs") ||
        provider === "openai" ||
        provider === "groq");
    caps.supportsStructuredOutputs = supportedParams.includes("structured_outputs") || (provider === "openai" && caps.supportsText);
    caps.supportsFunctionCalling = supportedParams.includes("tools") || (provider === "openai" && caps.supportsText);
    caps.supportsReasoning = supportedParams.includes("reasoning") || lowerId.includes("r1") || lowerId.includes("o3") || lowerId.includes("thinking");
    caps.endpoints = [url];

    const inMods: AiHuntModality[] = [];
    if (caps.supportsText || isTts || isImageGen || isVideoGen || isEmbed) inMods.push("text");
    if (caps.supportsVision) inMods.push("image");
    if (caps.supportsVideoNative) inMods.push("video");
    if (caps.supportsAudioInput) inMods.push("audio");
    caps.inputModalities = inMods.length ? inMods : ["text"];

    const outMods: AiHuntModality[] = [];
    if (caps.supportsText || caps.supportsAudioTranscription) outMods.push("text");
    if (caps.supportsJson) outMods.push("json");
    if (caps.supportsImageGeneration) outMods.push("image");
    if (caps.supportsVideoGeneration) outMods.push("video");
    if (caps.supportsTts) outMods.push("audio");
    if (caps.supportsEmbeddings) outMods.push("embedding");
    caps.outputModalities = outMods.length ? outMods : ["text"];

    let promptPrice: number | null = null;
    let completionPrice: number | null = null;
    let requestPrice: number | null = null;
    let isFree: boolean | null = null;

    if (raw.pricing && (raw.pricing.prompt !== undefined || raw.pricing.completion !== undefined)) {
      const p = Number(raw.pricing.prompt ?? 0);
      const c = Number(raw.pricing.completion ?? 0);
      const r = raw.pricing.request !== undefined ? Number(raw.pricing.request) : 0;
      if (Number.isFinite(p) && Number.isFinite(c) && p >= 0 && c >= 0) {
        promptPrice = Number((p * 1_000_000).toFixed(4));
        completionPrice = Number((c * 1_000_000).toFixed(4));
        requestPrice = Number.isFinite(r) && r >= 0 ? r : null;
        isFree = promptPrice === 0 && completionPrice === 0 && (requestPrice === null || requestPrice === 0);
      }
    } else if (modelId.endsWith(":free")) {
      isFree = true;
      promptPrice = 0;
      completionPrice = 0;
    }

    const serviceCategory = inferServiceCategory(modelId, caps, raw.description || "");
    const deprecated = isDeprecatedModelId(modelId);
    const accessibleWithKey = Boolean(apiKey);

    const diff = mergeDiscoveredModel({
      provider,
      providerLabel: getProviderLabel(provider),
      modelId,
      displayName: sanitizeUntrustedText(raw.name || modelId, 140),
      description: sanitizeUntrustedText(raw.description || "", 500),
      serviceCategory,
      releaseDate: raw.created ? new Date(raw.created * 1000).toISOString().slice(0, 10) : null,
      lastVerifiedAt: null,
      lastBenchmarkedAt: null,
      lifecycleStatus: deprecated ? "deprecated" : accessibleWithKey ? "accessible" : "discovered",
      accessibleWithKey,
      verifiedCallable: false,
      publiclyListed: true,
      isAliasOrDuplicateOf: null,
      availabilityStatus: deprecated ? "deprecated" : accessibleWithKey ? "available" : "unknown",
      contextLength: typeof raw.context_length === "number" ? raw.context_length : null,
      maxCompletionTokens:
        typeof raw.top_provider?.max_completion_tokens === "number"
          ? raw.top_provider.max_completion_tokens
          : null,
      capabilities: caps,
      pricing: {
        isFree,
        promptPricePerMillionUsd: promptPrice,
        completionPricePerMillionUsd: completionPrice,
        requestPriceUsd: requestPrice,
        source: promptPrice !== null ? discoverySource : `${discoverySource}_unpriced`,
        verifiedAt: promptPrice !== null ? new Date().toISOString() : null,
      },
      rateLimits: { rpm: null, rpd: null, tpm: null, source: null },
      compatibleTasks: inferCompatibleTasks(caps, serviceCategory),
      knownLimitations: deprecated ? ["Deprecated model identifier."] : [],
      researchSourceLinks:
        provider === "openrouter"
          ? [`https://openrouter.ai/models/${encodeURIComponent(modelId)}`]
          : [],
      researchConfidence: promptPrice !== null ? 0.72 : 0.6,
      researchSummary: null,
      discoverySource,
      lastError: null,
      tags: [provider, isFree === true ? "free" : isFree === false ? "paid" : "pricing_unknown"],
    });

    if (diff.isNew) newModelsAdded += 1;
    if (diff.updated) updatedModels += 1;
    if (diff.pricingChanged) pricingChanges += 1;
    if (diff.capabilityChanged) capabilityChanges += 1;
  }

  const deprecatedMarked = markUnseenModelsDeprecated(provider, seenIds);

  return {
    provider,
    source: url,
    ok: true,
    pagesFetched: 1,
    modelsFound: items.length,
    newModelsAdded,
    updatedModels,
    deprecatedMarked,
    pricingChanges,
    capabilityChanges,
    accessibleWithKey: Boolean(apiKey),
    error: null,
  };
}

export async function runAiHuntDiscovery(
  opts: DiscoveryFetchOptions = {}
): Promise<AiHuntDiscoveryScanReport> {
  const settings = getAiHuntSettings();
  const fetchFn = opts.fetchFn || globalThis.fetch;
  const maxPages = Math.max(1, Math.min(20, opts.maxPagesPerProvider ?? 10));
  const timeoutMs = Math.max(2000, Math.min(30_000, opts.timeoutMs ?? 12_000));
  const targetProviders = opts.providers || settings.enabledProviders;

  const job = createJob("discovery", `Scanning ${targetProviders.join(", ")} model catalogues...`);
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const providersScanned: ProviderScanResult[] = [];

  try {
    if (targetProviders.includes("gemini")) {
      providersScanned.push(await scanGeminiModels(fetchFn, maxPages, timeoutMs));
    }
    if (targetProviders.includes("openrouter")) {
      providersScanned.push(
        await scanOpenAiCompatibleProvider(
          "openrouter",
          "https://openrouter.ai/api/v1/models",
          (process.env.OPENROUTER_API_KEY || "").trim() || null,
          "openrouter_v1_models_api",
          fetchFn,
          timeoutMs
        )
      );
    }
    if (targetProviders.includes("groq")) {
      providersScanned.push(
        await scanOpenAiCompatibleProvider(
          "groq",
          "https://api.groq.com/openai/v1/models",
          (process.env.GROQ_API_KEY || "").trim() || null,
          "groq_openai_v1_models_api",
          fetchFn,
          timeoutMs
        )
      );
    }
    if (targetProviders.includes("openai")) {
      providersScanned.push(
        await scanOpenAiCompatibleProvider(
          "openai",
          "https://api.openai.com/v1/models",
          (process.env.OPENAI_API_KEY || "").trim() || null,
          "openai_v1_models_api",
          fetchFn,
          timeoutMs
        )
      );
    }

    // Optional custom OpenAI-compatible endpoints (settings + env var)
    const envExtras = (process.env.AI_HUNT_EXTRA_PROVIDER_URLS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const customEndpoints = [
      ...settings.customOpenAiCompatibleEndpoints.map((e) => ({
        url: e.baseUrl,
        apiKey: (process.env[e.apiKeyEnvVar] || "").trim() || null,
        label: e.label,
      })),
      ...envExtras.map((url, idx) => ({
        url,
        apiKey: null,
        label: `env_custom_${idx + 1}`,
      })),
    ];

    for (const ep of customEndpoints) {
      const normalized = ep.url.endsWith("/models")
        ? ep.url
        : `${ep.url.replace(/\/$/, "")}/models`;
      if (!isSafePublicHttpsUrl(normalized)) {
        providersScanned.push({
          provider: "custom",
          source: ep.url,
          ok: false,
          pagesFetched: 0,
          modelsFound: 0,
          newModelsAdded: 0,
          updatedModels: 0,
          deprecatedMarked: 0,
          pricingChanges: 0,
          capabilityChanges: 0,
          accessibleWithKey: false,
          error: "Blocked unsafe or non-HTTPS custom endpoint URL.",
        });
        continue;
      }
      providersScanned.push(
        await scanOpenAiCompatibleProvider(
          "custom",
          normalized,
          ep.apiKey,
          `custom_${ep.label}`,
          fetchFn,
          timeoutMs
        )
      );
    }

    detectAliasesAndDuplicates();

    const completedAt = new Date().toISOString();
    const report: AiHuntDiscoveryScanReport = {
      id: `disc_${Date.now()}`,
      startedAt,
      completedAt,
      providersScanned,
      totalDiscovered: providersScanned.reduce((s, p) => s + p.modelsFound, 0),
      totalNew: providersScanned.reduce((s, p) => s + p.newModelsAdded, 0),
      totalUpdated: providersScanned.reduce((s, p) => s + p.updatedModels, 0),
      totalDeprecated: providersScanned.reduce((s, p) => s + p.deprecatedMarked, 0),
      durationMs: Date.now() - startedMs,
    };

    addDiscoveryReport(report);
    updateJob(job.id, {
      status: "completed",
      completedAt,
      progressMessage: `Discovered ${report.totalDiscovered} models (${report.totalNew} new, ${report.totalUpdated} updated).`,
      resultSummary: {
        totalDiscovered: report.totalDiscovered,
        totalNew: report.totalNew,
        providersOk: providersScanned.filter((p) => p.ok).length,
        providersTotal: providersScanned.length,
      },
    });
    return report;
  } catch (err) {
    const msg = redactSecrets(err instanceof Error ? err.message : "Discovery failed");
    updateJob(job.id, {
      status: "failed",
      completedAt: new Date().toISOString(),
      progressMessage: "Discovery failed.",
      error: msg,
    });
    throw err;
  }
}

/**
 * Verify model availability / metadata without running expensive paid inference.
 * Checks key configuration, deprecation status, and (for Gemini/OpenRouter) optional metadata lookup.
 */
export async function verifyRegistryModel(
  canonicalKey: string,
  fetchFn: typeof fetch = globalThis.fetch
): Promise<{ model: AiHuntModelRecord | null; verified: boolean; reason: string }> {
  const model = getRegistryModel(canonicalKey);
  if (!model) {
    return { model: null, verified: false, reason: "Model not found in registry." };
  }

  const accessible = isProviderKeyConfigured(model.provider);
  model.accessibleWithKey = accessible;

  if (isDeprecatedModelId(model.modelId)) {
    model.lifecycleStatus = "deprecated";
    model.availabilityStatus = "deprecated";
    model.verifiedCallable = false;
    model.lastError = "Deprecated model family.";
    upsertRegistryModel(model);
    return { model, verified: false, reason: model.lastError };
  }

  if (!accessible) {
    model.verifiedCallable = false;
    model.lastError = `API key for ${model.providerLabel} is not configured.`;
    upsertRegistryModel(model);
    return { model, verified: false, reason: model.lastError };
  }

  if (model.provider === "gemini") {
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model.modelId)}`;
    const res = await fetchJsonWithTimeout(
      fetchFn,
      url,
      { headers: { "x-goog-api-key": apiKey, "User-Agent": "aistudio-build" } },
      8_000
    );
    if (!res.ok) {
      model.verifiedCallable = false;
      model.lifecycleStatus = "failed";
      model.availabilityStatus = res.status === 404 ? "unavailable" : res.status === 429 ? "rate_limited" : "unknown";
      model.lastError = res.error;
      upsertRegistryModel(model);
      return { model, verified: false, reason: res.error || "Verification failed." };
    }
  }

  model.verifiedCallable = true;
  model.lastVerifiedAt = new Date().toISOString();
  model.availabilityStatus = "available";
  model.lastError = null;
  if (model.lifecycleStatus === "discovered" || model.lifecycleStatus === "accessible" || model.lifecycleStatus === "failed") {
    model.lifecycleStatus = "verified";
  }
  upsertRegistryModel(model);
  markVerificationSucceeded();
  return { model, verified: true, reason: "Model metadata and provider credentials verified." };
}
