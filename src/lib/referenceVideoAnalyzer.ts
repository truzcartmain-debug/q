export interface ReferenceVideoAnalysis {
  filename: string;
  sizeMb: number;
  width: number;
  height: number;
  durationSec: number;
  aspectRatio: '9:16' | '1:1' | '16:9';
  dominantPalette: string[];
  avgBrightness: number; // 0-100
  avgContrast: number; // 0-100
  avgSaturation: number; // 0-100
  colorMood: 'warm' | 'cool' | 'neutral';
  pacingScore: number; // 0-100 estimated visual change between sampled frames
  pacingLabel: 'calm' | 'moderate' | 'fast';
  frames: Array<{
    timestampSec: number;
    mimeType: 'image/jpeg';
    dataBase64: string;
    dataUrl: string;
  }>;
  summaryText: string;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function detectAspectRatio(w: number, h: number): '9:16' | '1:1' | '16:9' {
  if (!w || !h) return '9:16';
  const ratio = w / h;
  if (ratio <= 0.78) return '9:16';
  if (ratio >= 1.32) return '16:9';
  return '1:1';
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener('seeked', done);
      clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(done, 1800);
    video.addEventListener('seeked', done, { once: true });
    try {
      video.currentTime = Math.max(0, Math.min(Math.max(0, video.duration - 0.05), timeSec));
    } catch {
      done();
    }
  });
}

function waitForMetadata(video: HTMLVideoElement): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      video.removeEventListener('loadedmetadata', onLoad);
      video.removeEventListener('error', onErr);
      clearTimeout(timer);
      resolve(ok);
    };
    const onLoad = () => finish(true);
    const onErr = () => finish(false);
    const timer = window.setTimeout(() => finish(false), 6000);
    video.addEventListener('loadedmetadata', onLoad, { once: true });
    video.addEventListener('error', onErr, { once: true });
  });
}

/**
 * Extracts real keyframes and measured visual signals (palette, brightness, contrast,
 * saturation, color warmth, and frame-to-frame motion/pacing) from a user-selected reference video.
 */
