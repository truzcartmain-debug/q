import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  _resetCatalogForTests,
  _setCatalogForTests,
  estimateOpenRouterCostUsd,
  evaluateRequestedCandidates,
  getUsableOpenRouterModels,
  parseOpenRouterRawModel,
  refreshOpenRouterCatalog,
  testOpenRouterConnection,
} from "./openRouterCatalog.ts";
import {
  _resetRouterHealthForTests,
  extractCleanJsonText,
  runTaskWithFallback,
  selectCandidateModels,
} from "./aiRouter.ts";
import {
  _resetUsagePolicyForTests,
  enforceAiCreditAndSpendGuard,
  getEmergencySpendSummary,
  getRecentAiRequestLog,
  recordAiUsageOutcome,
} from "./usagePolicy.ts";

const savedEnv: Record<string, string | undefined> = {};

function setEnv(patch: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in savedEnv)) savedEnv[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

const sampleRawCatalog = [
  {
    id: "nvidia/nemotron-3.5-super-vl:free",
    name: "NVIDIA: Nemotron 3.5 Super VL (free)",
    context_length: 1_000_000,
    architecture: { input_modalities: ["text", "image", "video"], output_modalities: ["text"] },
    pricing: { prompt: "0", completion: "0" },
    supported_parameters: ["reasoning", "response_format", "structured_outputs", "tools"],
  },
  {
    id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    name: "NVIDIA: Nemotron 3 Nano Omni (free)",
    context_length: 256_000,
    architecture: { input_modalities: ["text", "audio", "image", "video"], output_modalities: ["text"] },
    pricing: { prompt: "0", completion: "0" },
    supported_parameters: ["reasoning", "tools"],
  },
  {
    id: "z-ai/glm-5.3:free",
    name: "Z.ai: GLM 5.3 (free)",
    context_length: 1_048_576,
    architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    pricing: { prompt: "0", completion: "0" },
    supported_parameters: ["reasoning", "response_format", "structured_outputs", "tools"],
  },
  {
    id: "nvidia/nemotron-3.5-lightning:free",
    name: "NVIDIA: Nemotron 3.5 Lightning (free)",
    context_length: 1_000_000,
    architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    pricing: { prompt: "0", completion: "0" },
    supported_parameters: ["reasoning", "tools"],
  },
  {
    id: "meta/muse-ember-1.1",
    name: "Meta: Muse Ember 1.1",
    context_length: 1_048_576,
    architecture: { input_modalities: ["text", "image", "video", "file", "audio"], output_modalities: ["text"] },
    pricing: { prompt: "0.00000007", completion: "0.00000035" },
    supported_parameters: ["reasoning", "response_format", "structured_outputs", "tools"],
  },
  {
    id: "nvidia/nemotron-3.5-lightning",
    name: "NVIDIA: Nemotron 3.5 Lightning",
    context_length: 262_144,
    architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    pricing: { prompt: "0.000000025", completion: "0.0000001" },
    supported_parameters: ["reasoning", "response_format", "structured_outputs", "tools"],
  },
  {
    id: "openrouter/free",
    name: "Free Models Router",
    context_length: 200_000,
    architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
    pricing: { prompt: "0", completion: "0" },
    supported_parameters: ["response_format", "structured_outputs"],
  },
  {
    id: "google/lyria-4",
    name: "Google: Lyria 4",
    context_length: 1_048_576,
    architecture: { input_modalities: ["text", "audio"], output_modalities: ["text", "audio"] },
    pricing: { prompt: "0", completion: "0" },
    supported_parameters: ["response_format"],
  },
];

beforeEach(() => {
  _resetCatalogForTests();
  _resetRouterHealthForTests();
  _resetUsagePolicyForTests();
  setEnv({
    GEMINI_API_KEY: "test-gemini",
    OPENAI_API_KEY: "test-openai",
    GROQ_API_KEY: "test-groq",
    OPENROUTER_API_KEY: "test-openrouter",
  });
});

afterEach(() => {
  _resetCatalogForTests();
  _resetRouterHealthForTests();
  _resetUsagePolicyForTests();
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  for (const k of Object.keys(savedEnv)) delete savedEnv[k];
});

test("parseOpenRouterRawModel enforces exact pricing & never infers unsupported modalities", () => {
  const glm = parseOpenRouterRawModel(sampleRawCatalog[2])!;
  assert.equal(glm.isFree, true);
  assert.equal(glm.supportsImage, false);
  assert.equal(glm.supportsVideo, false);
  assert.equal(glm.supportsAudioInput, false);
  assert.equal(glm.supportsJson, true);

  const ember = parseOpenRouterRawModel(sampleRawCatalog[4])!;
  assert.equal(ember.isFree, false);
  assert.equal(ember.supportsImage, true);
  assert.equal(ember.supportsVideo, true);
  assert.equal(ember.supportsAudioInput, true);

  const router = parseOpenRouterRawModel(sampleRawCatalog[6])!;
  assert.equal(router.isDynamicRouter, true);

  const lyria = parseOpenRouterRawModel(sampleRawCatalog[7])!;
  assert.ok(lyria.excludedReason, "Music-only model should be excluded from analysis/JSON routing");

  const missingPrice = parseOpenRouterRawModel({
    id: "unknown/model",
    architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    pricing: {},
  })!;
  assert.equal(missingPrice.isFree, false);
  assert.ok(missingPrice.excludedReason);
});

test("refreshOpenRouterCatalog fetches live JSON and excludes dynamic routers by default", async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ data: sampleRawCatalog }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  const state = await refreshOpenRouterCatalog({ force: true, fetcher: mockFetch });
  assert.equal(state.source, "live");
  assert.equal(state.lastError, null);

  const usable = getUsableOpenRouterModels();
  assert.equal(usable.some((m) => m.id === "openrouter/free"), false);
  assert.equal(usable.some((m) => m.id === "google/lyria-4"), false);
  assert.equal(usable.some((m) => m.id === "nvidia/nemotron-3.5-super-vl:free"), true);

  const evals = evaluateRequestedCandidates();
  const superVl = evals.find((e) => e.family === "nemotron-3.5-super-vl");
  assert.equal(superVl?.available, true);
  assert.equal(superVl?.freeModelId, "nvidia/nemotron-3.5-super-vl:free");
});

