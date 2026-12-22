import type {
  ClipCandidate,
  ClipPresetSettings,
  OnScreenTextItem,
  StudioContentType,
} from '../types.ts';
import { applyPresetSettingsToClip } from './presets.ts';
import {
  buildContinuousRelatableOnScreenTexts,
  isGenericClickbaitText,
  sanitizeRelatableOnScreenTexts,
} from './relatableOnScreenText.ts';

export type QuickEditPresetCategory = 'All' | 'Streamer' | 'Custom';

export type QuickEditControlKey =
  | 'captionToggle'
  | 'captionStyle'
  | 'captionSize'
  | 'captionColor'
  | 'captionPosition'
  | 'captionAnimation'
  | 'aspectRatio'
  | 'cropMode'
  | 'reframe'
  | 'videoZoom'
  | 'splitDirection'
  | 'splitRatio'
  | 'splitSpacing'
  | 'facecamSize'
  | 'facecamBorder'
  | 'facecamCornerRadius'
  | 'facecamSelect'
  | 'clipVolume'
  | 'backgroundMusic'
  | 'soundEffects'
  | 'audioEnhance'
  | 'effectsToggle'
  | 'effectIntensity'
  | 'hookText'
  | 'transitions';

export type QuickEditSectionKey = 'captions' | 'video' | 'audio' | 'effects';

export interface QuickEditPresetVisualPreview {
  bgGradient: string;
  accentHex: string;
  captionLine1: string;
  captionLine2?: string;
  captionTextHex: string;
  captionHighlightHex: string;
  showHookBar?: boolean;
  hookBarText?: string;
  hookBarBg?: string;
  hookBarTextHex?: string;
  frameTintClass?: string;
  wordByWord?: boolean;
  minimalFrame?: boolean;
  zoomBadge?: string;
  splitBadge?: string;
}

export interface QuickEditPreset {
  id: string;
  name: string;
  category: Exclude<QuickEditPresetCategory, 'All'>;
  description: string;
  summaryTags: string[];
  recommendedFor: StudioContentType[];
  defaultIntensity: number; // 0 to 100
  relevantControls: Record<QuickEditSectionKey, QuickEditControlKey[]>;
  visualPreview: QuickEditPresetVisualPreview;
  settings: ClipPresetSettings;
}

export interface CaptionColorOption {
  id: string;
  label: string;
  hex: string;
  secondaryHex: string;
}

export const QUICK_EDIT_CAPTION_COLORS: CaptionColorOption[] = [
  { id: 'violet', label: 'Violet Pop', hex: '#A78BFA', secondaryHex: '#FFFFFF' },
  { id: 'gold', label: 'Viral Gold', hex: '#FACC15', secondaryHex: '#FFFFFF' },
  { id: 'emerald', label: 'Emerald Mint', hex: '#34D399', secondaryHex: '#FFFFFF' },
  { id: 'crimson', label: 'Crimson Fire', hex: '#F87171', secondaryHex: '#FFFFFF' },
  { id: 'cyan', label: 'Electric Cyan', hex: '#38BDF8', secondaryHex: '#FFFFFF' },
  { id: 'clean-white', label: 'Crisp White', hex: '#FFFFFF', secondaryHex: '#CBD5E1' },
];

export const DEFAULT_QUICK_CONTROLS_SCHEMA: Record<QuickEditSectionKey, QuickEditControlKey[]> = {
  captions: [
    'captionToggle',
    'captionStyle',
    'captionSize',
    'captionColor',
    'captionPosition',
    'captionAnimation',
  ],
  video: [
    'aspectRatio',
    'cropMode',
    'reframe',
    'videoZoom',
    'splitDirection',
    'splitRatio',
    'splitSpacing',
    'facecamSize',
    'facecamBorder',
    'facecamCornerRadius',
    'facecamSelect',
  ],
  audio: ['clipVolume', 'audioEnhance', 'backgroundMusic', 'soundEffects'],
  effects: ['effectsToggle', 'effectIntensity', 'hookText', 'transitions'],
};

export const SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID = 'split-screen-streamer-reaction';
export const RELATABLE_ON_SCREEN_TEXT_PRESET_ID = 'relatable-on-screen-text';

