import type { ClipCandidate, ClipPresetSettings, SavedClipPreset, VideoMode } from '../types.ts';
import { sanitizeEffectLayers } from './effectLayers.ts';
import { sanitizeSignatureConfig } from './signatures.ts';

const PRESETS_STORAGE_KEY = 'klipcut_saved_presets_v1';
const UPLOAD_PRESET_STORAGE_KEY = 'klipcut_upload_preset_id_v1';

export function extractPresetSettingsFromClip(
  clip: ClipCandidate,
  videoMode: VideoMode
): ClipPresetSettings {
  return {
    videoMode: clip.cropMode === 'split' ? 'streamer' : videoMode,
    aspectRatio: clip.aspectRatio,
    cropMode: clip.cropMode,
    focusX: typeof clip.focusX === 'number' ? clip.focusX : 0.5,
    focusY: typeof clip.focusY === 'number' ? clip.focusY : 0.5,
    videoZoom: typeof clip.videoZoom === 'number' ? clip.videoZoom : 1,
    splitSource: clip.splitSource === 'project' ? 'self' : clip.splitSource || 'self',
    splitDirection: clip.splitDirection,
    splitRatio: clip.splitRatio,
    splitSpacing: clip.splitSpacing,
    splitDivider: clip.splitDivider,
    splitTopCrop: clip.splitTopCrop ? { ...clip.splitTopCrop } : undefined,
    splitBottomCrop: clip.splitBottomCrop ? { ...clip.splitBottomCrop } : undefined,
    facecamSize: clip.facecamSize,
    facecamCircleX: clip.facecamCircleX,
    facecamCircleY: clip.facecamCircleY,
    facecamCircleSize: clip.facecamCircleSize,
    mainScreenSize: clip.mainScreenSize,
    mainScreenFit: clip.mainScreenFit,
    mainScreenY: clip.mainScreenY,
    facecamBorderWidth: clip.facecamBorderWidth,
    facecamBorderColor: clip.facecamBorderColor,
    facecamCornerRadius: clip.facecamCornerRadius,
    colorGrade: clip.colorGrade,
    sharpness: clip.sharpness,
    sharpnessEdge: clip.sharpnessEdge,
    ccBrightness: clip.ccBrightness,
    ccContrast: clip.ccContrast,
    ccSaturation: clip.ccSaturation,
    ccTemperature: clip.ccTemperature,
    ccTint: clip.ccTint,
    videoOpacity: typeof clip.videoOpacity === 'number' ? clip.videoOpacity : undefined,
    videoRotation: typeof clip.videoRotation === 'number' ? clip.videoRotation : undefined,
    videoFlipH: clip.videoFlipH,
    videoFlipV: clip.videoFlipV,
    beatPulse: clip.beatPulse,
    impactShake: clip.impactShake,
    impactFlash: clip.impactFlash,
    impactFlashMode: clip.impactFlashMode,
    endingEffect: clip.endingEffect,
    endingEmoji: clip.endingEmoji,
    skullFraming: clip.skullFraming,
    skullConfig: clip.skullConfig ? { ...clip.skullConfig } : undefined,
    censorProfanity: clip.censorProfanity,
    pinnedTag: clip.pinnedTag,
    watermark: clip.watermark ? { ...clip.watermark } : undefined,
    signature: clip.signature ? { ...clip.signature } : undefined,
    effectLayers: Array.isArray(clip.effectLayers)
      ? clip.effectLayers.map((l) => ({ ...l, params: l.params ? { ...l.params } : undefined }))
      : undefined,
    captionStyle: clip.captionStyle,
    captionAnimation: clip.captionAnimation,
    neonOutlineConfig: clip.neonOutlineConfig ? { ...clip.neonOutlineConfig } : undefined,
    cinematicGlowConfig: clip.cinematicGlowConfig
      ? {
          ...clip.cinematicGlowConfig,
          wordColors: clip.cinematicGlowConfig.wordColors
            ? { ...clip.cinematicGlowConfig.wordColors }
            : undefined,
        }
      : undefined,
    captionMode: clip.captionMode,
    captionMaxWords: clip.captionMaxWords,
    captionOffset: clip.captionOffset,
    captionPosition: clip.captionPosition,
    captionX: clip.captionX,
    captionY: clip.captionY,
    captionSize: clip.captionSize,
    subtitleLanguage: clip.subtitleLanguage,
    onScreenTextEnabled: clip.onScreenTextEnabled,
    onScreenTextStyle: clip.onScreenTextStyle,
    onScreenTextAnimation: clip.onScreenTextAnimation,
    onScreenTextPosition: clip.onScreenTextPosition,
    onScreenTextX: clip.onScreenTextX,
    onScreenTextY: clip.onScreenTextY,
    onScreenTextSize: clip.onScreenTextSize,
    onScreenTextBoxWidth: clip.onScreenTextBoxWidth,
    onScreenTextBoxHeight: clip.onScreenTextBoxHeight,
    gamingHookBanner: clip.gamingHookBanner ? { ...clip.gamingHookBanner } : undefined,
    sfxEnabled: clip.sfxEnabled,
    sfxVolume: clip.sfxVolume,
    backgroundMusicEnabled: clip.backgroundMusicEnabled,
    backgroundMusicTrack: clip.backgroundMusicTrack,
    backgroundMusicVolume: clip.backgroundMusicVolume,
    backgroundMusicStartBoundSec: clip.backgroundMusicStartBoundSec,
    backgroundMusicEndSec: clip.backgroundMusicEndSec,
    clipVolume: clip.clipVolume,
    noiseReduction: clip.noiseReduction,
    voiceEnhance: clip.voiceEnhance,
    autoLevelAudio: clip.autoLevelAudio,
    voiceDucking: clip.voiceDucking,
    beatSyncEnabled: clip.beatSyncEnabled,
    captionBgEnabled: clip.captionBgEnabled,
    captionBgOpacity: clip.captionBgOpacity,
    contentType: clip.contentType,
    aiEditStyle: clip.aiEditStyle,
  };
}

