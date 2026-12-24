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

import type { EffectLayer } from '../types.ts';
import { createEffectLayer, sanitizeEffectLayers } from './effectLayers.ts';
import { mergeEffectLayers } from './effectRegistry.ts';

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
  'compose_effect_layers',
  'apply_composite_effect',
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
      } else if (v && typeof v === 'object' && k === 'cinematicGlowConfig') {
        const cleanObj: Record<string, unknown> = {};
        for (const [ck, cv] of Object.entries(v as Record<string, unknown>)) {
          if (ck === '__proto__' || ck === 'constructor' || ck === 'prototype') continue;
          if (typeof cv === 'string' || typeof cv === 'boolean' || (typeof cv === 'number' && Number.isFinite(cv))) {
            cleanObj[ck] = cv;
          }
        }
        safeArgs[k] = cleanObj;
      } else if (v && typeof v === 'object' && k === 'clipPatch' && !Array.isArray(v)) {
        const allowedPatchKeys = new Set([
          'title',
          'description',
          'socialCaption',
          'colorGrade',
          'aspectRatio',
          'captionStyle',
          'captionAnimation',
          'captionSize',
          'captionY',
          'captionX',
          'captionHighlightColor',
          'captionFontSizePct',
          'captionUppercase',
          'cinematicGlowConfig',
          'impactShake',
          'impactFlash',
          'beatPulse',
          'beatSyncEnabled',
          'endingEmoji',
          'backgroundMusicEnabled',
          'backgroundMusicVolume',
          'sfxEnabled',
          'sfxVolume',
          'onScreenTextX',
          'onScreenTextY',
          'onScreenTextBoxWidth',
          'onScreenTextSize',
          'onScreenTextEnabled',
        ]);
        const cleanPatch: Record<string, unknown> = {};
        for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
          if (pk === '__proto__' || pk === 'constructor' || pk === 'prototype') continue;
          if (!allowedPatchKeys.has(pk)) continue;
          if (pk === 'cinematicGlowConfig' && pv && typeof pv === 'object' && !Array.isArray(pv)) {
            const cleanGlow: Record<string, unknown> = {};
            for (const [gk, gv] of Object.entries(pv as Record<string, unknown>)) {
              if (gk === '__proto__' || gk === 'constructor' || gk === 'prototype') continue;
              if (typeof gv === 'string') {
                cleanGlow[gk] = gv.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '').slice(0, 120);
              } else if (typeof gv === 'boolean' || (typeof gv === 'number' && Number.isFinite(gv))) {
                cleanGlow[gk] = gv;
              }
            }
            cleanPatch[pk] = cleanGlow;
          } else if (typeof pv === 'string') {
            cleanPatch[pk] = pv.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '').slice(0, 500);
          } else if (typeof pv === 'boolean' || pv === null || (typeof pv === 'number' && Number.isFinite(pv))) {
            cleanPatch[pk] = pv;
          }
        }
        safeArgs[k] = cleanPatch;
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
  { id: 'purple', label: 'Purple', hex: '#a855f7' },
  { id: 'default', label: 'Default', hex: '#ffffff' },
] as const;

function resolveGlowHex(colorArg: unknown): string | null {
  if (isValidHexColor(colorArg)) return colorArg.trim();
  if (typeof colorArg === 'string') {
    const match = BASIC_COLOR_CHOICES.find((c) => c.id === colorArg.toLowerCase());
    if (match) return match.hex;
  }
  return null;
}

/**
 * Convert a validated Studio AI Assistant operation into a safe Partial<ClipCandidate> patch
 * targeting the REAL fields consumed by ClipPlayer.tsx preview AND server.ts FFmpeg export.
 */
