import type {
  GamingHookBannerAlign,
  GamingHookBannerAnimation,
  GamingHookBannerConfig,
  GamingHookBannerFont,
  GamingHookBannerWeight,
} from '../types.ts';

export interface ResolvedGamingHookBannerConfig {
  enabled: boolean;
  text: string;
  fontFamily: GamingHookBannerFont;
  fontWeight: GamingHookBannerWeight;
  fontSize: number;
  letterSpacing: number;
  lineSpacing: number;
  textAlign: GamingHookBannerAlign;
  textColor: string;
  backgroundColor: string;
  heightPct: number;
  widthPct: number;
  xPct: number;
  yPct: number;
  startTime: number;
  duration: number; // 0 means full remaining clip
  uppercase: boolean;
  animation: GamingHookBannerAnimation;
  animationDuration: number;
}

export const DEFAULT_GAMING_HOOK_BANNER: ResolvedGamingHookBannerConfig = {
  enabled: false,
  text: "POV: WHEN YOU CAN'T CONTROL\nYOUR RAGE",
  fontFamily: 'Barlow Condensed',
  fontWeight: 'extrabold',
  fontSize: 32,
  letterSpacing: 0.08,
  lineSpacing: 1.12,
  textAlign: 'center',
  textColor: '#000000',
  backgroundColor: '#FFFFFF',
  heightPct: 11.5,
  widthPct: 100,
  xPct: 0,
  yPct: 0,
  startTime: 0,
  duration: 0,
  uppercase: true,
  animation: 'slide-down',
  animationDuration: 0.38,
};

const clampVal = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));

const normalizeHex = (raw: string | undefined, fallback: string): string => {
  const s = String(raw || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toUpperCase();
  }
  return fallback;
};

const VALID_FONTS: GamingHookBannerFont[] = [
  'Barlow Condensed',
  'Bebas Neue',
  'Poppins',
  'Noto Sans',
  'Liberation Sans',
];

const VALID_ANIMATIONS: GamingHookBannerAnimation[] = [
  'slide-down',
  'pop-slam',
  'wipe-reveal',
  'fade-rise',
  'kinetic-pulse',
  'none',
];

export function resolveGamingHookBannerConfig(
  cfg?: GamingHookBannerConfig | null
): ResolvedGamingHookBannerConfig {
  const c = cfg || {};
  const fontFamily = VALID_FONTS.includes(c.fontFamily as GamingHookBannerFont)
    ? (c.fontFamily as GamingHookBannerFont)
    : DEFAULT_GAMING_HOOK_BANNER.fontFamily;
  const fontWeight: GamingHookBannerWeight =
    c.fontWeight === 'semibold' || c.fontWeight === 'bold' || c.fontWeight === 'extrabold'
      ? c.fontWeight
      : DEFAULT_GAMING_HOOK_BANNER.fontWeight;
  const textAlign: GamingHookBannerAlign =
    c.textAlign === 'left' || c.textAlign === 'right' || c.textAlign === 'center'
      ? c.textAlign
      : DEFAULT_GAMING_HOOK_BANNER.textAlign;
  const animation = VALID_ANIMATIONS.includes(c.animation as GamingHookBannerAnimation)
    ? (c.animation as GamingHookBannerAnimation)
    : DEFAULT_GAMING_HOOK_BANNER.animation;

  return {
    enabled: Boolean(c.enabled),
    text:
      typeof c.text === 'string'
        ? c.text.slice(0, 160)
        : DEFAULT_GAMING_HOOK_BANNER.text,
    fontFamily,
    fontWeight,
    fontSize: clampVal(
      Number(c.fontSize ?? DEFAULT_GAMING_HOOK_BANNER.fontSize),
      18,
      64
    ),
    letterSpacing: clampVal(
      Number(c.letterSpacing ?? DEFAULT_GAMING_HOOK_BANNER.letterSpacing),
      -0.02,
      0.25
    ),
    lineSpacing: clampVal(
      Number(c.lineSpacing ?? DEFAULT_GAMING_HOOK_BANNER.lineSpacing),
      0.9,
      1.6
    ),
    textAlign,
    textColor: normalizeHex(c.textColor, DEFAULT_GAMING_HOOK_BANNER.textColor),
    backgroundColor: normalizeHex(
      c.backgroundColor,
      DEFAULT_GAMING_HOOK_BANNER.backgroundColor
    ),
    heightPct: clampVal(
      Number(c.heightPct ?? DEFAULT_GAMING_HOOK_BANNER.heightPct),
      1,
      1000
    ),
    widthPct: clampVal(
      Number(c.widthPct ?? DEFAULT_GAMING_HOOK_BANNER.widthPct),
      1,
      1000
    ),
    xPct: clampVal(Number(c.xPct ?? DEFAULT_GAMING_HOOK_BANNER.xPct), -100, 100),
    yPct: clampVal(Number(c.yPct ?? DEFAULT_GAMING_HOOK_BANNER.yPct), -50, 150),
    startTime: Math.max(0, Number(c.startTime ?? DEFAULT_GAMING_HOOK_BANNER.startTime) || 0),
    duration: Math.max(0, Number(c.duration ?? DEFAULT_GAMING_HOOK_BANNER.duration) || 0),
    uppercase:
      typeof c.uppercase === 'boolean'
        ? c.uppercase
        : DEFAULT_GAMING_HOOK_BANNER.uppercase,
    animation,
    animationDuration: clampVal(
      Number(c.animationDuration ?? DEFAULT_GAMING_HOOK_BANNER.animationDuration) ||
        DEFAULT_GAMING_HOOK_BANNER.animationDuration,
      0.15,
      1.2
    ),
  };
}

