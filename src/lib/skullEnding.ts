import type {
  CropMode,
  CustomSkullAsset,
  SkullAnimationPreset,
  SkullConfig,
  SkullPosition,
  SkullVariant,
} from '../types.ts';

export interface ResolvedSkullConfig {
  variant: SkullVariant;
  position: SkullPosition;
  xPct: number;
  yPct: number;
  scale: number;
  rotation: number;
  opacity: number;
  glow: number;
  glowColor: string;
  shadow: number;
  animationPreset: SkullAnimationPreset;
  animationDurationSec: number;
  freezeDurationSec: number;
  dropBoost: boolean;
  autoEmoji: boolean;
  builtInAssetId?: string;
  customImageId?: string;
  customImageName?: string;
  customImageDataUrl?: string;
}

export interface SkullAnimationPresetMeta {
  id: SkullAnimationPreset;
  label: string;
  shortDesc: string;
}

export const SKULL_ANIMATION_PRESETS: SkullAnimationPresetMeta[] = [
  {
    id: 'zoom-impact',
    label: 'Zoom Impact',
    shortDesc: 'Punchy slam + bounce',
  },
  {
    id: 'cinematic-drop',
    label: 'Cinematic Drop',
    shortDesc: 'Heavy drop + settle',
  },
  {
    id: 'glitch-reveal',
    label: 'Glitch Reveal',
    shortDesc: 'RGB split + snap',
  },
  {
    id: 'smooth-fade',
    label: 'Smooth Fade',
    shortDesc: 'Silky rise + fade',
  },
];

export interface SkullRenderMetrics {
  minDim: number;
  boxSizePx: number;
  centerX: number;
  centerY: number;
  glowColorHex: string;
  glowInnerPx: number;
  glowInnerAlpha: number;
  glowOuterPx: number;
  glowOuterAlpha: number;
  shadowBlurPx: number;
  shadowOffYPx: number;
  shadowAlpha: number;
}