export function translateAiOperationToClipPatch(
  op: ValidatedStudioAiOperation,
  currentClip: Record<string, unknown>
): { patch: Record<string, unknown>; sideEffect?: 'undo' | 'generate_title_description' | 'apply_template' } {
  const a = op.args;
  const existingLayers = Array.isArray(currentClip.effectLayers)
    ? (currentClip.effectLayers as EffectLayer[])
    : [];
  const existingGlow =
    currentClip.cinematicGlowConfig && typeof currentClip.cinematicGlowConfig === 'object'
      ? (currentClip.cinematicGlowConfig as Record<string, unknown>)
      : {};

  switch (op.tool) {
    case 'undo_last_operation':
      return { patch: {}, sideEffect: 'undo' };
    case 'generate_title_description':
      return { patch: {}, sideEffect: 'generate_title_description' };
    case 'apply_template':
      return { patch: {}, sideEffect: 'apply_template' };
    case 'compose_effect_layers': {
      const incoming = sanitizeEffectLayers(a.layers);
      if (incoming.length === 0) return { patch: {} };
      return {
        patch: {
          effectLayers:
            a.replace === true ? incoming : mergeEffectLayers(existingLayers, incoming),
        },
      };
    }
    case 'apply_composite_effect': {
      const patch: Record<string, unknown> = {};
      if (a.clipPatch && typeof a.clipPatch === 'object' && !Array.isArray(a.clipPatch)) {
        const cp = a.clipPatch as Record<string, unknown>;
        for (const [k, v] of Object.entries(cp)) {
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
          if (k === 'cinematicGlowConfig' && v && typeof v === 'object') {
            patch.cinematicGlowConfig = { ...existingGlow, ...(v as Record<string, unknown>) };
          } else {
            patch[k] = v;
          }
        }
      }
      const incomingLayers = sanitizeEffectLayers(a.effectLayers);
      if (incomingLayers.length > 0) {
        patch.effectLayers = mergeEffectLayers(existingLayers, incomingLayers);
      }
      return { patch };
    }
    case 'set_caption_style': {
      const patch: Record<string, unknown> = {};
      if (typeof a.style === 'string') patch.captionStyle = a.style;
      if (typeof a.animation === 'string') patch.captionAnimation = a.animation;
      const glowHex = resolveGlowHex(a.color);
      if (glowHex) {
        patch.captionHighlightColor = glowHex;
        patch.cinematicGlowConfig = {
          ...existingGlow,
          glowEnabled: true,
          glowColor: glowHex,
          line1GlowColor: glowHex,
          line2GlowColor: glowHex,
          mainTextColor: glowHex,
          line2Color: glowHex,
        };
      }
      if (a.fontSizePct !== undefined) {
        const pct = Math.round(clampNumber(a.fontSizePct, 60, 180, 100));
        patch.captionFontSizePct = pct;
        patch.captionSize = pct >= 120 ? 'large' : pct <= 85 ? 'small' : 'medium';
      }
      if (a.yPct !== undefined) {
        const y = Math.round(clampNumber(a.yPct, 10, 92, 72));
        patch.captionYPct = y;
        patch.captionY = y;
      }
      if (typeof a.uppercase === 'boolean') patch.captionUppercase = a.uppercase;
      return { patch };
    }
    case 'move_overlay': {
      const patch: Record<string, unknown> = {};
      if (a.yPct !== undefined) patch.onScreenTextY = Math.round(clampNumber(a.yPct, 8, 90, 22));
      if (a.xPct !== undefined) patch.onScreenTextX = Math.round(clampNumber(a.xPct, 8, 92, 50));
      return { patch };
    }
    case 'resize_overlay': {
      const patch: Record<string, unknown> = {};
      if (a.widthPct !== undefined) patch.onScreenTextBoxWidth = Math.round(clampNumber(a.widthPct, 25, 96, 80));
      if (a.fontSizePct !== undefined) {
        patch.onScreenTextSize = Number((clampNumber(a.fontSizePct, 50, 250, 100) / 100).toFixed(2));
      }
      return { patch };
    }
    case 'add_zoom_pop': {
      const enabled = a.enabled !== false;
      const scale = clampNumber(a.intensity, 1.04, 1.45, 1.14);
      const patch: Record<string, unknown> = { beatPulse: enabled };
      if (enabled) {
        patch.effectLayers = mergeEffectLayers(existingLayers, [
          createEffectLayer('zoom-punch', {
            id: 'fx_ai_zoom_punch',
            label: 'AI Zoom Punch',
            intensity: Math.round(clampNumber((scale - 1) * 400, 35, 95, 68)),
            startTime: Math.max(0, Number(a.startTime) || 0),
            duration: clampNumber(a.durationSec, 0.5, 6, 1.8),
            params: { zoomScale: scale },
          }),
        ]);
      }
      return { patch };
    }
    case 'set_flash_effect': {
      const enabled = a.enabled !== false;
      const intensity = Math.round(clampNumber(Number(a.intensity ?? 0.35) * (Number(a.intensity) <= 1 ? 100 : 1), 15, 100, 68));
      const durationSec = clampNumber(Number(a.durationMs ?? 240) / 1000, 0.2, 1.5, 0.45);
      const flashColor =
        a.color === 'red' || a.color === 'blue' || a.color === 'yellow' || a.color === 'green' || a.color === 'white'
          ? a.color
          : 'white';
      const patch: Record<string, unknown> = {
        impactFlash: enabled,
      };
      if (enabled) {
        patch.effectLayers = mergeEffectLayers(existingLayers, [
          createEffectLayer('impact-flash', {
            id: 'fx_ai_impact_flash',
            label: 'AI Impact Flash',
            intensity,
            startTime: Math.max(0, Number(a.startTime) || 0),
            duration: durationSec,
            params: { flashColor },
          }),
        ]);
      }
      return { patch };
    }
    case 'set_shake_effect': {
      const enabled = a.enabled !== false;
      const rawI = Number(a.intensity ?? 0.65);
      const intensity = Math.round(clampNumber(rawI <= 1 ? rawI * 100 : rawI, 15, 100, 72));
      const durationSec = clampNumber(Number(a.durationMs ?? 900) / 1000, 0.3, 4.0, 1.1);
      const patch: Record<string, unknown> = {
        impactShake: enabled,
      };
      if (enabled) {
        patch.effectLayers = mergeEffectLayers(existingLayers, [
          createEffectLayer('camera-shake', {
            id: 'fx_ai_camera_shake',
            label: intensity >= 75 ? 'Hard Impact Shake' : 'Camera Shake',
            intensity,
            startTime: Math.max(0, Number(a.startTime) || 0),
            duration: durationSec,
          }),
        ]);
      }
      return { patch };
    }
    case 'update_audio_mix': {
      const patch: Record<string, unknown> = {};
      if (a.musicVolume !== undefined) {
        patch.backgroundMusicVolume = Number(clampNumber(a.musicVolume, 0.05, 1, 0.28).toFixed(2));
      }
      if (typeof a.musicEnabled === 'boolean') {
        patch.backgroundMusicEnabled = a.musicEnabled;
      }
      if (a.sfxVolume !== undefined) {
        patch.sfxVolume = Number(clampNumber(a.sfxVolume, 0, 1.5, 0.85).toFixed(2));
      }
      if (typeof a.sfxEnabled === 'boolean') {
        patch.sfxEnabled = a.sfxEnabled;
      }
      return { patch };
    }
    case 'add_transition': {
      const dur = Number(clampNumber(a.durationSec, 0.15, 1.5, 0.5).toFixed(2));
      return {
        patch: {
          effectLayers: mergeEffectLayers(existingLayers, [
            createEffectLayer('blur-focus', {
              id: 'fx_ai_blur_transition',
              label: 'Transition Motion Blur',
              intensity: 58,
              startTime: Math.max(0, Number(a.startTime) || 0),
              duration: dur,
              params: { blurPx: 6 },
            }),
          ]),
        },
      };
    }
    case 'apply_effect_preset': {
      const style = String(a.preset || '').toLowerCase();
      if (style.includes('cinematic')) {
        return {
          patch: {
            colorGrade: 'cinematic',
            impactFlash: true,
            beatPulse: true,
            effectLayers: mergeEffectLayers(existingLayers, [
              createEffectLayer('warm-cinematic', { id: 'fx_ai_warm_grade', intensity: 56 }),
              createEffectLayer('vignette', { id: 'fx_ai_vignette', intensity: 50 }),
            ]),
          },
        };
      }
      if (style.includes('clean') || style.includes('minimal')) {
        return {
          patch: {
            colorGrade: 'none',
            impactFlash: false,
            impactShake: false,
            effectLayers: [],
          },
        };
      }
      return {
        patch: {
          colorGrade: 'viral-hdr',
          effectLayers: mergeEffectLayers(existingLayers, [
            createEffectLayer('color-grade', { id: 'fx_ai_color_boost', intensity: 52 }),
          ]),
        },
      };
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
        'captionAnimation',
        'captionSize',
        'captionY',
        'captionX',
        'beatPulse',
        'beatSyncEnabled',
        'impactShake',
        'impactFlash',
        'endingEmoji',
        'backgroundMusicEnabled',
        'backgroundMusicVolume',
        'onScreenTextY',
        'onScreenTextX',
        'onScreenTextEnabled',
      ]);
      const patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(a)) {
        if (allowedKeys.has(k) && v !== undefined) {
          patch[k] = v;
        }
      }
      if (Object.keys(patch).length === 0 && typeof currentClip.title === 'string') {
        return { patch: {} };
      }
      return { patch };
    }
    default:
      return { patch: {} };
  }
}
