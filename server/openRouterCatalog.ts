import fs from "fs";
import path from "path";

export const OPENROUTER_API_BASE = "https://openrouter.ai/api/v1";
export const OPENROUTER_MODELS_URL = `${OPENROUTER_API_BASE}/models`;
export const OPENROUTER_KEY_INFO_URL = `${OPENROUTER_API_BASE}/key`;
export const DEFAULT_CATALOG_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface OpenRouterRawModel {
  id: string;
  name?: string;
  description?: string;
  context_length?: number;
  created?: number;
  architecture?: {
    modality?: string;
    input_modalities?: string[];
    output_modalities?: string[];
    tokenizer?: string;
  };
  pricing?: {
    prompt?: string | number;
    completion?: string | number;
    request?: string | number;
    image?: string | number;
    audio?: string | number;
  };
  top_provider?: {
    context_length?: number;
    max_completion_tokens?: number;
    is_moderated?: boolean;
  };
  supported_parameters?: string[];
}

export interface OpenRouterModelRecord {
  id: string;
  name: string;
  description: string;
  contextLength: number;
  maxCompletionTokens?: number;
  inputModalities: string[];
  outputModalities: string[];
  promptPriceUsdPerToken: number;
  completionPriceUsdPerToken: number;
  requestPriceUsd: number;
  isFree: boolean;
  isDynamicRouter: boolean;
  supportsText: boolean;
  supportsImage: boolean;
  supportsVideo: boolean;
  supportsAudioInput: boolean;
  supportsAudioOutput: boolean;
  supportsJson: boolean;
  supportsStructuredOutputs: boolean;
  supportsTools: boolean;
  supportsReasoning: boolean;
  qualityScore: number;
  speedScore: number;
  candidateFamily?: string;
  excludedReason?: string;
}

export interface OpenRouterCandidateEvaluation {
  family: string;
  label: string;
  freeModelId: string | null;
  paidModelId: string | null;
  available: boolean;
  supportsVision: boolean;
  supportsVideo: boolean;
  supportsAudioInput: boolean;
  supportsJson: boolean;
  supportsStructuredOutputs: boolean;
  contextLength: number;
  promptPricePerMillion: number | null;
  completionPricePerMillion: number | null;
  notes: string;
}

export interface OpenRouterCatalogState {
  models: OpenRouterModelRecord[];
  fetchedAt: number;
  source: "live" | "cache" | "empty";
  stale: boolean;
  lastError: string | null;
}

interface PersistedCatalogFile {
  version: number;
  fetchedAt: number;
  models: OpenRouterModelRecord[];
}

export const REQUESTED_CANDIDATE_FAMILIES: Array<{
  family: string;
  label: string;
  match: (idLower: string) => boolean;
  roleHint: string;
}> = [
  {
    family: "muse-ember-1.1",
    label: "Muse Ember 1.1",
    match: (id) => id === "meta/muse-ember-1.1" || id.startsWith("meta/muse-ember-1.1:"),
    roleHint: "Multimodal (text/image/video/audio) ultra-cheap editing & analysis",
  },
  {
    family: "nemotron-3.5-super-vl",
    label: "Nemotron 3.5 Super VL",
    match: (id) => id === "nvidia/nemotron-3.5-super-vl" || id.startsWith("nvidia/nemotron-3.5-super-vl:"),
    roleHint: "Visual understanding (text/image/video) + structured JSON",
  },
  {
    family: "nemotron-3.5-lightning",
    label: "Nemotron 3.5 Lightning",
    match: (id) => id === "nvidia/nemotron-3.5-lightning" || id.startsWith("nvidia/nemotron-3.5-lightning:"),
    roleHint: "Ultra-fast low-cost text, captions & on-screen text",
  },
  {
    family: "nemotron-3-ultra",
    label: "Nemotron 3 Ultra",
    match: (id) =>
      id === "nvidia/nemotron-3-ultra-550b-a55b" || id.startsWith("nvidia/nemotron-3-ultra-550b-a55b:"),
    roleHint: "Large-scale reasoning for editing decisions & hook analysis",
  },
  {
    family: "nemotron-3-nano-omni",
    label: "Nemotron 3 Nano Omni",
    match: (id) => id.includes("nemotron-3-nano-omni"),
    roleHint: "Omni multimodal (text/image/video/audio) reasoning",
  },
  {
    family: "glm-5.3",
    label: "GLM 5.3",
    match: (id) => id === "z-ai/glm-5.3" || id === "z-ai/glm-5.3:free",
    roleHint: "Long-context reasoning & structured editing decisions",
  },
  {
    family: "gemma-4-31b",
    label: "Gemma 4 31B",
    match: (id) => id === "google/gemma-4-31b-it" || id === "google/gemma-4-31b-it:free",
    roleHint: "Balanced vision/video + reasoning multimodal model",
  },
  {
    family: "intellect-4",
    label: "INTELLECT-4",
    match: (id) => id === "prime-intellect/intellect-4" || id === "prime-intellect/intellect-4:free",
    roleHint: "1M-context reasoning & structured JSON",
  },
  {
    family: "flint-1.1",
    label: "Flint 1.1",
    match: (id) => id === "recursive/flint-v1.1" || id === "recursive/flint-v1.1:free",
    roleHint: "Fast reasoning & JSON copywriting",
  },
];