test("free_only mode strictly excludes paid models even when preferredModel is paid", async () => {
  const parsed = sampleRawCatalog.map((m) => parseOpenRouterRawModel(m)!).filter(Boolean);
  _setCatalogForTests(parsed);

  const visSel = selectCandidateModels({
    task: "video_analysis",
    mode: "free_only",
    preferredModel: "gpt-4o",
    requirements: { requiresVision: true, requiresJson: true },
  });
  assert.ok(visSel.primaryEligible.length >= 1);
  assert.equal(
    visSel.primaryEligible.every((m) => m.isFree === true && m.provider === "openrouter"),
    true,
    "Paid models must NEVER be selected in free_only mode"
  );
  assert.equal(visSel.primaryEligible[0].id, "nvidia/nemotron-3.5-super-vl:free");

  // Audio transcription has NO free OpenRouter model -> must fail clearly, NOT call paid Groq/OpenAI/Gemini
  await assert.rejects(
    runTaskWithFallback({
      task: "audio_transcription",
      mode: "free_only",
      contents: "transcribe me",
      requirements: { requiresAudioTranscription: true },
      customExecutor: async () => ({ text: "should never run" }),
    }),
    /free-only mode blocks all paid models/i
  );
});

test("free_only mode falls back across free models on 429 and logs tokens/cost/fallback", async () => {
  const parsed = sampleRawCatalog.map((m) => parseOpenRouterRawModel(m)!).filter(Boolean);
  _setCatalogForTests(parsed);

  const attempted: string[] = [];
  const res = await runTaskWithFallback({
    task: "editing_decisions",
    mode: "free_only",
    contents: "Decide cut points",
    config: { responseMimeType: "application/json" },
    customExecutor: async (spec) => {
      attempted.push(spec.id);
      if (spec.id === "nvidia/nemotron-3.5-super-vl:free") {
        const err = new Error("429 Too Many Requests: free rate limit reached") as Error & {
          status?: number;
        };
        err.status = 429;
        throw err;
      }
      return {
        text: '<think>planning cuts</think>```json\n{"cuts":[1,5]}\n```',
        totalTokens: 180,
      };
    },
  });

  assert.equal(res.fallbackUsed, true);
  assert.equal(res.providerUsed, "openrouter");
  assert.notEqual(res.modelUsed, "nvidia/nemotron-3.5-super-vl:free");
  assert.equal(res.text, '{"cuts":[1,5]}');
  assert.ok(attempted.length >= 2);

  const log = getRecentAiRequestLog(10);
  const okEntry = log.find((e) => e.ok && e.model === res.modelUsed);
  assert.ok(okEntry);
  assert.equal(okEntry?.isFree, true);
  assert.equal(okEntry?.estimatedCostUsd, 0);
  assert.equal(okEntry?.fallbackUsed, true);
});

