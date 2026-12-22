import type {
  ClipCandidate,
  ClipPresetSettings,
  PresetOriginMeta,
  SavedClipPreset,
  VideoMode,
} from '../types.ts';
import { applyPresetSettingsToClip } from './presets.ts';
import {
  QUICK_EDIT_PRESETS,
  RELATABLE_ON_SCREEN_TEXT_PRESET_ID,
  SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID,
  applyQuickEditPresetToClip,
  type QuickEditPreset,
} from './quickEditPresets.ts';

export interface UnifiedPresetDescriptor {
  id: string;
  name: string;
  description: string;
  isBuiltIn: boolean;
  tags: string[];
  settings: ClipPresetSettings;
  quickEditPreset?: QuickEditPreset;
  savedPreset?: SavedClipPreset;
}

export interface PresetRequirements {
  requiresSplitScreen: boolean;
  requiresFacecamDetection: boolean;
  requiresContinuousOnScreenText: boolean;
  hasTextStyling: boolean;
  hasEffects: boolean;
  hasSfx: boolean;
  hasSignature: boolean;
  recommendedVideoMode: VideoMode;
}

export function listAllAvailablePresets(savedPresets: SavedClipPreset[]): UnifiedPresetDescriptor[] {
  const builtIns: UnifiedPresetDescriptor[] = QUICK_EDIT_PRESETS.map((qp) => ({
    id: qp.id,
    name: qp.name,
    description: qp.description,
    isBuiltIn: true,
    tags: qp.summaryTags,
    settings: qp.settings,
    quickEditPreset: qp,
  }));

  const customs: UnifiedPresetDescriptor[] = savedPresets.map((sp) => {
    const tags: string[] = [sp.settings.aspectRatio];
    if (sp.settings.cropMode === 'split') tags.push('Split');
    if (sp.settings.onScreenTextEnabled) tags.push('Text');
    if (sp.settings.sfxEnabled) tags.push('SFX');
    if (sp.settings.signature?.enabled) tags.push('Sign');
    if ((sp.settings.effectLayers?.length || 0) > 0) {
      tags.push(`${sp.settings.effectLayers!.length} FX`);
    }
    return {
      id: sp.id,
      name: sp.name,
      description: `Custom saved preset · ${sp.settings.captionStyle} captions`,
      isBuiltIn: false,
      tags,
      settings: sp.settings,
      savedPreset: sp,
    };
  });

  return [...builtIns, ...customs];
}

export function resolveUnifiedPresetById(
  presetId: string | null | undefined,
  savedPresets: SavedClipPreset[]
): UnifiedPresetDescriptor | null {
  if (!presetId) return null;
  const quick = QUICK_EDIT_PRESETS.find((p) => p.id === presetId);
  if (quick) {
    return {
      id: quick.id,
      name: quick.name,
      description: quick.description,
      isBuiltIn: true,
      tags: quick.summaryTags,
      settings: quick.settings,
      quickEditPreset: quick,
    };
  }
  const saved = savedPresets.find((p) => p.id === presetId);
  if (saved) {
    return {
      id: saved.id,
      name: saved.name,
      description: `Custom saved preset · ${saved.settings.captionStyle} captions`,
      isBuiltIn: false,
      tags: [saved.settings.aspectRatio],
      settings: saved.settings,
      savedPreset: saved,
    };
  }
  return null;
}