let catalogPersistPath: string | null = null;
let catalogState: OpenRouterCatalogState = {
  models: [],
  fetchedAt: 0,
  source: "empty",
  stale: true,
  lastError: null,
};
let inFlightRefresh: Promise<OpenRouterCatalogState> | null = null;
let modelByIdMap = new Map<string, OpenRouterModelRecord>();

function parsePriceValue(raw: string | number | undefined): number {
  if (raw === undefined || raw === null || raw === "") return NaN;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export function isDynamicOpenRouterId(id: string): boolean {
  const lower = id.toLowerCase();
  return (
    lower === "openrouter/free" ||
    lower === "openrouter/auto" ||
    lower.startsWith("~") ||
    lower.endsWith("-latest") ||
    lower.includes("-latest:")
  );
}

function isAudioOnlyMusicModel(id: string, outputModalities: string[]): boolean {
  const lower = id.toLowerCase();
  return lower.includes("lyria") || (outputModalities.includes("audio") && !outputModalities.includes("text"));
}

function isBatchOrTeeVariant(id: string): boolean {
  const lower = id.toLowerCase();
  return lower.endsWith(":batch") || lower.endsWith(":tee");
}

function computeQualityAndSpeedScores(rec: {
  id: string;
  isFree: boolean;
  isDynamicRouter: boolean;
  supportsVideo: boolean;
  supportsImage: boolean;
  supportsAudioInput: boolean;
  supportsJson: boolean;
  supportsStructuredOutputs: boolean;
  supportsReasoning: boolean;
  contextLength: number;
  promptPriceUsdPerToken: number;
}): { qualityScore: number; speedScore: number; candidateFamily?: string } {
  const lower = rec.id.toLowerCase();
  let quality = 50;
  let speed = 50;

  if (rec.contextLength >= 1_000_000) quality += 10;
  else if (rec.contextLength >= 256_000) quality += 6;
  else if (rec.contextLength >= 128_000) quality += 3;

  if (rec.supportsStructuredOutputs) quality += 10;
  else if (rec.supportsJson) quality += 6;
  if (rec.supportsReasoning) quality += 6;
  if (rec.supportsVideo) quality += 8;
  if (rec.supportsImage) quality += 5;
  if (rec.supportsAudioInput) quality += 5;

  // Candidate family bonuses based on live modality/structured-output fit for KlipCut tasks
  let candidateFamily: string | undefined;
  for (const fam of REQUESTED_CANDIDATE_FAMILIES) {
    if (fam.match(lower)) {
      candidateFamily = fam.family;
      break;
    }
  }

  if (lower.includes("muse-ember-1.1")) {
    quality += 22;
    speed += 22;
  } else if (lower.includes("qwen3.8-omni-flash")) {
    quality += 20;
    speed += 24;
  } else if (lower.includes("nemotron-3.5-super-vl")) {
    quality += 19;
    speed += 14;
  } else if (lower.includes("glm-5.3-flash")) {
    quality += 17;
    speed += 22;
  } else if (lower.includes("glm-5.3")) {
    quality += 18;
    speed += 10;
  } else if (lower.includes("nemotron-3-ultra")) {
    quality += 17;
    speed += 4;
  } else if (lower.includes("intellect-4")) {
    quality += 16;
    speed += 10;
  } else if (lower.includes("gemma-4-31b")) {
    quality += 15;
    speed += 16;
  } else if (lower.includes("gemma-4-26b")) {
    quality += 13;
    speed += 20;
  } else if (lower.includes("nemotron-3-nano-omni")) {
    quality += 14;
    speed += 18;
  } else if (lower.includes("nemotron-3.5-lightning")) {
    quality += 10;
    speed += 32;
  } else if (lower.includes("flint-v1.1")) {
    quality += 12;
    speed += 20;
  } else if (lower.includes("flash") || lower.includes("mini") || lower.includes("nano") || lower.includes("fast")) {
    speed += 16;
  }

  if (rec.isFree) {
    // Free variants can be slightly slower under shared rate limits, never inflate quality artificially
    speed = Math.max(1, speed - 4);
  }
  if (rec.isDynamicRouter) {
    quality -= 15;
    speed -= 10;
  }

  return {
    qualityScore: Math.max(1, Math.min(100, quality)),
    speedScore: Math.max(1, Math.min(100, speed)),
    candidateFamily,
  };
}

/**
 * Parses a raw OpenRouter /models response entry into a strictly verified record.
 * Never infers video/audio support from text/image support.
 * Only marks a model free when prompt, completion, and request prices are explicitly verified as 0.
 */
export function parseOpenRouterRawModel(raw: OpenRouterRawModel): OpenRouterModelRecord | null {
  if (!raw || typeof raw.id !== "string" || !raw.id.trim()) return null;
  const id = raw.id.trim();
  const promptPrice = parsePriceValue(raw.pricing?.prompt);
  const completionPrice = parsePriceValue(raw.pricing?.completion);
  const requestPriceRaw = raw.pricing?.request !== undefined ? parsePriceValue(raw.pricing.request) : 0;
  const requestPrice = Number.isFinite(requestPriceRaw) ? requestPriceRaw : NaN;

  const hasValidPricing =
    Number.isFinite(promptPrice) && Number.isFinite(completionPrice) && Number.isFinite(requestPrice);
  const isFree = hasValidPricing && promptPrice === 0 && completionPrice === 0 && requestPrice === 0;

  const inputModalities = Array.isArray(raw.architecture?.input_modalities)
    ? raw.architecture!.input_modalities.map((m) => String(m).toLowerCase())
    : ["text"];
  const outputModalities = Array.isArray(raw.architecture?.output_modalities)
    ? raw.architecture!.output_modalities.map((m) => String(m).toLowerCase())
    : ["text"];

  const params = new Set(
    Array.isArray(raw.supported_parameters)
      ? raw.supported_parameters.map((p) => String(p).toLowerCase())
      : []
  );

  const supportsText = inputModalities.includes("text") && outputModalities.includes("text");
  const supportsImage = inputModalities.includes("image");
  const supportsVideo = inputModalities.includes("video");
  const supportsAudioInput = inputModalities.includes("audio");
  const supportsAudioOutput = outputModalities.includes("audio");
  const supportsStructuredOutputs = params.has("structured_outputs");
  const supportsJson = params.has("response_format") || supportsStructuredOutputs;
  const supportsTools = params.has("tools");
  const supportsReasoning = params.has("reasoning");
  const isDynamicRouter = isDynamicOpenRouterId(id);

  let excludedReason: string | undefined;
  if (isAudioOnlyMusicModel(id, outputModalities)) {
    excludedReason = "Music/audio-generation model (not suitable for analysis, JSON, or editing)";
  } else if (isBatchOrTeeVariant(id)) {
    excludedReason = "Specialized batch/TEE endpoint variant";
  } else if (!hasValidPricing) {
    excludedReason = "Missing verified pricing metadata";
  } else if (!supportsText) {
    excludedReason = "Does not support text input/output";
  }

  const contextLength = Number(raw.context_length || raw.top_provider?.context_length || 0);
  const scores = computeQualityAndSpeedScores({
    id,
    isFree,
    isDynamicRouter,
    supportsVideo,
    supportsImage,
    supportsAudioInput,
    supportsJson,
    supportsStructuredOutputs,
    supportsReasoning,
    contextLength,
    promptPriceUsdPerToken: Number.isFinite(promptPrice) ? promptPrice : 0,
  });

  return {
    id,
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : id,
    description:
      typeof raw.description === "string" && raw.description.trim()
        ? raw.description.trim().slice(0, 220)
        : "",
    contextLength: Number.isFinite(contextLength) && contextLength > 0 ? contextLength : 0,
    maxCompletionTokens:
      typeof raw.top_provider?.max_completion_tokens === "number"
        ? raw.top_provider.max_completion_tokens
        : undefined,
    inputModalities,
    outputModalities,
    promptPriceUsdPerToken: Number.isFinite(promptPrice) ? promptPrice : 0,
    completionPriceUsdPerToken: Number.isFinite(completionPrice) ? completionPrice : 0,
    requestPriceUsd: Number.isFinite(requestPrice) ? requestPrice : 0,
    isFree,
    isDynamicRouter,
    supportsText,
    supportsImage,
    supportsVideo,
    supportsAudioInput,
    supportsAudioOutput,
    supportsJson,
    supportsStructuredOutputs,
    supportsTools,
    supportsReasoning,
    qualityScore: scores.qualityScore,
    speedScore: scores.speedScore,
    candidateFamily: scores.candidateFamily,
    excludedReason,
  };
}

function rebuildModelIndex(): void {
  const next = new Map<string, OpenRouterModelRecord>();
  for (const m of catalogState.models) {
    next.set(m.id, m);
  }
  modelByIdMap = next;
}

export function initOpenRouterCatalog(workRoot: string): void {
  catalogPersistPath = path.join(workRoot, "openrouter_catalog_cache.json");
  try {
    if (!fs.existsSync(catalogPersistPath)) return;
    const raw = JSON.parse(fs.readFileSync(catalogPersistPath, "utf8")) as Partial<PersistedCatalogFile>;
    if (Array.isArray(raw.models) && raw.models.length > 0 && typeof raw.fetchedAt === "number") {
      catalogState = {
        models: raw.models,
        fetchedAt: raw.fetchedAt,
        source: "cache",
        stale: Date.now() - raw.fetchedAt > DEFAULT_CATALOG_TTL_MS,
        lastError: null,
      };
      rebuildModelIndex();
    }
  } catch (err) {
    console.warn(
      "[openRouterCatalog] Failed loading cached catalog:",
      err instanceof Error ? err.message : String(err)
    );
  }
}

function persistCatalogSync(): void {
  if (!catalogPersistPath) return;
  try {
    const payload: PersistedCatalogFile = {
      version: 1,
      fetchedAt: catalogState.fetchedAt,
      models: catalogState.models,
    };
    fs.mkdirSync(path.dirname(catalogPersistPath), { recursive: true });
    fs.writeFileSync(catalogPersistPath, JSON.stringify(payload), "utf8");
  } catch (err) {
    console.warn(
      "[openRouterCatalog] Failed saving cached catalog:",
      err instanceof Error ? err.message : String(err)
    );
  }
}

export async function refreshOpenRouterCatalog(opts?: {
  force?: boolean;
  ttlMs?: number;
  fetcher?: typeof fetch;
}): Promise<OpenRouterCatalogState> {
  const ttlMs = opts?.ttlMs ?? DEFAULT_CATALOG_TTL_MS;
  const now = Date.now();
  if (
    !opts?.force &&
    catalogState.models.length > 0 &&
    now - catalogState.fetchedAt < ttlMs
  ) {
    catalogState.stale = false;
    return catalogState;
  }

  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const doFetch = async (): Promise<OpenRouterCatalogState> => {
    const fetchFn = opts?.fetcher || fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
      };
      const apiKey = process.env.OPENROUTER_API_KEY?.trim();
      if (apiKey && !apiKey.startsWith("YOUR_")) {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      const res = await fetchFn(OPENROUTER_MODELS_URL, {
        method: "GET",
        headers,
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`OpenRouter models API HTTP ${res.status}: ${body.slice(0, 200)}`);
      }
      const payload = (await res.json()) as { data?: OpenRouterRawModel[] };
      if (!Array.isArray(payload.data)) {
        throw new Error("OpenRouter models API returned unexpected payload.");
      }

      const parsed: OpenRouterModelRecord[] = [];
      for (const raw of payload.data) {
        const rec = parseOpenRouterRawModel(raw);
        if (rec) parsed.push(rec);
      }

      catalogState = {
        models: parsed,
        fetchedAt: Date.now(),
        source: "live",
        stale: false,
        lastError: null,
      };
      rebuildModelIndex();
      persistCatalogSync();
      return catalogState;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      catalogState = {
        ...catalogState,
        stale: true,
        lastError: message.slice(0, 260),
      };
      return catalogState;
    } finally {
      clearTimeout(timer);
      inFlightRefresh = null;
    }
  };

  inFlightRefresh = doFetch();
  return inFlightRefresh;
}

