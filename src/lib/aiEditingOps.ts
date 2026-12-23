/**
 * Editing configuration precedence hierarchy & validated Studio AI Assistant toolset.
 *
 * Hierarchy (highest priority first):
 *   1. explicit_user_instruction  — Direct command from the user in chat or dialog
 *   2. manual_user_edit           — User-tweaked slider/control in Studio or Quick Edit
 *   3. selected_template          — Explicitly chosen template or saved preset
 *   4. ai_default                 — AI-generated editing suggestion
 *   5. app_default                — Built-in Hope Clips defaults
 */

export type EditProvenance =
  | 'explicit_user_instruction'
  | 'manual_user_edit'
  | 'selected_template'
  | 'ai_default'
  | 'app_default';

export const EDIT_PROVENANCE_RANK: Record<EditProvenance, number> = {
  explicit_user_instruction: 5,
  manual_user_edit: 4,
  selected_template: 3,
  ai_default: 2,
  app_default: 1,
};

export function canOverwriteField(
  currentSource: EditProvenance | undefined,
  incomingSource: EditProvenance
): boolean {
  if (!currentSource) return true;
  return EDIT_PROVENANCE_RANK[incomingSource] >= EDIT_PROVENANCE_RANK[currentSource];
}

export function mergePatchWithPrecedence<T extends Record<string, unknown>>(
  base: T,
  provenanceMap: Record<string, EditProvenance>,
  patch: Partial<T>,
  incomingSource: EditProvenance
): { next: T; nextProvenance: Record<string, EditProvenance>; appliedKeys: string[]; skippedKeys: string[] } {
  const next = { ...base };
  const nextProvenance = { ...provenanceMap };
  const appliedKeys: string[] = [];
  const skippedKeys: string[] = [];

  for (const key of Object.keys(patch) as Array<keyof T>) {
    const val = patch[key];
    if (val === undefined) continue;
    const keyStr = String(key);
    if (canOverwriteField(nextProvenance[keyStr], incomingSource)) {
      next[key] = val as T[keyof T];
      nextProvenance[keyStr] = incomingSource;
      appliedKeys.push(keyStr);
    } else {
      skippedKeys.push(keyStr);
    }
  }

  return { next, nextProvenance, appliedKeys, skippedKeys };
}

export const ALLOWED_STUDIO_AI_TOOLS = [
  'update_clip_settings',
  'set_caption_style',
  'move_overlay',
  'resize_overlay',
  'add_transition',
  'add_zoom_pop',
  'set_flash_effect',
  'set_shake_effect',
  'update_audio_mix',
  'apply_template',
  'apply_effect_preset',
  'update_timeline_item',
  'generate_title_description',
  'undo_last_operation',
] as const;

export type StudioAiToolName = (typeof ALLOWED_STUDIO_AI_TOOLS)[number];

export interface ValidatedStudioAiOperation {
  tool: StudioAiToolName;
  args: Record<string, unknown>;
  requiresConfirmation?: boolean;
  summary: string;
}

const ALLOWED_TOOL_SET = new Set<string>(ALLOWED_STUDIO_AI_TOOLS);

/**
 * Validate and sanitize operations returned by the AI Assistant before execution.
 * Rejects unknown tools, prototype keys, and arbitrary code strings.
 */
export function validateStudioAiOperations(rawOps: unknown): ValidatedStudioAiOperation[] {
  if (!Array.isArray(rawOps)) return [];
  const valid: ValidatedStudioAiOperation[] = [];

  for (const item of rawOps.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    const tool = typeof candidate.tool === 'string' ? candidate.tool : '';
    if (!ALLOWED_TOOL_SET.has(tool)) continue;

    const rawArgs =
      candidate.args && typeof candidate.args === 'object' && !Array.isArray(candidate.args)
        ? (candidate.args as Record<string, unknown>)
        : {};
    const safeArgs: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawArgs)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (typeof v === 'string') {
        safeArgs[k] = v.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '').slice(0, 500);
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        safeArgs[k] = v;
      } else if (typeof v === 'boolean' || v === null) {
        safeArgs[k] = v;
      } else if (Array.isArray(v)) {
        safeArgs[k] = v.slice(0, 20);
      }
    }

    const destructive = tool === 'apply_template' && safeArgs.applyToAll === true;

    valid.push({
      tool: tool as StudioAiToolName,
      args: safeArgs,
      requiresConfirmation: Boolean(candidate.requiresConfirmation || destructive),
      summary:
        typeof candidate.summary === 'string' && candidate.summary.trim()
          ? candidate.summary.trim().slice(0, 160)
          : `Execute ${tool}`,
    });
  }

  return valid;
}

export function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

/**
 * Clamp numeric value within bounds safely.
 */
export function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export const BASIC_COLOR_CHOICES = [
  { id: 'yellow', label: 'Yellow', hex: '#facc15' },
  { id: 'green', label: 'Green', hex: '#4ade80' },
  { id: 'red', label: 'Red', hex: '#f87171' },
  { id: 'blue', label: 'Blue', hex: '#38bdf8' },
  { id: 'default', label: 'Default', hex: '#ffffff' },
] as const;

/**
 * Convert a validated Studio AI Assistant operation into a safe Partial<ClipCandidate>-compatible patch.
 */