export function applyPresetSettingsToClip(
  clip: ClipCandidate,
  settings: ClipPresetSettings
): ClipCandidate {
  const splitSource = settings.splitSource === 'project' ? 'self' : settings.splitSource;
  return {
    ...clip,
    aspectRatio: settings.aspectRatio,
    cropMode: settings.cropMode,
    focusX: typeof settings.focusX === 'number' ? settings.focusX : clip.focusX,
    focusY: typeof settings.focusY === 'number' ? settings.focusY : clip.focusY,
    videoZoom: typeof settings.videoZoom === 'number' ? settings.videoZoom : clip.videoZoom,
    splitSource: splitSource ?? clip.splitSource,
    splitSecondaryProjectId:
      settings.cropMode === 'split' && splitSource === 'self'
        ? undefined
        : clip.splitSecondaryProjectId,
    splitDirection: settings.splitDirection ?? clip.splitDirection,
    splitRatio: settings.splitRatio,
    splitSpacing:
      typeof settings.splitSpacing === 'number' ? settings.splitSpacing : clip.splitSpacing,
    splitDivider: settings.splitDivider,
    splitTopCrop: settings.splitTopCrop ? { ...settings.splitTopCrop } : undefined,
    splitBottomCrop: settings.splitBottomCrop ? { ...settings.splitBottomCrop } : undefined,
    facecamSize:
      typeof settings.facecamSize === 'number' ? settings.facecamSize : clip.facecamSize,
    facecamCircleX:
      typeof settings.facecamCircleX === 'number'
        ? settings.facecamCircleX
        : clip.facecamCircleX,
    facecamCircleY:
      typeof settings.facecamCircleY === 'number'
        ? settings.facecamCircleY
        : clip.facecamCircleY,
    facecamCircleSize:
      typeof settings.facecamCircleSize === 'number'
        ? settings.facecamCircleSize
        : clip.facecamCircleSize,
    mainScreenSize:
      typeof settings.mainScreenSize === 'number'
        ? settings.mainScreenSize
        : clip.mainScreenSize,
    mainScreenFit: settings.mainScreenFit ?? clip.mainScreenFit,
    mainScreenY:
      typeof settings.mainScreenY === 'number' ? settings.mainScreenY : clip.mainScreenY,
    facecamBorderWidth:
      typeof settings.facecamBorderWidth === 'number'
        ? settings.facecamBorderWidth
        : clip.facecamBorderWidth,
    facecamBorderColor: settings.facecamBorderColor ?? clip.facecamBorderColor,
    facecamCornerRadius:
      typeof settings.facecamCornerRadius === 'number'
        ? settings.facecamCornerRadius
        : clip.facecamCornerRadius,
    colorGrade: settings.colorGrade,
    sharpness: settings.sharpness,
    sharpnessEdge: settings.sharpnessEdge,
    ccBrightness: settings.ccBrightness,
    ccContrast: settings.ccContrast,
    ccSaturation: settings.ccSaturation,
    ccTemperature: settings.ccTemperature,
    ccTint: settings.ccTint,
    videoOpacity:
      typeof settings.videoOpacity === 'number' ? settings.videoOpacity : clip.videoOpacity,
    videoRotation:
      typeof settings.videoRotation === 'number' ? settings.videoRotation : clip.videoRotation,
    videoFlipH:
      typeof settings.videoFlipH === 'boolean' ? settings.videoFlipH : clip.videoFlipH,
    videoFlipV:
      typeof settings.videoFlipV === 'boolean' ? settings.videoFlipV : clip.videoFlipV,
    beatPulse: settings.beatPulse,
    impactShake: settings.impactShake,
    impactFlash: settings.impactFlash,
    impactFlashMode: settings.impactFlashMode ?? clip.impactFlashMode,
    endingEffect: settings.endingEffect,
    endingEmoji: settings.endingEmoji,
    skullFraming: settings.skullFraming,
    skullConfig: settings.skullConfig ? { ...settings.skullConfig } : undefined,
    censorProfanity: settings.censorProfanity,
    pinnedTag: settings.pinnedTag,
    watermark: settings.watermark ? { ...settings.watermark } : undefined,
    signature: settings.signature ? { ...settings.signature } : clip.signature,
    effectLayers: Array.isArray(settings.effectLayers)
      ? settings.effectLayers.map((l) => ({ ...l, params: l.params ? { ...l.params } : undefined }))
      : clip.effectLayers,
    captionStyle: settings.captionStyle,
    captionAnimation: settings.captionAnimation,
    neonOutlineConfig: settings.neonOutlineConfig ? { ...settings.neonOutlineConfig } : undefined,
    cinematicGlowConfig: settings.cinematicGlowConfig
      ? {
          ...settings.cinematicGlowConfig,
          wordColors: settings.cinematicGlowConfig.wordColors
            ? { ...settings.cinematicGlowConfig.wordColors }
            : undefined,
        }
      : undefined,
    captionMode: settings.captionMode,
    captionMaxWords: settings.captionMaxWords,
    captionOffset: settings.captionOffset,
    captionPosition: settings.captionPosition,
    captionX: settings.captionX,
    captionY: settings.captionY,
    captionSize: settings.captionSize,
    subtitleLanguage: settings.subtitleLanguage,
    onScreenTextEnabled: settings.onScreenTextEnabled,
    onScreenTextStyle: settings.onScreenTextStyle,
    onScreenTextAnimation: settings.onScreenTextAnimation,
    onScreenTextPosition: settings.onScreenTextPosition,
    onScreenTextX: settings.onScreenTextX,
    onScreenTextY: settings.onScreenTextY,
    onScreenTextSize: settings.onScreenTextSize,
    onScreenTextBoxWidth: settings.onScreenTextBoxWidth,
    onScreenTextBoxHeight: settings.onScreenTextBoxHeight,
    gamingHookBanner: settings.gamingHookBanner ? { ...settings.gamingHookBanner } : undefined,
    sfxEnabled: settings.sfxEnabled,
    sfxVolume: settings.sfxVolume,
    backgroundMusicEnabled: settings.backgroundMusicEnabled,
    backgroundMusicTrack: settings.backgroundMusicTrack,
    backgroundMusicVolume: settings.backgroundMusicVolume,
    backgroundMusicStartBoundSec: settings.backgroundMusicStartBoundSec,
    backgroundMusicEndSec: settings.backgroundMusicEndSec,
    clipVolume: typeof settings.clipVolume === 'number' ? settings.clipVolume : clip.clipVolume,
    noiseReduction:
      typeof settings.noiseReduction === 'number' ? settings.noiseReduction : undefined,
    voiceEnhance: settings.voiceEnhance,
    autoLevelAudio: settings.autoLevelAudio,
    voiceDucking:
      typeof settings.voiceDucking === 'number' ? settings.voiceDucking : clip.voiceDucking,
    beatSyncEnabled: settings.beatSyncEnabled,
    captionBgEnabled: settings.captionBgEnabled,
    captionBgOpacity:
      typeof settings.captionBgOpacity === 'number'
        ? settings.captionBgOpacity
        : clip.captionBgOpacity,
    contentType: settings.contentType ?? clip.contentType,
    aiEditStyle: settings.aiEditStyle,
  };
}