export function getOpenRouterCatalogState(): OpenRouterCatalogState {
  const stale =
    catalogState.models.length === 0 || Date.now() - catalogState.fetchedAt > DEFAULT_CATALOG_TTL_MS;
  return {
    ...catalogState,
    stale: stale || catalogState.stale,
  };
}

export function getOpenRouterModelById(modelId: string): OpenRouterModelRecord | undefined {
  return modelByIdMap.get(modelId);
}

/**
 * Returns usable OpenRouter models (excluding music-only, batch/TEE, and invalid-pricing entries).
 * By default also excludes dynamic routers (`openrouter/free`, `~*`) for predictable production pinning.
 */
export function getUsableOpenRouterModels(opts?: {
  includeDynamicRouters?: boolean;
  freeOnly?: boolean;
  paidOnly?: boolean;
}): OpenRouterModelRecord[] {
  return catalogState.models.filter((m) => {
    if (m.excludedReason) return false;
    if (!opts?.includeDynamicRouters && m.isDynamicRouter) return false;
    if (opts?.freeOnly && !m.isFree) return false;
    if (opts?.paidOnly && m.isFree) return false;
    return true;
  });
}

/**
 * Curated subset of high-signal models (requested candidates + top discovered free & ultra-cheap models)
 * so the Studio UI and auto-router stay focused on the best options instead of flooding 400+ models.
 */
