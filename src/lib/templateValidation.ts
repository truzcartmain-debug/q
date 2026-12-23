export type TemplateCategory =
  | 'gaming'
  | 'podcast'
  | 'streamer'
  | 'cinematic'
  | 'relatable'
  | 'captions'
  | 'educational'
  | 'custom';

export type TemplateAspectRatio = '9:16' | '1:1' | '16:9';
export type TemplateVideoMode = 'standard' | 'streamer' | 'gaming-hook' | 'podcast';
export type TemplateCaptionStyle =
  | 'hormozi-pop'
  | 'bold-impact'
  | 'clean-modern'
  | 'minimal-clean'
  | 'karaoke-box';
export type TemplateCaptionAnim = 'pop' | 'fade' | 'slide-up' | 'none';
export type TemplateColorGrade =
  | 'vibrant-hdr'
  | 'cinematic-crisp'
  | 'cinematic-moody'
  | 'natural-clean';
export type TemplateSfxIntensity = 'subtle' | 'medium' | 'high';

export interface ValidatedTemplateSettings {
  captionStyle: TemplateCaptionStyle;
  captionAnimation: TemplateCaptionAnim;
  captionHighlightColor: string;
  captionFontSizePct: number;
  captionYPct: number;
  captionUppercase: boolean;
  colorGrade: TemplateColorGrade;
  autoZoomEnabled: boolean;
  zoomIntensity: number;
  flashEnabled: boolean;
  flashColor: 'black' | 'white';
  flashIntensity: number;
  flashDurationMs: number;
  shakeEnabled: boolean;
  shakeIntensity: number;
  shakeDurationMs: number;
  backgroundMusicEnabled: boolean;
  backgroundMusicVolume: number;
  sfxIntensity: TemplateSfxIntensity;
  onScreenTextEnabled: boolean;
  onScreenTextYPct: number;
  gamingHookBannerEnabled: boolean;
  endingEmoji: string;
}

export interface ValidatedAiTemplate {
  name: string;
  description: string;
  category: TemplateCategory;
  aspectRatio: TemplateAspectRatio;
  videoMode: TemplateVideoMode;
  previewSummary: string[];
  settings: ValidatedTemplateSettings;
}

export interface TemplateValidationResult {
  template: ValidatedAiTemplate;
  warnings: string[];
  valid: boolean;
}

