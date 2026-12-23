import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  _resetQuotaStoreForTests,
  getModelQuotaSnapshot,
  ingestProviderResponseHeaders,
  recordRequestDispatch,
} from "./aiQuota.ts";
import {
  _resetAiHuntStoreForTests,
  flushAiHuntStoreNow,
  getAiHuntStore,
  initAiHuntStore,
  updatePerformanceMemory,
  upsertRegistryModel,
} from "./aiHuntMemory.ts";
import { createDefaultCapabilities, inferCompatibleTasks } from "./aiHuntRegistry.ts";
import {
  runTaskWithFallback,
  setAiHuntPriorityProvider,
  classifyError,
} from "./aiRouter.ts";
import {
  _resetCheckpointsForTests,
  clearTaskCheckpoint,
  coordinateHybridSelection,
  getHybridIntelligenceStatus,
  getHybridPriorityOrderFromAiHunt,
  getTaskCheckpoint,
  initHybridCheckpointStore,
  saveTaskCheckpoint,
} from "./hybridCoordinator.ts";
import {
  _resetOfflineCacheForTests,
  buildOfflineTaskMatrix,
  detectHardwareProfile,
  getOfflineCapabilityReport,
  getOfflineExplanationForTask,
  OfflineModeError,
} from "./offlineEngine.ts";
import { normalizePrimaryAiMode, PRIMARY_AI_MODES } from "../src/lib/aiMode.ts";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function seedTestModel(opts: {
  provider: "gemini" | "groq" | "openrouter" | "openai";
  modelId: string;
  isFree: boolean;
  costInputPer1M: number;
  avgQuality: number;
}) {
  const canonicalKey = `${opts.provider}:${opts.modelId}`;
  const nowIso = new Date().toISOString();
  const caps = {
    ...createDefaultCapabilities(),
    supportsText: true,
    supportsVision: true,
    supportsStructuredOutputs: true,
    supportsJson: true,
    supportsKeyframeImages: true,
  };
  const record = upsertRegistryModel({
    id: canonicalKey,
    canonicalKey,
    provider: opts.provider,
    providerLabel: opts.provider,
    modelId: opts.modelId,
    displayName: opts.modelId,
    description: "Seeded model for hybrid/offline test",
    serviceCategory: "chat_reasoning",
    releaseDate: null,
    discoveredAt: nowIso,
    lastSeenAt: nowIso,
    lastVerifiedAt: nowIso,
    lastBenchmarkedAt: nowIso,
    lifecycleStatus: "verified",
    accessibleWithKey: true,
    verifiedCallable: true,
    publiclyListed: true,
    isAliasOrDuplicateOf: null,
    availabilityStatus: "available",
    contextLength: 128_000,
    maxCompletionTokens: 8_192,
    capabilities: caps,
    pricing: {
      isFree: opts.isFree,
      promptPricePerMillionUsd: opts.costInputPer1M,
      completionPricePerMillionUsd: opts.costInputPer1M * 2,
      requestPriceUsd: null,
      source: "official_api",
      verifiedAt: nowIso,
    },
    rateLimits: {
      rpm: null,
      rpd: null,
      tpm: null,
      source: null,
    },
    compatibleTasks: inferCompatibleTasks(caps, "chat_reasoning"),
    knownLimitations: [],
    researchSourceLinks: [],
    researchConfidence: 0.9,
    researchSummary: "Seeded for hybrid/offline test",
    discoverySource: "test_seed",
    version: 1,
    lastError: null,
    tags: ["test"],
  });
  updatePerformanceMemory("editing_decisions", record, {
    quality: opts.avgQuality,
    accuracy: opts.avgQuality,
    latencyMs: 500,
    costUsd: opts.isFree ? 0 : 0.02,
    failed: false,
    rateLimited: false,
    jsonValid: true,
    runId: `run-${opts.modelId}`,
  });
}

test("only two primary user-selectable modes exist (Hybrid AI and Offline AI)", () => {
  assert.equal(PRIMARY_AI_MODES.length, 2);
  assert.deepEqual(
    PRIMARY_AI_MODES.map((m) => m.id),
    ["hybrid", "offline"]
  );
  assert.equal(normalizePrimaryAiMode("offline"), "offline");
  for (const legacy of [
    "normal",
    "pro",
    "resilient",
    "ai_hunt",
    "free_only",
    "cheapest",
    "fastest",
    "best_quality",
    undefined,
    "",
  ]) {
    assert.equal(normalizePrimaryAiMode(legacy), "hybrid", `expected ${String(legacy)} -> hybrid`);
  }
});

