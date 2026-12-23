import test from "node:test";
import assert from "node:assert/strict";
import {
  AiAllModelsFailedError,
  _resetRouterHealthForTests,
  classifyError,
  computeAiRetryDelayMs,
  getModelLiveStatus,
  redactSecretsFromError,
  runTaskWithFallback,
} from "./aiRouter.ts";
import {
  getModelQuotaSnapshot,
  ingestProviderResponseHeaders,
  _resetQuotaStoreForTests,
} from "./aiQuota.ts";
import { _setCatalogForTests } from "./openRouterCatalog.ts";

function makeHttpError(status: number, body: string, retryAfterMs?: number) {
  const err = new Error(body) as Error & { status?: number; retryAfterMs?: number };
  err.status = status;
  if (retryAfterMs !== undefined) err.retryAfterMs = retryAfterMs;
  return err;
}

test("classifyError distinctly classifies 429, 402, 429 insufficient_quota, 401, 403, 404, and 5xx", () => {
  const r429 = classifyError(makeHttpError(429, "HTTP 429: Too many requests", 2000));
  assert.equal(r429.kind, "rate_limit");
  assert.equal(r429.status, 429);
  assert.equal(r429.retryable, true);

  const r429Daily = classifyError(makeHttpError(429, "HTTP 429: Quota exceeded per day (RPD)"));
  assert.equal(r429Daily.kind, "rate_limit");
  assert.equal(r429Daily.retryable, false);

  const r402 = classifyError(makeHttpError(402, "HTTP 402: Payment Required — insufficient credits"));
  assert.equal(r402.kind, "billing");
  assert.equal(r402.status, 402);
  assert.equal(r402.retryable, false);

  const rOpenAiBilling429 = classifyError(
    makeHttpError(429, 'OPENAI HTTP 429: {"error":{"message":"You have no credits remaining.","type":"insufficient_quota"}}')
  );
  assert.equal(rOpenAiBilling429.kind, "billing");
  assert.equal(rOpenAiBilling429.retryable, false);

  const r401 = classifyError(makeHttpError(401, "HTTP 401: invalid_api_key"));
  assert.equal(r401.kind, "auth");
  assert.equal(r401.status, 401);
  assert.equal(r401.retryable, false);

  const r403 = classifyError(makeHttpError(403, "HTTP 403: PERMISSION_DENIED for model"));
  assert.equal(r403.kind, "forbidden");
  assert.equal(r403.status, 403);
  assert.equal(r403.retryable, false);

  const r404 = classifyError(makeHttpError(404, "GROQ HTTP 404: model_not_found"));
  assert.equal(r404.kind, "not_found");
  assert.equal(r404.status, 404);
  assert.equal(r404.retryable, false);

  for (const code of [500, 502, 503, 504]) {
    const r5xx = classifyError(makeHttpError(code, `HTTP ${code}: upstream failure`));
    assert.equal(r5xx.kind, "transient");
    assert.equal(r5xx.status, code);
    assert.equal(r5xx.retryable, true);
  }
});

test("redactSecretsFromError strips Bearer tokens and provider API keys", () => {
  const dirty = "Authorization: Bearer sk-or-v1-1234567890abcdef123456 failed with AIzaSyAbCdEfGhIjKlMnOpQrStUv and gsk_1234567890abcdefghij";
  const clean = redactSecretsFromError(dirty);
  assert.ok(!clean.includes("1234567890abcdef"));
  assert.ok(!clean.includes("AIzaSy"));
  assert.ok(!clean.includes("gsk_1234567890"));
  assert.ok(clean.includes("[REDACTED]"));
});

test("computeAiRetryDelayMs applies exponential backoff with jitter and respects retryAfterMs", () => {
  const d0 = computeAiRetryDelayMs({ attempt: 0, baseDelayMs: 1000, maxDelayMs: 10_000, jitterRatio: 0.2, randomFn: () => 0.5 });
  const d1 = computeAiRetryDelayMs({ attempt: 1, baseDelayMs: 1000, maxDelayMs: 10_000, jitterRatio: 0.2, randomFn: () => 0.5 });
  const d2 = computeAiRetryDelayMs({ attempt: 2, baseDelayMs: 1000, maxDelayMs: 10_000, jitterRatio: 0.2, randomFn: () => 0.5 });
  assert.equal(d0, 1000);
  assert.equal(d1, 2000);
  assert.equal(d2, 4000);

  const dLow = computeAiRetryDelayMs({ attempt: 1, baseDelayMs: 1000, jitterRatio: 0.25, randomFn: () => 0 });
  const dHigh = computeAiRetryDelayMs({ attempt: 1, baseDelayMs: 1000, jitterRatio: 0.25, randomFn: () => 1 });
  assert.ok(dLow < 2000 && dHigh > 2000);

  const dRetryAfter = computeAiRetryDelayMs({ attempt: 0, retryAfterMs: 3000, maxDelayMs: 10_000, randomFn: () => 0 });
  assert.equal(dRetryAfter, 3000);
});

