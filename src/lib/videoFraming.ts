export interface FillZoomOutFrame {
  dispW: number;
  dispH: number;
  left: number;
  top: number;
}

/**
 * Computes uncropped zoom-out placement when videoZoom < 1.0 in `fill` crop mode
 * so zooming out reveals the full source width/height (never staying cropped inside black bars).
 */
export function computeFillZoomOutFrame(params: {
  srcW: number;
  srcH: number;
  outW: number;
  outH: number;
  focusX: number;
  focusY: number;
  videoZoom: number;
}): FillZoomOutFrame {
  const safeSrcW = Math.max(16, params.srcW || 1280);
  const safeSrcH = Math.max(16, params.srcH || 720);
  const safeOutW = Math.max(16, params.outW || 1080);
  const safeOutH = Math.max(16, params.outH || 1920);
  const fx = Math.max(0, Math.min(1, Number.isFinite(params.focusX) ? params.focusX : 0.5));
  const fy = Math.max(0, Math.min(1, Number.isFinite(params.focusY) ? params.focusY : 0.5));
  const z = Math.max(0.5, Math.min(3.0, Number(params.videoZoom) || 1));

  const srcAR = safeSrcW / safeSrcH;
  const outAR = safeOutW / safeOutH;

  const coverW = srcAR > outAR ? safeOutH * srcAR : safeOutW;
  const coverH = srcAR > outAR ? safeOutH : safeOutW / srcAR;
  const containW = srcAR > outAR ? safeOutW : safeOutH * srcAR;

  const fullScale = Math.min(1, containW / Math.max(1, coverW));
  const pivotZ = 0.8;
  const mPivot = Math.min(pivotZ, fullScale);
  const mMin = Math.min(0.5, fullScale * 0.625);

  const mult =
    z >= pivotZ
      ? mPivot + ((z - pivotZ) / (1 - pivotZ)) * (1 - mPivot)
      : mMin + ((z - 0.5) / (pivotZ - 0.5)) * (mPivot - mMin);

  const dispW = coverW * mult;
  const dispH = coverH * mult;
  const left = (safeOutW - dispW) * fx;
  const top = (safeOutH - dispH) * fy;

  return { dispW, dispH, left, top };
}
