import crypto from "crypto";
import fs from "fs";
import path from "path";
import { AsyncLocalStorage } from "async_hooks";

export type OwnerRole = "user" | "owner";

export type CreditActionType =
  | "video_analysis"
  | "audio_transcription"
  | "caption_generation"
  | "editing_decisions"
  | "text_generation"
  | "tts"
  | "podcast_generation"
  | "image_generation"
  | "ai_probe";

export const CREDIT_COSTS: Record<CreditActionType, number> = {
  video_analysis: 10,
  podcast_generation: 8,
  audio_transcription: 5,
  image_generation: 5,
  caption_generation: 3,
  editing_decisions: 3,
  tts: 3,
  text_generation: 2,
  ai_probe: 1,
};

export interface RequestAccessContext {
  actorKey: string;
  userId?: string;
  userEmail?: string;
  userRole: OwnerRole;
  isVerifiedOwner: boolean;
  ownerEmail?: string;
  ownerTokenJti?: string;
}

export interface CustomerCreditBucket {
  dayKey: string;
  monthKey: string;
  dailyCreditsUsed: number;
  monthlyCreditsUsed: number;
  dailyRequests: number;
  monthlyRequests: number;
  dailySpendUsd: number;
  monthlySpendUsd: number;
  updatedAt: string;
}

export interface OwnerActivityEntry {
  id: string;
  timestamp: string;
  ownerEmail: string;
  event:
    | "owner_claimed"
    | "owner_activated"
    | "owner_deactivated"
    | "credit_bypass"
    | "spend_cap_blocked";
  action?: string;
  creditsBypassed: number;
  estimatedCostUsd: number;
  modelUsed?: string;
  providerUsed?: string;
  note?: string;
}

export interface OwnerTotalsBucket {
  dayKey: string;
  monthKey: string;
  dailyRequests: number;
  monthlyRequests: number;
  dailyCreditsBypassed: number;
  monthlyCreditsBypassed: number;
  dailySpendUsd: number;
  monthlySpendUsd: number;
}

export interface EmergencySpendBucket {
  dayKey: string;
  monthKey: string;
  dailySpendUsd: number;
  monthlySpendUsd: number;
}

interface StoredOwnerConfig {
  ownerEmail: string;
  passcodeHash: string;
  claimedAt: string;
}

interface UsagePolicyStoreFile {
  version: number;
  savedAt: string;
  customerUsage: Record<string, CustomerCreditBucket>;
  ownerActivity: OwnerActivityEntry[];
  ownerTotals: OwnerTotalsBucket;
  emergencySpend: EmergencySpendBucket;
}

export class CreditLimitError extends Error {
  statusCode: number;
  code: string;
  dailyUsed: number;
  dailyLimit: number;
  monthlyUsed: number;
  monthlyLimit: number;

  constructor(opts: {
    message: string;
    dailyUsed: number;
    dailyLimit: number;
    monthlyUsed: number;
    monthlyLimit: number;
  }) {
    super(opts.message);
    this.name = "CreditLimitError";
    this.statusCode = 429;
    this.code = "APP_CREDIT_LIMIT_REACHED";
    this.dailyUsed = opts.dailyUsed;
    this.dailyLimit = opts.dailyLimit;
    this.monthlyUsed = opts.monthlyUsed;
    this.monthlyLimit = opts.monthlyLimit;
  }
}

export class EmergencySpendCapError extends Error {
  statusCode: number;
  code: string;
  dailySpendUsd: number;
  dailyCapUsd: number;
  monthlySpendUsd: number;
  monthlyCapUsd: number;

  constructor(opts: {
    message: string;
    dailySpendUsd: number;
    dailyCapUsd: number;
    monthlySpendUsd: number;
    monthlyCapUsd: number;
  }) {
    super(opts.message);
    this.name = "EmergencySpendCapError";
    this.statusCode = 429;
    this.code = "EMERGENCY_SPEND_CAP_REACHED";
    this.dailySpendUsd = opts.dailySpendUsd;
    this.dailyCapUsd = opts.dailyCapUsd;
    this.monthlySpendUsd = opts.monthlySpendUsd;
    this.monthlyCapUsd = opts.monthlyCapUsd;
  }
}