export function describePresetSettings(settings: ClipPresetSettings): string {
  const parts: string[] = [];
  if (settings.cropMode === 'split') {
    parts.push(settings.splitDirection === 'circle' ? 'Circle Facecam' : 'Facecam Split');
  } else {
    parts.push(`${settings.aspectRatio} ${settings.cropMode === 'fit' ? 'Fit' : 'Fill'}`);
  }
  if (settings.captionStyle && settings.captionStyle !== 'none') {
    const maxWTag =
      settings.captionMode === 'single-word'
        ? '1w'
        : typeof settings.captionMaxWords === 'number'
        ? `${settings.captionMaxWords}w`
        : '';
    parts.push(`CC: ${settings.captionStyle}${maxWTag ? ` (${maxWTag})` : ''}`);
  } else {
    parts.push('CC: Off');
  }
  if (settings.onScreenTextEnabled) {
    parts.push(`Text: ${settings.onScreenTextStyle || 'white-box'}`);
  }
  if (settings.colorGrade && settings.colorGrade !== 'none') {
    parts.push(settings.colorGrade);
  }
  if (settings.videoFlipH) {
    parts.push('Flip H');
  }
  if (settings.videoFlipV) {
    parts.push('Flip V');
  }
  if (typeof settings.videoRotation === 'number' && Math.abs(settings.videoRotation) > 0.1) {
    parts.push(`${Math.round(settings.videoRotation)}°`);
  }
  if (settings.watermark?.enabled) {
    parts.push('Watermark');
  }
  if (settings.signature?.enabled) {
    parts.push('Signature');
  }
  if (Array.isArray(settings.effectLayers) && settings.effectLayers.some((l) => l.enabled)) {
    const activeCount = settings.effectLayers.filter((l) => l.enabled).length;
    parts.push(`${activeCount} FX ${activeCount === 1 ? 'Layer' : 'Layers'}`);
  }
  if (settings.pinnedTag) {
    parts.push('Tag');
  }
  return parts.join(' · ');
}

function presetsStorageKey(userId?: string | null): string {
  return userId ? `${PRESETS_STORAGE_KEY}_${userId}` : `${PRESETS_STORAGE_KEY}_guest`;
}

