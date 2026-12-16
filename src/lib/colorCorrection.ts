import type { ColorGrade } from '../types.ts';

export interface ColorGradePresetSpec {
  id: ColorGrade;
  label: string;
  contrast: number;
  saturate: number;
  brightness: number;
  sepia: number;
  hueRotateDeg: number;
  casBoost: number;
}

export const COLOR_GRADE_PRESETS: ColorGradePresetSpec[] = [
  {
    id: 'none',
    label: 'Original',
    contrast: 1,
    saturate: 1,
    brightness: 1,
    sepia: 0,
    hueRotateDeg: 0,
    casBoost: 0,
  },
  {
    id: 'ultra-4k',
    label: '4K Ultra',
    contrast: 1.22,
    saturate: 1.26,
    brightness: 1.03,
    sepia: 0,
    hueRotateDeg: 0,
    casBoost: 0.34,
  },
  {
    id: 'studio-hd',
    label: 'Studio HD',
    contrast: 1.16,
    saturate: 1.18,
    brightness: 1.04,
    sepia: 0,
    hueRotateDeg: 0,
    casBoost: 0.24,
  },
  {
    id: 'speed-crisp',
    label: 'Speed HDR',
    contrast: 1.2,
    saturate: 1.32,
    brightness: 1.02,
    sepia: 0,
    hueRotateDeg: 0,
    casBoost: 0.14,
  },
  {
    id: 'viral-hdr',
    label: 'HDR Pop',
    contrast: 1.1,
    saturate: 1.35,
    brightness: 1.02,
    sepia: 0,
    hueRotateDeg: 0,
    casBoost: 0.1,
  },
  {
    id: 'crisp-punch',
    label: 'Crisp',
    contrast: 1.18,
    saturate: 1.24,
    brightness: 1.01,
    sepia: 0,
    hueRotateDeg: 0,
    casBoost: 0.16,
  },
  {
    id: 'cinematic',
    label: 'Cinema',
    contrast: 1.14,
    saturate: 0.88,
    brightness: 0.98,
    sepia: 0,
    hueRotateDeg: 0,
    casBoost: 0.08,
  },
  {
    id: 'warm-glow',
    label: 'Warm',
    contrast: 1.08,
    saturate: 1.22,
    brightness: 1.02,
    sepia: 0.14,
    hueRotateDeg: 0,
    casBoost: 0,
  },
  {
    id: 'cool-neon',
    label: 'Cool',
    contrast: 1.15,
    saturate: 1.28,
    brightness: 1,
    sepia: 0,
    hueRotateDeg: -8,
    casBoost: 0.08,
  },
  {
    id: 'high-contrast',
    label: 'Gritty',
    contrast: 1.28,
    saturate: 0.58,
    brightness: 0.98,
    sepia: 0,
    hueRotateDeg: 0,
    casBoost: 0.18,
  },
];

export const VALID_COLOR_GRADE_IDS: ReadonlySet<ColorGrade> = new Set(
  COLOR_GRADE_PRESETS.map((p) => p.id)
);

export const HIGH_QUALITY_CC_PATCH = {
  colorGrade: 'ultra-4k' as ColorGrade,
  sharpness: 55,
  sharpnessEdge: 65,
  ccBrightness: 2,
  ccContrast: 10,
  ccSaturation: 14,
  ccTemperature: 0,
  ccTint: 0,
};

export interface ColorCorrectionInput {
  colorGrade?: ColorGrade | string;
  sharpness?: number;
  sharpnessEdge?: number;
  ccBrightness?: number;
  ccContrast?: number;
  ccSaturation?: number;
  ccTemperature?: number;
  ccTint?: number;
}

export interface ResolvedColorCorrectionMath {
  colorGrade: ColorGrade;
  safeSharpness: number;
  safeSharpnessEdge: number;
  safeBrightness: number;
  safeContrast: number;
  safeSaturation: number;
  safeTemperature: number;
  safeTint: number;
  combinedContrast: number;
  combinedBrightness: number;
  combinedSaturate: number;
  sepia: number;
  hueRotateDeg: number;
  hasRgbStage: boolean;
  unsharpLuma3x3: number;
  edgeUnsharpLuma5x5: number;
  casStrength: number;
  isHighQualityMode: boolean;
  previewFilterCss: string;
}