export const OWNER_COOKIE_NAME = "klipcut_owner";
export const APP_MODE_COOKIE_NAME = "klipcut_app_mode";
const OWNER_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_OWNER_ACTIVITY_ENTRIES = 250;

const usageContextStorage = new AsyncLocalStorage<RequestAccessContext>();

let ownerConfigPath: string | null = null;
let usageLedgerPath: string | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

let claimedOwner: StoredOwnerConfig | null = null;
const customerUsageMap = new Map<string, CustomerCreditBucket>();
let ownerActivityLog: OwnerActivityEntry[] = [];
const revokedOwnerTokens = new Map<string, number>();
const ownerAuthAttempts = new Map<string, { count: number; resetAt: number }>();

function getUtcDayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

function getUtcMonthKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 7);
}

let ownerTotals: OwnerTotalsBucket = {
  dayKey: getUtcDayKey(),
  monthKey: getUtcMonthKey(),
  dailyRequests: 0,
  monthlyRequests: 0,
  dailyCreditsBypassed: 0,
  monthlyCreditsBypassed: 0,
  dailySpendUsd: 0,
  monthlySpendUsd: 0,
};

let emergencySpend: EmergencySpendBucket = {
  dayKey: getUtcDayKey(),
  monthKey: getUtcMonthKey(),
  dailySpendUsd: 0,
  monthlySpendUsd: 0,
};

export function isOwnerModeFeatureEnabled(): boolean {
  const raw = (
    process.env.OWNER_MODE_ENABLED ??
    process.env.ENABLE_OWNER_MODE ??
    "true"
  )
    .trim()
    .toLowerCase();
  if (!raw) return true;
  return !["false", "0", "off", "no", "disabled"].includes(raw);
}

export function resolveRequestedAppMode(opts: {
  headerValue?: string | null;
  cookieValue?: string | null;
}): "owner" | "customer" {
  if (!isOwnerModeFeatureEnabled()) {
    return "customer";
  }
  const h = String(opts.headerValue || "").trim().toLowerCase();
  if (h === "customer") return "customer";
  if (h === "owner") return "owner";
  const c = String(opts.cookieValue || "").trim().toLowerCase();
  if (c === "customer") return "customer";
  return "owner";
}

export function getCreditLimitConfig() {
  const parsePos = (raw: string | undefined, fallback: number, min = 1, max = 1_000_000) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.max(min, Math.min(max, n));
  };
  return {
    dailyCreditLimit: Math.round(parsePos(process.env.APP_DAILY_CREDIT_LIMIT, 50, 1, 100_000)),
    monthlyCreditLimit: Math.round(
      parsePos(process.env.APP_MONTHLY_CREDIT_LIMIT, 500, 1, 1_000_000)
    ),
    emergencyDailySpendUsd: Number(
      parsePos(process.env.AI_EMERGENCY_DAILY_SPEND_USD, 25, 0.01, 100_000).toFixed(4)
    ),
    emergencyMonthlySpendUsd: Number(
      parsePos(process.env.AI_EMERGENCY_MONTHLY_SPEND_USD, 250, 0.01, 1_000_000).toFixed(4)
    ),
  };
}