export function getCuratedOpenRouterModels(): OpenRouterModelRecord[] {
  const usable = getUsableOpenRouterModels({ includeDynamicRouters: false });
  const selected = new Map<string, OpenRouterModelRecord>();

  // 1. Always include all available requested candidate families (both free and paid variants)
  for (const m of usable) {
    if (m.candidateFamily) {
      selected.set(m.id, m);
    }
  }

  // 2. Include ALL verified pinned free models (usually small focused set)
  for (const m of usable) {
    if (m.isFree) {
      selected.set(m.id, m);
    }
  }

  // 3. Discover top cheap multimodal (image+video+audio) paid models from live catalogue
  const discoveredOmni = usable
    .filter(
      (m) =>
        !m.isFree &&
        m.supportsImage &&
        m.supportsVideo &&
        m.promptPriceUsdPerToken <= 0.0000005
    )
    .sort((a, b) => b.qualityScore - a.qualityScore || a.promptPriceUsdPerToken - b.promptPriceUsdPerToken)
    .slice(0, 6);
  for (const m of discoveredOmni) {
    selected.set(m.id, m);
  }

  // 4. Discover top ultra-cheap fast text+JSON models
  const discoveredFastText = usable
    .filter(
      (m) =>
        !m.isFree &&
        !m.supportsImage &&
        m.supportsJson &&
        m.promptPriceUsdPerToken <= 0.00000025
    )
    .sort((a, b) => b.speedScore - a.speedScore || b.qualityScore - a.qualityScore)
    .slice(0, 4);
  for (const m of discoveredFastText) {
    selected.set(m.id, m);
  }

  return Array.from(selected.values()).sort((a, b) => {
    if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
    if (Boolean(a.candidateFamily) !== Boolean(b.candidateFamily)) {
      return a.candidateFamily ? -1 : 1;
    }
    return b.qualityScore - a.qualityScore || a.promptPriceUsdPerToken - b.promptPriceUsdPerToken;
  });
}