/**
 * Curated Quick Edit presets:
 * 1) Split Screen Streamer Reaction (9:16 gameplay + facecam)
 * 2) Relatable On-Screen Text (catchy, natural moment-timed POV overlays)
 */
export const QUICK_EDIT_PRESETS: QuickEditPreset[] = [
  {
    id: SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID,
    name: 'Split Screen Streamer Reaction',
    category: 'Streamer',
    description:
      '9:16 vertical split screen showing gameplay and streamer facecam cleanly without stretching, with AI facecam detection and manual box control.',
    summaryTags: ['9:16 Split', 'Facecam Detect', 'No Stretch'],
    recommendedFor: ['gaming', 'talking-head', 'general'],
    defaultIntensity: 45,
    relevantControls: DEFAULT_QUICK_CONTROLS_SCHEMA,
    visualPreview: {
      bgGradient: 'linear-gradient(180deg, #1E1B4B 0%, #090D16 42%, #0F172A 100%)',
      accentHex: '#8B5CF6',
      captionLine1: 'SPLIT Cam',
      captionLine2: 'GAMEPLAY',
      captionTextHex: '#FFFFFF',
      captionHighlightHex: '#FACC15',
      wordByWord: true,
      splitBadge: 'FACECAM + GAMEPLAY',
    },
    settings: {
      videoMode: 'streamer',
      contentType: 'gaming',
      aiEditStyle: 'streamer-reaction',
      aspectRatio: '9:16',
      cropMode: 'split',
      focusX: 0.5,
      focusY: 0.5,
      videoZoom: 1,
      splitSource: 'self',
      splitDirection: 'top-bottom',
      splitRatio: 0.38,
      splitSpacing: 6,
      splitDivider: true,
      // Neutral center defaults until AI detection or manual rectangle overrides facecam location
      splitTopCrop: { x: 0.5, y: 0.25, zoom: 1.0 },
      splitBottomCrop: { x: 0.5, y: 0.55, zoom: 1.0 },
      facecamSize: 1.0,
      facecamBorderWidth: 2,
      facecamBorderColor: '#ffffff',
      facecamCornerRadius: 12,
      colorGrade: 'studio-hd',
      sharpness: 16,
      sharpnessEdge: 18,
      ccBrightness: 0,
      ccContrast: 6,
      ccSaturation: 6,
      beatPulse: false,
      impactShake: false,
      impactFlash: false,
      endingEffect: 'none',
      captionStyle: 'speed-viral',
      captionAnimation: 'word-pop',
      captionMode: 'phrase',
      captionMaxWords: 3,
      captionPosition: 'middle',
      captionX: 50,
      captionY: 50,
      captionSize: 'lg',
      captionBgEnabled: false,
      onScreenTextEnabled: false,
      sfxEnabled: false,
      backgroundMusicEnabled: false,
      clipVolume: 1,
      voiceEnhance: true,
      autoLevelAudio: true,
    },
  },
  {
    id: RELATABLE_ON_SCREEN_TEXT_PRESET_ID,
    name: 'Relatable On-Screen Text',
    category: 'Custom',
    description:
      'Catchy, natural POV & emotional overlays synced to the exact funny or relatable moment—zero clickbait, easy to read at a glance.',
    summaryTags: ['Relatable POV', 'Moment-Timed', 'Zero Clickbait'],
    recommendedFor: ['talking-head', 'podcast', 'gaming', 'general'],
    defaultIntensity: 35,
    relevantControls: DEFAULT_QUICK_CONTROLS_SCHEMA,
    visualPreview: {
      bgGradient: 'linear-gradient(180deg, #171530 0%, #101426 55%, #090814 100%)',
      accentHex: '#38BDF8',
      showHookBar: true,
      hookBarText: 'POV: my brain at 2am',
      hookBarBg: '#FFFFFF',
      hookBarTextHex: '#090812',
      captionLine1: 'that is',
      captionLine2: 'literally me',
      captionTextHex: '#F8FAFC',
      captionHighlightHex: '#38BDF8',
      wordByWord: false,
      minimalFrame: true,
    },
    settings: {
      videoMode: 'standard',
      contentType: 'talking-head',
      aspectRatio: '9:16',
      cropMode: 'fill',
      focusX: 0.5,
      focusY: 0.45,
      videoZoom: 1,
      colorGrade: 'studio-hd',
      sharpness: 12,
      sharpnessEdge: 14,
      ccBrightness: 2,
      ccContrast: 4,
      ccSaturation: 4,
      beatPulse: false,
      impactShake: false,
      impactFlash: false,
      endingEffect: 'none',
      captionStyle: 'clean',
      captionAnimation: 'word-pop',
      captionMode: 'phrase',
      captionMaxWords: 4,
      captionPosition: 'bottom',
      captionX: 50,
      captionY: 82,
      captionSize: 'md',
      captionBgEnabled: false,
      onScreenTextEnabled: true,
      onScreenTextStyle: 'white-box',
      onScreenTextAnimation: 'fade-in',
      onScreenTextPosition: 'upper-middle',
      onScreenTextX: 50,
      onScreenTextY: 20,
      onScreenTextSize: 1.05,
      sfxEnabled: false,
      backgroundMusicEnabled: false,
      clipVolume: 1,
      voiceEnhance: true,
      autoLevelAudio: true,
    },
  },
];

