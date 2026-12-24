import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  buildBuiltinCompositeEffectRecords,
  type CapabilityExtensionProposal,
  type CompositeEffectDefinition,
  type MissingCapabilitySpec,
  verifyEffectPreviewAndExport,
} from "../src/lib/effectRegistry.ts";
import { sanitizeEffectLayers } from "../src/lib/effectLayers.ts";

interface EffectRegistryFile {
  version: number;
  savedAt: string;
  effects: CompositeEffectDefinition[];
  proposals: CapabilityExtensionProposal[];
}

const MAX_SAVED_EFFECTS = 120;
const MAX_PROPOSALS = 60;

let registryPath: string | null = null;
let sandboxDir: string | null = null;
let effects: CompositeEffectDefinition[] = [];
let proposals: CapabilityExtensionProposal[] = [];

function ensureInsideBase(baseDir: string, targetPath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error("Refused path outside isolated extension sandbox.");
  }
  return resolvedTarget;
}

function safeFileSlug(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64) || "extension";
}

function persistRegistrySync(): void {
  if (!registryPath) return;
  try {
    fs.mkdirSync(path.dirname(registryPath), { recursive: true });
    const payload: EffectRegistryFile = {
      version: 1,
      savedAt: new Date().toISOString(),
      effects: effects.slice(0, MAX_SAVED_EFFECTS),
      proposals: proposals.slice(0, MAX_PROPOSALS),
    };
    fs.writeFileSync(registryPath, JSON.stringify(payload, null, 2), "utf8");
  } catch (err) {
    console.warn("[effectRegistryStore] Failed to persist registry:", err instanceof Error ? err.message : String(err));
  }
}

export function initEffectRegistryStore(workRoot: string): void {
  registryPath = path.join(workRoot, "effect_registry.json");
  sandboxDir = path.join(workRoot, "extension_proposals");
  effects = [];
  proposals = [];
  try {
    if (fs.existsSync(registryPath)) {
      const raw = JSON.parse(fs.readFileSync(registryPath, "utf8")) as Partial<EffectRegistryFile>;
      if (Array.isArray(raw.effects)) {
        effects = raw.effects.filter((e) => e && typeof e.id === "string" && typeof e.name === "string");
      }
      if (Array.isArray(raw.proposals)) {
        proposals = raw.proposals.filter((p) => p && typeof p.id === "string" && typeof p.title === "string");
      }
    }
  } catch {
    effects = [];
    proposals = [];
  }

  // Ensure built-in validated composite effects are always present without duplicating
  const existingIds = new Set(effects.map((e) => e.id));
  for (const builtin of buildBuiltinCompositeEffectRecords(15)) {
    if (!existingIds.has(builtin.id)) {
      effects.push(builtin);
    }
  }
  persistRegistrySync();
}