export function evaluateRequestedCandidates(): OpenRouterCandidateEvaluation[] {
  const usable = getUsableOpenRouterModels({ includeDynamicRouters: false });
  return REQUESTED_CANDIDATE_FAMILIES.map((fam) => {
    const matches = usable.filter((m) => fam.match(m.id.toLowerCase()));
    const freeMatch = matches.find((m) => m.isFree) || null;
    const paidMatch = matches.find((m) => !m.isFree) || null;
    const rep = freeMatch || paidMatch;
    if (!rep) {
      return {
        family: fam.family,
        label: fam.label,
        freeModelId: null,
        paidModelId: null,
        available: false,
        supportsVision: false,
        supportsVideo: false,
        supportsAudioInput: false,
        supportsJson: false,
        supportsStructuredOutputs: false,
        contextLength: 0,
        promptPricePerMillion: null,
        completionPricePerMillion: null,
        notes: `Not currently found in live OpenRouter catalogue (${fam.roleHint})`,
      };
    }
    const modalityList = [
      rep.supportsText ? "text" : null,
      rep.supportsImage ? "image" : null,
      rep.supportsVideo ? "video" : null,
      rep.supportsAudioInput ? "audio" : null,
    ]
      .filter(Boolean)
      .join("/");
    const jsonNote = rep.supportsStructuredOutputs
      ? "strict JSON schema"
      : rep.supportsJson
      ? "response_format JSON"
      : "prompt-guided JSON only";
    return {
      family: fam.family,
      label: fam.label,
      freeModelId: freeMatch?.id || null,
      paidModelId: paidMatch?.id || null,
      available: true,
      supportsVision: rep.supportsImage,
      supportsVideo: rep.supportsVideo,
      supportsAudioInput: rep.supportsAudioInput,
      supportsJson: rep.supportsJson,
      supportsStructuredOutputs: rep.supportsStructuredOutputs,
      contextLength: rep.contextLength,
      promptPricePerMillion: paidMatch
        ? Number((paidMatch.promptPriceUsdPerToken * 1_000_000).toFixed(4))
        : 0,
      completionPricePerMillion: paidMatch
        ? Number((paidMatch.completionPriceUsdPerToken * 1_000_000).toFixed(4))
        : 0,
      notes: `${modalityList}; ${jsonNote}. ${fam.roleHint}`,
    };
  });
}

