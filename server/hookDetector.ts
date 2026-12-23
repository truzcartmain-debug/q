import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Type, ThinkingLevel, type GoogleGenAI } from "@google/genai";
import type {
  CaptionBeat,
  HookAnalysis,
  HookType,
  TranscriptLine,
  VideoMode,
} from "../src/types.ts";
import {
  buildHookAnalysisSummary,
  clampHookWindow,
  HOOK_PRIORITY_THRESHOLD,
  type HookRankableClip,
  normalizeHookType,
  rankClipsByHookPriority,
} from "../src/lib/hookRanking.ts";
import {
  getProviderKeys,
  isHybridLikeMode,
  type AiExecutionMode,
  type AiTaskType,
  type TaskCompatibilityRequirements,
} from "./aiRouter.ts";

export interface HookClipLike extends HookRankableClip {
  title: string;
  hook: string;
  scoreBreakdown: { hook: number; flow: number; value: number; trend: number };
  category: string;
  reason: string;
  focusX: number;
  aspectRatio: "9:16" | "1:1" | "16:9";
  cropMode: "fill" | "fit" | "split";
  splitRatio?: number;
  splitDivider?: boolean;
  colorGrade?: string;
  sharpness?: number;
  captionStyle: string;
  captionAnimation?: string;
  captionMode?: "phrase" | "single-word";
  captionPosition: "bottom" | "middle" | "top";
  captionSize: "sm" | "md" | "lg";
  onScreenTextEnabled?: boolean;
  onScreenTextStyle?: string;
  onScreenTextAnimation?: string;
  onScreenTextPosition?: "top" | "upper-middle" | "lower-middle";
  onScreenTexts?: Array<{ id: string; text: string; start: number; end: number }>;
  captions: CaptionBeat[];
  thumbnailUrl?: string;
  isCustom?: boolean;
}

export interface HookDetectorProjectLike<TClip extends HookClipLike = HookClipLike> {
  id: string;
  originalName: string;
  filePath: string;
  duration: number;
  width: number;
  height: number;
  hasVideo?: boolean;
  hasAudio: boolean;
  videoMode?: VideoMode;
  analysisSettings?: {
    aspectRatio?: "9:16" | "1:1" | "16:9";
    focusTopic?: string;
    minDuration?: number;
    maxDuration?: number;
    maxClips?: number;
    targetDuration?: "auto" | "7-17s" | "short" | "medium" | "long";
    autoApplyAiEdits?: boolean;
    autoSfx?: boolean;
  };
  clips: TClip[];
  transcript: TranscriptLine[];
}

export interface HookDetectorDeps {
  FFMPEG_BIN: string;
  WORK_DIR: string;
  execFileAsync: (
    file: string,
    args: string[]
  ) => Promise<{ stdout: string; stderr: string }>;
  clamp: (n: number, min: number, max: number) => number;
  generateClipThumbnail: (
    filePath: string,
    outPath: string,
    timestamp: number
  ) => Promise<void>;
  analyzeWavSpeechEnvelope: (
    audioPath: string,
    totalDur: number
  ) => Promise<{
    speechWindows: Array<{ start: number; end: number }>;
    vocalOnsets: number[];
    noiseFloorDb: number;
    threshDb: number;
    rmsDbs: number[];
    hasClearPauses: boolean;
  }>;
  detectSpeechIntervals: (
    audioPath: string,
    totalDur: number
  ) => Promise<Array<{ start: number; end: number }>>;
  getActiveAiMode: (overrideMode?: AiExecutionMode) => AiExecutionMode;
  getAiClientOrNull: () => GoogleGenAI | null;
  runTaskWithFallback: (opts: {
    task: AiTaskType;
    mode?: AiExecutionMode;
    contents: unknown;
    config?: Record<string, unknown>;
    preferredModel?: string;
    requirements?: TaskCompatibilityRequirements;
    asrHint?: string;
    asrLanguage?: string;
  }) => Promise<{ text: string; modelUsed: string; providerUsed: string }>;
  isRetryableError: (err: unknown) => boolean;
}

interface AcousticOpeningMetrics {
  peakDb: number;
  meanRmsDb: number;
  burstJumpDb: number;
  vocalOnsetOffsetSec: number | null;
  hasSpeechInFirst2s: boolean;
  acousticLabel: string;
}

interface OpeningWindowEvidence {
  frameParts: Array<{ inlineData: { mimeType: string; data: string } }>;
  audioPart: { inlineData: { mimeType: string; data: string } } | null;
  acoustic: AcousticOpeningMetrics;
  openingTranscript: string;
  frameTimestamps: number[];
}