export interface SkullAnimationFrameState {
  opacity: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
  blurPx: number;
  echoOpacity: number;
  echoScale: number;
  glitchShiftPx: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function getPresetDefaultYPct(
  position: SkullPosition | undefined,
  cropMode?: CropMode,
  splitRatio = 0.42
): number {
  if (position === 'split-line') {
    return cropMode === 'split' ? clamp(splitRatio * 100, 18, 82) : 44;
  }
  if (position === 'top') return 24;
  if (position === 'bottom') return 76;
  return 50;
}

export function resolveSkullConfig(
  cfg?: SkullConfig | null,
  cropMode?: CropMode,
  splitRatio = 0.42
): ResolvedSkullConfig {
  const variant: SkullVariant =
    cfg?.variant === 'gta-police' ||
    cfg?.variant === 'crimson-rage' ||
    cfg?.variant === 'manga-contrast'
      ? cfg.variant
      : 'classic-phonk';

  const position: SkullPosition =
    cfg?.position === 'split-line' ||
    cfg?.position === 'top' ||
    cfg?.position === 'bottom' ||
    cfg?.position === 'center' ||
    cfg?.position === 'custom'
      ? cfg.position
      : cropMode === 'split'
      ? 'split-line'
      : 'center';

  const xPct =
    typeof cfg?.xPct === 'number' && Number.isFinite(cfg.xPct)
      ? clamp(cfg.xPct, 10, 90)
      : 50;

  const yPct =
    typeof cfg?.yPct === 'number' && Number.isFinite(cfg.yPct)
      ? clamp(cfg.yPct, 10, 90)
      : getPresetDefaultYPct(position, cropMode, splitRatio);

  const scale =
    typeof cfg?.scale === 'number' && Number.isFinite(cfg.scale)
      ? clamp(cfg.scale, 0.3, 2.2)
      : 1.0;

  const rotation =
    typeof cfg?.rotation === 'number' && Number.isFinite(cfg.rotation)
      ? clamp(cfg.rotation, -180, 180)
      : 0;

  const opacity =
    typeof cfg?.opacity === 'number' && Number.isFinite(cfg.opacity)
      ? clamp(cfg.opacity, 0.1, 1.0)
      : 1.0;

  const glow =
    typeof cfg?.glow === 'number' && Number.isFinite(cfg.glow)
      ? clamp(cfg.glow, 0, 100)
      : 45;

  const rawGlowColor = typeof cfg?.glowColor === 'string' ? cfg.glowColor.trim() : 'auto';
  const glowColor = /^#[0-9a-fA-F]{6}$/.test(rawGlowColor)
    ? rawGlowColor.toUpperCase()
    : 'auto';

  const shadow =
    typeof cfg?.shadow === 'number' && Number.isFinite(cfg.shadow)
      ? clamp(cfg.shadow, 0, 100)
      : 60;

  const animationPreset: SkullAnimationPreset =
    cfg?.animationPreset === 'cinematic-drop' ||
    cfg?.animationPreset === 'glitch-reveal' ||
    cfg?.animationPreset === 'smooth-fade'
      ? cfg.animationPreset
      : 'zoom-impact';

  const animationDurationSec =
    typeof cfg?.animationDurationSec === 'number' && Number.isFinite(cfg.animationDurationSec)
      ? clamp(cfg.animationDurationSec, 0.25, 1.8)
      : 0.55;

  const freezeDurationSec =
    typeof cfg?.freezeDurationSec === 'number' && Number.isFinite(cfg.freezeDurationSec)
      ? clamp(cfg.freezeDurationSec, 0.9, 4.0)
      : 2.6;

  const customImageDataUrl =
    typeof cfg?.customImageDataUrl === 'string' &&
    /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(cfg.customImageDataUrl)
      ? cfg.customImageDataUrl
      : undefined;

  return {
    variant,
    position,
    xPct,
    yPct,
    scale,
    rotation,
    opacity,
    glow,
    glowColor,
    shadow,
    animationPreset,
    animationDurationSec,
    freezeDurationSec,
    dropBoost: cfg?.dropBoost !== false,
    autoEmoji: cfg?.autoEmoji !== false,
    builtInAssetId: typeof cfg?.builtInAssetId === 'string' ? cfg.builtInAssetId : undefined,
    customImageId: typeof cfg?.customImageId === 'string' ? cfg.customImageId : undefined,
    customImageName: typeof cfg?.customImageName === 'string' ? cfg.customImageName : undefined,
    customImageDataUrl,
  };
}

export function resolveSkullGlowColorHex(
  cfg: Pick<ResolvedSkullConfig, 'glowColor' | 'variant'>
): string {
  if (/^#[0-9a-fA-F]{6}$/.test(cfg.glowColor)) {
    return cfg.glowColor.toUpperCase();
  }
  if (cfg.variant === 'crimson-rage') return '#EF4444';
  if (cfg.variant === 'gta-police') return '#3B82F6';
  return '#FFFFFF';
}

export function hexToRgbTuple(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { r: 255, g: 255, b: 255 };
  }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function computeSkullMetrics(
  width: number,
  height: number,
  cfg: ResolvedSkullConfig
): SkullRenderMetrics {
  const safeW = Math.max(120, width);
  const safeH = Math.max(120, height);
  const minDim = Math.min(safeW, safeH);
  const scaleRef = minDim / 1080;

  const boxSizePx = clamp(
    Math.round(minDim * 0.26 * cfg.scale),
    24,
    Math.round(minDim * 0.92)
  );
  const centerX = safeW * (cfg.xPct / 100);
  const centerY = safeH * (cfg.yPct / 100);

  const glowRatio = clamp(cfg.glow / 100, 0, 1);
  const shadowRatio = clamp(cfg.shadow / 100, 0, 1);

  return {
    minDim,
    boxSizePx,
    centerX,
    centerY,
    glowColorHex: resolveSkullGlowColorHex(cfg),
    glowInnerPx: glowRatio * 18 * scaleRef,
    glowInnerAlpha: clamp(glowRatio * 0.82, 0, 0.85),
    glowOuterPx: glowRatio * 44 * scaleRef,
    glowOuterAlpha: clamp(glowRatio * 0.5, 0, 0.55),
    shadowBlurPx: shadowRatio * 26 * scaleRef,
    shadowOffYPx: shadowRatio * 14 * scaleRef,
    shadowAlpha: clamp(shadowRatio * 0.88, 0, 0.88),
  };
}

export function evaluateSkullAnimationFrame(
  elapsedSec: number,
  totalEndingDurSec: number,
  cfg: ResolvedSkullConfig,
  width: number,
  height: number
): SkullAnimationFrameState {
  const t = Math.max(0, elapsedSec);
  const dur = clamp(cfg.animationDurationSec, 0.25, 1.8);
  const u = clamp(t / dur, 0, 1);
  const minDim = Math.max(120, Math.min(width, height));
  const scaleRef = minDim / 1080;

  let fadeOutMult = 1;
  if (totalEndingDurSec > 0.9) {
    const fadeStart = Math.max(0.4, totalEndingDurSec - 0.85);
    if (t > fadeStart) {
      const fadeProgress = clamp((t - fadeStart) / 1.18, 0, 1);
      fadeOutMult = Math.max(0.15, 1 - fadeProgress * 0.85);
    }
  }

  let rawOpacity = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let rotationDeg = cfg.rotation;
  let blurPx = 0;
  let echoOpacity = 0;
  let echoScale = 1;
  let glitchShiftPx = 0;

  if (cfg.animationPreset === 'zoom-impact') {
    if (u < 0.6) {
      const p = u / 0.6;
      const easeOut = 1 - (1 - p) * (1 - p);
      scale = 1.85 - 0.91 * easeOut;
    } else {
      const p = (u - 0.6) / 0.4;
      scale = 0.94 + 0.06 * p;
    }
    rotationDeg = cfg.rotation - 10 * (1 - u) * (1 - u);
    rawOpacity = clamp(u / 0.22, 0, 1);
    blurPx = 5.5 * (1 - clamp(u / 0.38, 0, 1)) * scaleRef;
    if (u < 0.65) {
      const ep = u / 0.65;
      echoScale = 1.38 + 0.14 * ep;
      echoOpacity = 0.24 * (1 - ep) * cfg.opacity * fadeOutMult;
    }
  } else if (cfg.animationPreset === 'cinematic-drop') {
    const dropPhase = clamp(u / 0.72, 0, 1);
    const easeDrop = 1 - Math.pow(1 - dropPhase, 3);
    const bounceOffset =
      u > 0.72
        ? -Math.sin(((u - 0.72) / 0.28) * Math.PI) * 0.018 * height
        : 0;
    offsetY = -(1 - easeDrop) * (height * 0.22) + bounceOffset;
    scale = 1.24 - 0.24 * easeDrop;
    rotationDeg = cfg.rotation + 6 * (1 - easeDrop);
    rawOpacity = clamp(u / 0.28, 0, 1);
    blurPx = 4 * (1 - dropPhase) * scaleRef;
  } else if (cfg.animationPreset === 'glitch-reveal') {
    if (u < 0.45) {
      const p = u / 0.45;
      scale = 0.86 + 0.2 * p;
    } else {
      const p = (u - 0.45) / 0.55;
      scale = 1.06 - 0.06 * p;
    }
    const baseOp = clamp(u / 0.15, 0, 1);
    const flicker = u > 0.16 && u < 0.27 ? 0.58 : 1;
    rawOpacity = baseOp * flicker;
    const decay = 1 - clamp(u / 0.85, 0, 1);
    glitchShiftPx = Math.sin(t * 62) * decay * 18 * scaleRef;
    offsetX = u < 0.75 ? Math.sin(t * 78) * (1 - u / 0.75) * 10 * scaleRef : 0;
  } else {
    // smooth-fade
    const ease = 1 - Math.pow(1 - u, 3);
    rawOpacity = ease;
    scale = 0.88 + 0.12 * ease;
    offsetY = (1 - ease) * (height * 0.028);
    blurPx = 3 * (1 - ease) * scaleRef;
  }

  return {
    opacity: clamp(rawOpacity * cfg.opacity * fadeOutMult, 0, 1),
    scale,
    offsetX,
    offsetY,
    rotationDeg,
    blurPx,
    echoOpacity,
    echoScale,
    glitchShiftPx,
  };
}

export interface SkullEndingTiming {
  active: boolean;
  clipDur: number;
  totalDur: number;
  startSec: number;
  flashPeakSec: number;
  flashEndSec: number;
  blurPeakSec: number;
  blurEndSec: number;
  revealStartSec: number;
  revealFadeEndSec: number;
  revealEndSec: number;
  fadeStartSec: number;
  endSec: number;
}

export interface ReferenceSkullFrameState {
  active: boolean;
  flashAlpha: number;
  verticalBlurStrength: number;
  cssBlurPx: number;
  verticalStretch: number;
  skullVisible: boolean;
  skullOpacity: number;
  skullScale: number;
  skullBlurPx: number;
  masterBlackoutAlpha: number;
}

/**
 * Computes exact proportional timing for the 5-stage reference ending sequence
 * (42.10–44.02s = 1.92s in the 44.02s reference video) relative to any clip duration.
 */
export function getSkullEndingTiming(
  clipDur: number,
  customDurationSec?: number
): SkullEndingTiming {
  const safeDur = Math.max(0, Number(clipDur) || 0);
  if (safeDur < 0.8) {
    return {
      active: false,
      clipDur: safeDur,
      totalDur: 0,
      startSec: safeDur,
      flashPeakSec: safeDur,
      flashEndSec: safeDur,
      blurPeakSec: safeDur,
      blurEndSec: safeDur,
      revealStartSec: safeDur,
      revealFadeEndSec: safeDur,
      revealEndSec: safeDur,
      fadeStartSec: safeDur,
      endSec: safeDur,
    };
  }

  const baseTarget =
    typeof customDurationSec === 'number' && Number.isFinite(customDurationSec) && customDurationSec > 0.2
      ? clamp(customDurationSec, 0.9, 4.0)
      : 2.6;

  const targetDur =
    safeDur >= 4.5
      ? Math.min(safeDur - 0.5, baseTarget)
      : Math.min(baseTarget, Math.max(0.75, safeDur * 0.46));

  const startSec = Math.max(0.15, safeDur - targetDur);
  const totalDur = Math.max(0.5, safeDur - startSec);
  const ratio = (refOffsetSec: number) => startSec + totalDur * (refOffsetSec / 1.92);

  return {
    active: true,
    clipDur: safeDur,
    totalDur,
    startSec,
    flashPeakSec: ratio(0.03),
    flashEndSec: ratio(0.20),
    blurPeakSec: ratio(0.09),
    blurEndSec: ratio(0.40),
    revealStartSec: ratio(0.18),
    revealFadeEndSec: ratio(0.30),
    revealEndSec: ratio(0.40),
    fadeStartSec: ratio(1.20),
    endSec: safeDur,
  };
}

/**
 * Evaluates a single frame of the reference ending animation for ClipPlayer.tsx
 * in exact synchronization with the server.ts FFmpeg filtergraph.
 */
export function evaluateReferenceSkullEnding(
  relTimeSec: number,
  timing: SkullEndingTiming,
  cfg: ResolvedSkullConfig,
  width: number,
  height: number
): ReferenceSkullFrameState {
  if (!timing.active || relTimeSec < timing.startSec) {
    return {
      active: false,
      flashAlpha: 0,
      verticalBlurStrength: 0,
      cssBlurPx: 0,
      verticalStretch: 1,
      skullVisible: false,
      skullOpacity: 0,
      skullScale: 1,
      skullBlurPx: 0,
      masterBlackoutAlpha: 0,
    };
  }

  const minDim = Math.max(120, Math.min(width, height));
  const scaleRef = minDim / 1080;

  // Stage 2a: Powerful bright white flash (42.10 -> 42.30s)
  let flashAlpha = 0;
  if (relTimeSec <= timing.flashPeakSec) {
    const upSpan = Math.max(0.012, timing.flashPeakSec - timing.startSec);
    flashAlpha = clamp((relTimeSec - timing.startSec) / upSpan, 0, 1);
  } else if (relTimeSec <= timing.flashEndSec) {
    const downSpan = Math.max(0.04, timing.flashEndSec - timing.flashPeakSec);
    const p = clamp((relTimeSec - timing.flashPeakSec) / downSpan, 0, 1);
    flashAlpha = Math.pow(1 - p, 1.65);
  }

  // Stage 2b: Fast vertical motion blur (peaks right after flash, resolves by 42.50s)
  let verticalBlurStrength = 0;
  if (relTimeSec >= timing.startSec && relTimeSec <= timing.blurEndSec) {
    if (relTimeSec <= timing.blurPeakSec) {
      const upSpan = Math.max(0.02, timing.blurPeakSec - timing.startSec);
      verticalBlurStrength = clamp((relTimeSec - timing.startSec) / upSpan, 0, 1);
    } else {
      const downSpan = Math.max(0.06, timing.blurEndSec - timing.blurPeakSec);
      const p = clamp((relTimeSec - timing.blurPeakSec) / downSpan, 0, 1);
      verticalBlurStrength = Math.pow(1 - p, 1.55);
    }
  }
  const cssBlurPx = verticalBlurStrength * 16 * Math.max(0.55, scaleRef);
  const verticalStretch = 1 + verticalBlurStrength * 0.16;

  // Stage 3 & 4: Skull reveal (42.30 -> 42.50s) + clean steady hold (42.50 -> 43.30s)
  const skullVisible = relTimeSec >= timing.revealStartSec;
  let skullOpacity = 0;
  let skullScale = 1;
  let skullBlurPx = 0;
  if (skullVisible) {
    const fadeInSpan = Math.max(0.04, timing.revealFadeEndSec - timing.revealStartSec);
    const revSpan = Math.max(0.06, timing.revealEndSec - timing.revealStartSec);
    const fadeInProg = clamp((relTimeSec - timing.revealStartSec) / fadeInSpan, 0, 1);
    const revProg = clamp((relTimeSec - timing.revealStartSec) / revSpan, 0, 1);
    const easeOut = 1 - Math.pow(1 - revProg, 3);
    skullOpacity = cfg.opacity * fadeInProg;
    skullScale = 2.35 - 1.35 * easeOut;
    skullBlurPx = 8.5 * Math.max(0.5, scaleRef) * (1 - easeOut);
  }

  // Stage 5: Final fade of the complete composition to black (43.30 -> 44.02s)
  let masterBlackoutAlpha = 0;
  if (relTimeSec >= timing.fadeStartSec) {
    const fadeSpan = Math.max(0.08, timing.endSec - timing.fadeStartSec);
    masterBlackoutAlpha = clamp((relTimeSec - timing.fadeStartSec) / fadeSpan, 0, 1);
  }

  return {
    active: true,
    flashAlpha: clamp(flashAlpha, 0, 1),
    verticalBlurStrength: clamp(verticalBlurStrength, 0, 1),
    cssBlurPx,
    verticalStretch,
    skullVisible,
    skullOpacity: clamp(skullOpacity, 0, 1),
    skullScale,
    skullBlurPx,
    masterBlackoutAlpha: clamp(masterBlackoutAlpha, 0, 1),
  };
}

// ---------- Cross-Project Saved Custom Skull Library (localStorage + Cloud sync) ----------

const LOCAL_SKULL_LIBRARY_KEY = 'klipcut_custom_skulls_v1';
const LOCAL_ACTIVE_SKULL_KEY = 'klipcut_active_custom_skull_v1';

function skullStorageKey(base: string, userId?: string | null): string {
  return userId ? `${base}_${userId}` : `${base}_guest`;
}

export function loadLocalSkullLibrary(userId?: string | null): CustomSkullAsset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw =
      localStorage.getItem(skullStorageKey(LOCAL_SKULL_LIBRARY_KEY, userId)) ||
      (userId ? localStorage.getItem(skullStorageKey(LOCAL_SKULL_LIBRARY_KEY, null)) : null);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CustomSkullAsset =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.dataUrl === 'string' &&
          /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(item.dataUrl)
      )
      .slice(0, 16);
  } catch {
    return [];
  }
}

