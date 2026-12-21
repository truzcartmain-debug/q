import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { Type } from "@google/genai";
import { resolveColorCorrectionMath } from "../src/lib/colorCorrection.ts";
import { computeBackgroundMusicPlan } from "../src/lib/backgroundMusic.ts";
import { SFX_BY_ID } from "../src/data/sfxLibrary.ts";
import {
  parseFfmpegSilenceDetect,
  type SilenceDetectionPlan,
  type SpeechKeepSegment,
} from "../src/lib/silenceRemoval.ts";
import { applyMaxWordsToCaptionBeats, clampCaptionMaxWords } from "../src/lib/captionPhrase.ts";
import {
  computeCinematicGlowMetrics,
  getCinematicGlowTimeline,
  resolveCinematicGlowBeatConfig,
} from "../src/lib/cinematicGlow.ts";
import { splitBeatIntoTwoLines } from "../src/lib/neonOutline.ts";
import { maskProfanityText } from "../src/lib/profanity.ts";
import type { CaptionBeat, CinematicGlowConfig, ColorGrade } from "../src/types.ts";
import type { AiExecutionMode, RunTaskOptions, TaskRunResult } from "./aiRouter.ts";

const execFileAsync = promisify(execFile);

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export type Mat3 = [
  [number, number, number],
  [number, number, number],
  [number, number, number],
];

export function mulMat3(a: Mat3, b: Mat3): Mat3 {
  const out: Mat3 = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out[i][j] = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
    }
  }
  return out;
}

export function cssSaturateMat(s: number): Mat3 {
  return [
    [0.2126 + 0.7874 * s, 0.7152 - 0.7152 * s, 0.0722 - 0.0722 * s],
    [0.2126 - 0.2126 * s, 0.7152 + 0.2848 * s, 0.0722 - 0.0722 * s],
    [0.2126 - 0.2126 * s, 0.7152 - 0.7152 * s, 0.0722 + 0.9278 * s],
  ];
}

export function cssSepiaMat(p: number): Mat3 {
  return [
    [1 - 0.607 * p, 0.769 * p, 0.189 * p],
    [0.349 * p, 1 - 0.314 * p, 0.168 * p],
    [0.272 * p, 0.534 * p, 1 - 0.869 * p],
  ];
}

export function cssHueRotateMat(deg: number): Mat3 {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [
    [0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928],
    [0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.140, 0.072 - cos * 0.072 - sin * 0.283],
    [0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072],
  ];
}

export function buildCssRgbStageFilters(opts: {
  contrast: number;
  brightness: number;
  saturate: number;
  sepia: number;
  hueRotateDeg: number;
  enableExpr?: string;
}): string[] {
  const { contrast, brightness, saturate, sepia, hueRotateDeg, enableExpr } = opts;
  const parts: string[] = [];
  const enableSuffix = enableExpr ? `:enable='${enableExpr}'` : "";

  if (Math.abs(contrast - 1) > 0.001 || Math.abs(brightness - 1) > 0.001) {
    const slope = (contrast * brightness).toFixed(5);
    const offset = (255 * brightness * 0.5 * (1 - contrast)).toFixed(3);
    const expr = `'clip(val*${slope}+(${offset}),0,255)'`;
    parts.push(`lutrgb=r=${expr}:g=${expr}:b=${expr}${enableSuffix}`);
  }

  let mat: Mat3 = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  let hasMatrix = false;
  if (Math.abs(saturate - 1) > 0.001) {
    mat = mulMat3(cssSaturateMat(saturate), mat);
    hasMatrix = true;
  }
  if (Math.abs(sepia) > 0.001) {
    mat = mulMat3(cssSepiaMat(sepia), mat);
    hasMatrix = true;
  }
  if (Math.abs(hueRotateDeg) > 0.01) {
    mat = mulMat3(cssHueRotateMat(hueRotateDeg), mat);
    hasMatrix = true;
  }

  if (hasMatrix) {
    const c = (v: number) => clamp(v, -2, 2).toFixed(4);
    parts.push(
      `colorchannelmixer=rr=${c(mat[0][0])}:rg=${c(mat[0][1])}:rb=${c(mat[0][2])}:gr=${c(mat[1][0])}:gg=${c(mat[1][1])}:gb=${c(mat[1][2])}:br=${c(mat[2][0])}:bg=${c(mat[2][1])}:bb=${c(mat[2][2])}${enableSuffix}`
    );
  }
  return parts;
}

