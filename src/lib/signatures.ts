import type {
  SavedSignatureAsset,
  SignatureConfig,
  SignatureFontStyle,
  WatermarkPosition,
} from '../types.ts';

const SAVED_SIGNATURES_KEY = 'klipcut_saved_signatures_v1';

export const DEFAULT_SIGNATURE_CONFIG: SignatureConfig = {
  enabled: false,
  type: 'text',
  text: '',
  fontStyle: 'script',
  color: '#FFFFFF',
  position: 'bottom-right',
  x: 92,
  y: 90,
  opacity: 0.85,
  scale: 1.0,
  startTime: 0,
  duration: 0, // 0 = full clip
};

export function signatureFontClass(style?: SignatureFontStyle): string {
  switch (style) {
    case 'serif':
      return "font-['Liberation_Serif',Georgia,serif] italic";
    case 'mono':
      return 'font-mono tracking-wider';
    case 'bold':
      return 'font-sans font-extrabold tracking-tight uppercase';
    case 'script':
    default:
      return "font-['Brush_Script_MT','Segoe_Script','Liberation_Serif',cursive] italic font-semibold tracking-wide";
  }
}

export function resolveSignatureCoordsPct(config: Pick<SignatureConfig, 'position' | 'x' | 'y'>): {
  xPct: number;
  yPct: number;
} {
  if (
    config.position === 'custom' &&
    typeof config.x === 'number' &&
    typeof config.y === 'number' &&
    Number.isFinite(config.x) &&
    Number.isFinite(config.y)
  ) {
    return {
      xPct: Math.max(2, Math.min(98, config.x)),
      yPct: Math.max(2, Math.min(98, config.y)),
    };
  }
  switch (config.position) {
    case 'top-left':
      return { xPct: 6, yPct: 6 };
    case 'top-right':
      return { xPct: 94, yPct: 6 };
    case 'bottom-left':
      return { xPct: 6, yPct: 92 };
    case 'center':
      return { xPct: 50, yPct: 50 };
    case 'bottom-right':
    default:
      return { xPct: 94, yPct: 92 };
  }
}

export function isSignatureVisibleAt(
  config: SignatureConfig | undefined,
  relTimeSec: number,
  clipDurationSec: number
): boolean {
  if (!config?.enabled) return false;
  if (config.type === 'image' && !config.imageDataUrl) return false;
  if (config.type === 'text' && !config.text?.trim()) return false;
  const start = Math.max(0, config.startTime ?? 0);
  const end =
    !config.duration || config.duration <= 0
      ? Math.max(start, clipDurationSec)
      : Math.min(clipDurationSec, start + config.duration);
  return relTimeSec >= start && relTimeSec <= end;
}

export function sanitizeSignatureConfig(raw: unknown): SignatureConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const type = obj.type === 'image' ? 'image' : 'text';
  const validPos = new Set<WatermarkPosition>([
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
    'center',
    'custom',
  ]);
  const pos = validPos.has(String(obj.position) as WatermarkPosition)
    ? (String(obj.position) as WatermarkPosition)
    : 'bottom-right';
  const validFonts = new Set<SignatureFontStyle>(['script', 'serif', 'mono', 'bold']);
  const fontStyle = validFonts.has(String(obj.fontStyle) as SignatureFontStyle)
    ? (String(obj.fontStyle) as SignatureFontStyle)
    : 'script';
  const imageDataUrl =
    typeof obj.imageDataUrl === 'string' &&
    /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(
      obj.imageDataUrl.trim()
    )
      ? obj.imageDataUrl.trim()
      : undefined;
  const color =
    typeof obj.color === 'string' && /^#[0-9a-fA-F]{3,6}$/.test(obj.color.trim())
      ? obj.color.trim()
      : '#FFFFFF';

  const num = (v: unknown, min: number, max: number, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
  };

  return {
    enabled: Boolean(obj.enabled),
    type,
    text: typeof obj.text === 'string' ? obj.text.slice(0, 80) : '',
    fontStyle,
    color,
    imageDataUrl,
    position: pos,
    x: typeof obj.x === 'number' ? num(obj.x, 0, 100, 94) : undefined,
    y: typeof obj.y === 'number' ? num(obj.y, 0, 100, 92) : undefined,
    opacity: Number(num(obj.opacity ?? 0.85, 0.1, 1.0, 0.85).toFixed(2)),
    scale: Number(num(obj.scale ?? 1.0, 0.2, 3.0, 1.0).toFixed(2)),
    startTime: Number(num(obj.startTime ?? 0, 0, 3600, 0).toFixed(2)),
    duration: Number(num(obj.duration ?? 0, 0, 3600, 0).toFixed(2)),
    savedId: typeof obj.savedId === 'string' ? obj.savedId.slice(0, 64) : undefined,
  };
}

function storageKey(userId?: string | null): string {
  return userId ? `${SAVED_SIGNATURES_KEY}_${userId}` : `${SAVED_SIGNATURES_KEY}_guest`;
}

export function loadLocalSignatures(userId?: string | null): SavedSignatureAsset[] {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedSignatureAsset =>
        Boolean(item) && typeof item.id === 'string' && typeof item.name === 'string'
    );
  } catch {
    return [];
  }
}

export function saveLocalSignatures(items: SavedSignatureAsset[], userId?: string | null): void {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(items.slice(0, 25)));
  } catch {
    // ignore quota errors
  }
}

export function mergeSignatureLists(
  primary: SavedSignatureAsset[],
  secondary: SavedSignatureAsset[]
): SavedSignatureAsset[] {
  const byId = new Map<string, SavedSignatureAsset>();
  for (const item of [...primary, ...secondary]) {
    if (!item?.id || byId.has(item.id)) continue;
    byId.set(item.id, item);
  }
  return Array.from(byId.values()).slice(0, 25);
}

/**
 * Converts an uploaded signature image (preserving PNG alpha transparency)
 * into a clean bounded PNG data URL for preview + FFmpeg overlay rendering.
 */
export function normalizeSignatureImageToPng(file: File, maxDim = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read signature image file.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Empty signature image.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported signature image format.'));
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const ratio = Math.min(1, maxDim / Math.max(1, Math.max(w, h)));
        const outW = Math.max(16, Math.round(w * ratio));
        const outH = Math.max(16, Math.round(h * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.clearRect(0, 0, outW, outH);
        ctx.drawImage(img, 0, 0, outW, outH);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