test("cheapest and fastest modes pick optimal compatible models", () => {
  const parsed = sampleRawCatalog.map((m) => parseOpenRouterRawModel(m)!).filter(Boolean);
  _setCatalogForTests(parsed);

  const cheapest = selectCandidateModels({
    task: "text_generation",
    mode: "cheapest",
    requirements: { requiresJson: true },
  });
  assert.equal(cheapest.primaryEligible[0].isFree, true);

  const fastest = selectCandidateModels({
    task: "text_generation",
    mode: "fastest",
    requirements: { requiresJson: true },
  });
  // Groq Llama 3.1 8B Instant or Nemotron 3.5 Lightning should be at the top for fastest text+JSON
  assert.ok(
    fastest.primaryEligible[0].id === "llama-3.1-8b-instant" ||
      fastest.primaryEligible[0].id === "nvidia/nemotron-3.5-lightning"
  );
});

test("cost estimation never labels paid or unknown OpenRouter models as free & respects spend caps", () => {
  const parsed = sampleRawCatalog.map((m) => parseOpenRouterRawModel(m)!).filter(Boolean);
  _setCatalogForTests(parsed);

  const freeEst = estimateOpenRouterCostUsd("z-ai/glm-5.3:free", 1000, 500);
  assert.equal(freeEst.isFree, true);
  assert.equal(freeEst.costUsd, 0);

  const paidEst = estimateOpenRouterCostUsd("meta/muse-ember-1.1", 100_000, 50_000);
  assert.equal(paidEst.isFree, false);
  assert.ok(paidEst.costUsd > 0);

  const unknownEst = estimateOpenRouterCostUsd("unknown/new-model", 1000, 1000);
  assert.equal(unknownEst.isFree, false);
  assert.ok(unknownEst.costUsd > 0);

  setEnv({ AI_EMERGENCY_DAILY_SPEND_USD: "0.01" });
  recordAiUsageOutcome({
    action: "video_analysis",
    actualCostUsd: 0.02,
    isFree: false,
    providerUsed: "openrouter",
    modelUsed: "meta/muse-ember-1.1",
  });
  assert.equal(getEmergencySpendSummary().capReached, true);

  assert.throws(() => enforceAiCreditAndSpendGuard("text_generation", 100), /spending cap reached/i);
  // Verified free-only request bypasses paid spend cap
  assert.equal(
    enforceAiCreditAndSpendGuard("text_generation", 100, undefined, Date.now(), {
      isVerifiedFree: true,
    }).allowed,
    true
  );
});

test("testOpenRouterConnection handles missing, invalid, and valid keys without leaking secrets", async () => {
  const missing = await testOpenRouterConnection({ apiKey: "" });
  assert.equal(missing.ok, false);
  assert.equal(missing.status, "not_configured");

  const badFetch: typeof fetch = async () => new Response("Unauthorized", { status: 401 });
  const invalid = await testOpenRouterConnection({
    apiKey: "sk-or-secret-invalid-12345",
    fetcher: badFetch,
  });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.status, "invalid_key");
  assert.equal(JSON.stringify(invalid).includes("sk-or-secret-invalid-12345"), false);

  const okFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({ data: { label: "test-key", usage: 0.1234, limit: 10, limit_remaining: 9.8766, is_free_tier: false } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  const valid = await testOpenRouterConnection({ apiKey: "sk-or-secret-valid-99999", fetcher: okFetch });
  assert.equal(valid.ok, true);
  assert.equal(valid.status, "valid");
  assert.equal(valid.usageUsd, 0.1234);
  assert.equal(JSON.stringify(valid).includes("sk-or-secret-valid-99999"), false);
});

test("extractCleanJsonText strips think tags and code fences reliably", () => {
  const cleaned = extractCleanJsonText(
    '<think>reasoning about clip</think>\n```json\n{"hook":"Wait for it"}\n```',
    false
  );
  assert.equal(cleaned, '{"hook":"Wait for it"}');
});
