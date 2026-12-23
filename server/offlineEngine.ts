import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export type OfflineTaskSupportLevel = "supported" | "limited" | "unavailable";

export interface OfflineTaskCapability {
  task: string;
  label: string;
  support: OfflineTaskSupportLevel;
  method: string;
  note: string;
}

export interface OfflineLocalToolStatus {
  id: string;
  label: string;
  available: boolean;
  version?: string | null;
  endpoint?: string | null;
  note: string;
}

export interface OfflineHardwareProfile {
  platform: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  totalRamMb: number;
  freeRamMb: number;
  diskFreeMb: number | null;
  diskTotalMb: number | null;
  gpuStatus: "not_detected" | "unknown";
  gpuNote: string;
}

export interface OfflineCapabilityReport {
  checkedAt: string;
  offlineGuaranteed: true;
  remoteRequestsAllowed: false;
  hardware: OfflineHardwareProfile;
  tools: OfflineLocalToolStatus[];
  localModelServer: {
    reachable: boolean;
    provider: "ollama" | "llama_cpp" | null;
    endpoint: string | null;
    models: string[];
    note: string;
  };
  tasks: OfflineTaskCapability[];
  summary: string;
}

export class OfflineModeError extends Error {
  readonly code = "OFFLINE_MODE_ACTIVE";
  readonly statusCode = 503;
  readonly task: string;
  readonly localAlternative: string;
  readonly canRunLocally: boolean;

  constructor(opts: {
    task: string;
    message?: string;
    localAlternative?: string;
    canRunLocally?: boolean;
  }) {
    const canRun = opts.canRunLocally ?? false;
    const alt =
      opts.localAlternative ||
      "Switch to Hybrid AI for cloud model analysis, or use local FFmpeg silence/scene segmentation and manual editing in Studio.";
    super(
      opts.message ||
        `Offline Mode (Offline AI) is active — remote AI requests are strictly disabled for "${opts.task}". ${alt}`
    );
    this.name = "OfflineModeError";
    this.task = opts.task;
    this.localAlternative = alt;
    this.canRunLocally = canRun;
  }
}

let cachedReport: { value: OfflineCapabilityReport; expiresAt: number } | null = null;

function isLoopbackUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  } catch {
    return false;
  }
}

async function probeFfmpeg(): Promise<OfflineLocalToolStatus> {
  try {
    const { stdout } = await execFileAsync("ffmpeg", ["-version"], {
      timeout: 3500,
    });
    const firstLine = String(stdout || "").split(/\r?\n/)[0]?.trim() || "ffmpeg detected";
    const versionMatch = firstLine.match(/ffmpeg version\s+([^\s]+)/i);
    return {
      id: "ffmpeg",
      label: "FFmpeg Media Engine",
      available: true,
      version: versionMatch ? versionMatch[1] : null,
      note: "Available for local audio extraction, silence detection, scene segmentation, clipping, and rendering.",
    };
  } catch {
    return {
      id: "ffmpeg",
      label: "FFmpeg Media Engine",
      available: false,
      version: null,
      note: "FFmpeg was not found in PATH. Local video clipping and silence detection are unavailable.",
    };
  }
}

async function probeLocalModelServer(opts?: { skipLocalProbe?: boolean }): Promise<OfflineCapabilityReport["localModelServer"]> {
  if (opts?.skipLocalProbe || process.env.OFFLINE_SKIP_LOCAL_SERVER_PROBE === "1") {
    return {
      reachable: false,
      provider: null,
      endpoint: null,
      models: [],
      note: "Local model server probe skipped.",
    };
  }

  // Strictly loopback-only — Offline AI NEVER contacts external/remote hosts.
  const candidates: Array<{ provider: "ollama" | "llama_cpp"; endpoint: string; modelsPath: string }> = [];
  const ollamaEnv = (process.env.OLLAMA_HOST || "http://127.0.0.1:11434").trim().replace(/\/+$/, "");
  if (isLoopbackUrl(ollamaEnv)) {
    candidates.push({ provider: "ollama", endpoint: ollamaEnv, modelsPath: "/api/tags" });
  }
  const llamaEnv = (process.env.LOCAL_LLM_URL || "").trim().replace(/\/+$/, "");
  if (llamaEnv && isLoopbackUrl(llamaEnv)) {
    candidates.push({ provider: "llama_cpp", endpoint: llamaEnv, modelsPath: "/v1/models" });
  }

  for (const c of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 900);
    try {
      const url = `${c.endpoint}${c.modelsPath}`;
      if (!isLoopbackUrl(url)) continue;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        models?: Array<{ name?: string }>;
        data?: Array<{ id?: string }>;
      };
      const models =
        c.provider === "ollama"
          ? (json.models || []).map((m) => String(m?.name || "")).filter(Boolean).slice(0, 20)
          : (json.data || []).map((m) => String(m?.id || "")).filter(Boolean).slice(0, 20);
      return {
        reachable: true,
        provider: c.provider,
        endpoint: c.endpoint,
        models,
        note:
          models.length > 0
            ? `Detected local ${c.provider} server with ${models.length} model(s).`
            : `Detected local ${c.provider} server, but no models are currently loaded.`,
      };
    } catch {
      // Not running locally — expected on most devices.
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    reachable: false,
    provider: null,
    endpoint: null,
    models: [],
    note: "No local LLM server (Ollama/llama.cpp on localhost) detected. Deterministic local DSP and templates remain available.",
  };
}

