import type { ColorGrade, EffectLayer, EffectLayerPosition, EffectLayerType, FlashColor } from '../types.ts';

export interface EffectLayerTemplate {
  type: EffectLayerType;
  label: string;
  description: string;
  defaultIntensity: number;
  defaultDuration: number; // 0 = full clip
  defaultPosition: EffectLayerPosition;
  defaultParams?: EffectLayer['params'];
}

export const EFFECT_LAYER_CATALOG: EffectLayerTemplate[] = [
  {
    type: 'warm-cinematic',
    label: 'Warm Cinematic',
    description: 'Golden film warmth with balanced contrast',
    defaultIntensity: 55,
    defaultDuration: 0,
    defaultPosition: 'full',
    defaultParams: { color: '#f59e0b' },
  },
  {
    type: 'cool-neon',
    label: 'Cool Neon Tint',
    description: 'Electric cyan-violet atmosphere overlay',
    defaultIntensity: 50,
    defaultDuration: 0,
    defaultPosition: 'full',
    defaultParams: { color: '#38bdf8' },
  },
  {
    type: 'color-grade',
    label: 'Color Boost',
    description: 'Stackable contrast & saturation punch',
    defaultIntensity: 45,
    defaultDuration: 0,
    defaultPosition: 'full',
    defaultParams: { grade: 'crisp-punch' },
  },
  {
    type: 'sharpen',
    label: 'Crisp Sharpen',
    description: 'Micro-detail clarity layer',
    defaultIntensity: 40,
    defaultDuration: 0,
    defaultPosition: 'full',
  },
  {
    type: 'vignette',
    label: 'Vignette Depth',
    description: 'Soft edge darkening for subject focus',
    defaultIntensity: 55,
    defaultDuration: 0,
    defaultPosition: 'full',
  },
  {
    type: 'glow-pulse',
    label: 'Glow Pulse',
    description: 'Rhythmic soft glow bloom synced to energy',
    defaultIntensity: 50,
    defaultDuration: 0,
    defaultPosition: 'center',
    defaultParams: { color: '#a855f7', pulseHz: 1.4 },
  },
  {
    type: 'zoom-punch',
    label: 'Zoom Punch',
    description: 'Timed dynamic zoom-in emphasis',
    defaultIntensity: 60,
    defaultDuration: 2.2,
    defaultPosition: 'center',
    defaultParams: { zoomScale: 1.14 },
  },
  {
    type: 'camera-shake',
    label: 'Camera Shake',
    description: 'Energetic micro-shake burst for impact',
    defaultIntensity: 50,
    defaultDuration: 1.4,
    defaultPosition: 'full',
  },
  {
    type: 'impact-flash',
    label: 'Impact Flash',
    description: 'Timed burst flash on hype beats',
    defaultIntensity: 65,
    defaultDuration: 0.6,
    defaultPosition: 'full',
    defaultParams: { flashColor: 'white' },
  },
  {
    type: 'blur-focus',
    label: 'Soft Blur',
    description: 'Atmospheric blur window for transitions or text',
    defaultIntensity: 40,
    defaultDuration: 2.0,
    defaultPosition: 'full',
    defaultParams: { blurPx: 4 },
  },
];