export function listSavedEffects(): CompositeEffectDefinition[] {
  return [...effects].sort((a, b) => {
    if (a.createdBy === "builtin" && b.createdBy !== "builtin") return 1;
    if (b.createdBy === "builtin" && a.createdBy !== "builtin") return -1;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
}

export function saveCompositeEffect(
  effect: CompositeEffectDefinition,
  clipDurationSec = 15
): CompositeEffectDefinition {
  const safeLayers = sanitizeEffectLayers(effect.effectLayers);
  const verification = verifyEffectPreviewAndExport(safeLayers, clipDurationSec);
  const now = new Date().toISOString();

  // Deduplicate by matching name (case-insensitive) for non-builtin AI effects so
  // repeated prompts update & increment useCount rather than cluttering the registry.
  const matchIdx = effects.findIndex(
    (e) =>
      e.id === effect.id ||
      (e.createdBy !== "builtin" &&
        e.name.trim().toLowerCase() === effect.name.trim().toLowerCase())
  );

  const sanitized: CompositeEffectDefinition = {
    ...effect,
    name: effect.name.trim().slice(0, 80) || "Custom AI Effect",
    description: effect.description.trim().slice(0, 260),
    effectLayers: safeLayers,
    previewExportParity: verification.parity,
    validationStatus: verification.ok ? "validated" : "limited",
    validationNotes: verification.warnings,
    updatedAt: now,
  };

  if (matchIdx >= 0) {
    const prev = effects[matchIdx];
    const updated: CompositeEffectDefinition = {
      ...sanitized,
      id: prev.id,
      createdAt: prev.createdAt,
      useCount: (prev.useCount || 0) + 1,
    };
    effects[matchIdx] = updated;
    persistRegistrySync();
    return updated;
  }

  effects.unshift(sanitized);
  if (effects.length > MAX_SAVED_EFFECTS) {
    effects = effects.slice(0, MAX_SAVED_EFFECTS);
  }
  persistRegistrySync();
  return sanitized;
}

export function incrementEffectUseCount(id: string): CompositeEffectDefinition | null {
  const found = effects.find((e) => e.id === id);
  if (!found) return null;
  found.useCount = (found.useCount || 0) + 1;
  found.updatedAt = new Date().toISOString();
  persistRegistrySync();
  return found;
}

export function deleteSavedEffect(id: string): { ok: boolean; error?: string } {
  const idx = effects.findIndex((e) => e.id === id);
  if (idx === -1) return { ok: false, error: "Effect not found." };
  if (effects[idx].createdBy === "builtin") {
    return { ok: false, error: "Built-in effects cannot be deleted." };
  }
  effects.splice(idx, 1);
  persistRegistrySync();
  return { ok: true };
}

/**
 * Static safety validator for isolated extension proposal drafts.
 * NEVER executes arbitrary code in production.
 */
export function runStaticSafetyChecks(code: string): Array<{
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}> {
  const forbidden: Array<{ id: string; label: string; pattern: RegExp; detail: string }> = [
    {
      id: "no_eval",
      label: "No dynamic code execution",
      pattern: /\b(eval|new\s+Function)\s*\(/i,
      detail: "Blocks eval() and new Function().",
    },
    {
      id: "no_shell",
      label: "No shell / child_process access",
      pattern: /\b(child_process|execSync|spawnSync|execFile|shell\s*:\s*true)\b/i,
      detail: "Draft effect modules cannot spawn processes.",
    },
    {
      id: "no_fs_network",
      label: "No filesystem or network I/O",
      pattern: /\b(from\s+['"](?:node:)?(?:fs|http|https|net|dgram|tls)['"]|require\s*\(\s*['"](?:node:)?(?:fs|http|https|net)['"]\)|fetch\s*\()/i,
      detail: "Effect primitives must be pure preview/filter builders.",
    },
    {
      id: "no_proto",
      label: "No prototype mutation",
      pattern: /(__proto__|constructor\.prototype|Object\.setPrototypeOf)/i,
      detail: "Blocks prototype pollution patterns.",
    },
    {
      id: "no_env_secrets",
      label: "No process.env secret access",
      pattern: /\bprocess\.env\b/i,
      detail: "Effect modules must never read server secrets.",
    },
  ];

  return forbidden.map((rule) => {
    const matched = rule.pattern.test(code);
    return {
      id: rule.id,
      label: rule.label,
      passed: !matched,
      detail: matched ? `Blocked unsafe pattern: ${rule.label}.` : rule.detail,
    };
  });
}

function buildIsolatedDraftCode(spec: MissingCapabilitySpec): string {
  const exportFn = `build${spec.id
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("")}Filter`;

  return [
    `// ISOLATED PROPOSAL DRAFT — NOT LOADED INTO PRODUCTION ENGINE`,
    `// Capability: ${spec.label}`,
    `// Target after review & approval: src/lib/extensions/${spec.suggestedModuleName}`,
    ``,
    `export interface ExtensionEffectParams {`,
    `  enabled: boolean;`,
    `  intensity: number; // 0 to 100`,
    `  startTime: number;`,
    `  duration: number;`,
    `}`,
    ``,
    `export function ${exportFn}(params: ExtensionEffectParams): {`,
    `  previewHint: string;`,
    `  ffmpegFilter: string | null;`,
    `} {`,
    `  if (!params.enabled || params.intensity <= 0) {`,
    `    return { previewHint: "", ffmpegFilter: null };`,
    `  }`,
    `  const safeStart = Math.max(0, Number(params.startTime) || 0).toFixed(2);`,
    `  const safeEnd = (Math.max(0, Number(params.startTime) || 0) + Math.max(0.1, Number(params.duration) || 1)).toFixed(2);`,
    `  return {`,
    `    previewHint: ${JSON.stringify(spec.previewHint)},`,
    `    ffmpegFilter: \`${spec.ffmpegFilterHint}:enable='between(t\\\\,\${safeStart}\\\\,\${safeEnd})'\`,`,
    `  };`,
    `}`,
    ``,
  ].join("\n");
}

export function createExtensionProposal(
  spec: MissingCapabilitySpec,
  userPrompt: string,
  customCodeDraft?: string
): CapabilityExtensionProposal {
  const existing = proposals.find(
    (p) => p.capabilityId === spec.id && (p.status === "awaiting_approval" || p.status === "validated")
  );
  if (existing) {
    return existing;
  }

  const codePreview = (customCodeDraft?.trim() || buildIsolatedDraftCode(spec)).slice(0, 8000);
  const safetyChecks = runStaticSafetyChecks(codePreview);
  const hasExport = /\bexport\s+(function|const|interface)\b/.test(codePreview);
  const compatibilityChecks = [
    {
      id: "pure_export",
      label: "Exports typed module interface",
      passed: hasExport,
      detail: hasExport
        ? "Draft exports clean typed TypeScript symbols."
        : "Missing exported TypeScript function or interface.",
    },
    {
      id: "ffmpeg_hint",
      label: "Declares FFmpeg export filter strategy",
      passed: spec.ffmpegFilterHint.trim().length > 0,
      detail: spec.ffmpegFilterHint || "Missing export strategy.",
    },
    {
      id: "preview_hint",
      label: "Declares live preview rendering strategy",
      passed: spec.previewHint.trim().length > 0,
      detail: spec.previewHint || "Missing preview strategy.",
    },
    {
      id: "no_auto_exec",
      label: "Isolated pending human approval",
      passed: true,
      detail: "Saved strictly in extension_proposals/ sandbox; never executed automatically.",
    },
  ];

  const allPassed =
    safetyChecks.every((c) => c.passed) && compatibilityChecks.every((c) => c.passed);
  const id = `ext_${spec.id}_${crypto.randomBytes(3).toString("hex")}`;
  const fileName = safeFileSlug(`${id}_${spec.suggestedModuleName}`);
  let artifactPath = `extension_proposals/${fileName}`;

  if (sandboxDir) {
    try {
      fs.mkdirSync(sandboxDir, { recursive: true });
      const resolved = ensureInsideBase(sandboxDir, path.join(sandboxDir, fileName));
      fs.writeFileSync(resolved, codePreview, "utf8");
      artifactPath = `extension_proposals/${fileName}`;
    } catch {
      artifactPath = `memory_sandbox/${fileName}`;
    }
  }

  const now = new Date().toISOString();
  const proposal: CapabilityExtensionProposal = {
    id,
    capabilityId: spec.id,
    title: spec.label,
    userPrompt: userPrompt.slice(0, 300),
    missingCapability: spec.reason,
    targetFile: `src/lib/extensions/${safeFileSlug(spec.suggestedModuleName)}`,
    isolatedArtifactPath: artifactPath,
    codePreview,
    status: allPassed ? "awaiting_approval" : "draft",
    safetyChecks,
    compatibilityChecks,
    requiresApproval: true,
    createdAt: now,
    updatedAt: now,
    decisionNote: null,
  };

  proposals.unshift(proposal);
  if (proposals.length > MAX_PROPOSALS) {
    proposals = proposals.slice(0, MAX_PROPOSALS);
  }
  persistRegistrySync();
  return proposal;
}

export function listExtensionProposals(): CapabilityExtensionProposal[] {
  return [...proposals];
}

export function decideExtensionProposal(
  id: string,
  decision: "approve" | "reject",
  note?: string
): { ok: boolean; proposal?: CapabilityExtensionProposal; error?: string } {
  const proposal = proposals.find((p) => p.id === id);
  if (!proposal) return { ok: false, error: "Extension proposal not found." };

  if (decision === "approve") {
    const failedSafety = proposal.safetyChecks.filter((c) => !c.passed);
    if (failedSafety.length > 0) {
      return {
        ok: false,
        error: `Cannot approve proposal with failed safety checks: ${failedSafety.map((c) => c.label).join(", ")}`,
      };
    }
    proposal.status = "approved";
    proposal.decisionNote =
      note?.trim() ||
      "Approved for controlled engineering integration. Sandboxed draft is ready for build verification before enabling in production.";
  } else {
    proposal.status = "rejected";
    proposal.decisionNote = note?.trim() || "Rejected by user.";
  }

  proposal.updatedAt = new Date().toISOString();
  persistRegistrySync();
  return { ok: true, proposal };
}

export function _resetEffectRegistryForTests(workRoot?: string): void {
  effects = [];
  proposals = [];
  registryPath = workRoot ? path.join(workRoot, "effect_registry.json") : null;
  sandboxDir = workRoot ? path.join(workRoot, "extension_proposals") : null;
  if (workRoot) {
    initEffectRegistryStore(workRoot);
  }
}