function summarizeAcousticFromEnvelope(
  env: {
    speechWindows: Array<{ start: number; end: number }>;
    vocalOnsets: number[];
    noiseFloorDb: number;
    rmsDbs: number[];
  },
  hasAudio: boolean
): AcousticOpeningMetrics {
  if (!hasAudio || !env.rmsDbs || env.rmsDbs.length === 0) {
    return {
      peakDb: -96,
      meanRmsDb: -96,
      burstJumpDb: 0,
      vocalOnsetOffsetSec: null,
      hasSpeechInFirst2s: false,
      acousticLabel: hasAudio ? "Quiet / low acoustic profile" : "No audio track (visual-only clip)",
    };
  }
  const valid = env.rmsDbs.filter((d) => Number.isFinite(d) && d > -90);
  const peakDb = valid.length > 0 ? Math.max(...valid) : -60;
  const meanRmsDb =
    valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : -60;
  const burstJumpDb = Number(Math.max(0, peakDb - env.noiseFloorDb).toFixed(1));
  const firstOnset = env.vocalOnsets.find((t) => t >= 0 && t <= 2.3) ?? null;
  const hasSpeechInFirst2s = env.speechWindows.some((w) => w.start <= 2.0 && w.end >= 0.15);

  let acousticLabel = "Steady conversational delivery";
  if (!hasSpeechInFirst2s && burstJumpDb < 8) {
    acousticLabel = "Quiet or slow audio start (>2s before vocal punch)";
  } else if (burstJumpDb >= 20 && peakDb >= -14) {
    acousticLabel = `High-energy acoustic spike (${peakDb.toFixed(1)} dBFS peak, +${burstJumpDb.toFixed(0)} dB punch)`;
  } else if (firstOnset !== null && firstOnset <= 0.45) {
    acousticLabel = `Immediate vocal attack at +${firstOnset.toFixed(2)}s (${peakDb.toFixed(1)} dBFS peak)`;
  } else if (burstJumpDb >= 14) {
    acousticLabel = `Dynamic vocal jump (+${burstJumpDb.toFixed(0)} dB over floor)`;
  }

  return {
    peakDb: Number(peakDb.toFixed(1)),
    meanRmsDb: Number(meanRmsDb.toFixed(1)),
    burstJumpDb,
    vocalOnsetOffsetSec: firstOnset !== null ? Number(firstOnset.toFixed(2)) : null,
    hasSpeechInFirst2s,
    acousticLabel,
  };
}

function collectOpeningTranscript(
  clip: HookClipLike,
  projectTranscript: TranscriptLine[],
  windowStart: number,
  windowEnd: number
): string {
  const fromWords: string[] = [];
  if (Array.isArray(clip.captions) && clip.captions.length > 0) {
    for (const beat of clip.captions) {
      if (beat.end < windowStart - 0.05 || beat.start > windowEnd + 0.15) continue;
      if (Array.isArray(beat.words) && beat.words.length > 0) {
        const hits = beat.words.filter(
          (w) => w.end >= windowStart - 0.05 && w.start <= windowEnd + 0.15
        );
        if (hits.length > 0) {
          fromWords.push(hits.map((w) => w.word).join(" "));
          continue;
        }
      }
      fromWords.push(beat.text);
    }
  }
  const joinedCaptions = fromWords.join(" ").replace(/\s+/g, " ").trim();
  if (joinedCaptions) return joinedCaptions;

  const fromProject = (projectTranscript || [])
    .filter((t) => t.end >= windowStart - 0.15 && t.start <= windowEnd + 0.2)
    .map((t) => t.text.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (fromProject) return fromProject;

  return "";
}

async function extractOpeningWindowEvidence<TClip extends HookClipLike>(
  deps: HookDetectorDeps,
  project: HookDetectorProjectLike<TClip>,
  clip: TClip
): Promise<OpeningWindowEvidence> {
  const tmpDir = path.join(
    deps.WORK_DIR,
    project.id,
    `hook_scan_${clip.id}_${crypto.randomBytes(3).toString("hex")}`
  );
  fs.mkdirSync(tmpDir, { recursive: true });

  const startTime = Math.max(0, Number(clip.startTime) || 0);
  const endTime = Math.max(startTime + 0.5, Number(clip.endTime) || startTime + 2.2);
  const clipDur = endTime - startTime;
  const openDur = Math.min(2.4, Math.max(0.6, clipDur));
  const windowEnd = Math.min(endTime, startTime + openDur);

  const rawOffsets = [0.06, 0.58, 1.15, 1.75];
  const frameTimestamps = rawOffsets.map((off) =>
    Number(
      Math.min(
        Math.max(startTime, endTime - 0.06),
        startTime + Math.min(off, openDur * (off / 2.0))
      ).toFixed(2)
    )
  );
  const dedupedTimestamps = Array.from(new Set(frameTimestamps));
  const frameParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];

  const openingTranscript = collectOpeningTranscript(
    clip,
    project.transcript,
    startTime,
    windowEnd + 0.3
  );

  let audioPart: { inlineData: { mimeType: string; data: string } } | null = null;
  let acoustic: AcousticOpeningMetrics = summarizeAcousticFromEnvelope(
    { speechWindows: [], vocalOnsets: [], noiseFloorDb: -55, rmsDbs: [] },
    project.hasAudio
  );

  try {
    const framePromise = Promise.all(
      dedupedTimestamps.map(async (ts, idx) => {
        const framePath = path.join(tmpDir, `open_${idx}.jpg`);
        try {
          await deps.execFileAsync(deps.FFMPEG_BIN, [
            "-y",
            "-ss",
            ts.toFixed(2),
            "-i",
            project.filePath,
            "-frames:v",
            "1",
            "-vf",
            "scale=448:-2",
            "-q:v",
            "5",
            framePath,
          ]);
          if (fs.existsSync(framePath)) {
            return {
              inlineData: {
                mimeType: "image/jpeg",
                data: fs.readFileSync(framePath).toString("base64"),
              },
            };
          }
        } catch {
          // ignore single frame error
        }
        return null;
      })
    ).then((items) => {
      for (const item of items) {
        if (item) frameParts.push(item);
      }
    });

    const audioPromise = (async () => {
      if (!project.hasAudio) return;
      const wavPath = path.join(tmpDir, "open.wav");
      const mp3Path = path.join(tmpDir, "open.mp3");
      const fastSeek = Math.max(0, startTime - 1.5);
      const fineSeek = startTime - fastSeek;
      const extractDur = Math.min(2.5, Math.max(0.8, clipDur));

      try {
        await deps.execFileAsync(deps.FFMPEG_BIN, [
          "-y",
          "-ss",
          fastSeek.toFixed(3),
          "-i",
          project.filePath,
          "-ss",
          fineSeek.toFixed(3),
          "-t",
          extractDur.toFixed(3),
          "-vn",
          "-ac",
          "1",
          "-ar",
          "16000",
          "-c:a",
          "pcm_s16le",
          wavPath,
        ]);
        if (fs.existsSync(wavPath)) {
          const env = await deps.analyzeWavSpeechEnvelope(wavPath, extractDur);
          acoustic = summarizeAcousticFromEnvelope(env, true);
        }
      } catch {
        // fallback cleanly
      }

      try {
        await deps.execFileAsync(deps.FFMPEG_BIN, [
          "-y",
          "-ss",
          fastSeek.toFixed(3),
          "-i",
          project.filePath,
          "-ss",
          fineSeek.toFixed(3),
          "-t",
          extractDur.toFixed(3),
          "-vn",
          "-ac",
          "1",
          "-ar",
          "16000",
          "-b:a",
          "32k",
          mp3Path,
        ]);
        if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 256) {
          audioPart = {
            inlineData: {
              mimeType: "audio/mp3",
              data: fs.readFileSync(mp3Path).toString("base64"),
            },
          };
        }
      } catch {
        // ignore mp3 encode error
      }
    })();

    await Promise.all([framePromise, audioPromise]);
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }

  return {
    frameParts,
    audioPart,
    acoustic,
    openingTranscript,
    frameTimestamps: dedupedTimestamps,
  };
}