const VALID_TYPES = new Set<EffectLayerType>(EFFECT_LAYER_CATALOG.map((t) => t.type));
const VALID_POSITIONS = new Set<EffectLayerPosition>(['full', 'center', 'top', 'bottom']);

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function createEffectLayer(
  type: EffectLayerType,
  overrides?: Partial<EffectLayer>
): EffectLayer {
  const tpl = EFFECT_LAYER_CATALOG.find((t) => t.type === type) || EFFECT_LAYER_CATALOG[0];
  return {
    id: overrides?.id || `fx_${type}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    type: tpl.type,
    label: overrides?.label || tpl.label,
    enabled: overrides?.enabled !== false,
    startTime: clampNum(overrides?.startTime ?? 0, 0, 3600, 0),
    duration: clampNum(overrides?.duration ?? tpl.defaultDuration, 0, 3600, tpl.defaultDuration),
    intensity: clampNum(overrides?.intensity ?? tpl.defaultIntensity, 0, 100, tpl.defaultIntensity),
    position:
      overrides?.position && VALID_POSITIONS.has(overrides.position)
        ? overrides.position
        : tpl.defaultPosition,
    params: {
      ...(tpl.defaultParams || {}),
      ...(overrides?.params || {}),
    },
  };
}

export function sanitizeEffectLayers(raw: unknown): EffectLayer[] {
  if (!Array.isArray(raw)) return [];
  const out: EffectLayer[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawType = String(obj.type || '') as EffectLayerType;
    if (!VALID_TYPES.has(rawType)) continue;
    const tpl = EFFECT_LAYER_CATALOG.find((t) => t.type === rawType)!;
    const rawParams =
      obj.params && typeof obj.params === 'object' && !Array.isArray(obj.params)
        ? (obj.params as Record<string, unknown>)
        : {};
    const params: EffectLayer['params'] = {};
    if (typeof rawParams.color === 'string' && /^#[0-9a-fA-F]{3,6}$/.test(rawParams.color.trim())) {
      params.color = rawParams.color.trim();
    } else if (tpl.defaultParams?.color) {
      params.color = tpl.defaultParams.color;
    }
    if (typeof rawParams.grade === 'string') {
      params.grade = rawParams.grade as ColorGrade;
    } else if (tpl.defaultParams?.grade) {
      params.grade = tpl.defaultParams.grade;
    }
    if (rawParams.zoomScale !== undefined) {
      params.zoomScale = clampNum(rawParams.zoomScale, 1.0, 2.0, 1.14);
    } else if (tpl.defaultParams?.zoomScale) {
      params.zoomScale = tpl.defaultParams.zoomScale;
    }
    if (rawParams.pulseHz !== undefined) {
      params.pulseHz = clampNum(rawParams.pulseHz, 0.25, 4.0, 1.4);
    } else if (tpl.defaultParams?.pulseHz) {
      params.pulseHz = tpl.defaultParams.pulseHz;
    }
    if (typeof rawParams.flashColor === 'string') {
      params.flashColor = rawParams.flashColor as FlashColor;
    } else if (tpl.defaultParams?.flashColor) {
      params.flashColor = tpl.defaultParams.flashColor;
    }
    if (rawParams.blurPx !== undefined) {
      params.blurPx = clampNum(rawParams.blurPx, 0, 20, 4);
    } else if (tpl.defaultParams?.blurPx) {
      params.blurPx = tpl.defaultParams.blurPx;
    }

    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : `fx_${rawType}_${out.length}_${Math.random().toString(36).slice(2, 6)}`,
      type: rawType,
      label:
        typeof obj.label === 'string' && obj.label.trim()
          ? obj.label.trim().slice(0, 48)
          : tpl.label,
      enabled: obj.enabled !== false,
      startTime: Number(clampNum(obj.startTime ?? 0, 0, 3600, 0).toFixed(2)),
      duration: Number(clampNum(obj.duration ?? tpl.defaultDuration, 0, 3600, tpl.defaultDuration).toFixed(2)),
      intensity: Math.round(clampNum(obj.intensity ?? tpl.defaultIntensity, 0, 100, tpl.defaultIntensity)),
      position: VALID_POSITIONS.has(String(obj.position) as EffectLayerPosition)
        ? (String(obj.position) as EffectLayerPosition)
        : tpl.defaultPosition,
      params,
    });
  }
  return out;
}

export function isEffectLayerActiveAt(
  layer: EffectLayer,
  relTimeSec: number,
  clipDurationSec: number
): boolean {
  if (!layer.enabled || layer.intensity <= 0) return false;
  const start = Math.max(0, layer.startTime || 0);
  const end =
    !layer.duration || layer.duration <= 0
      ? Math.max(start, clipDurationSec)
      : Math.min(clipDurationSec, start + layer.duration);
  return relTimeSec >= start && relTimeSec <= end;
}

export interface EvaluatedEffectLayerOverlay {
  id: string;
  type: 'vignette' | 'glow-pulse' | 'impact-flash' | 'warm-cinematic' | 'cool-neon';
  position: EffectLayerPosition;
  opacity: number;
  color: string;
  background: string;
  mixBlendMode?: 'screen' | 'soft-light' | 'overlay' | 'normal';
}

export interface EvaluatedEffectStack {
  filterCss: string;
  zoomScale: number;
  shakeX: number;
  shakeY: number;
  overlays: EvaluatedEffectLayerOverlay[];
  activeCount: number;
}

function hexToRgba(hex: string | undefined, alpha: number, fallback = '255,255,255'): string {
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  if (typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim())) {
    const h = hex.trim();
    const r = parseInt(h.slice(1, 3), 16);
    const g = parseInt(h.slice(3, 5), 16);
    const b = parseInt(h.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${safeAlpha.toFixed(3)})`;
  }
  return `rgba(${fallback},${safeAlpha.toFixed(3)})`;
}

