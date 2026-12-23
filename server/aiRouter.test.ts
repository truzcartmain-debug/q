import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { _resetQuotaStoreForTests, clearQuotaCooldowns } from "./aiQuota.ts";
import {
  getModelLiveStatus,
  runTaskWithFallback,
  selectCandidateModels,
} from "./aiRouter.ts";

const savedEnv: Record<string, string | undefined> = {};

function setEnv(patch: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in savedEnv)) savedEnv[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

beforeEach(() => {
  _resetQuotaStoreForTests();
  setEnv({
    GEMINI_API_KEY: "test-gemini",
    OPENAI_API_KEY: "test-openai",
    GROQ_API_KEY: "test-groq",
  });
});

afterEach(() => {
  _resetQuotaStoreForTests();
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  for (const k of Object.keys(savedEnv)) delete savedEnv[k];
});

test("selectCandidateModels routes Groq Whisper first for audio_transcription and Gemini first for vision video_analysis", () => {
  const asrSel = selectCandidateModels({
    task: "audio_transcription",
    mode: "normal",
    requirements: { requiresAudioTranscription: true },
  });
  assert.ok(asrSel.primaryEligible.length > 0);
  assert.equal(asrSel.primaryEligible[0].provider, "groq");
  assert.equal(asrSel.primaryEligible[0].id, "whisper-large-v3-turbo");

  const visSel = selectCandidateModels({
    task: "video_analysis",
    mode: "normal",
    requirements: { requiresVision: true },
  });
  assert.ok(visSel.primaryEligible.length > 0);
  assert.equal(visSel.primaryEligible[0].provider, "gemini");
  assert.equal(visSel.primaryEligible[0].id, "gemini-4-hydrogen");
  assert.equal(
    visSel.primaryEligible.some((m) => m.id === "llama-3.3-70b-versatile"),
    false,
    "Text-only models must not be selected when requiresVision is true"
  );
});

test("selectCandidateModels returns empty lists in offline mode", () => {
  const sel = selectCandidateModels({
    task: "text_generation",
    mode: "offline",
  });
  assert.equal(sel.primaryEligible.length, 0);
  assert.equal(sel.allCompatible.length, 0);
});

test("runTaskWithFallback switches across providers when primary hits 429 and marks limit_hit state", async () => {
  const attempted: string[] = [];
  const res = await runTaskWithFallback({
    task: "text_generation",
    mode: "normal",
    contents: "Write a 1-line hook about focus.",
    customExecutor: async (spec) => {
      attempted.push(spec.id);
      if (spec.id === "gemini-4-hydrogen") {
        const err = new Error("429 Too Many Requests: quota exceeded") as Error & { status?: number };
        err.status = 429;
        throw err;
      }
      return { text: JSON.stringify({ hook: `Hook from ${spec.id}` }), totalTokens: 120 };
    },
  });

  assert.equal(attempted[0], "gemini-4-hydrogen");
  assert.equal(attempted[1], "llama-3.3-70b-versatile");
  assert.equal(res.modelUsed, "llama-3.3-70b-versatile");
  assert.equal(res.providerUsed, "groq");
  assert.equal(res.fallbackUsed, true);

  const failedStatus = getModelLiveStatus("gemini-4-hydrogen");
  assert.equal(failedStatus.status, "limit_hit");
  assert.equal(failedStatus.limitHit, true);

  clearQuotaCooldowns({ modelId: "gemini-4-hydrogen" });
  assert.equal(getModelLiveStatus("gemini-4-hydrogen").limitHit, false);
});

test("runTaskWithFallback rejects in offline mode without fabricating AI outputs", async () => {
  await assert.rejects(
    runTaskWithFallback({
      task: "text_generation",
      mode: "offline",
      contents: "Test prompt",
    }),
    /Offline Mode/i
  );
});

test("runTaskWithFallback deduplicates and caches repeat text_generation calls", async () => {
  let execCalls = 0;
  const opts = {
    task: "text_generation" as const,
    mode: "normal" as const,
    contents: "Same headline prompt",
    cacheTtlMs: 10_000,
    customExecutor: async () => {
      execCalls += 1;
      return { text: "Viral Headline", totalTokens: 80 };
    },
  };

  const first = await runTaskWithFallback(opts);
  const second = await runTaskWithFallback(opts);
  assert.equal(execCalls, 1);
  assert.equal(first.text, "Viral Headline");
  assert.equal(second.text, "Viral Headline");
  assert.equal(second.cached, true);
});

test("Gemini 429 quota error on one model does not hard-disable sibling Gemini models", async () => {
  const res = await runTaskWithFallback({
    task: "text_generation",
    mode: "normal",
    contents: "Write a caption hook.",
    customExecutor: async (spec) => {
      if (spec.id === "gemini-4-hydrogen" || spec.provider === "groq") {
        const err = new Error(
          '429 RESOURCE_EXHAUSTED: {"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details."}}'
        ) as Error & { status?: number };
        err.status = 429;
        throw err;
      }
      return { text: `ok-from-${spec.id}` };
    },
  });

  assert.equal(res.modelUsed, "gemini-3.5-flash-lite");
  assert.equal(res.providerUsed, "gemini");
  assert.equal(getModelLiveStatus("gemini-4-hydrogen").status, "limit_hit");
  assert.equal(getModelLiveStatus("gemini-3.5-flash-lite").status, "available");
});

test("selectCandidateModels ranks eligible models in hybrid mode without throwing", () => {
  const lowComplexity = selectCandidateModels({
    task: "text_generation",
    mode: "hybrid",
    estimatedTokens: 200,
  });
  assert.ok(lowComplexity.primaryEligible.length > 0);

  const highComplexity = selectCandidateModels({
    task: "video_analysis",
    mode: "hybrid",
    requirements: { requiresVision: true },
    estimatedTokens: 20_000,
  });
  assert.ok(highComplexity.primaryEligible.length > 0);
  assert.equal(
    highComplexity.primaryEligible.every((m) => m.supportsVision),
    true
  );
});