function getDiskSpace(targetDir: string): { freeMb: number | null; totalMb: number | null } {
  try {
    const dir = fs.existsSync(targetDir) ? targetDir : path.resolve(".");
    const statfs = (fs as typeof fs & {
      statfsSync?: (p: string) => { bavail: number; bsize: number; blocks: number };
    }).statfsSync;
    if (typeof statfs !== "function") {
      return { freeMb: null, totalMb: null };
    }
    const s = statfs(dir);
    const freeMb = Math.round((Number(s.bavail) * Number(s.bsize)) / (1024 * 1024));
    const totalMb = Math.round((Number(s.blocks) * Number(s.bsize)) / (1024 * 1024));
    return {
      freeMb: Number.isFinite(freeMb) ? freeMb : null,
      totalMb: Number.isFinite(totalMb) ? totalMb : null,
    };
  } catch {
    return { freeMb: null, totalMb: null };
  }
}

export function detectHardwareProfile(targetDir = "."): OfflineHardwareProfile {
  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model?.trim() || "Unknown CPU";
  const disk = getDiskSpace(targetDir);
  return {
    platform: os.platform(),
    arch: os.arch(),
    cpuModel,
    cpuCores: Math.max(1, cpus.length),
    totalRamMb: Math.round(os.totalmem() / (1024 * 1024)),
    freeRamMb: Math.round(os.freemem() / (1024 * 1024)),
    diskFreeMb: disk.freeMb,
    diskTotalMb: disk.totalMb,
    gpuStatus: "unknown",
    gpuNote: "Hardware GPU telemetry is not exposed to the standard Node.js runtime; CPU + FFmpeg are used safely.",
  };
}

export function buildOfflineTaskMatrix(
  ffmpegAvailable: boolean,
  hasLocalLlm: boolean
): OfflineTaskCapability[] {
  return [
    {
      task: "find_viral_clips",
      label: "Find Viral Clips",
      support: ffmpegAvailable ? "limited" : "unavailable",
      method: ffmpegAvailable
        ? "Local FFmpeg audio-energy & silence-boundary segmentation"
        : "Unavailable without FFmpeg",
      note: ffmpegAvailable
        ? "Detects high-energy segments and pause boundaries locally. Does not perform cloud multimodal storytelling analysis."
        : "Install FFmpeg for local clip segmentation, or switch to Hybrid AI.",
    },
    {
      task: "video_analysis",
      label: "Video & Visual Analysis",
      support: "unavailable",
      method: "Requires cloud multimodal vision model",
      note: "Offline AI cannot run cloud vision/scene understanding locally. Switch to Hybrid AI for full frame-level analysis.",
    },
    {
      task: "audio_transcription",
      label: "Audio Transcription (ASR)",
      support: "unavailable",
      method: "No local Whisper binary configured",
      note: "Automatic speech-to-text requires a configured cloud provider in Hybrid AI or a future local Whisper install.",
    },
    {
      task: "caption_generation",
      label: "Caption Generation",
      support: ffmpegAvailable ? "limited" : "unavailable",
      method: "Local timing & existing transcript styling",
      note: "Edits and styles existing captions/transcripts locally with zero network requests.",
    },
    {
      task: "editing_decisions",
      label: "Editing Decisions & FX",
      support: "supported",
      method: hasLocalLlm
        ? "Local LLM + deterministic Hope Clips editing rules"
        : "Deterministic Hope Clips editing rules & presets",
      note: "Applies zooms, flash, shake, captions, layout presets, and manual Studio edits 100% locally.",
    },
    {
      task: "text_generation",
      label: "Title & Description Generation",
      support: hasLocalLlm ? "supported" : "limited",
      method: hasLocalLlm
        ? "Local loopback model server (Ollama / llama.cpp)"
        : "Deterministic local title/caption formatter",
      note: hasLocalLlm
        ? "Runs locally on your loopback model server without sending data off-device."
        : "Generates structured draft copy locally from clip metadata. Switch to Hybrid AI for richer creative writing.",
    },
    {
      task: "template_creator",
      label: "AI Template Creator",
      support: hasLocalLlm ? "limited" : "unavailable",
      method: hasLocalLlm ? "Local loopback model server" : "Manual template editor only",
      note: hasLocalLlm
        ? "Can draft basic JSON templates locally without visual frame analysis."
        : "Reference-video AI template extraction requires Hybrid AI. You can still build and edit templates manually.",
    },
    {
      task: "studio_assistant",
      label: "Studio AI Assistant",
      support: hasLocalLlm ? "limited" : "unavailable",
      method: hasLocalLlm ? "Local loopback model server" : "Manual Studio Inspector controls",
      note: hasLocalLlm
        ? "Text-only local assistant via localhost model server."
        : "Conversational AI commands require Hybrid AI. All Studio sliders, presets, and timeline tools remain fully usable offline.",
    },
  ];
}