export function buildSharedColorCorrectionFilters(opts: {
  colorGrade?: ColorGrade;
  sharpness?: number;
  sharpnessEdge?: number;
  ccBrightness?: number;
  ccContrast?: number;
  ccSaturation?: number;
  ccTemperature?: number;
  ccTint?: number;
  enableExpr?: string;
}): string[] {
  const ccMath = resolveColorCorrectionMath({
    colorGrade: opts.colorGrade,
    sharpness: opts.sharpness,
    sharpnessEdge: opts.sharpnessEdge,
    ccBrightness: opts.ccBrightness,
    ccContrast: opts.ccContrast,
    ccSaturation: opts.ccSaturation,
    ccTemperature: opts.ccTemperature,
    ccTint: opts.ccTint,
  });

  const filters: string[] = [];
  if (ccMath.hasRgbStage) {
    filters.push("scale=in_color_matrix=auto:in_range=auto:flags=bicubic,format=rgb24");
    filters.push(
      ...buildCssRgbStageFilters({
        contrast: ccMath.combinedContrast,
        brightness: ccMath.combinedBrightness,
        saturate: ccMath.combinedSaturate,
        sepia: ccMath.sepia,
        hueRotateDeg: ccMath.hueRotateDeg,
        enableExpr: opts.enableExpr,
      })
    );
    filters.push("scale=out_color_matrix=bt709:out_range=tv:flags=bicubic,format=yuv420p");
  }

  const sharpEnable = opts.enableExpr ? `:enable='${opts.enableExpr}'` : "";
  if (ccMath.unsharpLuma3x3 > 0) {
    filters.push(`unsharp=3:3:${ccMath.unsharpLuma3x3.toFixed(2)}:3:3:0.0${sharpEnable}`);
  }
  if (ccMath.edgeUnsharpLuma5x5 > 0) {
    filters.push(`unsharp=5:5:${ccMath.edgeUnsharpLuma5x5.toFixed(2)}:5:5:0.0${sharpEnable}`);
  }
  if (ccMath.casStrength > 0) {
    filters.push(`cas=strength=${ccMath.casStrength.toFixed(2)}${sharpEnable}`);
  }
  return filters;
}

export function resolveSfxAssetFilePath(sfxId: string): string | null {
  const meta = (SFX_BY_ID as Record<string, { url?: string }>)[sfxId];
  if (!meta?.url) return null;
  const rel = meta.url.replace(/^\/+/, "");
  const full = path.resolve(process.cwd(), "public", rel);
  return fs.existsSync(full) ? full : null;
}

export function resolveBackgroundMusicAssetPath(trackId: string): string | null {
  if (!trackId || trackId === "none") return null;
  if (trackId === "joyful-chess") {
    const full = path.resolve(
      process.cwd(),
      "public",
      "assets",
      "aistudio",
      "joyful_-_chess__super_slowed__5a50979f.mp3"
    );
    return fs.existsSync(full) ? full : null;
  }
  return null;
}

export async function detectSpeechKeepSegments(opts: {
  ffmpegBin: string;
  filePath: string;
  clipStart: number;
  clipDur: number;
  thresholdDb?: number;
  minSilenceSec?: number;
}): Promise<SilenceDetectionPlan> {
  const { ffmpegBin, filePath, clipStart, clipDur } = opts;
  const thresholdDb = clamp(Number(opts.thresholdDb ?? -32), -50, -14);
  const minSilence = clamp(Number(opts.minSilenceSec ?? 0.55), 0.2, 2.5);

  try {
    const { stderr } = await execFileAsync(
      ffmpegBin,
      [
        "-hide_banner",
        "-ss",
        clipStart.toFixed(3),
        "-t",
        clipDur.toFixed(3),
        "-i",
        filePath,
        "-vn",
        "-af",
        `silencedetect=noise=${thresholdDb.toFixed(1)}dB:d=${minSilence.toFixed(2)}`,
        "-f",
        "null",
        "-",
      ],
      { timeout: 45_000, maxBuffer: 4 * 1024 * 1024 }
    );
    return parseFfmpegSilenceDetect(stderr || "", clipDur);
  } catch (err) {
    const stderr = (err as { stderr?: string })?.stderr || "";
    if (stderr.includes("silence_start")) {
      return parseFfmpegSilenceDetect(stderr, clipDur);
    }
    return parseFfmpegSilenceDetect("", clipDur);
  }
}