const singleClipHookSchema = {
  type: Type.OBJECT,
  properties: {
    hookScore: { type: Type.INTEGER },
    hookType: { type: Type.STRING },
    hookOffsetStart: { type: Type.NUMBER },
    hookOffsetEnd: { type: Type.NUMBER },
    openingTranscript: { type: Type.STRING },
    audioSignal: { type: Type.STRING },
    visualSignal: { type: Type.STRING },
    reason: { type: Type.STRING },
  },
  required: [
    "hookScore",
    "hookType",
    "hookOffsetStart",
    "hookOffsetEnd",
    "openingTranscript",
    "audioSignal",
    "visualSignal",
    "reason",
  ],
};

export async function analyzeClipOpeningHook<TClip extends HookClipLike>(
  deps: HookDetectorDeps,
  project: HookDetectorProjectLike<TClip>,
  clip: TClip
): Promise<HookAnalysis> {
  const effectiveMode = deps.getActiveAiMode();
  if (effectiveMode === "offline") {
    throw new Error(
      "AI 2-Second Hook Detector requires Normal, Pro, or Smart Hybrid AI mode. Switch AI Mode from Offline to run real multimodal audio, visual & transcript analysis."
    );
  }

  const evidence = await extractOpeningWindowEvidence(deps, project, clip);
  const startTime = Math.max(0, Number(clip.startTime) || 0);
  const endTime = Math.max(startTime + 0.6, Number(clip.endTime) || startTime + 2);
  const openSpan = Math.min(2.2, endTime - startTime);

  const prompt = `You are a viral short-form retention analyst evaluating ONLY the FIRST 1 TO 2 SECONDS of a video clip.
Clip Title: "${clip.title}"
Clip Window: ${startTime.toFixed(2)}s to ${endTime.toFixed(2)}s (Total duration ${(endTime - startTime).toFixed(1)}s)
Opening Keyframe Timestamps (in order): [${evidence.frameTimestamps.map((t) => `${t.toFixed(2)}s`).join(", ")}]
Measured Opening Acoustic Telemetry (0.0s–${openSpan.toFixed(1)}s of clip):
- ${evidence.acoustic.acousticLabel}
- Peak: ${evidence.acoustic.peakDb} dBFS, Mean RMS: ${evidence.acoustic.meanRmsDb} dBFS, Dynamic Jump: +${evidence.acoustic.burstJumpDb} dB
- First vocal onset offset: ${evidence.acoustic.vocalOnsetOffsetSec !== null ? `+${evidence.acoustic.vocalOnsetOffsetSec}s` : "None detected in first 2s"}
Known Opening Transcript/Captions: ${evidence.openingTranscript ? `"${evidence.openingTranscript}"` : "(Use the attached audio and visuals to transcribe any spoken words in the first 2 seconds.)"}

Score how powerfully the FIRST 1–2 SECONDS stop a viewer from scrolling:
- Look for: Shocking Statement, Curiosity, Strong Emotion, Question, Unexpected Moment, Bold Claim, or Visual Contrast.
- Scoring Rubric (0–100, strict & honest):
  * 81–100 (Priority Hook): Instant scroll-stopper in seconds 0–2 (pattern interrupt, shocking line, intense vocal/facial emotion, direct high-stakes question, or sudden unexpected moment with zero dead air).
  * 65–80 (Moderate Hook): Interesting premise, slightly slow buildup or lower vocal/visual urgency.
  * 0–64 (Weak Hook): Slow warmup, filler/dead air in the first 2 seconds, low curiosity or flat delivery.

Return JSON strictly adhering to the schema:
- hookScore: integer 0..100
- hookType: one of ["Shocking Statement", "Curiosity", "Strong Emotion", "Question", "Unexpected Moment", "Bold Claim", "Visual Contrast"]
- hookOffsetStart: offset in seconds from clip start (0.0 to ${Math.min(1.2, Math.max(0, openSpan - 0.5)).toFixed(2)}) where the hook begins
- hookOffsetEnd: offset in seconds from clip start (0.6 to ${Math.min(2.2, openSpan).toFixed(2)}) where the 1–2s hook lands
- openingTranscript: exact opening words or brief "[Visual/Audio Action]" cue in first 2s
- audioSignal: concrete 1-sentence note on vocal tone, pacing, or sound punch from the opening audio
- visualSignal: concrete 1-sentence note on facial expression, framing, or action seen in the opening frames
- reason: crisp 1–2 sentence explanation of why this first 1–2s hook scores this number.`;

  const fullParts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];
  if (evidence.audioPart) fullParts.push(evidence.audioPart);
  for (const fp of evidence.frameParts) fullParts.push(fp);
  fullParts.push({ text: prompt });

  let rawText = "{}";
  try {
    const preferVisionOnlyInitially =
      Boolean(evidence.openingTranscript) &&
      evidence.frameParts.length > 0 &&
      !getProviderKeys().hasGeminiKey;

    const initialParts = preferVisionOnlyInitially
      ? [...evidence.frameParts, { text: prompt }]
      : fullParts;

    const resp = await deps.runTaskWithFallback({
      task: "video_analysis",
      mode: effectiveMode,
      contents: { parts: initialParts },
      requirements: {
        requiresVision: evidence.frameParts.length > 0,
        requiresJson: true,
        requiresAudioInput: !preferVisionOnlyInitially && Boolean(evidence.audioPart),
      },
      config: {
        thinkingConfig: {
          thinkingLevel: effectiveMode === "pro" ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
        },
        responseMimeType: "application/json",
        responseSchema: singleClipHookSchema,
      },
    });
    rawText = resp.text || "{}";
  } catch (primaryErr) {
    const canDropAudio =
      Boolean(evidence.audioPart) &&
      (evidence.frameParts.length > 0 || Boolean(evidence.openingTranscript)) &&
      (isHybridLikeMode(effectiveMode) || !deps.isRetryableError(primaryErr));
    if (!canDropAudio) {
      throw primaryErr;
    }
    const leanParts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [...evidence.frameParts, { text: prompt }];
    const resp = await deps.runTaskWithFallback({
      task: "video_analysis",
      mode: effectiveMode,
      contents: { parts: leanParts },
      requirements: {
        requiresVision: evidence.frameParts.length > 0,
        requiresJson: true,
        requiresAudioInput: false,
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: singleClipHookSchema,
      },
    });
    rawText = resp.text || "{}";
  }

  const parsed = JSON.parse(rawText.trim()) as {
    hookScore?: number;
    hookType?: string;
    hookOffsetStart?: number;
    hookOffsetEnd?: number;
    openingTranscript?: string;
    audioSignal?: string;
    visualSignal?: string;
    reason?: string;
  };

  const relStart = Math.max(0, Math.min(1.3, Number(parsed.hookOffsetStart) || 0));
  const relEnd = Math.max(
    relStart + 0.6,
    Math.min(2.2, Number(parsed.hookOffsetEnd) || Math.min(2.0, openSpan))
  );

  return buildHookAnalysisSummary({
    clipStart: startTime,
    clipEnd: endTime,
    hookScore: Number(parsed.hookScore) || clip.scoreBreakdown?.hook || 70,
    hookType: parsed.hookType,
    hookTimestampStart: startTime + relStart,
    hookTimestampEnd: startTime + relEnd,
    openingTranscript: parsed.openingTranscript || evidence.openingTranscript,
    audioSignal: parsed.audioSignal || evidence.acoustic.acousticLabel,
    visualSignal: parsed.visualSignal,
    reason: parsed.reason,
    analysisMode: "multimodal-ai",
  });
}