test("limit provenance strictly distinguishes verified, observed, and estimated without inventing remaining quota", () => {
  _resetQuotaStoreForTests();

  const estimatedSnap = getModelQuotaSnapshot("groq", "llama-3.3-70b-versatile");
  assert.equal(estimatedSnap.limitSource, "estimated");
  assert.equal(estimatedSnap.remainingRequestsHeader, null);

  recordRequestDispatch("groq", "llama-3.3-70b-versatile", 120);
  const observedSnap = getModelQuotaSnapshot("groq", "llama-3.3-70b-versatile");
  assert.equal(observedSnap.limitSource, "observed");
  assert.equal(observedSnap.remainingRequestsHeader, null);

  ingestProviderResponseHeaders(
    "groq",
    "llama-3.3-70b-versatile",
    {
      "x-ratelimit-limit-requests": "30",
      "x-ratelimit-remaining-requests": "19",
      "x-ratelimit-reset-requests": "45s",
    },
    200
  );
  const verifiedSnap = getModelQuotaSnapshot("groq", "llama-3.3-70b-versatile");
  assert.equal(verifiedSnap.limitSource, "verified");
  assert.equal(verifiedSnap.remainingRequestsHeader, 19);
  assert.equal(verifiedSnap.rpmLimit, 30);
});

