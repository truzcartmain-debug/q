import type {
  AspectRatio,
  SplitDirection,
  SplitFacecamKeyframe,
  SplitRegionConfig,
} from '../types.ts';

export interface NormalizedBox {
  x: number; // top-left X (0..1)
  y: number; // top-left Y (0..1)
  width: number; // width (0.04..1)
  height: number; // height (0.04..1)
}

export interface PaneBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SplitLayoutGeometry {
  isHorizontal: boolean; // left-right / right-left
  isCircle: boolean; // floating circular facecam overlay over full-bleed gameplay
  facecamFirst: boolean; // true for top-bottom & left-right
  facecamSlot: PaneBox;
  gameplaySlot: PaneBox;
  facecamContent: PaneBox; // scaled by facecamSize without distortion
  gameplayContent: PaneBox; // scaled/fitted by mainScreenSize & mainScreenFit without distortion
  gap: number;
  divider: PaneBox | null;
}

export function clampNumber(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function sanitizeHexColor(raw: unknown, fallback = '#ffffff'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function sanitizeSplitDirection(raw: unknown, fallback: SplitDirection = 'top-bottom'): SplitDirection {
  if (
    raw === 'top-bottom' ||
    raw === 'bottom-top' ||
    raw === 'left-right' ||
    raw === 'right-left' ||
    raw === 'circle'
  ) {
    return raw;
  }
  return fallback;
}

export function clampSplitRegion(
  region: Partial<SplitRegionConfig> | undefined,
  fallback: SplitRegionConfig = { x: 0.5, y: 0.25, zoom: 1 }
): SplitRegionConfig {
  const x = clampNumber(Number(region?.x ?? fallback.x), 0, 1);
  const y = clampNumber(Number(region?.y ?? fallback.y), 0, 1);
  const zoom = clampNumber(Number(region?.zoom ?? fallback.zoom ?? 1), 1, 6);
  const out: SplitRegionConfig = {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    zoom: Number(zoom.toFixed(2)),
  };
  if (typeof region?.width === 'number' && Number.isFinite(region.width)) {
    out.width = Number(clampNumber(region.width, 0.04, 1).toFixed(4));
  }
  if (typeof region?.height === 'number' && Number.isFinite(region.height)) {
    out.height = Number(clampNumber(region.height, 0.04, 1).toFixed(4));
  }
  return out;
}

export function stageAspectValue(aspectRatio?: AspectRatio): number {
  if (aspectRatio === '1:1') return 1;
  if (aspectRatio === '16:9') return 16 / 9;
  return 9 / 16;
}

/**
 * Computes distortion-free pixel crop rectangle inside source frame
 * so that `cropW / cropH === paneAR`.
 */
export function computeAspectSafeCropRect(
  srcW: number,
  srcH: number,
  paneAR: number,
  region: SplitRegionConfig = { x: 0.5, y: 0.5, zoom: 1 }
): { safeW: number; safeH: number; cropX: number; cropY: number; cropW: number; cropH: number } {
  const safeW = Math.max(16, Number(srcW) || 1280);
  const safeH = Math.max(16, Number(srcH) || 720);
  const safePaneAR = Math.max(0.15, Math.min(6, Number(paneAR) || 1));
  const srcAR = safeW / safeH;

  const baseW = srcAR > safePaneAR ? safeH * safePaneAR : safeW;
  const baseH = srcAR > safePaneAR ? safeH : safeW / safePaneAR;

  const zoom = clampNumber(Number(region.zoom) || 1, 1, 6);
  const cropW = Math.min(safeW, Math.max(32, baseW / zoom));
  const cropH = Math.min(safeH, Math.max(32, baseH / zoom));

  const cx = clampNumber(Number(region.x ?? 0.5), 0, 1) * safeW;
  const cy = clampNumber(Number(region.y ?? 0.5), 0, 1) * safeH;
  const cropX = clampNumber(cx - cropW / 2, 0, Math.max(0, safeW - cropW));
  const cropY = clampNumber(cy - cropH / 2, 0, Math.max(0, safeH - cropH));

  return { safeW, safeH, cropX, cropY, cropW, cropH };
}

/**
 * Converts a user-drawn or AI-detected normalized bounding box (top-left x,y + width,height in 0..1)
 * into a center+zoom SplitRegionConfig that frames the ENTIRE selected region inside the target pane AR
 * without stretching or distortion.
 */
export function regionFromNormalizedBox(
  box: NormalizedBox,
  srcW: number,
  srcH: number,
  paneAR: number
): SplitRegionConfig {
  const safeW = Math.max(16, Number(srcW) || 1280);
  const safeH = Math.max(16, Number(srcH) || 720);
  const bx = clampNumber(box.x, 0, 0.96);
  const by = clampNumber(box.y, 0, 0.96);
  const bw = clampNumber(box.width, 0.04, 1 - bx);
  const bh = clampNumber(box.height, 0.04, 1 - by);

  const safePaneAR = Math.max(0.15, Math.min(6, Number(paneAR) || 1));
  const srcAR = safeW / safeH;
  const baseW = srcAR > safePaneAR ? safeH * safePaneAR : safeW;

  const boxPxW = bw * safeW;
  const boxPxH = bh * safeH;
  // Minimum crop width at paneAR that still encompasses both boxPxW and boxPxH
  const encompassingCropW = Math.max(boxPxW, boxPxH * safePaneAR);
  const zoom = clampNumber(baseW / Math.max(32, encompassingCropW), 1, 6);

  return {
    x: Number(clampNumber(bx + bw / 2, 0, 1).toFixed(4)),
    y: Number(clampNumber(by + bh / 2, 0, 1).toFixed(4)),
    zoom: Number(zoom.toFixed(2)),
    width: Number(bw.toFixed(4)),
    height: Number(bh.toFixed(4)),
  };
}

/**
 * Converts a SplitRegionConfig + pane aspect ratio back into a normalized top-left box (0..1)
 * for drawing overlays or editing handles.
 */
export function normalizedBoxFromRegion(
  region: SplitRegionConfig,
  srcW: number,
  srcH: number,
  paneAR: number
): NormalizedBox {
  const { safeW, safeH, cropX, cropY, cropW, cropH } = computeAspectSafeCropRect(
    srcW,
    srcH,
    paneAR,
    region
  );
  return {
    x: Number((cropX / safeW).toFixed(4)),
    y: Number((cropY / safeH).toFixed(4)),
    width: Number((cropW / safeW).toFixed(4)),
    height: Number((cropH / safeH).toFixed(4)),
  };
}

/**
 * Computes exact pixel geometry for both panes, section gap, divider, and scaled facecam inner box.
 */
export function computeSplitLayoutGeometry(opts: {
  stageW: number;
  stageH: number;
  splitDirection?: SplitDirection;
  splitRatio?: number;
  splitSpacing?: number;
  splitDivider?: boolean;
  facecamSize?: number;
  facecamCircleX?: number;
  facecamCircleY?: number;
  facecamCircleSize?: number;
  mainScreenSize?: number;
  mainScreenFit?: 'cover' | 'contain';
  mainScreenY?: number;
  sourceAR?: number;
}): SplitLayoutGeometry {
  const W = Math.max(32, Math.round(opts.stageW || 1080));
  const H = Math.max(32, Math.round(opts.stageH || 1920));
  const dir = sanitizeSplitDirection(opts.splitDirection);
  const computeGameplayContent = (slot: PaneBox): PaneBox => {
    const gpScale = clampNumber(Number(opts.mainScreenSize ?? 1), 0.3, 1);
    const gpFit = opts.mainScreenFit === 'contain' ? 'contain' : 'cover';
    if (gpFit === 'cover' && gpScale >= 0.999) {
      return { ...slot };
    }
    const sAR = clampNumber(Number(opts.sourceAR ?? 16 / 9), 0.25, 4);
    const slotAR = slot.w / Math.max(1, slot.h);
    const fitW = sAR > slotAR ? slot.w : slot.h * sAR;
    const fitH = sAR > slotAR ? slot.w / sAR : slot.h;

    let rawW = slot.w;
    let rawH = slot.h;
    if (gpFit === 'contain') {
      // Full uncropped source aspect ratio scaled down uniformly
      rawW = fitW * gpScale;
      rawH = fitH * gpScale;
    } else if (sAR > slotAR) {
      // Wide source (e.g. 16:9) in tall canvas (e.g. 9:16):
      // Keep full edge-to-edge width and shrink height to progressively un-crop left/right sides.
      const targetH = slot.h * gpScale;
      if (targetH >= fitH) {
        rawW = slot.w;
        rawH = targetH;
      } else {
        // Below natural uncropped height, scale the complete uncropped frame uniformly
        rawH = targetH;
        rawW = targetH * sAR;
      }
    } else {
      // Tall/square source in wide canvas: keep full height and shrink width to un-crop top/bottom.
      const targetW = slot.w * gpScale;
      if (targetW >= fitW) {
        rawW = targetW;
        rawH = slot.h;
      } else {
        rawW = targetW;
        rawH = targetW / sAR;
      }
    }

    const evenClamp = (val: number, maxVal: number) =>
      Math.max(32, Math.min(maxVal, Math.round(val / 2) * 2));
    const maxW = Math.max(32, Math.floor(slot.w / 2) * 2);
    const maxH = Math.max(32, Math.floor(slot.h / 2) * 2);
    const gw = evenClamp(rawW, maxW);
    const gh = evenClamp(rawH, maxH);
    const offX = Math.max(0, Math.round((slot.w - gw) / 2));
    const maxOffY = Math.max(0, slot.h - gh);
    const posYPct = clampNumber(Number(opts.mainScreenY ?? 50), 0, 100);
    const offY = Math.round((maxOffY * posYPct) / 100);
    return {
      x: slot.x + offX,
      y: slot.y + offY,
      w: gw,
      h: gh,
    };
  };
  if (dir === 'circle') {
    const minDim = Math.min(W, H);
    const sizePct = clampNumber(Number(opts.facecamCircleSize ?? 38), 15, 85);
    const rawDiameter = Math.round(minDim * (sizePct / 100));
    const diameter = Math.max(48, Math.min(Math.floor((minDim * 0.94) / 2) * 2, Math.round(rawDiameter / 2) * 2));
    const cxPct = clampNumber(Number(opts.facecamCircleX ?? 50), 0, 100);
    const cyPct = clampNumber(Number(opts.facecamCircleY ?? 18), 0, 100);
    const x = Math.round(clampNumber((cxPct / 100) * W - diameter / 2, 0, Math.max(0, W - diameter)));
    const y = Math.round(clampNumber((cyPct / 100) * H - diameter / 2, 0, Math.max(0, H - diameter)));
    const circleBox: PaneBox = { x, y, w: diameter, h: diameter };
    const gpSlot: PaneBox = { x: 0, y: 0, w: W, h: H };
    return {
      isHorizontal: false,
      isCircle: true,
      facecamFirst: true,
      facecamSlot: circleBox,
      gameplaySlot: gpSlot,
      facecamContent: circleBox,
      gameplayContent: computeGameplayContent(gpSlot),
      gap: 0,
      divider: null,
    };
  }

  const ratio = clampNumber(Number(opts.splitRatio ?? 0.42), 0.25, 0.75);
  const maxGap = Math.floor((dir === 'left-right' || dir === 'right-left' ? W : H) * 0.12);
  const gap = Math.max(0, Math.min(maxGap, Math.round(Number(opts.splitSpacing ?? 0))));
  const scale = clampNumber(Number(opts.facecamSize ?? 1), 0.4, 1);

  const isHorizontal = dir === 'left-right' || dir === 'right-left';
  const facecamFirst = dir === 'top-bottom' || dir === 'left-right';

  let facecamSlot: PaneBox;
  let gameplaySlot: PaneBox;
  let divider: PaneBox | null = null;

  if (!isHorizontal) {
    const usableH = Math.max(40, H - gap);
    const facecamH = Math.max(20, Math.round(usableH * ratio));
    const gameplayH = Math.max(20, usableH - facecamH);
    if (facecamFirst) {
      facecamSlot = { x: 0, y: 0, w: W, h: facecamH };
      gameplaySlot = { x: 0, y: facecamH + gap, w: W, h: gameplayH };
      if (opts.splitDivider !== false && gap === 0) {
        divider = { x: 0, y: Math.max(0, facecamH - 2), w: W, h: 4 };
      }
    } else {
      gameplaySlot = { x: 0, y: 0, w: W, h: gameplayH };
      facecamSlot = { x: 0, y: gameplayH + gap, w: W, h: facecamH };
      if (opts.splitDivider !== false && gap === 0) {
        divider = { x: 0, y: Math.max(0, gameplayH - 2), w: W, h: 4 };
      }
    }
  } else {
    const usableW = Math.max(40, W - gap);
    const facecamW = Math.max(20, Math.round(usableW * ratio));
    const gameplayW = Math.max(20, usableW - facecamW);
    if (facecamFirst) {
      facecamSlot = { x: 0, y: 0, w: facecamW, h: H };
      gameplaySlot = { x: facecamW + gap, y: 0, w: gameplayW, h: H };
      if (opts.splitDivider !== false && gap === 0) {
        divider = { x: Math.max(0, facecamW - 2), y: 0, w: 4, h: H };
      }
    } else {
      gameplaySlot = { x: 0, y: 0, w: gameplayW, h: H };
      facecamSlot = { x: gameplayW + gap, y: 0, w: facecamW, h: H };
      if (opts.splitDivider !== false && gap === 0) {
        divider = { x: Math.max(0, gameplayW - 2), y: 0, w: 4, h: H };
      }
    }
  }

  const innerW = Math.max(16, Math.round(facecamSlot.w * scale));
  const innerH = Math.max(16, Math.round(facecamSlot.h * scale));
  const facecamContent: PaneBox = {
    x: facecamSlot.x + Math.round((facecamSlot.w - innerW) / 2),
    y: facecamSlot.y + Math.round((facecamSlot.h - innerH) / 2),
    w: innerW,
    h: innerH,
  };

  return {
    isHorizontal,
    isCircle: false,
    facecamFirst,
    facecamSlot,
    gameplaySlot,
    facecamContent,
    gameplayContent: computeGameplayContent(gameplaySlot),
    gap,
    divider,
  };
}

/**
 * Interpolates facecam position across temporal tracking keyframes so facecam movement
 * or overlay relocation stays locked over time without abrupt jumps.
 */
export function interpolateFacecamKeyframe(
  keyframes: SplitFacecamKeyframe[] | undefined,
  absTime: number,
  fallback: SplitRegionConfig
): SplitRegionConfig {
  if (!Array.isArray(keyframes) || keyframes.length === 0) {
    return fallback;
  }
  const sorted = [...keyframes]
    .filter((k) => Number.isFinite(k.time) && Number.isFinite(k.x) && Number.isFinite(k.y))
    .sort((a, b) => a.time - b.time);

  if (sorted.length === 0) return fallback;
  if (absTime <= sorted[0].time) {
    return clampSplitRegion(sorted[0], fallback);
  }
  const last = sorted[sorted.length - 1];
  if (absTime >= last.time) {
    return clampSplitRegion(last, fallback);
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (absTime >= a.time && absTime <= b.time) {
      const span = Math.max(0.001, b.time - a.time);
      const t = clampNumber((absTime - a.time) / span, 0, 1);
      // If facecam teleported significantly across frames (>20% of frame), snap cleanly instead of sliding across gameplay
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist > 0.22) {
        return clampSplitRegion(t < 0.5 ? a : b, fallback);
      }
      return clampSplitRegion(
        {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          zoom: (a.zoom || 1) + ((b.zoom || 1) - (a.zoom || 1)) * t,
          width:
            typeof a.width === 'number' && typeof b.width === 'number'
              ? a.width + (b.width - a.width) * t
              : a.width ?? b.width,
          height:
            typeof a.height === 'number' && typeof b.height === 'number'
              ? a.height + (b.height - a.height) * t
              : a.height ?? b.height,
        },
        fallback
      );
    }
  }
  return fallback;
}