export function saveLocalSkullLibrary(
  list: CustomSkullAsset[],
  userId?: string | null
): void {
  if (typeof window === 'undefined') return;
  const trimmed = list.slice(0, 16);
  try {
    localStorage.setItem(
      skullStorageKey(LOCAL_SKULL_LIBRARY_KEY, userId),
      JSON.stringify(trimmed)
    );
  } catch {
    // Handle storage quota gracefully by keeping newest items
    try {
      localStorage.setItem(
        skullStorageKey(LOCAL_SKULL_LIBRARY_KEY, userId),
        JSON.stringify(trimmed.slice(0, 4))
      );
    } catch {
      // Ignore quota exhaustion
    }
  }
}

export function mergeSkullLibraries(
  primary: CustomSkullAsset[],
  secondary: CustomSkullAsset[]
): CustomSkullAsset[] {
  const seen = new Set<string>();
  const merged: CustomSkullAsset[] = [];
  for (const item of [...primary, ...secondary]) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
    if (merged.length >= 16) break;
  }
  return merged;
}

export function loadActiveSkullId(userId?: string | null): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(skullStorageKey(LOCAL_ACTIVE_SKULL_KEY, userId)) || '';
  } catch {
    return '';
  }
}

export function saveActiveSkullId(id: string, userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (id) {
      localStorage.setItem(skullStorageKey(LOCAL_ACTIVE_SKULL_KEY, userId), id);
    } else {
      localStorage.removeItem(skullStorageKey(LOCAL_ACTIVE_SKULL_KEY, userId));
    }
  } catch {
    // Ignore storage errors
  }
}