export function normalizeOwnerEmail(email: string): string {
  return String(email || "").trim().toLowerCase();
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(String(a || ""), "utf8").digest();
  const hb = crypto.createHash("sha256").update(String(b || ""), "utf8").digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function hashOwnerPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(passcode, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyOwnerPasscode(passcode: string, storedHash: string): boolean {
  const parts = String(storedHash || "").split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function getEnvOwnerPasscode(): string {
  return (process.env.OWNER_PASSCODE || "").trim();
}

export function getEnvOwnerEmail(): string {
  return normalizeOwnerEmail(process.env.OWNER_EMAIL || "");
}

export function isOwnerConfigured(): boolean {
  return Boolean(getEnvOwnerPasscode() || claimedOwner?.passcodeHash);
}

export function getResolvedConfiguredOwnerEmail(): string {
  const envEmail = getEnvOwnerEmail();
  if (envEmail) return envEmail;
  return claimedOwner?.ownerEmail ? normalizeOwnerEmail(claimedOwner.ownerEmail) : "";
}

export function checkOwnerAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const key = String(ip || "unknown");
  const rec = ownerAuthAttempts.get(key);
  if (!rec || now > rec.resetAt) {
    ownerAuthAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  rec.count += 1;
  return rec.count <= 10;
}

export function resetOwnerAuthRateLimit(ip: string): void {
  ownerAuthAttempts.delete(String(ip || "unknown"));
}

export function claimFirstOwner(opts: {
  email: string;
  passcode: string;
  signedInUserEmail?: string | null;
}): { ok: true; ownerEmail: string } | { ok: false; status: number; error: string } {
  if (!isOwnerModeFeatureEnabled()) {
    return { ok: false, status: 403, error: "Owner Mode is disabled." };
  }
  if (isOwnerConfigured()) {
    return {
      ok: false,
      status: 409,
      error: "Application owner is already configured. Sign in using Owner Authentication.",
    };
  }
  const email = normalizeOwnerEmail(opts.email);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, status: 400, error: "Enter a valid owner email address." };
  }
  const envEmail = getEnvOwnerEmail();
  if (envEmail && !timingSafeEqualStrings(email, envEmail)) {
    return {
      ok: false,
      status: 403,
      error: "Email does not match the configured application owner.",
    };
  }
  if (opts.signedInUserEmail && !timingSafeEqualStrings(email, normalizeOwnerEmail(opts.signedInUserEmail))) {
    return {
      ok: false,
      status: 403,
      error: `Signed-in account (${opts.signedInUserEmail}) does not match the owner email being claimed. Sign out first or claim with the signed-in owner email.`,
    };
  }
  const passcode = String(opts.passcode || "");
  if (passcode.length < 8 || passcode.length > 128) {
    return { ok: false, status: 400, error: "Owner passcode must be between 8 and 128 characters." };
  }

  claimedOwner = {
    ownerEmail: email,
    passcodeHash: hashOwnerPasscode(passcode),
    claimedAt: new Date().toISOString(),
  };
  saveOwnerConfigSync();
  appendOwnerActivity({
    ownerEmail: email,
    event: "owner_claimed",
    creditsBypassed: 0,
    estimatedCostUsd: 0,
    note: "Initial owner credentials claimed and locked on server",
  });
  return { ok: true, ownerEmail: email };
}

export function authenticateOwnerCredentials(opts: {
  email: string;
  passcode: string;
  signedInUserEmail?: string | null;
}): { ok: true; ownerEmail: string } | { ok: false; status: number; error: string } {
  if (!isOwnerModeFeatureEnabled()) {
    return { ok: false, status: 403, error: "Owner Mode is disabled." };
  }
  if (!isOwnerConfigured()) {
    return {
      ok: false,
      status: 412,
      error: "Owner credentials are not configured yet. Complete initial Owner Setup first.",
    };
  }
  const email = normalizeOwnerEmail(opts.email);
  const passcode = String(opts.passcode || "");
  if (!email || !passcode) {
    return { ok: false, status: 400, error: "Owner email and passcode are required." };
  }

  const configuredEmail = getResolvedConfiguredOwnerEmail();
  if (configuredEmail && !timingSafeEqualStrings(email, configuredEmail)) {
    return {
      ok: false,
      status: 403,
      error: "Only the verified application owner can activate Owner Mode.",
    };
  }

  if (opts.signedInUserEmail) {
    const signedEmail = normalizeOwnerEmail(opts.signedInUserEmail);
    if (!timingSafeEqualStrings(signedEmail, email)) {
      return {
        ok: false,
        status: 403,
        error: `Currently signed in as regular account (${opts.signedInUserEmail}). Sign out or use your owner account to activate Owner Mode.`,
      };
    }
  }

  const envPass = getEnvOwnerPasscode();
  const passcodeValid = envPass
    ? timingSafeEqualStrings(passcode, envPass)
    : claimedOwner?.passcodeHash
    ? verifyOwnerPasscode(passcode, claimedOwner.passcodeHash)
    : false;

  if (!passcodeValid) {
    return {
      ok: false,
      status: 401,
      error: "Invalid owner credentials.",
    };
  }

  return { ok: true, ownerEmail: configuredEmail || email };
}

export function signOwnerSessionToken(ownerEmail: string, signingSecret: string): {
  token: string;
  jti: string;
  expiresAt: string;
} {
  const jti = `own_${crypto.randomBytes(10).toString("hex")}`;
  const exp = Date.now() + OWNER_TOKEN_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({
      scope: "owner",
      role: "owner",
      email: normalizeOwnerEmail(ownerEmail),
      jti,
      exp,
    }),
    "utf-8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", signingSecret)
    .update(payload)
    .digest("base64url");
  return {
    token: `${payload}.${sig}`,
    jti,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifyOwnerSessionToken(
  token: string | undefined | null,
  signingSecret: string
): { email: string; jti: string; exp: number } | null {
  if (!isOwnerModeFeatureEnabled()) return null;
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payload || !sig) return null;

  try {
    const expectedSig = crypto
      .createHmac("sha256", signingSecret)
      .update(payload)
      .digest("base64url");
    const sigBuf = Buffer.from(sig, "utf-8");
    const expBuf = Buffer.from(expectedSig, "utf-8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as {
      scope?: string;
      role?: string;
      email?: string;
      jti?: string;
      exp?: number;
    };
    const now = Date.now();
    if (
      parsed.scope !== "owner" ||
      parsed.role !== "owner" ||
      !parsed.email ||
      !parsed.jti ||
      typeof parsed.exp !== "number" ||
      now > parsed.exp
    ) {
      return null;
    }
    if (revokedOwnerTokens.has(parsed.jti)) {
      return null;
    }
    const configuredEmail = getResolvedConfiguredOwnerEmail();
    if (configuredEmail && !timingSafeEqualStrings(normalizeOwnerEmail(parsed.email), configuredEmail)) {
      return null;
    }
    return {
      email: normalizeOwnerEmail(parsed.email),
      jti: parsed.jti,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function revokeOwnerSessionByJti(jti: string | undefined | null, exp?: number): void {
  if (!jti) return;
  const now = Date.now();
  revokedOwnerTokens.set(jti, exp && exp > now ? exp : now + OWNER_TOKEN_TTL_MS);
  for (const [k, until] of revokedOwnerTokens.entries()) {
    if (until < now) revokedOwnerTokens.delete(k);
  }
}

export function runWithUsageContext<T>(ctx: RequestAccessContext, fn: () => T): T {
  return usageContextStorage.run(ctx, fn);
}

export function getActiveUsageContext(): RequestAccessContext {
  return (
    usageContextStorage.getStore() || {
      actorKey: "system",
      userRole: "user",
      isVerifiedOwner: false,
    }
  );
}

function rolloverCustomerBucket(b: CustomerCreditBucket, now = Date.now()): CustomerCreditBucket {
  const dayKey = getUtcDayKey(now);
  const monthKey = getUtcMonthKey(now);
  if (b.dayKey !== dayKey) {
    b.dayKey = dayKey;
    b.dailyCreditsUsed = 0;
    b.dailyRequests = 0;
    b.dailySpendUsd = 0;
  }
  if (b.monthKey !== monthKey) {
    b.monthKey = monthKey;
    b.monthlyCreditsUsed = 0;
    b.monthlyRequests = 0;
    b.monthlySpendUsd = 0;
  }
  return b;
}

function getOrCreateCustomerBucket(actorKey: string, now = Date.now()): CustomerCreditBucket {
  let b = customerUsageMap.get(actorKey);
  if (!b) {
    b = {
      dayKey: getUtcDayKey(now),
      monthKey: getUtcMonthKey(now),
      dailyCreditsUsed: 0,
      monthlyCreditsUsed: 0,
      dailyRequests: 0,
      monthlyRequests: 0,
      dailySpendUsd: 0,
      monthlySpendUsd: 0,
      updatedAt: new Date(now).toISOString(),
    };
    customerUsageMap.set(actorKey, b);
  }
  return rolloverCustomerBucket(b, now);
}

function rolloverOwnerTotals(now = Date.now()): OwnerTotalsBucket {
  const dayKey = getUtcDayKey(now);
  const monthKey = getUtcMonthKey(now);
  if (ownerTotals.dayKey !== dayKey) {
    ownerTotals.dayKey = dayKey;
    ownerTotals.dailyRequests = 0;
    ownerTotals.dailyCreditsBypassed = 0;
    ownerTotals.dailySpendUsd = 0;
  }
  if (ownerTotals.monthKey !== monthKey) {
    ownerTotals.monthKey = monthKey;
    ownerTotals.monthlyRequests = 0;
    ownerTotals.monthlyCreditsBypassed = 0;
    ownerTotals.monthlySpendUsd = 0;
  }
  return ownerTotals;
}

function rolloverEmergencySpend(now = Date.now()): EmergencySpendBucket {
  const dayKey = getUtcDayKey(now);
  const monthKey = getUtcMonthKey(now);
  if (emergencySpend.dayKey !== dayKey) {
    emergencySpend.dayKey = dayKey;
    emergencySpend.dailySpendUsd = 0;
  }
  if (emergencySpend.monthKey !== monthKey) {
    emergencySpend.monthKey = monthKey;
    emergencySpend.monthlySpendUsd = 0;
  }
  return emergencySpend;
}

export function estimateActionCostUsd(
  action: CreditActionType,
  estimatedTokens = 0,
  provider?: string
): number {
  const baseByAction: Record<CreditActionType, number> = {
    video_analysis: 0.015,
    podcast_generation: 0.012,
    audio_transcription: 0.005,
    image_generation: 0.03,
    caption_generation: 0.004,
    editing_decisions: 0.004,
    tts: 0.006,
    text_generation: 0.002,
    ai_probe: 0.0005,
  };
  const per1kTokens = provider === "openai" ? 0.0025 : provider === "groq" ? 0.0006 : 0.0008;
  const tokCost = Math.max(0, estimatedTokens) > 0 ? (estimatedTokens / 1000) * per1kTokens : 0;
  return Number(Math.max(baseByAction[action] || 0.002, tokCost).toFixed(6));
}

export function appendOwnerActivity(entry: Omit<OwnerActivityEntry, "id" | "timestamp">): OwnerActivityEntry {
  const full: OwnerActivityEntry = {
    id: `ownlog_${crypto.randomBytes(5).toString("hex")}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  ownerActivityLog.unshift(full);
  if (ownerActivityLog.length > MAX_OWNER_ACTIVITY_ENTRIES) {
    ownerActivityLog.length = MAX_OWNER_ACTIVITY_ENTRIES;
  }
  scheduleUsagePersist();
  return full;
}

export function enforceAiCreditAndSpendGuard(
  action: CreditActionType,
  estimatedTokens = 0,
  ctxOverride?: RequestAccessContext,
  now = Date.now()
): {
  allowed: true;
  bypassedCredits: boolean;
  creditsCost: number;
  estimatedCostUsd: number;
} {
  const ctx = ctxOverride || getActiveUsageContext();
  const cfg = getCreditLimitConfig();
  const spend = rolloverEmergencySpend(now);
  const estUsd = estimateActionCostUsd(action, estimatedTokens);

  // 1. Emergency platform spending cap ALWAYS applies (even in verified Owner Mode!)
  if (
    spend.dailySpendUsd + estUsd > cfg.emergencyDailySpendUsd ||
    spend.monthlySpendUsd + estUsd > cfg.emergencyMonthlySpendUsd
  ) {
    if (ctx.isVerifiedOwner && ctx.ownerEmail) {
      appendOwnerActivity({
        ownerEmail: ctx.ownerEmail,
        event: "spend_cap_blocked",
        action,
        creditsBypassed: 0,
        estimatedCostUsd: estUsd,
        note: `Emergency spending cap active ($${spend.dailySpendUsd.toFixed(2)}/$${cfg.emergencyDailySpendUsd.toFixed(2)} daily)`,
      });
    }
    throw new EmergencySpendCapError({
      message: `Emergency AI spending cap reached ($${spend.dailySpendUsd.toFixed(2)} / $${cfg.emergencyDailySpendUsd.toFixed(2)} daily). Provider billing protection remains active even in Owner Mode.`,
      dailySpendUsd: Number(spend.dailySpendUsd.toFixed(4)),
      dailyCapUsd: cfg.emergencyDailySpendUsd,
      monthlySpendUsd: Number(spend.monthlySpendUsd.toFixed(4)),
      monthlyCapUsd: cfg.emergencyMonthlySpendUsd,
    });
  }

  const creditCost = CREDIT_COSTS[action] ?? 2;

  // 2. Application daily/monthly credit limits are bypassed ONLY for verified active Owner Mode
  if (ctx.isVerifiedOwner && isOwnerModeFeatureEnabled()) {
    return {
      allowed: true,
      bypassedCredits: true,
      creditsCost: creditCost,
      estimatedCostUsd: estUsd,
    };
  }

  // 3. Enforce customer daily & monthly credit limits on the server
  const bucket = getOrCreateCustomerBucket(ctx.actorKey || "anon", now);
  if (bucket.dailyCreditsUsed + creditCost > cfg.dailyCreditLimit) {
    throw new CreditLimitError({
      message: `Daily AI credit limit reached (${bucket.dailyCreditsUsed}/${cfg.dailyCreditLimit} credits used today). Try Offline Mode or wait for the daily UTC reset.`,
      dailyUsed: bucket.dailyCreditsUsed,
      dailyLimit: cfg.dailyCreditLimit,
      monthlyUsed: bucket.monthlyCreditsUsed,
      monthlyLimit: cfg.monthlyCreditLimit,
    });
  }
  if (bucket.monthlyCreditsUsed + creditCost > cfg.monthlyCreditLimit) {
    throw new CreditLimitError({
      message: `Monthly AI credit limit reached (${bucket.monthlyCreditsUsed}/${cfg.monthlyCreditLimit} credits used this month). Try Offline Mode or wait for next month's reset.`,
      dailyUsed: bucket.dailyCreditsUsed,
      dailyLimit: cfg.dailyCreditLimit,
      monthlyUsed: bucket.monthlyCreditsUsed,
      monthlyLimit: cfg.monthlyCreditLimit,
    });
  }

  return {
    allowed: true,
    bypassedCredits: false,
    creditsCost: creditCost,
    estimatedCostUsd: estUsd,
  };
}

export function recordAiUsageOutcome(opts: {
  action: CreditActionType;
  estimatedTokens?: number;
  modelUsed?: string;
  providerUsed?: string;
  ctxOverride?: RequestAccessContext;
  now?: number;
}): void {
  const now = opts.now ?? Date.now();
  const ctx = opts.ctxOverride || getActiveUsageContext();
  const creditCost = CREDIT_COSTS[opts.action] ?? 2;
  const estUsd = estimateActionCostUsd(
    opts.action,
    opts.estimatedTokens || 0,
    opts.providerUsed
  );

  // Global emergency spending tracker always increments for both customer and owner calls
  const spend = rolloverEmergencySpend(now);
  spend.dailySpendUsd = Number((spend.dailySpendUsd + estUsd).toFixed(6));
  spend.monthlySpendUsd = Number((spend.monthlySpendUsd + estUsd).toFixed(6));

  // Separate Owner activity ledger vs Customer credit ledger
  if (ctx.isVerifiedOwner && isOwnerModeFeatureEnabled()) {
    const totals = rolloverOwnerTotals(now);
    totals.dailyRequests += 1;
    totals.monthlyRequests += 1;
    totals.dailyCreditsBypassed += creditCost;
    totals.monthlyCreditsBypassed += creditCost;
    totals.dailySpendUsd = Number((totals.dailySpendUsd + estUsd).toFixed(6));
    totals.monthlySpendUsd = Number((totals.monthlySpendUsd + estUsd).toFixed(6));

    appendOwnerActivity({
      ownerEmail: ctx.ownerEmail || getResolvedConfiguredOwnerEmail() || "owner",
      event: "credit_bypass",
      action: opts.action,
      creditsBypassed: creditCost,
      estimatedCostUsd: estUsd,
      modelUsed: opts.modelUsed,
      providerUsed: opts.providerUsed,
    });
    return;
  }

  const bucket = getOrCreateCustomerBucket(ctx.actorKey || "anon", now);
  bucket.dailyCreditsUsed += creditCost;
  bucket.monthlyCreditsUsed += creditCost;
  bucket.dailyRequests += 1;
  bucket.monthlyRequests += 1;
  bucket.dailySpendUsd = Number((bucket.dailySpendUsd + estUsd).toFixed(6));
  bucket.monthlySpendUsd = Number((bucket.monthlySpendUsd + estUsd).toFixed(6));
  bucket.updatedAt = new Date(now).toISOString();
  scheduleUsagePersist();
}

export function getCustomerCreditSummary(actorKey: string, now = Date.now()) {
  const cfg = getCreditLimitConfig();
  const bucket = getOrCreateCustomerBucket(actorKey || "anon", now);
  return {
    dailyCreditsUsed: bucket.dailyCreditsUsed,
    dailyCreditLimit: cfg.dailyCreditLimit,
    dailyCreditsRemaining: Math.max(0, cfg.dailyCreditLimit - bucket.dailyCreditsUsed),
    monthlyCreditsUsed: bucket.monthlyCreditsUsed,
    monthlyCreditLimit: cfg.monthlyCreditLimit,
    monthlyCreditsRemaining: Math.max(0, cfg.monthlyCreditLimit - bucket.monthlyCreditsUsed),
    dailyRequests: bucket.dailyRequests,
    monthlyRequests: bucket.monthlyRequests,
    dayKey: bucket.dayKey,
    monthKey: bucket.monthKey,
  };
}

export function getEmergencySpendSummary(now = Date.now()) {
  const cfg = getCreditLimitConfig();
  const spend = rolloverEmergencySpend(now);
  return {
    dailySpendUsd: Number(spend.dailySpendUsd.toFixed(4)),
    dailyCapUsd: cfg.emergencyDailySpendUsd,
    monthlySpendUsd: Number(spend.monthlySpendUsd.toFixed(4)),
    monthlyCapUsd: cfg.emergencyMonthlySpendUsd,
    capReached:
      spend.dailySpendUsd >= cfg.emergencyDailySpendUsd ||
      spend.monthlySpendUsd >= cfg.emergencyMonthlySpendUsd,
  };
}

export function getOwnerActivityReport(now = Date.now()) {
  const totals = rolloverOwnerTotals(now);
  return {
    totals: {
      ...totals,
      dailySpendUsd: Number(totals.dailySpendUsd.toFixed(4)),
      monthlySpendUsd: Number(totals.monthlySpendUsd.toFixed(4)),
    },
    entries: [...ownerActivityLog],
    emergencySpendCap: getEmergencySpendSummary(now),
  };
}

export function getPublicOwnerStatus(ctx: RequestAccessContext, now = Date.now()) {
  const featureEnabled = isOwnerModeFeatureEnabled();
  const active = Boolean(featureEnabled && ctx.isVerifiedOwner);
  const customerUsage = getCustomerCreditSummary(ctx.actorKey, now);
  const emergencySpendCap = getEmergencySpendSummary(now);
  return {
    featureEnabled,
    ownerConfigured: featureEnabled,
    active,
    mode: active ? ("owner" as const) : ("customer" as const),
    ownerEmail: active ? ctx.ownerEmail || "Open Owner Mode" : null,
    role: active ? ("owner" as const) : ("user" as const),
    creditsBypassed: active,
    providerRateLimitsEnforced: true,
    billingCapsEnforced: true,
    customerUsage,
    emergencySpendCap,
    ownerTotals: active
      ? {
          ...rolloverOwnerTotals(now),
          dailySpendUsd: Number(ownerTotals.dailySpendUsd.toFixed(4)),
          monthlySpendUsd: Number(ownerTotals.monthlySpendUsd.toFixed(4)),
        }
      : undefined,
  };
}

function saveOwnerConfigSync(): void {
  if (!ownerConfigPath || !claimedOwner) return;
  try {
    fs.mkdirSync(path.dirname(ownerConfigPath), { recursive: true });
    fs.writeFileSync(ownerConfigPath, JSON.stringify(claimedOwner, null, 2), { mode: 0o600 });
  } catch (err) {
    console.warn("[usagePolicy] Failed saving owner config:", err instanceof Error ? err.message : String(err));
  }
}

export function scheduleUsagePersist(): void {
  if (!usageLedgerPath) return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    flushUsagePolicySync();
  }, 500);
}

