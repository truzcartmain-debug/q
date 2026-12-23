import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Express, Request, Response } from "express";
import { recommendModelForTask } from "./aiHuntOrchestrator.ts";
import { runTaskWithFallback, type AiExecutionMode } from "./aiRouter.ts";
import { getOfflineExplanationForTask, OfflineModeError } from "./offlineEngine.ts";
import { MarketplaceStore } from "./marketplaceStore.ts";
import {
  buildStorageHealthReport,
  createDataBackupSnapshot,
  writeJsonAtomicSync,
  type ResolvedDataRoot,
} from "./storageAdapter.ts";
import {
  ALLOWED_STUDIO_AI_TOOLS,
  validateStudioAiOperations,
} from "../src/lib/aiEditingOps.ts";
import { validateTemplateSettings } from "../src/lib/templateValidation.ts";

export interface HopeClipsRouteOptions {
  resolvedStorage: ResolvedDataRoot;
  getUser: (req: Request) => { id: string; name: string; email: string } | null;
}

export type SocialPlatformId = "youtube" | "instagram" | "tiktok";

interface SocialAccountRecord {
  id: string;
  userId: string;
  platform: SocialPlatformId;
  handle: string;
  displayName: string;
  connectedAt: string;
  accessTokenEnc?: string;
}

interface PublishedPostRecord {
  id: string;
  userId: string;
  platform: SocialPlatformId;
  exportId: string;
  exportFilename: string;
  title: string;
  description: string;
  caption: string;
  status: "published" | "failed" | "scheduled";
  platformPostId: string | null;
  platformUrl: string | null;
  scheduledFor: string | null;
  error: string | null;
  createdAt: string;
}

interface PlatformCapability {
  id: SocialPlatformId;
  name: string;
  description: string;
  envVarsRequired: string[];
  configured: boolean;
  supportsScheduling: boolean;
  limitations: string;
}

function getPlatformCapabilities(env: NodeJS.ProcessEnv = process.env): PlatformCapability[] {
  const ytConfigured = Boolean(env.YOUTUBE_CLIENT_ID?.trim() && env.YOUTUBE_CLIENT_SECRET?.trim());
  const igConfigured = Boolean(env.META_CLIENT_ID?.trim() && env.META_CLIENT_SECRET?.trim());
  const ttConfigured = Boolean(env.TIKTOK_CLIENT_KEY?.trim() && env.TIKTOK_CLIENT_SECRET?.trim());

  return [
    {
      id: "youtube",
      name: "YouTube Shorts",
      description: "Direct video & Shorts upload via YouTube Data API v3 (OAuth 2.0).",
      envVarsRequired: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET"],
      configured: ytConfigured,
      supportsScheduling: true,
      limitations: "Requires verified Google Cloud OAuth consent screen and YouTube Data API v3 quota.",
    },
    {
      id: "instagram",
      name: "Instagram Reels",
      description: "Direct Reels publishing via Meta Instagram Graph API (OAuth 2.0).",
      envVarsRequired: ["META_CLIENT_ID", "META_CLIENT_SECRET"],
      configured: igConfigured,
      supportsScheduling: false,
      limitations: "Requires an Instagram Professional (Business/Creator) account linked to a Facebook Page.",
    },
    {
      id: "tiktok",
      name: "TikTok",
      description: "Direct video upload via TikTok Content Posting API (OAuth 2.0).",
      envVarsRequired: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
      configured: ttConfigured,
      supportsScheduling: false,
      limitations: "Requires TikTok developer app review approval for direct public posting.",
    },
  ];
}