export function normalizeCustomSkullFile(file: File): Promise<CustomSkullAsset> {
  return new Promise((resolve, reject) => {
    const validTypes = new Set(['image/png', 'image/webp', 'image/jpeg', 'image/jpg']);
    if (!validTypes.has(file.type.toLowerCase())) {
      reject(new Error('Please upload a PNG, WebP, or JPG image.'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Image is too large (max 10 MB).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read uploaded image file.'));
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        reject(new Error('Image file was empty.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const natW = img.naturalWidth || 512;
        const natH = img.naturalHeight || 512;
        const maxDim = 960;
        const ratio = Math.min(1, maxDim / Math.max(natW, natH));
        const outW = Math.max(24, Math.round(natW * ratio));
        const outH = Math.max(24, Math.round(natH * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable in browser.'));
          return;
        }
        ctx.clearRect(0, 0, outW, outH);
        ctx.drawImage(img, 0, 0, outW, outH);

        // Preserve full alpha transparency as PNG; if oversized fallback to WebP
        let finalUrl = canvas.toDataURL('image/png');
        if (finalUrl.length > 2_600_000) {
          const webpUrl = canvas.toDataURL('image/webp', 0.9);
          if (webpUrl.startsWith('data:image/webp') && webpUrl.length < finalUrl.length) {
            finalUrl = webpUrl;
          }
        }

        const cleanName = (file.name || 'custom-skull').replace(/\.[^.]+$/, '').slice(0, 48);
        resolve({
          id: `sk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
          name: cleanName || 'Custom Skull',
          dataUrl: finalUrl,
          width: outW,
          height: outH,
          createdAt: new Date().toISOString(),
        });
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}
