export type CaptionSizeKey = 'sm' | 'md' | 'lg';

export interface StageOverlayMetrics {
  /** Multiplier relative to canonical preview reference stage (9:16=290x515.556, 1:1=360x360, 16:9=600x337.5). */
  stageToOut: number;
  /** Multiplier matching legacy ASS border/shadow scaling (9:16=1280h, 1:1=1040h, 16:9=980h). */
  scaleFactor: number;
  /** Caption font size in CSS em pixels for the given viewport dimensions. */
  captionFontPx: number;
  /** On-screen text font size in CSS em pixels for the given viewport dimensions. */
  onScreenFontPx: number;
  /** Watermark text font size in CSS em pixels for the given viewport dimensions. */
  watermarkFontPx: number;
  /** Pinned tag font size in CSS em pixels for the given viewport dimensions. */
  pinnedTagFontPx: number;
  /** Ending stamp (wasted / busted) font size in CSS em pixels. */
  endingStampFontPx: number;
  /** Ending stamp (TO BE CONTINUED) font size in CSS em pixels. */
  endingTbcFontPx: number;
  /** Ending emoji font size in CSS em pixels. */
  endingEmojiFontPx: number;
}

export function getCanonicalStageRefSize(width: number, height: number): {
  refW: number;
  refH: number;
  legacyRefH: number;
} {
  if (height > width) {
    return { refW: 290, refH: 515.556, legacyRefH: 1280 };
  }
  if (Math.abs(width - height) < 1) {
    return { refW: 360, refH: 360, legacyRefH: 1040 };
  }
  return { refW: 600, refH: 337.5, legacyRefH: 980 };
}

export function computeOverlayMetrics(opts: {
  width: number;
  height: number;
  captionSize?: CaptionSizeKey;
  onScreenTextSize?: number;
  watermarkScale?: number;
}): StageOverlayMetrics {
  const safeW = Math.max(1, Number(opts.width) || 290);
  const safeH = Math.max(1, Number(opts.height) || 515.556);
  const { refH, legacyRefH } = getCanonicalStageRefSize(safeW, safeH);
  const stageToOut = safeH / refH;
  const scaleFactor = safeH / legacyRefH;

  const baseCapPx =
    opts.captionSize === 'sm' ? 16 : opts.captionSize === 'lg' ? 24 : 18;
  const osScale = Math.max(0.5, Math.min(2.5, Number(opts.onScreenTextSize ?? 1) || 1));
  const wmScale = Math.max(0.2, Math.min(3.5, Number(opts.watermarkScale ?? 1) || 1));

  return {
    stageToOut,
    scaleFactor,
    captionFontPx: baseCapPx * stageToOut,
    onScreenFontPx: 16 * stageToOut * osScale,
    watermarkFontPx: Math.max(8, 13 * wmScale) * stageToOut,
    pinnedTagFontPx: 38 * scaleFactor,
    endingStampFontPx: 92 * scaleFactor,
    endingTbcFontPx: 50 * scaleFactor,
    endingEmojiFontPx: 92 * scaleFactor,
  };
}

/**
 * Resolve exact CSS/FFmpeg watermark anchor coordinates (0..100%).
 * Both browser preview (`left: x%; top: y%; transform: translate(-x%, -y%)`)
 * and FFmpeg export (`x=(W-w)*x/100; y=(H-h)*y/100`) share this exact formula.
 */
export function resolveWatermarkAnchorPct(wm: {
  position?: string;
  x?: number;
  y?: number;
}): { xPct: number; yPct: number } {
  const fallback =
    wm.position === 'top-left'
      ? { x: 0, y: 0 }
      : wm.position === 'top-right'
      ? { x: 100, y: 0 }
      : wm.position === 'bottom-left'
      ? { x: 0, y: 100 }
      : wm.position === 'center'
      ? { x: 50, y: 50 }
      : { x: 100, y: 100 };
  const xPct =
    typeof wm.x === 'number' && Number.isFinite(wm.x)
      ? Math.max(0, Math.min(100, wm.x))
      : fallback.x;
  const yPct =
    typeof wm.y === 'number' && Number.isFinite(wm.y)
      ? Math.max(0, Math.min(100, wm.y))
      : fallback.y;
  return { xPct, yPct };
}