function uploadPresetStorageKey(userId?: string | null): string {
  return userId ? `${UPLOAD_PRESET_STORAGE_KEY}_${userId}` : `${UPLOAD_PRESET_STORAGE_KEY}_guest`;
}

export function loadLocalPresets(userId?: string | null): SavedClipPreset[] {
  try {
    const key = presetsStorageKey(userId);
    let raw = window.localStorage.getItem(key);
    if (!raw && !userId) {
      raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedClipPreset =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        Boolean(item.settings) &&
        typeof item.settings === 'object'
    );
  } catch {
    return [];
  }
}

export function saveLocalPresets(presets: SavedClipPreset[], userId?: string | null): void {
  try {
    window.localStorage.setItem(presetsStorageKey(userId), JSON.stringify(presets.slice(0, 50)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadSelectedUploadPresetId(userId?: string | null): string {
  try {
    return (
      window.localStorage.getItem(uploadPresetStorageKey(userId)) ||
      (!userId ? window.localStorage.getItem(UPLOAD_PRESET_STORAGE_KEY) || '' : '')
    );
  } catch {
    return '';
  }
}

export function saveSelectedUploadPresetId(presetId: string, userId?: string | null): void {
  try {
    const key = uploadPresetStorageKey(userId);
    if (presetId) {
      window.localStorage.setItem(key, presetId);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

export function mergePresetLists(
  serverPresets: SavedClipPreset[],
  localPresets: SavedClipPreset[]
): SavedClipPreset[] {
  const byId = new Map<string, SavedClipPreset>();
  for (const p of serverPresets) {
    byId.set(p.id, p);
  }
  for (const p of localPresets) {
    if (!byId.has(p.id)) {
      byId.set(p.id, p);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 50);
}

export const KLIPCUT_PRESET_FILE_FORMAT = 'klipcut-studio-preset';
export const KLIPCUT_BRANDING_PRESET_FILE_FORMAT = 'klipcut-podcast-branding-preset';

export interface ExportedPresetBundle {
  format: typeof KLIPCUT_PRESET_FILE_FORMAT;
  version: 1;
  exportedAt: string;
  presets: SavedClipPreset[];
}

export interface ImportedPresetsResult {
  presets: SavedClipPreset[];
  error?: string;
}

const VALID_ASPECT_RATIOS = new Set(['9:16', '1:1', '16:9']);
const VALID_CROP_MODES = new Set(['fill', 'fit', 'split']);
const VALID_VIDEO_MODES = new Set(['standard', 'streamer', 'gaming-hook']);
const VALID_CAPTION_MODES = new Set(['phrase', 'single-word']);
const VALID_CAPTION_POSITIONS = new Set(['bottom', 'middle', 'top']);
const VALID_CAPTION_SIZES = new Set(['sm', 'md', 'lg']);

const KNOWN_PRESET_SETTING_KEYS = [
  'aspectRatio',
  'cropMode',
  'captionStyle',
  'captionAnimation',
  'captionPosition',
  'captionSize',
  'captionMode',
  'captionMaxWords',
  'colorGrade',
  'sharpness',
  'sharpnessEdge',
  'ccBrightness',
  'ccContrast',
  'ccSaturation',
  'ccTemperature',
  'ccTint',
  'videoOpacity',
  'videoRotation',
  'videoFlipH',
  'videoFlipV',
  'onScreenTextStyle',
  'onScreenTextEnabled',
  'splitDirection',
  'splitRatio',
  'splitSpacing',
  'splitTopCrop',
  'splitBottomCrop',
  'facecamSize',
  'facecamCircleX',
  'facecamCircleY',
  'facecamCircleSize',
  'mainScreenSize',
  'mainScreenFit',
  'mainScreenY',
  'facecamBorderWidth',
  'facecamBorderColor',
  'facecamCornerRadius',
  'gamingHookBanner',
  'neonOutlineConfig',
  'cinematicGlowConfig',
  'skullConfig',
  'watermark',
  'signature',
  'effectLayers',
  'sfxEnabled',
  'backgroundMusicEnabled',
  'videoMode',
];

function isSafeImageDataUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
}

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function sanitizeSplitRegion(raw: unknown): ClipPresetSettings['splitTopCrop'] | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.x !== 'number' && typeof obj.y !== 'number' && typeof obj.zoom !== 'number') {
    return undefined;
  }
  const region: NonNullable<ClipPresetSettings['splitTopCrop']> = {
    x: clampFinite(obj.x, 0, 1, 0.5),
    y: clampFinite(obj.y, 0, 1, 0.5),
    zoom: clampFinite(obj.zoom, 1, 6, 1),
  };
  if (typeof obj.width === 'number' && Number.isFinite(obj.width)) {
    region.width = clampFinite(obj.width, 0.04, 1, 0.25);
  }
  if (typeof obj.height === 'number' && Number.isFinite(obj.height)) {
    region.height = clampFinite(obj.height, 0.04, 1, 0.25);
  }
  return region;
}

function clonePlainObject<T extends object>(raw: unknown): T | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (v !== undefined && typeof v !== 'function' && typeof v !== 'symbol') {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        out[k] = clonePlainObject(v);
      } else {
        out[k] = v;
      }
    }
  }
  return out as T;
}

export function sanitizeImportedPresetSettings(raw: unknown): ClipPresetSettings | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  let matchedKeyCount = 0;
  for (const key of KNOWN_PRESET_SETTING_KEYS) {
    if (obj[key] !== undefined) matchedKeyCount += 1;
  }
  if (matchedKeyCount < 2) return null;

  const aspectRatio = VALID_ASPECT_RATIOS.has(String(obj.aspectRatio))
    ? (String(obj.aspectRatio) as ClipPresetSettings['aspectRatio'])
    : '9:16';
  const cropMode = VALID_CROP_MODES.has(String(obj.cropMode))
    ? (String(obj.cropMode) as ClipPresetSettings['cropMode'])
    : 'fill';
  const captionStyle =
    typeof obj.captionStyle === 'string' && obj.captionStyle.trim()
      ? (obj.captionStyle.trim() as ClipPresetSettings['captionStyle'])
      : 'hormozi';
  const captionPosition = VALID_CAPTION_POSITIONS.has(String(obj.captionPosition))
    ? (String(obj.captionPosition) as ClipPresetSettings['captionPosition'])
    : 'bottom';
  const captionSize = VALID_CAPTION_SIZES.has(String(obj.captionSize))
    ? (String(obj.captionSize) as ClipPresetSettings['captionSize'])
    : 'md';

  const rawWatermark = clonePlainObject<NonNullable<ClipPresetSettings['watermark']>>(obj.watermark);
  if (rawWatermark && rawWatermark.imageDataUrl && !isSafeImageDataUrl(rawWatermark.imageDataUrl)) {
    delete rawWatermark.imageDataUrl;
  }

  const rawSkull = clonePlainObject<NonNullable<ClipPresetSettings['skullConfig']>>(obj.skullConfig);
  if (rawSkull && rawSkull.customImageDataUrl && !isSafeImageDataUrl(rawSkull.customImageDataUrl)) {
    delete rawSkull.customImageDataUrl;
  }

  const settings: ClipPresetSettings = {
    videoMode: VALID_VIDEO_MODES.has(String(obj.videoMode))
      ? (String(obj.videoMode) as VideoMode)
      : cropMode === 'split'
      ? 'streamer'
      : 'standard',
    aspectRatio,
    cropMode,
    focusX: clampFinite(obj.focusX, 0, 1, 0.5),
    focusY: typeof obj.focusY === 'number' ? clampFinite(obj.focusY, 0, 1, 0.5) : 0.5,
    videoZoom: typeof obj.videoZoom === 'number' ? clampFinite(obj.videoZoom, 0.5, 3, 1) : 1,
    splitSource: obj.splitSource === 'self' || obj.splitSource === 'project' ? 'self' : undefined,
    splitDirection:
      obj.splitDirection === 'top-bottom' ||
      obj.splitDirection === 'bottom-top' ||
      obj.splitDirection === 'left-right' ||
      obj.splitDirection === 'right-left' ||
      obj.splitDirection === 'circle'
        ? obj.splitDirection
        : undefined,
    splitRatio:
      typeof obj.splitRatio === 'number' ? clampFinite(obj.splitRatio, 0.25, 0.75, 0.42) : undefined,
    splitSpacing:
      typeof obj.splitSpacing === 'number' ? Math.round(clampFinite(obj.splitSpacing, 0, 40, 0)) : undefined,
    splitDivider: typeof obj.splitDivider === 'boolean' ? obj.splitDivider : undefined,
    splitTopCrop: sanitizeSplitRegion(obj.splitTopCrop),
    splitBottomCrop: sanitizeSplitRegion(obj.splitBottomCrop),
    facecamSize:
      typeof obj.facecamSize === 'number' ? clampFinite(obj.facecamSize, 0.4, 1, 1) : undefined,
    facecamCircleX:
      typeof obj.facecamCircleX === 'number' ? clampFinite(obj.facecamCircleX, 0, 100, 50) : undefined,
    facecamCircleY:
      typeof obj.facecamCircleY === 'number' ? clampFinite(obj.facecamCircleY, 0, 100, 18) : undefined,
    facecamCircleSize:
      typeof obj.facecamCircleSize === 'number' ? clampFinite(obj.facecamCircleSize, 15, 85, 38) : undefined,
    mainScreenSize:
      typeof obj.mainScreenSize === 'number' ? clampFinite(obj.mainScreenSize, 0.3, 1, 1) : undefined,
    mainScreenFit:
      obj.mainScreenFit === 'cover' || obj.mainScreenFit === 'contain'
        ? obj.mainScreenFit
        : undefined,
    mainScreenY:
      typeof obj.mainScreenY === 'number' ? clampFinite(obj.mainScreenY, 0, 100, 50) : undefined,
    facecamBorderWidth:
      typeof obj.facecamBorderWidth === 'number'
        ? Math.round(clampFinite(obj.facecamBorderWidth, 0, 16, 0))
        : undefined,
    facecamBorderColor:
      typeof obj.facecamBorderColor === 'string' && /^#[0-9a-fA-F]{3,6}$/.test(obj.facecamBorderColor.trim())
        ? obj.facecamBorderColor.trim()
        : undefined,
    facecamCornerRadius:
      typeof obj.facecamCornerRadius === 'number'
        ? Math.round(clampFinite(obj.facecamCornerRadius, 0, 48, 0))
        : undefined,
    colorGrade:
      typeof obj.colorGrade === 'string'
        ? (obj.colorGrade as ClipPresetSettings['colorGrade'])
        : undefined,
    sharpness:
      typeof obj.sharpness === 'number' ? clampFinite(obj.sharpness, 0, 100, 0) : undefined,
    sharpnessEdge:
      typeof obj.sharpnessEdge === 'number'
        ? clampFinite(obj.sharpnessEdge, 0, 100, 0)
        : undefined,
    ccBrightness:
      typeof obj.ccBrightness === 'number' ? clampFinite(obj.ccBrightness, -40, 40, 0) : undefined,
    ccContrast:
      typeof obj.ccContrast === 'number' ? clampFinite(obj.ccContrast, -40, 40, 0) : undefined,
    ccSaturation:
      typeof obj.ccSaturation === 'number' ? clampFinite(obj.ccSaturation, -60, 60, 0) : undefined,
    ccTemperature:
      typeof obj.ccTemperature === 'number' ? clampFinite(obj.ccTemperature, -50, 50, 0) : undefined,
    ccTint:
      typeof obj.ccTint === 'number' ? clampFinite(obj.ccTint, -50, 50, 0) : undefined,
    videoOpacity:
      typeof obj.videoOpacity === 'number' ? clampFinite(obj.videoOpacity, 0.1, 1, 1) : undefined,
    videoRotation:
      typeof obj.videoRotation === 'number' ? clampFinite(obj.videoRotation, -180, 180, 0) : undefined,
    videoFlipH: typeof obj.videoFlipH === 'boolean' ? obj.videoFlipH : undefined,
    videoFlipV: typeof obj.videoFlipV === 'boolean' ? obj.videoFlipV : undefined,
    beatPulse: typeof obj.beatPulse === 'boolean' ? obj.beatPulse : undefined,
    impactShake: typeof obj.impactShake === 'boolean' ? obj.impactShake : undefined,
    impactFlash: typeof obj.impactFlash === 'boolean' ? obj.impactFlash : undefined,
    impactFlashMode:
      obj.impactFlashMode === 'auto' ||
      obj.impactFlashMode === 'yellow-green' ||
      obj.impactFlashMode === 'red-blue' ||
      obj.impactFlashMode === 'yellow' ||
      obj.impactFlashMode === 'green' ||
      obj.impactFlashMode === 'red' ||
      obj.impactFlashMode === 'blue' ||
      obj.impactFlashMode === 'white' ||
      obj.impactFlashMode === 'police'
        ? obj.impactFlashMode
        : undefined,
    endingEffect:
      typeof obj.endingEffect === 'string'
        ? (obj.endingEffect as ClipPresetSettings['endingEffect'])
        : undefined,
    endingEmoji: typeof obj.endingEmoji === 'string' ? obj.endingEmoji.slice(0, 16) : undefined,
    skullFraming:
      typeof obj.skullFraming === 'string'
        ? (obj.skullFraming as ClipPresetSettings['skullFraming'])
        : undefined,
    skullConfig: rawSkull,
    censorProfanity: typeof obj.censorProfanity === 'boolean' ? obj.censorProfanity : undefined,
    pinnedTag: typeof obj.pinnedTag === 'string' ? obj.pinnedTag.slice(0, 80) : undefined,
    watermark: rawWatermark,
    signature: sanitizeSignatureConfig(obj.signature),
    effectLayers: Array.isArray(obj.effectLayers)
      ? sanitizeEffectLayers(obj.effectLayers)
      : undefined,
    captionStyle,
    captionAnimation:
      typeof obj.captionAnimation === 'string'
        ? (obj.captionAnimation as ClipPresetSettings['captionAnimation'])
        : undefined,
    neonOutlineConfig: clonePlainObject<NonNullable<ClipPresetSettings['neonOutlineConfig']>>(
      obj.neonOutlineConfig
    ),
    cinematicGlowConfig: clonePlainObject<NonNullable<ClipPresetSettings['cinematicGlowConfig']>>(
      obj.cinematicGlowConfig
    ),
    captionMode: VALID_CAPTION_MODES.has(String(obj.captionMode))
      ? (String(obj.captionMode) as ClipPresetSettings['captionMode'])
      : undefined,
    captionMaxWords:
      typeof obj.captionMaxWords === 'number'
        ? Math.round(clampFinite(obj.captionMaxWords, 1, 8, 4))
        : undefined,
    captionOffset:
      typeof obj.captionOffset === 'number'
        ? clampFinite(obj.captionOffset, -15, 15, 0)
        : undefined,
    captionPosition,
    captionX: typeof obj.captionX === 'number' ? clampFinite(obj.captionX, 5, 95, 50) : undefined,
    captionY: typeof obj.captionY === 'number' ? clampFinite(obj.captionY, 5, 95, 85) : undefined,
    captionSize,
    subtitleLanguage:
      typeof obj.subtitleLanguage === 'string'
        ? (obj.subtitleLanguage as ClipPresetSettings['subtitleLanguage'])
        : undefined,
    onScreenTextEnabled:
      typeof obj.onScreenTextEnabled === 'boolean' ? obj.onScreenTextEnabled : undefined,
    onScreenTextStyle:
      typeof obj.onScreenTextStyle === 'string'
        ? (obj.onScreenTextStyle as ClipPresetSettings['onScreenTextStyle'])
        : undefined,
    onScreenTextAnimation:
      typeof obj.onScreenTextAnimation === 'string'
        ? (obj.onScreenTextAnimation as ClipPresetSettings['onScreenTextAnimation'])
        : undefined,
    onScreenTextPosition:
      typeof obj.onScreenTextPosition === 'string'
        ? (obj.onScreenTextPosition as ClipPresetSettings['onScreenTextPosition'])
        : undefined,
    onScreenTextX:
      typeof obj.onScreenTextX === 'number' ? clampFinite(obj.onScreenTextX, 5, 95, 50) : undefined,
    onScreenTextY:
      typeof obj.onScreenTextY === 'number' ? clampFinite(obj.onScreenTextY, 5, 95, 16) : undefined,
    onScreenTextSize:
      typeof obj.onScreenTextSize === 'number'
        ? clampFinite(obj.onScreenTextSize, 0.5, 2.5, 1)
        : undefined,
    onScreenTextBoxWidth:
      typeof obj.onScreenTextBoxWidth === 'number'
        ? clampFinite(obj.onScreenTextBoxWidth, 0, 96, 0)
        : undefined,
    onScreenTextBoxHeight:
      typeof obj.onScreenTextBoxHeight === 'number'
        ? clampFinite(obj.onScreenTextBoxHeight, 0, 35, 0)
        : undefined,
    gamingHookBanner: clonePlainObject<NonNullable<ClipPresetSettings['gamingHookBanner']>>(
      obj.gamingHookBanner
    ),
    sfxEnabled: typeof obj.sfxEnabled === 'boolean' ? obj.sfxEnabled : undefined,
    sfxVolume:
      typeof obj.sfxVolume === 'number' ? clampFinite(obj.sfxVolume, 0, 1.5, 1) : undefined,
    backgroundMusicEnabled:
      typeof obj.backgroundMusicEnabled === 'boolean' ? obj.backgroundMusicEnabled : undefined,
    backgroundMusicTrack:
      obj.backgroundMusicTrack === 'joyful-chess' || obj.backgroundMusicTrack === 'none'
        ? obj.backgroundMusicTrack
        : undefined,
    backgroundMusicVolume:
      typeof obj.backgroundMusicVolume === 'number'
        ? clampFinite(obj.backgroundMusicVolume, 0.05, 1, 0.42)
        : undefined,
    backgroundMusicStartBoundSec:
      typeof obj.backgroundMusicStartBoundSec === 'number'
        ? clampFinite(obj.backgroundMusicStartBoundSec, 0, 600, 46)
        : undefined,
    backgroundMusicEndSec:
      typeof obj.backgroundMusicEndSec === 'number'
        ? clampFinite(obj.backgroundMusicEndSec, 1, 600, 113)
        : undefined,
  };

  return settings;
}

function makeImportedPresetId(candidateId: unknown, idx: number): string {
  if (typeof candidateId === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(candidateId)) {
    return candidateId;
  }
  return `preset_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
}

export function buildPresetExportBundle(presets: SavedClipPreset[]): ExportedPresetBundle {
  return {
    format: KLIPCUT_PRESET_FILE_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    presets: presets.map((p) => ({
      id: p.id,
      name: p.name,
      createdAt: p.createdAt,
      settings: p.settings,
    })),
  };
}

export function makePresetExportFilename(nameOrCount: string | number): string {
  if (typeof nameOrCount === 'number') {
    const day = new Date().toISOString().slice(0, 10);
    return `klipcut-presets-${nameOrCount}-${day}.klipcut-preset.json`;
  }
  const slug = nameOrCount
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'studio-preset'}.klipcut-preset.json`;
}

export function parseImportedPresets(
  rawInput: unknown,
  fallbackName = 'Imported Preset'
): ImportedPresetsResult {
  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { presets: [], error: 'The uploaded preset file is empty.' };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {
        presets: [],
        error: 'Could not read this file. Please upload a valid .klipcut-preset.json or .json preset file.',
      };
    }
  }

  const candidateItems: Array<{ raw: unknown; nameHint?: string }> = [];
  if (Array.isArray(parsed)) {
    for (const item of parsed) candidateItems.push({ raw: item });
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.presets)) {
      for (const item of obj.presets) candidateItems.push({ raw: item });
    } else if (obj.preset && typeof obj.preset === 'object') {
      candidateItems.push({ raw: obj.preset });
    } else {
      candidateItems.push({ raw: obj });
    }
  } else {
    return {
      presets: [],
      error: 'Unsupported preset file structure.',
    };
  }

  const cleanedFallback = fallbackName.replace(/\.(klipcut-preset\.)?json$/i, '').trim().slice(0, 60) || 'Imported Preset';
  const validPresets: SavedClipPreset[] = [];
  const seenIds = new Set<string>();

  candidateItems.slice(0, 50).forEach((entry, idx) => {
    if (!entry.raw || typeof entry.raw !== 'object' || Array.isArray(entry.raw)) return;
    const item = entry.raw as Record<string, unknown>;

    // Either a SavedClipPreset wrapper { name, settings } or raw ClipPresetSettings object
    const rawSettings =
      item.settings && typeof item.settings === 'object' && !Array.isArray(item.settings)
        ? item.settings
        : item;
    const settings = sanitizeImportedPresetSettings(rawSettings);
    if (!settings) return;

    const rawName =
      typeof item.name === 'string' && item.name.trim()
        ? item.name.trim().slice(0, 60)
        : validPresets.length === 0
        ? cleanedFallback
        : `${cleanedFallback} #${idx + 1}`;

    let id = makeImportedPresetId(item.id, idx);
    if (seenIds.has(id)) {
      id = `${id}_${idx}`;
    }
    seenIds.add(id);

    const createdAt =
      typeof item.createdAt === 'string' && !Number.isNaN(Date.parse(item.createdAt))
        ? item.createdAt
        : new Date().toISOString();

    validPresets.push({
      id,
      name: rawName,
      createdAt,
      settings,
    });
  });

  if (validPresets.length === 0) {
    return {
      presets: [],
      error: "This file doesn't look like a Hope Clips Studio preset. Export a preset from Hope Clips first.",
    };
  }

  return { presets: validPresets };
}