export function detectPresetRequirements(
  preset: UnifiedPresetDescriptor | ClipPresetSettings | null | undefined
): PresetRequirements {
  const s = preset && 'settings' in preset ? preset.settings : preset;
  const id = preset && 'id' in preset ? preset.id : '';

  if (!s) {
    return {
      requiresSplitScreen: false,
      requiresFacecamDetection: false,
      requiresContinuousOnScreenText: false,
      hasTextStyling: false,
      hasEffects: false,
      hasSfx: false,
      hasSignature: false,
      recommendedVideoMode: 'standard',
    };
  }

  const requiresSplitScreen =
    s.cropMode === 'split' || id === SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID;
  const requiresFacecamDetection = requiresSplitScreen;
  const requiresContinuousOnScreenText =
    id === RELATABLE_ON_SCREEN_TEXT_PRESET_ID || Boolean(s.onScreenTextEnabled);
  const hasTextStyling =
    Boolean(s.onScreenTextEnabled) || (s.captionStyle !== 'none' && Boolean(s.captionStyle));
  const hasEffects = Boolean(
    (s.colorGrade && s.colorGrade !== 'none') ||
      s.beatPulse ||
      s.impactFlash ||
      s.impactShake ||
      (s.sharpness ?? 0) > 0 ||
      (Array.isArray(s.effectLayers) && s.effectLayers.some((l) => l.enabled))
  );
  const hasSfx = Boolean(s.sfxEnabled);
  const hasSignature = Boolean(s.signature?.enabled);
  const recommendedVideoMode: VideoMode = requiresSplitScreen
    ? 'streamer'
    : s.videoMode || 'standard';

  return {
    requiresSplitScreen,
    requiresFacecamDetection,
    requiresContinuousOnScreenText,
    hasTextStyling,
    hasEffects,
    hasSfx,
    hasSignature,
    recommendedVideoMode,
  };
}

const TRACKED_OVERRIDE_KEYS: Array<keyof ClipPresetSettings> = [
  'aspectRatio',
  'cropMode',
  'focusX',
  'focusY',
  'videoZoom',
  'splitDirection',
  'splitRatio',
  'splitSpacing',
  'facecamSize',
  'facecamBorderWidth',
  'colorGrade',
  'sharpness',
  'ccBrightness',
  'ccContrast',
  'ccSaturation',
  'ccTemperature',
  'ccTint',
  'videoOpacity',
  'videoRotation',
  'videoFlipH',
  'videoFlipV',
  'beatPulse',
  'impactShake',
  'impactFlash',
  'endingEffect',
  'captionStyle',
  'captionAnimation',
  'captionPosition',
  'captionSize',
  'onScreenTextEnabled',
  'onScreenTextStyle',
  'onScreenTextAnimation',
  'onScreenTextPosition',
  'sfxEnabled',
  'sfxVolume',
  'backgroundMusicEnabled',
  'clipVolume',
  'voiceEnhance',
  'signature',
  'effectLayers',
];

function valuesEquivalent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= 0.02;
  }
  if (a === undefined || a === null) return b === undefined || b === null || b === false || b === 0 || b === '';
  if (b === undefined || b === null) return a === undefined || a === null || a === false || a === 0 || a === '';
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

export function computePresetUserOverrides(
  clip: ClipCandidate,
  origin?: PresetOriginMeta | null
): string[] {
  const ref = origin || clip.presetOrigin;
  if (!ref?.defaults) return [];
  const overrides: string[] = [];
  for (const key of TRACKED_OVERRIDE_KEYS) {
    if (!(key in ref.defaults)) continue;
    const defVal = ref.defaults[key];
    const curVal = (clip as unknown as Record<string, unknown>)[key];
    if (!valuesEquivalent(curVal, defVal)) {
      overrides.push(key);
    }
  }
  return overrides;
}

export function applyUnifiedPresetToClip(
  clip: ClipCandidate,
  descriptor: UnifiedPresetDescriptor
): ClipCandidate {
  const next = descriptor.quickEditPreset
    ? applyQuickEditPresetToClip(clip, descriptor.quickEditPreset)
    : applyPresetSettingsToClip(clip, descriptor.settings);

  const origin: PresetOriginMeta = {
    presetId: descriptor.id,
    presetName: descriptor.name,
    isBuiltIn: descriptor.isBuiltIn,
    appliedAt: new Date().toISOString(),
    defaults: { ...descriptor.settings },
  };

  return {
    ...next,
    quickEditPresetId: descriptor.id,
    presetOrigin: origin,
    userOverrides: [],
  };
}