test("403 forbidden disables only the offending model while sibling model on the same provider succeeds", async () => {
  _resetRouterHealthForTests();
  const prevGem = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "AIzaTestDummyKeyForUnitTest12345";
  try {
    const called: string[] = [];
    const res = await runTaskWithFallback({
      task: "text_generation",
      mode: "normal",
      contents: "Say hello in JSON",
      config: { responseMimeType: "application/json" },
      maxPasses: 1,
      retryDelayMsOverride: 0,
      customExecutor: async (spec) => {
        called.push(spec.id);
        if (spec.id === "gemini-4-hydrogen") {
          throw makeHttpError(403, "GEMINI HTTP 403: PERMISSION_DENIED on this model");
        }
        return { text: '{"ok":true}' };
      },
    });
    assert.equal(res.fallbackUsed, true);
    assert.ok(called.includes("gemini-4-hydrogen"));
    assert.ok(res.modelUsed !== "gemini-4-hydrogen");
    // Sibling Gemini model must NOT have been disabled by 403
    const siblingStatus = getModelLiveStatus("gemini-3.5-flash-lite");
    assert.notEqual(siblingStatus.lastErrorKind, "forbidden");
  } finally {
    if (prevGem === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGem;
  }
});

test("5xx transient error retries with backoff and succeeds on retry pass", async () => {
  _resetRouterHealthForTests();
  let calls = 0;
  const res = await runTaskWithFallback({
    task: "text_generation",
    mode: "normal",
    preferredModel: "gemini-4-hydrogen",
    contents: "Return JSON",
    config: { responseMimeType: "application/json" },
    maxPasses: 2,
    retryDelayMsOverride: 0,
    customExecutor: async (spec) => {
      if (spec.id === "gemini-4-hydrogen") {
        calls += 1;
        if (calls === 1) throw makeHttpError(503, "GEMINI HTTP 503: UNAVAILABLE");
        return { text: '{"recovered":true}' };
      }
      throw makeHttpError(502, `${spec.provider.toUpperCase()} HTTP 502: Bad gateway`);
    },
  });
  assert.equal(res.modelUsed, "gemini-4-hydrogen");
  assert.equal(calls, 2);
  assert.equal(JSON.parse(res.text).recovered, true);
});

test("When all models fail with mixed 429/402/401/403/5xx errors, AiAllModelsFailedError reports exact causes", async () => {
  _resetRouterHealthForTests();
  try {
    await runTaskWithFallback({
      task: "text_generation",
      mode: "normal",
      contents: "Test failure report",
      config: { responseMimeType: "application/json" },
      maxPasses: 1,
      retryDelayMsOverride: 0,
      customExecutor: async (spec) => {
        if (spec.id === "gemini-4-hydrogen") throw makeHttpError(429, "HTTP 429: Quota exceeded");
        if (spec.id === "llama-3.3-70b-versatile") throw makeHttpError(404, "GROQ HTTP 404: model_not_found");
        if (spec.id === "gpt-4o-mini" || spec.id === "gpt-4o") throw makeHttpError(402, "OPENAI HTTP 402: insufficient credits");
        if (spec.id === "gemini-3.5-flash-lite") throw makeHttpError(503, "GEMINI HTTP 503: high demand");
        throw makeHttpError(401, `${spec.provider.toUpperCase()} HTTP 401: invalid_api_key`);
      },
    });
    assert.fail("Expected AiAllModelsFailedError");
  } catch (err) {
    assert.ok(err instanceof AiAllModelsFailedError);
    assert.ok(err.attempts.length >= 2);
    assert.ok(err.message.includes("gemini-4-hydrogen"));
    assert.ok(err.message.includes("429"));
    assert.ok(err.message.includes("Retry AI"));
    assert.equal(err.httpStatus, 429);
  }
});

test("402 on OpenRouter paid model is blocked in free_only mode and never falls back to paid", async () => {
  _resetRouterHealthForTests();
  _setCatalogForTests([
    {
      id: "vendor/free-alpha:free",
      name: "Free Alpha",
      description: "",
      contextLength: 128000,
      inputModalities: ["text"],
      outputModalities: ["text"],
      supportsText: true,
      supportsImage: false,
      supportsVideo: false,
      supportsAudioInput: false,
      supportsAudioOutput: false,
      supportsJson: true,
      supportsStructuredOutputs: false,
      supportsTools: false,
      supportsReasoning: false,
      promptPriceUsdPerToken: 0,
      completionPriceUsdPerToken: 0,
      requestPriceUsd: 0,
      isFree: true,
      isDynamicRouter: false,
      qualityScore: 70,
      speedScore: 80,
    },
    {
      id: "vendor/paid-beta",
      name: "Paid Beta",
      description: "",
      contextLength: 128000,
      inputModalities: ["text"],
      outputModalities: ["text"],
      supportsText: true,
      supportsImage: false,
      supportsVideo: false,
      supportsAudioInput: false,
      supportsAudioOutput: false,
      supportsJson: true,
      supportsStructuredOutputs: true,
      supportsTools: false,
      supportsReasoning: false,
      promptPriceUsdPerToken: 0.0000002,
      completionPriceUsdPerToken: 0.0000008,
      requestPriceUsd: 0,
      isFree: false,
      isDynamicRouter: false,
      qualityScore: 95,
      speedScore: 90,
    },
  ]);

  const called: string[] = [];
  await assert.rejects(
    runTaskWithFallback({
      task: "text_generation",
      mode: "free_only",
      preferredModel: "vendor/paid-beta",
      contents: "Return JSON",
      config: { responseMimeType: "application/json" },
      maxPasses: 1,
      retryDelayMsOverride: 0,
      customExecutor: async (spec) => {
        called.push(spec.id);
        throw makeHttpError(429, "HTTP 429: Free model rate limit reached");
      },
    }),
    (err: unknown) => {
      assert.ok(err instanceof AiAllModelsFailedError);
      assert.ok(err.message.includes("Free Models Only blocks paid models"));
      return true;
    }
  );
  assert.ok(!called.includes("vendor/paid-beta"), "Paid model must NEVER be invoked in free_only mode");
  assert.deepEqual(called, ["vendor/free-alpha:free"]);
});

test("Healthy rolling reset headers do not report a multi-hour cooldownRemainingSec", () => {
  _resetQuotaStoreForTests();
  const prevGroq = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "gsk_test_dummy_key_for_snapshot_123";
  try {
    ingestProviderResponseHeaders(
      "groq",
      "openai/gpt-oss-120b",
      {
        "x-ratelimit-limit-requests": "1000",
        "x-ratelimit-remaining-requests": "950",
        "x-ratelimit-reset-requests": "2h30m",
        "x-ratelimit-limit-tokens": "8000",
        "x-ratelimit-remaining-tokens": "7500",
        "x-ratelimit-reset-tokens": "45s",
      },
      200
    );
    const snap = getModelQuotaSnapshot("groq", "openai/gpt-oss-120b");
    assert.equal(snap.cooldownRemainingSec, 0);
    assert.equal(snap.estimatedResetAt, null);
  } finally {
    if (prevGroq === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prevGroq;
  }
});

test("classifyError parses Gemini JSON retryDelay strings on 429 responses", () => {
  const err = makeHttpError(
    429,
    '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"42s"}]}}'
  );
  const info = classifyError(err);
  assert.equal(info.kind, "rate_limit");
  assert.equal(info.status, 429);
  assert.equal(info.retryAfterMs, 42_000);
  assert.equal(info.retryable, false);
});

test("hybrid mode falls back to sibling Gemini model when a model-scoped 429 occurs", async () => {
  _resetRouterHealthForTests();
  const prevGem = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "AIzaTestDummyKeyForHybridTest12345";
  try {
    const called: string[] = [];
    const res = await runTaskWithFallback({
      task: "text_generation",
      mode: "hybrid",
      contents: "Return JSON ok",
      config: { responseMimeType: "application/json" },
      maxPasses: 1,
      retryDelayMsOverride: 0,
      customExecutor: async (spec) => {
        called.push(spec.id);
        if (called.length === 1) {
          throw makeHttpError(
            429,
            'RESOURCE_EXHAUSTED GenerateRequestsPerMinutePerProjectPerModel-FreeTier "retryDelay":"30s"'
          );
        }
        return { text: '{"ok":true}' };
      },
    });
    assert.equal(res.fallbackUsed, true);
    assert.equal(res.text, '{"ok":true}');
    assert.ok(called.length >= 2);
  } finally {
    if (prevGem === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGem;
  }
});