export function translateAiOperationToClipPatch(
  op: ValidatedStudioAiOperation,
  currentClip: Record<string, unknown>
): { patch: Record<string, unknown>; sideEffect?: 'undo' | 'generate_title_description' | 'apply_template' } {
  const a = op.args;
  switch (op.tool) {
    case 'undo_last_operation':
      return { patch: {}, sideEffect: 'undo' };
    case 'generate_title_description':
      return { patch: {}, sideEffect: 'generate_title_description' };
    case 'apply_template':
      return { patch: {}, sideEffect: 'apply_template' };
    case 'set_caption_style': {
      const patch: Record<string, unknown> = {};
      if (typeof a.style === 'string') patch.captionStyle = a.style;
      if (typeof a.animation === 'string') patch.captionAnimation = a.animation;
      if (isValidHexColor(a.color)) patch.captionHighlightColor = a.color;
      if (typeof a.color === 'string') {
        const match = BASIC_COLOR_CHOICES.find((c) => c.id === a.color?.toString().toLowerCase());
        if (match) patch.captionHighlightColor = match.hex;
      }
      if (a.fontSizePct !== undefined) {
        patch.captionFontSizePct = Math.round(clampNumber(a.fontSizePct, 60, 180, 100));
      }
      if (a.yPct !== undefined) {
        patch.captionYPct = Math.round(clampNumber(a.yPct, 10, 92, 72));
      }
      if (typeof a.uppercase === 'boolean') patch.captionUppercase = a.uppercase;
      return { patch };
    }
    case 'move_overlay': {
      const patch: Record<string, unknown> = {};
      if (a.yPct !== undefined) patch.onScreenTextYPct = Math.round(clampNumber(a.yPct, 5, 92, 22));
      if (a.xPct !== undefined) patch.onScreenTextXPct = Math.round(clampNumber(a.xPct, 5, 95, 50));
      return { patch };
    }
    case 'resize_overlay': {
      const patch: Record<string, unknown> = {};
      if (a.widthPct !== undefined) patch.onScreenTextWidthPct = Math.round(clampNumber(a.widthPct, 25, 96, 80));
      if (a.fontSizePct !== undefined) patch.onScreenTextSizePct = Math.round(clampNumber(a.fontSizePct, 60, 180, 100));
      return { patch };
    }
    case 'add_zoom_pop': {
      return {
        patch: {
          autoZoomEnabled: a.enabled !== false,
          zoomIntensity: clampNumber(a.intensity, 1.02, 1.35, 1.12),
        },
      };
    }
    case 'set_flash_effect': {
      const enabled = a.enabled !== false;
      const intensity = clampNumber(a.intensity, 0.08, 0.45, 0.24);
      const durationMs = Math.round(clampNumber(a.durationMs, 80, 320, 160));
      return {
        patch: {
          flashEnabled: enabled,
          flashColor: typeof a.color === 'string' ? a.color : 'black',
          flashIntensity: intensity,
          flashDurationMs: durationMs,
        },
      };
    }
    case 'set_shake_effect': {
      const enabled = a.enabled !== false;
      const intensity = clampNumber(a.intensity, 0.1, 1.0, 0.45);
      return {
        patch: {
          shakeEnabled: enabled,
          shakeIntensity: intensity,
          shakeDurationMs: Math.round(clampNumber(a.durationMs, 120, 480, 260)),
        },
      };
    }
    case 'update_audio_mix': {
      const patch: Record<string, unknown> = {};
      if (a.musicVolume !== undefined) {
        patch.backgroundMusicVolume = Number(clampNumber(a.musicVolume, 0, 1, 0.22).toFixed(2));
      }
      if (typeof a.musicEnabled === 'boolean') {
        patch.backgroundMusicEnabled = a.musicEnabled;
      }
      if (a.sfxVolume !== undefined) {
        patch.sfxVolume = Number(clampNumber(a.sfxVolume, 0, 1, 0.7).toFixed(2));
      }
      return { patch };
    }
    case 'add_transition': {
      return {
        patch: {
          transitionType: typeof a.type === 'string' ? a.type : 'dark-flash',
          transitionDurationSec: Number(clampNumber(a.durationSec, 0.1, 1.0, 0.25).toFixed(2)),
        },
      };
    }
    case 'apply_effect_preset': {
      const style = String(a.preset || '').toLowerCase();
      if (style.includes('cinematic')) {
        return {
          patch: {
            colorGrade: 'cinematic-moody',
            flashEnabled: true,
            flashColor: 'black',
            flashIntensity: 0.24,
            autoZoomEnabled: true,
          },
        };
      }
      if (style.includes('clean') || style.includes('minimal')) {
        return {
          patch: {
            colorGrade: 'natural-clean',
            flashEnabled: false,
            shakeEnabled: false,
          },
        };
      }
      return { patch: { colorGrade: 'vibrant-hdr' } };
    }
    case 'update_clip_settings':
    case 'update_timeline_item': {
      const allowedKeys = new Set([
        'title',
        'description',
        'socialCaption',
        'colorGrade',
        'aspectRatio',
        'captionStyle',
        'captionYPct',
        'captionFontSizePct',
        'autoZoomEnabled',
        'endingEmoji',
        'backgroundMusicEnabled',
        'backgroundMusicVolume',
        'onScreenTextYPct',
        'onScreenTextEnabled',
      ]);
      const patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(a)) {
        if (allowedKeys.has(k) && v !== undefined) {
          patch[k] = v;
        }
      }
      // Preserve explicit currentClip values if patch is empty
      if (Object.keys(patch).length === 0 && typeof currentClip.title === 'string') {
        return { patch: {} };
      }
      return { patch };
    }
    default:
      return { patch: {} };
  }
}
