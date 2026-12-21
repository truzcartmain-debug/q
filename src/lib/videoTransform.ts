export interface VideoLayerTransformInput {
  videoFlipH?: boolean;
  videoFlipV?: boolean;
  videoRotation?: number;
  videoOpacity?: number;
}

export interface VideoLayerFfmpegOptions extends VideoLayerTransformInput {
  outW: number;
  outH: number;
}

export function normalizeVideoRotationDeg(raw: unknown): number {
  const num = Number(raw ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.max(-180, Math.min(180, num));
}

export function normalizeVideoOpacity(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') return 1;
  const num = Number(raw);
  if (!Number.isFinite(num)) return 1;
  return Math.max(0.05, Math.min(1, num));
}

/**
 * Returns CSS transform functions matching FFmpeg `hflip,vflip,rotate` order.
 * CSS applies transforms right-to-left, so placing `rotate(...)` BEFORE
 * `scaleX(-1) scaleY(-1)` flips the video first and then rotates it—exactly
 * matching FFmpeg's left-to-right `hflip,vflip,rotate` filter chain.
 */
export function buildVideoLayerTransformCssParts(input: VideoLayerTransformInput): string[] {
  const parts: string[] = [];
  const rotDeg = normalizeVideoRotationDeg(input.videoRotation);
  if (Math.abs(rotDeg) > 0.1) {
    parts.push(`rotate(${rotDeg.toFixed(1)}deg)`);
  }
  if (input.videoFlipH) {
    parts.push('scaleX(-1)');
  }
  if (input.videoFlipV) {
    parts.push('scaleY(-1)');
  }
  return parts;
}

export function hasCenteredVideoTransform(input: VideoLayerTransformInput): boolean {
  return (
    Math.abs(normalizeVideoRotationDeg(input.videoRotation)) > 0.1 ||
    Boolean(input.videoFlipH) ||
    Boolean(input.videoFlipV)
  );
}

/**
 * Generates FFmpeg video filters for horizontal/vertical flip, rotation around
 * the frame center on a black matte, and linear opacity compositing over black
 * so exported MP4 output matches Studio preview exactly.
 */
export function buildVideoLayerFfmpegFilters(opts: VideoLayerFfmpegOptions): string[] {
  const filters: string[] = [];
  if (opts.videoFlipH) {
    filters.push('hflip');
  }
  if (opts.videoFlipV) {
    filters.push('vflip');
  }
  const rotDeg = normalizeVideoRotationDeg(opts.videoRotation);
  if (Math.abs(rotDeg) > 0.1) {
    const outW = Math.max(2, Math.round(Number(opts.outW) || 1080));
    const outH = Math.max(2, Math.round(Number(opts.outH) || 1920));
    const rad = (rotDeg * Math.PI) / 180;
    filters.push(
      `rotate=${rad.toFixed(6)}:ow=${outW}:oh=${outH}:fillcolor=black:bilinear=1`
    );
  }
  const opacity = normalizeVideoOpacity(opts.videoOpacity);
  if (opacity < 0.999) {
    const a = opacity.toFixed(4);
    filters.push(
      `scale=in_color_matrix=auto:in_range=auto:flags=bicubic,format=rgb24,colorchannelmixer=rr=${a}:gg=${a}:bb=${a},scale=out_color_matrix=bt709:out_range=tv:flags=bicubic,format=yuv420p`
    );
  }
  return filters;
}
