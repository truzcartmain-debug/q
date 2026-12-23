import {
  addResearchEntry,
  getAiHuntSettings,
  getAiHuntStore,
  getRegistryModel,
  upsertRegistryModel,
} from "./aiHuntMemory.ts";
import {
  isSafePublicHttpsUrl,
  sanitizeUntrustedText,
  type AiHuntProvider,
  type AiHuntResearchEntry,
} from "./aiHuntTypes.ts";

export interface ResearchRecordInput {
  canonicalKey: string;
  sourceType: AiHuntResearchEntry["sourceType"];
  sourceTitle: string;
  sourceUrl: string;
  rawContent: string;
  extractedCapabilities?: string[];
  extractedLimitations?: string[];
  confidence?: number;
}

export interface ExternalSearchResult {
  title: string;
  url: string;
  snippet: string;
}

/**
 * Record a verified research note with provenance, sanitized untrusted text,
 * SSRF URL check, and automatic contradiction flagging against prior notes.
 */
export function recordResearchEntry(input: ResearchRecordInput): {
  ok: boolean;
  entry?: AiHuntResearchEntry;
  error?: string;
} {
  const model = getRegistryModel(input.canonicalKey);
  if (!model) {
    return { ok: false, error: `Model ${input.canonicalKey} not found in registry.` };
  }

  const url = (input.sourceUrl || "").trim();
  if (url && !isSafePublicHttpsUrl(url)) {
    return {
      ok: false,
      error: "Source URL rejected: must be a public HTTPS URL (private/local hosts blocked).",
    };
  }

  const sanitizedSummary = sanitizeUntrustedText(input.rawContent, 1200);
  const sanitizedTitle = sanitizeUntrustedText(input.sourceTitle, 180) || "Untitled source";

  const caps = (input.extractedCapabilities || [])
    .map((c) => sanitizeUntrustedText(c, 120))
    .filter(Boolean);
  const lims = (input.extractedLimitations || [])
    .map((c) => sanitizeUntrustedText(c, 160))
    .filter(Boolean);

  // Detect simple factual contradiction with most recent entry for same model
  const store = getAiHuntStore();
  const previous = store.researchMemory.find(
    (e) => e.recordId === model.canonicalKey
  );
  let contradictsEntryId: string | null = null;
  if (previous) {
    const prevText = `${previous.summary} ${previous.extractedCapabilities.join(" ")}`.toLowerCase();
    const currText = `${sanitizedSummary} ${caps.join(" ")}`.toLowerCase();
    const videoConflict =
      (prevText.includes("no video") && currText.includes("native video")) ||
      (prevText.includes("native video") && currText.includes("no video"));
    const priceConflict =
      (prevText.includes("free") && currText.includes("paid only")) ||
      (prevText.includes("paid only") && currText.includes("free tier"));
    if (videoConflict || priceConflict) {
      contradictsEntryId = previous.id;
    }
  }

  const confidence = Math.max(0.1, Math.min(0.99, input.confidence ?? 0.65));

  const entry = addResearchEntry({
    recordId: model.canonicalKey,
    provider: model.provider,
    modelId: model.modelId,
    retrievedAt: new Date().toISOString(),
    sourceType: input.sourceType,
    sourceTitle: sanitizedTitle,
    sourceUrl: url,
    summary: sanitizedSummary,
    extractedCapabilities: caps,
    extractedLimitations: lims,
    confidence,
    contradictsEntryId,
    untrustedContentSanitized: true,
  });

  // Update registry record metadata cleanly
  model.researchSummary = sanitizedSummary.slice(0, 400);
  model.researchConfidence = Number(
    Math.max(model.researchConfidence, confidence).toFixed(2)
  );
  if (url && !model.researchSourceLinks.includes(url)) {
    model.researchSourceLinks = [...model.researchSourceLinks.slice(0, 9), url];
  }
  if (lims.length > 0) {
    model.knownLimitations = Array.from(
      new Set([...model.knownLimitations, ...lims])
    ).slice(0, 12);
  }
  upsertRegistryModel(model);

  return { ok: true, entry };
}

/**
 * Safely fetch & sanitize a public HTTPS documentation/model-card URL (no redirects to private IPs).
 */