export interface SharedAudioBuildInput {
  hasAudio: boolean;
  clipStart: number;
  timelineStartSec?: number; // original absolute timeline start for SFX cues (defaults to clipStart)
  outDur: number;
  keepSegments?: SpeechKeepSegment[]; // clip-relative speech segments when removeSilence enabled
  audioMuted?: boolean;
  audioGain?: number;
  noiseReduction?: number; // 0..1
  voiceEnhance?: boolean;
  autoLevel?: boolean;
  sfxEnabled?: boolean;
  sfxVolume?: number;
  sfxCues?: Array<{ sfxId: string; start: number; volume?: number }>; // start in output timeline (absolute)
  backgroundMusicEnabled?: boolean;
  backgroundMusicTrack?: string;
  backgroundMusicVolume?: number;
  bgmDucking?: number; // 0..1
  nextInputIdx: number;
}

export function buildSharedPodcastAudioFilterGraph(opts: SharedAudioBuildInput): {
  extraInputs: string[];
  filterSteps: string[];
  outputLabel: string;
} {
  const extraInputs: string[] = [];
  const filterSteps: string[] = [];
  let cursorInputIdx = opts.nextInputIdx;

  // 1. Extract & concatenate base dialogue stream
  if (!opts.hasAudio || opts.audioMuted) {
    filterSteps.push(
      `anullsrc=channel_layout=stereo:sample_rate=44100,atrim=duration=${opts.outDur.toFixed(3)}[voice_raw]`
    );
  } else if (opts.keepSegments && opts.keepSegments.length > 1) {
    const segLabels: string[] = [];
    opts.keepSegments.forEach((seg, idx) => {
      const absS = (opts.clipStart + seg.start).toFixed(3);
      const absE = (opts.clipStart + seg.end).toFixed(3);
      const lbl = `[va_seg${idx}]`;
      segLabels.push(lbl);
      filterSteps.push(
        `[0:a]atrim=start=${absS}:end=${absE},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo${lbl}`
      );
    });
    filterSteps.push(
      `${segLabels.join("")}concat=n=${segLabels.length}:v=0:a=1[voice_raw]`
    );
  } else {
    const s = opts.keepSegments?.[0] ? opts.clipStart + opts.keepSegments[0].start : opts.clipStart;
    const d = opts.keepSegments?.[0]
      ? opts.keepSegments[0].end - opts.keepSegments[0].start
      : opts.outDur;
    filterSteps.push(
      `[0:a]atrim=start=${s.toFixed(3)}:duration=${Math.max(0.1, d).toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[voice_raw]`
    );
  }

  // 2. Build studio speech polish chain (noise reduction, voice enhancement, auto leveling, gain)
  const voiceFilters: string[] = [];
  const nr = clamp(Number(opts.noiseReduction ?? 0), 0, 1);
  if (opts.hasAudio && !opts.audioMuted) {
    if (nr > 0.04) {
      const nfDb = -(12 + nr * 26); // -13dB .. -38dB
      voiceFilters.push(`afftdn=nf=${nfDb.toFixed(1)}:nt=w`);
    }
    if (opts.voiceEnhance) {
      voiceFilters.push(
        "highpass=f=82",
        "lowpass=f=13800",
        "equalizer=f=220:t=q:w=1.2:g=-1.5",
        "equalizer=f=3200:t=q:w=1.1:g=2.8"
      );
    }
    if (opts.autoLevel) {
      voiceFilters.push(
        "acompressor=threshold=-21dB:ratio=3.2:attack=12:release=140:makeup=2.2",
        "loudnorm=I=-15:TP=-1.5:LRA=9"
      );
    }
    const gain = clamp(Number(opts.audioGain ?? 1), 0.1, 2.5);
    if (Math.abs(gain - 1) > 0.01) {
      voiceFilters.push(`volume=${gain.toFixed(3)}`);
    }
  }

  if (voiceFilters.length > 0) {
    filterSteps.push(`[voice_raw]${voiceFilters.join(",")}[voice_clean]`);
  } else {
    filterSteps.push(`[voice_raw]anull[voice_clean]`);
  }

  // 3. Collect SFX cues
  const sfxMasterVol = clamp(Number(opts.sfxVolume ?? 0.85), 0, 1.5);
  const validSfx: Array<{ inputIdx: number; delayMs: number; volume: number }> = [];
  if (opts.sfxEnabled && sfxMasterVol > 0.01 && Array.isArray(opts.sfxCues)) {
    for (const cue of opts.sfxCues.slice(0, 14)) {
      const sfxPath = resolveSfxAssetFilePath(String(cue?.sfxId || ""));
      if (!sfxPath) continue;
      const relSec = Number(cue.start) - (opts.timelineStartSec ?? opts.clipStart);
      if (!Number.isFinite(relSec) || relSec < -0.1 || relSec > opts.outDur - 0.05) continue;
      extraInputs.push("-i", sfxPath);
      validSfx.push({
        inputIdx: cursorInputIdx++,
        delayMs: Math.max(0, Math.round(relSec * 1000)),
        volume: clamp(Number(cue.volume ?? 0.85) * sfxMasterVol, 0, 2.0),
      });
    }
  }

  const sfxLabels: string[] = [];
  validSfx.forEach((s, idx) => {
    const lbl = `[psfx${idx}]`;
    sfxLabels.push(lbl);
    filterSteps.push(
      `[${s.inputIdx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${s.volume.toFixed(2)},adelay=${s.delayMs}|${s.delayMs}${lbl}`
    );
  });

  // 4. Optional Background Music + Voice-Reactive Ducking
  const bgmPath = opts.backgroundMusicEnabled
    ? resolveBackgroundMusicAssetPath(opts.backgroundMusicTrack || "joyful-chess")
    : null;
  const bgmVol = clamp(Number(opts.backgroundMusicVolume ?? 0.25), 0.02, 0.9);
  const duckAmt = clamp(Number(opts.bgmDucking ?? 0.7), 0, 1);

  let hasDuckedBgm = false;
  if (bgmPath) {
    const plan = computeBackgroundMusicPlan(
      opts.outDur,
      opts.backgroundMusicTrack || "joyful-chess",
      46,
      113
    );
    if (plan && plan.segments.length > 0) {
      const bgmSegLabels: string[] = [];
      plan.segments.forEach((seg, idx) => {
        const idxIn = cursorInputIdx++;
        extraInputs.push(
          "-ss",
          seg.trackStartSec.toFixed(3),
          "-t",
          seg.durationSec.toFixed(3),
          "-i",
          bgmPath
        );
        const lbl = `[pbgm_seg${idx}]`;
        bgmSegLabels.push(lbl);
        const fadeIn = idx === 0 && seg.durationSec > 0.3 ? ",afade=t=in:st=0:d=0.25" : "";
        const fadeOut =
          idx === plan.segments.length - 1 && seg.durationSec > 0.4
            ? `,afade=t=out:st=${Math.max(0, seg.durationSec - 0.45).toFixed(3)}:d=0.45`
            : "";
        filterSteps.push(
          `[${idxIn}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,asetpts=PTS-STARTPTS,volume=${bgmVol.toFixed(3)}${fadeIn}${fadeOut}${lbl}`
        );
      });

      if (bgmSegLabels.length === 1) {
        filterSteps.push(`${bgmSegLabels[0]}anull[bgm_bed]`);
      } else {
        filterSteps.push(
          `${bgmSegLabels.join("")}concat=n=${bgmSegLabels.length}:v=0:a=1[bgm_bed]`
        );
      }

      if (duckAmt > 0.05 && opts.hasAudio && !opts.audioMuted) {
        hasDuckedBgm = true;
        const ratio = (2 + duckAmt * 14).toFixed(2);
        const thresh = (0.04 - duckAmt * 0.024).toFixed(4);
        filterSteps.push(`[voice_clean]asplit=2[voice_mix][voice_sc]`);
        filterSteps.push(
          `[bgm_bed][voice_sc]sidechaincompress=threshold=${thresh}:ratio=${ratio}:attack=45:release=340:makeup=1[bgm_ducked]`
        );
      } else {
        filterSteps.push(`[voice_clean]anull[voice_mix]`);
        filterSteps.push(`[bgm_bed]anull[bgm_ducked]`);
        hasDuckedBgm = true;
      }
    }
  }

  const mixInputs: string[] = [hasDuckedBgm ? "[voice_mix]" : "[voice_clean]"];
  if (hasDuckedBgm) mixInputs.push("[bgm_ducked]");
  mixInputs.push(...sfxLabels);

  if (mixInputs.length === 1) {
    filterSteps.push(`${mixInputs[0]}alimiter=limit=0.96[paout]`);
  } else {
    filterSteps.push(
      `${mixInputs.join("")}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.96[paout]`
    );
  }

  return {
    extraInputs,
    filterSteps,
    outputLabel: "[paout]",
  };
}