export function estimateOpenRouterCostUsd(
  modelId: string,
  inputTokens: number,
  outputTokens: number
): { costUsd: number; isFree: boolean; knownPricing: boolean } {
  const rec = modelByIdMap.get(modelId);
  if (!rec) {
    // Unknown model: conservatively assume NOT free!
    const fallback = (Math.max(0, inputTokens) * 0.0000005) + (Math.max(0, outputTokens) * 0.0000015);
    return { costUsd: Number(fallback.toFixed(6)), isFree: false, knownPricing: false };
  }
  if (rec.isFree) {
    return { costUsd: 0, isFree: true, knownPricing: true };
  }
  const cost =
    Math.max(0, inputTokens) * rec.promptPriceUsdPerToken +
    Math.max(0, outputTokens) * rec.completionPriceUsdPerToken +
    rec.requestPriceUsd;
  return { costUsd: Number(cost.toFixed(6)), isFree: false, knownPricing: true };
}

export async function testOpenRouterConnection(opts?: {
  apiKey?: string | null;
  fetcher?: typeof fetch;
}): Promise<{
  ok: boolean;
  status: "valid" | "not_configured" | "invalid_key" | "error";
  message: string;
  keyLabel?: string;
  usageUsd?: number;
  limitUsd?: number | null;
  limitRemainingUsd?: number | null;
  isFreeTier?: boolean;
}> {
  const rawKey = (opts?.apiKey ?? process.env.OPENROUTER_API_KEY)?.trim() || "";
  const apiKey = rawKey && !rawKey.startsWith("YOUR_") ? rawKey : "";
  if (!apiKey) {
    return {
      ok: false,
      status: "not_configured",
      message: "OPENROUTER_API_KEY is not configured in the server environment.",
    };
  }

  const fetchFn = opts?.fetcher || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetchFn(OPENROUTER_KEY_INFO_URL, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    const text = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        status: "invalid_key",
        message: "OpenRouter rejected the API key (unauthorized).",
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: "error",
        message: `OpenRouter key check failed (HTTP ${res.status}).`,
      };
    }
    let parsed: {
      data?: {
        label?: string;
        usage?: number;
        limit?: number | null;
        limit_remaining?: number | null;
        is_free_tier?: boolean;
      };
    } = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      // ignore non-json body
    }
    const d = parsed.data;
    return {
      ok: true,
      status: "valid",
      message: d?.is_free_tier
        ? "Connected to OpenRouter (free tier — rate limits apply)."
        : "Connected to OpenRouter.",
      keyLabel: typeof d?.label === "string" ? d.label : undefined,
      usageUsd: typeof d?.usage === "number" ? Number(d.usage.toFixed(4)) : undefined,
      limitUsd: typeof d?.limit === "number" ? d.limit : null,
      limitRemainingUsd:
        typeof d?.limit_remaining === "number" ? Number(d.limit_remaining.toFixed(4)) : null,
      isFreeTier: Boolean(d?.is_free_tier),
    };
  } catch (err) {
    return {
      ok: false,
      status: "error",
      message:
        err instanceof Error
          ? `OpenRouter connection check failed: ${err.message.slice(0, 140)}`
          : "OpenRouter connection check failed.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export function getOpenRouterCatalogSummary() {
  const usable = getUsableOpenRouterModels({ includeDynamicRouters: false });
  const curated = getCuratedOpenRouterModels();
  const freeModels = usable.filter((m) => m.isFree);
  const paidModels = curated.filter((m) => !m.isFree);
  const dynamicRouter = modelByIdMap.get("openrouter/free");

  return {
    fetchedAt: catalogState.fetchedAt ? new Date(catalogState.fetchedAt).toISOString() : null,
    source: catalogState.source,
    stale: catalogState.stale,
    lastError: catalogState.lastError,
    totalCatalogCount: catalogState.models.length,
    usableCount: usable.length,
    freeCount: freeModels.length,
    paidCuratedCount: paidModels.length,
    dynamicFreeRouterAvailable: Boolean(dynamicRouter),
    candidateEvaluations: evaluateRequestedCandidates(),
    freeModels: freeModels.map((m) => ({
      id: m.id,
      name: m.name,
      contextLength: m.contextLength,
      inputModalities: m.inputModalities,
      outputModalities: m.outputModalities,
      supportsVision: m.supportsImage,
      supportsVideo: m.supportsVideo,
      supportsAudioInput: m.supportsAudioInput,
      supportsJson: m.supportsJson,
      supportsStructuredOutputs: m.supportsStructuredOutputs,
      supportsTools: m.supportsTools,
      supportsReasoning: m.supportsReasoning,
      isFree: true,
      promptPricePerMillion: 0,
      completionPricePerMillion: 0,
      qualityScore: m.qualityScore,
      speedScore: m.speedScore,
      candidateFamily: m.candidateFamily || null,
    })),
    paidModels: paidModels.map((m) => ({
      id: m.id,
      name: m.name,
      contextLength: m.contextLength,
      inputModalities: m.inputModalities,
      outputModalities: m.outputModalities,
      supportsVision: m.supportsImage,
      supportsVideo: m.supportsVideo,
      supportsAudioInput: m.supportsAudioInput,
      supportsJson: m.supportsJson,
      supportsStructuredOutputs: m.supportsStructuredOutputs,
      supportsTools: m.supportsTools,
      supportsReasoning: m.supportsReasoning,
      isFree: false,
      promptPricePerMillion: Number((m.promptPriceUsdPerToken * 1_000_000).toFixed(4)),
      completionPricePerMillion: Number((m.completionPriceUsdPerToken * 1_000_000).toFixed(4)),
      qualityScore: m.qualityScore,
      speedScore: m.speedScore,
      candidateFamily: m.candidateFamily || null,
    })),
  };
}

export function _setCatalogForTests(models: OpenRouterModelRecord[], fetchedAt = Date.now()): void {
  catalogState = {
    models,
    fetchedAt,
    source: "live",
    stale: false,
    lastError: null,
  };
  rebuildModelIndex();
}

export function _resetCatalogForTests(): void {
  catalogPersistPath = null;
  catalogState = {
    models: [],
    fetchedAt: 0,
    source: "empty",
    stale: true,
    lastError: null,
  };
  inFlightRefresh = null;
  modelByIdMap.clear();
}