export function getGamingHookBannerWindow(
  cfg: ResolvedGamingHookBannerConfig,
  clipDurationSec: number
): { start: number; end: number } {
  const safeClipDur = Math.max(0.2, clipDurationSec);
  const start = clampVal(cfg.startTime, 0, Math.max(0, safeClipDur - 0.1));
  const end =
    cfg.duration > 0
      ? clampVal(start + cfg.duration, start + 0.1, safeClipDur)
      : safeClipDur;
  return { start, end };
}

export interface GamingHookBannerFrameState {
  visible: boolean;
  bannerOpacity: number;
  bannerOffsetY: number;
  bannerScaleX: number;
  bannerScaleY: number;
  wipeFraction: number;
  textOpacity: number;
  textOffsetY: number;
  textScale: number;
  textBlurPx: number;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - clampVal(t, 0, 1), 3);

const easeOutBack = (t: number) => {
  const x = clampVal(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

export function evaluateGamingHookBannerFrame(params: {
  cfg: ResolvedGamingHookBannerConfig;
  relTime: number;
  clipDurationSec: number;
  bannerH: number;
}): GamingHookBannerFrameState {
  const { cfg, relTime, clipDurationSec, bannerH } = params;
  const { start, end } = getGamingHookBannerWindow(cfg, clipDurationSec);

  if (!cfg.enabled || !cfg.text.trim() || relTime < start || relTime > end) {
    return {
      visible: false,
      bannerOpacity: 0,
      bannerOffsetY: 0,
      bannerScaleX: 1,
      bannerScaleY: 1,
      wipeFraction: 1,
      textOpacity: 0,
      textOffsetY: 0,
      textScale: 1,
      textBlurPx: 0,
    };
  }

  if (cfg.animation === 'none') {
    return {
      visible: true,
      bannerOpacity: 1,
      bannerOffsetY: 0,
      bannerScaleX: 1,
      bannerScaleY: 1,
      wipeFraction: 1,
      textOpacity: 1,
      textOffsetY: 0,
      textScale: 1,
      textBlurPx: 0,
    };
  }

  const winDur = Math.max(0.1, end - start);
  const tIn = Math.max(0, relTime - start);
  const tOut = Math.max(0, end - relTime);
  const inDur = Math.min(cfg.animationDuration, winDur * 0.45);
  const p = inDur > 0.01 ? clampVal(tIn / inDur, 0, 1) : 1;

  const hasCustomEnd = end < Math.max(0.2, clipDurationSec) - 0.05;
  const outFadeDur = hasCustomEnd ? Math.min(0.16, winDur * 0.22) : 0;
  const exitAlpha = outFadeDur > 0.01 ? clampVal(tOut / outFadeDur, 0, 1) : 1;

  let bannerOpacity = 1;
  let bannerOffsetY = 0;
  let bannerScaleX = 1;
  let bannerScaleY = 1;
  let wipeFraction = 1;
  let textOpacity = 1;
  let textOffsetY = 0;
  let textScale = 1;
  let textBlurPx = 0;

  if (cfg.animation === 'slide-down' || cfg.animation === 'kinetic-pulse') {
    const e = easeOutCubic(p);
    bannerOffsetY = (1 - e) * -Math.max(24, bannerH * 1.05);
    bannerOpacity = clampVal(p / 0.35, 0, 1);

    const tp = clampVal((p - 0.14) / 0.86, 0, 1);
    const te = easeOutCubic(tp);
    textOffsetY = (1 - te) * -Math.max(8, bannerH * 0.22);
    textOpacity = clampVal(tp / 0.45, 0, 1);

    if (cfg.animation === 'kinetic-pulse' && tIn > inDur + 0.15) {
      const cycleSec = 2.4;
      const pulseDur = 0.42;
      const sinceEnter = tIn - (inDur + 0.15);
      const phase = sinceEnter % cycleSec;
      if (phase < pulseDur) {
        const pulseWave = Math.sin((phase / pulseDur) * Math.PI);
        textScale = 1 + 0.05 * pulseWave;
      }
    }
  } else if (cfg.animation === 'pop-slam') {
    const bp = clampVal(p / 0.72, 0, 1);
    const be = easeOutBack(bp);
    bannerScaleX = 0.9 + 0.1 * be;
    bannerScaleY = 0.82 + 0.18 * be;
    bannerOpacity = clampVal(p / 0.3, 0, 1);

    const tp = clampVal((p - 0.08) / 0.92, 0, 1);
    const te = easeOutBack(tp);
    textScale = 1.24 - 0.24 * te;
    textBlurPx = (1 - clampVal(tp / 0.65, 0, 1)) * 4.5;
    textOpacity = clampVal(tp / 0.35, 0, 1);
  } else if (cfg.animation === 'wipe-reveal') {
    const e = easeOutCubic(p);
    wipeFraction = clampVal(e, 0.02, 1);
    bannerOpacity = clampVal(p / 0.25, 0, 1);

    const tp = clampVal((p - 0.18) / 0.82, 0, 1);
    const te = easeOutCubic(tp);
    textOffsetY = (1 - te) * 6;
    textOpacity = clampVal(tp / 0.55, 0, 1);
  } else if (cfg.animation === 'fade-rise') {
    bannerOpacity = easeOutCubic(clampVal(p / 0.75, 0, 1));
    const tp = clampVal((p - 0.1) / 0.9, 0, 1);
    const te = easeOutCubic(tp);
    textOffsetY = (1 - te) * Math.max(8, bannerH * 0.24);
    textOpacity = te;
  }

  return {
    visible: true,
    bannerOpacity: bannerOpacity * exitAlpha,
    bannerOffsetY,
    bannerScaleX,
    bannerScaleY,
    wipeFraction,
    textOpacity: textOpacity * exitAlpha,
    textOffsetY,
    textScale,
    textBlurPx,
  };
}

function getBannerFontAdvanceFactor(font: GamingHookBannerFont): number {
  switch (font) {
    case 'Bebas Neue':
      return 0.45;
    case 'Barlow Condensed':
      return 0.46;
    case 'Poppins':
      return 0.62;
    case 'Noto Sans':
      return 0.59;
    case 'Liberation Sans':
      return 0.58;
  }
}

function wrapSingleLineForWidth(
  line: string,
  fontPx: number,
  letterSpacingPx: number,
  advanceFactor: number,
  maxWidthPx: number
): string[] {
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const estWidth = (str: string) =>
    str.length * fontPx * advanceFactor + Math.max(0, str.length - 1) * letterSpacingPx;

  const out: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (current && estWidth(candidate) > maxWidthPx) {
      out.push(current);
      current = w;
    } else {
      current = candidate;
    }
  }
  if (current) out.push(current);
  return out;
}

export interface GamingHookBannerMetrics {
  bannerX: number;
  bannerY: number;
  bannerW: number;
  bannerH: number;
  padX: number;
  fontPx: number;
  letterSpacingPx: number;
  lineStepPx: number;
  anchorX: number;
  lines: string[];
  lineCentersY: number[];
}

export function computeGamingHookBannerMetrics(params: {
  width: number;
  height: number;
  cfg: ResolvedGamingHookBannerConfig;
}): GamingHookBannerMetrics {
  const { width, height, cfg } = params;
  const safeW = Math.max(120, width);
  const safeH = Math.max(120, height);

  const bannerW = (safeW * cfg.widthPct) / 100;
  const bannerH = (safeH * cfg.heightPct) / 100;
  const bannerX = (safeW - bannerW) / 2 + (safeW * cfg.xPct) / 100;
  const bannerY = (safeH * cfg.yPct) / 100;
  const padX = safeW * 0.035;
  const maxTextW = Math.max(40, safeW - padX * 2);

  const fontPx = Math.max(8, (safeH * cfg.fontSize) / 1000);
  const letterSpacingPx = fontPx * cfg.letterSpacing;
  const lineStepPx = fontPx * cfg.lineSpacing;
  const advanceFactor = getBannerFontAdvanceFactor(cfg.fontFamily);

  const rawText = cfg.uppercase ? cfg.text.toUpperCase() : cfg.text;
  const explicitLines = rawText.split(/\r?\n/);
  const lines: string[] = [];
  for (const rawLine of explicitLines) {
    const wrapped = wrapSingleLineForWidth(
      rawLine,
      fontPx,
      letterSpacingPx,
      advanceFactor,
      maxTextW
    );
    lines.push(...wrapped);
  }

  const bannerCenterY = bannerY + bannerH / 2;
  const lineCentersY = lines.map(
    (_, idx) => bannerCenterY + (idx - (lines.length - 1) / 2) * lineStepPx
  );

  const xShiftPx = (safeW * cfg.xPct) / 100;
  const anchorX =
    cfg.textAlign === 'left'
      ? xShiftPx + padX
      : cfg.textAlign === 'right'
      ? safeW + xShiftPx - padX
      : safeW / 2 + xShiftPx;

  return {
    bannerX,
    bannerY,
    bannerW,
    bannerH,
    padX,
    fontPx,
    letterSpacingPx,
    lineStepPx,
    anchorX,
    lines,
    lineCentersY,
  };
}

export function formatHookLinesFromText(rawHook: string): string {
  const cleaned = String(rawHook || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return DEFAULT_GAMING_HOOK_BANNER.text;
  const words = cleaned.split(' ');
  if (words.length <= 3) return cleaned.toUpperCase();
  const splitIdx = Math.ceil(words.length * 0.6);
  return `${words.slice(0, splitIdx).join(' ')}\n${words.slice(splitIdx).join(' ')}`.toUpperCase();
}