export function flushUsagePolicySync(): void {
  if (!usageLedgerPath) return;
  try {
    const payload: UsagePolicyStoreFile = {
      version: 1,
      savedAt: new Date().toISOString(),
      customerUsage: Object.fromEntries(customerUsageMap.entries()),
      ownerActivity: ownerActivityLog.slice(0, MAX_OWNER_ACTIVITY_ENTRIES),
      ownerTotals,
      emergencySpend,
    };
    fs.mkdirSync(path.dirname(usageLedgerPath), { recursive: true });
    fs.writeFileSync(usageLedgerPath, JSON.stringify(payload, null, 2), "utf8");
  } catch (err) {
    console.warn("[usagePolicy] Failed persisting usage ledger:", err instanceof Error ? err.message : String(err));
  }
}

export function initUsagePolicyStore(workRoot: string): void {
  ownerConfigPath = path.join(workRoot, "owner_config.json");
  usageLedgerPath = path.join(workRoot, "usage_ledger.json");

  try {
    if (fs.existsSync(ownerConfigPath)) {
      const parsed = JSON.parse(fs.readFileSync(ownerConfigPath, "utf8")) as Partial<StoredOwnerConfig>;
      if (parsed?.ownerEmail && parsed?.passcodeHash) {
        claimedOwner = {
          ownerEmail: normalizeOwnerEmail(parsed.ownerEmail),
          passcodeHash: String(parsed.passcodeHash),
          claimedAt: parsed.claimedAt || new Date().toISOString(),
        };
      }
    }
  } catch (err) {
    console.warn("[usagePolicy] Failed loading owner config:", err instanceof Error ? err.message : String(err));
  }

  try {
    if (fs.existsSync(usageLedgerPath)) {
      const parsed = JSON.parse(fs.readFileSync(usageLedgerPath, "utf8")) as Partial<UsagePolicyStoreFile>;
      const now = Date.now();
      if (parsed.customerUsage && typeof parsed.customerUsage === "object") {
        for (const [k, b] of Object.entries(parsed.customerUsage)) {
          if (b && typeof b === "object") {
            customerUsageMap.set(k, rolloverCustomerBucket({ ...b }, now));
          }
        }
      }
      if (Array.isArray(parsed.ownerActivity)) {
        ownerActivityLog = parsed.ownerActivity.slice(0, MAX_OWNER_ACTIVITY_ENTRIES);
      }
      if (parsed.ownerTotals && typeof parsed.ownerTotals === "object") {
        ownerTotals = { ...parsed.ownerTotals };
        rolloverOwnerTotals(now);
      }
      if (parsed.emergencySpend && typeof parsed.emergencySpend === "object") {
        emergencySpend = { ...parsed.emergencySpend };
        rolloverEmergencySpend(now);
      }
    }
  } catch (err) {
    console.warn("[usagePolicy] Failed loading usage ledger:", err instanceof Error ? err.message : String(err));
  }
}

export function _resetUsagePolicyForTests(): void {
  claimedOwner = null;
  customerUsageMap.clear();
  ownerActivityLog = [];
  revokedOwnerTokens.clear();
  ownerAuthAttempts.clear();
  ownerConfigPath = null;
  usageLedgerPath = null;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  const now = Date.now();
  ownerTotals = {
    dayKey: getUtcDayKey(now),
    monthKey: getUtcMonthKey(now),
    dailyRequests: 0,
    monthlyRequests: 0,
    dailyCreditsBypassed: 0,
    monthlyCreditsBypassed: 0,
    dailySpendUsd: 0,
    monthlySpendUsd: 0,
  };
  emergencySpend = {
    dayKey: getUtcDayKey(now),
    monthKey: getUtcMonthKey(now),
    dailySpendUsd: 0,
    monthlySpendUsd: 0,
  };
}