export function mergeImportedPresets<T extends { id: string }>(
  existing: T[],
  imported: T[]
): T[] {
  const byId = new Map<string, T>();
  const ordered: T[] = [];
  for (const item of imported) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
      ordered.push(item);
    }
  }
  for (const item of existing) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
      ordered.push(item);
    }
  }
  return ordered.slice(0, 50);
}

export function downloadPresetJsonFile(payload: unknown, filename: string): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}

export interface ImportedBrandingPresetItem {
  id: string;
  name: string;
  createdAt: string;
  watermark: {
    enabled: boolean;
    podcastName: string;
    watermarkText: string;
    socialHandle: string;
    logoDataUrl?: string;
    color: string;
    size: number;
    opacity: number;
    position:
      | 'above-subtitles'
      | 'below-subtitles'
      | 'bottom-center'
      | 'top-left'
      | 'top-right'
      | 'bottom-left'
      | 'bottom-right';
  };
}

export function buildBrandingPresetExportBundle(presets: ImportedBrandingPresetItem[]) {
  return {
    format: KLIPCUT_BRANDING_PRESET_FILE_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    brandingPresets: presets,
  };
}

export function parseImportedBrandingPresets(
  rawInput: unknown,
  fallbackName = 'Imported Branding'
): { presets: ImportedBrandingPresetItem[]; error?: string } {
  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput.trim());
    } catch {
      return { presets: [], error: 'Invalid JSON branding preset file.' };
    }
  }
  const items: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object'
    ? Array.isArray((parsed as Record<string, unknown>).brandingPresets)
      ? ((parsed as Record<string, unknown>).brandingPresets as unknown[])
      : [(parsed as Record<string, unknown>).preset || parsed]
    : [];

  const valid: ImportedBrandingPresetItem[] = [];
  items.slice(0, 30).forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const obj = raw as Record<string, unknown>;
    const wm = obj.watermark && typeof obj.watermark === 'object' ? (obj.watermark as Record<string, unknown>) : null;
    if (!wm) return;
    const logoDataUrl = isSafeImageDataUrl(wm.logoDataUrl) ? wm.logoDataUrl : undefined;
    valid.push({
      id: makeImportedPresetId(obj.id, idx),
      name:
        typeof obj.name === 'string' && obj.name.trim()
          ? obj.name.trim().slice(0, 60)
          : `${fallbackName} #${idx + 1}`,
      createdAt:
        typeof obj.createdAt === 'string' && !Number.isNaN(Date.parse(obj.createdAt))
          ? obj.createdAt
          : new Date().toISOString(),
      watermark: {
        enabled: wm.enabled !== false,
        podcastName: typeof wm.podcastName === 'string' ? wm.podcastName.slice(0, 80) : '',
        watermarkText: typeof wm.watermarkText === 'string' ? wm.watermarkText.slice(0, 80) : '',
        socialHandle: typeof wm.socialHandle === 'string' ? wm.socialHandle.slice(0, 80) : '',
        logoDataUrl,
        color: typeof wm.color === 'string' ? wm.color : '#FFFFFF',
        size: clampFinite(wm.size, 0.6, 1.8, 1),
        opacity: clampFinite(wm.opacity, 0.1, 1, 0.8),
        position:
          wm.position === 'above-subtitles' ||
          wm.position === 'below-subtitles' ||
          wm.position === 'bottom-center' ||
          wm.position === 'top-left' ||
          wm.position === 'top-right' ||
          wm.position === 'bottom-left' ||
          wm.position === 'bottom-right'
            ? wm.position
            : 'bottom-center',
      },
    });
  });

  if (valid.length === 0) {
    return { presets: [], error: 'No valid Podcast branding preset found in this file.' };
  }
  return { presets: valid };
}


