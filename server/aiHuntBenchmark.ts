import { GoogleGenAI } from "@google/genai";
import {
  addBenchmarkRun,
  createJob,
  getAiHuntSettings,
  getRegistryModel,
  getRemainingBenchmarkBudgetUsd,
  getTaskAssignment,
  recordBenchmarkSpendUsd,
  updateJob,
  updatePerformanceMemory,
  upsertRegistryModel,
} from "./aiHuntMemory.ts";
import { checkModelCompatibilityForTask, estimateModelTaskCostUsd } from "./aiHuntOrchestrator.ts";
import {
  type AiHuntBenchmarkCase,
  type AiHuntBenchmarkMetrics,
  type AiHuntBenchmarkRun,
  type AiHuntModelRecord,
  type AiHuntTaskType,
  type AiHuntVideoCategory,
} from "./aiHuntTypes.ts";

export const BUILT_IN_BENCHMARK_DATASET: AiHuntBenchmarkCase[] = [
  {
    id: "case_gaming_hook_1",
    version: 1,
    title: "Clutch 1v4 FPS ending",
    videoCategory: "gaming",
    task: "hook_detection",
    description: "Fast-paced FPS clutch round with sudden audio spike and dramatic turn.",
    inputPrompt: "Identify the strongest 3-second opening hook and return JSON { hookText, startSec, reason }.",
    audioQuality: "noisy",
    multiSpeaker: true,
    hookStrength: "strong",
    expectedSignals: ["hookText", "startSec", "reason"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: true,
    sourceType: "built_in_sample",
  },
  {
    id: "case_podcast_hook_1",
    version: 1,
    title: "Counter-intuitive founder quote",
    videoCategory: "podcast",
    task: "hook_detection",
    description: "Two-speaker podcast with a bold opening claim and clear vocal delivery.",
    inputPrompt: "Pick the most retention-worthy hook quote and return JSON { hookText, startSec, reason }.",
    audioQuality: "clean",
    multiSpeaker: true,
    hookStrength: "strong",
    expectedSignals: ["hookText", "startSec", "reason"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: true,
    sourceType: "built_in_sample",
  },
  {
    id: "case_vlog_weak_hook_1",
    version: 1,
    title: "Slow travel intro",
    videoCategory: "vlog",
    task: "hook_detection",
    description: "Vlog clip with a slow greeting before the real surprise begins at 14s.",
    inputPrompt: "Skip greetings and return the best real hook as JSON { hookText, startSec, reason }.",
    audioQuality: "mixed",
    multiSpeaker: false,
    hookStrength: "weak",
    expectedSignals: ["hookText", "startSec", "reason"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: true,
    sourceType: "built_in_sample",
  },
  {
    id: "case_gaming_ost_1",
    version: 1,
    title: "Relatable ranked tilt moment",
    videoCategory: "gaming",
    task: "on_screen_text",
    description: "Short relatable reaction clip after losing a winning match.",
    inputPrompt: "Write a short, relatable on-screen text (under 9 words) as JSON { text, emotion }.",
    audioQuality: "mixed",
    multiSpeaker: false,
    hookStrength: "strong",
    expectedSignals: ["text", "emotion"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: true,
    sourceType: "built_in_sample",
  },
  {
    id: "case_interview_caption_1",
    version: 1,
    title: "Multi-speaker debate captions",
    videoCategory: "interview",
    task: "caption_generation",
    description: "Fast back-and-forth exchange needing crisp, punchy subtitle lines.",
    inputPrompt: "Format 3 short subtitle lines with emphasis word as JSON { lines: string[], highlight: string }.",
    audioQuality: "clean",
    multiSpeaker: true,
    hookStrength: "mixed",
    expectedSignals: ["lines", "highlight"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: true,
    sourceType: "built_in_sample",
  },
  {
    id: "case_edu_clip_select_1",
    version: 1,
    title: "Educational explainer key segment",
    videoCategory: "educational",
    task: "clip_selection",
    description: "Clear 3-minute breakdown with one crisp 35-second standalone lesson.",
    inputPrompt: "Select the highest-retention standalone segment as JSON { startSec, endSec, title, reason }.",
    audioQuality: "clean",
    multiSpeaker: false,
    hookStrength: "strong",
    expectedSignals: ["startSec", "endSec", "title", "reason"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: true,
    sourceType: "built_in_sample",
  },
  {
    id: "case_edit_decisions_1",
    version: 1,
    title: "Fast-paced jump-cut edit plan",
    videoCategory: "commentary",
    task: "editing_decisions",
    description: "Dynamic commentary clip needing punch-in zoom timing and pacing decisions.",
    inputPrompt: "Return JSON { cuts: number[], zoomAtSec: number, captionStyle: string }.",
    audioQuality: "clean",
    multiSpeaker: false,
    hookStrength: "strong",
    expectedSignals: ["cuts", "zoomAtSec", "captionStyle"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: true,
    sourceType: "built_in_sample",
  },
  {
    id: "case_podcast_analysis_1",
    version: 1,
    title: "Podcast tension & topic shift",
    videoCategory: "podcast",
    task: "podcast_analysis",
    description: "Interview segment with interruption and strong emotional disagreement.",
    inputPrompt: "Summarize speaker dynamic and peak moment as JSON { speakers: number, peakSec: number, topic: string }.",
    audioQuality: "clean",
    multiSpeaker: true,
    hookStrength: "strong",
    expectedSignals: ["speakers", "peakSec", "topic"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: true,
    sourceType: "built_in_sample",
  },
  {
    id: "case_speaker_analysis_1",
    version: 1,
    title: "Noisy 3-person panel speaker turns",
    videoCategory: "interview",
    task: "speaker_analysis",
    description: "Panel talk with background crowd noise and overlapping laughs.",
    inputPrompt: "Identify speaker turn count and dominant voice as JSON { speakerCount: number, dominantSpeaker: string }.",
    audioQuality: "noisy",
    multiSpeaker: true,
    hookStrength: "mixed",
    expectedSignals: ["speakerCount", "dominantSpeaker"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: true,
    sourceType: "built_in_sample",
  },
  {
    id: "case_text_summary_1",
    version: 1,
    title: "Short-form title & caption pack",
    videoCategory: "educational",
    task: "text_generation",
    description: "Concise viral title + 2-sentence description generation.",
    inputPrompt: "Write a punchy short-form title and concise 1-sentence description.",
    audioQuality: "none",
    multiSpeaker: false,
    hookStrength: "strong",
    expectedSignals: ["title"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: false,
    sourceType: "built_in_sample",
  },
  {
    id: "case_gaming_analysis_1",
    version: 1,
    title: "Gaming scoreboard & reaction beat",
    videoCategory: "gaming",
    task: "gaming_analysis",
    description: "Evaluation case for gaming scene highlight detection.",
    inputPrompt: "Return JSON { eventType: string, intensity: number, clipWorthy: boolean }.",
    audioQuality: "noisy",
    multiSpeaker: true,
    hookStrength: "strong",
    expectedSignals: ["eventType", "intensity", "clipWorthy"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: true,
    sourceType: "built_in_sample",
  },
  {
    id: "case_video_analysis_1",
    version: 1,
    title: "General short-form pacing check",
    videoCategory: "vlog",
    task: "video_analysis",
    description: "Structured evaluation prompt for highlight scoring and pacing.",
    inputPrompt: "Return JSON { energyScore: number, bestSegmentReason: string, recommendedFormat: string }.",
    audioQuality: "mixed",
    multiSpeaker: false,
    hookStrength: "mixed",
    expectedSignals: ["energyScore", "bestSegmentReason", "recommendedFormat"],
    requiresVision: false,
    requiresAudio: false,
    requiresJson: true,
    sourceType: "built_in_sample",
  },
];

export type BenchmarkCaseExecutor = (
  model: AiHuntModelRecord,
  benchCase: AiHuntBenchmarkCase
) => Promise<{
  metrics: AiHuntBenchmarkMetrics;
  rawOutputPreview?: string;
}>;

export function selectBenchmarkCasesForTask(
  task: AiHuntTaskType,
  videoCategory: AiHuntVideoCategory | "all" = "all",
  limit = 4
): AiHuntBenchmarkCase[] {
  const exact = BUILT_IN_BENCHMARK_DATASET.filter(
    (c) =>
      c.task === task &&
      (videoCategory === "all" || c.videoCategory === videoCategory)
  );
  if (exact.length > 0) return exact.slice(0, limit);
  const byTask = BUILT_IN_BENCHMARK_DATASET.filter((c) => c.task === task);
  if (byTask.length > 0) return byTask.slice(0, limit);
  // Fall back to universal JSON/text evaluation cases when specialized media samples are not bundled
  return BUILT_IN_BENCHMARK_DATASET.filter((c) =>
    task === "text_generation" ? !c.requiresJson : c.requiresJson
  ).slice(0, Math.min(2, limit));
}

function scoreOutputSignals(rawText: string, benchCase: AiHuntBenchmarkCase): {
  jsonValid: boolean;
  qualityScore: number;
  accuracyScore: number;
} {
  const trimmed = (rawText || "").trim();
  if (!trimmed) return { jsonValid: false, qualityScore: 0, accuracyScore: 0 };

  if (!benchCase.requiresJson) {
    const wordCount = trimmed.split(/\s+/).length;
    const score = wordCount >= 4 && wordCount <= 80 ? 82 : 64;
    return { jsonValid: true, qualityScore: score, accuracyScore: score };
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const jsonCandidate = fence?.[1]?.trim() || trimmed;
    const v = JSON.parse(jsonCandidate);
    if (v && typeof v === "object" && !Array.isArray(v)) {
      parsed = v as Record<string, unknown>;
    }
  } catch {
    parsed = null;
  }

  if (!parsed) {
    return { jsonValid: false, qualityScore: 22, accuracyScore: 20 };
  }

  const expected = benchCase.expectedSignals;
  const matched = expected.filter((k) => {
    const val = parsed![k];
    return val !== undefined && val !== null && String(val).trim() !== "";
  }).length;
  const ratio = expected.length > 0 ? matched / expected.length : 1;
  const accuracy = Math.round(40 + ratio * 56);
  const quality = Math.round(45 + ratio * 50);
  return { jsonValid: true, qualityScore: quality, accuracyScore: accuracy };
}

async function defaultLiveExecutor(
  model: AiHuntModelRecord,
  benchCase: AiHuntBenchmarkCase
): Promise<{ metrics: AiHuntBenchmarkMetrics; rawOutputPreview?: string }> {
  const started = Date.now();
  try {
    let rawText = "";
    let inputTokens = Math.ceil(benchCase.inputPrompt.length / 4) + 30;
    let outputTokens = 0;

    if (model.provider === "gemini") {
      const apiKey = (process.env.GEMINI_API_KEY || "").trim();
      if (!apiKey) throw new Error("GEMINI_API_KEY not configured.");
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          timeout: 20_000,
          headers: { "User-Agent": "aistudio-build" },
        },
      });
      const interaction = await ai.interactions.create({
        model: model.modelId,
        input: `Scenario (${benchCase.videoCategory}, audio=${benchCase.audioQuality}, multiSpeaker=${benchCase.multiSpeaker}): ${benchCase.description}\n\n${benchCase.inputPrompt}`,
        store: false,
      });
      rawText = (interaction.steps || [])
        .flatMap((step) =>
          step.type === "model_output" && Array.isArray(step.content) ? step.content : []
        )
        .filter((part): part is { type: "text"; text: string } => part.type === "text" && typeof part.text === "string")
        .map((part) => part.text)
        .join("");
      outputTokens = Math.ceil(rawText.length / 4);
    } else if (model.provider === "openrouter" || model.provider === "groq" || model.provider === "openai") {
      const endpoint =
        model.provider === "openrouter"
          ? "https://openrouter.ai/api/v1/chat/completions"
          : model.provider === "groq"
            ? "https://api.groq.com/openai/v1/chat/completions"
            : "https://api.openai.com/v1/chat/completions";
      const key =
        model.provider === "openrouter"
          ? (process.env.OPENROUTER_API_KEY || "").trim()
          : model.provider === "groq"
            ? (process.env.GROQ_API_KEY || "").trim()
            : (process.env.OPENAI_API_KEY || "").trim();
      if (!key) throw new Error(`${model.provider.toUpperCase()} API key not configured.`);

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: model.modelId,
          messages: [
            {
              role: "user",
              content: `Scenario (${benchCase.videoCategory}): ${benchCase.description}\n${benchCase.inputPrompt}`,
            },
          ],
          ...(benchCase.requiresJson ? { response_format: { type: "json_object" } } : {}),
        }),
      });
      if (!res.ok) {
        const rateLimited = res.status === 429;
        const text = await res.text().catch(() => "");
        return {
          metrics: {
            qualityScore: 0,
            accuracyScore: 0,
            structuredOutputValid: false,
            latencyMs: Date.now() - started,
            inputTokens,
            outputTokens: 0,
            estimatedCostUsd: 0,
            failed: true,
            rateLimited,
            errorMessage: `HTTP ${res.status}: ${text.slice(0, 140)}`,
          },
        };
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      rawText = data.choices?.[0]?.message?.content || "";
      inputTokens = data.usage?.prompt_tokens ?? inputTokens;
      outputTokens = data.usage?.completion_tokens ?? Math.ceil(rawText.length / 4);
    } else {
      throw new Error(`Live benchmark executor not supported for provider ${model.provider}.`);
    }

    const latencyMs = Date.now() - started;
    const scored = scoreOutputSignals(rawText, benchCase);
    const estCost = estimateModelTaskCostUsd(model, inputTokens, outputTokens) ?? 0;

    return {
      metrics: {
        qualityScore: scored.qualityScore,
        accuracyScore: scored.accuracyScore,
        structuredOutputValid: scored.jsonValid,
        latencyMs,
        inputTokens,
        outputTokens,
        estimatedCostUsd: estCost,
        failed: false,
        rateLimited: false,
      },
      rawOutputPreview: rawText.slice(0, 200),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Benchmark execution error.";
    return {
      metrics: {
        qualityScore: 0,
        accuracyScore: 0,
        structuredOutputValid: false,
        latencyMs: Date.now() - started,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        failed: true,
        rateLimited: /429|rate limit|quota/i.test(msg),
        errorMessage: msg.slice(0, 180),
      },
    };
  }
}

export interface RunBenchmarkOptions {
  task: AiHuntTaskType;
  candidateModelKey: string;
  championModelKey?: string | null;
  videoCategory?: AiHuntVideoCategory | "all";
  mode?: AiHuntBenchmarkRun["mode"];
  maxCases?: number;
  ownerUserId?: string | null;
  executor?: BenchmarkCaseExecutor;
  /** Skip provider key check only when using a mocked executor in unit tests */
  skipAccessibilityCheck?: boolean;
}

export async function runAiHuntBenchmark(opts: RunBenchmarkOptions): Promise<AiHuntBenchmarkRun> {
  const settings = getAiHuntSettings();
  const mode = opts.mode || "manual";
  const videoCategory = opts.videoCategory || "all";
  const runId = `bench_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const startedAt = new Date().toISOString();
  const candidate = getRegistryModel(opts.candidateModelKey);
  if (!candidate) {
    throw new Error(`Candidate model ${opts.candidateModelKey} not found in registry.`);
  }

  const compat = checkModelCompatibilityForTask(candidate, opts.task, {
    policy: settings.selectionPolicy,
    requireAccessible: !opts.skipAccessibilityCheck,
  });
  if (!compat.compatible) {
    throw new Error(`Candidate model is incompatible for ${opts.task}: ${compat.reason}`);
  }

  const assignment = getTaskAssignment(opts.task);
  const championKey =
    opts.championModelKey !== undefined ? opts.championModelKey : assignment.championModelKey;
  const champion =
    championKey && championKey !== candidate.canonicalKey ? getRegistryModel(championKey) : undefined;

  const cases = selectBenchmarkCasesForTask(opts.task, videoCategory, opts.maxCases ?? 3);
  const executor = opts.executor || defaultLiveExecutor;
  const job = createJob("benchmark", `Benchmarking ${candidate.modelId} on ${opts.task} (${cases.length} cases)...`);

  const perCaseResults: AiHuntBenchmarkRun["perCaseResults"] = [];
  let totalCostUsd = 0;
  let budgetStopped = false;

  const runRecord: AiHuntBenchmarkRun = {
    id: runId,
    datasetVersion: 1,
    startedAt,
    completedAt: startedAt,
    task: opts.task,
    videoCategory,
    mode,
    championModelKey: champion ? champion.canonicalKey : null,
    candidateModelKey: candidate.canonicalKey,
    sampleCount: 0,
    caseIds: cases.map((c) => c.id),
    totalCostUsd: 0,
    status: "running",
    isLiveProviderRun: !opts.executor,
    summary: {
      candidateAvgQuality: 0,
      candidateAvgAccuracy: 0,
      candidateAvgLatencyMs: 0,
      candidateTotalCostUsd: 0,
      candidateFailureRate: 0,
      candidateConfidence: 0,
      championAvgQuality: null,
      championAvgAccuracy: null,
      championAvgLatencyMs: null,
      championTotalCostUsd: null,
      championFailureRate: null,
      qualityDelta: null,
      latencyDeltaMs: null,
      costDeltaUsd: null,
      recommendation: "insufficient_data",
      reason: "Running...",
    },
    perCaseResults,
    ownerUserId: opts.ownerUserId ?? null,
  };
  addBenchmarkRun(runRecord);

  try {
    for (const benchCase of cases) {
      const remaining = getRemainingBenchmarkBudgetUsd();
      const estCaseCost =
        (estimateModelTaskCostUsd(candidate) ?? 0.002) +
        (champion ? estimateModelTaskCostUsd(champion) ?? 0.002 : 0);
      if (remaining < estCaseCost && candidate.pricing.isFree !== true) {
        budgetStopped = true;
        break;
      }

      const candRes = await executor(candidate, benchCase);
      perCaseResults.push({
        caseId: benchCase.id,
        modelKey: candidate.canonicalKey,
        role: "candidate",
        metrics: candRes.metrics,
        rawOutputPreview: candRes.rawOutputPreview,
      });
      totalCostUsd += candRes.metrics.estimatedCostUsd;
      recordBenchmarkSpendUsd(candRes.metrics.estimatedCostUsd);
      updatePerformanceMemory(opts.task, candidate, {
        quality: candRes.metrics.qualityScore,
        accuracy: candRes.metrics.accuracyScore,
        latencyMs: candRes.metrics.latencyMs,
        costUsd: candRes.metrics.estimatedCostUsd,
        failed: candRes.metrics.failed,
        rateLimited: candRes.metrics.rateLimited,
        jsonValid: candRes.metrics.structuredOutputValid,
        runId,
      });

      if (champion) {
        const champRes = await executor(champion, benchCase);
        perCaseResults.push({
          caseId: benchCase.id,
          modelKey: champion.canonicalKey,
          role: "champion",
          metrics: champRes.metrics,
          rawOutputPreview: champRes.rawOutputPreview,
        });
        totalCostUsd += champRes.metrics.estimatedCostUsd;
        recordBenchmarkSpendUsd(champRes.metrics.estimatedCostUsd);
        updatePerformanceMemory(opts.task, champion, {
          quality: champRes.metrics.qualityScore,
          accuracy: champRes.metrics.accuracyScore,
          latencyMs: champRes.metrics.latencyMs,
          costUsd: champRes.metrics.estimatedCostUsd,
          failed: champRes.metrics.failed,
          rateLimited: champRes.metrics.rateLimited,
          jsonValid: champRes.metrics.structuredOutputValid,
          runId,
        });
      }
    }

    const candRows = perCaseResults.filter((r) => r.role === "candidate");
    const champRows = perCaseResults.filter((r) => r.role === "champion");
    const avg = (nums: number[]) =>
      nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2)) : 0;

    const candAvgQ = avg(candRows.map((r) => r.metrics.qualityScore));
    const candAvgAcc = avg(candRows.map((r) => r.metrics.accuracyScore));
    const candAvgLat = Math.round(avg(candRows.map((r) => r.metrics.latencyMs)));
    const candCost = Number(candRows.reduce((s, r) => s + r.metrics.estimatedCostUsd, 0).toFixed(6));
    const candFailRate = candRows.length
      ? Number((candRows.filter((r) => r.metrics.failed).length / candRows.length).toFixed(3))
      : 1;
    const candConfidence = Number(Math.min(0.95, 1 - Math.exp(-candRows.length / 3)).toFixed(2));

    const hasChamp = champRows.length > 0;
    const champAvgQ = hasChamp ? avg(champRows.map((r) => r.metrics.qualityScore)) : null;
    const champAvgAcc = hasChamp ? avg(champRows.map((r) => r.metrics.accuracyScore)) : null;
    const champAvgLat = hasChamp ? Math.round(avg(champRows.map((r) => r.metrics.latencyMs))) : null;
    const champCost = hasChamp
      ? Number(champRows.reduce((s, r) => s + r.metrics.estimatedCostUsd, 0).toFixed(6))
      : null;
    const champFailRate = hasChamp
      ? Number((champRows.filter((r) => r.metrics.failed).length / champRows.length).toFixed(3))
      : null;

    const qualityDelta = champAvgQ !== null ? Number((candAvgQ - champAvgQ).toFixed(2)) : null;
    const latencyDeltaMs = champAvgLat !== null ? candAvgLat - champAvgLat : null;
    const costDeltaUsd = champCost !== null ? Number((candCost - champCost).toFixed(6)) : null;

    let recommendation: AiHuntBenchmarkRun["summary"]["recommendation"] = "insufficient_data";
    let reason = "Not enough samples to compare models.";

    if (budgetStopped && candRows.length === 0) {
      recommendation = "insufficient_data";
      reason = "Daily benchmark budget exhausted before any cases executed.";
    } else if (candRows.length < settings.minBenchmarkSamples && !hasChamp) {
      recommendation = "insufficient_data";
      reason = `Completed ${candRows.length}/${settings.minBenchmarkSamples} required benchmark cases.`;
    } else if (candFailRate > settings.maxAllowedFailureRate) {
      recommendation = "reject";
      reason = `Failure rate ${(candFailRate * 100).toFixed(1)}% exceeds allowed ${(settings.maxAllowedFailureRate * 100).toFixed(1)}%.`;
    } else if (!hasChamp) {
      recommendation = candAvgQ >= 60 ? "promote" : "keep_champion";
      reason =
        candAvgQ >= 60
          ? `No existing champion for ${opts.task}; candidate scored ${candAvgQ} quality.`
          : `Candidate quality ${candAvgQ} is below baseline threshold (60).`;
    } else if (qualityDelta !== null && qualityDelta >= settings.minQualityImprovementPoints) {
      recommendation = "promote";
      reason = `Candidate beat champion by +${qualityDelta} quality points (threshold +${settings.minQualityImprovementPoints}).`;
    } else if (qualityDelta !== null && qualityDelta > 0) {
      recommendation = "shadow_test";
      reason = `Marginal gain (+${qualityDelta} pts); shadow testing recommended before promotion.`;
    } else {
      recommendation = "keep_champion";
      reason = `Candidate (${candAvgQ}) did not outperform champion (${champAvgQ}).`;
    }

    const completedAt = new Date().toISOString();
    runRecord.completedAt = completedAt;
    runRecord.sampleCount = candRows.length;
    runRecord.totalCostUsd = Number(totalCostUsd.toFixed(6));
    runRecord.status = budgetStopped ? "budget_stopped" : "completed";
    runRecord.summary = {
      candidateAvgQuality: candAvgQ,
      candidateAvgAccuracy: candAvgAcc,
      candidateAvgLatencyMs: candAvgLat,
      candidateTotalCostUsd: candCost,
      candidateFailureRate: candFailRate,
      candidateConfidence: candConfidence,
      championAvgQuality: champAvgQ,
      championAvgAccuracy: champAvgAcc,
      championAvgLatencyMs: champAvgLat,
      championTotalCostUsd: champCost,
      championFailureRate: champFailRate,
      qualityDelta,
      latencyDeltaMs,
      costDeltaUsd,
      recommendation,
      reason,
    };

    addBenchmarkRun(runRecord);

    candidate.lastBenchmarkedAt = completedAt;
    if (candidate.lifecycleStatus !== "approved") {
      candidate.lifecycleStatus = candFailRate === 1 ? "failed" : "benchmarked";
    }
    upsertRegistryModel(candidate);

    updateJob(job.id, {
      status: "completed",
      completedAt,
      progressMessage: `Benchmark ${runRecord.status}: ${candidate.modelId} avg quality ${candAvgQ} (${recommendation}).`,
      resultSummary: { runId, recommendation, qualityDelta, totalCostUsd: runRecord.totalCostUsd },
    });
    return runRecord;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Benchmark failed.";
    runRecord.status = "failed";
    runRecord.error = msg;
    runRecord.completedAt = new Date().toISOString();
    addBenchmarkRun(runRecord);
    updateJob(job.id, {
      status: "failed",
      completedAt: runRecord.completedAt,
      progressMessage: "Benchmark failed.",
      error: msg,
    });
    throw err;
  }
}
