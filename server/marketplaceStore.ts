import crypto from "crypto";
import fs from "fs";
import path from "path";
import { writeJsonAtomicSync } from "./storageAdapter.ts";

export type MarketplaceCategory =
  | "gaming"
  | "podcast"
  | "streamer"
  | "cinematic"
  | "relatable"
  | "captions"
  | "educational"
  | "custom";

export interface MarketplaceTemplateVersion {
  version: number;
  updatedAt: string;
  changelog: string;
  settings: Record<string, unknown>;
}

export interface MarketplaceTemplateRecord {
  id: string;
  name: string;
  description: string;
  category: MarketplaceCategory;
  tags: string[];
  visibility: "public" | "private";
  source: "community" | "ai_generated";
  ownerUserId: string;
  ownerName: string;
  license: string;
  attribution: string;
  aspectRatio: string;
  videoMode: string;
  settings: Record<string, unknown>;
  previewSummary: string[];
  explanation?: string;
  version: number;
  versionHistory: MarketplaceTemplateVersion[];
  downloads: number;
  likes: number;
  moderationStatus: "active" | "flagged" | "removed";
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceReportRecord {
  id: string;
  templateId: string;
  reporterUserId: string | null;
  reason: string;
  details: string;
  createdAt: string;
}

const VALID_CATEGORIES = new Set<MarketplaceCategory>([
  "gaming",
  "podcast",
  "streamer",
  "cinematic",
  "relatable",
  "captions",
  "educational",
  "custom",
]);

function sanitizeStr(val: unknown, maxLen: number): string {
  if (typeof val !== "string") return "";
  return val.replace(/[\u0000-\u0008\u000B-\u001F]/g, "").trim().slice(0, maxLen);
}

function sanitizeSettingsObject(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Template settings must be a valid JSON object.");
  }
  const serialized = JSON.stringify(raw);
  if (serialized.length > 60_000) {
    throw new Error("Template settings payload exceeds 60 KB limit.");
  }
  const parsed = JSON.parse(serialized) as Record<string, unknown>;
  // Block prototype pollution keys
  for (const key of ["__proto__", "constructor", "prototype"]) {
    if (key in parsed) delete parsed[key];
  }
  return parsed;
}

export class MarketplaceStore {
  private templatesPath: string;
  private reportsPath: string;
  private templates: MarketplaceTemplateRecord[] = [];
  private reports: MarketplaceReportRecord[] = [];