export async function generatePodcastShortMarketingMetadata(opts: {
  runTask: (o: RunTaskOptions) => Promise<TaskRunResult>;
  mode: AiExecutionMode;
  title: string;
  transcript: string;
  focusTopic?: string;
}): Promise<{
  title: string;
  hook: string;
  socialCaption: string;
  hashtags: string[];
  modelUsed?: string;
  providerUsed?: string;
}> {
  const prompt = `You are a viral short-form podcast strategist.
Given this short clip title and spoken dialogue, write:
1. A punchy high-CTR short title (4-8 words)
2. A bold 1-line on-screen opening hook (5-11 words, curiosity or contrarian angle)
3. An engaging social caption (1-2 sentences, TikTok/Reels/Shorts ready)
4. 4-5 concise hashtags (without spaces, e.g. #podcast #mindset)
${opts.focusTopic ? `Focus angle: ${opts.focusTopic}` : ""}

Current title: ${opts.title}
Transcript:
${opts.transcript.slice(0, 2400)}`;

  const res = await opts.runTask({
    task: "text_generation",
    mode: opts.mode,
    contents: prompt,
    cacheTtlMs: 30_000,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          hook: { type: Type.STRING },
          socialCaption: { type: Type.STRING },
          hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["title", "hook", "socialCaption", "hashtags"],
      },
    },
  });

  const parsed = JSON.parse(res.text) as {
    title?: string;
    hook?: string;
    socialCaption?: string;
    hashtags?: string[];
  };

  return {
    title: String(parsed.title || opts.title).trim().slice(0, 90),
    hook: String(parsed.hook || "").trim().slice(0, 110),
    socialCaption: String(parsed.socialCaption || "").trim().slice(0, 320),
    hashtags: Array.isArray(parsed.hashtags)
      ? parsed.hashtags
          .map((h) => String(h || "").trim())
          .filter(Boolean)
          .map((h) => (h.startsWith("#") ? h : `#${h.replace(/\s+/g, "")}`))
          .slice(0, 6)
      : [],
    modelUsed: res.modelUsed,
    providerUsed: res.providerUsed,
  };
}