export async function analyzeReferenceVideo(
  file: File,
  maxFrames = 6
): Promise<ReferenceVideoAnalysis> {
  const sizeMb = Number((file.size / (1024 * 1024)).toFixed(1));
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';

  try {
    const metaPromise = waitForMetadata(video);
    video.src = objectUrl;
    const loaded = await metaPromise;
    const width = video.videoWidth || 0;
    const height = video.videoHeight || 0;
    const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? Number(video.duration.toFixed(1)) : 0;
    const aspectRatio = detectAspectRatio(width, height);

    if (!loaded || !width || !height || durationSec <= 0) {
      return {
        filename: file.name,
        sizeMb,
        width,
        height,
        durationSec,
        aspectRatio,
        dominantPalette: [],
        avgBrightness: 50,
        avgContrast: 50,
        avgSaturation: 50,
        colorMood: 'neutral',
        pacingScore: 50,
        pacingLabel: 'moderate',
        frames: [],
        summaryText: `Reference video: ${file.name} (${sizeMb} MB, ${width}x${height || '?'}, ${durationSec}s). Browser could not decode frames; using metadata only.`,
      };
    }

    const frameCount = Math.max(2, Math.min(maxFrames, Math.floor(durationSec >= 3 ? maxFrames : 3)));
    const targetMaxDim = 360;
    const scale = Math.min(1, targetMaxDim / Math.max(width, height));
    const cw = Math.max(64, Math.round(width * scale));
    const ch = Math.max(64, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const frames: ReferenceVideoAnalysis['frames'] = [];
    const colorBuckets = new Map<string, { r: number; g: number; b: number; count: number }>();
    let totalLuma = 0;
    let totalContrast = 0;
    let totalSat = 0;
    let totalWarmth = 0;
    let frameMetricCount = 0;
    let prevSamples: Uint8ClampedArray | null = null;
    let diffAccum = 0;
    let diffCount = 0;

    if (ctx) {
      for (let i = 0; i < frameCount; i++) {
        const ts = Number(Math.min(durationSec - 0.1, ((i + 0.5) / frameCount) * durationSec).toFixed(2));
        await seekVideo(video, ts);
        ctx.drawImage(video, 0, 0, cw, ch);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        const commaIdx = dataUrl.indexOf(',');
        const dataBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
        frames.push({ timestampSec: ts, mimeType: 'image/jpeg', dataBase64, dataUrl });

        const img = ctx.getImageData(0, 0, cw, ch).data;
        let sumL = 0;
        let sumL2 = 0;
        let sumS = 0;
        let sumW = 0;
        let n = 0;
        const step = Math.max(4, Math.floor((img.length / 4) / 600) * 4);

        for (let p = 0; p < img.length; p += step) {
          const r = img[p];
          const g = img[p + 1];
          const b = img[p + 2];
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const mx = Math.max(r, g, b);
          const mn = Math.min(r, g, b);
          const sat = mx > 0 ? (mx - mn) / mx : 0;

          sumL += luma;
          sumL2 += luma * luma;
          sumS += sat;
          sumW += r - b;
          n++;

          // Quantize into coarse RGB bucket for dominant palette
          const key = `${Math.round(r / 40)}_${Math.round(g / 40)}_${Math.round(b / 40)}`;
          const bucket = colorBuckets.get(key) || { r: 0, g: 0, b: 0, count: 0 };
          bucket.r += r;
          bucket.g += g;
          bucket.b += b;
          bucket.count += 1;
          colorBuckets.set(key, bucket);
        }

        if (n > 0) {
          const meanL = sumL / n;
          const variance = Math.max(0, sumL2 / n - meanL * meanL);
          const stdL = Math.sqrt(variance);
          totalLuma += (meanL / 255) * 100;
          totalContrast += Math.min(100, (stdL / 85) * 100);
          totalSat += (sumS / n) * 100;
          totalWarmth += sumW / n;
          frameMetricCount++;
        }

        if (prevSamples && prevSamples.length === img.length) {
          let frameDiff = 0;
          let sampled = 0;
          for (let p = 0; p < img.length; p += step) {
            frameDiff +=
              (Math.abs(img[p] - prevSamples[p]) +
                Math.abs(img[p + 1] - prevSamples[p + 1]) +
                Math.abs(img[p + 2] - prevSamples[p + 2])) /
              3;
            sampled++;
          }
          if (sampled > 0) {
            diffAccum += frameDiff / sampled;
            diffCount++;
          }
        }
        prevSamples = new Uint8ClampedArray(img);
      }
    }

    const avgBrightness = frameMetricCount ? Math.round(totalLuma / frameMetricCount) : 50;
    const avgContrast = frameMetricCount ? Math.round(totalContrast / frameMetricCount) : 50;
    const avgSaturation = frameMetricCount ? Math.round(totalSat / frameMetricCount) : 50;
    const warmthScore = frameMetricCount ? totalWarmth / frameMetricCount : 0;
    const colorMood: 'warm' | 'cool' | 'neutral' =
      warmthScore > 12 ? 'warm' : warmthScore < -12 ? 'cool' : 'neutral';

    const rawMotion = diffCount > 0 ? diffAccum / diffCount : 24;
    const pacingScore = Math.max(5, Math.min(100, Math.round((rawMotion / 55) * 100)));
    const pacingLabel: 'calm' | 'moderate' | 'fast' =
      pacingScore >= 62 ? 'fast' : pacingScore >= 34 ? 'moderate' : 'calm';

    const dominantPalette = Array.from(colorBuckets.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map((b) => rgbToHex(b.r / b.count, b.g / b.count, b.b / b.count));

    const summaryText = [
      `File: ${file.name} (${sizeMb} MB, ${width}x${height}, ${durationSec}s, aspect ${aspectRatio})`,
      `Frames sampled: ${frames.length}`,
      `Visual mood: ${colorMood} | Brightness ${avgBrightness}/100 | Contrast ${avgContrast}/100 | Saturation ${avgSaturation}/100`,
      `Estimated cut/motion pacing: ${pacingLabel} (${pacingScore}/100)`,
      dominantPalette.length > 0 ? `Dominant palette: ${dominantPalette.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    return {
      filename: file.name,
      sizeMb,
      width,
      height,
      durationSec,
      aspectRatio,
      dominantPalette,
      avgBrightness,
      avgContrast,
      avgSaturation,
      colorMood,
      pacingScore,
      pacingLabel,
      frames,
      summaryText,
    };
  } finally {
    video.src = '';
    URL.revokeObjectURL(objectUrl);
  }
}