export function getQuickEditPresetById(id?: string | null): QuickEditPreset | null {
  if (!id) return null;
  return QUICK_EDIT_PRESETS.find((p) => p.id === id) || null;
}

export function getRecommendedPresetIds(contentType: StudioContentType): string[] {
  if (contentType === 'gaming') {
    return [SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID, RELATABLE_ON_SCREEN_TEXT_PRESET_ID];
  }
  return [RELATABLE_ON_SCREEN_TEXT_PRESET_ID, SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID];
}

export interface OrderedQuickEditPreset {
  preset: QuickEditPreset;
  isRecommended: boolean;
  recommendationRank: number;
}

export function orderPresetsForQuickEdit(
  category: QuickEditPresetCategory,
  contentType: StudioContentType
): OrderedQuickEditPreset[] {
  const recommendedOrder = getRecommendedPresetIds(contentType);
  const rankMap = new Map<string, number>();
  recommendedOrder.forEach((id, idx) => rankMap.set(id, idx));

  const filtered =
    category === 'All'
      ? QUICK_EDIT_PRESETS
      : QUICK_EDIT_PRESETS.filter((p) => p.category === category);

  return filtered.map((preset) => {
    const rank = rankMap.has(preset.id) ? rankMap.get(preset.id)! : -1;
    return {
      preset,
      isRecommended: rank >= 0,
      recommendationRank: rank,
    };
  });
}

function defaultHookTextForClip(clip: ClipCandidate): string {
  const candidate = (clip.hook || clip.title || '').trim();
  if (!candidate) return 'WATCH THIS';
  return candidate.length > 52 ? `${candidate.slice(0, 49).trim()}...` : candidate;
}

export function applyQuickEditPresetToClip(
  clip: ClipCandidate,
  preset: QuickEditPreset
): ClipCandidate {
  const baseApplied = applyPresetSettingsToClip(clip, preset.settings);
  const clipDur = Math.max(1.5, clip.endTime - clip.startTime);

  // Preserve any user manual or already auto-detected facecam crop when reapplying split preset
  const preserveExistingFacecam =
    preset.id === SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID &&
    (clip.facecamManualOverride || clip.facecamAutoDetected) &&
    clip.splitTopCrop;

  let nextOnScreenTexts: OnScreenTextItem[] | undefined = clip.onScreenTexts;
  if (preset.id === RELATABLE_ON_SCREEN_TEXT_PRESET_ID) {
    const relCtx = {
      startTime: clip.startTime,
      endTime: clip.endTime,
      title: clip.title,
      hook: clip.hook,
      reason: clip.reason,
      category: clip.category,
      captions: clip.captions,
    };
    const existingNonClickbait = (clip.onScreenTexts || []).filter(
      (item) => item?.text?.trim() && !isGenericClickbaitText(item.text)
    );
    nextOnScreenTexts =
      existingNonClickbait.length > 0
        ? sanitizeRelatableOnScreenTexts(existingNonClickbait, relCtx, { continuous: false })
        : buildContinuousRelatableOnScreenTexts(relCtx);
  } else if (preset.settings.onScreenTextEnabled) {
    if (!Array.isArray(clip.onScreenTexts) || clip.onScreenTexts.length === 0) {
      nextOnScreenTexts = [
        {
          id: `ost_qe_${Date.now().toString(36)}`,
          text: defaultHookTextForClip(clip),
          start: clip.startTime,
          end: Math.min(clip.endTime, clip.startTime + Math.min(4.5, clipDur)),
        },
      ];
    }
  }

  let nextHookBanner = baseApplied.gamingHookBanner;
  if (preset.settings.gamingHookBanner?.enabled) {
    const existingBannerText = clip.gamingHookBanner?.text?.trim();
    nextHookBanner = {
      ...preset.settings.gamingHookBanner,
      text: existingBannerText || defaultHookTextForClip(clip).toUpperCase(),
    };
  }

  return {
    ...baseApplied,
    splitTopCrop: preserveExistingFacecam ? clip.splitTopCrop : baseApplied.splitTopCrop,
    captions: clip.captions,
    onScreenTexts: nextOnScreenTexts,
    gamingHookBanner: nextHookBanner,
    quickEditPresetId: preset.id,
  };
}