export function applyHookAnalysisToClip<TClip extends HookClipLike>(
  clip: TClip,
  analysis: HookAnalysis
): Partial<TClip> {
  const { hookTimestampStart, hookTimestampEnd } = clampHookWindow(
    clip.startTime,
    clip.endTime,
    analysis.hookTimestampStart,
    analysis.hookTimestampEnd
  );
  const hookScore = Math.round(Math.max(0, Math.min(100, analysis.hookScore)));
  const hookType: HookType = normalizeHookType(analysis.hookType);
  const normalizedAnalysis: HookAnalysis = {
    ...analysis,
    hookScore,
    hookType,
    hookTimestampStart,
    hookTimestampEnd,
    isPriority: hookScore > HOOK_PRIORITY_THRESHOLD,
  };

  const nextBreakdown = {
    ...(clip.scoreBreakdown || { hook: hookScore, flow: 80, value: 80, trend: 80 }),
    hook: hookScore,
  };
  const blendedVirality = Math.round(
    hookScore * 0.42 +
      nextBreakdown.flow * 0.22 +
      nextBreakdown.value * 0.2 +
      nextBreakdown.trend * 0.16
  );

  return {
    hookScore,
    hookType,
    hookTimestampStart,
    hookTimestampEnd,
    hookAnalysis: normalizedAnalysis,
    scoreBreakdown: nextBreakdown,
    viralityScore: Math.max(clip.viralityScore || 0, Math.min(99, blendedVirality)),
  } as Partial<TClip>;
}