test("Hybrid <-> AI Hunt coordinator uses cached intelligence, enforces budget caps, and filters cooled models", async () => {
  const dir = makeTempDir("hc-hybrid-");
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevOrKey = process.env.OPENROUTER_API_KEY;
  const prevBg = process.env.AI_HUNT_DISABLE_BACKGROUND_REFRESH;
  process.env.GEMINI_API_KEY = "test-gemini-key";
  process.env.OPENROUTER_API_KEY = "test-or-key";
  process.env.AI_HUNT_DISABLE_BACKGROUND_REFRESH = "1";

  try {
    _resetQuotaStoreForTests();
    _resetAiHuntStoreForTests(dir);
    _resetCheckpointsForTests(dir);
    initAiHuntStore(dir);
    initHybridCheckpointStore(dir);

    seedTestModel({
      provider: "gemini",
      modelId: "gemini-2.5-flash",
      isFree: false,
      costInputPer1M: 0.3,
      avgQuality: 92,
    });
    seedTestModel({
      provider: "openrouter",
      modelId: "meta-llama/llama-3.3-70b-instruct:free",
      isFree: true,
      costInputPer1M: 0,
      avgQuality: 84,
    });

    // Normal budget: both models evaluated, paid higher-quality candidate allowed
    const normalPlan = await coordinateHybridSelection({
      task: "editing_decisions",
      estimatedTokens: 600,
      allowBackgroundRefresh: false,
      budgetOverride: { dailyRemainingUsd: 10, monthlyRemainingUsd: 100 },
    });
    assert.equal(normalPlan.mode, "hybrid");
    assert.equal(normalPlan.usedCachedIntelligence, true);
    assert.equal(normalPlan.backgroundRefreshTriggered, false);
    assert.equal(normalPlan.budgetOk, true);
    assert.ok(normalPlan.orderedModelIds.length >= 1);

    // Exhausted budget: Hybrid blocks paid candidate and restricts selection to verified free models
    const cappedPlan = await coordinateHybridSelection({
      task: "editing_decisions",
      estimatedTokens: 600,
      allowBackgroundRefresh: false,
      budgetOverride: { dailyRemainingUsd: 0, monthlyRemainingUsd: 0 },
    });
    assert.equal(cappedPlan.budgetOk, false);
    assert.equal(cappedPlan.aiHuntPolicy, "free_only");
    assert.ok(
      cappedPlan.candidates.every((c) => !c.eligible || c.estimatedCostUsd === 0),
      "No paid candidate may be eligible when budget is exhausted"
    );

    // Persist store and simulate restart
    flushAiHuntStoreNow();
    saveTaskCheckpoint("vid-123:analysis", "video_analysis", "asr_complete", {
      transcriptLen: 420,
    });

    _resetAiHuntStoreForTests();
    _resetCheckpointsForTests();
    initAiHuntStore(dir);
    initHybridCheckpointStore(dir);

    const reloadedStore = getAiHuntStore();
    assert.ok(reloadedStore.registry["gemini:gemini-2.5-flash"]);
    assert.ok(reloadedStore.registry["openrouter:meta-llama/llama-3.3-70b-instruct:free"]);

    const ck = getTaskCheckpoint("vid-123:analysis");
    assert.ok(ck);
    assert.equal(ck!.step, "asr_complete");
    assert.equal(ck!.data.transcriptLen, 420);
    clearTaskCheckpoint("vid-123:analysis");
    assert.equal(getTaskCheckpoint("vid-123:analysis"), null);

    // Hybrid priority hook inherits AI Hunt rankings seamlessly without requiring ai_hunt mode
    const priority = getHybridPriorityOrderFromAiHunt("editing_decisions", "hybrid");
    assert.ok(Array.isArray(priority));
    const status = getHybridIntelligenceStatus();
    assert.equal(status.aiHuntRole, "invisible_central_intelligence");
    assert.deepEqual(status.primaryModes, ["hybrid", "offline"]);
  } finally {
    process.env.GEMINI_API_KEY = prevGeminiKey;
    process.env.OPENROUTER_API_KEY = prevOrKey;
    process.env.AI_HUNT_DISABLE_BACKGROUND_REFRESH = prevBg;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Offline AI detects hardware/capabilities and strictly blocks remote execution with zero network calls", async () => {
  _resetOfflineCacheForTests();
  const hw = detectHardwareProfile(".");
  assert.ok(hw.cpuCores >= 1);
  assert.ok(hw.totalRamMb > 0);
  assert.ok(hw.platform.length > 0);

  const report = await getOfflineCapabilityReport({
    forceRefresh: true,
    skipLocalProbe: true,
  });
  assert.equal(report.offlineGuaranteed, true);
  assert.equal(report.remoteRequestsAllowed, false);
  assert.ok(report.tasks.length >= 6);

  const matrixNoLlm = buildOfflineTaskMatrix(true, false);
  const videoTask = matrixNoLlm.find((t) => t.task === "video_analysis");
  assert.equal(videoTask?.support, "unavailable");
  const editTask = matrixNoLlm.find((t) => t.task === "editing_decisions");
  assert.equal(editTask?.support, "supported");

  let remoteCalls = 0;
  await assert.rejects(
    async () => {
      await runTaskWithFallback({
        task: "video_analysis",
        mode: "offline",
        contents: [{ text: "analyze this video" }],
        customExecutor: async () => {
          remoteCalls += 1;
          return { text: "should never run" };
        },
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof OfflineModeError);
      assert.equal(err.code, "OFFLINE_MODE_ACTIVE");
      return true;
    }
  );
  assert.equal(remoteCalls, 0, "Offline mode MUST make zero remote executor calls");

  const expl = getOfflineExplanationForTask("template_creator");
  assert.equal(expl.canRunLocally, false);
  assert.ok(expl.localAlternative.includes("Hybrid AI"));
});

test("Hybrid AI automatically falls back on HTTP 429 and parses JSON retryDelay", async () => {
  setAiHuntPriorityProvider(null);
  const classified = classifyError(
    new Error('HTTP 429 RESOURCE_EXHAUSTED {"error":{"details":[{"retryDelay":"12.5s"}]}}')
  );
  assert.equal(classified.kind, "rate_limit");
  assert.equal(classified.retryAfterMs, 12_500);

  const seenModels: string[] = [];
  const res = await runTaskWithFallback({
    task: "text_generation",
    mode: "hybrid",
    contents: [{ text: "Write a clean clip title" }],
    maxPasses: 1,
    retryDelayMsOverride: 1,
    customExecutor: async (spec) => {
      seenModels.push(spec.id);
      if (seenModels.length === 1) {
        const err = new Error('HTTP 429 {"retryDelay":"5s"}') as Error & { status?: number };
        err.status = 429;
        throw err;
      }
      return { text: JSON.stringify({ title: "Clean Fallback Title" }) };
    },
  });
  assert.ok(seenModels.length >= 2, "Expected Hybrid AI to fail over to a second model on HTTP 429");
  assert.equal(res.fallbackUsed, true);
  assert.ok(res.text.includes("Clean Fallback Title"));
});