export async function fetchAndResearchUrl(
  canonicalKey: string,
  url: string,
  sourceType: AiHuntResearchEntry["sourceType"] = "official_docs",
  fetchFn: typeof fetch = globalThis.fetch
): Promise<{ ok: boolean; entry?: AiHuntResearchEntry; error?: string }> {
  const settings = getAiHuntSettings();
  if (!settings.allowExternalResearch) {
    return { ok: false, error: "External research is disabled in AI Hunt settings." };
  }
  if (!isSafePublicHttpsUrl(url)) {
    return {
      ok: false,
      error: "Blocked URL: only public HTTPS documentation URLs are permitted.",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetchFn(url, {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": "HopeClips-AI-Hunt-Research/1.0",
        Accept: "text/html,application/json,text/plain;q=0.9",
      },
      signal: controller.signal,
    });
    if (res.status >= 300 && res.status < 400) {
      return { ok: false, error: `Refused redirect (HTTP ${res.status}) for SSRF safety.` };
    }
    if (!res.ok) {
      return { ok: false, error: `Documentation fetch returned HTTP ${res.status}.` };
    }
    const raw = (await res.text()).slice(0, 40_000);
    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? sanitizeUntrustedText(titleMatch[1], 140) : url;

    const extractedCapabilities: string[] = [];
    const lower = raw.toLowerCase();
    if (/\bstructured\s+output|json\s+schema\b/.test(lower)) extractedCapabilities.push("structured_json");
    if (/\bfunction\s+calling|tool\s+use\b/.test(lower)) extractedCapabilities.push("function_calling");
    if (/\bvideo\s+understanding|native\s+video\b/.test(lower)) extractedCapabilities.push("video_understanding");
    if (/\baudio\s+transcription|speech[- ]to[- ]text\b/.test(lower)) extractedCapabilities.push("audio_transcription");
    if (/\btext[- ]to[- ]speech|\btts\b/.test(lower)) extractedCapabilities.push("tts");
    if (/\bimage\s+generation\b/.test(lower)) extractedCapabilities.push("image_generation");

    const extractedLimitations: string[] = [];
    if (/\bdeprecat(ed|ion)\b/.test(lower)) extractedLimitations.push("Deprecation notice mentioned in source.");
    if (/\bpreview\b/.test(lower)) extractedLimitations.push("Model marked as preview in source.");

    return recordResearchEntry({
      canonicalKey,
      sourceType,
      sourceTitle: title,
      sourceUrl: url,
      rawContent: raw,
      extractedCapabilities,
      extractedLimitations,
      confidence: sourceType === "official_docs" || sourceType === "model_card" ? 0.78 : 0.6,
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to fetch external research URL.",
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Optional configurable external search adapter (`AI_HUNT_SEARCH_URL` + `AI_HUNT_SEARCH_API_KEY`).
 * Gracefully reports unconfigured state instead of fabricating search results.
 */
export async function searchExternalModelDocs(
  query: string,
  fetchFn: typeof fetch = globalThis.fetch
): Promise<{
  configured: boolean;
  provider: string;
  results: ExternalSearchResult[];
  error: string | null;
}> {
  const settings = getAiHuntSettings();
  if (!settings.allowExternalResearch) {
    return {
      configured: false,
      provider: "disabled",
      results: [],
      error: "External research is disabled in AI Hunt settings.",
    };
  }

  const searchUrl = (process.env.AI_HUNT_SEARCH_URL || "").trim();
  const searchKey = (process.env.AI_HUNT_SEARCH_API_KEY || "").trim();

  if (!searchUrl) {
    return {
      configured: false,
      provider: "none",
      results: [],
      error:
        "No external web-search endpoint configured. Set AI_HUNT_SEARCH_URL (and optional AI_HUNT_SEARCH_API_KEY) to enable live web search.",
    };
  }

  if (!isSafePublicHttpsUrl(searchUrl)) {
    return {
      configured: false,
      provider: "blocked",
      results: [],
      error: "AI_HUNT_SEARCH_URL rejected: must be a public HTTPS URL.",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const target = `${searchUrl}${searchUrl.includes("?") ? "&" : "?"}q=${encodeURIComponent(query)}`;
    const headers: Record<string, string> = { Accept: "application/json" };
    if (searchKey) headers.Authorization = `Bearer ${searchKey}`;

    const res = await fetchFn(target, { method: "GET", headers, signal: controller.signal });
    if (!res.ok) {
      return {
        configured: true,
        provider: "custom_search_adapter",
        results: [],
        error: `Search endpoint returned HTTP ${res.status}.`,
      };
    }
    const json = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; snippet?: string; content?: string }>;
      web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
    };
    const rawItems = Array.isArray(json.results)
      ? json.results
      : Array.isArray(json.web?.results)
        ? json.web.results
        : [];

    const results: ExternalSearchResult[] = rawItems
      .filter((r) => typeof r.url === "string" && isSafePublicHttpsUrl(r.url))
      .slice(0, 10)
      .map((r) => ({
        title: sanitizeUntrustedText(r.title || r.url || "", 160),
        url: r.url as string,
        snippet: sanitizeUntrustedText(
          (r as { snippet?: string; description?: string; content?: string }).snippet ||
            (r as { description?: string }).description ||
            (r as { content?: string }).content ||
            "",
          400
        ),
      }));

    return {
      configured: true,
      provider: "custom_search_adapter",
      results,
      error: null,
    };
  } catch (err) {
    return {
      configured: true,
      provider: "custom_search_adapter",
      results: [],
      error: err instanceof Error ? err.message : "External search request failed.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export function getResearchAdapterStatus(): {
  allowExternalResearch: boolean;
  externalSearchConfigured: boolean;
  officialApiProviders: AiHuntProvider[];
} {
  return {
    allowExternalResearch: getAiHuntSettings().allowExternalResearch,
    externalSearchConfigured: Boolean((process.env.AI_HUNT_SEARCH_URL || "").trim()),
    officialApiProviders: ["gemini", "openrouter", "groq", "openai"],
  };
}