const CATEGORIES = new Set<TemplateCategory>([
  'gaming',
  'podcast',
  'streamer',
  'cinematic',
  'relatable',
  'captions',
  'educational',
  'custom',
]);
const ASPECT_RATIOS = new Set<TemplateAspectRatio>(['9:16', '1:1', '16:9']);
const VIDEO_MODES = new Set<TemplateVideoMode>(['standard', 'streamer', 'gaming-hook', 'podcast']);
const CAPTION_STYLES = new Set<TemplateCaptionStyle>([
  'hormozi-pop',
  'bold-impact',
  'clean-modern',
  'minimal-clean',
  'karaoke-box',
]);
const CAPTION_ANIMS = new Set<TemplateCaptionAnim>(['pop', 'fade', 'slide-up', 'none']);
const COLOR_GRADES = new Set<TemplateColorGrade>([
  'vibrant-hdr',
  'cinematic-crisp',
  'cinematic-moody',
  'natural-clean',
]);
const SFX_INTENSITIES = new Set<TemplateSfxIntensity>(['subtle', 'medium', 'high']);

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeHexColor(val: unknown, fallback = '#facc15'): string {
  const s = String(val || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  return fallback;
}

export function validateTemplateSettings(
  rawTemplate: unknown,
  fallbackAspectRatio: TemplateAspectRatio = '9:16'
): TemplateValidationResult {
  const warnings: string[] = [];
  const rec = rawTemplate && typeof rawTemplate === 'object' ? (rawTemplate as Record<string, unknown>) : {};
  const rawSettings =
    rec.settings && typeof rec.settings === 'object' ? (rec.settings as Record<string, unknown>) : {};

  const name = String(rec.name || '').trim().slice(0, 80) || 'Custom AI Template';
  if (!rec.name) warnings.push('Template name defaulted.');

  const description =
    String(rec.description || '').trim().slice(0, 320) ||
    'AI-crafted editing template tuned for short-form clips.';

  const rawCat = String(rec.category || 'custom').trim().toLowerCase() as TemplateCategory;
  const category: TemplateCategory = CATEGORIES.has(rawCat) ? rawCat : 'custom';

  const rawAspect = String(rec.aspectRatio || fallbackAspectRatio).trim() as TemplateAspectRatio;
  const aspectRatio: TemplateAspectRatio = ASPECT_RATIOS.has(rawAspect)
    ? rawAspect
    : fallbackAspectRatio;
  if (rec.aspectRatio && !ASPECT_RATIOS.has(rawAspect)) {
    warnings.push(`Unsupported aspect ratio "${String(rec.aspectRatio)}" normalized to ${fallbackAspectRatio}.`);
  }

  const rawMode = String(rec.videoMode || 'standard').trim().toLowerCase() as TemplateVideoMode;
  const videoMode: TemplateVideoMode = VIDEO_MODES.has(rawMode) ? rawMode : 'standard';

  const rawCapStyle = String(rawSettings.captionStyle || 'hormozi-pop')
    .trim()
    .toLowerCase() as TemplateCaptionStyle;
  const captionStyle: TemplateCaptionStyle = CAPTION_STYLES.has(rawCapStyle)
    ? rawCapStyle
    : 'hormozi-pop';
  if (rawSettings.captionStyle && !CAPTION_STYLES.has(rawCapStyle)) {
    warnings.push(`Normalized unknown captionStyle to "${captionStyle}".`);
  }

  const rawCapAnim = String(rawSettings.captionAnimation || 'pop')
    .trim()
    .toLowerCase() as TemplateCaptionAnim;
  const captionAnimation: TemplateCaptionAnim = CAPTION_ANIMS.has(rawCapAnim) ? rawCapAnim : 'pop';

  const rawGrade = String(rawSettings.colorGrade || 'natural-clean')
    .trim()
    .toLowerCase() as TemplateColorGrade;
  const colorGrade: TemplateColorGrade = COLOR_GRADES.has(rawGrade) ? rawGrade : 'natural-clean';

  const rawSfx = String(rawSettings.sfxIntensity || 'subtle')
    .trim()
    .toLowerCase() as TemplateSfxIntensity;
  const sfxIntensity: TemplateSfxIntensity = SFX_INTENSITIES.has(rawSfx) ? rawSfx : 'subtle';

  const flashColorRaw = String(rawSettings.flashColor || 'black').trim().toLowerCase();
  const flashColor: 'black' | 'white' = flashColorRaw === 'white' ? 'white' : 'black';

  const captionFontSizePct = Math.round(clampNum(rawSettings.captionFontSizePct, 65, 160, 100));
  const captionYPct = Math.round(clampNum(rawSettings.captionYPct, 12, 88, 72));
  const zoomIntensity = Number(clampNum(rawSettings.zoomIntensity, 1.0, 1.35, 1.1).toFixed(2));
  const flashIntensity = Number(clampNum(rawSettings.flashIntensity, 0.05, 0.75, 0.22).toFixed(2));
  const flashDurationMs = Math.round(clampNum(rawSettings.flashDurationMs, 60, 600, 160));
  const shakeIntensity = Number(clampNum(rawSettings.shakeIntensity, 0.05, 1.0, 0.35).toFixed(2));
  const shakeDurationMs = Math.round(clampNum(rawSettings.shakeDurationMs, 80, 700, 240));
  const backgroundMusicVolume = Number(
    clampNum(rawSettings.backgroundMusicVolume, 0.05, 0.85, 0.2).toFixed(2)
  );
  const onScreenTextYPct = Math.round(clampNum(rawSettings.onScreenTextYPct, 8, 85, 18));

  const rawSummary = Array.isArray(rec.previewSummary)
    ? rec.previewSummary.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 4)
    : [];
  const previewSummary =
    rawSummary.length > 0
      ? rawSummary
      : [
          `${captionStyle} captions (${captionAnimation})`,
          `${colorGrade} color grade`,
          `${aspectRatio} · ${videoMode} layout`,
        ];

  const settings: ValidatedTemplateSettings = {
    captionStyle,
    captionAnimation,
    captionHighlightColor: sanitizeHexColor(rawSettings.captionHighlightColor, '#facc15'),
    captionFontSizePct,
    captionYPct,
    captionUppercase: Boolean(rawSettings.captionUppercase),
    colorGrade,
    autoZoomEnabled: rawSettings.autoZoomEnabled !== undefined ? Boolean(rawSettings.autoZoomEnabled) : true,
    zoomIntensity,
    flashEnabled: Boolean(rawSettings.flashEnabled),
    flashColor,
    flashIntensity,
    flashDurationMs,
    shakeEnabled: Boolean(rawSettings.shakeEnabled),
    shakeIntensity,
    shakeDurationMs,
    backgroundMusicEnabled: Boolean(rawSettings.backgroundMusicEnabled),
    backgroundMusicVolume,
    sfxIntensity,
    onScreenTextEnabled: Boolean(rawSettings.onScreenTextEnabled),
    onScreenTextYPct,
    gamingHookBannerEnabled: Boolean(rawSettings.gamingHookBannerEnabled),
    endingEmoji: String(rawSettings.endingEmoji || '').trim().slice(0, 8),
  };

  // Compatibility guard: gaming-hook disables heavy impact flash/shake
  if (videoMode === 'gaming-hook' && (settings.flashEnabled || settings.shakeEnabled)) {
    settings.flashEnabled = false;
    settings.shakeEnabled = false;
    warnings.push('Disabled flash/shake for gaming-hook layout compatibility.');
  }

  return {
    template: {
      name,
      description,
      category,
      aspectRatio,
      videoMode,
      previewSummary,
      settings,
    },
    warnings,
    valid: warnings.length === 0,
  };
}

export function getColorGradeCssFilter(grade: TemplateColorGrade | string | undefined): string {
  switch (grade) {
    case 'vibrant-hdr':
      return 'contrast(1.12) saturate(1.22) brightness(1.03)';
    case 'cinematic-crisp':
      return 'contrast(1.16) saturate(1.06) brightness(0.98)';
    case 'cinematic-moody':
      return 'contrast(1.22) saturate(0.84) brightness(0.9)';
    default:
      return 'contrast(1.02) saturate(1.02)';
  }
}