function positionToRadialCenter(pos: EffectLayerPosition): string {
  if (pos === 'top') return '50% 18%';
  if (pos === 'bottom') return '50% 82%';
  return '50% 50%';
}

/**
 * Evaluates all stacked EffectLayers in order (index 0 applied first, later layers stack cleanly on top)
 * without overwriting one another.
 */
export function evaluateEffectLayersAtTime(
  layers: EffectLayer[] | undefined,
  relTimeSec: number,
  clipDurationSec: number
): EvaluatedEffectStack {
  const safeLayers = Array.isArray(layers) ? layers : [];
  let contrast = 1;
  let brightness = 1;
  let saturate = 1;
  let sepia = 0;
  let hueRotateDeg = 0;
  let blurPx = 0;
  let zoomScale = 1;
  let shakeX = 0;
  let shakeY = 0;
  let activeCount = 0;
  const overlays: EvaluatedEffectLayerOverlay[] = [];

  for (let idx = 0; idx < safeLayers.length; idx++) {
    const layer = safeLayers[idx];
    if (!isEffectLayerActiveAt(layer, relTimeSec, clipDurationSec)) continue;
    activeCount += 1;

    const k = clampNum(layer.intensity, 0, 100, 50) / 100;
    const localT = Math.max(0, relTimeSec - Math.max(0, layer.startTime || 0));
    const effectiveDur =
      !layer.duration || layer.duration <= 0
        ? Math.max(0.5, clipDurationSec - Math.max(0, layer.startTime || 0))
        : Math.max(0.1, layer.duration);
    const progress = clampNum(localT / effectiveDur, 0, 1, 0);

    switch (layer.type) {
      case 'color-grade': {
        contrast *= 1 + 0.22 * k;
        saturate *= 1 + 0.34 * k;
        brightness *= 1 + 0.04 * k;
        break;
      }
      case 'sharpen': {
        // CSS has no true unsharp kernel; subtle micro-contrast reflects sharpen layer cleanly in preview
        contrast *= 1 + 0.09 * k;
        break;
      }
      case 'warm-cinematic': {
        sepia += 0.22 * k;
        contrast *= 1 + 0.08 * k;
        saturate *= 1 + 0.14 * k;
        const color = layer.params?.color || '#f59e0b';
        overlays.push({
          id: layer.id,
          type: 'warm-cinematic',
          position: layer.position,
          opacity: 0.24 * k,
          color,
          background:
            layer.position === 'top'
              ? `linear-gradient(180deg, ${hexToRgba(color, 0.5, '245,158,11')} 0%, transparent 65%)`
              : layer.position === 'bottom'
              ? `linear-gradient(0deg, ${hexToRgba(color, 0.5, '245,158,11')} 0%, transparent 65%)`
              : `radial-gradient(circle at 50% 45%, ${hexToRgba(color, 0.36, '245,158,11')} 0%, transparent 78%)`,
          mixBlendMode: 'soft-light',
        });
        break;
      }
      case 'cool-neon': {
        hueRotateDeg -= 12 * k;
        saturate *= 1 + 0.22 * k;
        const color = layer.params?.color || '#38bdf8';
        overlays.push({
          id: layer.id,
          type: 'cool-neon',
          position: layer.position,
          opacity: 0.28 * k,
          color,
          background:
            layer.position === 'top'
              ? `linear-gradient(180deg, ${hexToRgba(color, 0.55, '56,189,248')} 0%, transparent 68%)`
              : layer.position === 'bottom'
              ? `linear-gradient(0deg, ${hexToRgba(color, 0.55, '56,189,248')} 0%, transparent 68%)`
              : `radial-gradient(circle at 50% 50%, ${hexToRgba(color, 0.4, '56,189,248')} 0%, ${hexToRgba('#8b5cf6', 0.28, '139,92,246')} 70%, transparent 100%)`,
          mixBlendMode: 'screen',
        });
        break;
      }
      case 'vignette': {
        const edgeAlpha = 0.72 * k;
        const center = positionToRadialCenter(layer.position);
        overlays.push({
          id: layer.id,
          type: 'vignette',
          position: layer.position,
          opacity: 1,
          color: '#000000',
          background: `radial-gradient(ellipse at ${center}, rgba(0,0,0,0) 36%, rgba(0,0,0,${edgeAlpha.toFixed(
            3
          )}) 100%)`,
          mixBlendMode: 'normal',
        });
        break;
      }
      case 'glow-pulse': {
        const hz = clampNum(layer.params?.pulseHz ?? 1.4, 0.25, 4.0, 1.4);
        const wave = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(relTimeSec * Math.PI * 2 * hz));
        const color = layer.params?.color || '#a855f7';
        const center = positionToRadialCenter(layer.position);
        brightness *= 1 + 0.06 * k * wave;
        overlays.push({
          id: layer.id,
          type: 'glow-pulse',
          position: layer.position,
          opacity: Math.min(0.65, 0.38 * k * wave),
          color,
          background: `radial-gradient(circle at ${center}, ${hexToRgba(color, 0.75, '168,85,247')} 0%, transparent 72%)`,
          mixBlendMode: 'screen',
        });
        break;
      }
      case 'zoom-punch': {
        const target = clampNum(layer.params?.zoomScale ?? 1.14, 1.0, 2.0, 1.14);
        // Smooth ease-in-out punch that stacks multiplicatively across zoom layers
        const env = Math.sin(progress * Math.PI);
        const scaled = 1 + (target - 1) * k * Math.max(0.2, env);
        zoomScale *= scaled;
        break;
      }
      case 'camera-shake': {
        const amp = 7.5 * k;
        shakeX += Math.sin(relTimeSec * 42 + idx * 1.7) * amp;
        shakeY += Math.cos(relTimeSec * 37 + idx * 2.3) * amp * 0.7;
        break;
      }
      case 'impact-flash': {
        const fadeEnv = Math.pow(1 - progress, 1.6);
        const fCol = layer.params?.flashColor || 'white';
        const colorHex =
          fCol === 'red' || fCol === 'red-blue' || fCol === 'police'
            ? '#ef4444'
            : fCol === 'blue'
            ? '#3b82f6'
            : fCol === 'yellow' || fCol === 'yellow-green'
            ? '#facc15'
            : fCol === 'green'
            ? '#22c55e'
            : '#ffffff';
        brightness *= 1 + 0.32 * k * fadeEnv;
        overlays.push({
          id: layer.id,
          type: 'impact-flash',
          position: layer.position,
          opacity: Math.min(0.85, 0.65 * k * fadeEnv),
          color: colorHex,
          background:
            layer.position === 'full'
              ? colorHex
              : `radial-gradient(circle at ${positionToRadialCenter(layer.position)}, ${hexToRgba(
                  colorHex,
                  0.95
                )} 0%, transparent 78%)`,
          mixBlendMode: 'screen',
        });
        break;
      }
      case 'blur-focus': {
        const px = clampNum(layer.params?.blurPx ?? 4, 0, 20, 4);
        blurPx += px * k;
        break;
      }
      default:
        break;
    }
  }

  const parts: string[] = [];
  if (Math.abs(contrast - 1) > 0.005) parts.push(`contrast(${contrast.toFixed(3)})`);
  if (Math.abs(brightness - 1) > 0.005) parts.push(`brightness(${brightness.toFixed(3)})`);
  if (Math.abs(saturate - 1) > 0.005) parts.push(`saturate(${saturate.toFixed(3)})`);
  if (sepia > 0.005) parts.push(`sepia(${Math.min(1, sepia).toFixed(3)})`);
  if (Math.abs(hueRotateDeg) > 0.2) parts.push(`hue-rotate(${hueRotateDeg.toFixed(1)}deg)`);
  if (blurPx > 0.1) parts.push(`blur(${blurPx.toFixed(2)}px)`);

  return {
    filterCss: parts.join(' '),
    zoomScale: Number(clampNum(zoomScale, 1, 2.5, 1).toFixed(4)),
    shakeX: Number(shakeX.toFixed(2)),
    shakeY: Number(shakeY.toFixed(2)),
    overlays,
    activeCount,
  };
}