  constructor(dataRoot: string) {
    fs.mkdirSync(dataRoot, { recursive: true });
    this.templatesPath = path.join(dataRoot, "marketplace_templates.json");
    this.reportsPath = path.join(dataRoot, "marketplace_reports.json");
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(this.templatesPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.templatesPath, "utf-8"));
        if (Array.isArray(parsed)) this.templates = parsed;
      }
    } catch {
      this.templates = [];
    }
    try {
      if (fs.existsSync(this.reportsPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.reportsPath, "utf-8"));
        if (Array.isArray(parsed)) this.reports = parsed;
      }
    } catch {
      this.reports = [];
    }
  }

  private saveTemplates(): void {
    writeJsonAtomicSync(this.templatesPath, this.templates);
  }

  private saveReports(): void {
    writeJsonAtomicSync(this.reportsPath, this.reports);
  }

  listPublic(params: {
    q?: string;
    category?: string;
    sort?: "newest" | "downloads" | "popular";
    viewerUserId?: string | null;
  }): MarketplaceTemplateRecord[] {
    const q = (params.q || "").trim().toLowerCase();
    const cat = (params.category || "").trim().toLowerCase();
    const out = this.templates.filter((t) => {
      if (t.moderationStatus === "removed") return false;
      const isVisible =
        t.visibility === "public" ||
        (params.viewerUserId && t.ownerUserId === params.viewerUserId);
      if (!isVisible) return false;
      if (cat && cat !== "all" && t.category !== cat) return false;
      if (q) {
        const hay = `${t.name} ${t.description} ${t.ownerName} ${t.category} ${t.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (params.sort === "downloads") {
      out.sort((a, b) => b.downloads - a.downloads || b.updatedAt.localeCompare(a.updatedAt));
    } else if (params.sort === "popular") {
      out.sort((a, b) => b.likes + b.downloads - (a.likes + a.downloads));
    } else {
      out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return out;
  }

  listMine(ownerUserId: string): MarketplaceTemplateRecord[] {
    return this.templates
      .filter((t) => t.ownerUserId === ownerUserId && t.moderationStatus !== "removed")
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getById(id: string): MarketplaceTemplateRecord | null {
    return this.templates.find((t) => t.id === id) || null;
  }

  create(input: {
    ownerUserId: string;
    ownerName: string;
    name: unknown;
    description?: unknown;
    category?: unknown;
    tags?: unknown;
    visibility?: unknown;
    source?: unknown;
    license?: unknown;
    attribution?: unknown;
    aspectRatio?: unknown;
    videoMode?: unknown;
    settings: unknown;
    previewSummary?: unknown;
    explanation?: unknown;
  }): MarketplaceTemplateRecord {
    const name = sanitizeStr(input.name, 80);
    if (!name) throw new Error("Template name is required.");
    const settings = sanitizeSettingsObject(input.settings);
    const rawCat = sanitizeStr(input.category, 32).toLowerCase() as MarketplaceCategory;
    const category: MarketplaceCategory = VALID_CATEGORIES.has(rawCat) ? rawCat : "custom";
    const visibility: "public" | "private" =
      input.visibility === "public" ? "public" : "private";
    const source: "community" | "ai_generated" =
      input.source === "ai_generated" ? "ai_generated" : "community";
    const tags = Array.isArray(input.tags)
      ? input.tags
          .map((t) => sanitizeStr(t, 28).toLowerCase())
          .filter(Boolean)
          .slice(0, 8)
      : [];
    const previewSummary = Array.isArray(input.previewSummary)
      ? input.previewSummary.map((s) => sanitizeStr(s, 60)).filter(Boolean).slice(0, 6)
      : [];
    const now = new Date().toISOString();

    const record: MarketplaceTemplateRecord = {
      id: `tpl_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      name,
      description: sanitizeStr(input.description, 400) || "Custom Hope Clips editing template.",
      category,
      tags,
      visibility,
      source,
      ownerUserId: input.ownerUserId,
      ownerName: sanitizeStr(input.ownerName, 60) || "Creator",
      license: sanitizeStr(input.license, 60) || "CC BY 4.0",
      attribution: sanitizeStr(input.attribution, 120) || sanitizeStr(input.ownerName, 60) || "Creator",
      aspectRatio: sanitizeStr(input.aspectRatio, 10) || "9:16",
      videoMode: sanitizeStr(input.videoMode, 24) || "standard",
      settings,
      previewSummary,
      explanation: sanitizeStr(input.explanation, 600) || undefined,
      version: 1,
      versionHistory: [
        {
          version: 1,
          updatedAt: now,
          changelog: "Initial version",
          settings,
        },
      ],
      downloads: 0,
      likes: 0,
      moderationStatus: "active",
      createdAt: now,
      updatedAt: now,
    };

    this.templates.unshift(record);
    this.saveTemplates();
    return record;
  }

  update(
    id: string,
    ownerUserId: string,
    patch: {
      name?: unknown;
      description?: unknown;
      category?: unknown;
      tags?: unknown;
      visibility?: unknown;
      license?: unknown;
      attribution?: unknown;
      settings?: unknown;
      previewSummary?: unknown;
      changelog?: unknown;
    }
  ): MarketplaceTemplateRecord {
    const idx = this.templates.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error("Template not found.");
    const existing = this.templates[idx];
    if (existing.ownerUserId !== ownerUserId) {
      throw new Error("FORBIDDEN");
    }

    const now = new Date().toISOString();
    const next: MarketplaceTemplateRecord = { ...existing, updatedAt: now };

    if (patch.name !== undefined) {
      const n = sanitizeStr(patch.name, 80);
      if (!n) throw new Error("Template name cannot be empty.");
      next.name = n;
    }
    if (patch.description !== undefined) {
      next.description = sanitizeStr(patch.description, 400);
    }
    if (patch.category !== undefined) {
      const c = sanitizeStr(patch.category, 32).toLowerCase() as MarketplaceCategory;
      if (VALID_CATEGORIES.has(c)) next.category = c;
    }
    if (Array.isArray(patch.tags)) {
      next.tags = patch.tags
        .map((t) => sanitizeStr(t, 28).toLowerCase())
        .filter(Boolean)
        .slice(0, 8);
    }
    if (patch.visibility === "public" || patch.visibility === "private") {
      next.visibility = patch.visibility;
    }
    if (patch.license !== undefined) {
      next.license = sanitizeStr(patch.license, 60) || existing.license;
    }
    if (patch.attribution !== undefined) {
      next.attribution = sanitizeStr(patch.attribution, 120) || existing.attribution;
    }
    if (Array.isArray(patch.previewSummary)) {
      next.previewSummary = patch.previewSummary
        .map((s) => sanitizeStr(s, 60))
        .filter(Boolean)
        .slice(0, 6);
    }
    if (patch.settings !== undefined) {
      const nextSettings = sanitizeSettingsObject(patch.settings);
      next.settings = nextSettings;
      next.version = existing.version + 1;
      next.versionHistory = [
        {
          version: next.version,
          updatedAt: now,
          changelog: sanitizeStr(patch.changelog, 160) || `Updated to v${next.version}`,
          settings: nextSettings,
        },
        ...(existing.versionHistory || []).slice(0, 14),
      ];
    }

    this.templates[idx] = next;
    this.saveTemplates();
    return next;
  }

  delete(id: string, ownerUserId: string): boolean {
    const idx = this.templates.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    if (this.templates[idx].ownerUserId !== ownerUserId) {
      throw new Error("FORBIDDEN");
    }
    this.templates.splice(idx, 1);
    this.saveTemplates();
    return true;
  }

  recordDownload(id: string, viewerUserId?: string | null): MarketplaceTemplateRecord {
    const idx = this.templates.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error("Template not found.");
    const t = this.templates[idx];
    if (t.moderationStatus === "removed") throw new Error("Template is unavailable.");
    if (t.visibility !== "public" && (!viewerUserId || t.ownerUserId !== viewerUserId)) {
      throw new Error("FORBIDDEN");
    }
    const updated = { ...t, downloads: t.downloads + 1 };
    this.templates[idx] = updated;
    this.saveTemplates();
    return updated;
  }

  reportTemplate(input: {
    templateId: string;
    reporterUserId: string | null;
    reason: unknown;
    details?: unknown;
  }): MarketplaceReportRecord {
    const existing = this.templates.find((t) => t.id === input.templateId);
    if (!existing) throw new Error("Template not found.");
    const reason = sanitizeStr(input.reason, 80);
    if (!reason) throw new Error("Report reason is required.");
    const report: MarketplaceReportRecord = {
      id: `rpt_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      templateId: input.templateId,
      reporterUserId: input.reporterUserId,
      reason,
      details: sanitizeStr(input.details, 400),
      createdAt: new Date().toISOString(),
    };
    this.reports.unshift(report);
    const reportsForTpl = this.reports.filter((r) => r.templateId === input.templateId).length;
    if (reportsForTpl >= 3 && existing.moderationStatus === "active") {
      existing.moderationStatus = "flagged";
      this.saveTemplates();
    }
    this.saveReports();
    return report;
  }

  getReportCount(templateId: string): number {
    return this.reports.filter((r) => r.templateId === templateId).length;
  }
}