export interface CinematicGlowHammerWindow {
  x: number;
  y: number;
  sizePx: number;
  fadeInStart: number;
  fadeInEnd: number;
  fadeOutStart: number;
  fadeOutEnd: number;
}

export function computeCinematicGlowHammerWindows(params: {
  captions: CaptionBeat[];
  outW: number;
  outH: number;
  safeStart: number;
  safeEnd: number;
  captionMode?: "phrase" | "single-word";
  captionMaxWords?: number;
  captionOffset?: number;
  captionPosition?: "top" | "middle" | "bottom";
  captionX?: number;
  captionY?: number;
  captionSize?: "sm" | "md" | "lg";
  cropMode?: "fill" | "fit" | "split";
  splitRatio?: number;
  cinematicGlowConfig?: CinematicGlowConfig;
  censorProfanity?: boolean;
}): CinematicGlowHammerWindow[] {
  const {
    captions,
    outW,
    outH,
    safeStart,
    safeEnd,
    captionMode = "phrase",
    captionMaxWords,
    captionOffset = 0,
    captionPosition = "bottom",
    captionX,
    captionY,
    captionSize = "md",
    cropMode,
    splitRatio,
    cinematicGlowConfig,
    censorProfanity = false,
  } = params;

  const clipDur = Math.max(0.1, safeEnd - safeStart);
  const splitYRatio = cropMode === "split" && typeof splitRatio === "number" ? clamp(splitRatio, 0.25, 0.75) : undefined;
  const customSplitY =
    typeof splitYRatio === "number" && captionPosition === "middle"
      ? Math.round(outH * splitYRatio)
      : null;
  const hasCustomCapX = typeof captionX === "number" && Number.isFinite(captionX);
  const hasCustomCapY = typeof captionY === "number" && Number.isFinite(captionY);
  const capCenterX = hasCustomCapX
    ? Math.round(outW * (clamp(captionX!, 5, 95) / 100))
    : Math.round(outW / 2);
  const defaultCapY =
    captionPosition === "top"
      ? 15
      : captionPosition === "middle"
      ? typeof splitYRatio === "number"
        ? Math.round(splitYRatio * 100)
        : 50
      : 85;
  const capOffset = Number(captionOffset) || 0;

  const effectiveCaptions = applyMaxWordsToCaptionBeats(captions, {
    captionMode,
    captionMaxWords:
      typeof captionMaxWords === "number" ? clampCaptionMaxWords(captionMaxWords) : undefined,
    splitSingleWordBeats: true,
  });

  const out: CinematicGlowHammerWindow[] = [];
  let beatCursor = 0;

  for (const rawBeat of effectiveCaptions) {
    const beat: CaptionBeat = censorProfanity
      ? {
          ...rawBeat,
          text: maskProfanityText(rawBeat.text),
          words: rawBeat.words?.map((w) => ({ ...w, word: maskProfanityText(w.word) })),
        }
      : rawBeat;

    const adjStart = beat.start + capOffset;
    const adjEnd = beat.end + capOffset;
    if (adjEnd <= safeStart || adjStart >= safeEnd) continue;
    const relS = Math.max(0, adjStart - safeStart);
    const relE = Math.min(clipDur, adjEnd - safeStart);
    if (relE - relS < 0.06) continue;

    const beatOrder = beatCursor++;
    const cgBeatCfg = resolveCinematicGlowBeatConfig(cinematicGlowConfig, beatOrder);
    if (!cgBeatCfg.lightningGraphicEnabled) continue;

    const { line1, line2 } = splitBeatIntoTwoLines(beat);
    if (!line1 && !line2) continue;

    const metrics = computeCinematicGlowMetrics({
      width: outW,
      height: outH,
      cfg: cgBeatCfg,
      captionSize,
      line1,
      line2,
    });

    const tl = getCinematicGlowTimeline({
      beatStart: adjStart,
      beatEnd: adjEnd,
      words: beat.words?.map((w) => ({
        ...w,
        start: w.start + capOffset,
        end: w.end + capOffset,
      })),
      l1Lines: metrics.l1Lines,
      l2Lines: metrics.l2Lines,
      cfg: cgBeatCfg,
    });

    const relStart = adjStart - safeStart;
    const sIn = relStart + tl.hammerStartSec;
    const eIn = relStart + tl.hammerEndSec;
    const sOut = relStart + tl.exitStart;
    const eOut = relStart + tl.exitEnd;
    if (eOut <= 0 || sIn >= clipDur) continue;

    const groupCenterY = hasCustomCapY
      ? Math.round(outH * (clamp(captionY!, 5, 95) / 100))
      : hasCustomCapX
      ? Math.round(outH * (defaultCapY / 100))
      : captionPosition === "top"
      ? Math.round(outH * 0.12 + metrics.totalHeight / 2)
      : captionPosition === "bottom"
      ? Math.round(outH - outH * 0.12 - metrics.totalHeight / 2)
      : customSplitY ?? Math.round(outH / 2);

    const rawSize = clamp(Math.round(metrics.hammerSizePx), 16, Math.round(Math.min(outW, outH) * 0.6));
    const sizePx = Math.max(2, Math.round(rawSize / 2) * 2);

    out.push({
      x: Math.round(capCenterX + metrics.hammerCenterOffsetX - sizePx / 2),
      y: Math.round(groupCenterY + metrics.hammerCenterOffsetY - sizePx / 2),
      sizePx,
      fadeInStart: sIn,
      fadeInEnd: Math.max(sIn + 0.04, eIn),
      fadeOutStart: Math.max(eIn + 0.02, sOut),
      fadeOutEnd: Math.max(sOut + 0.04, eOut),
    });
  }

  return out.slice(0, 32);
}