export function resetClipToPresetDefaults(
  clip: ClipCandidate,
  preset: QuickEditPreset
): ClipCandidate {
  const defaultRelatableTexts =
    preset.id === RELATABLE_ON_SCREEN_TEXT_PRESET_ID
      ? buildContinuousRelatableOnScreenTexts({
          startTime: clip.startTime,
          endTime: clip.endTime,
          title: clip.title,
          hook: clip.hook,
          reason: clip.reason,
          category: clip.category,
          captions: clip.captions,
        })
      : preset.settings.onScreenTextEnabled
      ? [
          {
            id: `ost_reset_${Date.now().toString(36)}`,
            text: defaultHookTextForClip(clip),
            start: clip.startTime,
            end: Math.min(
              clip.endTime,
              clip.startTime + Math.min(4.5, Math.max(1.5, clip.endTime - clip.startTime))
            ),
          },
        ]
      : clip.onScreenTexts;

  return applyQuickEditPresetToClip(
    {
      ...clip,
      facecamManualOverride: false,
      facecamAutoDetected: false,
      onScreenTexts: defaultRelatableTexts,
      gamingHookBanner: preset.settings.gamingHookBanner?.enabled
        ? {
            ...preset.settings.gamingHookBanner,
            text: defaultHookTextForClip(clip).toUpperCase(),
          }
        : preset.settings.gamingHookBanner,
    },
    preset
  );
}

export function createBaselineOriginalClip(clip: ClipCandidate): ClipCandidate {
  return {
    ...clip,
    cropMode: 'fit',
    focusX: 0.5,
    focusY: 0.5,
    videoZoom: 1,
    colorGrade: 'none',
    sharpness: 0,
    sharpnessEdge: 0,
    ccBrightness: 0,
    ccContrast: 0,
    ccSaturation: 0,
    ccTemperature: 0,
    ccTint: 0,
    beatPulse: false,
    impactShake: false,
    impactFlash: false,
    endingEffect: 'none',
    captionStyle: 'none',
    onScreenTextEnabled: false,
    gamingHookBanner: clip.gamingHookBanner
      ? { ...clip.gamingHookBanner, enabled: false }
      : { enabled: false },
    sfxEnabled: false,
    backgroundMusicEnabled: false,
    voiceEnhance: false,
    noiseReduction: 0,
    autoLevelAudio: false,
    beatSyncEnabled: false,
  };
}

export function applyCaptionAccentColorToClip(
  clip: ClipCandidate,
  option: CaptionColorOption
): Partial<ClipCandidate> {
  if (clip.captionStyle === 'neon') {
    return {
      neonOutlineConfig: {
        ...(clip.neonOutlineConfig || {}),
        textColor: option.secondaryHex,
        outlineColor: option.hex,
        neonGlow: true,
      },
    };
  }
  return {
    cinematicGlowConfig: {
      ...(clip.cinematicGlowConfig || {}),
      glowEnabled: true,
      mainTextColor: option.secondaryHex,
      secondaryTextColor: option.hex,
      line1Color: option.secondaryHex,
      line2Color: option.hex,
      glowColor: option.hex,
      line1GlowColor: option.secondaryHex,
      line2GlowColor: option.hex,
    },
  };
}