export interface EffectLayersFfmpegOptions {
  outW?: number;
  outH?: number;
  fps?: number;
}

/**
 * Builds deterministic FFmpeg filter expressions for stacked EffectLayers
 * so exported MP4s match the layered preview stack in order.
 */
export function buildEffectLayersFfmpegFilters(
  layers: EffectLayer[] | undefined,
  clipDurationSec: number,
  options?: EffectLayersFfmpegOptions
): string[] {
  const safeLayers = Array.isArray(layers) ? layers : [];
  const filters: string[] = [];
  const zoomExprFactors: string[] = [];
  const shakeXTerms: string[] = [];
  const shakeYTerms: string[] = [];
  let maxShakeHeadroom = 0;

  for (let idx = 0; idx < safeLayers.length; idx++) {
    const layer = safeLayers[idx];
    if (!layer.enabled || layer.intensity <= 0) continue;
    const k = clampNum(layer.intensity, 0, 100, 50) / 100;
    const start = Math.max(0, layer.startTime || 0);
    const hasWindow = start > 0.01 || (layer.duration && layer.duration > 0);
    const end =
      !layer.duration || layer.duration <= 0
        ? Math.max(start + 0.1, clipDurationSec)
        : Math.min(clipDurationSec, start + layer.duration);
    if (end <= start + 0.04) continue;
    const enableClause = hasWindow
      ? `:enable='between(t\\,${start.toFixed(2)}\\,${end.toFixed(2)})'`
      : '';

    switch (layer.type) {
      case 'color-grade': {
        const c = (1 + 0.22 * k).toFixed(3);
        const s = (1 + 0.34 * k).toFixed(3);
        const b = (0.03 * k).toFixed(3);
        filters.push(`eq=contrast=${c}:saturation=${s}:brightness=${b}${enableClause}`);
        break;
      }
      case 'sharpen': {
        const amt = clampNum(0.3 + 1.2 * k, 0.1, 2.0, 0.7).toFixed(2);
        filters.push(`unsharp=5:5:${amt}:3:3:0.0${enableClause}`);
        break;
      }
      case 'warm-cinematic': {
        const c = (1 + 0.08 * k).toFixed(3);
        const s = (1 + 0.14 * k).toFixed(3);
        const rs = (0.09 * k).toFixed(3);
        const bs = (-0.08 * k).toFixed(3);
        filters.push(
          `eq=contrast=${c}:saturation=${s}${enableClause}`,
          `colorbalance=rs=${rs}:rm=${(0.05 * k).toFixed(3)}:bs=${bs}${enableClause}`
        );
        break;
      }
      case 'cool-neon': {
        const s = (1 + 0.22 * k).toFixed(3);
        const hue = (-12 * k).toFixed(1);
        const bs = (0.11 * k).toFixed(3);
        filters.push(
          `eq=saturation=${s}${enableClause}`,
          `hue=h=${hue}${enableClause}`,
          `colorbalance=bs=${bs}:bm=${(0.06 * k).toFixed(3)}${enableClause}`
        );
        break;
      }
      case 'vignette': {
        const angle = (0.35 + 0.85 * k).toFixed(3);
        filters.push(`vignette=angle=${angle}${enableClause}`);
        break;
      }
      case 'glow-pulse': {
        const hz = clampNum(layer.params?.pulseHz ?? 1.4, 0.25, 4.0, 1.4).toFixed(2);
        const amp = (0.08 * k).toFixed(3);
        const en = hasWindow ? `:enable='between(t\\,${start.toFixed(2)}\\,${end.toFixed(2)})'` : '';
        filters.push(
          `eq=brightness='${amp}*(0.5+0.5*sin(2*PI*${hz}*t))':eval=frame${en}`
        );
        break;
      }
      case 'impact-flash': {
        const durSafe = Math.max(0.1, end - start).toFixed(3);
        const amp = (0.38 * k).toFixed(3);
        filters.push(
          `eq=brightness='${amp}*pow(max(0\\,1-(t-${start.toFixed(2)})/${durSafe})\\,1.5)':eval=frame:enable='between(t\\,${start.toFixed(
            2
          )}\\,${end.toFixed(2)})'`
        );
        break;
      }
      case 'blur-focus': {
        const sigma = clampNum((layer.params?.blurPx ?? 4) * k, 0.4, 18, 2).toFixed(2);
        filters.push(`gblur=sigma=${sigma}${enableClause}`);
        break;
      }
      case 'zoom-punch': {
        const target = clampNum(layer.params?.zoomScale ?? 1.14, 1.0, 2.0, 1.14);
        const amp = (target - 1) * k;
        if (amp > 0.002) {
          const durSafe = Math.max(0.1, end - start).toFixed(3);
          const s = start.toFixed(2);
          const e = end.toFixed(2);
          zoomExprFactors.push(
            `if(between(it\\,${s}\\,${e})\\,1+${amp.toFixed(4)}*max(0.2\\,sin(PI*(it-${s})/${durSafe}))\\,1)`
          );
        }
        break;
      }
      case 'camera-shake': {
        const s = start.toFixed(2);
        const e = end.toFixed(2);
        const phase1 = (idx * 1.7).toFixed(2);
        const phase2 = (idx * 2.3).toFixed(2);
        const normAmpX = (0.025 * k).toFixed(4);
        const normAmpY = (0.017 * k).toFixed(4);
        maxShakeHeadroom = Math.max(maxShakeHeadroom, 0.06 * k);
        shakeXTerms.push(
          `if(between(it\\,${s}\\,${e})\\,iw*${normAmpX}*sin(it*42+${phase1})\\,0)`
        );
        shakeYTerms.push(
          `if(between(it\\,${s}\\,${e})\\,ih*${normAmpY}*cos(it*37+${phase2})\\,0)`
        );
        break;
      }
      default:
        break;
    }
  }

  if (zoomExprFactors.length > 0 || shakeXTerms.length > 0) {
    const outW = Math.max(2, Math.round(Number(options?.outW) || 720));
    const outH = Math.max(2, Math.round(Number(options?.outH) || 1280));
    const safeFps = Math.round(clampNum(options?.fps ?? 30, 24, 60, 30));
    const baseZ = zoomExprFactors.length > 0 ? zoomExprFactors.join('*') : '1';
    const zExpr =
      maxShakeHeadroom > 0
        ? `min(2.5\\,max(${(1 + maxShakeHeadroom).toFixed(4)}\\,${baseZ}))`
        : `min(2.5\\,${baseZ})`;
    const xOffset = shakeXTerms.length > 0 ? `+${shakeXTerms.join('+')}` : '';
    const yOffset = shakeYTerms.length > 0 ? `+${shakeYTerms.join('+')}` : '';
    const xExpr = `max(0\\,min(iw-iw/zoom\\,(iw-iw/zoom)/2${xOffset}))`;
    const yExpr = `max(0\\,min(ih-ih/zoom\\,(ih-ih/zoom)/2${yOffset}))`;
    filters.push(
      `fps=${safeFps},zoompan=z='${zExpr}':d=1:x='${xExpr}':y='${yExpr}':s=${outW}x${outH}:fps=${safeFps},setpts=PTS-STARTPTS`
    );
  }

  return filters;
}