export async function getOfflineCapabilityReport(opts?: {
  forceRefresh?: boolean;
  workDir?: string;
  skipLocalProbe?: boolean;
}): Promise<OfflineCapabilityReport> {
  const now = Date.now();
  if (!opts?.forceRefresh && cachedReport && cachedReport.expiresAt > now) {
    return cachedReport.value;
  }

  const hardware = detectHardwareProfile(opts?.workDir || ".");
  const [ffmpeg, localModelServer] = await Promise.all([
    probeFfmpeg(),
    probeLocalModelServer({ skipLocalProbe: opts?.skipLocalProbe }),
  ]);

  const hasLocalLlm = localModelServer.reachable && localModelServer.models.length > 0;
  const tasks = buildOfflineTaskMatrix(ffmpeg.available, hasLocalLlm);
  const tools: OfflineLocalToolStatus[] = [
    ffmpeg,
    {
      id: "local_dsp",
      label: "Local Energy & Boundary DSP",
      available: ffmpeg.available,
      note: "Audio silence detection, energy peaks, and deterministic clip boundaries.",
    },
    {
      id: "local_llm",
      label: "Local LLM Server (localhost)",
      available: hasLocalLlm,
      endpoint: localModelServer.endpoint,
      version: localModelServer.models.slice(0, 3).join(", ") || null,
      note: localModelServer.note,
    },
  ];

  const report: OfflineCapabilityReport = {
    checkedAt: new Date(now).toISOString(),
    offlineGuaranteed: true,
    remoteRequestsAllowed: false,
    hardware,
    tools,
    localModelServer,
    tasks,
    summary: ffmpeg.available
      ? hasLocalLlm
        ? `Offline AI ready: FFmpeg + local ${localModelServer.provider} (${localModelServer.models.length} model(s)). Zero remote requests.`
        : "Offline AI ready: FFmpeg local segmentation & deterministic editing tools available. Cloud AI features require Hybrid AI."
      : "Offline AI active with limited capability: FFmpeg was not detected in PATH.",
  };

  cachedReport = { value: report, expiresAt: now + 30_000 };
  return report;
}

export function getOfflineExplanationForTask(task: string): OfflineModeError {
  const map: Record<string, { alternative: string; canRunLocally: boolean }> = {
    video_analysis: {
      canRunLocally: false,
      alternative:
        "Offline AI cannot run cloud multimodal video analysis. Switch to Hybrid AI for frame-and-dialogue analysis, or use local clip segmentation.",
    },
    audio_transcription: {
      canRunLocally: false,
      alternative:
        "No local speech-to-text model (Whisper) is installed. Switch to Hybrid AI for automatic transcription.",
    },
    gaming_analysis: {
      canRunLocally: false,
      alternative:
        "Offline AI cannot run visual gaming moment detection. Switch to Hybrid AI or segment locally with FFmpeg audio energy detection.",
    },
    podcast_analysis: {
      canRunLocally: false,
      alternative:
        "Offline AI cannot run cloud speaker/topic analysis. Switch to Hybrid AI or edit manually in Podcast Studio.",
    },
    facecam_scene_analysis: {
      canRunLocally: false,
      alternative:
        "Offline AI cannot run AI facecam detection. Use the manual Facecam region selector in Studio or switch to Hybrid AI.",
    },
    template_creator: {
      canRunLocally: false,
      alternative:
        "AI Template Creator requires Hybrid AI to analyze prompts and reference video frames. You can still create or customize templates manually.",
    },
    studio_assistant: {
      canRunLocally: false,
      alternative:
        "Conversational Studio AI commands require Hybrid AI. All Studio editing tools, captions, FX, and timeline controls work offline.",
    },
    text_generation: {
      canRunLocally: true,
      alternative:
        "Switch to Hybrid AI for richer copy generation, or use deterministic local title/description formatting.",
    },
    editing_decisions: {
      canRunLocally: true,
      alternative:
        "Deterministic local editing presets remain available without remote AI.",
    },
    caption_generation: {
      canRunLocally: true,
      alternative:
        "Existing transcript timing and caption styling work locally without remote AI.",
    },
  };
  const info = map[task] || {
    canRunLocally: false,
    alternative: "Switch to Hybrid AI to run this task with cloud models.",
  };
  return new OfflineModeError({
    task,
    localAlternative: info.alternative,
    canRunLocally: info.canRunLocally,
  });
}

export function _resetOfflineCacheForTests(): void {
  cachedReport = null;
}