export function getClipEffectIntensity(
  clip: ClipCandidate,
  preset?: QuickEditPreset | null
): number {
  const base = preset?.defaultIntensity ?? 50;
  const contrastDelta = typeof clip.ccContrast === 'number' ? clip.ccContrast : 0;
  const baseContrast = preset?.settings.ccContrast ?? 6;
  const sharpDelta = typeof clip.sharpness === 'number' ? clip.sharpness : 0;
  const baseSharp = preset?.settings.sharpness ?? 14;
  if (Math.abs(contrastDelta - baseContrast) <= 1 && Math.abs(sharpDelta - baseSharp) <= 2) {
    return base;
  }
  return Math.round(Math.max(0, Math.min(100, (sharpDelta / 36) * 100)));
}

export function scaleClipEffectIntensity(
  clip: ClipCandidate,
  intensityPct: number,
  preset?: QuickEditPreset | null
): Partial<ClipCandidate> {
  const pct = Math.max(0, Math.min(100, Math.round(intensityPct)));
  const factor = pct / 100;
  const baseGrade = preset?.settings.colorGrade || clip.colorGrade || 'crisp-punch';

  if (pct === 0) {
    return {
      colorGrade: 'none',
      sharpness: 0,
      ccContrast: 0,
      ccSaturation: 0,
      beatPulse: false,
      impactFlash: false,
      impactShake: false,
    };
  }

  return {
    colorGrade: baseGrade === 'none' ? 'studio-hd' : baseGrade,
    sharpness: Math.round(factor * 32),
    ccContrast: Math.round(factor * 14),
    ccSaturation: Math.round(factor * 16),
    beatPulse: preset?.settings.beatPulse ? pct >= 35 : clip.beatPulse,
    impactFlash: preset?.settings.impactFlash ? pct >= 45 : clip.impactFlash,
    impactShake: preset?.settings.impactShake ? pct >= 50 : clip.impactShake,
  };
}

function numClose(a: number | undefined, b: number | undefined, eps = 0.02): boolean {
  return Math.abs((a ?? 0) - (b ?? 0)) <= eps;
}

export function hasManualEditsSincePreset(
  clip: ClipCandidate,
  appliedPreset: QuickEditPreset | null
): boolean {
  if (!appliedPreset) return false;
  const s = appliedPreset.settings;
  if (clip.aspectRatio !== s.aspectRatio) return true;
  if (clip.cropMode !== s.cropMode) return true;
  if (!numClose(clip.videoZoom ?? 1, s.videoZoom ?? 1, 0.015)) return true;
  if (!numClose(clip.focusX ?? 0.5, s.focusX ?? 0.5, 0.02)) return true;
  if (!numClose(clip.focusY ?? 0.5, s.focusY ?? 0.5, 0.02)) return true;
  if (clip.captionStyle !== s.captionStyle) return true;
  if (clip.captionPosition !== s.captionPosition) return true;
  if (clip.captionSize !== s.captionSize) return true;
  if ((clip.captionAnimation || 'word-pop') !== (s.captionAnimation || 'word-pop')) return true;
  if (!numClose(clip.clipVolume ?? 1, s.clipVolume ?? 1, 0.03)) return true;
  if (Boolean(clip.backgroundMusicEnabled) !== Boolean(s.backgroundMusicEnabled)) return true;
  if (Boolean(clip.sfxEnabled) !== Boolean(s.sfxEnabled)) return true;
  if (Boolean(clip.voiceEnhance) !== Boolean(s.voiceEnhance)) return true;
  if (Boolean(clip.beatPulse) !== Boolean(s.beatPulse)) return true;
  if (Boolean(clip.impactFlash) !== Boolean(s.impactFlash)) return true;
  if (Boolean(clip.impactShake) !== Boolean(s.impactShake)) return true;
  if ((clip.colorGrade || 'none') !== (s.colorGrade || 'none')) return true;
  if (!numClose(clip.sharpness ?? 0, s.sharpness ?? 0, 2)) return true;
  if (Boolean(clip.onScreenTextEnabled) !== Boolean(s.onScreenTextEnabled)) return true;
  if (Boolean(clip.gamingHookBanner?.enabled) !== Boolean(s.gamingHookBanner?.enabled)) {
    return true;
  }
  return false;
}