export async function scanExistingClipsForHooks<TClip extends HookClipLike>(
  deps: HookDetectorDeps,
  project: HookDetectorProjectLike<TClip>
): Promise<{
  clips: TClip[];
  scannedCount: number;
  priorityCount: number;
  strongestClipId: string | null;
}> {
  if (!project.clips || project.clips.length === 0) {
    return {
      clips: [],
      scannedCount: 0,
      priorityCount: 0,
      strongestClipId: null,
    };
  }

  const effectiveMode = deps.getActiveAiMode();
  if (effectiveMode === "offline") {
    throw new Error(
      "AI 2-Second Hook Detector requires Normal, Pro, or Smart Hybrid AI mode. Switch AI Mode from Offline first."
    );
  }

  const updated = [...project.clips];
  const concurrency = 2;
  let firstErr: unknown = null;
  let scannedCount = 0;

  for (let i = 0; i < updated.length; i += concurrency) {
    const batchIndexes = [i, i + 1].filter((idx) => idx < updated.length);
    await Promise.all(
      batchIndexes.map(async (idx) => {
        const clip = updated[idx];
        try {
          const analysis = await analyzeClipOpeningHook(deps, project, clip);
          const patch = applyHookAnalysisToClip(clip, analysis);
          updated[idx] = { ...clip, ...patch };
          scannedCount += 1;
        } catch (err) {
          if (!firstErr) firstErr = err;
        }
      })
    );
  }

  if (scannedCount === 0 && firstErr) {
    throw firstErr;
  }

  const ranked = rankClipsByHookPriority(updated);
  const priorityCount = ranked.filter(
    (c) => (c.hookScore ?? 0) > HOOK_PRIORITY_THRESHOLD
  ).length;

  return {
    clips: ranked,
    scannedCount,
    priorityCount,
    strongestClipId: ranked[0]?.id || null,
  };
}

const discoverHooksSchema = {
  type: Type.OBJECT,
  properties: {
    clips: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          hook: { type: Type.STRING },
          hookScore: { type: Type.INTEGER },
          hookType: { type: Type.STRING },
          hookOffsetStart: { type: Type.NUMBER },
          hookOffsetEnd: { type: Type.NUMBER },
          openingTranscript: { type: Type.STRING },
          audioSignal: { type: Type.STRING },
          visualSignal: { type: Type.STRING },
          hookReason: { type: Type.STRING },
          viralityScore: { type: Type.INTEGER },
          scoreBreakdown: {
            type: Type.OBJECT,
            properties: {
              hook: { type: Type.INTEGER },
              flow: { type: Type.INTEGER },
              value: { type: Type.INTEGER },
              trend: { type: Type.INTEGER },
            },
            required: ["hook", "flow", "value", "trend"],
          },
          category: { type: Type.STRING },
          startTime: { type: Type.NUMBER },
          endTime: { type: Type.NUMBER },
          focusX: { type: Type.NUMBER },
          captions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                start: { type: Type.NUMBER },
                end: { type: Type.NUMBER },
                text: { type: Type.STRING },
                emphasisWord: { type: Type.STRING },
              },
              required: ["start", "end", "text"],
            },
          },
        },
        required: [
          "title",
          "hook",
          "hookScore",
          "hookType",
          "hookOffsetStart",
          "hookOffsetEnd",
          "openingTranscript",
          "audioSignal",
          "visualSignal",
          "hookReason",
          "viralityScore",
          "scoreBreakdown",
          "category",
          "startTime",
          "endTime",
          "focusX",
          "captions",
        ],
      },
    },
  },
  required: ["clips"],
};

