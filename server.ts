import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { execFile, spawn, type ChildProcess } from "child_process";
import { promisify } from "util";
import multer from "multer";
import { ZipArchive } from "archiver";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";

import { createGunzip } from "zlib";
import { pipeline } from "stream/promises";
import { Readable } from "stream";
import { AsyncLocalStorage } from "async_hooks";
import {
  runTaskWithFallback,
  runTtsWithFallback,
  transcribeAudioWithWordTimestamps,
  getPublicModelCatalog,
  getDetailedAiUsageSnapshot,
  initAiRouterStore,
  setAiHuntPriorityProvider,
  setAiHuntTaskExecutionListener,
  resetAiCooldowns,
  probeModelsHealth,
  getProviderKeys,
  getModelSpec,
  isHybridLikeMode,
  MODEL_REGISTRY,
  AiAllModelsFailedError,
  classifyError,
  redactSecretsFromError,
  type AiAttemptRecord,
  type AiExecutionMode,
  type AiTaskType,
  type TaskCompatibilityRequirements,
  type WhisperWordTimestamp,
} from "./server/aiRouter.ts";
import {
  getOpenRouterCatalogSummary,
  refreshOpenRouterCatalog,
  testOpenRouterConnection,
} from "./server/openRouterCatalog.ts";
import { initAiHuntStore, getAiHuntStore } from "./server/aiHuntMemory.ts";
import { seedRegistryFromExistingRouter } from "./server/aiHuntRegistry.ts";
import { getPriorityOrderForRouter } from "./server/aiHuntEvolution.ts";
import { runAiHuntDiscovery } from "./server/aiHuntDiscovery.ts";
import { recommendModelForTask } from "./server/aiHuntOrchestrator.ts";
import { registerAiHuntRoutes } from "./server/aiHuntRoutes.ts";
import { registerHopeClipsRoutes } from "./server/hopeClipsRoutes.ts";
import { getOfflineCapabilityReport } from "./server/offlineEngine.ts";
import {
  coordinateHybridSelection,
  getHybridIntelligenceStatus,
  getHybridPriorityOrderFromAiHunt,
  initHybridCheckpointStore,
} from "./server/hybridCoordinator.ts";
import { initEffectRegistryStore } from "./server/effectRegistryStore.ts";
import { resolveHopeClipsDataRoot } from "./server/storageAdapter.ts";
import {
  type AuthUserRecord,
  GOOGLE_CALLBACK_PATH,
  GOOGLE_NONCE_COOKIE_NAME,
  GOOGLE_STATE_COOKIE_NAME,
  type GoogleAuthStore,
  buildGoogleAuthorizeUrl,
  checkAndRecordTokenReplay,
  completeGoogleAccountLinking,
  consumeGisNonce,
  consumeGoogleOAuthState,
  createGisNonce,
  createGoogleOAuthState,
  exchangeGoogleAuthorizationCode,
  getExpectedAppOrigin,
  getGoogleAuthConfig,
  getGoogleCallbackUrl,
  linkGoogleToSignedInUser,
  normalizeUserRecord,
  processVerifiedGoogleIdentity,
  renderGoogleOAuthCallbackHtml,
  sanitizeAvatarUrl,
  toPublicAuthUser,
  unlinkGoogleFromUser,
  verifyGoogleIdToken,
} from "./server/googleAuth.ts";
import {
  extractBearerToken,
  getSupabaseServerConfig,
  verifySupabaseBearerToken,
} from "./server/supabaseAuth.ts";
import { startAiHuntScheduler } from "./server/aiHuntScheduler.ts";
import {
  recordNonAiToolInSession,
  recordTaskExecutionInActiveSession,
  runWithAiHuntSession,
} from "./server/aiHuntSession.ts";
import type { AiHuntExecutionReport } from "./server/aiHuntTypes.ts";
import {
  EmergencySpendCapError,
  enforceAiCreditAndSpendGuard,
  getActiveUsageContext,
  getEmergencySpendSummary,
  initUsagePolicyStore,
  recordAiUsageOutcome,
  runWithUsageContext,
  type RequestAccessContext,
} from "./server/usagePolicy.ts";
import {
  type AcousticEnvelope,
  applyWhisperWordAnchors,
  buildAcousticEnvelopeFromRms,
  detectAndRemoveTimestampOffset,
  normalizeAlignedBeats,
  snapTimestampToSpeechWindow,
} from "./src/lib/acousticAlignment.ts";
import { registerPodcastRoutes } from "./server/podcastRoutes.ts";
import {
  buildCssRgbStageFilters,
  computeCinematicGlowHammerWindows,
} from "./server/mediaPipeline.ts";
import {
  buildContextAwareRelatableFallback,
  sanitizeRelatableOnScreenTexts,
} from "./src/lib/relatableOnScreenText.ts";
import {
  buildEffectLayersFfmpegFilters,
  sanitizeEffectLayers,
} from "./src/lib/effectLayers.ts";
import {
  resolveSignatureCoordsPct,
  sanitizeSignatureConfig,
} from "./src/lib/signatures.ts";
import {
  buildNormalizedSocialContent,
  cleanNaturalCopy,
  detectClipEnergyProfile,
  normalizeHashtags,
  validateAndRefineClipEdit,
} from "./src/lib/aiEditingQuality.ts";
import {
  computeNeonOutlineMetrics,
  getCinematicNeonWordTimeline,
  getNeonOutlineTimeline,
  hexToAssBgr,
  resolveNeonOutlineConfig,
  splitBeatIntoTwoLines,
} from "./src/lib/neonOutline.ts";
import {
  buildCinematicGlowWordKey,
  computeCinematicGlowMetrics,
  getAssFontEmScale,
  getCinematicGlowTimeline,
  resolveCinematicGlowBeatConfig,
  resolveCinematicGlowConfig,
} from "./src/lib/cinematicGlow.ts";
import {
  DEFAULT_GAMING_HOOK_BANNER,
  computeGamingHookBannerMetrics,
  formatHookLinesFromText,
  getGamingHookBannerWindow,
  resolveGamingHookBannerConfig,
} from "./src/lib/gamingHookBanner.ts";
import { AI_EDIT_STYLES } from "./src/lib/autoEditTimeline.ts";
import { computeFillZoomOutFrame } from "./src/lib/videoFraming.ts";
import { computeOverlayMetrics, resolveWatermarkAnchorPct } from "./src/lib/overlayMetrics.ts";
import { snapClipToCompleteBoundaries } from "./src/lib/podcastStudio.ts";
import {
  MUSIC_DROP_PEAK_MULTIPLIER,
  MUSIC_DROP_RAMP_SEC,
  MUSIC_PRE_HIT_MULTIPLIER,
  computeBackgroundMusicPlan,
  getEndingFreezeDurationSec,
  getPhonkDropVolumeMultiplier,
} from "./src/lib/backgroundMusic.ts";
import { findProfanityAudioRanges, maskProfanityText } from "./src/lib/profanity.ts";
import {
  computeSkullMetrics,
  getSkullEndingTiming,
  hexToRgbTuple,
  resolveSkullConfig,
} from "./src/lib/skullEnding.ts";
import { resolveEndingSticker } from "./src/lib/endingEmojis.ts";
import {
  applyMaxWordsToCaptionBeats,
  buildLocalTitleAndCaptionOptions,
  clampCaptionMaxWords,
  pickFullOnScreenText,
} from "./src/lib/captionPhrase.ts";
import {
  mergeImportedPresets,
  parseImportedPresets,
} from "./src/lib/presets.ts";
import {
  resolveColorCorrectionMath,
  VALID_COLOR_GRADE_IDS,
} from "./src/lib/colorCorrection.ts";
import { buildVideoLayerFfmpegFilters } from "./src/lib/videoTransform.ts";
import {
  findReusableUploadedProject,
  formatContentSignature,
  getSignatureSliceRanges,
} from "./src/lib/videoReuse.ts";
import {
  analyzeClipOpeningHook,
  applyHookAnalysisToClip,
  discoverStrongestHookClipsInVideo,
  scanExistingClipsForHooks,
  type HookDetectorDeps,
} from "./server/hookDetector.ts";
import {
  CAMPAIGN_DEFAULT_GROUP_FOR_ASPECT,
  collectClipTextSources,
  computeCampaignCheckInputHash,
  sanitizeCampaignProfile,
  syncProfileFromExtractedRules,
} from "./src/lib/campaignRules.ts";
import {
  computeSplitLayoutGeometry,
  interpolateFacecamKeyframe,
  regionFromNormalizedBox,
  sanitizeHexColor,
  sanitizeSplitDirection,
} from "./src/lib/facecamSplit.ts";
import type {
  CampaignAiCheckResult,
  CampaignExtractedRule,
  CampaignPlatform,
  CampaignProfile,
  CampaignRuleAspectKey,
  CampaignRuleConfidence,
  CampaignRuleGroup,
  CampaignRuleStatus,
  ClipPresetSettings,
  EffectLayer,
  SavedSignatureAsset,
  SignatureConfig,
  SplitDirection,
  SplitFacecamCandidate,
  SplitFacecamKeyframe,
} from "./src/types.ts";
import {
  buildHookAnalysisSummary,
  HOOK_PRIORITY_THRESHOLD,
  rankClipsByHookPriority,
} from "./src/lib/hookRanking.ts";
import {
  computeAssCaptionBoxStyle,
  normalizeUnitMixRatio,
} from "./src/utils/format.ts";
import type {
  AiEditDecision,
  AiEditStyle,
  AiRewritePlatform,
  AiRewriteTone,
  AiVideoUnderstanding,
  AutoEditEventType,
  AutoEditTransitionType,
  CinematicGlowConfig,
  ColorGrade,
  CustomSkullAsset,
  GamingHookBannerConfig,
  HookAnalysis,
  HookType,
  NeonOutlineConfig,
  SkullConfig,
  SkullFramingMode,
  SkullVariant,
  VideoMode,
} from "./src/types.ts";

const execFileAsync = promisify(execFile);

let FFMPEG_BIN = "ffmpeg";
const FFPROBE_BIN = "ffprobe";
const RUNTIME_BIN_DIR = "/tmp/klipcut/bin";
const RUNTIME_FONTS_DIR = "/tmp/klipcut/fonts";
const RUNTIME_FONTS_CONF = "/tmp/klipcut/fonts.conf";
let RESOLVED_FONTS_DIR: string | null = null;
let RESOLVED_FONTCONFIG_FILE: string | null = null;
let RESOLVED_FONTCONFIG_PATH: string | null = null;

function collectFontFilesRecursive(dirPath: string, depth = 0): string[] {
  if (depth > 4 || !fs.existsSync(dirPath)) return [];
  const results: string[] = [];
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        results.push(...collectFontFilesRecursive(fullPath, depth + 1));
      } else if (/\.(ttf|otf|ttc)$/i.test(entry.name)) {
        results.push(fullPath);
      }
    }
  } catch {
    // ignore unreadable directories
  }
  return results;
}

function ensureFfmpegFonts(): void {
  try {
    fs.mkdirSync(RUNTIME_FONTS_DIR, { recursive: true });
    const moduleDir =
      typeof import.meta.dirname === "string" ? import.meta.dirname : process.cwd();
    const candidateRoots = [
      path.resolve(process.cwd(), "public/fonts"),
      path.resolve(process.cwd(), "dist/fonts"),
      path.resolve(process.cwd(), "fonts"),
      path.resolve(moduleDir, "public/fonts"),
      path.resolve(moduleDir, "dist/fonts"),
      path.resolve(moduleDir, "fonts"),
      "/usr/share/fonts",
      "/usr/local/share/fonts",
      "/system/fonts",
    ];
    const searchRoots = Array.from(new Set(candidateRoots));
    const seenNames = new Set<string>();
    let linkedCount = 0;

    for (const root of searchRoots) {
      const files = collectFontFilesRecursive(root);
      for (const srcPath of files) {
        const base = path.basename(srcPath);
        if (seenNames.has(base)) continue;
        seenNames.add(base);
        const destPath = path.join(RUNTIME_FONTS_DIR, base);
        if (!fs.existsSync(destPath)) {
          try {
            fs.copyFileSync(srcPath, destPath);
          } catch {
            try {
              fs.symlinkSync(srcPath, destPath);
            } catch {
              continue;
            }
          }
        }
        linkedCount++;
      }
    }

    if (linkedCount > 0) {
      RESOLVED_FONTS_DIR = RUNTIME_FONTS_DIR;
    }

    const dirLines = [
      `  <dir>${RUNTIME_FONTS_DIR}</dir>`,
      ...(fs.existsSync("/usr/share/fonts") ? ['  <dir>/usr/share/fonts</dir>'] : []),
      ...(fs.existsSync("/usr/local/share/fonts") ? ['  <dir>/usr/local/share/fonts</dir>'] : []),
      ...(fs.existsSync("/etc/fonts/conf.d")
        ? ['  <include ignore_missing="yes">/etc/fonts/conf.d</include>']
        : []),
    ];
    const confXml = [
      '<?xml version="1.0"?>',
      "<fontconfig>",
      ...dirLines,
      '  <cachedir>/tmp/klipcut/fontcache</cachedir>',
      "</fontconfig>",
      "",
    ].join("\n");
    fs.mkdirSync("/tmp/klipcut/fontcache", { recursive: true });
    fs.writeFileSync(RUNTIME_FONTS_CONF, confXml, "utf-8");
    RESOLVED_FONTCONFIG_FILE = RUNTIME_FONTS_CONF;
    RESOLVED_FONTCONFIG_PATH = "/tmp/klipcut";
  } catch (err) {
    console.warn("Font discovery warning:", err instanceof Error ? err.message : err);
  }
}

class ExportCancelledError extends Error {
  readonly cancelled = true;
  constructor(message = "Export stopped.") {
    super(message);
    this.name = "ExportCancelledError";
  }
}

function isExportCancelledError(err: unknown): boolean {
  return (
    err instanceof ExportCancelledError ||
    (typeof err === "object" && err !== null && (err as { cancelled?: boolean }).cancelled === true)
  );
}

async function runFfmpeg(
  args: string[],
  opts?: {
    durationSec?: number;
    onProgress?: (pct: number) => void;
    isCancelled?: () => boolean;
    onSpawn?: (child: ChildProcess) => void;
  }
) {
  await ensureFfmpegReady();
  if (opts?.isCancelled?.()) {
    throw new ExportCancelledError();
  }
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (RESOLVED_FONTCONFIG_FILE) {
    env.FONTCONFIG_FILE = RESOLVED_FONTCONFIG_FILE;
  }
  if (RESOLVED_FONTCONFIG_PATH) {
    env.FONTCONFIG_PATH = RESOLVED_FONTCONFIG_PATH;
  }

  return new Promise<{ stderr: string }>((resolve, reject) => {
    const child = spawn(FFMPEG_BIN, ["-nostdin", ...args], {
      stdio: ["ignore", "ignore", "pipe"],
      env,
    });
    opts?.onSpawn?.(child);
    let stderrTail = "";
    let lastPct = -1;
    const durationSec =
      typeof opts?.durationSec === "number" && Number.isFinite(opts.durationSec) && opts.durationSec > 0
        ? opts.durationSec
        : 0;

    let stallTimer: NodeJS.Timeout | null = null;
    let settled = false;
    let stalled = false;
    const clearStallTimer = () => {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
    };
    const armStallTimer = () => {
      clearStallTimer();
      stallTimer = setTimeout(() => {
        if (settled || opts?.isCancelled?.()) return;
        stalled = true;
        try {
          child.kill("SIGTERM");
        } catch {
          // ignore
        }
        const killFallback = setTimeout(() => {
          try {
            if (child.exitCode === null) child.kill("SIGKILL");
          } catch {
            // ignore
          }
        }, 3000);
        killFallback.unref?.();
      }, 120_000);
      stallTimer.unref?.();
    };
    armStallTimer();

    child.stderr.on("data", (chunk: Buffer) => {
      armStallTimer();
      const text = chunk.toString();
      stderrTail = (stderrTail + text).slice(-6000);
      if (opts?.isCancelled?.()) return;
      if (durationSec > 0 && opts?.onProgress) {
        const matches = Array.from(text.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g));
        const last = matches[matches.length - 1];
        if (last) {
          const curSec = Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
          const pct = clamp(Math.round((curSec / durationSec) * 100), 1, 99);
          if (pct > lastPct) {
            lastPct = pct;
            opts.onProgress(pct);
          }
        }
      }
    });

    child.on("error", (err) => {
      settled = true;
      clearStallTimer();
      if (opts?.isCancelled?.()) {
        reject(new ExportCancelledError());
      } else {
        reject(err);
      }
    });
    child.on("close", (code, signal) => {
      settled = true;
      clearStallTimer();
      if (opts?.isCancelled?.()) {
        reject(new ExportCancelledError());
      } else if (stalled) {
        reject(new Error("FFmpeg render stalled with no progress for 2 minutes."));
      } else if (code === 0) {
        resolve({ stderr: stderrTail });
      } else {
        const tailMsg = stderrTail.trim().split(/\r?\n/).slice(-8).join(" | ").slice(-500);
        reject(
          new Error(
            `FFmpeg render failed (${code ?? signal ?? "unknown"})${tailMsg ? `: ${tailMsg}` : "."}`
          )
        );
      }
    });
  });
}

let ffmpegInitPromise: Promise<void> | null = null;
function ensureFfmpegReady(): Promise<void> {
  if (!ffmpegInitPromise) {
    ffmpegInitPromise = ensureFfmpegBinary();
  }
  return ffmpegInitPromise;
}

async function canRunBinary(bin: string, args: string[] = ["-version"]): Promise<boolean> {
  try {
    await execFileAsync(bin, args, { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

async function ensureFfmpegBinary(): Promise<void> {
  ensureFfmpegFonts();
  if (await canRunBinary("ffmpeg")) {
    FFMPEG_BIN = "ffmpeg";
    return;
  }
  const cachedPath = path.join(RUNTIME_BIN_DIR, "ffmpeg");
  if (fs.existsSync(cachedPath)) {
    try {
      fs.chmodSync(cachedPath, 0o755);
    } catch {
      // ignore
    }
    if (await canRunBinary(cachedPath)) {
      FFMPEG_BIN = cachedPath;
      return;
    }
  }
  const platform = process.platform;
  const arch = process.arch;
  const url = `https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-${platform}-${arch}.gz`;
  try {
    fs.mkdirSync(RUNTIME_BIN_DIR, { recursive: true });
    const res = await fetch(url);
    if (!res.ok || !res.body) {
      throw new Error(`HTTP ${res.status}`);
    }
    const tmpPath = `${cachedPath}.tmp_${crypto.randomBytes(4).toString("hex")}`;
    await pipeline(
      Readable.fromWeb(res.body as unknown as import("stream/web").ReadableStream),
      createGunzip(),
      fs.createWriteStream(tmpPath)
    );
    fs.chmodSync(tmpPath, 0o755);
    fs.renameSync(tmpPath, cachedPath);
    FFMPEG_BIN = cachedPath;
  } catch (err) {
    console.warn("Could not download static ffmpeg fallback:", err instanceof Error ? err.message : err);
  }
}

const PORT = Number(process.env.PORT) || 3000;
const RESOLVED_STORAGE = resolveHopeClipsDataRoot();
const WORK_ROOT = RESOLVED_STORAGE.dataRoot;
if (RESOLVED_STORAGE.migratedFromLegacy) {
  console.log(`[Hope Clips Storage] Non-destructively migrated legacy data from ${RESOLVED_STORAGE.legacySourcePath} to ${WORK_ROOT}`);
}
if (RESOLVED_STORAGE.warning) {
  console.warn(`[Hope Clips Storage] ${RESOLVED_STORAGE.warning}`);
}
const UPLOAD_DIR = path.join(WORK_ROOT, "uploads");
const WORK_DIR = path.join(WORK_ROOT, "work");
const EXPORT_DIR = path.join(WORK_ROOT, "exports");
const PROJECTS_DB_PATH = path.join(WORK_ROOT, "projects.json");
const EXPORTS_DB_PATH = path.join(WORK_ROOT, "exports.json");
const PRESETS_DB_PATH = path.join(WORK_ROOT, "presets.json");
const CAMPAIGNS_DB_PATH = path.join(WORK_ROOT, "campaigns.json");
const USERS_DB_PATH = path.join(WORK_ROOT, "users.json");
const USER_DATA_DB_PATH = path.join(WORK_ROOT, "user_data.json");
const AI_SETTINGS_DB_PATH = path.join(WORK_ROOT, "ai_settings.json");
const SESSION_COOKIE_NAME = "klipcut_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

for (const dir of [WORK_ROOT, UPLOAD_DIR, WORK_DIR, EXPORT_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}
initAiRouterStore(WORK_ROOT);
initUsagePolicyStore(WORK_ROOT);
initAiHuntStore(WORK_ROOT);
initHybridCheckpointStore(WORK_ROOT);
initEffectRegistryStore(WORK_ROOT);
seedRegistryFromExistingRouter();
setAiHuntPriorityProvider((task, mode) => getHybridPriorityOrderFromAiHunt(task, mode));
setAiHuntTaskExecutionListener((outcome) => recordTaskExecutionInActiveSession(outcome));
startAiHuntScheduler();

function resolveSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  const secretFile = path.join(WORK_ROOT, ".session_secret");
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, "utf-8").trim();
      if (existing.length >= 32) return existing;
    }
    const fresh = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(secretFile, fresh, { mode: 0o600 });
    return fresh;
  } catch {
    return crypto.randomBytes(32).toString("hex");
  }
}

const SESSION_SECRET = resolveSessionSecret();

async function computeServerFileSignature(filePath: string): Promise<string> {
  try {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile() || stat.size <= 0) return "";
    const ranges = getSignatureSliceRanges(stat.size);
    const hash = crypto.createHash("sha256");
    hash.update(`sigv1:${stat.size}:`);
    const fh = await fs.promises.open(filePath, "r");
    try {
      for (const range of ranges) {
        const buf = Buffer.alloc(range.length);
        const { bytesRead } = await fh.read(buf, 0, range.length, range.offset);
        if (bytesRead > 0) {
          hash.update(buf.subarray(0, bytesRead));
        }
      }
    } finally {
      await fh.close().catch(() => undefined);
    }
    return formatContentSignature(stat.size, hash.digest("hex"));
  } catch {
    return "";
  }
}

interface CaptionWord {
  word: string;
  start: number;
  end: number;
}

interface CaptionBeat {
  id: string;
  start: number;
  end: number;
  text: string;
  line1?: string;
  line2?: string;
  emphasisWord?: string;
  words?: CaptionWord[];
}

interface ScoreBreakdown {
  hook: number;
  flow: number;
  value: number;
  trend: number;
}

interface OnScreenTextItem {
  id: string;
  text: string;
  start: number;
  end: number;
}

interface SplitRegionConfig {
  x: number;
  y: number;
  zoom: number;
}

interface WatermarkConfig {
  enabled: boolean;
  type: "text" | "image";
  text?: string;
  imageDataUrl?: string;
  position: "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center" | "custom";
  x?: number;
  y?: number;
  opacity: number;
  scale: number;
}

interface ClipCandidate {
  id: string;
  title: string;
  hook: string;
  viralityScore: number;
  scoreBreakdown: ScoreBreakdown;
  hookScore?: number;
  hookType?: HookType;
  hookTimestampStart?: number;
  hookTimestampEnd?: number;
  hookAnalysis?: HookAnalysis;
  category: string;
  startTime: number;
  endTime: number;
  reason: string;
  focusX: number;
  focusY?: number;
  videoZoom?: number;
  aspectRatio: "9:16" | "1:1" | "16:9";
  cropMode: "fill" | "fit" | "split";
  splitSource?: "self" | "project";
  splitSecondaryProjectId?: string;
  splitDirection?: SplitDirection;
  splitRatio?: number;
  splitSpacing?: number;
  splitDivider?: boolean;
  splitTopCrop?: SplitRegionConfig;
  splitBottomCrop?: SplitRegionConfig;
  facecamSize?: number;
  facecamCircleX?: number;
  facecamCircleY?: number;
  facecamCircleSize?: number;
  mainScreenSize?: number;
  mainScreenFit?: "cover" | "contain";
  mainScreenY?: number;
  facecamBorderWidth?: number;
  facecamBorderColor?: string;
  facecamCornerRadius?: number;
  facecamManualOverride?: boolean;
  facecamAutoDetected?: boolean;
  facecamDetectionStatus?: "idle" | "detected" | "uncertain" | "failed" | "manual";
  facecamDetectionWarning?: string;
  facecamDetectionConfidence?: "high" | "medium" | "low";
  facecamCandidates?: SplitFacecamCandidate[];
  facecamKeyframes?: SplitFacecamKeyframe[];
  colorGrade?: ColorGrade;
  sharpness?: number;
  sharpnessEdge?: number;
  ccBrightness?: number;
  ccContrast?: number;
  ccSaturation?: number;
  beatPulse?: boolean;
  impactShake?: boolean;
  impactFlash?: boolean;
  impactFlashMode?: "auto" | "yellow-green" | "red-blue" | "yellow" | "green" | "red" | "blue" | "white" | "police";
  endingEffect?: "none" | "busted" | "wasted" | "tbc" | "skull";
  endingEmoji?: string;
  skullFraming?: SkullFramingMode;
  skullConfig?: SkullConfig;
  censorProfanity?: boolean;
  pinnedTag?: string;
  watermark?: WatermarkConfig;
  captionStyle:
    | "hormozi"
    | "speed-viral"
    | "reaction-pop"
    | "clean"
    | "neon"
    | "serif"
    | "ae-crimson-halo"
    | "ae-white-halo"
    | "ae-ember-red"
    | "ae-glow"
    | "ae-amber"
    | "ae-cyan"
    | "ae-violet"
    | "ae-emerald"
    | "ae-crimson"
    | "none";
  captionAnimation?:
    | "word-pop"
    | "pop"
    | "word-pill"
    | "zoom-slam"
    | "blur-slam"
    | "bounce"
    | "karaoke"
    | "focus-blur"
    | "glow-sweep"
    | "glow"
    | "flip-in"
    | "slide-up"
    | "typewriter"
    | "ae-ember-type"
    | "ae-crimson-split"
    | "ae-word-blur"
    | "ae-glow-drift"
    | "ae-glow-fade"
    | "ae-grow"
    | "ae-bloom-grow"
    | "fade-in"
    | "ae-tracking"
    | "ae-char-wave"
    | "ae-skew-wipe"
    | "ae-glitch"
    | "ae-swirl-in"
    | "ae-wipe-reveal"
    | "ae-word-snap"
    | "ae-cinematic-fade"
    | "ae-drip-glow"
    | "neon-outline"
    | "cinematic-neon"
    | "cinematic-glow"
    | "none";
  captionMode?: "phrase" | "single-word";
  captionOffset?: number;
  captionPosition: "bottom" | "middle" | "top";
  captionX?: number;
  captionY?: number;
  captionSize: "sm" | "md" | "lg";
  neonOutlineConfig?: NeonOutlineConfig;
  cinematicGlowConfig?: CinematicGlowConfig;
  subtitleLanguage?: "auto" | "en" | "hinglish" | "hi" | "es" | "fr" | "de";
  onScreenTextEnabled?: boolean;
  onScreenTextStyle?:
    | "white-box"
    | "banner"
    | "bold-white"
    | "lime-box"
    | "minimal"
    | "ae-crimson-halo"
    | "ae-white-halo"
    | "ae-ember-red"
    | "ae-glow"
    | "ae-amber"
    | "ae-cyan"
    | "ae-violet"
    | "ae-emerald"
    | "ae-crimson";
  onScreenTextAnimation?:
    | "pop"
    | "slide-up"
    | "zoom-slam"
    | "glow"
    | "typewriter"
    | "ae-ember-type"
    | "ae-crimson-split"
    | "ae-word-blur"
    | "ae-glow-drift"
    | "ae-glow-fade"
    | "ae-grow"
    | "ae-bloom-grow"
    | "fade-in"
    | "ae-tracking"
    | "ae-char-wave"
    | "ae-skew-wipe"
    | "ae-glitch"
    | "ae-swirl-in"
    | "ae-wipe-reveal"
    | "ae-word-snap"
    | "ae-cinematic-fade"
    | "ae-drip-glow"
    | "none";
  onScreenTextPosition?: "top" | "upper-middle" | "lower-middle";
  onScreenTextX?: number;
  onScreenTextY?: number;
  onScreenTextSize?: number;
  onScreenTextBoxWidth?: number;
  onScreenTextBoxHeight?: number;
  onScreenTexts?: OnScreenTextItem[];
  gamingHookBanner?: GamingHookBannerConfig;
  sfxEnabled?: boolean;
  sfxVolume?: number;
  sfxCues?: SfxCue[];
  backgroundMusicEnabled?: boolean;
  backgroundMusicTrack?: "none" | "joyful-chess";
  backgroundMusicVolume?: number;
  backgroundMusicStartBoundSec?: number;
  backgroundMusicEndSec?: number;
  captions: CaptionBeat[];
  socialCaption?: string;
  aiEditStyle?: AiEditStyle;
  aiEditDecisions?: AiEditDecision[];
  aiVideoUnderstanding?: AiVideoUnderstanding;
  quickEditPresetId?: string;
  targetPlatform?: CampaignPlatform;
  campaignAiCheck?: CampaignAiCheckResult;
  campaignManualRuleMarks?: Record<string, CampaignRuleStatus>;
  thumbnailUrl?: string;
  isCustom?: boolean;
  qualityReport?: {
    score: number;
    passed: boolean;
    issues: string[];
    refinementsApplied: string[];
    validatedAt: string;
  };
  socialContent?: {
    videoTitle: string;
    videoDescription: string;
    socialCaption: string;
    hashtags: string[];
    platform: "youtube" | "instagram" | "tiktok";
    strongestMoment?: string;
    emotionalContext?: string;
    generatedAt: string;
    modelUsed?: string;
  };
}

type SfxId =
  | "shocked"
  | "bruh"
  | "faaah"
  | "metal-gear-alert"
  | "rizz"
  | "camera-flash"
  | "lego-die"
  | "spongebob-fail"
  | "bone-crack"
  | "dry-fart"
  | "anime-ahh"
  | "ding"
  | "boom"
  | "core"
  | "heavenly-choir"
  | "oh-my-gah"
  | "ack-scream"
  | "sicko-mode"
  | "suspense-riser"
  | "awkward-moment"
  | "huh-cat"
  | "cat-laugh"
  | "spiderman-meme"
  | "romance-swell"
  | "explosion"
  | "apple-pay"
  | "ding-bright"
  | "gunshot"
  | "undertaker-bell"
  | "anime-wow"
  | "duck-squeak"
  | "wrong-buzzer"
  | "get-out"
  | "screaming-chicken"
  | "dexter-suspense"
  | "among-us-reveal";

type SfxIntensity = "subtle" | "balanced" | "hype";

interface SfxCue {
  id: string;
  sfxId: SfxId;
  time: number;
  volume?: number;
  reason?: string;
  flashColor?: "none" | "yellow-green" | "red-blue" | "yellow" | "green" | "red" | "blue" | "white" | "police";
}

const SFX_CATALOG_SERVER: Array<{
  id: SfxId;
  label: string;
  file: string;
  vibe: string;
}> = [
  { id: "ding", label: "Ding (Green Flash)", file: "public/assets/aistudio/ding-sound-effect.mp3", vibe: "Correct answer, win, clean W, green flash trigger" },
  { id: "boom", label: "Boom (Red Flash)", file: "public/assets/aistudio/boom-sound-effect.mp3", vibe: "Heavy sub-bass drop, L moment, red flash impact" },
  { id: "bone-crack", label: "Crack (Red Flash)", file: "public/assets/aistudio/bone-crack__1__9b3ba8bb.mp3", vibe: "Hard hit, oof impact, bone crack red flash" },
  { id: "core", label: "Core (Red Flash)", file: "public/assets/aistudio/core-sound-effect.mp3", vibe: "Deep core impact hit, dark glitch drop, red flash" },
  { id: "shocked", label: "Shocked Boom", file: "public/assets/aistudio/shocked-sound-effect_65dee4c5.mp3", vibe: "Plot twist, dramatic claim, sudden shock" },
  { id: "metal-gear-alert", label: "Alert (!)", file: "public/assets/aistudio/metal-gear-alert-sound-effect_XKoHReZ_a9b37689.mp3", vibe: "Wait-what moment, spotted danger, surprise reveal" },
  { id: "bruh", label: "Bruh", file: "public/assets/aistudio/bruh-sound-effect_WstdzdM_6a04c344.mp3", vibe: "Deadpan fail, silly mistake, awkward reaction" },
  { id: "faaah", label: "Faaah Scream", file: "public/assets/aistudio/faaah__1__c8b03ff0.mp3", vibe: "Rage scream, panic, chaotic fail" },
  { id: "rizz", label: "Rizz", file: "public/assets/aistudio/rizz-sound-effect__1__dbbde7a7.mp3", vibe: "Smooth comeback, confident flex, clutch play" },
  { id: "camera-flash", label: "Camera Flash", file: "public/assets/aistudio/camera-flash-sound-effect_58f18e86.mp3", vibe: "Freeze-frame, caught in 4K, busted snapshot" },
  { id: "lego-die", label: "Lego Break", file: "public/assets/aistudio/lego-die_52863c02.mp3", vibe: "Knocked out, instant defeat, comedic crash" },
  { id: "spongebob-fail", label: "Fail Trombone", file: "public/assets/aistudio/spongebob-fail__1__7a21ade9.mp3", vibe: "Wasted / sad womp-womp, anticlimactic loss" },
  { id: "dry-fart", label: "Dry Fart", file: "public/assets/aistudio/dry-fart__1__11c2bbd0.mp3", vibe: "Comedic punchline, awkward silence breaker" },
  { id: "anime-ahh", label: "Anime Ahh", file: "public/assets/aistudio/anime-ahh_059c7e7e.mp3", vibe: "Exaggerated meme reaction, goofy surprise" },
  { id: "apple-pay", label: "Apple Pay Chime", file: "public/assets/aistudio/applepay_44425ec6.mp3", vibe: "Clean transaction ding, money win, paid/verified moment" },
  { id: "ding-bright", label: "Ding Bell (Bright)", file: "public/assets/aistudio/ding-sound-effect_2_bf9c08a6.mp3", vibe: "Lightbulb idea moment, clean point scored, crisp confirmation" },
  { id: "explosion", label: "Explosion", file: "public/assets/aistudio/capcut-explosion-sound_59cf38ab.mp3", vibe: "Massive comedic boom, mind-blown moment, chaotic wipeout" },
  { id: "gunshot", label: "Gunshot Impact", file: "public/assets/aistudio/gunshot-meme_e8274159.mp3", vibe: "Savage roast hit, instant knockout punchline, sharp shot" },
  { id: "wrong-buzzer", label: "Wrong Buzzer", file: "public/assets/aistudio/wrong-answer-sound-effect_d8655fbe.mp3", vibe: "Incorrect take, game show buzzer fail, debunked claim" },
  { id: "sicko-mode", label: "Sicko Mode", file: "public/assets/aistudio/the-beginning-of-sicko-mode-sound-effect-for-memes_xAcUeuI_6315e210.mp3", vibe: "Menacing dark synth drop, cold entrance, plot twist aura" },
  { id: "undertaker-bell", label: "Undertaker Bell", file: "public/assets/aistudio/undertakers-bell_2UwFCIe_1c45d5f1.mp3", vibe: "Deadly ominous warning, someone is cooked, boss entrance" },
  { id: "among-us-reveal", label: "Among Us Reveal", file: "public/assets/aistudio/among-us-role-reveal-sound_2a1a36e0.mp3", vibe: "Sus betrayal reveal, plot twist accusation, dramatic sting" },
  { id: "suspense-riser", label: "Suspense Riser", file: "public/assets/aistudio/cinemaitc-suspense-riser_99e11064.mp3", vibe: "Tension buildup, dramatic countdown, high-stakes reveal" },
  { id: "dexter-suspense", label: "Dexter Realization", file: "public/assets/aistudio/dexter-meme_4a716f2a.mp3", vibe: "Creepy plot-twist realization, suspicious glare, dark secret" },
  { id: "get-out", label: "GET OUT!", file: "public/assets/aistudio/tuco-get-out_6142bc0b.mp3", vibe: "Instant kick-out, atrocious take, abrupt comedic interruption" },
  { id: "huh-cat", label: "Huh? (Cat)", file: "public/assets/aistudio/huh-cat-meme_f260f5ec.mp3", vibe: "Confused what-did-you-say moment, baffled reaction, skeptical pause" },
  { id: "cat-laugh", label: "Cat Laugh", file: "public/assets/aistudio/cat-laugh-meme-1_ddb7d4b5.mp3", vibe: "Mocking laugh, mischievous troll, funny fail reaction" },
  { id: "anime-wow", label: "Anime Wow", file: "public/assets/aistudio/anime-wow-sound-effect_5118c619.mp3", vibe: "Amazed reaction, sparkly impressiveness, mind-blown praise" },
  { id: "oh-my-gah", label: "Oh My Gah!", file: "public/assets/aistudio/oh-my-gah-osaka-no-background-music_12fd58af.mp3", vibe: "Comedic anime shock, adorable surprise, sudden plot twist" },
  { id: "screaming-chicken", label: "Screaming Chicken", file: "public/assets/aistudio/chicken-on-tree-screaming_419e073e.mp3", vibe: "Unhinged panic scream, chaotic yelling, pure distress meme" },
  { id: "ack-scream", label: "Ack Scream", file: "public/assets/aistudio/ack_6247b97b.mp3", vibe: "Sharp startled yelp, sudden pain or shock reaction" },
  { id: "duck-squeak", label: "Duck Squeak", file: "public/assets/aistudio/duck-toy-sound_bcbc2386.mp3", vibe: "Silly bonk, playful censored bleep, lighthearted fail" },
  { id: "awkward-moment", label: "Awkward Moment", file: "public/assets/aistudio/awkward-moment_f91ef5f8.mp3", vibe: "Dead silence after bad joke, cringe pause, uncomfortable beat" },
  { id: "heavenly-choir", label: "Heavenly Choir", file: "public/assets/aistudio/heavenly-music-meme-mp3_31dd5075.mp3", vibe: "Angelic choir reveal, divine save, glorious clutch, wholesome glow" },
  { id: "spiderman-meme", label: "Spiderman Sax", file: "public/assets/aistudio/spiderman-meme-song_a029a61b.mp3", vibe: "Smooth chill meme groove, caught red-handed, funny confrontation" },
  { id: "romance-swell", label: "Romance Swell", file: "public/assets/aistudio/romanceeeeeeeeeeeeee_9c73d5f1.mp3", vibe: "Dramatic love/friendship moment, wholesome slow-mo, ironic romance" },
];

const SFX_PATH_BY_ID = new Map<string, string>(
  SFX_CATALOG_SERVER.map((s) => [s.id, path.resolve(process.cwd(), s.file)])
);

interface TranscriptLine {
  id: string;
  start: number;
  end: number;
  text: string;
}

interface ProjectInternal {
  id: string;
  userId?: string;
  videoMode?: VideoMode;
  autoEditStyle?: AiEditStyle;
  originalName: string;
  filePath: string;
  mimeType: string;
  sizeBytes: number;
  contentSignature?: string;
  sharedSourceProjectId?: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasVideo?: boolean;
  hasAudio: boolean;
  createdAt: string;
  sourceUrl: string;
  thumbnailCount: number;
  summary?: string;
  analyzedAt?: string;
  analysisSettings?: {
    videoMode?: VideoMode;
    autoEditStyle?: AiEditStyle;
    skullFraming?: SkullFramingMode;
    skullVariant?: SkullVariant;
    censorProfanity?: boolean;
    targetDuration: "auto" | "7-17s" | "short" | "medium" | "long";
    minDuration?: number;
    maxDuration?: number;
    minClips?: number;
    maxClips: number;
    aspectRatio: "9:16" | "1:1" | "16:9";
    focusTopic: string;
    aiMode?: AiExecutionMode;
    aiModel?: string;
    autoApplyAiEdits?: boolean;
    autoSfx?: boolean;
    presetId?: string;
    presetName?: string;
    presetConfig?: Partial<ClipPresetSettings>;
  };
  clips: ClipCandidate[];
  transcript: TranscriptLine[];
  campaignProfileId?: string | null;
}

interface ExportRecord {
  id: string;
  userId?: string;
  projectId: string;
  projectTitle: string;
  clipId: string;
  clipTitle: string;
  filename: string;
  downloadUrl: string;
  previewUrl: string;
  aspectRatio: "9:16" | "1:1" | "16:9";
  cropMode: "fill" | "fit" | "split";
  captionStyle:
    | "hormozi"
    | "speed-viral"
    | "reaction-pop"
    | "clean"
    | "neon"
    | "serif"
    | "ae-crimson-halo"
    | "ae-white-halo"
    | "ae-ember-red"
    | "ae-glow"
    | "ae-amber"
    | "ae-cyan"
    | "ae-violet"
    | "ae-emerald"
    | "ae-crimson"
    | "none";
  quality: "720p" | "1080p";
  duration: number;
  sizeBytes: number;
  createdAt: string;
}

interface SavedClipPreset {
  id: string;
  name: string;
  createdAt: string;
  settings: Partial<ClipCandidate> & { videoMode?: VideoMode };
}

type UserRecord = AuthUserRecord;

interface UserSavedDataRecord {
  presets: SavedClipPreset[];
  campaigns?: CampaignProfile[];
  settings?: ProjectInternal["analysisSettings"];
  autoAnalyze?: boolean;
  selectedUploadPresetId?: string;
  customSkulls?: CustomSkullAsset[];
  activeCustomSkullId?: string;
  savedSignatures?: SavedSignatureAsset[];
  updatedAt: string;
}

const projects = new Map<string, ProjectInternal>();
const exportsList: ExportRecord[] = [];
const savedPresets: SavedClipPreset[] = [];
const savedCampaigns: CampaignProfile[] = [];
const usersById = new Map<string, UserRecord>();
const usersByEmail = new Map<string, UserRecord>();
const usersByGoogleSub = new Map<string, UserRecord>();
const userDataMap = new Map<string, UserSavedDataRecord>();

const googleAuthStore: GoogleAuthStore = {
  getById: (id) => usersById.get(id),
  getByEmail: (email) => usersByEmail.get(email.trim().toLowerCase()),
  getByGoogleSub: (sub) => usersByGoogleSub.get(sub.trim()),
  save: (user, previousGoogleSub) => {
    const prev = usersById.get(user.id);
    if (prev && prev.email !== user.email) {
      usersByEmail.delete(prev.email);
    }
    if (previousGoogleSub && previousGoogleSub !== user.googleSub) {
      usersByGoogleSub.delete(previousGoogleSub);
    }
    if (prev?.googleSub && prev.googleSub !== user.googleSub) {
      usersByGoogleSub.delete(prev.googleSub);
    }
    usersById.set(user.id, user);
    usersByEmail.set(user.email, user);
    if (user.googleSub) {
      usersByGoogleSub.set(user.googleSub, user);
    }
    saveUsers();
  },
  delete: (userId) => {
    const existing = usersById.get(userId);
    if (!existing) return;
    usersById.delete(existing.id);
    usersByEmail.delete(existing.email);
    if (existing.googleSub) {
      usersByGoogleSub.delete(existing.googleSub);
    }
    saveUsers();
  },
};

function loadState() {
  try {
    if (fs.existsSync(PROJECTS_DB_PATH)) {
      const raw = JSON.parse(fs.readFileSync(PROJECTS_DB_PATH, "utf-8")) as ProjectInternal[];
      for (const p of raw) {
        if (p.filePath && fs.existsSync(p.filePath)) {
          projects.set(p.id, p);
        }
      }
    }
  } catch (err) {
    console.warn("Could not restore projects index:", err);
  }
  try {
    if (fs.existsSync(EXPORTS_DB_PATH)) {
      const raw = JSON.parse(fs.readFileSync(EXPORTS_DB_PATH, "utf-8")) as ExportRecord[];
      for (const exp of raw) {
        if (fs.existsSync(path.join(EXPORT_DIR, exp.filename))) {
          exportsList.push(exp);
        }
      }
    }
  } catch (err) {
    console.warn("Could not restore exports index:", err);
  }
  try {
    if (fs.existsSync(PRESETS_DB_PATH)) {
      const raw = JSON.parse(fs.readFileSync(PRESETS_DB_PATH, "utf-8")) as SavedClipPreset[];
      if (Array.isArray(raw)) {
        for (const preset of raw) {
          if (preset && typeof preset.id === "string" && typeof preset.name === "string" && preset.settings) {
            savedPresets.push(preset);
          }
        }
      }
    }
  } catch (err) {
    console.warn("Could not restore presets index:", err);
  }
  try {
    if (fs.existsSync(CAMPAIGNS_DB_PATH)) {
      const raw = JSON.parse(fs.readFileSync(CAMPAIGNS_DB_PATH, "utf-8")) as unknown[];
      if (Array.isArray(raw)) {
        for (const item of raw) {
          const clean = sanitizeCampaignProfile(item);
          if (clean) savedCampaigns.push(clean);
        }
      }
    }
  } catch (err) {
    console.warn("Could not restore campaigns index:", err);
  }
  try {
    if (fs.existsSync(USERS_DB_PATH)) {
      const raw = JSON.parse(fs.readFileSync(USERS_DB_PATH, "utf-8")) as Partial<UserRecord>[];
      if (Array.isArray(raw)) {
        for (const u of raw) {
          const cleanUser = normalizeUserRecord(u);
          if (cleanUser) {
            usersById.set(cleanUser.id, cleanUser);
            usersByEmail.set(cleanUser.email, cleanUser);
            if (cleanUser.googleSub) {
              usersByGoogleSub.set(cleanUser.googleSub, cleanUser);
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn("Could not restore users index:", err);
  }
  try {
    if (fs.existsSync(USER_DATA_DB_PATH)) {
      const raw = JSON.parse(fs.readFileSync(USER_DATA_DB_PATH, "utf-8")) as Record<string, UserSavedDataRecord>;
      if (raw && typeof raw === "object") {
        for (const [uid, data] of Object.entries(raw)) {
          if (data && typeof data === "object") {
            userDataMap.set(uid, {
              presets: Array.isArray(data.presets) ? data.presets.slice(0, 50) : [],
              campaigns: Array.isArray(data.campaigns)
                ? data.campaigns
                    .map(sanitizeCampaignProfile)
                    .filter((c): c is CampaignProfile => Boolean(c))
                    .slice(0, 50)
                : [],
              settings: data.settings,
              autoAnalyze: typeof data.autoAnalyze === "boolean" ? data.autoAnalyze : undefined,
              selectedUploadPresetId:
                typeof data.selectedUploadPresetId === "string"
                  ? data.selectedUploadPresetId.slice(0, 64)
                  : undefined,
              customSkulls: Array.isArray(data.customSkulls)
                ? data.customSkulls.slice(0, 16)
                : undefined,
              activeCustomSkullId:
                typeof data.activeCustomSkullId === "string"
                  ? data.activeCustomSkullId.slice(0, 64)
                  : undefined,
              updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : new Date().toISOString(),
            });
          }
        }
      }
    }
  } catch (err) {
    console.warn("Could not restore user data index:", err);
  }
}

function saveProjects() {
  try {
    fs.writeFileSync(PROJECTS_DB_PATH, JSON.stringify(Array.from(projects.values()), null, 2));
  } catch (err) {
    console.warn("Failed saving projects index:", err);
  }
}

function saveExports() {
  try {
    fs.writeFileSync(EXPORTS_DB_PATH, JSON.stringify(exportsList, null, 2));
  } catch (err) {
    console.warn("Failed saving exports index:", err);
  }
}

function savePresets() {
  try {
    fs.writeFileSync(PRESETS_DB_PATH, JSON.stringify(savedPresets.slice(0, 50), null, 2));
  } catch (err) {
    console.warn("Failed saving presets index:", err);
  }
}

function saveCampaigns() {
  try {
    fs.writeFileSync(CAMPAIGNS_DB_PATH, JSON.stringify(savedCampaigns.slice(0, 50), null, 2));
  } catch (err) {
    console.warn("Failed saving campaigns index:", err);
  }
}

function saveUsers() {
  try {
    fs.writeFileSync(USERS_DB_PATH, JSON.stringify(Array.from(usersById.values()), null, 2));
  } catch (err) {
    console.warn("Failed saving users index:", err);
  }
}

function saveUserData() {
  try {
    const obj: Record<string, UserSavedDataRecord> = {};
    for (const [uid, data] of userDataMap.entries()) {
      obj[uid] = data;
    }
    fs.writeFileSync(USER_DATA_DB_PATH, JSON.stringify(obj, null, 2));
  } catch (err) {
    console.warn("Failed saving user data index:", err);
  }
}

loadState();

function toPublicProject(p: ProjectInternal) {
  const { filePath: _fp, mimeType: _mt, userId: _uid, ...rest } = p;
  return rest;
}

function toPublicExport(exp: ExportRecord) {
  const { userId: _uid, ...rest } = exp;
  return rest;
}

function toPublicUser(u: UserRecord) {
  return toPublicAuthUser(u);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signSessionToken(userId: string, sessionVersion = 0): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, sv: sessionVersion, exp: Date.now() + SESSION_TTL_MS }),
    "utf-8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { userId: string; sessionVersion: number } | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payload || !sig) return null;
  try {
    const expectedSig = crypto
      .createHmac("sha256", SESSION_SECRET)
      .update(payload)
      .digest("base64url");
    const sigBuf = Buffer.from(sig, "utf-8");
    const expectedBuf = Buffer.from(expectedSig, "utf-8");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as {
      uid?: string;
      sv?: number;
      exp?: number;
    };
    if (!parsed.uid || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    const sv = typeof parsed.sv === "number" && Number.isFinite(parsed.sv) ? parsed.sv : 0;
    return { userId: parsed.uid, sessionVersion: sv };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function signMediaToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, scope: "media", exp: Date.now() + SESSION_TTL_MS }),
    "utf-8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyMediaToken(token: string): string | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payload || !sig) return null;
  try {
    const expectedSig = crypto
      .createHmac("sha256", SESSION_SECRET)
      .update(payload)
      .digest("base64url");
    const sigBuf = Buffer.from(sig, "utf-8");
    const expectedBuf = Buffer.from(expectedSig, "utf-8");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as {
      uid?: string;
      scope?: string;
      exp?: number;
    };
    if (
      !parsed.uid ||
      parsed.scope !== "media" ||
      typeof parsed.exp !== "number" ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed.uid;
  } catch {
    return null;
  }
}

function resolveRequestAuth(req: express.Request): {
  user: UserRecord | null;
  viaCookieOnly: boolean;
} {
  const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
  if (authHeader.startsWith("Bearer ")) {
    const bearerToken = authHeader.slice(7).trim();
    const session = verifySessionToken(bearerToken);
    const user = session ? usersById.get(session.userId) || null : null;
    if (user && (user.sessionVersion ?? 0) === session!.sessionVersion) {
      return { user, viaCookieOnly: false };
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const session = verifySessionToken(cookieToken);
    const user = session ? usersById.get(session.userId) || null : null;
    if (user && (user.sessionVersion ?? 0) === session!.sessionVersion) {
      return { user, viaCookieOnly: true };
    }
  }
  const isMediaRead =
    (req.method === "GET" || req.method === "HEAD") &&
    (req.originalUrl.startsWith("/api/videos/") || req.originalUrl.startsWith("/api/exports/"));
  if (isMediaRead && typeof req.query?.mt === "string") {
    const uid = verifyMediaToken(req.query.mt);
    const user = uid ? usersById.get(uid) || null : null;
    if (user) {
      return { user, viaCookieOnly: false };
    }
  }
  return { user: null, viaCookieOnly: false };
}

const VISITOR_COOKIE_NAME = "klipcut_vid";

function signVisitorId(vid: string): string {
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(`vid:${vid}`).digest("base64url");
  return `${vid}.${sig}`;
}

function verifyVisitorId(token: string | undefined): string | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const vid = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!vid || !sig || !/^vid_[a-f0-9]{12}$/.test(vid)) return null;
  try {
    const expected = crypto.createHmac("sha256", SESSION_SECRET).update(`vid:${vid}`).digest("base64url");
    const sb = Buffer.from(sig, "utf8");
    const eb = Buffer.from(expected, "utf8");
    if (sb.length !== eb.length || !crypto.timingSafeEqual(sb, eb)) return null;
    return vid;
  } catch {
    return null;
  }
}

function buildCookieString(
  req: express.Request,
  name: string,
  value: string,
  maxAgeSec: number,
  options?: { path?: string; partitioned?: boolean }
): string {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const cookiePath = options?.path || "/";
  const parts = [
    `${name}=${value ? encodeURIComponent(value) : ""}`,
    `Path=${cookiePath}`,
    "HttpOnly",
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) {
    parts.push("Secure", "SameSite=None");
    if (options?.partitioned) {
      parts.push("Partitioned");
    }
  } else {
    parts.push("SameSite=Lax");
  }
  return parts.join("; ");
}

function setSessionCookie(req: express.Request, res: express.Response, token: string): void {
  res.append(
    "Set-Cookie",
    buildCookieString(req, SESSION_COOKIE_NAME, token, Math.floor(SESSION_TTL_MS / 1000), {
      partitioned: false,
    })
  );
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  res.append("Set-Cookie", buildCookieString(req, SESSION_COOKIE_NAME, "", 0, { partitioned: false }));
  res.append("Set-Cookie", buildCookieString(req, SESSION_COOKIE_NAME, "", 0, { partitioned: true }));
}

function resolveRequestAccessContext(
  req: express.Request,
  res?: express.Response
): {
  ctx: RequestAccessContext;
  user: UserRecord | null;
  viaCookieOnly: boolean;
} {
  const authInfo = resolveRequestAuth(req);
  const user = authInfo.user;
  const cookies = parseCookies(req.headers.cookie);

  let actorKey = "";
  if (user) {
    actorKey = `usr:${user.id}`;
  } else {
    const cookieVid = verifyVisitorId(cookies[VISITOR_COOKIE_NAME]);
    if (cookieVid) {
      actorKey = `anon:${cookieVid}`;
    } else {
      const ip = String(req.ip || req.socket.remoteAddress || "local");
      const ipHash = crypto.createHash("sha256").update(`ip:${ip}`).digest("hex").slice(0, 12);
      actorKey = `anon_ip:${ipHash}`;
      if (res && cookies[VISITOR_COOKIE_NAME] === undefined && req.headers["x-requested-with"] === "XMLHttpRequest") {
        const freshVid = `vid_${crypto.randomBytes(6).toString("hex")}`;
        res.append("Set-Cookie", buildCookieString(req, VISITOR_COOKIE_NAME, signVisitorId(freshVid), 30 * 24 * 60 * 60));
      }
    }
  }

  return {
    ctx: {
      actorKey,
      userId: user?.id,
      userEmail: user?.email,
    },
    user,
    viaCookieOnly: authInfo.viaCookieOnly,
  };
}

function getOrCreateUserData(userId: string): UserSavedDataRecord {
  const existing = userDataMap.get(userId);
  if (existing) return existing;
  const fresh: UserSavedDataRecord = {
    presets: [],
    updatedAt: new Date().toISOString(),
  };
  userDataMap.set(userId, fresh);
  return fresh;
}

function sanitizeCustomSkullAsset(raw: unknown): CustomSkullAsset | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const dataUrl = typeof obj.dataUrl === "string" ? obj.dataUrl.trim() : "";
  if (
    !dataUrl ||
    dataUrl.length > 4_000_000 ||
    !/^data:image\/(png|webp|jpeg|jpg)(?:;[^;,]+)*;base64,[A-Za-z0-9+/=\s]+$/i.test(dataUrl)
  ) {
    return null;
  }
  const id =
    typeof obj.id === "string" && /^[a-zA-Z0-9_-]{3,64}$/.test(obj.id)
      ? obj.id
      : `sk_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
  const name = typeof obj.name === "string" ? obj.name.trim().slice(0, 64) || "Custom Skull" : "Custom Skull";
  const width = clamp(Math.round(Number(obj.width) || 512), 16, 4096);
  const height = clamp(Math.round(Number(obj.height) || 512), 16, 4096);
  const createdAt =
    typeof obj.createdAt === "string" && !Number.isNaN(Date.parse(obj.createdAt))
      ? obj.createdAt
      : new Date().toISOString();
  return { id, name, dataUrl, width, height, createdAt };
}

function sanitizePreset(raw: unknown): SavedClipPreset | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === "string" ? obj.name.trim().slice(0, 60) : "";
  if (!name) return null;
  if (!obj.settings || typeof obj.settings !== "object" || Array.isArray(obj.settings)) return null;
  const id =
    typeof obj.id === "string" && /^[a-zA-Z0-9_-]{4,64}$/.test(obj.id)
      ? obj.id
      : `preset_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
  const createdAt =
    typeof obj.createdAt === "string" && !Number.isNaN(Date.parse(obj.createdAt))
      ? obj.createdAt
      : new Date().toISOString();
  return {
    id,
    name,
    createdAt,
    settings: obj.settings as SavedClipPreset["settings"],
  };
}

function normalizeVideoMode(raw: unknown, fallback: VideoMode = "standard"): VideoMode {
  if (raw === "streamer" || raw === "gaming-hook" || raw === "standard") return raw;
  return fallback;
}

function sanitizeAnalysisSettings(raw: unknown): ProjectInternal["analysisSettings"] | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const s = raw as Record<string, unknown>;
  const targetDuration =
    s.targetDuration === "7-17s" ||
    s.targetDuration === "short" ||
    s.targetDuration === "medium" ||
    s.targetDuration === "long"
      ? s.targetDuration
      : "auto";
  const aspectRatio =
    s.aspectRatio === "1:1" || s.aspectRatio === "16:9" ? s.aspectRatio : "9:16";
  const minDuration =
    typeof s.minDuration === "number" ? Math.max(0, Math.min(300, s.minDuration)) : 0;
  const rawMaxDuration =
    typeof s.maxDuration === "number" ? Math.max(0, Math.min(600, s.maxDuration)) : 0;
  const autoEditStyle: AiEditStyle | undefined =
    s.autoEditStyle === "streamer-reaction" ||
    s.autoEditStyle === "viral-podcast" ||
    s.autoEditStyle === "gaming-highlights" ||
    s.autoEditStyle === "phonk-skull"
      ? s.autoEditStyle
      : undefined;
  const skullFraming: SkullFramingMode | undefined =
    s.skullFraming === "auto" || s.skullFraming === "split" || s.skullFraming === "fill"
      ? s.skullFraming
      : undefined;
  const skullVariant: SkullVariant | undefined =
    s.skullVariant === "classic-phonk" ||
    s.skullVariant === "gta-police" ||
    s.skullVariant === "crimson-rage" ||
    s.skullVariant === "manga-contrast"
      ? s.skullVariant
      : undefined;
  return {
    videoMode: normalizeVideoMode(s.videoMode),
    autoEditStyle,
    skullFraming,
    skullVariant,
    censorProfanity: typeof s.censorProfanity === "boolean" ? s.censorProfanity : undefined,
    targetDuration,
    minDuration,
    maxDuration: rawMaxDuration > 0 && rawMaxDuration < minDuration ? minDuration : rawMaxDuration,
    minClips: typeof s.minClips === "number" ? Math.max(1, Math.min(10, s.minClips)) : 2,
    maxClips: typeof s.maxClips === "number" ? Math.max(1, Math.min(10, s.maxClips)) : 5,
    aspectRatio,
    focusTopic: typeof s.focusTopic === "string" ? s.focusTopic.slice(0, 200) : "",
    aiMode: sanitizeAiMode(s.aiMode),
    aiModel: typeof s.aiModel === "string" ? sanitizeAiModel(s.aiModel) : undefined,
    autoApplyAiEdits: typeof s.autoApplyAiEdits === "boolean" ? s.autoApplyAiEdits : true,
    autoSfx: typeof s.autoSfx === "boolean" ? s.autoSfx : true,
  };
}

function isValidEmail(email: string): boolean {
  return email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

const authRateLimits = new Map<string, { count: number; resetAt: number }>();
function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = authRateLimits.get(ip);
  if (!entry || now > entry.resetAt) {
    authRateLimits.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 25) return false;
  entry.count += 1;
  return true;
}

interface AiModelOption {
  id: string;
  label: string;
  provider: "auto" | "gemini" | "openai" | "groq" | "openrouter";
  description: string;
  supportsAudio: boolean;
}

function sanitizeAiMode(raw: unknown): AiExecutionMode {
  if (raw === "offline") return "offline";
  // All legacy cloud modes (normal, pro, resilient, free_only, cheapest, fastest,
  // best_quality, ai_hunt) normalize cleanly into Hybrid AI, where AI Hunt works
  // invisibly behind the scenes.
  return "hybrid";
}

function sanitizeAiModel(raw: unknown): string {
  if (typeof raw !== "string") return "auto";
  const val = raw.trim().slice(0, 140);
  if (!val || val === "auto") return "auto";
  if (val === "gemini-3.8-flash" || val === "gemini-3.1-flash-lite") {
    return "gemini-3.5-flash-lite";
  }
  if (MODEL_REGISTRY[val] || getModelSpec(val)) return val;
  return "auto";
}

function loadAiSettings(): { selectedModel: string; selectedMode: AiExecutionMode } {
  try {
    if (fs.existsSync(AI_SETTINGS_DB_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(AI_SETTINGS_DB_PATH, "utf-8")) as {
        selectedModel?: string;
        selectedMode?: string;
      };
      return {
        selectedModel: sanitizeAiModel(parsed?.selectedModel || process.env.SELECTED_AI_MODEL || "auto"),
        selectedMode: sanitizeAiMode(parsed?.selectedMode || "hybrid"),
      };
    }
  } catch {
    // ignore corrupt config
  }
  return {
    selectedModel: sanitizeAiModel(process.env.SELECTED_AI_MODEL || "auto"),
    selectedMode: "hybrid",
  };
}

const loadedAiSettings = loadAiSettings();
let activeAiModel: string = loadedAiSettings.selectedModel;
let activeAiMode: AiExecutionMode = loadedAiSettings.selectedMode;

function saveAiSettings(modelId: string, mode?: AiExecutionMode): void {
  activeAiModel = sanitizeAiModel(modelId);
  if (mode) {
    activeAiMode = sanitizeAiMode(mode);
  }
  try {
    fs.writeFileSync(
      AI_SETTINGS_DB_PATH,
      JSON.stringify({ selectedModel: activeAiModel, selectedMode: activeAiMode }, null, 2)
    );
  } catch {
    // ignore write error
  }
}

const aiModelContext = new AsyncLocalStorage<string>();
const aiModeContext = new AsyncLocalStorage<AiExecutionMode>();

function getActiveAiMode(overrideMode?: AiExecutionMode): AiExecutionMode {
  return sanitizeAiMode(overrideMode || aiModeContext.getStore() || activeAiMode);
}

function getModelRouting(overrideModel?: string): {
  id: string;
  provider: "auto" | "gemini" | "openai" | "groq" | "openrouter";
} {
  const id = sanitizeAiModel(overrideModel || aiModelContext.getStore() || activeAiModel);
  const spec = getModelSpec(id);
  if (spec) {
    return { id, provider: spec.provider };
  }
  return { id: "auto", provider: "auto" };
}

function getGeminiApiKey(): string | null {
  return getProviderKeys().gemini;
}

function getAiClientOrNull(): GoogleGenAI | null {
  const geminiKey = getGeminiApiKey();
  if (!geminiKey) return null;
  return new GoogleGenAI({
    apiKey: geminiKey,
    httpOptions: {
      timeout: 120000,
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    msg.includes("500") ||
    msg.includes("INTERNAL") ||
    msg.includes("502") ||
    msg.includes("BAD_GATEWAY") ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("504") ||
    msg.includes("DEADLINE_EXCEEDED") ||
    lower.includes("deadline") ||
    lower.includes("high demand") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    msg.includes("ETIMEDOUT") ||
    msg.includes("ECONNRESET") ||
    lower.includes("fetch failed")
  );
}

function aiErrorStatus(err: unknown): number {
  if (err instanceof EmergencySpendCapError) {
    return err.statusCode;
  }
  if (err instanceof AiAllModelsFailedError) {
    return err.httpStatus;
  }
  const info = classifyError(err);
  if (info.status && info.status >= 400 && info.status < 600) {
    return info.status;
  }
  return 500;
}

function formatGeminiError(err: unknown, fallback: string): string {
  if (err instanceof EmergencySpendCapError) {
    return err.message;
  }
  if (err instanceof AiAllModelsFailedError) {
    return redactSecretsFromError(err.message);
  }
  const raw = redactSecretsFromError(err instanceof Error ? err.message : String(err || fallback));
  let msg = raw;
  try {
    const jsonStart = raw.indexOf("{");
    const candidate = jsonStart >= 0 ? raw.slice(jsonStart) : raw;
    const parsed = JSON.parse(candidate) as { error?: { code?: number | string; message?: string; status?: string } };
    if (parsed?.error?.message) {
      msg = redactSecretsFromError(parsed.error.message);
    }
  } catch {
    // raw text
  }
  const keys = getProviderKeys();
  if (!keys.hasGeminiKey && !keys.hasOpenAiKey && !keys.hasGroqKey && !keys.hasOpenRouterKey) {
    return "No AI provider API key is configured. Set GEMINI_API_KEY, OPENAI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY in server secrets.";
  }
  const info = classifyError(err);
  if (info.kind === "auth") {
    return `AI provider authentication failed (${info.shortReason}). Check your server API keys or switch provider.`;
  }
  if (info.kind === "forbidden") {
    return `AI model access denied (${info.shortReason}). Switch AI model to Auto or choose another provider.`;
  }
  if (info.kind === "billing") {
    return `AI provider credits exhausted (${info.shortReason}). Add credits, switch to Free Models Only (OpenRouter), or edit manually in Studio.`;
  }
  if (info.kind === "not_found") {
    return `The selected AI model is unavailable on this API key (${info.shortReason}). Switch the AI model selector to Auto and retry.`;
  }
  if (info.kind === "rate_limit") {
    return `${info.shortReason}. Please wait a moment and click Retry AI, switch to Free Models Only / Smart Hybrid, or edit manually in Studio.`;
  }
  if (info.kind === "transient") {
    return `Temporary AI provider failure (${info.shortReason}). Please click Retry AI in a few seconds, or edit manually in Studio.`;
  }
  return msg || fallback;
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.toLowerCase().includes("quota")
  );
}

async function generateWithFallback(
  _ai: GoogleGenAI | null,
  opts: {
    task?: AiTaskType;
    contents: unknown;
    config?: Record<string, unknown>;
    primaryModel?: string;
    fallbackModel?: string;
    requireAudio?: boolean;
    requirements?: TaskCompatibilityRequirements;
    asrHint?: string;
    asrLanguage?: string;
  }
) {
  const routing = getModelRouting();
  const preferred =
    routing.id !== "auto"
      ? routing.id
      : opts.primaryModel && MODEL_REGISTRY[opts.primaryModel]
      ? opts.primaryModel
      : "auto";
  const inferredTask: AiTaskType =
    opts.task || (opts.requireAudio ? "audio_transcription" : "text_generation");
  const reqs: TaskCompatibilityRequirements = {
    ...opts.requirements,
    ...(opts.requireAudio && inferredTask !== "audio_transcription"
      ? { requiresAudioInput: true }
      : {}),
  };

  return runTaskWithFallback({
    task: inferredTask,
    mode: getActiveAiMode(),
    contents: opts.contents,
    config: opts.config,
    preferredModel: preferred,
    requirements: reqs,
    asrHint: opts.asrHint,
    asrLanguage: opts.asrLanguage,
  });
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function even(n: number) {
  const rounded = Math.round(n);
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

async function probeWithFfmpegStderr(filePath: string) {
  let stderr = "";
  try {
    const res = await execFileAsync(FFMPEG_BIN, [
      "-hide_banner",
      "-probesize",
      "50M",
      "-analyzeduration",
      "20000000",
      "-i",
      filePath,
    ]);
    stderr = res.stderr || "";
  } catch (err) {
    stderr = (err as { stderr?: string })?.stderr || "";
  }
  const inputMatch = stderr.match(/Input #0,\s*([^\n]+?),\s*from\s/i);
  const formatName = (inputMatch?.[1] || "").toLowerCase();
  const durMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const duration = durMatch
    ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
    : 0;
  const videoLineMatch = stderr.match(/Stream #\d+:\d+[^\n]*Video:\s*([^\n]+)/i);
  const videoLine = videoLineMatch?.[1] || "";
  const codecMatch = videoLine.match(/^([a-z0-9_]+)/i);
  const codecName = (codecMatch?.[1] || "").toLowerCase();
  const resMatch = videoLine.match(/\b(\d{2,5})x(\d{2,5})\b/);
  const width = resMatch ? Number(resMatch[1]) : 0;
  const height = resMatch ? Number(resMatch[2]) : 0;
  const fpsMatch = videoLine.match(/(\d+(?:\.\d+)?)\s*fps\b/i) || videoLine.match(/(\d+(?:\.\d+)?)\s*tbr\b/i);
  const fps = fpsMatch && Number(fpsMatch[1]) > 0 ? Math.round(Number(fpsMatch[1]) * 100) / 100 : 30;
  const pixMatch = videoLine.match(/\b(yuv[a-z0-9_]+|rgb[a-z0-9_]*|bgr[a-z0-9_]*)\b/i);
  const pixFmt = (pixMatch?.[1] || "yuv420p").toLowerCase();
  const hasAudio = /Stream #\d+:\d+[^\n]*Audio:/i.test(stderr);
  return { formatName, duration, width, height, fps, hasAudio, codecName, pixFmt, hasVideo: Boolean(videoLineMatch) };
}

async function scanMediaDurationWithFfmpeg(filePath: string): Promise<number> {
  try {
    const res = await execFileAsync(
      FFMPEG_BIN,
      ["-hide_banner", "-i", filePath, "-f", "null", "-"],
      { timeout: 45000, maxBuffer: 8 * 1024 * 1024 }
    );
    const matches = Array.from((res.stderr || "").matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g));
    const last = matches[matches.length - 1];
    if (!last) return 0;
    return Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
  } catch (err) {
    const stderr = (err as { stderr?: string })?.stderr || "";
    const matches = Array.from(stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g));
    const last = matches[matches.length - 1];
    if (!last) return 0;
    return Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
  }
}

async function probeVideo(filePath: string, allowAudioOnly = false) {
  await ensureFfmpegReady();
  try {
    const { stdout } = await execFileAsync(FFPROBE_BIN, [
      "-v",
      "error",
      "-probesize",
      "50M",
      "-analyzeduration",
      "20000000",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      filePath,
    ]);
    const info = JSON.parse(stdout) as {
      format?: { duration?: string; size?: string };
      streams?: Array<{
        codec_type?: string;
        width?: number;
        height?: number;
        coded_width?: number;
        coded_height?: number;
        r_frame_rate?: string;
        avg_frame_rate?: string;
        duration?: string;
        tags?: { rotate?: string };
        side_data_list?: Array<{ rotation?: number | string }>;
        disposition?: { attached_pic?: number };
      }>;
    };
    const videoStream = info.streams?.find(
      (s) => s.codec_type === "video" && !s.disposition?.attached_pic
    );
    const audioStream = info.streams?.find((s) => s.codec_type === "audio");
    let vWidth = Number(videoStream?.width || videoStream?.coded_width || 0);
    let vHeight = Number(videoStream?.height || videoStream?.coded_height || 0);
    const rawRotate =
      videoStream?.tags?.rotate ??
      videoStream?.side_data_list?.find((sd) => sd && sd.rotation !== undefined)?.rotation;
    const rotDeg = Math.round(Math.abs(Number(rawRotate) || 0)) % 360;
    if (vWidth > 0 && vHeight > 0 && (rotDeg === 90 || rotDeg === 270)) {
      const tmpW = vWidth;
      vWidth = vHeight;
      vHeight = tmpW;
    }
    const hasVideo = Boolean(videoStream && vWidth > 0 && vHeight > 0);
    if (!hasVideo && (!allowAudioOnly || !audioStream)) {
      if (audioStream && !allowAudioOnly) {
        throw new Error(
          "This file contains only audio and no video track. Upload a video file (MP4, MOV, WebM, MKV), or use Podcast Studio for audio-only files."
        );
      }
      throw new Error("Uploaded file does not contain a readable video stream.");
    }

    let fps = 30;
    const rateStr =
      videoStream?.avg_frame_rate && videoStream.avg_frame_rate !== "0/0"
        ? videoStream.avg_frame_rate
        : videoStream?.r_frame_rate;
    if (rateStr && rateStr.includes("/")) {
      const [num, den] = rateStr.split("/").map(Number);
      if (num > 0 && den > 0) {
        const computed = num / den;
        if (computed > 1 && computed <= 240) {
          fps = Math.round(computed * 100) / 100;
        }
      }
    }

    let duration = Number(info.format?.duration || videoStream?.duration || audioStream?.duration || 0);
    if (!Number.isFinite(duration) || duration <= 0) {
      duration = await scanMediaDurationWithFfmpeg(filePath);
    }
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error("Could not determine media duration.");
    }

    return {
      duration,
      width: vWidth || 1280,
      height: vHeight || 720,
      fps,
      hasVideo,
      hasAudio: Boolean(audioStream),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (
      msg.includes("only audio") ||
      msg.includes("Could not determine media duration")
    ) {
      throw err;
    }
    const parsed = await probeWithFfmpegStderr(filePath);
    const hasVideo = Boolean(parsed.hasVideo && parsed.width && parsed.height);
    if (!hasVideo && (!allowAudioOnly || !parsed.hasAudio)) {
      if (parsed.hasAudio && !allowAudioOnly) {
        throw new Error(
          "This file contains only audio and no video track. Upload a video file (MP4, MOV, WebM, MKV), or use Podcast Studio for audio-only files."
        );
      }
      throw new Error("Uploaded file does not contain a readable video stream.");
    }
    let duration = parsed.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      duration = await scanMediaDurationWithFfmpeg(filePath);
    }
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error("Could not determine media duration.");
    }
    return {
      duration,
      width: parsed.width || 1280,
      height: parsed.height || 720,
      fps: parsed.fps || 30,
      hasVideo,
      hasAudio: parsed.hasAudio,
    };
  }
}

const MAX_STREAM_CHUNK_BYTES = 4 * 1024 * 1024;
const fastStartChecked = new Set<string>();
const fastStartInProgress = new Map<string, Promise<void>>();
const previewTranscodeInProgress = new Map<string, Promise<string>>();
const browserPlayableCache = new Map<string, boolean>();

function inferVideoMimeType(filePath: string, declared?: string): string {
  const clean = (declared || "").trim().toLowerCase();
  if ((clean.startsWith("video/") || clean.startsWith("audio/")) && clean !== "video/quicktime") {
    return clean;
  }
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".webm") return "video/webm";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".mkv") return "video/x-matroska";
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".m4a") return "audio/mp4";
  if (ext === ".aac") return "audio/aac";
  if (ext === ".ogg") return "audio/ogg";
  if (ext === ".flac") return "audio/flac";
  return "video/mp4";
}

function isMp4MoovAfterMdat(filePath: string): boolean {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, "r");
    const stat = fs.fstatSync(fd);
    const buf = Buffer.alloc(16);
    let pos = 0;
    let mdatPos = -1;
    let moovPos = -1;
    for (let i = 0; i < 64 && pos + 8 <= stat.size; i++) {
      const readBytes = fs.readSync(fd, buf, 0, 16, pos);
      if (readBytes < 8) break;
      const size32 = buf.readUInt32BE(0);
      const boxType = buf.toString("ascii", 4, 8);
      let boxSize = size32;
      if (size32 === 1 && readBytes >= 16) {
        boxSize = Number(buf.readBigUInt64BE(8));
      } else if (size32 === 0) {
        boxSize = stat.size - pos;
      }
      if (boxType === "mdat" && mdatPos === -1) mdatPos = pos;
      if (boxType === "moov" && moovPos === -1) moovPos = pos;
      if (moovPos !== -1 && mdatPos !== -1) break;
      if (!Number.isFinite(boxSize) || boxSize < 8) break;
      pos += boxSize;
    }
    return mdatPos !== -1 && (moovPos === -1 || mdatPos < moovPos);
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
}

async function ensureFastStartMp4(filePath: string): Promise<void> {
  if (fastStartChecked.has(filePath)) return;
  if (!/\.(mp4|m4v|mov)$/i.test(filePath) || !fs.existsSync(filePath)) {
    fastStartChecked.add(filePath);
    return;
  }
  const existing = fastStartInProgress.get(filePath);
  if (existing) {
    await existing;
    return;
  }
  const job = (async () => {
    try {
      if (!isMp4MoovAfterMdat(filePath)) {
        fastStartChecked.add(filePath);
        return;
      }
      const ext = path.extname(filePath) || ".mp4";
      const tmpPath = `${filePath}.faststart_${crypto.randomBytes(4).toString("hex")}${ext}`;
      try {
        await execFileAsync(
          FFMPEG_BIN,
          ["-nostdin", "-y", "-i", filePath, "-c", "copy", "-movflags", "+faststart", tmpPath],
          { timeout: 60000, maxBuffer: 16 * 1024 * 1024 }
        );
        if (fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 1024) {
          fs.renameSync(tmpPath, filePath);
        }
      } catch (err) {
        console.warn("faststart remux skipped:", err instanceof Error ? err.message : err);
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
      } finally {
        fastStartChecked.add(filePath);
      }
    } finally {
      fastStartInProgress.delete(filePath);
    }
  })();
  fastStartInProgress.set(filePath, job);
  await job;
}

async function isBrowserPlayableVideo(filePath: string): Promise<boolean> {
  if (browserPlayableCache.has(filePath)) {
    return browserPlayableCache.get(filePath)!;
  }
  try {
    let fmt = "";
    let codec = "";
    let pix = "yuv420p";
    let audioCodec: string | null = null;
    try {
      const { stdout } = await execFileAsync(FFPROBE_BIN, [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ]);
      const info = JSON.parse(stdout) as {
        format?: { format_name?: string };
        streams?: Array<{ codec_type?: string; codec_name?: string; pix_fmt?: string }>;
      };
      const vStream = info.streams?.find((s) => s.codec_type === "video");
      const aStream = info.streams?.find((s) => s.codec_type === "audio");
      if (!vStream) return false;
      fmt = (info.format?.format_name || "").toLowerCase();
      codec = (vStream.codec_name || "").toLowerCase();
      pix = (vStream.pix_fmt || "yuv420p").toLowerCase();
      audioCodec = aStream?.codec_name ? aStream.codec_name.toLowerCase() : null;
    } catch (err) {
      if ((err as { code?: string })?.code !== "ENOENT") throw err;
      const parsed = await probeWithFfmpegStderr(filePath);
      if (!parsed.hasVideo) return false;
      fmt = parsed.formatName;
      codec = parsed.codecName;
      pix = parsed.pixFmt;
    }
    const containerOk = fmt.includes("mp4") || fmt.includes("webm") || fmt.includes("mov");
    const codecOk = codec === "h264" || codec === "vp8" || codec === "vp9" || codec === "av1";
    const pixOk =
      pix === "yuv420p" || pix === "yuvj420p" || (codec !== "h264" && !pix.includes("10"));
    const audioOk =
      !audioCodec ||
      audioCodec === "aac" ||
      audioCodec === "mp3" ||
      audioCodec === "opus" ||
      audioCodec === "vorbis" ||
      audioCodec === "flac" ||
      audioCodec === "mp4a";
    const result = containerOk && codecOk && pixOk && audioOk;
    browserPlayableCache.set(filePath, result);
    return result;
  } catch {
    return true;
  }
}

function getPreviewProxyPath(projectId: string): string {
  return path.join(WORK_DIR, projectId, "preview_h264.mp4");
}

function shouldBuildPreviewProxy(meta: {
  sizeBytes?: number;
  width?: number;
  fps?: number;
  duration?: number;
}): boolean {
  if ((meta.duration ?? 0) > 240 || (meta.sizeBytes ?? 0) > 250 * 1024 * 1024) {
    return false;
  }
  return (
    (meta.sizeBytes ?? 0) > 12 * 1024 * 1024 ||
    (meta.width ?? 0) > 1280 ||
    (meta.fps ?? 0) > 35
  );
}

async function ensurePreviewMp4(projectId: string, sourcePath: string): Promise<string> {
  const projDir = path.join(WORK_DIR, projectId);
  fs.mkdirSync(projDir, { recursive: true });
  const previewPath = getPreviewProxyPath(projectId);
  if (fs.existsSync(previewPath) && fs.statSync(previewPath).size > 1024) {
    return previewPath;
  }
  const existing = previewTranscodeInProgress.get(projectId);
  if (existing) return existing;

  const job = (async () => {
    const tmpPath = path.join(projDir, `preview_h264_${crypto.randomBytes(3).toString("hex")}.mp4`);
    try {
      await execFileAsync(
        FFMPEG_BIN,
        [
          "-y",
          "-i",
          sourcePath,
          "-vf",
          "scale='min(720,iw)':-2:flags=bilinear,format=yuv420p",
          "-r",
          "30",
          "-c:v",
          "libx264",
          "-profile:v",
          "main",
          "-preset",
          "ultrafast",
          "-crf",
          "26",
          "-g",
          "30",
          "-keyint_min",
          "30",
          "-sc_threshold",
          "0",
          "-maxrate",
          "1800k",
          "-bufsize",
          "3600k",
          "-c:a",
          "aac",
          "-ac",
          "2",
          "-ar",
          "44100",
          "-b:a",
          "128k",
          "-movflags",
          "+faststart",
          "-threads",
          "2",
          tmpPath,
        ],
        { timeout: 300000, maxBuffer: 16 * 1024 * 1024 }
      );
      fs.renameSync(tmpPath, previewPath);
      return previewPath;
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
      throw err;
    } finally {
      previewTranscodeInProgress.delete(projectId);
    }
  })();

  previewTranscodeInProgress.set(projectId, job);
  return job;
}

function streamFileWithRange(
  req: express.Request,
  res: express.Response,
  filePath: string,
  contentType: string,
  options?: {
    downloadName?: string;
    maxChunkBytes?: number;
    cacheControl?: string;
  }
) {
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const maxChunk = options?.maxChunkBytes ?? MAX_STREAM_CHUNK_BYTES;
  const commonHeaders: Record<string, string | number> = {
    "Accept-Ranges": "bytes",
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": options?.cacheControl ?? "private, max-age=300",
  };
  if (options?.downloadName) {
    commonHeaders["Content-Disposition"] = `attachment; filename="${options.downloadName.replace(/"/g, "")}"`;
  }

  if (req.method === "HEAD") {
    res.writeHead(200, {
      ...commonHeaders,
      "Content-Length": fileSize,
    });
    res.end();
    return;
  }

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/^bytes=/i, "").split("-");
    let start = parts[0] ? parseInt(parts[0], 10) : 0;
    let end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (!parts[0] && parts[1]) {
      const suffix = parseInt(parts[1], 10);
      start = Math.max(0, fileSize - (Number.isFinite(suffix) ? suffix : 0));
      end = fileSize - 1;
    }
    if (!Number.isFinite(start) || start < 0) start = 0;
    if (!Number.isFinite(end) || end >= fileSize) end = fileSize - 1;
    if (start >= fileSize || start > end) {
      res.status(416).set("Content-Range", `bytes */${fileSize}`).end();
      return;
    }
    // Cap each 206 slice to maxChunk (4 MiB) so large files never trigger proxy 32 MiB response limits
    end = Math.min(end, fileSize - 1, start + maxChunk - 1);
    const chunkSize = end - start + 1;
    const stream = fs.createReadStream(filePath, { start, end });
    res.writeHead(206, {
      ...commonHeaders,
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Content-Length": chunkSize,
    });
    stream.on("error", () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    res.on("close", () => stream.destroy());
    stream.pipe(res);
    return;
  }

  res.writeHead(200, {
    ...commonHeaders,
    "Content-Length": fileSize,
  });
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) res.status(500).end();
    else res.end();
  });
  res.on("close", () => stream.destroy());
  stream.pipe(res);
}

async function generateFilmstrip(filePath: string, projectDir: string, duration: number, count = 8) {
  fs.mkdirSync(projectDir, { recursive: true });
  const concurrency = 4;
  for (let start = 0; start < count; start += concurrency) {
    const batch: Promise<void>[] = [];
    for (let i = start; i < Math.min(count, start + concurrency); i++) {
      const t = Math.min(
        Math.max(0.1, ((i + 0.5) / count) * Math.max(0.5, duration)),
        Math.max(0.1, duration - 0.15)
      );
      const outThumb = path.join(projectDir, `thumb_${i}.jpg`);
      batch.push(
        (async () => {
          try {
            await execFileAsync(FFMPEG_BIN, [
              "-y",
              "-ss",
              t.toFixed(2),
              "-an",
              "-i",
              filePath,
              "-frames:v",
              "1",
              "-vf",
              "scale=320:-2",
              "-q:v",
              "5",
              outThumb,
            ]);
          } catch {
            // retry from start of video below if timestamp seek produced no frame
          }
          if (!fs.existsSync(outThumb)) {
            await execFileAsync(FFMPEG_BIN, [
              "-y",
              "-an",
              "-i",
              filePath,
              "-frames:v",
              "1",
              "-vf",
              "scale=320:-2",
              "-q:v",
              "5",
              outThumb,
            ]).catch(() => undefined);
          }
        })()
      );
    }
    await Promise.all(batch);
  }
}

async function generateClipThumbnail(filePath: string, outPath: string, timestamp: number) {
  await execFileAsync(FFMPEG_BIN, [
    "-y",
    "-ss",
    Math.max(0, timestamp).toFixed(2),
    "-i",
    filePath,
    "-frames:v",
    "1",
    "-vf",
    "scale=480:-2",
    "-q:v",
    "3",
    outPath,
  ]);
}

function formatAssTime(sec: number) {
  const s = Math.max(0, sec);
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const cs = Math.floor((s - Math.floor(s)) * 100);
  return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function escapeAssText(text: string) {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}");
}

export function buildAssContent(opts: {
  outW: number;
  outH: number;
  style:
    | "hormozi"
    | "speed-viral"
    | "reaction-pop"
    | "clean"
    | "neon"
    | "serif"
    | "ae-crimson-halo"
    | "ae-white-halo"
    | "ae-ember-red"
    | "ae-glow"
    | "ae-amber"
    | "ae-cyan"
    | "ae-violet"
    | "ae-emerald"
    | "ae-crimson"
    | "none";
  animation:
    | "word-pop"
    | "pop"
    | "word-pill"
    | "zoom-slam"
    | "blur-slam"
    | "bounce"
    | "karaoke"
    | "focus-blur"
    | "glow-sweep"
    | "glow"
    | "flip-in"
    | "slide-up"
    | "typewriter"
    | "ae-ember-type"
    | "ae-crimson-split"
    | "ae-word-blur"
    | "ae-glow-drift"
    | "ae-glow-fade"
    | "ae-grow"
    | "ae-bloom-grow"
    | "fade-in"
    | "ae-tracking"
    | "ae-char-wave"
    | "ae-skew-wipe"
    | "ae-glitch"
    | "ae-swirl-in"
    | "ae-wipe-reveal"
    | "ae-word-snap"
    | "ae-cinematic-fade"
    | "ae-drip-glow"
    | "neon-outline"
    | "cinematic-neon"
    | "cinematic-glow"
    | "none";
  mode: "phrase" | "single-word";
  captionMaxWords?: number;
  offset: number;
  position: "bottom" | "middle" | "top";
  captionX?: number;
  captionY?: number;
  size: "sm" | "md" | "lg";
  captionBgEnabled?: boolean;
  captionBgOpacity?: number;
  neonOutlineConfig?: NeonOutlineConfig;
  cinematicGlowConfig?: CinematicGlowConfig;
  clipStart: number;
  clipEnd: number;
  captions: CaptionBeat[];
  onScreenTextEnabled?: boolean;
  onScreenTextStyle?:
    | "white-box"
    | "banner"
    | "bold-white"
    | "lime-box"
    | "minimal"
    | "ae-crimson-halo"
    | "ae-white-halo"
    | "ae-ember-red"
    | "ae-glow"
    | "ae-amber"
    | "ae-cyan"
    | "ae-violet"
    | "ae-emerald"
    | "ae-crimson";
  onScreenTextAnimation?:
    | "pop"
    | "slide-up"
    | "zoom-slam"
    | "glow"
    | "typewriter"
    | "ae-ember-type"
    | "ae-crimson-split"
    | "ae-word-blur"
    | "ae-glow-drift"
    | "ae-glow-fade"
    | "ae-grow"
    | "ae-bloom-grow"
    | "fade-in"
    | "ae-tracking"
    | "ae-char-wave"
    | "ae-skew-wipe"
    | "ae-glitch"
    | "ae-swirl-in"
    | "ae-wipe-reveal"
    | "ae-word-snap"
    | "ae-cinematic-fade"
    | "ae-drip-glow"
    | "none";
  onScreenTextPosition?: "top" | "upper-middle" | "lower-middle";
  onScreenTextX?: number;
  onScreenTextY?: number;
  onScreenTextSize?: number;
  onScreenTextBoxWidth?: number;
  onScreenTextBoxHeight?: number;
  onScreenTexts?: OnScreenTextItem[];
  gamingHookBanner?: GamingHookBannerConfig;
  splitRatio?: number;
  endingEffect?: "none" | "busted" | "wasted" | "tbc" | "skull";
  endingEmoji?: string;
  skullConfig?: SkullConfig;
  censorProfanity?: boolean;
  pinnedTag?: string;
  watermark?: WatermarkConfig;
  signature?: SignatureConfig;
  aiEditDecisions?: AiEditDecision[];
}) {
  const normalizeServerAeStyle = (s?: string): string => {
    switch (s) {
      case "ae-glow":
      case "ae-cyan":
        return "ae-white-halo";
      case "ae-amber":
      case "ae-violet":
      case "ae-emerald":
      case "ae-crimson":
        return "ae-crimson-halo";
      default:
        return s || "hormozi";
    }
  };
  const normalizeServerAeAnim = (a?: string): string => {
    switch (a) {
      case "ae-char-wave":
        return "ae-ember-type";
      case "ae-glitch":
      case "ae-swirl-in":
        return "ae-crimson-split";
      case "ae-word-snap":
      case "ae-wipe-reveal":
      case "ae-skew-wipe":
      case "ae-cinematic-fade":
        return "ae-word-blur";
      case "ae-glow-fade":
      case "ae-grow":
      case "ae-bloom-grow":
      case "ae-tracking":
      case "ae-drip-glow":
        return "ae-glow-drift";
      default:
        return a || "word-pop";
    }
  };
  const getServerCrimsonSplitIdx = (words: string[], emphasisLower?: string): number => {
    if (words.length <= 1) return words.length;
    if (emphasisLower) {
      const idx = words.findIndex((w) => {
        const clean = w.replace(/[^a-z0-9']/gi, "").toLowerCase();
        return clean === emphasisLower || w.toLowerCase().includes(emphasisLower);
      });
      if (idx > 0) return idx;
    }
    return Math.max(1, Math.ceil(words.length * 0.55));
  };

  const {
    outW,
    outH,
    style: rawStyle,
    animation: rawAnimation,
    mode,
    captionMaxWords,
    offset,
    position,
    captionX,
    captionY,
    size,
    captionBgEnabled = false,
    captionBgOpacity = 0.72,
    neonOutlineConfig,
    cinematicGlowConfig,
    clipStart,
    clipEnd,
    captions,
    onScreenTextEnabled = false,
    onScreenTextStyle: rawOsStyle = "white-box",
    onScreenTextAnimation: rawOsAnim = "none",
    onScreenTextPosition = "top",
    onScreenTextX,
    onScreenTextY,
    onScreenTextSize = 1,
    onScreenTextBoxWidth,
    onScreenTextBoxHeight,
    onScreenTexts = [],
    gamingHookBanner,
    splitRatio,
    endingEffect = "none",
    endingEmoji = "",
    skullConfig,
    censorProfanity = false,
    pinnedTag = "",
    watermark,
    aiEditDecisions = [],
  } = opts;
  const style = normalizeServerAeStyle(rawStyle);
  const animation = normalizeServerAeAnim(rawAnimation);
  const onScreenTextStyle = normalizeServerAeStyle(rawOsStyle);
  const onScreenTextAnimation = normalizeServerAeAnim(rawOsAnim);

  const alignment = position === "top" ? 8 : position === "middle" ? 5 : 2;
  const marginV =
    position === "middle"
      ? 20
      : Math.round(outH * 0.12);

  const overlayMetrics = computeOverlayMetrics({
    width: outW,
    height: outH,
    captionSize: size,
    onScreenTextSize,
    watermarkScale: watermark?.scale,
  });
  const scaleFactor = overlayMetrics.scaleFactor;
  const stageToOut = overlayMetrics.stageToOut;
  const targetCssFontPx = overlayMetrics.captionFontPx;

  let fontName = "Noto Sans";
  let bold = -1;
  let primaryColor = "&H00FFFFFF";
  let highlightAss = "&H0035E6A3"; // Electric lime #A3E635 in BGR
  let outlineColor = "&H00000000";
  let backColor = "&H80000000";
  let borderStyle = 1;
  let outline = 4;
  let shadow = 2;

  const AE_ASS_PALETTE: Record<
    string,
    { core: string; accent: string; glowPrimary: string; glowOutline: string }
  > = {
    "ae-white-halo": {
      core: "&H00FFFFFF",
      accent: "&H00FFFFFF",
      glowPrimary: "&H22FFFFFF",
      glowOutline: "&H18FFFFFF",
    },
    "ae-crimson-halo": {
      core: "&H00FFFFFF",
      accent: "&H003B3BFF", // #FF3B3B in BGR
      glowPrimary: "&H22FFFFFF",
      glowOutline: "&H18FFFFFF",
    },
    "ae-ember-red": {
      core: "&H003B3BFF",
      accent: "&H003B3BFF",
      glowPrimary: "&H203B3BFF",
      glowOutline: "&H143B3BFF",
    },
  };
  const capAePalette = AE_ASS_PALETTE[style];
  const osAePalette = AE_ASS_PALETTE[onScreenTextStyle];

  if (style === "hormozi" || style === "reaction-pop" || style === "speed-viral") {
    fontName = "Noto Sans";
    bold = -1;
    primaryColor = "&H00FFFFFF";
    highlightAss = style === "reaction-pop" || style === "speed-viral" ? "&H0044FF22" : "&H0035E6A3";
    outlineColor = "&H00090D11";
    backColor = "&HA8000000";
    borderStyle = 1;
    outline = Math.max(4, Math.round((style === "speed-viral" ? 7 : style === "reaction-pop" ? 6.5 : 5.5) * scaleFactor));
    shadow = Math.max(2, Math.round((style === "speed-viral" ? 4.5 : style === "reaction-pop" ? 4 : 3) * scaleFactor));
  } else if (style === "clean") {
    fontName = "Liberation Sans";
    bold = -1;
    primaryColor = "&H00110D09"; // Dark ink
    highlightAss = "&H00167A2E"; // Deep green accent on white box
    outlineColor = "&H0DF8FAFC"; // bg-white/95
    backColor = "&H70000000";
    borderStyle = 3;
    outline = Math.max(7, Math.round(12 * scaleFactor));
    shadow = Math.max(2, Math.round(3 * scaleFactor));
  } else if (style === "neon") {
    fontName = "Noto Sans";
    bold = -1;
    primaryColor = "&H00FFFFFF";
    highlightAss = "&H0024BFFB"; // Amber gold #FBBF24 in BGR
    outlineColor = "&H001E100B";
    backColor = "&H90000000";
    borderStyle = 1;
    outline = Math.max(3, Math.round(4 * scaleFactor));
    shadow = Math.max(2, Math.round(3 * scaleFactor));
  } else if (style === "serif") {
    fontName = "Liberation Serif";
    bold = 0;
    primaryColor = "&H00F8FAFC";
    highlightAss = "&H0035E6A3";
    outlineColor = "&H33000000"; // bg-black/80 in libass BorderStyle=3
    backColor = "&H00000000";
    borderStyle = 3;
    outline = Math.max(6, Math.round(10 * scaleFactor));
    shadow = 0;
  } else if (capAePalette) {
    fontName = "Noto Sans";
    bold = -1;
    primaryColor = capAePalette.core;
    highlightAss = capAePalette.accent;
    outlineColor = "&H00000000";
    backColor = "&H00000000";
    borderStyle = 1;
    outline = 0;
    // Shadow is rendered behind the glow layers on Layer 0 so it never smears over white/crimson halo
    shadow = 0;
  }
  const capBoxOverride = computeAssCaptionBoxStyle({
    style,
    captionBgEnabled,
    captionBgOpacity,
    scaleFactor,
  });
  if (capBoxOverride) {
    outlineColor = capBoxOverride.outlineColor;
    backColor = capBoxOverride.backColor;
    borderStyle = capBoxOverride.borderStyle;
    outline = capBoxOverride.outline;
    shadow = capBoxOverride.shadow;
  }
  const fontSize = Math.round(targetCssFontPx * getAssFontEmScale(fontName));

  // OnScreen Text Style parameters (shared with ClipPlayer.tsx via overlayMetrics.ts)
  const osScale = clamp(Number(onScreenTextSize ?? 1) || 1, 0.5, 2.5);
  const osTargetCssPx = overlayMetrics.onScreenFontPx;
  const osFontSize = Math.round(osTargetCssPx * getAssFontEmScale("Noto Sans"));
  const osAlign = onScreenTextPosition === "lower-middle" ? 2 : 8;
  const osMarginV =
    onScreenTextPosition === "top"
      ? Math.round(outH * (outH > outW ? 0.11 : 0.08))
      : onScreenTextPosition === "upper-middle"
      ? Math.round(outH * (outH > outW ? 0.24 : 0.19))
      : Math.round(outH * (outH > outW ? 0.28 : 0.22));

  let osPrimary = "&H00FFFFFF";
  let osOutlineCol = "&H00090D11";
  let osBackCol = "&HCC090D11";
  let osBorderStyle = 3;
  let osOutline = Math.max(4, Math.round(12 * scaleFactor * osScale));
  let osShadow = 0;

  if (onScreenTextStyle === "white-box") {
    osPrimary = "&H00000000";
    osOutlineCol = "&H00FFFFFF";
    osBackCol = "&H80000000";
    osBorderStyle = 3;
    osOutline = Math.max(5, Math.round(12 * scaleFactor * osScale));
    osShadow = Math.max(2, Math.round(3 * scaleFactor * osScale));
  } else if (onScreenTextStyle === "bold-white") {
    osPrimary = "&H00FFFFFF";
    osOutlineCol = "&H00090D11";
    osBackCol = "&H90000000";
    osBorderStyle = 1;
    osOutline = Math.max(2, Math.round(4.5 * scaleFactor * osScale));
    osShadow = Math.max(2, Math.round(3.5 * scaleFactor * osScale));
  } else if (onScreenTextStyle === "lime-box") {
    osPrimary = "&H00090D11";
    osOutlineCol = "&H0035E6A3";
    osBackCol = "&H80000000";
    osBorderStyle = 3;
    osOutline = Math.max(5, Math.round(12 * scaleFactor * osScale));
    osShadow = Math.max(2, Math.round(3 * scaleFactor * osScale));
  } else if (onScreenTextStyle === "minimal") {
    osPrimary = "&H00F8FAFC";
    osOutlineCol = "&H402A170F"; // bg-slate-900/75 (#0F172A in BGR)
    osBackCol = "&H00000000";
    osBorderStyle = 3;
    osOutline = Math.max(4, Math.round(9 * scaleFactor * osScale));
    osShadow = 0;
  } else if (onScreenTextStyle === "banner") {
    osPrimary = "&H00FFFFFF";
    osOutlineCol = "&H26110D09"; // bg-[#090D11]/85
    osBackCol = "&H80000000";
    osBorderStyle = 3;
    osOutline = Math.max(5, Math.round(12 * scaleFactor * osScale));
    osShadow = Math.max(2, Math.round(3 * scaleFactor * osScale));
  } else if (osAePalette) {
    osPrimary = osAePalette.core;
    osOutlineCol = "&H00000000";
    osBackCol = "&H00000000";
    osBorderStyle = 1;
    osOutline = 0;
    osShadow = 0;
  }

  const stampFontSize = Math.round(overlayMetrics.endingStampFontPx);
  const tagFontSize = Math.round(overlayMetrics.pinnedTagFontPx);
  const wmOpacity = clamp(Number(watermark?.opacity ?? 0.75), 0.1, 1.0);
  const wmAlphaHex = Math.round((1 - wmOpacity) * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
  const targetCssWmFontPx = overlayMetrics.watermarkFontPx;
  const wmFontSize = Math.max(12, Math.round(targetCssWmFontPx * getAssFontEmScale("Noto Sans")));
  const wmMargin = 0;
  const wmAlign =
    watermark?.position === "top-left"
      ? 7
      : watermark?.position === "top-right"
      ? 9
      : watermark?.position === "bottom-left"
      ? 1
      : watermark?.position === "center"
      ? 5
      : 3;
  const stampOutline = Math.max(4, Math.round(6 * scaleFactor));
  const getAnimatedGlowColorAss = (s: string): string => {
    if (s === "neon") return "&H24BFFB&";
    if (s === "ae-crimson-halo" || s === "ae-ember-red") return "&H3B3BFF&";
    if (s === "ae-white-halo" || s === "bold-white" || s === "white-box") return "&HFFFFFF&";
    if (s === "clean") return "&H81B910&";
    return "&H35E6A3&";
  };
  const pillMeta = (() => {
    if (style === "reaction-pop" || style === "speed-viral") {
      return { bg: "&H005EC522", text: "&H00110D09" }; // bg-green-500 text-slate-950
    }
    if (style === "ae-crimson-halo" || style === "ae-ember-red") {
      return { bg: "&H004444EF", text: "&H00FFFFFF" }; // bg-red-500 text-white
    }
    if (capAePalette) {
      return { bg: "&H00FFFFFF", text: "&H00110D09" }; // bg-white text-slate-950
    }
    if (style === "neon") {
      return { bg: "&H0024BFFB", text: "&H00110D09" }; // bg-amber-400 text-slate-950
    }
    if (style === "clean") {
      return { bg: "&H00699605", text: "&H00FFFFFF" }; // bg-emerald-600 text-white
    }
    return { bg: "&H0035E6A3", text: "&H00110D09" }; // bg-lime-400 text-slate-950
  })();

  // For karaoke sweep, PrimaryColour is the swept (active) color and SecondaryColour is the unswept color
  const stylePrimary = animation === "karaoke" && mode === "phrase" ? highlightAss : primaryColor;
  const styleSecondary = animation === "karaoke" && mode === "phrase" ? primaryColor : "&H000000FF";

  const capMarginH = Math.max(24, Math.round(outW * 0.06));
  const osMarginH = Math.max(24, Math.round(outW * 0.05));
  const osBoldFlag = onScreenTextStyle === "minimal" ? 0 : -1;
  const tbcStampFontSize = Math.round(overlayMetrics.endingTbcFontPx);
  const tbcStampOutline = Math.max(8, Math.round(14 * scaleFactor));

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${outW}
PlayResY: ${outH}
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${fontName},${fontSize},${stylePrimary},${styleSecondary},${outlineColor},${backColor},${bold},0,0,0,100,100,0,0,${borderStyle},${outline},${shadow},${alignment},${capMarginH},${capMarginH},${marginV},1
Style: DefaultGlow,${fontName},${fontSize},&H00FFFFFF,&H000000FF,&H00FFFFFF,&H00000000,${bold},0,0,0,100,100,0,0,1,0,0,${alignment},${capMarginH},${capMarginH},${marginV},1
Style: DefaultPill,${fontName},${fontSize},${pillMeta.text},&H000000FF,${pillMeta.bg},&H00000000,-1,0,0,0,100,100,0,0,3,${Math.max(4, Math.round(6.5 * scaleFactor))},0,${alignment},${capMarginH},${capMarginH},${marginV},1
Style: OnScreen,Noto Sans,${osFontSize},${osPrimary},&H000000FF,${osOutlineCol},${osBackCol},${osBoldFlag},0,0,0,100,100,0,0,${osBorderStyle},${osOutline},${osShadow},${osAlign},${osMarginH},${osMarginH},${osMarginV},1
Style: OnScreenUnboxed,Noto Sans,${osFontSize},${osPrimary},&H000000FF,&H00000000,&H00000000,${osBoldFlag},0,0,0,100,100,0,0,1,0,0,${osAlign},${osMarginH},${osMarginH},${osMarginV},1
Style: OnScreenBox,Noto Sans,${osFontSize},${osPrimary},&H000000FF,&H00000000,&H00000000,${osBoldFlag},0,0,0,100,100,0,0,1,0,0,5,0,0,0,1
Style: OnScreenGlow,Noto Sans,${osFontSize},&H00FFFFFF,&H000000FF,&H00FFFFFF,&H00000000,${osBoldFlag},0,0,0,100,100,0,0,1,0,0,${osAlign},${osMarginH},${osMarginH},${osMarginV},1
Style: ViralStamp,Liberation Serif,${stampFontSize},&H00C87AF4,&H000000FF,&H00120B08,&H90000000,-1,0,0,0,100,100,2,0,1,${stampOutline},${Math.max(3, Math.round(4 * scaleFactor))},5,32,32,20,1
Style: ViralStampTbc,Liberation Serif,${tbcStampFontSize},&H004DD3FC,&H000000FF,&H40000000,&H40000000,-1,0,0,0,100,100,3,0,3,${tbcStampOutline},0,5,32,32,20,1
Style: PinnedTag,Noto Sans,${tagFontSize},&H00C87AF4,&H000000FF,&H00090D11,&H80000000,-1,0,0,0,100,100,1,0,1,${Math.max(3, Math.round(4 * scaleFactor))},2,2,32,32,${Math.round(outH * 0.055)},1
Style: Watermark,Noto Sans,${wmFontSize},&H${wmAlphaHex}FFFFFF,&H000000FF,&H${wmAlphaHex}090D11,&H00000000,-1,0,0,0,100,100,0.5,0,1,${Math.max(2, Math.round(2.5 * scaleFactor))},${Math.max(1, Math.round(2 * scaleFactor))},${wmAlign},${wmMargin},${wmMargin},${wmMargin},1
Style: Signature,Noto Sans,${Math.max(14, Math.round(30 * scaleFactor))},&H00FFFFFF,&H000000FF,&H80000000,&H00000000,-1,0,0,0,100,100,0.4,0,1,${Math.max(1, Math.round(2 * scaleFactor))},${Math.max(1, Math.round(2 * scaleFactor))},5,0,0,0,1
Style: NeonBase,Liberation Sans,${fontSize},&H00FFFFFF,&H000000FF,&H00FFFFFF,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,32,32,20,1
Style: GamingHook,Barlow Condensed,42,&H00000000,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const hasCustomCaptionX =
    typeof captionX === "number" && Number.isFinite(captionX);
  const hasCustomCaptionY =
    typeof captionY === "number" && Number.isFinite(captionY);
  const hasCustomCaptionPos = hasCustomCaptionX || hasCustomCaptionY;
  const centerX = Math.round(outW / 2);
  const capCenterX = hasCustomCaptionX
    ? Math.round(outW * (clamp(captionX!, 5, 95) / 100))
    : centerX;
  const customSplitY =
    position === "middle" && typeof splitRatio === "number"
      ? Math.round(outH * clamp(splitRatio, 0.25, 0.75))
      : null;
  const defaultCapY =
    position === "top"
      ? 15
      : position === "middle"
      ? typeof splitRatio === "number"
        ? Math.round(clamp(splitRatio, 0.25, 0.75) * 100)
        : 50
      : 85;
  const targetY = hasCustomCaptionY
    ? Math.round(outH * (clamp(captionY!, 5, 95) / 100))
    : hasCustomCaptionX
    ? Math.round(outH * (defaultCapY / 100))
    : position === "top"
    ? marginV
    : position === "middle"
    ? customSplitY ?? Math.round(outH / 2)
    : outH - marginV;

  const osTargetY =
    osAlign === 2 ? outH - osMarginV : osMarginV;

  interface ResolvedWordTiming {
    text: string;
    start: number;
    end: number;
  }

  function wrapWordIndicesByWidth(wordsList: string[], maxWidthPx: number, cssFontPx: number): number[][] {
    const lineIndices: number[][] = [];
    let currentLine: number[] = [];
    let currentWidth = 0;
    const spaceWidth = cssFontPx * 0.28;
    for (let i = 0; i < wordsList.length; i++) {
      const w = wordsList[i];
      const wEst = Array.from(w).reduce((acc, ch) => {
        if (/[ilI1.,'!:;|]/.test(ch)) return acc + cssFontPx * 0.34;
        if (/[MWmw@#%&]/.test(ch)) return acc + cssFontPx * 0.86;
        if (/[A-Z]/.test(ch)) return acc + cssFontPx * 0.68;
        return acc + cssFontPx * 0.56;
      }, 0);
      if (currentLine.length > 0 && currentWidth + spaceWidth + wEst > maxWidthPx) {
        lineIndices.push(currentLine);
        currentLine = [i];
        currentWidth = wEst;
      } else {
        currentWidth = currentLine.length > 0 ? currentWidth + spaceWidth + wEst : wEst;
        currentLine.push(i);
      }
    }
    if (currentLine.length > 0) lineIndices.push(currentLine);
    return lineIndices;
  }

  function wrapPlainAssText(raw: string, maxWidthPx: number, cssFontPx: number): string {
    const wordsList = raw.trim().split(/\s+/).filter(Boolean);
    if (wordsList.length <= 1) return escapeAssText(raw.trim());
    const wrapped = wrapWordIndicesByWidth(wordsList, maxWidthPx, cssFontPx);
    return wrapped.map((idxs) => idxs.map((idx) => escapeAssText(wordsList[idx])).join(" ")).join("\\N");
  }

  function joinWrappedWordFragments(
    wordsList: string[],
    wordFragments: string[],
    maxWidthPx: number,
    cssFontPx: number,
    spaceSep = " "
  ): string {
    if (wordsList.length <= 1) return wordFragments.join(spaceSep);
    const wrapped = wrapWordIndicesByWidth(wordsList, maxWidthPx, cssFontPx);
    return wrapped.map((idxs) => idxs.map((idx) => wordFragments[idx]).join(spaceSep)).join("\\N");
  }

  function transformAssForOverlayLayer(
    assText: string,
    optsLayer: {
      kind: "shadow" | "glow" | "core-strip";
      fillAlphaHex: string;
      bordAlphaHex: string;
      blurPx: number;
      forceColorAss?: string;
    }
  ): string {
    const { kind, fillAlphaHex, bordAlphaHex, blurPx, forceColorAss } = optsLayer;
    let out = assText
      .replace(/\\1a&H00&/g, `\\1a&H${fillAlphaHex}&`)
      .replace(/\\3a&H00&/g, `\\3a&H${bordAlphaHex}&`)
      .replace(/\\4a&H00&/g, "\\4a&HFF&")
      .replace(/\\alpha&H00&/g, `\\1a&H${fillAlphaHex}&\\3a&H${bordAlphaHex}&\\4a&HFF&`);

    if (kind === "core-strip") {
      return out.replace(/\\blur[0-9.]+/g, "\\blur0");
    }

    out = out.replace(/\\blur[0-9.]+/g, `\\blur${blurPx.toFixed(1)}`);

    if (kind === "glow") {
      // Unspoken glow-sweep words start muted (\1a&H40&\3a&H40&) with almost no glow until spoken
      out = out
        .replace(/\\1a&H40&/g, "\\1a&HE6&")
        .replace(/\\3a&H40&/g, "\\3a&HE6&");
    }

    if (kind === "shadow") {
      out = out.replace(/\\(?:1c|3c|4c|c)&H[0-9A-Fa-f]+&/g, "");
    } else if (forceColorAss) {
      out = out.replace(/\\(?:1c|3c|c)&H[0-9A-Fa-f]+&/g, "");
    } else {
      // Ensure outline color on AE glow layers mirrors fill color (crimson splits stay crimson!)
      out = out
        .replace(/\\1c(&H[0-9A-Fa-f]+&)/g, "\\1c$1\\3c$1")
        .replace(/\\c(&H[0-9A-Fa-f]+&)/g, "\\1c$1\\3c$1");
    }
    return out;
  }

  function emitSoftGlowAndShadow(params: {
    startSec: number;
    endSec: number;
    glowStyleName: string;
    mainStyleName: string;
    prefixTags: string;
    formattedBody: string;
    emitGlow: boolean;
    emitDarkShadow: boolean;
    forceGlowColorAss?: string;
    isBoxBase?: boolean;
    boxCoreColorAss?: string;
    posXY?: { x: number; y: number } | null;
    moveCoords?: { x1: number; y1: number; x2: number; y2: number; t1: number; t2: number; align: number } | null;
    forceCoreLayer?: number;
  }) {
    const {
      startSec,
      endSec,
      glowStyleName,
      mainStyleName,
      prefixTags,
      formattedBody,
      emitGlow,
      emitDarkShadow,
      forceGlowColorAss,
      isBoxBase = false,
      boxCoreColorAss = "&H000000&",
      posXY,
      moveCoords,
      forceCoreLayer,
    } = params;
    const sStr = formatAssTime(startSec);
    const eStr = formatAssTime(endSec);

    if (emitGlow && isBoxBase) {
      // Box background styles (clean, serif, white-box, lime-box) need box on Layer 0,
      // soft glow on Layers 1..3 inside the box, and crisp unboxed text on Layer 4.
      const colOverride = forceGlowColorAss
        ? `\\1c${forceGlowColorAss}\\3c${forceGlowColorAss}`
        : "";
      lines.push(
        `Dialogue: 0,${sStr},${eStr},${mainStyleName},,0,0,0,,${prefixTags}${formattedBody}`
      );
      const boxPasses = [
        {
          layer: 1,
          bord: (1.6 * scaleFactor).toFixed(1),
          blur: Math.max(8, Math.min(34, 15 * scaleFactor)),
          fillA: "92",
          bordA: "88",
        },
        {
          layer: 2,
          bord: (0.65 * scaleFactor).toFixed(1),
          blur: Math.max(4, Math.min(18, 7 * scaleFactor)),
          fillA: "48",
          bordA: "42",
        },
      ];
      for (const p of boxPasses) {
        const gBody = transformAssForOverlayLayer(formattedBody, {
          kind: "glow",
          fillAlphaHex: p.fillA,
          bordAlphaHex: p.bordA,
          blurPx: p.blur,
          forceColorAss: forceGlowColorAss,
        });
        lines.push(
          `Dialogue: ${p.layer},${sStr},${eStr},${glowStyleName},,0,0,0,,${prefixTags}{${colOverride}\\4a&HFF&\\1a&H${p.fillA}&\\3a&H${p.bordA}&\\bord${p.bord}\\shad0\\blur${p.blur.toFixed(1)}}${gBody}`
        );
      }
      const coreText = transformAssForOverlayLayer(formattedBody, {
        kind: "core-strip",
        fillAlphaHex: "00",
        bordAlphaHex: "FF",
        blurPx: 0,
      });
      lines.push(
        `Dialogue: 3,${sStr},${eStr},${glowStyleName},,0,0,0,,${prefixTags}{\\1c${boxCoreColorAss}\\3a&HFF&\\bord0\\shad0}${coreText}`
      );
      return;
    }

    if (emitDarkShadow) {
      const shOffY = Math.max(3, Math.round(3.6 * stageToOut * 0.55));
      const shBord = (1.3 * scaleFactor).toFixed(1);
      const shBlur = Math.max(3.5, Math.min(20, 6.2 * scaleFactor)).toFixed(1);
      let shPrefix = prefixTags;
      if (moveCoords) {
        shPrefix = shPrefix.replace(
          /\\move\([^)]+\)/,
          `\\move(${moveCoords.x1},${moveCoords.y1 + shOffY},${moveCoords.x2},${moveCoords.y2 + shOffY},${moveCoords.t1},${moveCoords.t2})`
        );
      } else if (posXY) {
        shPrefix = shPrefix.replace(
          /\\pos\([^)]+\)/,
          `\\pos(${posXY.x},${posXY.y + shOffY})`
        );
      } else {
        const fallbackAlign =
          mainStyleName === "OnScreen" ? osAlign : hasCustomCaptionPos ? 5 : alignment;
        const fallbackX = mainStyleName === "OnScreen" ? osPosX : capCenterX;
        const fallbackY = mainStyleName === "OnScreen" ? osTargetY : targetY;
        shPrefix = `{\\an${fallbackAlign}\\pos(${fallbackX},${fallbackY + shOffY})}${shPrefix}`;
      }
      const shBody = transformAssForOverlayLayer(formattedBody, {
        kind: "shadow",
        fillAlphaHex: "1A",
        bordAlphaHex: "1A",
        blurPx: Number(shBlur),
      });
      lines.push(
        `Dialogue: 0,${sStr},${eStr},${glowStyleName},,0,0,0,,${shPrefix}{\\1c&H000000&\\3c&H000000&\\4a&HFF&\\1a&H1A&\\3a&H1A&\\bord${shBord}\\shad0\\blur${shBlur}}${shBody}`
      );
    }

    if (emitGlow) {
      const colOverride = forceGlowColorAss
        ? `\\1c${forceGlowColorAss}\\3c${forceGlowColorAss}`
        : "";
      // Wide ambient soft halo -> mid luminous bloom -> crisp inner core halo
      const passes = [
        {
          layer: 1,
          bord: (2.2 * scaleFactor).toFixed(1),
          blur: Math.max(12, Math.min(46, 22 * scaleFactor)),
          fillA: "A8", // ~34% opacity (CSS 0 0 54px rgba(...,0.34))
          bordA: "9A",
        },
        {
          layer: 2,
          bord: (1.1 * scaleFactor).toFixed(1),
          blur: Math.max(6, Math.min(26, 11 * scaleFactor)),
          fillA: "5E", // ~63% opacity (CSS 0 0 24px rgba(...,0.65))
          bordA: "54",
        },
        {
          layer: 3,
          bord: (0.45 * scaleFactor).toFixed(1),
          blur: Math.max(2.5, Math.min(12, 4.2 * scaleFactor)),
          fillA: "26", // ~85% opacity (CSS 0 0 8px rgba(...,0.9))
          bordA: "20",
        },
      ];
      for (const p of passes) {
        const gBody = transformAssForOverlayLayer(formattedBody, {
          kind: "glow",
          fillAlphaHex: p.fillA,
          bordAlphaHex: p.bordA,
          blurPx: p.blur,
          forceColorAss: forceGlowColorAss,
        });
        lines.push(
          `Dialogue: ${p.layer},${sStr},${eStr},${glowStyleName},,0,0,0,,${prefixTags}{${colOverride}\\4a&HFF&\\1a&H${p.fillA}&\\3a&H${p.bordA}&\\bord${p.bord}\\shad0\\blur${p.blur.toFixed(1)}}${gBody}`
        );
      }
    }

    const coreLayer =
      typeof forceCoreLayer === "number"
        ? forceCoreLayer
        : emitGlow
        ? 4
        : emitDarkShadow
        ? 1
        : 0;
    lines.push(
      `Dialogue: ${coreLayer},${sStr},${eStr},${mainStyleName},,0,0,0,,${prefixTags}${formattedBody}`
    );
  }

  function resolveBeatWordTimings(
    beat: CaptionBeat,
    words: string[],
    offsetVal: number,
    clipStartVal: number,
    clipEndVal: number
  ): ResolvedWordTiming[] {
    const clipDur = Math.max(0.05, clipEndVal - clipStartVal);
    const relStart = clamp(beat.start + offsetVal - clipStartVal, 0, clipDur);
    const relEnd = clamp(beat.end + offsetVal - clipStartVal, relStart + 0.04, clipDur);

    if (Array.isArray(beat.words) && beat.words.length === words.length && words.length > 0) {
      const firstRawStart = Number(beat.words[0]?.start);
      const lastRawEnd = Number(beat.words[beat.words.length - 1]?.end);
      const hasSaneRange =
        Number.isFinite(firstRawStart) &&
        Number.isFinite(lastRawEnd) &&
        lastRawEnd > beat.start - 0.5 &&
        firstRawStart < beat.end + 0.5;
      if (hasSaneRange) {
        const out: ResolvedWordTiming[] = [];
        let cursor = relStart;
        for (let i = 0; i < words.length; i++) {
          const rawW = beat.words[i];
          const wStart = clamp(Number(rawW.start) + offsetVal - clipStartVal, cursor, clipDur);
          const wEnd = clamp(Number(rawW.end) + offsetVal - clipStartVal, wStart + 0.04, clipDur);
          out.push({ text: words[i], start: wStart, end: wEnd });
          cursor = wEnd;
        }
        const totalSpan = (out[out.length - 1]?.end ?? 0) - (out[0]?.start ?? 0);
        if (totalSpan >= Math.min(0.12, (relEnd - relStart) * 0.5)) {
          return out;
        }
      }
    }

    const beatDurSec = Math.max(0.08, relEnd - relStart);
    const weights = words.map((w) => Math.max(2, w.replace(/[^a-z0-9]/gi, "").length) + 1.5);
    const totalWeight = Math.max(1, weights.reduce((a, b) => a + b, 0));
    const out: ResolvedWordTiming[] = [];
    let cursor = relStart;
    for (let i = 0; i < words.length; i++) {
      const wDur = i === words.length - 1 ? Math.max(0.04, relEnd - cursor) : (weights[i] / totalWeight) * beatDurSec;
      const wEnd = Math.min(relEnd, cursor + Math.max(0.04, wDur));
      out.push({ text: words[i], start: cursor, end: Math.max(cursor + 0.04, wEnd) });
      cursor = Math.max(cursor + 0.04, wEnd);
    }
    return out;
  }

  const lines: string[] = [];

  const defaultOsYFrac =
    onScreenTextPosition === "upper-middle"
      ? 0.25
      : onScreenTextPosition === "lower-middle"
      ? 0.72
      : 0.12;
  const osPosX = Math.round(
    outW * (clamp(typeof onScreenTextX === "number" ? onScreenTextX : 50, 8, 92) / 100)
  );
  const osPosY = Math.round(
    outH *
      (clamp(typeof onScreenTextY === "number" ? onScreenTextY : defaultOsYFrac * 100, 5, 90) /
        100)
  );
  const osPosTag = `{\\an5\\pos(${osPosX},${osPosY})}`;

  const osBoxWPct =
    typeof onScreenTextBoxWidth === "number" &&
    Number.isFinite(onScreenTextBoxWidth) &&
    onScreenTextBoxWidth >= 1
      ? Math.max(1, onScreenTextBoxWidth)
      : 0;
  const osBoxHPct =
    typeof onScreenTextBoxHeight === "number" &&
    Number.isFinite(onScreenTextBoxHeight) &&
    onScreenTextBoxHeight >= 1
      ? Math.max(1, onScreenTextBoxHeight)
      : 0;
  const osIsBox = osBorderStyle === 3;
  const osCustomBoxW = osBoxWPct > 0 ? Math.round(outW * (osBoxWPct / 100)) : 0;
  const osCustomBoxH = osBoxHPct > 0 ? Math.round(outH * (osBoxHPct / 100)) : 0;
  const osPadX =
    osTargetCssPx *
    (onScreenTextStyle === "minimal" || onScreenTextStyle === "lime-box" ? 0.75 : 0.875);
  const osPadY = osTargetCssPx * (onScreenTextStyle === "minimal" ? 0.25 : 0.375);
  const osMaxWidthPx = outW * 0.88;
  const useCustomOsBox = osIsBox && (osCustomBoxW > 0 || osCustomBoxH > 0);

  if (onScreenTextEnabled && Array.isArray(onScreenTexts)) {
    for (const item of onScreenTexts) {
      if (!item.text || !item.text.trim()) continue;
      if (item.end <= clipStart || item.start >= clipEnd) continue;
      const relStart = Math.max(0, item.start - clipStart);
      const relEnd = Math.min(clipEnd - clipStart, item.end - clipStart);
      const osSpan = relEnd - relStart;
      if (osSpan < 0.1) continue;
      const cleanText = item.text.trim();
      const osWords = cleanText.split(/\s+/).filter(Boolean);

      let osFormatted = wrapPlainAssText(cleanText, osMaxWidthPx, osTargetCssPx);
      let osPrefix = osPosTag;
      let osMoveCoords: { x1: number; y1: number; x2: number; y2: number; t1: number; t2: number; align: number } | null = null;
      const emitOsGlow =
        Boolean(osAePalette) ||
        onScreenTextAnimation === "glow" ||
        (!osIsBox &&
          (onScreenTextAnimation === "ae-ember-type" ||
            onScreenTextAnimation === "ae-crimson-split" ||
            onScreenTextAnimation === "ae-word-blur" ||
            onScreenTextAnimation === "ae-glow-drift"));
      const emitOsDarkShadow = Boolean(osAePalette) || (!osIsBox && emitOsGlow);
      const osBaseHex = `${osPrimary.replace(/^&H00/, "&H")}&`;
      const osFinalHex =
        onScreenTextStyle === "ae-ember-red"
          ? "&H3B3BFF&"
          : osIsBox
          ? osBaseHex
          : "&HFFFFFF&";
      const osCrimsonHex =
        onScreenTextStyle === "white-box" || onScreenTextStyle === "lime-box"
          ? "&H1C1CE6&"
          : "&H3B3BFF&";
      const osOutlineTag = osAePalette || osIsBox ? "" : `\\3c${osOutlineCol}&`;

      if (useCustomOsBox) {
        const wrappedIdx = wrapWordIndicesByWidth(osWords, osMaxWidthPx, osTargetCssPx);
        const spaceW = osTargetCssPx * 0.28;
        let maxLinePx = osTargetCssPx * 2;
        for (const idxs of wrappedIdx) {
          let lw = 0;
          idxs.forEach((wi, pos) => {
            const w = osWords[wi] || "";
            const wEst = Array.from(w).reduce((acc, ch) => {
              if (/[ilI1.,'!:;|]/.test(ch)) return acc + osTargetCssPx * 0.34;
              if (/[MWmw@#%&]/.test(ch)) return acc + osTargetCssPx * 0.86;
              if (/[A-Z]/.test(ch)) return acc + osTargetCssPx * 0.68;
              return acc + osTargetCssPx * 0.56;
            }, 0);
            lw += wEst + (pos > 0 ? spaceW : 0);
          });
          if (lw > maxLinePx) maxLinePx = lw;
        }
        const lineCount = Math.max(1, wrappedIdx.length);
        const boxW = Math.max(
          4,
          osCustomBoxW > 0
            ? osCustomBoxW
            : Math.min(Math.round(outW * 0.94), Math.round(maxLinePx + osPadX * 2.15))
        );
        const naturalBoxH = Math.round(lineCount * osTargetCssPx * 1.28 + osPadY * 2);
        const boxH = Math.max(4, osCustomBoxH > 0 ? osCustomBoxH : naturalBoxH);
        const rad = Math.max(
          0,
          Math.min(
            Math.floor(boxW / 4),
            Math.floor(boxH / 4),
            Math.max(2, Math.round((onScreenTextStyle === "minimal" ? 6 : 8) * stageToOut))
          )
        );
        const k = Math.round(rad * 0.45);
        const rectPath =
          rad >= 2
            ? `m ${rad} 0 l ${boxW - rad} 0 b ${boxW - k} 0 ${boxW} ${k} ${boxW} ${rad} l ${boxW} ${boxH - rad} b ${boxW} ${boxH - k} ${boxW - k} ${boxH} ${boxW - rad} ${boxH} l ${rad} ${boxH} b ${k} ${boxH} 0 ${boxH - k} 0 ${boxH - rad} l 0 ${rad} b 0 ${k} ${k} 0 ${rad} 0`
            : `m 0 0 l ${boxW} 0 ${boxW} ${boxH} 0 ${boxH}`;

        const boxFillCol =
          onScreenTextStyle === "white-box"
            ? "&HFFFFFF&"
            : onScreenTextStyle === "lime-box"
            ? "&H35E6A3&"
            : onScreenTextStyle === "minimal"
            ? "&H2A170F&"
            : "&H110D09&";
        const boxFillAlpha =
          onScreenTextStyle === "minimal"
            ? "&H40&"
            : onScreenTextStyle === "banner"
            ? "&H26&"
            : "&H00&";

        const osSlideOffset = Math.round(24 * scaleFactor);
        let boxAnimTags = `\\an5\\pos(${osPosX},${osPosY})`;
        if (onScreenTextAnimation === "slide-up") {
          boxAnimTags = `\\an5\\fad(110,80)\\move(${osPosX},${osPosY + osSlideOffset},${osPosX},${osPosY},0,150)`;
        } else if (onScreenTextAnimation === "pop") {
          boxAnimTags = `\\an5\\pos(${osPosX},${osPosY})\\fscx76\\fscy76\\fad(60,60)\\t(0,95,\\fscx108\\fscy108)\\t(95,175,\\fscx100\\fscy100)`;
        } else if (onScreenTextAnimation === "zoom-slam") {
          boxAnimTags = `\\an5\\pos(${osPosX},${osPosY})\\fscx142\\fscy142\\alpha&HAA&\\t(0,95,\\fscx95\\fscy95\\alpha&H00&)\\t(95,165,\\fscx100\\fscy100)`;
        } else if (onScreenTextAnimation === "glow") {
          boxAnimTags = `\\an5\\pos(${osPosX},${osPosY})\\fad(90,70)\\fscx96\\fscy96\\t(0,180,\\fscx100\\fscy100)`;
        } else if (onScreenTextAnimation === "fade-in") {
          boxAnimTags = `\\an5\\pos(${osPosX},${osPosY})\\fad(320,160)`;
        } else if (onScreenTextAnimation === "ae-glow-drift") {
          boxAnimTags = `\\an5\\pos(${osPosX},${osPosY})\\fad(280,140)\\fscx97\\fscy97\\t(0,360,0.4,\\fscx100\\fscy100)`;
        }
        lines.push(
          `Dialogue: 0,${formatAssTime(relStart)},${formatAssTime(relEnd)},OnScreenBox,,0,0,0,,{${boxAnimTags}\\p1\\1c${boxFillCol}\\1a${boxFillAlpha}\\bord0\\shad0}${rectPath}{\\p0}`
        );
      }

      const formatOsCrimsonBody = (): string => {
        const splitIdx = getServerCrimsonSplitIdx(osWords);
        const wordFrags = osWords.map((w, wi) =>
          wi >= splitIdx
            ? `{\\1c&H3B3BFF&\\3c&H3B3BFF&}${escapeAssText(w)}`
            : `{\\1c&HFFFFFF&\\3c&HFFFFFF&}${escapeAssText(w)}`
        );
        return joinWrappedWordFragments(osWords, wordFrags, osMaxWidthPx, osTargetCssPx);
      };

      if (onScreenTextAnimation === "pop") {
        const body = onScreenTextStyle === "ae-crimson-halo" ? formatOsCrimsonBody() : osFormatted;
        osFormatted = `{\\fscx76\\fscy76\\fad(60,60)\\t(0,95,\\fscx108\\fscy108)\\t(95,175,\\fscx100\\fscy100)}${body}`;
      } else if (onScreenTextAnimation === "slide-up") {
        const osOffset = Math.round(24 * scaleFactor);
        osPrefix = `{\\an5\\fad(110,80)\\move(${osPosX},${osPosY + osOffset},${osPosX},${osPosY},0,150)}`;
        osMoveCoords = { x1: osPosX, y1: osPosY + osOffset, x2: osPosX, y2: osPosY, t1: 0, t2: 150, align: 5 };
        if (onScreenTextStyle === "ae-crimson-halo") osFormatted = formatOsCrimsonBody();
      } else if (onScreenTextAnimation === "zoom-slam") {
        const body = onScreenTextStyle === "ae-crimson-halo" ? formatOsCrimsonBody() : osFormatted;
        osFormatted = `{\\fscx142\\fscy142\\blur4\\alpha&HAA&\\t(0,95,\\fscx95\\fscy95\\blur0\\alpha&H00&)\\t(95,165,\\fscx100\\fscy100)}${body}`;
      } else if (onScreenTextAnimation === "glow") {
        const body = onScreenTextStyle === "ae-crimson-halo" ? formatOsCrimsonBody() : osFormatted;
        osFormatted = `{\\fad(90,70)\\fscx96\\fscy96\\t(0,180,\\fscx100\\fscy100)}${body}`;
      } else if (onScreenTextAnimation === "fade-in") {
        const body = onScreenTextStyle === "ae-crimson-halo" ? formatOsCrimsonBody() : osFormatted;
        osFormatted = `{\\fad(320,160)}${body}`;
      } else if (onScreenTextAnimation === "ae-ember-type") {
        const splitIdx =
          onScreenTextStyle === "ae-crimson-halo" ? getServerCrimsonSplitIdx(osWords) : osWords.length;
        let charIdx = 0;
        const wordFrags = osWords.map((w, wi) => {
          const wTargetCol =
            onScreenTextStyle === "ae-ember-red" || wi >= splitIdx ? osCrimsonHex : osFinalHex;
          return Array.from(w)
            .map((ch) => {
              const cStart = Math.min(charIdx++, 40) * 22;
              const cEnd = cStart + 180;
              if (osIsBox) {
                return `{\\1a&HFF&\\1c${osCrimsonHex}\\t(${cStart},${cEnd},\\1a&H00&\\1c${wTargetCol})}${escapeAssText(ch)}`;
              }
              const start3c = osAePalette ? "\\3c&H3B3BFF&" : osOutlineTag;
              const end3c = osAePalette ? `\\3c${wTargetCol}` : osOutlineTag;
              return `{\\1a&HFF&\\3a&HFF&\\1c&H3B3BFF&${start3c}\\blur5.5\\t(${cStart},${cEnd},\\1a&H00&\\3a&H00&\\1c${wTargetCol}${end3c}\\blur0.2)}${escapeAssText(ch)}`;
            })
            .join("");
        });
        osFormatted = joinWrappedWordFragments(osWords, wordFrags, osMaxWidthPx, osTargetCssPx);
      } else if (onScreenTextAnimation === "ae-crimson-split") {
        const splitIdx = getServerCrimsonSplitIdx(osWords);
        const revealTotalMs = Math.min(820, Math.round(osSpan * 360));
        const wordFrags = osWords.map((w, wi) => {
          const stepMs = Math.round((wi / Math.max(1, osWords.length)) * revealTotalMs);
          const isCrimson = onScreenTextStyle === "ae-ember-red" || wi >= splitIdx;
          const targetCol = isCrimson ? osCrimsonHex : osFinalHex;
          if (osIsBox) {
            return `{\\1c${targetCol}\\1a&HFF&\\t(${stepMs},${stepMs + 165},\\1a&H00&)}${escapeAssText(w)}`;
          }
          const borderCol = osAePalette ? `\\3c${targetCol}` : osOutlineTag;
          return `{\\1c${targetCol}${borderCol}\\1a&HFF&\\3a&HFF&\\blur6\\t(${stepMs},${stepMs + 165},\\1a&H00&\\3a&H00&\\blur0.2)}${escapeAssText(w)}`;
        });
        osFormatted = joinWrappedWordFragments(osWords, wordFrags, osMaxWidthPx, osTargetCssPx);
      } else if (onScreenTextAnimation === "ae-word-blur") {
        const splitIdx =
          onScreenTextStyle === "ae-crimson-halo" ? getServerCrimsonSplitIdx(osWords) : osWords.length;
        const revealTotalMs = Math.min(850, Math.round(osSpan * 380));
        const wordFrags = osWords.map((w, wi) => {
          const stepMs = Math.round((wi / Math.max(1, osWords.length)) * revealTotalMs);
          const isCrimson = onScreenTextStyle === "ae-ember-red" || wi >= splitIdx;
          const targetCol = isCrimson ? osCrimsonHex : osFinalHex;
          if (osIsBox) {
            return `{\\1c${targetCol}\\1a&HFF&\\t(${stepMs},${stepMs + 150},\\1a&H00&)}${escapeAssText(w)}`;
          }
          const borderCol = osAePalette ? `\\3c${targetCol}` : osOutlineTag;
          return `{\\1c${targetCol}${borderCol}\\1a&HFF&\\3a&HFF&\\blur6\\t(${stepMs},${stepMs + 150},\\1a&H00&\\3a&H00&\\blur0.2)}${escapeAssText(w)}`;
        });
        osFormatted = joinWrappedWordFragments(osWords, wordFrags, osMaxWidthPx, osTargetCssPx);
      } else if (onScreenTextAnimation === "ae-glow-drift") {
        const body = onScreenTextStyle === "ae-crimson-halo" ? formatOsCrimsonBody() : osFormatted;
        osFormatted = osIsBox
          ? `{\\fad(280,140)\\fscx97\\fscy97\\t(0,360,0.4,\\fscx100\\fscy100)}${body}`
          : `{\\fad(280,140)\\fscx97\\fscy97\\blur5.5\\t(0,360,0.4,\\fscx100\\fscy100\\blur0.2)}${body}`;
      } else if (onScreenTextAnimation === "typewriter") {
        const revealTotalMs = Math.min(1600, Math.round(osSpan * 450));
        const wordFrags = osWords.map((w, wi) => {
          const stepMs = Math.round((wi / Math.max(1, osWords.length)) * revealTotalMs);
          return `{\\1a&HFF&\\3a&HFF&\\4a&HFF&\\t(${stepMs},${stepMs + 40},\\1a&H00&\\3a&H00&\\4a&H00&)}${escapeAssText(w)}`;
        });
        osFormatted = joinWrappedWordFragments(osWords, wordFrags, osMaxWidthPx, osTargetCssPx);
      } else if (onScreenTextStyle === "ae-crimson-halo") {
        osFormatted = formatOsCrimsonBody();
      }

      emitSoftGlowAndShadow({
        startSec: relStart,
        endSec: relEnd,
        glowStyleName: "OnScreenGlow",
        mainStyleName: useCustomOsBox ? "OnScreenUnboxed" : "OnScreen",
        prefixTags: osPrefix,
        formattedBody: osFormatted,
        emitGlow: emitOsGlow,
        emitDarkShadow: useCustomOsBox ? false : emitOsDarkShadow,
        forceGlowColorAss:
          onScreenTextAnimation === "glow" && !osAePalette
            ? getAnimatedGlowColorAss(onScreenTextStyle)
            : undefined,
        isBoxBase: useCustomOsBox ? false : osIsBox,
        boxCoreColorAss: osBaseHex,
        posXY: osMoveCoords ? null : { x: osPosX, y: osPosY },
        moveCoords: osMoveCoords,
        forceCoreLayer: useCustomOsBox ? 4 : undefined,
      });
    }
  }

  const totalClipDur = Math.max(0.5, clipEnd - clipStart);

  // Top Hook Banner (Gaming Mode — Layer 11 animated vector box + Layer 12 text, or static drawbox when animation === 'none')
  const resolvedHookBanner = resolveGamingHookBannerConfig(gamingHookBanner);
  if (resolvedHookBanner.enabled && resolvedHookBanner.text.trim()) {
    const win = getGamingHookBannerWindow(resolvedHookBanner, totalClipDur);
    const winDur = win.end - win.start;
    if (winDur >= 0.05) {
      const ghMetrics = computeGamingHookBannerMetrics({
        width: outW,
        height: outH,
        cfg: resolvedHookBanner,
      });
      if (ghMetrics.lines.length > 0) {
        const rawX = Math.round(ghMetrics.bannerX);
        const rawY = Math.round(ghMetrics.bannerY);
        const rawW = Math.max(2, Math.round(ghMetrics.bannerW));
        const rawH = Math.max(2, Math.round(ghMetrics.bannerH));
        const assAlign =
          resolvedHookBanner.textAlign === "left"
            ? 4
            : resolvedHookBanner.textAlign === "right"
            ? 6
            : 5;
        const hookColorTag = `${hexToAssBgr(resolvedHookBanner.textColor, 0).replace(/^&H00/, "&H")}&`;
        const hookBgTag = `${hexToAssBgr(resolvedHookBanner.backgroundColor, 0).replace(/^&H00/, "&H")}&`;
        const hookFontTags =
          resolvedHookBanner.fontFamily === "Barlow Condensed"
            ? resolvedHookBanner.fontWeight === "semibold"
              ? "\\fnBarlow Condensed SemiBold\\b0"
              : "\\fnBarlow Condensed\\b1"
            : resolvedHookBanner.fontFamily === "Poppins"
            ? resolvedHookBanner.fontWeight === "semibold"
              ? "\\fnPoppins SemiBold\\b0"
              : "\\fnPoppins\\b1"
            : resolvedHookBanner.fontFamily === "Bebas Neue"
            ? "\\fnBebas Neue\\b0"
            : resolvedHookBanner.fontFamily === "Noto Sans"
            ? "\\fnNoto Sans\\b1"
            : "\\fnLiberation Sans\\b1";
        const startAss = formatAssTime(win.start);
        const endAss = formatAssTime(win.end);
        const anim = resolvedHookBanner.animation;

        const hookAssFontPx =
          ghMetrics.fontPx * getAssFontEmScale(resolvedHookBanner.fontFamily);

        if (anim === "none") {
          ghMetrics.lines.forEach((lineText, li) => {
            const lineY = ghMetrics.lineCentersY[li];
            lines.push(
              `Dialogue: 12,${startAss},${endAss},GamingHook,,0,0,0,,{\\an${assAlign}\\q2\\pos(${ghMetrics.anchorX.toFixed(1)},${lineY.toFixed(1)})${hookFontTags}\\fs${hookAssFontPx.toFixed(1)}\\fsp${ghMetrics.letterSpacingPx.toFixed(2)}\\1c${hookColorTag}\\bord0\\shad0}${escapeAssText(lineText)}`
            );
          });
        } else {
          const inSec = Math.min(resolvedHookBanner.animationDuration, winDur * 0.45);
          const inMs = Math.max(80, Math.round(inSec * 1000));
          const hasCustomEnd = win.end < totalClipDur - 0.05;
          const outFadeMs = hasCustomEnd ? Math.min(160, Math.round(winDur * 220)) : 0;
          const rectDraw = `m 0 0 l ${rawW} 0 ${rawW} ${rawH} 0 ${rawH}`;

          let boxAssTags = "";
          if (anim === "slide-down" || anim === "kinetic-pulse") {
            const slideOffset = Math.max(24, Math.round(rawH * 1.05));
            boxAssTags = `\\an7\\move(${rawX},${rawY - slideOffset},${rawX},${rawY},0,${inMs})\\p1\\1c${hookBgTag}\\bord0\\shad0\\fad(${Math.round(inMs * 0.35)},${outFadeMs})`;
          } else if (anim === "pop-slam") {
            const boxCx = (rawX + rawW / 2).toFixed(1);
            const boxCy = (rawY + rawH / 2).toFixed(1);
            const tPopPeak = Math.round(inMs * 0.72);
            boxAssTags = `\\an5\\pos(${boxCx},${boxCy})\\p1\\1c${hookBgTag}\\bord0\\shad0\\fad(${Math.round(inMs * 0.3)},${outFadeMs})\\fscx90\\fscy82\\t(0,${tPopPeak},\\fscx102\\fscy103)\\t(${tPopPeak},${inMs},\\fscx100\\fscy100)`;
          } else if (anim === "wipe-reveal") {
            const wClipX = Math.max(0, Math.min(outW, rawX));
            const wClipY = Math.max(0, Math.min(outH, rawY));
            const wClipR = Math.max(wClipX, Math.min(outW, rawX + rawW));
            const wClipB = Math.max(wClipY, Math.min(outH, rawY + rawH));
            boxAssTags = `\\an7\\pos(${rawX},${rawY})\\p1\\1c${hookBgTag}\\bord0\\shad0\\fad(${Math.round(inMs * 0.25)},${outFadeMs})\\clip(${wClipX},${wClipY},${wClipX},${wClipB})\\t(0,${inMs},\\clip(${wClipX},${wClipY},${wClipR},${wClipB}))`;
          } else {
            // fade-rise
            boxAssTags = `\\an7\\pos(${rawX},${rawY})\\p1\\1c${hookBgTag}\\bord0\\shad0\\fad(${Math.round(inMs * 0.75)},${outFadeMs})`;
          }

          lines.push(
            `Dialogue: 11,${startAss},${endAss},GamingHook,,0,0,0,,{${boxAssTags}}${rectDraw}{\\p0}`
          );

          let pulseTags = "";
          if (anim === "kinetic-pulse") {
            const winMs = Math.round(winDur * 1000);
            for (let tPulse = inMs + 150; tPulse + 420 <= winMs; tPulse += 2400) {
              pulseTags += `\\t(${tPulse},${tPulse + 210},\\fscx105\\fscy105)\\t(${tPulse + 210},${tPulse + 420},\\fscx100\\fscy100)`;
            }
          }

          ghMetrics.lines.forEach((lineText, li) => {
            const lineY = ghMetrics.lineCentersY[li];
            const anchorXStr = ghMetrics.anchorX.toFixed(1);
            const lineYStr = lineY.toFixed(1);
            let textAnimTags = "";

            if (anim === "slide-down" || anim === "kinetic-pulse") {
              const slideOffset = Math.max(24, Math.round(rawH * 1.05));
              const tDelay = Math.round(inMs * 0.14);
              const tFadeEnd = Math.max(tDelay + 40, Math.round(inMs * 0.58));
              textAnimTags = `\\move(${anchorXStr},${(lineY - slideOffset).toFixed(1)},${anchorXStr},${lineYStr},0,${inMs})\\fad(0,${outFadeMs})\\alpha&HFF&\\t(${tDelay},${tFadeEnd},\\alpha&H00&)${pulseTags}`;
            } else if (anim === "pop-slam") {
              const tDelay = Math.round(inMs * 0.08);
              const tFadeEnd = Math.max(tDelay + 40, Math.round(inMs * 0.45));
              const tPeak = Math.max(tDelay + 60, Math.round(inMs * 0.76));
              textAnimTags = `\\pos(${anchorXStr},${lineYStr})\\fad(0,${outFadeMs})\\alpha&HFF&\\fscx124\\fscy124\\blur4\\t(${tDelay},${tFadeEnd},\\alpha&H00&\\blur0)\\t(${tDelay},${tPeak},\\fscx96\\fscy96)\\t(${tPeak},${inMs},\\fscx100\\fscy100)`;
            } else if (anim === "wipe-reveal") {
              const tDelay = Math.round(inMs * 0.18);
              const tFadeEnd = Math.max(tDelay + 40, Math.round(inMs * 0.68));
              textAnimTags = `\\move(${anchorXStr},${(lineY + 6).toFixed(1)},${anchorXStr},${lineYStr},${tDelay},${inMs})\\fad(0,${outFadeMs})\\alpha&HFF&\\t(${tDelay},${tFadeEnd},\\alpha&H00&)\\clip(0,0,0,${outH})\\t(0,${inMs},\\clip(0,0,${outW},${outH}))`;
            } else {
              // fade-rise
              const tDelay = Math.round(inMs * 0.1);
              const risePx = Math.max(8, Math.round(rawH * 0.24));
              textAnimTags = `\\move(${anchorXStr},${(lineY + risePx).toFixed(1)},${anchorXStr},${lineYStr},${tDelay},${inMs})\\fad(0,${outFadeMs})\\alpha&HFF&\\t(${tDelay},${inMs},\\alpha&H00&)`;
            }

            lines.push(
              `Dialogue: 12,${startAss},${endAss},GamingHook,,0,0,0,,{\\an${assAlign}\\q2${textAnimTags}${hookFontTags}\\fs${hookAssFontPx.toFixed(1)}\\fsp${ghMetrics.letterSpacingPx.toFixed(2)}\\1c${hookColorTag}\\bord0\\shad0}${escapeAssText(lineText)}`
            );
          });
        }
      }
    }
  }

  if (pinnedTag && pinnedTag.trim()) {
    lines.push(
      `Dialogue: 2,${formatAssTime(0)},${formatAssTime(totalClipDur)},PinnedTag,,0,0,0,,{\\fad(180,150)}${escapeAssText(pinnedTag.trim().toUpperCase())}`
    );
  }

  if (watermark?.enabled && watermark.type === "text" && watermark.text?.trim()) {
    const wmText = watermark.text.trim();
    const { xPct, yPct } = resolveWatermarkCoords(watermark);
    if (watermark.position && watermark.position !== "custom") {
      lines.push(
        `Dialogue: 4,${formatAssTime(0)},${formatAssTime(totalClipDur)},Watermark,,0,0,0,,${escapeAssText(wmText)}`
      );
    } else {
      // Match CSS `left: x%; top: y%; transform: translate(-x%, -y%)` without artificial edge clamp
      const estW = Math.min(outW * 0.96, Math.max(targetCssWmFontPx, wmText.length * targetCssWmFontPx * 0.62));
      const estH = targetCssWmFontPx * 1.15;
      const cx = (outW - estW) * (xPct / 100) + estW / 2;
      const cy = (outH - estH) * (yPct / 100) + estH / 2;
      lines.push(
        `Dialogue: 4,${formatAssTime(0)},${formatAssTime(totalClipDur)},Watermark,,0,0,0,,{\\an5\\pos(${cx.toFixed(1)},${cy.toFixed(1)})}${escapeAssText(wmText)}`
      );
    }
  }

  // Independent creator signature text overlay (separate from captions & watermark)
  const sigArg = opts.signature;
  if (sigArg?.enabled && sigArg.type === "text" && sigArg.text?.trim()) {
    const sigText = sigArg.text.trim();
    const sigCoords = resolveSignatureCoordsPct(sigArg);
    const sigScale = clamp(Number(sigArg.scale ?? 1), 0.2, 3.0);
    const sigOpacity = clamp(Number(sigArg.opacity ?? 0.85), 0.1, 1.0);
    const sigAlpha = Math.round((1 - sigOpacity) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
    const sigColorBgr = hexToAssBgr(sigArg.color || "#FFFFFF");
    const sigFontName =
      sigArg.fontStyle === "serif" || sigArg.fontStyle === "script"
        ? "Liberation Serif"
        : sigArg.fontStyle === "mono"
        ? "Liberation Mono"
        : "Noto Sans";
    const sigItalic = sigArg.fontStyle === "script" || sigArg.fontStyle === "serif" ? "\\i1" : "\\i0";
    const sigBold = sigArg.fontStyle === "bold" || sigArg.fontStyle === "script" ? "\\b1" : "\\b0";
    const sigFs = Math.max(12, Math.round(outW * 0.056 * sigScale));
    const sigStartSec = clamp(Number(sigArg.startTime ?? 0), 0, Math.max(0, totalClipDur - 0.1));
    const sigEndSec =
      !sigArg.duration || sigArg.duration <= 0
        ? totalClipDur
        : Math.min(totalClipDur, sigStartSec + Math.max(0.2, sigArg.duration));
    if (sigEndSec > sigStartSec + 0.05) {
      const estW = Math.min(outW * 0.94, Math.max(sigFs, sigText.length * sigFs * 0.56));
      const estH = sigFs * 1.15;
      const scx = (outW - estW) * (sigCoords.xPct / 100) + estW / 2;
      const scy = (outH - estH) * (sigCoords.yPct / 100) + estH / 2;
      lines.push(
        `Dialogue: 5,${formatAssTime(sigStartSec)},${formatAssTime(sigEndSec)},Signature,,0,0,0,,{\\an5\\pos(${scx.toFixed(1)},${scy.toFixed(1)})\\fn${sigFontName}\\fs${sigFs}${sigItalic}${sigBold}\\1c${sigColorBgr}\\1a&H${sigAlpha}&\\3a&H${sigAlpha}&}${escapeAssText(sigText)}`
      );
    }
  }

  if (endingEffect && endingEffect !== "none" && endingEffect !== "skull" && totalClipDur >= 2.2) {
    const endingFreezeDur = getEndingFreezeDurationSec(
      endingEffect,
      totalClipDur,
      skullConfig?.freezeDurationSec
    );
    const fxStart = Math.max(0.2, totalClipDur - Math.max(0.5, endingFreezeDur));
    const hasEmoji = Boolean(endingEmoji && endingEmoji.trim());
    if (true) {
      const stampText =
        endingEffect === "busted"
          ? "busted"
          : endingEffect === "wasted"
          ? "wasted"
          : "TO BE CONTINUED";
      const stampCol =
        endingEffect === "busted"
          ? "&H00EAECEF&"
          : endingEffect === "wasted"
          ? "&H004A4AEF&"
          : "&H004DD3FC&";
      const stampY = Math.round(outH * (hasEmoji ? 0.58 : 0.53));
      const emojiY = Math.round(outH * 0.46);
      const stampStyleName = endingEffect === "tbc" ? "ViralStampTbc" : "ViralStamp";
      lines.push(
        `Dialogue: 3,${formatAssTime(fxStart)},${formatAssTime(totalClipDur)},${stampStyleName},,0,0,0,,{\\pos(${centerX},${stampY})\\c${stampCol}\\fscx175\\fscy175\\blur5\\alpha&H99&\\t(0,160,\\fscx100\\fscy100\\blur0\\alpha&H00&)}${escapeAssText(stampText)}`
      );
      if (hasEmoji) {
        lines.push(
          `Dialogue: 3,${formatAssTime(fxStart)},${formatAssTime(totalClipDur)},ViralStamp,,0,0,0,,{\\fnNoto Color Emoji\\fs${Math.round(92 * scaleFactor)}\\1c&H00FFFFFF&\\bord0\\shad0\\pos(${centerX},${emojiY})\\fscx70\\fscy70\\t(0,140,\\fscx110\\fscy110)\\t(140,220,\\fscx100\\fscy100)}${escapeAssText(endingEmoji.trim())}`
        );
      }
    }
  }

  const getSpeedViralAssStyle = (
    word: string,
    wordIdx: number,
    beatIdxVal: number,
    totalWords: number,
    emphasisLower: string | undefined,
    beatRaw: string
  ): { color: string; italic: boolean } => {
    const trimmed = word.trim();
    const rawLower = trimmed.toLowerCase();
    const clean = rawLower.replace(/[^a-z0-9*']/gi, "");
    const isCalloutBeat = beatRaw.trim().startsWith("*") || beatRaw.trim().startsWith("[");
    if (isCalloutBeat || trimmed.startsWith("*") || trimmed.endsWith("*") || trimmed.startsWith("[")) {
      return { color: "&H00FFE500", italic: true }; // Electric Cyan #00E5FF
    }
    if (
      /\*/.test(trimmed) ||
      /^(fuck|fucking|shit|bitch|ass|hell|damn|stop|die|dead|dying|wasted|busted|kill|killed|crash|cops|police|fire|rage|crazy|wtf|no+|bruh)$/i.test(
        clean
      )
    ) {
      return { color: "&H002A2AFF", italic: false }; // Crimson Red #FF2A2A
    }
    const isConnector = /^(i|im|i'm|a|an|the|this|that|you|your|you're|my|me|we|us|to|in|on|at|of|for|and|or|but|so|is|are|was|be|it|it's|bro|see|now|here|get|got)$/i.test(
      clean
    );
    const isExclaim = /!{2,}|\?!/.test(trimmed);
    const isEmphWord = Boolean(emphasisLower && (clean === emphasisLower || rawLower.includes(emphasisLower)));
    const isPunchWord =
      isEmphWord ||
      isExclaim ||
      /^(car|vehicle|going|sorry|money|win|clutch|god|nah|need|give|lie|slow|fast|gone|wait|look|run|watch|real|huge|insane)$/i.test(
        clean
      );
    if (isPunchWord) {
      if (isExclaim && !/^(no|oh|god|nah)/i.test(clean)) {
        return { color: "&H0044FF22", italic: false }; // Neon Green #22FF44
      }
      return {
        color: (beatIdxVal + wordIdx) % 2 === 0 ? "&H0044FF22" : "&H0000E6FF", // Green / Gold Yellow #FFE600
        italic: false,
      };
    }
    if (!isConnector && totalWords >= 2 && wordIdx === totalWords - 1) {
      return {
        color: beatIdxVal % 2 === 0 ? "&H0000E6FF" : "&H0044FF22",
        italic: false,
      };
    }
    return { color: "&H00FFFFFF", italic: false };
  };

  if (
    style !== "none" ||
    animation === "neon-outline" ||
    animation === "cinematic-neon" ||
    animation === "cinematic-glow"
  ) {
    if (animation === "cinematic-neon") {
      const backdropCfg = resolveNeonOutlineConfig(neonOutlineConfig, "cinematic-neon");
      if (backdropCfg.cinematicBackdrop) {
        const bInt = clamp(backdropCfg.backdropIntensity, 0.2, 1.0);
        const clipEndStr = formatAssTime(totalClipDur);
        void clipEndStr;
        // Floating ember particles drifting upward smoothly (lightweight blur2 specks; smoky dark orange/red atmosphere runs in FFmpeg filtergraph)
        const emberSpecs = [
          { xPct: 0.14, yPct: 0.84, sz: 4, col: "&H3C92FB&", period: 4.1, phase: 0.0 },
          { xPct: 0.26, yPct: 0.72, sz: 3, col: "&H1673F9&", period: 3.7, phase: 1.1 },
          { xPct: 0.37, yPct: 0.82, sz: 5, col: "&H4444EF&", period: 4.7, phase: 0.5 },
          { xPct: 0.49, yPct: 0.76, sz: 3, col: "&H74BAFD&", period: 3.9, phase: 1.9 },
          { xPct: 0.61, yPct: 0.88, sz: 4, col: "&H1673F9&", period: 4.4, phase: 0.8 },
          { xPct: 0.73, yPct: 0.68, sz: 3, col: "&H3C92FB&", period: 3.6, phase: 2.1 },
          { xPct: 0.85, yPct: 0.80, sz: 5, col: "&H2626DC&", period: 4.5, phase: 0.3 },
          { xPct: 0.21, yPct: 0.44, sz: 3, col: "&H1673F9&", period: 4.2, phase: 1.4 },
          { xPct: 0.69, yPct: 0.46, sz: 4, col: "&H3C92FB&", period: 4.0, phase: 0.7 },
          { xPct: 0.82, yPct: 0.38, sz: 4, col: "&H74BAFD&", period: 4.6, phase: 2.0 },
        ];
        const emberAlphaHex = Math.max(0, Math.min(255, Math.round((1 - bInt * 0.82) * 255)))
          .toString(16)
          .padStart(2, "0")
          .toUpperCase();
        const driftPx = Math.round(outH * 0.12);
        const driftX = Math.round(outW * 0.02);
        for (const em of emberSpecs) {
          for (let t0 = -em.phase; t0 < totalClipDur; t0 += em.period) {
            const s = Math.max(0, t0);
            const e = Math.min(totalClipDur, t0 + em.period);
            if (e - s < 0.4) continue;
            const x1 = Math.round(outW * em.xPct);
            const y1 = Math.round(outH * em.yPct);
            const x2 = x1 + driftX;
            const y2 = Math.max(10, y1 - driftPx);
            const sz = Math.max(3, Math.round(em.sz * Math.min(outW, outH) / 680));
            const r = (sz * 0.55).toFixed(2);
            const k = (sz * 0.55 * 0.55228).toFixed(2);
            const circlePath = `m 0 -${r} b ${k} -${r} ${r} -${k} ${r} 0 b ${r} ${k} ${k} ${r} 0 ${r} b -${k} ${r} -${r} ${k} -${r} 0 b -${r} -${k} -${k} -${r} 0 -${r}`;
            lines.push(
              `Dialogue: 0,${formatAssTime(s)},${formatAssTime(e)},NeonBase,,0,0,0,,{\\an5\\move(${x1},${y1},${x2},${y2})\\fad(320,420)\\p1\\bord0\\shad0\\blur2.4\\1c${em.col}\\1a&H${emberAlphaHex}&}${circlePath}{\\p0}`
            );
          }
        }
      }
    }

    let lastSingleWordEnd = 0;
    const reactionPalette = ["&H005EE522", "&H004444EF", "&H0015CCFA", "&H00F8BD38"];
    let beatPaletteIdx = 0;
    let cgBeatIdx = 0;
    const isDualLineAnim =
      animation === "neon-outline" ||
      animation === "cinematic-neon" ||
      animation === "cinematic-glow";
    const effectiveCaptions = applyMaxWordsToCaptionBeats(captions, {
      captionMode: mode,
      captionMaxWords,
      splitSingleWordBeats: isDualLineAnim,
    });
    for (const rawBeat of effectiveCaptions) {
      const beat: CaptionBeat = censorProfanity
        ? {
            ...rawBeat,
            text: maskProfanityText(rawBeat.text),
            words: rawBeat.words?.map((w) => ({ ...w, word: maskProfanityText(w.word) })),
          }
        : rawBeat;
      const adjStart = beat.start + offset;
      const adjEnd = beat.end + offset;
      if (adjEnd <= clipStart || adjStart >= clipEnd) continue;
      const relStart = Math.max(0, adjStart - clipStart);
      let relEnd = Math.min(clipEnd - clipStart, adjEnd - clipStart);
      if (endingEffect && endingEffect !== "none" && endingEffect !== "skull" && totalClipDur >= 2.2) {
        const endingFreezeDur = getEndingFreezeDurationSec(
          endingEffect,
          totalClipDur,
          skullConfig?.freezeDurationSec
        );
        const stampStart = Math.max(0.2, totalClipDur - Math.max(0.5, endingFreezeDur));
        if (relStart >= stampStart - 0.04) continue;
        relEnd = Math.min(relEnd, stampStart);
      }
      const beatDurSec = relEnd - relStart;
      if (beatDurSec < 0.06) continue;

      const getDualLineFontTags = (ff: string, fw: string): string => {
        if (fw === "semibold") {
          if (ff === "Poppins") return "\\fnPoppins SemiBold\\b0";
          if (ff === "Barlow Condensed") return "\\fnBarlow Condensed SemiBold\\b0";
        }
        const b = fw === "medium" ? 0 : 1;
        return `\\fn${ff}\\b${b}`;
      };

      if (animation === "neon-outline") {
        const neonCfg = resolveNeonOutlineConfig(neonOutlineConfig);
        const { line1, line2 } = splitBeatIntoTwoLines(beat);
        if (!line1 && !line2) continue;

        const metrics = computeNeonOutlineMetrics({
          width: outW,
          height: outH,
          cfg: neonCfg,
          captionSize: size,
          line1,
          line2,
        });

        const rawBeatDur = Math.max(0.2, adjEnd - adjStart);
        const tl = getNeonOutlineTimeline(rawBeatDur, neonCfg);
        const clipOffsetIntoBeat = Math.max(0, clipStart - adjStart);
        const dialogueStart = Math.max(0, relStart);
        const dialogueEnd = Math.min(
          Math.max(0.05, clipEnd - clipStart),
          relStart + Math.max(0.05, tl.eEnd - clipOffsetIntoBeat)
        );
        if (dialogueEnd - dialogueStart < 0.04) continue;

        const groupCenterY = hasCustomCaptionY
          ? Math.round(outH * (clamp(captionY!, 5, 95) / 100))
          : hasCustomCaptionX
          ? Math.round(outH * (defaultCapY / 100))
          : position === "top"
          ? Math.round(outH * 0.12 + metrics.totalHeight / 2)
          : position === "bottom"
          ? Math.round(outH - outH * 0.12 - metrics.totalHeight / 2)
          : customSplitY ?? Math.round(outH / 2);

        const topY = groupCenterY - metrics.totalHeight / 2;
        const y1 = topY + metrics.l1BlockHeight / 2;
        const y2 =
          topY +
          metrics.l1BlockHeight +
          (metrics.l1BlockHeight > 0 && metrics.l2BlockHeight > 0 ? metrics.lineSpacingPx : 0) +
          metrics.l2BlockHeight / 2;

        const toAssColorTag = (hex: string) => `${hexToAssBgr(hex, 0).replace(/^&H00/, "&H")}&`;
        const alphaByteHex = (op01: number) =>
          Math.max(0, Math.min(255, Math.round((1 - op01) * 255)))
            .toString(16)
            .padStart(2, "0")
            .toUpperCase();

        const fontTags = getDualLineFontTags(neonCfg.fontFamily, neonCfg.fontWeight);
        const c1Ass = toAssColorTag(neonCfg.textColor);
        const c2Ass = toAssColorTag(neonCfg.outlineColor);

        const emitNeonAssLine = (params: {
          subLines: string[];
          yPos: number;
          fontPx: number;
          letterPx: number;
          isSolid: boolean;
          colorAss: string;
          phaseStartSec: number;
          phaseEndSec: number;
        }) => {
          const { subLines, yPos, fontPx, letterPx, isSolid, colorAss, phaseStartSec, phaseEndSec } =
            params;
          if (subLines.length === 0) return;

          const allChars = Array.from(subLines.join(""));
          const nChars = Math.max(1, allChars.length);
          const phaseSpan = Math.max(0.05, phaseEndSec - phaseStartSec);

          const buildSubCharTimedText = (
            sub: string,
            startCharIdx: number,
            layerKind: "shadow" | "wide" | "inner" | "core"
          ): string => {
            let charIdx = startCharIdx;
            const glowPrimaryOp =
              layerKind === "wide"
                ? clamp(0.46 * neonCfg.glowIntensity, 0.1, 0.72)
                : clamp(0.86 * neonCfg.glowIntensity, 0.18, 0.96);
            const glowBorderOp =
              layerKind === "wide"
                ? clamp((isSolid ? 0.52 : 0.62) * neonCfg.glowIntensity, 0.12, 0.78)
                : clamp((isSolid ? 0.88 : 0.94) * neonCfg.glowIntensity, 0.2, 0.98);
            const glow1aHex = alphaByteHex(glowPrimaryOp);
            const glow3aHex = alphaByteHex(glowBorderOp);

            return Array.from(sub)
              .map((ch) => {
                const idx = charIdx++;
                const startFrac = neonCfg.progressiveReveal ? (idx / nChars) * 0.68 : 0;
                const endFrac = neonCfg.progressiveReveal ? startFrac + 0.34 : 1.0;

                const cStartMs = Math.max(
                  0,
                  Math.round((phaseStartSec + startFrac * phaseSpan - clipOffsetIntoBeat) * 1000)
                );
                const cEndMs = Math.max(
                  cStartMs + 25,
                  Math.round((phaseStartSec + endFrac * phaseSpan - clipOffsetIntoBeat) * 1000)
                );
                const exitStartMs = Math.max(
                  cEndMs + 10,
                  Math.round((tl.eStart - clipOffsetIntoBeat) * 1000)
                );
                const exitEndMs = Math.max(
                  exitStartMs + 40,
                  Math.round((tl.eEnd - clipOffsetIntoBeat) * 1000)
                );

                const escapedCh = escapeAssText(ch);
                if (layerKind === "shadow") {
                  if (isSolid) {
                    return `{\\1a&HFF&\\3a&HFF&\\t(${cStartMs},${cEndMs},\\1a&H34&\\3a&H42&)\\t(${exitStartMs},${exitEndMs},\\1a&HFF&\\3a&HFF&)}${escapedCh}`;
                  }
                  return `{\\1a&HFF&\\3a&HFF&\\t(${cStartMs},${cEndMs},\\3a&H40&)\\t(${exitStartMs},${exitEndMs},\\3a&HFF&)}${escapedCh}`;
                }
                if (layerKind !== "core") {
                  if (isSolid) {
                    return `{\\1a&HFF&\\3a&HFF&\\t(${cStartMs},${cEndMs},\\1a&H${glow1aHex}&\\3a&H${glow3aHex}&)\\t(${exitStartMs},${exitEndMs},\\1a&HFF&\\3a&HFF&)}${escapedCh}`;
                  }
                  // Hollow glow: keep interior strictly transparent (\1a&HFF&)
                  return `{\\1a&HFF&\\3a&HFF&\\t(${cStartMs},${cEndMs},\\3a&H${glow3aHex}&)\\t(${exitStartMs},${exitEndMs},\\3a&HFF&)}${escapedCh}`;
                }

                if (isSolid) {
                  return `{\\1a&HFF&\\t(${cStartMs},${cEndMs},\\1a&H00&)\\t(${exitStartMs},${exitEndMs},\\1a&HFF&)}${escapedCh}`;
                }
                // Hollow core stroke: interior strictly transparent (\1a&HFF&)
                return `{\\1a&HFF&\\3a&HFF&\\t(${cStartMs},${cEndMs},\\3a&H00&)\\t(${exitStartMs},${exitEndMs},\\3a&HFF&)}${escapedCh}`;
              })
              .join("");
          };

          const neonAssFontPx = fontPx * getAssFontEmScale(neonCfg.fontFamily);
          const lineH = fontPx * 1.12;
          const blockTopY = yPos - (subLines.length * lineH) / 2;
          const hasGlow =
            neonCfg.neonGlow && neonCfg.glowIntensity > 0.01 && metrics.glowRadiusPx > 0.1;

          let charCursor = 0;
          subLines.forEach((sub, sIdx) => {
            const subCenterY = Math.round(blockTopY + (sIdx + 0.5) * lineH);
            const baseTags = `\\an5\\q2\\pos(${capCenterX},${subCenterY})${fontTags}\\fs${neonAssFontPx.toFixed(1)}\\fsp${letterPx.toFixed(2)}\\1c${colorAss}\\3c${colorAss}\\shad0`;

            if (hasGlow) {
              const sOffY = Math.max(2, Math.round(3 * metrics.resScale));
              const shadowTags = `\\an5\\q2\\pos(${capCenterX},${subCenterY + sOffY})${fontTags}\\fs${neonAssFontPx.toFixed(1)}\\fsp${letterPx.toFixed(2)}\\1c&H000000&\\3c&H000000&\\bord${Math.max(1.0, (isSolid ? 1.2 : metrics.strokePx + 0.8) * metrics.resScale).toFixed(2)}\\blur${Math.max(4.0, Math.min(18.0, 8.0 * metrics.resScale)).toFixed(1)}\\shad0`;
              lines.push(
                `Dialogue: 0,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${shadowTags}}${buildSubCharTimedText(sub, charCursor, "shadow")}`
              );

              const wideBord = isSolid
                ? Math.max(1.6, metrics.glowRadiusPx * 0.2)
                : Math.max(metrics.strokePx + 1.4, metrics.strokePx + metrics.glowRadiusPx * 0.18);
              const wideBlur = Math.max(8.0, Math.min(46.0, metrics.glowRadiusPx * 1.85));
              const innerBord = isSolid
                ? Math.max(0.7, metrics.glowRadiusPx * 0.08)
                : Math.max(metrics.strokePx + 0.6, metrics.strokePx + metrics.glowRadiusPx * 0.08);
              const innerBlur = Math.max(3.0, Math.min(18.0, metrics.glowRadiusPx * 0.65));
              lines.push(
                `Dialogue: 1,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${baseTags}\\bord${wideBord.toFixed(2)}\\blur${wideBlur.toFixed(1)}}${buildSubCharTimedText(sub, charCursor, "wide")}`
              );
              lines.push(
                `Dialogue: 2,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${baseTags}\\bord${innerBord.toFixed(2)}\\blur${innerBlur.toFixed(1)}}${buildSubCharTimedText(sub, charCursor, "inner")}`
              );
            }

            const mainBord = isSolid ? 0 : metrics.strokePx;
            lines.push(
              `Dialogue: ${hasGlow ? 3 : 0},${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${baseTags}\\bord${mainBord.toFixed(2)}}${buildSubCharTimedText(sub, charCursor, "core")}`
            );
            charCursor += Array.from(sub).length;
          });
        };

        if (metrics.l1Lines.length > 0) {
          emitNeonAssLine({
            subLines: metrics.l1Lines,
            yPos: y1,
            fontPx: metrics.l1FontPx,
            letterPx: metrics.l1LetterSpacingPx,
            isSolid: neonCfg.solidFirstLine,
            colorAss: c1Ass,
            phaseStartSec: tl.bStart,
            phaseEndSec: tl.bEnd,
          });
        }

        if (metrics.l2Lines.length > 0) {
          emitNeonAssLine({
            subLines: metrics.l2Lines,
            yPos: y2,
            fontPx: metrics.l2FontPx,
            letterPx: metrics.l2LetterSpacingPx,
            isSolid: !neonCfg.outlinedSecondLine,
            colorAss: c2Ass,
            phaseStartSec: tl.cStart,
            phaseEndSec: tl.cEnd,
          });
        }

        continue;
      }

      if (animation === "cinematic-neon") {
        const neonCfg = resolveNeonOutlineConfig(neonOutlineConfig, "cinematic-neon");
        const { line1, line2 } = splitBeatIntoTwoLines(beat);
        if (!line1 && !line2) continue;

        const metrics = computeNeonOutlineMetrics({
          width: outW,
          height: outH,
          cfg: neonCfg,
          captionSize: size,
          line1,
          line2,
          preset: "cinematic-neon",
        });

        const tl = getCinematicNeonWordTimeline({
          beatStart: adjStart,
          beatEnd: adjEnd,
          words: beat.words?.map((w) => ({
            ...w,
            start: w.start + offset,
            end: w.end + offset,
          })),
          l1Lines: metrics.l1Lines,
          l2Lines: metrics.l2Lines,
          cfg: neonCfg,
        });

        const clipOffsetIntoBeat = Math.max(0, clipStart - adjStart);
        const dialogueStart = Math.max(0, relStart);
        const dialogueEnd = Math.min(
          Math.max(0.05, clipEnd - clipStart),
          relStart + Math.max(0.05, tl.exitEnd - clipOffsetIntoBeat)
        );
        if (dialogueEnd - dialogueStart < 0.04) continue;

        const groupCenterY = hasCustomCaptionY
          ? Math.round(outH * (clamp(captionY!, 5, 95) / 100))
          : hasCustomCaptionX
          ? Math.round(outH * (defaultCapY / 100))
          : position === "top"
          ? Math.round(outH * 0.12 + metrics.totalHeight / 2)
          : position === "bottom"
          ? Math.round(outH - outH * 0.12 - metrics.totalHeight / 2)
          : customSplitY ?? Math.round(outH / 2);

        const topY = groupCenterY - metrics.totalHeight / 2;
        const y1 = topY + metrics.l1BlockHeight / 2;
        const y2 =
          topY +
          metrics.l1BlockHeight +
          (metrics.l1BlockHeight > 0 && metrics.l2BlockHeight > 0 ? metrics.lineSpacingPx : 0) +
          metrics.l2BlockHeight / 2;

        const toAssColorTag = (hex: string) => `${hexToAssBgr(hex, 0).replace(/^&H00/, "&H")}&`;
        const alphaByteHex = (op01: number) =>
          Math.max(0, Math.min(255, Math.round((1 - op01) * 255)))
            .toString(16)
            .padStart(2, "0")
            .toUpperCase();

        const fontTags = getDualLineFontTags(neonCfg.fontFamily, neonCfg.fontWeight);
        const c1Ass = toAssColorTag(neonCfg.textColor);
        const c2Ass = toAssColorTag(neonCfg.outlineColor);

        const emitCinematicAssLine = (params: {
          subLines: string[];
          wordWindows: typeof tl.l1Windows;
          yPos: number;
          fontPx: number;
          letterPx: number;
          isSolid: boolean;
          colorAss: string;
        }) => {
          const { subLines, wordWindows, yPos, fontPx, letterPx, isSolid, colorAss } = params;
          if (subLines.length === 0) return;

          const buildSubWordTimedText = (
            sub: string,
            startWordIdx: number,
            layerKind: "wide" | "inner" | "shadow" | "core"
          ): string => {
            let wordIdx = startWordIdx;
            const glowPeakOp =
              layerKind === "wide"
                ? clamp(0.52 * neonCfg.glowIntensity, 0.12, 0.78)
                : clamp(0.92 * neonCfg.glowIntensity, 0.2, 0.98);
            const glowHoldOp =
              layerKind === "wide"
                ? clamp(0.42 * neonCfg.glowIntensity, 0.1, 0.7)
                : clamp(0.8 * neonCfg.glowIntensity, 0.16, 0.92);
            const glowBorderPeakOp =
              layerKind === "wide"
                ? clamp((isSolid ? 0.58 : 0.68) * neonCfg.glowIntensity, 0.15, 0.84)
                : clamp((isSolid ? 0.94 : 0.96) * neonCfg.glowIntensity, 0.22, 0.98);
            const glowBorderHoldOp =
              layerKind === "wide"
                ? clamp((isSolid ? 0.48 : 0.56) * neonCfg.glowIntensity, 0.12, 0.76)
                : clamp((isSolid ? 0.84 : 0.88) * neonCfg.glowIntensity, 0.18, 0.94);
            const g1Peak = alphaByteHex(glowPeakOp);
            const g1Hold = alphaByteHex(glowHoldOp);
            const g3Peak = alphaByteHex(glowBorderPeakOp);
            const g3Hold = alphaByteHex(glowBorderHoldOp);

            const tokens = sub.trim().split(/\s+/).filter(Boolean);
            return tokens
              .map((tok) => {
                const win = wordWindows[wordIdx++];
                const sSec = win ? win.startSec : 0.02;
                const eSec = win ? win.endSec : 0.24;
                const wStartMs = Math.max(0, Math.round((sSec - clipOffsetIntoBeat) * 1000));
                const wEndMs = Math.max(
                  wStartMs + 35,
                  Math.round((eSec - clipOffsetIntoBeat) * 1000)
                );
                const wPeakMs = Math.round(wStartMs + (wEndMs - wStartMs) * 0.62);
                const exitStartMs = Math.max(
                  wEndMs + 10,
                  Math.round((tl.exitStart - clipOffsetIntoBeat) * 1000)
                );
                const exitEndMs = Math.max(
                  exitStartMs + 40,
                  Math.round((tl.exitEnd - clipOffsetIntoBeat) * 1000)
                );
                const escapedW = escapeAssText(tok);

                if (layerKind === "shadow") {
                  return `{\\1a&HFF&\\3a&HFF&\\t(${wStartMs},${wEndMs},\\1a&H14&\\3a&H1C&)\\t(${exitStartMs},${exitEndMs},\\1a&HFF&\\3a&HFF&)}${escapedW}`;
                }

                if (layerKind === "wide" || layerKind === "inner") {
                  if (isSolid) {
                    return `{\\1a&HFF&\\3a&HFF&\\t(${wStartMs},${wPeakMs},\\1a&H${g1Peak}&\\3a&H${g3Peak}&)\\t(${wPeakMs},${wEndMs},\\1a&H${g1Hold}&\\3a&H${g3Hold}&)\\t(${exitStartMs},${exitEndMs},\\1a&HFF&\\3a&HFF&)}${escapedW}`;
                  }
                  return `{\\1a&HFF&\\3a&HFF&\\t(${wStartMs},${wPeakMs},\\3a&H${g3Peak}&)\\t(${wPeakMs},${wEndMs},\\3a&H${g3Hold}&)\\t(${exitStartMs},${exitEndMs},\\3a&HFF&)}${escapedW}`;
                }

                if (isSolid) {
                  return `{\\1a&HFF&\\t(${wStartMs},${wEndMs},\\1a&H00&)\\t(${exitStartMs},${exitEndMs},\\1a&HFF&)}${escapedW}`;
                }
                return `{\\1a&HFF&\\3a&HFF&\\t(${wStartMs},${wEndMs},\\3a&H00&)\\t(${exitStartMs},${exitEndMs},\\3a&HFF&)}${escapedW}`;
              })
              .join(" ");
          };

          const cinAssFontPx = fontPx * getAssFontEmScale(neonCfg.fontFamily);
          const lineH = fontPx * 1.08;
          const blockTopY = yPos - (subLines.length * lineH) / 2;
          const hasGlow =
            neonCfg.neonGlow && neonCfg.glowIntensity > 0.01 && metrics.glowRadiusPx > 0.1;

          let wordCursor = 0;
          subLines.forEach((sub, sIdx) => {
            const subCenterY = Math.round(blockTopY + (sIdx + 0.5) * lineH);
            const baseTags = `\\an5\\q2\\pos(${capCenterX},${subCenterY})${fontTags}\\fs${cinAssFontPx.toFixed(1)}\\fsp${letterPx.toFixed(2)}\\1c${colorAss}\\3c${colorAss}\\shad0`;

            // Deep dark backdrop shadow behind text + glow
            const sOffY = Math.max(2, Math.round(metrics.glowRadiusPx * 0.18));
            const shadowTags = `\\an5\\q2\\pos(${capCenterX},${subCenterY + sOffY})${fontTags}\\fs${cinAssFontPx.toFixed(1)}\\fsp${letterPx.toFixed(2)}\\1c&H000000&\\3c&H000000&\\bord${Math.max(1.4, metrics.glowRadiusPx * 0.09).toFixed(2)}\\blur${Math.max(5.5, metrics.glowRadiusPx * 0.65).toFixed(1)}\\shad0`;
            lines.push(
              `Dialogue: 1,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${shadowTags}}${buildSubWordTimedText(sub, wordCursor, "shadow")}`
            );

            if (hasGlow) {
              const wideBord = isSolid
                ? Math.max(1.8, metrics.glowRadiusPx * 0.22)
                : Math.max(metrics.strokePx + 1.4, metrics.strokePx + metrics.glowRadiusPx * 0.2);
              const wideBlur = Math.max(9.0, Math.min(50.0, metrics.glowRadiusPx * 1.95));
              const innerBord = isSolid
                ? Math.max(0.75, metrics.glowRadiusPx * 0.085)
                : Math.max(metrics.strokePx + 0.6, metrics.strokePx + metrics.glowRadiusPx * 0.085);
              const innerBlur = Math.max(3.2, Math.min(20.0, metrics.glowRadiusPx * 0.7));
              lines.push(
                `Dialogue: 2,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${baseTags}\\bord${wideBord.toFixed(2)}\\blur${wideBlur.toFixed(1)}}${buildSubWordTimedText(sub, wordCursor, "wide")}`
              );
              lines.push(
                `Dialogue: 3,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${baseTags}\\bord${innerBord.toFixed(2)}\\blur${innerBlur.toFixed(1)}}${buildSubWordTimedText(sub, wordCursor, "inner")}`
              );
            }

            const mainBord = isSolid ? 0 : metrics.strokePx;
            lines.push(
              `Dialogue: 4,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${baseTags}\\bord${mainBord.toFixed(2)}}${buildSubWordTimedText(sub, wordCursor, "core")}`
            );
            wordCursor += sub.trim().split(/\s+/).filter(Boolean).length;
          });
        };

        if (metrics.l1Lines.length > 0) {
          emitCinematicAssLine({
            subLines: metrics.l1Lines,
            wordWindows: tl.l1Windows,
            yPos: y1,
            fontPx: metrics.l1FontPx,
            letterPx: metrics.l1LetterSpacingPx,
            isSolid: neonCfg.solidFirstLine,
            colorAss: c1Ass,
          });
        }

        if (metrics.l2Lines.length > 0) {
          emitCinematicAssLine({
            subLines: metrics.l2Lines,
            wordWindows: tl.l2Windows,
            yPos: y2,
            fontPx: metrics.l2FontPx,
            letterPx: metrics.l2LetterSpacingPx,
            isSolid: !neonCfg.outlinedSecondLine,
            colorAss: c2Ass,
          });
        }

        continue;
      }

      if (animation === "cinematic-glow") {
        const cgCfg = resolveCinematicGlowBeatConfig(cinematicGlowConfig, cgBeatIdx++);
        const { line1, line2 } = splitBeatIntoTwoLines(beat);
        if (!line1 && !line2) continue;

        const metrics = computeCinematicGlowMetrics({
          width: outW,
          height: outH,
          cfg: cgCfg,
          captionSize: size,
          line1,
          line2,
        });

        const tl = getCinematicGlowTimeline({
          beatStart: adjStart,
          beatEnd: adjEnd,
          words: beat.words?.map((w) => ({
            ...w,
            start: w.start + offset,
            end: w.end + offset,
          })),
          l1Lines: metrics.l1Lines,
          l2Lines: metrics.l2Lines,
          cfg: cgCfg,
        });

        const clipOffsetIntoBeat = Math.max(0, clipStart - adjStart);
        const dialogueStart = Math.max(0, relStart);
        const dialogueEnd = Math.min(
          Math.max(0.05, clipEnd - clipStart),
          relStart + Math.max(0.05, tl.exitEnd - clipOffsetIntoBeat)
        );
        if (dialogueEnd - dialogueStart < 0.04) continue;

        const groupCenterY = hasCustomCaptionY
          ? Math.round(outH * (clamp(captionY!, 5, 95) / 100))
          : hasCustomCaptionX
          ? Math.round(outH * (defaultCapY / 100))
          : position === "top"
          ? Math.round(outH * 0.12 + metrics.totalHeight / 2)
          : position === "bottom"
          ? Math.round(outH - outH * 0.12 - metrics.totalHeight / 2)
          : customSplitY ?? Math.round(outH / 2);

        const topY = groupCenterY - metrics.totalHeight / 2;
        const y1 = topY + metrics.l1BlockHeight / 2;
        const y2 =
          topY +
          metrics.l1BlockHeight +
          (metrics.l1BlockHeight > 0 && metrics.l2BlockHeight > 0 ? metrics.lineSpacingPx : 0) +
          metrics.l2BlockHeight / 2;

        const toAssColorTag = (hex: string) => `${hexToAssBgr(hex, 0).replace(/^&H00/, "&H")}&`;
        const alphaByteHex = (op01: number) =>
          Math.max(0, Math.min(255, Math.round((1 - clamp(op01, 0, 1)) * 255)))
            .toString(16)
            .padStart(2, "0")
            .toUpperCase();

        const accelStr =
          cgCfg.animationTiming === "linear"
            ? "1"
            : cgCfg.animationTiming === "ease-in-out"
            ? "0.7"
            : "0.42";
        const l1GlowHex = cgCfg.separateGlowPerLine ? cgCfg.line1GlowColor : cgCfg.glowColor;
        const l2GlowHex = cgCfg.separateGlowPerLine ? cgCfg.line2GlowColor : cgCfg.glowColor;
        const hasStroke =
          cgCfg.strokeEnabled && cgCfg.strokeThickness > 0.05 && cgCfg.strokeOpacity > 0.01;
        const strokeColorAss = toAssColorTag(cgCfg.strokeColor);
        const strokeTargetAlphaHex = alphaByteHex(cgCfg.strokeOpacity);
        const shadowColorAss = toAssColorTag(cgCfg.shadowColor);

        const emitCinematicGlowAssLine = (params: {
          lineNum: 1 | 2;
          subLines: string[];
          wordWindows: typeof tl.l1Windows;
          yPos: number;
          fontFamily: string;
          fontPx: number;
          letterPx: number;
          lineColorHex: string;
          glowColorHex: string;
        }) => {
          const {
            lineNum,
            subLines,
            wordWindows,
            yPos,
            fontFamily,
            fontPx,
            letterPx,
            lineColorHex,
            glowColorHex,
          } = params;
          if (subLines.length === 0) return;

          const fontTags = getDualLineFontTags(fontFamily, cgCfg.fontWeight);
          const glowAss = toAssColorTag(glowColorHex);
          const lineColorAss = toAssColorTag(lineColorHex);

          const buildSubTimedWords = (
            sub: string,
            startWordIdx: number,
            layerKind:
              | "ambient-shadow"
              | "cloud-glow"
              | "outer-glow"
              | "inner-glow"
              | "contact-shadow"
              | "core",
            targetOp01: number,
            targetBorderOp01 = 0
          ): string => {
            let wordIdx = startWordIdx;
            const fillHex = alphaByteHex(targetOp01);
            const bordHex = alphaByteHex(targetBorderOp01);
            const tokens = sub.trim().split(/\s+/).filter(Boolean);
            return tokens
              .map((tok) => {
                const globalIdx = wordIdx;
                const win = wordWindows[wordIdx++];
                const sSec = win ? win.startSec : 0.02;
                const eSec = win ? win.endSec : 0.24;
                const gSec = win ? win.glowEndSec : eSec;
                const wStartMs = Math.max(0, Math.round((sSec - clipOffsetIntoBeat) * 1000));
                const isShadowOrCore =
                  layerKind === "core" ||
                  layerKind === "contact-shadow" ||
                  layerKind === "ambient-shadow";
                const wEndMs = Math.max(
                  wStartMs + 35,
                  Math.round(((isShadowOrCore ? eSec : gSec) - clipOffsetIntoBeat) * 1000)
                );
                const exitStartMs = Math.max(
                  wEndMs + 10,
                  Math.round((tl.exitStart - clipOffsetIntoBeat) * 1000)
                );
                const exitEndMs = Math.max(
                  exitStartMs + 40,
                  Math.round((tl.exitEnd - clipOffsetIntoBeat) * 1000)
                );
                const escapedW = escapeAssText(tok);
                const wordKey = buildCinematicGlowWordKey(beat.id, lineNum, globalIdx);
                const wordOverrideHex = cgCfg.wordColors[wordKey];
                const wordCoreColorTag = wordOverrideHex
                  ? `\\1c${toAssColorTag(wordOverrideHex)}`
                  : "";

                if (
                  layerKind === "cloud-glow" ||
                  layerKind === "outer-glow" ||
                  layerKind === "inner-glow"
                ) {
                  const glowWordTag = wordOverrideHex
                    ? `\\1c${toAssColorTag(wordOverrideHex)}\\3c${toAssColorTag(wordOverrideHex)}`
                    : "";
                  return `{${glowWordTag}\\1a&HFF&\\3a&HFF&\\t(${wStartMs},${wEndMs},${accelStr},\\1a&H${fillHex}&\\3a&H${bordHex}&)\\t(${exitStartMs},${exitEndMs},${accelStr},\\1a&HFF&\\3a&HFF&)}${escapedW}`;
                }
                if (layerKind === "ambient-shadow" || layerKind === "contact-shadow") {
                  return `{\\1a&HFF&\\3a&HFF&\\t(${wStartMs},${wEndMs},${accelStr},\\1a&H${fillHex}&\\3a&H${bordHex}&)\\t(${exitStartMs},${exitEndMs},${accelStr},\\1a&HFF&\\3a&HFF&)}${escapedW}`;
                }
                if (hasStroke) {
                  return `{${wordCoreColorTag}\\1a&HFF&\\3a&HFF&\\t(${wStartMs},${wEndMs},${accelStr},\\1a&H00&\\3a&H${strokeTargetAlphaHex}&)\\t(${exitStartMs},${exitEndMs},${accelStr},\\1a&HFF&\\3a&HFF&)}${escapedW}`;
                }
                return `{${wordCoreColorTag}\\1a&HFF&\\t(${wStartMs},${wEndMs},${accelStr},\\1a&H00&)\\t(${exitStartMs},${exitEndMs},${accelStr},\\1a&HFF&)}${escapedW}`;
              })
              .join(" ");
          };

          const hasGlow =
            cgCfg.glowEnabled &&
            cgCfg.glowIntensity > 0.01 &&
            cgCfg.glowOpacity > 0.01 &&
            metrics.glowRadiusPx > 0.1;
          const hasShadow = cgCfg.shadowEnabled && cgCfg.shadowOpacity > 0.01;

          const cgAssFontPx = fontPx * getAssFontEmScale(fontFamily);
          const lineH = fontPx * 1.08;
          const blockTopY = yPos - (subLines.length * lineH) / 2;

          let wordCursor = 0;
          subLines.forEach((sub, sIdx) => {
            const subCenterY = Math.round(blockTopY + (sIdx + 0.5) * lineH);

            // 1. Clean behind-text directional & ambient dark contrast shadow matching ClipPlayer CSS
            if (hasShadow) {
              const sx = Math.round(capCenterX + metrics.shadowOffsetXPx);
              const sy = Math.round(subCenterY + metrics.shadowOffsetYPx * 1.25);
              const ambientSBord = Math.max(1.4, metrics.refScale * 1.8);
              const ambientSBlur = Math.max(5.0, Math.min(36, metrics.shadowBlurPx * 1.45 + 3.0));
              const ambientBase = `\\an5\\q2\\pos(${sx},${sy})${fontTags}\\fs${cgAssFontPx.toFixed(1)}\\fsp${letterPx.toFixed(2)}\\1c${shadowColorAss}\\3c${shadowColorAss}\\bord${ambientSBord.toFixed(2)}\\shad0\\blur${ambientSBlur.toFixed(1)}`;
              const ambOp = clamp(cgCfg.shadowOpacity * 0.86, 0.1, 0.96);
              lines.push(
                `Dialogue: 0,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${ambientBase}}${buildSubTimedWords(sub, wordCursor, "ambient-shadow", ambOp, ambOp * 0.9)}`
              );

              const csx = Math.round(capCenterX + metrics.shadowOffsetXPx * 0.7);
              const csy = Math.round(subCenterY + Math.max(2.2 * metrics.refScale, metrics.shadowOffsetYPx * 0.85));
              const cSBord = Math.max(0.7, 1.0 * metrics.refScale);
              const cSBlur = Math.max(1.8, Math.min(10, metrics.shadowBlurPx * 0.35));
              const contactBase = `\\an5\\q2\\pos(${csx},${csy})${fontTags}\\fs${cgAssFontPx.toFixed(1)}\\fsp${letterPx.toFixed(2)}\\1c${shadowColorAss}\\3c${shadowColorAss}\\bord${cSBord.toFixed(2)}\\shad0\\blur${cSBlur.toFixed(1)}`;
              lines.push(
                `Dialogue: 1,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${contactBase}}${buildSubTimedWords(sub, wordCursor, "contact-shadow", cgCfg.shadowOpacity, cgCfg.shadowOpacity * 0.94)}`
              );
            }

            // 2. Three-pass soft optical radial halo matching CSS multi-stop text-shadow (no white/yellow dimming, no chunky opaque borders)
            if (hasGlow) {
              const glowRgb = hexToRgbTuple(glowColorHex);
              const glowLum =
                (0.299 * glowRgb.r + 0.587 * glowRgb.g + 0.114 * glowRgb.b) / 255;
              const lumBalance = glowLum > 0.86 ? 0.68 : 1.0;
              const gScale = clamp(
                cgCfg.glowIntensity * cgCfg.glowOpacity * lumBalance,
                0,
                3.0
              );

              const cloudBord = Math.max(
                1.0,
                (metrics.glowRadiusPx * 0.08 + metrics.glowBlurPx * 0.04) * cgCfg.glowSpread
              );
              const cloudBlur = Math.max(10.0, Math.min(58, metrics.glowBlurPx * 2.1 + 8));

              const outerBord = Math.max(
                0.6,
                (metrics.glowRadiusPx * 0.045 + metrics.glowBlurPx * 0.02) * cgCfg.glowSpread
              );
              const outerBlur = Math.max(5.0, Math.min(34, metrics.glowBlurPx * 1.15 + 4));

              const innerBord = Math.max(
                0.25,
                (metrics.glowRadiusPx * 0.018 + metrics.glowBlurPx * 0.01) * cgCfg.glowSpread
              );
              const innerBlur = Math.max(2.2, Math.min(14, metrics.glowBlurPx * 0.45 + 1.5));

              const cloudFillOp = clamp(0.34 * gScale, 0.08, 0.56);
              const cloudBordOp = clamp(0.42 * gScale, 0.1, 0.64);
              const outerFillOp = clamp(0.68 * gScale, 0.16, 0.88);
              const outerBordOp = clamp(0.74 * gScale, 0.18, 0.92);
              const innerFillOp = clamp(0.9 * gScale, 0.24, 0.96);
              const innerBordOp = clamp(0.94 * gScale, 0.26, 0.98);

              const glowBase = `\\an5\\q2\\pos(${capCenterX},${subCenterY})${fontTags}\\fs${cgAssFontPx.toFixed(1)}\\fsp${letterPx.toFixed(2)}\\1c${glowAss}\\3c${glowAss}\\shad0`;
              lines.push(
                `Dialogue: 2,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${glowBase}\\bord${cloudBord.toFixed(2)}\\blur${cloudBlur.toFixed(1)}}${buildSubTimedWords(sub, wordCursor, "cloud-glow", cloudFillOp, cloudBordOp)}`
              );
              lines.push(
                `Dialogue: 3,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${glowBase}\\bord${outerBord.toFixed(2)}\\blur${outerBlur.toFixed(1)}}${buildSubTimedWords(sub, wordCursor, "outer-glow", outerFillOp, outerBordOp)}`
              );
              lines.push(
                `Dialogue: 4,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${glowBase}\\bord${innerBord.toFixed(2)}\\blur${innerBlur.toFixed(1)}}${buildSubTimedWords(sub, wordCursor, "inner-glow", innerFillOp, innerBordOp)}`
              );
            }

            const coreBord = hasStroke ? metrics.strokePx : 0;
            const coreStrokeTags = hasStroke ? `\\3c${strokeColorAss}` : `\\3c${lineColorAss}`;
            const coreBase = `\\an5\\q2\\pos(${capCenterX},${subCenterY})${fontTags}\\fs${cgAssFontPx.toFixed(1)}\\fsp${letterPx.toFixed(2)}\\1c${lineColorAss}${coreStrokeTags}\\shad0\\bord${coreBord.toFixed(2)}\\blur0.2`;
            lines.push(
              `Dialogue: 5,${formatAssTime(dialogueStart)},${formatAssTime(dialogueEnd)},NeonBase,,0,0,0,,{${coreBase}}${buildSubTimedWords(sub, wordCursor, "core", 1.0, hasStroke ? cgCfg.strokeOpacity : 0)}`
            );

            wordCursor += sub.trim().split(/\s+/).filter(Boolean).length;
          });
        };

        if (metrics.l1Lines.length > 0) {
          emitCinematicGlowAssLine({
            lineNum: 1,
            subLines: metrics.l1Lines,
            wordWindows: tl.l1Windows,
            yPos: y1,
            fontFamily: cgCfg.line1FontFamily,
            fontPx: metrics.l1FontPx,
            letterPx: metrics.l1LetterSpacingPx,
            lineColorHex: cgCfg.line1Color,
            glowColorHex: l1GlowHex,
          });
        }

        if (metrics.l2Lines.length > 0) {
          emitCinematicGlowAssLine({
            lineNum: 2,
            subLines: metrics.l2Lines,
            wordWindows: tl.l2Windows,
            yPos: y2,
            fontFamily: cgCfg.line2FontFamily,
            fontPx: metrics.l2FontPx,
            letterPx: metrics.l2LetterSpacingPx,
            lineColorHex: cgCfg.line2Color,
            glowColorHex: l2GlowHex,
          });
        }

        continue;
      }

      const curBeatIdx = beatPaletteIdx++;
      const activeCapEmphasis = Array.isArray(aiEditDecisions)
        ? aiEditDecisions.find(
            (d) =>
              d &&
              d.enabled !== false &&
              d.type === "caption-emphasis" &&
              d.endTime > beat.start + offset &&
              d.startTime < beat.end + offset
          )
        : undefined;
      const capEmphasisBoost = activeCapEmphasis?.captionScaleBoost
        ? clamp(Number(activeCapEmphasis.captionScaleBoost), 1.0, 1.35)
        : 1;
      const capEmphasisFsTag =
        capEmphasisBoost > 1.02 ? `\\fs${Math.round(fontSize * capEmphasisBoost)}` : "";
      const capEmphasisAssColor =
        activeCapEmphasis?.captionHighlightColor &&
        /^#[0-9a-fA-F]{6}$/.test(activeCapEmphasis.captionHighlightColor)
          ? hexToAssBgr(activeCapEmphasis.captionHighlightColor).replace(/&$/, "")
          : null;
      const beatHighlightAss =
        capEmphasisAssColor ||
        (style === "reaction-pop"
          ? reactionPalette[curBeatIdx % reactionPalette.length]
          : highlightAss);

      const rawText = (
        style === "hormozi" ||
        style === "speed-viral" ||
        style === "reaction-pop" ||
        style === "neon"
          ? beat.text.toUpperCase()
          : beat.text
      ).trim();
      const words = rawText.split(/\s+/).filter(Boolean);
      if (words.length === 0) continue;

      const wordTimings = resolveBeatWordTimings(beat, words, offset, clipStart, clipEnd);
      const effectiveRelStart = wordTimings[0]?.start ?? relStart;
      const effectiveRelEnd = Math.min(relEnd, wordTimings[wordTimings.length - 1]?.end ?? relEnd);

      const emphasisLower = beat.emphasisWord?.trim().toLowerCase();
      const isSpeedStyle = style === "speed-viral";

      const capIsBox = borderStyle === 3;
      const capBaseHex = `${primaryColor.replace(/^&H00/, "&H")}&`;
      const capCrimsonHex = style === "clean" ? "&H1C1CE6&" : "&H3B3BFF&";
      const capOutlineTag = capAePalette || capIsBox ? "" : `\\3c${outlineColor}&`;
      const capMaxWidthPx = outW * 0.86;
      const useExplicitCapPos = customSplitY !== null || hasCustomCaptionPos;
      const capPosAlign = hasCustomCaptionPos ? 5 : alignment;
      const needsManualWrap = useExplicitCapPos || animation === "slide-up";

      if (mode === "single-word") {
        for (let i = 0; i < wordTimings.length; i++) {
          const wt = wordTimings[i];
          const wStart = Math.max(lastSingleWordEnd, wt.start);
          const nextStart = i < wordTimings.length - 1 ? wordTimings[i + 1].start : wt.end;
          const microBridge = nextStart - wt.end > 0 && nextStart - wt.end < 0.09 ? nextStart : wt.end;
          const wEnd = Math.max(wStart + 0.04, microBridge);
          if (wEnd - wStart < 0.04) {
            continue;
          }
          const cleanW = wt.text.replace(/[^a-z0-9']/gi, "").toLowerCase();
          const isEmph = Boolean(
            emphasisLower && (cleanW === emphasisLower || wt.text.toLowerCase().includes(emphasisLower))
          );
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, i, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const wordTargetColor = speedMeta ? speedMeta.color : isEmph ? beatHighlightAss : primaryColor;
          const italicTag = speedMeta?.italic ? "\\i1" : "";
          let formattedWord = escapeAssText(wt.text);
          let wordMoveCoords: { x1: number; y1: number; x2: number; y2: number; t1: number; t2: number; align: number } | null = null;
          let singleWordSplitPrefix =
            useExplicitCapPos && animation !== "slide-up"
              ? `{\\an${capPosAlign}\\q2\\pos(${capCenterX},${targetY})}`
              : "";

          if (speedMeta || isEmph) {
            formattedWord = `{${italicTag}\\c${wordTargetColor}&}${formattedWord}{\\c${primaryColor}&\\i0}`;
          }
          if (animation === "word-pill") {
            formattedWord = `{${italicTag}\\fscx86\\fscy86\\t(0,55,\\fscx108\\fscy108)\\t(55,125,\\fscx100\\fscy100)}${escapeAssText(wt.text)}`;
          } else if (animation === "word-pop" || animation === "pop" || animation === "bounce") {
            const extraColor = speedMeta || isEmph ? `\\c${wordTargetColor}&` : "";
            formattedWord = `{${italicTag}${extraColor}\\fscx80\\fscy80\\t(0,55,\\fscx112\\fscy112)\\t(55,125,\\fscx100\\fscy100)}${escapeAssText(wt.text)}`;
          } else if (animation === "zoom-slam") {
            formattedWord = `{${italicTag}${speedMeta || isEmph ? `\\c${wordTargetColor}&` : ""}\\fscx142\\fscy142\\blur3\\alpha&H88&\\t(0,75,\\fscx96\\fscy96\\blur0\\alpha&H00&)\\t(75,130,\\fscx100\\fscy100)}${escapeAssText(wt.text)}`;
          } else if (animation === "blur-slam") {
            formattedWord = `{${italicTag}${speedMeta || isEmph ? `\\c${wordTargetColor}&` : ""}\\fscx138\\fscy138\\blur8\\alpha&H88&\\t(0,85,\\fscx96\\fscy96\\blur0\\alpha&H00&)\\t(85,150,\\fscx100\\fscy100)}${escapeAssText(wt.text)}`;
          } else if (animation === "focus-blur") {
            formattedWord = `{${italicTag}\\blur6\\alpha&H88&\\t(0,85,\\blur0\\alpha&H00&\\c${wordTargetColor}&)}${escapeAssText(wt.text)}`;
          } else if (animation === "glow-sweep" || animation === "glow") {
            const glowCol =
              style === "ae-crimson-halo" || style === "ae-ember-red"
                ? capCrimsonHex
                : capAePalette
                ? capBaseHex
                : `\\c${wordTargetColor}&`;
            const colTag = glowCol.startsWith("\\") ? glowCol : `\\1c${glowCol}`;
            formattedWord = `{${italicTag}${colTag}\\fscx95\\fscy95\\t(0,90,\\fscx107\\fscy107)\\t(90,150,\\fscx100\\fscy100)}${escapeAssText(wt.text)}`;
          } else if (animation === "flip-in") {
            formattedWord = `{${italicTag}${speedMeta || isEmph ? `\\c${wordTargetColor}&` : ""}\\fscy45\\alpha&HAA&\\t(0,75,\\fscy108\\alpha&H00&)\\t(75,135,\\fscy100)}${escapeAssText(wt.text)}`;
          } else if (animation === "slide-up") {
            const yOffset = Math.round(20 * scaleFactor);
            singleWordSplitPrefix = `{\\an${capPosAlign}\\q2\\fad(40,20)\\move(${capCenterX},${targetY + yOffset},${capCenterX},${targetY},0,95)}`;
            wordMoveCoords = { x1: capCenterX, y1: targetY + yOffset, x2: capCenterX, y2: targetY, t1: 0, t2: 95, align: capPosAlign };
            formattedWord = `{${italicTag}${speedMeta || isEmph ? `\\c${wordTargetColor}&` : ""}}${escapeAssText(wt.text)}`;
          } else if (animation === "karaoke") {
            formattedWord = `{${italicTag}\\c${wordTargetColor}&}${escapeAssText(wt.text)}`;
          } else if (animation === "typewriter") {
            formattedWord = `{${italicTag}${speedMeta || isEmph ? `\\c${wordTargetColor}&` : ""}\\fad(35,0)}${escapeAssText(wt.text)}`;
          } else if (animation === "fade-in") {
            formattedWord = `{${italicTag}${speedMeta || isEmph ? `\\c${wordTargetColor}&` : ""}\\fad(180,90)}${escapeAssText(wt.text)}`;
          } else if (animation === "ae-ember-type") {
            const chars = Array.from(wt.text);
            const targetCol =
              speedMeta?.color
                ? `${speedMeta.color.replace(/^&H00/, "&H")}&`
                : style === "ae-ember-red" || isEmph
                ? capCrimsonHex
                : capBaseHex;
            formattedWord = chars
              .map((ch, ci) => {
                const cStart = Math.min(ci, 24) * 22;
                if (capIsBox) {
                  return `{${italicTag}\\1a&HFF&\\1c${capCrimsonHex}\\t(${cStart},${cStart + 150},\\1a&H00&\\1c${targetCol})}${escapeAssText(ch)}`;
                }
                const start3c = capAePalette ? "\\3c&H3B3BFF&" : capOutlineTag;
                const end3c = capAePalette ? `\\3c${targetCol}` : capOutlineTag;
                return `{${italicTag}\\1a&HFF&\\3a&HFF&\\1c&H3B3BFF&${start3c}\\blur5\\t(${cStart},${cStart + 150},\\1a&H00&\\3a&H00&\\1c${targetCol}${end3c}\\blur0.2)}${escapeAssText(ch)}`;
              })
              .join("");
          } else if (animation === "ae-crimson-split") {
            const targetCol =
              speedMeta?.color
                ? `${speedMeta.color.replace(/^&H00/, "&H")}&`
                : style === "ae-ember-red" || isEmph || i % 2 === 1
                ? capCrimsonHex
                : capBaseHex;
            if (capIsBox) {
              formattedWord = `{${italicTag}\\1c${targetCol}\\1a&HFF&\\t(0,145,\\1a&H00&)}${escapeAssText(wt.text)}`;
            } else {
              const borderCol = capAePalette ? `\\3c${targetCol}` : capOutlineTag;
              formattedWord = `{${italicTag}\\1a&HFF&\\3a&HFF&\\1c${targetCol}${borderCol}\\blur6\\t(0,145,\\1a&H00&\\3a&H00&\\blur0.2)}${escapeAssText(wt.text)}`;
            }
          } else if (animation === "ae-word-blur") {
            const targetCol =
              speedMeta?.color
                ? `${speedMeta.color.replace(/^&H00/, "&H")}&`
                : style === "ae-ember-red" || isEmph
                ? capCrimsonHex
                : capBaseHex;
            if (capIsBox) {
              formattedWord = `{${italicTag}\\1c${targetCol}\\1a&HFF&\\t(0,135,\\1a&H00&)}${escapeAssText(wt.text)}`;
            } else {
              const borderCol = capAePalette ? `\\3c${targetCol}` : capOutlineTag;
              formattedWord = `{${italicTag}\\1a&HFF&\\3a&HFF&\\1c${targetCol}${borderCol}\\blur6\\t(0,135,\\1a&H00&\\3a&H00&\\blur0.2)}${escapeAssText(wt.text)}`;
            }
          } else if (animation === "ae-glow-drift") {
            formattedWord = capIsBox
              ? `{${italicTag}${speedMeta ? `\\c${wordTargetColor}&` : ""}\\fad(160,80)\\fscx97\\fscy97\\t(0,220,0.4,\\fscx100\\fscy100)}${escapeAssText(wt.text)}`
              : `{${italicTag}${speedMeta ? `\\c${wordTargetColor}&` : ""}\\fad(160,80)\\fscx97\\fscy97\\blur5\\t(0,220,0.4,\\fscx100\\fscy100\\blur0.2)}${escapeAssText(wt.text)}`;
          }
          const singleWordBoostPrefix = capEmphasisFsTag ? `{${capEmphasisFsTag}}` : "";
          const swPrefix = `${singleWordSplitPrefix}${singleWordBoostPrefix}`;
          const isSinglePill = animation === "word-pill";
          const emitWordGlow =
            !isSinglePill &&
            (Boolean(capAePalette) ||
              animation === "glow" ||
              animation === "glow-sweep" ||
              (!capIsBox &&
                (animation === "ae-ember-type" ||
                  animation === "ae-crimson-split" ||
                  animation === "ae-word-blur" ||
                  animation === "ae-glow-drift")));
          const emitWordShadow =
            !isSinglePill &&
            (Boolean(capAePalette) ||
              (!capIsBox &&
                (animation === "ae-ember-type" ||
                  animation === "ae-crimson-split" ||
                  animation === "ae-word-blur" ||
                  animation === "ae-glow-drift")));
          const wordGlowColorOverride =
            (animation === "glow" || animation === "glow-sweep") && !capAePalette
              ? getAnimatedGlowColorAss(style)
              : undefined;
          emitSoftGlowAndShadow({
            startSec: wStart,
            endSec: wEnd,
            glowStyleName: "DefaultGlow",
            mainStyleName: isSinglePill ? "DefaultPill" : "Default",
            prefixTags: swPrefix,
            formattedBody: formattedWord,
            emitGlow: emitWordGlow,
            emitDarkShadow: emitWordShadow,
            forceGlowColorAss: wordGlowColorOverride,
            isBoxBase: capIsBox && !isSinglePill,
            boxCoreColorAss: `${wordTargetColor.replace(/^&H00/, "&H")}&`,
            posXY:
              !wordMoveCoords && useExplicitCapPos ? { x: capCenterX, y: targetY } : null,
            moveCoords: wordMoveCoords,
          });
          lastSingleWordEnd = wEnd;
        }
        continue;
      }

      let formatted = "";
      let phraseMoveCoords: { x1: number; y1: number; x2: number; y2: number; t1: number; t2: number; align: number } | null = null;
      let phraseMovePrefix = "";

      if (animation === "word-pop") {
        const wordFrags = wordTimings.map((wt, wi) => {
          const cleanW = wt.text.replace(/[^a-z0-9']/gi, "").toLowerCase();
          const isEmph = Boolean(
            emphasisLower && (cleanW === emphasisLower || wt.text.toLowerCase().includes(emphasisLower))
          );
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, wi, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const restColor = speedMeta ? speedMeta.color : isEmph ? beatHighlightAss : primaryColor;
          const hitColor = speedMeta ? speedMeta.color : beatHighlightAss;
          const italicTag = speedMeta?.italic ? "\\i1" : "\\i0";
          const wStartMs = Math.max(0, Math.round((wt.start - effectiveRelStart) * 1000));
          const wDurMs = Math.max(60, Math.round((wt.end - wt.start) * 1000));
          const wSnapMs = wStartMs + Math.min(48, Math.max(20, Math.floor(wDurMs * 0.35)));
          const wEndMs = wStartMs + wDurMs;
          const basePrefix = `\\fscx100\\fscy100\\c${restColor}&`;
          return borderStyle === 3
            ? `{${italicTag}${basePrefix}\\t(${wStartMs},${wSnapMs},\\c${hitColor}&)\\t(${wSnapMs},${wEndMs},\\c${restColor}&)}${escapeAssText(wt.text)}`
            : `{${italicTag}${basePrefix}\\t(${wStartMs},${wSnapMs},\\fscx115\\fscy115\\c${hitColor}&)\\t(${wSnapMs},${wEndMs},\\fscx100\\fscy100\\c${restColor}&)}${escapeAssText(wt.text)}`;
        });
        formatted = needsManualWrap
          ? joinWrappedWordFragments(words, wordFrags, capMaxWidthPx, targetCssFontPx)
          : wordFrags.join(" ");
      } else if (animation === "word-pill") {
        const baseFrags = wordTimings.map((wt, wi) => {
          const cleanW = wt.text.replace(/[^a-z0-9']/gi, "").toLowerCase();
          const isEmph = Boolean(
            emphasisLower && (cleanW === emphasisLower || wt.text.toLowerCase().includes(emphasisLower))
          );
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, wi, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const restColor = speedMeta ? speedMeta.color : isEmph ? beatHighlightAss : primaryColor;
          const italicTag = speedMeta?.italic ? "\\i1" : "\\i0";
          const wStartMs = Math.max(0, Math.round((wt.start - effectiveRelStart) * 1000));
          const wEndMs = wStartMs + Math.max(60, Math.round((wt.end - wt.start) * 1000));
          // Explicitly reset \1a,\3a,\c at word start so active word's hidden alpha never leaks onto subsequent words
          return `{${italicTag}\\1a&H00&\\3a&H00&\\c${restColor}&\\t(${wStartMs},${wStartMs + 1},\\1a&HFF&\\3a&HFF&)\\t(${wEndMs},${wEndMs + 1},\\1a&H00&\\3a&H00&)}${escapeAssText(wt.text)}`;
        });
        formatted = needsManualWrap
          ? joinWrappedWordFragments(words, baseFrags, capMaxWidthPx, targetCssFontPx)
          : baseFrags.join(" ");
      } else if (animation === "focus-blur") {
        const wordFrags = wordTimings.map((wt, wi) => {
          const cleanW = wt.text.replace(/[^a-z0-9']/gi, "").toLowerCase();
          const isEmph = Boolean(
            emphasisLower && (cleanW === emphasisLower || wt.text.toLowerCase().includes(emphasisLower))
          );
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, wi, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const restColor = speedMeta ? speedMeta.color : isEmph ? beatHighlightAss : primaryColor;
          const hitColor = speedMeta ? speedMeta.color : beatHighlightAss;
          const italicTag = speedMeta?.italic ? "\\i1" : "\\i0";
          const wStartMs = Math.max(0, Math.round((wt.start - effectiveRelStart) * 1000));
          const wDurMs = Math.max(50, Math.round((wt.end - wt.start) * 1000));
          const wRevealMs = wStartMs + Math.min(75, Math.max(25, Math.floor(wDurMs * 0.45)));
          const wEndMs = wStartMs + wDurMs;
          return `{${italicTag}\\fscx100\\fscy100\\c${restColor}&\\blur7\\alpha&H80&\\t(${wStartMs},${wRevealMs},\\blur0\\alpha&H00&\\fscx107\\fscy107\\c${hitColor}&)\\t(${wRevealMs},${wEndMs},\\fscx100\\fscy100\\c${restColor}&)}${escapeAssText(wt.text)}`;
        });
        formatted = needsManualWrap
          ? joinWrappedWordFragments(words, wordFrags, capMaxWidthPx, targetCssFontPx)
          : wordFrags.join(" ");
      } else if (animation === "glow-sweep") {
        const wordFrags = wordTimings.map((wt, wi) => {
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, wi, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const restColor = speedMeta ? speedMeta.color : beatHighlightAss;
          const italicTag = speedMeta?.italic ? "\\i1" : "\\i0";
          const wStartMs = Math.max(0, Math.round((wt.start - effectiveRelStart) * 1000));
          const wDurMs = Math.max(60, Math.round((wt.end - wt.start) * 1000));
          const wSnapMs = wStartMs + Math.min(55, Math.max(20, Math.floor(wDurMs * 0.4)));
          const wEndMs = wStartMs + wDurMs;
          const baseCol = capAePalette ? capBaseHex : `${primaryColor.replace(/^&H00/, "&H")}&`;
          const targetCol = capAePalette ? capBaseHex : `${restColor.replace(/^&H00/, "&H")}&`;
          // Unspoken words start slightly dimmed (\1a&H40&\3a&H40& -> muted glow on halo layers), then ignite at wStartMs
          return `{${italicTag}\\fscx100\\fscy100\\1c${baseCol}\\1a&H40&\\3a&H40&\\t(${wStartMs},${wSnapMs},\\fscx107\\fscy107\\1c${targetCol}\\1a&H00&\\3a&H00&)\\t(${wSnapMs},${wEndMs},\\fscx100\\fscy100)}${escapeAssText(wt.text)}`;
        });
        formatted = needsManualWrap
          ? joinWrappedWordFragments(words, wordFrags, capMaxWidthPx, targetCssFontPx)
          : wordFrags.join(" ");
      } else if (animation === "flip-in") {
        const wordFrags = wordTimings.map((wt, wi) => {
          const cleanW = wt.text.replace(/[^a-z0-9']/gi, "").toLowerCase();
          const isEmph = Boolean(
            emphasisLower && (cleanW === emphasisLower || wt.text.toLowerCase().includes(emphasisLower))
          );
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, wi, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const restColor = speedMeta ? speedMeta.color : isEmph ? beatHighlightAss : primaryColor;
          const hitColor = speedMeta ? speedMeta.color : beatHighlightAss;
          const italicTag = speedMeta?.italic ? "\\i1" : "\\i0";
          const wStartMs = Math.max(0, Math.round((wt.start - effectiveRelStart) * 1000));
          const wDurMs = Math.max(55, Math.round((wt.end - wt.start) * 1000));
          const wSnapMs = wStartMs + Math.min(60, Math.max(25, Math.floor(wDurMs * 0.42)));
          const wEndMs = wStartMs + wDurMs;
          return `{${italicTag}\\fscy35\\1a&HFF&\\3a&HFF&\\4a&HFF&\\t(${wStartMs},${wSnapMs},\\fscy108\\1a&H00&\\3a&H00&\\4a&H00&\\c${hitColor}&)\\t(${wSnapMs},${wEndMs},\\fscy100\\c${restColor}&)}${escapeAssText(wt.text)}`;
        });
        formatted = needsManualWrap
          ? joinWrappedWordFragments(words, wordFrags, capMaxWidthPx, targetCssFontPx)
          : wordFrags.join(" ");
      } else if (animation === "karaoke") {
        let cursorCs = 0;
        const wordFrags = wordTimings.map((wt, idx) => {
          const wStartCs = Math.max(cursorCs, Math.round((wt.start - effectiveRelStart) * 100));
          const gapCs = wStartCs - cursorCs;
          const wDurCs = Math.max(4, Math.round((wt.end - wt.start) * 100));
          cursorCs = wStartCs + wDurCs;
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, idx, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const prefix = idx > 0 ? (gapCs >= 2 ? `{\\k${gapCs}} ` : " ") : (gapCs >= 2 ? `{\\k${gapCs}}` : "");
          const colorTag = speedMeta ? `\\c${speedMeta.color}&${speedMeta.italic ? "\\i1" : "\\i0"}` : "";
          return `${prefix}{${colorTag}\\kf${wDurCs}}${escapeAssText(wt.text)}`;
        });
        if (needsManualWrap) {
          const wrapped = wrapWordIndicesByWidth(words, capMaxWidthPx, targetCssFontPx);
          formatted = wrapped
            .map((idxs, li) =>
              idxs
                .map((wi, posInLine) => {
                  const f = wordFrags[wi];
                  return li > 0 && posInLine === 0 ? f.replace(/^(\{\\k\d+\})?\s+/, "$1") : f;
                })
                .join("")
            )
            .join("\\N");
        } else {
          formatted = wordFrags.join("");
        }
      } else if (animation === "typewriter") {
        const wordFrags = wordTimings.map((wt, wi) => {
          const cleanW = wt.text.replace(/[^a-z0-9']/gi, "").toLowerCase();
          const isEmph = Boolean(
            emphasisLower && (cleanW === emphasisLower || wt.text.toLowerCase().includes(emphasisLower))
          );
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, wi, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const wStartMs = Math.max(0, Math.round((wt.start - effectiveRelStart) * 1000));
          const wDurMs = Math.max(30, Math.round((wt.end - wt.start) * 1000));
          const wRevealMs = wStartMs + Math.min(35, Math.max(15, Math.floor(wDurMs * 0.45)));
          const colorTag = speedMeta
            ? `${speedMeta.italic ? "\\i1" : "\\i0"}\\c${speedMeta.color}&`
            : isEmph
            ? `\\c${beatHighlightAss}&`
            : `\\c${primaryColor}&`;
          return `{${colorTag}\\1a&HFF&\\3a&HFF&\\4a&HFF&\\t(${wStartMs},${wRevealMs},\\1a&H00&\\3a&H00&\\4a&H00&)}${escapeAssText(wt.text)}`;
        });
        formatted = needsManualWrap
          ? joinWrappedWordFragments(words, wordFrags, capMaxWidthPx, targetCssFontPx)
          : wordFrags.join(" ");
      } else if (animation === "ae-ember-type") {
        let charIdx = 0;
        const splitIdx =
          style === "ae-crimson-halo"
            ? getServerCrimsonSplitIdx(wordTimings.map((w) => w.text), emphasisLower)
            : wordTimings.length;
        const wordFrags = wordTimings.map((wt, wi) => {
          const cleanW = wt.text.replace(/[^a-z0-9']/gi, "").toLowerCase();
          const isEmph = Boolean(
            emphasisLower && (cleanW === emphasisLower || wt.text.toLowerCase().includes(emphasisLower))
          );
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, wi, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const isCrimsonClause = style === "ae-crimson-halo" && wi >= splitIdx;
          const targetCol = speedMeta
            ? `${speedMeta.color.replace(/^&H00/, "&H")}&`
            : style === "ae-ember-red" || isCrimsonClause || isEmph
            ? capCrimsonHex
            : capBaseHex;
          const italicTag = speedMeta?.italic ? "\\i1" : "\\i0";
          const chars = Array.from(wt.text);
          return chars
            .map((ch) => {
              const cStart = Math.min(charIdx++, 42) * 22;
              const cEnd = cStart + 170;
              if (capIsBox) {
                return `{${italicTag}\\1a&HFF&\\1c${capCrimsonHex}\\t(${cStart},${cEnd},\\1a&H00&\\1c${targetCol})}${escapeAssText(ch)}`;
              }
              const start3c = capAePalette ? "\\3c&H3B3BFF&" : capOutlineTag;
              const end3c = capAePalette ? `\\3c${targetCol}` : capOutlineTag;
              return `{${italicTag}\\1a&HFF&\\3a&HFF&\\1c&H3B3BFF&${start3c}\\blur5.5\\t(${cStart},${cEnd},\\1a&H00&\\3a&H00&\\1c${targetCol}${end3c}\\blur0.2)}${escapeAssText(ch)}`;
            })
            .join("");
        });
        formatted = needsManualWrap
          ? joinWrappedWordFragments(words, wordFrags, capMaxWidthPx, targetCssFontPx)
          : wordFrags.join(" ");
      } else if (animation === "ae-crimson-split") {
        const splitIdx = getServerCrimsonSplitIdx(wordTimings.map((w) => w.text), emphasisLower);
        const wordFrags = wordTimings.map((wt, wi) => {
          const cleanW = wt.text.replace(/[^a-z0-9']/gi, "").toLowerCase();
          const isEmph = Boolean(
            emphasisLower && (cleanW === emphasisLower || wt.text.toLowerCase().includes(emphasisLower))
          );
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, wi, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const isCrimson = style === "ae-ember-red" || wi >= splitIdx || isEmph;
          const targetCol = speedMeta
            ? `${speedMeta.color.replace(/^&H00/, "&H")}&`
            : isCrimson
            ? capCrimsonHex
            : capBaseHex;
          const italicTag = speedMeta?.italic ? "\\i1" : "\\i0";
          const wStartMs = Math.max(0, Math.round((wt.start - effectiveRelStart) * 1000));
          const wRevealMs = wStartMs + 165;
          if (capIsBox) {
            return `{${italicTag}\\1c${targetCol}\\1a&HFF&\\t(${wStartMs},${wRevealMs},\\1a&H00&)}${escapeAssText(wt.text)}`;
          }
          const borderCol = capAePalette ? `\\3c${targetCol}` : capOutlineTag;
          return `{${italicTag}\\1c${targetCol}${borderCol}\\1a&HFF&\\3a&HFF&\\blur6\\t(${wStartMs},${wRevealMs},\\1a&H00&\\3a&H00&\\blur0.2)}${escapeAssText(wt.text)}`;
        });
        formatted = needsManualWrap
          ? joinWrappedWordFragments(words, wordFrags, capMaxWidthPx, targetCssFontPx)
          : wordFrags.join(" ");
      } else if (animation === "ae-word-blur") {
        const splitIdx =
          style === "ae-crimson-halo"
            ? getServerCrimsonSplitIdx(wordTimings.map((w) => w.text), emphasisLower)
            : wordTimings.length;
        const wordFrags = wordTimings.map((wt, wi) => {
          const cleanW = wt.text.replace(/[^a-z0-9']/gi, "").toLowerCase();
          const isEmph = Boolean(
            emphasisLower && (cleanW === emphasisLower || wt.text.toLowerCase().includes(emphasisLower))
          );
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, wi, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const isCrimson = style === "ae-ember-red" || wi >= splitIdx || isEmph;
          const targetCol = speedMeta
            ? `${speedMeta.color.replace(/^&H00/, "&H")}&`
            : isCrimson
            ? capCrimsonHex
            : capBaseHex;
          const italicTag = speedMeta?.italic ? "\\i1" : "\\i0";
          const wStartMs = Math.max(0, Math.round((wt.start - effectiveRelStart) * 1000));
          const wRevealMs = wStartMs + 150;
          if (capIsBox) {
            return `{${italicTag}\\1c${targetCol}\\1a&HFF&\\t(${wStartMs},${wRevealMs},\\1a&H00&)}${escapeAssText(wt.text)}`;
          }
          const borderCol = capAePalette ? `\\3c${targetCol}` : capOutlineTag;
          return `{${italicTag}\\1c${targetCol}${borderCol}\\1a&HFF&\\3a&HFF&\\blur6\\t(${wStartMs},${wRevealMs},\\1a&H00&\\3a&H00&\\blur0.2)}${escapeAssText(wt.text)}`;
        });
        formatted = needsManualWrap
          ? joinWrappedWordFragments(words, wordFrags, capMaxWidthPx, targetCssFontPx)
          : wordFrags.join(" ");
      } else {
        if (isSpeedStyle) {
          const wordFrags = wordTimings.map((wt, wi) => {
            const speedMeta = getSpeedViralAssStyle(
              wt.text,
              wi,
              curBeatIdx,
              wordTimings.length,
              emphasisLower,
              rawText
            );
            const italicTag = speedMeta.italic ? "\\i1" : "\\i0";
            return `{${italicTag}\\c${speedMeta.color}&}${escapeAssText(wt.text)}`;
          });
          formatted = needsManualWrap
            ? joinWrappedWordFragments(words, wordFrags, capMaxWidthPx, targetCssFontPx)
            : wordFrags.join(" ");
        } else if (style === "ae-crimson-halo") {
          const splitIdx = getServerCrimsonSplitIdx(wordTimings.map((w) => w.text), emphasisLower);
          const wordFrags = wordTimings.map((wt, wi) => {
            const cleanW = wt.text.replace(/[^a-z0-9']/gi, "").toLowerCase();
            const isEmph = Boolean(
              emphasisLower && (cleanW === emphasisLower || wt.text.toLowerCase().includes(emphasisLower))
            );
            const col = wi >= splitIdx || isEmph ? "&H3B3BFF&" : "&HFFFFFF&";
            return `{\\1c${col}\\3c${col}}${escapeAssText(wt.text)}`;
          });
          formatted = needsManualWrap
            ? joinWrappedWordFragments(words, wordFrags, capMaxWidthPx, targetCssFontPx)
            : wordFrags.join(" ");
        } else if (emphasisLower) {
          const wordFrags = wordTimings.map((wt) => {
            const cleanW = wt.text.replace(/[^a-z0-9']/gi, "").toLowerCase();
            const isEmph = cleanW === emphasisLower || wt.text.toLowerCase().includes(emphasisLower);
            const escapedW = escapeAssText(wt.text);
            return isEmph ? `{\\c${beatHighlightAss}&}${escapedW}{\\c${primaryColor}&}` : escapedW;
          });
          formatted = needsManualWrap
            ? joinWrappedWordFragments(words, wordFrags, capMaxWidthPx, targetCssFontPx)
            : wordFrags.join(" ");
        } else {
          formatted = needsManualWrap
            ? wrapPlainAssText(rawText, capMaxWidthPx, targetCssFontPx)
            : escapeAssText(rawText);
        }

        if (animation === "pop") {
          formatted = `{\\fscx76\\fscy76\\fad(60,60)\\t(0,95,\\fscx108\\fscy108)\\t(95,175,\\fscx100\\fscy100)}${formatted}`;
        } else if (animation === "glow") {
          formatted = `{\\fad(90,70)\\fscx96\\fscy96\\t(0,180,\\fscx100\\fscy100)}${formatted}`;
        } else if (animation === "zoom-slam") {
          formatted = `{\\fscx142\\fscy142\\blur4\\alpha&H99&\\t(0,95,\\fscx95\\fscy95\\blur0\\alpha&H00&)\\t(95,165,\\fscx100\\fscy100)}${formatted}`;
        } else if (animation === "blur-slam") {
          formatted = `{\\fscx138\\fscy138\\blur8\\alpha&H88&\\t(0,95,\\fscx96\\fscy96\\blur0\\alpha&H00&)\\t(95,165,\\fscx100\\fscy100)}${formatted}`;
        } else if (animation === "bounce") {
          formatted = `{\\fscx74\\fscy74\\t(0,110,\\fscx109\\fscy109)\\t(110,200,\\fscx100\\fscy100)}${formatted}`;
        } else if (animation === "slide-up") {
          const yOffset = Math.round(24 * scaleFactor);
          phraseMovePrefix = `{\\an${capPosAlign}\\q2\\fad(80,40)\\move(${capCenterX},${targetY + yOffset},${capCenterX},${targetY},0,150)}`;
          phraseMoveCoords = { x1: capCenterX, y1: targetY + yOffset, x2: capCenterX, y2: targetY, t1: 0, t2: 150, align: capPosAlign };
        } else if (animation === "fade-in") {
          formatted = `{\\fad(260,120)}${formatted}`;
        } else if (animation === "ae-glow-drift") {
          formatted = capIsBox
            ? `{\\fad(260,120)\\fscx97\\fscy97\\t(0,320,0.4,\\fscx100\\fscy100)}${formatted}`
            : `{\\fad(260,120)\\fscx97\\fscy97\\blur5.5\\t(0,320,0.4,\\fscx100\\fscy100\\blur0.2)}${formatted}`;
        }
      }

      const splitPosPrefix =
        phraseMovePrefix
          ? phraseMovePrefix
          : useExplicitCapPos
          ? `{\\an${capPosAlign}\\q2\\pos(${capCenterX},${targetY})}`
          : "";
      const phraseBoostPrefix = capEmphasisFsTag ? `{${capEmphasisFsTag}}` : "";
      const phPrefix = `${splitPosPrefix}${phraseBoostPrefix}`;
      const emitPhraseGlow =
        Boolean(capAePalette) ||
        animation === "glow" ||
        animation === "glow-sweep" ||
        (!capIsBox &&
          (animation === "ae-ember-type" ||
            animation === "ae-crimson-split" ||
            animation === "ae-word-blur" ||
            animation === "ae-glow-drift"));
      const emitPhraseShadow =
        Boolean(capAePalette) ||
        (!capIsBox &&
          (animation === "ae-ember-type" ||
            animation === "ae-crimson-split" ||
            animation === "ae-word-blur" ||
            animation === "ae-glow-drift"));
      const phraseGlowColorOverride =
        (animation === "glow" || animation === "glow-sweep") && !capAePalette
          ? getAnimatedGlowColorAss(style)
          : undefined;

      emitSoftGlowAndShadow({
        startSec: effectiveRelStart,
        endSec: effectiveRelEnd,
        glowStyleName: "DefaultGlow",
        mainStyleName: "Default",
        prefixTags: phPrefix,
        formattedBody: formatted,
        emitGlow: emitPhraseGlow,
        emitDarkShadow: emitPhraseShadow,
        forceGlowColorAss: phraseGlowColorOverride,
        isBoxBase: capIsBox,
        boxCoreColorAss: capBaseHex,
        posXY:
          !phraseMoveCoords && useExplicitCapPos ? { x: capCenterX, y: targetY } : null,
        moveCoords: phraseMoveCoords,
      });

      if (animation === "word-pill") {
        // Overlay active pill box behind the spoken word only using DefaultPill events timed to each word
        const pillWrappedIndices = needsManualWrap
          ? wrapWordIndicesByWidth(words, capMaxWidthPx, targetCssFontPx)
          : [words.map((_, wi) => wi)];
        for (let wi = 0; wi < wordTimings.length; wi++) {
          const wt = wordTimings[wi];
          const wStartAbs = wt.start;
          const wEndAbs = wt.end;
          if (wEndAbs - wStartAbs < 0.04) continue;
          const speedMeta = isSpeedStyle
            ? getSpeedViralAssStyle(wt.text, wi, curBeatIdx, wordTimings.length, emphasisLower, rawText)
            : null;
          const italicTag = speedMeta?.italic ? "\\i1" : "\\i0";
          const pillBody = pillWrappedIndices
            .map((lineIdxs) =>
              lineIdxs
                .map((idx) =>
                  idx === wi
                    ? `{${italicTag}\\1a&H00&\\3a&H00&\\fscx88\\fscy88\\t(0,48,\\fscx108\\fscy108)\\t(48,110,\\fscx100\\fscy100)}${escapeAssText(wordTimings[idx].text)}`
                    : `{\\1a&HFF&\\3a&HFF&}${escapeAssText(wordTimings[idx].text)}`
                )
                .join("{\\1a&HFF&\\3a&HFF&} ")
            )
            .join("\\N");
          lines.push(
            `Dialogue: 5,${formatAssTime(wStartAbs)},${formatAssTime(wEndAbs)},DefaultPill,,0,0,0,,${phPrefix}${pillBody}`
          );
        }
      }
    }
  }

  return header + lines.join("\n") + "\n";
}

function getOutputDimensions(aspectRatio: "9:16" | "1:1" | "16:9", quality: "720p" | "1080p") {
  const hd = quality === "1080p";
  if (aspectRatio === "9:16") {
    return hd ? { outW: 1080, outH: 1920 } : { outW: 720, outH: 1280 };
  }
  if (aspectRatio === "1:1") {
    return hd ? { outW: 1080, outH: 1080 } : { outW: 720, outH: 720 };
  }
  return hd ? { outW: 1920, outH: 1080 } : { outW: 1280, outH: 720 };
}

function resolveWatermarkCoords(wm: WatermarkConfig): { xPct: number; yPct: number } {
  return resolveWatermarkAnchorPct(wm);
}

function computeFillCropFilter(
  srcW: number,
  srcH: number,
  outW: number,
  outH: number,
  focusX: number,
  scaleFlags = "bicubic",
  focusY = 0.5,
  videoZoom = 1
) {
  const srcRatio = srcW / srcH;
  const outRatio = outW / outH;
  const srcBaseW = srcRatio > outRatio ? srcH * outRatio : srcW;
  const srcBaseH = srcRatio > outRatio ? srcH : srcW / outRatio;
  const fx = clamp(focusX, 0, 1);
  const fy = clamp(focusY, 0, 1);
  const z = clamp(Number(videoZoom) || 1, 0.5, 3.0);

  if (z < 0.999) {
    const frame = computeFillZoomOutFrame({
      srcW,
      srcH,
      outW,
      outH,
      focusX: fx,
      focusY: fy,
      videoZoom: z,
    });
    const scaledW = Math.max(16, even(frame.dispW));
    const scaledH = Math.max(16, even(frame.dispH));
    const visW = Math.min(outW, scaledW);
    const visH = Math.min(outH, scaledH);
    const padX = scaledW < outW ? Math.round((outW - scaledW) * fx) : 0;
    const padY = scaledH < outH ? Math.round((outH - scaledH) * fy) : 0;
    const cropX = scaledW > outW ? clamp(Math.round((scaledW - outW) * fx), 0, scaledW - visW) : 0;
    const cropY = scaledH > outH ? clamp(Math.round((scaledH - outH) * fy), 0, scaledH - visH) : 0;
    const needsVisCrop = visW < scaledW || visH < scaledH;
    const visCrop = needsVisCrop ? `,crop=${visW}:${visH}:${cropX}:${cropY}` : "";
    const needsPad = visW < outW || visH < outH;
    const padFilter = needsPad ? `,pad=${outW}:${outH}:${padX}:${padY}:color=black` : "";
    return `scale=${scaledW}:${scaledH}:flags=${scaleFlags}:in_color_matrix=auto:out_color_matrix=bt709${visCrop}${padFilter},setsar=1`;
  }

  const cropW = Math.min(srcW, Math.max(32, even(srcBaseW / z)));
  const cropH = Math.min(srcH, Math.max(32, even(srcBaseH / z)));
  const cropX = Math.round(Math.max(0, srcW - cropW) * fx);
  const cropY = Math.round(Math.max(0, srcH - cropH) * fy);
  return `crop=${cropW}:${cropH}:${cropX}:${cropY},scale=${outW}:${outH}:flags=${scaleFlags}:in_color_matrix=auto:out_color_matrix=bt709,setsar=1`;
}

function computeDynamicFillCropFilter(params: {
  srcW: number;
  srcH: number;
  outW: number;
  outH: number;
  defaultFocusX: number;
  defaultFocusY?: number;
  videoZoom?: number;
  clipStart: number;
  clipDur: number;
  aiEditDecisions?: AiEditDecision[];
}) {
  const {
    srcW,
    srcH,
    outW,
    outH,
    defaultFocusX,
    defaultFocusY = 0.5,
    videoZoom = 1,
    clipStart,
    clipDur,
    aiEditDecisions = [],
  } = params;
  const focusXWindows: Array<{ s: number; e: number; val: number }> = [];
  const focusYWindows: Array<{ s: number; e: number; val: number }> = [];
  for (const d of aiEditDecisions) {
    if (!d || d.enabled === false) continue;
    if (d.targetPane === "top" || d.targetPane === "bottom") continue;
    if (d.endTime <= clipStart || d.startTime >= clipStart + clipDur) continue;
    if (d.type !== "zoom" && d.type !== "punch-in" && d.type !== "reaction" && d.type !== "crop") continue;
    const s = Math.max(0, Number(d.startTime) - clipStart);
    const e = Math.min(clipDur, Math.max(s + 0.08, Number(d.endTime) - clipStart));
    if (typeof d.targetX === "number") {
      focusXWindows.push({ s, e, val: clamp(d.targetX, 0.05, 0.95) });
    }
    if (typeof d.targetY === "number") {
      focusYWindows.push({ s, e, val: clamp(d.targetY, 0.05, 0.95) });
    }
  }
  if (focusXWindows.length === 0 && focusYWindows.length === 0) {
    return computeFillCropFilter(srcW, srcH, outW, outH, defaultFocusX, "bicubic", defaultFocusY, videoZoom);
  }
  const fx = clamp(defaultFocusX, 0, 1);
  const fy = clamp(defaultFocusY, 0, 1);
  const z = clamp(Number(videoZoom) || 1, 0.5, 3.0);
  let fxExpr = fx.toFixed(3);
  for (let i = focusXWindows.length - 1; i >= 0; i--) {
    const w = focusXWindows[i];
    fxExpr = `if(between(t\\,${w.s.toFixed(2)}\\,${w.e.toFixed(2)})\\,${w.val.toFixed(3)}\\,${fxExpr})`;
  }
  let fyExpr = fy.toFixed(3);
  for (let i = focusYWindows.length - 1; i >= 0; i--) {
    const w = focusYWindows[i];
    fyExpr = `if(between(t\\,${w.s.toFixed(2)}\\,${w.e.toFixed(2)})\\,${w.val.toFixed(3)}\\,${fyExpr})`;
  }
  const srcRatio = srcW / srcH;
  const outRatio = outW / outH;
  const srcBaseW = srcRatio > outRatio ? srcH * outRatio : srcW;
  const srcBaseH = srcRatio > outRatio ? srcH : srcW / outRatio;

  if (z < 0.999) {
    const frame = computeFillZoomOutFrame({
      srcW,
      srcH,
      outW,
      outH,
      focusX: fx,
      focusY: fy,
      videoZoom: z,
    });
    const scaledW = Math.max(16, even(frame.dispW));
    const scaledH = Math.max(16, even(frame.dispH));
    const visW = Math.min(outW, scaledW);
    const visH = Math.min(outH, scaledH);
    const padX = scaledW < outW ? Math.round((outW - scaledW) * fx) : 0;
    const padY = scaledH < outH ? Math.round((outH - scaledH) * fy) : 0;
    const cropXExpr = scaledW > outW ? `(${Math.max(0, scaledW - visW)})*(${fxExpr})` : "0";
    const cropYExpr = scaledH > outH ? `(${Math.max(0, scaledH - visH)})*(${fyExpr})` : "0";
    const needsVisCrop = visW < scaledW || visH < scaledH;
    const visCrop = needsVisCrop ? `,crop=w=${visW}:h=${visH}:x='${cropXExpr}':y='${cropYExpr}'` : "";
    const needsPad = visW < outW || visH < outH;
    const padFilter = needsPad ? `,pad=${outW}:${outH}:${padX}:${padY}:color=black` : "";
    return `scale=${scaledW}:${scaledH}:flags=bicubic:in_color_matrix=auto:out_color_matrix=bt709${visCrop}${padFilter},setsar=1`;
  }

  const cropW = Math.min(srcW, Math.max(32, even(srcBaseW / z)));
  const cropH = Math.min(srcH, Math.max(32, even(srcBaseH / z)));
  return `crop=w=${cropW}:h=${cropH}:x='(${Math.max(0, srcW - cropW)})*(${fxExpr})':y='(${Math.max(0, srcH - cropH)})*(${fyExpr})',scale=${outW}:${outH}:flags=bicubic:in_color_matrix=auto:out_color_matrix=bt709,setsar=1`;
}

function computeFitOverlayFilter(
  srcW: number,
  srcH: number,
  outW: number,
  outH: number,
  videoZoom = 1,
  focusX = 0.5,
  focusY = 0.5
) {
  const bgW = Math.max(64, even(outW / 4));
  const bgH = Math.max(64, even(outH / 4));
  // Match preview `scale-110 blur-2xl opacity-75` over black (multiplicative 0.75 dimming)
  const bgFilter = `${computeFillCropFilter(srcW, srcH, bgW, bgH, 0.5, "fast_bilinear", 0.5, 1.1)},boxblur=8:3,colorchannelmixer=rr=0.75:gg=0.75:bb=0.75,scale=${outW}:${outH}:flags=fast_bilinear:out_color_matrix=bt709`;
  const srcRatio = srcW / srcH;
  const outRatio = outW / outH;
  const baseFgW = srcRatio > outRatio ? outW : Math.min(outW, even(outH * srcRatio));
  const baseFgH = srcRatio > outRatio ? Math.min(outH, even(outW / srcRatio)) : outH;
  const z = clamp(Number(videoZoom) || 1, 0.5, 3.0);
  const fx = clamp(focusX, 0, 1);
  const fy = clamp(focusY, 0, 1);
  const fgW = Math.max(64, even(baseFgW * z));
  const fgH = Math.max(64, even(baseFgH * z));
  const fgScale = `scale=${fgW}:${fgH}:flags=bicubic:in_color_matrix=auto:out_color_matrix=bt709,setsar=1`;
  const ox = Math.round(fx * outW + (((outW - baseFgW) / 2) - fx * outW) * z);
  const oy = Math.round(fy * outH + (((outH - baseFgH) / 2) - fy * outH) * z);
  return { bgFilter, fgScale, overlayX: ox, overlayY: oy };
}

function computeRegionCropFilter(
  srcW: number,
  srcH: number,
  paneW: number,
  paneH: number,
  region: SplitRegionConfig = { x: 0.5, y: 0.5, zoom: 1 }
) {
  const srcRatio = srcW / Math.max(1, srcH);
  const paneRatio = paneW / Math.max(1, paneH);
  const baseW = srcRatio > paneRatio ? srcH * paneRatio : srcW;
  const baseH = srcRatio > paneRatio ? srcH : srcW / paneRatio;
  const z = clamp(Number(region.zoom) || 1, 1, 6);
  const cropW = Math.min(srcW, Math.max(64, even(baseW / z)));
  const cropH = Math.min(srcH, Math.max(64, even(baseH / z)));
  const cx = clamp(Number(region.x ?? 0.5), 0, 1) * srcW;
  const cy = clamp(Number(region.y ?? 0.5), 0, 1) * srcH;
  const cropX = Math.round(clamp(cx - cropW / 2, 0, Math.max(0, srcW - cropW)));
  const cropY = Math.round(clamp(cy - cropH / 2, 0, Math.max(0, srcH - cropH)));
  return `crop=${cropW}:${cropH}:${cropX}:${cropY},scale=${paneW}:${paneH}:flags=bicubic:in_color_matrix=auto:out_color_matrix=bt709,setsar=1`;
}

function computePulseTimestamps(captions: CaptionBeat[], clipStart: number, clipEnd: number): number[] {
  const clipDur = Math.max(0.5, clipEnd - clipStart);
  const times: number[] = [];
  for (const b of captions) {
    if (!b.emphasisWord) continue;
    const rel = b.start - clipStart;
    if (rel >= 0.3 && rel <= clipDur - 0.5) {
      if (times.length === 0 || rel - times[times.length - 1] >= 2.2) {
        times.push(Number(rel.toFixed(2)));
      }
    }
    if (times.length >= 6) break;
  }
  if (times.length === 0 && clipDur >= 2.5) {
    for (let t = 1.2; t < clipDur - 0.6 && times.length < 5; t += 4.2) {
      times.push(Number(t.toFixed(2)));
    }
  }
  return times;
}

export function buildViralFxFilters(opts: {
  outW: number;
  outH: number;
  fps: number;
  clipDur: number;
  clipStart?: number;
  cropMode?: "fill" | "fit" | "split";
  colorGrade: ColorGrade;
  sharpness?: number;
  sharpnessEdge?: number;
  ccBrightness?: number;
  ccContrast?: number;
  ccSaturation?: number;
  ccTemperature?: number;
  ccTint?: number;
  beatPulse: boolean;
  impactShake: boolean;
  impactFlash?: boolean;
  impactFlashMode?: "auto" | "yellow-green" | "red-blue" | "yellow" | "green" | "red" | "blue" | "white" | "police";
  sfxFlashEvents?: Array<{
    time: number;
    color: "yellow-green" | "red-blue" | "yellow" | "green" | "red" | "blue" | "white" | "police";
  }>;
  endingEffect: "none" | "busted" | "wasted" | "tbc" | "skull";
  skullConfig?: SkullConfig;
  pulseTimes: number[];
  aiEditStyle?: AiEditStyle;
  aiEditDecisions?: AiEditDecision[];
  cinematicSmokeBackdrop?: number;
  includeSkullFlashAndBlur?: boolean;
}): string[] {
  const filters: string[] = [];
  const {
    outW,
    outH,
    fps,
    clipDur,
    clipStart = 0,
    cropMode = "fill",
    colorGrade,
    sharpness = 0,
    sharpnessEdge = 0,
    ccBrightness = 0,
    ccContrast = 0,
    ccSaturation = 0,
    ccTemperature = 0,
    ccTint = 0,
    beatPulse,
    impactShake,
    impactFlash = false,
    impactFlashMode = "auto",
    sfxFlashEvents = [],
    endingEffect,
    skullConfig,
    pulseTimes: rawPulseTimes,
    aiEditStyle,
    aiEditDecisions = [],
    cinematicSmokeBackdrop = 0,
    includeSkullFlashAndBlur = true,
  } = opts;
  const isPodcastEdit = aiEditStyle === "viral-podcast";
  const isPhonkSkullStyle = aiEditStyle === "phonk-skull";
  const safeFps = Math.round(clamp(fps || 30, 24, 60));

  const skullTiming =
    endingEffect === "skull"
      ? getSkullEndingTiming(clipDur, skullConfig?.freezeDurationSec)
      : null;
  const endingFreezeDur =
    endingEffect === "skull"
      ? skullTiming?.active
        ? skullTiming.totalDur
        : 0
      : getEndingFreezeDurationSec(
          endingEffect,
          clipDur,
          skullConfig?.freezeDurationSec
        );
  const skullVariant: SkullVariant = skullConfig?.variant || "classic-phonk";
  const isSkullEnding = endingEffect === "skull" && Boolean(skullTiming?.active);
  const hasEndingFx = isSkullEnding || (endingEffect !== "none" && endingFreezeDur > 0 && clipDur >= 2.2);
  const fxStartSec = isSkullEnding && skullTiming
    ? skullTiming.startSec
    : hasEndingFx
    ? Math.max(0.2, clipDur - endingFreezeDur)
    : clipDur;
  const fxStartStr = fxStartSec.toFixed(3);
  const normalEnableExpr = hasEndingFx ? `lt(t\\,${fxStartStr})` : undefined;

  const enabledDecisions = Array.isArray(aiEditDecisions)
    ? aiEditDecisions
        .filter(
          (d) =>
            d &&
            d.enabled !== false &&
            Number.isFinite(d.startTime) &&
            Number.isFinite(d.endTime) &&
            d.endTime > clipStart &&
            d.startTime < clipStart + clipDur
        )
        .map((d) => {
          const s = Math.max(0, Number(d.startTime) - clipStart);
          const e = Math.min(clipDur, Math.max(s + 0.08, Number(d.endTime) - clipStart));
          return { d, s, e };
        })
    : [];

  const unchangedWindows = enabledDecisions
    .filter(({ d }) => d.type === "unchanged")
    .map(({ s, e }) => ({ s, e }));
  const isInsideUnchanged = (t: number) =>
    unchangedWindows.some((w) => t >= w.s && t <= w.e);

  const pulseTimes = rawPulseTimes.filter((pt) => !isInsideUnchanged(pt));

  // Collect AI Auto-Edit stage zoom/punch-in/crop/whip-zoom terms
  const stageZoomTerms: string[] = [];
  const focusXWindows: Array<{ s: number; e: number; val: number }> = [];
  const focusYWindows: Array<{ s: number; e: number; val: number }> = [];
  const decisionShakeWindows: Array<{ s: number; e: number }> = [];
  const glitchWindows: Array<{ s: number; e: number }> = [];
  const blurWindows: Array<{ s: number; e: number }> = [];
  const fadeBlackWindows: Array<{ s: number; e: number }> = [];
  const decisionFlashEvents: Array<{
    start: number;
    end: number;
    color: "yellow-green" | "red-blue" | "yellow" | "green" | "red" | "blue" | "gold" | "white" | "police";
  }> = [];
  const shakeAllowed = !isPhonkSkullStyle || Boolean(impactShake);

  const isWholeVideoFit = cropMode === "fit";
  for (const { d, s, e } of enabledDecisions) {
    if (hasEndingFx && s >= fxStartSec - 0.05) continue;
    const isPaneSpecific = cropMode === "split" && (d.targetPane === "top" || d.targetPane === "bottom");

    if ((d.type === "zoom" || d.type === "punch-in" || d.type === "reaction") && !isPaneSpecific) {
      const tz = clamp(
        Number(d.zoomScale ?? (d.type === "punch-in" ? 1.28 : d.type === "reaction" ? 1.22 : 1.18)),
        1,
        2.35
      );
      const delta = isPodcastEdit || isWholeVideoFit ? 0 : tz - 1;
      const dur = Math.max(0.08, e - s);
      const a = Math.min(d.type === "punch-in" ? 0.08 : 0.28, dur * 0.45);
      const r = Math.min(d.type === "punch-in" ? 0.14 : 0.28, dur * 0.45);
      if (delta > 0.01) {
        stageZoomTerms.push(
          `${delta.toFixed(3)}*between(it\\,${s.toFixed(2)}\\,${e.toFixed(2)})*min(1\\,max(0\\,(it-${s.toFixed(2)})/${Math.max(0.03, a).toFixed(2)}))*min(1\\,max(0\\,(${e.toFixed(2)}-it)/${Math.max(0.03, r).toFixed(2)}))`
        );
      }
      if (!isWholeVideoFit && typeof d.targetX === "number") {
        focusXWindows.push({ s, e, val: clamp(d.targetX, 0.05, 0.95) });
      }
      if (!isWholeVideoFit && typeof d.targetY === "number") {
        focusYWindows.push({ s, e, val: clamp(d.targetY, 0.05, 0.95) });
      }
      if (d.impactShake && !isPodcastEdit && shakeAllowed && d.flashColor !== "white" && !isPhonkSkullStyle) {
        decisionShakeWindows.push({ s, e: Math.min(e, s + 0.34) });
      }
      if (d.flashColor) {
        const isDualFlash =
          d.flashColor === "police" || d.flashColor === "red-blue" || d.flashColor === "yellow-green";
        decisionFlashEvents.push({
          start: s,
          end: Math.min(e, s + (isDualFlash ? 0.48 : 0.24)),
          color: d.flashColor === "auto" ? (isPhonkSkullStyle ? "yellow-green" : "gold") : d.flashColor,
        });
      }
    } else if (d.type === "crop" && !isPaneSpecific) {
      if (!isPodcastEdit && !isWholeVideoFit && typeof d.zoomScale === "number" && d.zoomScale > 1.01) {
        const delta = clamp(d.zoomScale, 1, 2.35) - 1;
        stageZoomTerms.push(
          `${delta.toFixed(3)}*between(it\\,${s.toFixed(2)}\\,${e.toFixed(2)})`
        );
      }
      if (!isWholeVideoFit && typeof d.targetX === "number") {
        focusXWindows.push({ s, e, val: clamp(d.targetX, 0.05, 0.95) });
      }
      if (!isWholeVideoFit && typeof d.targetY === "number") {
        focusYWindows.push({ s, e, val: clamp(d.targetY, 0.05, 0.95) });
      }
    } else if (d.type === "transition") {
      const tType = d.transitionType || "flash-cut";
      const isDualFlash =
        d.flashColor === "police" || d.flashColor === "red-blue" || d.flashColor === "yellow-green";
      const tDur = Math.max(0.12, Math.min(e - s, isDualFlash ? 0.56 : 0.34));
      const tEnd = s + tDur;
      if (tType === "whip-zoom" && !isPodcastEdit && !isWholeVideoFit) {
        stageZoomTerms.push(
          `0.24*between(it\\,${s.toFixed(2)}\\,${tEnd.toFixed(2)})*sin(PI*(it-${s.toFixed(2)})/${tDur.toFixed(2)})`
        );
        blurWindows.push({ s, e: Math.min(tEnd, s + 0.16) });
      } else if (tType === "flash-cut") {
        decisionFlashEvents.push({
          start: s,
          end: tEnd,
          color:
            d.flashColor === "yellow-green"
              ? "yellow-green"
              : d.flashColor === "red-blue"
              ? "red-blue"
              : d.flashColor === "yellow"
              ? "yellow"
              : d.flashColor === "green"
              ? "green"
              : d.flashColor === "red"
              ? "red"
              : d.flashColor === "blue"
              ? "blue"
              : d.flashColor === "police"
              ? "police"
              : d.flashColor === "white"
              ? "white"
              : isPhonkSkullStyle
              ? "yellow-green"
              : "gold",
        });
        if (!isPhonkSkullStyle) {
          blurWindows.push({ s, e: Math.min(tEnd, s + 0.14) });
        }
      } else if (tType === "glitch") {
        if (!isPhonkSkullStyle) {
          glitchWindows.push({ s, e: tEnd });
          if (shakeAllowed) {
            decisionShakeWindows.push({ s, e: tEnd });
          }
          decisionFlashEvents.push({ start: s, end: tEnd, color: "red" });
        } else {
          decisionFlashEvents.push({ start: s, end: tEnd, color: "red-blue" });
        }
      } else if (tType === "fade-black") {
        fadeBlackWindows.push({ s, e: tEnd });
      }
    } else if (d.type === "scene" && d.transitionType && d.transitionType !== "cut") {
      const tEnd = Math.min(e, s + 0.22);
      if (d.transitionType === "whip-zoom" && !isPodcastEdit) {
        stageZoomTerms.push(
          `0.16*between(it\\,${s.toFixed(2)}\\,${tEnd.toFixed(2)})*sin(PI*(it-${s.toFixed(2)})/${Math.max(0.08, tEnd - s).toFixed(2)})`
        );
        blurWindows.push({ s, e: Math.min(tEnd, s + 0.14) });
      } else if (d.transitionType === "flash-cut") {
        decisionFlashEvents.push({ start: s, end: tEnd, color: isPhonkSkullStyle ? "yellow-green" : "gold" });
        if (!isPhonkSkullStyle) {
          blurWindows.push({ s, e: Math.min(tEnd, s + 0.12) });
        }
      }
    }
  }

  // Keep original split-screen video panels playing continuously underneath (no micro-punch or freeze)

  const allShakeWindows = [
    ...(impactShake && shakeAllowed && impactFlashMode !== "white"
      ? pulseTimes.filter((pt) => !hasEndingFx || pt < fxStartSec).map((pt) => ({ s: pt, e: pt + 0.24 }))
      : []),
    ...decisionShakeWindows,
  ];
  const effectiveBeatPulse = Boolean(beatPulse) && !isPodcastEdit;
  const hasStageZoom =
    (effectiveBeatPulse && pulseTimes.length > 0) ||
    stageZoomTerms.length > 0 ||
    focusXWindows.length > 0 ||
    focusYWindows.length > 0;
  const hasStageShake = allShakeWindows.length > 0 || glitchWindows.length > 0;

  // Motion transforms run first on clean source geometry at native FPS (up to 60fps)
  if (hasStageZoom || hasStageShake) {
    const amp = Math.max(4, Math.round(outW * 0.009));

    if (!hasStageZoom && hasStageShake) {
      const shakeActiveCrop = `(${allShakeWindows
        .slice(0, 14)
        .map((w) => `between(t\\,${w.s.toFixed(2)}\\,${w.e.toFixed(2)})`)
        .join("+")})`;
      const padW = even(Math.round(outW * 1.04));
      const padH = even(Math.round(outH * 1.04));
      filters.push(
        `scale=${padW}:${padH}:flags=bicubic:in_color_matrix=auto:out_color_matrix=bt709,crop=w=${outW}:h=${outH}:x='(iw-${outW})/2+${amp}*min(1\\,${shakeActiveCrop})*sin(t*62)':y='(ih-${outH})/2+${amp}*min(1\\,${shakeActiveCrop})*cos(t*54)',setsar=1`
      );
    } else {
      const pulseZoomTerms =
        effectiveBeatPulse && pulseTimes.length > 0
          ? pulseTimes.map((pt) => `0.08*max(0\\,1-abs(it-${(pt + 0.1).toFixed(2)})/0.14)`)
          : [];
      const allZoomTerms = [...pulseZoomTerms, ...stageZoomTerms].slice(0, 18);
      const rawZoomDelta = allZoomTerms.length > 0 ? `(${allZoomTerms.join("+")})` : "0";
      const unchangedMask =
        unchangedWindows.length > 0
          ? `(1-min(1\\,${unchangedWindows
              .slice(0, 6)
              .map((w) => `between(it\\,${w.s.toFixed(2)}\\,${w.e.toFixed(2)})`)
              .join("+")}))`
          : "1";
      const zExpr = allZoomTerms.length > 0 ? `min(2.35\\,1+${rawZoomDelta}*${unchangedMask})` : "1";

      let fxExpr = "0.5";
      for (let i = focusXWindows.length - 1; i >= 0; i--) {
        const w = focusXWindows[i];
        fxExpr = `if(between(it\\,${w.s.toFixed(2)}\\,${w.e.toFixed(2)})\\,${w.val.toFixed(3)}\\,${fxExpr})`;
      }
      let fyExpr = "0.5";
      for (let i = focusYWindows.length - 1; i >= 0; i--) {
        const w = focusYWindows[i];
        fyExpr = `if(between(it\\,${w.s.toFixed(2)}\\,${w.e.toFixed(2)})\\,${w.val.toFixed(3)}\\,${fyExpr})`;
      }

      const shakeActive =
        allShakeWindows.length > 0
          ? `(${allShakeWindows
              .slice(0, 14)
              .map((w) => `between(it\\,${w.s.toFixed(2)}\\,${w.e.toFixed(2)})`)
              .join("+")})`
          : "0";
      const baseX = `max(0\\,min(iw-iw/zoom\\,(${fxExpr})*iw-(iw/zoom)/2))`;
      const baseY = `max(0\\,min(ih-ih/zoom\\,(${fyExpr})*ih-(ih/zoom)/2))`;
      const xExpr =
        allShakeWindows.length > 0
          ? `max(0\\,min(iw-iw/zoom\\,${baseX}+${amp}*min(1\\,${shakeActive})*${unchangedMask}*sin(it*62)))`
          : baseX;
      const yExpr =
        allShakeWindows.length > 0
          ? `max(0\\,min(ih-ih/zoom\\,${baseY}+${amp}*min(1\\,${shakeActive})*${unchangedMask}*cos(it*54)))`
          : baseY;

      filters.push(
        `fps=${safeFps},zoompan=z='${zExpr}':d=1:x='${xExpr}':y='${yExpr}':s=${outW}x${outH}:fps=${safeFps},setpts=PTS-STARTPTS`
      );
    }
  }

  // Note: For Skull ending, both original split-screen video panels keep playing smoothly underneath (no freeze frame).

  // Compute exact CSS-matching color grade + slider adjustments matching ClipPlayer.tsx
  const ccMath = resolveColorCorrectionMath({
    colorGrade,
    sharpness,
    sharpnessEdge,
    ccBrightness,
    ccContrast,
    ccSaturation,
    ccTemperature,
    ccTint,
  });

  if (ccMath.hasRgbStage || hasEndingFx) {
    filters.push("scale=in_color_matrix=auto:in_range=auto:flags=bicubic,format=rgb24");

    if (ccMath.hasRgbStage) {
      filters.push(
        ...buildCssRgbStageFilters({
          contrast: ccMath.combinedContrast,
          brightness: ccMath.combinedBrightness,
          saturate: ccMath.combinedSaturate,
          sepia: ccMath.sepia,
          hueRotateDeg: ccMath.hueRotateDeg,
          enableExpr: normalEnableExpr,
        })
      );
    }

    if (hasEndingFx) {
      const skullRgbContrast = isSkullEnding
        ? skullVariant === "manga-contrast"
          ? 1.52
          : skullVariant === "crimson-rage"
          ? 1.24
          : skullVariant === "gta-police"
          ? 1.20
          : 1.16
        : 1.22;
      const skullRgbBright = isSkullEnding
        ? skullVariant === "manga-contrast"
          ? 0.78
          : skullVariant === "crimson-rage"
          ? 0.84
          : 0.88
        : 0.82;
      const skullRgbSat = isSkullEnding
        ? skullVariant === "manga-contrast"
          ? 0.08
          : skullVariant === "crimson-rage"
          ? 0.65
          : skullVariant === "gta-police"
          ? 0.58
          : 0.82
        : 0.18;
      filters.push(
        ...buildCssRgbStageFilters({
          contrast: skullRgbContrast,
          brightness: skullRgbBright,
          saturate: skullRgbSat,
          sepia: 0,
          hueRotateDeg: 0,
          enableExpr: `gte(t\\,${fxStartStr})`,
        })
      );
    }

    filters.push("scale=out_color_matrix=bt709:out_range=tv:flags=bicubic,format=yuv420p");
  }

  const sharpEnable = normalEnableExpr ? `:enable='${normalEnableExpr}'` : "";
  if (ccMath.unsharpLuma3x3 > 0) {
    filters.push(`unsharp=3:3:${ccMath.unsharpLuma3x3.toFixed(2)}:3:3:0.0${sharpEnable}`);
  }
  if (ccMath.edgeUnsharpLuma5x5 > 0) {
    filters.push(`unsharp=5:5:${ccMath.edgeUnsharpLuma5x5.toFixed(2)}:5:5:0.0${sharpEnable}`);
  }
  if (ccMath.casStrength > 0) {
    filters.push(`cas=strength=${ccMath.casStrength.toFixed(2)}${sharpEnable}`);
  }

  // Impact, SFX & Auto-Edit Flashes (supporting yellow-green, red-blue, yellow, green, red, blue, white, and vibrant auto cycle)
  type FxFlashColor = "yellow-green" | "red-blue" | "yellow" | "green" | "red" | "blue" | "gold" | "white" | "police";
  const allFlashEvents: Array<{ start: number; end: number; color: FxFlashColor }> = [];
  const colorFlashCenters: number[] = [];
  const whiteFlashCenters: number[] = [];

  if (impactFlash && pulseTimes.length > 0) {
    const autoCycle: FxFlashColor[] = ["yellow", "green", "red", "blue"];
    pulseTimes.forEach((pt, idx) => {
      if (hasEndingFx && pt >= fxStartSec) return;
      const col: FxFlashColor =
        impactFlashMode === "police" || impactFlashMode === "red-blue"
          ? "red-blue"
          : impactFlashMode === "yellow-green"
          ? "yellow-green"
          : impactFlashMode === "white"
          ? "white"
          : impactFlashMode === "yellow" ||
            impactFlashMode === "green" ||
            impactFlashMode === "red" ||
            impactFlashMode === "blue"
          ? impactFlashMode
          : autoCycle[idx % autoCycle.length];
      if (col === "white") whiteFlashCenters.push(pt + 0.04);
      else colorFlashCenters.push(pt + 0.04);
      allFlashEvents.push({
        start: pt,
        end: pt + (col === "red-blue" || col === "yellow-green" || col === "police" ? 0.42 : 0.24),
        color: col,
      });
    });
  }

  for (const ev of sfxFlashEvents) {
    const start = Math.max(0, ev.time - 0.02);
    const end = Math.min(
      hasEndingFx ? Math.max(0, fxStartSec) : clipDur,
      ev.time + (ev.color === "police" || ev.color === "red-blue" || ev.color === "yellow-green" ? 0.48 : 0.26)
    );
    if (end <= start) continue;
    if (ev.color === "white") whiteFlashCenters.push(ev.time + 0.03);
    else colorFlashCenters.push(ev.time + 0.03);
    allFlashEvents.push({ start, end, color: ev.color });
  }

  for (const ev of decisionFlashEvents) {
    if (isInsideUnchanged(ev.start)) continue;
    if (ev.color === "white") whiteFlashCenters.push(ev.start + 0.04);
    else colorFlashCenters.push(ev.start + 0.04);
    allFlashEvents.push(ev);
  }

  // Powerful bright white flash (42.10–42.30s) + fast vertical motion-blur transition (42.10–42.50s)
  if (includeSkullFlashAndBlur && isSkullEnding && skullTiming) {
    const flashEnd = skullTiming.flashEndSec;
    if (skullVariant === "gta-police") {
      allFlashEvents.push({
        start: skullTiming.startSec,
        end: Math.min(clipDur, skullTiming.startSec + skullTiming.totalDur * (0.36 / 1.92)),
        color: "police",
      });
    } else if (skullVariant === "crimson-rage") {
      allFlashEvents.push({
        start: skullTiming.startSec,
        end: flashEnd,
        color: "red",
      });
    } else {
      const flashSpan = Math.max(0.05, flashEnd - skullTiming.startSec);
      const peakStr = skullTiming.flashPeakSec.toFixed(3);
      const upDur = Math.max(0.012, skullTiming.flashPeakSec - skullTiming.startSec).toFixed(3);
      const downDur = Math.max(0.04, flashEnd - skullTiming.flashPeakSec).toFixed(3);
      const fEnv = `if(between(t\\,${skullTiming.startSec.toFixed(3)}\\,${flashEnd.toFixed(3)})\\,if(lte(t\\,${peakStr})\\,(t-${skullTiming.startSec.toFixed(3)})/${upDur}\\,pow(max(0\\,1-(t-${peakStr})/${downDur})\\,1.65))\\,0)`;
      filters.push(
        `eq=brightness='0.52*${fEnv}':gamma='1+0.34*${fEnv}':eval=frame`
      );
      const p1 = (skullTiming.startSec + flashSpan * 0.32).toFixed(3);
      const p2 = (skullTiming.startSec + flashSpan * 0.65).toFixed(3);
      filters.push(
        `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=0xFFFFFF@0.86:t=fill:enable='between(t,${skullTiming.startSec.toFixed(3)},${p1})'`,
        `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=0xFFFDF5@0.54:t=fill:enable='between(t,${p1},${p2})'`,
        `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=0xFFFAF0@0.22:t=fill:enable='between(t,${p2},${flashEnd.toFixed(3)})'`
      );
    }

    // Fast vertical directional motion blur resolving smoothly before skull settles
    const b0 = skullTiming.startSec + skullTiming.totalDur * (0.015 / 1.92);
    const b1 = skullTiming.startSec + skullTiming.totalDur * (0.095 / 1.92);
    const b2 = skullTiming.startSec + skullTiming.totalDur * (0.145 / 1.92);
    const b3 = skullTiming.startSec + skullTiming.totalDur * (0.180 / 1.92);
    const b4 = skullTiming.blurEndSec;
    const blurSteps = [
      { s: b0, e: b1, sx: Math.max(2, Math.round(outW * 0.005)), sy: Math.max(8, Math.round(outH * 0.055)) },
      { s: b1, e: b2, sx: Math.max(2, Math.round(outW * 0.004)), sy: Math.max(6, Math.round(outH * 0.034)) },
      { s: b2, e: b3, sx: Math.max(1, Math.round(outW * 0.002)), sy: Math.max(4, Math.round(outH * 0.016)) },
      { s: b3, e: b4, sx: 1, sy: Math.max(2, Math.round(outH * 0.006)) },
    ];
    for (const bs of blurSteps) {
      if (bs.e > bs.s + 0.005) {
        filters.push(
          `avgblur=sizeX=${bs.sx}:sizeY=${bs.sy}:enable='between(t,${bs.s.toFixed(3)},${bs.e.toFixed(3)})'`
        );
      }
    }
  }

  if (whiteFlashCenters.length > 0) {
    const wTerms = whiteFlashCenters
      .slice(0, 16)
      .map((ct) => `max(0\\,1-abs(t-${ct.toFixed(2)})/0.13)`)
      .join("+");
    const wEnv = `min(1\\,${wTerms})`;
    // Match preview CSS brightness(1.48) contrast(1.06) saturate(0.95)
    filters.push(
      `eq=brightness='0.26*${wEnv}':contrast='1+0.06*${wEnv}':gamma='1+0.26*${wEnv}':saturation='1-0.05*${wEnv}':eval=frame`
    );
  }

  if (colorFlashCenters.length > 0) {
    const flashTerms = colorFlashCenters
      .slice(0, 16)
      .map((ct) => `max(0\\,1-abs(t-${ct.toFixed(2)})/0.14)`)
      .join("+");
    const flashEnv = `min(1\\,${flashTerms})`;
    // Match preview CSS brightness(1.18) contrast(1.12) saturate(1.25)
    filters.push(
      `eq=brightness='0.09*${flashEnv}':contrast='1+0.12*${flashEnv}':gamma='1+0.12*${flashEnv}':saturation='1+0.25*${flashEnv}':eval=frame`
    );
  }

  if (allFlashEvents.length > 0) {
    for (const ev of allFlashEvents.slice(0, 18)) {
      if (ev.color === "police" || ev.color === "red-blue" || ev.color === "yellow-green") {
        // Alternating Red/Blue or Yellow/Green strobe calibrated to preview mix-blend-screen radial glow
        const stepSec = 0.075;
        let pIdx = 0;
        const colA = ev.color === "yellow-green" ? "0xFACC15@0.42" : "0xEF4444@0.44";
        const colB = ev.color === "yellow-green" ? "0x22C55E@0.42" : "0x3B82F6@0.44";
        for (let t0 = ev.start; t0 < ev.end - 0.015 && pIdx < 8; t0 += stepSec, pIdx++) {
          const t1 = Math.min(ev.end, t0 + stepSec);
          const hex = pIdx % 2 === 0 ? colA : colB;
          filters.push(
            `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=${hex}:t=fill:enable='between(t,${t0.toFixed(2)},${t1.toFixed(2)})'`
          );
        }
        continue;
      }
      const mid = Math.min(ev.end, ev.start + 0.09);
      const peakHex =
        ev.color === "white"
          ? "0xFFF8E1@0.54"
          : ev.color === "yellow"
          ? "0xFACC15@0.40"
          : ev.color === "green"
          ? "0x4ADE80@0.36"
          : ev.color === "blue"
          ? "0x3B82F6@0.38"
          : ev.color === "red"
          ? "0xF87171@0.36"
          : "0xFFD447@0.30";
      const tailHex =
        ev.color === "white"
          ? "0xFFF4D2@0.22"
          : ev.color === "yellow"
          ? "0xEAB308@0.17"
          : ev.color === "green"
          ? "0x22C55E@0.15"
          : ev.color === "blue"
          ? "0x2563EB@0.16"
          : ev.color === "red"
          ? "0xEF4444@0.15"
          : "0xF97316@0.12";
      filters.push(
        `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=${peakHex}:t=fill:enable='between(t,${ev.start.toFixed(2)},${mid.toFixed(2)})'`
      );
      if (ev.end > mid + 0.02) {
        filters.push(
          `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=${tailHex}:t=fill:enable='between(t,${mid.toFixed(2)},${ev.end.toFixed(2)})'`
        );
      }
    }
  }

  // Glitch chromatic RGB shift & Whip-Zoom / Flash-Cut transient blur
  if (glitchWindows.length > 0) {
    const gEnable = glitchWindows
      .slice(0, 8)
      .map((w) => `between(t\\,${w.s.toFixed(2)}\\,${w.e.toFixed(2)})`)
      .join("+");
    const shiftPx = Math.max(4, Math.round(outW * 0.008));
    filters.push(`rgbashift=rh=${shiftPx}:bh=-${shiftPx}:enable='${gEnable}'`);
  }
  if (blurWindows.length > 0) {
    const bEnable = blurWindows
      .slice(0, 8)
      .map((w) => `between(t\\,${w.s.toFixed(2)}\\,${w.e.toFixed(2)})`)
      .join("+");
    filters.push(`gblur=sigma=3.2:enable='${bEnable}'`);
  }

  // Fade-black transitions
  for (const fb of fadeBlackWindows.slice(0, 8)) {
    const tDur = Math.max(0.12, fb.e - fb.s);
    const p1 = fb.s + tDur * 0.28;
    const p2 = fb.s + tDur * 0.72;
    filters.push(
      `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=0x000000@0.42:t=fill:enable='between(t,${fb.s.toFixed(2)},${p1.toFixed(2)})'`,
      `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=0x000000@0.88:t=fill:enable='between(t,${p1.toFixed(2)},${p2.toFixed(2)})'`,
      `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=0x000000@0.42:t=fill:enable='between(t,${p2.toFixed(2)},${fb.e.toFixed(2)})'`
    );
  }

  if (hasEndingFx) {
    if (isSkullEnding) {
      const skullTintHex =
        skullVariant === "crimson-rage"
          ? "0x37060A@0.20"
          : skullVariant === "manga-contrast"
          ? "0x020408@0.28"
          : "0x05070B@0.14";
      filters.push(
        `vignette=angle=${(Math.PI / 3.4).toFixed(3)}:enable='gte(t,${fxStartStr})'`,
        `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=${skullTintHex}:t=fill:enable='gte(t,${fxStartStr})'`
      );
    } else {
      const tintHex = endingEffect === "wasted" ? "0x2A0808@0.32" : "0x0A2A33@0.38";
      filters.push(`drawbox=x=0:y=0:w=${outW}:h=${outH}:color=${tintHex}:t=fill:enable='gte(t,${fxStartStr})'`);
    }
  }

  if (cinematicSmokeBackdrop > 0.05) {
    const bInt = clamp(cinematicSmokeBackdrop, 0.2, 1.0);
    filters.push(
      `eq=brightness=${(-0.24 * bInt).toFixed(3)}:contrast=${(1 + 0.14 * bInt).toFixed(3)}:saturation=${(1 + 0.08 * bInt).toFixed(3)}`,
      `colorbalance=rs=${(0.18 * bInt).toFixed(3)}:gs=${(0.03 * bInt).toFixed(3)}:bs=${(-0.14 * bInt).toFixed(3)}:rm=${(0.09 * bInt).toFixed(3)}:bm=${(-0.08 * bInt).toFixed(3)}`,
      `vignette=angle=${(Math.PI / (2.9 - 0.65 * bInt)).toFixed(3)}`
    );
  }

  return filters;
}

export function buildSkullStage2FlashAndBlurFilters(opts: {
  outW: number;
  outH: number;
  clipDur: number;
  endingEffect: "none" | "busted" | "wasted" | "tbc" | "skull";
  skullConfig?: SkullConfig;
}): string[] {
  const { outW, outH, clipDur, endingEffect, skullConfig } = opts;
  if (endingEffect !== "skull") return [];
  const skullTiming = getSkullEndingTiming(clipDur, skullConfig?.freezeDurationSec);
  if (!skullTiming.active) return [];
  const skullVariant = resolveSkullConfig(skullConfig).variant;
  const filters: string[] = [];

  const flashEnd = skullTiming.flashEndSec;
  if (skullVariant === "gta-police") {
    const policeEnd = Math.min(clipDur, skullTiming.startSec + skullTiming.totalDur * (0.36 / 1.92));
    const stepSec = 0.075;
    let pIdx = 0;
    for (let t0 = skullTiming.startSec; t0 < policeEnd - 0.015 && pIdx < 8; t0 += stepSec, pIdx++) {
      const t1 = Math.min(policeEnd, t0 + stepSec);
      const hex = pIdx % 2 === 0 ? "0xEF4444@0.42" : "0x3B82F6@0.42";
      filters.push(
        `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=${hex}:t=fill:enable='between(t,${t0.toFixed(3)},${t1.toFixed(3)})'`
      );
    }
  } else if (skullVariant === "crimson-rage") {
    const mid = Math.min(flashEnd, skullTiming.startSec + 0.09);
    filters.push(
      `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=0xFECACA@0.58:t=fill:enable='between(t,${skullTiming.startSec.toFixed(3)},${mid.toFixed(3)})'`
    );
    if (flashEnd > mid + 0.015) {
      filters.push(
        `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=0xEF4444@0.24:t=fill:enable='between(t,${mid.toFixed(3)},${flashEnd.toFixed(3)})'`
      );
    }
  } else {
    const flashSpan = Math.max(0.05, flashEnd - skullTiming.startSec);
    const peakStr = skullTiming.flashPeakSec.toFixed(3);
    const upDur = Math.max(0.012, skullTiming.flashPeakSec - skullTiming.startSec).toFixed(3);
    const downDur = Math.max(0.04, flashEnd - skullTiming.flashPeakSec).toFixed(3);
    const fEnv = `if(between(t\\,${skullTiming.startSec.toFixed(3)}\\,${flashEnd.toFixed(3)})\\,if(lte(t\\,${peakStr})\\,(t-${skullTiming.startSec.toFixed(3)})/${upDur}\\,pow(max(0\\,1-(t-${peakStr})/${downDur})\\,1.65))\\,0)`;
    filters.push(
      `eq=brightness='0.52*${fEnv}':gamma='1+0.34*${fEnv}':eval=frame`
    );
    const p1 = (skullTiming.startSec + flashSpan * 0.32).toFixed(3);
    const p2 = (skullTiming.startSec + flashSpan * 0.65).toFixed(3);
    filters.push(
      `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=0xFFFFFF@0.86:t=fill:enable='between(t,${skullTiming.startSec.toFixed(3)},${p1})'`,
      `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=0xFFFDF5@0.54:t=fill:enable='between(t,${p1},${p2})'`,
      `drawbox=x=0:y=0:w=${outW}:h=${outH}:color=0xFFFAF0@0.22:t=fill:enable='between(t,${p2},${flashEnd.toFixed(3)})'`
    );
  }

  // Fast vertical directional motion blur resolving smoothly before skull settles
  const b0 = skullTiming.startSec + skullTiming.totalDur * (0.015 / 1.92);
  const b1 = skullTiming.startSec + skullTiming.totalDur * (0.095 / 1.92);
  const b2 = skullTiming.startSec + skullTiming.totalDur * (0.145 / 1.92);
  const b3 = skullTiming.startSec + skullTiming.totalDur * (0.180 / 1.92);
  const b4 = skullTiming.blurEndSec;
  const blurSteps = [
    { s: b0, e: b1, sx: Math.max(2, Math.round(outW * 0.005)), sy: Math.max(8, Math.round(outH * 0.055)) },
    { s: b1, e: b2, sx: Math.max(2, Math.round(outW * 0.004)), sy: Math.max(6, Math.round(outH * 0.034)) },
    { s: b2, e: b3, sx: Math.max(1, Math.round(outW * 0.002)), sy: Math.max(4, Math.round(outH * 0.016)) },
    { s: b3, e: b4, sx: 1, sy: Math.max(2, Math.round(outH * 0.006)) },
  ];
  for (const bs of blurSteps) {
    if (bs.e > bs.s + 0.005) {
      filters.push(
        `avgblur=sizeX=${bs.sx}:sizeY=${bs.sy}:enable='between(t,${bs.s.toFixed(3)},${bs.e.toFixed(3)})'`
      );
    }
  }

  return filters;
}

async function analyzeVideoOffline(
  project: ProjectInternal,
  settings: {
    videoMode?: VideoMode;
    autoEditStyle?: AiEditStyle;
    skullFraming?: SkullFramingMode;
    skullVariant?: SkullVariant;
    censorProfanity?: boolean;
    targetDuration: "auto" | "7-17s" | "short" | "medium" | "long";
    minDuration: number;
    maxDuration?: number;
    minClips: number;
    maxClips: number;
    aspectRatio: "9:16" | "1:1" | "16:9";
    focusTopic: string;
    aiMode?: AiExecutionMode;
    aiModel?: string;
    autoApplyAiEdits?: boolean;
    autoSfx?: boolean;
  },
  onStage?: (stage: string) => void
): Promise<{
  summary: string;
  clips: ClipCandidate[];
  transcript: TranscriptLine[];
}> {
  const projWorkDir = path.join(WORK_DIR, project.id);
  fs.mkdirSync(projWorkDir, { recursive: true });
  onStage?.("Offline Mode: segmenting video locally without AI models...");

  const requestedMin =
    settings.minDuration > 0
      ? settings.minDuration
      : settings.targetDuration === "7-17s"
      ? 7
      : settings.targetDuration === "short"
      ? 10
      : settings.targetDuration === "medium"
      ? 28
      : settings.targetDuration === "long"
      ? 55
      : 15;
  const requestedMax =
    (settings.maxDuration ?? 0) > 0
      ? (settings.maxDuration as number)
      : settings.targetDuration === "7-17s"
      ? 17
      : settings.targetDuration === "short"
      ? 28
      : settings.targetDuration === "medium"
      ? 58
      : settings.targetDuration === "long"
      ? 90
      : 45;

  const totalDur = Math.max(2, project.duration);
  const clipCount = Math.max(
    1,
    Math.min(
      settings.maxClips || 4,
      Math.max(settings.minClips || 2, Math.floor(totalDur / Math.max(8, requestedMin)))
    )
  );
  const effectiveClipCount = Math.max(1, Math.min(clipCount, Math.max(1, Math.floor(totalDur / 2))));
  const idealLen = clamp(
    Math.min(requestedMax, Math.max(requestedMin, totalDur / effectiveClipCount)),
    Math.min(4, totalDur),
    totalDur
  );

  // Detect local speech/scene peaks purely via FFmpeg if video is reasonable length
  let anchorTimes: number[] = [];
  let offlineSpeechWindows: Array<{ start: number; end: number }> = [];
  if (project.hasAudio && totalDur <= 600) {
    try {
      const wavPath = path.join(projWorkDir, `offline_scan_${Date.now()}.wav`);
      await execFileAsync(
        FFMPEG_BIN,
        [
          "-y",
          "-i",
          project.filePath,
          "-vn",
          "-ac",
          "1",
          "-ar",
          "16000",
          "-c:a",
          "pcm_s16le",
          wavPath,
        ],
        { timeout: 25000 }
      );
      if (fs.existsSync(wavPath)) {
        offlineSpeechWindows = await detectSpeechIntervals(wavPath, totalDur);
        anchorTimes = offlineSpeechWindows
          .filter((w) => w.end - w.start >= 0.4)
          .map((w) => w.start);
        try {
          fs.unlinkSync(wavPath);
        } catch {
          // ignore
        }
      }
    } catch {
      // Fallback to evenly spaced segments
    }
  }

  const activeVideoMode = settings.videoMode || project.videoMode || "standard";
  const isGamingHookMode = activeVideoMode === "gaming-hook";
  const autoApplyEdits = !isGamingHookMode && settings.autoApplyAiEdits !== false;
  const autoSfx = autoApplyEdits && settings.autoSfx !== false;
  const baseName = project.originalName.replace(/\.[^.]+$/, "").slice(0, 32) || "Clip";

  const clips: ClipCandidate[] = [];
  const step = Math.max(1, (totalDur - Math.min(idealLen, totalDur)) / Math.max(1, effectiveClipCount - 1));

  onStage?.("Offline Mode: generating local clip thumbnails...");
  for (let i = 0; i < effectiveClipCount; i++) {
    let startTime = effectiveClipCount === 1 ? 0 : Math.min(totalDur - 2, i * step);
    // Snap near a detected speech onset if one lies within +/- 2.5s
    const nearestSpeech = anchorTimes.find((t) => Math.abs(t - startTime) <= 2.5);
    if (typeof nearestSpeech === "number") {
      startTime = clamp(nearestSpeech, 0, Math.max(0, totalDur - 2));
    }
    const rawEnd = clamp(
      startTime + idealLen,
      Math.min(totalDur, startTime + Math.min(4, totalDur)),
      totalDur
    );
    const snappedOffline = snapClipToCompleteBoundaries({
      rawStart: startTime,
      rawEnd,
      totalDuration: totalDur,
      turns: [],
      speechWindows: offlineSpeechWindows,
      minDuration: Math.min(totalDur, requestedMin),
      maxDuration: Math.min(totalDur, requestedMax),
    });
    const clipStartNum = snappedOffline.startTime;
    const clipEndNum = snappedOffline.endTime;

    const clipId = `clip_${crypto.randomBytes(4).toString("hex")}`;
    const thumbPath = path.join(projWorkDir, `${clipId}.jpg`);
    const thumbStartMs = Date.now();
    try {
      await generateClipThumbnail(
        project.filePath,
        thumbPath,
        Math.min(clipEndNum - 0.15, clipStartNum + Math.min(1.5, (clipEndNum - clipStartNum) * 0.25))
      );
      recordNonAiToolInSession({
        tool: "FFmpeg",
        operation: `Generate thumbnail for offline segment ${i + 1}`,
        durationMs: Date.now() - thumbStartMs,
        status: "succeeded",
      });
    } catch {
      recordNonAiToolInSession({
        tool: "FFmpeg",
        operation: `Generate thumbnail for offline segment ${i + 1}`,
        durationMs: Date.now() - thumbStartMs,
        status: "failed",
      });
    }

    const title = `${baseName} · Part ${i + 1}`;
    const banner = `${baseName.toUpperCase()} PART ${i + 1}`;
    clips.push({
      id: clipId,
      title,
      hook: `Offline segment ${i + 1} (${Math.round(clipEndNum - clipStartNum)}s) — ready for manual editing`,
      viralityScore: 80,
      scoreBreakdown: { hook: 80, flow: 80, value: 80, trend: 80 },
      category: "Offline Cut",
      startTime: clipStartNum,
      endTime: clipEndNum,
      reason: "Created locally in Offline Mode without AI models.",
      focusX: 0.5,
      aspectRatio: settings.aspectRatio,
      cropMode: activeVideoMode === "streamer" ? "split" : "fill",
      splitRatio: 0.44,
      splitDivider: activeVideoMode !== "streamer",
      colorGrade: autoApplyEdits ? (activeVideoMode === "streamer" ? "speed-crisp" : "viral-hdr") : "none",
      sharpness: autoApplyEdits ? (activeVideoMode === "streamer" ? 65 : 35) : 0,
      ccBrightness: activeVideoMode === "streamer" && autoApplyEdits ? 2 : 0,
      ccContrast: activeVideoMode === "streamer" && autoApplyEdits ? 10 : 0,
      ccSaturation: activeVideoMode === "streamer" && autoApplyEdits ? 12 : 0,
      beatPulse: autoApplyEdits && activeVideoMode === "streamer",
      impactShake: autoApplyEdits && activeVideoMode === "streamer",
      impactFlash: autoApplyEdits && activeVideoMode === "streamer",
      endingEffect: activeVideoMode === "streamer" ? "busted" : "none",
      endingEmoji: activeVideoMode === "streamer" ? "😂" : "",
      captionStyle: autoApplyEdits ? (activeVideoMode === "streamer" ? "speed-viral" : "hormozi") : "none",
      captionAnimation: isGamingHookMode ? "none" : activeVideoMode === "streamer" ? "blur-slam" : "word-pop",
      captionMode: "phrase",
      captionOffset: 0,
      captionPosition: activeVideoMode === "streamer" ? "middle" : "bottom",
      captionSize: "md",
      onScreenTextEnabled: autoApplyEdits,
      onScreenTextStyle: "white-box",
      onScreenTextAnimation: "none",
      onScreenTextPosition: "top",
      onScreenTextX: 50,
      onScreenTextY: 12,
      onScreenTexts: autoApplyEdits
        ? [
            {
              id: `ost_off_${clipId}`,
              text: banner,
              start: clipStartNum,
              end: Number(Math.min(clipEndNum, clipStartNum + 4).toFixed(2)),
            },
          ]
        : [],
      gamingHookBanner: isGamingHookMode
        ? {
            ...DEFAULT_GAMING_HOOK_BANNER,
            enabled: true,
            text: formatHookLinesFromText(banner),
          }
        : undefined,
      sfxEnabled: autoSfx,
      sfxCues: autoSfx
        ? [
            {
              id: `sfx_off_${clipId}_0`,
              sfxId: "ding",
              time: Number(Math.min(clipEndNum - 0.3, clipStartNum + 0.15).toFixed(2)),
              volume: 0.75,
              reason: "Offline opening cue",
            },
          ]
        : [],
      captions: [],
      thumbnailUrl: fs.existsSync(thumbPath)
        ? `/api/videos/${project.id}/clip-thumb/${clipId}`
        : `/api/videos/${project.id}/thumbnail/0`,
      isCustom: true,
    });
  }

  if (settings.autoEditStyle && clips.length > 0 && settings.autoApplyAiEdits !== false) {
    for (const clip of clips) {
      try {
        const autoEdited = await runAiAutoEditForClip(project, clip, settings.autoEditStyle, {
          skullFraming: settings.skullFraming,
          skullVariant: settings.skullVariant,
          censorProfanity: settings.censorProfanity,
        });
        Object.assign(clip, autoEdited.updatedFields);
      } catch {
        // Ignore offline auto-edit fallback error
      }
    }
  }

  return {
    summary: "Offline local project — clips created without AI models. Edit trim points, captions, framing, and SFX directly in Studio.",
    clips,
    transcript: [],
  };
}

async function analyzeWithGemini(
  project: ProjectInternal,
  settings: {
    videoMode?: VideoMode;
    autoEditStyle?: AiEditStyle;
    skullFraming?: SkullFramingMode;
    skullVariant?: SkullVariant;
    censorProfanity?: boolean;
    targetDuration: "auto" | "7-17s" | "short" | "medium" | "long";
    minDuration: number;
    maxDuration?: number;
    minClips: number;
    maxClips: number;
    aspectRatio: "9:16" | "1:1" | "16:9";
    focusTopic: string;
    aiMode?: AiExecutionMode;
    aiModel?: string;
    autoApplyAiEdits?: boolean;
    autoSfx?: boolean;
    presetId?: string;
    presetName?: string;
    presetConfig?: Partial<ClipPresetSettings>;
  },
  onStage?: (stage: string) => void
) {
  const effectiveMode = getActiveAiMode(settings.aiMode);
  const effectiveModel = sanitizeAiModel(settings.aiModel || aiModelContext.getStore() || activeAiModel);
  const activeOwnerId = getActiveUsageContext()?.userId || null;

  const { result, report } = await runWithAiHuntSession(
    {
      projectId: project.id,
      projectTitle: project.originalName || project.id,
      ownerUserId: activeOwnerId,
      aiMode: effectiveMode,
      videoMode: settings.videoMode || "standard",
      videoDurationSec: Number.isFinite(project.duration) ? Number(project.duration.toFixed(2)) : null,
    },
    async (session) => {
      if (effectiveMode === "offline") {
        session.setDiscoveryNote("Offline AI mode — strictly local execution, zero remote requests.");
        return await analyzeVideoOffline(project, settings, onStage);
      }

      // Hybrid AI transparently consults AI Hunt's cached persistent intelligence,
      // checks live provider limits/cooldowns/budget, and refreshes stale registries in the background.
      onStage?.("Hybrid AI: checking provider capacity & selecting best eligible models...");
      const plannedCategory =
        settings.videoMode === "gaming-hook" || settings.videoMode === "streamer"
          ? "gaming"
          : "mixed";
      const plannedTasks: Array<"audio_transcription" | "video_analysis" | "gaming_analysis"> =
        plannedCategory === "gaming"
          ? ["audio_transcription", "gaming_analysis", "video_analysis"]
          : ["audio_transcription", "video_analysis"];

      let firstPlanNote = "";
      for (const t of plannedTasks) {
        try {
          const plan = await coordinateHybridSelection({
            task: t,
            videoCategory: plannedCategory,
            userId: activeOwnerId,
            estimatedTokens: t === "video_analysis" ? 1800 : 800,
            allowBackgroundRefresh: true,
          });
          if (!firstPlanNote) {
            firstPlanNote = `Hybrid ↔ AI Hunt cached registry (${plan.budgetNote}; ${
              plan.backgroundRefreshTriggered ? "stale refresh scheduled in background" : "cache fresh"
            }).`;
          }
          const topModelId = plan.orderedModelIds[0] || null;
          const topCandidate = plan.candidates.find((c) => c.modelId === topModelId);
          session.recordDecision({
            task: t,
            recommendedModelKey: topCandidate?.canonicalKey ?? null,
            reason: plan.rationale,
            orchestratorUsed: "hybrid_ai_hunt_coordinator",
          });
        } catch {
          // Keep going cleanly; aiRouter fallback handles execution
        }
      }
      if (firstPlanNote) {
        session.setDiscoveryNote(firstPlanNote);
      }

      return aiModeContext.run(effectiveMode, async () => {
        return aiModelContext.run(effectiveModel, async () => {
          if (isHybridLikeMode(effectiveMode)) {
            try {
              return await analyzeWithGeminiInner(project, { ...settings, aiMode: effectiveMode }, onStage);
            } catch (resilientErr) {
              console.warn(
                "[Hybrid AI] AI providers busy/limited during analysis; switching to local speech segmentation:",
                resilientErr instanceof Error ? resilientErr.message.slice(0, 160) : resilientErr
              );
              onStage?.("Hybrid AI: AI providers busy — segmenting clips locally...");
              const offlineRes = await analyzeVideoOffline(project, settings, onStage);
              return {
                ...offlineRes,
                summary:
                  "Hybrid AI: Cloud AI providers experienced a temporary demand spike, so clips were segmented locally via audio energy detection. Re-run anytime when providers recover.",
              };
            }
          }
          return await analyzeWithGeminiInner(project, { ...settings, aiMode: effectiveMode }, onStage);
        });
      });
    }
  );

  return { ...result, aiHuntReportId: report.id, aiHuntReport: report };
}

async function analyzeWithGeminiInner(
  project: ProjectInternal,
  settings: {
    videoMode?: VideoMode;
    autoEditStyle?: AiEditStyle;
    skullFraming?: SkullFramingMode;
    skullVariant?: SkullVariant;
    censorProfanity?: boolean;
    targetDuration: "auto" | "7-17s" | "short" | "medium" | "long";
    minDuration: number;
    maxDuration?: number;
    minClips: number;
    maxClips: number;
    aspectRatio: "9:16" | "1:1" | "16:9";
    focusTopic: string;
    aiMode?: AiExecutionMode;
    aiModel?: string;
    autoApplyAiEdits?: boolean;
    autoSfx?: boolean;
    presetId?: string;
    presetName?: string;
    presetConfig?: Partial<ClipPresetSettings>;
  },
  onStage?: (stage: string) => void
) {
  const effectiveMode = getActiveAiMode(settings.aiMode);
  const ai = getAiClientOrNull();
  const projWorkDir = path.join(WORK_DIR, project.id);
  fs.mkdirSync(projWorkDir, { recursive: true });

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
    | { fileData: { mimeType: string; fileUri: string } }
  > = [];

  let uploadedFileName: string | null = null;
  let verbatimFullTranscript = "";
  let fullAudioPart:
    | { inlineData: { mimeType: string; data: string } }
    | { fileData: { mimeType: string; fileUri: string } }
    | null = null;
  const frameParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
  let analysisSpeechWindows: Array<{ start: number; end: number }> = [];

  try {
    // 1 & 2. Run audio extraction + ASR and parallel keyframe sampling concurrently
    const modeBadge = effectiveMode === "offline" ? "Offline AI" : "Hybrid AI";
    onStage?.(
      project.hasAudio
        ? `[${modeBadge}] Extracting audio, running ASR & sampling keyframes...`
        : `[${modeBadge}] Sampling visual keyframes...`
    );

    const frameCount =
      effectiveMode === "pro"
        ? Math.min(8, Math.max(5, Math.floor(project.duration / 6)))
        : Math.min(6, Math.max(4, Math.floor(project.duration / 8)));
    const frameTimestamps: number[] = Array.from({ length: frameCount }, (_, i) => {
      const ts = Math.min(
        Math.max(0.2, ((i + 0.5) / frameCount) * project.duration),
        Math.max(0.2, project.duration - 0.2)
      );
      return Number(ts.toFixed(1));
    });

    const extractFramesPromise = (async () => {
      const framesStartMs = Date.now();
      const extracted = new Array<{ inlineData: { mimeType: string; data: string } } | null>(
        frameTimestamps.length
      ).fill(null);
      const batchSize = 3;
      for (let start = 0; start < frameTimestamps.length; start += batchSize) {
        const batchIndices = frameTimestamps
          .slice(start, start + batchSize)
          .map((_, offset) => start + offset);
        await Promise.all(
          batchIndices.map(async (i) => {
            const ts = frameTimestamps[i];
            const framePath = path.join(projWorkDir, `analysis_frame_${i}.jpg`);
            try {
              await execFileAsync(FFMPEG_BIN, [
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
                "7",
                framePath,
              ]);
              if (fs.existsSync(framePath)) {
                extracted[i] = {
                  inlineData: {
                    mimeType: "image/jpeg",
                    data: fs.readFileSync(framePath).toString("base64"),
                  },
                };
              }
            } catch {
              // Skip individual frame failure
            }
          })
        );
      }
      for (const item of extracted) {
        if (item) frameParts.push(item);
      }
      recordNonAiToolInSession({
        tool: "FFmpeg",
        operation: "Extract keyframe images for multimodal analysis",
        durationMs: Date.now() - framesStartMs,
        status: frameParts.length > 0 ? "succeeded" : "failed",
        details: `${frameParts.length}/${frameTimestamps.length} frames extracted`,
      });
    })();

    const extractAudioPromise = (async () => {
      if (!project.hasAudio) {
        recordNonAiToolInSession({
          tool: "FFmpeg",
          operation: "Extract audio track",
          durationMs: 0,
          status: "skipped",
          details: "Source video has no audio stream",
        });
        return;
      }
      const audioStartMs = Date.now();
      const audioPath = path.join(projWorkDir, "analysis_audio.mp3");
      await execFileAsync(FFMPEG_BIN, [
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
      const audioStat = fs.statSync(audioPath);
      recordNonAiToolInSession({
        tool: "FFmpeg",
        operation: "Extract mono 16kHz MP3 audio track",
        durationMs: Date.now() - audioStartMs,
        status: "succeeded",
        details: `${(audioStat.size / 1024).toFixed(0)} KB`,
      });

      if (audioStat.size > 0 && audioStat.size <= 12 * 1024 * 1024) {
        fullAudioPart = {
          inlineData: {
            mimeType: "audio/mp3",
            data: fs.readFileSync(audioPath).toString("base64"),
          },
        };
      } else if (audioStat.size > 12 * 1024 * 1024 && ai) {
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

      const dspStartMs = Date.now();
      try {
        analysisSpeechWindows = await detectSpeechIntervals(audioPath, project.duration);
        recordNonAiToolInSession({
          tool: "Local Speech DSP",
          operation: "Detect speech activity intervals",
          durationMs: Date.now() - dspStartMs,
          status: "succeeded",
          details: `${analysisSpeechWindows.length} speech window(s)`,
        });
      } catch {
        analysisSpeechWindows = [];
        recordNonAiToolInSession({
          tool: "Local Speech DSP",
          operation: "Detect speech activity intervals",
          durationMs: Date.now() - dspStartMs,
          status: "failed",
        });
      }

      if (fullAudioPart) {
        try {
          const asrResp = await runTaskWithFallback({
            task: "audio_transcription",
            mode: effectiveMode,
            asrHint: settings.focusTopic || undefined,
            requirements: {
              requiresAudioTranscription: true,
              hasFileDataUri: "fileData" in fullAudioPart,
            },
            contents: {
              parts: [
                fullAudioPart,
                {
                  text: `Transcribe this full audio track verbatim with accurate punctuation, proper capitalization, numbers, and names. Output plain text ONLY (no timestamps, no commentary). If there is no speech, reply with NO_SPEECH.${settings.focusTopic ? ` Topic context: "${settings.focusTopic}".` : ""}`,
                },
              ],
            },
          });
          const cleanedTx = (asrResp.text ?? "").trim();
          if (cleanedTx && cleanedTx !== "NO_SPEECH" && cleanedTx !== "[NO_SPEECH]") {
            verbatimFullTranscript = cleanedTx;
          }
        } catch {
          // Proceed with full audio in main analysis call when supported
        }
      }
    })();

    await Promise.all([extractFramesPromise, extractAudioPromise]);

    if (fullAudioPart) {
      parts.push(fullAudioPart);
    }
    for (const fp of frameParts) {
      parts.push(fp);
    }

    const requestedMinDuration =
      settings.minDuration > 0
        ? settings.minDuration
        : settings.targetDuration === "7-17s"
        ? 7
        : 0;
    const requestedMaxDuration =
      (settings.maxDuration ?? 0) > 0
        ? (settings.maxDuration as number)
        : settings.targetDuration === "7-17s"
        ? 17
        : 0;
    const effectiveMinDuration =
      requestedMinDuration > 0
        ? Math.min(requestedMinDuration, Math.max(2, Math.floor(project.duration)))
        : 0;
    const effectiveMaxDuration =
      requestedMaxDuration > 0
        ? Math.max(effectiveMinDuration || 2, requestedMaxDuration)
        : 0;
    const effectiveMinClips = Math.min(
      Math.max(1, settings.minClips || 1),
      settings.maxClips
    );

    const durationRule =
      effectiveMinDuration > 0 && effectiveMaxDuration > 0
        ? `Each clip MUST be between ${effectiveMinDuration} and ${effectiveMaxDuration} seconds long (strictly >= ${effectiveMinDuration}s and <= ${effectiveMaxDuration}s).`
        : effectiveMaxDuration > 0
        ? `Each clip MUST be at most ${effectiveMaxDuration} seconds long (ideally ${Math.min(
            effectiveMaxDuration,
            Math.max(5, Math.round(effectiveMaxDuration * 0.55))
          )} to ${effectiveMaxDuration} seconds).`
        : effectiveMinDuration > 0
        ? settings.targetDuration === "short"
          ? `Each clip must be between ${effectiveMinDuration} and ${Math.max(effectiveMinDuration, 28)} seconds long.`
          : settings.targetDuration === "medium"
          ? `Each clip must be between ${Math.max(effectiveMinDuration, 28)} and ${Math.max(effectiveMinDuration, 58)} seconds long.`
          : settings.targetDuration === "long"
          ? `Each clip must be between ${Math.max(effectiveMinDuration, 55)} and ${Math.max(effectiveMinDuration, 90)} seconds long.`
          : `Each clip MUST be at least ${effectiveMinDuration} seconds long (typically ${effectiveMinDuration} to ${Math.max(effectiveMinDuration + 20, 55)} seconds), matching a complete self-contained thought.`
        : settings.targetDuration === "short"
        ? "Each clip must be between 10 and 28 seconds long."
        : settings.targetDuration === "medium"
        ? "Each clip must be between 28 and 58 seconds long."
        : settings.targetDuration === "long"
        ? "Each clip must be between 55 and 90 seconds long."
        : "Each clip should naturally match a complete self-contained thought (typically 15 to 55 seconds, or shorter if the source video itself is short).";

    const shortVideoNote =
      project.duration < 30
        ? `Note: the uploaded video is ${project.duration.toFixed(1)}s long, so extract between ${Math.min(
            effectiveMinClips,
            Math.max(1, Math.floor(project.duration / Math.max(4, effectiveMinDuration || 4)))
          )} and ${Math.min(
            settings.maxClips,
            Math.max(1, Math.floor(project.duration / Math.max(4, effectiveMinDuration || 4)))
          )} tight clips within [0, ${project.duration.toFixed(1)}] that are at least ${Math.max(
            4,
            effectiveMinDuration || 4
          )} seconds long${
            effectiveMaxDuration > 0 ? ` and at most ${effectiveMaxDuration} seconds long` : ""
          }.`
        : "";

    const activeVideoMode = settings.videoMode || project.videoMode || "standard";
    const isGamingHookWorkflow = activeVideoMode === "gaming-hook";
    const willAutoAlignClips = settings.autoApplyAiEdits !== false && project.hasAudio;
    const promptText = `You are an elite viral short-form video editor (like Opus Clip).
Creator Format Mode: ${
      activeVideoMode === "streamer"
        ? "Streamer / Reaction Clip (prioritize hype gaming/facecam reactions, rage/clutch swings, funny banter, and dual-cam highlights)"
        : activeVideoMode === "gaming-hook"
        ? "Gaming Hook Short (prioritize strong standalone gaming/cinematic moments with a punchy two-line POV/hook headline for a clean top white static bar and natural unedited footage)"
        : "Voiceover / Reels Clip (prioritize strong spoken voiceover hooks, storytelling payoffs, sharp reveals, and clean standalone lessons)"
    }.
Analyze the provided video (${project.duration.toFixed(2)} seconds total, resolution ${project.width}x${project.height}, sampled visual frames at timestamps: [${frameTimestamps.join(", ")}]s).
${project.hasAudio ? "Use the full audio track for exact speech timing, hooks, punchlines, and verbatim captions." : "This video has no audio track; use the visual keyframes to identify engaging scenes and create descriptive visual captions."}
${verbatimFullTranscript ? `Verbatim ASR Reference Transcript:\n"""\n${verbatimFullTranscript.slice(0, 12000)}\n"""\nUse this exact spoken wording as ground truth when aligning transcript timestamps and clip captions.` : ""}
${settings.focusTopic ? `Prioritize moments related to: "${settings.focusTopic}".` : ""}
${settings.presetName || settings.presetConfig ? (() => {
  const pc = settings.presetConfig || {};
  const directives: string[] = [];
  if (settings.presetName) directives.push(`Selected Preset: "${settings.presetName}"`);
  if (pc.cropMode === "split") directives.push("Layout: Split-screen (prioritize streamer/reaction moments with clear facecam + gameplay action).");
  if (pc.aspectRatio) directives.push(`Target Aspect Ratio: ${pc.aspectRatio}`);
  if (pc.sfxEnabled) directives.push(`SFX Enabled (volume ${pc.sfxVolume ?? 0.9}) — select moments with sharp punches, reactions, and timing beats.`);
  if (pc.beatPulse || pc.impactShake || pc.impactFlash) directives.push("High-energy FX active — pick high-impact, dynamic moments with clear peaks.");
  if (pc.onScreenTextEnabled) directives.push("Continuous relatable on-screen text is active — pick moments with strong emotional, comedic, or POV storytelling arcs.");
  if (pc.captionStyle && pc.captionStyle !== "none") directives.push(`Caption Style: ${pc.captionStyle}`);
  return directives.length > 0 ? `\nActive Preset Configuration:\n- ${directives.join("\n- ")}\n` : "";
})() : ""}

Instructions:
1. Identify between ${effectiveMinClips} and ${settings.maxClips} of the highest-retention, standalone clip moments (return at least ${effectiveMinClips} distinct clips whenever the video duration allows), prioritizing moments whose VERY FIRST 1–2 SECONDS contain a powerful attention-grabbing hook (Shocking Statement, Curiosity, Strong Emotion, Question, Unexpected Moment, Bold Claim, or Visual Contrast). ${durationRule} ${shortVideoNote}
2. All startTime and endTime values MUST be strictly within 0 and ${project.duration.toFixed(2)} seconds, with endTime > startTime. Start right at the opening hook sentence/question/moment without dead-air lead-in, and end cleanly after a complete concluding thought + natural pause (NEVER cut mid-sentence).
3. For each clip:
   - Score its virality (0 to 100) and breakdown (hook, flow, value, trend from 0 to 100).
   - Score its FIRST 1–2 SECONDS specifically (\`hookScore\` 0 to 100; give >80 ONLY to genuine instant scroll-stoppers), classify \`hookType\` (one of: "Shocking Statement", "Curiosity", "Strong Emotion", "Question", "Unexpected Moment", "Bold Claim", "Visual Contrast"), provide \`hookOffsetStart\` (0.0–1.2s from clip start) and \`hookOffsetEnd\` (0.6–2.2s from clip start), plus concise \`hookOpeningTranscript\`, \`hookAudioSignal\`, \`hookVisualSignal\`, and \`hookReason\`.
   - Provide focusX (0.0 = far left, 0.5 = center, 1.0 = far right) indicating where the main speaker/subject appears in the frame so vertical 9:16 cropping keeps them centered.
   - Provide natural, human-sounding, NON-CLICKBAIT copy grounded in what actually happens in the clip (never use spammy templates like "You won't believe...", "Watch till the end!", or "This will blow your mind"):
     * \`title\`: clear, engaging standalone title (5-11 words).
     * \`description\`: concise context paragraph (1-2 natural sentences explaining what happens and why it matters; do not repeat the title verbatim).
     * \`socialCaption\`: short ready-to-post caption (1 punchy natural sentence distinct from description).
     * \`hashtags\`: 3 to 5 relevant topic hashtags starting with #.
   - ${willAutoAlignClips ? "Provide 4 to 8 key kinetic caption beats covering [startTime, endTime] with exact timestamps and an emphasisWord." : "Generate kinetic caption beats covering [startTime, endTime]: short 2 to 5 word phrases with exact timestamps within [startTime, endTime], and pick 1 punchy emphasisWord from each phrase when natural."}
4. Also provide a chronological transcript covering the video (${verbatimFullTranscript ? "summarize into at most 20 concise timestamped segments" : "spoken content verbatim or concise visual scene log if silent"}).`;

    parts.push({ text: promptText });
    onStage?.("Detecting viral 2-second hooks, scores & kinetic captions with AI...");

    const analysisSchema = {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        clips: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              hook: { type: Type.STRING },
              description: { type: Type.STRING },
              socialCaption: { type: Type.STRING },
              hashtags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              hookScore: { type: Type.INTEGER },
              hookType: { type: Type.STRING },
              hookOffsetStart: { type: Type.NUMBER },
              hookOffsetEnd: { type: Type.NUMBER },
              hookOpeningTranscript: { type: Type.STRING },
              hookAudioSignal: { type: Type.STRING },
              hookVisualSignal: { type: Type.STRING },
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
              reason: { type: Type.STRING },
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
              "hookOpeningTranscript",
              "hookAudioSignal",
              "hookVisualSignal",
              "hookReason",
              "viralityScore",
              "scoreBreakdown",
              "category",
              "startTime",
              "endTime",
              "reason",
              "focusX",
              "captions",
            ],
          },
        },
        transcript: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              start: { type: Type.NUMBER },
              end: { type: Type.NUMBER },
              text: { type: Type.STRING },
            },
            required: ["start", "end", "text"],
          },
        },
      },
      required: ["summary", "clips", "transcript"],
    };

    let response;
    try {
      const canUseVisionTranscriptOnly = Boolean(verbatimFullTranscript && frameParts.length > 0);
      const preferVisionOnlyInitially =
        canUseVisionTranscriptOnly && !getProviderKeys().hasGeminiKey;
      const primaryParts = preferVisionOnlyInitially
        ? [...frameParts, { text: promptText }]
        : parts;

      response = await generateWithFallback(ai, {
        task: "video_analysis",
        requirements: {
          requiresVision: frameParts.length > 0,
          requiresJson: true,
          requiresAudioInput: !preferVisionOnlyInitially && Boolean(fullAudioPart),
          hasFileDataUri: !preferVisionOnlyInitially && Boolean(fullAudioPart && "fileData" in fullAudioPart),
        },
        contents: { parts: primaryParts },
        config: {
          thinkingConfig: {
            thinkingLevel: effectiveMode === "pro" ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
          },
          responseMimeType: "application/json",
          responseSchema: analysisSchema,
        },
      });
    } catch (primaryErr) {
      const canDropAudio =
        Boolean(fullAudioPart) &&
        Boolean(verbatimFullTranscript || frameParts.length > 0) &&
        (isHybridLikeMode(effectiveMode) || !isRetryableGeminiError(primaryErr));
      if (canDropAudio) {
        onStage?.("Switching to next best compatible AI model for video analysis...");
        const leanParts: Array<
          | { text: string }
          | { inlineData: { mimeType: string; data: string } }
          | { fileData: { mimeType: string; fileUri: string } }
        > = [...frameParts, { text: promptText }];
        response = await generateWithFallback(ai, {
          task: "video_analysis",
          requirements: {
            requiresVision: frameParts.length > 0,
            requiresJson: true,
            requiresAudioInput: false,
            hasFileDataUri: false,
          },
          contents: { parts: leanParts },
          config: {
            responseMimeType: "application/json",
            responseSchema: analysisSchema,
          },
        });
      } else {
        throw primaryErr;
      }
    }

    const parsed = JSON.parse((response.text ?? "{}").trim()) as {
      summary?: string;
      clips?: Array<{
        title: string;
        hook: string;
        description?: string;
        socialCaption?: string;
        hashtags?: string[];
        hookScore?: number;
        hookType?: string;
        hookOffsetStart?: number;
        hookOffsetEnd?: number;
        hookOpeningTranscript?: string;
        hookAudioSignal?: string;
        hookVisualSignal?: string;
        hookReason?: string;
        viralityScore: number;
        scoreBreakdown: ScoreBreakdown;
        category: string;
        startTime: number;
        endTime: number;
        reason: string;
        focusX: number;
        captions: Array<{ start: number; end: number; text: string; emphasisWord?: string }>;
      }>;
      transcript?: Array<{ start: number; end: number; text: string }>;
    };

    const normalizedClips: ClipCandidate[] = [];
    const rawClips = (parsed.clips ?? []).slice(0, settings.maxClips);
    const minClipSeconds =
      effectiveMinDuration > 0
        ? Math.min(effectiveMinDuration, project.duration)
        : Math.min(2, project.duration);
    const maxClipSeconds =
      effectiveMaxDuration > 0
        ? Math.max(minClipSeconds, Math.min(effectiveMaxDuration, project.duration))
        : 0;
    onStage?.("Generating clip thumbnails...");

    const boundaryTurns = [
      ...(parsed.transcript ?? []).map((t) => ({
        start: Number(t.start) || 0,
        end: Number(t.end) || 0,
        text: String(t.text || ""),
      })),
      ...rawClips.flatMap((rc) =>
        (rc.captions ?? []).map((b) => ({
          start: Number(b.start) || 0,
          end: Number(b.end) || 0,
          text: String(b.text || ""),
        }))
      ),
    ].filter((t) => t.text.trim().length > 0 && t.end > t.start);

    for (let i = 0; i < rawClips.length; i++) {
      const c = rawClips[i];
      let rawStart = clamp(
        Number(c.startTime) || 0,
        0,
        Math.max(0, project.duration - minClipSeconds)
      );
      let rawEnd = clamp(
        Number(c.endTime) || project.duration,
        Math.min(project.duration, rawStart + minClipSeconds),
        project.duration
      );
      if (rawEnd - rawStart < minClipSeconds) {
        rawStart = Math.max(0, rawEnd - minClipSeconds);
      }
      if (maxClipSeconds > 0 && rawEnd - rawStart > maxClipSeconds) {
        rawEnd = Math.min(project.duration, rawStart + maxClipSeconds);
      }
      const clipTurns =
        (parsed.transcript ?? []).length > 0
          ? boundaryTurns
          : (c.captions ?? [])
              .map((b) => ({
                start: Number(b.start) || 0,
                end: Number(b.end) || 0,
                text: String(b.text || ""),
              }))
              .filter((t) => t.text.trim().length > 0 && t.end > t.start);
      const snappedClip = snapClipToCompleteBoundaries({
        rawStart,
        rawEnd,
        totalDuration: project.duration,
        turns: clipTurns.length > 0 ? clipTurns : boundaryTurns,
        speechWindows: analysisSpeechWindows,
        minDuration: minClipSeconds,
        maxDuration: maxClipSeconds,
      });
      const startTime = snappedClip.startTime;
      const endTime = snappedClip.endTime;
      const clipId = `clip_${crypto.randomBytes(4).toString("hex")}`;
      const thumbName = `${clipId}.jpg`;
      const thumbPath = path.join(projWorkDir, thumbName);

      const thumbStartMs = Date.now();
      try {
        await generateClipThumbnail(
          project.filePath,
          thumbPath,
          Math.min(endTime - 0.2, startTime + Math.min(1.5, (endTime - startTime) * 0.25))
        );
        recordNonAiToolInSession({
          tool: "FFmpeg",
          operation: `Generate thumbnail for clip ${i + 1}`,
          durationMs: Date.now() - thumbStartMs,
          status: "succeeded",
        });
      } catch {
        recordNonAiToolInSession({
          tool: "FFmpeg",
          operation: `Generate thumbnail for clip ${i + 1}`,
          durationMs: Date.now() - thumbStartMs,
          status: "failed",
        });
      }

      const captions: CaptionBeat[] = (c.captions ?? [])
        .map((b, idx) => {
          const bStart = clamp(Number(b.start) || startTime, startTime, endTime);
          const bEnd = clamp(Number(b.end) || bStart + 1.5, bStart + 0.2, endTime);
          return {
            id: `${clipId}_cap_${idx}`,
            start: Number(bStart.toFixed(2)),
            end: Number(bEnd.toFixed(2)),
            text: String(b.text || "").trim(),
            emphasisWord: b.emphasisWord ? String(b.emphasisWord).trim() : undefined,
          };
        })
        .filter((b) => b.text.length > 0);

      const autoApplyAiEdits = !isGamingHookWorkflow && settings.autoApplyAiEdits !== false;
      const autoSfx = settings.autoSfx !== false;
      const clipStartNum = Number(startTime.toFixed(2));
      const clipEndNum = Number(endTime.toFixed(2));
      const clipHookStr = String(c.hook || "").trim();
      const clipTitleStr = String(c.title || `Clip ${i + 1}`).trim();
      const fallbackBannerText = clipHookStr
        ? clipHookStr
        : (clipTitleStr || "WATCH THIS")
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 7)
            .join(" ")
            .toUpperCase();

      const rawHookScore = Math.round(
        clamp(Number(c.hookScore ?? c.scoreBreakdown?.hook) || 80, 1, 99)
      );
      const relHookStart = Math.max(0, Math.min(1.2, Number(c.hookOffsetStart) || 0));
      const relHookEnd = Math.max(
        relHookStart + 0.6,
        Math.min(2.2, Number(c.hookOffsetEnd) || Math.min(2.0, clipEndNum - clipStartNum))
      );
      const hookAnalysis = buildHookAnalysisSummary({
        clipStart: clipStartNum,
        clipEnd: clipEndNum,
        hookScore: rawHookScore,
        hookType: c.hookType,
        hookTimestampStart: clipStartNum + relHookStart,
        hookTimestampEnd: clipStartNum + relHookEnd,
        openingTranscript: c.hookOpeningTranscript || captions[0]?.text || clipHookStr,
        audioSignal: c.hookAudioSignal,
        visualSignal: c.hookVisualSignal,
        reason: c.hookReason || c.reason,
        analysisMode: "multimodal-ai",
      });

      const clipTranscriptText = captions.map((b) => b.text).join(" ");
      const energyProfile = detectClipEnergyProfile({
        title: clipTitleStr,
        hook: clipHookStr,
        reason: String(c.reason || ""),
        category: String(c.category || ""),
        hookType: hookAnalysis.hookType,
        hookScore: hookAnalysis.hookScore,
        transcriptText: clipTranscriptText,
        videoMode: activeVideoMode,
      });
      const isHighEnergyMoment = energyProfile.energy === "high";
      const isComedicFailMoment = energyProfile.isComedicFail;
      const presetAllowsHighFx = Boolean(
        settings.presetConfig?.beatPulse ||
          settings.presetConfig?.impactShake ||
          settings.presetConfig?.impactFlash
      );

      const rawClipCandidate: ClipCandidate = {
        id: clipId,
        title: clipTitleStr,
        hook: clipHookStr,
        viralityScore: Math.round(clamp(Number(c.viralityScore) || 82, 1, 99)),
        scoreBreakdown: {
          hook: hookAnalysis.hookScore,
          flow: Math.round(clamp(Number(c.scoreBreakdown?.flow) || 82, 1, 99)),
          value: Math.round(clamp(Number(c.scoreBreakdown?.value) || 84, 1, 99)),
          trend: Math.round(clamp(Number(c.scoreBreakdown?.trend) || 80, 1, 99)),
        },
        hookScore: hookAnalysis.hookScore,
        hookType: hookAnalysis.hookType,
        hookTimestampStart: hookAnalysis.hookTimestampStart,
        hookTimestampEnd: hookAnalysis.hookTimestampEnd,
        hookAnalysis,
        category: String(c.category || "Highlight").trim(),
        startTime: clipStartNum,
        endTime: clipEndNum,
        reason: String(c.reason || "").trim(),
        focusX: clamp(Number(c.focusX ?? 0.5), 0, 1),
        aspectRatio: settings.aspectRatio,
        cropMode: activeVideoMode === "streamer" ? "split" : "fill",
        splitRatio: 0.44,
        splitDivider: activeVideoMode !== "streamer",
        colorGrade: autoApplyAiEdits
          ? activeVideoMode === "streamer" && isHighEnergyMoment
            ? "speed-crisp"
            : "viral-hdr"
          : "none",
        sharpness: autoApplyAiEdits
          ? activeVideoMode === "streamer" && isHighEnergyMoment
            ? 50
            : 30
          : 0,
        ccBrightness: activeVideoMode === "streamer" && autoApplyAiEdits ? 2 : 0,
        ccContrast: activeVideoMode === "streamer" && autoApplyAiEdits && isHighEnergyMoment ? 8 : 0,
        ccSaturation: activeVideoMode === "streamer" && autoApplyAiEdits && isHighEnergyMoment ? 10 : 0,
        beatPulse: autoApplyAiEdits && (presetAllowsHighFx || (activeVideoMode === "streamer" && isHighEnergyMoment)),
        impactShake: autoApplyAiEdits && (Boolean(settings.presetConfig?.impactShake) || (activeVideoMode === "streamer" && isHighEnergyMoment)),
        impactFlash: autoApplyAiEdits && (Boolean(settings.presetConfig?.impactFlash) || (activeVideoMode === "streamer" && isHighEnergyMoment)),
        endingEffect: autoApplyAiEdits && activeVideoMode === "streamer" && isComedicFailMoment ? "busted" : "none",
        endingEmoji: autoApplyAiEdits && activeVideoMode === "streamer" && isComedicFailMoment ? "😂" : "",
        captionStyle: autoApplyAiEdits
          ? activeVideoMode === "streamer"
            ? "speed-viral"
            : "hormozi"
          : "none",
        captionAnimation: isGamingHookWorkflow
          ? "none"
          : activeVideoMode === "streamer" && isHighEnergyMoment
          ? "blur-slam"
          : "word-pop",
        captionMode: "phrase",
        captionOffset: 0,
        captionPosition: activeVideoMode === "streamer" ? "middle" : "bottom",
        captionSize: "md",
        onScreenTextEnabled: autoApplyAiEdits,
        onScreenTextStyle: "white-box",
        onScreenTextAnimation: "none",
        onScreenTextPosition: "top",
        onScreenTextX: 50,
        onScreenTextY: 12,
        onScreenTexts: autoApplyAiEdits
          ? [
              {
                id: `ost_init_${clipId}`,
                text: fallbackBannerText,
                start: clipStartNum,
                end: clipHookStr
                  ? clipEndNum
                  : Number(Math.min(clipEndNum, clipStartNum + 4.5).toFixed(2)),
              },
            ]
          : [],
        gamingHookBanner: isGamingHookWorkflow
          ? {
              ...DEFAULT_GAMING_HOOK_BANNER,
              enabled: true,
              text: formatHookLinesFromText(
                clipHookStr || clipTitleStr || DEFAULT_GAMING_HOOK_BANNER.text
              ),
            }
          : undefined,
        sfxEnabled: autoApplyAiEdits && autoSfx,
        sfxCues: [],
        captions,
        socialContent: buildNormalizedSocialContent({
          title: clipTitleStr,
          description: c.description,
          socialCaption: c.socialCaption,
          hashtags: c.hashtags,
          hook: clipHookStr,
          reason: String(c.reason || ""),
          platform: "youtube",
          modelUsed: response.modelUsed,
          fallbackCategory: String(c.category || ""),
        }),
        thumbnailUrl: fs.existsSync(thumbPath)
          ? `/api/videos/${project.id}/clip-thumb/${clipId}`
          : `/api/videos/${project.id}/thumbnail/0`,
      };

      const { clip: validatedClip } = validateAndRefineClipEdit({
        clip: rawClipCandidate as unknown as import("./src/types.ts").ClipCandidate,
        sourceDuration: project.duration,
        videoMode: activeVideoMode,
        autoApplyAiEdits,
        presetForcesFx: presetAllowsHighFx,
        targetMinDuration: minClipSeconds,
        targetMaxDuration: maxClipSeconds > 0 ? maxClipSeconds : undefined,
      });

      normalizedClips.push(validatedClip as unknown as ClipCandidate);
    }

    // Top up to effectiveMinClips if Gemini returned fewer clips than requested minimum
    if (
      normalizedClips.length < effectiveMinClips &&
      project.duration >= Math.max(2, minClipSeconds)
    ) {
      const defaultLen =
        effectiveMinDuration > 0 && effectiveMaxDuration > 0
          ? Math.round((effectiveMinDuration + effectiveMaxDuration) / 2)
          : effectiveMinDuration > 0
          ? effectiveMinDuration
          : effectiveMaxDuration > 0
          ? effectiveMaxDuration
          : settings.targetDuration === "short"
          ? 18
          : settings.targetDuration === "long"
          ? 60
          : 25;
      const targetLen = clamp(
        defaultLen,
        minClipSeconds,
        maxClipSeconds > 0 ? maxClipSeconds : project.duration
      );
      const needed = effectiveMinClips - normalizedClips.length;
      const step = Math.max(
        1,
        (project.duration - targetLen) / Math.max(1, effectiveMinClips - 1)
      );
      for (let idx = 0; idx < needed * 3 && normalizedClips.length < effectiveMinClips; idx++) {
        const rawCandStart = Number(
          clamp((idx % Math.max(1, effectiveMinClips)) * step, 0, Math.max(0, project.duration - targetLen)).toFixed(2)
        );
        const rawCandEnd = Number(Math.min(project.duration, rawCandStart + targetLen).toFixed(2));
        const snappedCand = snapClipToCompleteBoundaries({
          rawStart: rawCandStart,
          rawEnd: rawCandEnd,
          totalDuration: project.duration,
          turns: boundaryTurns,
          speechWindows: analysisSpeechWindows,
          minDuration: minClipSeconds,
          maxDuration: maxClipSeconds,
        });
        const candidateStart = snappedCand.startTime;
        const candidateEnd = snappedCand.endTime;
        const overlapsHeavily = normalizedClips.some(
          (existing) =>
            Math.abs(existing.startTime - candidateStart) < Math.min(4, targetLen * 0.4) &&
            Math.abs(existing.endTime - candidateEnd) < Math.min(4, targetLen * 0.4)
        );
        if (overlapsHeavily && idx < needed * 2) continue;

        const clipId = `clip_${crypto.randomBytes(4).toString("hex")}`;
        const thumbPath = path.join(projWorkDir, `${clipId}.jpg`);
        try {
          await generateClipThumbnail(
            project.filePath,
            thumbPath,
            Math.min(candidateEnd - 0.2, candidateStart + Math.min(1.5, (candidateEnd - candidateStart) * 0.25))
          );
        } catch {
          // Ignore thumbnail error
        }

        const autoApplyAiEdits = !isGamingHookWorkflow && settings.autoApplyAiEdits !== false;
        const autoSfx = settings.autoSfx !== false;
        const fbTitle = `Highlight Segment ${normalizedClips.length + 1}`;

        normalizedClips.push({
          id: clipId,
          title: fbTitle,
          hook: "Additional highlight window",
          viralityScore: Math.max(68, 82 - normalizedClips.length * 3),
          scoreBreakdown: { hook: 76, flow: 78, value: 77, trend: 75 },
          category: "Highlight",
          startTime: candidateStart,
          endTime: candidateEnd,
          reason: "Added to satisfy the minimum clip count setting across uncovered video moments.",
          focusX: 0.5,
          aspectRatio: settings.aspectRatio,
          cropMode: activeVideoMode === "streamer" ? "split" : "fill",
          splitRatio: 0.44,
          splitDivider: activeVideoMode !== "streamer",
          colorGrade: autoApplyAiEdits
            ? activeVideoMode === "streamer"
              ? "speed-crisp"
              : "viral-hdr"
            : "none",
          sharpness: autoApplyAiEdits
            ? activeVideoMode === "streamer"
              ? 65
              : 35
            : 0,
          ccBrightness: activeVideoMode === "streamer" && autoApplyAiEdits ? 2 : 0,
          ccContrast: activeVideoMode === "streamer" && autoApplyAiEdits ? 10 : 0,
          ccSaturation: activeVideoMode === "streamer" && autoApplyAiEdits ? 12 : 0,
          beatPulse: autoApplyAiEdits && activeVideoMode === "streamer",
          impactShake: autoApplyAiEdits && activeVideoMode === "streamer",
          impactFlash: autoApplyAiEdits && activeVideoMode === "streamer",
          endingEffect: activeVideoMode === "streamer" ? "busted" : "none",
          endingEmoji: activeVideoMode === "streamer" ? "😂" : "",
          captionStyle: autoApplyAiEdits
            ? activeVideoMode === "streamer"
              ? "speed-viral"
              : "hormozi"
            : "none",
          captionAnimation: isGamingHookWorkflow ? "none" : activeVideoMode === "streamer" ? "blur-slam" : "word-pop",
          captionMode: "phrase",
          captionOffset: 0,
          captionPosition: activeVideoMode === "streamer" ? "middle" : "bottom",
          captionSize: "md",
          onScreenTextEnabled: autoApplyAiEdits,
          onScreenTextStyle: "white-box",
          onScreenTextAnimation: "none",
          onScreenTextPosition: "top",
          onScreenTextX: 50,
          onScreenTextY: 12,
          onScreenTexts: autoApplyAiEdits
            ? [
                {
                  id: `ost_init_${clipId}`,
                  text: "WATCH TILL THE END",
                  start: candidateStart,
                  end: Number(Math.min(candidateEnd, candidateStart + 4.5).toFixed(2)),
                },
              ]
            : [],
          gamingHookBanner: isGamingHookWorkflow
            ? {
                ...DEFAULT_GAMING_HOOK_BANNER,
                enabled: true,
              }
            : undefined,
          sfxEnabled: autoApplyAiEdits && autoSfx,
          sfxCues: [],
          captions: [],
          thumbnailUrl: fs.existsSync(thumbPath)
            ? `/api/videos/${project.id}/clip-thumb/${clipId}`
            : `/api/videos/${project.id}/thumbnail/0`,
        });
      }
    }

    const rankedClips = rankClipsByHookPriority(normalizedClips);
    normalizedClips.splice(0, normalizedClips.length, ...rankedClips);

    const autoApplyAiEdits = !isGamingHookWorkflow && settings.autoApplyAiEdits !== false;
    // Even when autoApplyAiEdits is disabled, acoustically align initial clip captions if audio exists
    if (normalizedClips.length > 0 && !autoApplyAiEdits && !isGamingHookWorkflow && project.hasAudio) {
      for (const clip of normalizedClips) {
        if (!Array.isArray(clip.captions) || clip.captions.length === 0) continue;
        try {
          const clipDur = Math.max(0.8, clip.endTime - clip.startTime);
          const initVadPath = path.join(projWorkDir, `init_vad_${clip.id}.wav`);
          const fastSeek = Math.max(0, clip.startTime - 2);
          const fineSeek = clip.startTime - fastSeek;
          await execFileAsync(FFMPEG_BIN, [
            "-y",
            "-ss",
            fastSeek.toFixed(3),
            "-i",
            project.filePath,
            "-vn",
            "-af",
            `atrim=start=${fineSeek.toFixed(3)}:duration=${clipDur.toFixed(3)},asetpts=PTS-STARTPTS,highpass=f=145,lowpass=f=3800`,
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "pcm_s16le",
            initVadPath,
          ]);
          const env = await analyzeWavSpeechEnvelope(initVadPath, clipDur);
          const alignedInit = normalizeAlignedBeats(
            clip.captions.map((c) => ({
              start: Number((c.start - clip.startTime).toFixed(3)),
              end: Number((c.end - clip.startTime).toFixed(3)),
              text: c.text,
              emphasisWord: c.emphasisWord,
              words: c.words?.map((w) => ({
                word: w.word,
                start: Number((w.start - clip.startTime).toFixed(3)),
                end: Number((w.end - clip.startTime).toFixed(3)),
              })),
            })),
            env.speechWindows,
            env.vocalOnsets,
            clip.startTime,
            clipDur,
            env
          );
          if (alignedInit.length > 0) {
            clip.captions = alignedInit;
          }
          if (fs.existsSync(initVadPath)) fs.unlinkSync(initVadPath);
        } catch {
          // Keep original captions on fallback
        }
      }
    }

    // Refine each clip's subtitles, AI hook overlay & Auto-SFX cues sequentially to respect rate/quota limits
    const autoSfx = settings.autoSfx !== false;
    if (normalizedClips.length > 0 && (autoApplyAiEdits || isGamingHookWorkflow)) {
      onStage?.(
        isGamingHookWorkflow
          ? "Syncing speech timestamps for Gaming Hook clips..."
          : autoSfx
          ? "Auto-adding AI subtitles, hook text & Auto-SFX..."
          : "Precision-syncing AI subtitles & hook text..."
      );
      let quotaStopped = false;
      for (const clip of normalizedClips) {
        if (quotaStopped) break;

        if (project.hasAudio) {
          const hint = [clip.title, settings.focusTopic].filter(Boolean).join(" · ");
          for (let capAttempt = 0; capAttempt < 2; capAttempt++) {
            try {
              if (capAttempt > 0) await new Promise((r) => setTimeout(r, 650));
              const aligned = await generateClipCaptionsWithGemini(
                project,
                clip.startTime,
                clip.endTime,
                hint
              );
              if (aligned.length > 0) {
                clip.captions = aligned;
              }
              break;
            } catch (err) {
              if (isQuotaError(err)) {
                quotaStopped = true;
                break;
              }
              if (capAttempt === 1) {
                // Keep initial captions if slice alignment fails after retry
              }
            }
          }
        }

        const hasScoreHook =
          Boolean(clip.hook && clip.hook.trim()) &&
          clip.hook.trim() !== "Additional highlight window";
        if (!quotaStopped && !isGamingHookWorkflow && autoApplyAiEdits && !hasScoreHook) {
          try {
            const generatedHook = await generateOnScreenTextForClip(project, {
              startTime: clip.startTime,
              endTime: clip.endTime,
              mode: "hook",
              customPrompt: "",
              title: clip.title,
              hook: clip.hook,
              captions: clip.captions,
            });
            if (generatedHook.length > 0) {
              clip.onScreenTextEnabled = true;
              clip.onScreenTexts = generatedHook;
            }
          } catch (err) {
            if (isQuotaError(err)) {
              quotaStopped = true;
              break;
            }
            // Keep initial fallback hook text
          }
        }

        if (!quotaStopped && !isGamingHookWorkflow && autoApplyAiEdits && autoSfx && !settings.autoEditStyle) {
          try {
            const cues = await generateAutoSfxForClip(project, {
              startTime: clip.startTime,
              endTime: clip.endTime,
              title: clip.title,
              hook: clip.hook,
              endingEffect: clip.endingEffect || "none",
              beatPulse: Boolean(clip.beatPulse),
              impactShake: Boolean(clip.impactShake),
              intensity: "balanced",
              videoMode: settings.videoMode || project.videoMode || "standard",
              captions: clip.captions,
            });
            clip.sfxEnabled = true;
            clip.sfxCues = cues;
          } catch (err) {
            if (isQuotaError(err)) {
              quotaStopped = true;
              break;
            }
            // Keep clip valid even if individual SFX generation fails
          }
        }

        if (!quotaStopped && settings.autoEditStyle) {
          onStage?.(`Building AI Auto-Edit timeline (${settings.autoEditStyle})...`);
          try {
            const autoEdited = await runAiAutoEditForClip(project, clip, settings.autoEditStyle, {
              skullFraming: settings.skullFraming,
              skullVariant: settings.skullVariant,
              censorProfanity: settings.censorProfanity,
            });
            Object.assign(clip, autoEdited.updatedFields);
          } catch (err) {
            if (isQuotaError(err)) {
              quotaStopped = true;
              break;
            }
          }
        }
      }
    }

    const transcript: TranscriptLine[] = (parsed.transcript ?? [])
      .map((line, idx) => ({
        id: `tr_${idx}`,
        start: Number(clamp(Number(line.start) || 0, 0, project.duration).toFixed(2)),
        end: Number(clamp(Number(line.end) || 0, 0, project.duration).toFixed(2)),
        text: String(line.text || "").trim(),
      }))
      .filter((l) => l.text.length > 0);

    return {
      summary: String(parsed.summary || "").trim(),
      clips: normalizedClips,
      transcript,
    };
  } finally {
    if (uploadedFileName && ai) {
      try {
        await ai.files.delete({ name: uploadedFileName });
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

function findWavDataChunk(buf: Buffer): { dataOffset: number; dataSize: number; sampleRate: number } | null {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    return null;
  }
  let pos = 12;
  let sampleRate = 16000;
  while (pos + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", pos, pos + 4);
    const chunkSize = buf.readUInt32LE(pos + 4);
    if (chunkId === "fmt " && pos + 8 + 16 <= buf.length) {
      sampleRate = buf.readUInt32LE(pos + 12) || 16000;
    } else if (chunkId === "data") {
      return {
        dataOffset: pos + 8,
        dataSize: Math.min(chunkSize, buf.length - (pos + 8)),
        sampleRate,
      };
    }
    pos += 8 + chunkSize + (chunkSize % 2);
  }
  return null;
}

function buildWavFromPcm(pcmSlice: Buffer, sampleRate = 16000): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmSlice.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM
  header.writeUInt16LE(1, 20); // linear PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36);
  header.writeUInt32LE(pcmSlice.length, 40);
  return Buffer.concat([header, pcmSlice]);
}

async function detectSpeechIntervals(
  audioPath: string,
  totalDur: number
): Promise<Array<{ start: number; end: number }>> {
  const env = await analyzeWavSpeechEnvelope(audioPath, totalDur);
  return env.speechWindows;
}

async function analyzeWavSpeechEnvelope(
  audioPath: string,
  totalDur: number
): Promise<AcousticEnvelope> {
  // Exact 10ms RMS + calibrated vocal onset detection directly from 16kHz mono PCM WAV
  try {
    if (fs.existsSync(audioPath) && audioPath.endsWith(".wav")) {
      const buf = fs.readFileSync(audioPath);
      const chunkInfo = findWavDataChunk(buf);
      if (chunkInfo && chunkInfo.dataSize >= 3200) {
        const frameMs = 10;
        const samplesPerFrame = Math.max(80, Math.round((chunkInfo.sampleRate * frameMs) / 1000));
        const totalSamples = Math.floor(chunkInfo.dataSize / 2);
        const frameCount = Math.floor(totalSamples / samplesPerFrame);
        if (frameCount > 5) {
          const rmsDbs: number[] = new Array(frameCount);
          for (let f = 0; f < frameCount; f++) {
            const baseByte = chunkInfo.dataOffset + f * samplesPerFrame * 2;
            let sumSq = 0;
            for (let s = 0; s < samplesPerFrame; s++) {
              const sample = buf.readInt16LE(baseByte + s * 2) / 32768;
              sumSq += sample * sample;
            }
            const rms = Math.sqrt(sumSq / samplesPerFrame);
            rmsDbs[f] = rms > 1e-6 ? 20 * Math.log10(rms) : -96;
          }
          const env = buildAcousticEnvelopeFromRms(rmsDbs, totalDur, frameMs);
          if (env.speechWindows.length > 0) {
            return env;
          }
        }
      }
    }
  } catch {
    // Fall through to FFmpeg silencedetect fallback
  }

  try {
    const { stderr } = await execFileAsync(FFMPEG_BIN, [
      "-i",
      audioPath,
      "-af",
      "highpass=f=145,lowpass=f=3800,silencedetect=noise=-34dB:d=0.05",
      "-f",
      "null",
      "-",
    ]);
    const silences: Array<{ start: number; end: number }> = [];
    let curStart: number | null = null;
    for (const line of stderr.split("\n")) {
      const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
      if (startMatch) curStart = Number(startMatch[1]);
      const endMatch = line.match(/silence_end:\s*([0-9.]+)/);
      if (endMatch) {
        silences.push({ start: curStart ?? 0, end: Number(endMatch[1]) });
        curStart = null;
      }
    }
    if (curStart !== null) {
      silences.push({ start: curStart, end: totalDur });
    }
    const speechWindows: Array<{ start: number; end: number }> = [];
    let cursor = 0;
    for (const s of silences) {
      if (s.start - cursor >= 0.05) {
        speechWindows.push({
          start: Number(cursor.toFixed(3)),
          end: Number(Math.min(totalDur, s.start).toFixed(3)),
        });
      }
      cursor = Math.max(cursor, s.end);
    }
    if (totalDur - cursor >= 0.05) {
      speechWindows.push({
        start: Number(cursor.toFixed(3)),
        end: Number(totalDur.toFixed(3)),
      });
    }
    const windows = speechWindows.length > 0 ? speechWindows : [{ start: 0, end: Number(totalDur.toFixed(3)) }];
    const cov = windows.reduce((a, w) => a + (w.end - w.start), 0) / Math.max(0.2, totalDur);
    return {
      speechWindows: windows,
      vocalOnsets: windows.map((w) => w.start),
      noiseFloorDb: -45,
      threshDb: -34,
      rmsDbs: [],
      hasClearPauses: cov >= 0.06 && cov <= 0.91,
    };
  } catch {
    return {
      speechWindows: [{ start: 0, end: Number(totalDur.toFixed(3)) }],
      vocalOnsets: [0],
      noiseFloorDb: -45,
      threshDb: -34,
      rmsDbs: [],
      hasClearPauses: false,
    };
  }
}

type SubtitleLanguage = "auto" | "en" | "hinglish" | "hi" | "es" | "fr" | "de";

function getSubtitleLanguageInstruction(language: SubtitleLanguage = "auto"): string {
  switch (language) {
    case "hinglish":
      return "Output all Hindi/Hinglish and English spoken words in clean Roman/Latin Hinglish script (e.g. 'BHAI YE KYA HUA', 'NO WAY BRO', 'DEKHO IDHAR') — never Devanagari.";
    case "en":
      return "Output clean English subtitles. Preserve spoken English verbatim, and naturally translate any non-English phrases into punchy English.";
    case "hi":
      return "Output clean Hindi subtitles in natural Devanagari script (preserving English gaming/slang terms cleanly when spoken).";
    case "es":
      return "Output clean Spanish subtitles matching the spoken dialogue accurately.";
    case "fr":
      return "Output clean, natural French subtitles matching the spoken dialogue accurately (use proper French accents and phrasing).";
    case "de":
      return "Output clean, natural German subtitles matching the spoken dialogue accurately (use proper German umlauts, capitalization, and phrasing).";
    default:
      return "Preserve the exact spoken language(s) verbatim without translating.";
  }
}

function getContentLanguageInstruction(language: SubtitleLanguage = "auto"): string {
  switch (language) {
    case "en":
      return "Write all titles, captions/descriptions, hooks, angle labels, and onScreenBanner strictly in natural English.";
    case "hinglish":
      return "Write all titles, captions/descriptions, hooks, angle labels, and onScreenBanner in punchy Roman/Latin Hinglish (Hindi written in English letters, never Devanagari, mixed naturally with everyday English words).";
    case "hi":
      return "Write all titles, captions/descriptions, hooks, angle labels, and onScreenBanner in natural Hindi using Devanagari script.";
    case "es":
      return "Write all titles, captions/descriptions, hooks, angle labels, and onScreenBanner strictly in natural Spanish.";
    case "fr":
      return "Write all titles, captions/descriptions, hooks, angle labels, and onScreenBanner strictly in natural French (with proper French accents).";
    case "de":
      return "Write all titles, captions/descriptions, hooks, angle labels, and onScreenBanner strictly in natural German (with proper German spelling and umlauts).";
    default:
      return "Match the primary spoken language of the clip content naturally (default to English if unclear).";
  }
}

async function alignSingleAudioSegmentWithGemini(opts: {
  ai: GoogleGenAI | null;
  audioPart: { inlineData: { mimeType: string; data: string } };
  segDur: number;
  segOffset?: number;
  clipStartTime?: number;
  speechWindows: Array<{ start: number; end: number }>;
  vocalOnsets: number[];
  contextHint?: string;
  language?: SubtitleLanguage;
}): Promise<
  Array<{
    start: number;
    end: number;
    text: string;
    emphasisWord?: string;
    words?: Array<{ word: string; start: number; end: number }>;
  }>
> {
  const {
    ai,
    audioPart,
    segDur,
    segOffset = 0,
    clipStartTime = 0,
    speechWindows,
    vocalOnsets,
    contextHint,
    language = "auto",
  } = opts;
  const langRule = getSubtitleLanguageInstruction(language);

  // Pass 1: Frame-accurate Whisper word-level transcription when Groq/OpenAI ASR is available,
  // falling back to standard verbatim transcription if unavailable
  let verbatimTranscript = "";
  let whisperWords: WhisperWordTimestamp[] = [];
  try {
    const whisperVerbose = await transcribeAudioWithWordTimestamps({
      audioPart,
      promptHint: language === "auto" || language === "hinglish" ? contextHint : undefined,
      language: language === "hinglish" || language === "auto" ? undefined : language,
      mode: getActiveAiMode(),
    });
    if (whisperVerbose && whisperVerbose.text) {
      verbatimTranscript = whisperVerbose.text;
      whisperWords = whisperVerbose.words.filter(
        (w) => w.start >= 0 && w.start < segDur && w.end > w.start
      );
    }
  } catch {
    // Fallback below
  }

  if (!verbatimTranscript) {
    try {
      const asrRes = await runTaskWithFallback({
        task: "audio_transcription",
        mode: getActiveAiMode(),
        asrHint: contextHint || undefined,
        asrLanguage: language,
        requirements: {
          requiresAudioTranscription: true,
        },
        contents: {
          parts: [
            audioPart,
            {
              text: `Listen carefully to this ${segDur.toFixed(2)}s audio clip and transcribe EVERY spoken word verbatim in exact chronological order. Output plain text ONLY (no timestamps, no commentary). Never invent words, paraphrase, or skip words. If there is NO spoken dialogue (only silence, noise, or instrumental music), reply with exactly: NO_SPEECH. ${langRule}${contextHint ? ` Topic context: "${contextHint}".` : ""}`,
            },
          ],
        },
      });
      verbatimTranscript = (asrRes.text ?? "").trim();
    } catch {
      // Proceed to direct audio alignment pass below
    }
  }

  if (verbatimTranscript.toUpperCase() === "NO_SPEECH" || verbatimTranscript === "[NO_SPEECH]") {
    return [];
  }

  const windowsSummary = speechWindows
    .map((w, i) => {
      const next = speechWindows[i + 1];
      const gap = next ? next.start - w.end : 0;
      return `[${w.start.toFixed(2)}s-${w.end.toFixed(2)}s]${gap >= 0.12 ? ` (pause ${gap.toFixed(2)}s)` : ""}`;
    })
    .join(" ");

  const onsetSample = vocalOnsets.slice(0, 90).map((t) => `${t.toFixed(2)}s`).join(", ");
  const whisperWordAnchorSummary =
    whisperWords.length > 0
      ? whisperWords
          .slice(0, 140)
          .map((w) => `${w.word}(${w.start.toFixed(2)}-${w.end.toFixed(2)})`)
          .join(" ")
      : "";

  const firstSpeechStart = Math.max(
    speechWindows[0]?.start ?? 0,
    whisperWords[0]?.start ?? 0
  );

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    audioPart,
    {
      text: `Perform word-level speech alignment and kinetic caption segmentation for this ${segDur.toFixed(2)}s speech recording.
Measured waveform acoustic bursts (relative to 0.00s): ${windowsSummary}.
${onsetSample ? `Measured sharpest vocal energy onsets: [${onsetSample}].` : ""}
${whisperWordAnchorSummary ? `Measured Whisper Word Timestamps (frame-accurate speech timing — use these exact word start/end timings unless converting script): ${whisperWordAnchorSummary}.` : ""}
${verbatimTranscript ? `Verbatim ASR Transcript (reference speech wording & order): "${verbatimTranscript}"` : ""}
${contextHint && language === "auto" ? `Context hint: "${contextHint}"` : ""}
Language & Script Rule: ${langRule}

Strict Accuracy Rules:
1. ${
        language !== "auto"
          ? `Strictly follow the Language & Script Rule above. Use the spoken audio${verbatimTranscript ? " and Verbatim ASR Transcript" : ""} in exact chronological order, and translate or convert script cleanly into the requested target language/script whenever the audio or transcript is in another language. Never skip spoken beats or hallucinate extra ideas.`
          : verbatimTranscript
          ? "Use the exact spoken words from Verbatim ASR Transcript in chronological order without replacing, summarizing, skipping, or hallucinating extra words."
          : "Reproduce the spoken words verbatim in chronological order without skipping words, paraphrasing, or hallucinating unspoken text."
      } Preserve high-energy shout punctuation like "!!!" when the speaker screams/exclaims loudly.
2. Break speech into natural, scannable 2 to 4 word beats (max ~24 characters per beat). Break cleanly after punctuation and ALWAYS start a new beat after any pause >= 0.22s.
3. For EVERY word in each beat, output exact { word, start, end } in seconds RELATIVE TO 0.00s (strictly within [${firstSpeechStart.toFixed(2)}, ${segDur.toFixed(2)}]). NEVER anticipate or start a word BEFORE the voice begins sounding (${firstSpeechStart.toFixed(2)}s).
4. Lock each phrase and word start tightly to the exact moment the syllable begins sounding in audio (never earlier than its Measured Whisper Word Timestamp or sharp vocal onset burst).
5. Keep words chronological (word[i+1].start >= word[i].end), with beat start = first word start and beat end = last word end.
6. Pick 1 high-impact emphasisWord from each beat when natural.`,
    },
  ];

  const captionSchema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        start: { type: Type.NUMBER },
        end: { type: Type.NUMBER },
        text: { type: Type.STRING },
        emphasisWord: { type: Type.STRING },
        words: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              word: { type: Type.STRING },
              start: { type: Type.NUMBER },
              end: { type: Type.NUMBER },
            },
            required: ["word", "start", "end"],
          },
        },
      },
      required: ["start", "end", "text", "words"],
    },
  };

  let rawParsed: Array<{
    start: number;
    end: number;
    text: string;
    emphasisWord?: string;
    words?: Array<{ word: string; start: number; end: number }>;
  }> = [];
  try {
    const response = await generateWithFallback(ai, {
      task: "caption_generation",
      requirements: {
        requiresAudioInput: true,
        requiresJson: true,
        allowTextFallback: Boolean(verbatimTranscript),
      },
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: captionSchema,
      },
    });
    const parsedCandidate = JSON.parse((response.text ?? "[]").trim());
    if (!Array.isArray(parsedCandidate)) {
      throw new Error("Caption alignment response was not a JSON array.");
    }
    rawParsed = parsedCandidate;
  } catch (err) {
    // If Whisper gave exact word timestamps, build beats straight from Whisper timing
    if (whisperWords.length > 0) {
      const wBeats: typeof rawParsed = [];
      let bucket: WhisperWordTimestamp[] = [];
      for (let i = 0; i < whisperWords.length; i++) {
        const w = whisperWords[i];
        const prev = bucket[bucket.length - 1];
        const charLen = bucket.map((b) => b.word).join(" ").length + 1 + w.word.length;
        if (bucket.length > 0 && (w.start - prev.end >= 0.22 || bucket.length >= 4 || charLen > 24)) {
          wBeats.push({
            start: bucket[0].start,
            end: bucket[bucket.length - 1].end,
            text: bucket.map((b) => b.word).join(" "),
            words: bucket,
          });
          bucket = [w];
        } else {
          bucket.push(w);
        }
      }
      if (bucket.length > 0) {
        wBeats.push({
          start: bucket[0].start,
          end: bucket[bucket.length - 1].end,
          text: bucket.map((b) => b.word).join(" "),
          words: bucket,
        });
      }
      if (wBeats.length > 0) return wBeats;
    }

    if (verbatimTranscript) {
      const effectiveWindows =
        speechWindows.length > 0
          ? speechWindows
          : [{ start: 0.05, end: Math.max(0.25, segDur - 0.05) }];
      const words = verbatimTranscript.split(/\s+/).filter(Boolean);
      const totalSpeechDur = Math.max(
        0.2,
        effectiveWindows.reduce((acc, w) => acc + Math.max(0.05, w.end - w.start), 0)
      );
      const weights = words.map((w) => Math.max(2, w.replace(/[^a-z0-9]/gi, "").length) + 1.5);
      const totalWeight = Math.max(1, weights.reduce((a, b) => a + b, 0));

      const mappedWords: Array<{ word: string; start: number; end: number }> = [];
      let speechPos = 0;
      const mapSpeechOffsetToTime = (offset: number): number => {
        let acc = 0;
        for (const w of effectiveWindows) {
          const wDur = Math.max(0.05, w.end - w.start);
          if (offset <= acc + wDur) {
            return Number((w.start + (offset - acc)).toFixed(3));
          }
          acc += wDur;
        }
        return effectiveWindows[effectiveWindows.length - 1].end;
      };

      for (let i = 0; i < words.length; i++) {
        const wSpan = (weights[i] / totalWeight) * totalSpeechDur;
        const tStart = snapTimestampToSpeechWindow(
          mapSpeechOffsetToTime(speechPos),
          "start",
          effectiveWindows,
          vocalOnsets,
          0.08
        );
        speechPos = Math.min(totalSpeechDur, speechPos + wSpan);
        const tEnd = Math.max(tStart + 0.05, mapSpeechOffsetToTime(speechPos));
        mappedWords.push({ word: words[i], start: tStart, end: tEnd });
      }

      const fallbackBeats: Array<{
        start: number;
        end: number;
        text: string;
        words: Array<{ word: string; start: number; end: number }>;
      }> = [];
      for (let i = 0; i < mappedWords.length; i += 3) {
        const chunk = mappedWords.slice(i, i + 3);
        fallbackBeats.push({
          start: chunk[0].start,
          end: chunk[chunk.length - 1].end,
          text: chunk.map((c) => c.word).join(" "),
          words: chunk,
        });
      }
      return fallbackBeats;
    }
    throw err;
  }

  // Recover cleanly if AI emitted clip-absolute or video-absolute timestamps instead of segment-relative [0..segDur]
  const afterClipShift = detectAndRemoveTimestampOffset(rawParsed, clipStartTime + segOffset, segDur);
  const segRelativeParsed = detectAndRemoveTimestampOffset(afterClipShift, segOffset, segDur);

  // Anchor word timings back onto measured Whisper verbose_json word timestamps when available
  return (
    whisperWords.length > 0
      ? applyWhisperWordAnchors(segRelativeParsed, whisperWords)
      : segRelativeParsed
  ) as typeof rawParsed;
}

function buildSilenceAlignedChunks(
  speechWindows: Array<{ start: number; end: number }>,
  totalDur: number,
  targetChunkSec = 12
): Array<{ start: number; end: number }> {
  const maxChunk = targetChunkSec + 4;
  if (totalDur <= maxChunk) return [{ start: 0, end: totalDur }];
  const chunks: Array<{ start: number; end: number }> = [];
  let cursor = 0;

  while (cursor < totalDur - 0.8) {
    const remaining = totalDur - cursor;
    if (remaining <= maxChunk) {
      chunks.push({ start: cursor, end: totalDur });
      break;
    }

    const idealEnd = cursor + targetChunkSec;
    let bestSplit = idealEnd;
    let bestDist = Infinity;

    for (let i = 0; i < speechWindows.length - 1; i++) {
      const gapStart = speechWindows[i].end;
      const gapEnd = speechWindows[i + 1].start;
      const gapMid = (gapStart + gapEnd) / 2;
      if (gapMid >= cursor + Math.max(5, targetChunkSec * 0.5) && gapMid <= cursor + maxChunk) {
        const score = Math.abs(gapMid - idealEnd) - Math.min(0.5, (gapEnd - gapStart) * 0.6) * 5;
        if (score < bestDist) {
          bestDist = score;
          bestSplit = gapMid;
        }
      }
    }

    bestSplit = Number(
      clamp(bestSplit, cursor + Math.max(5, targetChunkSec * 0.45), Math.min(totalDur - 2.5, cursor + maxChunk)).toFixed(3)
    );
    chunks.push({ start: cursor, end: bestSplit });
    cursor = bestSplit;
  }

  return chunks;
}

async function generateClipCaptionsWithGemini(
  project: ProjectInternal,
  startTime: number,
  endTime: number,
  contextHint?: string,
  language: SubtitleLanguage = "auto"
): Promise<CaptionBeat[]> {
  if (getActiveAiMode() === "offline") {
    const dur = Math.max(1, endTime - startTime);
    const step = clamp(dur / Math.max(2, Math.min(6, Math.round(dur / 3))), 1.5, 4);
    const beats: CaptionBeat[] = [];
    let t = startTime;
    let idx = 0;
    while (t < endTime - 0.3 && idx < 12) {
      const nextT = Math.min(endTime, t + step);
      beats.push({
        id: `cap_off_${Date.now().toString(36)}_${idx}`,
        start: Number(t.toFixed(2)),
        end: Number(nextT.toFixed(2)),
        text: `Caption ${idx + 1} (edit text)`,
        emphasisWord: `Caption`,
      });
      t = nextT;
      idx++;
    }
    return beats;
  }
  const ai = getAiClientOrNull();
  const projWorkDir = path.join(WORK_DIR, project.id);
  fs.mkdirSync(projWorkDir, { recursive: true });
  const dur = Math.max(1, endTime - startTime);
  const useWav = dur <= 240;
  const uid = `${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const clipAudioPath = path.join(projWorkDir, `slice_${uid}.${useWav ? "wav" : "mp3"}`);
  const vadAudioPath = path.join(projWorkDir, `slice_vad_${uid}.wav`);
  const cleanAudioPath = path.join(projWorkDir, `slice_clean_${uid}.wav`);

  const buildResilientLocalCaptions = (
    speechWindows?: Array<{ start: number; end: number }>
  ): CaptionBeat[] => {
    if (speechWindows && speechWindows.length > 0) {
      return speechWindows.slice(0, 18).map((sw, idx) => ({
        id: `cap_hyb_${Date.now().toString(36)}_${idx}`,
        start: Number((startTime + sw.start).toFixed(2)),
        end: Number(Math.max(startTime + sw.start + 0.35, Math.min(endTime, startTime + sw.end)).toFixed(2)),
        text: `Speech beat ${idx + 1} (edit text)`,
        emphasisWord: `beat`,
      }));
    }
    const step = clamp(dur / Math.max(2, Math.min(6, Math.round(dur / 3))), 1.5, 4);
    const beats: CaptionBeat[] = [];
    let t = startTime;
    let idx = 0;
    while (t < endTime - 0.3 && idx < 12) {
      const nextT = Math.min(endTime, t + step);
      beats.push({
        id: `cap_hyb_${Date.now().toString(36)}_${idx}`,
        start: Number(t.toFixed(2)),
        end: Number(nextT.toFixed(2)),
        text: `Caption ${idx + 1} (edit text)`,
        emphasisWord: `Caption`,
      });
      t = nextT;
      idx++;
    }
    return beats;
  };

  try {
    if (!project.hasAudio) {
      const thumbPath = path.join(projWorkDir, `slice_frame_${uid}.jpg`);
      await generateClipThumbnail(project.filePath, thumbPath, startTime + dur * 0.5);
      if (!fs.existsSync(thumbPath)) return [];
      const langRule = getSubtitleLanguageInstruction(language);
      try {
        const visualResp = await generateWithFallback(ai, {
          task: "caption_generation",
          requirements: { requiresVision: true, requiresAudioInput: false, requiresJson: true },
          contents: {
            parts: [
              { inlineData: { mimeType: "image/jpeg", data: fs.readFileSync(thumbPath).toString("base64") } },
              {
                text: `This ${dur.toFixed(1)}s video clip has no audio track. Create concise punchy visual caption beats across [0, ${dur.toFixed(1)}]. ${langRule}`,
              },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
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
        });
        const parsed = JSON.parse((visualResp.text ?? "[]").trim());
        return Array.isArray(parsed)
          ? normalizeAlignedBeats(parsed, [{ start: 0, end: dur }], [], startTime, dur)
          : [];
      } catch (visErr) {
        if (isHybridLikeMode(getActiveAiMode())) {
          return buildResilientLocalCaptions();
        }
        throw visErr;
      } finally {
        try {
          if (fs.existsSync(thumbPath)) fs.unlinkSync(thumbPath);
        } catch {
          // ignore
        }
      }
    }

    // 1. Extract sample-accurate 16kHz mono audio matching renderClipExport's exact two-stage seek & PTS alignment
    const fastSeek = Math.max(0, startTime - 2);
    const fineSeek = startTime - fastSeek;
    const audioExtractArgs: string[] = [
      "-y",
      "-ss",
      fastSeek.toFixed(3),
      "-i",
      project.filePath,
      "-vn",
      "-af",
      `atrim=start=${fineSeek.toFixed(3)}:duration=${dur.toFixed(3)},asetpts=PTS-STARTPTS`,
      "-ac",
      "1",
      "-ar",
      "16000",
      ...(useWav ? ["-c:a", "pcm_s16le"] : ["-c:a", "libmp3lame", "-b:a", "48k"]),
      clipAudioPath,
    ];
    await execFileAsync(FFMPEG_BIN, audioExtractArgs);

    if (!fs.existsSync(clipAudioPath) || fs.statSync(clipAudioPath).size === 0) {
      return [];
    }

    // 2. Band-pass filter (145Hz-3800Hz) without compressor/AGC distortion for clean vocal-only VAD & onset detection
    let vadSourcePath = clipAudioPath;
    if (useWav) {
      try {
        await execFileAsync(FFMPEG_BIN, [
          "-y",
          "-i",
          clipAudioPath,
          "-af",
          "highpass=f=145,lowpass=f=3800",
          "-c:a",
          "pcm_s16le",
          vadAudioPath,
        ]);
        if (fs.existsSync(vadAudioPath) && fs.statSync(vadAudioPath).size > 44) {
          vadSourcePath = vadAudioPath;
        }
      } catch {
        vadSourcePath = clipAudioPath;
      }
    }

    // Analyze true acoustic envelope on vocal-band WAV (10ms RMS + calibrated speech bursts + vocal onsets)
    const envelope = await analyzeWavSpeechEnvelope(vadSourcePath, dur);

    // 3. Produce a speech-enhanced copy (high-pass + gentle normalization, zero latency shift) for clearer ASR listening
    let asrWavPath = clipAudioPath;
    if (useWav) {
      try {
        await execFileAsync(FFMPEG_BIN, [
          "-y",
          "-i",
          clipAudioPath,
          "-af",
          "highpass=f=85,dynaudnorm=f=120:g=13",
          "-c:a",
          "pcm_s16le",
          cleanAudioPath,
        ]);
        if (fs.existsSync(cleanAudioPath) && fs.statSync(cleanAudioPath).size > 44) {
          asrWavPath = cleanAudioPath;
        }
      } catch {
        asrWavPath = clipAudioPath;
      }
    }

    // 4. Segment into silence-aligned ~12s chunks so word timestamps stay rock-solid end-to-end
    const rawAsrBuf = fs.readFileSync(asrWavPath);
    const wavChunkInfo = useWav ? findWavDataChunk(rawAsrBuf) : null;
    const chunks = useWav && wavChunkInfo ? buildSilenceAlignedChunks(envelope.speechWindows, dur, 12) : [{ start: 0, end: dur }];

    const allAlignedBeats: Array<{
      start: number;
      end: number;
      text: string;
      emphasisWord?: string;
      words?: Array<{ word: string; start: number; end: number }>;
    }> = [];

    try {
      if (chunks.length > 1 && wavChunkInfo) {
        const bytesPerSec = wavChunkInfo.sampleRate * 2;
        const chunkResults = new Array<typeof allAlignedBeats>(chunks.length);
        const concurrency = 2;
        for (let i = 0; i < chunks.length; i += concurrency) {
          const batch = chunks.slice(i, i + concurrency);
          await Promise.all(
            batch.map(async (seg, bOffset) => {
              const idx = i + bOffset;
              const segDur = Math.max(0.5, seg.end - seg.start);
              const startByte = Math.floor(seg.start * bytesPerSec) & ~1;
              const endByte = Math.min(wavChunkInfo.dataSize, Math.ceil(seg.end * bytesPerSec) & ~1);
              const pcmSlice = rawAsrBuf.subarray(wavChunkInfo.dataOffset + startByte, wavChunkInfo.dataOffset + endByte);
              const segWav = buildWavFromPcm(pcmSlice, wavChunkInfo.sampleRate);

              const segWindows = envelope.speechWindows
                .filter((w) => w.end > seg.start && w.start < seg.end)
                .map((w) => ({
                  start: Number(Math.max(0, w.start - seg.start).toFixed(3)),
                  end: Number(Math.min(segDur, w.end - seg.start).toFixed(3)),
                }));
              const segOnsets = envelope.vocalOnsets
                .filter((t) => t >= seg.start && t <= seg.end)
                .map((t) => Number((t - seg.start).toFixed(3)));

              const segBeats = await alignSingleAudioSegmentWithGemini({
                ai,
                audioPart: { inlineData: { mimeType: "audio/wav", data: segWav.toString("base64") } },
                segDur,
                segOffset: seg.start,
                clipStartTime: startTime,
                speechWindows: segWindows.length > 0 ? segWindows : [{ start: 0, end: segDur }],
                vocalOnsets: segOnsets,
                contextHint,
                language,
              });

              chunkResults[idx] = segBeats.map((sb) => ({
                ...sb,
                start: Number(sb.start || 0) + seg.start,
                end: Number(sb.end || 0) + seg.start,
                words: Array.isArray(sb.words)
                  ? sb.words.map((w) => ({
                      ...w,
                      start: Number(w.start || 0) + seg.start,
                      end: Number(w.end || 0) + seg.start,
                    }))
                  : undefined,
              }));
            })
          );
        }
        for (const cr of chunkResults) {
          if (cr) allAlignedBeats.push(...cr);
        }
      } else {
        const segBeats = await alignSingleAudioSegmentWithGemini({
          ai,
          audioPart: {
            inlineData: {
              mimeType: useWav ? "audio/wav" : "audio/mp3",
              data: rawAsrBuf.toString("base64"),
            },
          },
          segDur: dur,
          segOffset: 0,
          clipStartTime: startTime,
          speechWindows: envelope.speechWindows,
          vocalOnsets: envelope.vocalOnsets,
          contextHint,
          language,
        });
        allAlignedBeats.push(...segBeats);
      }
    } catch (alignErr) {
      if (isHybridLikeMode(getActiveAiMode())) {
        return buildResilientLocalCaptions(envelope.speechWindows);
      }
      if (alignErr instanceof Error && alignErr.message.trim()) {
        throw alignErr;
      }
      throw new Error("AI caption alignment failed.");
    }

    return normalizeAlignedBeats(
      allAlignedBeats,
      envelope.speechWindows,
      envelope.vocalOnsets,
      startTime,
      dur,
      envelope
    );
  } finally {
    for (const p of [clipAudioPath, vadAudioPath, cleanAudioPath]) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // ignore
      }
    }
  }
}

async function generateOnScreenTextForClip(
  project: ProjectInternal,
  params: {
    clipId?: string;
    startTime: number;
    endTime: number;
    mode: "hook" | "callouts" | "full" | "relatable";
    customPrompt?: string;
    title?: string;
    hook?: string;
    reason?: string;
    category?: string;
    language?: SubtitleLanguage;
    captions?: CaptionBeat[];
    continuous?: boolean;
  }
): Promise<OnScreenTextItem[]> {
  const startTime = clamp(Number(params.startTime) || 0, 0, project.duration);
  const endTime = clamp(
    Number(params.endTime) || project.duration,
    startTime + 1,
    project.duration
  );
  const dur = Math.max(1, endTime - startTime);
  const mode = params.mode || "hook";
  const customPrompt = String(params.customPrompt || "").trim();
  const matchedClip = params.clipId
    ? project.clips.find((c) => c.id === params.clipId)
    : undefined;
  const language: SubtitleLanguage = params.language || matchedClip?.subtitleLanguage || "auto";
  const title = String(params.title || matchedClip?.title || "").trim();
  const hook = String(params.hook || matchedClip?.hook || "").trim();
  const reason = String(params.reason || matchedClip?.reason || "").trim();
  const category = String(params.category || matchedClip?.category || "").trim();

  let captions = Array.isArray(params.captions) ? params.captions : [];
  if (captions.length === 0 && Array.isArray(project.transcript) && project.transcript.length > 0) {
    captions = project.transcript
      .filter((t) => t.end > startTime - 0.5 && t.start < endTime + 0.5 && t.text?.trim())
      .map((t, i) => ({
        id: `tr_${i}`,
        start: clamp(t.start, startTime, endTime),
        end: clamp(t.end, startTime + 0.4, endTime),
        text: t.text.trim(),
      }));
  }

  const relatableContext = {
    startTime,
    endTime,
    title,
    hook,
    reason,
    category,
    customPrompt,
    language,
    captions,
  };

  const continuousRelatable = false;
  const buildLocalOnScreenTextItems = (): OnScreenTextItem[] => {
    if (mode === "relatable") {
      return buildContextAwareRelatableFallback(relatableContext, {
        continuous: false,
      });
    }
    const cleanedHook = hook.replace(/·.*$/, "").trim();
    const rawText = cleanedHook
      ? cleanedHook
      : (title || "WATCH THIS")
          .replace(/·.*$/, "")
          .trim()
          .split(/\s+/)
          .slice(0, 6)
          .join(" ")
          .toUpperCase();
    return [
      {
        id: `ost_loc_${Date.now()}_0`,
        text: rawText || "WATCH THIS",
        start: Number(startTime.toFixed(2)),
        end: Number((mode === "full" || mode === "callouts" ? endTime : Math.min(endTime, startTime + 4.5)).toFixed(2)),
      },
    ];
  };

  if (getActiveAiMode() === "offline") {
    return buildLocalOnScreenTextItems();
  }

  const transcriptSnippet = captions
    .map(
      (c) =>
        `[${Math.max(0, c.start - startTime).toFixed(1)}s–${Math.max(
          0.5,
          Math.min(dur, c.end - startTime)
        ).toFixed(1)}s] ${c.text}`
    )
    .join(" | ");

  const ai = getAiClientOrNull();
  const targetContinuousCount = Math.max(2, Math.min(10, Math.round(dur / 3.8)));
  const idealRelatableCount = continuousRelatable ? String(targetContinuousCount) : "1";
  const visualUnderstandingNotes = matchedClip?.aiVideoUnderstanding
    ? [
        matchedClip.aiVideoUnderstanding.summary,
        ...(matchedClip.aiVideoUnderstanding.reactions || [])
          .filter((r) => r.time >= startTime - 0.5 && r.time <= endTime + 0.5)
          .slice(0, 4)
          .map(
            (r) =>
              `[${Math.max(0, r.time - startTime).toFixed(1)}s] reaction: ${r.emotion}`
          ),
        ...(matchedClip.aiVideoUnderstanding.scenes || [])
          .filter((s) => s.end > startTime && s.start < endTime)
          .slice(0, 3)
          .map(
            (s) =>
              `[${Math.max(0, s.start - startTime).toFixed(1)}s] scene: ${s.description}`
          ),
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const languageRule =
    language === "en"
      ? "Write all on-screen text strictly in natural English."
      : language === "hinglish"
      ? "Write all on-screen text in natural Roman/Latin Hinglish (Hindi written in English letters, never Devanagari, mixed naturally with everyday English words)."
      : language === "hi"
      ? "Write all on-screen text in natural Hindi using Devanagari script."
      : language === "es"
      ? "Write all on-screen text strictly in natural Spanish."
      : language === "fr"
      ? "Write all on-screen text strictly in natural French (with proper French accents)."
      : language === "de"
      ? "Write all on-screen text strictly in natural German (with proper German spelling and umlauts)."
      : "Match the primary language of the clip content naturally (default to English if unclear).";

  const promptBody =
    mode === "relatable"
      ? `You are a sharp short-form social media creator writing RELATABLE on-screen text overlays (POV / candid inner thoughts / self-aware humor) for TikTok, Reels, and Shorts.

Video Summary: "${project.summary || ""}"
Video Mode: ${project.videoMode || "standard"}
Clip Title: "${title}"
Category: "${category || "General"}"
Why This Moment Hits (Context/Emotion/Humor): "${reason || hook || "Natural candid moment"}"
${visualUnderstandingNotes ? `Visual/Scene Notes: "${visualUnderstandingNotes}"` : ""}
Clip Duration: ${dur.toFixed(2)}s
Timestamped Spoken Captions (0.0s to ${dur.toFixed(2)}s): ${
          transcriptSnippet || "No spoken captions; base on clip context, title, and emotional beat."
        }
${customPrompt ? `Audience / Tone Direction: "${customPrompt}"` : ""}
Output Language Rule: ${languageRule}

Task: ${
        continuousRelatable
          ? `Create ${idealRelatableCount} DIFFERENT, varied relatable on-screen text segments that cover the ENTIRE clip from 0.0s to ${dur.toFixed(
              2
            )}s with NO blank gaps and NO repeated lines.`
          : `Create EXACTLY 1 single unified relatable, catchy, natural on-screen text overlay (NOT 2 separate texts) timed cleanly in [0.0, ${dur.toFixed(
              2
            )}].`
      }

Strict Rules:
${
  continuousRelatable
    ? `- Return ${idealRelatableCount} consecutive objects where segment[0].start = 0.0, each segment starts right where the previous ended (no blank gaps!), and segment[last].end = ${dur.toFixed(
        2
      )}.\n- NEVER repeat the same sentence twice — write a fresh, relatable reaction or inner thought matching each moment's dialogue, scene, or emotion.`
    : "- Return an array with EXACTLY 1 object. Never split into 2 different separate texts."
}
- Make the viewer think "that's literally me" or smile at the shared human experience, emotion, awkwardness, struggle, or humor in this exact clip.
- Keep each line short, natural, and effortless to read on mobile (3 to 9 words max; natural sentence/POV casing — NOT all-caps shouting).
- STRICTLY FORBIDDEN: generic clickbait ("WAIT FOR IT", "WATCH TILL THE END", "SHOCKING", "YOU WON'T BELIEVE", "THIS IS CRAZY", "KEY MOMENT"), generic filler, or copying the spoken subtitles verbatim.`
      : (() => {
          const modeInstruction =
            mode === "hook"
              ? `Create 1 high-retention opening hook overlay (3 to 7 words max) shown during the first 4.5 seconds (start: 0.0, end: ${Math.min(
                  dur,
                  4.5
                ).toFixed(1)}).`
              : mode === "full"
              ? `Create 1 punchy persistent headline (3 to 7 words max) displayed across the entire clip (start: 0.0, end: ${dur.toFixed(
                  1
                )}).`
              : `Create EXACTLY 1 single unified on-screen headline summarizing the clip's key moment (3 to 7 words max, start: 0.0, end: ${dur.toFixed(
                  1
                )}). Never split into 2 separate texts.`;

          return `You are a short-form viral video editor writing bold on-screen text overlays (NOT spoken subtitles — visual hook headlines and callouts placed near the top of a short).
Clip Title: "${title}"
Clip Hook: "${hook}"
Clip Duration: ${dur.toFixed(2)}s
Spoken Captions: ${transcriptSnippet || "No spoken captions; base on clip title and hook."}
${customPrompt ? `Creator Direction: "${customPrompt}"` : ""}
Output Language Rule: ${languageRule}

Task: ${modeInstruction}
Rules:
- Keep every overlay crisp, scannable, and 3 to 7 words max.
- Return start and end timestamps RELATIVE TO 0.0 seconds (within 0.0 to ${dur.toFixed(2)}).`;
        })();

  const responseSchema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING },
        start: { type: Type.NUMBER },
        end: { type: Type.NUMBER },
      },
      required: ["text", "start", "end"],
    },
  };

  let items: Array<{ text: string; start: number; end: number }> = [];
  try {
    const response = await generateWithFallback(ai, {
      task: "text_generation",
      contents: promptBody,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema,
      },
    });
    const parsedItems = JSON.parse((response.text ?? "[]").trim());
    if (!Array.isArray(parsedItems)) {
      throw new Error("On-screen text response was not a JSON array.");
    }
    items = parsedItems;
  } catch (err) {
    if (isHybridLikeMode(getActiveAiMode()) || mode === "relatable") {
      return buildLocalOnScreenTextItems();
    }
    throw err;
  }

  if (mode === "relatable") {
    return sanitizeRelatableOnScreenTexts(items, relatableContext, {
      timestampsAreRelativeToZero: true,
      continuous: continuousRelatable,
    });
  }

  return items
    .map((item, idx) => {
      const relS = clamp(Number(item.start) || 0, 0, dur - 0.5);
      const relE = clamp(Number(item.end) || dur, relS + 0.5, dur);
      return {
        id: `ost_${Date.now()}_${idx}`,
        text: String(item.text || "").trim(),
        start: Number((startTime + relS).toFixed(2)),
        end: Number((startTime + relE).toFixed(2)),
      };
    })
    .filter((i) => i.text.length > 0)
    .slice(0, 1);
}

async function generateAutoSfxForClip(
  project: ProjectInternal,
  params: {
    startTime: number;
    endTime: number;
    title?: string;
    hook?: string;
    endingEffect?: string;
    beatPulse?: boolean;
    impactShake?: boolean;
    intensity?: SfxIntensity;
    videoMode?: VideoMode;
    captions?: CaptionBeat[];
  }
): Promise<SfxCue[]> {
  const startTime = clamp(Number(params.startTime) || 0, 0, Math.max(0, project.duration - 1));
  const endTime = clamp(
    Number(params.endTime) || project.duration,
    startTime + 1,
    project.duration
  );
  const dur = Number((endTime - startTime).toFixed(2));
  const title = String(params.title || "Clip");
  const hook = String(params.hook || "");
  const endingEffect = String(params.endingEffect || "none");
  const beatPulse = Boolean(params.beatPulse);
  const impactShake = Boolean(params.impactShake);
  const videoMode = params.videoMode || project.videoMode || "standard";
  const intensity: SfxIntensity =
    params.intensity === "subtle" || params.intensity === "hype"
      ? params.intensity
      : "balanced";
  const captions = Array.isArray(params.captions) ? params.captions : [];

  const buildLocalSfxCues = (reasonPrefix: string): SfxCue[] => {
    const cues: SfxCue[] = [
      {
        id: `sfx_loc_${Date.now()}_0`,
        sfxId: videoMode === "streamer" ? "shocked" : "ding",
        time: Number(Math.min(endTime - 0.25, startTime + 0.15).toFixed(2)),
        volume: 0.78,
        reason: `${reasonPrefix} opening cue`,
      },
    ];
    if (intensity !== "subtle" && dur >= 5) {
      cues.push({
        id: `sfx_loc_${Date.now()}_1`,
        sfxId: videoMode === "streamer" ? "boom" : "core",
        time: Number((startTime + dur * 0.5).toFixed(2)),
        volume: 0.72,
        reason: `${reasonPrefix} midpoint accent`,
      });
    }
    if (endingEffect !== "none" || intensity === "hype") {
      const freezeDur = getEndingFreezeDurationSec(endingEffect, dur);
      cues.push({
        id: `sfx_loc_${Date.now()}_2`,
        sfxId:
          endingEffect === "skull"
            ? "boom"
            : endingEffect === "busted" || endingEffect === "wasted"
            ? "faaah"
            : "camera-flash",
        time: Number(
          Math.max(startTime + 0.5, endTime - (freezeDur > 0 ? freezeDur : 0.6)).toFixed(2)
        ),
        volume: 0.9,
        reason: `${reasonPrefix} ending accent`,
      });
    }
    return cues;
  };

  if (getActiveAiMode() === "offline") {
    return buildLocalSfxCues("Offline");
  }

  const maxCues =
    intensity === "subtle"
      ? Math.max(1, Math.min(3, Math.round(dur / 9)))
      : intensity === "hype"
      ? Math.max(3, Math.min(8, Math.round(dur / 3.2)))
      : Math.max(2, Math.min(6, Math.round(dur / 4.8)));

  const projWorkDir = path.join(WORK_DIR, project.id);
  fs.mkdirSync(projWorkDir, { recursive: true });
  const uid = `${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const sliceAudioPath = path.join(projWorkDir, `sfx_probe_${uid}.wav`);
  const cleanVoicePath = path.join(projWorkDir, `sfx_voice_${uid}.wav`);

  try {
    let audioPart: { inlineData: { mimeType: string; data: string } } | null = null;
    let peakTimesSummary = "";
    let pauseGapsSummary = "";
    let speechWindowsSummary = "";

    if (project.hasAudio && dur <= 120) {
      const sfxAudioArgs: string[] =
        startTime <= 480
          ? [
              "-y",
              "-i",
              project.filePath,
              "-ss",
              startTime.toFixed(3),
              "-t",
              dur.toFixed(3),
              "-vn",
              "-ac",
              "1",
              "-ar",
              "16000",
              "-c:a",
              "pcm_s16le",
              sliceAudioPath,
            ]
          : [
              "-y",
              "-ss",
              startTime.toFixed(3),
              "-accurate_seek",
              "-i",
              project.filePath,
              "-t",
              dur.toFixed(3),
              "-vn",
              "-ac",
              "1",
              "-ar",
              "16000",
              "-c:a",
              "pcm_s16le",
              sliceAudioPath,
            ];
      await execFileAsync(FFMPEG_BIN, sfxAudioArgs).catch(() => undefined);

      if (fs.existsSync(sliceAudioPath) && fs.statSync(sliceAudioPath).size > 44) {
        const env = await analyzeWavSpeechEnvelope(sliceAudioPath, dur);
        peakTimesSummary = env.vocalOnsets
          .slice(0, 35)
          .map((t) => `${t.toFixed(2)}s`)
          .join(", ");

        speechWindowsSummary = env.speechWindows
          .slice(0, 24)
          .map((w) => `${w.start.toFixed(2)}s-${w.end.toFixed(2)}s`)
          .join(", ");

        const pauseGaps: string[] = [];
        for (let i = 1; i < env.speechWindows.length; i++) {
          const prevEnd = env.speechWindows[i - 1].end;
          const curStart = env.speechWindows[i].start;
          const gap = curStart - prevEnd;
          if (gap >= 0.2) {
            pauseGaps.push(`${prevEnd.toFixed(2)}s-${curStart.toFixed(2)}s (${gap.toFixed(2)}s pause)`);
          }
        }
        pauseGapsSummary = pauseGaps.slice(0, 16).join(", ");

        // Speech-enhanced clarity pass so Gemini hears voiceover tone, emotion, sarcasm & words cleanly
        let audioFileForAi = sliceAudioPath;
        try {
          await execFileAsync(FFMPEG_BIN, [
            "-y",
            "-i",
            sliceAudioPath,
            "-af",
            "highpass=f=85,dynaudnorm=f=120:g=13",
            "-c:a",
            "pcm_s16le",
            cleanVoicePath,
          ]);
          if (fs.existsSync(cleanVoicePath) && fs.statSync(cleanVoicePath).size > 44) {
            audioFileForAi = cleanVoicePath;
          }
        } catch {
          audioFileForAi = sliceAudioPath;
        }

        const audioBytes = fs.readFileSync(audioFileForAi);
        if (audioBytes.length <= 6 * 1024 * 1024) {
          audioPart = {
            inlineData: { mimeType: "audio/wav", data: audioBytes.toString("base64") },
          };
        }
      }
    }

    let captionTimeline = captions
      .slice(0, 40)
      .map((c) => {
        const relS = Math.max(0, Number(c.start || 0) - startTime);
        const relE = Math.max(relS + 0.1, Number(c.end || 0) - startTime);
        const wordHints = Array.isArray(c.words) && c.words.length > 0
          ? ` | words: ${c.words
              .slice(0, 8)
              .map((w) => `${Math.max(0, Number(w.start || 0) - startTime).toFixed(2)}s:"${w.word}"`)
              .join(" ")}`
          : "";
        return `[${relS.toFixed(2)}s-${relE.toFixed(2)}s] "${c.text}"${
          c.emphasisWord ? ` (emphasis: ${c.emphasisWord})` : ""
        }${wordHints}`;
      })
      .join("\n");

    if (!captionTimeline && Array.isArray(project.transcript) && project.transcript.length > 0) {
      captionTimeline = project.transcript
        .filter((t) => t.end > startTime && t.start < endTime)
        .slice(0, 20)
        .map((t) => {
          const relS = Math.max(0, t.start - startTime);
          const relE = Math.min(dur, Math.max(relS + 0.2, t.end - startTime));
          return `[${relS.toFixed(2)}s-${relE.toFixed(2)}s] "${t.text}"`;
        })
        .join("\n");
    }

    const catalogList = SFX_CATALOG_SERVER.map(
      (s) => `- "${s.id}": ${s.label} — ${s.vibe}`
    ).join("\n");

    const promptText = `You are a master short-form audio designer & viral editor (${
      videoMode === "streamer"
        ? "Streamer / Gaming Reaction style"
        : "Voiceover Storytelling / Reels style"
    }) analyzing the ACTUAL voiceover audio track of a ${dur.toFixed(2)}s clip to place perfectly timed sound effects (SFX).

Clip Title: "${title}"
Hook: "${hook}"
Intensity: ${intensity} (place between 1 and ${maxCues} SFX cues total; keep >= 1.3s spacing so effects never muddy dialogue).
Active Visual FX: endingEffect=${endingEffect}, beatPulse=${beatPulse}, impactShake=${impactShake}.
${speechWindowsSummary ? `Voiceover Speech Bursts: [${speechWindowsSummary}]` : ""}
${pauseGapsSummary ? `Voiceover Breath / Punchline Pauses (prime spots to drop reactive SFX!): [${pauseGapsSummary}]` : ""}
${peakTimesSummary ? `Vocal Emphasis / Transient Onsets: [${peakTimesSummary}]` : ""}
Voiceover Transcript & Word Timing (relative 0.00s to ${dur.toFixed(2)}s):
${
  captionTimeline ||
  "(Listen directly to the attached voiceover WAV audio to catch every spoken punchline, tone shift, gasp, mistake, flex, and reaction.)"
}

Available SFX Library (use ONLY these exact sfxId strings):
${catalogList}

Voiceover-Synced Placement Rules:
1. Listen carefully to the attached voiceover audio: analyze the speaker's vocal tone, sarcasm, surprise, bold claims, numbers/stats, complaints, confident flexes, sudden laughs, and punchlines.
2. Snap each SFX timestamp cleanly to either:
   - the EXACT word/vocal onset where a bold claim, shock reveal, mistake, or flex lands, OR
   - right inside a post-punchline breath/pause gap so the SFX lands cleanly without drowning out spoken words.
3. Choose the SFX whose emotional meaning matches what the voiceover actually says/feels (e.g., shocking stat/reveal -> "shocked" or "metal-gear-alert"; deadpan disappointment/mistake -> "bruh" or "spongebob-fail"; confident flex/smart rule -> "rizz"; caught-out moment/freeze -> "camera-flash"; rage/panic -> "faaah"; goofy reaction -> "anime-ahh" or "dry-fart"; crash/hard impact -> "bone-crack" or "lego-die").
4. Output time in seconds RELATIVE TO 0.00s (strictly within [0.05, ${Math.max(
      0.2,
      dur - 0.15
    ).toFixed(2)}]).
5. ${(() => {
      const freezeDur = getEndingFreezeDurationSec(endingEffect, dur);
      if (endingEffect !== "none" && freezeDur > 0 && dur >= 2.2) {
        const freezeAt = Math.max(0.2, dur - freezeDur);
        return `Because endingEffect="${endingEffect}" freezes the final ${freezeDur.toFixed(1)}s (starting at ${freezeAt.toFixed(2)}s), place a fitting freeze/ending SFX right at ${freezeAt.toFixed(2)}s.`;
      }
      return "Keep volume balanced (0.58-0.78 when overlapping spoken words, 0.85-1.02 during pauses/reveals) so the voiceover stays crisp and intelligible.";
    })()}
6. Provide a short, specific "reason" (3-8 words) quoting or describing the voiceover moment that triggered this SFX.`;

    const ai = getAiClientOrNull();
    const sfxSchema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          sfxId: { type: Type.STRING },
          time: { type: Type.NUMBER },
          volume: { type: Type.NUMBER },
          reason: { type: Type.STRING },
        },
        required: ["sfxId", "time", "volume", "reason"],
      },
    };
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (audioPart) parts.push(audioPart);
    parts.push({ text: promptText });

    let rawList: Array<{
      sfxId?: string;
      time?: number;
      volume?: number;
      reason?: string;
    }> = [];
    try {
      const response = await generateWithFallback(ai, {
        task: "editing_decisions",
        requirements: {
          requiresAudioInput: Boolean(audioPart),
          requiresJson: true,
        },
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: sfxSchema,
        },
      });
      const parsed = JSON.parse((response.text ?? "[]").trim());
      if (!Array.isArray(parsed)) {
        throw new Error("Auto-SFX response was not a JSON array.");
      }
      rawList = parsed;
    } catch (audioErr) {
      if (audioPart && (captionTimeline || speechWindowsSummary || pauseGapsSummary)) {
        try {
          const response = await generateWithFallback(ai, {
            task: "editing_decisions",
            requirements: {
              requiresAudioInput: false,
              requiresJson: true,
            },
            contents: promptText,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: "application/json",
              responseSchema: sfxSchema,
            },
          });
          const parsed = JSON.parse((response.text ?? "[]").trim());
          if (!Array.isArray(parsed)) {
            throw new Error("Auto-SFX text fallback was not a JSON array.");
          }
          rawList = parsed;
        } catch (textErr) {
          if (isHybridLikeMode(getActiveAiMode())) {
            return buildLocalSfxCues("Smart Hybrid local fallback");
          }
          throw textErr;
        }
      } else if (isHybridLikeMode(getActiveAiMode())) {
        return buildLocalSfxCues("Smart Hybrid local fallback");
      } else {
        throw audioErr;
      }
    }

    const validIds = new Set<string>(SFX_CATALOG_SERVER.map((s) => s.id));

    const minGap = intensity === "hype" ? 1.1 : 1.4;
    const sortedRaw = (Array.isArray(rawList) ? rawList : [])
      .filter((item) => item && typeof item.sfxId === "string" && validIds.has(item.sfxId))
      .map((item) => ({
        sfxId: item.sfxId as SfxId,
        relTime: clamp(Number(item.time) || 0, 0.05, Math.max(0.15, dur - 0.15)),
        volume: clamp(Number(item.volume) || 0.82, 0.3, 1.25),
        reason: String(item.reason || "").trim().slice(0, 80),
      }))
      .sort((a, b) => a.relTime - b.relTime);

    const sfxCues: SfxCue[] = [];
    for (const item of sortedRaw) {
      if (sfxCues.length >= maxCues) break;
      const absTime = Number((startTime + item.relTime).toFixed(2));
      if (sfxCues.some((prev) => Math.abs(prev.time - absTime) < minGap)) continue;
      sfxCues.push({
        id: `sfx_${Date.now().toString(36)}_${sfxCues.length}`,
        sfxId: item.sfxId,
        time: absTime,
        volume: Number(item.volume.toFixed(2)),
        reason: item.reason || undefined,
      });
    }
    return sfxCues;
  } finally {
    for (const p of [sliceAudioPath, cleanVoicePath]) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // ignore
      }
    }
  }
}

interface ClipMultimodalSignals {
  sceneCuts: number[]; // abs timestamps
  audioPeaks: Array<{ time: number; db: number; label: string }>;
  calmWindows: Array<{ start: number; end: number }>;
  speechWindows: Array<{ start: number; end: number }>;
  keyframes: Array<{ time: number; inlineData: { mimeType: string; data: string } }>;
  audioPart: { inlineData: { mimeType: string; data: string } } | null;
}

async function extractClipVisualAndAudioSignals(
  project: ProjectInternal,
  startTime: number,
  endTime: number
): Promise<ClipMultimodalSignals> {
  const projWorkDir = path.join(WORK_DIR, project.id);
  fs.mkdirSync(projWorkDir, { recursive: true });
  const runId = crypto.randomBytes(4).toString("hex");
  const clipDur = Math.max(0.5, endTime - startTime);
  const fastSeek = Math.max(0, startTime - 2);
  const fineSeek = startTime - fastSeek;

  const tempPaths: string[] = [];
  const wavPath = path.join(projWorkDir, `ae_wav_${runId}.wav`);
  const mp3Path = path.join(projWorkDir, `ae_mp3_${runId}.mp3`);
  tempPaths.push(wavPath, mp3Path);

  const sceneCuts: number[] = [];
  const audioPeaks: Array<{ time: number; db: number; label: string }> = [];
  const calmWindows: Array<{ start: number; end: number }> = [];
  const speechWindows: Array<{ start: number; end: number }> = [];
  let audioPart: { inlineData: { mimeType: string; data: string } } | null = null;

  try {
    // 1. Acoustic RMS + peak + calm-window analysis (in parallel with FFmpeg scene detection)
    const audioPromise = (async () => {
      if (!project.hasAudio) return;
      await execFileAsync(FFMPEG_BIN, [
        "-y",
        "-ss",
        fastSeek.toFixed(3),
        "-i",
        project.filePath,
        "-ss",
        fineSeek.toFixed(3),
        "-t",
        clipDur.toFixed(3),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "pcm_s16le",
        wavPath,
      ]).catch(() => undefined);

      if (fs.existsSync(wavPath) && fs.statSync(wavPath).size > 44) {
        const env = await analyzeWavSpeechEnvelope(wavPath, clipDur);
        for (const sw of env.speechWindows) {
          speechWindows.push({
            start: Number((startTime + sw.start).toFixed(2)),
            end: Number((startTime + sw.end).toFixed(2)),
          });
        }
        // Compute 100ms RMS blocks from 10ms rmsDbs
        const blocks: Array<{ relTime: number; db: number }> = [];
        for (let i = 0; i < env.rmsDbs.length; i += 10) {
          const slice = env.rmsDbs.slice(i, i + 10);
          if (slice.length === 0) continue;
          const maxDb = Math.max(...slice);
          blocks.push({ relTime: (i * 10) / 1000, db: maxDb });
        }
        const sortedBlocks = [...blocks].sort((a, b) => b.db - a.db);
        const peakFloor = Math.max(env.threshDb + 4.5, (sortedBlocks[0]?.db ?? -18) - 10);
        for (const blk of sortedBlocks) {
          if (audioPeaks.length >= 8) break;
          if (blk.db < peakFloor) break;
          const absT = Number((startTime + blk.relTime).toFixed(2));
          if (absT < startTime + 0.15 || absT > endTime - 0.15) continue;
          if (audioPeaks.some((p) => Math.abs(p.time - absT) < 1.35)) continue;
          audioPeaks.push({
            time: absT,
            db: Number(blk.db.toFixed(1)),
            label: blk.db >= -10 ? "Loud spike / hype peak" : "Vocal emphasis peak",
          });
        }
        audioPeaks.sort((a, b) => a.time - b.time);

        // Identify calm segments >= 1.8s without high peaks so AI knows where footage can stay clean
        const calmThresh = env.threshDb + 2.5;
        let calmStart: number | null = null;
        for (const blk of blocks) {
          const isQuiet = blk.db <= calmThresh;
          if (isQuiet && calmStart === null) {
            calmStart = blk.relTime;
          } else if (!isQuiet && calmStart !== null) {
            if (blk.relTime - calmStart >= 1.8) {
              calmWindows.push({
                start: Number((startTime + calmStart).toFixed(2)),
                end: Number((startTime + blk.relTime).toFixed(2)),
              });
            }
            calmStart = null;
          }
        }
      }

      if (clipDur <= 90) {
        await execFileAsync(FFMPEG_BIN, [
          "-y",
          "-ss",
          fastSeek.toFixed(3),
          "-i",
          project.filePath,
          "-ss",
          fineSeek.toFixed(3),
          "-t",
          clipDur.toFixed(3),
          "-vn",
          "-ac",
          "1",
          "-ar",
          "16000",
          "-b:a",
          "32k",
          mp3Path,
        ]).catch(() => undefined);
        if (fs.existsSync(mp3Path)) {
          const st = fs.statSync(mp3Path);
          if (st.size > 0 && st.size <= 8 * 1024 * 1024) {
            audioPart = {
              inlineData: { mimeType: "audio/mp3", data: fs.readFileSync(mp3Path).toString("base64") },
            };
          }
        }
      }
    })();

    // 2. FFmpeg visual scene-cut detection
    const scenePromise = (async () => {
      try {
        const { stderr } = await execFileAsync(
          FFMPEG_BIN,
          [
            "-ss",
            fastSeek.toFixed(3),
            "-i",
            project.filePath,
            "-ss",
            fineSeek.toFixed(3),
            "-t",
            clipDur.toFixed(3),
            "-vf",
            "scale=320:-2,select='gt(scene\\,0.22)',showinfo",
            "-f",
            "null",
            "-",
          ],
          { timeout: 25000 }
        );
        const matches = stderr.matchAll(/pts_time:([0-9.]+)/g);
        for (const m of matches) {
          const rel = Number(m[1]);
          if (!Number.isFinite(rel) || rel < 0.35 || rel > clipDur - 0.35) continue;
          const abs = Number((startTime + rel).toFixed(2));
          if (sceneCuts.length === 0 || abs - sceneCuts[sceneCuts.length - 1] >= 1.2) {
            sceneCuts.push(abs);
          }
          if (sceneCuts.length >= 10) break;
        }
      } catch {
        // Scene detection is best-effort
      }
    })();

    await Promise.all([audioPromise, scenePromise]);

    // 3. Visual keyframes: sample evenly across the clip + top audio peak timestamps (max 9 frames)
    const sampleTimesSet: number[] = [];
    const evenCount = Math.min(7, Math.max(4, Math.round(clipDur / 4)));
    for (let i = 0; i < evenCount; i++) {
      const t = startTime + ((i + 0.5) / evenCount) * clipDur;
      sampleTimesSet.push(Number(clamp(t, startTime + 0.15, endTime - 0.15).toFixed(2)));
    }
    for (const pk of audioPeaks.slice(0, 3)) {
      if (!sampleTimesSet.some((t) => Math.abs(t - pk.time) < 0.75)) {
        sampleTimesSet.push(pk.time);
      }
    }
    const sampleTimes = sampleTimesSet.sort((a, b) => a - b).slice(0, 9);

    const keyframes: Array<{ time: number; inlineData: { mimeType: string; data: string } }> = [];
    for (let i = 0; i < sampleTimes.length; i += 3) {
      const batch = sampleTimes.slice(i, i + 3);
      await Promise.all(
        batch.map(async (ts, bi) => {
          const idx = i + bi;
          const frameFile = path.join(projWorkDir, `ae_kf_${runId}_${idx}.jpg`);
          tempPaths.push(frameFile);
          try {
            await execFileAsync(FFMPEG_BIN, [
              "-y",
              "-ss",
              ts.toFixed(2),
              "-i",
              project.filePath,
              "-frames:v",
              "1",
              "-vf",
              "scale=480:-2",
              "-q:v",
              "6",
              frameFile,
            ]);
            if (fs.existsSync(frameFile)) {
              keyframes.push({
                time: ts,
                inlineData: {
                  mimeType: "image/jpeg",
                  data: fs.readFileSync(frameFile).toString("base64"),
                },
              });
            }
          } catch {
            // Skip failed frame
          }
        })
      );
    }
    keyframes.sort((a, b) => a.time - b.time);

    return {
      sceneCuts,
      audioPeaks,
      calmWindows: calmWindows.slice(0, 4),
      speechWindows: speechWindows.slice(0, 20),
      keyframes,
      audioPart,
    };
  } finally {
    for (const p of tempPaths) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // ignore
      }
    }
  }
}

async function runAiAutoEditForClip(
  project: ProjectInternal,
  clip: ClipCandidate,
  style: AiEditStyle,
  opts?: {
    skullFraming?: SkullFramingMode;
    skullVariant?: SkullVariant;
    censorProfanity?: boolean;
  }
): Promise<{
  updatedFields: Partial<ClipCandidate>;
  summary: string;
  decisionsCount: number;
}> {
  const ai = getAiClientOrNull();
  const safeStart = clamp(Number(clip.startTime) || 0, 0, Math.max(0, project.duration - 1));
  const safeEnd = clamp(Number(clip.endTime) || project.duration, safeStart + 1, project.duration);
  const clipDur = Math.max(1, safeEnd - safeStart);

  const resolvedSkullFraming: SkullFramingMode =
    opts?.skullFraming || clip.skullFraming || project.analysisSettings?.skullFraming || "auto";
  const resolvedSkullVariant: SkullVariant =
    opts?.skullVariant ||
    clip.skullConfig?.variant ||
    project.analysisSettings?.skullVariant ||
    "classic-phonk";
  const resolvedCensorProfanity: boolean =
    typeof opts?.censorProfanity === "boolean"
      ? opts.censorProfanity
      : typeof clip.censorProfanity === "boolean"
      ? clip.censorProfanity
      : project.analysisSettings?.censorProfanity ?? (style === "phonk-skull");

  const resolvedSkullConfig: SkullConfig = {
    variant: resolvedSkullVariant,
    position:
      clip.skullConfig?.position ||
      (resolvedSkullFraming === "split" ? "split-line" : "center"),
    scale: clip.skullConfig?.scale ?? 1,
    freezeDurationSec: clip.skullConfig?.freezeDurationSec ?? 2.6,
    dropBoost: clip.skullConfig?.dropBoost !== false,
  };

  const buildLocalAutoEditFromSignals = (
    signals: ClipMultimodalSignals,
    reasonTag: string
  ) => {
    const decisions: AiEditDecision[] = [];
    const peak = signals.audioPeaks[0];
    const cut = signals.sceneCuts[0];
    const calm = signals.calmWindows[0];
    const isPhonkStyle = style === "phonk-skull";
    const skullFreezeDur = isPhonkStyle
      ? getEndingFreezeDurationSec("skull", clipDur, resolvedSkullConfig.freezeDurationSec)
      : 0;
    const fxCutoff = isPhonkStyle && skullFreezeDur > 0 ? safeEnd - skullFreezeDur : safeEnd;
    const localPhonkSplit =
      isPhonkStyle &&
      (resolvedSkullFraming === "split" ||
        (resolvedSkullFraming === "auto" &&
          (clip.cropMode === "split" || project.videoMode === "streamer")));
    const localUseSplit = style === "streamer-reaction" || localPhonkSplit;

    decisions.push({
      id: `aed_loc_${Date.now().toString(36)}_0`,
      type: localUseSplit ? "split-screen" : "crop",
      startTime: Number(safeStart.toFixed(2)),
      endTime: Number(Math.min(fxCutoff, safeStart + Math.min(3.5, clipDur * 0.35)).toFixed(2)),
      label: localUseSplit ? "Split Frame Setup" : "Speaker Center Frame",
      reason: `${reasonTag} framing from clip style`,
      signal: "speech",
      enabled: true,
      cropMode: localUseSplit ? "split" : "fill",
      splitRatio: 0.42,
      targetX: 0.5,
      targetY: 0.42,
    });

    if (isPhonkStyle) {
      // Anchor crisp white exposure flashes (zero camera shake) to scene cuts + peaks
      const cutCandidates = signals.sceneCuts
        .filter((t) => t > safeStart + 0.4 && t < fxCutoff - 0.5)
        .slice(0, 2);
      cutCandidates.forEach((cTime, idx) => {
        decisions.push({
          id: `aed_loc_fl_${Date.now().toString(36)}_${idx}`,
          type: "transition",
          startTime: Number(clamp(cTime - 0.05, safeStart, fxCutoff - 0.3).toFixed(2)),
          endTime: Number(clamp(cTime + 0.25, safeStart + 0.2, fxCutoff).toFixed(2)),
          label: "White Exposure Flash",
          reason: "Crisp white flash synced to scene shift (zero shake)",
          signal: "scene-cut",
          enabled: true,
          transitionType: "flash-cut",
          flashColor: "white",
          impactShake: false,
          sfxId: idx === 0 ? "camera-flash" : undefined,
        });
      });
      if (cutCandidates.length === 0 && fxCutoff - safeStart > 2.2) {
        const earlyFlash = Number((safeStart + Math.min(1.4, (fxCutoff - safeStart) * 0.28)).toFixed(2));
        decisions.push({
          id: `aed_loc_fl_${Date.now().toString(36)}_0`,
          type: "transition",
          startTime: earlyFlash,
          endTime: Number(Math.min(fxCutoff, earlyFlash + 0.26).toFixed(2)),
          label: "Opening White Flash",
          reason: "Reference-style opening exposure flash without shake",
          signal: "audio-peak",
          enabled: true,
          transitionType: "flash-cut",
          flashColor: "white",
          impactShake: false,
          sfxId: "camera-flash",
        });
      }
      if (peak && peak.time < fxCutoff - 0.4) {
        decisions.push({
          id: `aed_loc_${Date.now().toString(36)}_1`,
          type: "punch-in",
          startTime: Number(clamp(peak.time - 0.15, safeStart, fxCutoff - 0.5).toFixed(2)),
          endTime: Number(clamp(peak.time + 1.2, safeStart + 0.4, fxCutoff).toFixed(2)),
          label: "Shake-Free Reaction Punch",
          reason: `Anchored to RMS peak (${peak.db}dB) without shake`,
          signal: "audio-peak",
          enabled: true,
          zoomScale: 1.18,
          targetX: 0.5,
          targetY: 0.4,
          flashColor: "white",
          impactShake: false,
          sfxId: "metal-gear-alert",
        });
      }
      if (calm && calm.start < fxCutoff - 0.5) {
        decisions.push({
          id: `aed_loc_${Date.now().toString(36)}_3`,
          type: "unchanged",
          startTime: Number(clamp(calm.start, safeStart, fxCutoff - 0.4).toFixed(2)),
          endTime: Number(clamp(calm.end, safeStart + 0.3, fxCutoff).toFixed(2)),
          label: "Clean Dialogue Hold",
          reason: "Dialogue preserved clean before Phonk drop",
          signal: "calm",
          enabled: true,
        });
      }
      if (skullFreezeDur > 0 && clipDur >= 2.2) {
        const dropStart = Number(Math.max(safeStart + 0.2, safeEnd - skullFreezeDur).toFixed(2));
        decisions.push({
          id: `aed_loc_skull_${Date.now().toString(36)}`,
          type: "reaction",
          startTime: dropStart,
          endTime: Number(safeEnd.toFixed(2)),
          label: "Phonk Skull Freeze Drop",
          reason: "Freeze-frame + white hit + Skull finale synced to 1:53 drop",
          signal: "audio-peak",
          enabled: true,
          zoomScale: 1.06,
          flashColor: "white",
          impactShake: false,
          sfxId: "boom",
        });
      }
    } else {
      if (peak) {
        if (style === "viral-podcast") {
          decisions.push({
            id: `aed_loc_${Date.now().toString(36)}_1`,
            type: "caption-emphasis",
            startTime: Number(clamp(peak.time - 0.2, safeStart, safeEnd - 0.6).toFixed(2)),
            endTime: Number(clamp(peak.time + 1.4, safeStart + 0.5, safeEnd).toFixed(2)),
            label: "Audio Peak Emphasis",
            reason: `Anchored to local RMS peak (${peak.db}dB)`,
            signal: "audio-peak",
            enabled: true,
            captionScaleBoost: 1.15,
            sfxId: "shocked",
          });
        } else {
          decisions.push({
            id: `aed_loc_${Date.now().toString(36)}_1`,
            type: "punch-in",
            startTime: Number(clamp(peak.time - 0.2, safeStart, safeEnd - 0.6).toFixed(2)),
            endTime: Number(clamp(peak.time + 1.4, safeStart + 0.5, safeEnd).toFixed(2)),
            label: "Audio Peak Punch-In",
            reason: `Anchored to local RMS peak (${peak.db}dB)`,
            signal: "audio-peak",
            enabled: true,
            zoomScale: 1.24,
            targetX: 0.5,
            targetY: 0.4,
            sfxId: style === "gaming-highlights" ? "boom" : "shocked",
            impactShake: true,
          });
        }
      }
      if (cut) {
        decisions.push({
          id: `aed_loc_${Date.now().toString(36)}_2`,
          type: "transition",
          startTime: Number(clamp(cut - 0.15, safeStart, safeEnd - 0.4).toFixed(2)),
          endTime: Number(clamp(cut + 0.35, safeStart + 0.3, safeEnd).toFixed(2)),
          label: style === "viral-podcast" ? "Clean Speaker Cut" : "Scene Cut Whip",
          reason: "Anchored to local FFmpeg scene cut",
          signal: "scene-cut",
          enabled: true,
          transitionType: style === "viral-podcast" ? "cut" : "whip-zoom",
        });
      }
      if (calm) {
        decisions.push({
          id: `aed_loc_${Date.now().toString(36)}_3`,
          type: "unchanged",
          startTime: Number(clamp(calm.start, safeStart, safeEnd - 0.5).toFixed(2)),
          endTime: Number(clamp(calm.end, safeStart + 0.4, safeEnd).toFixed(2)),
          label: "Clean Breathing Room",
          reason: "Calm window preserved without heavy effects",
          signal: "calm",
          enabled: true,
        });
      }
    }

    const locSfxCues: SfxCue[] = [];
    for (const dec of decisions) {
      if (!dec.sfxId || !SFX_PATH_BY_ID.has(dec.sfxId)) continue;
      if (locSfxCues.some((prev) => Math.abs(prev.time - dec.startTime) < 1.2)) continue;
      locSfxCues.push({
        id: `sfx_ae_${dec.id}`,
        sfxId: dec.sfxId,
        time: dec.startTime,
        volume: dec.sfxId === "boom" ? 0.92 : 0.82,
        reason: dec.label,
        flashColor:
          dec.flashColor === "police"
            ? "police"
            : dec.flashColor === "white"
            ? "white"
            : "none",
      });
    }

    const updatedFields: Partial<ClipCandidate> = {
      aiEditStyle: style,
      aiEditDecisions: decisions,
      cropMode: localUseSplit ? "split" : "fill",
      splitDivider: localUseSplit ? false : clip.splitDivider,
      splitRatio: localUseSplit ? clip.splitRatio ?? 0.42 : clip.splitRatio,
      captionStyle:
        style === "streamer-reaction" || isPhonkStyle
          ? "speed-viral"
          : style === "gaming-highlights"
          ? "reaction-pop"
          : "hormozi",
      captionAnimation:
        style === "streamer-reaction" || isPhonkStyle
          ? "blur-slam"
          : style === "gaming-highlights"
          ? "zoom-slam"
          : "word-pop",
      captionPosition: isPhonkStyle || localUseSplit ? "middle" : "bottom",
      colorGrade:
        style === "streamer-reaction" || isPhonkStyle
          ? "speed-crisp"
          : style === "gaming-highlights"
          ? "crisp-punch"
          : "viral-hdr",
      sharpness: isPhonkStyle ? 68 : style === "viral-podcast" ? 42 : 65,
      ccBrightness: 2,
      ccContrast: isPhonkStyle ? 14 : style === "viral-podcast" ? 8 : 10,
      ccSaturation: isPhonkStyle ? 14 : style === "viral-podcast" ? 8 : 12,
      beatPulse: !isPhonkStyle && style !== "viral-podcast",
      impactShake: !isPhonkStyle && style !== "viral-podcast",
      impactFlash: isPhonkStyle ? true : style !== "viral-podcast",
      impactFlashMode: isPhonkStyle
        ? resolvedSkullVariant === "gta-police"
          ? "police"
          : "white"
        : "auto",
      endingEffect: isPhonkStyle ? "skull" : clip.endingEffect || "none",
      endingEmoji: isPhonkStyle ? "" : clip.endingEmoji || "",
      ...(isPhonkStyle
        ? {
            skullFraming: resolvedSkullFraming,
            skullConfig: resolvedSkullConfig,
            censorProfanity: resolvedCensorProfanity,
          }
        : {}),
      backgroundMusicEnabled: isPhonkStyle ? true : clip.backgroundMusicEnabled,
      backgroundMusicTrack: isPhonkStyle ? "joyful-chess" : clip.backgroundMusicTrack,
      backgroundMusicVolume: isPhonkStyle ? 0.42 : clip.backgroundMusicVolume,
      backgroundMusicStartBoundSec: isPhonkStyle ? 46 : clip.backgroundMusicStartBoundSec,
      backgroundMusicEndSec: isPhonkStyle ? 113 : clip.backgroundMusicEndSec,
      sfxEnabled: locSfxCues.length > 0 ? true : Boolean(clip.sfxEnabled),
      sfxCues: locSfxCues.length > 0 ? locSfxCues : clip.sfxCues || [],
    };

    return {
      updatedFields,
      summary: `${reasonTag} Auto-Edit built ${decisions.length} local signal-anchored timeline decisions.`,
      decisionsCount: decisions.length,
    };
  };

  if (getActiveAiMode() === "offline") {
    const signals = await extractClipVisualAndAudioSignals(project, safeStart, safeEnd);
    return buildLocalAutoEditFromSignals(signals, "Offline");
  }

  // Ensure real synced captions exist if project has audio
  let workingCaptions: CaptionBeat[] = Array.isArray(clip.captions) ? [...clip.captions] : [];
  if (workingCaptions.length === 0 && project.hasAudio) {
    try {
      const hint = [clip.title, project.analysisSettings?.focusTopic || ""].filter(Boolean).join(" · ");
      workingCaptions = await generateClipCaptionsWithGemini(
        project,
        safeStart,
        safeEnd,
        hint,
        clip.subtitleLanguage || "auto"
      );
    } catch {
      // Proceed cleanly even if caption sync fails
    }
  }

  const signals = await extractClipVisualAndAudioSignals(project, safeStart, safeEnd);

  const beatsText = workingCaptions
    .slice(0, 45)
    .map(
      (b, idx) =>
        `#${idx} [${b.start.toFixed(2)}s-${b.end.toFixed(2)}s]: "${b.text}"${
          b.emphasisWord ? ` (emphasis: ${b.emphasisWord})` : ""
        }`
    )
    .join("\n");

  const styleMeta = AI_EDIT_STYLES.find((s) => s.id === style) || AI_EDIT_STYLES[0];
  const catalogList = SFX_CATALOG_SERVER.map((s) => `- "${s.id}": ${s.label} — ${s.vibe}`).join("\n");

  const styleBlueprint =
    style === "phonk-skull"
      ? `TARGET STYLE: PHONK SKULL EDIT (viral GTA/IShowSpeed Phonk Skull style with "joyful - chess (super slowed)" synced to 1:53):
- FRAMING MODE PREFERENCE: "${resolvedSkullFraming}" (Variant: "${resolvedSkullVariant}").
  - If keyframes show a streamer facecam + gameplay AND preference is "auto" or "split" (or preference is "split"): set base cropMode="split", splitDivider=false, splitRatio between 0.38 and 0.44, with accurate facecamRegion (top pane) and gameplayRegion (bottom pane). Otherwise if preference is "fill" or no facecam exists, set base cropMode="fill" tracking the main subject.
  - During the single biggest reaction/comedic turn while in split-screen, optionally emit ONE "punch-in" decision switching cropMode="fill" onto the facecam (targetX=facecam.x, targetY=facecam.y, zoomScale=1.24, impactShake=false) for 1.4-2.2s!
- Configure captionStyle="speed-viral" (bold white uppercase + glowing neon green/yellow/cyan/red emphasis keywords), captionAnimation="blur-slam", captionPosition="middle", captionSize="md", captionMode="phrase".
- Configure colorGrade="speed-crisp", sharpness=68, ccBrightness=2, ccContrast=14, ccSaturation=14.
- CRITICAL MOTION & FLASH RULES: set beatPulse=false, impactShake=false (ZERO camera shake anywhere!), impactFlash=true, endingEffect="skull".
- Place crisp white exposure "transition" cuts (transitionType="flash-cut", flashColor="white") anchored to real sceneCuts & key comedic turns (no camera shake).
- DETECT GTA/POLICE/ARREST/CHASE/TASER CUES ("get on the ground", "40,000 volts", "police", "cops", sirens, chase panic): trigger a "transition" with transitionType="flash-cut", flashColor="police" (alternating red/blue police siren strobe!), attach "metal-gear-alert" or "shocked" SFX, and add a punchy 2-3 word "overlay" callout (e.g. "40,000 VOLTS", "BUSTED").
- DETECT COMEDIC REGRET / TONE SWITCH-UPS ("i feel bad", "i'm sorry", "give it back", deadpan reversal): emit an "unchanged" calm hold decision so dialogue breathes cleanly, optionally paired with a funny 2-3 word "overlay" ("INSTANT REGRET", "BRO SWITCHED UP") and "bruh" or "awkward-moment" SFX.
- Place 1-2 shake-free "punch-in" zooms (impactShake=false, zoomScale 1.15-1.26, flashColor="white") on highest-energy screams/punchlines, plus "caption-emphasis" on key punchlines.
- Sync SFX cleanly: "camera-flash" on white flashes, "metal-gear-alert"/"shocked"/"bruh" on reveals, and "boom" right at the final skull freeze-frame drop (${(safeEnd - getEndingFreezeDurationSec("skull", clipDur, resolvedSkullConfig.freezeDurationSec)).toFixed(2)}s).`
      : style === "streamer-reaction"
      ? `TARGET STYLE: STREAMER REACTION (inspired by IShowSpeed GTA 6 reference viral editing):
- Inspect keyframes to detect whether BOTH a streamer facecam and gameplay/content exist in the frame.
- If a facecam is detected: set base cropMode="split", splitDivider=false, splitRatio between 0.38 and 0.45, facecamRegion normalized {x, y, zoom} for top pane, gameplayRegion normalized {x, y, zoom} for bottom pane.
- Mid-clip during the SINGLE biggest reaction peak, you may add a "punch-in" or "crop" decision switching cropMode="fill" onto the facecam (targetX=facecam.x, targetY=facecam.y, zoomScale=1.28) for 1.5-2.5s, then return or keep split!
- Configure captionStyle="speed-viral" (multi-color white/green/yellow/cyan/red emphasis), captionAnimation="blur-slam", captionPosition="middle", captionSize="md", captionMode="phrase".
- Configure colorGrade="speed-crisp", sharpness=65, ccBrightness=2, ccContrast=10, ccSaturation=12, beatPulse=true, impactShake=true, impactFlash=true.
- Place energetic reaction zooms, gaming event "overlay" callouts, "caption-emphasis" on hype phrases, "transition" ("flash-cut" / "whip-zoom" / "glitch") at major shifts, AND explicit "unchanged" segments during calm setup dialogue so effects never feel random.`
      : style === "viral-podcast"
      ? `TARGET STYLE: VIRAL PODCAST (speaker-focused steady-camera retention edit):
- Detect active speakers in keyframes and set base cropMode="fill" with accurate focusX (0.0-1.0) centering the primary speaker.
- When the camera angle or active speaker shifts (seen in keyframes/sceneCuts), emit a "crop" decision with updated targetX and transitionType="cut" so the speaker stays framed cleanly without zooming in and back out.
- NEVER emit "zoom", "punch-in", "reaction" zoom scales, or "whip-zoom" transitions (keep framing steady with no gentle zoom-in/zoom-back).
- Configure captionStyle="hormozi" (or "ae-white-halo" for clean premium tone), captionAnimation="word-pop" (or "ae-word-blur"), captionPosition="bottom", captionSize="md", captionMode="phrase".
- Configure colorGrade="viral-hdr", sharpness=42, ccBrightness=2, ccContrast=8, ccSaturation=8, beatPulse=false, impactShake=false, impactFlash=false.
- Emphasize key phrases with "caption-emphasis" (1-2 key moments), add 1-2 crisp curiosity hook "overlay" texts, include clean "unchanged" intervals during normal conversational flow, and keep SFX tasteful ("shocked", "ding", "rizz", "bruh").`
      : `TARGET STYLE: GAMING HIGHLIGHTS (gameplay-first high-impact montage/clip):
- Focus on gameplay action center from keyframes (set gameplayRegion / focusX toward main character/HUD action; if a facecam corner is present, optionally set cropMode="split" with splitRatio=0.30 top facecam + 0.70 gameplay, otherwise cropMode="fill" focused on action).
- Configure captionStyle="reaction-pop" (or "ae-crimson-halo"), captionAnimation="zoom-slam" (or "ae-crimson-split"), captionPosition="middle", captionSize="md", captionMode="phrase".
- Configure colorGrade="crisp-punch", sharpness=70, ccBrightness=2, ccContrast=12, ccSaturation=14, beatPulse=true, impactShake=true, impactFlash=true.
- Emit "zoom" / "punch-in" onto clutch gameplay events, intense "transition" cuts ("whip-zoom", "flash-cut", "glitch") on real sceneCuts and peak kills/crashes, dramatic short "overlay" callouts ("NO WAY", "CLUTCH", "BUSTED"), "caption-emphasis" on hype exclamations, synced gaming SFX ("boom", "core", "metal-gear-alert", "ding", "lego-die"), and explicit "unchanged" calm windows before big drops.`;

  const promptText = `You are the AI Auto-Edit Director inside KlipCut Studio. You are analyzing REAL visual keyframes, REAL measured audio RMS peaks, REAL FFmpeg scene cuts, and the spoken transcript/captions of a ${clipDur.toFixed(2)}s clip [${safeStart.toFixed(2)}s to ${safeEnd.toFixed(2)}s] in a ${project.width}x${project.height} source video.

Selected Editing Style: ${styleMeta.label} (${style})
${styleBlueprint}

Clip Context:
- Title: "${clip.title}"
- Hook: "${clip.hook}"
- Aspect Ratio: "${clip.aspectRatio || "9:16"}"

Measured Multimodal Signals (ABSOLUTE video timeline seconds in [${safeStart.toFixed(2)}, ${safeEnd.toFixed(2)}]):
- Keyframe timestamps attached as images (in order): [${signals.keyframes.map((k) => `${k.time.toFixed(2)}s`).join(", ")}]
- FFmpeg detected visual scene cuts: [${signals.sceneCuts.map((t) => `${t.toFixed(2)}s`).join(", ") || "none detected"}]
- Acoustic RMS intensity peaks: [${signals.audioPeaks.map((p) => `${p.time.toFixed(2)}s (${p.db}dB: ${p.label})`).join(", ") || "none detected"}]
- Calm / low-energy audio windows (candidates for "unchanged" clean holds): [${signals.calmWindows.map((w) => `${w.start.toFixed(2)}s-${w.end.toFixed(2)}s`).join(", ") || "none"}]
- Caption Beats:
${beatsText || "(No dialogue captions detected)"}

Available SFX IDs (only use when natural):
${catalogList}

CRITICAL INSTRUCTIONS:
1. Perform real multimodal video understanding from the keyframes + audio/transcript:
   - Identify whether there is a facecam overlay + gameplay region, or full-screen speaker(s), and provide accurate normalized coordinates x,y in [0.0, 1.0] (e.g., top-left facecam at x=0.14, y=0.22; bottom-left facecam at x=0.14, y=0.80; centered speaker at x=0.50, y=0.38).
   - List key visual scenes, emotional speaker reactions, and gameplay/action events with timestamps.
2. Produce between 5 and 14 non-random, signal-anchored editing decisions across [${safeStart.toFixed(2)}, ${safeEnd.toFixed(2)}]:
   - Every decision type MUST be one of: "scene", "zoom", "punch-in", "crop", "split-screen", "transition", "reaction", "caption-emphasis", "overlay", "unchanged".
   - Anchor zoom/punch-in/reaction/transition decisions directly to the measured audioPeaks, sceneCuts, reactions, or gameplayEvents above (do NOT space effects blindly or randomly).
   - Include at least 1 explicit "unchanged" decision covering a calm/conversational moment where footage should hold clean without artificial zoom/shake.
   - All decision timestamps MUST satisfy ${safeStart.toFixed(2)} <= startTime < endTime <= ${safeEnd.toFixed(2)}.
   - For "zoom" or "punch-in", specify zoomScale (1.12 to 1.65), targetX (0-1), targetY (0-1), and optionally targetPane ("stage" | "top" | "bottom") and impactShake/flashColor if peak impact.
   - For "transition", specify transitionType ("flash-cut" | "whip-zoom" | "fade-black" | "glitch" | "cut") over a tight 0.25s-0.6s window.
   - For "caption-emphasis", include captionScaleBoost (1.10 to 1.28), optional captionHighlightColor (hex like "#22FF44", "#FF3B3B", "#FFE600"), and optional emphasisWord.
   - For "overlay", include concise 2-5 word overlayText (ALL CAPS punchy callout).
   - Where impactful, attach a matching sfxId from the SFX list (spacing >= 1.5s apart).
3. Also output emphasisWords mapped by 0-based caption beat index for important words to highlight in the existing caption engine, plus optional endingEffect ("none" | "busted" | "wasted" | "tbc" | "skull") only if the ending genuinely calls for it.`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];
  if (signals.audioPart) parts.push(signals.audioPart);
  for (const kf of signals.keyframes) {
    parts.push({ inlineData: kf.inlineData });
  }
  parts.push({ text: promptText });

  const schema = {
    type: Type.OBJECT,
    properties: {
      summary: { type: Type.STRING },
      videoUnderstanding: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          hasFacecam: { type: Type.BOOLEAN },
          facecamRegion: {
            type: Type.OBJECT,
            properties: {
              x: { type: Type.NUMBER },
              y: { type: Type.NUMBER },
              zoom: { type: Type.NUMBER },
            },
            required: ["x", "y", "zoom"],
          },
          gameplayRegion: {
            type: Type.OBJECT,
            properties: {
              x: { type: Type.NUMBER },
              y: { type: Type.NUMBER },
              zoom: { type: Type.NUMBER },
            },
            required: ["x", "y", "zoom"],
          },
          speakerRegions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
              },
              required: ["label", "x", "y"],
            },
          },
          scenes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                start: { type: Type.NUMBER },
                end: { type: Type.NUMBER },
                description: { type: Type.STRING },
                intensity: { type: Type.STRING },
              },
              required: ["start", "end", "description", "intensity"],
            },
          },
          reactions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                time: { type: Type.NUMBER },
                emotion: { type: Type.STRING },
                intensity: { type: Type.NUMBER },
              },
              required: ["time", "emotion", "intensity"],
            },
          },
          gameplayEvents: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                time: { type: Type.NUMBER },
                event: { type: Type.STRING },
              },
              required: ["time", "event"],
            },
          },
        },
        required: ["summary", "hasFacecam", "scenes", "reactions", "gameplayEvents"],
      },
      config: {
        type: Type.OBJECT,
        properties: {
          cropMode: { type: Type.STRING },
          focusX: { type: Type.NUMBER },
          splitRatio: { type: Type.NUMBER },
          splitDivider: { type: Type.BOOLEAN },
          colorGrade: { type: Type.STRING },
          sharpness: { type: Type.NUMBER },
          ccBrightness: { type: Type.NUMBER },
          ccContrast: { type: Type.NUMBER },
          ccSaturation: { type: Type.NUMBER },
          beatPulse: { type: Type.BOOLEAN },
          impactShake: { type: Type.BOOLEAN },
          impactFlash: { type: Type.BOOLEAN },
          captionStyle: { type: Type.STRING },
          captionAnimation: { type: Type.STRING },
          captionPosition: { type: Type.STRING },
          captionSize: { type: Type.STRING },
          captionMode: { type: Type.STRING },
          onScreenTextStyle: { type: Type.STRING },
          onScreenTextAnimation: { type: Type.STRING },
          onScreenTextPosition: { type: Type.STRING },
          pinnedTag: { type: Type.STRING },
          endingEffect: { type: Type.STRING },
          endingEmoji: { type: Type.STRING },
        },
        required: [
          "cropMode",
          "focusX",
          "colorGrade",
          "captionStyle",
          "captionAnimation",
          "captionPosition",
        ],
      },
      emphasisWords: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            beatIndex: { type: Type.INTEGER },
            word: { type: Type.STRING },
          },
          required: ["beatIndex", "word"],
        },
      },
      decisions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            type: { type: Type.STRING },
            startTime: { type: Type.NUMBER },
            endTime: { type: Type.NUMBER },
            label: { type: Type.STRING },
            reason: { type: Type.STRING },
            signal: { type: Type.STRING },
            zoomScale: { type: Type.NUMBER },
            targetX: { type: Type.NUMBER },
            targetY: { type: Type.NUMBER },
            targetPane: { type: Type.STRING },
            cropMode: { type: Type.STRING },
            splitRatio: { type: Type.NUMBER },
            transitionType: { type: Type.STRING },
            captionScaleBoost: { type: Type.NUMBER },
            captionHighlightColor: { type: Type.STRING },
            emphasisWord: { type: Type.STRING },
            overlayText: { type: Type.STRING },
            sfxId: { type: Type.STRING },
            flashColor: { type: Type.STRING },
            impactShake: { type: Type.BOOLEAN },
          },
          required: ["type", "startTime", "endTime", "label", "reason"],
        },
      },
    },
    required: ["summary", "videoUnderstanding", "config", "decisions"],
  };

  let parsed: {
    summary?: string;
    videoUnderstanding?: {
      summary?: string;
      hasFacecam?: boolean;
      facecamRegion?: SplitRegionConfig;
      gameplayRegion?: SplitRegionConfig;
      speakerRegions?: Array<{ label: string; x: number; y: number }>;
      scenes?: Array<{ start: number; end: number; description: string; intensity: string }>;
      reactions?: Array<{ time: number; emotion: string; intensity: number }>;
      gameplayEvents?: Array<{ time: number; event: string }>;
    };
    config?: Record<string, unknown>;
    emphasisWords?: Array<{ beatIndex?: number; word?: string }>;
    decisions?: Array<Record<string, unknown>>;
  };
  try {
    const response = await generateWithFallback(ai, {
      task: "editing_decisions",
      requirements: {
        requiresVision: signals.keyframes.length > 0,
        requiresAudioInput: Boolean(signals.audioPart),
        requiresJson: true,
      },
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: schema,
      },
    });
    parsed = JSON.parse((response.text ?? "{}").trim()) as typeof parsed;
  } catch (err) {
    if (signals.audioPart && signals.keyframes.length > 0) {
      try {
        const response = await generateWithFallback(ai, {
          task: "editing_decisions",
          requirements: {
            requiresVision: true,
            requiresAudioInput: false,
            requiresJson: true,
          },
          contents: { parts: [...signals.keyframes.map((k) => ({ inlineData: k.inlineData })), { text: promptText }] },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        });
        parsed = JSON.parse((response.text ?? "{}").trim()) as typeof parsed;
      } catch (innerErr) {
        if (isHybridLikeMode(getActiveAiMode())) {
          return buildLocalAutoEditFromSignals(signals, "Smart Hybrid fallback");
        }
        throw innerErr;
      }
    } else if (isHybridLikeMode(getActiveAiMode())) {
      return buildLocalAutoEditFromSignals(signals, "Smart Hybrid fallback");
    } else {
      throw err;
    }
  }

  const rawVu = parsed.videoUnderstanding || {};
  const clampRegion = (
    r: Partial<SplitRegionConfig> | undefined,
    fallback: SplitRegionConfig
  ): SplitRegionConfig => ({
    x: Number(clamp(Number(r?.x ?? fallback.x), 0.05, 0.95).toFixed(3)),
    y: Number(clamp(Number(r?.y ?? fallback.y), 0.05, 0.95).toFixed(3)),
    zoom: Number(clamp(Number(r?.zoom ?? fallback.zoom), 1.0, 5.0).toFixed(2)),
  });

  const hasFacecam = Boolean(rawVu.hasFacecam);
  const facecamRegion = hasFacecam
    ? clampRegion(rawVu.facecamRegion, { x: 0.18, y: 0.24, zoom: 2.2 })
    : undefined;
  const gameplayRegion = clampRegion(rawVu.gameplayRegion, { x: 0.5, y: 0.55, zoom: 1.15 });

  const videoUnderstanding: AiVideoUnderstanding = {
    summary: String(rawVu.summary || parsed.summary || "").trim(),
    hasFacecam,
    facecamRegion,
    gameplayRegion,
    speakerRegions: Array.isArray(rawVu.speakerRegions)
      ? rawVu.speakerRegions.slice(0, 6).map((sr) => ({
          label: String(sr.label || "Speaker").trim().slice(0, 40),
          x: Number(clamp(Number(sr.x ?? 0.5), 0.05, 0.95).toFixed(3)),
          y: Number(clamp(Number(sr.y ?? 0.4), 0.05, 0.95).toFixed(3)),
        }))
      : [],
    scenes: Array.isArray(rawVu.scenes)
      ? rawVu.scenes.slice(0, 12).map((sc) => {
          const s = Number(clamp(Number(sc.start) || safeStart, safeStart, safeEnd - 0.2).toFixed(2));
          const e = Number(clamp(Number(sc.end) || safeEnd, s + 0.2, safeEnd).toFixed(2));
          const inten =
            sc.intensity === "high" || sc.intensity === "medium" ? sc.intensity : "low";
          return {
            start: s,
            end: e,
            description: String(sc.description || "Scene").trim().slice(0, 120),
            intensity: inten,
          };
        })
      : [],
    audioPeaks: signals.audioPeaks,
    reactions: Array.isArray(rawVu.reactions)
      ? rawVu.reactions.slice(0, 12).map((rx) => ({
          time: Number(clamp(Number(rx.time) || safeStart, safeStart, safeEnd).toFixed(2)),
          emotion: String(rx.emotion || "Reaction").trim().slice(0, 40),
          intensity: Math.round(clamp(Number(rx.intensity) || 7, 1, 10)),
        }))
      : [],
    gameplayEvents: Array.isArray(rawVu.gameplayEvents)
      ? rawVu.gameplayEvents.slice(0, 12).map((ge) => ({
          time: Number(clamp(Number(ge.time) || safeStart, safeStart, safeEnd).toFixed(2)),
          event: String(ge.event || "Event").trim().slice(0, 80),
        }))
      : [],
  };

  // Validate and sanitize editing decisions
  const validDecisionTypes = new Set<AutoEditEventType>([
    "scene",
    "zoom",
    "punch-in",
    "crop",
    "split-screen",
    "transition",
    "reaction",
    "caption-emphasis",
    "overlay",
    "unchanged",
  ]);
  const validTransitionTypes = new Set<AutoEditTransitionType>([
    "flash-cut",
    "whip-zoom",
    "fade-black",
    "glitch",
    "cut",
  ]);
  const validSignals = new Set([
    "audio-peak",
    "scene-cut",
    "expression",
    "gameplay",
    "speech",
    "calm",
  ]);

  const decisions: AiEditDecision[] = (Array.isArray(parsed.decisions) ? parsed.decisions : [])
    .filter((d) => d && typeof d.type === "string" && validDecisionTypes.has(d.type as AutoEditEventType))
    .slice(0, 18)
    .map((d, idx) => {
      const ds = Number(
        clamp(Number(d.startTime) || safeStart, safeStart, Math.max(safeStart, safeEnd - 0.15)).toFixed(2)
      );
      const de = Number(clamp(Number(d.endTime) || ds + 0.8, ds + 0.15, safeEnd).toFixed(2));
      const rawType = d.type as AutoEditEventType;
      const dType: AutoEditEventType =
        style === "viral-podcast" && (rawType === "zoom" || rawType === "punch-in" || rawType === "reaction")
          ? "caption-emphasis"
          : rawType;
      const dec: AiEditDecision = {
        id: `aed_${Date.now().toString(36)}_${idx}`,
        type: dType,
        startTime: ds,
        endTime: de,
        label: String(d.label || dType).trim().slice(0, 64),
        reason: String(d.reason || "Detected signal beat").trim().slice(0, 140),
        signal: validSignals.has(String(d.signal || ""))
          ? (d.signal as AiEditDecision["signal"])
          : undefined,
        enabled: true,
      };
      if (style !== "viral-podcast" && typeof d.zoomScale === "number") {
        dec.zoomScale = Number(clamp(d.zoomScale, 1.0, 2.2).toFixed(2));
      }
      if (typeof d.targetX === "number") dec.targetX = Number(clamp(d.targetX, 0.05, 0.95).toFixed(3));
      if (typeof d.targetY === "number") dec.targetY = Number(clamp(d.targetY, 0.05, 0.95).toFixed(3));
      if (d.targetPane === "stage" || d.targetPane === "top" || d.targetPane === "bottom") {
        dec.targetPane = d.targetPane;
      }
      if (d.cropMode === "fill" || d.cropMode === "fit" || d.cropMode === "split") {
        dec.cropMode = d.cropMode;
      }
      if (typeof d.splitRatio === "number") {
        dec.splitRatio = Number(clamp(d.splitRatio, 0.25, 0.75).toFixed(2));
      }
      if (
        typeof d.transitionType === "string" &&
        validTransitionTypes.has(d.transitionType as AutoEditTransitionType)
      ) {
        dec.transitionType =
          style === "viral-podcast" && d.transitionType === "whip-zoom"
            ? "cut"
            : (d.transitionType as AutoEditTransitionType);
      }
      if (typeof d.captionScaleBoost === "number") {
        dec.captionScaleBoost = Number(clamp(d.captionScaleBoost, 1.0, 1.35).toFixed(2));
      } else if (style === "viral-podcast" && dType === "caption-emphasis") {
        dec.captionScaleBoost = 1.14;
      }
      if (typeof d.captionHighlightColor === "string" && /^#[0-9a-fA-F]{6}$/.test(d.captionHighlightColor.trim())) {
        dec.captionHighlightColor = d.captionHighlightColor.trim();
      }
      if (typeof d.emphasisWord === "string" && d.emphasisWord.trim()) {
        dec.emphasisWord = d.emphasisWord.trim().slice(0, 32);
      }
      if (typeof d.overlayText === "string" && d.overlayText.trim()) {
        dec.overlayText = d.overlayText.trim().slice(0, 60);
      }
      if (typeof d.sfxId === "string" && SFX_PATH_BY_ID.has(d.sfxId)) {
        dec.sfxId = d.sfxId as SfxId;
      }
      if (
        d.flashColor === "auto" ||
        d.flashColor === "green" ||
        d.flashColor === "red" ||
        d.flashColor === "white" ||
        d.flashColor === "police"
      ) {
        dec.flashColor = d.flashColor;
      } else if (
        style === "phonk-skull" &&
        (dec.type === "transition" || dec.type === "punch-in") &&
        dec.transitionType !== "cut" &&
        dec.transitionType !== "fade-black"
      ) {
        dec.flashColor = resolvedSkullVariant === "gta-police" ? "police" : "white";
      }
      if (style === "phonk-skull") {
        dec.impactShake = false;
      } else if (typeof d.impactShake === "boolean" && style !== "viral-podcast") {
        dec.impactShake = d.impactShake;
      }
      return dec;
    })
    .sort((a, b) => a.startTime - b.startTime);

  // Build validated ClipCandidate config patch (reusing existing controls!)
  const cfg = parsed.config || {};
  const validCrops = new Set(["fill", "fit", "split"]);
  const validGrades = VALID_COLOR_GRADE_IDS;
  const validCapStyles = new Set([
    "hormozi",
    "speed-viral",
    "reaction-pop",
    "clean",
    "neon",
    "serif",
    "ae-crimson-halo",
    "ae-white-halo",
    "ae-ember-red",
    "none",
  ]);
  const validCapAnims = new Set([
    "word-pop",
    "pop",
    "word-pill",
    "zoom-slam",
    "blur-slam",
    "bounce",
    "karaoke",
    "focus-blur",
    "glow-sweep",
    "glow",
    "flip-in",
    "slide-up",
    "typewriter",
    "ae-ember-type",
    "ae-crimson-split",
    "ae-word-blur",
    "ae-glow-drift",
    "fade-in",
    "neon-outline",
    "cinematic-neon",
    "cinematic-glow",
    "none",
  ]);
  const validCapPos = new Set(["bottom", "middle", "top"]);
  const validCapSizes = new Set(["sm", "md", "lg"]);
  const validCapModes = new Set(["phrase", "single-word"]);
  const validOsStyles = new Set([
    "white-box",
    "banner",
    "bold-white",
    "lime-box",
    "minimal",
    "ae-crimson-halo",
    "ae-white-halo",
    "ae-ember-red",
  ]);
  const validOsAnims = new Set([
    "pop",
    "slide-up",
    "zoom-slam",
    "glow",
    "typewriter",
    "ae-ember-type",
    "ae-crimson-split",
    "ae-word-blur",
    "ae-glow-drift",
    "fade-in",
    "none",
  ]);
  const validOsPos = new Set(["top", "upper-middle", "lower-middle"]);
  const validEndings = new Set(["none", "busted", "wasted", "tbc", "skull"]);

  const styleDefaultCrop: "fill" | "split" =
    style === "streamer-reaction" && hasFacecam
      ? "split"
      : style === "gaming-highlights" && hasFacecam
      ? "split"
      : "fill";
  const resolvedCropMode = validCrops.has(String(cfg.cropMode))
    ? (cfg.cropMode as ClipCandidate["cropMode"])
    : styleDefaultCrop;
  const effectiveCropMode: ClipCandidate["cropMode"] =
    resolvedCropMode === "split" && !hasFacecam && style === "viral-podcast"
      ? "fill"
      : resolvedCropMode;

  const updatedCaptions = [...workingCaptions];
  if (Array.isArray(parsed.emphasisWords) && updatedCaptions.length > 0) {
    for (const item of parsed.emphasisWords) {
      if (
        typeof item?.beatIndex === "number" &&
        item.beatIndex >= 0 &&
        item.beatIndex < updatedCaptions.length &&
        typeof item?.word === "string" &&
        item.word.trim()
      ) {
        updatedCaptions[item.beatIndex] = {
          ...updatedCaptions[item.beatIndex],
          emphasisWord: item.word.trim(),
        };
      }
    }
  }
  for (const dec of decisions) {
    if (dec.type === "caption-emphasis" && dec.emphasisWord) {
      const targetBeat = updatedCaptions.find(
        (b) => b.end > dec.startTime && b.start < dec.endTime
      );
      if (targetBeat) {
        targetBeat.emphasisWord = dec.emphasisWord;
      }
    }
  }

  // Merge AI overlay decisions into existing OnScreenTextItem[]
  const overlayItems: OnScreenTextItem[] = [];
  for (const dec of decisions) {
    if (dec.type === "overlay" && dec.overlayText) {
      overlayItems.push({
        id: `ost_ae_${dec.id}`,
        text: dec.overlayText,
        start: dec.startTime,
        end: Number(Math.min(safeEnd, Math.max(dec.startTime + 1.2, dec.endTime)).toFixed(2)),
      });
    }
  }

  // Build SFX cues from decision SFX picks (ensuring >= 1.35s spacing)
  const decisionSfxCues: SfxCue[] = [];
  for (const dec of decisions) {
    if (!dec.sfxId || !SFX_PATH_BY_ID.has(dec.sfxId)) continue;
    if (decisionSfxCues.some((prev) => Math.abs(prev.time - dec.startTime) < 1.35)) continue;
    decisionSfxCues.push({
      id: `sfx_ae_${dec.id}`,
      sfxId: dec.sfxId,
      time: dec.startTime,
      volume: 0.85,
      reason: dec.label,
      flashColor:
        dec.flashColor === "green" ||
        dec.flashColor === "red" ||
        dec.flashColor === "white" ||
        dec.flashColor === "police"
          ? dec.flashColor
          : dec.sfxId === "ding"
          ? "green"
          : dec.sfxId === "boom" || dec.sfxId === "bone-crack" || dec.sfxId === "core"
          ? style === "phonk-skull"
            ? "white"
            : "red"
          : "none",
    });
  }

  const isPhonkStyle = style === "phonk-skull";
  if (isPhonkStyle && clipDur >= 2.2) {
    const freezeDur = getEndingFreezeDurationSec(
      "skull",
      clipDur,
      resolvedSkullConfig.freezeDurationSec
    );
    const dropAbsTime = Number(Math.max(safeStart + 0.2, safeEnd - freezeDur).toFixed(2));
    if (!decisionSfxCues.some((prev) => Math.abs(prev.time - dropAbsTime) < 0.85)) {
      decisionSfxCues.push({
        id: `sfx_ae_skull_${Date.now().toString(36)}`,
        sfxId: "boom",
        time: dropAbsTime,
        volume: 0.92,
        reason: "Skull freeze-frame drop",
        flashColor: resolvedSkullVariant === "gta-police" ? "police" : "white",
      });
    }
  }

  const phonkResolvedCrop: ClipCandidate["cropMode"] =
    resolvedSkullFraming === "split"
      ? "split"
      : resolvedSkullFraming === "fill"
      ? "fill"
      : hasFacecam ||
        effectiveCropMode === "split" ||
        clip.cropMode === "split" ||
        project.videoMode === "streamer"
      ? "split"
      : "fill";

  const updatedFields: Partial<ClipCandidate> = {
    aiEditStyle: style,
    aiVideoUnderstanding: videoUnderstanding,
    aiEditDecisions: decisions,
    cropMode: isPhonkStyle ? phonkResolvedCrop : effectiveCropMode,
    focusX: Number(
      clamp(
        Number(cfg.focusX ?? videoUnderstanding.speakerRegions?.[0]?.x ?? gameplayRegion.x ?? 0.5),
        0.05,
        0.95
      ).toFixed(3)
    ),
    splitRatio: Number(
      clamp(Number(cfg.splitRatio ?? (style === "gaming-highlights" ? 0.34 : 0.42)), 0.25, 0.75).toFixed(2)
    ),
    splitDivider:
      typeof cfg.splitDivider === "boolean"
        ? cfg.splitDivider
        : style !== "streamer-reaction" && !isPhonkStyle,
    splitTopCrop: facecamRegion || clip.splitTopCrop || { x: 0.5, y: 0.25, zoom: 1 },
    splitBottomCrop: gameplayRegion || clip.splitBottomCrop || { x: 0.5, y: 0.65, zoom: 1 },
    colorGrade: validGrades.has(String(cfg.colorGrade) as ColorGrade)
      ? (cfg.colorGrade as ColorGrade)
      : style === "streamer-reaction" || isPhonkStyle
      ? "speed-crisp"
      : style === "gaming-highlights"
      ? "crisp-punch"
      : "viral-hdr",
    sharpness:
      typeof cfg.sharpness === "number"
        ? Math.round(clamp(cfg.sharpness, 0, 100))
        : isPhonkStyle
        ? 68
        : style === "viral-podcast"
        ? 42
        : 65,
    ccBrightness:
      typeof cfg.ccBrightness === "number" ? Math.round(clamp(cfg.ccBrightness, -40, 40)) : 2,
    ccContrast:
      typeof cfg.ccContrast === "number"
        ? Math.round(clamp(cfg.ccContrast, -40, 40))
        : isPhonkStyle
        ? 14
        : style === "viral-podcast"
        ? 8
        : 10,
    ccSaturation:
      typeof cfg.ccSaturation === "number"
        ? Math.round(clamp(cfg.ccSaturation, -60, 60))
        : isPhonkStyle
        ? 14
        : style === "viral-podcast"
        ? 8
        : 12,
    beatPulse:
      style === "viral-podcast" || isPhonkStyle
        ? false
        : typeof cfg.beatPulse === "boolean"
        ? cfg.beatPulse
        : true,
    impactShake:
      isPhonkStyle
        ? false
        : typeof cfg.impactShake === "boolean"
        ? cfg.impactShake
        : style !== "viral-podcast",
    impactFlash:
      isPhonkStyle
        ? true
        : typeof cfg.impactFlash === "boolean"
        ? cfg.impactFlash
        : style !== "viral-podcast",
    impactFlashMode:
      clip.impactFlashMode ||
      (isPhonkStyle
        ? resolvedSkullVariant === "gta-police"
          ? "red-blue"
          : "auto"
        : "auto"),
    captionStyle: validCapStyles.has(String(cfg.captionStyle))
      ? (cfg.captionStyle as ClipCandidate["captionStyle"])
      : style === "streamer-reaction" || isPhonkStyle
      ? "speed-viral"
      : style === "gaming-highlights"
      ? "reaction-pop"
      : "hormozi",
    captionAnimation: validCapAnims.has(String(cfg.captionAnimation))
      ? (cfg.captionAnimation as ClipCandidate["captionAnimation"])
      : style === "streamer-reaction" || isPhonkStyle
      ? "blur-slam"
      : style === "gaming-highlights"
      ? "zoom-slam"
      : "word-pop",
    captionPosition: validCapPos.has(String(cfg.captionPosition))
      ? (cfg.captionPosition as ClipCandidate["captionPosition"])
      : isPhonkStyle || phonkResolvedCrop === "split" || effectiveCropMode === "split"
      ? "middle"
      : "bottom",
    captionSize: validCapSizes.has(String(cfg.captionSize))
      ? (cfg.captionSize as ClipCandidate["captionSize"])
      : "md",
    captionMode: validCapModes.has(String(cfg.captionMode))
      ? (cfg.captionMode as ClipCandidate["captionMode"])
      : "phrase",
    captions: updatedCaptions,
    onScreenTextEnabled: overlayItems.length > 0 ? true : Boolean(clip.onScreenTextEnabled),
    onScreenTextStyle: validOsStyles.has(String(cfg.onScreenTextStyle))
      ? (cfg.onScreenTextStyle as ClipCandidate["onScreenTextStyle"])
      : style === "gaming-highlights"
      ? "ae-crimson-halo"
      : "white-box",
    onScreenTextAnimation: validOsAnims.has(String(cfg.onScreenTextAnimation))
      ? (cfg.onScreenTextAnimation as ClipCandidate["onScreenTextAnimation"])
      : style === "gaming-highlights"
      ? "ae-crimson-split"
      : "none",
    onScreenTextPosition: validOsPos.has(String(cfg.onScreenTextPosition))
      ? (cfg.onScreenTextPosition as ClipCandidate["onScreenTextPosition"])
      : "top",
    onScreenTexts: overlayItems.length > 0 ? overlayItems : clip.onScreenTexts || [],
    pinnedTag:
      typeof cfg.pinnedTag === "string" && cfg.pinnedTag.trim()
        ? cfg.pinnedTag.trim().slice(0, 24)
        : clip.pinnedTag || "",
    endingEffect: isPhonkStyle
      ? "skull"
      : validEndings.has(String(cfg.endingEffect))
      ? (cfg.endingEffect as ClipCandidate["endingEffect"])
      : clip.endingEffect || "none",
    endingEmoji: isPhonkStyle
      ? ""
      : typeof cfg.endingEmoji === "string" && cfg.endingEmoji.trim()
      ? cfg.endingEmoji.trim().slice(0, 8)
      : clip.endingEmoji || "",
    ...(isPhonkStyle
      ? {
          skullFraming: resolvedSkullFraming,
          skullConfig: {
            ...resolvedSkullConfig,
            position:
              clip.skullConfig?.position ||
              (phonkResolvedCrop === "split" ? "split-line" : "center"),
          },
          censorProfanity: resolvedCensorProfanity,
        }
      : {}),
    backgroundMusicEnabled: isPhonkStyle ? true : clip.backgroundMusicEnabled,
    backgroundMusicTrack: isPhonkStyle ? "joyful-chess" : clip.backgroundMusicTrack,
    backgroundMusicVolume: isPhonkStyle ? 0.42 : clip.backgroundMusicVolume,
    backgroundMusicStartBoundSec: isPhonkStyle ? 46 : clip.backgroundMusicStartBoundSec,
    backgroundMusicEndSec: isPhonkStyle ? 113 : clip.backgroundMusicEndSec,
    sfxEnabled: decisionSfxCues.length > 0 ? true : Boolean(clip.sfxEnabled),
    sfxCues: decisionSfxCues.length > 0 ? decisionSfxCues : clip.sfxCues || [],
  };

  return {
    updatedFields,
    summary: String(parsed.summary || videoUnderstanding.summary || `Applied ${styleMeta.label} AI auto-edit.`).trim(),
    decisionsCount: decisions.length,
  };
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || ".mp4") || ".mp4";
    cb(null, `${Date.now()}_${crypto.randomBytes(5).toString("hex")}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 1024 * 1024 * 1024, // 1GB
  },
  fileFilter: (_req, file, cb) => {
    const allowedExt = /\.(mp4|mov|webm|mkv|m4v|avi)$/i;
    if (file.mimetype.startsWith("video/") || allowedExt.test(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error("Please upload a valid video file (MP4, MOV, WebM, MKV)."));
    }
  },
});

async function startServer() {
  ensureFfmpegFonts();
  void ensureFfmpegReady();
  const app = express();

  app.set("trust proxy", true);

  app.use("/api", (req, res, next) => {
    const reqOrigin = typeof req.headers.origin === "string" ? req.headers.origin : "";
    const hostHeader = String(req.headers["x-forwarded-host"] || req.headers.host || "").trim();
    let originAllowed = false;
    if (reqOrigin) {
      try {
        const parsedOrigin = new URL(reqOrigin);
        const expectedAppOrigin = getExpectedAppOrigin();
        if (hostHeader && parsedOrigin.host === hostHeader) {
          originAllowed = true;
        } else if (expectedAppOrigin && parsedOrigin.origin === expectedAppOrigin) {
          originAllowed = true;
        } else if (process.env.VITE_API_URL) {
          const cfgOrigin = new URL(process.env.VITE_API_URL).origin;
          if (parsedOrigin.origin === cfgOrigin) originAllowed = true;
        }
      } catch {
        originAllowed = false;
      }
    }

    if (originAllowed && reqOrigin) {
      res.setHeader("Access-Control-Allow-Origin", reqOrigin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, Range, X-Requested-With, X-AI-Model, X-AI-Mode"
    );
    res.setHeader(
      "Access-Control-Expose-Headers",
      "Content-Range, Content-Length, Accept-Ranges, Content-Disposition"
    );
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }

    const accessResolved = resolveRequestAccessContext(req, res);

    // CSRF guard on cookie-authenticated mutations
    const isMutation =
      req.method === "POST" ||
      req.method === "PUT" ||
      req.method === "PATCH" ||
      req.method === "DELETE";
    if (isMutation && accessResolved.user && accessResolved.viaCookieOnly) {
      const hasXrw = req.headers["x-requested-with"] === "XMLHttpRequest";
      if ((reqOrigin && !originAllowed) || (!originAllowed && !hasXrw)) {
        res.status(403).json({ error: "Cross-site mutation blocked." });
        return;
      }
    }

    runWithUsageContext(accessResolved.ctx, () => next());
  });

  app.use(express.json({ limit: "15mb" }));

  app.use((req, _res, next) => {
    const reqModel =
      typeof req.body?.aiModel === "string"
        ? req.body.aiModel
        : typeof req.headers["x-ai-model"] === "string"
        ? req.headers["x-ai-model"]
        : undefined;
    const reqMode =
      typeof req.body?.aiMode === "string"
        ? req.body.aiMode
        : typeof req.headers["x-ai-mode"] === "string"
        ? req.headers["x-ai-mode"]
        : undefined;

    const runWithModel = () => {
      if (reqModel) {
        aiModelContext.run(sanitizeAiModel(reqModel), () => next());
      } else {
        next();
      }
    };

    if (reqMode) {
      aiModeContext.run(sanitizeAiMode(reqMode), runWithModel);
    } else {
      runWithModel();
    }
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/ai/models", (req, res) => {
    const mode = sanitizeAiMode(
      typeof req.query.mode === "string"
        ? req.query.mode
        : typeof req.headers["x-ai-mode"] === "string"
        ? req.headers["x-ai-mode"]
        : activeAiMode
    );
    const catalog = getPublicModelCatalog(mode);
    res.json({
      selectedMode: mode,
      selectedModel: activeAiModel,
      activeBestModel: catalog.activeBestModel,
      modelStatuses: catalog.modelStatuses,
      hasGeminiKey: catalog.providers.hasGeminiKey,
      hasOpenAiKey: catalog.providers.hasOpenAiKey,
      hasGroqKey: catalog.providers.hasGroqKey,
      hasOpenRouterKey: catalog.providers.hasOpenRouterKey,
      models: catalog.selectableModels,
      taskRouting: catalog.taskRouting,
      openRouterCatalog: catalog.openRouterCatalog,
    });
  });

  app.put("/api/ai/model", (req, res) => {
    const nextModel = sanitizeAiModel(req.body?.model ?? req.body?.aiModel);
    const nextMode = req.body?.mode ? sanitizeAiMode(req.body.mode) : activeAiMode;
    saveAiSettings(nextModel, nextMode);
    const catalog = getPublicModelCatalog(activeAiMode);
    res.json({
      ok: true,
      selectedMode: activeAiMode,
      selectedModel: activeAiModel,
      activeBestModel: catalog.activeBestModel,
      modelStatuses: catalog.modelStatuses,
      hasGeminiKey: catalog.providers.hasGeminiKey,
      hasOpenAiKey: catalog.providers.hasOpenAiKey,
      hasGroqKey: catalog.providers.hasGroqKey,
      hasOpenRouterKey: catalog.providers.hasOpenRouterKey,
      models: catalog.selectableModels,
      taskRouting: catalog.taskRouting,
      openRouterCatalog: catalog.openRouterCatalog,
    });
  });

  app.put("/api/ai/mode", (req, res) => {
    const nextMode = sanitizeAiMode(req.body?.mode ?? req.body?.aiMode);
    saveAiSettings(activeAiModel, nextMode);
    const catalog = getPublicModelCatalog(activeAiMode);
    res.json({
      ok: true,
      selectedMode: activeAiMode,
      selectedModel: activeAiModel,
      activeBestModel: catalog.activeBestModel,
      modelStatuses: catalog.modelStatuses,
      hasGeminiKey: catalog.providers.hasGeminiKey,
      hasOpenAiKey: catalog.providers.hasOpenAiKey,
      hasGroqKey: catalog.providers.hasGroqKey,
      hasOpenRouterKey: catalog.providers.hasOpenRouterKey,
      models: catalog.selectableModels,
      taskRouting: catalog.taskRouting,
      openRouterCatalog: catalog.openRouterCatalog,
    });
  });

  app.get("/api/ai/openrouter/catalog", (_req, res) => {
    res.json({
      hasOpenRouterKey: getProviderKeys().hasOpenRouterKey,
      catalog: getOpenRouterCatalogSummary(),
    });
  });

  app.post("/api/ai/openrouter/refresh", async (_req, res) => {
    try {
      await refreshOpenRouterCatalog({ force: true });
      const catalog = getPublicModelCatalog(activeAiMode);
      res.json({
        ok: true,
        hasOpenRouterKey: catalog.providers.hasOpenRouterKey,
        catalog: getOpenRouterCatalogSummary(),
        activeBestModel: catalog.activeBestModel,
        models: catalog.selectableModels,
        taskRouting: catalog.taskRouting,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to refresh OpenRouter model catalogue.",
      });
    }
  });

  app.post("/api/ai/openrouter/test", async (_req, res) => {
    try {
      const result = await testOpenRouterConnection();
      res.status(result.ok ? 200 : result.status === "invalid_key" ? 401 : 200).json({
        ...result,
        hasOpenRouterKey: getProviderKeys().hasOpenRouterKey,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        status: "error",
        message: err instanceof Error ? err.message : "OpenRouter connection test failed.",
      });
    }
  });

  app.post("/api/ai/probe", async (req, res) => {
    const mode = sanitizeAiMode(req.body?.mode ?? activeAiMode);
    const force = req.body?.force !== false;
    try {
      enforceAiCreditAndSpendGuard("ai_probe", 50);
      const probe = await probeModelsHealth(force);
      recordAiUsageOutcome({ action: "ai_probe", estimatedTokens: 50 });
      const catalog = getPublicModelCatalog(mode);
      res.json({
        ok: true,
        probedAt: probe.probedAt,
        selectedMode: mode,
        selectedModel: activeAiModel,
        activeBestModel: catalog.activeBestModel,
        modelStatuses: catalog.modelStatuses,
        hasOpenRouterKey: catalog.providers.hasOpenRouterKey,
        models: catalog.selectableModels,
        taskRouting: catalog.taskRouting,
        openRouterCatalog: catalog.openRouterCatalog,
      });
    } catch (err) {
      res.status(aiErrorStatus(err)).json({
        error: err instanceof Error ? err.message : "Failed to probe AI model availability.",
      });
    }
  });

  app.get("/api/ai/usage", (req, res) => {
    const mode = sanitizeAiMode(
      typeof req.query.mode === "string"
        ? req.query.mode
        : typeof req.headers["x-ai-mode"] === "string"
        ? req.headers["x-ai-mode"]
        : activeAiMode
    );
    const snapshot = getDetailedAiUsageSnapshot(mode, activeAiModel);
    res.json({
      ...snapshot,
      emergencySpendCap: getEmergencySpendSummary(),
    });
  });

  app.post("/api/ai/usage/reset", (req, res) => {
    const modelId = typeof req.body?.modelId === "string" ? req.body.modelId : undefined;
    const provider =
      req.body?.provider === "gemini" ||
      req.body?.provider === "groq" ||
      req.body?.provider === "openai" ||
      req.body?.provider === "openrouter"
        ? req.body.provider
        : undefined;
    resetAiCooldowns({ modelId, provider });
    const mode = sanitizeAiMode(typeof req.body?.mode === "string" ? req.body.mode : activeAiMode);
    res.json({
      ok: true,
      snapshot: {
        ...getDetailedAiUsageSnapshot(mode, activeAiModel),
        emergencySpendCap: getEmergencySpendSummary(),
      },
    });
  });

  app.get("/api/usage/credits", (_req, res) => {
    res.json({
      emergencySpendCap: getEmergencySpendSummary(),
    });
  });

  app.get("/api/ai/offline/status", async (req, res) => {
    try {
      const force = req.query.refresh === "1" || req.query.refresh === "true";
      const report = await getOfflineCapabilityReport({
        forceRefresh: force,
        workDir: WORK_ROOT,
      });
      res.json({ ok: true, offline: report });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to inspect local offline capabilities.",
      });
    }
  });

  app.get("/api/ai/intelligence/status", (_req, res) => {
    res.json({
      ok: true,
      intelligence: getHybridIntelligenceStatus(),
    });
  });

  // AI Hunt Intelligence, Discovery, Benchmarking & Evolution routes
  registerAiHuntRoutes(app, {
    getUserId: (req) => resolveRequestAuth(req).user?.id || null,
  });

  // Hope Clips durable storage health, community template marketplace, AI template creator, Studio AI assistant & social publishing status routes
  registerHopeClipsRoutes(app, {
    resolvedStorage: RESOLVED_STORAGE,
    getUser: (req) => {
      const u = resolveRequestAuth(req).user;
      return u ? { id: u.id, name: u.name, email: u.email } : null;
    },
  });

  // Auth routes
  app.get("/api/auth/me", (req, res) => {
    const { user } = resolveRequestAuth(req);
    res.json({
      user: user ? toPublicUser(user) : null,
      mediaToken: user ? signMediaToken(user.id) : null,
    });
  });

  app.get("/api/auth/supabase/status", (_req, res) => {
    const cfg = getSupabaseServerConfig();
    res.json({ configured: cfg.configured });
  });

  app.post("/api/auth/supabase/session", async (req, res) => {
    const cfg = getSupabaseServerConfig();
    if (!cfg.configured) {
      res.status(503).json({
        error: "Supabase authentication is not configured on this server yet.",
      });
      return;
    }
    const bearer = extractBearerToken(req);
    const verified = await verifySupabaseBearerToken(bearer);
    if (!verified) {
      res.status(401).json({
        error: "Invalid or expired Supabase session token.",
      });
      return;
    }
    const emailLower = verified.email.trim().toLowerCase();
    let user = usersByEmail.get(emailLower);
    if (!user) {
      const nowIso = new Date().toISOString();
      const created = normalizeUserRecord({
        id: `usr_${crypto.randomUUID().slice(0, 12)}`,
        name: verified.name,
        email: emailLower,
        createdAt: nowIso,
        updatedAt: nowIso,
        customPicture: verified.avatarUrl,
        authProviders: ["supabase"],
        sessionVersion: 1,
      });
      if (!created) {
        res.status(500).json({ error: "Could not create user profile from verified session." });
        return;
      }
      user = created;
      usersById.set(user.id, user);
      usersByEmail.set(emailLower, user);
      saveUsers();
    }
    const token = signSessionToken(user.id, user.sessionVersion ?? 0);
    setSessionCookie(req, res, token);
    res.json({
      user: toPublicUser(user),
      token,
      mediaToken: signMediaToken(user.id),
      data: getOrCreateUserData(user.id),
    });
  });

  app.get("/api/auth/google/config", (_req, res) => {
    const cfg = getGoogleAuthConfig();
    res.json({
      enabled: cfg.enabled,
      popupEnabled: cfg.popupEnabled,
      oneTapEnabled: cfg.oneTapEnabled,
      clientId: cfg.clientId,
      callbackUrl: cfg.callbackUrl,
      missingVars: cfg.missingVars,
    });
  });

  app.post("/api/auth/google/nonce", (req, res) => {
    const cfg = getGoogleAuthConfig();
    if (!cfg.enabled) {
      res.status(503).json({
        error: "Google Sign-In is not configured on this server yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Settings → Secrets.",
      });
      return;
    }
    const { browserNonce, oidcNonce } = createGisNonce();
    res.append(
      "Set-Cookie",
      buildCookieString(req, GOOGLE_NONCE_COOKIE_NAME, browserNonce, 600, {
        path: "/api/auth/google",
        partitioned: false,
      })
    );
    res.json({ nonce: oidcNonce });
  });

  app.post("/api/auth/google", async (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || "unknown");
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: "Too many authentication attempts. Please wait a few minutes." });
      return;
    }
    const cfg = getGoogleAuthConfig();
    if (!cfg.clientId) {
      res.status(503).json({
        error: "Google Sign-In is not configured yet. Please add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Settings → Secrets.",
        code: "GOOGLE_NOT_CONFIGURED",
      });
      return;
    }
    const credential =
      typeof req.body?.credential === "string"
        ? req.body.credential.trim()
        : typeof req.body?.idToken === "string"
        ? req.body.idToken.trim()
        : "";
    if (!credential) {
      res.status(400).json({ error: "Missing Google ID token credential." });
      return;
    }

    const expectedNonce = typeof req.body?.nonce === "string" ? req.body.nonce.trim() : undefined;
    const cookies = parseCookies(req.headers.cookie);
    const browserNonceCookie = cookies[GOOGLE_NONCE_COOKIE_NAME];
    res.append(
      "Set-Cookie",
      buildCookieString(req, GOOGLE_NONCE_COOKIE_NAME, "", 0, {
        path: "/api/auth/google",
        partitioned: false,
      })
    );

    if (expectedNonce && !consumeGisNonce(expectedNonce, browserNonceCookie)) {
      res.status(401).json({ error: "Google Sign-In verification session expired. Please try again." });
      return;
    }

    try {
      const identity = await verifyGoogleIdToken({
        idToken: credential,
        clientId: cfg.clientId,
        expectedNonce,
      });

      if (!checkAndRecordTokenReplay(identity.tokenDigest, identity.expMs)) {
        res.status(401).json({ error: "This Google sign-in token was already used. Please try again." });
        return;
      }

      const outcome = processVerifiedGoogleIdentity({
        identity,
        store: googleAuthStore,
        sessionSecret: SESSION_SECRET,
      });

      if (outcome.status === "error") {
        res.status(outcome.httpStatus).json({ error: outcome.message, code: outcome.code });
        return;
      }

      if (outcome.status === "needs_linking") {
        res.status(409).json({
          needsLinking: true,
          email: outcome.email,
          existingName: outcome.existingName,
          googleName: outcome.googleName,
          googlePicture: outcome.googlePicture,
          linkToken: outcome.linkToken,
          hasPassword: outcome.hasPassword,
        });
        return;
      }

      const user = outcome.user;
      const userData = getOrCreateUserData(user.id);
      if (outcome.isNewUser) {
        if (Array.isArray(req.body?.initialPresets)) {
          const sanitized = (req.body.initialPresets as unknown[])
            .map(sanitizePreset)
            .filter((p): p is SavedClipPreset => Boolean(p))
            .slice(0, 50);
          if (sanitized.length > 0) userData.presets = sanitized;
        }
        const initSettings = sanitizeAnalysisSettings(req.body?.initialSettings);
        if (initSettings) userData.settings = initSettings;
        if (typeof req.body?.initialAutoAnalyze === "boolean") {
          userData.autoAnalyze = req.body.initialAutoAnalyze;
        }
        if (typeof req.body?.initialSelectedUploadPresetId === "string") {
          userData.selectedUploadPresetId = req.body.initialSelectedUploadPresetId.slice(0, 64);
        }
        if (Array.isArray(req.body?.initialCustomSkulls)) {
          const sanitizedSkulls = (req.body.initialCustomSkulls as unknown[])
            .map(sanitizeCustomSkullAsset)
            .filter((s): s is CustomSkullAsset => Boolean(s))
            .slice(0, 16);
          if (sanitizedSkulls.length > 0) userData.customSkulls = sanitizedSkulls;
        }
        if (typeof req.body?.initialActiveCustomSkullId === "string") {
          userData.activeCustomSkullId = req.body.initialActiveCustomSkullId.slice(0, 64);
        }
        userData.updatedAt = new Date().toISOString();
        saveUserData();
      }

      const token = signSessionToken(user.id, user.sessionVersion ?? 0);
      setSessionCookie(req, res, token);
      res.json({
        user: toPublicUser(user),
        token,
        mediaToken: signMediaToken(user.id),
        data: userData,
        isNewUser: outcome.isNewUser,
      });
    } catch (err) {
      console.warn("Google ID token verification failed:", err instanceof Error ? err.message : err);
      res.status(401).json({
        error: "Google Sign-In verification failed. Please try again.",
      });
    }
  });

  app.post("/api/auth/google/link-confirm", (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || "unknown");
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: "Too many authentication attempts. Please wait a few minutes." });
      return;
    }
    const linkToken = typeof req.body?.linkToken === "string" ? req.body.linkToken.trim() : "";
    const consent = req.body?.consent === true;
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    const result = completeGoogleAccountLinking({
      linkToken,
      consent,
      password,
      sessionSecret: SESSION_SECRET,
      store: googleAuthStore,
      verifyPasswordFn: verifyPassword,
    });
    if (result.ok === false) {
      res.status(result.httpStatus).json({ error: result.error });
      return;
    }

    const token = signSessionToken(result.user.id, result.user.sessionVersion ?? 0);
    setSessionCookie(req, res, token);
    res.json({
      user: toPublicUser(result.user),
      token,
      mediaToken: signMediaToken(result.user.id),
      data: getOrCreateUserData(result.user.id),
      linked: true,
    });
  });

  app.get("/api/auth/google/url", (req, res) => {
    const cfg = getGoogleAuthConfig();
    if (!cfg.popupEnabled || !cfg.clientId) {
      res.status(503).json({
        error:
          "Google OAuth popup sign-in is not configured yet. Please add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Settings → Secrets.",
        missingVars: cfg.missingVars,
        callbackUrl: cfg.callbackUrl,
      });
      return;
    }
    const mode = req.query.mode === "link" ? "link" : "login";
    let linkUserId: string | undefined;
    if (mode === "link") {
      const { user } = resolveRequestAuth(req);
      if (!user) {
        res.status(401).json({ error: "Sign in first to link a Google account." });
        return;
      }
      linkUserId = user.id;
    }
    const { state, browserNonce, oidcNonce } = createGoogleOAuthState({ mode, linkUserId });
    res.append(
      "Set-Cookie",
      buildCookieString(req, GOOGLE_STATE_COOKIE_NAME, browserNonce, 600, {
        path: GOOGLE_CALLBACK_PATH,
        partitioned: false,
      })
    );
    const loginHint =
      typeof req.query.loginHint === "string" && isValidEmail(req.query.loginHint.trim().toLowerCase())
        ? req.query.loginHint.trim().toLowerCase()
        : undefined;
    const url = buildGoogleAuthorizeUrl({
      clientId: cfg.clientId,
      redirectUri: getGoogleCallbackUrl(),
      state,
      nonce: oidcNonce,
      loginHint,
    });
    res.json({ url });
  });

  app.get([GOOGLE_CALLBACK_PATH, `${GOOGLE_CALLBACK_PATH}/`], async (req, res) => {
    const errorParam = typeof req.query.error === "string" ? req.query.error : undefined;
    const code = typeof req.query.code === "string" ? req.query.code : undefined;
    const state = typeof req.query.state === "string" ? req.query.state : undefined;
    const cookies = parseCookies(req.headers.cookie);
    const stateNonce = cookies[GOOGLE_STATE_COOKIE_NAME];

    res.append(
      "Set-Cookie",
      buildCookieString(req, GOOGLE_STATE_COOKIE_NAME, "", 0, {
        path: GOOGLE_CALLBACK_PATH,
        partitioned: false,
      })
    );

    if (errorParam) {
      const friendly =
        errorParam === "access_denied"
          ? "Google sign-in was cancelled."
          : "Google authentication could not be completed.";
      res.status(400).type("html").send(renderGoogleOAuthCallbackHtml({ type: "OAUTH_AUTH_ERROR", error: friendly }));
      return;
    }

    const stateCheck = consumeGoogleOAuthState(state, stateNonce);
    if (!code || stateCheck.valid === false) {
      res
        .status(400)
        .type("html")
        .send(
          renderGoogleOAuthCallbackHtml({
            type: "OAUTH_AUTH_ERROR",
            error: "Invalid or expired sign-in state. Please try again.",
          })
        );
      return;
    }

    const cfg = getGoogleAuthConfig();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
    if (!cfg.popupEnabled || !cfg.clientId || !clientSecret) {
      res
        .status(503)
        .type("html")
        .send(
          renderGoogleOAuthCallbackHtml({
            type: "OAUTH_AUTH_ERROR",
            error: "Google OAuth credentials are not configured on this server.",
          })
        );
      return;
    }

    try {
      const identity = await exchangeGoogleAuthorizationCode({
        code,
        clientId: cfg.clientId,
        clientSecret,
        redirectUri: getGoogleCallbackUrl(),
        expectedNonce: stateCheck.oidcNonce,
      });

      if (!checkAndRecordTokenReplay(identity.tokenDigest, identity.expMs)) {
        res
          .status(401)
          .type("html")
          .send(
            renderGoogleOAuthCallbackHtml({
              type: "OAUTH_AUTH_ERROR",
              error: "This Google sign-in response was already used. Please try again.",
            })
          );
        return;
      }

      if (stateCheck.mode === "link") {
        const targetUser = stateCheck.linkUserId ? usersById.get(stateCheck.linkUserId) : undefined;
        if (!targetUser) {
          res
            .status(401)
            .type("html")
            .send(
              renderGoogleOAuthCallbackHtml({
                type: "OAUTH_AUTH_ERROR",
                error: "Your Hope Clips session could not be found. Please sign in and retry linking.",
              })
            );
          return;
        }
        const linked = linkGoogleToSignedInUser({
          user: targetUser,
          identity,
          store: googleAuthStore,
        });
        if (linked.ok === false) {
          res
            .status(linked.httpStatus)
            .type("html")
            .send(renderGoogleOAuthCallbackHtml({ type: "OAUTH_AUTH_ERROR", error: linked.error }));
          return;
        }
        res
          .type("html")
          .send(renderGoogleOAuthCallbackHtml({ type: "OAUTH_AUTH_SUCCESS", mode: "link" }));
        return;
      }

      const outcome = processVerifiedGoogleIdentity({
        identity,
        store: googleAuthStore,
        sessionSecret: SESSION_SECRET,
      });
      if (outcome.status === "error") {
        res
          .status(outcome.httpStatus)
          .type("html")
          .send(renderGoogleOAuthCallbackHtml({ type: "OAUTH_AUTH_ERROR", error: outcome.message }));
        return;
      }
      if (outcome.status === "needs_linking") {
        res.type("html").send(
          renderGoogleOAuthCallbackHtml({
            type: "OAUTH_NEEDS_LINKING",
            email: outcome.email,
            existingName: outcome.existingName,
            googleName: outcome.googleName,
            googlePicture: outcome.googlePicture,
            linkToken: outcome.linkToken,
            hasPassword: outcome.hasPassword,
          })
        );
        return;
      }

      const sessionToken = signSessionToken(outcome.user.id, outcome.user.sessionVersion ?? 0);
      setSessionCookie(req, res, sessionToken);
      res.type("html").send(
        renderGoogleOAuthCallbackHtml({
          type: "OAUTH_AUTH_SUCCESS",
          mode: "login",
          isNewUser: outcome.isNewUser,
        })
      );
    } catch (err) {
      console.error("Google OAuth callback error:", err instanceof Error ? err.message : err);
      res
        .status(500)
        .type("html")
        .send(
          renderGoogleOAuthCallbackHtml({
            type: "OAUTH_AUTH_ERROR",
            error: "Google sign-in could not be completed. Please try again.",
          })
        );
    }
  });

  app.post("/api/auth/google/link", async (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const cfg = getGoogleAuthConfig();
    if (!cfg.clientId) {
      res.status(503).json({
        error: "Google Sign-In is not configured yet. Please add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
      });
      return;
    }
    const credential = typeof req.body?.credential === "string" ? req.body.credential.trim() : "";
    if (!credential) {
      res.status(400).json({ error: "Missing Google ID token." });
      return;
    }
    try {
      const identity = await verifyGoogleIdToken({ idToken: credential, clientId: cfg.clientId });
      if (!checkAndRecordTokenReplay(identity.tokenDigest, identity.expMs)) {
        res.status(401).json({ error: "This Google token was already used. Please try again." });
        return;
      }
      const result = linkGoogleToSignedInUser({ user, identity, store: googleAuthStore });
      if (result.ok === false) {
        res.status(result.httpStatus).json({ error: result.error });
        return;
      }
      res.json({ user: toPublicUser(result.user) });
    } catch (err) {
      console.warn("Google link failed:", err instanceof Error ? err.message : err);
      res.status(401).json({ error: "Could not verify your Google account." });
    }
  });

  app.post("/api/auth/google/unlink", (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const result = unlinkGoogleFromUser({ user, store: googleAuthStore });
    if (result.ok === false) {
      res.status(result.httpStatus).json({ error: result.error });
      return;
    }
    res.json({ user: toPublicUser(result.user) });
  });

  app.patch("/api/auth/me", (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const updated: UserRecord = { ...user, updatedAt: new Date().toISOString() };
    if (typeof req.body?.name === "string") {
      const trimmed = req.body.name.trim().slice(0, 60);
      if (trimmed.length < 2) {
        res.status(400).json({ error: "Display name must be at least 2 characters." });
        return;
      }
      updated.name = trimmed;
    }
    if (req.body?.customPicture !== undefined) {
      if (req.body.customPicture === null || req.body.customPicture === "") {
        delete updated.customPicture;
      } else {
        const cleanPic = sanitizeAvatarUrl(req.body.customPicture);
        if (!cleanPic) {
          res.status(400).json({
            error: "Profile picture must be an https:// image URL or a PNG/JPEG/WebP image under 350 KB.",
          });
          return;
        }
        updated.customPicture = cleanPic;
      }
    }
    googleAuthStore.save(updated, user.googleSub);
    res.json({ user: toPublicUser(updated) });
  });

  app.post("/api/auth/password", (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: "Password must be between 8 and 128 characters." });
      return;
    }
    if (user.passwordHash) {
      if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
        res.status(401).json({ error: "Current password is incorrect." });
        return;
      }
    }
    const updated: UserRecord = {
      ...user,
      passwordHash: hashPassword(newPassword),
      sessionVersion: (user.sessionVersion ?? 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    updated.authProviders = Array.from(new Set([...(user.authProviders || []), "password"]));
    googleAuthStore.save(updated, user.googleSub);

    const token = signSessionToken(updated.id, updated.sessionVersion ?? 0);
    setSessionCookie(req, res, token);
    res.json({ user: toPublicUser(updated), token });
  });

  app.delete("/api/auth/me", (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    if (req.body?.confirmDelete !== true) {
      res.status(400).json({ error: "Please confirm account deletion." });
      return;
    }
    if (user.passwordHash) {
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      if (!password || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ error: "Incorrect password. Account was not deleted." });
        return;
      }
    } else {
      const confirmEmail =
        typeof req.body?.confirmEmail === "string" ? req.body.confirmEmail.trim().toLowerCase() : "";
      if (confirmEmail !== user.email) {
        res.status(400).json({ error: "Please type your account email address to confirm deletion." });
        return;
      }
    }

    const uid = user.id;
    googleAuthStore.delete(uid);
    userDataMap.delete(uid);
    saveUserData();

    // Remove projects and exports owned exclusively by this deleted user
    let projectsChanged = false;
    for (const [pid, proj] of projects.entries()) {
      if (proj.userId === uid) {
        projects.delete(pid);
        projectsChanged = true;
      }
    }
    if (projectsChanged) saveProjects();

    const prevExportsLen = exportsList.length;
    for (let i = exportsList.length - 1; i >= 0; i -= 1) {
      if (exportsList[i].userId === uid) {
        exportsList.splice(i, 1);
      }
    }
    if (exportsList.length !== prevExportsLen) saveExports();

    clearSessionCookie(req, res);
    res.json({ ok: true, deleted: true });
  });

  app.post("/api/auth/register", (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || "unknown");
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: "Too many authentication attempts. Please wait a few minutes." });
      return;
    }
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 60) : "";
    const emailRaw = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (name.length < 2) {
      res.status(400).json({ error: "Please enter your name (at least 2 characters)." });
      return;
    }
    if (!isValidEmail(emailRaw)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: "Password must be between 8 and 128 characters." });
      return;
    }
    if (usersByEmail.has(emailRaw)) {
      res.status(409).json({ error: "An account with this email already exists. Please sign in." });
      return;
    }

    const user: UserRecord = {
      id: `usr_${crypto.randomBytes(6).toString("hex")}`,
      name,
      email: emailRaw,
      passwordHash: hashPassword(password),
      authProviders: ["password"],
      sessionVersion: 0,
      createdAt: new Date().toISOString(),
    };
    googleAuthStore.save(user);

    const userData = getOrCreateUserData(user.id);
    if (Array.isArray(req.body?.initialPresets)) {
      const sanitized = (req.body.initialPresets as unknown[])
        .map(sanitizePreset)
        .filter((p): p is SavedClipPreset => Boolean(p))
        .slice(0, 50);
      if (sanitized.length > 0) {
        userData.presets = sanitized;
      }
    }
    const initSettings = sanitizeAnalysisSettings(req.body?.initialSettings);
    if (initSettings) userData.settings = initSettings;
    if (typeof req.body?.initialAutoAnalyze === "boolean") {
      userData.autoAnalyze = req.body.initialAutoAnalyze;
    }
    if (typeof req.body?.initialSelectedUploadPresetId === "string") {
      userData.selectedUploadPresetId = req.body.initialSelectedUploadPresetId.slice(0, 64);
    }
    if (Array.isArray(req.body?.initialCustomSkulls)) {
      const sanitizedSkulls = (req.body.initialCustomSkulls as unknown[])
        .map(sanitizeCustomSkullAsset)
        .filter((s): s is CustomSkullAsset => Boolean(s))
        .slice(0, 16);
      if (sanitizedSkulls.length > 0) {
        userData.customSkulls = sanitizedSkulls;
      }
    }
    if (typeof req.body?.initialActiveCustomSkullId === "string") {
      userData.activeCustomSkullId = req.body.initialActiveCustomSkullId.slice(0, 64);
    }
    userData.updatedAt = new Date().toISOString();
    saveUserData();

    const token = signSessionToken(user.id, user.sessionVersion ?? 0);
    setSessionCookie(req, res, token);
    res.json({
      user: toPublicUser(user),
      token,
      mediaToken: signMediaToken(user.id),
      data: userData,
    });
  });

  app.post("/api/auth/login", (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || "unknown");
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: "Too many authentication attempts. Please wait a few minutes." });
      return;
    }
    const emailRaw = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!isValidEmail(emailRaw) || !password) {
      res.status(400).json({ error: "Email and password are required." });
      return;
    }
    const user = usersByEmail.get(emailRaw);
    if (!user) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    if (!user.passwordHash) {
      res.status(401).json({
        error: "This account uses Google Sign-In. Please click Continue with Google to sign in.",
      });
      return;
    }
    if (!verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const token = signSessionToken(user.id, user.sessionVersion ?? 0);
    setSessionCookie(req, res, token);
    const data = getOrCreateUserData(user.id);
    res.json({
      user: toPublicUser(user),
      token,
      mediaToken: signMediaToken(user.id),
      data,
    });
  });

  app.post("/api/auth/logout", (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (user) {
      const updated: UserRecord = {
        ...user,
        sessionVersion: (user.sessionVersion ?? 0) + 1,
        updatedAt: new Date().toISOString(),
      };
      googleAuthStore.save(updated, user.googleSub);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Authenticated user saved data (presets, studio defaults, preferences)
  app.get("/api/user/data", (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const data = getOrCreateUserData(user.id);
    res.json({ user: toPublicUser(user), data });
  });

  app.put("/api/user/data", (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const data = getOrCreateUserData(user.id);
    if (Array.isArray(req.body?.presets)) {
      data.presets = (req.body.presets as unknown[])
        .map(sanitizePreset)
        .filter((p): p is SavedClipPreset => Boolean(p))
        .slice(0, 50);
    }
    if (req.body?.settings !== undefined) {
      const cleanSettings = sanitizeAnalysisSettings(req.body.settings);
      if (cleanSettings) data.settings = cleanSettings;
    }
    if (typeof req.body?.autoAnalyze === "boolean") {
      data.autoAnalyze = req.body.autoAnalyze;
    }
    if (typeof req.body?.selectedUploadPresetId === "string") {
      data.selectedUploadPresetId = req.body.selectedUploadPresetId.slice(0, 64);
    }
    if (Array.isArray(req.body?.customSkulls)) {
      data.customSkulls = (req.body.customSkulls as unknown[])
        .map(sanitizeCustomSkullAsset)
        .filter((s): s is CustomSkullAsset => Boolean(s))
        .slice(0, 16);
    }
    if (typeof req.body?.activeCustomSkullId === "string") {
      data.activeCustomSkullId = req.body.activeCustomSkullId.slice(0, 64);
    }
    if (Array.isArray(req.body?.savedSignatures)) {
      data.savedSignatures = (req.body.savedSignatures as unknown[])
        .filter((s): s is SavedSignatureAsset => Boolean(s && typeof s === "object" && typeof (s as SavedSignatureAsset).id === "string"))
        .slice(0, 25);
    }
    data.updatedAt = new Date().toISOString();
    saveUserData();
    res.json({ ok: true, data });
  });

  app.get("/api/videos", (req, res) => {
    const { user } = resolveRequestAuth(req);
    const list = Array.from(projects.values())
      .filter(
        (p) =>
          (!p.userId || (user && p.userId === user.id)) &&
          Boolean(p.filePath) &&
          fs.existsSync(p.filePath)
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(toPublicProject);
    res.json({ projects: list });
  });

  app.get("/api/exports", (req, res) => {
    const { user } = resolveRequestAuth(req);
    const filtered = exportsList
      .filter((e) => !e.userId || (user && e.userId === user.id))
      .map(toPublicExport);
    res.json({ exports: filtered });
  });

  app.get("/api/presets", (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (user) {
      res.json({ presets: getOrCreateUserData(user.id).presets });
      return;
    }
    res.json({ presets: savedPresets });
  });

  app.post("/api/presets", (req, res) => {
    const preset = sanitizePreset(req.body);
    if (!preset) {
      res.status(400).json({ error: "Preset name and settings are required." });
      return;
    }

    const { user } = resolveRequestAuth(req);
    if (user) {
      const data = getOrCreateUserData(user.id);
      const existingIdx = data.presets.findIndex((p) => p.id === preset.id);
      if (existingIdx !== -1) data.presets.splice(existingIdx, 1);
      data.presets.unshift(preset);
      if (data.presets.length > 50) data.presets.length = 50;
      data.updatedAt = new Date().toISOString();
      saveUserData();
      res.json({ preset, presets: data.presets });
      return;
    }

    const existingIdx = savedPresets.findIndex((p) => p.id === preset.id);
    if (existingIdx !== -1) {
      savedPresets.splice(existingIdx, 1);
    }
    savedPresets.unshift(preset);
    if (savedPresets.length > 50) {
      savedPresets.length = 50;
    }
    savePresets();
    res.json({ preset, presets: savedPresets });
  });

  app.post("/api/presets/import", (req, res) => {
    const parsed = parseImportedPresets(
      req.body?.payload !== undefined ? req.body.payload : req.body,
      typeof req.body?.fallbackName === "string" ? req.body.fallbackName : "Imported Preset"
    );
    if (parsed.presets.length === 0) {
      res.status(400).json({ error: parsed.error || "Invalid preset file." });
      return;
    }

    const { user } = resolveRequestAuth(req);
    if (user) {
      const data = getOrCreateUserData(user.id);
      data.presets = mergeImportedPresets(data.presets, parsed.presets);
      data.updatedAt = new Date().toISOString();
      saveUserData();
      res.json({
        importedCount: parsed.presets.length,
        importedPresets: parsed.presets,
        presets: data.presets,
      });
      return;
    }

    const merged = mergeImportedPresets(savedPresets, parsed.presets);
    savedPresets.splice(0, savedPresets.length, ...merged);
    savePresets();
    res.json({
      importedCount: parsed.presets.length,
      importedPresets: parsed.presets,
      presets: savedPresets,
    });
  });

  app.delete("/api/presets/:id", (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (user) {
      const data = getOrCreateUserData(user.id);
      const idx = data.presets.findIndex((p) => p.id === req.params.id);
      if (idx !== -1) {
        data.presets.splice(idx, 1);
        data.updatedAt = new Date().toISOString();
        saveUserData();
      }
      res.json({ ok: true, presets: data.presets });
      return;
    }

    const idx = savedPresets.findIndex((p) => p.id === req.params.id);
    if (idx !== -1) {
      savedPresets.splice(idx, 1);
      savePresets();
    }
    res.json({ ok: true, presets: savedPresets });
  });

  app.get("/api/campaigns", (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (user) {
      const data = getOrCreateUserData(user.id);
      res.json({ campaigns: data.campaigns || [] });
      return;
    }
    res.json({ campaigns: savedCampaigns });
  });

  app.post("/api/campaigns", (req, res) => {
    const campaign = sanitizeCampaignProfile(req.body);
    if (!campaign) {
      res.status(400).json({ error: "Campaign name and valid fields are required." });
      return;
    }
    campaign.updatedAt = new Date().toISOString();

    const { user } = resolveRequestAuth(req);
    if (user) {
      const data = getOrCreateUserData(user.id);
      const list = data.campaigns || [];
      const existingIdx = list.findIndex((c) => c.id === campaign.id);
      if (existingIdx !== -1) list.splice(existingIdx, 1);
      list.unshift(campaign);
      if (list.length > 50) list.length = 50;
      data.campaigns = list;
      data.updatedAt = new Date().toISOString();
      saveUserData();
      res.json({ campaign, campaigns: data.campaigns });
      return;
    }

    const existingIdx = savedCampaigns.findIndex((c) => c.id === campaign.id);
    if (existingIdx !== -1) savedCampaigns.splice(existingIdx, 1);
    savedCampaigns.unshift(campaign);
    if (savedCampaigns.length > 50) savedCampaigns.length = 50;
    saveCampaigns();
    res.json({ campaign, campaigns: savedCampaigns });
  });

  app.delete("/api/campaigns/:id", (req, res) => {
    const { user } = resolveRequestAuth(req);
    if (user) {
      const data = getOrCreateUserData(user.id);
      const list = data.campaigns || [];
      const idx = list.findIndex((c) => c.id === req.params.id);
      if (idx !== -1) {
        list.splice(idx, 1);
        data.campaigns = list;
        data.updatedAt = new Date().toISOString();
        saveUserData();
      }
      res.json({ ok: true, campaigns: data.campaigns || [] });
      return;
    }

    const idx = savedCampaigns.findIndex((c) => c.id === req.params.id);
    if (idx !== -1) {
      savedCampaigns.splice(idx, 1);
      saveCampaigns();
    }
    res.json({ ok: true, campaigns: savedCampaigns });
  });

  app.post("/api/campaigns/analyze", async (req, res) => {
    const campaignName =
      typeof req.body?.name === "string" && req.body.name.trim()
        ? req.body.name.trim().slice(0, 96)
        : "Untitled Campaign";
    const rawInput =
      typeof req.body?.instructionsRaw === "string"
        ? req.body.instructionsRaw
        : typeof req.body?.instructions === "string"
          ? req.body.instructions
          : "";
    const instructionsRaw = rawInput.trim();
    if (!instructionsRaw) {
      res.status(400).json({ error: "Please paste campaign instructions before analyzing rules." });
      return;
    }
    if (getActiveAiMode() === "offline") {
      res.status(400).json({
        error:
          "AI rule extraction requires an active AI mode. Switch away from Offline Mode or add rules manually.",
      });
      return;
    }

    const ai = getAiClientOrNull();
    const prompt = `You are extracting clipping campaign rules from raw instructions pasted by a creator (e.g., from Whop, Discord, or creator brief).
Carefully identify any rules matching these 14 aspects:
1. aspect_ratio (Group: "video")
2. clip_duration (Group: "video")
3. resolution_quality (Group: "video")
4. allowed_sources (Group: "content")
5. required_captions (Group: "content")
6. required_intro_outro (Group: "content")
7. required_hashtags (Group: "hashtags")
8. required_mentions (Group: "hashtags")
9. prohibited_content (Group: "restrictions")
10. copyright_music (Group: "restrictions")
11. platform_requirements (Group: "platform")
12. audience_geography (Group: "submission")
13. submission_requirements (Group: "submission")
14. additional_instructions (Group: "other")

STRICT RULES:
- ONLY extract rules actually stated or strongly implied in the pasted text.
- NEVER invent, assume, or add boilerplate rules that do not appear in the text.
- If any rule is vague, contradictory, or missing specifics (for example: unclear duration unit, ambiguous payout rule, incomplete requirement), set confidence="unclear", isUnclear=true, and explain in "requirement" what is ambiguous.
- Quote the short exact snippet from the pasted text in "sourceText" for every rule.
- Group each rule strictly into one of: "video" | "content" | "platform" | "hashtags" | "restrictions" | "submission" | "other".
- When numeric or concrete values are clearly stated, also fill the optional structured fields (aspectRatio, minDurationSec, maxDurationSec, minQuality, platforms, hashtags, mentions, sources, phrases, introText, outroText, terms, musicRule).

Campaign Name: ${JSON.stringify(campaignName)}
Pasted Campaign Instructions:
"""
${instructionsRaw.slice(0, 16000)}
"""`;

    const schema = {
      type: Type.OBJECT,
      properties: {
        rules: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              group: {
                type: Type.STRING,
                enum: [
                  "video",
                  "content",
                  "platform",
                  "hashtags",
                  "restrictions",
                  "submission",
                  "other",
                ],
              },
              aspectKey: {
                type: Type.STRING,
                enum: [
                  "aspect_ratio",
                  "clip_duration",
                  "resolution_quality",
                  "allowed_sources",
                  "required_captions",
                  "required_intro_outro",
                  "required_hashtags",
                  "required_mentions",
                  "prohibited_content",
                  "copyright_music",
                  "platform_requirements",
                  "audience_geography",
                  "submission_requirements",
                  "additional_instructions",
                ],
              },
              name: { type: Type.STRING },
              requirement: { type: Type.STRING },
              required: { type: Type.BOOLEAN },
              confidence: { type: Type.STRING, enum: ["high", "medium", "low", "unclear"] },
              isUnclear: { type: Type.BOOLEAN },
              sourceText: { type: Type.STRING },
              aspectRatio: { type: Type.STRING },
              minDurationSec: { type: Type.NUMBER },
              maxDurationSec: { type: Type.NUMBER },
              minQuality: { type: Type.STRING },
              platforms: { type: Type.ARRAY, items: { type: Type.STRING } },
              hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
              mentions: { type: Type.ARRAY, items: { type: Type.STRING } },
              sources: { type: Type.ARRAY, items: { type: Type.STRING } },
              phrases: { type: Type.ARRAY, items: { type: Type.STRING } },
              introText: { type: Type.STRING },
              outroText: { type: Type.STRING },
              terms: { type: Type.ARRAY, items: { type: Type.STRING } },
              musicRule: { type: Type.STRING },
            },
            required: ["group", "aspectKey", "name", "requirement", "required", "confidence"],
          },
        },
      },
      required: ["rules"],
    };

    try {
      const response = await generateWithFallback(ai, {
        task: "text_generation",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: schema,
        },
      });
      const parsed = JSON.parse((response.text ?? "{}").trim()) as {
        rules?: Array<Record<string, unknown>>;
      };
      const rawRules = Array.isArray(parsed.rules) ? parsed.rules : [];

      const extractedRules: CampaignExtractedRule[] = rawRules
        .map((item, idx): CampaignExtractedRule | null => {
          const requirement = String(item.requirement || "").trim();
          if (!requirement) return null;
          const aspectKey = (item.aspectKey || "additional_instructions") as CampaignRuleAspectKey;
          const group = (item.group ||
            CAMPAIGN_DEFAULT_GROUP_FOR_ASPECT[aspectKey] ||
            "other") as CampaignRuleGroup;
          const conf = (item.confidence || "medium") as CampaignRuleConfidence;
          const structuredValue: Record<string, unknown> = {};
          if (typeof item.aspectRatio === "string" && item.aspectRatio)
            structuredValue.aspectRatio = item.aspectRatio;
          if (typeof item.minDurationSec === "number" && item.minDurationSec > 0)
            structuredValue.minDurationSec = item.minDurationSec;
          if (typeof item.maxDurationSec === "number" && item.maxDurationSec > 0)
            structuredValue.maxDurationSec = item.maxDurationSec;
          if (typeof item.minQuality === "string" && item.minQuality)
            structuredValue.minQuality = item.minQuality;
          if (Array.isArray(item.platforms) && item.platforms.length)
            structuredValue.platforms = item.platforms;
          if (Array.isArray(item.hashtags) && item.hashtags.length)
            structuredValue.hashtags = item.hashtags;
          if (Array.isArray(item.mentions) && item.mentions.length)
            structuredValue.mentions = item.mentions;
          if (Array.isArray(item.sources) && item.sources.length)
            structuredValue.sources = item.sources;
          if (Array.isArray(item.phrases) && item.phrases.length)
            structuredValue.phrases = item.phrases;
          if (typeof item.introText === "string" && item.introText)
            structuredValue.introText = item.introText;
          if (typeof item.outroText === "string" && item.outroText)
            structuredValue.outroText = item.outroText;
          if (Array.isArray(item.terms) && item.terms.length) structuredValue.terms = item.terms;
          if (typeof item.musicRule === "string" && item.musicRule)
            structuredValue.musicRule = item.musicRule;

          return {
            id: `ex_${Date.now().toString(36)}_${idx}`,
            group,
            aspectKey,
            name: String(item.name || "Campaign Rule").trim().slice(0, 96),
            requirement: requirement.slice(0, 500),
            required: item.required !== false,
            confidence: conf,
            isUnclear: Boolean(item.isUnclear || conf === "unclear"),
            sourceText:
              typeof item.sourceText === "string" && item.sourceText.trim()
                ? item.sourceText.trim().slice(0, 320)
                : undefined,
            structuredValue: Object.keys(structuredValue).length ? structuredValue : undefined,
          };
        })
        .filter((r): r is CampaignExtractedRule => Boolean(r));

      const now = new Date().toISOString();
      const baseProfile = sanitizeCampaignProfile({
        id:
          typeof req.body?.id === "string" && req.body.id.trim()
            ? req.body.id.trim()
            : `cmp_${Math.random().toString(36).slice(2, 10)}`,
        name: campaignName,
        originalInstructionsRaw: instructionsRaw,
        extractedRules,
        createdAt: now,
        updatedAt: now,
      });
      const syncedProfile = baseProfile ? syncProfileFromExtractedRules(baseProfile) : null;

      const unclearCount = extractedRules.filter((r) => r.isUnclear || r.confidence === "unclear").length;
      res.json({
        profile: syncedProfile,
        extractedRules,
        unclearCount,
        modelLabel: String((response as { modelId?: string }).modelId || "AI Rule Analyzer"),
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? `AI campaign rule analysis failed: ${err.message}`
            : "AI campaign rule analysis failed.",
      });
    }
  });

  app.patch("/api/videos/:id/campaign", (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    const rawId = req.body?.campaignProfileId;
    project.campaignProfileId =
      typeof rawId === "string" && rawId.trim() ? rawId.trim().slice(0, 64) : null;
    saveProjects();
    res.json({ project: toPublicProject(project) });
  });

  app.post("/api/videos/:id/clips/:clipId/campaign-check", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    const profile = sanitizeCampaignProfile(req.body?.profile);
    if (!profile) {
      res.status(400).json({ error: "Valid campaign profile is required." });
      return;
    }
    const clipPayload = (req.body?.clip && typeof req.body.clip === "object"
      ? req.body.clip
      : project.clips.find((c) => c.id === req.params.clipId)) as ClipCandidate | undefined;
    if (!clipPayload) {
      res.status(404).json({ error: "Clip not found." });
      return;
    }

    try {
      const inputHash = computeCampaignCheckInputHash(
        profile,
        project as unknown as Parameters<typeof computeCampaignCheckInputHash>[1],
        clipPayload as unknown as Parameters<typeof computeCampaignCheckInputHash>[2]
      );
      const textSources = collectClipTextSources(
        project as unknown as Parameters<typeof collectClipTextSources>[0],
        clipPayload as unknown as Parameters<typeof collectClipTextSources>[1]
      );

      const runLocalFallbackCheck = (reasonLabel: string): CampaignAiCheckResult => {
        const lower = textSources.combinedContentText.toLowerCase();
        const prohibitedMatches = profile.prohibitedContent.filter((term) =>
          lower.includes(term.trim().toLowerCase())
        );
        const customRuleVerdicts: CampaignAiCheckResult["customRuleVerdicts"] = {};
        for (const r of profile.customInstructions) {
          customRuleVerdicts[r.id] = {
            status: "warning",
            explanation: `Local text scan (${reasonLabel}) cannot verify nuanced visual/editorial instruction "${r.text}". Please inspect clip preview manually.`,
          };
        }
        return {
          checkedAt: new Date().toISOString(),
          campaignId: profile.id,
          inputHash,
          modelLabel: `Local Screening (${reasonLabel})`,
          isOfflineHeuristic: true,
          prohibitedVerdict:
            profile.prohibitedContent.length > 0
              ? prohibitedMatches.length > 0
                ? {
                    status: "failed",
                    explanation: `Matched prohibited term(s): ${prohibitedMatches.join(", ")}.`,
                  }
                : {
                    status: "warning",
                    explanation: `No exact keyword matches in transcript/captions (${reasonLabel}); visuals & nuance still require manual check.`,
                  }
              : undefined,
          customRuleVerdicts,
        };
      };

      if (getActiveAiMode() === "offline") {
        res.json({ result: runLocalFallbackCheck("Offline Mode") });
        return;
      }

      const ai = getAiClientOrNull();
      const customList = profile.customInstructions.map((r) => `- [${r.id}] ${r.text}`).join("\n");
      const prompt = `You are a careful paid-clipping campaign reviewer. Evaluate ONLY what can be checked from the clip's transcript, spoken captions, on-screen overlays, title, and social post text below.
Be honest: if a rule requires inspecting visual video/audio nuance you cannot observe purely from text, return "warning" and state what needs human review. NEVER claim guaranteed approval.

Clip Title: "${clipPayload.title}"
Opening Hook: "${clipPayload.hook || ""}"
Aspect Ratio: "${clipPayload.aspectRatio}", Duration: ${(clipPayload.endTime - clipPayload.startTime).toFixed(1)}s
On-Screen Text: "${textSources.onScreenText || "(none)"}"
Spoken Captions / Transcript: "${textSources.combinedContentText || "(none)"}"
Post Caption & Tags: "${clipPayload.socialCaption || "(none)"}"

Prohibited Content Rules:
${profile.prohibitedContent.length ? profile.prohibitedContent.map((p) => `- ${p}`).join("\n") : "- None specified"}

Custom Plain-Text Rules:
${customList || "- None specified"}

Return JSON matching the schema with status ("passed" | "warning" | "failed") and concise 1-sentence explanation.`;

      const schema = {
        type: Type.OBJECT,
        properties: {
          prohibitedStatus: { type: Type.STRING, enum: ["passed", "warning", "failed"] },
          prohibitedExplanation: { type: Type.STRING },
          customVerdicts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                status: { type: Type.STRING, enum: ["passed", "warning", "failed"] },
                explanation: { type: Type.STRING },
              },
              required: ["id", "status", "explanation"],
            },
          },
        },
        required: ["prohibitedStatus", "prohibitedExplanation", "customVerdicts"],
      };

      try {
        const response = await generateWithFallback(ai, {
          task: "text_generation",
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        });
        const parsed = JSON.parse((response.text ?? "{}").trim()) as {
          prohibitedStatus?: string;
          prohibitedExplanation?: string;
          customVerdicts?: Array<{ id?: string; status?: string; explanation?: string }>;
        };
        const toStatus = (val?: string): "passed" | "warning" | "failed" =>
          val === "passed" || val === "failed" || val === "warning" ? val : "warning";

        const customMap: CampaignAiCheckResult["customRuleVerdicts"] = {};
        for (const r of profile.customInstructions) {
          const found = parsed.customVerdicts?.find((cv) => cv.id === r.id);
          customMap[r.id] = found
            ? {
                status: toStatus(found.status),
                explanation: String(found.explanation || "AI review completed.").trim(),
              }
            : {
                status: "warning",
                explanation: "Not evaluated by AI response; inspect manually.",
              };
        }

        const result: CampaignAiCheckResult = {
          checkedAt: new Date().toISOString(),
          campaignId: profile.id,
          inputHash,
          modelLabel: String((response as { modelId?: string }).modelId || "AI Reasoning"),
          isOfflineHeuristic: false,
          prohibitedVerdict:
            profile.prohibitedContent.length > 0
              ? {
                  status: toStatus(parsed.prohibitedStatus),
                  explanation: String(
                    parsed.prohibitedExplanation || "AI text review completed."
                  ).trim(),
                }
              : undefined,
          customRuleVerdicts: customMap,
        };
        res.json({ result });
      } catch (aiErr) {
        res.json({
          result: runLocalFallbackCheck(
            aiErr instanceof Error ? "AI Fallback" : "Unavailable"
          ),
        });
      }
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to run campaign compliance check.",
      });
    }
  });

  interface PendingUpload {
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    chunkSize: number;
    filePath: string;
    receivedChunks: Set<number>;
    allowAudio?: boolean;
    fh?: fs.promises.FileHandle | null;
    fhPromise?: Promise<fs.promises.FileHandle> | null;
    activeWrites?: Set<Promise<void>>;
    metaWriteTimer?: NodeJS.Timeout | null;
  }

  interface AnalysisJob {
    status: "running" | "done" | "error";
    stage: string;
    error?: string;
    attempts?: AiAttemptRecord[];
    httpStatus?: number;
    aiHuntReportId?: string;
    aiHuntReport?: AiHuntExecutionReport;
  }

  const pendingUploads = new Map<string, PendingUpload>();
  const analysisJobs = new Map<string, AnalysisJob>();
  const filmstripPromises = new Map<string, Promise<void>>();

  function getUploadMetaPath(uploadId: string) {
    const safeId = uploadId.replace(/[^a-zA-Z0-9_-]/g, "");
    return path.join(UPLOAD_DIR, `${safeId}.meta.json`);
  }

  function serializePendingUpload(pending: PendingUpload) {
    return JSON.stringify({
      id: pending.id,
      originalName: pending.originalName,
      mimeType: pending.mimeType,
      sizeBytes: pending.sizeBytes,
      chunkSize: pending.chunkSize,
      filePath: pending.filePath,
      allowAudio: Boolean(pending.allowAudio),
      receivedChunks: Array.from(pending.receivedChunks),
    });
  }

  function savePendingUpload(pending: PendingUpload) {
    try {
      fs.writeFileSync(getUploadMetaPath(pending.id), serializePendingUpload(pending));
    } catch {
      // ignore disk meta write errors
    }
  }

  function schedulePendingUploadMetaSave(pending: PendingUpload) {
    if (pending.metaWriteTimer) return;
    pending.metaWriteTimer = setTimeout(() => {
      pending.metaWriteTimer = null;
      if (!pendingUploads.has(pending.id)) return;
      fs.promises.writeFile(getUploadMetaPath(pending.id), serializePendingUpload(pending)).catch(() => undefined);
    }, 1200);
  }

  function getPendingUpload(uploadId: string): PendingUpload | undefined {
    const mem = pendingUploads.get(uploadId);
    if (mem) return mem;
    try {
      const metaPath = getUploadMetaPath(uploadId);
      if (!fs.existsSync(metaPath)) return undefined;
      const parsed = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
        id: string;
        originalName: string;
        mimeType: string;
        sizeBytes: number;
        chunkSize?: number;
        filePath: string;
        allowAudio?: boolean;
        receivedChunks?: number[];
      };
      if (!parsed.filePath || !fs.existsSync(parsed.filePath)) return undefined;
      const restored: PendingUpload = {
        id: parsed.id,
        originalName: parsed.originalName,
        mimeType: parsed.mimeType,
        sizeBytes: parsed.sizeBytes,
        chunkSize: parsed.chunkSize || 3 * 1024 * 1024,
        filePath: parsed.filePath,
        allowAudio: Boolean(parsed.allowAudio),
        receivedChunks: new Set(Array.isArray(parsed.receivedChunks) ? parsed.receivedChunks : []),
        activeWrites: new Set(),
      };
      pendingUploads.set(uploadId, restored);
      return restored;
    } catch {
      return undefined;
    }
  }

  async function ensurePendingFileHandle(pending: PendingUpload): Promise<fs.promises.FileHandle> {
    if (pending.fh) return pending.fh;
    if (!pending.fhPromise) {
      pending.fhPromise = fs.promises
        .open(pending.filePath, "r+")
        .then((fh) => {
          pending.fh = fh;
          pending.fhPromise = null;
          return fh;
        })
        .catch((err) => {
          pending.fhPromise = null;
          throw err;
        });
    }
    return pending.fhPromise;
  }

  async function removePendingUploadMeta(uploadId: string) {
    const existing = pendingUploads.get(uploadId);
    if (existing?.metaWriteTimer) {
      clearTimeout(existing.metaWriteTimer);
      existing.metaWriteTimer = null;
    }
    if (existing?.activeWrites && existing.activeWrites.size > 0) {
      await Promise.allSettled(Array.from(existing.activeWrites));
    }
    if (existing?.fhPromise) {
      await existing.fhPromise.catch(() => undefined);
    }
    if (existing?.fh) {
      const handle = existing.fh;
      existing.fh = null;
      await handle.sync().catch(() => undefined);
      await handle.close().catch(() => undefined);
    }
    pendingUploads.delete(uploadId);
    try {
      const metaPath = getUploadMetaPath(uploadId);
      if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
    } catch {
      // ignore
    }
  }

  app.post("/api/videos/upload/init", async (req, res) => {
    const originalName = String(req.body?.filename || "uploaded-video.mp4");
    const mimeType = String(req.body?.mimeType || "video/mp4");
    const sizeBytes = Number(req.body?.sizeBytes) || 0;
    const allowAudio = Boolean(req.body?.allowAudio);
    const skipReuse = Boolean(req.body?.skipReuse);
    const contentSignature =
      typeof req.body?.contentSignature === "string"
        ? req.body.contentSignature.trim().slice(0, 96)
        : "";
    const requestedChunkSize = Number(req.body?.chunkSize) || 3 * 1024 * 1024;
    const chunkSize = clamp(Math.round(requestedChunkSize), 256 * 1024, 8 * 1024 * 1024);

    if (sizeBytes <= 0) {
      res.status(400).json({
        error: "Selected file is empty (0 bytes). If it is stored in cloud storage, download it to your device first.",
      });
      return;
    }

    const allowedVideoExt = /\.(mp4|mov|webm|mkv|m4v|avi|mpg|mpeg|3gp|ts|mts|m2ts|flv|wmv|ogv)$/i;
    const allowedAudioExt = /\.(mp3|wav|m4a|aac|ogg|flac)$/i;
    const isVideoOk = mimeType.startsWith("video/") || allowedVideoExt.test(originalName);
    const isAudioOk = allowAudio && (mimeType.startsWith("audio/") || allowedAudioExt.test(originalName));
    if (!isVideoOk && !isAudioOk) {
      res.status(400).json({
        error: allowAudio
          ? "Please upload a valid podcast video (MP4, MOV, WebM, MKV) or audio file (MP3, WAV, M4A, AAC, OGG, FLAC)."
          : "Please upload a valid video file (MP4, MOV, WebM, MKV).",
      });
      return;
    }

    if (!skipReuse) {
      const { user } = resolveRequestAuth(req);
      const accessibleProjects = Array.from(projects.values()).filter(
        (p) =>
          (!p.userId || (user && p.userId === user.id)) &&
          Boolean(p.filePath) &&
          fs.existsSync(p.filePath)
      );
      if (contentSignature) {
        let backfilled = false;
        for (const p of accessibleProjects) {
          if (!p.contentSignature && p.sizeBytes === sizeBytes) {
            const sig = await computeServerFileSignature(p.filePath);
            if (sig) {
              p.contentSignature = sig;
              backfilled = true;
            }
          }
        }
        if (backfilled) saveProjects();
      }
      const existing = findReusableUploadedProject(accessibleProjects, {
        filename: originalName,
        sizeBytes,
        contentSignature,
        requireVideo: !allowAudio,
      });
      if (existing) {
        if (!existing.contentSignature && contentSignature) {
          existing.contentSignature = contentSignature;
          saveProjects();
        }
        if (existing.hasVideo !== false) {
          const thumb0 = path.join(WORK_DIR, existing.id, "thumb_0.jpg");
          if (!fs.existsSync(thumb0) && !filmstripPromises.has(existing.id)) {
            const bgStrip = generateFilmstrip(
              existing.filePath,
              path.join(WORK_DIR, existing.id),
              existing.duration,
              existing.thumbnailCount || 8
            )
              .catch(() => undefined)
              .finally(() => {
                filmstripPromises.delete(existing.id);
              });
            filmstripPromises.set(existing.id, bgStrip);
          }
        }
        res.json({ reused: true, project: toPublicProject(existing) });
        return;
      }
    }

    const uploadId = `upl_${crypto.randomBytes(6).toString("hex")}`;
    const ext = path.extname(originalName) || ".mp4";
    const filePath = path.join(UPLOAD_DIR, `${Date.now()}_${uploadId}${ext}`);

    try {
      const fh = await fs.promises.open(filePath, "w+");
      if (sizeBytes > 0 && sizeBytes <= 2 * 1024 * 1024 * 1024) {
        await fh.truncate(sizeBytes);
      }

      const pending: PendingUpload = {
        id: uploadId,
        originalName,
        mimeType,
        sizeBytes,
        chunkSize,
        filePath,
        allowAudio,
        receivedChunks: new Set(),
        activeWrites: new Set(),
        fh,
      };
      pendingUploads.set(uploadId, pending);
      savePendingUpload(pending);

      res.json({ uploadId, chunkSize });
    } catch (err) {
      console.error("Upload init error:", err);
      res.status(500).json({ error: "Failed to initialize upload file." });
    }
  });

  app.post(
    "/api/videos/upload/chunk",
    express.raw({ type: "*/*", limit: "16mb" }),
    async (req, res) => {
      try {
        const uploadId = String(req.query.uploadId || "");
        const chunkIndex = Number(req.query.index);
        const pending = getPendingUpload(uploadId);

        if (!pending) {
          res.status(404).json({ error: "Upload session not found or expired." });
          return;
        }
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: "Empty chunk received." });
          return;
        }
        if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
          res.status(400).json({ error: "Invalid chunk index." });
          return;
        }

        const rawOffset = req.query.offset !== undefined ? Number(req.query.offset) : chunkIndex * pending.chunkSize;
        if (
          !Number.isInteger(rawOffset) ||
          rawOffset < 0 ||
          (pending.sizeBytes > 0 && rawOffset + req.body.length > pending.sizeBytes + 4096)
        ) {
          res.status(400).json({ error: "Invalid chunk byte offset." });
          return;
        }

        if (!pending.receivedChunks.has(chunkIndex)) {
          const writeJob = (async () => {
            const fh = await ensurePendingFileHandle(pending);
            await fh.write(req.body, 0, req.body.length, rawOffset);
            pending.receivedChunks.add(chunkIndex);
            schedulePendingUploadMetaSave(pending);
          })();
          if (!pending.activeWrites) pending.activeWrites = new Set();
          pending.activeWrites.add(writeJob);
          try {
            await writeJob;
          } finally {
            pending.activeWrites.delete(writeJob);
          }
        }

        res.json({ ok: true, index: chunkIndex });
      } catch (err) {
        console.error("Chunk upload error:", err);
        res.status(500).json({ error: err instanceof Error ? err.message : "Chunk write failed." });
      }
    }
  );

  app.post("/api/videos/upload/complete", async (req, res) => {
    const uploadId = String(req.body?.uploadId || "");
    const pending = getPendingUpload(uploadId);
    if (!pending) {
      res.status(404).json({ error: "Upload session not found." });
      return;
    }
    const expectedChunks =
      pending.sizeBytes > 0
        ? Math.max(1, Math.ceil(pending.sizeBytes / Math.max(1, pending.chunkSize)))
        : 0;
    const receivedCountSnapshot = pending.receivedChunks.size;
    await removePendingUploadMeta(uploadId);

    try {
      const id = `vid_${crypto.randomBytes(5).toString("hex")}`;
      if (expectedChunks > 0 && Math.max(receivedCountSnapshot, pending.receivedChunks.size) < expectedChunks) {
        throw new Error(
          `Upload was incomplete (${pending.receivedChunks.size}/${expectedChunks} chunks received). Please re-upload the file.`
        );
      }
      const contentSignature = await computeServerFileSignature(pending.filePath);
      await ensureFastStartMp4(pending.filePath);
      const meta = await probeVideo(pending.filePath, Boolean(pending.allowAudio));
      const stat = fs.statSync(pending.filePath);
      const projWorkDir = path.join(WORK_DIR, id);
      const thumbCount = meta.hasVideo ? 8 : 0;

      if (meta.hasVideo) {
        const bgFilmstrip = generateFilmstrip(pending.filePath, projWorkDir, meta.duration, thumbCount)
          .catch(() => undefined)
          .finally(() => {
            filmstripPromises.delete(id);
          });
        filmstripPromises.set(id, bgFilmstrip);
      }

      const videoMode: VideoMode = normalizeVideoMode(req.body?.videoMode);

      const { user: uploadUser } = resolveRequestAuth(req);
      const inferredMime = inferVideoMimeType(pending.filePath, pending.mimeType);
      const project: ProjectInternal = {
        id,
        userId: uploadUser?.id,
        videoMode,
        originalName: pending.originalName,
        filePath: pending.filePath,
        mimeType: inferredMime,
        sizeBytes: stat.size,
        contentSignature: contentSignature || undefined,
        duration: Number(meta.duration.toFixed(2)),
        width: meta.width,
        height: meta.height,
        fps: meta.fps,
        hasVideo: meta.hasVideo,
        hasAudio: meta.hasAudio,
        createdAt: new Date().toISOString(),
        sourceUrl: `/api/videos/${id}/source`,
        thumbnailCount: thumbCount,
        clips: [],
        transcript: [],
      };

      projects.set(id, project);
      saveProjects();
      if (meta.hasVideo) {
        isBrowserPlayableVideo(pending.filePath)
          .then((ok) => {
            if (
              !ok ||
              shouldBuildPreviewProxy({
                sizeBytes: stat.size,
                width: meta.width,
                fps: meta.fps,
              })
            ) {
              return ensurePreviewMp4(id, pending.filePath);
            }
          })
          .catch(() => undefined);
      }
      res.json({ project: toPublicProject(project) });
    } catch (err) {
      try {
        if (fs.existsSync(pending.filePath)) fs.unlinkSync(pending.filePath);
      } catch {
        // ignore
      }
      console.error("Upload finalize error:", err);
      const message = err instanceof Error ? err.message : "Failed to process uploaded video.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/videos/upload", upload.single("video"), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: "No video file received." });
        return;
      }

      const id = `vid_${crypto.randomBytes(5).toString("hex")}`;
      const contentSignature = await computeServerFileSignature(req.file.path);
      await ensureFastStartMp4(req.file.path);
      const meta = await probeVideo(req.file.path);
      const stat = fs.statSync(req.file.path);
      const projWorkDir = path.join(WORK_DIR, id);
      const thumbCount = 8;
      await generateFilmstrip(req.file.path, projWorkDir, meta.duration, thumbCount);
      const videoMode: VideoMode = normalizeVideoMode(req.body?.videoMode);
      const { user: uploadUser } = resolveRequestAuth(req);
      const inferredMime = inferVideoMimeType(req.file.path, req.file.mimetype);

      const project: ProjectInternal = {
        id,
        userId: uploadUser?.id,
        videoMode,
        originalName: req.file.originalname || "uploaded-video.mp4",
        filePath: req.file.path,
        mimeType: inferredMime,
        sizeBytes: stat.size,
        contentSignature: contentSignature || undefined,
        duration: Number(meta.duration.toFixed(2)),
        width: meta.width,
        height: meta.height,
        fps: meta.fps,
        hasAudio: meta.hasAudio,
        createdAt: new Date().toISOString(),
        sourceUrl: `/api/videos/${id}/source`,
        thumbnailCount: thumbCount,
        clips: [],
        transcript: [],
      };

      projects.set(id, project);
      saveProjects();
      isBrowserPlayableVideo(req.file.path)
        .then((ok) => {
          if (
            !ok ||
            shouldBuildPreviewProxy({
              sizeBytes: stat.size,
              width: meta.width,
              fps: meta.fps,
            })
          ) {
            return ensurePreviewMp4(id, req.file!.path);
          }
        })
        .catch(() => undefined);
      res.json({ project: toPublicProject(project) });
    } catch (err) {
      console.error("Upload error:", err);
      const message = err instanceof Error ? err.message : "Failed to process uploaded video.";
      res.status(500).json({ error: message });
    }
  });

  // Generates a real spoken-word sample video with Gemini TTS + FFmpeg (or FFmpeg offline fallback) so users can test immediately
  app.post("/api/videos/sample", async (req, res) => {
    const videoMode: VideoMode = normalizeVideoMode(req.body?.videoMode);
    try {
      const id = `vid_${crypto.randomBytes(5).toString("hex")}`;
      const projWorkDir = path.join(WORK_DIR, id);
      fs.mkdirSync(projWorkDir, { recursive: true });

      const sampleScript =
        "Most creators lose ninety percent of viewers in the first three seconds because they start with a slow intro instead of the payoff. Here is the exact rule we use on every short: open with the boldest claim or biggest mistake, cut every breath over half a second, and frame the speaker right in the center. Next, stop chasing fancy transitions. Clear contrast captions and tight pacing outperform flashy effects every single time.";

      const wavPath = path.join(projWorkDir, "sample_voice.wav");
      let usedTts = false;

      try {
        const ttsResult = await runTtsWithFallback(sampleScript);
        fs.writeFileSync(wavPath, ttsResult.audioBuffer);
        usedTts = true;
      } catch (ttsErr) {
        console.warn("AI TTS unavailable for sample video, falling back to FFmpeg audio:", ttsErr instanceof Error ? ttsErr.message : ttsErr);
      }

      if (!usedTts) {
        // Offline / zero-quota fallback audio using FFmpeg flite speech or soft harmonic pulse
        await execFileAsync(FFMPEG_BIN, [
          "-y",
          "-f",
          "lavfi",
          "-i",
          `flite=text='${sampleScript.replace(/'/g, "")}':voice=slt`,
          "-ar",
          "24000",
          "-ac",
          "1",
          wavPath,
        ]).catch(async () => {
          await execFileAsync(FFMPEG_BIN, [
            "-y",
            "-f",
            "lavfi",
            "-i",
            "aevalsrc=0.18*sin(2*PI*220*t)*(0.5+0.5*sin(2*PI*1.5*t))+0.1*sin(2*PI*330*t):d=22:s=24000",
            wavPath,
          ]);
        });
      }

      const sampleMp4 = path.join(UPLOAD_DIR, `${id}_sample.mp4`);
      const sampleFontCandidates = [
        RESOLVED_FONTS_DIR ? path.join(RESOLVED_FONTS_DIR, "NotoSans-Bold.ttf") : "",
        path.resolve(process.cwd(), "public/fonts/NotoSans-Bold.ttf"),
        "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
      ].filter((p) => Boolean(p) && fs.existsSync(p));
      const sampleFontEscaped = sampleFontCandidates[0]
        ? sampleFontCandidates[0].replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'")
        : null;
      const sampleDrawText = sampleFontEscaped
        ? `,drawtext=fontfile='${sampleFontEscaped}':text='CREATOR STUDIO SESSION':fontcolor=white:fontsize=34:x=(w-text_w)/2:y=78`
        : "";
      await runFfmpeg([
        "-y",
        "-i",
        wavPath,
        "-filter_complex",
        `[0:a]showwaves=s=1280x720:mode=cline:rate=30:colors=0xA3E635|0x38BDF8[wave];color=c=0x0F131A:s=1280x720:r=30[bg];[bg][wave]overlay=0:0:shortest=1,drawbox=x=540:y=140:w=200:h=200:color=0x1E293B@0.85:t=fill,drawbox=x=540:y=140:w=200:h=200:color=0xA3E635@0.9:t=3${sampleDrawText}[v]`,
        "-map",
        "[v]",
        "-map",
        "0:a",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-shortest",
        sampleMp4,
      ]).catch(async () => {
        await execFileAsync(FFMPEG_BIN, [
          "-y",
          "-i",
          wavPath,
          "-filter_complex",
          "[0:a]showwaves=s=1280x720:mode=cline:rate=30:colors=0xA3E635|0x38BDF8[wave];color=c=0x0F131A:s=1280x720:r=30[bg];[bg][wave]overlay=0:0:shortest=1[v]",
          "-map",
          "[v]",
          "-map",
          "0:a",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-shortest",
          sampleMp4,
        ]);
      });

      const meta = await probeVideo(sampleMp4);
      const stat = fs.statSync(sampleMp4);
      const thumbCount = 8;
      await generateFilmstrip(sampleMp4, projWorkDir, meta.duration, thumbCount);

      const dur = Number(meta.duration.toFixed(2));
      const clip1End = Math.min(dur, Math.max(4, Number((dur * 0.52).toFixed(2))));
      const starterClipId = `clip_demo_${crypto.randomBytes(3).toString("hex")}`;

      const project: ProjectInternal = {
        id,
        videoMode,
        originalName: "Creator_Retention_Playbook_Sample.mp4",
        filePath: sampleMp4,
        mimeType: "video/mp4",
        sizeBytes: stat.size,
        duration: dur,
        width: meta.width,
        height: meta.height,
        fps: meta.fps,
        hasAudio: meta.hasAudio,
        createdAt: new Date().toISOString(),
        sourceUrl: `/api/videos/${id}/source`,
        thumbnailCount: thumbCount,
        summary: "Short-form retention hooks & pacing rules demo.",
        clips: usedTts
          ? []
          : [
              {
                id: starterClipId,
                title: "First 3 Seconds Retention Rule",
                hook: "Most creators lose 90% of viewers in 3 seconds",
                viralityScore: 91,
                scoreBreakdown: { hook: 94, flow: 89, value: 92, trend: 88 },
                category: "Hook",
                startTime: 0,
                endTime: clip1End,
                reason: "Opens with a direct retention claim followed by actionable pacing steps.",
                focusX: 0.5,
                aspectRatio: "9:16",
                cropMode: videoMode === "streamer" ? "split" : "fill",
                splitRatio: 0.44,
                splitDivider: videoMode !== "streamer",
                colorGrade: videoMode === "gaming-hook" ? "none" : videoMode === "streamer" ? "speed-crisp" : "viral-hdr",
                sharpness: videoMode === "gaming-hook" ? 0 : videoMode === "streamer" ? 65 : 35,
                ccBrightness: videoMode === "streamer" ? 2 : 0,
                ccContrast: videoMode === "streamer" ? 10 : 0,
                ccSaturation: videoMode === "streamer" ? 12 : 0,
                beatPulse: videoMode === "streamer",
                impactShake: videoMode === "streamer",
                impactFlash: videoMode === "streamer",
                endingEffect: videoMode === "streamer" ? "busted" : "none",
                endingEmoji: videoMode === "streamer" ? "😂" : "",
                captionStyle: videoMode === "gaming-hook" ? "none" : videoMode === "streamer" ? "speed-viral" : "hormozi",
                captionAnimation: videoMode === "gaming-hook" ? "none" : videoMode === "streamer" ? "blur-slam" : "word-pop",
                captionMode: "phrase",
                captionOffset: 0,
                captionPosition: videoMode === "streamer" ? "middle" : "bottom",
                captionSize: "md",
                onScreenTextEnabled: videoMode !== "gaming-hook",
                onScreenTextStyle: "white-box",
                onScreenTextAnimation: "none",
                onScreenTextPosition: "top",
                onScreenTextX: 50,
                onScreenTextY: 12,
                onScreenTexts:
                  videoMode === "gaming-hook"
                    ? []
                    : [
                        {
                          id: `ost_demo_${Date.now()}`,
                          text: "STOP LOSING VIEWERS IN 3s",
                          start: 0,
                          end: Math.min(clip1End, 4),
                        },
                      ],
                gamingHookBanner:
                  videoMode === "gaming-hook"
                    ? {
                        ...DEFAULT_GAMING_HOOK_BANNER,
                        enabled: true,
                      }
                    : undefined,
                sfxEnabled: videoMode !== "gaming-hook",
                sfxCues:
                  videoMode === "gaming-hook"
                    ? []
                    : [
                        {
                          id: `sfx_demo_1_${Date.now()}`,
                          sfxId: "metal-gear-alert",
                          time: 0.15,
                          volume: 0.85,
                          reason: "Opening hook attention sting",
                        },
                        {
                          id: `sfx_demo_2_${Date.now()}`,
                          sfxId: "shocked",
                          time: Number(Math.min(clip1End - 0.35, 2.9).toFixed(2)),
                          volume: 0.9,
                          reason: "Payoff reveal accent",
                        },
                      ],
                captions: [
                  {
                    id: "cap_demo_1",
                    start: 0.2,
                    end: Math.min(clip1End, 3.2),
                    text: "MOST CREATORS LOSE 90%",
                    emphasisWord: "90%",
                  },
                  {
                    id: "cap_demo_2",
                    start: Math.min(clip1End - 0.5, 3.3),
                    end: Math.min(clip1End, 6.8),
                    text: "OPEN WITH THE PAYOFF",
                    emphasisWord: "PAYOFF",
                  },
                ],
              },
            ],
        transcript: usedTts
          ? []
          : [
              {
                id: "tx_demo_1",
                start: 0,
                end: clip1End,
                text: "Most creators lose ninety percent of viewers in the first three seconds because they start with a slow intro instead of the payoff.",
              },
              {
                id: "tx_demo_2",
                start: clip1End,
                end: dur,
                text: "Clear contrast captions and tight pacing outperform flashy effects every single time.",
              },
            ],
      };

      const { user: sampleUser } = resolveRequestAuth(req);
      if (sampleUser) {
        project.userId = sampleUser.id;
      }
      projects.set(id, project);
      saveProjects();
      res.json({ project: toPublicProject(project), fallbackUsed: !usedTts });
    } catch (err) {
      console.error("Sample creation error:", err);
      const message = formatGeminiError(err, "Failed to generate sample video.");
      res.status(aiErrorStatus(err)).json({ error: message });
    }
  });

  // Ownership check middleware for all project-scoped video routes
  app.use("/api/videos/:id", (req, res, next) => {
    if (req.params.id === "upload" || req.params.id === "sample") {
      next();
      return;
    }
    const project = projects.get(req.params.id);
    if (project && project.userId) {
      const { user } = resolveRequestAuth(req);
      if (!user || user.id !== project.userId) {
        res.status(403).json({ error: "Please sign in to access this project." });
        return;
      }
    }
    next();
  });

  const handleVideoSource = async (req: express.Request, res: express.Response) => {
    const project = projects.get(req.params.id);
    if (!project || !fs.existsSync(project.filePath)) {
      res.status(404).json({ error: "Video not found." });
      return;
    }
    try {
      if (req.query.raw !== "1" && !(await isBrowserPlayableVideo(project.filePath))) {
        const previewPath = await ensurePreviewMp4(project.id, project.filePath);
        streamFileWithRange(req, res, previewPath, "video/mp4", {
          cacheControl: "private, max-age=300",
        });
        return;
      }
      await ensureFastStartMp4(project.filePath);
      const contentType = inferVideoMimeType(project.filePath, project.mimeType);
      streamFileWithRange(req, res, project.filePath, contentType, {
        cacheControl: "private, max-age=300",
      });
    } catch (err) {
      console.error("Source stream fallback error:", err);
      const contentType = inferVideoMimeType(project.filePath, project.mimeType);
      if (!res.headersSent) {
        streamFileWithRange(req, res, project.filePath, contentType, {
          cacheControl: "private, max-age=300",
        });
      }
    }
  };
  app.head("/api/videos/:id/source", handleVideoSource);
  app.get("/api/videos/:id/source", handleVideoSource);

  const handleVideoPreview = async (req: express.Request, res: express.Response) => {
    const project = projects.get(req.params.id);
    if (!project || !fs.existsSync(project.filePath)) {
      res.status(404).json({ error: "Video not found." });
      return;
    }
    try {
      const forceTranscode = req.query.forceTranscode === "1";
      const existingPreview = getPreviewProxyPath(project.id);
      if (fs.existsSync(existingPreview) && fs.statSync(existingPreview).size > 1024) {
        res.setHeader("X-Preview-Proxy", "ready");
        streamFileWithRange(req, res, existingPreview, "video/mp4", {
          cacheControl: "private, max-age=300",
        });
        return;
      }

      const playableNatively = await isBrowserPlayableVideo(project.filePath);
      const allowProxyBuild = shouldBuildPreviewProxy(project);
      if (playableNatively && (!forceTranscode || !allowProxyBuild)) {
        await ensureFastStartMp4(project.filePath);
        if (req.method !== "HEAD" && project.hasVideo !== false && allowProxyBuild) {
          res.setHeader("X-Preview-Proxy", "building");
          ensurePreviewMp4(project.id, project.filePath).catch(() => undefined);
        } else {
          res.setHeader("X-Preview-Proxy", "native");
        }
        const contentType = inferVideoMimeType(project.filePath, project.mimeType);
        streamFileWithRange(req, res, project.filePath, contentType, {
          cacheControl: "private, max-age=300",
        });
        return;
      }
      const previewPath = await ensurePreviewMp4(project.id, project.filePath);
      res.setHeader("X-Preview-Proxy", "ready");
      streamFileWithRange(req, res, previewPath, "video/mp4", {
        cacheControl: "private, max-age=300",
      });
    } catch (err) {
      console.error("Preview stream error:", err);
      const message = err instanceof Error ? err.message : "Failed to prepare video preview.";
      if (!res.headersSent) res.status(500).json({ error: message });
      else res.end();
    }
  };
  app.head("/api/videos/:id/preview", handleVideoPreview);
  app.get("/api/videos/:id/preview", handleVideoPreview);

  app.get("/api/videos/:id/preview-status", (req, res) => {
    const project = projects.get(req.params.id);
    if (!project || !fs.existsSync(project.filePath)) {
      res.status(404).json({ error: "Video not found." });
      return;
    }
    const previewPath = getPreviewProxyPath(project.id);
    const ready = fs.existsSync(previewPath) && fs.statSync(previewPath).size > 1024;
    const building = !ready && previewTranscodeInProgress.has(project.id);
    const autoBuildDisabled = !shouldBuildPreviewProxy(project);
    res.json({ ready, building, autoBuildDisabled });
  });

  app.get("/api/videos/:id/thumbnail/:idx", async (req, res) => {
    const idx = clamp(parseInt(req.params.idx, 10) || 0, 0, 7);
    const thumbDir = path.join(WORK_DIR, req.params.id);
    const thumbPath = path.join(thumbDir, `thumb_${idx}.jpg`);
    if (!fs.existsSync(thumbPath)) {
      const pendingStrip = filmstripPromises.get(req.params.id);
      if (pendingStrip) {
        await pendingStrip;
      }
    }
    if (!fs.existsSync(thumbPath)) {
      const fallback = path.join(thumbDir, "thumb_0.jpg");
      if (fs.existsSync(fallback)) {
        res.sendFile(fallback);
        return;
      }
      const project = projects.get(req.params.id);
      if (project?.filePath && fs.existsSync(project.filePath) && project.hasVideo !== false) {
        try {
          fs.mkdirSync(thumbDir, { recursive: true });
          const count = Math.max(1, project.thumbnailCount || 8);
          const t = Math.min(
            Math.max(0.1, ((idx + 0.5) / count) * Math.max(0.5, project.duration || 1)),
            Math.max(0.1, (project.duration || 1) - 0.15)
          );
          await generateClipThumbnail(project.filePath, thumbPath, t).catch(async () => {
            await generateClipThumbnail(project.filePath, thumbPath, 0).catch(() => undefined);
          });
          if (fs.existsSync(thumbPath)) {
            res.sendFile(thumbPath);
            return;
          }
        } catch {
          // fall through to existing clip thumb or 404
        }
      }
      res.status(404).send("Thumbnail not found");
      return;
    }
    res.sendFile(thumbPath);
  });

  app.get("/api/videos/:id/clip-thumb/:clipId", async (req, res) => {
    const thumbPath = path.join(WORK_DIR, req.params.id, `${req.params.clipId}.jpg`);
    if (!fs.existsSync(thumbPath)) {
      const pendingStrip = filmstripPromises.get(req.params.id);
      if (pendingStrip) {
        await pendingStrip;
      }
      const fallback = path.join(WORK_DIR, req.params.id, "thumb_0.jpg");
      if (fs.existsSync(fallback)) {
        res.sendFile(fallback);
        return;
      }
      res.status(404).send("Thumbnail not found");
      return;
    }
    res.sendFile(thumbPath);
  });

  app.get("/api/videos/:id/frame", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project || !project.filePath || !fs.existsSync(project.filePath)) {
      res.status(404).send("Video not found");
      return;
    }
    if (project.hasVideo === false) {
      res.status(400).send("Audio-only project has no video frames");
      return;
    }
    const rawTime = Number(req.query.time);
    const targetTime = Number.isFinite(rawTime)
      ? clamp(rawTime, 0, Math.max(0.05, (project.duration || 1) - 0.05))
      : 0.5;
    const frameKey = `frame_${Math.round(targetTime * 10)}.jpg`;
    const frameDir = path.join(WORK_DIR, project.id, "frames");
    const framePath = path.join(frameDir, frameKey);
    try {
      fs.mkdirSync(frameDir, { recursive: true });
      if (!fs.existsSync(framePath)) {
        await execFileAsync(
          FFMPEG_BIN,
          [
            "-y",
            "-ss",
            targetTime.toFixed(2),
            "-i",
            project.filePath,
            "-frames:v",
            "1",
            "-vf",
            "scale=960:-2",
            "-q:v",
            "3",
            framePath,
          ],
          { timeout: 12000 }
        );
      }
      if (fs.existsSync(framePath)) {
        res.setHeader("Cache-Control", "public, max-age=3600");
        res.sendFile(framePath);
        return;
      }
    } catch (err) {
      console.warn("Frame extraction failed:", err);
    }
    res.status(500).send("Could not extract video frame");
  });

  app.post("/api/videos/:id/clips/:clipId/detect-facecam", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project || !project.filePath || !fs.existsSync(project.filePath)) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    if (project.hasVideo === false) {
      res.status(400).json({ error: "Audio-only project has no facecam." });
      return;
    }

    const clip = project.clips.find((c) => c.id === req.params.clipId);
    const startTime = clamp(
      Number(req.body?.startTime ?? clip?.startTime ?? 0),
      0,
      Math.max(0, project.duration - 0.5)
    );
    const endTime = clamp(
      Number(req.body?.endTime ?? clip?.endTime ?? project.duration),
      startTime + 0.5,
      project.duration
    );
    const splitDirection = sanitizeSplitDirection(req.body?.splitDirection ?? clip?.splitDirection);
    const splitRatio = clamp(Number(req.body?.splitRatio ?? clip?.splitRatio ?? 0.38), 0.25, 0.75);
    const stageAR =
      req.body?.aspectRatio === "1:1" ? 1 : req.body?.aspectRatio === "16:9" ? 16 / 9 : 9 / 16;
    const isHoriz = splitDirection === "left-right" || splitDirection === "right-left";
    const paneAR = isHoriz ? stageAR * splitRatio : stageAR / splitRatio;

    if (getActiveAiMode() === "offline") {
      res.json({
        detected: false,
        status: "failed",
        confidence: "low",
        warning:
          "Automatic facecam detection is unavailable in Offline Mode. Draw a rectangle around the facecam manually.",
        candidates: [],
        keyframes: [],
      });
      return;
    }

    const projWorkDir = path.join(WORK_DIR, project.id);
    fs.mkdirSync(projWorkDir, { recursive: true });
    const runId = crypto.randomBytes(4).toString("hex");
    const dur = Math.max(0.5, endTime - startTime);
    const sampleTimes = [
      Number(clamp(startTime + Math.min(0.4, dur * 0.1), 0, project.duration - 0.05).toFixed(2)),
      Number(clamp(startTime + dur * 0.35, 0, project.duration - 0.05).toFixed(2)),
      Number(clamp(startTime + dur * 0.68, 0, project.duration - 0.05).toFixed(2)),
      Number(clamp(endTime - Math.min(0.4, dur * 0.1), 0, project.duration - 0.05).toFixed(2)),
    ];
    const tempFiles: string[] = [];

    try {
      const frames: Array<{ time: number; b64: string }> = [];
      for (let i = 0; i < sampleTimes.length; i += 1) {
        const ts = sampleTimes[i];
        const fPath = path.join(projWorkDir, `fc_${runId}_${i}.jpg`);
        tempFiles.push(fPath);
        await execFileAsync(
          FFMPEG_BIN,
          [
            "-y",
            "-ss",
            ts.toFixed(2),
            "-i",
            project.filePath,
            "-frames:v",
            "1",
            "-vf",
            "scale=640:-2",
            "-q:v",
            "4",
            fPath,
          ],
          { timeout: 10000 }
        ).catch(() => undefined);
        if (fs.existsSync(fPath)) {
          frames.push({ time: ts, b64: fs.readFileSync(fPath).toString("base64") });
        }
      }

      if (frames.length === 0) {
        res.json({
          detected: false,
          status: "failed",
          confidence: "low",
          warning:
            "Could not capture frames for facecam detection. Draw your facecam box manually on the frame preview.",
          candidates: [],
          keyframes: [],
        });
        return;
      }

      const ai = getAiClientOrNull();
      const contents: Array<Record<string, unknown>> = [
        {
          text: `Inspect these ${frames.length} video keyframes (${frames
            .map((f) => `${f.time.toFixed(1)}s`)
            .join(", ")}) from a ${project.width}x${project.height} video.
Your job: Detect whether there is a distinct STREAMER FACECAM / PICTURE-IN-PICTURE WEBCAM OVERLAY box (e.g., in any corner, side-by-side split, or floating webcam rectangle) separate from gameplay or background footage.

CRITICAL ACCURACY RULES:
- Do NOT assume the webcam is bottom-right. Inspect EVERY corner, edge, and split layout!
- Distinguish the real streamer webcam box from in-game characters, HUD portraits, NPCs, thumbnails, or full-screen reaction clips.
- If this video is full-screen gameplay with NO facecam overlay, or full-screen talking head with no gameplay split, OR if you are uncertain whether a region is a webcam vs an in-game character: set detected=false and explain clearly in warning! Never guess an unrelated gameplay face!
- When a facecam overlay IS present:
  * Return the primary bounding box + up to 3 candidate regions in normalized top-left coordinates (x: 0..1 from left, y: 0..1 from top, width: 0.05..0.8, height: 0.05..0.8).
  * Return keyframes[] for each input frame timestamp so if the facecam moves/resizes across the clip, temporal tracking stays locked onto the webcam.`,
        },
      ];
      for (const f of frames) {
        contents.push({ text: `Keyframe at ${f.time.toFixed(2)}s:` });
        contents.push({ inlineData: { mimeType: "image/jpeg", data: f.b64 } });
      }

      const schema = {
        type: Type.OBJECT,
        properties: {
          detected: { type: Type.BOOLEAN },
          confidence: { type: Type.STRING, enum: ["high", "medium", "low"] },
          warning: { type: Type.STRING },
          candidates: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                width: { type: Type.NUMBER },
                height: { type: Type.NUMBER },
                confidence: { type: Type.STRING, enum: ["high", "medium", "low"] },
                reason: { type: Type.STRING },
              },
              required: ["label", "x", "y", "width", "height", "confidence"],
            },
          },
          keyframes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                time: { type: Type.NUMBER },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                width: { type: Type.NUMBER },
                height: { type: Type.NUMBER },
              },
              required: ["time", "x", "y", "width", "height"],
            },
          },
        },
        required: ["detected", "confidence", "candidates", "keyframes"],
      };

      const response = await generateWithFallback(ai, {
        task: "video_analysis",
        contents,
        requirements: { requiresVision: true },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: schema,
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim()) as {
        detected?: boolean;
        confidence?: "high" | "medium" | "low";
        warning?: string;
        candidates?: Array<{
          label?: string;
          x?: number;
          y?: number;
          width?: number;
          height?: number;
          confidence?: "high" | "medium" | "low";
          reason?: string;
        }>;
        keyframes?: Array<{
          time?: number;
          x?: number;
          y?: number;
          width?: number;
          height?: number;
        }>;
      };

      const mappedCandidates: SplitFacecamCandidate[] = (parsed.candidates || [])
        .slice(0, 4)
        .map((c, idx) => {
          const box = {
            x: clamp(Number(c.x ?? 0), 0, 0.94),
            y: clamp(Number(c.y ?? 0), 0, 0.94),
            width: clamp(Number(c.width ?? 0.2), 0.05, 0.9),
            height: clamp(Number(c.height ?? 0.2), 0.05, 0.9),
          };
          const region = regionFromNormalizedBox(box, project.width || 1280, project.height || 720, paneAR);
          return {
            id: `cand_${idx + 1}`,
            label: String(c.label || `Candidate ${idx + 1}`).slice(0, 48),
            x: region.x,
            y: region.y,
            width: box.width,
            height: box.height,
            zoom: region.zoom,
            confidence: c.confidence === "high" || c.confidence === "low" ? c.confidence : "medium",
            reason: typeof c.reason === "string" ? c.reason.slice(0, 140) : undefined,
          };
        });

      const mappedKeyframes: SplitFacecamKeyframe[] = (parsed.keyframes || [])
        .filter((k) => Number.isFinite(k.time) && Number.isFinite(k.width) && Number.isFinite(k.height))
        .map((k) => {
          const box = {
            x: clamp(Number(k.x ?? 0), 0, 0.94),
            y: clamp(Number(k.y ?? 0), 0, 0.94),
            width: clamp(Number(k.width ?? 0.2), 0.05, 0.9),
            height: clamp(Number(k.height ?? 0.2), 0.05, 0.9),
          };
          const region = regionFromNormalizedBox(box, project.width || 1280, project.height || 720, paneAR);
          return {
            time: clamp(Number(k.time), startTime, endTime),
            x: region.x,
            y: region.y,
            zoom: region.zoom,
            width: box.width,
            height: box.height,
          };
        })
        .sort((a, b) => a.time - b.time);

      const primary = mappedCandidates[0];
      const confidence = parsed.confidence || primary?.confidence || "low";
      const detected = Boolean(parsed.detected && primary && confidence !== "low");

      let status: "detected" | "uncertain" | "failed" = "failed";
      let warning = typeof parsed.warning === "string" ? parsed.warning.trim() : "";

      if (detected) {
        status = confidence === "medium" && mappedCandidates.length > 1 ? "uncertain" : "detected";
      } else if (mappedCandidates.length > 0) {
        status = "uncertain";
        if (!warning) {
          warning =
            "Facecam detection confidence was low. Pick one of the candidate boxes or draw your facecam rectangle manually.";
        }
      } else {
        status = "failed";
        if (!warning) {
          warning =
            "No distinct streamer facecam overlay was found. Please draw a selection box manually on the frame preview.";
        }
      }

      res.json({
        detected,
        status,
        confidence,
        warning: warning || undefined,
        splitTopCrop: detected && primary
          ? {
              x: primary.x,
              y: primary.y,
              zoom: primary.zoom,
              width: primary.width,
              height: primary.height,
            }
          : undefined,
        candidates: mappedCandidates,
        keyframes: detected ? mappedKeyframes : [],
        modelLabel: String((response as { modelId?: string }).modelId || "Gemini Vision"),
      });
    } catch (err) {
      res.json({
        detected: false,
        status: "failed",
        confidence: "low",
        warning:
          err instanceof Error
            ? `Automatic facecam detection could not run (${err.message}). Draw a selection box manually.`
            : "Automatic facecam detection failed. Please draw your facecam rectangle manually.",
        candidates: [],
        keyframes: [],
      });
    } finally {
      for (const f of tempFiles) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {
          // ignore
        }
      }
    }
  });

  app.post("/api/videos/:id/analyze", (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    const videoMode: VideoMode = normalizeVideoMode(
      req.body?.videoMode,
      project.videoMode || "standard"
    );
    project.videoMode = videoMode;

    const rawAutoEditStyle = req.body?.autoEditStyle;
    const autoEditStyle: AiEditStyle | undefined =
      rawAutoEditStyle === "streamer-reaction" ||
      rawAutoEditStyle === "viral-podcast" ||
      rawAutoEditStyle === "gaming-highlights" ||
      rawAutoEditStyle === "phonk-skull"
        ? rawAutoEditStyle
        : project.autoEditStyle;
    project.autoEditStyle = autoEditStyle;

    const targetDuration = (
      req.body?.targetDuration === "7-17s" ||
      req.body?.targetDuration === "short" ||
      req.body?.targetDuration === "medium" ||
      req.body?.targetDuration === "long"
        ? req.body.targetDuration
        : "auto"
    ) as "auto" | "7-17s" | "short" | "medium" | "long";
    const minDuration = clamp(Number(req.body?.minDuration) || 0, 0, 300);
    const rawMaxDuration = clamp(Number(req.body?.maxDuration) || 0, 0, 600);
    const maxDuration =
      rawMaxDuration > 0 && rawMaxDuration < minDuration ? minDuration : rawMaxDuration;
    const maxClips = clamp(Number(req.body?.maxClips) || 5, 1, 10);
    const minClips = clamp(Number(req.body?.minClips) || 1, 1, maxClips);
    const aspectRatio = (req.body?.aspectRatio || "9:16") as "9:16" | "1:1" | "16:9";
    const focusTopic = String(req.body?.focusTopic || "").trim();
    const aiMode =
      typeof req.body?.aiMode === "string" ? sanitizeAiMode(req.body.aiMode) : getActiveAiMode();
    const aiModel =
      typeof req.body?.aiModel === "string" ? sanitizeAiModel(req.body.aiModel) : activeAiModel;
    const autoApplyAiEdits = req.body?.autoApplyAiEdits !== false;
    const autoSfx = req.body?.autoSfx !== false;

    const skullFraming: SkullFramingMode | undefined =
      req.body?.skullFraming === "auto" ||
      req.body?.skullFraming === "split" ||
      req.body?.skullFraming === "fill"
        ? req.body.skullFraming
        : project.analysisSettings?.skullFraming;
    const skullVariant: SkullVariant | undefined =
      req.body?.skullVariant === "classic-phonk" ||
      req.body?.skullVariant === "gta-police" ||
      req.body?.skullVariant === "crimson-rage" ||
      req.body?.skullVariant === "manga-contrast"
        ? req.body.skullVariant
        : project.analysisSettings?.skullVariant;
    const censorProfanity: boolean | undefined =
      typeof req.body?.censorProfanity === "boolean"
        ? req.body.censorProfanity
        : project.analysisSettings?.censorProfanity;

    const presetId =
      typeof req.body?.presetId === "string" ? req.body.presetId.slice(0, 80) : undefined;
    const presetName =
      typeof req.body?.presetName === "string" ? req.body.presetName.slice(0, 80) : undefined;
    const presetConfig =
      req.body?.presetConfig && typeof req.body.presetConfig === "object" && !Array.isArray(req.body.presetConfig)
        ? (req.body.presetConfig as Partial<ClipPresetSettings>)
        : undefined;

    const settings = {
      videoMode,
      autoEditStyle,
      skullFraming,
      skullVariant,
      censorProfanity,
      targetDuration,
      minDuration,
      maxDuration,
      minClips,
      maxClips,
      aspectRatio,
      focusTopic,
      aiMode,
      aiModel,
      autoApplyAiEdits,
      autoSfx,
      presetId,
      presetName,
      presetConfig,
    };
    const reqUsageCtx = getActiveUsageContext();
    if (aiMode !== "offline") {
      try {
        enforceAiCreditAndSpendGuard("video_analysis", 1200, reqUsageCtx);
      } catch (guardErr) {
        res.status(aiErrorStatus(guardErr)).json({
          error: formatGeminiError(guardErr, "Daily or monthly AI credit limit reached."),
        });
        return;
      }
    }

    const job: AnalysisJob = {
      status: "running",
      stage:
        aiMode === "offline"
          ? "Preparing Offline AI local clip segmentation..."
          : "Hybrid AI: selecting best eligible models...",
    };
    analysisJobs.set(project.id, job);

    res.status(202).json({ status: job.status, stage: job.stage });

    runWithUsageContext(reqUsageCtx, () =>
      analyzeWithGemini(project, settings, (stage) => {
        const current = analysisJobs.get(project.id);
        if (current && current.status === "running") {
          current.stage = stage;
        }
      })
        .then((result) => {
          project.summary = result.summary;
          project.clips = result.clips;
          project.transcript = result.transcript;
          project.analyzedAt = new Date().toISOString();
          project.analysisSettings = settings;
          saveProjects();
          analysisJobs.set(project.id, {
            status: "done",
            stage: "Analysis complete",
            aiHuntReportId: result.aiHuntReportId,
            aiHuntReport: result.aiHuntReport,
          });
        })
        .catch((err) => {
          console.error("Analysis error:", err instanceof AiAllModelsFailedError ? err.message : err);
          const message = formatGeminiError(err, "AI video analysis failed.");
          const attempts = err instanceof AiAllModelsFailedError ? err.attempts : undefined;
          const httpStatus = aiErrorStatus(err);
          analysisJobs.set(project.id, {
            status: "error",
            stage: "Failed",
            error: message,
            attempts,
            httpStatus,
          });
        })
    );
  });

  app.get("/api/videos/:id/analyze/status", (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    const job = analysisJobs.get(project.id);
    if (!job) {
      res.json({
        status: project.analyzedAt ? "done" : "idle",
        stage: project.analyzedAt ? "Analysis complete" : "",
        project: project.analyzedAt ? toPublicProject(project) : undefined,
      });
      return;
    }
    res.json({
      status: job.status,
      stage: job.stage,
      error: job.error,
      attempts: job.attempts,
      httpStatus: job.httpStatus,
      aiHuntReportId: job.aiHuntReportId,
      aiHuntReport: job.aiHuntReport,
      project: job.status === "done" ? toPublicProject(project) : undefined,
    });
  });

  function getHookDetectorDeps(): HookDetectorDeps {
    return {
      FFMPEG_BIN,
      WORK_DIR,
      execFileAsync,
      clamp,
      generateClipThumbnail,
      analyzeWavSpeechEnvelope,
      detectSpeechIntervals,
      getActiveAiMode,
      getAiClientOrNull,
      runTaskWithFallback,
      isRetryableError: isRetryableGeminiError,
    };
  }

  app.post("/api/videos/:id/detect-hooks", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project || !fs.existsSync(project.filePath)) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    const scanMode = req.body?.scanMode === "discover" ? "discover" : "clips";
    const aiMode =
      typeof req.body?.aiMode === "string" ? sanitizeAiMode(req.body.aiMode) : getActiveAiMode();
    const reqUsageCtx = getActiveUsageContext();

    if (aiMode !== "offline") {
      try {
        enforceAiCreditAndSpendGuard("video_analysis", 600, reqUsageCtx);
      } catch (guardErr) {
        res.status(aiErrorStatus(guardErr)).json({
          error: formatGeminiError(guardErr, "Daily or monthly AI credit limit reached."),
        });
        return;
      }
    }

    try {
      const outcome = await runWithUsageContext(reqUsageCtx, () =>
        aiModeContext.run(aiMode, () =>
          scanMode === "discover"
            ? discoverStrongestHookClipsInVideo(getHookDetectorDeps(), project)
            : scanExistingClipsForHooks(getHookDetectorDeps(), project)
        )
      );

      project.clips = outcome.clips;
      saveProjects();

      res.json({
        project: toPublicProject(project),
        scanMode,
        scannedCount: outcome.scannedCount,
        addedCount: "addedCount" in outcome ? outcome.addedCount : 0,
        priorityCount: outcome.priorityCount,
        priorityThreshold: HOOK_PRIORITY_THRESHOLD,
        strongestClipId: outcome.strongestClipId,
      });
    } catch (err) {
      console.error("2-second hook detection error:", err);
      res.status(aiErrorStatus(err)).json({
        error: formatGeminiError(err, "Failed to run AI 2-Second Hook Detector."),
      });
    }
  });

  app.post("/api/videos/:id/clips/:clipId/detect-hook", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project || !fs.existsSync(project.filePath)) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    const existing = project.clips.find((c) => c.id === req.params.clipId);
    const payloadClip = (req.body?.clip && typeof req.body.clip === "object"
      ? req.body.clip
      : {}) as Partial<ClipCandidate>;

    if (!existing && !payloadClip.id) {
      res.status(404).json({ error: "Clip not found." });
      return;
    }

    const targetClip: ClipCandidate = {
      ...(existing || ({} as ClipCandidate)),
      ...payloadClip,
      id: existing?.id || req.params.clipId,
      title: String(payloadClip.title || existing?.title || "Clip"),
      hook: String(payloadClip.hook || existing?.hook || ""),
      startTime: clamp(
        Number(payloadClip.startTime ?? existing?.startTime ?? 0),
        0,
        Math.max(0, project.duration - 0.5)
      ),
      endTime: clamp(
        Number(payloadClip.endTime ?? existing?.endTime ?? project.duration),
        0.5,
        project.duration
      ),
      captions: Array.isArray(payloadClip.captions)
        ? payloadClip.captions
        : existing?.captions || [],
      scoreBreakdown: existing?.scoreBreakdown ||
        payloadClip.scoreBreakdown || { hook: 75, flow: 75, value: 75, trend: 75 },
      viralityScore: existing?.viralityScore ?? payloadClip.viralityScore ?? 78,
      category: existing?.category || payloadClip.category || "Highlight",
      reason: existing?.reason || payloadClip.reason || "",
      focusX: existing?.focusX ?? payloadClip.focusX ?? 0.5,
      aspectRatio: (payloadClip.aspectRatio || existing?.aspectRatio || "9:16") as ClipCandidate["aspectRatio"],
      cropMode: (payloadClip.cropMode || existing?.cropMode || "fill") as ClipCandidate["cropMode"],
      captionStyle: (payloadClip.captionStyle || existing?.captionStyle || "hormozi") as ClipCandidate["captionStyle"],
      captionPosition: (payloadClip.captionPosition || existing?.captionPosition || "bottom") as ClipCandidate["captionPosition"],
      captionSize: (payloadClip.captionSize || existing?.captionSize || "md") as ClipCandidate["captionSize"],
    };

    const aiMode =
      typeof req.body?.aiMode === "string" ? sanitizeAiMode(req.body.aiMode) : getActiveAiMode();
    const reqUsageCtx = getActiveUsageContext();

    if (aiMode !== "offline") {
      try {
        enforceAiCreditAndSpendGuard("video_analysis", 250, reqUsageCtx);
      } catch (guardErr) {
        res.status(aiErrorStatus(guardErr)).json({
          error: formatGeminiError(guardErr, "Daily or monthly AI credit limit reached."),
        });
        return;
      }
    }

    try {
      const analysis = await runWithUsageContext(reqUsageCtx, () =>
        aiModeContext.run(aiMode, () =>
          analyzeClipOpeningHook(getHookDetectorDeps(), project, targetClip)
        )
      );
      const patch = applyHookAnalysisToClip(targetClip, analysis);

      if (existing) {
        Object.assign(existing, patch);
        saveProjects();
      }

      const updatedClip: ClipCandidate = { ...targetClip, ...patch };
      res.json({
        clip: updatedClip,
        patch,
        hookAnalysis: analysis,
      });
    } catch (err) {
      console.error("Single-clip 2-second hook detection error:", err);
      res.status(aiErrorStatus(err)).json({
        error: formatGeminiError(err, "Failed to analyze this clip's 2-second hook."),
      });
    }
  });

  app.post("/api/videos/:id/clips/:clipId/captions", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    try {
      const startTime = clamp(Number(req.body?.startTime) || 0, 0, project.duration);
      const endTime = clamp(Number(req.body?.endTime) || project.duration, startTime + 1, project.duration);
      const existing = project.clips.find((c) => c.id === req.params.clipId);
      const rawLang = String(req.body?.language || existing?.subtitleLanguage || "auto");
      const language: SubtitleLanguage = (["auto", "en", "hinglish", "hi", "es", "fr", "de"].includes(rawLang)
        ? rawLang
        : "auto") as SubtitleLanguage;
      const contextHint =
        language === "auto" || language === "hinglish"
          ? [
              String(req.body?.title || existing?.title || "").trim(),
              String(req.body?.contextHint || project.analysisSettings?.focusTopic || "").trim(),
            ]
              .filter(Boolean)
              .join(" · ")
          : String(req.body?.contextHint || project.analysisSettings?.focusTopic || "").trim();

      const captions = await generateClipCaptionsWithGemini(
        project,
        startTime,
        endTime,
        contextHint,
        language
      );

      if (existing) {
        existing.startTime = startTime;
        existing.endTime = endTime;
        existing.subtitleLanguage = language;
        existing.captions = captions;
        if (existing.captionStyle === "none") {
          existing.captionStyle = "hormozi";
        }
        saveProjects();
      }

      res.json({ captions, language });
    } catch (err) {
      console.error("Caption sync error:", err);
      const message = formatGeminiError(err, "Failed to sync AI captions.");
      res.status(aiErrorStatus(err)).json({ error: message });
    }
  });

  app.post("/api/videos/:id/auto-subtitles", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    try {
      const rawLang = String(req.body?.language || "auto");
      const language: SubtitleLanguage = (["auto", "en", "hinglish", "hi", "es", "fr", "de"].includes(rawLang)
        ? rawLang
        : "auto") as SubtitleLanguage;
      const forceAll = Boolean(req.body?.forceAll);

      const targets = project.clips.filter(
        (c) => forceAll || c.captions.length === 0 || !c.captions.some((b) => b.words && b.words.length > 0)
      );

      let updatedCount = 0;
      for (const clip of targets) {
        const hint = [clip.title, project.analysisSettings?.focusTopic || ""].filter(Boolean).join(" · ");
        const aligned = await generateClipCaptionsWithGemini(
          project,
          clip.startTime,
          clip.endTime,
          hint,
          language
        );
        if (aligned.length > 0) {
          clip.captions = aligned;
          clip.subtitleLanguage = language;
          if (clip.captionStyle === "none") {
            clip.captionStyle = clip.cropMode === "split" ? "reaction-pop" : "hormozi";
          }
          updatedCount++;
        }
      }

      saveProjects();
      res.json({ project: toPublicProject(project), updatedCount });
    } catch (err) {
      console.error("Batch auto-subtitles error:", err);
      const message = formatGeminiError(err, "Failed to generate AI auto-subtitles.");
      res.status(aiErrorStatus(err)).json({ error: message });
    }
  });

  app.post("/api/videos/:id/clips/:clipId/onscreen-text", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    try {
      const startTime = clamp(Number(req.body?.startTime) || 0, 0, project.duration);
      const endTime = clamp(
        Number(req.body?.endTime) || project.duration,
        startTime + 1,
        project.duration
      );
      const rawMode = String(req.body?.mode || "hook");
      const mode: "hook" | "callouts" | "full" | "relatable" =
        rawMode === "callouts" || rawMode === "full" || rawMode === "relatable"
          ? rawMode
          : "hook";
      const customPrompt = String(req.body?.customPrompt || "").trim();
      const title = String(req.body?.title || "").trim();
      const hook = String(req.body?.hook || "").trim();
      const reason = String(req.body?.reason || "").trim();
      const category = String(req.body?.category || "").trim();
      const rawLang = String(req.body?.language || "auto").trim();
      const language: SubtitleLanguage = (
        ["auto", "en", "hinglish", "hi", "es", "fr", "de"].includes(rawLang) ? rawLang : "auto"
      ) as SubtitleLanguage;
      const captions = Array.isArray(req.body?.captions) ? (req.body.captions as CaptionBeat[]) : [];

      const onScreenTexts = await generateOnScreenTextForClip(project, {
        clipId: req.params.clipId,
        startTime,
        endTime,
        mode,
        customPrompt,
        title,
        hook,
        reason,
        category,
        language,
        captions,
        continuous: false,
      });

      const existing = project.clips.find((c) => c.id === req.params.clipId);
      if (existing) {
        existing.onScreenTextEnabled = true;
        existing.onScreenTexts = onScreenTexts;
        if (!existing.onScreenTextStyle) existing.onScreenTextStyle = "white-box";
        if (!existing.onScreenTextPosition) {
          existing.onScreenTextPosition = mode === "relatable" ? "upper-middle" : "top";
        }
        saveProjects();
      }

      res.json({ onScreenTexts });
    } catch (err) {
      console.error("On-screen text generation error:", err);
      res.status(aiErrorStatus(err)).json({
        error: formatGeminiError(err, "Failed to generate AI on-screen text."),
      });
    }
  });

  app.post("/api/videos/:id/clips/:clipId/auto-sfx", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project || !fs.existsSync(project.filePath)) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    const startTime = clamp(Number(req.body?.startTime) || 0, 0, Math.max(0, project.duration - 1));
    const endTime = clamp(Number(req.body?.endTime) || project.duration, startTime + 1, project.duration);
    const title = String(req.body?.title || "Clip");
    const hook = String(req.body?.hook || "");
    const endingEffect = String(req.body?.endingEffect || "none");
    const beatPulse = Boolean(req.body?.beatPulse);
    const impactShake = Boolean(req.body?.impactShake);
    const rawIntensity = String(req.body?.intensity || "balanced");
    const intensity: SfxIntensity =
      rawIntensity === "subtle" || rawIntensity === "hype" ? rawIntensity : "balanced";
    const captions = Array.isArray(req.body?.captions) ? (req.body.captions as CaptionBeat[]) : [];

    try {
      const sfxCues = await generateAutoSfxForClip(project, {
        startTime,
        endTime,
        title,
        hook,
        endingEffect,
        beatPulse,
        impactShake,
        intensity,
        videoMode: project.videoMode || "standard",
        captions,
      });

      const existing = project.clips.find((c) => c.id === req.params.clipId);
      if (existing) {
        existing.sfxEnabled = true;
        existing.sfxCues = sfxCues;
        saveProjects();
      }

      res.json({ sfxCues, sfxEnabled: true });
    } catch (err) {
      console.error("Auto-SFX generation error:", err);
      res.status(aiErrorStatus(err)).json({
        error: formatGeminiError(err, "Failed to generate AI Auto SFX."),
      });
    }
  });

  app.patch("/api/videos/:id/mode", (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    const videoMode: VideoMode = normalizeVideoMode(
      req.body?.videoMode,
      project.videoMode || "standard"
    );
    project.videoMode = videoMode;
    if (project.analysisSettings) {
      project.analysisSettings.videoMode = videoMode;
    }
    saveProjects();
    res.json({ project: toPublicProject(project) });
  });

  // Create a fresh Studio project referencing an already-uploaded source file (0 bytes re-uploaded)
  app.post("/api/videos/:id/reuse", async (req, res) => {
    const source = projects.get(req.params.id);
    if (!source || !source.filePath || !fs.existsSync(source.filePath)) {
      res.status(404).json({ error: "Uploaded video file not found on server." });
      return;
    }

    const { user } = resolveRequestAuth(req);
    const id = `vid_${crypto.randomBytes(5).toString("hex")}`;
    const videoMode: VideoMode = normalizeVideoMode(
      req.body?.videoMode,
      source.videoMode || "standard"
    );
    const rawAutoEditStyle = req.body?.autoEditStyle;
    const autoEditStyle: AiEditStyle | undefined =
      rawAutoEditStyle === "streamer-reaction" ||
      rawAutoEditStyle === "viral-podcast" ||
      rawAutoEditStyle === "gaming-highlights" ||
      rawAutoEditStyle === "phonk-skull"
        ? rawAutoEditStyle
        : undefined;

    const srcWorkDir = path.join(WORK_DIR, source.id);
    const dstWorkDir = path.join(WORK_DIR, id);
    try {
      fs.mkdirSync(dstWorkDir, { recursive: true });
      if (fs.existsSync(srcWorkDir)) {
        for (const entry of fs.readdirSync(srcWorkDir)) {
          if (
            /^thumb_\d+\.jpg$/i.test(entry) ||
            entry === "preview_h264.mp4" ||
            entry === "preview_proxy.mp4"
          ) {
            const fromPath = path.join(srcWorkDir, entry);
            const toPath = path.join(dstWorkDir, entry);
            if (!fs.existsSync(toPath)) {
              try {
                fs.linkSync(fromPath, toPath);
              } catch {
                fs.copyFileSync(fromPath, toPath);
              }
            }
          }
        }
      }
    } catch {
      // Fallback gracefully if work dir copy fails
    }

    const contentSignature =
      source.contentSignature || (await computeServerFileSignature(source.filePath));
    if (contentSignature && !source.contentSignature) {
      source.contentSignature = contentSignature;
    }

    const cloned: ProjectInternal = {
      id,
      userId: user?.id ?? source.userId,
      videoMode,
      autoEditStyle,
      originalName: source.originalName,
      filePath: source.filePath,
      mimeType: source.mimeType,
      sizeBytes: source.sizeBytes,
      contentSignature: contentSignature || undefined,
      sharedSourceProjectId: source.sharedSourceProjectId || source.id,
      duration: source.duration,
      width: source.width,
      height: source.height,
      fps: source.fps,
      hasVideo: source.hasVideo,
      hasAudio: source.hasAudio,
      createdAt: new Date().toISOString(),
      sourceUrl: `/api/videos/${id}/source`,
      thumbnailCount: source.thumbnailCount,
      summary: source.summary,
      clips: [],
      transcript: Array.isArray(source.transcript)
        ? source.transcript.map((t) => ({ ...t }))
        : [],
    };

    projects.set(id, cloned);
    saveProjects();
    if (cloned.hasVideo !== false) {
      const thumb0 = path.join(dstWorkDir, "thumb_0.jpg");
      if (!fs.existsSync(thumb0) && !filmstripPromises.has(id)) {
        const bgStrip = generateFilmstrip(
          cloned.filePath,
          dstWorkDir,
          cloned.duration,
          cloned.thumbnailCount || 8
        )
          .catch(() => undefined)
          .finally(() => {
            filmstripPromises.delete(id);
          });
        filmstripPromises.set(id, bgStrip);
      }
    }
    res.json({ project: toPublicProject(cloned) });
  });

  app.post("/api/videos/:id/clips/:clipId/regenerate-all-ai", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project || !fs.existsSync(project.filePath)) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    const existing = project.clips.find((c) => c.id === req.params.clipId);
    const startTime = clamp(
      Number(req.body?.startTime ?? existing?.startTime ?? 0),
      0,
      Math.max(0, project.duration - 1)
    );
    const endTime = clamp(
      Number(req.body?.endTime ?? existing?.endTime ?? project.duration),
      startTime + 1,
      project.duration
    );
    const title = String(req.body?.title ?? existing?.title ?? "Clip").trim();
    const hook = String(req.body?.hook ?? existing?.hook ?? "").trim();
    const rawLang = String(req.body?.language || existing?.subtitleLanguage || "auto");
    const language: SubtitleLanguage = (["auto", "en", "hinglish", "hi", "es", "fr", "de"].includes(rawLang)
      ? rawLang
      : "auto") as SubtitleLanguage;
    const rawIntensity = String(req.body?.intensity || "balanced");
    const intensity: SfxIntensity =
      rawIntensity === "subtle" || rawIntensity === "hype" ? rawIntensity : "balanced";
    const endingEffect = String(req.body?.endingEffect ?? existing?.endingEffect ?? "none");
    const beatPulse = Boolean(req.body?.beatPulse ?? existing?.beatPulse ?? true);
    const impactShake = Boolean(req.body?.impactShake ?? existing?.impactShake ?? false);

    try {
      const hint = [title, project.analysisSettings?.focusTopic || ""].filter(Boolean).join(" · ");
      const captions = project.hasAudio
        ? await generateClipCaptionsWithGemini(project, startTime, endTime, hint, language)
        : existing?.captions || [];

      const onScreenTexts = await generateOnScreenTextForClip(project, {
        clipId: existing?.id,
        startTime,
        endTime,
        mode: "hook",
        customPrompt: "",
        title,
        hook,
        language,
        captions,
      });
      const sfxCues = await generateAutoSfxForClip(project, {
        startTime,
        endTime,
        title,
        hook,
        endingEffect,
        beatPulse,
        impactShake,
        intensity,
        videoMode: project.videoMode || "standard",
        captions,
      });

      const resolvedCaptionStyle =
        !existing || existing.captionStyle === "none"
          ? existing?.cropMode === "split"
            ? "reaction-pop"
            : "hormozi"
          : existing.captionStyle;

      if (existing) {
        existing.startTime = Number(startTime.toFixed(2));
        existing.endTime = Number(endTime.toFixed(2));
        existing.subtitleLanguage = language;
        existing.captions = captions;
        existing.captionStyle = resolvedCaptionStyle;
        existing.onScreenTextEnabled = true;
        existing.onScreenTextStyle = existing.onScreenTextStyle || "white-box";
        existing.onScreenTextAnimation = existing.onScreenTextAnimation || "none";
        existing.onScreenTextPosition = existing.onScreenTextPosition || "top";
        existing.onScreenTexts = onScreenTexts;
        existing.sfxEnabled = true;
        existing.sfxCues = sfxCues;
        saveProjects();
      }

      res.json({
        captions,
        subtitleLanguage: language,
        captionStyle: resolvedCaptionStyle,
        onScreenTextEnabled: true,
        onScreenTexts,
        sfxEnabled: true,
        sfxCues,
      });
    } catch (err) {
      console.error("Regenerate all AI error:", err);
      res.status(aiErrorStatus(err)).json({
        error: formatGeminiError(err, "Failed to regenerate all AI edits."),
      });
    }
  });

  app.post("/api/videos/:id/clips/:clipId/ai-trim", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    const projWorkDir = path.join(WORK_DIR, project.id);
    fs.mkdirSync(projWorkDir, { recursive: true });
    let tempAudioPath: string | null = null;

    try {
      const currentStart = clamp(Number(req.body?.startTime) || 0, 0, project.duration);
      const currentEnd = clamp(
        Number(req.body?.endTime) || project.duration,
        Math.min(project.duration, currentStart + 2),
        project.duration
      );
      const winStart = Math.max(0, currentStart - 2.5);
      const winEnd = Math.min(project.duration, currentEnd + 2.5);
      const winDur = Math.max(2, winEnd - winStart);

      let speechIntervalsText = "";
      if (project.hasAudio) {
        tempAudioPath = path.join(projWorkDir, `trim_audio_${Date.now()}.wav`);
        const fastSeek = Math.max(0, winStart - 2);
        const fineSeek = winStart - fastSeek;
        await execFileAsync(FFMPEG_BIN, [
          "-y",
          "-ss",
          fastSeek.toFixed(3),
          "-i",
          project.filePath,
          "-ss",
          fineSeek.toFixed(3),
          "-t",
          winDur.toFixed(3),
          "-vn",
          "-ac",
          "1",
          "-ar",
          "16000",
          "-c:a",
          "pcm_s16le",
          tempAudioPath,
        ]);
        const intervals = await detectSpeechIntervals(tempAudioPath, winDur);
        speechIntervalsText = intervals
          .map((iv) => `[${(winStart + iv.start).toFixed(2)}s - ${(winStart + iv.end).toFixed(2)}s]`)
          .join(", ");
      }

      const captions = Array.isArray(req.body?.captions) ? (req.body.captions as CaptionBeat[]) : [];
      const nearbyTranscript = project.transcript
        .filter((t) => t.end >= winStart && t.start <= winEnd)
        .map((t) => `[${t.start.toFixed(2)}s-${t.end.toFixed(2)}s] ${t.text}`)
        .join(" | ");
      const captionLines = captions
        .map((c) => `[${c.start.toFixed(2)}s-${c.end.toFixed(2)}s] ${c.text}`)
        .join(" | ");

      const runLocalTrim = async (reasonMsg: string) => {
        let nextStart = currentStart;
        let nextEnd = currentEnd;
        if (project.hasAudio) {
          const wavWinStart = Math.max(0, currentStart - 1.5);
          const wavWinEnd = Math.min(project.duration, currentEnd + 1.5);
          const wavWinDur = Math.max(2, wavWinEnd - wavWinStart);
          const offPath = path.join(projWorkDir, `trim_loc_${Date.now()}.wav`);
          const fastSeek = Math.max(0, wavWinStart - 2);
          const fineSeek = wavWinStart - fastSeek;
          await execFileAsync(FFMPEG_BIN, [
            "-y",
            "-ss",
            fastSeek.toFixed(3),
            "-i",
            project.filePath,
            "-ss",
            fineSeek.toFixed(3),
            "-t",
            wavWinDur.toFixed(3),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "pcm_s16le",
            offPath,
          ]).catch(() => undefined);
          if (fs.existsSync(offPath)) {
            const intervals = await detectSpeechIntervals(offPath, wavWinDur);
            if (intervals.length > 0) {
              const firstSpeech = wavWinStart + intervals[0].start;
              const lastSpeech = wavWinStart + intervals[intervals.length - 1].end;
              const minLen = Math.min(4, project.duration);
              nextStart = Number(clamp(firstSpeech - 0.15, wavWinStart, Math.max(wavWinStart, wavWinEnd - minLen)).toFixed(2));
              nextEnd = Number(clamp(lastSpeech + 0.25, Math.min(wavWinEnd, nextStart + minLen), wavWinEnd).toFixed(2));
            }
            try {
              fs.unlinkSync(offPath);
            } catch {
              // ignore
            }
          }
        }
        const existing = project.clips.find((c) => c.id === req.params.clipId);
        if (existing) {
          existing.startTime = nextStart;
          existing.endTime = nextEnd;
          saveProjects();
        }
        res.json({
          startTime: nextStart,
          endTime: nextEnd,
          reason: reasonMsg,
        });
      };

      if (getActiveAiMode() === "offline") {
        await runLocalTrim("Offline acoustic trim tightened leading/trailing silence without AI models.");
        return;
      }

      const ai = getAiClientOrNull();
      const prompt = `You are a viral short-form video pacing editor.
Current clip window: ${currentStart.toFixed(2)}s to ${currentEnd.toFixed(2)}s (total video duration: ${project.duration.toFixed(2)}s).
Allowed trim search window: ${winStart.toFixed(2)}s to ${winEnd.toFixed(2)}s.
Detected active speech bursts (absolute timestamps): ${speechIntervalsText || "No audio speech intervals detected"}.
Clip Captions: ${captionLines || "None"}
Surrounding Transcript: ${nearbyTranscript || "None"}

Task:
Tighten the startTime and endTime so the clip opens immediately on the strongest spoken phrase (trimming leading silence, breath, or filler) and ends cleanly right after a complete thought/punchline (trimming trailing dead air).
Rules:
- Keep startTime >= ${winStart.toFixed(2)} and endTime <= ${winEnd.toFixed(2)}.
- Keep duration (endTime - startTime) at least 4.0 seconds (or full video duration if shorter).
- Provide a short 1-sentence reason explaining what was tightened.`;

      const schema = {
        type: Type.OBJECT,
        properties: {
          startTime: { type: Type.NUMBER },
          endTime: { type: Type.NUMBER },
          reason: { type: Type.STRING },
        },
        required: ["startTime", "endTime", "reason"],
      };

      let parsed: {
        startTime?: number;
        endTime?: number;
        reason?: string;
      };
      try {
        const response = await generateWithFallback(ai, {
          task: "editing_decisions",
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        });
        parsed = JSON.parse((response.text ?? "{}").trim()) as typeof parsed;
      } catch (trimErr) {
        if (isHybridLikeMode(getActiveAiMode())) {
          await runLocalTrim("Smart Hybrid: AI providers busy — applied local acoustic silence trim.");
          return;
        }
        throw trimErr;
      }
      const minLen = Math.min(4, project.duration);
      const nextStart = Number(
        clamp(Number(parsed.startTime) ?? currentStart, winStart, Math.max(winStart, winEnd - minLen)).toFixed(2)
      );
      const nextEnd = Number(
        clamp(Number(parsed.endTime) ?? currentEnd, Math.min(winEnd, nextStart + minLen), winEnd).toFixed(2)
      );
      const reason = String(parsed.reason || "Tightened silence around clip boundaries.").trim();

      const existing = project.clips.find((c) => c.id === req.params.clipId);
      if (existing) {
        existing.startTime = nextStart;
        existing.endTime = nextEnd;
        saveProjects();
      }

      res.json({ startTime: nextStart, endTime: nextEnd, reason });
    } catch (err) {
      console.error("AI smart trim error:", err);
      res.status(aiErrorStatus(err)).json({ error: formatGeminiError(err, "Failed to smart-trim clip.") });
    } finally {
      if (tempAudioPath && fs.existsSync(tempAudioPath)) {
        try {
          fs.unlinkSync(tempAudioPath);
        } catch {
          // ignore
        }
      }
    }
  });

  app.post("/api/videos/:id/clips/:clipId/ai-rewrite", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    try {
      const title = String(req.body?.title || "").trim();
      const hook = String(req.body?.hook || "").trim();
      const rawTone = String(req.body?.tone || "viral").trim();
      const tone: AiRewriteTone = (
        ["viral", "curiosity", "bold", "educational", "relatable"].includes(rawTone) ? rawTone : "viral"
      ) as AiRewriteTone;
      const rawPlatform = String(req.body?.platform || "all").trim();
      const platform: AiRewritePlatform = (
        ["all", "shorts", "reels", "tiktok"].includes(rawPlatform) ? rawPlatform : "all"
      ) as AiRewritePlatform;
      const rawLang = String(req.body?.language || "auto").trim();
      const language: SubtitleLanguage = (
        ["auto", "en", "hinglish", "hi", "es", "fr", "de"].includes(rawLang) ? rawLang : "auto"
      ) as SubtitleLanguage;
      const includeHashtags = req.body?.includeHashtags !== false;
      const customFocus = String(req.body?.customFocus || "").trim();
      const captions = Array.isArray(req.body?.captions) ? (req.body.captions as CaptionBeat[]) : [];
      const speech = captions.map((c) => c.text).join(" ").trim();

      const toneGuide =
        tone === "relatable"
          ? "Relatable POV hook energy that sounds like a real human reaction ('POV: when...', 'nobody talks about how real...', 'literally me trying to...') — zero clickbait, genuinely funny/emotional/everyday relatable"
          : tone === "curiosity"
          ? "Curiosity-gap framing that makes viewers stay to hear the answer"
          : tone === "bold"
          ? "Bold, pattern-interrupt contrarian framing with strong tension"
          : tone === "educational"
          ? "Clear actionable takeaway framing ('How to...', '3 mistakes...')"
          : "High-retention viral Shorts/Reels hook energy";

      const platformGuide =
        platform === "shorts"
          ? "YouTube Shorts (searchable keyword-rich title + crisp engagement question caption)"
          : platform === "reels"
          ? "Instagram Reels (aesthetic hook, save/share trigger, relatable caption)"
          : platform === "tiktok"
          ? "TikTok (punchy native tone, comment-bait question, fast hook)"
          : "YouTube Shorts, Instagram Reels, and TikTok";

      const languageRule = getContentLanguageInstruction(language);

      if (getActiveAiMode() === "offline") {
        res.json({
          options: buildLocalTitleAndCaptionOptions({
            title,
            hook,
            speech,
            tone,
            platform,
            language,
            includeHashtags,
            customFocus,
            anglePrefix: "Offline Template",
          }),
        });
        return;
      }

      const ai = getAiClientOrNull();
      const prompt = `You are a thoughtful short-form video editor and copywriter specializing in ${platformGuide}.
Current Title: "${title}"
Current Hook: "${hook}"
Spoken Clip Content: "${speech || title}"
${customFocus ? `User Focus / Angle Request: "${customFocus}"` : ""}
Requested Tone: ${toneGuide}
Output Language Rule: ${languageRule}
Include Hashtags: ${includeHashtags ? "Yes (3-5 relevant topic hashtags in hashtags array, mixing local-language tags when appropriate)" : "No (return empty hashtags array)"}

Rules for quality:
- Write natural, human-sounding copy grounded specifically in what happens in this clip.
- Do NOT use spammy clickbait ("You won't believe...", "Watch till the end!", "This will blow your mind", "Shocking truth").
- Keep title, description, and socialCaption DISTINCT from each other — do not duplicate the same sentence across fields.

Generate 3 distinct variations. For each option provide:
- title: Clear, engaging clip title (5 to 11 words)
- description: Natural context description (2 concise sentences summarizing what happens in the clip and why it matters for ${platformGuide})
- socialCaption: Short ready-to-post social caption (1 to 2 conversational sentences tailored for ${platformGuide}, distinct from description)
- hashtags: ${includeHashtags ? "Array of 3 to 5 relevant hashtags starting with #" : "Empty array []"}
- hook: Opening spoken/visual hook summary (1 crisp sentence)
- angle: Short 2-3 word style label (e.g., "Relatable POV", "Clear Takeaway", "Story Moment", "Direct Perspective")
- onScreenBanner: Crisp, natural on-screen headline (6 to 11 words tailored to this clip's exact moment; never output generic 2-4 word filler like "WATCH THIS" or "HOT TAKE")`;

      const schema = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            socialCaption: { type: Type.STRING },
            hashtags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            hook: { type: Type.STRING },
            angle: { type: Type.STRING },
            onScreenBanner: { type: Type.STRING },
          },
          required: ["title", "description", "socialCaption", "hashtags", "hook", "angle", "onScreenBanner"],
        },
      };

      let options: Array<{
        title: string;
        description: string;
        socialCaption: string;
        caption: string;
        hashtags: string[];
        hook: string;
        angle: string;
        onScreenBanner: string;
      }> = [];
      try {
        const response = await generateWithFallback(ai, {
          task: "text_generation",
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        });
        const parsedOptions = JSON.parse((response.text ?? "[]").trim());
        if (!Array.isArray(parsedOptions) || parsedOptions.length === 0) {
          throw new Error("AI rewrite returned empty options.");
        }
        options = parsedOptions.map((opt) => {
          const resolvedTitle = cleanNaturalCopy(String(opt?.title || title || "Key Highlight"));
          const resolvedHook = cleanNaturalCopy(String(opt?.hook || hook || ""));
          const resolvedDescription = cleanNaturalCopy(
            String(opt?.description || opt?.caption || resolvedHook || resolvedTitle)
          );
          const resolvedSocialCaption = cleanNaturalCopy(
            String(opt?.socialCaption || opt?.caption || resolvedHook || resolvedDescription)
          );
          return {
            title: resolvedTitle,
            description: resolvedDescription,
            socialCaption: resolvedSocialCaption,
            caption: resolvedSocialCaption,
            hashtags: includeHashtags ? normalizeHashtags(opt?.hashtags, 6) : [],
            hook: resolvedHook,
            angle: String(opt?.angle || (tone === "relatable" ? "Relatable Hook" : "Direct Hook")).trim(),
            onScreenBanner: pickFullOnScreenText(
              typeof opt?.onScreenBanner === "string" ? opt.onScreenBanner : "",
              resolvedTitle,
              resolvedHook
            ),
          };
        });
      } catch (rwErr) {
        if (isHybridLikeMode(getActiveAiMode())) {
          res.json({
            options: buildLocalTitleAndCaptionOptions({
              title,
              hook,
              speech,
              tone,
              platform,
              language,
              includeHashtags,
              customFocus,
              anglePrefix: "Smart Hybrid",
            }),
          });
          return;
        }
        throw rwErr;
      }
      res.json({ options: options.slice(0, 3) });
    } catch (err) {
      console.error("AI rewrite error:", err);
      res.status(aiErrorStatus(err)).json({ error: formatGeminiError(err, "Failed to generate AI hook rewrites.") });
    }
  });

  app.post("/api/videos/:id/clips/:clipId/ai-edit", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    try {
      const mode = req.body?.mode === "custom" ? "custom" : "polish";
      const instruction = String(req.body?.instruction || "").trim();
      const clipPayload = (req.body?.clip || {}) as Partial<ClipCandidate>;
      const startTime = clamp(Number(clipPayload.startTime) || 0, 0, project.duration);
      const endTime = clamp(
        Number(clipPayload.endTime) || project.duration,
        Math.min(project.duration, startTime + 2),
        project.duration
      );
      const captions = Array.isArray(clipPayload.captions)
        ? (clipPayload.captions as CaptionBeat[])
        : [];
      const beatsList = captions
        .map((b, idx) => `#${idx}: [${b.start.toFixed(2)}s-${b.end.toFixed(2)}s] "${b.text}"`)
        .join("\n");

      if (getActiveAiMode() === "offline") {
        res.status(400).json({
          error:
            "Offline Mode is active (AI models disabled). Use the Studio controls directly, or switch to Normal / Pro mode for AI prompt editing.",
        });
        return;
      }

      const ai = getAiClientOrNull();
      const prompt = `You are an AI short-form video editor updating clip settings in KlipCut Studio.
Video total duration: ${project.duration.toFixed(2)}s
Current Clip State:
- title: "${clipPayload.title || ""}"
- hook: "${clipPayload.hook || ""}"
- startTime: ${startTime.toFixed(2)}s, endTime: ${endTime.toFixed(2)}s
- aspectRatio: "${clipPayload.aspectRatio || "9:16"}", cropMode: "${clipPayload.cropMode || "fill"}"
- captionStyle: "${clipPayload.captionStyle || "hormozi"}", captionMode: "${clipPayload.captionMode || "phrase"}", captionAnimation: "${clipPayload.captionAnimation || "word-pop"}", captionPosition: "${clipPayload.captionPosition || "bottom"}", captionSize: "${clipPayload.captionSize || "md"}"
- colorGrade: "${clipPayload.colorGrade || "none"}", beatPulse: ${Boolean(clipPayload.beatPulse)}, impactShake: ${Boolean(clipPayload.impactShake)}, impactFlash: ${Boolean(clipPayload.impactFlash)}, endingEffect: "${clipPayload.endingEffect || "none"}"
- onScreenTextEnabled: ${Boolean(clipPayload.onScreenTextEnabled)}
Caption Beats:
${beatsList || "(No caption beats)"}

Task:
${
  mode === "custom" && instruction
    ? `Apply the creator's exact instruction: "${instruction}". If the user asks for a reaction split, streamer/gaming edit, Speed/GTA style, busted ending, or dramatic punchy edit, configure cropMode='split', captionStyle='speed-viral', captionPosition='middle', captionAnimation='blur-slam', colorGrade='speed-crisp', sharpness=65, beatPulse=true, impactShake=true, impactFlash=true, and endingEffect ('busted' or 'wasted' if appropriate).`
    : "Auto-polish this clip for maximum short-form retention: choose the best captionStyle ('hormozi' | 'speed-viral' | 'reaction-pop' | 'clean' | 'neon' | 'serif' | 'ae-crimson-halo' | 'ae-white-halo' | 'ae-ember-red'), captionMode ('phrase' | 'single-word'), captionAnimation ('word-pop' | 'word-pill' | 'zoom-slam' | 'blur-slam' | 'bounce' | 'karaoke' | 'focus-blur' | 'glow-sweep' | 'flip-in' | 'slide-up' | 'typewriter' | 'ae-ember-type' | 'ae-crimson-split' | 'ae-word-blur' | 'ae-glow-drift' | 'fade-in'), keep onScreenTextAnimation as 'none' (static) unless explicitly requested otherwise, optional colorGrade ('none' | 'speed-crisp' | 'viral-hdr' | 'cinematic' | 'high-contrast'), pick 1 punchy emphasisWord for each caption beat from the words in that beat, and optionally create a crisp 3-6 word opening hook banner."
}

Rules:
- Keep startTime >= 0 and endTime <= ${project.duration.toFixed(2)}, with endTime - startTime >= 2.0 (only change startTime/endTime if requested or clearly needed).
- Only use exact allowed enum values:
  - aspectRatio: '9:16' | '1:1' | '16:9'
  - cropMode: 'fill' | 'fit' | 'split'
  - captionStyle: 'hormozi' | 'speed-viral' | 'reaction-pop' | 'clean' | 'neon' | 'serif' | 'ae-crimson-halo' | 'ae-white-halo' | 'ae-ember-red' | 'none'
  - captionMode: 'phrase' | 'single-word'
  - captionAnimation: 'word-pop' | 'pop' | 'word-pill' | 'zoom-slam' | 'blur-slam' | 'bounce' | 'karaoke' | 'focus-blur' | 'glow-sweep' | 'glow' | 'flip-in' | 'slide-up' | 'typewriter' | 'ae-ember-type' | 'ae-crimson-split' | 'ae-word-blur' | 'ae-glow-drift' | 'fade-in' | 'none'
  - captionPosition: 'bottom' | 'middle' | 'top'
  - captionSize: 'sm' | 'md' | 'lg'
  - colorGrade: 'none' | 'speed-crisp' | 'viral-hdr' | 'crisp-punch' | 'cinematic' | 'warm-glow' | 'cool-neon' | 'high-contrast'
  - endingEffect: 'none' | 'busted' | 'wasted' | 'tbc' | 'skull'
  - onScreenTextStyle: 'white-box' | 'banner' | 'bold-white' | 'lime-box' | 'minimal' | 'ae-crimson-halo' | 'ae-white-halo' | 'ae-ember-red'
  - onScreenTextAnimation: 'pop' | 'slide-up' | 'zoom-slam' | 'glow' | 'typewriter' | 'ae-ember-type' | 'ae-crimson-split' | 'ae-word-blur' | 'ae-glow-drift' | 'fade-in' | 'none'
  - onScreenTextPosition: 'top' | 'upper-middle' | 'lower-middle'
- Return emphasisWords array aligned to beat index (0-based) for any beat where you highlight a power word.
- Return a concise 1-sentence summary describing the edits applied.`;

      const schema = {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          title: { type: Type.STRING },
          hook: { type: Type.STRING },
          startTime: { type: Type.NUMBER },
          endTime: { type: Type.NUMBER },
          aspectRatio: { type: Type.STRING },
          cropMode: { type: Type.STRING },
          captionStyle: { type: Type.STRING },
          captionMode: { type: Type.STRING },
          captionAnimation: { type: Type.STRING },
          captionPosition: { type: Type.STRING },
          captionSize: { type: Type.STRING },
          colorGrade: { type: Type.STRING },
          sharpness: { type: Type.NUMBER },
          beatPulse: { type: Type.BOOLEAN },
          impactShake: { type: Type.BOOLEAN },
          impactFlash: { type: Type.BOOLEAN },
          endingEffect: { type: Type.STRING },
          endingEmoji: { type: Type.STRING },
          pinnedTag: { type: Type.STRING },
          onScreenTextEnabled: { type: Type.BOOLEAN },
          onScreenTextStyle: { type: Type.STRING },
          onScreenTextAnimation: { type: Type.STRING },
          onScreenTextPosition: { type: Type.STRING },
          hookBannerText: { type: Type.STRING },
          emphasisWords: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                beatIndex: { type: Type.INTEGER },
                word: { type: Type.STRING },
              },
              required: ["beatIndex", "word"],
            },
          },
        },
        required: ["summary", "captionStyle", "captionMode", "captionAnimation"],
      };

      let raw: Record<string, unknown>;
      try {
        const response = await generateWithFallback(ai, {
          task: "editing_decisions",
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        });
        raw = JSON.parse((response.text ?? "{}").trim()) as Record<string, unknown>;
      } catch (editErr) {
        if (isHybridLikeMode(getActiveAiMode())) {
          const lowerInst = `${mode === "custom" ? instruction : "polish"}`.toLowerCase();
          const patch: Partial<ClipCandidate> = {
            captionStyle: lowerInst.includes("speed") || lowerInst.includes("split") || lowerInst.includes("reaction")
              ? "speed-viral"
              : lowerInst.includes("clean")
              ? "clean"
              : "hormozi",
            captionMode: lowerInst.includes("single") || lowerInst.includes("hormozi") ? "single-word" : "phrase",
            captionAnimation: lowerInst.includes("karaoke")
              ? "karaoke"
              : lowerInst.includes("blur") || lowerInst.includes("speed") || lowerInst.includes("reaction")
              ? "blur-slam"
              : "word-pop",
            colorGrade: lowerInst.includes("speed") || lowerInst.includes("reaction") ? "speed-crisp" : "viral-hdr",
            beatPulse: true,
          };
          if (lowerInst.includes("split") || lowerInst.includes("reaction")) {
            patch.cropMode = "split";
            patch.captionPosition = "middle";
            patch.sharpness = 65;
            patch.impactShake = true;
            patch.impactFlash = true;
          }
          if (lowerInst.includes("busted")) {
            patch.endingEffect = "busted";
          } else if (lowerInst.includes("wasted")) {
            patch.endingEffect = "wasted";
          }
          if (lowerInst.includes("square") || lowerInst.includes("1:1")) {
            patch.aspectRatio = "1:1";
          }
          if (lowerInst.includes("white") || lowerInst.includes("banner") || lowerInst.includes("hook") || mode === "polish") {
            patch.onScreenTextEnabled = true;
            patch.onScreenTextStyle = "white-box";
          }
          const existing = project.clips.find((c) => c.id === req.params.clipId);
          if (existing) {
            Object.assign(existing, patch);
            saveProjects();
          }
          res.json({
            summary: "Smart Hybrid: AI providers busy — applied local rule-based clip styling.",
            patch,
          });
          return;
        }
        throw editErr;
      }
      const validStyles = [
        "hormozi",
        "speed-viral",
        "reaction-pop",
        "clean",
        "neon",
        "serif",
        "ae-crimson-halo",
        "ae-white-halo",
        "ae-ember-red",
        "none",
      ] as const;
      const validModes = ["phrase", "single-word"] as const;
      const validAnims = [
        "word-pop",
        "pop",
        "word-pill",
        "zoom-slam",
        "blur-slam",
        "bounce",
        "karaoke",
        "focus-blur",
        "glow-sweep",
        "glow",
        "flip-in",
        "slide-up",
        "typewriter",
        "ae-ember-type",
        "ae-crimson-split",
        "ae-word-blur",
        "ae-glow-drift",
        "fade-in",
        "neon-outline",
        "cinematic-neon",
        "cinematic-glow",
        "none",
      ] as const;
      const validPos = ["bottom", "middle", "top"] as const;
      const validSizes = ["sm", "md", "lg"] as const;
      const validRatios = ["9:16", "1:1", "16:9"] as const;
      const validCrops = ["fill", "fit", "split"] as const;
      const validGrades = VALID_COLOR_GRADE_IDS;
      const validEndings = ["none", "busted", "wasted", "tbc", "skull"] as const;
      const validOsStyles = [
        "white-box",
        "banner",
        "bold-white",
        "lime-box",
        "minimal",
        "ae-crimson-halo",
        "ae-white-halo",
        "ae-ember-red",
      ] as const;
      const validOsAnims = [
        "pop",
        "slide-up",
        "zoom-slam",
        "glow",
        "typewriter",
        "ae-ember-type",
        "ae-crimson-split",
        "ae-word-blur",
        "ae-glow-drift",
        "fade-in",
        "none",
      ] as const;
      const validOsPos = ["top", "upper-middle", "lower-middle"] as const;

      const patch: Partial<ClipCandidate> = {};
      if (typeof raw.title === "string" && raw.title.trim()) patch.title = raw.title.trim();
      if (typeof raw.hook === "string" && raw.hook.trim()) patch.hook = raw.hook.trim();

      if (typeof raw.startTime === "number" && typeof raw.endTime === "number") {
        const ns = clamp(raw.startTime, 0, Math.max(0, project.duration - 2));
        const ne = clamp(raw.endTime, Math.min(project.duration, ns + 2), project.duration);
        patch.startTime = Number(ns.toFixed(2));
        patch.endTime = Number(ne.toFixed(2));
      }
      if (validRatios.includes(raw.aspectRatio as (typeof validRatios)[number])) {
        patch.aspectRatio = raw.aspectRatio as ClipCandidate["aspectRatio"];
      }
      if (validCrops.includes(raw.cropMode as (typeof validCrops)[number])) {
        patch.cropMode = raw.cropMode as ClipCandidate["cropMode"];
      }
      if (validStyles.includes(raw.captionStyle as (typeof validStyles)[number])) {
        patch.captionStyle = raw.captionStyle as ClipCandidate["captionStyle"];
      }
      if (validModes.includes(raw.captionMode as (typeof validModes)[number])) {
        patch.captionMode = raw.captionMode as ClipCandidate["captionMode"];
      }
      if (validAnims.includes(raw.captionAnimation as (typeof validAnims)[number])) {
        patch.captionAnimation = raw.captionAnimation as ClipCandidate["captionAnimation"];
      }
      if (validPos.includes(raw.captionPosition as (typeof validPos)[number])) {
        patch.captionPosition = raw.captionPosition as ClipCandidate["captionPosition"];
      }
      if (validSizes.includes(raw.captionSize as (typeof validSizes)[number])) {
        patch.captionSize = raw.captionSize as ClipCandidate["captionSize"];
      }
      if (validGrades.has(raw.colorGrade as ColorGrade)) {
        patch.colorGrade = raw.colorGrade as ColorGrade;
      }
      if (typeof raw.sharpness === "number") patch.sharpness = clamp(raw.sharpness, 0, 100);
      if (typeof raw.sharpnessEdge === "number") {
        patch.sharpnessEdge = clamp(raw.sharpnessEdge, 0, 100);
      }
      if (typeof raw.beatPulse === "boolean") patch.beatPulse = raw.beatPulse;
      if (typeof raw.impactShake === "boolean") patch.impactShake = raw.impactShake;
      if (typeof raw.impactFlash === "boolean") patch.impactFlash = raw.impactFlash;
      if (validEndings.includes(raw.endingEffect as (typeof validEndings)[number])) {
        patch.endingEffect = raw.endingEffect as ClipCandidate["endingEffect"];
      }
      if (typeof raw.endingEmoji === "string") patch.endingEmoji = raw.endingEmoji.trim().slice(0, 8);
      if (typeof raw.pinnedTag === "string") patch.pinnedTag = raw.pinnedTag.trim().slice(0, 24);
      if (typeof raw.onScreenTextEnabled === "boolean") {
        patch.onScreenTextEnabled = raw.onScreenTextEnabled;
      }
      if (validOsStyles.includes(raw.onScreenTextStyle as (typeof validOsStyles)[number])) {
        patch.onScreenTextStyle = raw.onScreenTextStyle as ClipCandidate["onScreenTextStyle"];
      }
      if (validOsAnims.includes(raw.onScreenTextAnimation as (typeof validOsAnims)[number])) {
        patch.onScreenTextAnimation = raw.onScreenTextAnimation as ClipCandidate["onScreenTextAnimation"];
      }
      if (validOsPos.includes(raw.onScreenTextPosition as (typeof validOsPos)[number])) {
        patch.onScreenTextPosition = raw.onScreenTextPosition as ClipCandidate["onScreenTextPosition"];
      }
      if (typeof raw.hookBannerText === "string" && raw.hookBannerText.trim()) {
        const effStart = patch.startTime ?? startTime;
        const effEnd = patch.endTime ?? endTime;
        patch.onScreenTextEnabled = true;
        patch.onScreenTexts = [
          {
            id: `ost_ai_${Date.now().toString(36)}`,
            text: raw.hookBannerText.trim(),
            start: effStart,
            end: Number(Math.min(effEnd, effStart + 4.5).toFixed(2)),
          },
        ];
      }
      if (Array.isArray(raw.emphasisWords) && captions.length > 0) {
        const emphMap = new Map<number, string>();
        for (const item of raw.emphasisWords as Array<{ beatIndex?: number; word?: string }>) {
          if (typeof item?.beatIndex === "number" && typeof item?.word === "string" && item.word.trim()) {
            emphMap.set(item.beatIndex, item.word.trim());
          }
        }
        if (emphMap.size > 0) {
          patch.captions = captions.map((b, idx) =>
            emphMap.has(idx) ? { ...b, emphasisWord: emphMap.get(idx) } : b
          );
        }
      }

      const existing = project.clips.find((c) => c.id === req.params.clipId);
      if (existing) {
        Object.assign(existing, patch);
        saveProjects();
      }

      res.json({
        summary: String(raw.summary || "Applied AI clip polish.").trim(),
        patch,
      });
    } catch (err) {
      console.error("AI edit error:", err);
      res.status(aiErrorStatus(err)).json({ error: formatGeminiError(err, "Failed to apply AI clip edits.") });
    }
  });

  app.post("/api/videos/:id/clips/:clipId/auto-edit", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project || !fs.existsSync(project.filePath)) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    const rawStyle = req.body?.style;
    const style: AiEditStyle =
      rawStyle === "viral-podcast" ||
      rawStyle === "gaming-highlights" ||
      rawStyle === "phonk-skull"
        ? rawStyle
        : "streamer-reaction";

    const existing = project.clips.find((c) => c.id === req.params.clipId);
    const payloadClip = (req.body?.clip && typeof req.body.clip === "object"
      ? req.body.clip
      : {}) as Partial<ClipCandidate>;

    const baseClip: ClipCandidate = {
      ...(existing || ({} as ClipCandidate)),
      ...payloadClip,
      id: existing?.id || req.params.clipId,
      title: String(payloadClip.title || existing?.title || "Clip"),
      hook: String(payloadClip.hook || existing?.hook || ""),
      viralityScore: existing?.viralityScore ?? payloadClip.viralityScore ?? 85,
      scoreBreakdown: existing?.scoreBreakdown ??
        payloadClip.scoreBreakdown ?? { hook: 85, flow: 84, value: 85, trend: 82 },
      category: existing?.category ?? payloadClip.category ?? "Highlight",
      startTime: clamp(
        Number(payloadClip.startTime ?? existing?.startTime ?? 0),
        0,
        Math.max(0, project.duration - 1)
      ),
      endTime: clamp(
        Number(payloadClip.endTime ?? existing?.endTime ?? project.duration),
        1,
        project.duration
      ),
      reason: String(payloadClip.reason || existing?.reason || ""),
      focusX: clamp(Number(payloadClip.focusX ?? existing?.focusX ?? 0.5), 0, 1),
      aspectRatio: (payloadClip.aspectRatio || existing?.aspectRatio || "9:16") as ClipCandidate["aspectRatio"],
      cropMode: (payloadClip.cropMode || existing?.cropMode || "fill") as ClipCandidate["cropMode"],
      captionStyle: (payloadClip.captionStyle || existing?.captionStyle || "hormozi") as ClipCandidate["captionStyle"],
      captionPosition: (payloadClip.captionPosition || existing?.captionPosition || "bottom") as ClipCandidate["captionPosition"],
      captionSize: (payloadClip.captionSize || existing?.captionSize || "md") as ClipCandidate["captionSize"],
      captions: Array.isArray(payloadClip.captions)
        ? payloadClip.captions
        : existing?.captions || [],
    };

    try {
      const result = await runAiAutoEditForClip(project, baseClip, style, {
        skullFraming: payloadClip.skullFraming,
        skullVariant: payloadClip.skullConfig?.variant,
        censorProfanity:
          typeof payloadClip.censorProfanity === "boolean"
            ? payloadClip.censorProfanity
            : existing?.censorProfanity,
      });
      if (existing) {
        Object.assign(existing, result.updatedFields);
        saveProjects();
      }
      const updatedClip: ClipCandidate = {
        ...baseClip,
        ...result.updatedFields,
      };
      res.json({
        clip: updatedClip,
        patch: result.updatedFields,
        summary: result.summary,
        decisionsCount: result.decisionsCount,
      });
    } catch (err) {
      console.error("AI Auto-Edit error:", err);
      res.status(aiErrorStatus(err)).json({ error: formatGeminiError(err, "Failed to generate AI Auto-Edit timeline.") });
    }
  });

  interface ExportJobState {
    status: "running" | "done" | "error" | "cancelled";
    stage: string;
    projectId: string;
    userId?: string;
    cancelled?: boolean;
    child?: ChildProcess | null;
    killTimer?: NodeJS.Timeout | null;
    export?: ExportRecord;
    error?: string;
    updatedAt: number;
  }
  const exportJobs = new Map<string, ExportJobState>();

  function toPublicExportJob(job: ExportJobState) {
    return {
      status: job.status,
      stage: job.stage,
      export: job.export,
      error: job.error,
      updatedAt: job.updatedAt,
    };
  }

  async function renderClipExport(
    project: ProjectInternal,
    payload: Record<string, unknown>,
    onStage?: (stage: string) => void,
    cancelHooks?: {
      isCancelled: () => boolean;
      onSpawn: (child: ChildProcess) => void;
    }
  ): Promise<ExportRecord> {
    const {
      clipId,
      title = "Clip",
      startTime,
      endTime,
      aspectRatio = "9:16",
      cropMode = "fill",
      focusX = 0.5,
      focusY = 0.5,
      videoZoom = 1,
      splitSource = "self",
      splitSecondaryProjectId = "",
      splitDirection = "top-bottom",
      splitRatio = 0.42,
      splitSpacing = 0,
      splitDivider = true,
      splitTopCrop = { x: 0.5, y: 0.25, zoom: 1 },
      splitBottomCrop = { x: 0.5, y: 0.72, zoom: 1 },
      facecamSize = 1,
      facecamCircleX,
      facecamCircleY,
      facecamCircleSize,
      mainScreenSize,
      mainScreenFit,
      mainScreenY,
      facecamBorderWidth = 0,
      facecamBorderColor = "#ffffff",
      facecamCornerRadius = 0,
      facecamKeyframes = [],
      colorGrade = "none",
      sharpness = 0,
      sharpnessEdge = 0,
      ccBrightness = 0,
      ccContrast = 0,
      ccSaturation = 0,
      ccTemperature = 0,
      ccTint = 0,
      videoOpacity = 1,
      videoRotation = 0,
      videoFlipH = false,
      videoFlipV = false,
      clipVolume = 1,
      audioFadeInSec = 0,
      audioFadeOutSec = 0,
      noiseReduction = 0,
      voiceEnhance = false,
      autoLevelAudio = false,
      voiceDucking = 0.65,
      beatSyncEnabled = false,
      exportFps,
      beatPulse = false,
      impactShake = false,
      impactFlash = false,
      impactFlashMode = "auto",
      endingEffect = "none",
      endingEmoji = "",
      skullFraming,
      skullConfig,
      censorProfanity = false,
      pinnedTag = "",
      watermark,
      signature,
      effectLayers,
      captionStyle = "hormozi",
      captionAnimation = "word-pop",
      captionMode = "phrase",
      captionMaxWords,
      captionOffset = 0,
      captionPosition = "bottom",
      captionX,
      captionY,
      captionSize = "md",
      captionBgEnabled = false,
      captionBgOpacity = 0.72,
      neonOutlineConfig,
      cinematicGlowConfig,
      onScreenTextEnabled = false,
      onScreenTextStyle = "white-box",
      onScreenTextAnimation = "none",
      onScreenTextPosition = "top",
      onScreenTextX,
      onScreenTextY,
      onScreenTextSize = 1,
      onScreenTextBoxWidth,
      onScreenTextBoxHeight,
      onScreenTexts = [],
      gamingHookBanner,
      sfxEnabled = false,
      sfxVolume = 1,
      sfxCues = [],
      backgroundMusicEnabled = false,
      backgroundMusicTrack = "none",
      backgroundMusicVolume = 0.42,
      backgroundMusicStartBoundSec = 46,
      backgroundMusicEndSec = 113,
      quality = "720p",
      captions = [],
      aiEditStyle,
      aiEditDecisions = [],
    } = payload as {
      clipId: string;
      title?: string;
      startTime: number;
      endTime: number;
      aspectRatio?: "9:16" | "1:1" | "16:9";
      cropMode?: "fill" | "fit" | "split";
      focusX?: number;
      focusY?: number;
      videoZoom?: number;
      splitSource?: "self" | "project";
      splitSecondaryProjectId?: string;
      splitDirection?: SplitDirection;
      splitRatio?: number;
      splitSpacing?: number;
      splitDivider?: boolean;
      splitTopCrop?: SplitRegionConfig;
      splitBottomCrop?: SplitRegionConfig;
      facecamSize?: number;
      facecamCircleX?: number;
      facecamCircleY?: number;
      facecamCircleSize?: number;
      mainScreenSize?: number;
      mainScreenFit?: "cover" | "contain";
      mainScreenY?: number;
      facecamBorderWidth?: number;
      facecamBorderColor?: string;
      facecamCornerRadius?: number;
      facecamKeyframes?: SplitFacecamKeyframe[];
      colorGrade?: ColorGrade;
      sharpness?: number;
      sharpnessEdge?: number;
      ccBrightness?: number;
      ccContrast?: number;
      ccSaturation?: number;
      ccTemperature?: number;
      ccTint?: number;
      videoOpacity?: number;
      videoRotation?: number;
      videoFlipH?: boolean;
      videoFlipV?: boolean;
      clipVolume?: number;
      audioFadeInSec?: number;
      audioFadeOutSec?: number;
      noiseReduction?: number;
      voiceEnhance?: boolean;
      autoLevelAudio?: boolean;
      voiceDucking?: number;
      beatSyncEnabled?: boolean;
      exportFps?: number;
      beatPulse?: boolean;
      impactShake?: boolean;
      impactFlash?: boolean;
      impactFlashMode?: "auto" | "yellow-green" | "red-blue" | "yellow" | "green" | "red" | "blue" | "white" | "police";
      endingEffect?: "none" | "busted" | "wasted" | "tbc" | "skull";
      endingEmoji?: string;
      skullFraming?: SkullFramingMode;
      skullConfig?: SkullConfig;
      censorProfanity?: boolean;
      pinnedTag?: string;
      watermark?: WatermarkConfig;
      signature?: SignatureConfig;
      effectLayers?: EffectLayer[];
      captionStyle?:
        | "hormozi"
        | "speed-viral"
        | "reaction-pop"
        | "clean"
        | "neon"
        | "serif"
        | "ae-crimson-halo"
        | "ae-white-halo"
        | "ae-ember-red"
        | "ae-glow"
        | "ae-amber"
        | "ae-cyan"
        | "ae-violet"
        | "ae-emerald"
        | "ae-crimson"
        | "none";
      captionAnimation?:
        | "word-pop"
        | "pop"
        | "word-pill"
        | "zoom-slam"
        | "blur-slam"
        | "bounce"
        | "karaoke"
        | "focus-blur"
        | "glow-sweep"
        | "glow"
        | "flip-in"
        | "slide-up"
        | "typewriter"
        | "ae-ember-type"
        | "ae-crimson-split"
        | "ae-word-blur"
        | "ae-glow-drift"
        | "ae-glow-fade"
        | "ae-grow"
        | "ae-bloom-grow"
        | "fade-in"
        | "ae-tracking"
        | "ae-char-wave"
        | "ae-skew-wipe"
        | "ae-glitch"
        | "ae-swirl-in"
        | "ae-wipe-reveal"
        | "ae-word-snap"
        | "ae-cinematic-fade"
        | "ae-drip-glow"
        | "neon-outline"
        | "cinematic-neon"
        | "cinematic-glow"
        | "none";
      captionMode?: "phrase" | "single-word";
      captionMaxWords?: number;
      captionOffset?: number;
      captionPosition?: "bottom" | "middle" | "top";
      captionX?: number;
      captionY?: number;
      captionSize?: "sm" | "md" | "lg";
      captionBgEnabled?: boolean;
      captionBgOpacity?: number;
      neonOutlineConfig?: NeonOutlineConfig;
      cinematicGlowConfig?: CinematicGlowConfig;
      onScreenTextEnabled?: boolean;
      onScreenTextStyle?:
        | "white-box"
        | "banner"
        | "bold-white"
        | "lime-box"
        | "minimal"
        | "ae-crimson-halo"
        | "ae-white-halo"
        | "ae-ember-red"
        | "ae-glow"
        | "ae-amber"
        | "ae-cyan"
        | "ae-violet"
        | "ae-emerald"
        | "ae-crimson";
      onScreenTextAnimation?:
        | "pop"
        | "slide-up"
        | "zoom-slam"
        | "glow"
        | "typewriter"
        | "ae-ember-type"
        | "ae-crimson-split"
        | "ae-word-blur"
        | "ae-glow-drift"
        | "ae-glow-fade"
        | "ae-grow"
        | "ae-bloom-grow"
        | "fade-in"
        | "ae-tracking"
        | "ae-char-wave"
        | "ae-skew-wipe"
        | "ae-glitch"
        | "ae-swirl-in"
        | "ae-wipe-reveal"
        | "ae-word-snap"
        | "ae-cinematic-fade"
        | "ae-drip-glow"
        | "none";
      onScreenTextPosition?: "top" | "upper-middle" | "lower-middle";
      onScreenTextX?: number;
      onScreenTextY?: number;
      onScreenTextSize?: number;
      onScreenTextBoxWidth?: number;
      onScreenTextBoxHeight?: number;
      onScreenTexts?: OnScreenTextItem[];
      gamingHookBanner?: GamingHookBannerConfig;
      sfxEnabled?: boolean;
      sfxVolume?: number;
      sfxCues?: SfxCue[];
      backgroundMusicEnabled?: boolean;
      backgroundMusicTrack?: "none" | "joyful-chess";
      backgroundMusicVolume?: number;
      backgroundMusicStartBoundSec?: number;
      backgroundMusicEndSec?: number;
      quality?: "720p" | "1080p";
      captions?: CaptionBeat[];
      aiEditStyle?: AiEditStyle;
      aiEditDecisions?: AiEditDecision[];
    };

    const safeStart = clamp(Number(startTime) || 0, 0, Math.max(0, project.duration - 0.5));
    const safeEnd = clamp(Number(endTime) || project.duration, safeStart + 0.5, project.duration);
    const clipDur = Number((safeEnd - safeStart).toFixed(2));
    const safeSplitRatio = clamp(Number(splitRatio) || 0.42, 0.25, 0.75);

    const { outW, outH } = getOutputDimensions(aspectRatio, quality);
    const exportId = `exp_${crypto.randomBytes(4).toString("hex")}`;
    const slug =
      String(title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 32) || "clip";
    const filename = `${slug}-${aspectRatio.replace(":", "x")}-${exportId}.mp4`;
    const outPath = path.join(EXPORT_DIR, filename);

    const safeFocusX = clamp(Number(focusX ?? 0.5), 0, 1);
    const safeFocusY = clamp(Number(focusY ?? 0.5), 0, 1);
    const safeVideoZoom = clamp(Number(videoZoom ?? 1) || 1, 0.5, 3.0);

    const safeWatermark: WatermarkConfig | undefined =
      watermark && typeof watermark === "object" && watermark.enabled
        ? {
            enabled: true,
            type: watermark.type === "image" ? "image" : "text",
            text: typeof watermark.text === "string" ? watermark.text.trim().slice(0, 40) : "",
            imageDataUrl:
              typeof watermark.imageDataUrl === "string" ? watermark.imageDataUrl : undefined,
            position: (["top-left", "top-right", "bottom-left", "bottom-right", "center", "custom"] as const).includes(
              watermark.position
            )
              ? watermark.position
              : "bottom-right",
            x:
              typeof watermark.x === "number" && Number.isFinite(watermark.x)
                ? clamp(watermark.x, 0, 100)
                : undefined,
            y:
              typeof watermark.y === "number" && Number.isFinite(watermark.y)
                ? clamp(watermark.y, 0, 100)
                : undefined,
            opacity: clamp(Number(watermark.opacity ?? 0.75), 0.1, 1.0),
            scale: clamp(Number(watermark.scale ?? 1.0), 0.2, 3.5),
          }
        : undefined;

    const disabledDecisionIds = new Set(
      Array.isArray(aiEditDecisions)
        ? aiEditDecisions.filter((d) => d && d.enabled === false).map((d) => d.id)
        : []
    );

    const hasCaptions =
      (captionStyle !== "none" ||
        captionAnimation === "neon-outline" ||
        captionAnimation === "cinematic-neon" ||
        captionAnimation === "cinematic-glow") &&
      Array.isArray(captions) &&
      captions.length > 0;
    const hasOnScreen =
      Boolean(onScreenTextEnabled) &&
      Array.isArray(onScreenTexts) &&
      onScreenTexts.some((t) => Boolean(t?.text?.trim()));
    const resolvedHookBanner = resolveGamingHookBannerConfig(gamingHookBanner);
    const hasHookBanner =
      resolvedHookBanner.enabled && Boolean(resolvedHookBanner.text.trim());
    const hasEndingStamp = endingEffect && endingEffect !== "none" && clipDur >= 2.2;
    const hasPinnedTag = Boolean(pinnedTag && pinnedTag.trim());
    const safeSignature = sanitizeSignatureConfig(signature);
    const safeEffectLayers = sanitizeEffectLayers(effectLayers);
    const hasTextWatermark = Boolean(
      safeWatermark?.enabled && safeWatermark.type === "text" && safeWatermark.text
    );
    const hasTextSignature = Boolean(
      safeSignature?.enabled && safeSignature.type === "text" && safeSignature.text?.trim()
    );

    const masterSfxVolume = clamp(Number(sfxVolume ?? 1), 0, 1.5);
    const activeSfxCues =
      sfxEnabled && masterSfxVolume > 0.01 && Array.isArray(sfxCues)
        ? sfxCues
            .filter((cue) => {
              if (cue?.id && cue.id.startsWith("sfx_ae_")) {
                const decId = cue.id.slice("sfx_ae_".length);
                if (disabledDecisionIds.has(decId)) return false;
              }
              return true;
            })
            .map((cue) => {
              const sfxPath = SFX_PATH_BY_ID.get(String(cue?.sfxId || ""));
              if (!sfxPath || !fs.existsSync(sfxPath)) return null;
              const relSec = Number(cue.time) - safeStart;
              if (!Number.isFinite(relSec) || relSec < -0.15 || relSec > clipDur - 0.05) return null;
              return {
                sfxPath,
                delayMs: Math.max(0, Math.round(relSec * 1000)),
                volume: clamp(Number(cue.volume ?? 0.9) * masterSfxVolume, 0, 2.0),
              };
            })
            .filter((x): x is { sfxPath: string; delayMs: number; volume: number } => Boolean(x))
            .slice(0, 12)
        : [];

    onStage?.("Building captions, graphics & timeline filters...");
    let assPath: string | null = null;
    let wmPath: string | null = null;
    let sigPath: string | null = null;
    let customSkullTempPath: string | null = null;
    try {
      if (hasCaptions || hasOnScreen || hasHookBanner || hasEndingStamp || hasPinnedTag || hasTextWatermark || hasTextSignature) {
        const assContent = buildAssContent({
          outW,
          outH,
          style: captionStyle,
          animation: captionAnimation,
          mode: captionMode,
          captionMaxWords:
            typeof captionMaxWords === "number"
              ? clampCaptionMaxWords(captionMaxWords)
              : undefined,
          offset: Number(captionOffset) || 0,
          position: captionPosition,
          captionX: typeof captionX === "number" ? captionX : undefined,
          captionY: typeof captionY === "number" ? captionY : undefined,
          size: captionSize,
          captionBgEnabled: Boolean(captionBgEnabled),
          captionBgOpacity: normalizeUnitMixRatio(captionBgOpacity, 0.72),
          neonOutlineConfig,
          cinematicGlowConfig,
          clipStart: safeStart,
          clipEnd: safeEnd,
          captions,
          onScreenTextEnabled: Boolean(onScreenTextEnabled),
          onScreenTextStyle,
          onScreenTextAnimation,
          onScreenTextPosition,
          onScreenTextX: typeof onScreenTextX === "number" ? onScreenTextX : undefined,
          onScreenTextY: typeof onScreenTextY === "number" ? onScreenTextY : undefined,
          onScreenTextSize: typeof onScreenTextSize === "number" ? onScreenTextSize : 1,
          onScreenTextBoxWidth:
            typeof onScreenTextBoxWidth === "number" ? onScreenTextBoxWidth : undefined,
          onScreenTextBoxHeight:
            typeof onScreenTextBoxHeight === "number" ? onScreenTextBoxHeight : undefined,
          onScreenTexts,
          gamingHookBanner: resolvedHookBanner,
          splitRatio: cropMode === "split" ? safeSplitRatio : undefined,
          endingEffect,
          endingEmoji,
          skullConfig,
          censorProfanity: Boolean(censorProfanity),
          pinnedTag,
          watermark: safeWatermark,
          signature: safeSignature,
          aiEditDecisions,
        });
        assPath = path.join(EXPORT_DIR, `${exportId}.ass`);
        fs.writeFileSync(assPath, assContent, "utf-8");
      }

      if (safeWatermark?.enabled && safeWatermark.type === "image" && safeWatermark.imageDataUrl) {
        const m = safeWatermark.imageDataUrl.match(
          /^data:image\/(png|jpeg|jpg|webp)(?:;[^;,]+)*;base64,([A-Za-z0-9+/=\s]+)$/i
        );
        if (m) {
          const imgBuf = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
          if (imgBuf.length > 0 && imgBuf.length <= 3 * 1024 * 1024) {
            const ext = m[1].toLowerCase() === "jpeg" ? "jpg" : m[1].toLowerCase();
            wmPath = path.join(EXPORT_DIR, `wm_${exportId}.${ext}`);
            fs.writeFileSync(wmPath, imgBuf);
          }
        }
      }

      if (safeSignature?.enabled && safeSignature.type === "image" && safeSignature.imageDataUrl) {
        const sm = safeSignature.imageDataUrl.match(
          /^data:image\/(png|jpeg|jpg|webp)(?:;[^;,]+)*;base64,([A-Za-z0-9+/=\s]+)$/i
        );
        if (sm) {
          const sigBuf = Buffer.from(sm[2].replace(/\s+/g, ""), "base64");
          if (sigBuf.length > 0 && sigBuf.length <= 3 * 1024 * 1024) {
            const ext = sm[1].toLowerCase() === "jpeg" ? "jpg" : sm[1].toLowerCase();
            sigPath = path.join(EXPORT_DIR, `sig_${exportId}.${ext}`);
            fs.writeFileSync(sigPath, sigBuf);
          }
        }
      }

      if (!RESOLVED_FONTS_DIR) {
        ensureFfmpegFonts();
      }
      const escapedAss = assPath
        ? assPath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'")
        : null;
      const escapedFontsDir = RESOLVED_FONTS_DIR
        ? RESOLVED_FONTS_DIR.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'")
        : null;

      // Two-stage sample-accurate seek + PTS reset ensures audio, video, and ASS subtitles align to 0.000s
      const fastSeek = Math.max(0, safeStart - 2);
      const fineSeek = safeStart - fastSeek;

      const secondaryProj =
        cropMode === "split" && splitSource === "project" && splitSecondaryProjectId
          ? projects.get(splitSecondaryProjectId)
          : undefined;
      const hasSecondaryInput = Boolean(secondaryProj && fs.existsSync(secondaryProj.filePath));

      const args: string[] = [
        "-y",
        "-ss",
        fastSeek.toFixed(3),
        "-i",
        project.filePath,
      ];

      if (hasSecondaryInput && secondaryProj) {
        args.push("-stream_loop", "-1", "-t", (clipDur + 1).toFixed(3), "-i", secondaryProj.filePath);
      }

      const hammerAssetPath = path.resolve(
        typeof import.meta.dirname === "string" ? import.meta.dirname : process.cwd(),
        "public/assets/cinematic-glow-hammer.png"
      );
      const cgResolved =
        captionAnimation === "cinematic-glow" && hasCaptions
          ? resolveCinematicGlowConfig(cinematicGlowConfig)
          : null;
      const hammerWindows =
        cgResolved && cgResolved.lightningGraphicEnabled && fs.existsSync(hammerAssetPath)
          ? computeCinematicGlowHammerWindows({
              captions,
              outW,
              outH,
              safeStart,
              safeEnd,
              captionMode,
              captionMaxWords,
              captionOffset: Number(captionOffset) || 0,
              captionPosition,
              captionX: typeof captionX === "number" ? captionX : undefined,
              captionY: typeof captionY === "number" ? captionY : undefined,
              captionSize,
              cropMode,
              splitRatio: safeSplitRatio,
              cinematicGlowConfig,
              censorProfanity: Boolean(censorProfanity),
            })
          : [];

      const safeExportFps =
        typeof exportFps === "number" && Number.isFinite(exportFps) && exportFps >= 20
          ? Math.round(clamp(exportFps, 24, 60))
          : Math.round(clamp(project.fps || 30, 24, 60));
      const targetExportFps = safeExportFps;
      const resolvedSkullExport = resolveSkullConfig(
        skullConfig,
        cropMode,
        safeSplitRatio
      );
      const skullTimingExport =
        endingEffect === "skull"
          ? getSkullEndingTiming(clipDur, resolvedSkullExport.freezeDurationSec)
          : null;

      const appRootDir =
        typeof import.meta.dirname === "string" ? import.meta.dirname : process.cwd();
      const matchedProjectClip = clipId
        ? project.clips.find((c) => c.id === clipId)
        : undefined;
      const resolvedEndingAsset = resolveEndingSticker(resolvedSkullExport, {
        id: clipId || matchedProjectClip?.id,
        title: String(title || matchedProjectClip?.title || ""),
        hook: matchedProjectClip?.hook,
        reason: matchedProjectClip?.reason,
        category: matchedProjectClip?.category,
        endingEffect,
        onScreenTexts: Array.isArray(onScreenTexts)
          ? (onScreenTexts as Array<{ text?: string }>)
          : matchedProjectClip?.onScreenTexts,
        captions: Array.isArray(captions)
          ? (captions as CaptionBeat[])
          : matchedProjectClip?.captions,
        reactions: matchedProjectClip?.aiVideoUnderstanding?.reactions,
        startTime: safeStart,
        endTime: safeEnd,
      });

      let skullAssetPath = path.resolve(
        appRootDir,
        resolvedEndingAsset.filePath || "public/assets/ending-skull.png"
      );
      if (endingEffect === "skull" && resolvedSkullExport.customImageDataUrl) {
        const skMatch = resolvedSkullExport.customImageDataUrl.match(
          /^data:image\/(png|jpeg|jpg|webp)(?:;[^;,]+)*;base64,([A-Za-z0-9+/=\s]+)$/i
        );
        if (skMatch) {
          const skBuf = Buffer.from(skMatch[2].replace(/\s+/g, ""), "base64");
          if (skBuf.length > 0 && skBuf.length <= 4 * 1024 * 1024) {
            const skExt = skMatch[1].toLowerCase() === "jpeg" ? "jpg" : skMatch[1].toLowerCase();
            customSkullTempPath = path.join(EXPORT_DIR, `skull_${exportId}.${skExt}`);
            fs.writeFileSync(customSkullTempPath, skBuf);
            skullAssetPath = customSkullTempPath;
          }
        }
      }

      const useSkullOverlay =
        endingEffect === "skull" &&
        Boolean(skullTimingExport?.active) &&
        fs.existsSync(skullAssetPath);
      void skullFraming;

      let skullNatW = 512;
      let skullNatH = 512;
      if (useSkullOverlay) {
        try {
          const { stdout: probeOut } = await execFileAsync(
            FFPROBE_BIN,
            [
              "-v",
              "error",
              "-select_streams",
              "v:0",
              "-show_entries",
              "stream=width,height",
              "-of",
              "json",
              skullAssetPath,
            ],
            { timeout: 6000 }
          );
          const parsedProbe = JSON.parse(probeOut) as {
            streams?: Array<{ width?: number; height?: number }>;
          };
          const s0 = parsedProbe.streams?.[0];
          if (s0?.width && s0?.height) {
            skullNatW = Math.max(16, Math.round(s0.width));
            skullNatH = Math.max(16, Math.round(s0.height));
          }
        } catch {
          // fallback 1:1
        }
      }

      const musicHitClipSec =
        endingEffect === "skull" && skullTimingExport?.active
          ? skullTimingExport.revealStartSec
          : undefined;
      const musicPlan =
        backgroundMusicEnabled && backgroundMusicTrack && backgroundMusicTrack !== "none"
          ? computeBackgroundMusicPlan(
              clipDur,
              backgroundMusicTrack,
              backgroundMusicStartBoundSec,
              backgroundMusicEndSec,
              musicHitClipSec
            )
          : null;
      const resolvedMusicPath = musicPlan
        ? path.resolve(
            typeof import.meta.dirname === "string" ? import.meta.dirname : process.cwd(),
            musicPlan.track.filePath
          )
        : null;
      const bgMusicSegments =
        musicPlan && resolvedMusicPath && fs.existsSync(resolvedMusicPath)
          ? musicPlan.segments
          : [];
      const bgMusicVolumeVal = clamp(Number(backgroundMusicVolume ?? 0.42), 0.02, 1.2);

      const useHammerOverlay = hammerWindows.length > 0;
      const baseInputCount = hasSecondaryInput && secondaryProj ? 2 : 1;
      const wmInputIdx = wmPath ? baseInputCount : -1;
      if (wmPath) {
        args.push("-i", wmPath);
      }
      const sigInputIdx = sigPath ? baseInputCount + (wmPath ? 1 : 0) : -1;
      if (sigPath) {
        args.push("-i", sigPath);
      }
      const hammerInputIdx = useHammerOverlay
        ? baseInputCount + (wmPath ? 1 : 0) + (sigPath ? 1 : 0)
        : -1;
      if (useHammerOverlay) {
        args.push("-loop", "1", "-t", (clipDur + 0.5).toFixed(3), "-i", hammerAssetPath);
      }
      const skullInputIdx = useSkullOverlay
        ? baseInputCount + (wmPath ? 1 : 0) + (sigPath ? 1 : 0) + (useHammerOverlay ? 1 : 0)
        : -1;
      if (useSkullOverlay) {
        // Single-frame image input: shadow + glow composite runs once before looping
        args.push("-i", skullAssetPath);
      }
      const sfxInputStart =
        baseInputCount +
        (wmPath ? 1 : 0) +
        (sigPath ? 1 : 0) +
        (useHammerOverlay ? 1 : 0) +
        (useSkullOverlay ? 1 : 0);
      for (const sfx of activeSfxCues) {
        args.push("-i", sfx.sfxPath);
      }
      const bgMusicInputStart = sfxInputStart + activeSfxCues.length;
      if (resolvedMusicPath && bgMusicSegments.length > 0) {
        for (const seg of bgMusicSegments) {
          args.push(
            "-ss",
            seg.trackStartSec.toFixed(3),
            "-t",
            seg.durationSec.toFixed(3),
            "-i",
            resolvedMusicPath
          );
        }
      }

      const sfxFlashEvents: Array<{
        time: number;
        color: "yellow-green" | "red-blue" | "yellow" | "green" | "red" | "blue" | "white" | "police";
      }> =
        sfxEnabled && Array.isArray(sfxCues)
          ? sfxCues
              .map((cue) => {
                const col = cue?.flashColor;
                if (
                  col !== "yellow-green" &&
                  col !== "red-blue" &&
                  col !== "yellow" &&
                  col !== "green" &&
                  col !== "red" &&
                  col !== "blue" &&
                  col !== "white" &&
                  col !== "police"
                )
                  return null;
                const relSec = Number(cue.time) - safeStart;
                if (!Number.isFinite(relSec) || relSec < -0.1 || relSec > clipDur - 0.02) return null;
                return { time: Math.max(0, relSec), color: col };
              })
              .filter(
                (
                  x
                ): x is {
                  time: number;
                  color: "yellow-green" | "red-blue" | "yellow" | "green" | "red" | "blue" | "white" | "police";
                } => Boolean(x)
              )
              .slice(0, 12)
          : [];

      const pulseTimes = computePulseTimestamps(captions, safeStart, safeEnd);
      const cinematicSmokeBackdrop =
        captionAnimation === "cinematic-neon" && hasCaptions
          ? (() => {
              const cfg = resolveNeonOutlineConfig(neonOutlineConfig, "cinematic-neon");
              return cfg.cinematicBackdrop ? cfg.backdropIntensity : 0;
            })()
          : 0;
      const fxFilters = buildViralFxFilters({
        outW,
        outH,
        fps: targetExportFps,
        clipDur,
        clipStart: safeStart,
        cropMode,
        colorGrade,
        sharpness,
        sharpnessEdge,
        ccBrightness,
        ccContrast,
        ccSaturation,
        ccTemperature,
        ccTint,
        beatPulse: Boolean(beatPulse || beatSyncEnabled),
        impactShake: Boolean(impactShake),
        impactFlash: Boolean(impactFlash),
        impactFlashMode:
          impactFlashMode === "yellow-green" ||
          impactFlashMode === "red-blue" ||
          impactFlashMode === "yellow" ||
          impactFlashMode === "green" ||
          impactFlashMode === "red" ||
          impactFlashMode === "blue" ||
          impactFlashMode === "white" ||
          impactFlashMode === "police"
            ? impactFlashMode
            : "auto",
        sfxFlashEvents,
        endingEffect,
        skullConfig,
        pulseTimes,
        aiEditStyle,
        aiEditDecisions,
        cinematicSmokeBackdrop,
        includeSkullFlashAndBlur: false,
      });
      const videoTransformFilters = buildVideoLayerFfmpegFilters({
        videoFlipH: Boolean(videoFlipH),
        videoFlipV: Boolean(videoFlipV),
        videoRotation,
        videoOpacity,
        outW,
        outH,
      });
      const effectLayerFilters = buildEffectLayersFfmpegFilters(safeEffectLayers, clipDur, {
        outW,
        outH,
        fps: targetExportFps,
      });
      const allVideoLayerFilters = [...fxFilters, ...effectLayerFilters, ...videoTransformFilters];
      const fxChain = allVideoLayerFilters.length > 0 ? `,${allVideoLayerFilters.join(",")}` : "";
      const hookDrawboxSuffix = (() => {
        if (!hasHookBanner || resolvedHookBanner.animation !== "none") return "";
        const win = getGamingHookBannerWindow(resolvedHookBanner, clipDur);
        if (win.end - win.start < 0.05) return "";
        const ghMetrics = computeGamingHookBannerMetrics({
          width: outW,
          height: outH,
          cfg: resolvedHookBanner,
        });
        const rawX = Math.round(ghMetrics.bannerX);
        const rawY = Math.round(ghMetrics.bannerY);
        const clipX = Math.max(0, Math.min(outW, rawX));
        const clipY = Math.max(0, Math.min(outH, rawY));
        const clipR = Math.max(0, Math.min(outW, rawX + Math.round(ghMetrics.bannerW)));
        const clipB = Math.max(0, Math.min(outH, rawY + Math.round(ghMetrics.bannerH)));
        const boxW = clipR - clipX;
        const boxH = clipB - clipY;
        if (boxW <= 0 || boxH <= 0) return "";
        const bgHex = resolvedHookBanner.backgroundColor.replace(/^#/, "0x");
        return `,drawbox=x=${clipX}:y=${clipY}:w=${boxW}:h=${boxH}:color=${bgHex}@1.0:t=fill:enable='between(t,${win.start.toFixed(3)},${win.end.toFixed(3)})'`;
      })();
      const subSuffix = escapedAss
        ? `,ass='${escapedAss}'${escapedFontsDir ? `:fontsdir='${escapedFontsDir}'` : ""}`
        : "";

      const buildHammerOverlayStage = (inLabel: string, outLabel: string): string => {
        if (!useHammerOverlay || hammerInputIdx < 0) return "";
        const uniqueSizes = Array.from(new Set(hammerWindows.map((hw) => hw.sizePx)));
        if (uniqueSizes.length <= 1) {
          const refWin = hammerWindows[0];
          const alphaTerms = hammerWindows.map((hw) => {
            const inSpan = Math.max(0.04, hw.fadeInEnd - hw.fadeInStart);
            const outSpan = Math.max(0.04, hw.fadeOutEnd - hw.fadeOutStart);
            return `if(between(T\\,${hw.fadeInStart.toFixed(3)}\\,${hw.fadeOutEnd.toFixed(3)})\\,min(1\\,max(0\\,(T-${hw.fadeInStart.toFixed(3)})/${inSpan.toFixed(3)}))*min(1\\,max(0\\,(${hw.fadeOutEnd.toFixed(3)}-T)/${outSpan.toFixed(3)}))\\,0)`;
          });
          const alphaExpr =
            alphaTerms.length === 1 ? alphaTerms[0] : `min(1\\,${alphaTerms.join("+")})`;
          const xTerms =
            hammerWindows.length <= 1
              ? `${refWin.x}`
              : hammerWindows
                  .slice(1)
                  .reduce(
                    (acc, hw) =>
                      `if(between(t\\,${hw.fadeInStart.toFixed(3)}\\,${hw.fadeOutEnd.toFixed(3)})\\,${hw.x}\\,${acc})`,
                    `${refWin.x}`
                  );
          const yTerms =
            hammerWindows.length <= 1
              ? `${refWin.y}`
              : hammerWindows
                  .slice(1)
                  .reduce(
                    (acc, hw) =>
                      `if(between(t\\,${hw.fadeInStart.toFixed(3)}\\,${hw.fadeOutEnd.toFixed(3)})\\,${hw.y}\\,${acc})`,
                    `${refWin.y}`
                  );
          const enableExpr = hammerWindows
            .map((hw) => `between(t\\,${hw.fadeInStart.toFixed(3)}\\,${hw.fadeOutEnd.toFixed(3)})`)
            .join("+");
          return `;[${hammerInputIdx}:v]fps=${targetExportFps},setpts=PTS-STARTPTS,scale=${refWin.sizePx}:${refWin.sizePx},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*(${alphaExpr})'[hm_ov];[${inLabel}][hm_ov]overlay=x='${xTerms}':y='${yTerms}':enable='${enableExpr}':eof_action=pass,format=yuv420p[${outLabel}]`;
        }

        // Per-size hammer branches when beat lines wrap differently and change hammer scale
        const splitLabels = uniqueSizes.map((_, i) => `[hm_src_${i}]`).join("");
        const parts: string[] = [
          `[${hammerInputIdx}:v]fps=${targetExportFps},setpts=PTS-STARTPTS,split=${uniqueSizes.length}${splitLabels}`,
        ];
        let prevStage = inLabel;
        uniqueSizes.forEach((sz, idx) => {
          const wins = hammerWindows.filter((hw) => hw.sizePx === sz);
          const alphaTerms = wins.map((hw) => {
            const inSpan = Math.max(0.04, hw.fadeInEnd - hw.fadeInStart);
            const outSpan = Math.max(0.04, hw.fadeOutEnd - hw.fadeOutStart);
            return `if(between(T\\,${hw.fadeInStart.toFixed(3)}\\,${hw.fadeOutEnd.toFixed(3)})\\,min(1\\,max(0\\,(T-${hw.fadeInStart.toFixed(3)})/${inSpan.toFixed(3)}))*min(1\\,max(0\\,(${hw.fadeOutEnd.toFixed(3)}-T)/${outSpan.toFixed(3)}))\\,0)`;
          });
          const alphaExpr =
            alphaTerms.length === 1 ? alphaTerms[0] : `min(1\\,${alphaTerms.join("+")})`;
          const xTerms =
            wins.length <= 1
              ? `${wins[0].x}`
              : wins
                  .slice(1)
                  .reduce(
                    (acc, hw) =>
                      `if(between(t\\,${hw.fadeInStart.toFixed(3)}\\,${hw.fadeOutEnd.toFixed(3)})\\,${hw.x}\\,${acc})`,
                    `${wins[0].x}`
                  );
          const yTerms =
            wins.length <= 1
              ? `${wins[0].y}`
              : wins
                  .slice(1)
                  .reduce(
                    (acc, hw) =>
                      `if(between(t\\,${hw.fadeInStart.toFixed(3)}\\,${hw.fadeOutEnd.toFixed(3)})\\,${hw.y}\\,${acc})`,
                    `${wins[0].y}`
                  );
          const enableExpr = wins
            .map((hw) => `between(t\\,${hw.fadeInStart.toFixed(3)}\\,${hw.fadeOutEnd.toFixed(3)})`)
            .join("+");
          const nextStage = idx === uniqueSizes.length - 1 ? outLabel : `vhm_s_${idx}`;
          parts.push(
            `[hm_src_${idx}]scale=${sz}:${sz},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*(${alphaExpr})'[hm_ov_${idx}]`
          );
          parts.push(
            `[${prevStage}][hm_ov_${idx}]overlay=x='${xTerms}':y='${yTerms}':enable='${enableExpr}':eof_action=pass,format=yuv420p[${nextStage}]`
          );
          prevStage = nextStage;
        });
        return `;${parts.join(";")}`;
      };

      const buildSkullOverlayStage = (inLabel: string, outLabel: string): string => {
        if (!useSkullOverlay || skullInputIdx < 0 || !skullTimingExport?.active) return "";
        const metrics = computeSkullMetrics(outW, outH, resolvedSkullExport);
        const fitScale = metrics.boxSizePx / Math.max(1, Math.max(skullNatW, skullNatH));
        const baseW = even(Math.max(16, Math.round(skullNatW * fitScale)));
        const baseH = even(Math.max(16, Math.round(skullNatH * fitScale)));

        const shadowPad =
          metrics.shadowAlpha > 0.02
            ? Math.ceil(metrics.shadowBlurPx * 2.2 + Math.abs(metrics.shadowOffYPx))
            : 0;
        const glowPad =
          metrics.glowOuterAlpha > 0.02 ? Math.ceil(metrics.glowOuterPx * 2.1) : 0;
        const padPx = even(Math.max(16, Math.min(260, Math.max(shadowPad, glowPad))));
        const canvasW = baseW + padPx * 2;
        const canvasH = baseH + padPx * 2;

        const hasShadow = metrics.shadowAlpha > 0.02 && metrics.shadowBlurPx > 0.4;
        const hasGlow = metrics.glowOuterAlpha > 0.02 && metrics.glowOuterPx > 0.4;
        const glowRgb = hexToRgbTuple(metrics.glowColorHex);

        const branchCount = 1 + (hasShadow ? 1 : 0) + (hasGlow ? 1 : 0);
        const parts: string[] = [];
        const basePrep = `[${skullInputIdx}:v]scale=${baseW}:${baseH}:flags=lanczos,format=rgba,pad=w=${canvasW}:h=${canvasH}:x=${padPx}:y=${padPx}:color=0x00000000`;

        if (branchCount === 1) {
          parts.push(`${basePrep}[sk_comp]`);
        } else {
          const splitTags = [
            ...(hasShadow ? ["[sk_s0]"] : []),
            ...(hasGlow ? ["[sk_g0]"] : []),
            "[sk_m0]",
          ].join("");
          parts.push(`${basePrep},split=${branchCount}${splitTags}`);
          parts.push(`color=c=0x00000000:s=${canvasW}x${canvasH}:d=0.04,format=rgba[sk_blank]`);
          let compCur = "sk_blank";
          if (hasShadow) {
            const shSigma = Math.max(0.8, metrics.shadowBlurPx * 0.55).toFixed(2);
            const shOffY = Math.round(metrics.shadowOffYPx);
            parts.push(
              `[sk_s0]geq=r=0:g=0:b=0:a='alpha(X,Y)*${metrics.shadowAlpha.toFixed(3)}',gblur=sigma=${shSigma}[sk_shad]`,
              `[${compCur}][sk_shad]overlay=0:${shOffY}:format=rgb:shortest=1[sk_c1]`
            );
            compCur = "sk_c1";
          }
          if (hasGlow) {
            const glSigma = Math.max(1.2, metrics.glowOuterPx * 0.45).toFixed(2);
            const glAlpha = clamp(metrics.glowOuterAlpha * 1.15, 0.05, 0.92).toFixed(3);
            parts.push(
              `[sk_g0]geq=r=${glowRgb.r}:g=${glowRgb.g}:b=${glowRgb.b}:a='alpha(X,Y)*${glAlpha}',gblur=sigma=${glSigma}[sk_glow]`,
              `[${compCur}][sk_glow]overlay=0:0:format=rgb:shortest=1[sk_c2]`
            );
            compCur = "sk_c2";
          }
          parts.push(`[${compCur}][sk_m0]overlay=0:0:format=rgb:shortest=1[sk_comp]`);
        }

        const opacityFilter =
          resolvedSkullExport.opacity < 0.995
            ? `,colorchannelmixer=aa=${resolvedSkullExport.opacity.toFixed(3)}`
            : "";

        const hasRot = Math.abs(resolvedSkullExport.rotation) > 0.1;
        const rotRad = (resolvedSkullExport.rotation * Math.PI) / 180;
        const rotW = hasRot
          ? even(Math.max(16, Math.ceil(Math.abs(canvasW * Math.cos(rotRad)) + Math.abs(canvasH * Math.sin(rotRad)))))
          : canvasW;
        const rotH = hasRot
          ? even(Math.max(16, Math.ceil(Math.abs(canvasW * Math.sin(rotRad)) + Math.abs(canvasH * Math.cos(rotRad)))))
          : canvasH;
        const rotFilter = hasRot
          ? `,rotate=${rotRad.toFixed(4)}:c=0x00000000:ow=${rotW}:oh=${rotH}`
          : "";

        const revStart = skullTimingExport.revealStartSec;
        const revFadeDur = Math.max(
          0.04,
          skullTimingExport.revealFadeEndSec - skullTimingExport.revealStartSec
        );
        const revDur = Math.max(
          0.06,
          skullTimingExport.revealEndSec - skullTimingExport.revealStartSec
        );
        const revStartStr = revStart.toFixed(3);
        const revDurStr = revDur.toFixed(3);
        const revMidLocalStr = (revDur * 0.52).toFixed(3);
        const tailDur = Math.max(0.08, clipDur - revStart + 0.12);

        // Local timeline (t=0 corresponds to revStart on the main clip) so FFmpeg only animates the ending tail
        const scaleFactorExpr = `if(lt(t\\,${revDurStr})\\,1+1.35*pow(1-t/${revDurStr}\\,3)\\,1)`;
        const wAnimExpr = `max(32\\,trunc(${rotW}*(${scaleFactorExpr})/2)*2)`;
        const hAnimExpr = `max(32\\,trunc(${rotH}*(${scaleFactorExpr})/2)*2)`;

        // Soft reveal blur clearing into crisp focus as sticker settles
        const revBlur1 = Math.max(2, Math.round((Math.min(outW, outH) / 1080) * 6));
        const revBlur2 = Math.max(1, Math.round((Math.min(outW, outH) / 1080) * 3));

        // Pad per-frame into a constant-size transparent canvas so FFmpeg overlay never caches stale t=0 w/h offsets
        const maxCanvasW = even(Math.max(outW, Math.ceil(rotW * 2.4) + 16));
        const maxCanvasH = even(Math.max(outH, Math.ceil(rotH * 2.4) + 16));
        const xStaticOverlay = Math.round(outW * (resolvedSkullExport.xPct / 100) - maxCanvasW / 2);
        const yStaticOverlay = Math.round(outH * (resolvedSkullExport.yPct / 100) - maxCanvasH / 2);

        parts.push(
          `[sk_comp]format=rgba${opacityFilter}${rotFilter},loop=-1:size=1:start=0,fps=${targetExportFps},trim=duration=${tailDur.toFixed(3)},setpts=PTS-STARTPTS,scale=w='${wAnimExpr}':h='${hAnimExpr}':eval=frame,format=rgba,avgblur=sizeX=${revBlur1}:sizeY=${revBlur1}:enable='between(t,0,${revMidLocalStr})',avgblur=sizeX=${revBlur2}:sizeY=${revBlur2}:enable='between(t,${revMidLocalStr},${revDurStr})',pad=w=${maxCanvasW}:h=${maxCanvasH}:x='(${maxCanvasW}-iw)/2':y='(${maxCanvasH}-ih)/2':color=0x00000000:eval=frame,fade=t=in:st=0:d=${revFadeDur.toFixed(3)}:alpha=1,setpts=PTS+${revStartStr}/TB[sk_anim]`,
          `[${inLabel}][sk_anim]overlay=x=${xStaticOverlay}:y=${yStaticOverlay}:enable='gte(t,${revStartStr})':eof_action=pass,format=yuv420p[${outLabel}]`
        );
        return `;${parts.join(";")}`;
      };

      const skullBlackoutSuffix =
        endingEffect === "skull" && skullTimingExport?.active
          ? `,fade=t=out:st=${skullTimingExport.fadeStartSec.toFixed(3)}:d=${Math.max(
              0.1,
              skullTimingExport.endSec - skullTimingExport.fadeStartSec
            ).toFixed(3)}:color=black`
          : "";

      const useSkullStage2Filters =
        endingEffect === "skull" && Boolean(skullTimingExport?.active);
      const hasAnyVideoOverlay = Boolean(
        (wmPath && wmInputIdx >= 0 && safeWatermark) ||
          (sigPath && sigInputIdx >= 0 && safeSignature) ||
          useHammerOverlay ||
          useSkullOverlay ||
          useSkullStage2Filters
      );
      const applyWatermarkAndSubs = (baseChainWithOutLabel: string, baseLabel: string): string => {
        if (!hasAnyVideoOverlay) {
          return `${baseChainWithOutLabel}`;
        }
        let chain = baseChainWithOutLabel;
        let curLabel = baseLabel;
        if (wmPath && wmInputIdx >= 0 && safeWatermark) {
          const wmW = even(clamp(Math.round(outW * 0.18 * safeWatermark.scale), 16, Math.round(outW * 0.92)));
          const { xPct, yPct } = resolveWatermarkCoords(safeWatermark);
          const overlayCoords = `x=(W-w)*${(xPct / 100).toFixed(4)}:y=(H-h)*${(yPct / 100).toFixed(4)}`;
          const alphaFilter =
            safeWatermark.opacity < 0.99
              ? `,format=rgba,colorchannelmixer=aa=${safeWatermark.opacity.toFixed(2)}`
              : ",format=rgba";
          chain = `${chain};[${wmInputIdx}:v]scale=${wmW}:-1${alphaFilter}[wm];[${curLabel}][wm]overlay=${overlayCoords},format=yuv420p[vwm]`;
          curLabel = "vwm";
        }
        if (sigPath && sigInputIdx >= 0 && safeSignature) {
          const sigW = even(clamp(Math.round(outW * 0.22 * (safeSignature.scale ?? 1)), 24, Math.round(outW * 0.72)));
          const { xPct, yPct } = resolveSignatureCoordsPct(safeSignature);
          const sigStart = clamp(Number(safeSignature.startTime ?? 0), 0, Math.max(0, clipDur - 0.1));
          const sigEnd =
            !safeSignature.duration || safeSignature.duration <= 0
              ? clipDur
              : Math.min(clipDur, sigStart + Math.max(0.2, safeSignature.duration));
          const enableExpr =
            sigStart > 0.01 || (safeSignature.duration && safeSignature.duration > 0)
              ? `:enable='between(t\\,${sigStart.toFixed(2)}\\,${sigEnd.toFixed(2)})'`
              : "";
          const overlayCoords = `x=(W-w)*${(xPct / 100).toFixed(4)}:y=(H-h)*${(yPct / 100).toFixed(4)}${enableExpr}`;
          const sigOpacity = clamp(Number(safeSignature.opacity ?? 0.85), 0.1, 1.0);
          const alphaFilter =
            sigOpacity < 0.99
              ? `,format=rgba,colorchannelmixer=aa=${sigOpacity.toFixed(2)}`
              : ",format=rgba";
          chain = `${chain};[${sigInputIdx}:v]scale=${sigW}:-1${alphaFilter}[sig];[${curLabel}][sig]overlay=${overlayCoords},format=yuv420p[vsig]`;
          curLabel = "vsig";
        }
        if (useHammerOverlay) {
          chain = `${chain}${buildHammerOverlayStage(curLabel, "vhm")}`;
          curLabel = "vhm";
        }
        if (hookDrawboxSuffix || subSuffix) {
          chain = `${chain};[${curLabel}]format=yuv420p${hookDrawboxSuffix}${subSuffix}[vpre]`;
          curLabel = "vpre";
        }
        if (useSkullStage2Filters) {
          const s2Filters = buildSkullStage2FlashAndBlurFilters({
            outW,
            outH,
            clipDur,
            endingEffect,
            skullConfig,
          });
          if (s2Filters.length > 0) {
            chain = `${chain};[${curLabel}]format=yuv420p,${s2Filters.join(",")}[vs2]`;
            curLabel = "vs2";
          }
        }
        if (useSkullOverlay) {
          chain = `${chain}${buildSkullOverlayStage(curLabel, "vsk")}`;
          curLabel = "vsk";
        }
        return `${chain};[${curLabel}]format=yuv420p${skullBlackoutSuffix}[vout]`;
      };

      const needsEarlyFpsCap = (project.fps || 30) > 62;
      const trim0 = needsEarlyFpsCap
        ? `trim=start=${fineSeek.toFixed(3)}:duration=${clipDur.toFixed(3)},fps=${targetExportFps},setpts=PTS-STARTPTS`
        : `trim=start=${fineSeek.toFixed(3)}:duration=${clipDur.toFixed(3)},setpts=PTS-STARTPTS`;
      const atrim0 = `atrim=start=${fineSeek.toFixed(3)}:duration=${clipDur.toFixed(3)},asetpts=PTS-STARTPTS`;

      const buildPaneZoomSuffix = (pane: "top" | "bottom", paneW: number, paneH: number): string => {
        if (!Array.isArray(aiEditDecisions)) return "";
        const paneDecs = aiEditDecisions
          .filter(
            (d) =>
              d &&
              d.enabled !== false &&
              d.targetPane === pane &&
              (d.type === "zoom" || d.type === "punch-in" || d.type === "reaction" || d.type === "crop") &&
              typeof d.zoomScale === "number" &&
              d.zoomScale > 1.01
          )
          .map((d) => ({
            s: Math.max(0, Number(d.startTime) - safeStart),
            e: Math.min(clipDur, Math.max(0.15, Number(d.endTime) - safeStart)),
            delta: clamp(Number(d.zoomScale), 1, 2.35) - 1,
          }))
          .filter((x) => x.e > x.s);
        if (paneDecs.length === 0) return "";
        const zTerms = paneDecs
          .slice(0, 6)
          .map(
            (w) =>
              `${w.delta.toFixed(3)}*between(it\\,${w.s.toFixed(2)}\\,${w.e.toFixed(2)})*min(1\\,max(0\\,(it-${w.s.toFixed(2)})/0.12))*min(1\\,max(0\\,(${w.e.toFixed(2)}-it)/0.16))`
          )
          .join("+");
        return `,fps=${targetExportFps},zoompan=z='min(2.35\\,1+${zTerms})':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${paneW}x${paneH}:fps=${targetExportFps},setpts=PTS-STARTPTS`;
      };

      // Mid-clip framing mode switch (e.g., split <-> fill facecam punch-in; disabled when Whole Video 'fit' mode is explicitly active)
      const altFramingDecision =
        cropMode !== "fit" && Array.isArray(aiEditDecisions)
          ? aiEditDecisions.find(
              (d) =>
                d &&
                d.enabled !== false &&
                d.endTime > safeStart &&
                d.startTime < safeEnd &&
                ((d.cropMode && d.cropMode !== cropMode) ||
                  (d.type === "split-screen" && cropMode !== "split"))
            )
          : undefined;

      const hasSourceVideo = project.hasVideo !== false && project.width > 0 && project.height > 0;
      const srcVideoW = hasSourceVideo ? project.width : outW;
      const srcVideoH = hasSourceVideo ? project.height : outH;
      const baseVideoChain = hasSourceVideo
        ? `[0:v]${trim0}`
        : `color=c=0x090D11:s=${outW}x${outH}:r=${targetExportFps}:d=${clipDur.toFixed(3)},format=yuv420p`;

      let videoFilterGraph = "";
      let useSimpleVf = false;
      let simpleVfStr = "";

      if (altFramingDecision && hasSourceVideo) {
        const altMode = altFramingDecision.cropMode || "split";
        const altWindows = aiEditDecisions
          .filter(
            (d) =>
              d &&
              d.enabled !== false &&
              d.endTime > safeStart &&
              d.startTime < safeEnd &&
              ((d.cropMode && d.cropMode === altMode) ||
                (altMode === "split" && d.type === "split-screen"))
          )
          .map((d) => {
            const s = Math.max(0, Number(d.startTime) - safeStart);
            const e = Math.min(clipDur, Math.max(s + 0.1, Number(d.endTime) - safeStart));
            return `between(t\\,${s.toFixed(2)}\\,${e.toFixed(2)})`;
          });
        const altEnableExpr = altWindows.slice(0, 6).join("+") || "0";

        let mainFramingChain = "";
        if (cropMode === "split") {
          const topH = even(clamp(outH * safeSplitRatio, 120, outH - 120));
          const botH = outH - topH;
          const topCropFilter =
            computeRegionCropFilter(srcVideoW, srcVideoH, outW, topH, splitTopCrop) +
            buildPaneZoomSuffix("top", outW, topH);
          const botCropFilter =
            computeRegionCropFilter(srcVideoW, srcVideoH, outW, botH, splitBottomCrop) +
            buildPaneZoomSuffix("bottom", outW, botH);
          const dividerFilter =
            splitDivider !== false ? `,drawbox=x=0:y=${Math.max(0, topH - 3)}:w=${outW}:h=6:color=0x090D11@0.92:t=fill` : "";
          mainFramingChain = `[main_raw]split=2[top_src][bot_src];[top_src]${topCropFilter}[top];[bot_src]${botCropFilter}[bot];[top][bot]vstack=inputs=2${dividerFilter}[vmain]`;
        } else if (cropMode === "fit") {
          const { bgFilter, fgScale, overlayX, overlayY } = computeFitOverlayFilter(
            srcVideoW,
            srcVideoH,
            outW,
            outH,
            safeVideoZoom,
            safeFocusX,
            safeFocusY
          );
          mainFramingChain = `[main_raw]split=2[bg_src][fg_src];[bg_src]${bgFilter}[bg];[fg_src]${fgScale}[fg];[bg][fg]overlay=${overlayX}:${overlayY},format=yuv420p[vmain]`;
        } else {
          const cropFilter = computeDynamicFillCropFilter({
            srcW: srcVideoW,
            srcH: srcVideoH,
            outW,
            outH,
            defaultFocusX: safeFocusX,
            defaultFocusY: safeFocusY,
            videoZoom: safeVideoZoom,
            clipStart: safeStart,
            clipDur,
            aiEditDecisions,
          });
          mainFramingChain = `[main_raw]${cropFilter}[vmain]`;
        }

        let altFramingChain = "";
        if (altMode === "split") {
          const altRatio = clamp(Number(altFramingDecision.splitRatio ?? safeSplitRatio), 0.25, 0.75);
          const topH = even(clamp(outH * altRatio, 120, outH - 120));
          const botH = outH - topH;
          const topCropFilter =
            computeRegionCropFilter(srcVideoW, srcVideoH, outW, topH, splitTopCrop) +
            buildPaneZoomSuffix("top", outW, topH);
          const botCropFilter =
            computeRegionCropFilter(srcVideoW, srcVideoH, outW, botH, splitBottomCrop) +
            buildPaneZoomSuffix("bottom", outW, botH);
          const dividerFilter =
            splitDivider !== false ? `,drawbox=x=0:y=${Math.max(0, topH - 3)}:w=${outW}:h=6:color=0x090D11@0.92:t=fill` : "";
          altFramingChain = `[alt_raw]split=2[atop_src][abot_src];[atop_src]${topCropFilter}[atop];[abot_src]${botCropFilter}[abot];[atop][abot]vstack=inputs=2${dividerFilter}[valt]`;
        } else if (altMode === "fit") {
          const { bgFilter, fgScale, overlayX, overlayY } = computeFitOverlayFilter(
            srcVideoW,
            srcVideoH,
            outW,
            outH,
            safeVideoZoom,
            safeFocusX,
            safeFocusY
          );
          altFramingChain = `[alt_raw]split=2[abg_src][afg_src];[abg_src]${bgFilter}[abg];[afg_src]${fgScale}[afg];[abg][afg]overlay=${overlayX}:${overlayY},format=yuv420p[valt]`;
        } else {
          const altFocusX = clamp(Number(altFramingDecision.targetX ?? safeFocusX), 0, 1);
          const altFocusY = clamp(Number(altFramingDecision.targetY ?? safeFocusY), 0, 1);
          const altCropFilter = computeFillCropFilter(
            srcVideoW,
            srcVideoH,
            outW,
            outH,
            altFocusX,
            "bicubic",
            altFocusY,
            safeVideoZoom
          );
          altFramingChain = `[alt_raw]${altCropFilter}[valt]`;
        }

        const compositeChain = `${baseVideoChain},split=2[main_raw][alt_raw];${mainFramingChain};${altFramingChain};[vmain][valt]overlay=0:0:enable='${altEnableExpr}'${fxChain}`;
        if (hasAnyVideoOverlay) {
          videoFilterGraph = applyWatermarkAndSubs(`${compositeChain}[vbase]`, "vbase");
        } else {
          videoFilterGraph = `${compositeChain}${hookDrawboxSuffix}${subSuffix}[vout]`;
        }
      } else if (cropMode === "split" && hasSourceVideo) {
        const refScale = outW / 1080;
        const safeSplitDir = sanitizeSplitDirection(splitDirection, "top-bottom");
        const scaledSpacing = Math.round(clamp(Number(splitSpacing ?? 0), 0, 40) * refScale);
        const safeFacecamSize = clamp(Number(facecamSize ?? 1), 0.4, 1);
        const scaledBorderW = Math.round(clamp(Number(facecamBorderWidth ?? 0), 0, 16) * refScale);
        const safeBorderColorHex = sanitizeHexColor(facecamBorderColor, "#ffffff").replace("#", "0x");
        const scaledRadius = Math.round(clamp(Number(facecamCornerRadius ?? 0), 0, 48) * refScale);

        const safeMainScreenSize = clamp(Number(mainScreenSize ?? 1), 0.3, 1);
        const safeMainScreenFit: "cover" | "contain" =
          mainScreenFit === "contain" ? "contain" : "cover";
        const safeMainScreenY = clamp(Number(mainScreenY ?? 50), 0, 100);
        const botSrcW = hasSecondaryInput && secondaryProj ? secondaryProj.width : srcVideoW;
        const botSrcH = hasSecondaryInput && secondaryProj ? secondaryProj.height : srcVideoH;
        const geom = computeSplitLayoutGeometry({
          stageW: outW,
          stageH: outH,
          splitDirection: safeSplitDir,
          splitRatio: safeSplitRatio,
          splitSpacing: scaledSpacing,
          splitDivider: splitDivider !== false,
          facecamSize: safeFacecamSize,
          facecamCircleX: typeof facecamCircleX === "number" ? facecamCircleX : undefined,
          facecamCircleY: typeof facecamCircleY === "number" ? facecamCircleY : undefined,
          facecamCircleSize: typeof facecamCircleSize === "number" ? facecamCircleSize : undefined,
          mainScreenSize: safeMainScreenSize,
          mainScreenFit: safeMainScreenFit,
          mainScreenY: safeMainScreenY,
          sourceAR: botSrcW / Math.max(1, botSrcH),
        });

        const fcW = even(Math.max(32, geom.facecamContent.w));
        const fcH = even(Math.max(32, geom.facecamContent.h));
        const gpW = even(Math.max(32, geom.gameplayContent.w));
        const gpH = even(Math.max(32, geom.gameplayContent.h));
        const gpX = Math.max(0, Math.min(outW - gpW, geom.gameplayContent.x));
        const gpY = Math.max(0, Math.min(outH - gpH, geom.gameplayContent.y));

        const midTime = safeStart + clipDur * 0.5;
        const effectiveFacecamCrop =
          Array.isArray(facecamKeyframes) && facecamKeyframes.length > 0
            ? interpolateFacecamKeyframe(facecamKeyframes, midTime, splitTopCrop)
            : splitTopCrop;

        const fcBaseCropFilter =
          computeRegionCropFilter(srcVideoW, srcVideoH, fcW, fcH, effectiveFacecamCrop) +
          buildPaneZoomSuffix("top", fcW, fcH);

        const circleMaskExpr = (diameterPx: number) => {
          const r = diameterPx / 2;
          return `,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='clip((${r.toFixed(2)}+0.75-hypot(X-${r.toFixed(2)},Y-${r.toFixed(2)}))*170,0,255)'`;
        };

        const roundedMaskExpr = (rad: number, _bwOffset = 0) => {
          if (rad <= 0) return "";
          const r = rad;
          return `,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(X,${r})*lt(Y,${r}),if(lte(hypot(${r}-X,${r}-Y),${r}),255,0),if(gt(X,W-${r})*lt(Y,${r}),if(lte(hypot(X-(W-${r}),${r}-Y),${r}),255,0),if(lt(X,${r})*gt(Y,H-${r}),if(lte(hypot(${r}-X,Y-(H-${r})),${r}),255,0),if(gt(X,W-${r})*gt(Y,H-${r}),if(lte(hypot(X-(W-${r}),Y-(H-${r})),${r}),255,0),255))))'`;
        };

        const gpCropFilter =
          computeRegionCropFilter(botSrcW, botSrcH, gpW, gpH, splitBottomCrop) +
          buildPaneZoomSuffix("bottom", gpW, gpH);

        const mainScreenShrunkOrContained =
          safeMainScreenSize < 0.99 || safeMainScreenFit === "contain";
        const maxRadius = geom.isCircle
          ? Math.floor(Math.min(fcW, fcH) / 2)
          : Math.min(scaledRadius, Math.floor(Math.min(fcW, fcH) / 2) - 2);
        const needAlphaComposite =
          geom.isCircle ||
          mainScreenShrunkOrContained ||
          maxRadius > 0 ||
          scaledBorderW > 0 ||
          geom.gap > 0 ||
          safeFacecamSize < 0.99 ||
          geom.isHorizontal ||
          !geom.facecamFirst;

        if (!needAlphaComposite && safeSplitDir === "top-bottom") {
          const dividerFilter =
            splitDivider !== false
              ? `,drawbox=x=0:y=${Math.max(0, geom.facecamSlot.h - 3)}:w=${outW}:h=6:color=0x090D11@0.92:t=fill`
              : "";
          if (hasSecondaryInput && secondaryProj) {
            const splitFps = targetExportFps;
            const chain = `${baseVideoChain},fps=${splitFps},${fcBaseCropFilter}[top];[1:v]trim=duration=${clipDur.toFixed(3)},setpts=PTS-STARTPTS,fps=${splitFps},${gpCropFilter}[bot];[top][bot]vstack=inputs=2${dividerFilter}${fxChain}`;
            videoFilterGraph = hasAnyVideoOverlay
              ? applyWatermarkAndSubs(`${chain}[vbase]`, "vbase")
              : `${chain}${hookDrawboxSuffix}${subSuffix}[vout]`;
          } else {
            const chain = `${baseVideoChain},split=2[top_src][bot_src];[top_src]${fcBaseCropFilter}[top];[bot_src]${gpCropFilter}[bot];[top][bot]vstack=inputs=2${dividerFilter}${fxChain}`;
            videoFilterGraph = hasAnyVideoOverlay
              ? applyWatermarkAndSubs(`${chain}[vbase]`, "vbase")
              : `${chain}${hookDrawboxSuffix}${subSuffix}[vout]`;
          }
        } else {
          // Generalized 4-direction layout + floating circle facecam + blurred/dark matte background + border stroke
          const loopFrameCount = Math.max(2, Math.ceil(clipDur * targetExportFps) + 4);
          const circleAlphaMaskChain = (diameterPx: number) => {
            const r = diameterPx / 2;
            const d = even(diameterPx);
            return `color=c=black:s=${d}x${d}:r=${targetExportFps}:d=0.05,trim=end_frame=1,format=gray,geq=lum='clip((${r.toFixed(2)}+0.75-hypot(X-${r.toFixed(2)},Y-${r.toFixed(2)}))*170,0,255)',loop=loop=${loopFrameCount}:size=1:start=0,setpts=PTS-STARTPTS`;
          };
          const fcFilter = `${fcBaseCropFilter}${maxRadius > 0 ? roundedMaskExpr(maxRadius) : ""}`;
          const needsBgBlur =
            mainScreenShrunkOrContained ||
            (!geom.isCircle && (geom.gap > 0 || safeFacecamSize < 0.99));
          const matteChain = needsBgBlur
            ? `[bg_src]${computeFillCropFilter(srcVideoW, srcVideoH, outW, outH, 0.5, "fast_bilinear", 0.5, 1.1)},boxblur=28:4,colorchannelmixer=rr=0.75:gg=0.75:bb=0.75,setsar=1[canvas_bg]`
            : `color=c=0x090D11:s=${outW}x${outH}:r=${targetExportFps}:d=${clipDur.toFixed(3)},format=yuv420p[canvas_bg]`;

          const dividerDraw = geom.divider
            ? `,drawbox=x=${geom.divider.x}:y=${geom.divider.y}:w=${geom.divider.w}:h=${geom.divider.h}:color=0x090D11@0.92:t=fill`
            : "";

          let fcBuildChain = "";
          const fcX = geom.facecamContent.x;
          const fcY = geom.facecamContent.y;
          if (scaledBorderW > 0) {
            // Match CSS `box-sizing: border-box`: border sits INSIDE fcW x fcH
            const bw = Math.min(scaledBorderW, Math.max(1, Math.floor(Math.min(fcW, fcH) / 4)));
            const innerW = even(Math.max(16, fcW - bw * 2));
            const innerH = even(Math.max(16, fcH - bw * 2));
            const innerRad = maxRadius > 0 ? Math.max(0, maxRadius - bw) : 0;
            const innerBaseCrop =
              computeRegionCropFilter(srcVideoW, srcVideoH, innerW, innerH, effectiveFacecamCrop) +
              buildPaneZoomSuffix("top", innerW, innerH);
            const innerFilter = `${innerBaseCrop}${innerRad > 0 ? roundedMaskExpr(innerRad) : ""}`;
            const innerChain = geom.isCircle
              ? `${circleAlphaMaskChain(Math.min(innerW, innerH))}[fc_mask];` +
                `[top_src]${innerBaseCrop},format=yuva420p[fc_raw];` +
                `[fc_raw][fc_mask]alphamerge[fc_inner]`
              : `[top_src]${innerFilter}[fc_inner]`;
            const borderChain = geom.isCircle
              ? `color=c=${safeBorderColorHex}:s=${fcW}x${fcH}:r=${targetExportFps}:d=0.05,trim=end_frame=1${circleMaskExpr(Math.min(fcW, fcH))},loop=loop=${loopFrameCount}:size=1:start=0,setpts=PTS-STARTPTS[fc_border]`
              : `color=c=${safeBorderColorHex}:s=${fcW}x${fcH}:r=${targetExportFps}:d=${clipDur.toFixed(3)}${maxRadius > 0 ? roundedMaskExpr(maxRadius) : ",format=rgba"}[fc_border]`;
            const insetX = Math.round((fcW - innerW) / 2);
            const insetY = Math.round((fcH - innerH) / 2);
            fcBuildChain =
              `${innerChain};` +
              `${borderChain};` +
              `[fc_border][fc_inner]overlay=${insetX}:${insetY}:shortest=1[fc_final]`;
          } else {
            fcBuildChain = geom.isCircle
              ? `${circleAlphaMaskChain(Math.min(fcW, fcH))}[fc_mask];` +
                `[top_src]${fcBaseCropFilter},format=yuva420p[fc_raw];` +
                `[fc_raw][fc_mask]alphamerge[fc_final]`
              : `[top_src]${fcFilter}[fc_final]`;
          }

          const splitInputs = hasSecondaryInput && secondaryProj
            ? (needsBgBlur ? `${baseVideoChain},fps=${targetExportFps},split=2[bg_src][top_src];[1:v]trim=duration=${clipDur.toFixed(3)},setpts=PTS-STARTPTS,fps=${targetExportFps}[bot_src];` : `${baseVideoChain},fps=${targetExportFps}[top_src];[1:v]trim=duration=${clipDur.toFixed(3)},setpts=PTS-STARTPTS,fps=${targetExportFps}[bot_src];`)
            : (needsBgBlur ? `${baseVideoChain},split=3[bg_src][top_src][bot_src];` : `${baseVideoChain},split=2[top_src][bot_src];`);

          const composeChain =
            geom.isCircle && !mainScreenShrunkOrContained
              ? `${splitInputs}${fcBuildChain};[bot_src]${gpCropFilter}[gp_final];` +
                `[gp_final][fc_final]overlay=${fcX}:${fcY}:shortest=1,format=yuv420p${fxChain}`
              : `${splitInputs}${matteChain};${fcBuildChain};[bot_src]${gpCropFilter}[gp_final];` +
                `[canvas_bg][gp_final]overlay=${gpX}:${gpY}[s1];` +
                `[s1][fc_final]overlay=${fcX}:${fcY}:shortest=1,format=yuv420p${dividerDraw}${fxChain}`;

          videoFilterGraph = hasAnyVideoOverlay
            ? applyWatermarkAndSubs(`${composeChain}[vbase]`, "vbase")
            : `${composeChain}${hookDrawboxSuffix}${subSuffix}[vout]`;
        }
      } else if (cropMode === "fit" && hasSourceVideo) {
        const { bgFilter, fgScale, overlayX, overlayY } = computeFitOverlayFilter(
          srcVideoW,
          srcVideoH,
          outW,
          outH,
          safeVideoZoom,
          safeFocusX,
          safeFocusY
        );
        if (hasAnyVideoOverlay) {
          videoFilterGraph = applyWatermarkAndSubs(
            `${baseVideoChain},split=2[bg_src][fg_src];[bg_src]${bgFilter}[bg];[fg_src]${fgScale}[fg];[bg][fg]overlay=${overlayX}:${overlayY},format=yuv420p${fxChain}[vbase]`,
            "vbase"
          );
        } else {
          videoFilterGraph = `${baseVideoChain},split=2[bg_src][fg_src];[bg_src]${bgFilter}[bg];[fg_src]${fgScale}[fg];[bg][fg]overlay=${overlayX}:${overlayY},format=yuv420p${fxChain}${hookDrawboxSuffix}${subSuffix}[vout]`;
        }
      } else {
        const cropFilter = hasSourceVideo
          ? computeDynamicFillCropFilter({
              srcW: srcVideoW,
              srcH: srcVideoH,
              outW,
              outH,
              defaultFocusX: safeFocusX,
              defaultFocusY: safeFocusY,
              videoZoom: safeVideoZoom,
              clipStart: safeStart,
              clipDur,
              aiEditDecisions,
            })
          : "setsar=1";
        if (hasAnyVideoOverlay) {
          videoFilterGraph = applyWatermarkAndSubs(
            `${baseVideoChain},${cropFilter}${fxChain}[vbase]`,
            "vbase"
          );
        } else if (!hasSourceVideo) {
          videoFilterGraph = `${baseVideoChain},${cropFilter}${fxChain}${hookDrawboxSuffix}${subSuffix}[vout]`;
        } else {
          simpleVfStr = `${trim0},${cropFilter}${fxChain}${hookDrawboxSuffix}${subSuffix}`;
          useSimpleVf = true;
        }
      }

      const safeClipVol = clamp(typeof clipVolume === "number" ? clipVolume : 1, 0, 1.5);
      const safeFadeIn = clamp(typeof audioFadeInSec === "number" ? audioFadeInSec : 0, 0, 3);
      const safeFadeOut = clamp(typeof audioFadeOutSec === "number" ? audioFadeOutSec : 0, 0, 3);
      const safeNoiseReduction = normalizeUnitMixRatio(noiseReduction, 0);
      const safeVoiceDucking = normalizeUnitMixRatio(voiceDucking, 0.65);

      const voicePolishParts: string[] = [];
      if (safeNoiseReduction > 0.04) {
        const nfDb = -(12 + safeNoiseReduction * 26);
        voicePolishParts.push(`afftdn=nf=${nfDb.toFixed(1)}:nt=w`);
      }
      if (voiceEnhance) {
        voicePolishParts.push(
          "highpass=f=82",
          "lowpass=f=13800",
          "equalizer=f=220:t=q:w=1.2:g=-1.5",
          "equalizer=f=3200:t=q:w=1.1:g=2.8"
        );
      }
      if (autoLevelAudio) {
        voicePolishParts.push(
          "acompressor=threshold=-21dB:ratio=3.2:attack=12:release=140:makeup=2.2",
          "dynaudnorm=f=150:g=15:p=0.92"
        );
      }
      const voicePolishSuffix = voicePolishParts.length > 0 ? `,${voicePolishParts.join(",")}` : "";

      const clipVolSuffix = Math.abs(safeClipVol - 1) > 0.01 ? `,volume=${safeClipVol.toFixed(2)}` : "";
      const clipFadeInSuffix = safeFadeIn > 0.04 ? `,afade=t=in:st=0:d=${safeFadeIn.toFixed(2)}` : "";
      const clipFadeOutSuffix =
        safeFadeOut > 0.04 && clipDur > safeFadeOut + 0.1
          ? `,afade=t=out:st=${(clipDur - safeFadeOut).toFixed(2)}:d=${safeFadeOut.toFixed(2)}`
          : "";
      const baseAudioFilterSuffix = `${voicePolishSuffix}${clipVolSuffix}${clipFadeInSuffix}${clipFadeOutSuffix}`;

      const profanityRanges =
        censorProfanity && project.hasAudio && Array.isArray(captions)
          ? findProfanityAudioRanges(captions, safeStart, safeEnd)
          : [];
      const needsAudioFilterGraph =
        activeSfxCues.length > 0 || bgMusicSegments.length > 0 || profanityRanges.length > 0;

      if (useSimpleVf && needsAudioFilterGraph) {
        videoFilterGraph = `[0:v]${simpleVfStr}[vout]`;
        useSimpleVf = false;
      }

      if (needsAudioFilterGraph) {
        const filterParts: string[] = [videoFilterGraph];
        const censorEnableExpr =
          profanityRanges.length > 0
            ? profanityRanges
                .slice(0, 18)
                .map((r) => `between(t\\,${r.start.toFixed(2)}\\,${r.end.toFixed(2)})`)
                .join("+")
            : "";

        if (project.hasAudio) {
          const duckProfanitySuffix = censorEnableExpr
            ? `,volume=0:enable='${censorEnableExpr}'`
            : "";
          filterParts.push(
            `[0:a]${atrim0},aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo${baseAudioFilterSuffix}${duckProfanitySuffix}[basea]`
          );
        } else {
          filterParts.push(
            `anullsrc=channel_layout=stereo:sample_rate=44100,atrim=duration=${clipDur.toFixed(3)}[basea]`
          );
        }

        const extraAudioLabels: string[] = [];
        if (censorEnableExpr) {
          extraAudioLabels.push("[bleep]");
          filterParts.push(
            `sine=frequency=1000:sample_rate=44100,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,atrim=duration=${clipDur.toFixed(3)},volume='if(${censorEnableExpr}\\,0.22\\,0)':eval=frame[bleep]`
          );
        }

        activeSfxCues.forEach((sfx, idx) => {
          const inputIdx = sfxInputStart + idx;
          const label = `[sfx${idx}]`;
          extraAudioLabels.push(label);
          filterParts.push(
            `[${inputIdx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${sfx.volume.toFixed(2)},adelay=${sfx.delayMs}|${sfx.delayMs}[sfx${idx}]`
          );
        });

        const bgmSegmentLabels: string[] = [];
        bgMusicSegments.forEach((seg, idx) => {
          const inputIdx = bgMusicInputStart + idx;
          const label = `[bgm${idx}]`;
          bgmSegmentLabels.push(label);
          const fadeInPart =
            idx === 0 && seg.durationSec > 0.3
              ? `,afade=t=in:st=0:d=0.12`
              : idx > 0 && seg.durationSec > 0.1
              ? `,afade=t=in:st=0:d=0.04`
              : "";
          const fadeOutDur = Math.min(0.25, Math.max(0.05, seg.durationSec * 0.4));
          const fadeOutPart =
            idx === bgMusicSegments.length - 1
              ? `,afade=t=out:st=${Math.max(0, seg.durationSec - fadeOutDur).toFixed(3)}:d=${fadeOutDur.toFixed(3)}`
              : seg.durationSec > 0.1
              ? `,afade=t=out:st=${Math.max(0, seg.durationSec - 0.04).toFixed(3)}:d=0.04`
              : "";
          const delayMs = Math.max(0, Math.round(seg.clipOffsetSec * 1000));
          const delayPart = delayMs > 0 ? `,adelay=${delayMs}|${delayMs}` : "";
          let volPart = `volume=${bgMusicVolumeVal.toFixed(3)}`;
          if (
            endingEffect === "skull" &&
            skullConfig?.dropBoost !== false &&
            skullTimingExport?.active
          ) {
            const hitClipSec = skullTimingExport.revealStartSec;
            const rampStartClipSec = Math.max(0, hitClipSec - MUSIC_DROP_RAMP_SEC);
            const segRampStart = rampStartClipSec - seg.clipOffsetSec;
            const segHitOffset = hitClipSec - seg.clipOffsetSec;
            const duckVol = (bgMusicVolumeVal * MUSIC_PRE_HIT_MULTIPLIER).toFixed(3);
            const dropVol = (bgMusicVolumeVal * MUSIC_DROP_PEAK_MULTIPLIER).toFixed(3);
            if (segHitOffset <= 0) {
              volPart = `volume=${dropVol}`;
            } else if (segRampStart >= seg.durationSec) {
              volPart = `volume=${duckVol}`;
            } else {
              const rStart = Math.max(0, segRampStart).toFixed(3);
              const rEnd = Math.max(Number(rStart) + 0.01, segHitOffset).toFixed(3);
              const rSpan = Math.max(0.01, segHitOffset - Math.max(0, segRampStart)).toFixed(3);
              const startSlopeVol =
                segRampStart < 0
                  ? (
                      bgMusicVolumeVal *
                      getPhonkDropVolumeMultiplier(
                        seg.clipOffsetSec,
                        clipDur,
                        "skull",
                        true,
                        skullConfig?.freezeDurationSec
                      )
                    ).toFixed(3)
                  : duckVol;
              volPart = `volume='if(lt(t\\,${rStart})\\,${duckVol}\\,if(lt(t\\,${rEnd})\\,${startSlopeVol}+(${dropVol}-${startSlopeVol})*(t-${rStart})/${rSpan}\\,${dropVol}))':eval=frame`;
            }
          }
          filterParts.push(
            `[${inputIdx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,asetpts=PTS-STARTPTS,${volPart}${fadeInPart}${fadeOutPart}${delayPart}[bgm${idx}]`
          );
        });

        let voiceMixLabel = "[basea]";
        if (bgmSegmentLabels.length > 0) {
          if (bgmSegmentLabels.length === 1) {
            filterParts.push(`${bgmSegmentLabels[0]}anull[bgm_bed]`);
          } else {
            filterParts.push(
              `${bgmSegmentLabels.join("")}amix=inputs=${bgmSegmentLabels.length}:duration=longest:dropout_transition=0:normalize=0[bgm_bed]`
            );
          }

          if (safeVoiceDucking > 0.05 && project.hasAudio && safeClipVol > 0.01) {
            const duckRatio = (2 + safeVoiceDucking * 14).toFixed(2);
            const duckThresh = (0.04 - safeVoiceDucking * 0.024).toFixed(4);
            filterParts.push(`[basea]asplit=2[basea_mix][basea_sc]`);
            filterParts.push(
              `[bgm_bed][basea_sc]sidechaincompress=threshold=${duckThresh}:ratio=${duckRatio}:attack=45:release=340:makeup=1[bgm_ducked]`
            );
            voiceMixLabel = "[basea_mix]";
            extraAudioLabels.push("[bgm_ducked]");
          } else {
            extraAudioLabels.push("[bgm_bed]");
          }
        }

        filterParts.push(
          `${voiceMixLabel}${extraAudioLabels.join("")}amix=inputs=${1 + extraAudioLabels.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.96[aout]`
        );

        args.push(
          "-filter_complex",
          filterParts.join(";"),
          "-map",
          "[vout]",
          "-map",
          "[aout]",
          "-t",
          clipDur.toFixed(3)
        );
      } else if (useSimpleVf) {
        args.push("-vf", simpleVfStr);
        if (project.hasAudio) {
          args.push("-af", `${atrim0}${baseAudioFilterSuffix}`);
        }
        args.push("-t", clipDur.toFixed(3));
      } else {
        if (project.hasAudio) {
          args.push(
            "-filter_complex",
            `${videoFilterGraph};[0:a]${atrim0}${baseAudioFilterSuffix}[aout]`,
            "-map",
            "[vout]",
            "-map",
            "[aout]",
            "-t",
            clipDur.toFixed(3)
          );
        } else {
          args.push("-filter_complex", videoFilterGraph, "-map", "[vout]", "-t", clipDur.toFixed(3));
        }
      }

      args.push(
        "-threads",
        "0",
        "-filter_threads",
        "0",
        "-filter_complex_threads",
        "0",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-profile:v",
        "high",
        "-level",
        "4.1",
        "-crf",
        colorGrade === "ultra-4k" || colorGrade === "studio-hd" || Number(sharpnessEdge) >= 25
          ? "17"
          : "19",
        "-pix_fmt",
        "yuv420p",
        "-color_range",
        "tv",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        outPath
      );

      onStage?.(
        activeSfxCues.length > 0
          ? "Rendering MP4 with effects, captions & Auto-SFX..."
          : "Rendering MP4 with framing, FX & captions..."
      );

      let completed = false;
      try {
        await runFfmpeg(args, {
          durationSec: clipDur,
          isCancelled: cancelHooks?.isCancelled,
          onSpawn: cancelHooks?.onSpawn,
          onProgress: (pct) => {
            if (!cancelHooks?.isCancelled?.()) {
              onStage?.(`Rendering MP4 (${pct}%)...`);
            }
          },
        });

        if (cancelHooks?.isCancelled?.()) {
          throw new ExportCancelledError();
        }

        const stat = fs.statSync(outPath);
        if (!stat.size) {
          throw new Error("Rendered MP4 file was empty.");
        }
        const record: ExportRecord = {
          id: exportId,
          userId: project.userId,
          projectId: project.id,
          projectTitle: project.originalName,
          clipId: clipId || "custom",
          clipTitle: String(title),
          filename,
          downloadUrl: `/api/exports/${filename}?download=1`,
          previewUrl: `/api/exports/${filename}`,
          aspectRatio,
          cropMode,
          captionStyle,
          quality,
          duration: clipDur,
          sizeBytes: stat.size,
          createdAt: new Date().toISOString(),
        };

        exportsList.unshift(record);
        saveExports();
        completed = true;
        return toPublicExport(record) as ExportRecord;
      } finally {
        if (!completed && fs.existsSync(outPath)) {
          try {
            fs.unlinkSync(outPath);
          } catch {
            // ignore
          }
        }
      }
    } finally {
      if (assPath && fs.existsSync(assPath)) {
        try {
          fs.unlinkSync(assPath);
        } catch {
          // ignore
        }
      }
      if (wmPath && fs.existsSync(wmPath)) {
        try {
          fs.unlinkSync(wmPath);
        } catch {
          // ignore
        }
      }
      if (sigPath && fs.existsSync(sigPath)) {
        try {
          fs.unlinkSync(sigPath);
        } catch {
          // ignore
        }
      }
      if (customSkullTempPath && fs.existsSync(customSkullTempPath)) {
        try {
          fs.unlinkSync(customSkullTempPath);
        } catch {
          // ignore
        }
      }
    }
  }

  app.post("/api/videos/:id/export", async (req, res) => {
    const project = projects.get(req.params.id);
    if (!project || !fs.existsSync(project.filePath)) {
      res.status(404).json({ error: "Source video not found." });
      return;
    }

    if (req.query.async === "1") {
      const jobId = `job_${crypto.randomBytes(6).toString("hex")}`;
      const jobState: ExportJobState = {
        status: "running",
        stage: "Preparing FFmpeg render...",
        projectId: project.id,
        userId: project.userId,
        cancelled: false,
        child: null,
        killTimer: null,
        updatedAt: Date.now(),
      };
      exportJobs.set(jobId, jobState);
      res.status(202).json({
        jobId,
        status: "running",
        stage: "Preparing FFmpeg render...",
      });

      const terminateJobChild = (job: ExportJobState) => {
        const proc = job.child;
        if (!proc || proc.exitCode !== null) return;
        try {
          proc.kill("SIGTERM");
        } catch {
          // ignore already exited
        }
        if (job.killTimer) clearTimeout(job.killTimer);
        job.killTimer = setTimeout(() => {
          try {
            if (proc.exitCode === null) proc.kill("SIGKILL");
          } catch {
            // ignore already exited
          }
        }, 3000);
        job.killTimer.unref?.();
      };

      const clearJobTimers = (job: ExportJobState) => {
        if (job.killTimer) {
          clearTimeout(job.killTimer);
          job.killTimer = null;
        }
        job.child = null;
      };

      renderClipExport(
        project,
        req.body || {},
        (stage) => {
          const cur = exportJobs.get(jobId);
          if (cur && !cur.cancelled && cur.status === "running") {
            cur.stage = stage;
            cur.updatedAt = Date.now();
          }
        },
        {
          isCancelled: () => Boolean(exportJobs.get(jobId)?.cancelled),
          onSpawn: (child) => {
            const cur = exportJobs.get(jobId);
            if (!cur) return;
            cur.child = child;
            child.once("close", () => clearJobTimers(cur));
            if (cur.cancelled) {
              terminateJobChild(cur);
            }
          },
        }
      )
        .then((record) => {
          const cur = exportJobs.get(jobId);
          if (cur?.cancelled || cur?.status === "cancelled") {
            if (cur) {
              clearJobTimers(cur);
              cur.status = "cancelled";
              cur.stage = "Export stopped";
              cur.updatedAt = Date.now();
            }
            return;
          }
          if (cur) clearJobTimers(cur);
          exportJobs.set(jobId, {
            status: "done",
            stage: "Render complete!",
            projectId: project.id,
            userId: project.userId,
            export: record,
            updatedAt: Date.now(),
          });
        })
        .catch((err) => {
          const cur = exportJobs.get(jobId);
          if (cur) clearJobTimers(cur);
          if (cur?.cancelled || isExportCancelledError(err)) {
            exportJobs.set(jobId, {
              status: "cancelled",
              stage: "Export stopped",
              projectId: project.id,
              userId: project.userId,
              cancelled: true,
              updatedAt: Date.now(),
            });
            return;
          }
          console.error("Async export error:", err);
          const message = err instanceof Error ? err.message : "Failed to render MP4 clip.";
          exportJobs.set(jobId, {
            status: "error",
            stage: "Export failed",
            projectId: project.id,
            userId: project.userId,
            error: message,
            updatedAt: Date.now(),
          });
        });
      return;
    }

    try {
      const record = await renderClipExport(project, req.body || {});
      res.json({ export: record });
    } catch (err) {
      console.error("Export error:", err);
      const message = err instanceof Error ? err.message : "Failed to render MP4 clip.";
      res.status(500).json({ error: message });
    }
  });

  app.get("/api/videos/:id/export/:jobId/status", (req, res) => {
    const job = exportJobs.get(req.params.jobId);
    if (!job || job.projectId !== req.params.id) {
      res.status(404).json({ error: "Export job not found or expired." });
      return;
    }
    if (job.userId) {
      const { user } = resolveRequestAuth(req);
      if (!user || user.id !== job.userId) {
        res.status(403).json({ error: "Please sign in to view this export job." });
        return;
      }
    }
    res.json(toPublicExportJob(job));
  });

  app.post("/api/videos/:id/export/:jobId/cancel", (req, res) => {
    const job = exportJobs.get(req.params.jobId);
    if (!job || job.projectId !== req.params.id) {
      res.status(404).json({ error: "Export job not found or expired." });
      return;
    }
    if (job.userId) {
      const { user } = resolveRequestAuth(req);
      if (!user || user.id !== job.userId) {
        res.status(403).json({ error: "Please sign in to stop this export." });
        return;
      }
    }
    if (job.status === "done" || job.status === "error" || job.status === "cancelled") {
      res.json({ ok: true, status: job.status, stage: job.stage });
      return;
    }
    job.cancelled = true;
    job.status = "cancelled";
    job.stage = "Stopping export...";
    job.updatedAt = Date.now();
    const proc = job.child;
    if (proc && proc.exitCode === null) {
      try {
        proc.kill("SIGTERM");
      } catch {
        // ignore already exited
      }
      if (job.killTimer) clearTimeout(job.killTimer);
      job.killTimer = setTimeout(() => {
        try {
          if (proc.exitCode === null) proc.kill("SIGKILL");
        } catch {
          // ignore already exited
        }
      }, 3000);
      job.killTimer.unref?.();
    }
    res.json({ ok: true, status: "cancelled", stage: "Export stopped" });
  });

  const handleExportDownload = (req: express.Request, res: express.Response, forceDownload = false) => {
    const safeName = path.basename(req.params.filename);
    const matchingExport = exportsList.find((e) => e.filename === safeName);
    if (matchingExport?.userId) {
      const { user } = resolveRequestAuth(req);
      if (!user || user.id !== matchingExport.userId) {
        res.status(403).json({ error: "Please sign in to access this export." });
        return;
      }
    }
    const filePath = path.join(EXPORT_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: "Exported file not found." });
      return;
    }
    streamFileWithRange(req, res, filePath, "video/mp4", {
      downloadName: forceDownload || req.query.download === "1" ? safeName : undefined,
      cacheControl: "no-store",
    });
  };
  app.head("/api/exports/download/:filename", (req, res) => handleExportDownload(req, res, true));
  app.get("/api/exports/download/:filename", (req, res) => handleExportDownload(req, res, true));
  app.head("/api/exports/preview/:filename", (req, res) => handleExportDownload(req, res, false));
  app.get("/api/exports/preview/:filename", (req, res) => handleExportDownload(req, res, false));
  app.head("/api/exports/:filename", (req, res) => handleExportDownload(req, res));
  app.get("/api/exports/:filename", (req, res) => handleExportDownload(req, res));

  app.post("/api/exports/pack", (req, res) => {
    const body = (req.body || {}) as {
      items?: Array<{
        exportId?: unknown;
        folderName?: unknown;
        srt?: unknown;
        vtt?: unknown;
        postCopy?: unknown;
        metadata?: Record<string, unknown>;
      }>;
      options?: {
        includeMp4?: boolean;
        includeSrt?: boolean;
        includeVtt?: boolean;
        includeCopy?: boolean;
        includeManifest?: boolean;
      };
    };

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: "Select at least one export to bundle." });
      return;
    }
    if (rawItems.length > 50) {
      res.status(400).json({ error: "A single export pack can include up to 50 clips." });
      return;
    }

    const opts = {
      includeMp4: body.options?.includeMp4 !== false,
      includeSrt: body.options?.includeSrt !== false,
      includeVtt: body.options?.includeVtt === true,
      includeCopy: body.options?.includeCopy !== false,
      includeManifest: body.options?.includeManifest !== false,
    };

    if (!opts.includeMp4 && !opts.includeSrt && !opts.includeVtt && !opts.includeCopy && !opts.includeManifest) {
      res.status(400).json({ error: "Select at least one asset type to include in the pack." });
      return;
    }

    const { user } = resolveRequestAuth(req);
    const resolvedExportDir = path.resolve(EXPORT_DIR);
    const sanitizeZipFolder = (raw: unknown, fallback: string): string => {
      const text = typeof raw === "string" ? raw : "";
      const cleaned = text
        .replace(/[/\\:*?"<>|\x00-\x1f]+/g, "-")
        .replace(/\.{2,}/g, "-")
        .replace(/[^a-zA-Z0-9_-]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^[-.]+|[-.]+$/g, "")
        .slice(0, 64);
      return cleaned || fallback;
    };
    const clampText = (raw: unknown, maxBytes = 500_000): string | null => {
      if (typeof raw !== "string") return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;
      return trimmed.length > maxBytes ? trimmed.slice(0, maxBytes) : trimmed;
    };

    const usedFolders = new Set<string>();
    const resolvedEntries: Array<{
      record: ExportRecord;
      folderName: string;
      mp4Path: string | null;
      mp4Included: boolean;
      srt: string | null;
      vtt: string | null;
      postCopy: string | null;
      metadata: Record<string, unknown>;
    }> = [];

    for (let i = 0; i < rawItems.length; i++) {
      const raw = rawItems[i];
      const exportId = typeof raw?.exportId === "string" ? raw.exportId : "";
      if (!exportId) continue;

      const record = exportsList.find((e) => e.id === exportId);
      if (!record) continue;
      if (record.userId && (!user || user.id !== record.userId)) {
        res.status(403).json({ error: "Please sign in to bundle your saved exports." });
        return;
      }

      const fallbackFolder = `${String(i + 1).padStart(2, "0")}-${sanitizeZipFolder(
        record.clipTitle || record.filename.replace(/\.mp4$/i, ""),
        "clip"
      )}`;
      let folderName = sanitizeZipFolder(raw?.folderName, fallbackFolder);
      if (usedFolders.has(folderName)) {
        let suffix = 2;
        while (usedFolders.has(`${folderName}-${suffix}`)) suffix++;
        folderName = `${folderName}-${suffix}`;
      }
      usedFolders.add(folderName);

      const safeFilename = path.basename(record.filename);
      const mp4Path = path.resolve(resolvedExportDir, safeFilename);
      const pathInsideExportDir = mp4Path.startsWith(resolvedExportDir + path.sep);
      const mp4Exists = pathInsideExportDir && fs.existsSync(mp4Path);

      resolvedEntries.push({
        record,
        folderName,
        mp4Path: mp4Exists ? mp4Path : null,
        mp4Included: opts.includeMp4 && mp4Exists,
        srt: opts.includeSrt ? clampText(raw?.srt) : null,
        vtt: opts.includeVtt ? clampText(raw?.vtt) : null,
        postCopy: opts.includeCopy ? clampText(raw?.postCopy) : null,
        metadata: raw?.metadata && typeof raw.metadata === "object" ? raw.metadata : {},
      });
    }

    if (resolvedEntries.length === 0) {
      res.status(404).json({ error: "No matching exports found to bundle." });
      return;
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    const zipFilename = `export-pack-${resolvedEntries.length}-clips-${dateStamp}.zip`;

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${zipFilename}"`);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const archive = new ZipArchive({ zlib: { level: 1 } });
    const onClose = () => {
      if (!res.writableEnded) {
        archive.abort();
      }
    };
    req.on("aborted", onClose);
    res.on("close", onClose);

    archive.on("warning", (err) => {
      if (err.code !== "ENOENT") {
        console.warn("Export pack archive warning:", err.message);
      }
    });
    archive.on("error", (err) => {
      console.error("Export pack archive error:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Failed to build export pack ZIP." });
      } else {
        res.destroy(err);
      }
    });

    archive.pipe(res);

    const manifestItems: Array<Record<string, unknown>> = [];
    for (const entry of resolvedEntries) {
      const filesAdded: string[] = [];
      if (opts.includeMp4 && entry.mp4Path) {
        archive.append(fs.createReadStream(entry.mp4Path), {
          name: `${entry.folderName}/video.mp4`,
          store: true,
        });
        filesAdded.push("video.mp4");
      }
      if (entry.srt) {
        archive.append(`${entry.srt}\n`, { name: `${entry.folderName}/subtitles.srt` });
        filesAdded.push("subtitles.srt");
      }
      if (entry.vtt) {
        archive.append(`${entry.vtt}\n`, { name: `${entry.folderName}/subtitles.vtt` });
        filesAdded.push("subtitles.vtt");
      }
      if (entry.postCopy) {
        archive.append(`${entry.postCopy}\n`, { name: `${entry.folderName}/post-copy.txt` });
        filesAdded.push("post-copy.txt");
      }

      manifestItems.push({
        folder: entry.folderName,
        exportId: entry.record.id,
        clipTitle: entry.record.clipTitle || entry.record.filename,
        projectTitle: entry.record.projectTitle,
        quality: entry.record.quality,
        aspectRatio: entry.record.aspectRatio,
        durationSec: Number((entry.record.duration || 0).toFixed(2)),
        sizeBytes: entry.record.sizeBytes || 0,
        mp4Included: entry.mp4Included,
        mp4Status: !opts.includeMp4
          ? "excluded"
          : entry.mp4Included
            ? "included"
            : "missing_on_disk",
        files: filesAdded,
        language: typeof entry.metadata.language === "string" ? entry.metadata.language : undefined,
        viralityScore:
          typeof entry.metadata.viralityScore === "number"
            ? entry.metadata.viralityScore
            : undefined,
        hook: typeof entry.metadata.hook === "string" ? entry.metadata.hook : undefined,
      });
    }

    const readmeLines = [
      "EXPORT PACK CONTENTS",
      "====================",
      `Generated: ${new Date().toISOString()}`,
      `Clips included: ${manifestItems.length}`,
      "",
      "Each numbered folder contains the selected assets for one rendered clip:",
      "- video.mp4       Rendered video file",
      "- subtitles.srt   Zero-based SRT captions",
      "- subtitles.vtt   Zero-based WebVTT captions",
      "- post-copy.txt   Title, hook, description/hashtags, and on-screen text lines",
      "",
      "CLIPS:",
      ...resolvedEntries.map(
        (entry) =>
          `- ${entry.folderName} (${entry.record.quality}, ${entry.record.aspectRatio}, ${Math.round(entry.record.duration || 0)}s)${
            opts.includeMp4 && !entry.mp4Included ? " [MP4 missing on disk]" : ""
          }`
      ),
    ];
    archive.append(`${readmeLines.join("\n")}\n`, { name: "README.txt" });

    if (opts.includeManifest) {
      archive.append(
        JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            clipCount: manifestItems.length,
            options: opts,
            clips: manifestItems,
          },
          null,
          2
        ) + "\n",
        { name: "manifest.json" }
      );
    }

    void archive.finalize();
  });

  app.delete("/api/exports/:id", (req, res) => {
    const idx = exportsList.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Export not found." });
      return;
    }
    const target = exportsList[idx];
    if (target.userId) {
      const { user } = resolveRequestAuth(req);
      if (!user || user.id !== target.userId) {
        res.status(403).json({ error: "Please sign in to delete this export." });
        return;
      }
    }
    const [removed] = exportsList.splice(idx, 1);
    try {
      const filePath = path.join(EXPORT_DIR, path.basename(removed.filename));
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // ignore fs cleanup
    }
    saveExports();
    res.json({ ok: true });
  });

  app.delete("/api/videos/:id", (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    const sharedByAnotherProject = Array.from(projects.values()).some(
      (other) => other.id !== project.id && other.filePath === project.filePath
    );
    try {
      if (!sharedByAnotherProject && fs.existsSync(project.filePath)) {
        fs.unlinkSync(project.filePath);
      }
      const projWorkDir = path.join(WORK_DIR, project.id);
      if (fs.existsSync(projWorkDir)) fs.rmSync(projWorkDir, { recursive: true, force: true });
    } catch {
      // ignore fs cleanup issues
    }
    projects.delete(project.id);
    saveProjects();
    res.json({ ok: true });
  });

  // Persist clip edits (trim, style, caption edits)
  app.put("/api/videos/:id/clips", (req, res) => {
    const project = projects.get(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    if (Array.isArray(req.body?.clips)) {
      project.clips = req.body.clips;
      saveProjects();
    }
    res.json({ project: toPublicProject(project) });
  });

  registerPodcastRoutes(app, {
    WORK_ROOT,
    WORK_DIR,
    EXPORT_DIR,
    FFMPEG_BIN,
    FFPROBE_BIN,
    getFontsDir: () => RESOLVED_FONTS_DIR,
    ensureFfmpegFonts,
    projects,
    exportsList,
    saveProjects,
    saveExports,
    resolveRequestAuth,
    streamFileWithRange,
    getOutputDimensions,
    analyzeWavSpeechEnvelope,
    runTaskWithFallback,
    getActiveAiMode,
    getAiClientOrNull,
    sanitizeAiMode,
    clamp,
    execFileAsync,
  });

  // Always return JSON for /api errors (never Express default HTML error pages)
  app.use(
    "/api",
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error("API error:", err);
      const status =
        typeof (err as { status?: number })?.status === "number"
          ? (err as { status: number }).status
          : 500;
      const message = err instanceof Error ? err.message : "Unexpected server error.";
      res.status(status).json({ error: message });
    }
  );

  const mediapipeWasmDir = path.resolve(
    process.cwd(),
    "node_modules/@mediapipe/tasks-vision/wasm"
  );
  if (fs.existsSync(mediapipeWasmDir)) {
    app.use(
      "/mediapipe/wasm",
      express.static(mediapipeWasmDir, {
        maxAge: "7d",
      })
    );
  }

  if (process.env.NODE_ENV !== "production") {
    try {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } catch (viteErr) {
      const distPath = path.resolve(process.cwd(), "dist");
      if (fs.existsSync(path.join(distPath, "index.html"))) {
        console.warn("Vite unavailable; serving built dist/ assets.");
        app.use(express.static(distPath));
        app.get("*", (_req, res) => {
          res.sendFile(path.join(distPath, "index.html"));
        });
      } else {
        throw viteErr;
      }
    }
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`KlipCut Studio server running on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.KLIPCUT_SKIP_LISTEN !== "1") {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