function extractJsonFromModelText(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function registerHopeClipsRoutes(app: Express, opts: HopeClipsRouteOptions): void {
  const dataRoot = opts.resolvedStorage.dataRoot;
  const marketplace = new MarketplaceStore(dataRoot);
  const accountsPath = path.join(dataRoot, "social_accounts.json");
  const publishedPath = path.join(dataRoot, "published_posts.json");

  const readAccounts = (): SocialAccountRecord[] => {
    try {
      if (fs.existsSync(accountsPath)) {
        const d = JSON.parse(fs.readFileSync(accountsPath, "utf-8"));
        if (Array.isArray(d)) return d;
      }
    } catch {
      // ignore malformed file
    }
    return [];
  };

  const readPublished = (): PublishedPostRecord[] => {
    try {
      if (fs.existsSync(publishedPath)) {
        const d = JSON.parse(fs.readFileSync(publishedPath, "utf-8"));
        if (Array.isArray(d)) return d;
      }
    } catch {
      // ignore malformed file
    }
    return [];
  };

  // --- STORAGE HEALTH & BACKUP ---
  app.get("/api/storage/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      storage: buildStorageHealthReport(opts.resolvedStorage),
    });
  });

  app.post("/api/storage/backup", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: "Sign in required to create a data backup." });
    }
    try {
      const result = createDataBackupSnapshot(dataRoot);
      res.json({
        ok: true,
        filesBackedUpCount: result.filesBackedUp.length,
        filesBackedUp: result.filesBackedUp,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to create backup snapshot.",
      });
    }
  });

  // --- COMMUNITY TEMPLATE MARKETPLACE ---
  app.get("/api/templates/marketplace", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    const sortRaw = req.query.sort;
    const sort =
      sortRaw === "downloads" || sortRaw === "popular" ? sortRaw : "newest";
    const items = marketplace.listPublic({
      q: typeof req.query.q === "string" ? req.query.q : undefined,
      category: typeof req.query.category === "string" ? req.query.category : undefined,
      sort,
      viewerUserId: user?.id || null,
    });
    res.json({ ok: true, items, total: items.length });
  });

  app.get("/api/templates/mine", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: "Sign in required to view your templates." });
    }
    const items = marketplace.listMine(user.id);
    res.json({ ok: true, items, total: items.length });
  });

  app.post("/api/templates/marketplace", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: "Sign in required to save or publish templates." });
    }
    try {
      const created = marketplace.create({
        ownerUserId: user.id,
        ownerName: user.name || user.email.split("@")[0] || "Creator",
        name: req.body?.name,
        description: req.body?.description,
        category: req.body?.category,
        tags: req.body?.tags,
        visibility: req.body?.visibility === "public" ? "public" : "private",
        source: req.body?.source,
        license: req.body?.license,
        attribution: req.body?.attribution,
        aspectRatio: req.body?.aspectRatio,
        videoMode: req.body?.videoMode,
        settings: req.body?.settings,
        previewSummary: req.body?.previewSummary,
        explanation: req.body?.explanation,
      });
      res.status(201).json({ ok: true, template: created });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Could not save template.",
      });
    }
  });

  app.put("/api/templates/marketplace/:id", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: "Sign in required." });
    }
    try {
      const updated = marketplace.update(req.params.id, user.id, req.body || {});
      res.json({ ok: true, template: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update template.";
      res.status(msg === "FORBIDDEN" ? 403 : msg === "Template not found." ? 404 : 400).json({
        ok: false,
        error: msg === "FORBIDDEN" ? "You do not own this template." : msg,
      });
    }
  });

  app.delete("/api/templates/marketplace/:id", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: "Sign in required." });
    }
    try {
      const deleted = marketplace.delete(req.params.id, user.id);
      if (!deleted) {
        return res.status(404).json({ ok: false, error: "Template not found." });
      }
      res.json({ ok: true, deletedId: req.params.id });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete template.";
      res.status(msg === "FORBIDDEN" ? 403 : 400).json({
        ok: false,
        error: msg === "FORBIDDEN" ? "You do not own this template." : msg,
      });
    }
  });

  app.post("/api/templates/marketplace/:id/download", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    try {
      const record = marketplace.recordDownload(req.params.id, user?.id || null);
      res.json({
        ok: true,
        template: record,
        bundle: {
          format: "hope-clips-template",
          legacyFormat: "klipcut-studio-preset",
          version: record.version,
          name: record.name,
          description: record.description,
          category: record.category,
          license: record.license,
          attribution: record.attribution,
          aspectRatio: record.aspectRatio,
          videoMode: record.videoMode,
          settings: record.settings,
          exportedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Download failed.";
      res.status(msg === "FORBIDDEN" ? 403 : 404).json({ ok: false, error: msg });
    }
  });

  app.post("/api/templates/marketplace/:id/report", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    try {
      const report = marketplace.reportTemplate({
        templateId: req.params.id,
        reporterUserId: user?.id || null,
        reason: req.body?.reason,
        details: req.body?.details,
      });
      res.json({ ok: true, reportId: report.id });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Could not submit report.",
      });
    }
  });

  // --- CONVERSATIONAL AI TEMPLATE CREATOR ---
  app.post("/api/ai/template-creator", async (req: Request, res: Response) => {
    const message = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 2000) : "";
    if (!message) {
      return res.status(400).json({ ok: false, error: "Describe the template style you want to create." });
    }

    const referenceSummary =
      typeof req.body?.referenceSummary === "string"
        ? req.body.referenceSummary.trim().slice(0, 1800)
        : "";
    const referenceMetrics =
      req.body?.referenceMetrics && typeof req.body.referenceMetrics === "object"
        ? (req.body.referenceMetrics as Record<string, unknown>)
        : null;
    const rawFrames = Array.isArray(req.body?.referenceFrames) ? req.body.referenceFrames : [];
    const safeFrames: Array<{ inlineData: { mimeType: string; data: string } }> = [];
    for (const f of rawFrames.slice(0, 6)) {
      if (!f || typeof f !== "object") continue;
      const rec = f as Record<string, unknown>;
      const mimeType = rec.mimeType === "image/png" || rec.mimeType === "image/webp" ? rec.mimeType : "image/jpeg";
      const data = typeof rec.dataBase64 === "string" ? rec.dataBase64.replace(/^data:[^,]+,/, "").trim() : "";
      if (!data || data.length > 360_000) continue;
      safeFrames.push({ inlineData: { mimeType, data } });
    }
    const rawMode = typeof req.body?.aiMode === "string" ? req.body.aiMode.trim().toLowerCase() : "hybrid";
    const effectiveMode: AiExecutionMode = rawMode === "offline" ? "offline" : "hybrid";
    if (effectiveMode === "offline") {
      const offErr = getOfflineExplanationForTask("template_creator");
      return res.status(offErr.statusCode).json({
        ok: false,
        code: offErr.code,
        offlineMode: true,
        localAlternative: offErr.localAlternative,
        error: offErr.message,
      });
    }
    const currentTemplate =
      req.body?.currentTemplate && typeof req.body.currentTemplate === "object"
        ? req.body.currentTemplate
        : null;
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-6)
          .map((h: unknown) => {
            if (!h || typeof h !== "object") return null;
            const rec = h as Record<string, unknown>;
            const role = rec.role === "assistant" ? "Assistant" : "User";
            const text = typeof rec.text === "string" ? rec.text.slice(0, 500) : "";
            return text ? `${role}: ${text}` : null;
          })
          .filter(Boolean)
          .join("\n")
      : "";

    let selectedByAiHunt: string | null = null;
    try {
      const rec = await recommendModelForTask({
        task: safeFrames.length > 0 ? "video_analysis" : "editing_decisions",
        videoCategory: "mixed",
        policy: "best_quality",
        userId: opts.getUser(req)?.id || null,
      });
      selectedByAiHunt = rec.selectedModel?.modelId || null;
    } catch {
      selectedByAiHunt = null;
    }

    const prompt = [
      "You are the Hope Clips AI Template Creator.",
      safeFrames.length > 0
        ? `Carefully analyze the ${safeFrames.length} attached reference video frames (visual lighting, color mood, composition, visible text/caption placement, typography energy, and framing) AND the measured visual signals below to recreate a clean, editable Hope Clips template.`
        : "Design a REAL, immediately usable editing template compatible with the Hope Clips editing engine.",
      "Do NOT invent unsupported properties. Always respond with strict JSON ONLY containing these keys:",
      JSON.stringify({
        reply: "Friendly conversational explanation of your editing choices and why they match the user's goal.",
        analysisObservations: [
          "Observed color mood & lighting from the reference frames (or prompt goal)",
          "Observed pacing & visual energy",
          "Caption style, placement & contrast decision",
        ],
        template: {
          name: "Short Template Name",
          description: "Concise 1-2 sentence description.",
          category: "gaming | podcast | streamer | cinematic | relatable | captions | educational | custom",
          aspectRatio: "9:16 | 1:1 | 16:9",
          videoMode: "standard | streamer | gaming-hook | podcast",
          previewSummary: ["short highlight 1", "short highlight 2", "short highlight 3"],
          settings: {
            captionStyle: "hormozi-pop | bold-impact | clean-modern | minimal-clean | karaoke-box",
            captionAnimation: "pop | fade | slide-up | none",
            captionHighlightColor: "#facc15 | #4ade80 | #f87171 | #38bdf8 | #ffffff",
            captionFontSizePct: 100,
            captionYPct: 72,
            captionUppercase: false,
            colorGrade: "vibrant-hdr | cinematic-crisp | cinematic-moody | natural-clean",
            autoZoomEnabled: true,
            zoomIntensity: 1.12,
            flashEnabled: false,
            flashColor: "black | white",
            flashIntensity: 0.24,
            flashDurationMs: 160,
            shakeEnabled: false,
            shakeIntensity: 0.4,
            shakeDurationMs: 260,
            backgroundMusicEnabled: false,
            backgroundMusicVolume: 0.2,
            sfxIntensity: "subtle | medium | high",
            onScreenTextEnabled: false,
            onScreenTextYPct: 20,
            gamingHookBannerEnabled: false,
            endingEmoji: "",
          },
        },
        rationale: "Short explanation of why these visual/pacing/caption choices fit.",
      }),
      history ? `Conversation so far:\n${history}` : "",
      referenceSummary ? `Measured reference video signals:\n${referenceSummary}` : "",
      referenceMetrics ? `Structured reference metrics:\n${JSON.stringify(referenceMetrics)}` : "",
      currentTemplate
        ? `Current draft template JSON (refine incrementally rather than discarding user choices):\n${JSON.stringify(currentTemplate)}`
        : "",
      `User request: ${message}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const parts = [...safeFrames, { text: prompt }];

    try {
      const out = await runTaskWithFallback({
        task: safeFrames.length > 0 ? "video_analysis" : "editing_decisions",
        mode: effectiveMode,
        contents: parts,
        requirements: {
          requiresVision: safeFrames.length > 0,
          requiresJson: true,
        },
        maxPasses: 2,
      });

      const parsed = extractJsonFromModelText(out.text || "");
      if (!parsed || !parsed.template || typeof parsed.template !== "object") {
        return res.status(502).json({
          ok: false,
          error: "AI returned an unreadable template format. Please try rephrasing your prompt.",
        });
      }

      const fallbackAspect =
        referenceMetrics?.aspectRatio === "16:9" || referenceMetrics?.aspectRatio === "1:1"
          ? (referenceMetrics.aspectRatio as "16:9" | "1:1")
          : "9:16";
      const validation = validateTemplateSettings(parsed.template, fallbackAspect);
      const observations = Array.isArray(parsed.analysisObservations)
        ? parsed.analysisObservations.map((o) => String(o || "").trim()).filter(Boolean).slice(0, 6)
        : [];

      res.json({
        ok: true,
        modelUsed: out.modelUsed || selectedByAiHunt || "auto",
        providerUsed: out.providerUsed || "router",
        framesAnalyzed: safeFrames.length,
        reply:
          typeof parsed.reply === "string" && parsed.reply.trim()
            ? parsed.reply.trim()
            : "Created your validated Hope Clips template.",
        rationale: typeof parsed.rationale === "string" ? parsed.rationale.trim() : "",
        analysisObservations: observations,
        validationWarnings: validation.warnings,
        template: validation.template,
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error:
          err instanceof Error
            ? `AI Template Creator could not reach a configured model: ${err.message}`
            : "No AI model is currently available. Configure GEMINI_API_KEY, OPENROUTER_API_KEY, or GROQ_API_KEY.",
      });
    }
  });

  // --- CONVERSATIONAL STUDIO AI ASSISTANT ---
  app.post("/api/ai/studio-assistant", async (req: Request, res: Response) => {
    const message = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 1500) : "";
    if (!message) {
      return res.status(400).json({ ok: false, error: "Message is required." });
    }

    const clipSnapshot =
      req.body?.clipSnapshot && typeof req.body.clipSnapshot === "object"
        ? req.body.clipSnapshot
        : null;
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-6)
          .map((h: unknown) => {
            if (!h || typeof h !== "object") return null;
            const rec = h as Record<string, unknown>;
            const role = rec.role === "assistant" ? "Assistant" : "User";
            const text = typeof rec.text === "string" ? rec.text.slice(0, 400) : "";
            return text ? `${role}: ${text}` : null;
          })
          .filter(Boolean)
          .join("\n")
      : "";

    const prompt = [
      "You are the Hope Clips Studio AI Editing Assistant.",
      "Inspect the user's editing request and selected clip state, then return strict JSON ONLY.",
      "Never emit shell commands, arbitrary code, or unsupported tools.",
      `Allowed tools: ${ALLOWED_STUDIO_AI_TOOLS.join(", ")}`,
      "Response JSON schema:",
      JSON.stringify({
        reply: "Short friendly explanation of what you changed (or why confirmation is needed).",
        operations: [
          {
            tool: "one of the allowed tool names",
            args: {},
            requiresConfirmation: false,
            summary: "Plain-English change description",
          },
        ],
      }),
      "Tool arg hints:",
      "- set_caption_style: { style, animation, color ('yellow'|'green'|'red'|'blue'|'default'|'#hex'), fontSizePct (60-180), yPct (10-92), uppercase }",
      "- move_overlay: { yPct (5-92), xPct (5-95) }",
      "- resize_overlay: { widthPct (25-96), fontSizePct (60-180) }",
      "- add_zoom_pop: { enabled, intensity (1.02-1.35) }",
      "- set_flash_effect: { enabled, color ('black'|'white'), intensity (0.08-0.45), durationMs (80-320) }",
      "- set_shake_effect: { enabled, intensity (0.1-1.0), durationMs (120-480) }",
      "- update_audio_mix: { musicEnabled, musicVolume (0-1), sfxVolume (0-1) }",
      "- add_transition: { type ('dark-flash'|'cross-dissolve'|'zoom-wipe'), durationSec (0.1-1.0) }",
      "- apply_effect_preset: { preset ('cinematic'|'clean'|'vibrant') }",
      "- apply_template: { templateName, applyToAll (boolean; sets confirmation) }",
      "- generate_title_description: {}",
      "- undo_last_operation: {}",
      history ? `Recent chat:\n${history}` : "",
      clipSnapshot ? `Selected clip snapshot:\n${JSON.stringify(clipSnapshot)}` : "",
      `User instruction: ${message}`,
    ]
      .filter(Boolean)
      .join("\n");

    const rawAssistantMode = typeof req.body?.aiMode === "string" ? req.body.aiMode.trim().toLowerCase() : "hybrid";
    const assistantMode: AiExecutionMode = rawAssistantMode === "offline" ? "offline" : "hybrid";
    if (assistantMode === "offline") {
      const offErr = getOfflineExplanationForTask("studio_assistant");
      return res.status(offErr.statusCode).json({
        ok: false,
        code: offErr.code,
        offlineMode: true,
        localAlternative: offErr.localAlternative,
        error: offErr.message,
      });
    }

    try {
      const out = await runTaskWithFallback({
        task: "editing_decisions",
        mode: assistantMode,
        contents: [{ text: prompt }],
        maxPasses: 2,
      });

      const parsed = extractJsonFromModelText(out.text || "");
      const safeOps = validateStudioAiOperations(parsed?.operations);
      res.json({
        ok: true,
        modelUsed: out.modelUsed || "auto",
        providerUsed: out.providerUsed || "router",
        reply:
          typeof parsed?.reply === "string" && parsed.reply.trim()
            ? parsed.reply.trim()
            : safeOps.length > 0
            ? `Prepared ${safeOps.length} editing change(s).`
            : "I understood your message, though no direct clip edits were needed.",
        operations: safeOps,
      });
    } catch (err) {
      if (err instanceof OfflineModeError) {
        return res.status(err.statusCode).json({
          ok: false,
          code: err.code,
          offlineMode: true,
          localAlternative: err.localAlternative,
          error: err.message,
        });
      }
      res.status(503).json({
        ok: false,
        error:
          err instanceof Error
            ? `Studio AI Assistant could not reach a configured model: ${err.message}`
            : "No AI model is currently available. Configure GEMINI_API_KEY, OPENROUTER_API_KEY, or GROQ_API_KEY.",
      });
    }
  });

  // --- SOCIAL PUBLISHING & CONNECTED ACCOUNTS (REAL OAUTH STATUS ONLY) ---
  app.get("/api/publish/platforms", (_req: Request, res: Response) => {
    res.json({ ok: true, platforms: getPlatformCapabilities() });
  });

  app.get("/api/publish/accounts", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    if (!user) return res.json({ ok: true, accounts: [] });
    const accounts = readAccounts()
      .filter((a) => a.userId === user.id)
      .map(({ accessTokenEnc: _omit, ...rest }) => rest);
    res.json({ ok: true, accounts });
  });

  app.delete("/api/publish/accounts/:platform", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    if (!user) return res.status(401).json({ ok: false, error: "Sign in required." });
    const platform = req.params.platform as SocialPlatformId;
    const all = readAccounts();
    const filtered = all.filter((a) => !(a.userId === user.id && a.platform === platform));
    writeJsonAtomicSync(accountsPath, filtered);
    res.json({ ok: true, disconnected: platform });
  });

  app.get("/api/publish/history", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    if (!user) return res.json({ ok: true, posts: [] });
    const posts = readPublished()
      .filter((p) => p.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ ok: true, posts });
  });

  app.post("/api/publish/post", (req: Request, res: Response) => {
    const user = opts.getUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: "Sign in required to publish videos." });
    }
    const platform = req.body?.platform as SocialPlatformId;
    const cap = getPlatformCapabilities().find((p) => p.id === platform);
    if (!cap) {
      return res.status(400).json({ ok: false, error: "Unsupported platform selected." });
    }
    if (!cap.configured) {
      return res.status(400).json({
        ok: false,
        error: `${cap.name} OAuth is not configured on this server yet. Add ${cap.envVarsRequired.join(
          " and "
        )} in server environment variables to enable real direct publishing.`,
        envVarsRequired: cap.envVarsRequired,
      });
    }
    const account = readAccounts().find((a) => a.userId === user.id && a.platform === platform);
    if (!account) {
      return res.status(400).json({
        ok: false,
        error: `Connect your ${cap.name} account via OAuth before publishing.`,
      });
    }

    const record: PublishedPostRecord = {
      id: `pub_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      userId: user.id,
      platform,
      exportId: String(req.body?.exportId || ""),
      exportFilename: String(req.body?.exportFilename || ""),
      title: String(req.body?.title || "").slice(0, 140),
      description: String(req.body?.description || "").slice(0, 2000),
      caption: String(req.body?.caption || "").slice(0, 2000),
      status: "failed",
      platformPostId: null,
      platformUrl: null,
      scheduledFor: typeof req.body?.scheduledFor === "string" ? req.body.scheduledFor : null,
      error: `Direct ${cap.name} binary upload requires active OAuth session token exchange.`,
      createdAt: new Date().toISOString(),
    };
    const posts = readPublished();
    posts.unshift(record);
    writeJsonAtomicSync(publishedPath, posts.slice(0, 200));

    res.status(501).json({
      ok: false,
      post: record,
      error: record.error,
    });
  });
}