export async function discoverStrongestHookClipsInVideo<TClip extends HookClipLike>(
  deps: HookDetectorDeps,
  project: HookDetectorProjectLike<TClip>
): Promise<{
  clips: TClip[];
  addedCount: number;
  scannedCount: number;
  priorityCount: number;
  strongestClipId: string | null;
}> {
  const effectiveMode = deps.getActiveAiMode();
  if (effectiveMode === "offline") {
    throw new Error(
      "AI 2-Second Hook Discovery requires Normal, Pro, or Smart Hybrid AI mode. Switch AI Mode from Offline first."
    );
  }

  const ai = deps.getAiClientOrNull();
  const projWorkDir = path.join(deps.WORK_DIR, project.id);
  fs.mkdirSync(projWorkDir, { recursive: true });
  const scanWorkDir = path.join(
    projWorkDir,
    `discover_hooks_${crypto.randomBytes(3).toString("hex")}`
  );
  fs.mkdirSync(scanWorkDir, { recursive: true });

  let uploadedFileName: string | null = null;
  let fullAudioPart:
    | { inlineData: { mimeType: string; data: string } }
    | { fileData: { mimeType: string; fileUri: string } }
    | null = null;
  const frameParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
  let speechWindows: Array<{ start: number; end: number }> = [];

  try {
    const frameCount = Math.min(8, Math.max(4, Math.floor(project.duration / 6)));
    const frameTimestamps = Array.from({ length: frameCount }, (_, i) =>
      Number(
        Math.min(
          Math.max(0.15, ((i + 0.5) / frameCount) * project.duration),
          Math.max(0.2, project.duration - 0.15)
        ).toFixed(1)
      )
    );

    const framesPromise = Promise.all(
      frameTimestamps.map(async (ts, i) => {
        const fp = path.join(scanWorkDir, `f_${i}.jpg`);
        try {
          await deps.execFileAsync(deps.FFMPEG_BIN, [
            "-y",
            "-ss",
            ts.toFixed(2),
            "-i",
            project.filePath,
            "-frames:v",
            "1",
            "-vf",
            "scale=384:-2",
            "-q:v",
            "6",
            fp,
          ]);
          if (fs.existsSync(fp)) {
            return {
              inlineData: {
                mimeType: "image/jpeg",
                data: fs.readFileSync(fp).toString("base64"),
              },
            };
          }
        } catch {
          // skip
        }
        return null;
      })
    ).then((arr) => {
      for (const item of arr) {
        if (item) frameParts.push(item);
      }
    });

    const audioPromise = (async () => {
      if (!project.hasAudio) return;
      const audioPath = path.join(scanWorkDir, "full.mp3");
      await deps.execFileAsync(deps.FFMPEG_BIN, [
        "-y",
        "-i",
        project.filePath,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-b:a",
        "32k",
        audioPath,
      ]);
      const stat = fs.statSync(audioPath);
      if (stat.size > 0 && stat.size <= 12 * 1024 * 1024) {
        fullAudioPart = {
          inlineData: {
            mimeType: "audio/mp3",
            data: fs.readFileSync(audioPath).toString("base64"),
          },
        };
      } else if (stat.size > 12 * 1024 * 1024 && ai) {
        const uploaded = await ai.files.upload({
          file: audioPath,
          config: { mimeType: "audio/mp3" },
        });
        if (uploaded.uri) {
          uploadedFileName = uploaded.name || null;
          fullAudioPart = {
            fileData: {
              mimeType: uploaded.mimeType || "audio/mp3",
              fileUri: uploaded.uri,
            },
          };
        }
      }
      try {
        speechWindows = await deps.detectSpeechIntervals(audioPath, project.duration);
      } catch {
        speechWindows = [];
      }
    })();

    await Promise.all([framesPromise, audioPromise]);

    const existingTranscript = (project.transcript || [])
      .map((t) => `[${t.start.toFixed(1)}s-${t.end.toFixed(1)}s] ${t.text}`)
      .join("\n")
      .slice(0, 10000);

    const speechHints =
      speechWindows.length > 0
        ? `Detected acoustic speech intervals: ${speechWindows
            .slice(0, 30)
            .map((w) => `[${w.start.toFixed(1)}s-${w.end.toFixed(1)}s]`)
            .join(", ")}`
        : "";

    const promptText = `You are an elite viral short-form AI 2-Second Hook Detector.
Video: "${project.originalName}" (${project.duration.toFixed(2)}s, ${project.width}x${project.height}).
Keyframes included at: [${frameTimestamps.join(", ")}]s.
${speechHints}
${existingTranscript ? `Transcript Timeline:\n${existingTranscript}` : ""}
${project.analysisSettings?.focusTopic ? `Topic Priority: "${project.analysisSettings.focusTopic}"` : ""}

MISSION: Find 3 to 6 standalone short-form clips across this video whose VERY FIRST 1 TO 2 SECONDS (startTime to startTime+2.0s) contain an immediate attention-grabbing hook:
- Shocking statements, bold contrarian claims, high curiosity gaps, intense emotions (laughter, anger, gasp, shock), direct intriguing questions, or unexpected visual/audio moments.
- CRITICAL: Place \`startTime\` RIGHT AT THE START of the hook (NEVER include 1–2s of dead air or rambling lead-in before the hook!).
- Each clip must fit within [0, ${project.duration.toFixed(2)}] and last roughly ${Math.min(project.duration, 10).toFixed(0)}s to ${Math.min(project.duration, 45).toFixed(0)}s (or tight to the video length if shorter).
- Score \`hookScore\` (0–100) honestly based ONLY on the first 1–2 seconds; give > 80 ONLY to genuine scroll-stoppers.
- Provide \`hookType\` from ["Shocking Statement", "Curiosity", "Strong Emotion", "Question", "Unexpected Moment", "Bold Claim", "Visual Contrast"], exact \`hookOffsetStart\` (0.0–1.2s) & \`hookOffsetEnd\` (0.6–2.2s), audioSignal, visualSignal, openingTranscript, and hookReason.`;

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
      | { fileData: { mimeType: string; fileUri: string } }
    > = [];
    if (fullAudioPart) parts.push(fullAudioPart);
    for (const fp of frameParts) parts.push(fp);
    parts.push({ text: promptText });

    let respText = "{}";
    try {
      const preferVisionOnly =
        Boolean(existingTranscript) &&
        frameParts.length > 0 &&
        !getProviderKeys().hasGeminiKey;
      const resp = await deps.runTaskWithFallback({
        task: "video_analysis",
        mode: effectiveMode,
        contents: { parts: preferVisionOnly ? [...frameParts, { text: promptText }] : parts },
        requirements: {
          requiresVision: frameParts.length > 0,
          requiresJson: true,
          requiresAudioInput: !preferVisionOnly && Boolean(fullAudioPart),
          hasFileDataUri:
            !preferVisionOnly && Boolean(fullAudioPart && "fileData" in fullAudioPart),
        },
        config: {
          thinkingConfig: {
            thinkingLevel: effectiveMode === "pro" ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
          },
          responseMimeType: "application/json",
          responseSchema: discoverHooksSchema,
        },
      });
      respText = resp.text || "{}";
    } catch (primaryErr) {
      const canDropAudio =
        Boolean(fullAudioPart) &&
        (frameParts.length > 0 || Boolean(existingTranscript)) &&
        (isHybridLikeMode(effectiveMode) || !deps.isRetryableError(primaryErr));
      if (!canDropAudio) throw primaryErr;
      const resp = await deps.runTaskWithFallback({
        task: "video_analysis",
        mode: effectiveMode,
        contents: { parts: [...frameParts, { text: promptText }] },
        requirements: {
          requiresVision: frameParts.length > 0,
          requiresJson: true,
          requiresAudioInput: false,
          hasFileDataUri: false,
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: discoverHooksSchema,
        },
      });
      respText = resp.text || "{}";
    }

    const parsed = JSON.parse(respText.trim()) as {
      clips?: Array<{
        title?: string;
        hook?: string;
        hookScore?: number;
        hookType?: string;
        hookOffsetStart?: number;
        hookOffsetEnd?: number;
        openingTranscript?: string;
        audioSignal?: string;
        visualSignal?: string;
        hookReason?: string;
        viralityScore?: number;
        scoreBreakdown?: { hook: number; flow: number; value: number; trend: number };
        category?: string;
        startTime?: number;
        endTime?: number;
        focusX?: number;
        captions?: Array<{ start: number; end: number; text: string; emphasisWord?: string }>;
      }>;
    };

    const existingList = [...project.clips];
    const templateClip = existingList[0];
    const minLen = Math.min(4, project.duration);
    let addedCount = 0;

    for (const rc of parsed.clips || []) {
      const startTime = Number(
        deps.clamp(Number(rc.startTime) || 0, 0, Math.max(0, project.duration - minLen)).toFixed(2)
      );
      const endTime = Number(
        deps.clamp(
          Number(rc.endTime) || Math.min(project.duration, startTime + 20),
          Math.min(project.duration, startTime + minLen),
          project.duration
        ).toFixed(2)
      );

      const analysis = buildHookAnalysisSummary({
        clipStart: startTime,
        clipEnd: endTime,
        hookScore: Number(rc.hookScore) || rc.scoreBreakdown?.hook || 78,
        hookType: rc.hookType,
        hookTimestampStart: startTime + Math.max(0, Math.min(1.2, Number(rc.hookOffsetStart) || 0)),
        hookTimestampEnd:
          startTime + Math.max(0.7, Math.min(2.2, Number(rc.hookOffsetEnd) || 1.8)),
        openingTranscript: rc.openingTranscript || rc.hook,
        audioSignal: rc.audioSignal,
        visualSignal: rc.visualSignal,
        reason: rc.hookReason,
        analysisMode: "multimodal-ai",
      });

      const overlappingIdx = existingList.findIndex(
        (ex) => Math.abs(ex.startTime - startTime) < 3.0
      );
      if (overlappingIdx >= 0) {
        const ex = existingList[overlappingIdx];
        // Update hook metadata cleanly if existing clip wasn't scanned or new hook is stronger
        if (!ex.hookAnalysis || (analysis.hookScore > (ex.hookScore ?? 0) && !ex.isCustom)) {
          const patch = applyHookAnalysisToClip(ex, {
            ...analysis,
            hookTimestampStart: ex.startTime + Math.max(0, analysis.hookTimestampStart - startTime),
            hookTimestampEnd: ex.startTime + Math.max(0.7, analysis.hookTimestampEnd - startTime),
          });
          existingList[overlappingIdx] = { ...ex, ...patch };
        }
        continue;
      }

      const clipId = `clip_hk_${crypto.randomBytes(4).toString("hex")}`;
      const thumbPath = path.join(projWorkDir, `${clipId}.jpg`);
      try {
        await deps.generateClipThumbnail(
          project.filePath,
          thumbPath,
          Math.min(endTime - 0.15, startTime + 0.6)
        );
      } catch {
        // fallback thumbnail
      }

      const captions: CaptionBeat[] = (rc.captions || [])
        .map((b, idx) => {
          const bStart = deps.clamp(Number(b.start) || startTime, startTime, endTime);
          const bEnd = deps.clamp(Number(b.end) || bStart + 1.4, bStart + 0.2, endTime);
          return {
            id: `${clipId}_cap_${idx}`,
            start: Number(bStart.toFixed(2)),
            end: Number(bEnd.toFixed(2)),
            text: String(b.text || "").trim(),
            emphasisWord: b.emphasisWord ? String(b.emphasisWord).trim() : undefined,
          };
        })
        .filter((b) => b.text.length > 0);

      const newClip = {
        id: clipId,
        title: String(rc.title || `Hook Moment · ${startTime.toFixed(1)}s`).trim(),
        hook: String(rc.hook || rc.openingTranscript || "").trim(),
        viralityScore: Math.round(deps.clamp(Number(rc.viralityScore) || analysis.hookScore, 1, 99)),
        scoreBreakdown: {
          hook: analysis.hookScore,
          flow: Math.round(deps.clamp(Number(rc.scoreBreakdown?.flow) || 82, 1, 99)),
          value: Math.round(deps.clamp(Number(rc.scoreBreakdown?.value) || 82, 1, 99)),
          trend: Math.round(deps.clamp(Number(rc.scoreBreakdown?.trend) || 80, 1, 99)),
        },
        hookScore: analysis.hookScore,
        hookType: analysis.hookType,
        hookTimestampStart: analysis.hookTimestampStart,
        hookTimestampEnd: analysis.hookTimestampEnd,
        hookAnalysis: analysis,
        category: String(rc.category || analysis.hookType).trim(),
        startTime,
        endTime,
        reason: String(rc.hookReason || analysis.reason).trim(),
        focusX: deps.clamp(Number(rc.focusX ?? 0.5), 0, 1),
        aspectRatio: templateClip?.aspectRatio || project.analysisSettings?.aspectRatio || "9:16",
        cropMode:
          templateClip?.cropMode || (project.videoMode === "streamer" ? "split" : "fill"),
        splitRatio: templateClip?.splitRatio ?? 0.44,
        splitDivider: templateClip?.splitDivider ?? project.videoMode !== "streamer",
        colorGrade: templateClip?.colorGrade || "viral-hdr",
        sharpness: templateClip?.sharpness ?? 35,
        captionStyle:
          templateClip?.captionStyle ||
          (project.videoMode === "streamer" ? "speed-viral" : "hormozi"),
        captionAnimation: templateClip?.captionAnimation || "word-pop",
        captionMode: templateClip?.captionMode || "phrase",
        captionPosition:
          templateClip?.captionPosition ||
          (project.videoMode === "streamer" ? "middle" : "bottom"),
        captionSize: templateClip?.captionSize || "md",
        onScreenTextEnabled: templateClip?.onScreenTextEnabled ?? false,
        onScreenTextStyle: templateClip?.onScreenTextStyle || "white-box",
        onScreenTextAnimation: templateClip?.onScreenTextAnimation || "none",
        onScreenTextPosition: templateClip?.onScreenTextPosition || "top",
        onScreenTexts: rc.hook
          ? [
              {
                id: `ost_hk_${clipId}`,
                text: String(rc.hook).trim(),
                start: startTime,
                end: Number(Math.min(endTime, startTime + 4).toFixed(2)),
              },
            ]
          : [],
        captions,
        thumbnailUrl: fs.existsSync(thumbPath)
          ? `/api/videos/${project.id}/clip-thumb/${clipId}`
          : `/api/videos/${project.id}/thumbnail/0`,
      } as unknown as TClip;
      existingList.push(newClip);
      addedCount += 1;
    }

    // Also run targeted 2s hook analysis on any remaining unscored clips so every clip has a real hookScore
    const unscoredIndices = existingList
      .map((c, idx) => (!c.hookAnalysis ? idx : -1))
      .filter((idx) => idx >= 0);

    for (let i = 0; i < unscoredIndices.length; i += 2) {
      const batch = unscoredIndices.slice(i, i + 2);
      await Promise.all(
        batch.map(async (idx) => {
          try {
            const analysis = await analyzeClipOpeningHook(deps, project, existingList[idx]);
            const patch = applyHookAnalysisToClip(existingList[idx], analysis);
            existingList[idx] = { ...existingList[idx], ...patch };
          } catch {
            // Keep partial discovery resilient
          }
        })
      );
    }

    const ranked = rankClipsByHookPriority(existingList);
    const priorityCount = ranked.filter(
      (c) => (c.hookScore ?? 0) > HOOK_PRIORITY_THRESHOLD
    ).length;

    return {
      clips: ranked,
      addedCount,
      scannedCount: ranked.filter((c) => Boolean(c.hookAnalysis)).length,
      priorityCount,
      strongestClipId: ranked[0]?.id || null,
    };
  } finally {
    if (uploadedFileName && ai) {
      await ai.files.delete({ name: uploadedFileName }).catch(() => undefined);
    }
    try {
      fs.rmSync(scanWorkDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
}