function clampVal(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function resolveColorCorrectionMath(
  input: ColorCorrectionInput
): ResolvedColorCorrectionMath {
  const rawGrade = String(input.colorGrade || 'none') as ColorGrade;
  const spec =
    COLOR_GRADE_PRESETS.find((p) => p.id === rawGrade) || COLOR_GRADE_PRESETS[0];

  const safeSharpness = Math.round(clampVal(Number(input.sharpness ?? 0) || 0, 0, 100));
  const safeSharpnessEdge = Math.round(
    clampVal(Number(input.sharpnessEdge ?? 0) || 0, 0, 100)
  );
  const safeBrightness = Math.round(clampVal(Number(input.ccBrightness ?? 0) || 0, -40, 40));
  const safeContrast = Math.round(clampVal(Number(input.ccContrast ?? 0) || 0, -40, 40));
  const safeSaturation = Math.round(clampVal(Number(input.ccSaturation ?? 0) || 0, -60, 60));
  const safeTemperature = Math.round(clampVal(Number(input.ccTemperature ?? 0) || 0, -50, 50));
  const safeTint = Math.round(clampVal(Number(input.ccTint ?? 0) || 0, -50, 50));

  const ccB = 1 + safeBrightness / 100;
  const ccC = 1 + safeContrast / 100;
  const ccS = Math.max(0, 1 + safeSaturation / 100);

  // Temperature: positive = warm golden cast (subtle sepia), negative = cool blue/cyan shift (hue-rotate)
  const tempSepia = safeTemperature > 0 ? Math.min(0.28, (safeTemperature / 50) * 0.24) : 0;
  const tempCoolHue = safeTemperature < 0 ? (safeTemperature / 50) * 18 : 0;
  const tintHue = safeTint !== 0 ? (safeTint / 50) * 24 : 0;

  // Sharpness adds subtle clarity contrast/saturation; Sharpness Edge adds micro-contrast edge bite
  const sharpC = safeSharpness > 0 ? 1 + (safeSharpness / 100) * 0.12 : 1;
  const sharpS = safeSharpness > 0 ? 1 + (safeSharpness / 100) * 0.08 : 1;
  const edgeC = safeSharpnessEdge > 0 ? 1 + (safeSharpnessEdge / 100) * 0.14 : 1;
  const edgeB = safeSharpnessEdge > 0 ? 1 + (safeSharpnessEdge / 100) * 0.02 : 1;
  const edgeS = safeSharpnessEdge > 0 ? 1 + (safeSharpnessEdge / 100) * 0.05 : 1;

  const combinedContrast = spec.contrast * ccC * sharpC * edgeC;
  const combinedBrightness = spec.brightness * ccB * edgeB;
  const combinedSaturate = spec.saturate * ccS * sharpS * edgeS;
  const combinedSepia = Math.min(0.5, spec.sepia + tempSepia);
  const combinedHueRotate = Number((spec.hueRotateDeg + tempCoolHue + tintHue).toFixed(1));

  const hasRgbStage =
    spec.id !== 'none' ||
    safeBrightness !== 0 ||
    safeContrast !== 0 ||
    safeSaturation !== 0 ||
    safeTemperature !== 0 ||
    safeTint !== 0 ||
    safeSharpness > 0 ||
    safeSharpnessEdge > 0;

  // FFmpeg detail & edge sharpening parameters
  const unsharpLuma3x3 =
    safeSharpness > 0 ? Math.min(0.95, Number(((safeSharpness / 100) * 0.78).toFixed(2))) : 0;
  const edgeUnsharpLuma5x5 =
    safeSharpnessEdge > 0
      ? Math.min(1.35, Number(((safeSharpnessEdge / 100) * 1.15).toFixed(2)))
      : 0;
  const casStrength = clampVal(
    Number(
      Math.min(
        0.92,
        spec.casBoost + (safeSharpnessEdge / 100) * 0.65 + (safeSharpness / 100) * 0.12
      ).toFixed(2)
    ),
    0,
    0.92
  );

  const isHighQualityMode =
    spec.id === 'ultra-4k' ||
    spec.id === 'studio-hd' ||
    safeSharpnessEdge >= 25;

  const cssParts: string[] = [];
  if (spec.id !== 'none') {
    const p: string[] = [
      `contrast(${spec.contrast.toFixed(2)})`,
      `saturate(${spec.saturate.toFixed(2)})`,
    ];
    if (Math.abs(spec.brightness - 1) > 0.001) {
      p.push(`brightness(${spec.brightness.toFixed(2)})`);
    }
    if (spec.sepia > 0) p.push(`sepia(${spec.sepia.toFixed(2)})`);
    if (spec.hueRotateDeg !== 0) p.push(`hue-rotate(${spec.hueRotateDeg}deg)`);
    cssParts.push(p.join(' '));
  }
  if (safeBrightness !== 0 || safeContrast !== 0 || safeSaturation !== 0) {
    cssParts.push(
      `brightness(${ccB.toFixed(2)}) contrast(${ccC.toFixed(2)}) saturate(${ccS.toFixed(2)})`
    );
  }
  if (tempSepia > 0) {
    cssParts.push(`sepia(${tempSepia.toFixed(2)})`);
  }
  if (Math.abs(tempCoolHue + tintHue) >= 0.4) {
    cssParts.push(`hue-rotate(${(tempCoolHue + tintHue).toFixed(1)}deg)`);
  }
  if (safeSharpness > 0 || safeSharpnessEdge > 0) {
    const sC = (sharpC * edgeC).toFixed(2);
    const sS = (sharpS * edgeS).toFixed(2);
    const sB = edgeB.toFixed(2);
    cssParts.push(
      safeSharpnessEdge > 0
        ? `contrast(${sC}) saturate(${sS}) brightness(${sB})`
        : `contrast(${sC}) saturate(${sS})`
    );
  }

  return {
    colorGrade: spec.id,
    safeSharpness,
    safeSharpnessEdge,
    safeBrightness,
    safeContrast,
    safeSaturation,
    safeTemperature,
    safeTint,
    combinedContrast,
    combinedBrightness,
    combinedSaturate,
    sepia: combinedSepia,
    hueRotateDeg: combinedHueRotate,
    hasRgbStage,
    unsharpLuma3x3,
    edgeUnsharpLuma5x5,
    casStrength,
    isHighQualityMode,
    previewFilterCss: cssParts.join(' '),
  };
}
